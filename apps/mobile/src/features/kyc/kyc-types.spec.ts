import { describe, expect, it } from 'vitest';

import {
  isKycDocumentType,
  isKycStatus,
  KYC_DOCUMENT_TYPES,
  KYC_MAX_DOCUMENT_BYTES,
  kycDocumentTitle,
  kycPhotoSizeErrorAr,
  normalizeKycMime,
} from './kyc-types';

describe('normalizeKycMime', () => {
  it('maps the server allowlist (case-insensitive, jpg alias)', () => {
    expect(normalizeKycMime('image/jpeg')).toBe('image/jpeg');
    expect(normalizeKycMime('image/jpg')).toBe('image/jpeg');
    expect(normalizeKycMime('image/pjpeg')).toBe('image/jpeg');
    expect(normalizeKycMime('IMAGE/PNG')).toBe('image/png');
    expect(normalizeKycMime('image/webp')).toBe('image/webp');
  });

  it('defaults a missing MIME to jpeg (picker asset without metadata)', () => {
    expect(normalizeKycMime(undefined)).toBe('image/jpeg');
    expect(normalizeKycMime(null)).toBe('image/jpeg');
    expect(normalizeKycMime('')).toBe('image/jpeg');
  });

  it('rejects formats the server cannot accept', () => {
    expect(normalizeKycMime('image/heic')).toBeNull();
    expect(normalizeKycMime('image/gif')).toBeNull();
    expect(normalizeKycMime('application/pdf')).toBeNull();
  });
});

describe('kycPhotoSizeErrorAr', () => {
  it('allows unknown size and sizes up to the server ceiling', () => {
    expect(kycPhotoSizeErrorAr(null)).toBeNull();
    expect(kycPhotoSizeErrorAr(KYC_MAX_DOCUMENT_BYTES)).toBeNull();
  });

  it('rejects sizes above the 10 MB ceiling with Arabic copy', () => {
    const message = kycPhotoSizeErrorAr(KYC_MAX_DOCUMENT_BYTES + 1);
    expect(message).not.toBeNull();
    expect(message).toContain('١٠ ميجابايت');
  });
});

describe('document/status guards', () => {
  it('accepts exactly the four document types', () => {
    for (const type of KYC_DOCUMENT_TYPES) {
      expect(isKycDocumentType(type)).toBe(true);
      expect(kycDocumentTitle(type).length).toBeGreaterThan(0);
    }
    expect(isKycDocumentType('passport')).toBe(false);
  });

  it('accepts exactly the four submission states', () => {
    for (const status of ['draft', 'pending', 'approved', 'rejected']) {
      expect(isKycStatus(status)).toBe(true);
    }
    expect(isKycStatus('processing')).toBe(false);
    expect(isKycStatus('')).toBe(false);
  });
});
