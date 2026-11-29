/**
 * Unit tests for the pure KYC validation policy. No I/O, no NestJS, no
 * database, no storage credentials.
 */

import { describe, expect, it } from 'vitest';

import {
  buildKycStorageKey,
  detectMimeFromMagicBytes,
  expectedKycKeyPrefixFor,
  extensionForKycMime,
  isAllowedKycMime,
  isKycDocumentSizeAccepted,
  isKycDocumentType,
  isKycKeyOwnedBy,
  isKycRole,
  isKycStorageKey,
  isValidKycUuid,
  KYC_ALLOWED_MIME_TYPES,
  KYC_DOCUMENT_TYPES,
  KYC_KEY_PREFIX,
  KYC_REQUIRED_DOCUMENTS,
  missingRequiredKycDocuments,
  requiredKycDocuments,
} from './kyc-validation';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER_USER = '22222222-2222-4222-8222-222222222222';
const SUBMISSION = '33333333-3333-4333-8333-333333333333';
const OTHER_SUBMISSION = '44444444-4444-4444-8444-444444444444';
const UUID = '123e4567-e89b-42d3-a456-426614174000';

const PNG_PREFIX = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_PREFIX = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const WEBP_PREFIX = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe('KYC role and document-type allowlists', () => {
  it('accepts only technician and merchant roles', () => {
    expect(isKycRole('technician')).toBe(true);
    expect(isKycRole('merchant')).toBe(true);
    expect(isKycRole('customer')).toBe(false);
    expect(isKycRole('admin')).toBe(false);
    expect(isKycRole('')).toBe(false);
  });

  it('accepts only the four known document types', () => {
    expect(KYC_DOCUMENT_TYPES).toEqual([
      'national_id_front',
      'national_id_back',
      'selfie',
      'commercial_register',
    ]);
    for (const type of KYC_DOCUMENT_TYPES) {
      expect(isKycDocumentType(type)).toBe(true);
    }
    expect(isKycDocumentType('passport')).toBe(false);
    expect(isKycDocumentType('')).toBe(false);
  });

  it('exposes role-specific required document sets', () => {
    expect(requiredKycDocuments('technician')).toEqual([
      'national_id_front',
      'national_id_back',
      'selfie',
    ]);
    expect(requiredKycDocuments('merchant')).toEqual([
      'national_id_front',
      'national_id_back',
      'commercial_register',
    ]);
    expect(KYC_REQUIRED_DOCUMENTS.technician).not.toContain('commercial_register');
    expect(KYC_REQUIRED_DOCUMENTS.merchant).not.toContain('selfie');
  });
});

describe('KYC MIME policy', () => {
  it('allows exactly jpeg/png/webp (case-insensitive)', () => {
    expect(KYC_ALLOWED_MIME_TYPES).toHaveLength(3);
    expect(isAllowedKycMime('image/jpeg')).toBe(true);
    expect(isAllowedKycMime('image/png')).toBe(true);
    expect(isAllowedKycMime('image/webp')).toBe(true);
    expect(isAllowedKycMime('IMAGE/PNG')).toBe(true);
    expect(isAllowedKycMime('image/jpg')).toBe(false);
    expect(isAllowedKycMime('image/gif')).toBe(false);
    expect(isAllowedKycMime('application/pdf')).toBe(false);
    expect(isAllowedKycMime('text/html')).toBe(false);
    expect(isAllowedKycMime('image/svg+xml')).toBe(false);
    expect(isAllowedKycMime('')).toBe(false);
  });

  it('maps MIME types to safe extensions', () => {
    expect(extensionForKycMime('image/jpeg')).toBe('jpg');
    expect(extensionForKycMime('image/png')).toBe('png');
    expect(extensionForKycMime('image/webp')).toBe('webp');
  });
});

describe('KYC storage-key generation', () => {
  it('builds keys under kyc/{userId}/{submissionId}/{uuid}.{ext}', () => {
    expect(buildKycStorageKey(USER, SUBMISSION, 'image/jpeg', UUID)).toBe(
      `kyc/${USER}/${SUBMISSION}/${UUID}.jpg`,
    );
    expect(buildKycStorageKey(USER, SUBMISSION, 'image/png', UUID)).toBe(
      `kyc/${USER}/${SUBMISSION}/${UUID}.png`,
    );
    expect(buildKycStorageKey(USER, SUBMISSION, 'image/webp', UUID)).toBe(
      `kyc/${USER}/${SUBMISSION}/${UUID}.webp`,
    );
    expect(KYC_KEY_PREFIX).toBe('kyc/');
    expect(expectedKycKeyPrefixFor(USER, SUBMISSION)).toBe(`kyc/${USER}/${SUBMISSION}/`);
  });

  it('requires a real UUID for the random segment', () => {
    expect(() => buildKycStorageKey(USER, SUBMISSION, 'image/png', 'not-a-uuid')).toThrow();
    expect(() => buildKycStorageKey(USER, SUBMISSION, 'image/png', '')).toThrow();
  });

  it('validates UUID shape', () => {
    expect(isValidKycUuid(UUID)).toBe(true);
    expect(isValidKycUuid('not-a-uuid')).toBe(false);
    expect(isValidKycUuid('')).toBe(false);
  });
});

describe('KYC key ownership (anti URL-injection)', () => {
  const owned = buildKycStorageKey(USER, SUBMISSION, 'image/png', UUID);

  it('accepts the server-generated key for the exact owner+submission pair', () => {
    expect(isKycStorageKey(owned)).toBe(true);
    expect(isKycKeyOwnedBy(owned, USER, SUBMISSION)).toBe(true);
  });

  it('rejects foreign-owner and foreign-submission keys', () => {
    const foreignUser = buildKycStorageKey(OTHER_USER, SUBMISSION, 'image/png', UUID);
    const foreignSubmission = buildKycStorageKey(USER, OTHER_SUBMISSION, 'image/png', UUID);
    expect(isKycKeyOwnedBy(foreignUser, USER, SUBMISSION)).toBe(false);
    expect(isKycKeyOwnedBy(foreignSubmission, USER, SUBMISSION)).toBe(false);
    // Prefix-sibling attack: user-12 must not match user-1.
    const sibling = buildKycStorageKey(`${USER}-evil`, SUBMISSION, 'image/png', UUID);
    expect(isKycKeyOwnedBy(sibling, USER, SUBMISSION)).toBe(false);
  });

  it('rejects URLs, traversal, backslashes, wrong extensions and malformed UUIDs', () => {
    expect(isKycKeyOwnedBy('https://evil.example/d.png', USER, SUBMISSION)).toBe(false);
    expect(isKycKeyOwnedBy('s3://bucket/kyc/x', USER, SUBMISSION)).toBe(false);
    expect(isKycKeyOwnedBy(`kyc/${USER}/${SUBMISSION}/../x.png`, USER, SUBMISSION)).toBe(false);
    expect(isKycKeyOwnedBy(`kyc\\${USER}\\${SUBMISSION}\\${UUID}.png`, USER, SUBMISSION)).toBe(
      false,
    );
    expect(isKycKeyOwnedBy(`kyc/${USER}/${SUBMISSION}/${UUID}.gif`, USER, SUBMISSION)).toBe(false);
    expect(isKycKeyOwnedBy(`kyc/${USER}/${SUBMISSION}/not-a-uuid.png`, USER, SUBMISSION)).toBe(
      false,
    );
    // 36 chars but not a real UUID (old permissive pattern would accept it).
    expect(
      isKycKeyOwnedBy(`kyc/${USER}/${SUBMISSION}/${'-'.repeat(36)}.png`, USER, SUBMISSION),
    ).toBe(false);
    expect(isKycKeyOwnedBy('', USER, SUBMISSION)).toBe(false);
    expect(isKycKeyOwnedBy('x'.repeat(513), USER, SUBMISSION)).toBe(false);
  });

  it('isKycStorageKey rejects foreign-domain and URL-shaped keys', () => {
    expect(isKycStorageKey('payment-proofs/x/y/z.png')).toBe(false);
    expect(isKycStorageKey('https://evil.example/kyc/x.png')).toBe(false);
    expect(isKycStorageKey('')).toBe(false);
  });
});

describe('KYC document size policy', () => {
  const MAX = 10 * 1024 * 1024;

  it('accepts (0, max] integer sizes only', () => {
    expect(isKycDocumentSizeAccepted(1, MAX)).toBe(true);
    expect(isKycDocumentSizeAccepted(MAX, MAX)).toBe(true);
    expect(isKycDocumentSizeAccepted(0, MAX)).toBe(false);
    expect(isKycDocumentSizeAccepted(-1, MAX)).toBe(false);
    expect(isKycDocumentSizeAccepted(MAX + 1, MAX)).toBe(false);
    expect(isKycDocumentSizeAccepted(1.5, MAX)).toBe(false);
    expect(isKycDocumentSizeAccepted(Number.NaN, MAX)).toBe(false);
  });
});

describe('missing required documents', () => {
  const confirmed = (type: string): { type: string; confirmedAt: Date } => ({
    type,
    confirmedAt: new Date(),
  });
  const unconfirmed = (type: string): { type: string; confirmedAt: null } => ({
    type,
    confirmedAt: null,
  });

  it('technician needs front, back and selfie', () => {
    expect(missingRequiredKycDocuments('technician', [])).toEqual([
      'national_id_front',
      'national_id_back',
      'selfie',
    ]);
    expect(
      missingRequiredKycDocuments('technician', [
        confirmed('national_id_front'),
        confirmed('national_id_back'),
        confirmed('selfie'),
      ]),
    ).toEqual([]);
  });

  it('merchant needs front, back and commercial register (selfie is optional)', () => {
    expect(
      missingRequiredKycDocuments('merchant', [
        confirmed('national_id_front'),
        confirmed('national_id_back'),
        confirmed('commercial_register'),
      ]),
    ).toEqual([]);
    expect(
      missingRequiredKycDocuments('merchant', [
        confirmed('national_id_front'),
        confirmed('national_id_back'),
        confirmed('selfie'),
      ]),
    ).toEqual(['commercial_register']);
  });

  it('unconfirmed rows do not satisfy a requirement', () => {
    expect(
      missingRequiredKycDocuments('technician', [
        unconfirmed('national_id_front'),
        unconfirmed('national_id_back'),
        unconfirmed('selfie'),
      ]),
    ).toEqual(['national_id_front', 'national_id_back', 'selfie']);
  });
});

describe('KYC magic-byte detection', () => {
  it('detects JPEG / PNG / WebP signatures', () => {
    expect(detectMimeFromMagicBytes(JPEG_PREFIX)).toBe('image/jpeg');
    expect(detectMimeFromMagicBytes(PNG_PREFIX)).toBe('image/png');
    expect(detectMimeFromMagicBytes(WEBP_PREFIX)).toBe('image/webp');
  });

  it('returns null for non-images and truncated input', () => {
    expect(detectMimeFromMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull(); // %PDF
    expect(detectMimeFromMagicBytes(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull(); // GIF8
    expect(detectMimeFromMagicBytes(new Uint8Array([]))).toBeNull();
    expect(detectMimeFromMagicBytes(new Uint8Array([0xff, 0xd8]))).toBeNull();
    // RIFF without the WEBP chunk marker is not WebP.
    expect(
      detectMimeFromMagicBytes(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x41, 0x56, 0x49, 0x20]),
      ),
    ).toBeNull();
  });
});
