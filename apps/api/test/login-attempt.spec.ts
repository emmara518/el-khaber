import { JwtService } from '@nestjs/jwt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminAuthService } from '../src/admin/admin-auth.service';
import { AuthService } from '../src/auth/auth.service';
import { hashPassword } from '../src/auth/password';
import { LoginAttemptGuard } from '../src/auth/login-attempt.guard';
import { SharedStoreLoginAttemptGuard } from '../src/common/rate-limit/shared-store-login-attempt.guard';
import { RateLimitService } from '../src/common/rate-limit/rate-limit.service';
import { AuthInvalidException, LoginLockedException } from '../src/common/errors';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { createFakePrisma } from './fake-prisma';

import type { PrismaService } from '../src/database/prisma.service';

/**
 * Unit tests for the failed-login attempt protection (Task 10D Â§6).
 * Semantics: bounded failures -> temporary lock -> automatic expiry,
 * scoped to the (identifier, ip) PAIR.
 */

describe('login attempt guard', () => {
  beforeEach(() => {
    // getConfig() requires these to be present (it is called by the guard).
    process.env['NODE_ENV'] = 'test';
    process.env['DATABASE_URL'] = process.env['DATABASE_URL'] ?? 'postgresql://test/test';
    process.env['JWT_ACCESS_SECRET'] = process.env['JWT_ACCESS_SECRET'] ?? 'test-access-secret-test-access-secret-32';
    process.env['ADMIN_JWT_ACCESS_SECRET'] =
      process.env['ADMIN_JWT_ACCESS_SECRET'] ?? 'test-admin-secret-test-admin-secret-32';
    process.env['AUTH_MAX_FAILED_LOGINS'] = '3';
    process.env['AUTH_FAILURE_LOCK_SECONDS'] = '60';
    // Clear the cached config so the new thresholds apply.
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete process.env['AUTH_MAX_FAILED_LOGINS'];
    delete process.env['AUTH_FAILURE_LOCK_SECONDS'];
  });

  async function makeGuard(): Promise<LoginAttemptGuard> {
    // Dynamic import AFTER resetModules so getConfig() picks up the
    // test's threshold environment.
    const { LoginAttemptGuard: Fresh } = await import('../src/auth/login-attempt.guard');
    return new Fresh();
  }

  it('does not lock before the threshold is reached', async () => {
    const guard = await makeGuard();
    expect(guard.isLocked('user@example.com', '1.1.1.1')).toBe(false);
    guard.recordFailure('user@example.com', '1.1.1.1');
    guard.recordFailure('user@example.com', '1.1.1.1');
    expect(guard.isLocked('user@example.com', '1.1.1.1')).toBe(false);
  });

  it('locks at the threshold and rejects even correct credentials', async () => {
    const guard = await makeGuard();
    guard.recordFailure('user@example.com', '1.1.1.1');
    guard.recordFailure('user@example.com', '1.1.1.1');
    guard.recordFailure('user@example.com', '1.1.1.1');
    expect(guard.isLocked('user@example.com', '1.1.1.1')).toBe(true);
  });

  it('auto-expires the lock (no permanent lockout / no DoS vector)', async () => {
    vi.useFakeTimers();
    const guard = await makeGuard();
    for (let i = 0; i < 3; i += 1) {
      guard.recordFailure('user@example.com', '1.1.1.1');
    }
    expect(guard.isLocked('user@example.com', '1.1.1.1')).toBe(true);
    vi.advanceTimersByTime(61_000);
    expect(guard.isLocked('user@example.com', '1.1.1.1')).toBe(false);
  });

  it('scopes the lock to the (identifier, ip) pair â€” third parties cannot lock victims out', async () => {
    const guard = await makeGuard();
    for (let i = 0; i < 5; i += 1) {
      // Attacker hammers a victim's identifier from a different IP.
      guard.recordFailure('victim@example.com', '9.9.9.9');
    }
    expect(guard.isLocked('victim@example.com', '9.9.9.9')).toBe(true);
    // The victim from their own IP is unaffected.
    expect(guard.isLocked('victim@example.com', '10.0.0.2')).toBe(false);
  });

  it('a successful login clears the bounded window', async () => {
    const guard = await makeGuard();
    guard.recordFailure('user@example.com', '1.1.1.1');
    guard.recordFailure('user@example.com', '1.1.1.1');
    guard.recordSuccess('user@example.com', '1.1.1.1');
    guard.recordFailure('user@example.com', '1.1.1.1');
    guard.recordFailure('user@example.com', '1.1.1.1');
    expect(guard.isLocked('user@example.com', '1.1.1.1')).toBe(false);
  });

  it('tracks different identifiers independently', async () => {
    const guard = await makeGuard();
    for (let i = 0; i < 3; i += 1) {
      guard.recordFailure('a@example.com', '1.1.1.1');
    }
    expect(guard.isLocked('a@example.com', '1.1.1.1')).toBe(true);
    expect(guard.isLocked('b@example.com', '1.1.1.1')).toBe(false);
  });
});

describe('SharedStoreLoginAttemptGuard', () => {
  function makeSharedGuard(): SharedStoreLoginAttemptGuard {
    const prisma = createFakePrisma();
    const rateLimit = new RateLimitService(prisma as never);
    return new SharedStoreLoginAttemptGuard(rateLimit);
  }

  beforeEach(() => {
    process.env['NODE_ENV'] = 'test';
    process.env['DATABASE_URL'] = process.env['DATABASE_URL'] ?? 'postgresql://test/test';
    process.env['JWT_ACCESS_SECRET'] = process.env['JWT_ACCESS_SECRET'] ?? 'test-access-secret-test-access-secret-32';
    process.env['ADMIN_JWT_ACCESS_SECRET'] =
      process.env['ADMIN_JWT_ACCESS_SECRET'] ?? 'test-admin-secret-test-admin-secret-32';
    process.env['RATE_LIMIT_TTL'] = '60';
    process.env['RATE_LIMIT_MAX'] = '1000';
    process.env['AUTH_RATE_LIMIT_MAX'] = '1000';
    vi.resetModules();
  });

  it('isLocked returns false when no failures recorded', async () => {
    const guard = makeSharedGuard();
    await expect(guard.isLocked('user@example.com', '1.1.1.1')).resolves.toBe(false);
  });

  it('isLocked returns false when under the limit', async () => {
    const guard = makeSharedGuard();
    await guard.recordFailure('user@example.com', '1.1.1.1');
    await guard.recordFailure('user@example.com', '1.1.1.1');
    await expect(guard.isLocked('user@example.com', '1.1.1.1')).resolves.toBe(false);
  });

  it('isLocked returns true when limit exceeded', async () => {
    const guard = makeSharedGuard();
    for (let i = 0; i < 6; i += 1) {
      await guard.recordFailure('user@example.com', '1.1.1.1');
    }
    await expect(guard.isLocked('user@example.com', '1.1.1.1')).resolves.toBe(true);
  });

  it('recordSuccess resets the failure counter', async () => {
    const guard = makeSharedGuard();
    await guard.recordFailure('user@example.com', '1.1.1.1');
    await guard.recordFailure('user@example.com', '1.1.1.1');
    await guard.recordSuccess('user@example.com', '1.1.1.1');
    await expect(guard.isLocked('user@example.com', '1.1.1.1')).resolves.toBe(false);
  });

  it('scopes the lock to the (identifier, ip) pair', async () => {
    const guard = makeSharedGuard();
    for (let i = 0; i < 6; i += 1) {
      await guard.recordFailure('victim@example.com', '9.9.9.9');
    }
    await expect(guard.isLocked('victim@example.com', '9.9.9.9')).resolves.toBe(true);
    await expect(guard.isLocked('victim@example.com', '10.0.0.2')).resolves.toBe(false);
  });

  it('the per-IP budget covers every identifier on that host', async () => {
    const guard = makeSharedGuard();
    for (let i = 0; i < 6; i += 1) {
      await guard.recordFailure('a@example.com', '1.1.1.1');
    }
    await expect(guard.isLocked('a@example.com', '1.1.1.1')).resolves.toBe(true);
    // Same host, different account: blocked by the IP budget.
    await expect(guard.isLocked('b@example.com', '1.1.1.1')).resolves.toBe(true);
    // Different host, different account: not blocked.
    await expect(guard.isLocked('b@example.com', '2.2.2.2')).resolves.toBe(false);
  });

  it('uses composite key identifier|ip', async () => {
    const prisma = createFakePrisma();
    const rateLimit = new RateLimitService(prisma as never);
    const spy = vi.spyOn(rateLimit, 'checkLimit');
    const sharedGuard = new SharedStoreLoginAttemptGuard(rateLimit);
    await sharedGuard.recordFailure('user@example.com', '1.1.1.1');
    expect(spy).toHaveBeenCalledWith('login', 'user:user@example.com|1.1.1.1');
  });

  it('keeps user and admin account lock buckets separate', async () => {
    const prisma = createFakePrisma();
    const rateLimit = new RateLimitService(prisma as never);
    const check = vi.spyOn(rateLimit, 'checkLimit');
    const peek = vi.spyOn(rateLimit, 'peekLimit');
    const sharedGuard = new SharedStoreLoginAttemptGuard(rateLimit);

    await sharedGuard.recordFailure('shared@example.com', '1.1.1.1', 'user');
    await sharedGuard.isLocked('shared@example.com', '1.1.1.1', 'admin');

    expect(check).toHaveBeenCalledWith('login-user', 'user:shared@example.com');
    expect(peek).toHaveBeenCalledWith('login-user', 'admin:shared@example.com');
  });
});

// -----------------------------------------------------------------------------
// F-1: the honest lockout signal. A locked (identifier, ip) pair — or a
// locked per-IP / per-account budget — responds with 429 RATE_LIMITED,
// an Arabic actionable message, and a Retry-After header, instead of
// masquerading as AUTH_INVALID "Invalid credentials" (which presented a
// correct-password login as a wrong-password login for the whole lock
// window). Thresholds, budgets, and lock durations are UNCHANGED.
// Enumeration safety is preserved: unknown identifiers accumulate
// failures identically, so the 429 never reveals whether an account
// exists.
// -----------------------------------------------------------------------------

describe('SharedStoreLoginAttemptGuard.lockedRetryAfterSeconds (F-1)', () => {
  beforeEach(() => {
    process.env['NODE_ENV'] = 'test';
    process.env['DATABASE_URL'] = process.env['DATABASE_URL'] ?? 'postgresql://test/test';
    process.env['JWT_ACCESS_SECRET'] = process.env['JWT_ACCESS_SECRET'] ?? 'test-access-secret-test-access-secret-32';
    process.env['ADMIN_JWT_ACCESS_SECRET'] =
      process.env['ADMIN_JWT_ACCESS_SECRET'] ?? 'test-admin-secret-test-admin-secret-32';
    process.env['RATE_LIMIT_TTL'] = '60';
    process.env['RATE_LIMIT_MAX'] = '1000';
    process.env['AUTH_RATE_LIMIT_MAX'] = '1000';
  });

  function makeSharedGuard(): SharedStoreLoginAttemptGuard {
    const prisma = createFakePrisma();
    const rateLimit = new RateLimitService(prisma as never);
    return new SharedStoreLoginAttemptGuard(rateLimit);
  }

  it('returns null when the (identifier, ip) pair is not locked', async () => {
    const guard = makeSharedGuard();
    await expect(guard.lockedRetryAfterSeconds('user@example.com', '1.1.1.1')).resolves.toBeNull();
  });

  it('returns null while failures are under the threshold', async () => {
    const guard = makeSharedGuard();
    await guard.recordFailure('user@example.com', '1.1.1.1');
    await guard.recordFailure('user@example.com', '1.1.1.1');
    await expect(guard.lockedRetryAfterSeconds('user@example.com', '1.1.1.1')).resolves.toBeNull();
  });

  it('returns a positive Retry-After for a locked pair', async () => {
    const guard = makeSharedGuard();
    for (let i = 0; i < 6; i += 1) {
      await guard.recordFailure('user@example.com', '1.1.1.1');
    }
    const retryAfter = await guard.lockedRetryAfterSeconds('user@example.com', '1.1.1.1');
    expect(retryAfter).not.toBeNull();
    expect(retryAfter as number).toBeGreaterThan(0);
    expect(Number.isInteger(retryAfter)).toBe(true);
  });

  it('reports a TTL only for the locked scope/pair (no leak to other pairs)', async () => {
    const guard = makeSharedGuard();
    for (let i = 0; i < 6; i += 1) {
      await guard.recordFailure('victim@example.com', '9.9.9.9');
    }
    expect(await guard.lockedRetryAfterSeconds('victim@example.com', '9.9.9.9')).not.toBeNull();
    // A different pair sharing neither identifier nor IP is not locked.
    expect(await guard.lockedRetryAfterSeconds('other@example.com', '2.2.2.2')).toBeNull();
  });

  it('keeps the admin scope separate for the TTL read', async () => {
    const guard = makeSharedGuard();
    for (let i = 0; i < 6; i += 1) {
      await guard.recordFailure('admin@example.com', '1.1.1.1', 'admin');
    }
    expect(await guard.lockedRetryAfterSeconds('admin@example.com', '1.1.1.1', 'admin')).not.toBeNull();
    // The user scope has its own budgets and is unaffected.
    expect(await guard.lockedRetryAfterSeconds('admin@example.com', '1.1.1.1', 'user')).toBeNull();
  });
});

describe('honest login lockout response (F-1)', () => {
  beforeEach(() => {
    process.env['NODE_ENV'] = 'test';
    process.env['DATABASE_URL'] = process.env['DATABASE_URL'] ?? 'postgresql://test/test';
    process.env['JWT_ACCESS_SECRET'] = process.env['JWT_ACCESS_SECRET'] ?? 'test-access-secret-test-access-secret-32';
    process.env['ADMIN_JWT_ACCESS_SECRET'] =
      process.env['ADMIN_JWT_ACCESS_SECRET'] ?? 'test-admin-secret-test-admin-secret-32';
  });

  it('AuthService.login responds 429 RATE_LIMITED with the Arabic message and Retry-After when locked', async () => {
    const prisma = {
      user: { findFirst: vi.fn(), findUnique: vi.fn() },
    } as unknown as PrismaService;
    const service = new AuthService(
      prisma,
      new JwtService(),
      {
        isLocked: vi.fn(async () => true),
        lockedRetryAfterSeconds: vi.fn(async () => 42),
      } as never,
    );

    await expect(
      service.login(
        { email: 'user@example.com', password: 'WhateverPass123' },
        { ipAddress: '1.1.1.1', userAgent: 'vitest' },
      ),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
      message: 'تم إيقاف تسجيل الدخول مؤقتًا بسبب محاولات فاشلة متكررة. حاول بعد دقائق',
      retryAfterSeconds: 42,
    });
    // Short-circuit preserved: a locked attempt never touches the database.
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('locked UNKNOWN identifiers get the identical 429 signal (no existence leak)', async () => {
    const prisma = {
      user: { findFirst: vi.fn(), findUnique: vi.fn() },
    } as unknown as PrismaService;
    const service = new AuthService(
      prisma,
      new JwtService(),
      {
        isLocked: vi.fn(async () => true),
        lockedRetryAfterSeconds: vi.fn(async () => 42),
      } as never,
    );

    // Same constant signal as the known-identifier case: the message and
    // status carry no hint about whether the account exists.
    await expect(
      service.login(
        { email: 'who-knows-if-this-exists@example.com', password: 'WhateverPass123' },
        { ipAddress: '1.1.1.1', userAgent: 'vitest' },
      ),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
      message: 'تم إيقاف تسجيل الدخول مؤقتًا بسبب محاولات فاشلة متكررة. حاول بعد دقائق',
      retryAfterSeconds: 42,
    });
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('an unlocked wrong password still returns 401 AUTH_INVALID and still counts the failure', async () => {
    const recordFailure = vi.fn(async () => undefined);
    const prisma = {
      user: {
        findFirst: vi.fn(async () => ({
          id: 'u1',
          role: 'customer',
          status: 'active',
          passwordHash: await hashPassword('CorrectPass123'),
        })),
      },
    } as unknown as PrismaService;
    const service = new AuthService(
      prisma,
      new JwtService(),
      { isLocked: vi.fn(async () => false), recordFailure } as never,
    );

    await expect(
      service.login(
        { email: 'user@example.com', password: 'WrongPass12345' },
        { ipAddress: '1.1.1.1', userAgent: 'vitest' },
      ),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID', status: 401 });
    expect(recordFailure).toHaveBeenCalledWith('user@example.com', '1.1.1.1');
  });

  it('AdminAuthService.login surfaces the same honest 429 for the admin scope', async () => {
    const prisma = {
      adminUser: { findUnique: vi.fn() },
    } as unknown as PrismaService;
    const isLocked = vi.fn(async (_i: string, _ip: string, scope: string) => scope === 'admin');
    const service = new AdminAuthService(
      prisma,
      new JwtService(),
      {
        isLocked,
        lockedRetryAfterSeconds: vi.fn(async (_i: string, _ip: string, scope: string) =>
          scope === 'admin' ? 30 : null,
        ),
      } as never,
    );

    await expect(
      service.login(
        { email: 'admin@example.com', password: 'WhateverPass123' },
        { ipAddress: '1.1.1.1', userAgent: 'vitest' },
      ),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429, retryAfterSeconds: 30 });
    expect(isLocked).toHaveBeenCalledWith('admin@example.com', '1.1.1.1', 'admin');
    // Locked attempts must not touch the admin store either.
    expect(prisma.adminUser.findUnique).not.toHaveBeenCalled();
  });

  it('the exception filter emits the Retry-After header only when a TTL is present', () => {
    const filter = new ApiExceptionFilter();
    const setHeader = vi.fn();
    const res = {
      setHeader,
      status: vi.fn(() => res),
      json: vi.fn(),
    };
    const req = { method: 'POST', path: '/api/v1/auth/login' };
    const host = {
      switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }),
    } as never;

    filter.catch(new LoginLockedException(42), host);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '42');
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'RATE_LIMITED' }),
      }),
    );

    // No TTL -> no header (e.g. a plain wrong-password 401).
    const setHeaderPlain = vi.fn();
    const resPlain = {
      setHeader: setHeaderPlain,
      status: vi.fn(() => resPlain),
      json: vi.fn(),
    };
    const hostPlain = {
      switchToHttp: () => ({ getResponse: () => resPlain, getRequest: () => req }),
    } as never;
    filter.catch(new AuthInvalidException(), hostPlain);
    expect(setHeaderPlain).not.toHaveBeenCalledWith('Retry-After', expect.anything());
    expect(resPlain.status).toHaveBeenCalledWith(401);
  });
});
