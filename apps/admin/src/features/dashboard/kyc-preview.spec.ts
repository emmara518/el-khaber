import { describe, expect, it } from 'vitest';

import { canPreviewKycDocument, isSafeKycPreviewUrl } from './kyc-preview';

describe('canPreviewKycDocument', () => {
  it('allows submitted/decided submissions', () => {
    expect(canPreviewKycDocument('pending')).toBe(true);
    expect(canPreviewKycDocument('approved')).toBe(true);
    expect(canPreviewKycDocument('rejected')).toBe(true);
  });

  it('keeps draft documents private', () => {
    expect(canPreviewKycDocument('draft')).toBe(false);
  });

  it('fails closed for unknown/non-string states', () => {
    expect(canPreviewKycDocument('')).toBe(false);
    expect(canPreviewKycDocument('PENDING')).toBe(false);
    expect(canPreviewKycDocument(undefined)).toBe(false);
    expect(canPreviewKycDocument(null)).toBe(false);
    expect(canPreviewKycDocument(1)).toBe(false);
  });
});

describe('isSafeKycPreviewUrl', () => {
  it('accepts https storage URLs', () => {
    expect(isSafeKycPreviewUrl('https://bucket.s3.amazonaws.com/kyc/a.png?X-Amz-Signature=x')).toBe(
      true,
    );
    expect(isSafeKycPreviewUrl('https://storage.example.test/get?token=x')).toBe(true);
  });

  it('accepts loopback http for local S3/MinIO development only', () => {
    expect(isSafeKycPreviewUrl('http://localhost:9000/bucket/kyc/a.png?sig=x')).toBe(true);
    expect(isSafeKycPreviewUrl('http://127.0.0.1:9000/bucket/kyc/a.png')).toBe(true);
    expect(isSafeKycPreviewUrl('http://[::1]:9000/bucket/kyc/a.png')).toBe(true);
  });

  it('rejects non-loopback http and every other scheme', () => {
    expect(isSafeKycPreviewUrl('http://storage.example.test/a.png')).toBe(false);
    expect(isSafeKycPreviewUrl('local://kyc/a.png')).toBe(false);
    expect(isSafeKycPreviewUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeKycPreviewUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isSafeKycPreviewUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeKycPreviewUrl('//evil.example/a.png')).toBe(false);
  });

  it('fails closed for empty, malformed and oversized values', () => {
    expect(isSafeKycPreviewUrl('')).toBe(false);
    expect(isSafeKycPreviewUrl('not a url')).toBe(false);
    expect(isSafeKycPreviewUrl(undefined)).toBe(false);
    expect(isSafeKycPreviewUrl(null)).toBe(false);
    expect(isSafeKycPreviewUrl(42)).toBe(false);
    expect(isSafeKycPreviewUrl(`https://example.test/${'a'.repeat(5000)}`)).toBe(false);
  });
});
