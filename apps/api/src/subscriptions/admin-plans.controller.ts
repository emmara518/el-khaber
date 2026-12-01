/**
 * ADMIN plan management (docs/08_SUBSCRIPTIONS.md §17, docs/09_ADMIN.md
 * §12 + §19). Admin authority only (@AuthKind('admin')).
 *
 * Authorization matrix (docs/09 §19 rows "Manage plans" / "Change
 * pricing" / "View subscriptions", mirrored one-to-one in the web
 * console):
 *   - plan catalogue view + mutations (name/price/interval/status/sort,
 *     entitlement attach/detach): super_admin + finance_admin. The
 *     AdminRole enum itself documents this pairing ("plan/pricing
 *     management … Super/Finance"). finance_admin is wired HERE for the
 *     first time — recorded as an explicit deviation from the previous
 *     build, where no route carried finance_admin.
 *   - subscriptions view: super_admin + operations_admin + support_admin
 *     + finance_admin (the docs row adds finance to the payments-list
 *     trio).
 * Status semantics: 401 unauthenticated; 403 authenticated role not
 * listed; accepted roles are never leaked. The server is authoritative
 * even though the UI mirrors visibility.
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { AdminRoles, AuthKind, CurrentUser, type RequestUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { ApiEnvelopeError, ApiEnvelopeOk, ApiZodBody, ApiZodQuery } from '../common/openapi/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

import {
  adminPlanEntitlementAttachSchema,
  adminPlanUpdateSchema,
  adminSubscriptionListQuerySchema,
  type AdminPlanEntitlementAttachInput,
  type AdminPlanUpdateInput,
  type AdminSubscriptionListQuery,
} from './admin-plans.schema';
import { AdminPlansService } from './admin-plans.service';

import type { ApiMeta, ApiSuccess } from '@khabir/shared-types';

type Payload = Record<string, unknown>;

@ApiTags('admin-plans')
@ApiBearerAuth('bearer')
@ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
@ApiEnvelopeError(401, 'Admin authority required.')
@ApiEnvelopeError(403, 'Admin role not permitted for this route.')
@UseGuards(JwtAuthGuard)
@AuthKind('admin')
@Controller('admin/plans')
export class AdminPlansController {
  constructor(private readonly plans: AdminPlansService) {}

  /**
   * GET /admin/plans/manage — FULL catalogue (every role/status) with the
   * attached entitlements for management. Deliberately separate from the
   * grant-picker GET /admin/plans, which stays active-only because an
   * inactive plan can never be granted.
   */
  @Get('manage')
  @AdminRoles('super_admin', 'finance_admin')
  @ApiEnvelopeOk('AdminPlanDto', 200, 'Full plan catalogue (all statuses) with attached entitlements.')
  async listCatalog(@CurrentUser() _admin: RequestUser): Promise<ApiSuccess<Payload[]>> {
    return { data: (await this.plans.adminListPlanCatalog()) as Payload[] };
  }

  /**
   * PATCH /admin/plans/:id — applies the owner's commercial decision:
   * display names, price, currency, billing interval, activation state,
   * sort order. No pricing values are ever proposed by the server. The
   * change is audited with before/after in the same transaction.
   */
  @Patch(':id')
  @AdminRoles('super_admin', 'finance_admin')
  @ApiZodBody(adminPlanUpdateSchema)
  @ApiEnvelopeOk('AdminPlanDto', 200, 'Plan updated (audited with before/after).')
  @ApiEnvelopeError(404, 'Plan not found.')
  async updatePlan(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminPlanUpdateSchema)) body: AdminPlanUpdateInput,
  ): Promise<ApiSuccess<Payload>> {
    return { data: await this.plans.adminUpdatePlan(admin.id, id, body) };
  }

  /** POST /admin/plans/:id/entitlements — attach with optional limit. */
  @Post(':id/entitlements')
  @HttpCode(201)
  @AdminRoles('super_admin', 'finance_admin')
  @ApiZodBody(adminPlanEntitlementAttachSchema)
  @ApiEnvelopeOk('AdminPlanEntitlementDto', 201, 'Entitlement attached to the plan (audited).')
  @ApiEnvelopeError(404, 'Plan or entitlement not found.')
  @ApiEnvelopeError(409, 'Already attached / entitlement inactive.')
  async attachEntitlement(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminPlanEntitlementAttachSchema)) body: AdminPlanEntitlementAttachInput,
  ): Promise<ApiSuccess<Payload>> {
    return { data: await this.plans.adminAttachPlanEntitlement(admin.id, id, body) };
  }

  /** DELETE /admin/plans/:id/entitlements/:entitlementId — detach. */
  @Delete(':id/entitlements/:entitlementId')
  @HttpCode(200)
  @AdminRoles('super_admin', 'finance_admin')
  @ApiEnvelopeOk('AdminPlanEntitlementDto', 200, 'Entitlement detached from the plan (audited).')
  @ApiEnvelopeError(404, 'Plan not found or entitlement not attached.')
  async detachEntitlement(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Param('entitlementId') entitlementId: string,
  ): Promise<ApiSuccess<Payload>> {
    return { data: await this.plans.adminDetachPlanEntitlement(admin.id, id, entitlementId) };
  }
}

@ApiTags('admin')
@ApiBearerAuth('bearer')
@ApiEnvelopeError(401, 'Admin authority required.')
@ApiEnvelopeError(403, 'Admin role not permitted for this route.')
@UseGuards(JwtAuthGuard)
@AuthKind('admin')
@Controller('admin/subscriptions')
export class AdminSubscriptionsViewController {
  constructor(private readonly plans: AdminPlansService) {}

  /**
   * GET /admin/subscriptions?status=&page=&limit= — the active-
   * subscriptions view (docs/08 §17): paginated envelope joining the
   * user and the plan. Overdue actives are persisted as expired on read
   * (WP-7 D6), so the view is always truthful.
   */
  @Get()
  @AdminRoles('super_admin', 'operations_admin', 'support_admin', 'finance_admin')
  @ApiZodQuery(adminSubscriptionListQuerySchema)
  @ApiEnvelopeOk('AdminSubscriptionDto', 200, 'Subscriptions with user + plan (paginated).')
  async listSubscriptions(
    @CurrentUser() _admin: RequestUser,
    @Query(new ZodValidationPipe(adminSubscriptionListQuerySchema)) query: AdminSubscriptionListQuery,
  ): Promise<ApiSuccess<Payload[]> & { meta: ApiMeta }> {
    const { items, meta } = await this.plans.adminListSubscriptions(query.status, query);
    return { data: items, meta };
  }
}
