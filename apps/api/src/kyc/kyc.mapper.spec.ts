/**
 * Mapper tests: responses must never carry storage keys or signed URLs,
 * and dates must be serialized to ISO strings.
 */

import { describe, expect, it } from 'vitest';

import { toKycDocumentMetadata, toKycSubmissionView } from './kyc.mapper';

import type { KycDocumentRowLike, KycSubmissionRowLike } from './kyc.mapper';

const CREATED = new Date('2026-01-02T03:04:05.000Z');
const REVIEWED = new Date('2026-01-03T04:05:06.000Z');

function documentRow(): KycDocumentRowLike & { storageKey: string } {
  return {
    id: 'doc-1',
    type: 'national_id_front',
    mimeType: 'image/png',
    byteSize: 1024,
    confirmedAt: CREATED,
    createdAt: CREATED,
    storageKey: 'kyc/secret/should-never-leak.png',
  };
}

function submissionRow(): KycSubmissionRowLike & { storageKey: string; userId: string } {
  return {
    id: 'sub-1',
    userId: 'user-1',
    role: 'technician',
    status: 'pending',
    version: 2,
    submittedAt: CREATED,
    reviewedAt: REVIEWED,
    rejectionReason: null,
    createdAt: CREATED,
    updatedAt: REVIEWED,
    documents: [documentRow()],
    storageKey: 'kyc/secret/should-never-leak.png',
  };
}

describe('toKycDocumentMetadata', () => {
  it('returns metadata only (no storage key)', () => {
    const view = toKycDocumentMetadata(documentRow());
    expect(view).toEqual({
      id: 'doc-1',
      type: 'national_id_front',
      mimeType: 'image/png',
      byteSize: 1024,
      confirmedAt: CREATED.toISOString(),
      createdAt: CREATED.toISOString(),
    });
    expect(JSON.stringify(view)).not.toContain('storageKey');
    expect(JSON.stringify(view)).not.toContain('kyc/secret');
  });

  it('keeps an unconfirmed document null', () => {
    const view = toKycDocumentMetadata({ ...documentRow(), confirmedAt: null });
    expect(view.confirmedAt).toBeNull();
  });
});

describe('toKycSubmissionView', () => {
  it('maps the submission and strips storage keys', () => {
    const view = toKycSubmissionView(submissionRow());
    expect(view).toMatchObject({
      id: 'sub-1',
      role: 'technician',
      status: 'pending',
      version: 2,
      submittedAt: CREATED.toISOString(),
      reviewedAt: REVIEWED.toISOString(),
      rejectionReason: null,
      createdAt: CREATED.toISOString(),
      updatedAt: REVIEWED.toISOString(),
    });
    expect(view.documents).toHaveLength(1);
    expect(view).not.toHaveProperty('userId');
    expect(view).not.toHaveProperty('storageKey');
    expect(JSON.stringify(view)).not.toContain('storageKey');
    expect(JSON.stringify(view)).not.toContain('kyc/secret');
  });

  it('defaults missing documents to an empty array', () => {
    const row = submissionRow();
    delete (row as { documents?: unknown }).documents;
    expect(toKycSubmissionView(row).documents).toEqual([]);
  });
});
