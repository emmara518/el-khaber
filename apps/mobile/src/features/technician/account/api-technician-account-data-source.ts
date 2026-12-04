/**
 * Real API data source for the technician account surface.
 *
 * - `GET /me` reads the canonical contact record (server truth),
 *   including the two-phase email-change state.
 * - `PATCH /me` writes shared contact fields only. `current_password`
 *   accompanies the write; the backend requires it whenever a phone or
 *   email actually changes.
 * - `POST /auth/change-password` rotates the password and revokes every
 *   existing session, so the screen logs out and returns to `/login`.
 *
 * No local optimistic claims: every returned account is mapped from the
 * server response.
 */

import { getApi } from '../../../lib/api-client';
import { toUserMessage } from '../../../lib/api-error';

import type {
  TechnicianAccount,
  TechnicianAccountDataSource,
  TechnicianContactUpdate,
  TechnicianPasswordChange,
} from './technician-account-types';
import type { ChangePasswordDto, MeDto } from '@khabir/shared-types';

const SAVE_FALLBACK_AR = 'تعذّر حفظ بيانات الحساب. حاول مرة أخرى.';
const PASSWORD_FALLBACK_AR = 'تعذّر تغيير كلمة المرور. حاول مرة أخرى.';

/**
 * `PATCH /me` and `POST /auth/change-password` answer `AUTH_INVALID`
 * when the supplied current password is wrong; surface that precisely
 * instead of the generic sign-in copy.
 */
function toAccountWriteMessage(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    if ((err as { code?: unknown }).code === 'AUTH_INVALID') {
      return 'كلمة المرور الحالية غير صحيحة';
    }
  }
  return toUserMessage(err, fallback);
}

function mapAccount(dto: MeDto): TechnicianAccount {
  return {
    phone: dto.phone ?? '',
    email: dto.email ?? '',
    phoneVerified: dto.phoneVerified,
    emailVerified: dto.emailVerified,
    emailChangePending: dto.emailChangePending,
    pendingEmail: dto.pendingEmail,
  };
}

export class ApiTechnicianAccountDataSource implements TechnicianAccountDataSource {
  async getAccount(): Promise<TechnicianAccount> {
    const res = await getApi().request<MeDto>('GET', '/me');
    return mapAccount(res.data);
  }

  async updateContact(input: TechnicianContactUpdate): Promise<TechnicianAccount> {
    const body: Record<string, unknown> = {
      current_password: input.currentPassword,
    };
    if (input.phone !== undefined) body['phone'] = input.phone;
    if (input.email !== undefined) body['email'] = input.email;
    try {
      const res = await getApi().request<MeDto>('PATCH', '/me', body);
      return mapAccount(res.data);
    } catch (err: unknown) {
      throw new Error(toAccountWriteMessage(err, SAVE_FALLBACK_AR));
    }
  }

  async changePassword(input: TechnicianPasswordChange): Promise<void> {
    const body: ChangePasswordDto = {
      current_password: input.currentPassword,
      new_password: input.newPassword,
    };
    try {
      await getApi().request('POST', '/auth/change-password', body);
    } catch (err: unknown) {
      throw new Error(toAccountWriteMessage(err, PASSWORD_FALLBACK_AR));
    }
  }
}
