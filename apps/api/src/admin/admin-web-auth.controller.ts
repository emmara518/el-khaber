/**
 * Admin browser-session endpoints (P3-6 remediation).
 *
 * These are the cookie-backed counterparts of `/admin/auth/login|refresh|logout`.
 * They exist for the browser admin console only:
 *
 *   - the refresh token is delivered in an HttpOnly + Secure (production)
 *     cookie and never in the JSON body;
 *   - the access token is returned in the body for in-memory use only;
 *   - refresh/logout require an exact allow-listed Origin and a
 *     double-submit CSRF header;
 *   - the legacy body-token endpoints remain for non-browser tooling and
 *     existing server-to-server tests.
 *
 * The admin authority itself is unchanged: `/admin/*` still verifies the
 * admin JWT secret/issuer/audience and re-reads role, status, and
 * tokenVersion from the database on every request.
 */

import { Body, Controller, HttpCode, Post, Req, Res, UsePipes } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { assertAllowedWebOrigin } from '../auth/web-session-cookie';
import { AuthThrottle, Public } from '../common/decorators';
import { AuthRequiredException } from '../common/errors';
import { ApiEnvelopeError, ApiEnvelopeOk, ApiZodBody } from '../common/openapi/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

import {
  adminLoginSchema,
  adminMfaVerifySchema,
  type AdminLoginInput,
  type AdminMfaVerifyInput,
} from './admin-auth.schemas';
import { AdminAuthService, type AdminMfaChallengeDto } from './admin-auth.service';
import {
  assertAdminSessionCsrf,
  clearAdminSessionCookies,
  createAdminSessionCsrfToken,
  getAdminSessionRefreshToken,
  setAdminSessionCookies,
} from './admin-session-cookie';

import type { AuthSessionDto } from '@khabir/shared-types';
import type { Request, Response } from 'express';

interface AdminBrowserSessionDto {
  readonly accessToken: string;
  readonly csrfToken: string;
  readonly expiresIn: number;
  readonly user: AuthSessionDto['user'];
}

function metadata(req: Request): { userAgent?: string; ipAddress?: string } {
  return {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  };
}

@ApiTags('admin-auth')
@Controller('admin/auth/web/session')
export class AdminWebAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(adminLoginSchema))
  @ApiZodBody(adminLoginSchema)
  @ApiEnvelopeOk('AdminMfaChallengeDto', 200, 'Admin MFA challenge; the browser receives no session cookie until verification.')
  @ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
  @ApiEnvelopeError(401, 'Invalid credentials.')
  @ApiEnvelopeError(403, 'Origin is not allow-listed.')
  @ApiEnvelopeError(429, 'Login locked after repeated failures (Retry-After header; canonical envelope).')
  async login(
    @Body() body: AdminLoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ data: AdminBrowserSessionDto | AdminMfaChallengeDto }> {
    assertAllowedWebOrigin(req);
    const result = await this.auth.login(body, metadata(req));
    if ('mfaRequired' in result) {
      res.setHeader('Cache-Control', 'no-store');
      return { data: result };
    }
    return this.issueBrowserSession(res, result);
  }

  @Public()
  @Post('mfa/verify')
  @HttpCode(200)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(adminMfaVerifySchema))
  @ApiZodBody(adminMfaVerifySchema)
  @ApiEnvelopeOk('AdminBrowserSessionDto', 200, 'Admin browser session established after MFA verification.')
  @ApiEnvelopeError(401, 'Invalid or expired MFA challenge/code.')
  @ApiEnvelopeError(403, 'Origin is not allow-listed.')
  async verifyMfa(
    @Body() body: AdminMfaVerifyInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ data: AdminBrowserSessionDto }> {
    assertAllowedWebOrigin(req);
    const session = await this.auth.verifyMfa(body.challengeToken, body.code, metadata(req));
    return this.issueBrowserSession(res, session);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @AuthThrottle()
  @ApiEnvelopeOk('AdminBrowserSessionDto', 200, 'Admin browser session refreshed.')
  @ApiEnvelopeError(401, 'Missing, expired, or replayed session cookie.')
  @ApiEnvelopeError(403, 'Origin or CSRF validation failed.')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ data: AdminBrowserSessionDto }> {
    assertAllowedWebOrigin(req);
    assertAdminSessionCsrf(req);

    const refreshToken = getAdminSessionRefreshToken(req);
    if (refreshToken === null) {
      clearAdminSessionCookies(res);
      throw new AuthRequiredException('Admin session cookie missing');
    }

    try {
      const session = await this.auth.refresh(refreshToken, metadata(req));
      return this.issueBrowserSession(res, session);
    } catch (error) {
      // A dead/rotated/replayed cookie must not stay in the browser: the
      // next request would fail the same way. The error still surfaces as
      // the canonical 401 envelope.
      clearAdminSessionCookies(res);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @AuthThrottle()
  @ApiEnvelopeError(403, 'Origin or CSRF validation failed.')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    assertAllowedWebOrigin(req);
    assertAdminSessionCsrf(req);
    const refreshToken = getAdminSessionRefreshToken(req);
    try {
      if (refreshToken !== null) {
        await this.auth.logout(refreshToken);
      }
    } finally {
      clearAdminSessionCookies(res);
    }
  }

  private issueBrowserSession(
    res: Response,
    session: AuthSessionDto,
  ): { data: AdminBrowserSessionDto } {
    const csrfToken = createAdminSessionCsrfToken();
    setAdminSessionCookies(res, session.refreshToken, csrfToken);
    // Authentication responses carry credentials: never cache them.
    res.setHeader('Cache-Control', 'no-store');
    return {
      data: {
        accessToken: session.accessToken,
        csrfToken,
        expiresIn: session.expiresIn,
        user: session.user,
      },
    };
  }
}

