/**
 * Admin browser-session endpoints (P3-6).
 *
 * Non-database tests of the cookie surface: HttpOnly session material,
 * readable double-submit CSRF nonce, exact-origin enforcement, CSRF
 * mismatch rejection, refresh/logout cookie clearing, and the guarantee
 * that the refresh token never appears in the response body.
 */

process.env['NODE_ENV'] = 'test';
process.env['API_GLOBAL_PREFIX'] = 'api/v1';
process.env['CORS_ORIGINS'] = 'https://admin.khabir.test';
process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-test-access-secret-32';
process.env['ADMIN_JWT_ACCESS_SECRET'] = 'test-admin-secret-test-admin-secret-32';
process.env['ADMIN_JWT_ACCESS_TTL'] = '900';
process.env['ADMIN_JWT_REFRESH_TTL'] = '2592000';

import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { AdminAuthService } from '../src/admin/admin-auth.service';
import {
  ADMIN_CSRF_COOKIE,
  ADMIN_CSRF_HEADER,
  ADMIN_SESSION_COOKIE,
  createAdminSessionCsrfToken,
} from '../src/admin/admin-session-cookie';
import { AdminWebAuthController } from '../src/admin/admin-web-auth.controller';
import { AuthInvalidException, AuthRequiredException } from '../src/common/errors';

import type { AuthSessionDto } from '@khabir/shared-types';
import type { Request, Response } from 'express';

const ORIGIN = 'https://admin.khabir.test';
const RAW_REFRESH = 'raw-admin-refresh-token-0123456789abcdef';

const SESSION = {
  accessToken: 'admin-access-token',
  refreshToken: RAW_REFRESH,
  expiresIn: 900,
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    role: 'super_admin',
    status: 'active',
    phone: null,
    email: 'admin@khabir.test',
    phoneVerified: false,
    emailVerified: false,
    emailChangePending: false,
    pendingEmail: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    avatarUrl: null,
  },
} as unknown as AuthSessionDto;

interface CookieCall {
  name: string;
  value: string;
  options: Record<string, unknown>;
}

function makeRes(): {
  res: Response;
  cookies: CookieCall[];
  cleared: { name: string; options: Record<string, unknown> }[];
  headers: Record<string, string>;
} {
  const cookies: CookieCall[] = [];
  const cleared: { name: string; options: Record<string, unknown> }[] = [];
  const headers: Record<string, string> = {};
  const res = {
    cookie: (name: string, value: string, options: Record<string, unknown>) => {
      cookies.push({ name, value, options });
      return res;
    },
    clearCookie: (name: string, options: Record<string, unknown>) => {
      cleared.push({ name, options });
      return res;
    },
    setHeader: (name: string, value: string) => {
      headers[name] = value;
      return res;
    },
  } as unknown as Response;
  return { res, cookies, cleared, headers };
}

function makeReq(
  options: {
    origin?: string;
    cookies?: Record<string, string>;
    headers?: Record<string, string>;
  } = {},
): Request {
  return {
    headers: { origin: options.origin ?? ORIGIN, ...(options.headers ?? {}) },
    cookies: options.cookies ?? {},
  } as unknown as Request;
}

function makeAuth(
  overrides: {
    login?: () => Promise<AuthSessionDto>;
    refresh?: () => Promise<AuthSessionDto>;
    logout?: () => Promise<void>;
  } = {},
): AdminAuthService {
  return {
    login: vi.fn(overrides.login ?? (async () => SESSION)),
    refresh: vi.fn(overrides.refresh ?? (async () => SESSION)),
    logout: vi.fn(overrides.logout ?? (async () => undefined)),
  } as unknown as AdminAuthService;
}

function findCookie(cookies: CookieCall[], name: string): CookieCall | undefined {
  return cookies.find((cookie) => cookie.name === name);
}

describe('admin browser session login', () => {
  it('sets an HttpOnly session cookie and keeps the refresh token out of the body', async () => {
    const auth = makeAuth();
    const controller = new AdminWebAuthController(auth);
    const { res, cookies, headers } = makeRes();

    const result = await controller.login(
      { email: 'admin@khabir.test', password: 'test-only-password' },
      makeReq(),
      res,
    );

    expect(auth.login).toHaveBeenCalledTimes(1);
    const sessionCookie = findCookie(cookies, ADMIN_SESSION_COOKIE);
    const csrfCookie = findCookie(cookies, ADMIN_CSRF_COOKIE);
    expect(sessionCookie?.value).toBe(RAW_REFRESH);
    expect(sessionCookie?.options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/api/v1/admin',
      maxAge: 2_592_000_000,
    });
    expect(csrfCookie?.options).toMatchObject({
      httpOnly: false,
      sameSite: 'lax',
      secure: false,
      path: '/api/v1/admin',
      maxAge: 2_592_000_000,
    });
    expect(typeof csrfCookie?.value).toBe('string');
    expect(csrfCookie?.value).toHaveLength(48);

    expect(result.data.accessToken).toBe(SESSION.accessToken);
    expect(result.data.csrfToken).toBe(csrfCookie?.value);
    expect(result.data.user).toBe(SESSION.user);
    expect(result.data).not.toHaveProperty('refreshToken');
    expect(headers['Cache-Control']).toBe('no-store');
  });

  it('rejects a non allow-listed origin before authenticating', async () => {
    const auth = makeAuth();
    const controller = new AdminWebAuthController(auth);
    const { res } = makeRes();

    await expect(
      controller.login(
        { email: 'admin@khabir.test', password: 'test-only-password' },
        makeReq({ origin: 'https://attacker.test' }),
        res,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(auth.login).not.toHaveBeenCalled();
  });
});

describe('admin browser session refresh', () => {
  it('requires a CSRF header matching the CSRF cookie', async () => {
    const auth = makeAuth();
    const controller = new AdminWebAuthController(auth);
    const req = makeReq({
      cookies: { [ADMIN_SESSION_COOKIE]: RAW_REFRESH, [ADMIN_CSRF_COOKIE]: 'csrf-value' },
    });
    const { res } = makeRes();

    await expect(controller.refresh(req, res)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.refresh(
        makeReq({
          cookies: { [ADMIN_SESSION_COOKIE]: RAW_REFRESH, [ADMIN_CSRF_COOKIE]: 'csrf-value' },
          headers: { [ADMIN_CSRF_HEADER]: 'different-value' },
        }),
        res,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(auth.refresh).not.toHaveBeenCalled();
  });

  it('rotates the cookie session and returns only an in-memory access token', async () => {
    const auth = makeAuth();
    const controller = new AdminWebAuthController(auth);
    const req = makeReq({
      cookies: { [ADMIN_SESSION_COOKIE]: RAW_REFRESH, [ADMIN_CSRF_COOKIE]: 'csrf-value' },
      headers: { [ADMIN_CSRF_HEADER]: 'csrf-value' },
    });
    const { res, cookies } = makeRes();

    const result = await controller.refresh(req, res);

    expect(auth.refresh).toHaveBeenCalledWith(RAW_REFRESH, expect.any(Object));
    expect(findCookie(cookies, ADMIN_SESSION_COOKIE)?.value).toBe(RAW_REFRESH);
    expect(findCookie(cookies, ADMIN_CSRF_COOKIE)?.value).toHaveLength(48);
    expect(result.data).not.toHaveProperty('refreshToken');
  });

  it('rejects a missing session cookie with 401 and clears both cookies', async () => {
    const auth = makeAuth();
    const controller = new AdminWebAuthController(auth);
    const req = makeReq({
      cookies: { [ADMIN_CSRF_COOKIE]: 'csrf-value' },
      headers: { [ADMIN_CSRF_HEADER]: 'csrf-value' },
    });
    const { res, cleared } = makeRes();

    await expect(controller.refresh(req, res)).rejects.toBeInstanceOf(AuthRequiredException);
    expect(auth.refresh).not.toHaveBeenCalled();
    expect(cleared.map((cookie) => cookie.name).sort()).toEqual(
      [ADMIN_CSRF_COOKIE, ADMIN_SESSION_COOKIE].sort(),
    );
  });

  it('clears both cookies when the refresh token is rejected', async () => {
    const auth = makeAuth({
      refresh: async () => {
        throw new AuthInvalidException('Invalid refresh token');
      },
    });
    const controller = new AdminWebAuthController(auth);
    const req = makeReq({
      cookies: { [ADMIN_SESSION_COOKIE]: RAW_REFRESH, [ADMIN_CSRF_COOKIE]: 'csrf-value' },
      headers: { [ADMIN_CSRF_HEADER]: 'csrf-value' },
    });
    const { res, cleared } = makeRes();

    await expect(controller.refresh(req, res)).rejects.toBeInstanceOf(AuthInvalidException);
    expect(cleared.map((cookie) => cookie.name).sort()).toEqual(
      [ADMIN_CSRF_COOKIE, ADMIN_SESSION_COOKIE].sort(),
    );
  });
});

describe('admin browser session logout', () => {
  it('revokes the cookie session and clears both cookies', async () => {
    const auth = makeAuth();
    const controller = new AdminWebAuthController(auth);
    const req = makeReq({
      cookies: { [ADMIN_SESSION_COOKIE]: RAW_REFRESH, [ADMIN_CSRF_COOKIE]: 'csrf-value' },
      headers: { [ADMIN_CSRF_HEADER]: 'csrf-value' },
    });
    const { res, cleared } = makeRes();

    await controller.logout(req, res);
    expect(auth.logout).toHaveBeenCalledWith(RAW_REFRESH);
    expect(cleared.map((cookie) => cookie.name).sort()).toEqual(
      [ADMIN_CSRF_COOKIE, ADMIN_SESSION_COOKIE].sort(),
    );
  });

  it('clears cookies even when no refresh cookie is present', async () => {
    const auth = makeAuth();
    const controller = new AdminWebAuthController(auth);
    const req = makeReq({
      cookies: { [ADMIN_CSRF_COOKIE]: 'csrf-value' },
      headers: { [ADMIN_CSRF_HEADER]: 'csrf-value' },
    });
    const { res, cleared } = makeRes();

    await controller.logout(req, res);
    expect(auth.logout).not.toHaveBeenCalled();
    expect(cleared).toHaveLength(2);
  });
});

describe('admin CSRF token generation', () => {
  it('issues a 48-character random hex nonce', () => {
    const first = createAdminSessionCsrfToken();
    const second = createAdminSessionCsrfToken();
    expect(first).toMatch(/^[0-9a-f]{48}$/u);
    expect(second).toMatch(/^[0-9a-f]{48}$/u);
    expect(first).not.toBe(second);
  });
});
