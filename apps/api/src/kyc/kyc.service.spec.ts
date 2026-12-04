/**
 * Unit tests for the user-facing KYC lifecycle. Prisma, storage, audit and
 * rate-limit boundaries are mocked: no PostgreSQL, no S3, no network.
 *
 * Focus: ownership, draft/state enforcement, key-prefix injection, MIME/
 * size/magic-byte validation, cleanup safety, audit payload hygiene.
 */

import 'reflect-metadata';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { KycService } from './kyc.service';

import type { RateLimitService } from '../common/rate-limit/rate-limit.service';
import type { StoragePort } from '../storage/storage.port';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER_USER = '22222222-2222-4222-8222-222222222222';
const SUBMISSION = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-01-02T03:04:05.000Z');
const KEY = `kyc/${USER}/${SUBMISSION}/123e4567-e89b-42d3-a456-426614174000.png`;
const OLD_KEY = `kyc/${USER}/${SUBMISSION}/223e4567-e89b-42d3-a456-426614174000.png`;
const SHA = 'a'.repeat(64);

const PNG_PREFIX = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_PREFIX = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const PDF_PREFIX = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0, 0, 0, 0]);

const MAX_BYTES = 10 * 1024 * 1024;

interface Mocks {
  service: KycService;
  submissionFindFirst: ReturnType<typeof vi.fn>;
  submissionCreate: ReturnType<typeof vi.fn>;
  submissionUpdateMany: ReturnType<typeof vi.fn>;
  documentFindFirst: ReturnType<typeof vi.fn>;
  documentFindMany: ReturnType<typeof vi.fn>;
  documentCreate: ReturnType<typeof vi.fn>;
  documentUpdate: ReturnType<typeof vi.fn>;
  queryRaw: ReturnType<typeof vi.fn>;
  auditLog: ReturnType<typeof vi.fn>;
  checkLimit: ReturnType<typeof vi.fn>;
  storage: {
    presignPut: ReturnType<typeof vi.fn>;
    presignGet: ReturnType<typeof vi.fn>;
    head: ReturnType<typeof vi.fn>;
    sha256: ReturnType<typeof vi.fn>;
    readPrefix: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
}

function documentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'doc-1',
    type: 'national_id_front',
    mimeType: 'image/png',
    byteSize: 1024,
    confirmedAt: NOW,
    createdAt: NOW,
    ...overrides,
  };
}

function submissionRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: SUBMISSION,
    userId: USER,
    role: 'technician',
    status: 'draft',
    version: 1,
    submittedAt: null,
    reviewedAt: null,
    rejectionReason: null,
    createdAt: NOW,
    updatedAt: NOW,
    documents: [],
    ...overrides,
  };
}

function createService(): Mocks {
  const submissionFindFirst = vi.fn();
  const submissionCreate = vi.fn();
  const submissionUpdateMany = vi.fn();
  const documentFindFirst = vi.fn().mockResolvedValue(null);
  const documentFindMany = vi.fn().mockResolvedValue([]);
  const documentCreate = vi.fn();
  const documentUpdate = vi.fn();
  const queryRaw = vi.fn().mockResolvedValue([]);
  const auditLog = vi.fn().mockResolvedValue(undefined);
  const checkLimit = vi.fn().mockResolvedValue({
    allowed: true,
    remaining: 19,
    resetAt: new Date(NOW.getTime() + 900_000),
    limit: 20,
    ttlSeconds: 900,
  });
  const storage = {
    provider: 'local' as const,
    presignPut: vi.fn(async (key: string, mime: string) => ({
      url: `https://storage.test/${key}`,
      key,
      expiresInSeconds: 300,
      requiredHeaders: { 'Content-Type': mime },
      maxBytes: MAX_BYTES,
    })),
    presignGet: vi.fn(async (key: string) => ({
      url: `https://storage.test/${key}`,
      key,
      expiresInSeconds: 300,
    })),
    head: vi.fn(async () => ({ exists: true, sizeBytes: 1024, mimeType: 'image/png' })),
    sha256: vi.fn(async () => SHA),
    readPrefix: vi.fn(async () => PNG_PREFIX),
    delete: vi.fn(async () => undefined),
  };

  const prisma: Record<string, unknown> = {
    kycSubmission: {
      findFirst: submissionFindFirst,
      create: submissionCreate,
      updateMany: submissionUpdateMany,
    },
    kycDocument: {
      findFirst: documentFindFirst,
      findMany: documentFindMany,
      create: documentCreate,
      update: documentUpdate,
    },
    $queryRaw: queryRaw,
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  };

  const service = new KycService(
    prisma as never,
    { log: auditLog } as never,
    { checkLimit } as unknown as RateLimitService,
    storage as unknown as StoragePort,
  );
  return {
    service,
    submissionFindFirst,
    submissionCreate,
    submissionUpdateMany,
    documentFindFirst,
    documentFindMany,
    documentCreate,
    documentUpdate,
    queryRaw,
    auditLog,
    checkLimit,
    storage,
  };
}

function expectNoStorageKey(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  expect(serialized).not.toContain('storageKey');
  expect(serialized).not.toContain('kyc/');
  expect(serialized).not.toContain('https://');
}

describe('KycService.getStatus', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('returns the latest submission metadata and missing required documents', async () => {
    mocks.submissionFindFirst.mockResolvedValue(submissionRow({ documents: [documentRow()] }));

    const result = await mocks.service.getStatus(USER, 'technician');

    expect(result.requiredDocuments).toEqual(['national_id_front', 'national_id_back', 'selfie']);
    expect(result.missingDocuments).toEqual(['national_id_back', 'selfie']);
    expect(result.submission?.documents).toHaveLength(1);
    expectNoStorageKey(result);
    expect(mocks.submissionFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER, role: 'technician' },
      }),
    );
  });

  it('returns an empty state before the first submission', async () => {
    mocks.submissionFindFirst.mockResolvedValue(null);
    const result = await mocks.service.getStatus(USER, 'merchant');
    expect(result.submission).toBeNull();
    expect(result.requiredDocuments).toEqual([
      'national_id_front',
      'national_id_back',
      'commercial_register',
    ]);
    expect(result.missingDocuments).toEqual(result.requiredDocuments);
  });

  it('rejects roles that do not own a KYC flow (403)', async () => {
    await expect(mocks.service.getStatus(USER, 'customer')).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });
    expect(mocks.submissionFindFirst).not.toHaveBeenCalled();
  });
});

describe('KycService.createOrReuseSubmission', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('reuses the active submission without writing or auditing', async () => {
    mocks.submissionFindFirst.mockResolvedValue(submissionRow({ status: 'pending', version: 2 }));

    const result = await mocks.service.createOrReuseSubmission(USER, 'technician');

    expect(result.created).toBe(false);
    expect(result.submission.version).toBe(2);
    expect(mocks.submissionCreate).not.toHaveBeenCalled();
    expect(mocks.auditLog).not.toHaveBeenCalled();
    expect(mocks.queryRaw).toHaveBeenCalledOnce();
  });

  it('creates the next version after a rejection and audits it', async () => {
    mocks.submissionFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ version: 2 });
    mocks.submissionCreate.mockResolvedValue(submissionRow({ version: 3 }));

    const result = await mocks.service.createOrReuseSubmission(USER, 'technician');

    expect(result.created).toBe(true);
    expect(mocks.submissionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { userId: USER, role: 'technician', status: 'draft', version: 3 },
      }),
    );
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: USER,
        action: 'user.kyc.submission_create',
        entityId: SUBMISSION,
      }),
      expect.anything(),
    );
  });

  it('rejects customer accounts (403)', async () => {
    await expect(mocks.service.createOrReuseSubmission(USER, 'customer')).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });
  });
});

describe('KycService.requestUploadUrl', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      role: 'technician',
      status: 'draft',
    });
  });

  it('issues an owner-scoped server-generated key and audits without the key', async () => {
    const result = await mocks.service.requestUploadUrl(
      USER,
      'technician',
      SUBMISSION,
      'national_id_front',
      'IMAGE/PNG',
    );

    const [key, mime] = mocks.storage.presignPut.mock.calls[0] as [string, string];
    expect(mime).toBe('image/png');
    expect(key.startsWith(`kyc/${USER}/${SUBMISSION}/`)).toBe(true);
    expect(key.endsWith('.png')).toBe(true);
    expect(result).toMatchObject({
      submissionId: SUBMISSION,
      type: 'national_id_front',
      storageKey: key,
      expiresInSeconds: 300,
      maxBytes: MAX_BYTES,
    });
    expect(mocks.checkLimit).toHaveBeenCalledWith('kyc-upload', `kyc-upload:${USER}`);
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: USER,
        action: 'user.kyc.document_upload_url',
        entityId: SUBMISSION,
        after: { documentType: 'national_id_front', mimeType: 'image/png' },
      }),
    );
    expect(JSON.stringify(mocks.auditLog.mock.calls[0])).not.toContain('kyc/');
  });

  it('fails closed when an adapter issues an upload URL beyond the KYC ceiling', async () => {
    mocks.storage.presignPut.mockResolvedValueOnce({
      url: 'https://storage.test/put',
      key: KEY,
      expiresInSeconds: 86_400,
      requiredHeaders: {},
      maxBytes: MAX_BYTES,
    });

    await expect(
      mocks.service.requestUploadUrl(
        USER,
        'technician',
        SUBMISSION,
        'national_id_front',
        'image/png',
      ),
    ).rejects.toMatchObject({ code: 'INTERNAL_ERROR', status: 500 });
    expect(mocks.auditLog).not.toHaveBeenCalled();
  });

  it('rejects non-allowlisted MIME types before any storage or DB work', async () => {
    await expect(
      mocks.service.requestUploadUrl(USER, 'technician', SUBMISSION, 'selfie', 'application/pdf'),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', status: 400 });
    expect(mocks.submissionFindFirst).not.toHaveBeenCalled();
    expect(mocks.storage.presignPut).not.toHaveBeenCalled();
  });

  it('rate-limits upload-grant minting per account', async () => {
    mocks.checkLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: new Date(NOW.getTime() + 900_000),
      limit: 20,
      ttlSeconds: 900,
    });

    await expect(
      mocks.service.requestUploadUrl(USER, 'technician', SUBMISSION, 'selfie', 'image/png'),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429 });
    expect(mocks.storage.presignPut).not.toHaveBeenCalled();
  });

  it('returns a uniform 404 for missing, foreign-owned and cross-role submissions', async () => {
    mocks.submissionFindFirst.mockResolvedValueOnce(null);
    await expect(
      mocks.service.requestUploadUrl(USER, 'technician', SUBMISSION, 'selfie', 'image/png'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });

    mocks.submissionFindFirst.mockResolvedValueOnce({
      id: SUBMISSION,
      role: 'merchant',
      status: 'draft',
    });
    await expect(
      mocks.service.requestUploadUrl(USER, 'technician', SUBMISSION, 'selfie', 'image/png'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    expect(mocks.storage.presignPut).not.toHaveBeenCalled();
  });

  it('returns 409 once the submission is no longer a draft', async () => {
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      role: 'technician',
      status: 'pending',
    });
    await expect(
      mocks.service.requestUploadUrl(USER, 'technician', SUBMISSION, 'selfie', 'image/png'),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.storage.presignPut).not.toHaveBeenCalled();
  });
});

describe('KycService.confirmDocument', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      role: 'technician',
      status: 'draft',
    });
    mocks.submissionUpdateMany.mockResolvedValue({ count: 1 });
  });

  it('HEAD-validates, sniffs magic bytes and binds a new document', async () => {
    mocks.documentFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    mocks.documentCreate.mockResolvedValue(documentRow());

    const result = await mocks.service.confirmDocument(
      USER,
      'technician',
      SUBMISSION,
      'national_id_front',
      KEY,
    );

    expect(mocks.storage.head).toHaveBeenCalledWith(KEY);
    expect(mocks.storage.readPrefix).toHaveBeenCalledWith(KEY, 12);
    expect(mocks.documentCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          submissionId: SUBMISSION,
          type: 'national_id_front',
          storageKey: KEY,
          mimeType: 'image/png',
          byteSize: 1024,
          sha256: SHA,
        }),
      }),
    );
    expect(result).toMatchObject({ submissionId: SUBMISSION });
    expectNoStorageKey(result);
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'user.kyc.document_confirm',
        after: expect.objectContaining({ documentType: 'national_id_front' }),
      }),
      expect.anything(),
    );
    // Audit evidence must never persist the storage key.
    expect(JSON.stringify(mocks.auditLog.mock.calls)).not.toContain(KEY);
  });

  it('rejects foreign/URL/traversal keys before touching storage', async () => {
    for (const bad of [
      'https://evil.example/doc.png',
      `kyc/${OTHER_USER}/${SUBMISSION}/123e4567-e89b-42d3-a456-426614174000.png`,
      `kyc/${USER}/${SUBMISSION}/../123e4567-e89b-42d3-a456-426614174000.png`,
      `kyc/${USER}/${SUBMISSION}/not-a-uuid.png`,
    ]) {
      await expect(
        mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'selfie', bad),
      ).rejects.toMatchObject({ code: 'UPLOAD_REJECTED', status: 400 });
    }
    expect(mocks.storage.head).not.toHaveBeenCalled();
    expect(mocks.submissionUpdateMany).not.toHaveBeenCalled();
  });

  it('rejects a missing object without attempting a delete', async () => {
    mocks.storage.head.mockResolvedValueOnce({
      exists: false,
      sizeBytes: null,
      mimeType: null,
    });

    await expect(
      mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'selfie', KEY),
    ).rejects.toMatchObject({ code: 'UPLOAD_REJECTED' });
    expect(mocks.storage.delete).not.toHaveBeenCalled();
    expect(mocks.submissionUpdateMany).not.toHaveBeenCalled();
  });

  it('rejects oversized objects', async () => {
    mocks.storage.head.mockResolvedValueOnce({
      exists: true,
      sizeBytes: MAX_BYTES + 1,
      mimeType: 'image/png',
    });
    await expect(
      mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'selfie', KEY),
    ).rejects.toMatchObject({ code: 'UPLOAD_REJECTED' });
    expect(mocks.storage.delete).toHaveBeenCalledWith(KEY);
  });

  it('rejects non-image magic bytes and declared/sniffed mismatches', async () => {
    mocks.storage.readPrefix.mockResolvedValueOnce(PDF_PREFIX);
    await expect(
      mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'selfie', KEY),
    ).rejects.toMatchObject({ code: 'UPLOAD_REJECTED' });

    mocks.storage.readPrefix.mockResolvedValueOnce(JPEG_PREFIX);
    await expect(
      mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'selfie', KEY),
    ).rejects.toMatchObject({ code: 'UPLOAD_REJECTED' });
    expect(mocks.storage.delete).toHaveBeenCalledWith(KEY);
  });

  it('replaces an existing document and deletes the superseded key only when unreferenced', async () => {
    mocks.documentFindFirst
      .mockResolvedValueOnce({ id: 'doc-old', storageKey: OLD_KEY })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    mocks.documentUpdate.mockResolvedValue(documentRow({ id: 'doc-old' }));

    await mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'national_id_front', KEY);

    expect(mocks.storage.delete).toHaveBeenCalledWith(OLD_KEY);
  });

  it('does not delete a key that is still referenced by another document row', async () => {
    mocks.documentFindFirst
      .mockResolvedValueOnce({ id: 'doc-old', storageKey: OLD_KEY })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'other-row' });
    mocks.documentUpdate.mockResolvedValue(documentRow({ id: 'doc-old' }));

    await mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'national_id_front', KEY);

    expect(mocks.storage.delete).not.toHaveBeenCalled();
  });

  it('rejects a key already attached to another document type (shared object)', async () => {
    mocks.documentFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'other-type' });

    await expect(
      mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'selfie', KEY),
    ).rejects.toMatchObject({ code: 'UPLOAD_REJECTED' });
    expect(mocks.storage.delete).not.toHaveBeenCalled();
  });

  it('returns 409 when a submit wins the status transition', async () => {
    mocks.submissionUpdateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'selfie', KEY),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.storage.delete).toHaveBeenCalledWith(KEY);
  });

  it('does not delete the key when a concurrent confirm already bound it (P2002)', async () => {
    mocks.documentFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'winner' });
    mocks.documentCreate.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));

    await expect(
      mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'national_id_front', KEY),
    ).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', status: 409 });
    expect(mocks.storage.delete).not.toHaveBeenCalled();
  });

  it('returns 404 for foreign/cross-role submissions without storage access', async () => {
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      role: 'merchant',
      status: 'draft',
    });
    await expect(
      mocks.service.confirmDocument(USER, 'technician', SUBMISSION, 'selfie', KEY),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    expect(mocks.storage.head).not.toHaveBeenCalled();
  });
});

describe('KycService.submit', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('rejects an incomplete document set with field errors', async () => {
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      role: 'technician',
      status: 'draft',
    });
    mocks.documentFindMany.mockResolvedValue([{ type: 'national_id_front', confirmedAt: NOW }]);

    await expect(mocks.service.submit(USER, 'technician', SUBMISSION)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
      fields: {
        national_id_back: expect.any(String),
        selfie: expect.any(String),
      },
    });
    expect(mocks.submissionUpdateMany).not.toHaveBeenCalled();
  });

  it('moves a fully documented draft to pending and audits it', async () => {
    mocks.submissionFindFirst
      .mockResolvedValueOnce({
        id: SUBMISSION,
        role: 'technician',
        status: 'draft',
      })
      .mockResolvedValueOnce(
        submissionRow({
          status: 'pending',
          submittedAt: NOW,
          documents: [documentRow()],
        }),
      );
    mocks.documentFindMany.mockResolvedValue([
      { type: 'national_id_front', confirmedAt: NOW },
      { type: 'national_id_back', confirmedAt: NOW },
      { type: 'selfie', confirmedAt: NOW },
    ]);
    mocks.submissionUpdateMany.mockResolvedValue({ count: 1 });

    const result = await mocks.service.submit(USER, 'technician', SUBMISSION);

    expect(mocks.submissionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: SUBMISSION, userId: USER, status: 'draft' },
        data: expect.objectContaining({ status: 'pending' }),
      }),
    );
    expect(result.status).toBe('pending');
    expectNoStorageKey(result);
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'user.kyc.submit', entityId: SUBMISSION }),
      expect.anything(),
    );
  });

  it('returns 409 when the submission is no longer a draft', async () => {
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      role: 'technician',
      status: 'approved',
    });
    await expect(mocks.service.submit(USER, 'technician', SUBMISSION)).rejects.toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
      status: 409,
    });
    expect(mocks.documentFindMany).not.toHaveBeenCalled();
  });

  it('returns 404 for foreign submissions', async () => {
    mocks.submissionFindFirst.mockResolvedValue(null);
    await expect(mocks.service.submit(USER, 'technician', SUBMISSION)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });
});

