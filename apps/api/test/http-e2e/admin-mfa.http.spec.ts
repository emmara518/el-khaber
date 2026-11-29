import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { hashPassword } from '../../dist/auth/password';
import {
  generateTotp,
  hashRecoveryCode,
} from '../../dist/admin/admin-mfa';

import {
  PASSWORD,
  TEST_ADMIN_MFA_SECRET,
  base,
  createHttpTestApp,
  resetDatabase,
  seedAdmin,
  seedBaseline,
  type HttpTestContext,
} from './harness';

let ctx: HttpTestContext;
const email = 'mfa-admin@example.com';

function code(): string {
  return generateTotp(TEST_ADMIN_MFA_SECRET);
}

async function challenge(target = email): Promise<string> {
  const res = await request(ctx.app.getHttpServer())
    .post(`${base}/admin/auth/login`)
    .send({ email: target, password: PASSWORD })
    .expect(200);
  expect(res.body.data.mfaRequired).toBe(true);
  expect(res.body.data.accessToken).toBeUndefined();
  return res.body.data.challengeToken as string;
}

describe('admin MFA enforcement', () => {
  beforeAll(async () => {
    process.env['CORS_ORIGINS'] = 'https://admin.example.test';
    ctx = await createHttpTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
    await ctx.prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    await seedBaseline(ctx.prisma);
    await seedAdmin(ctx.prisma, email);
  });

  it('requires MFA and never exposes an access token from password login', async () => {
    const token = await challenge();
    expect(token).toBeTypeOf('string');
    const denied = await request(ctx.app.getHttpServer())
      .get(`${base}/admin/me`)
      .set('Authorization', `Bearer ${token}`);
    expect(denied.status).toBe(401);
  });

  it('rejects a wrong TOTP code', async () => {
    const token = await challenge();
    const res = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/mfa/verify`)
      .send({ challengeToken: token, code: '000000' });
    expect(res.status).toBe(401);
  });

  it('verifies TOTP, issues a session, and rejects code replay', async () => {
    const token = await challenge();
    const totp = code();
    const verified = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/mfa/verify`)
      .send({ challengeToken: token, code: totp })
      .expect(200);
    expect(verified.body.data.accessToken).toBeTypeOf('string');
    await request(ctx.app.getHttpServer())
      .get(`${base}/admin/me`)
      .set('Authorization', `Bearer ${verified.body.data.accessToken}`)
      .expect(200);

    const secondChallenge = await challenge();
    const replay = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/mfa/verify`)
      .send({ challengeToken: secondChallenge, code: totp });
    expect(replay.status).toBe(401);
  });

  it('uses a recovery code once and invalidates existing sessions', async () => {
    const totpChallenge = await challenge();
    const first = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/mfa/verify`)
      .send({ challengeToken: totpChallenge, code: code() })
      .expect(200);
    const oldAccess = first.body.data.accessToken as string;

    const recovery = 'ABCDE-FGHIJ';
    await ctx.prisma.adminMfaRecoveryCode.create({
      data: {
        adminId: (await ctx.prisma.adminUser.findUniqueOrThrow({ where: { email } })).id,
        codeHash: hashRecoveryCode(recovery),
      },
    });

    const recoveryChallenge = await challenge();
    const recovered = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/mfa/verify`)
      .send({ challengeToken: recoveryChallenge, code: recovery })
      .expect(200);
    expect(recovered.body.data.accessToken).toBeTypeOf('string');

    const stale = await request(ctx.app.getHttpServer())
      .get(`${base}/admin/me`)
      .set('Authorization', `Bearer ${oldAccess}`);
    expect(stale.status).toBe(401);

    const replayChallenge = await challenge();
    const replay = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/mfa/verify`)
      .send({ challengeToken: replayChallenge, code: recovery });
    expect(replay.status).toBe(401);
  });

  it('withholds the browser cookie until MFA verification', async () => {
    const login = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/web/session/login`)
      .set('Origin', 'https://admin.example.test')
      .send({ email, password: PASSWORD })
      .expect(200);
    expect(login.body.data.mfaRequired).toBe(true);
    expect(login.headers['set-cookie']).toBeUndefined();
    const verified = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/web/session/mfa/verify`)
      .set('Origin', 'https://admin.example.test')
      .send({ challengeToken: login.body.data.challengeToken, code: code() })
      .expect(200);
    const cookies = verified.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((cookie) => cookie.includes('khabir_admin_session='))).toBe(true);
    expect(cookies.some((cookie) => cookie.toLowerCase().includes('httponly'))).toBe(true);
  });

  it('refuses password login for an admin without MFA enrollment', async () => {
    const unenrolled = 'mfa-unenrolled@example.com';
    await ctx.prisma.adminUser.create({
      data: {
        email: unenrolled,
        passwordHash: await hashPassword(PASSWORD),
        role: 'super_admin',
        status: 'active',
      },
    });
    const res = await request(ctx.app.getHttpServer())
      .post(`${base}/admin/auth/login`)
      .send({ email: unenrolled, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.data?.accessToken).toBeUndefined();
  });
});
