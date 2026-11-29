/**
 * Merchant ACCOUNT drafts (credentials + contact channels), kept strictly
 * separate from the PUBLIC store profile:
 *
 * - account phone / email  → PATCH /me (login identity, docs/07 §5),
 * - store contact_phone    → merchant profile (edited there, never here),
 * - password               → POST /auth/change-password.
 *
 * Validation is delegated to the shared `features/account/account-validation`
 * helpers; this module only owns the merchant-side draft shapes. The server
 * remains authoritative for uniqueness and verification flags.
 */

import type { AuthUserDto } from '@khabir/shared-types';

export interface MerchantAccountContactDraft {
  readonly phoneAr: string;
  readonly emailAr: string;
  readonly currentPassword: string;
}

export interface MerchantPasswordDraft {
  readonly currentPassword: string;
  readonly newPassword: string;
  readonly confirmPassword: string;
}

export const EMPTY_ACCOUNT_CONTACT_DRAFT: MerchantAccountContactDraft = {
  phoneAr: '',
  emailAr: '',
  currentPassword: '',
};

export const EMPTY_PASSWORD_DRAFT: MerchantPasswordDraft = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

/**
 * Seeds the contact editor from the server user. The ACTIVE address is used:
 * a pending email change is presented by the shared contact section as a
 * separate waiting-for-verification note, never as an active channel.
 */
export function draftFromAccount(user: AuthUserDto): MerchantAccountContactDraft {
  return {
    phoneAr: user.phone ?? '',
    emailAr: user.email ?? '',
    currentPassword: '',
  };
}
