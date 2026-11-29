/**
 * Real API `MerchantAccountDataSource` — shared account credentials for the
 * merchant role (docs/07 §5 + the password section):
 *
 * - GET /me             — own account contact channels + verification flags,
 * - PATCH /me           — phone/email updates (current password required;
 *                         changing a channel resets its verified flag),
 * - POST /auth/change-password — credential change (server revokes other
 *                         sessions; the client logs out locally on success).
 *
 * Store contact_phone is NOT touched here — it belongs to the merchant
 * profile surface. No mock data, no optimistic claims.
 */

import { getApi } from '../../../lib/api-client';
import { toUserMessage } from '../../../lib/api-error';

import type { AuthUserDto, MeDto } from '@khabir/shared-types';

export class MerchantAccountError extends Error {
  constructor(message = 'تعذّر إكمال طلب الحساب. حاول مرة أخرى.') {
    super(message);
    this.name = 'MerchantAccountError';
  }
}

export interface MerchantAccountDataSource {
  getAccount(): Promise<AuthUserDto>;
  updateContact(input: {
    phone?: string;
    email?: string;
    currentPassword: string;
  }): Promise<AuthUserDto>;
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<void>;
}

const LOAD_FALLBACK_AR = 'تعذّر تحميل بيانات الحساب. حاول مرة أخرى.';
const SAVE_FALLBACK_AR = 'تعذّر حفظ بيانات الحساب. حاول مرة أخرى.';
const PASSWORD_FALLBACK_AR = 'تعذّر تغيير كلمة المرور. حاول مرة أخرى.';

/**
 * The canonical AUTH_INVALID code is used for a rejected current password on
 * these authenticated endpoints (audit: `PATCH /me` answers 401 AUTH_INVALID).
 * Everything else keeps the shared safe-copy mapping.
 */
function toAccountWriteMessage(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    if ((err as { code?: unknown }).code === 'AUTH_INVALID') {
      return 'كلمة المرور الحالية غير صحيحة';
    }
  }
  return toUserMessage(err, fallback);
}

export class ApiMerchantAccountDataSource implements MerchantAccountDataSource {
  async getAccount(): Promise<AuthUserDto> {
    try {
      const res = await getApi().request<MeDto>('GET', '/me');
      return res.data;
    } catch (err: unknown) {
      throw new MerchantAccountError(toUserMessage(err, LOAD_FALLBACK_AR));
    }
  }

  async updateContact(input: {
    phone?: string;
    email?: string;
    currentPassword: string;
  }): Promise<AuthUserDto> {
    const body: Record<string, unknown> = {
      current_password: input.currentPassword,
    };
    if (input.phone !== undefined) body['phone'] = input.phone;
    if (input.email !== undefined) body['email'] = input.email;
    try {
      const res = await getApi().request<MeDto>('PATCH', '/me', body);
      return res.data;
    } catch (err: unknown) {
      throw new MerchantAccountError(toAccountWriteMessage(err, SAVE_FALLBACK_AR));
    }
  }

  async changePassword(input: {
    currentPassword: string;
    newPassword: string;
  }): Promise<void> {
    try {
      await getApi().request('POST', '/auth/change-password', {
        current_password: input.currentPassword,
        new_password: input.newPassword,
      });
    } catch (err: unknown) {
      throw new MerchantAccountError(toAccountWriteMessage(err, PASSWORD_FALLBACK_AR));
    }
  }
}
