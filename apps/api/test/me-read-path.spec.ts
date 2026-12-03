/**
 * GET /me read path (DB-free).
 *
 * Latency chain (perf-remediation): findUserById used to run three
 * sequential roundtrips (auth-guard check → full user row → role-profile
 * avatar lookup) with a fourth when an email change was pending. The row
 * and the role-appropriate avatar now arrive in ONE query via the three 1:1
 * profile relations; the pending-address lookup runs only when a change is
 * actually pending. The AuthUserDto contract is unchanged (public fields
 * only; credentials never selected, never serialized).
 */

import 'reflect-metadata';

import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService, AUTH_USER_PROFILE_SELECT } from '../src/auth/auth.service';

import type { PrismaService } from '../src/database/prisma.service';

const USER_ID = '22222222-2222-4222-8222-222222222222';

interface MeMocks {
  service: AuthService;
  findUnique: ReturnType<typeof vi.fn>;
  pendingTokenFindFirst: ReturnType<typeof vi.fn>;
}

function createService(row: Record<string, unknown> | null): MeMocks {
  const findUnique = vi.fn().mockResolvedValue(row);
  const pendingTokenFindFirst = vi.fn().mockResolvedValue({ newEmail: 'new@example.com' });
  const prisma = {
    user: { findUnique },
    emailVerificationToken: { findFirst: pendingTokenFindFirst },
  };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    new JwtService(),
    { isLocked: vi.fn(async () => false), recordFailure: vi.fn() } as never,
  );
  return { service, findUnique, pendingTokenFindFirst };
}

function userRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: USER_ID,
    role: 'customer',
    status: 'active',
    phone: '+201001112233',
    email: 'user@example.com',
    phoneVerified: true,
    emailVerified: true,
    emailChangePending: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    customerProfile: { avatarUrl: 'https://cdn.example.com/avatar.png' },
    technicianProfile: null,
    merchantProfile: null,
    ...overrides,
  };
}

describe('findUserById (GET /me)', () => {
  let findUnique: MeMocks['findUnique'];
  let pendingTokenFindFirst: MeMocks['pendingTokenFindFirst'];
  let service: AuthService;

  beforeEach(() => {
    const mocks = createService(userRow());
    service = mocks.service;
    findUnique = mocks.findUnique;
    pendingTokenFindFirst = mocks.pendingTokenFindFirst;
  });

  it('fetches the user row and role profiles in a single query', async () => {
    await service.findUserById(USER_ID);

    expect(findUnique).toHaveBeenCalledOnce();
    const args = findUnique.mock.calls[0]?.[0] as {
      where: { id: string };
      select: Record<string, unknown>;
    };
    expect(args.where).toEqual({ id: USER_ID });
    // The three 1:1 role profiles ride along with the row (no second
    // roundtrip for the avatar).
    expect(Object.keys(args.select).sort()).toEqual(
      Object.keys(AUTH_USER_PROFILE_SELECT).sort(),
    );
    // Data minimization: credentials and revocation state are never fetched.
    expect(args.select).not.toHaveProperty('passwordHash');
    expect(args.select).not.toHaveProperty('tokenVersion');
  });

  it('resolves the customer avatar from the joined profile row', async () => {
    const dto = await service.findUserById(USER_ID);
    expect(dto.avatarUrl).toBe('https://cdn.example.com/avatar.png');
  });

  it('resolves the technician avatar for a technician account', async () => {
    const mocks = createService(
      userRow({
        role: 'technician',
        customerProfile: null,
        technicianProfile: { avatarUrl: 'https://cdn.example.com/tech.png' },
      }),
    );
    const dto = await mocks.service.findUserById(USER_ID);
    expect(dto.avatarUrl).toBe('https://cdn.example.com/tech.png');
  });

  it('resolves the merchant logo for a merchant account', async () => {
    const mocks = createService(
      userRow({
        role: 'merchant',
        customerProfile: null,
        merchantProfile: { logoUrl: 'https://cdn.example.com/logo.png' },
      }),
    );
    const dto = await mocks.service.findUserById(USER_ID);
    expect(dto.avatarUrl).toBe('https://cdn.example.com/logo.png');
  });

  it('returns null avatar when the role profile is missing', async () => {
    const mocks = createService(
      userRow({ customerProfile: null, technicianProfile: null, merchantProfile: null }),
    );
    const dto = await mocks.service.findUserById(USER_ID);
    expect(dto.avatarUrl).toBeNull();
  });

  it('skips the email-change lookup when no change is pending', async () => {
    await service.findUserById(USER_ID);
    expect(pendingTokenFindFirst).not.toHaveBeenCalled();
  });

  it('resolves the pending address exactly when a change is pending', async () => {
    const mocks = createService(
      userRow({ emailChangePending: true, customerProfile: null }),
    );
    const dto = await mocks.service.findUserById(USER_ID);
    expect(mocks.pendingTokenFindFirst).toHaveBeenCalledOnce();
    expect(dto.pendingEmail).toBe('new@example.com');
    expect(dto.emailChangePending).toBe(true);
  });

  it('never serializes credentials into the DTO', async () => {
    const dto = await service.findUserById(USER_ID);
    expect(JSON.stringify(dto)).not.toContain('passwordHash');
    expect(dto).toMatchObject({
      id: USER_ID,
      role: 'customer',
      status: 'active',
      email: 'user@example.com',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('keeps the missing-user 404', async () => {
    const mocks = createService(null);
    await expect(mocks.service.findUserById(USER_ID)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });
});
