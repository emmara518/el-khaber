import { getApi } from '../../../lib/api-client';

import type { CustomerProfileIdentity } from './customer-profile-types';
import type { CustomerProfileDto, UpdateCustomerProfileDto } from '@khabir/shared-types';

const CUSTOMER_PROFILE_PATH = '/customer/profile';

function trimmedOrNull(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function fallbackDisplayName(firstName: string | null, lastName: string | null): string {
  const parts = [firstName, lastName].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(' ') : 'عميل';
}

function fallbackInitials(firstName: string | null, lastName: string | null): string {
  const letters = [firstName, lastName]
    .filter((part): part is string => part !== null)
    .map((part) => Array.from(part)[0] ?? '')
    .filter((letter) => letter.length > 0);
  return letters.length > 0 ? letters.join('').toUpperCase() : 'ع';
}

export function mapCustomerProfile(dto: CustomerProfileDto): CustomerProfileIdentity {
  const firstName = trimmedOrNull(dto.firstName);
  const lastName = trimmedOrNull(dto.lastName);
  const displayName = trimmedOrNull(dto.displayName);
  const initials = trimmedOrNull(dto.initials);
  return {
    firstName,
    lastName,
    displayNameAr: displayName ?? fallbackDisplayName(firstName, lastName),
    initialsAr: initials ?? fallbackInitials(firstName, lastName),
    phone: trimmedOrNull(dto.phone),
    email: trimmedOrNull(dto.email),
    phoneVerified: dto.phoneVerified,
    emailVerified: dto.emailVerified,
    emailChangePending: dto.emailChangePending,
    preferredLocationId: trimmedOrNull(dto.preferredLocationId),
    avatarUrl: dto.avatarUrl,
    createdAt: dto.createdAt,
  };
}

export async function fetchCustomerProfileIdentity(): Promise<CustomerProfileIdentity> {
  const res = await getApi().request<CustomerProfileDto>('GET', CUSTOMER_PROFILE_PATH);
  return mapCustomerProfile(res.data);
}

export async function updateCustomerProfileName(input: {
  firstName: string;
  lastName: string;
}): Promise<CustomerProfileIdentity> {
  const body: UpdateCustomerProfileDto = {
    first_name: input.firstName.trim(),
    last_name: input.lastName.trim(),
  };
  const res = await getApi().request<CustomerProfileDto>('PATCH', CUSTOMER_PROFILE_PATH, body);
  return mapCustomerProfile(res.data);
}
