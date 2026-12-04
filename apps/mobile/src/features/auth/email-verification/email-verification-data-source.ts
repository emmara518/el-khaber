/**
 * Email-verification API adapter.
 *
 * Uses the existing `ApiClient` (`getApi().unauthenticatedRequest`) against
 * the public `POST /auth/verify-email` endpoint. The one-time token comes
 * from the email link (`/verify-email?token=…`). No local success is ever
 * fabricated: success is only reported after the API accepts the token.
 *
 * Source: docs/07_API.md §5 (POST /auth/verify-email).
 */

import { getApi } from '../../../lib/api-client';

export async function verifyEmailToken(token: string): Promise<void> {
  await getApi().unauthenticatedRequest('POST', '/auth/verify-email', { token });
}

export interface EmailVerificationFailure {
  message: string;
  /** True only for transport/5xx/429 failures where retrying can help. */
  retryable: boolean;
}

/** Canonical API error codes → Arabic messages for this flow. */
const ARABIC_ERRORS: Record<string, string> = {
  AUTH_INVALID: 'رابط التحقق غير صالح أو منتهي الصلاحية. اطلب رابط تحقق جديدًا من إعدادات الحساب.',
  VALIDATION_ERROR: 'رابط التحقق غير صالح. افتح الرابط كاملًا من رسالة البريد ثم حاول مجددًا.',
  RATE_LIMITED: 'محاولات كثيرة جدًا. انتظر قليلًا ثم حاول مجددًا.',
  INTERNAL_ERROR: 'حدث خطأ غير متوقع أثناء تأكيد البريد. حاول مجددًا.',
};

const NETWORK_ERROR = 'تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم حاول مجددًا.';
const FALLBACK_ERROR = 'تعذّر تأكيد البريد الإلكتروني. حاول مجددًا أو اطلب رابط تحقق جديدًا.';

export function toEmailVerificationFailure(err: unknown): EmailVerificationFailure {
  if (err instanceof Error) {
    const code = (err as { code?: string }).code;
    if (typeof code === 'string' && ARABIC_ERRORS[code] !== undefined) {
      return {
        message: ARABIC_ERRORS[code],
        retryable: code === 'RATE_LIMITED' || code === 'INTERNAL_ERROR',
      };
    }

    const status = (err as { status?: number }).status;
    if (typeof status === 'number' && (status === 0 || status === 429 || status >= 500)) {
      return { message: FALLBACK_ERROR, retryable: true };
    }

    if (/failed to fetch|network|load failed|timeout|fetch failed/i.test(err.message)) {
      return { message: NETWORK_ERROR, retryable: true };
    }

    if (/[\u0600-\u06FF]/u.test(err.message)) {
      return { message: err.message, retryable: false };
    }
  }
  return { message: FALLBACK_ERROR, retryable: false };
}
