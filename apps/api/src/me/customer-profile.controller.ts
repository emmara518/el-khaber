/**
 * Customer self-service profile endpoints (customer role only).
 *
 * GET   /customer/profile — own profile (created lazily when missing).
 * PATCH /customer/profile — update names / preferred location.
 *
 * Identity comes from the verified JWT — never from body/query. The
 * preferred location must be owned by the caller and not archived.
 */

import {
  customerProfileUpdateSchema,
  type CustomerProfileUpdateInput,
} from '@khabir/shared-validation';
import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser, Roles, type RequestUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { ApiEnvelopeError, ApiEnvelopeOk, ApiZodBody } from '../common/openapi/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

import { CustomerProfileService } from './customer-profile.service';

import type { ApiSuccess, CustomerProfileDto } from '@khabir/shared-types';

@ApiTags('customer')
@ApiBearerAuth('bearer')
@ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
@ApiEnvelopeError(401, 'Missing/malformed token or non-customer role.')
@UseGuards(JwtAuthGuard)
@Roles('customer')
@Controller('customer')
export class CustomerProfileController {
  constructor(private readonly profile: CustomerProfileService) {}

  @Get('profile')
  @ApiEnvelopeOk('CustomerProfileDto', 200, 'Own customer profile (created lazily when absent).')
  async getProfile(@CurrentUser() user: RequestUser): Promise<ApiSuccess<CustomerProfileDto>> {
    return { data: await this.profile.getProfile(user.id) };
  }

  @Patch('profile')
  @ApiZodBody(customerProfileUpdateSchema)
  @ApiEnvelopeOk('CustomerProfileDto', 200, 'Profile updated; creates the profile when absent.')
  @ApiEnvelopeError(404, 'Preferred location not found, not owned, or archived.')
  async updateProfile(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(customerProfileUpdateSchema)) body: CustomerProfileUpdateInput,
  ): Promise<ApiSuccess<CustomerProfileDto>> {
    return { data: await this.profile.updateProfile(user.id, body) };
  }
}
