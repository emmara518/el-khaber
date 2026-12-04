import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LocalProofStorageAdapter } from './local-proof-storage.adapter';

const originalLocalDir = process.env['PROOF_LOCAL_DIR'];
const originalProvider = process.env['PROOF_STORAGE_PROVIDER'];
let root = '';

beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'khabir-kyc-storage-'));
  process.env['PROOF_LOCAL_DIR'] = root;
  process.env['PROOF_STORAGE_PROVIDER'] = 'local';
});

afterEach(async () => {
  if (originalLocalDir === undefined) delete process.env['PROOF_LOCAL_DIR'];
  else process.env['PROOF_LOCAL_DIR'] = originalLocalDir;
  if (originalProvider === undefined) delete process.env['PROOF_STORAGE_PROVIDER'];
  else process.env['PROOF_STORAGE_PROVIDER'] = originalProvider;
  await fs.rm(root, { recursive: true, force: true });
});

describe('local proof storage SHA-256 integrity', () => {
  it('returns the digest of actual stored bytes and changes when bytes change', async () => {
    const storage = new LocalProofStorageAdapter();
    const key = 'kyc/user/submission/doc.png';
    await storage.putBuffer(key, new Uint8Array([1, 2, 3, 4]), 'image/png');

    const original = await storage.sha256(key);
    expect(original).toMatch(/^[0-9a-f]{64}$/u);

    await storage.putBuffer(key, new Uint8Array([1, 2, 3, 5]), 'image/png');
    const modified = await storage.sha256(key);
    expect(modified).not.toBe(original);
  });

  it('returns null for a missing object', async () => {
    const storage = new LocalProofStorageAdapter();
    await expect(storage.sha256('kyc/missing.png')).resolves.toBeNull();
  });
});
