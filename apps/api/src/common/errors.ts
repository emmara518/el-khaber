/**
 * Domain errors. Each error class maps to a canonical error code from
 * `docs/07_API.md §21`. The `ApiExceptionFilter` (see ./api-exception.filter.ts)
 * converts these to the standard error envelope.
 */

import { ERROR_CODE, type ErrorCode } from '@khabir/shared-types';

export class ApiException extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;
  public readonly fields?: Record<string, string>;
  /**
   * Optional `Retry-After` hint (seconds). The ApiExceptionFilter emits it
   * as a response header when present (e.g. honest login lockout, F-1).
   * It never appears in the JSON envelope itself.
   */
  public readonly retryAfterSeconds?: number;

  constructor(
    code: ErrorCode,
    message: string,
    status: number,
    fields?: Record<string, string>,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.fields = fields;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ValidationException extends ApiException {
  constructor(message = 'Validation failed', fields?: Record<string, string>) {
    super(ERROR_CODE.VALIDATION_ERROR, message, 400, fields);
  }
}

export class AuthRequiredException extends ApiException {
  constructor(message = 'Authentication required') {
    super(ERROR_CODE.AUTH_REQUIRED, message, 401);
  }
}

export class AuthInvalidException extends ApiException {
  constructor(message = 'Invalid credentials') {
    super(ERROR_CODE.AUTH_INVALID, message, 401);
  }
}

export class ForbiddenException extends ApiException {
  constructor(message = 'Forbidden') {
    super(ERROR_CODE.FORBIDDEN, message, 403);
  }
}

export class NotFoundException extends ApiException {
  constructor(message = 'Not found') {
    super(ERROR_CODE.NOT_FOUND, message, 404);
  }
}

export class ConflictException extends ApiException {
  constructor(message = 'Conflict', fields?: Record<string, string>) {
    super(ERROR_CODE.CONFLICT, message, 409, fields);
  }
}

export class RateLimitedException extends ApiException {
  constructor(message = 'Too many requests', retryAfterSeconds?: number) {
    super(ERROR_CODE.RATE_LIMITED, message, 429, undefined, retryAfterSeconds);
  }
}

/**
 * Honest login-lockout signal (F-1). A locked (identifier, ip) pair — or a
 * locked per-IP / per-account budget — responds with 429 + `Retry-After`
 * instead of masquerading as `AUTH_INVALID "Invalid credentials"`.
 *
 * Enumeration safety is PRESERVED: the lock is keyed on (identifier, ip),
 * per-IP, and per-identifier budgets that accumulate failures for UNKNOWN
 * identifiers exactly like known ones (AuthService.login), so the response
 * never reveals whether the account exists. The message is generic and
 * carries no account hint. Thresholds and durations are unchanged.
 *
 * The code stays inside the canonical docs/07 §21 enum (`RATE_LIMITED` —
 * the project's 429 code, already mapped client-side) instead of adding a
 * new enum member to @khabir/shared-types.
 */
export class LoginLockedException extends RateLimitedException {
  constructor(retryAfterSeconds?: number) {
    super('تم إيقاف تسجيل الدخول مؤقتًا بسبب محاولات فاشلة متكررة. حاول بعد دقائق', retryAfterSeconds);
  }
}

export class SubscriptionRequiredException extends ApiException {
  constructor(message = 'Subscription required') {
    super(ERROR_CODE.SUBSCRIPTION_REQUIRED, message, 402);
  }
}

export class EntitlementRequiredException extends ApiException {
  constructor(message = 'Entitlement required', fields?: Record<string, string>) {
    super(ERROR_CODE.ENTITLEMENT_REQUIRED, message, 402, fields);
  }
}

export class InvalidStateTransitionException extends ApiException {
  constructor(message = 'Invalid state transition') {
    super(ERROR_CODE.INVALID_STATE_TRANSITION, message, 409);
  }
}

/** True when Prisma reports a unique-constraint violation (P2002). */
export function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
