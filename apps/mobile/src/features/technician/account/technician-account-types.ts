/**
 * Technician account (credentials/contact) domain.
 *
 * Only shared contact fields are writable through `PATCH /me`
 * (docs/07_API.md §5). Role, status, verification flags and credentials
 * are server-owned. Changing a contact channel requires the current
 * password in this flow and resets that channel's verification flag
 * server-side; an email change is two-phase (`emailChangePending` /
 * `pendingEmail`) until the new address is confirmed. The UI surfaces
 * that state as read-only truth.
 *
 * Validation and normalization are delegated to the shared
 * `account-validation` helpers so every role follows one contract.
 */

import type {
  AccountContactField,
  AccountPasswordField,
  AccountPasswordStatus,
  AccountSaveStatus,
} from '../../account/account-validation';

export type {
  AccountContactField,
  AccountPasswordField,
  AccountPasswordStatus,
  AccountSaveStatus,
};

export interface TechnicianAccount {
  readonly phone: string;
  readonly email: string;
  readonly phoneVerified: boolean;
  readonly emailVerified: boolean;
  /** True while a new email awaits verification (old email stays active). */
  readonly emailChangePending: boolean;
  /** The address awaiting verification; null when no change is pending. */
  readonly pendingEmail: string | null;
}

export interface TechnicianContactUpdate {
  readonly phone?: string;
  readonly email?: string;
  readonly currentPassword: string;
}

export interface TechnicianPasswordChange {
  readonly currentPassword: string;
  readonly newPassword: string;
}

export interface TechnicianAccountDataSource {
  getAccount(): Promise<TechnicianAccount>;
  updateContact(input: TechnicianContactUpdate): Promise<TechnicianAccount>;
  changePassword(input: TechnicianPasswordChange): Promise<void>;
}
