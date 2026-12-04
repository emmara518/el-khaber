/**
 * Customer self-service profile (customer role only).
 * Source: docs/06_DATABASE.md 3, docs/07_API.md 5.
 *
 * Registration creates the USER only, so the customer_profiles row is
 * bootstrapped LAZILY on the first read/write. Identity always comes from
 * the verified JWT — never from the body or query.
 *
 * `preferred_location_id` is only writable with a location OWNED by this
 * customer and NOT archived (soft-deleted). Another account's location is
 * indistinguishable from a missing one (identical 404).
 */

import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

import type { CustomerProfileDto } from '@khabir/shared-types';
import type { CustomerProfileUpdateInput } from '@khabir/shared-validation';
import type { Prisma } from '@prisma/client';

const CUSTOMER_PROFILE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
  preferredLocationId: true,
  createdAt: true,
  user: {
    select: {
      phone: true,
      email: true,
      phoneVerified: true,
      emailVerified: true,
      emailChangePending: true,
    },
  },
} satisfies Prisma.CustomerProfileSelect;

type CustomerProfileRow = Prisma.CustomerProfileGetPayload<{
  select: typeof CUSTOMER_PROFILE_SELECT;
}>;

function trimmedOrNull(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function buildDisplayName(firstName: string | null, lastName: string | null): string | null {
  const parts = [trimmedOrNull(firstName), trimmedOrNull(lastName)].filter(
    (part): part is string => part !== null,
  );
  return parts.length === 0 ? null : parts.join(' ');
}

function buildInitials(firstName: string | null, lastName: string | null): string | null {
  const letters = [trimmedOrNull(firstName), trimmedOrNull(lastName)]
    .filter((part): part is string => part !== null)
    .map((part) => Array.from(part)[0] ?? '')
    .filter((letter) => letter.length > 0);
  return letters.length === 0 ? null : letters.join('').toUpperCase();
}

function toDto(row: CustomerProfileRow): CustomerProfileDto {
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    displayName: buildDisplayName(row.firstName, row.lastName),
    initials: buildInitials(row.firstName, row.lastName),
    avatarUrl: row.avatarUrl,
    preferredLocationId: row.preferredLocationId,
    phone: row.user.phone,
    email: row.user.email,
    phoneVerified: row.user.phoneVerified,
    emailVerified: row.user.emailVerified,
    emailChangePending: row.user.emailChangePending,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class CustomerProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string): Promise<CustomerProfileDto> {
    // Upsert (not find-then-create): the unique userId makes the lazy
    // bootstrap race-safe across concurrent first requests.
    const row = await this.prisma.customerProfile.upsert({
      where: { userId },
      create: { userId },
      update: {},
      select: CUSTOMER_PROFILE_SELECT,
    });
    return toDto(row);
  }

  async updateProfile(
    userId: string,
    input: CustomerProfileUpdateInput,
  ): Promise<CustomerProfileDto> {
    if (input.preferred_location_id !== undefined && input.preferred_location_id !== null) {
      const owned = await this.prisma.location.findFirst({
        where: { id: input.preferred_location_id, userId, archivedAt: null },
        select: { id: true },
      });
      if (owned === null) {
        throw new NotFoundException('Location not found');
      }
    }

    const data = {
      ...(input.first_name !== undefined ? { firstName: input.first_name } : {}),
      ...(input.last_name !== undefined ? { lastName: input.last_name } : {}),
      ...(input.preferred_location_id !== undefined
        ? { preferredLocationId: input.preferred_location_id }
        : {}),
    };

    const row = await this.prisma.customerProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
      select: CUSTOMER_PROFILE_SELECT,
    });
    return toDto(row);
  }
}
