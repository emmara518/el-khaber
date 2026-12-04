/**
 * Unit tests for the KYC storage policy ceiling. These limits are hard
 * (not environment-overridable) by design.
 */

import { afterEach, describe, expect, it } from 'vitest';

import {
  clampKycUrlTtl,
  KYC_DOCUMENT_MAX_BYTES,
  KYC_MAGIC_BYTES_TO_READ,
  KYC_URL_TTL_MAX_SECONDS,
  readKycStoragePolicy,
} from './kyc.config';

const TOUCHED = ['PROOF_MAX_BYTES', 'PROOF_URL_TTL_SECONDS'] as const;

afterEach(() => {
  for (const key of TOUCHED) {
    delete process.env[key];
  }
});

describe('KYC storage policy', () => {
  it('pins the hard limits', () => {
    expect(KYC_DOCUMENT_MAX_BYTES).toBe(10 * 1024 * 1024);
    expect(KYC_URL_TTL_MAX_SECONDS).toBe(300);
    expect(KYC_MAGIC_BYTES_TO_READ).toBe(12);
  });

  it('reports the enforced policy', () => {
    expect(readKycStoragePolicy()).toEqual({
      maxBytes: 10 * 1024 * 1024,
      urlTtlMaxSeconds: 300,
    });
  });

  it('cannot be widened by proof-storage environment variables', () => {
    process.env['PROOF_MAX_BYTES'] = String(999 * 1024 * 1024);
    process.env['PROOF_URL_TTL_SECONDS'] = '86400';
    expect(readKycStoragePolicy()).toEqual({
      maxBytes: 10 * 1024 * 1024,
      urlTtlMaxSeconds: 300,
    });
  });

  it('clamps adapter-issued URL lifetimes to the KYC ceiling', () => {
    expect(clampKycUrlTtl(60)).toBe(60);
    expect(clampKycUrlTtl(299)).toBe(299);
    expect(clampKycUrlTtl(300)).toBe(300);
    expect(clampKycUrlTtl(301)).toBe(300);
    expect(clampKycUrlTtl(86_400)).toBe(300);
  });
});
