/**
 * Web-session controller edge cases (non-database).
 *
 * A refresh request without the HttpOnly session cookie must be a real
 * 401 from the canonical error contract — not a 200 response carrying an
 * error envelope. The CSRF nonce must be as persistent as the session
 * cookie so a browser restart can still rotate it.
 */

process.env['NODE_ENV'] = 'test';
process.env['API_GLOBAL_PREFIX'] = 'api/v1';
process.env['CORS_ORIGINS'] = 'https://web.khabir.test';
process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-test-access-secret-32';
process.env['ADMIN_JWT_ACCESS_SECRET'] = 'test-admin-secret-test-admin-secret-32';
process.env['JWT_REFRESH_TTL'] = '2592000';

import { describe, expect, it, vi } from 'vitest';

import { WebAuthController } from '../src/auth/web-auth.controller';
import { AuthRequiredException } from '../src/common/errors';

import type { AuthService } from '../src/auth/auth.service';
import type { AuthSessionDto } from '@khabir/shared-types';
import type { Request, Response } from 'express';

const ORIGIN = 'https://web.khabir.test';
const MAX_AGE = 2_592_000_000;

const SESSION = {
  accessToken: 'web-access-token',
  refreshToken: 'web-refresh-token',
  expiresIn: 900,
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    role: 'customer',
    status: 'active',
    phone: null,
    email: 'user@khabir.test',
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

function makeAuth(): AuthService {
  return {
    login: vi.fn(async () => SESSION),
    refresh: vi.fn(),
    logout: vi.fn(),
  } as unknown as AuthService;
}

function makeRes(): { res: Response; cookies: CookieCall[] } {
  const cookies: CookieCall[] = [];
  const res = {
    cookie: (name: string, value: string, options: Record<string, unknown>) => {
      cookies.push({ name, value, options });
      return res;
    },
    clearCookie: vi.fn(),
  } as unknown as Response;
  return { res, cookies };
}

function makeReq(): Request {
  return {
    headers: { origin: ORIGIN, 'x-khabir-csrf': 'csrf-value' },
    cookies: { khabir_csrf: 'csrf-value' },
  } as unknown as Request;
}

describe('web session login cookies', () => {
  it('keeps the HttpOnly session cookie and the CSRF nonce equally persistent', async () => {
    const auth = makeAuth();
    const controller = new WebAuthController(auth);
    const { res, cookies } = makeRes();

    const result = await controller.webLogin(
      { email: 'user@khabir.test', password: 'test-only-password' },
      makeReq(),
      res,
    );

    const sessionCookie = cookies.find((cookie) => cookie.name === 'khabir_session');
    const csrfCookie = cookies.find((cookie) => cookie.name === 'khabir_csrf');
    expect(sessionCookie?.options).toMatchObject({ httpOnly: true, maxAge: MAX_AGE, path: '/' });
    expect(csrfCookie?.options).toMatchObject({ httpOnly: false, maxAge: MAX_AGE, path: '/' });
    expect(result.data).not.toHaveProperty('refreshToken');
  });
});

describe('web session refresh without a cookie', () => {
  it('returns 401 AUTH_REQUIRED instead of a 200 error envelope', async () => {
    const auth = makeAuth();
    const controller = new WebAuthController(auth);
    const req = {
      headers: { origin: ORIGIN, 'x-khabir-csrf': 'csrf-value' },
      cookies: { khabir_csrf: 'csrf-value' },
    } as unknown as Request;

    await expect(controller.webRefresh(req, makeRes().res)).rejects.toBeInstanceOf(
      AuthRequiredException,
    );
    expect(auth.refresh).not.toHaveBeenCalled();
  });
});
