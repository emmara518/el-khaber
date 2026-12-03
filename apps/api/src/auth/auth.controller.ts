/**
 * Auth controller. Exposes the authentication endpoints defined in
 * docs/07_API.md §4. Credential-recovery endpoints are `@Public()`; the
 * authenticated change-password endpoint requires a valid access token.
 * Rate limiting is applied per docs/05_TECH_ARCHITECTURE.md §6 and the
 * throttler configuration in the module.
 */


import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type LogoutInput,
  type RefreshInput,
  type RegisterInput,
  type ResetPasswordInput,
  type VerifyEmailInput,
} from '@khabir/shared-validation';
import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { AuthThrottle, CurrentUser, Public, type RequestUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import {
  ApiEnvelopeError,
  ApiEnvelopeOk,
  ApiZodBody,
} from '../common/openapi/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';

import type { ApiSuccess, AuthSessionDto } from '@khabir/shared-types';
import type { Request } from 'express';

// Tighter rate limit on auth-sensitive endpoints per docs/05_TECH_ARCHITECTURE.md §6.


@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(201)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(registerSchema))
  @ApiZodBody(registerSchema)
  @ApiEnvelopeOk('AuthSessionDto', 201, 'Account created; session issued.')
  @ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
  @ApiEnvelopeError(409, 'Phone or email already in use (canonical error envelope).')
  register(
    @Body() body: RegisterInput,
    @Req() req: Request,
  ): Promise<ApiSuccess<AuthSessionDto>> {
    return this.auth
      .register(body, { userAgent: req.headers['user-agent'], ipAddress: req.ip })
      .then((data) => ({ data }));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(loginSchema))
  @ApiZodBody(loginSchema)
  @ApiEnvelopeOk('AuthSessionDto', 200, 'Session issued.')
  @ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
  @ApiEnvelopeError(401, 'Invalid credentials (canonical error envelope).')
  @ApiEnvelopeError(429, 'Login locked after repeated failures (Retry-After header; canonical envelope).')
  login(
    @Body() body: LoginInput,
    @Req() req: Request,
  ): Promise<ApiSuccess<AuthSessionDto>> {
    return this.auth
      .login(body, { userAgent: req.headers['user-agent'], ipAddress: req.ip })
      .then((data) => ({ data }));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(refreshSchema))
  @ApiZodBody(refreshSchema)
  @ApiEnvelopeOk('AuthSessionDto', 200, 'Rotated session issued.')
  @ApiEnvelopeError(401, 'Invalid, expired, or replayed refresh token.')
  refresh(
    @Body() body: RefreshInput,
    @Req() req: Request,
  ): Promise<ApiSuccess<AuthSessionDto>> {
    return this.auth
      .refresh(body.refreshToken, { userAgent: req.headers['user-agent'], ipAddress: req.ip })
      .then((data) => ({ data }));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @UsePipes(new ZodValidationPipe(logoutSchema))
  @ApiZodBody(logoutSchema)
  @ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
  async logout(@Body() body: LogoutInput): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }

  @Post('change-password')
  @HttpCode(204)
  @AuthThrottle()
  @UseGuards(JwtAuthGuard)
  @ApiZodBody(changePasswordSchema)
  @ApiBearerAuth('bearer')
  @ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
  @ApiEnvelopeError(401, 'Missing/invalid access token or wrong current password.')
  async changePassword(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(changePasswordSchema))
    body: { current_password: string; new_password: string },
  ): Promise<void> {
    await this.auth.changePassword(user.id, {
      currentPassword: body.current_password,
      newPassword: body.new_password,
    });
  }

  @Public()
  @Post('verify-email')
  @HttpCode(200)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(verifyEmailSchema))
  @ApiZodBody(verifyEmailSchema)
  @ApiEnvelopeOk('VerifiedEmailDto', 200, 'Pending email change verified.')
  @ApiEnvelopeError(401, 'Invalid, expired, or already-used verification token.')
  async verifyEmail(
    @Body() body: VerifyEmailInput,
  ): Promise<ApiSuccess<{ verified: true }>> {
    await this.auth.verifyEmailToken(body.token);
    return { data: { verified: true } };
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(202)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(forgotPasswordSchema))
  @ApiZodBody(forgotPasswordSchema)
  @ApiEnvelopeOk('AcceptedDto', 202, 'Always 202; never reveals account state.')
  @ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
  async resendVerification(
    @Body() body: ForgotPasswordInput,
  ): Promise<ApiSuccess<{ accepted: true }>> {
    await this.auth.resendSignupVerification(body.email);
    return { data: { accepted: true } };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(forgotPasswordSchema))
  @ApiZodBody(forgotPasswordSchema)
  @ApiEnvelopeOk('AcceptedDto', 202, 'Always 202; never reveals whether the account exists.')
  @ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
  async forgotPassword(
    @Body() _body: ForgotPasswordInput,
  ): Promise<ApiSuccess<{ accepted: true }>> {
    // Issue a reset token (or no-op if the contact channel is unknown).
    // The HTTP response intentionally reveals NOTHING about whether a
    // user matched, whether a token was issued, or anything about the
    // token itself. Notification delivery is a separate concern handled
    // by the future notification adapter which will receive the raw
    // token from the service layer (see PasswordResetService).
    await this.passwordReset.requestReset(_body);
    return { data: { accepted: true } };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(204)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(resetPasswordSchema))
  @ApiZodBody(resetPasswordSchema)
  @ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
  @ApiEnvelopeError(401, 'Invalid, expired, or already-used reset token.')
  async resetPassword(@Body() body: ResetPasswordInput): Promise<void> {
    await this.passwordReset.consumeReset({
      token: body.token,
      newPassword: body.password,
    });
  }
}
