/**
 * HOTFIX 5: production-mode signup gate proof.
 *
 * Runs the real Nest application in NODE_ENV=production against the
 * isolated khabir_test PostgreSQL database, with an in-memory delivery
 * adapter that only captures the one-time token. No production service,
 * credential, provider, or database is touched.
 */

import { createRequire } from 'node:module';

import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { INestApplication } from '@nestjs/common';

import { hashToken } from '../src/auth/token.util';

const requireCjs = createRequire(import.meta.url);
const TEST_DB_URL = process.env['TEST_DATABASE_URL'] ?? '';
const describeWithDatabase = TEST_DB_URL.length > 0 ? describe : describe.skip;

describeWithDatabase('production signup verification gate', () => {
  let app: INestApplication;
  let prisma: {
    user: {
      findFirst: (args: unknown) => Promise<{ id: string; tokenVersion: number } | null>;
      deleteMany: (args: unknown) => Promise<unknown>;
    };
    signupVerificationToken: {
      create: (args: unknown) => Promise<unknown>;
      deleteMany: (args: unknown) => Promise<unknown>;
    };
    refreshToken: { deleteMany: (args: unknown) => Promise<unknown> };
  };
  let deliveredToken: string | undefined;
  let email: string;
  let signupAccessToken: string;
  let signupRefreshToken: string;

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'production';
    process.env['PORT'] = '0';
    process.env['API_GLOBAL_PREFIX'] = 'api/v1';
    process.env['CORS_ORIGINS'] = '';
    process.env['DATABASE_URL'] = TEST_DB_URL;
    process.env['DIRECT_URL'] = TEST_DB_URL;
    process.env['TRUST_PROXY_HOPS'] = '0';
    process.env['JWT_ACCESS_SECRET'] = 'prod-test-access-secret-32-characters-long';
    process.env['JWT_ACCESS_TTL'] = '900';
    process.env['JWT_REFRESH_TTL'] = '2592000';
    process.env['ADMIN_JWT_ACCESS_SECRET'] = 'prod-test-admin-secret-32-characters-long';
    process.env['RATE_LIMIT_MAX'] = '1000';
    process.env['AUTH_RATE_LIMIT_MAX'] = '1000';
    // Production-only storage configuration is validated at module load.
    // These are inert local test values: no S3 call is exercised here.
    process.env['AVATAR_STORAGE_PROVIDER'] = 's3';
    process.env['AVATAR_S3_BUCKET'] = 'signup-gate-test-bucket';
    process.env['AVATAR_S3_ACCESS_KEY_ID'] = 'signup-gate-test-access';
    process.env['AVATAR_S3_SECRET_ACCESS_KEY'] = 'signup-gate-test-secret';
    process.env['AVATAR_PUBLIC_BASE_URL'] = 'https://cdn.test.invalid/avatars';
    process.env['PROOF_STORAGE_PROVIDER'] = 's3';
    process.env['PROOF_S3_BUCKET'] = 'signup-gate-test-proofs';
    process.env['PROOF_S3_ACCESS_KEY_ID'] = 'signup-gate-test-access';
    process.env['PROOF_S3_SECRET_ACCESS_KEY'] = 'signup-gate-test-secret';

    const { AppModule } = requireCjs('../dist/app.module') as {
      AppModule: new () => unknown;
    };
    const { PrismaService } = requireCjs('../dist/database/prisma.service') as {
      PrismaService: new (...args: unknown[]) => unknown;
    };
    const { PASSWORD_RESET_DELIVERY } = requireCjs(
      '../dist/auth/password-reset-delivery.port',
    ) as { PASSWORD_RESET_DELIVERY: symbol };
    const { getConfig } = requireCjs('../dist/config/app.config') as {
      getConfig: () => { globalPrefix: string };
    };

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PASSWORD_RESET_DELIVERY)
      .useValue({
        sendPasswordReset: async () => undefined,
        sendEmailVerification: async (message: { rawToken: string }) => {
          deliveredToken = message.rawToken;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(getConfig().globalPrefix);
    await app.init();
    prisma = app.get(PrismaService) as typeof prisma;
    email = `signup-gate-${Date.now()}@example.com`;
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      const user = await prisma.user.findFirst({ where: { email }, select: { id: true } });
      if (user !== null) {
        await prisma.signupVerificationToken.deleteMany({ where: { userId: user.id } });
        await prisma.refreshToken.deleteMany({ where: { userId: user.id } });
        await prisma.user.deleteMany({ where: { id: user.id } });
      }
    }
    await app?.close();
  });

  const api = () => request(app.getHttpServer());

  it('creates a pending production account and denies its signup session', async () => {
    const registered = await api()
      .post('/api/v1/auth/register')
      .send({ role: 'customer', email, password: 'ValidPass123!' })
      .expect(201);
    expect(registered.body.data.user.status).toBe('pending');
    expect(registered.body.data.user.emailVerified).toBe(false);
    expect(deliveredToken).toBeTruthy();
    signupAccessToken = registered.body.data.accessToken as string;
    signupRefreshToken = registered.body.data.refreshToken as string;

    const denied = await api()
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${signupAccessToken}`)
      .expect(401);
    expect(denied.body.error.code).toBe('AUTH_REQUIRED');

    const pendingLogin = await api()
      .post('/api/v1/auth/login')
      .send({ email, password: 'ValidPass123!' })
      .expect(401);
    expect(pendingLogin.body.error.code).toBe('AUTH_INVALID');
  });

  it('keeps public resend available without disclosing account state', async () => {
    await api()
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'unknown-signup@example.com' })
      .expect(202);
    await api()
      .post('/api/v1/auth/resend-verification')
      .send({ email })
      .expect(202);
  });

  it('activates the correct account and issues a working verified session', async () => {
    const before = await prisma.user.findFirst({
      where: { email },
      select: { id: true, tokenVersion: true },
    });
    expect(before).not.toBeNull();

    await api().post('/api/v1/auth/verify-email').send({ token: deliveredToken }).expect(200);

    const after = await prisma.user.findFirst({
      where: { email },
      select: { id: true, tokenVersion: true },
    });
    expect(after?.id).toBe(before?.id);
    expect(after?.tokenVersion).toBe((before?.tokenVersion ?? 0) + 1);

    // The pre-verification access token is dead twice over: pending status
    // and the tokenVersion bump.
    await api()
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${signupAccessToken}`)
      .expect(401);

    // The pre-verification refresh token must also be dead; it must not
    // become usable merely because activation later succeeded.
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: signupRefreshToken })
      .expect(401);

    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email, password: 'ValidPass123!' })
      .expect(200);
    await api()
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${login.body.data.accessToken as string}`)
      .expect(200);
    expect(login.body.data.user.status).toBe('active');
    expect(login.body.data.user.emailVerified).toBe(true);
  });

  it('rejects replay and expired verification tokens', async () => {
    await api().post('/api/v1/auth/verify-email').send({ token: deliveredToken }).expect(401);

    const user = await prisma.user.findFirst({ where: { email }, select: { id: true } });
    const expiredRaw = `expired-${Date.now()}-token-value`;
    await prisma.signupVerificationToken.create({
      data: {
        userId: user?.id,
        email,
        tokenHash: hashToken(expiredRaw),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await api().post('/api/v1/auth/verify-email').send({ token: expiredRaw }).expect(401);
  });
});
