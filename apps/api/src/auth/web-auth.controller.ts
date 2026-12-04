import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from '@khabir/shared-validation';
import { Body, Controller, HttpCode, Post, Req, Res, UsePipes } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { AuthThrottle, Public } from '../common/decorators';
import { ApiEnvelopeError } from '../common/openapi/decorators';
import { AuthRequiredException } from '../common/errors';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

import { AuthService } from './auth.service';
import {
  assertAllowedWebOrigin,
  assertWebSessionCsrf,
  clearWebSessionCookies,
  createWebSessionCsrfToken,
  getWebSessionRefreshToken,
  setWebSessionCookies,
} from './web-session-cookie';

import type { AuthSessionDto } from '@khabir/shared-types';
import type { Request, Response } from 'express';

@ApiTags('auth')
@Controller('auth/web/session')
export class WebAuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(201)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(loginSchema))
  @ApiEnvelopeError(429, 'Login locked after repeated failures (Retry-After header; canonical envelope).')
  webLogin(
    @Body() body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertAllowedWebOrigin(req);
    return this.issueSession(body, req, res, 'login');
  }

  @Public()
  @Post('register')
  @HttpCode(201)
  @AuthThrottle()
  @UsePipes(new ZodValidationPipe(registerSchema))
  webRegister(
    @Body() body: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertAllowedWebOrigin(req);
    return this.issueSession(body, req, res, 'register');
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @AuthThrottle()
  webRefresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    assertAllowedWebOrigin(req);
    assertWebSessionCsrf(req);
    return this.rotateSession(res, req);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @AuthThrottle()
  async webLogout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    assertAllowedWebOrigin(req);
    assertWebSessionCsrf(req);
    await this.blogout(res, req);
  }

  private async issueSession(
    body: LoginInput | RegisterInput,
    req: Request,
    res: Response,
    kind: 'login' | 'register',
  ) {
    const result: AuthSessionDto =
      kind === 'login'
        ? await this.auth.login(body as LoginInput, {
            ipAddress: req.ip ?? undefined,
            userAgent: req.headers['user-agent'] ?? undefined,
          })
        : await this.auth.register(body as RegisterInput, {
            ipAddress: req.ip ?? undefined,
            userAgent: req.headers['user-agent'] ?? undefined,
          });
    const csrfToken = createWebSessionCsrfToken();
    setWebSessionCookies(res, result.refreshToken, csrfToken);
    return {
      data: {
        accessToken: result.accessToken,
        csrfToken,
        expiresIn: result.expiresIn,
        user: result.user,
      },
    };
  }

  private async rotateSession(res: Response, req: Request) {
    const token = getWebSessionRefreshToken(req);
    if (token === null) {
      // Canonical error contract: a missing session cookie is a 401, not a
      // 200 response carrying an error envelope.
      throw new AuthRequiredException('HttpOnly session cookie missing');
    }
    const result = await this.auth.refresh(token, {
      ipAddress: req.ip ?? undefined,
      userAgent: req.headers['user-agent'] ?? undefined,
    });
    const csrfToken = createWebSessionCsrfToken();
    setWebSessionCookies(res, result.refreshToken, csrfToken);
    return {
      data: {
        accessToken: result.accessToken,
        csrfToken,
        expiresIn: result.expiresIn,
        user: result.user,
      },
    };
  }

  private async blogout(res: Response, req: Request): Promise<void> {
    const token = getWebSessionRefreshToken(req);
    if (token !== null) {
      await this.auth.logout(token);
    }
    clearWebSessionCookies(res);
  }
}
