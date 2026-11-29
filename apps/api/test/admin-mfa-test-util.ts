import { encryptMfaSecret, generateTotp } from '../dist/admin/admin-mfa';
import request from 'supertest';

import type { INestApplication } from '@nestjs/common';

export const TEST_ADMIN_MFA_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

export function testAdminMfaFields(): {
  mfaSecretEncrypted: string;
  mfaEnabledAt: Date;
  mfaLastUsedCounter: null;
} {
  return {
    mfaSecretEncrypted: encryptMfaSecret(TEST_ADMIN_MFA_SECRET),
    mfaEnabledAt: new Date(),
    mfaLastUsedCounter: null,
  };
}

export function testAdminMfaCode(): string {
  return generateTotp(TEST_ADMIN_MFA_SECRET);
}

export interface FakeAdminMfaStore {
  adminUsers: Array<{ email: string; mfaLastUsedCounter?: number | null }>;
}

export async function loginAdminMfaForFake(
  app: INestApplication,
  prisma: FakeAdminMfaStore,
  email: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string; user: { id: string } }> {
  const admin = prisma.adminUsers.find((row) => row.email === email);
  if (admin === undefined) throw new Error('Admin fixture not found');
  admin.mfaLastUsedCounter = null;
  const login = await request(app.getHttpServer())
    .post('/api/v1/admin/auth/login')
    .send({ email, password });
  if (login.status !== 200 || typeof login.body.data?.challengeToken !== 'string') {
    throw new Error(`Admin MFA challenge failed (${String(login.status)})`);
  }
  const verify = await request(app.getHttpServer())
    .post('/api/v1/admin/auth/mfa/verify')
    .send({ challengeToken: login.body.data.challengeToken, code: testAdminMfaCode() });
  if (verify.status !== 200 || typeof verify.body.data?.accessToken !== 'string') {
    throw new Error(`Admin MFA verification failed (${String(verify.status)})`);
  }
  return verify.body.data;
}