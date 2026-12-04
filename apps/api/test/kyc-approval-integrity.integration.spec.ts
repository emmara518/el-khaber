import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { KycAdminService } from '../src/kyc/kyc-admin.service';
import { LocalProofStorageAdapter } from '../src/storage/local-proof-storage.adapter';

import { readTestDatabaseUrl, withTestPoolLimit } from './real-db-url';

const realDbUrl = withTestPoolLimit(readTestDatabaseUrl());
const hasRealDb = realDbUrl !== '';
const PROBE = 'kyc-integrity';
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const originalLocalDir = process.env['PROOF_LOCAL_DIR'];

describe.skipIf(!hasRealDb)('KYC approval integrity (real PostgreSQL + local storage)', () => {
  let prisma: PrismaClient;
  let storage: LocalProofStorageAdapter;
  let service: KycAdminService;
  let root = '';
  let submissionId = '';
  let userId = '';
  const keys: string[] = [];
  const contents = new Map<string, Uint8Array>();

  beforeAll(async () => {
    if (!hasRealDb) return;
    root = await fs.mkdtemp(join(tmpdir(), 'khabir-kyc-approval-'));
    process.env['PROOF_LOCAL_DIR'] = root;
    process.env['PROOF_STORAGE_PROVIDER'] = 'local';
    prisma = new PrismaClient({ datasources: { db: { url: realDbUrl } } });
    storage = new LocalProofStorageAdapter();
    service = new KycAdminService(
      prisma as never,
      { log: async () => undefined } as never,
      { create: async () => undefined } as never,
      storage,
    );
    await clean();
    await seed();
  });

  afterAll(async () => {
    if (!hasRealDb) return;
    await clean();
    await prisma.$disconnect();
    if (originalLocalDir === undefined) delete process.env['PROOF_LOCAL_DIR'];
    else process.env['PROOF_LOCAL_DIR'] = originalLocalDir;
    await fs.rm(root, { recursive: true, force: true });
  });

  async function clean(): Promise<void> {
    await prisma.user.deleteMany({ where: { email: { startsWith: `${PROBE}-` } } });
    await prisma.adminUser.deleteMany({ where: { email: { startsWith: `${PROBE}-` } } });
  }

  async function seed(): Promise<void> {
    await prisma.adminUser.create({
      data: {
        id: ADMIN,
        email: `${PROBE}-admin@example.com`,
        passwordHash: 'probe',
        role: 'super_admin',
        status: 'active',
      },
    });
    const user = await prisma.user.create({
      data: {
        email: `${PROBE}-tech@example.com`,
        passwordHash: 'probe',
        role: 'technician',
        status: 'active',
      },
    });
    userId = user.id;
    await prisma.technicianProfile.create({
      data: { userId: user.id, displayName: PROBE, verificationStatus: 'pending' },
    });
    const submission = await prisma.kycSubmission.create({
      data: { userId: user.id, role: 'technician', status: 'pending' },
    });
    submissionId = submission.id;
    for (const type of ['national_id_front', 'national_id_back', 'selfie'] as const) {
      const key = `kyc/${user.id}/${submission.id}/${randomUUID()}.png`;
      const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, type.length]);
      contents.set(type, bytes);
      keys.push(key);
      await storage.putBuffer(key, bytes, 'image/png');
      const hash = await storage.sha256(key);
      await prisma.kycDocument.create({
        data: {
          submissionId: submission.id,
          type,
          storageKey: key,
          mimeType: 'image/png',
          byteSize: bytes.byteLength,
          sha256: hash,
          confirmedAt: new Date(),
        },
      });
    }
  }

  it('rejects approval after a stored byte changes, then succeeds after restoring the bytes', async () => {
    if (!hasRealDb) return;
    const key = keys[0];
    expect(key).toBeDefined();
    if (key === undefined) return;
    const original = contents.get('national_id_front');
    expect(original).toBeDefined();
    if (original === undefined) return;

    await storage.putBuffer(key, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]), 'image/png');
    await expect(service.approve(ADMIN, submissionId)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
    });
    await expect(
      prisma.kycSubmission.findUniqueOrThrow({ where: { id: submissionId } }),
    ).resolves.toMatchObject({ status: 'pending' });

    await storage.putBuffer(key, original, 'image/png');
    await expect(service.approve(ADMIN, submissionId)).resolves.toMatchObject({
      status: 'approved',
    });
    await expect(
      prisma.kycSubmission.findUniqueOrThrow({ where: { id: submissionId } }),
    ).resolves.toMatchObject({ status: 'approved' });
    await expect(
      prisma.technicianProfile.findFirstOrThrow({ where: { userId } }),
    ).resolves.toMatchObject({ verificationStatus: 'verified' });
  });
});
