/**
 * User-facing KYC endpoints. Identity comes from the JWT; the caller's
 * role (technician|merchant) is enforced by the guard and every
 * submission id is ownership-checked server-side. Cross-account ids
 * behave as missing (404).
 *
 * Flow: POST /kyc/submissions -> POST .../documents/upload-url -> PUT
 * the bytes to the returned URL -> POST .../documents/confirm -> POST
 * .../submit. Storage keys are server-generated; clients never choose
 * them, and no response contains a signed GET URL.
 */

import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { CurrentUser, Roles, type RequestUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { ApiEnvelopeError, ApiEnvelopeOk, ApiZodBody } from '../common/openapi/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { KYC_DOCUMENT_TYPES } from '../storage/kyc-validation';

import { KycService } from './kyc.service';

import type {
  KycCreateSubmissionResult,
  KycDocumentConfirmResult,
  KycDocumentUploadGrant,
  KycStatusView,
  KycSubmissionView,
} from './kyc.types';
import type { ApiSuccess } from '@khabir/shared-types';


const kycUploadUrlSchema = z.object({
  type: z.enum(KYC_DOCUMENT_TYPES),
  mime_type: z.string().trim().min(1).max(128),
});
type KycUploadUrlInput = z.infer<typeof kycUploadUrlSchema>;

const kycConfirmSchema = z.object({
  type: z.enum(KYC_DOCUMENT_TYPES),
  storage_key: z.string().trim().min(4).max(512),
});
type KycConfirmInput = z.infer<typeof kycConfirmSchema>;

@ApiTags('kyc')
@ApiBearerAuth('bearer')
@ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
@ApiEnvelopeError(401, 'Missing/malformed token or role mismatch.')
@UseGuards(JwtAuthGuard)
@Roles('technician', 'merchant')
@Controller('kyc')
export class KycController {
  constructor(private readonly kyc: KycService) {}

  /** GET /kyc/status - latest submission + document metadata. */
  @Get('status')
  @ApiEnvelopeOk('KycStatusDto', 200, 'Latest KYC submission with document metadata.')
  async status(@CurrentUser() user: RequestUser): Promise<ApiSuccess<KycStatusView>> {
    return { data: await this.kyc.getStatus(user.id, user.role) };
  }

  /**
   * POST /kyc/submissions - get-or-create the caller's active submission.
   * A rejected previous version yields a new draft with the next version.
   */
  @Post('submissions')
  @HttpCode(200)
  @ApiEnvelopeOk('KycSubmissionCreateDto', 200, 'Active submission reused or new draft created.')
  @ApiEnvelopeError(409, 'Submission state conflict.')
  async createSubmission(
    @CurrentUser() user: RequestUser,
  ): Promise<ApiSuccess<KycCreateSubmissionResult>> {
    return { data: await this.kyc.createOrReuseSubmission(user.id, user.role) };
  }

  /** POST /kyc/submissions/:id/documents/upload-url - presigned PUT grant. */
  @Post('submissions/:id/documents/upload-url')
  @HttpCode(200)
  @ApiZodBody(kycUploadUrlSchema)
  @ApiEnvelopeOk(
    'KycDocumentUploadUrlDto',
    200,
    'Presigned PUT URL + server-generated storage key.',
  )
  @ApiEnvelopeError(404, 'Submission not found or not owned.')
  @ApiEnvelopeError(409, 'Submission is no longer a draft.')
  async requestUploadUrl(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(kycUploadUrlSchema)) body: KycUploadUrlInput,
  ): Promise<ApiSuccess<KycDocumentUploadGrant>> {
    return {
      data: await this.kyc.requestUploadUrl(user.id, user.role, id, body.type, body.mime_type),
    };
  }

  /**
   * POST /kyc/submissions/:id/documents/confirm - validates the uploaded
   * object (HEAD size/MIME + magic bytes) and binds it to the submission.
   */
  @Post('submissions/:id/documents/confirm')
  @HttpCode(200)
  @ApiZodBody(kycConfirmSchema)
  @ApiEnvelopeOk('KycDocumentConfirmDto', 200, 'Document validated and attached.')
  @ApiEnvelopeError(404, 'Submission not found or not owned.')
  @ApiEnvelopeError(409, 'Submission is no longer a draft.')
  @ApiEnvelopeError(400, 'Upload rejected (missing/oversized/non-image content or foreign key).')
  async confirmDocument(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(kycConfirmSchema)) body: KycConfirmInput,
  ): Promise<ApiSuccess<KycDocumentConfirmResult>> {
    return {
      data: await this.kyc.confirmDocument(user.id, user.role, id, body.type, body.storage_key),
    };
  }

  /** POST /kyc/submissions/:id/submit - moves a documented draft to review. */
  @Post('submissions/:id/submit')
  @HttpCode(200)
  @ApiEnvelopeOk('KycSubmissionDto', 200, 'Submission sent for admin review.')
  @ApiEnvelopeError(404, 'Submission not found or not owned.')
  @ApiEnvelopeError(409, 'Submission is no longer a draft.')
  @ApiEnvelopeError(400, 'Required documents are missing.')
  async submit(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ): Promise<ApiSuccess<KycSubmissionView>> {
    return { data: await this.kyc.submit(user.id, user.role, id) };
  }
}
