/**
 * Route-authority wiring for the exceptional reopen (DB-free).
 *
 * The runtime guard is `AdminRolesGuard` (default-deny); this spec verifies
 * the controller publishes exactly the SUPER ADMIN role for reopen and that
 * the admin authority boundary is declared on the controller.
 */

import 'reflect-metadata';

import { describe, expect, it } from 'vitest';

import { ADMIN_ROLES_METADATA_KEY, AUTH_KIND_METADATA_KEY } from '../common/decorators';
import { AdminController } from './admin.controller';

function adminRolesFor(method: keyof AdminController): unknown {
  return Reflect.getMetadata(
    ADMIN_ROLES_METADATA_KEY,
    AdminController.prototype[method] as unknown as object,
  );
}

describe('admin service-request route authority', () => {
  it('declares the admin authority boundary at the controller level', () => {
    expect(Reflect.getMetadata(AUTH_KIND_METADATA_KEY, AdminController)).toBe('admin');
  });

  it('limits reopen to super_admin only', () => {
    expect(adminRolesFor('reopenServiceRequest')).toEqual(['super_admin']);
  });

  it('keeps override and assignment open to super/operations (unchanged)', () => {
    expect(adminRolesFor('setServiceRequestStatus')).toEqual(['super_admin', 'operations_admin']);
    expect(adminRolesFor('assignServiceRequest')).toEqual(['super_admin', 'operations_admin']);
  });

  it('does not grant reopen to support/content/finance roles', () => {
    const roles = adminRolesFor('reopenServiceRequest') as string[];
    for (const role of ['operations_admin', 'content_admin', 'support_admin', 'finance_admin']) {
      expect(roles).not.toContain(role);
    }
  });
});
