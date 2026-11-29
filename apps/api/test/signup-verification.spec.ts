import { JwtService } from '@nestjs/jwt';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AuthService } from '../src/auth/auth.service';
import type { PasswordResetDeliveryPort } from '../src/auth/password-reset-delivery.port';
import { hashToken } from '../src/auth/token.util';
import type { PrismaService } from '../src/database/prisma.service';

import { createFakePrisma, type FakePrismaClient } from './fake-prisma';

describe('signup email verification', () => {
  let prisma: FakePrismaClient;
  let service: AuthService;
  let deliveredToken: string | undefined;

  beforeAll(() => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-that-is-long-enough';
    process.env['ADMIN_JWT_ACCESS_SECRET'] = 'test-admin-secret-that-is-long-enough';
  });

  beforeEach(() => {
    prisma = createFakePrisma();
    deliveredToken = undefined;
    const delivery: PasswordResetDeliveryPort = {
      sendPasswordReset: async () => undefined,
      sendEmailVerification: async (message) => {
        deliveredToken = message.rawToken;
      },
    };
    service = new AuthService(
      prisma as unknown as PrismaService,
      new JwtService(),
      { isLocked: async () => false } as never,
      delivery,
      { checkLimit: async () => ({ allowed: true }) } as never,
    );
  });

  const register = () =>
    service.register(
      { role: 'customer', email: 'verify@example.com', password: 'ValidPass123!' },
      { ipAddress: '127.0.0.1', userAgent: 'vitest' },
    );

  it('stores only the hash, delivers the raw token, and activates the account', async () => {
    await register();
    const row = prisma.signupVerificationTokens[0];
    expect(row).toBeDefined();
    expect(deliveredToken).toBeDefined();
    expect(row.tokenHash).toBe(hashToken(deliveredToken!));
    expect(row.tokenHash).not.toBe(deliveredToken);

    await service.verifyEmailToken(deliveredToken!);
    const user = prisma.users.find((u) => u.email === 'verify@example.com')!;
    expect(user.emailVerified).toBe(true);
    expect(user.status).toBe('active');
    expect(prisma.signupVerificationTokens[0].usedAt).not.toBeNull();
  });

  it('rejects replay and expired tokens', async () => {
    await register();
    const raw = deliveredToken!;
    await service.verifyEmailToken(raw);
    await expect(service.verifyEmailToken(raw)).rejects.toThrow();

    const user = prisma.users[0];
    prisma.signupVerificationTokens.push({
      id: 'expired',
      userId: user.id,
      email: user.email!,
      tokenHash: hashToken('expired-token-value-123456'),
      expiresAt: new Date(Date.now() - 1000),
      usedAt: null,
      createdAt: new Date(),
    });
    await expect(service.verifyEmailToken('expired-token-value-123456')).rejects.toThrow();
  });

  it('resends by invalidating prior unused links and stays silent for unknown addresses', async () => {
    await register();
    const firstHash = prisma.signupVerificationTokens[0].tokenHash;
    await service.resendSignupVerification('verify@example.com');
    expect(prisma.signupVerificationTokens).toHaveLength(2);
    expect(
      prisma.signupVerificationTokens.find((t) => t.tokenHash === firstHash)?.usedAt,
    ).not.toBeNull();
    await expect(
      service.resendSignupVerification('nobody@example.com'),
    ).resolves.toBeUndefined();
  });
});
