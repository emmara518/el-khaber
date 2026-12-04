/**
 * View model for the email-verification route.
 *
 * Runs exactly one verification attempt per normalized token on mount,
 * exposes loading/success/error, and allows an explicit retry only for
 * failures that transport retries can fix. A missing/empty token is an
 * error from the first render — it never calls the API and never shows
 * a fabricated success.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  toEmailVerificationFailure,
  verifyEmailToken,
} from './email-verification-data-source';

export const MISSING_EMAIL_TOKEN_ERROR =
  'رابط التحقق غير مكتمل: لم يتم العثور على رمز التحقق. افتح الرابط كاملًا من رسالة البريد أو اطلب رابطًا جديدًا.';

export type EmailVerificationStatus = 'verifying' | 'success' | 'error';

export interface EmailVerificationState {
  status: EmailVerificationStatus;
  error: string | null;
  retryable: boolean;
}

export interface EmailVerificationViewModel extends EmailVerificationState {
  retry: () => void;
}

/** Accepts a router param and returns a trimmed token, or null. */
export function normalizeEmailVerificationToken(raw: unknown): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') {
    return null;
  }
  const token = value.trim();
  return token.length === 0 ? null : token;
}

export function useEmailVerificationViewModel(
  rawToken: unknown,
  resolving = false,
): EmailVerificationViewModel {
  const token = normalizeEmailVerificationToken(rawToken);
  const [state, setState] = useState<EmailVerificationState>(() =>
    resolving
      ? { status: 'verifying', error: null, retryable: false }
      : token === null
        ? { status: 'error', error: MISSING_EMAIL_TOKEN_ERROR, retryable: false }
        : { status: 'verifying', error: null, retryable: false },
  );

  const aliveRef = useRef(true);
  const startedRef = useRef(false);
  const activeTokenRef = useRef<string | null>(token);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const verify = useCallback(async (value: string): Promise<void> => {
    setState({ status: 'verifying', error: null, retryable: false });
    try {
      await verifyEmailToken(value);
      if (!aliveRef.current) return;
      setState({ status: 'success', error: null, retryable: false });
    } catch (err) {
      if (!aliveRef.current) return;
      const failure = toEmailVerificationFailure(err);
      setState({ status: 'error', error: failure.message, retryable: failure.retryable });
    }
  }, []);

  useEffect(() => {
    if (resolving) {
      return;
    }
    if (token === null) {
      setState({ status: 'error', error: MISSING_EMAIL_TOKEN_ERROR, retryable: false });
      return;
    }
    if (startedRef.current && activeTokenRef.current === token) {
      return;
    }
    startedRef.current = true;
    activeTokenRef.current = token;
    void verify(token);
  }, [token, resolving, verify]);

  const retry = useCallback((): void => {
    if (token === null) {
      setState({ status: 'error', error: MISSING_EMAIL_TOKEN_ERROR, retryable: false });
      return;
    }
    startedRef.current = true;
    activeTokenRef.current = token;
    void verify(token);
  }, [token, verify]);

  return { ...state, retry };
}
