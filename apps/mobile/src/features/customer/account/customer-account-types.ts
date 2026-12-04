/**
 * Customer account domain.
 *
 * The account surface owns two real backend contracts:
 * - identity + contact state: `GET /customer/profile` (name, phone, email,
 *   verification flags, preferred location id),
 * - display-name writes: `PATCH /customer/profile` (`first_name`/`last_name`).
 *
 * Contact writes go through the shared `PATCH /me`, which requires the
 * current password whenever a channel changes. Password rotation uses
 * `POST /auth/change-password` and revokes every existing session.
 *
 * Verification flags are server-owned: the UI renders them read-only and
 * never claims a pending email is active before its link is confirmed.
 */

export interface CustomerAccountIdentity {
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly displayNameAr: string;
  readonly initialsAr: string;
  readonly avatarUrl: string | null;
}

export interface CustomerAccountContact {
  readonly phone: string;
  readonly email: string;
  readonly phoneVerified: boolean;
  readonly emailVerified: boolean;
  readonly emailChangePending: boolean;
  /** Address awaiting verification, when the API exposes it. */
  readonly pendingEmail: string | null;
}

export type CustomerAccountSnapshot = CustomerAccountIdentity & CustomerAccountContact;

export interface CustomerNameUpdate {
  readonly firstName: string;
  readonly lastName: string;
}

/** Only changed channels are sent; absent means untouched on the server. */
export interface CustomerContactUpdate {
  readonly phone?: string;
  readonly email?: string;
  readonly currentPassword: string;
}

export interface CustomerPasswordChange {
  readonly currentPassword: string;
  readonly newPassword: string;
}

export interface CustomerAccountDataSource {
  getAccount(): Promise<CustomerAccountSnapshot>;
  updateName(input: CustomerNameUpdate): Promise<CustomerAccountIdentity>;
  updateContact(input: CustomerContactUpdate): Promise<CustomerAccountContact>;
  changePassword(input: CustomerPasswordChange): Promise<void>;
}
