/**
 * Authorization metadata regression tests.
 *
 * The runtime enforcement lives in JwtAuthGuard + AdminRolesGuard; these
 * assertions pin the decorators those guards read, so a future refactor
 * cannot silently drop admin-only review or open the user endpoints to a
 * third role. No database or HTTP server is required.
 */

import 'reflect-metadata';

import { describe, expect, it } from 'vitest';

import {
  ADMIN_ROLES_METADATA_KEY,
  AUTH_KIND_METADATA_KEY,
  ROLES_METADATA_KEY,
} from '../common/decorators';

import { AdminKycController } from './admin-kyc.controller';
import { KycController } from './kyc.controller';

const ADMIN_REVIEW_ROLES = ['super_admin', 'operations_admin'];

function handler(target: object, name: string): object {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  if (descriptor === undefined || typeof descriptor.value !== 'function') {
    throw new Error(`Missing controller handler: ${name}`);
  }
  return descriptor.value as object;
}

describe('user KYC controller policy', () => {
  it('is restricted to technician and merchant roles', () => {
    expect(Reflect.getMetadata(ROLES_METADATA_KEY, KycController)).toEqual([
      'technician',
      'merchant',
    ]);
  });

  it('uses the user authority (not the admin authority)', () => {
    expect(Reflect.getMetadata(AUTH_KIND_METADATA_KEY, KycController)).toBeUndefined();
  });
});

describe('admin KYC controller policy', () => {
  const adminHandlers = [
    'listSubmissions',
    'getSubmission',
    'getDocumentUrl',
    'approve',
    'reject',
  ] as const;

  it('requires the admin authority', () => {
    expect(Reflect.getMetadata(AUTH_KIND_METADATA_KEY, AdminKycController)).toBe('admin');
  });

  it('restricts every review handler to super_admin/operations_admin', () => {
    for (const name of adminHandlers) {
      expect(
        Reflect.getMetadata(ADMIN_ROLES_METADATA_KEY, handler(AdminKycController.prototype, name)),
      ).toEqual(ADMIN_REVIEW_ROLES);
    }
  });

  it('never grants KYC review to support/content/finance admins', () => {
    for (const name of adminHandlers) {
      const roles = Reflect.getMetadata(
        ADMIN_ROLES_METADATA_KEY,
        handler(AdminKycController.prototype, name),
      ) as string[];
      expect(roles).not.toContain('support_admin');
      expect(roles).not.toContain('content_admin');
      expect(roles).not.toContain('finance_admin');
    }
  });
});
