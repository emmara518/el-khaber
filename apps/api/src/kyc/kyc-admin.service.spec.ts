/**
 * Unit tests for the admin KYC review boundary. Prisma, storage, audit and
 * notifications are mocked: no PostgreSQL, no S3, no network.
 *
 * Focus: admin review authorization surface (draft privacy, key binding,
 * live-object revalidation, TTL ceiling), decision atomicity inputs, and
 * the guarantee that list/detail/preview payloads never expose storage
 * keys or signed GET URLs outside the dedicated preview endpoint.
 */

import 'reflect-metadata';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { KycAdminService } from './kyc-admin.service';

import type { StoragePort } from '../storage/storage.port';

const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = '11111111-1111-4111-8111-111111111111';
const SUBMISSION = '33333333-3333-4333-8333-333333333333';
const DOCUMENT = '55555555-5555-4555-8555-555555555555';
const NOW = new Date('2026-01-02T03:04:05.000Z');
const KEY = `kyc/${USER}/${SUBMISSION}/123e4567-e89b-42d3-a456-426614174000.png`;
const SHA = 'a'.repeat(64);
const MAX_BYTES = 10 * 1024 * 1024;

const PNG_PREFIX = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_PREFIX = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);

interface Mocks {
  service: KycAdminService;
  submissionCount: ReturnType<typeof vi.fn>;
  submissionFindMany: ReturnType<typeof vi.fn>;
  submissionFindFirst: ReturnType<typeof vi.fn>;
  submissionUpdateMany: ReturnType<typeof vi.fn>;
  documentFindFirst: ReturnType<typeof vi.fn>;
  documentFindMany: ReturnType<typeof vi.fn>;
  userFindUnique: ReturnType<typeof vi.fn>;
  userFindMany: ReturnType<typeof vi.fn>;
  technicianUpdateMany: ReturnType<typeof vi.fn>;
  merchantUpdateMany: ReturnType<typeof vi.fn>;
  notificationsCreate: ReturnType<typeof vi.fn>;
  auditLog: ReturnType<typeof vi.fn>;
  storage: {
    presignPut: ReturnType<typeof vi.fn>;
    presignGet: ReturnType<typeof vi.fn>;
    head: ReturnType<typeof vi.fn>;
    sha256: ReturnType<typeof vi.fn>;
    previewOrigins: ReturnType<typeof vi.fn>;
    readPrefix: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
}

function documentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: DOCUMENT,
    submissionId: SUBMISSION,
    type: 'national_id_front',
    storageKey: KEY,
    confirmedAt: NOW,
    submission: { id: SUBMISSION, userId: USER, status: 'pending' },
    ...overrides,
  };
}

function createService(): Mocks {
  const submissionCount = vi.fn().mockResolvedValue(0);
  const submissionFindMany = vi.fn().mockResolvedValue([]);
  const submissionFindFirst = vi.fn();
  const submissionUpdateMany = vi.fn();
  const documentFindFirst = vi.fn().mockResolvedValue(null);
  const documentFindMany = vi.fn().mockResolvedValue([]);
  const userFindUnique = vi.fn().mockResolvedValue(null);
  const userFindMany = vi.fn().mockResolvedValue([]);
  const technicianUpdateMany = vi.fn().mockResolvedValue({ count: 0 });
  const merchantUpdateMany = vi.fn().mockResolvedValue({ count: 0 });
  const notificationsCreate = vi.fn().mockResolvedValue(undefined);
  const auditLog = vi.fn().mockResolvedValue(undefined);
  const storage = {
    provider: 'local' as const,
    presignPut: vi.fn(),
    presignGet: vi.fn(async (key: string) => ({
      url: `https://storage.test/${key}`,
      key,
      expiresInSeconds: 300,
    })),
    head: vi.fn(async () => ({ exists: true, sizeBytes: 1024, mimeType: 'image/png' })),
    sha256: vi.fn(async () => SHA),
    previewOrigins: vi.fn(() => ['https://storage.test']),
    readPrefix: vi.fn(async () => PNG_PREFIX),
    delete: vi.fn(async () => undefined),
  };

  const prisma: Record<string, unknown> = {
    kycSubmission: {
      count: submissionCount,
      findMany: submissionFindMany,
      findFirst: submissionFindFirst,
      updateMany: submissionUpdateMany,
    },
    kycDocument: {
      findFirst: documentFindFirst,
      findMany: documentFindMany,
    },
    user: {
      findUnique: userFindUnique,
      findMany: userFindMany,
    },
    technicianProfile: { updateMany: technicianUpdateMany },
    merchantProfile: { updateMany: merchantUpdateMany },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  };

  const service = new KycAdminService(
    prisma as never,
    { log: auditLog } as never,
    { create: notificationsCreate } as never,
    storage as unknown as StoragePort,
  );
  return {
    service,
    submissionCount,
    submissionFindMany,
    submissionFindFirst,
    submissionUpdateMany,
    documentFindFirst,
    documentFindMany,
    userFindUnique,
    userFindMany,
    technicianUpdateMany,
    merchantUpdateMany,
    notificationsCreate,
    auditLog,
    storage,
  };
}

function expectNoStorageKey(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  expect(serialized).not.toContain('storageKey');
  expect(serialized).not.toContain('kyc/');
  expect(serialized).not.toContain('https://storage.test');
}

describe('KycAdminService.listSubmissions', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('maps queue rows and owner summaries without storage keys', async () => {
    mocks.submissionCount.mockResolvedValue(2);
    mocks.submissionFindMany.mockResolvedValue([
      {
        id: SUBMISSION,
        userId: USER,
        role: 'technician',
        status: 'pending',
        version: 2,
        submittedAt: NOW,
        reviewedAt: null,
        rejectionReason: null,
        createdAt: NOW,
        _count: { documents: 3 },
      },
    ]);
    mocks.userFindMany.mockResolvedValue([
      { id: USER, phone: '+201000000000', email: 'user@example.test' },
    ]);

    const result = await mocks.service.listSubmissions({ page: 1, limit: 10 });

    expect(result.items).toEqual([
      {
        id: SUBMISSION,
        userId: USER,
        user: { id: USER, phone: '+201000000000', email: 'user@example.test' },
        role: 'technician',
        status: 'pending',
        version: 2,
        submittedAt: NOW.toISOString(),
        reviewedAt: null,
        rejectionReason: null,
        createdAt: NOW.toISOString(),
        documentCount: 3,
      },
    ]);
    expect(result.meta).toEqual({
      page: 1,
      limit: 10,
      total: 2,
      totalPages: 1,
      hasNext: false,
    });
    expectNoStorageKey(result);
  });

  it('applies status/role filters and pagination', async () => {
    await mocks.service.listSubmissions({
      status: 'pending',
      role: 'merchant',
      page: 2,
      limit: 5,
    });

    expect(mocks.submissionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'pending', role: 'merchant' },
        skip: 5,
        take: 5,
      }),
    );
  });
});

describe('KycAdminService.getSubmission', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
  });

  it('returns submission + document metadata only', async () => {
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      userId: USER,
      role: 'technician',
      status: 'pending',
      version: 2,
      submittedAt: NOW,
      reviewedAt: null,
      reviewedByAdminId: null,
      rejectionReason: null,
      createdAt: NOW,
      updatedAt: NOW,
      documents: [
        {
          id: DOCUMENT,
          type: 'national_id_front',
          mimeType: 'image/png',
          byteSize: 1024,
          confirmedAt: NOW,
          createdAt: NOW,
        },
      ],
    });
    mocks.userFindUnique.mockResolvedValue({
      id: USER,
      phone: '+201000000000',
      email: 'user@example.test',
    });

    const result = await mocks.service.getSubmission(SUBMISSION);

    expect(result.documents).toHaveLength(1);
    expect(result.user?.email).toBe('user@example.test');
    expectNoStorageKey(result);
  });

  it('returns 404 for unknown submissions', async () => {
    mocks.submissionFindFirst.mockResolvedValue(null);
    await expect(mocks.service.getSubmission(SUBMISSION)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });
});

describe('KycAdminService.getDocumentUrl', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
    mocks.documentFindFirst.mockResolvedValue(documentRow());
  });

  it('issues a short-lived audited GET for a submitted, valid document', async () => {
    const result = await mocks.service.getDocumentUrl(ADMIN, DOCUMENT);

    expect(mocks.storage.head).toHaveBeenCalledWith(KEY);
    expect(mocks.storage.readPrefix).toHaveBeenCalledWith(KEY, 12);
    expect(mocks.storage.presignGet).toHaveBeenCalledWith(KEY);
    expect(result).toEqual({
      documentId: DOCUMENT,
      submissionId: SUBMISSION,
      type: 'national_id_front',
      downloadUrl: `https://storage.test/${KEY}`,
      expiresInSeconds: 300,
    });
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorAdminId: ADMIN,
        action: 'admin.kyc.document_view',
        entityId: DOCUMENT,
        after: expect.objectContaining({ submissionStatus: 'pending' }),
      }),
    );
    // The response intentionally contains the signed URL; it must not
    // contain the storage key itself, and the audit must never persist it.
    expect(JSON.stringify(result)).not.toContain('storageKey');
    expect(JSON.stringify(mocks.auditLog.mock.calls)).not.toContain(KEY);
  });

  it('returns 404 for unknown and unconfirmed documents without storage access', async () => {
    mocks.documentFindFirst.mockResolvedValueOnce(null);
    await expect(mocks.service.getDocumentUrl(ADMIN, DOCUMENT)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });

    mocks.documentFindFirst.mockResolvedValueOnce(documentRow({ confirmedAt: null }));
    await expect(mocks.service.getDocumentUrl(ADMIN, DOCUMENT)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(mocks.storage.head).not.toHaveBeenCalled();
    expect(mocks.storage.presignGet).not.toHaveBeenCalled();
  });

  it('keeps draft documents private (uniform 404, audited denial)', async () => {
    mocks.documentFindFirst.mockResolvedValue(
      documentRow({ submission: { id: SUBMISSION, userId: USER, status: 'draft' } }),
    );

    await expect(mocks.service.getDocumentUrl(ADMIN, DOCUMENT)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(mocks.storage.head).not.toHaveBeenCalled();
    expect(mocks.storage.presignGet).not.toHaveBeenCalled();
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.kyc.document_view_denied',
        after: expect.objectContaining({ reason: 'draft_submission' }),
      }),
    );
  });

  it('refuses a storage key that is not bound to the document submission', async () => {
    mocks.documentFindFirst.mockResolvedValue(
      documentRow({ storageKey: `payment-proofs/${USER}/${SUBMISSION}/x.png` }),
    );

    await expect(mocks.service.getDocumentUrl(ADMIN, DOCUMENT)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(mocks.storage.head).not.toHaveBeenCalled();
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.kyc.document_view_denied',
        after: expect.objectContaining({ reason: 'invalid_storage_key' }),
      }),
    );
  });

  it('refuses missing, oversized, non-image and mismatched live objects', async () => {
    const cases: Array<{
      head?: Record<string, unknown>;
      prefix?: Uint8Array;
      reason: string;
    }> = [
      { head: { exists: false, sizeBytes: null, mimeType: null }, reason: 'missing_object' },
      {
        head: { exists: true, sizeBytes: MAX_BYTES + 1, mimeType: 'image/png' },
        reason: 'invalid_object_size',
      },
      {
        head: { exists: true, sizeBytes: 1024, mimeType: 'text/html' },
        reason: 'invalid_object_mime',
      },
      {
        head: { exists: true, sizeBytes: 1024, mimeType: 'image/png' },
        prefix: JPEG_PREFIX,
        reason: 'object_content_mismatch',
      },
    ];

    for (const testCase of cases) {
      const local = createService();
      local.documentFindFirst.mockResolvedValue(documentRow());
      if (testCase.head !== undefined) {
        local.storage.head.mockResolvedValueOnce(testCase.head);
      }
      if (testCase.prefix !== undefined) {
        local.storage.readPrefix.mockResolvedValueOnce(testCase.prefix);
      }

      await expect(local.service.getDocumentUrl(ADMIN, DOCUMENT)).rejects.toMatchObject({
        code: 'NOT_FOUND',
        status: 404,
      });
      expect(local.storage.presignGet).not.toHaveBeenCalled();
      expect(local.auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'admin.kyc.document_view_denied',
          after: expect.objectContaining({ reason: testCase.reason }),
        }),
      );
    }
  });

  it('refuses non-web preview URL schemes from the adapter', async () => {
    for (const url of ['local://kyc/doc.png', 'javascript:alert(1)', 'data:image/png;base64,AA']) {
      const local = createService();
      local.documentFindFirst.mockResolvedValue(documentRow());
      local.storage.presignGet.mockResolvedValueOnce({
        url,
        key: KEY,
        expiresInSeconds: 300,
      });

      await expect(local.service.getDocumentUrl(ADMIN, DOCUMENT)).rejects.toMatchObject({
        code: 'NOT_FOUND',
        status: 404,
      });
      expect(local.auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'admin.kyc.document_view_denied',
          after: expect.objectContaining({ reason: 'untrusted_preview_url' }),
        }),
      );
    }
  });

  it('fails closed when an adapter issues a URL beyond the KYC TTL ceiling', async () => {
    mocks.storage.presignGet.mockResolvedValueOnce({
      url: 'https://storage.test/too-long',
      key: KEY,
      expiresInSeconds: 600,
    });

    await expect(mocks.service.getDocumentUrl(ADMIN, DOCUMENT)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 500,
    });
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.kyc.document_view_denied',
        after: expect.objectContaining({ reason: 'ttl_exceeded' }),
      }),
    );
  });
});

describe('KycAdminService.approve', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      userId: USER,
      role: 'technician',
      status: 'pending',
    });
    mocks.documentFindMany.mockResolvedValue([
      { type: 'national_id_front', storageKey: KEY, sha256: SHA, confirmedAt: NOW },
      { type: 'national_id_back', storageKey: KEY, sha256: SHA, confirmedAt: NOW },
      { type: 'selfie', storageKey: KEY, sha256: SHA, confirmedAt: NOW },
    ]);
    mocks.submissionUpdateMany.mockResolvedValue({ count: 1 });
    mocks.technicianUpdateMany.mockResolvedValue({ count: 1 });
  });

  it('approves atomically, verifies the profile, audits and notifies', async () => {
    const result = await mocks.service.approve(ADMIN, SUBMISSION);

    expect(mocks.submissionUpdateMany).toHaveBeenCalledWith({
      where: { id: SUBMISSION, status: 'pending' },
      data: {
        status: 'approved',
        reviewedAt: expect.any(Date),
        reviewedByAdminId: ADMIN,
        rejectionReason: null,
      },
    });
    expect(mocks.technicianUpdateMany).toHaveBeenCalledWith({
      where: { userId: USER },
      data: { verificationStatus: 'verified' },
    });
    expect(mocks.auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorAdminId: ADMIN,
        action: 'admin.kyc.approved',
        entityId: SUBMISSION,
      }),
      expect.anything(),
    );
    expect(mocks.notificationsCreate).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({ type: 'verification' }),
      expect.anything(),
    );
    expect(result).toMatchObject({
      id: SUBMISSION,
      status: 'approved',
      reviewedByAdminId: ADMIN,
    });
  });

  it('fails closed when the stored object hash differs from the confirmed hash', async () => {
    mocks.storage.sha256.mockResolvedValueOnce('b'.repeat(64));

    await expect(mocks.service.approve(ADMIN, SUBMISSION)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
    });
    expect(mocks.submissionUpdateMany).not.toHaveBeenCalled();
    expect(mocks.technicianUpdateMany).not.toHaveBeenCalled();
    expect(mocks.notificationsCreate).not.toHaveBeenCalled();
  });

  it('fails closed when a confirmed document has no integrity hash', async () => {
    mocks.documentFindMany.mockResolvedValue([
      { type: 'national_id_front', storageKey: KEY, sha256: null, confirmedAt: NOW },
      { type: 'national_id_back', storageKey: KEY, sha256: null, confirmedAt: NOW },
      { type: 'selfie', storageKey: KEY, sha256: null, confirmedAt: NOW },
    ]);

    await expect(mocks.service.approve(ADMIN, SUBMISSION)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
    });
    expect(mocks.submissionUpdateMany).not.toHaveBeenCalled();
  });

  it('never approves an incomplete document set', async () => {
    mocks.documentFindMany.mockResolvedValue([
      { type: 'national_id_front', storageKey: KEY, sha256: SHA, confirmedAt: NOW },
    ]);

    await expect(mocks.service.approve(ADMIN, SUBMISSION)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
    });
    expect(mocks.submissionUpdateMany).not.toHaveBeenCalled();
    expect(mocks.technicianUpdateMany).not.toHaveBeenCalled();
    expect(mocks.notificationsCreate).not.toHaveBeenCalled();
  });

  it('returns 409 when the submission is not pending', async () => {
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      userId: USER,
      role: 'technician',
      status: 'approved',
    });

    await expect(mocks.service.approve(ADMIN, SUBMISSION)).rejects.toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
      status: 409,
    });
    expect(mocks.submissionUpdateMany).not.toHaveBeenCalled();
  });

  it('returns 404 for unknown submissions', async () => {
    mocks.submissionFindFirst.mockResolvedValue(null);
    await expect(mocks.service.approve(ADMIN, SUBMISSION)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('fails closed when the owner profile row is missing', async () => {
    mocks.technicianUpdateMany.mockResolvedValue({ count: 0 });

    await expect(mocks.service.approve(ADMIN, SUBMISSION)).rejects.toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
      status: 409,
    });
    expect(mocks.notificationsCreate).not.toHaveBeenCalled();
  });

  it('updates the merchant profile for merchant submissions', async () => {
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      userId: USER,
      role: 'merchant',
      status: 'pending',
    });
    mocks.documentFindMany.mockResolvedValue([
      { type: 'national_id_front', storageKey: KEY, sha256: SHA, confirmedAt: NOW },
      { type: 'national_id_back', storageKey: KEY, sha256: SHA, confirmedAt: NOW },
      { type: 'commercial_register', storageKey: KEY, sha256: SHA, confirmedAt: NOW },
    ]);
    mocks.merchantUpdateMany.mockResolvedValue({ count: 1 });

    await mocks.service.approve(ADMIN, SUBMISSION);

    expect(mocks.merchantUpdateMany).toHaveBeenCalledWith({
      where: { userId: USER },
      data: { verificationStatus: 'verified' },
    });
    expect(mocks.technicianUpdateMany).not.toHaveBeenCalled();
  });
});

describe('KycAdminService.reject', () => {
  let mocks: Mocks;

  beforeEach(() => {
    mocks = createService();
    mocks.submissionFindFirst.mockResolvedValue({
      id: SUBMISSION,
      userId: USER,
      role: 'technician',
      status: 'pending',
    });
    mocks.submissionUpdateMany.mockResolvedValue({ count: 1 });
    mocks.technicianUpdateMany.mockResolvedValue({ count: 1 });
  });

  it('requires a substantive reason', async () => {
    await expect(mocks.service.reject(ADMIN, SUBMISSION, '   ')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
    });
    expect(mocks.submissionUpdateMany).not.toHaveBeenCalled();
  });

  it('rejects with the trimmed reason, marks the profile and notifies', async () => {
    const result = await mocks.service.reject(ADMIN, SUBMISSION, '  Ø§Ù„ØµÙˆØ±Ø© ØºÙŠØ± ÙˆØ§Ø¶Ø­Ø©  ');

    expect(mocks.submissionUpdateMany).toHaveBeenCalledWith({
      where: { id: SUBMISSION, status: 'pending' },
      data: expect.objectContaining({
        status: 'rejected',
        reviewedByAdminId: ADMIN,
        rejectionReason: 'Ø§Ù„ØµÙˆØ±Ø© ØºÙŠØ± ÙˆØ§Ø¶Ø­Ø©',
      }),
    });
    expect(mocks.technicianUpdateMany).toHaveBeenCalledWith({
      where: { userId: USER },
      data: { verificationStatus: 'rejected' },
    });
    expect(mocks.notificationsCreate).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({ type: 'verification' }),
      expect.anything(),
    );
    expect(result.status).toBe('rejected');
  });
});


