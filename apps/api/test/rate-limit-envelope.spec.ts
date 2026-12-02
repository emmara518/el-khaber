/**
 * Canonical 429 envelope (perf-remediation P1).
 *
 * Production probe (Issue #33): 53/53 throttled responses surfaced the raw
 * library text — HTTP 429 with `code: "INTERNAL_ERROR"` and the message
 * "ThrottlerException: Too Many Requests" — while the Retry-After header
 * was present 53/53. This suite locks the corrected behavior:
 *   - the general @nestjs/throttler budget maps to the canonical envelope
 *     (429 + RATE_LIMITED + Arabic message, no library text);
 *   - the Retry-After header the guard wrote BEFORE throwing survives the
 *     exception-filter mapping untouched;
 *   - the auth-budget guard (AuthRateLimitGuard) throws the domain
 *     RateLimitedException with the Arabic message and an honest
 *     Retry-After derived from the fixed-window reset;
 *   - string-body HttpExceptions map their status to the canonical code
 *     (a raw 404 no longer reports INTERNAL_ERROR).
 */

import { HttpException, HttpStatus } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import {
  AuthInvalidException,
  LoginLockedException,
  RateLimitedException,
} from '../src/common/errors';
import { AuthRateLimitGuard } from '../src/common/rate-limit/auth-rate-limit.guard';

import type { ArgumentsHost } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

const RATE_LIMITED_MESSAGE_AR = 'تم تجاوز الحد المسموح من الطلبات. حاول بعد قليل';

interface FilterHarness {
  headers: Map<string, string>;
  statuses: number[];
  bodies: Array<{ error?: { code?: string; message?: string } }>;
  catchException(exception: unknown): void;
}

/**
 * Mock response that records headers the way Express does. A test can
 * pre-write headers (like ThrottlerGuard.throwThrottlingException does:
 * `res.header('Retry-After', ...)` BEFORE throwing) and assert they
 * survive the filter.
 */
function createFilterHarness(): FilterHarness {
  const headers = new Map<string, string>();
  const statuses: number[] = [];
  const bodies: Array<{ error?: { code?: string; message?: string } }> = [];
  const res = {
    setHeader: (name: string, value: string) => {
      headers.set(name.toLowerCase(), String(value));
    },
    removeHeader: (name: string) => {
      headers.delete(name.toLowerCase());
    },
    status: (status: number) => {
      statuses.push(status);
      return res;
    },
    json: (body: { error?: { code?: string; message?: string } }) => {
      bodies.push(body);
    },
  };
  const req = { method: 'POST', path: '/api/v1/health' };
  const host = {
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }),
  } as unknown as ArgumentsHost;
  const filter = new ApiExceptionFilter();
  return {
    headers,
    statuses,
    bodies,
    catchException: (exception: unknown) => filter.catch(exception, host),
  };
}

beforeAll(() => {
  process.env['NODE_ENV'] = 'test';
  process.env['DATABASE_URL'] = 'postgresql://test/test';
  process.env['DIRECT_URL'] = 'postgresql://test/test';
  process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-test-access-secret-32';
  process.env['ADMIN_JWT_ACCESS_SECRET'] = 'test-admin-secret-test-admin-secret-32';
});

describe('ApiExceptionFilter 429 mapping (general throttler)', () => {
  it('maps ThrottlerException to 429 RATE_LIMITED with the Arabic message', () => {
    const harness = createFilterHarness();
    harness.catchException(new ThrottlerException());

    expect(harness.statuses).toEqual([429]);
    const error = harness.bodies[0]?.error;
    expect(error?.code).toBe('RATE_LIMITED');
    expect(error?.message).toBe(RATE_LIMITED_MESSAGE_AR);
  });

  it('never leaks the raw "ThrottlerException: Too Many Requests" text', () => {
    const harness = createFilterHarness();
    harness.catchException(new ThrottlerException());

    const raw = JSON.stringify(harness.bodies[0]);
    expect(raw).not.toContain('ThrottlerException');
    expect(raw).not.toContain('Too Many Requests');
  });

  it('preserves the Retry-After header the guard wrote before throwing', () => {
    const harness = createFilterHarness();
    // ThrottlerGuard.throwThrottlingException sets the header on the
    // response BEFORE throwing ThrottlerException (v6.2.1). Reproduce that
    // exact ordering, then run the mapping.
    harness.headers.set('retry-after', '17');
    harness.catchException(new ThrottlerException());

    expect(harness.headers.get('retry-after')).toBe('17');
    expect(harness.statuses).toEqual([429]);
    expect(harness.bodies[0]?.error?.code).toBe('RATE_LIMITED');
  });

  it('does not fabricate a Retry-After when the guard did not set one', () => {
    const harness = createFilterHarness();
    harness.catchException(new ThrottlerException());
    expect(harness.headers.has('retry-after')).toBe(false);
  });

  it('maps a generic string-body 429 HttpException the same way', () => {
    const harness = createFilterHarness();
    harness.catchException(
      new HttpException('SomeLibraryRateLimitText', HttpStatus.TOO_MANY_REQUESTS),
    );

    expect(harness.statuses).toEqual([429]);
    expect(harness.bodies[0]?.error?.code).toBe('RATE_LIMITED');
    expect(harness.bodies[0]?.error?.message).toBe(RATE_LIMITED_MESSAGE_AR);
  });
});

describe('ApiExceptionFilter string-body HttpException code mapping', () => {
  it('maps a raw 404 to NOT_FOUND (previously INTERNAL_ERROR)', () => {
    const harness = createFilterHarness();
    harness.catchException(new HttpException('Route not found', HttpStatus.NOT_FOUND));

    expect(harness.statuses).toEqual([404]);
    expect(harness.bodies[0]?.error?.code).toBe('NOT_FOUND');
    expect(harness.bodies[0]?.error?.message).toBe('Route not found');
  });

  it('keeps the object-body mapping (400 → VALIDATION_ERROR) unchanged', () => {
    const harness = createFilterHarness();
    harness.catchException(
      new HttpException({ message: 'Bad input', statusCode: 400 }, HttpStatus.BAD_REQUEST),
    );

    expect(harness.statuses).toEqual([400]);
    expect(harness.bodies[0]?.error?.code).toBe('VALIDATION_ERROR');
    expect(harness.bodies[0]?.error?.message).toBe('Bad input');
  });
});

describe('ApiExceptionFilter domain ApiException paths (unchanged contract)', () => {
  it('keeps RateLimitedException on RATE_LIMITED with its Retry-After header', () => {
    const harness = createFilterHarness();
    harness.catchException(new RateLimitedException('Too many requests', 42));

    expect(harness.statuses).toEqual([429]);
    expect(harness.bodies[0]?.error?.code).toBe('RATE_LIMITED');
    expect(harness.headers.get('retry-after')).toBe('42');
  });

  it('keeps LoginLockedException Arabic message and Retry-After', () => {
    const harness = createFilterHarness();
    harness.catchException(new LoginLockedException(42));

    expect(harness.statuses).toEqual([429]);
    expect(harness.bodies[0]?.error?.code).toBe('RATE_LIMITED');
    expect(harness.bodies[0]?.error?.message).toBe(
      'تم إيقاف تسجيل الدخول مؤقتًا بسبب محاولات فاشلة متكررة. حاول بعد دقائق',
    );
    expect(harness.headers.get('retry-after')).toBe('42');
  });

  it('keeps non-429 domain errors intact (no Retry-After on 401)', () => {
    const harness = createFilterHarness();
    harness.catchException(new AuthInvalidException());

    expect(harness.statuses).toEqual([401]);
    expect(harness.bodies[0]?.error?.code).toBe('AUTH_INVALID');
    expect(harness.headers.has('retry-after')).toBe(false);
  });
});

describe('AuthRateLimitGuard (auth throttler path)', () => {
  function createGuard(checkLimit: ReturnType<typeof vi.fn>): AuthRateLimitGuard {
    return new AuthRateLimitGuard(
      {
        getAllAndOverride: vi.fn(() => true),
      } as unknown as Reflector,
      { checkLimit } as never,
    );
  }

  function createContext(ip = '203.0.113.5'): ArgumentsHost {
    const request = { ip };
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ArgumentsHost;
  }

  it('throws the Arabic RATE_LIMITED envelope with an honest Retry-After from the window reset', async () => {
    // Fixed window: 60s policy, 23s remaining when the budget is exhausted.
    const now = Date.now();
    const resetAt = new Date(now + 23_000);
    const checkLimit = vi.fn().mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt,
      limit: 10,
      ttlSeconds: 60,
    });
    const guard = createGuard(checkLimit);

    const thrown = await guard
      .canActivate(createContext())
      .then(() => null)
      .catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(RateLimitedException);
    const rateLimited = thrown as RateLimitedException;
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.code).toBe('RATE_LIMITED');
    expect(rateLimited.message).toBe('تم تجاوز الحد المسموح من محاولات تسجيل الدخول. حاول بعد قليل');
    // 23s remaining → at least 23; never a fabricated 0/negative.
    expect(rateLimited.retryAfterSeconds).toBeGreaterThanOrEqual(22);
    expect(rateLimited.retryAfterSeconds).toBeLessThanOrEqual(23);
    expect(checkLimit).toHaveBeenCalledWith('auth', '203.0.113.5');
  });

  it('clamps the Retry-After to a minimum of 1 second at window expiry', async () => {
    const checkLimit = vi.fn().mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt: new Date(Date.now() + 50), // 0.05s remaining
      limit: 10,
      ttlSeconds: 60,
    });
    const guard = createGuard(checkLimit);

    const thrown = await guard
      .canActivate(createContext())
      .then(() => null)
      .catch((error: unknown) => error);

    expect((thrown as RateLimitedException).retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('lets the request through while the auth budget has allowance', async () => {
    const checkLimit = vi.fn().mockResolvedValue({
      allowed: true,
      remaining: 9,
      resetAt: new Date(Date.now() + 60_000),
      limit: 10,
      ttlSeconds: 60,
    });
    const guard = createGuard(checkLimit);

    await expect(guard.canActivate(createContext())).resolves.toBe(true);
  });
});
