/**
 * Admin operational controllers (Task 10K). Sources: docs/07 §18,
 * docs/09_ADMIN.md §4–§17, Task 10I admin patterns (AuthKind admin).
 * Every mutation is audited and server-authoritative.
 */

import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { paginationSchema } from '@khabir/shared-validation';

import { AuthKind, AdminRoles, CurrentUser, type RequestUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { ApiEnvelopeError, ApiEnvelopeOk, ApiZodBody, ApiZodQuery } from '../common/openapi/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AdminUsersService } from './admin-users.service';
import { AdminOperationsService } from './admin-operations.service';

import type { ApiMeta, ApiSuccess } from '@khabir/shared-types';
import { z } from 'zod';

type Payload = Record<string, unknown>;

const usersListQuery = paginationSchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
  role: z.enum(['customer', 'technician', 'merchant']).optional(),
  status: z.enum(['active', 'suspended', 'pending', 'deleted']).optional(),
});
type UsersListQuery = z.infer<typeof usersListQuery>;

const technicianListQuery = paginationSchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
  verification_status: z.enum(['pending', 'verified', 'rejected', 'suspended']).optional(),
});
type TechnicianListQuery = z.infer<typeof technicianListQuery>;

const serviceRequestListQuery = paginationSchema.extend({
  status: z
    .enum([
      'pending',
      'accepted',
      'on_the_way',
      'in_progress',
      'completed',
      'cancelled',
      'rejected',
    ])
    .optional(),
});
type ServiceRequestAdminListQuery = z.infer<typeof serviceRequestListQuery>;

const setVerificationBody = z.object({
  status: z.enum(['pending', 'verified', 'rejected', 'suspended']),
  // WP-Admin-02: review reason — required for rejected/suspended
  // (enforced in the service), audited, and notified to the user.
  reason: z.string().trim().min(4).max(500).optional(),
});
type SetVerificationBody = z.infer<typeof setVerificationBody>;

const setUserStatusBody = z.object({
  status: z.enum(['active', 'suspended']),
  // Suspension requires a reason (enforced in the service) and is audited.
  reason: z.string().trim().min(4).max(500).optional(),
});
type SetUserStatusBody = z.infer<typeof setUserStatusBody>;

/**
 * Override targets. `pending` (initial/reopen-only) and `rejected`
 * (technician decision) are not administrative status changes.
 */
const setRequestStatusBody = z.object({
  status: z.enum(['accepted', 'on_the_way', 'in_progress', 'completed', 'cancelled']),
});
type SetRequestStatusBody = z.infer<typeof setRequestStatusBody>;

const assignRequestBody = z.object({
  technician_id: z.string().uuid(),
});
type AssignRequestBody = z.infer<typeof assignRequestBody>;

/** SUPER ADMIN exceptional reopen: rejected → pending, reason mandatory. */
const reopenRequestBody = z.object({
  reason: z.string().trim().min(4).max(500),
});
type ReopenRequestBody = z.infer<typeof reopenRequestBody>;

const auditListQuery = paginationSchema.extend({
  entity_type: z.string().trim().min(1).max(64).optional(),
});
type AuditListQuery = z.infer<typeof auditListQuery>;

// WP-Admin-04: removal is irreversible (no moderation state exists), so a
// review reason is REQUIRED — stored in the audit trail (docs/09 §11/§17).
const removeReviewBody = z.object({
  reason: z.string().trim().min(4).max(500),
});
type RemoveReviewBody = z.infer<typeof removeReviewBody>;

@ApiTags('admin')
@ApiBearerAuth('bearer')
@ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
@ApiEnvelopeError(401, 'Admin authority required.')
@UseGuards(JwtAuthGuard)
@AuthKind('admin')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly users: AdminUsersService,
    private readonly operations: AdminOperationsService,
  ) {}

  // --- Dashboard metrics (docs/09 §4) --------------------------------------
  // Read-only platform counts: every active admin role (docs/09 §19).

  @Get('metrics')
  @AdminRoles('super_admin', 'operations_admin', 'content_admin', 'support_admin')
  @ApiEnvelopeOk('AdminMetricsDto', 200, 'Platform counts (no decorative metrics).')
  async metrics(): Promise<ApiSuccess<Payload>> {
    return { data: await this.operations.metrics() };
  }

  // --- User management (docs/09 §5) ----------------------------------------

  @Get('users')
  @AdminRoles('super_admin', 'operations_admin', 'support_admin')
  @ApiZodQuery(usersListQuery)
  @ApiEnvelopeOk('AdminUserDto', 200, 'Users (search by email/phone, filter role/status).')
  async listUsers(
    @Query(new ZodValidationPipe(usersListQuery)) query: UsersListQuery,
  ): Promise<ApiSuccess<Payload[]> & { meta: ApiMeta }> {
    const { items, meta } = await this.users.listUsers(query);
    return { data: items, meta };
  }

  @Get('users/:id')
  @AdminRoles('super_admin', 'operations_admin', 'support_admin')
  @ApiEnvelopeOk('AdminUserDetailDto', 200, 'User detail with role-appropriate profile + counts.')
  @ApiEnvelopeError(404, 'User not found.')
  async getUser(@Param('id') id: string): Promise<ApiSuccess<Payload>> {
    return { data: await this.users.getUser(id) };
  }

  @Post('users/:id/status')
  @HttpCode(200)
  @AdminRoles('super_admin', 'operations_admin')
  @ApiEnvelopeOk('AdminUserDto', 200, 'Account status changed (audited).')
  @ApiEnvelopeError(400, 'Validation failed (reason required to suspend).')
  @ApiEnvelopeError(404, 'User not found.')
  async setUserStatus(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setUserStatusBody)) body: SetUserStatusBody,
  ): Promise<ApiSuccess<Payload>> {
    return {
      data: await this.users.setUserStatus(admin.id, id, body.status, body.reason),
    };
  }

  // --- Verification state machine (docs/09 §6) ------------------------------

  @Get('technicians')
  @AdminRoles('super_admin', 'operations_admin', 'support_admin')
  @ApiZodQuery(technicianListQuery)
  @ApiEnvelopeOk('AdminTechnicianDto', 200, 'Technician profiles (verification filter).')
  async listTechnicians(
    @Query(new ZodValidationPipe(technicianListQuery)) query: TechnicianListQuery,
  ): Promise<ApiSuccess<Payload[]> & { meta: ApiMeta }> {
    // Map the documented snake_case query onto the service contract.
    const { items, meta } = await this.operations.listTechnicians({
      page: query.page,
      limit: query.limit,
      q: query.q,
      verificationStatus: query.verification_status,
    });
    return { data: items, meta };
  }

  @Post('technicians/:id/verification')
  @HttpCode(200)
  @AdminRoles('super_admin', 'operations_admin')
  @ApiEnvelopeOk('AdminVerificationResultDto', 200, 'Verification status set (audited).')
  @ApiEnvelopeError(404, 'Technician profile not found.')
  @ApiEnvelopeError(409, 'Verification status already set.')
  async setTechnicianVerification(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setVerificationBody)) body: SetVerificationBody,
  ): Promise<ApiSuccess<Payload>> {
    return {
      data: await this.operations.setVerification(
        admin.id,
        'technician',
        id,
        body.status as never,
        body.reason,
      ),
    };
  }

  @Get('merchants')
  @AdminRoles('super_admin', 'operations_admin', 'support_admin')
  @ApiZodQuery(technicianListQuery)
  @ApiEnvelopeOk('AdminMerchantDto', 200, 'Merchant profiles (verification filter).')
  async listMerchants(
    @Query(new ZodValidationPipe(technicianListQuery)) query: TechnicianListQuery,
  ): Promise<ApiSuccess<Payload[]> & { meta: ApiMeta }> {
    // Map the documented snake_case query onto the service contract.
    const { items, meta } = await this.operations.listMerchants({
      page: query.page,
      limit: query.limit,
      q: query.q,
      verificationStatus: query.verification_status,
    });
    return { data: items, meta };
  }

  @Post('merchants/:id/verification')
  @HttpCode(200)
  @AdminRoles('super_admin', 'operations_admin')
  @ApiEnvelopeOk('AdminVerificationResultDto', 200, 'Verification status set (audited).')
  @ApiEnvelopeError(404, 'Merchant profile not found.')
  @ApiEnvelopeError(409, 'Verification status already set.')
  async setMerchantVerification(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setVerificationBody)) body: SetVerificationBody,
  ): Promise<ApiSuccess<Payload>> {
    return {
      data: await this.operations.setVerification(
        admin.id,
        'merchant',
        id,
        body.status as never,
        body.reason,
      ),
    };
  }

  // --- Service-request operations (docs/09 §10) ----------------------------

  @Get('service-requests')
  @AdminRoles('super_admin', 'operations_admin', 'support_admin')
  @ApiZodQuery(serviceRequestListQuery)
  @ApiEnvelopeOk('AdminServiceRequestDto', 200, 'All service requests (status filter).')
  async listServiceRequests(
    @Query(new ZodValidationPipe(serviceRequestListQuery)) query: ServiceRequestAdminListQuery,
  ): Promise<ApiSuccess<Payload[]> & { meta: ApiMeta }> {
    const { items, meta } = await this.operations.listServiceRequests(query);
    return { data: items, meta };
  }

  @Post('service-requests/:id/status')
  @HttpCode(200)
  @AdminRoles('super_admin', 'operations_admin')
  @ApiEnvelopeOk(
    'AdminStatusOverrideResultDto',
    200,
    'Status override (audited; history + notification).',
  )
  @ApiEnvelopeError(404, 'Service request not found.')
  @ApiEnvelopeError(409, 'Unsupported status / unchanged.')
  async setServiceRequestStatus(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setRequestStatusBody)) body: SetRequestStatusBody,
  ): Promise<ApiSuccess<Payload>> {
    return { data: await this.operations.setServiceRequestStatus(admin.id, id, body.status) };
  }

  /**
   * SUPER ADMIN only: exceptional reopen of a rejected request.
   * Same request id / technician / conversation / history; the audit trail
   * records actor, action, timestamp, and the required reason.
   */
  @Post('service-requests/:id/reopen')
  @HttpCode(200)
  @AdminRoles('super_admin')
  @ApiZodBody(reopenRequestBody)
  @ApiEnvelopeOk(
    'AdminStatusOverrideResultDto',
    200,
    'Rejected request reopened to pending on the same technician (audited).',
  )
  @ApiEnvelopeError(404, 'Service request not found.')
  @ApiEnvelopeError(409, 'Only rejected requests can be reopened / concurrent change.')
  async reopenServiceRequest(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reopenRequestBody)) body: ReopenRequestBody,
  ): Promise<ApiSuccess<Payload>> {
    return { data: await this.operations.reopenServiceRequest(admin.id, id, body.reason) };
  }

  @Post('service-requests/:id/assign')
  @HttpCode(200)
  @AdminRoles('super_admin', 'operations_admin')
  @ApiEnvelopeOk(
    'AdminAssignResultDto',
    200,
    'Technician assigned to a pending request (audited; both parties notified).',
  )
  @ApiEnvelopeError(404, 'Service request or technician not found.')
  @ApiEnvelopeError(409, 'Request not pending / technician not verified / unchanged / stale.')
  async assignServiceRequest(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignRequestBody)) body: AssignRequestBody,
  ): Promise<ApiSuccess<Payload>> {
    return { data: await this.operations.assignServiceRequest(admin.id, id, body.technician_id) };
  }

  // --- Review moderation (docs/09 §11) -------------------------------------

  @Get('reviews')
  @AdminRoles('super_admin', 'operations_admin', 'content_admin', 'support_admin')
  @ApiZodQuery(paginationSchema)
  @ApiEnvelopeOk('AdminReviewDto', 200, 'All reviews (moderation queue).')
  async listReviews(
    @Query(new ZodValidationPipe(paginationSchema)) query: { page: number; limit: number },
  ): Promise<ApiSuccess<Payload[]> & { meta: ApiMeta }> {
    const { items, meta } = await this.operations.listReviews(query);
    return { data: items, meta };
  }

  @Post('reviews/:id/remove')
  @HttpCode(200)
  @AdminRoles('super_admin', 'content_admin')
  @ApiEnvelopeOk(
    'AdminReviewRemoveResultDto',
    200,
    'Review removed per policy (audited; metrics recomputed).',
  )
  @ApiEnvelopeError(404, 'Review not found.')
  async removeReview(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(removeReviewBody)) body: RemoveReviewBody,
  ): Promise<ApiSuccess<Payload>> {
    return { data: await this.operations.removeReview(admin.id, id, body.reason) };
  }

  // --- Audit-log read (docs/09 §17) ----------------------------------------

  @Get('audit-logs')
  @AdminRoles('super_admin', 'operations_admin')
  @ApiZodQuery(auditListQuery)
  @ApiEnvelopeOk('AuditLogDto', 200, 'Audit trail (entity-type filter; newest first).')
  async listAuditLogs(
    @Query(new ZodValidationPipe(auditListQuery)) query: AuditListQuery,
  ): Promise<ApiSuccess<Payload[]> & { meta: ApiMeta }> {
    // Map the documented snake_case query onto the service contract.
    const { items, meta } = await this.operations.listAuditLogs({
      page: query.page,
      limit: query.limit,
      entityType: query.entity_type,
    });
    return { data: items, meta };
  }
}
