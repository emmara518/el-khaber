import { JwtService } from '@nestjs/jwt';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../src/auth/auth.service';
import type { PrismaService } from '../src/database/prisma.service';

describe('AuthService.register concurrent conflict', () => {
  beforeAll(() => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-that-is-long-enough';
    process.env['ADMIN_JWT_ACCESS_SECRET'] = 'test-admin-secret-that-is-long-enough';
  });

  it('maps a race-lost P2002 insert to the canonical 409 conflict', async () => {
    const prisma = {
      user: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async () => {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }),
      },
    } as unknown as PrismaService;
    const service = new AuthService(
      prisma,
      new JwtService(),
      { isLocked: async () => false } as never,
    );

    await expect(
      service.register(
        { role: 'customer', email: 'race@example.com', password: 'ValidPass123!' },
        { ipAddress: '127.0.0.1', userAgent: 'vitest' },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
  });

  it('rethrows non-unique database failures unchanged', async () => {
    const failure = Object.assign(new Error('database unavailable'), { code: 'P1001' });
    const prisma = {
      user: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async () => {
          throw failure;
        }),
      },
    } as unknown as PrismaService;
    const service = new AuthService(
      prisma,
      new JwtService(),
      { isLocked: async () => false } as never,
    );

    await expect(
      service.register(
        { role: 'customer', phone: '+201000000001', password: 'ValidPass123!' },
        { ipAddress: '127.0.0.1', userAgent: 'vitest' },
      ),
    ).rejects.toBe(failure);
  });
});
