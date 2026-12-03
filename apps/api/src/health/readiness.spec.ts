import { describe, expect, it } from 'vitest';

import {
  assessRequiredSchema,
  assessRuntimeRole,
  READINESS_SQL,
  resolveReadinessStates,
  type ReadinessSqlRow,
  type RequiredSchemaState,
} from './readiness';

const completeSchema: RequiredSchemaState = {
  users: true,
  serviceRequests: true,
  kycSubmissions: true,
  kycDocuments: true,
  signupVerificationTokens: true,
  rejectedEnum: true,
};

describe('readiness required schema', () => {
  it('accepts a fully migrated schema', () => {
    expect(assessRequiredSchema(completeSchema)).toBeNull();
  });

  it('rejects a missing required table', () => {
    expect(assessRequiredSchema({ ...completeSchema, kycDocuments: false })).toContain(
      'kyc_documents',
    );
  });

  it('rejects a missing lifecycle enum value', () => {
    expect(assessRequiredSchema({ ...completeSchema, rejectedEnum: false })).toContain(
      'rejected',
    );
  });

  it('fails closed when schema state is unavailable', () => {
    expect(assessRequiredSchema(undefined)).not.toBeNull();
  });
});

describe('readiness merged single-roundtrip statement', () => {
  it('composes all four prerequisite checks into one statement', () => {
    const sql = READINESS_SQL.replace(/\s+/g, ' ');
    // Unfinished-migration check.
    expect(sql).toContain('FROM "_prisma_migrations"');
    expect(sql).toContain('finished_at IS NULL AND rolled_back_at IS NULL');
    // Users readability proof (the zero-row RLS-trap witness).
    expect(sql).toContain('SELECT count(*)::int AS count FROM "users"');
    // Runtime-role + required-schema checks are embedded as CTEs.
    expect(sql).toContain('pg_class');
    expect(sql).toContain('has_table_privilege');
    expect(sql).toContain("to_regclass('public.users')");
    expect(sql).toContain("'rejected'");
  });

  it('maps a healthy merged row to ready without any state loss', () => {
    const row: ReadinessSqlRow = {
      pending: 0,
      usersCount: 12,
      currentUser: 'khabir_app',
      usersOwner: 'khabir_app',
      usersRls: true,
      usersForceRls: false,
      bypassRls: false,
      isSuperuser: false,
      canSelect: true,
      schemaUsers: true,
      schemaServiceRequests: true,
      schemaKycSubmissions: true,
      schemaKycDocuments: true,
      schemaSignupVerificationTokens: true,
      schemaRejectedEnum: true,
    };
    const { pending, roleState, schemaState } = resolveReadinessStates(row);
    expect(pending).toBe(0);
    expect(assessRuntimeRole(roleState)).toBeNull();
    expect(assessRequiredSchema(schemaState)).toBeNull();
  });

  it('maps a pending-migration row so the migration gate fails closed', () => {
    const row = { pending: 2 } as ReadinessSqlRow;
    expect(resolveReadinessStates(row).pending).toBe(2);
  });

  it('maps NULL role columns (missing users table) to unresolved → fail closed', () => {
    const row = {
      pending: 0,
      usersCount: 0,
      currentUser: null,
      usersOwner: null,
      usersRls: null,
      usersForceRls: null,
      bypassRls: null,
      isSuperuser: null,
      canSelect: null,
      schemaUsers: false,
      schemaServiceRequests: false,
      schemaKycSubmissions: false,
      schemaKycDocuments: false,
      schemaSignupVerificationTokens: false,
      schemaRejectedEnum: false,
    } as unknown as ReadinessSqlRow;
    const { roleState } = resolveReadinessStates(row);
    expect(roleState).toBeUndefined();
    expect(assessRuntimeRole(roleState)).toContain('could not resolve');
  });

  it('maps a RLS-blocked role so the trap is rejected (not reported ready)', () => {
    const row = {
      pending: 0,
      usersCount: 0,
      currentUser: 'probe_role',
      usersOwner: 'postgres',
      usersRls: true,
      usersForceRls: false,
      bypassRls: false,
      isSuperuser: false,
      canSelect: true,
      schemaUsers: true,
      schemaServiceRequests: true,
      schemaKycSubmissions: true,
      schemaKycDocuments: true,
      schemaSignupVerificationTokens: true,
      schemaRejectedEnum: true,
    } as ReadinessSqlRow;
    const { roleState } = resolveReadinessStates(row);
    expect(assessRuntimeRole(roleState)).toContain('RLS is enabled');
  });

  it('fails closed when the merged statement yields no row at all', () => {
    const { pending, roleState, schemaState } = resolveReadinessStates(undefined);
    expect(assessRuntimeRole(roleState)).not.toBeNull();
    expect(assessRequiredSchema(schemaState)).not.toBeNull();
    void pending;
  });
});
