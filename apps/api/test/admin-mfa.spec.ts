import { describe, expect, it } from 'vitest';

import {
  decryptMfaSecret,
  encryptMfaSecret,
  hashRecoveryCode,
  hotp,
  normalizeRecoveryCode,
  verifyTotp,
} from '../src/admin/admin-mfa';

process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-test-access-secret-32';
process.env['ADMIN_JWT_ACCESS_SECRET'] = 'test-admin-secret-test-admin-secret-32';

const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const TEST_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

describe('admin MFA primitives', () => {
  it('matches RFC 4226 HOTP vectors', () => {
    expect(hotp(RFC_SECRET, 0)).toBe('755224');
    expect(hotp(RFC_SECRET, 1)).toBe('287082');
    expect(hotp(RFC_SECRET, 2)).toBe('359152');
  });

  it('encrypts and decrypts the TOTP secret', () => {
    const encrypted = encryptMfaSecret(TEST_SECRET);
    expect(encrypted).not.toContain(TEST_SECRET);
    expect(decryptMfaSecret(encrypted)).toBe(TEST_SECRET);
  });

  it('rejects replay at or below the last accepted counter', () => {
    const at = 1_800_000_000_000;
    const code = hotp(TEST_SECRET, Math.floor(at / 1000 / 30));
    const first = verifyTotp(TEST_SECRET, code, null, at);
    expect(first).not.toBeNull();
    expect(verifyTotp(TEST_SECRET, code, first!.counter, at)).toBeNull();
  });

  it('normalizes and hashes recovery codes consistently', () => {
    expect(normalizeRecoveryCode('abcde-fghij')).toBe('ABCDEFGHIJ');
    expect(hashRecoveryCode('abcde-fghij')).toBe(hashRecoveryCode('ABCDE FGHIJ'));
    expect(hashRecoveryCode('ABCDE-FGHIJ')).toHaveLength(64);
  });
});
