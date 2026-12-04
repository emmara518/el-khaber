import process from 'node:process';

import { PrismaClient } from '@prisma/client';

import {
  buildMfaProvisioning,
  encryptMfaSecret,
  hashRecoveryCode,
} from '../src/admin/admin-mfa';

function fail(message: string): never {
  process.stderr.write(`admin-mfa-provision: ${message}\n`);
  process.exit(1);
}

function readEmail(): string {
  const index = process.argv.indexOf('--email');
  const email = index >= 0 ? process.argv[index + 1] : undefined;
  if (email === undefined || email.trim().length === 0) {
    fail('usage: pnpm admin:mfa:provision --email <admin-email> [--reset]');
  }
  return email.trim().toLowerCase();
}

async function main(): Promise<void> {
  if (process.env['ALLOW_ADMIN_MFA'] !== 'true') {
    fail('refused. Set ALLOW_ADMIN_MFA=true explicitly for this run.');
  }
  const email = readEmail();
  const reset = process.argv.includes('--reset');

  const prisma = new PrismaClient();
  try {
    const admin = await prisma.adminUser.findUnique({ where: { email } });
    if (admin === null) {
      fail(`no admin exists with email ${email}.`);
    }
    if (admin.mfaEnabledAt !== null && !reset) {
      fail('MFA is already enabled. Re-run with --reset only after owner approval.');
    }

    const mfa = buildMfaProvisioning(admin.email);
    await prisma.$transaction(async (tx) => {
      await tx.adminUser.update({
        where: { id: admin.id },
        data: {
          mfaSecretEncrypted: encryptMfaSecret(mfa.secret),
          mfaEnabledAt: new Date(),
          mfaLastUsedCounter: null,
          tokenVersion: { increment: 1 },
        },
      });
      await tx.adminRefreshToken.updateMany({
        where: { adminId: admin.id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'mfa_reset' },
      });
      await tx.adminMfaRecoveryCode.deleteMany({ where: { adminId: admin.id } });
      await tx.adminMfaRecoveryCode.createMany({
        data: mfa.recoveryCodes.map((code) => ({
          adminId: admin.id,
          codeHash: hashRecoveryCode(code),
        })),
      });
      await tx.auditLog.create({
        data: {
          actorAdminId: admin.id,
          entityType: 'admin_user',
          entityId: admin.id,
          action: reset ? 'admin.mfa.reset' : 'admin.mfa.provision',
          afterJson: { mfa_enabled: true, reset },
        },
      });
    });

    process.stdout.write(`MFA provisioned for ${admin.email} (${admin.id}).\n`);
    process.stdout.write(`TOTP secret: ${mfa.secret}\n`);
    process.stdout.write(`TOTP URI: ${mfa.otpauthUri}\n`);
    process.stdout.write('Recovery codes (shown once):\n');
    for (const code of mfa.recoveryCodes) {
      process.stdout.write(`  ${code}\n`);
    }
    process.stdout.write('Store these in the approved secret vault; they will not be shown again.\n');
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : 'unexpected failure');
});
