import { describe, expect, it } from 'vitest';

import { isTrustedPreviewUrl } from './preview-url';

const ORIGIN = 'https://storage.khabir.test';

describe('KYC preview URL origin enforcement', () => {
  it('accepts a signed URL on the exact trusted origin', () => {
    expect(
      isTrustedPreviewUrl(
        `${ORIGIN}/khabir-kyc/kyc/user/sub/doc.png?X-Amz-Signature=abc`,
        [ORIGIN],
      ),
    ).toBe(true);
  });

  it('rejects an unexpected host', () => {
    expect(isTrustedPreviewUrl('https://evil.test/doc.png', [ORIGIN])).toBe(false);
  });

  it('rejects protocol and port mismatches', () => {
    expect(isTrustedPreviewUrl('http://storage.khabir.test/doc.png', [ORIGIN])).toBe(false);
    expect(isTrustedPreviewUrl('https://storage.khabir.test:444/doc.png', [ORIGIN])).toBe(false);
  });

  it('rejects malformed URLs, credentials, fragments and root paths', () => {
    for (const value of [
      'not a url',
      'javascript:alert(1)',
      'data:text/html,x',
      'local://kyc/doc.png',
      'https://user:pass@storage.khabir.test/doc.png',
      `${ORIGIN}/doc.png#fragment`,
      `${ORIGIN}/`,
    ]) {
      expect(isTrustedPreviewUrl(value, [ORIGIN])).toBe(false);
    }
  });

  it('rejects path traversal variants', () => {
    expect(isTrustedPreviewUrl(`${ORIGIN}/a/../secret.png`, [ORIGIN])).toBe(false);
    expect(isTrustedPreviewUrl(`${ORIGIN}/a/%2e%2e/secret.png`, [ORIGIN])).toBe(false);
    expect(isTrustedPreviewUrl(`${ORIGIN}/a\\secret.png`, [ORIGIN])).toBe(false);
  });

  it('fails closed when no trusted origin is configured', () => {
    expect(isTrustedPreviewUrl(`${ORIGIN}/doc.png`, [])).toBe(false);
  });
});
