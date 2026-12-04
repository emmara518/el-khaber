/**
 * ADMIN KYC review endpoints. Admin authority only (@AuthKind('admin')),
 * limited to the roles that already own verification decisions
 * (super_admin, operations_admin). Storage keys never leave the server;
 * document bytes are issued as short-lived presigned GETs and audited.
 */

import { paginationSchema } from '@khabir/shared-validation';
import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { AdminRoles, AuthKind, CurrentUser, type RequestUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { ApiEnvelopeError, ApiEnvelopeOk, ApiZodBody, ApiZodQuery } from '../common/openapi/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { KYC_ROLES } from '../storage/kyc-validation';

import { KycAdminService } from './kyc-admin.service';

import type {
  AdminKycDecisionResult,
  AdminKycDocumentUrl,
  AdminKycSubmissionDetail,
  AdminKycSubmissionListItem,
} from './kyc.types';
import type { ApiMeta, ApiSuccess } from '@khabir/shared-types';


const KYC_STATUSES = ['draft', 'pending', 'approved', 'rejected'] as const;

const adminKycListQuery = paginationSchema.extend({
  status: z.enum(KYC_STATUSES).optional(),
  role: z.enum(KYC_ROLES).optional(),
});
type AdminKycListQueryInput = z.infer<typeof adminKycListQuery>;

const kycRejectSchema = z.object({
  reason: z.string().trim().min(4).max(500),
});
type KycRejectInput = z.infer<typeof kycRejectSchema>;

@ApiTags('admin-kyc')
@ApiBearerAuth('bearer')
@ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
@ApiEnvelopeError(401, 'Admin authority required.')
@UseGuards(JwtAuthGuard)
@AuthKind('admin')
@Controller('admin/kyc')
export class AdminKycController {
  constructor(private readonly kyc: KycAdminService) {}

  /** GET /admin/kyc/submissions - paginated review queue. */
  @Get('submissions')
  @AdminRoles('super_admin', 'operations_admin')
  @ApiZodQuery(adminKycListQuery)
  @ApiEnvelopeOk('AdminKycSubmissionDto', 200, 'KYC submissions (filtered, paginated).')
  async listSubmissions(
    @Query(new ZodValidationPipe(adminKycListQuery)) query: AdminKycListQueryInput,
  ): Promise<ApiSuccess<AdminKycSubmissionListItem[]> & { meta: ApiMeta }> {
    const { items, meta } = await this.kyc.listSubmissions(query);
    return { data: items, meta };
  }

  /** GET /admin/kyc/submissions/:id - submission detail + document metadata. */
  @Get('submissions/:id')
  @AdminRoles('super_admin', 'operations_admin')
  @ApiEnvelopeOk('AdminKycSubmissionDetailDto', 200, 'KYC submission detail (metadata only).')
  @ApiEnvelopeError(404, 'Submission not found.')
  async getSubmission(
    @Param('id') id: string,
  ): Promise<ApiSuccess<AdminKycSubmissionDetail>> {
    return { data: await this.kyc.getSubmission(id) };
  }

  /** GET /admin/kyc/documents/:id/url - short-lived presigned GET (audited). */
  @Get('documents/:id/url')
  @AdminRoles('super_admin', 'operations_admin')
  @ApiEnvelopeOk('KycDocumentUrlDto', 200, 'Short-lived presigned GET for one document (audited).')
  @ApiEnvelopeError(404, 'Document not found or not confirmed.')
  async getDocumentUrl(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
  ): Promise<ApiSuccess<AdminKycDocumentUrl>> {
    return { data: await this.kyc.getDocumentUrl(admin.id, id) };
  }

  /** POST /admin/kyc/submissions/:id/approve - approve + verify profile. */
  @Post('submissions/:id/approve')
  @HttpCode(200)
  @AdminRoles('super_admin', 'operations_admin')
  @ApiEnvelopeOk('AdminKycDecisionDto', 200, 'Submission approved; profile marked verified.')
  @ApiEnvelopeError(404, 'Submission not found.')
  @ApiEnvelopeError(409, 'Submission is not pending review.')
  async approve(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
  ): Promise<ApiSuccess<AdminKycDecisionResult>> {
    return { data: await this.kyc.approve(admin.id, id) };
  }

  /** POST /admin/kyc/submissions/:id/reject - reject + mark profile rejected. */
  @Post('submissions/:id/reject')
  @HttpCode(200)
  @AdminRoles('super_admin', 'operations_admin')
  @ApiZodBody(kycRejectSchema)
  @ApiEnvelopeOk('AdminKycDecisionDto', 200, 'Submission rejected; profile marked rejected.')
  @ApiEnvelopeError(404, 'Submission not found.')
  @ApiEnvelopeError(409, 'Submission is not pending review.')
  async reject(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(kycRejectSchema)) body: KycRejectInput,
  ): Promise<ApiSuccess<AdminKycDecisionResult>> {
    return { data: await this.kyc.reject(admin.id, id, body.reason) };
  }
}
