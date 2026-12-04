/**
 * Email-verification contract tests.
 *
 * Covers URL-token normalization (missing/empty/array params never reach the
 * API) and the Arabic failure mapping (expired links are non-retryable while
 * transport/5xx/429 failures are).
 */

import { describe, expect, it } from 'vitest';

import { ApiClientError } from '../../../lib/api-client';

import { toEmailVerificationFailure } from './email-verification-data-source';
import {
  MISSING_EMAIL_TOKEN_ERROR,
  normalizeEmailVerificationToken,
} from './use-email-verification-view-model';

describe('email verification token normalization', () => {
  it('trims valid token params', () => {
    expect(normalizeEmailVerificationToken('  abc123  ')).toBe('abc123');
  });

  it('treats missing, empty and non-string params as absent', () => {
    expect(normalizeEmailVerificationToken(undefined)).toBeNull();
    expect(normalizeEmailVerificationToken(null)).toBeNull();
    expect(normalizeEmailVerificationToken('')).toBeNull();
    expect(normalizeEmailVerificationToken('   ')).toBeNull();
    expect(normalizeEmailVerificationToken([])).toBeNull();
    expect(normalizeEmailVerificationToken(42)).toBeNull();
  });

  it('accepts repeated query params by their first value', () => {
    expect(normalizeEmailVerificationToken(['first-token', 'second-token'])).toBe('first-token');
  });

  it('has a clear Arabic error for a missing token', () => {
    expect(MISSING_EMAIL_TOKEN_ERROR).toMatch(/[\u0600-\u06FF]/u);
    expect(MISSING_EMAIL_TOKEN_ERROR).toContain('رمز التحقق');
  });
});

describe('email verification failure mapping', () => {
  it('maps an expired/reused link to a non-retryable Arabic error', () => {
    const failure = toEmailVerificationFailure(
      new ApiClientError(401, { code: 'AUTH_INVALID', message: 'Invalid token' }),
    );

    expect(failure.retryable).toBe(false);
    expect(failure.message).toContain('منتهي الصلاحية');
  });

  it('does not retry malformed tokens', () => {
    const failure = toEmailVerificationFailure(
      new ApiClientError(400, { code: 'VALIDATION_ERROR', message: 'token too short' }),
    );

    expect(failure.retryable).toBe(false);
    expect(failure.message).toContain('رابط التحقق');
  });

  it('allows retrying server and rate-limit failures', () => {
    expect(
      toEmailVerificationFailure(
        new ApiClientError(500, { code: 'INTERNAL_ERROR', message: 'boom' }),
      ).retryable,
    ).toBe(true);
    expect(
      toEmailVerificationFailure(
        new ApiClientError(429, { code: 'RATE_LIMITED', message: 'slow down' }),
      ).retryable,
    ).toBe(true);
  });

  it('allows retrying transport failures', () => {
    const timeout = toEmailVerificationFailure(
      new ApiClientError(0, { code: 'INTERNAL_ERROR', message: 'Request timed out' }),
    );
    const network = toEmailVerificationFailure(new TypeError('Failed to fetch'));

    expect(timeout.retryable).toBe(true);
    expect(network.retryable).toBe(true);
    expect(network.message).toContain('الإنترنت');
  });

  it('never exposes raw English text for unknown failures', () => {
    const failure = toEmailVerificationFailure(new Error('kaboom'));

    expect(failure.retryable).toBe(false);
    expect(failure.message).toMatch(/[\u0600-\u06FF]/u);
  });
});
