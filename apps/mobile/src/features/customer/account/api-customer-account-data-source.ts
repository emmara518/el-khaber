/**
 * Real API data source for the customer account surface.
 *
 * - `GET /customer/profile` is the read model for identity and contact
 *   state (including verification flags).
 * - `PATCH /customer/profile` writes the display name only.
 * - `PATCH /me` writes shared contact channels; the backend rejects a
 *   changed email without `current_password`, and this flow sends it for
 *   either channel change.
 * - `POST /auth/change-password` rotates the password and revokes every
 *   existing session.
 *
 * The UI never invents fields: pending-email information is only shown
 * when the `PATCH /me` response includes `pendingEmail`.
 */

import { getApi } from '../../../lib/api-client';
import {
  fetchCustomerProfileIdentity,
  updateCustomerProfileName,
} from '../profile/customer-profile-api';

import type {
  CustomerAccountContact,
  CustomerAccountDataSource,
  CustomerAccountIdentity,
  CustomerAccountSnapshot,
  CustomerContactUpdate,
  CustomerNameUpdate,
  CustomerPasswordChange,
} from './customer-account-types';
import type { CustomerProfileIdentity } from '../profile/customer-profile-types';
import type { ChangePasswordDto, MeDto } from '@khabir/shared-types';

function mapIdentity(identity: CustomerProfileIdentity): CustomerAccountIdentity {
  return {
    firstName: identity.firstName,
    lastName: identity.lastName,
    displayNameAr: identity.displayNameAr,
    initialsAr: identity.initialsAr,
    avatarUrl: identity.avatarUrl,
  };
}

function mapContactFromIdentity(identity: CustomerProfileIdentity): CustomerAccountContact {
  return {
    phone: identity.phone ?? '',
    email: identity.email ?? '',
    phoneVerified: identity.phoneVerified,
    emailVerified: identity.emailVerified,
    emailChangePending: identity.emailChangePending,
    pendingEmail: null,
  };
}

function mapContactFromMe(dto: MeDto): CustomerAccountContact {
  return {
    phone: dto.phone ?? '',
    email: dto.email ?? '',
    phoneVerified: dto.phoneVerified,
    emailVerified: dto.emailVerified,
    emailChangePending: dto.emailChangePending,
    pendingEmail: dto.pendingEmail,
  };
}

export class ApiCustomerAccountDataSource implements CustomerAccountDataSource {
  async getAccount(): Promise<CustomerAccountSnapshot> {
    const identity = await fetchCustomerProfileIdentity();
    return {
      ...mapIdentity(identity),
      ...mapContactFromIdentity(identity),
    };
  }

  async updateName(input: CustomerNameUpdate): Promise<CustomerAccountIdentity> {
    const identity = await updateCustomerProfileName(input);
    return mapIdentity(identity);
  }

  async updateContact(input: CustomerContactUpdate): Promise<CustomerAccountContact> {
    const body: { current_password: string; phone?: string; email?: string } = {
      current_password: input.currentPassword,
    };
    if (input.phone !== undefined) body.phone = input.phone;
    if (input.email !== undefined) body.email = input.email;
    const res = await getApi().request<MeDto>('PATCH', '/me', body);
    return mapContactFromMe(res.data);
  }

  async changePassword(input: CustomerPasswordChange): Promise<void> {
    const body: ChangePasswordDto = {
      current_password: input.currentPassword,
      new_password: input.newPassword,
    };
    await getApi().request('POST', '/auth/change-password', body);
  }
}
