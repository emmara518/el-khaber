/**
 * REAL-POSTGRESQL regression for the public-schema RLS / grant contract.
 *
 * The application is a custom API: every read and write goes through NestJS +
 * Prisma using the trusted backend role (table owner or BYPASSRLS). Supabase's
 * PostgREST client roles (`anon`, `authenticated`) are never used, so the
 * public schema is hardened to deny-by-default:
 *
 *   - RLS is enabled on every application table with NO permissive policy;
 *     `spatial_ref_sys` is the PostGIS reference table and stays open.
 *   - `anon` / `authenticated` hold no table, sequence, or function grants in
 *     `public`, so the PostgREST surface cannot read, write, or TRUNCATE.
 *
 * Per-user data isolation (one customer/technician/merchant reading another's
 * private rows) is enforced by the application layer, because RLS here only
 * closes the unused PostgREST surface. That contract is covered over real HTTP
 * by `test/http-e2e/security.http.spec.ts`.
 *
 * Skipped when no isolated test database is configured; fails closed in CI via
 * `real-db-url.ts`.
 */

import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { readTestDatabaseUrl, withTestPoolLimit } from './real-db-url';

const realDbUrl = withTestPoolLimit(readTestDatabaseUrl());

const CLIENT_ROLES = ['anon', 'authenticated'] as const;

/**
 * Tables that are not application data tables:
 *   - `spatial_ref_sys` is the PostGIS-owned reference table and must stay open;
 *   - `test_environment_marker` is created by `provision-test-db.mjs` only in
 *     the disposable test database (never by a migration, never in production).
 */
const NON_APPLICATION_TABLES = ['spatial_ref_sys', 'test_environment_marker'];

describe.skipIf(realDbUrl === '')('public schema RLS/grant contract (real PostgreSQL)', () => {
  let db: PrismaClient;

  beforeAll(async () => {
    db = new PrismaClient({ datasources: { db: { url: realDbUrl } } });
    await db.$connect();
  });

  afterAll(async () => {
    if (db !== undefined) {
      await db.$disconnect();
    }
  });

  it('enables RLS on every application table (no FORCE RLS) and leaves only the PostGIS reference table open', async () => {
    const tables = await db.$queryRawUnsafe<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >(`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname
    `);

    expect(tables.length).toBeGreaterThan(0);

    const rlsDisabled = tables.filter((t) => !t.relrowsecurity).map((t) => t.relname);
    const expectedOpen = NON_APPLICATION_TABLES.filter((name) =>
      tables.some((t) => t.relname === name),
    );
    expect(rlsDisabled).toEqual(expectedOpen);

    // The runtime role must keep bypassing RLS through ownership (or BYPASSRLS);
    // FORCE RLS would make every legitimate read return zero rows.
    const forced = tables.filter((t) => t.relforcerowsecurity).map((t) => t.relname);
    expect(forced).toEqual([]);
  });

  it('has no permissive policy in public (deny-by-default, not allow-by-omission)', async () => {
    const rows = await db.$queryRawUnsafe<Array<{ count: number }>>(
      `SELECT count(*)::int AS count FROM pg_policies WHERE schemaname = 'public'`,
    );
    expect(rows[0]?.count).toBe(0);
  });

  it('grants no public-schema privileges to the PostgREST client roles', async () => {
    const roleRows = await db.$queryRawUnsafe<Array<{ rolname: string }>>(
      `SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')`,
    );
    const existing = roleRows.map((r) => r.rolname);
    // A plain PostgreSQL cluster without Supabase-compatible roles has no
    // PostgREST surface to protect; the migration guards handle that case.
    if (existing.length === 0) {
      return;
    }

    const tableGrants = await db.$queryRawUnsafe<Array<{ grantee: string; table_name: string }>>(`
      SELECT grantee, table_name
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')
    `);
    expect(tableGrants).toEqual([]);

    const sequenceGrants = await db.$queryRawUnsafe<Array<{ grantee: string }>>(`
      SELECT grantee
      FROM information_schema.role_usage_grants
      WHERE object_schema = 'public' AND grantee IN ('anon', 'authenticated')
    `);
    expect(sequenceGrants).toEqual([]);

    const functionGrants = await db.$queryRawUnsafe<Array<{ grantee: string }>>(`
      SELECT grantee
      FROM information_schema.role_routine_grants
      WHERE routine_schema = 'public' AND grantee IN ('anon', 'authenticated')
    `);
    expect(functionGrants).toEqual([]);
  });

  it('denies client-role reads and TRUNCATE at execution time', async () => {
    const roles = await db.$queryRawUnsafe<Array<{ rolname: string }>>(
      `SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')`,
    );
    const existing = roles.map((r) => r.rolname);
    if (existing.length === 0) {
      return;
    }

    const canSetRole = await db.$queryRawUnsafe<Array<{ allowed: boolean }>>(
      `SELECT current_setting('is_superuser') = 'on' AS allowed`,
    );
    expect(
      canSetRole[0]?.allowed,
      'the RLS contract probe needs a superuser test database to SET LOCAL ROLE',
    ).toBe(true);

    for (const role of CLIENT_ROLES) {
      if (!existing.includes(role)) {
        continue;
      }
      await expectDenied(db, `SET LOCAL ROLE "${role}"`, 'SELECT count(*) FROM public.users');
      await expectDenied(db, `SET LOCAL ROLE "${role}"`, 'TRUNCATE public.rate_limit_buckets');
    }
  });

  it('keeps a non-owner role with SELECT grants at zero visible rows (RLS filter, not ACL)', async () => {
    const probeRole = `khabir_rls_acl_${Date.now().toString(36)}`;
    await db.$executeRawUnsafe(`CREATE ROLE "${probeRole}" NOLOGIN NOSUPERUSER NOBYPASSRLS`);
    try {
      await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${probeRole}"`);
      await db.$executeRawUnsafe(`GRANT SELECT ON TABLE public.users TO "${probeRole}"`);

      const visible = await db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE "${probeRole}"`);
        return tx.$queryRawUnsafe<Array<{ count: number }>>(
          'SELECT count(*)::int AS count FROM public.users',
        );
      });
      expect(visible[0]?.count).toBe(0);
    } finally {
      await db.$executeRawUnsafe(`REVOKE ALL ON TABLE public.users FROM "${probeRole}"`);
      await db.$executeRawUnsafe(`REVOKE ALL ON SCHEMA public FROM "${probeRole}"`);
      await db.$executeRawUnsafe(`DROP ROLE IF EXISTS "${probeRole}"`);
    }
  });
});

/** Runs `sql` as the given role and asserts PostgreSQL refused it. */
async function expectDenied(db: PrismaClient, setRole: string, sql: string): Promise<void> {
  let failure: unknown;
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(setRole);
      await tx.$queryRawUnsafe(sql);
    });
  } catch (error) {
    failure = error;
  }

  expect(failure, `expected ${sql} to be denied`).toBeInstanceOf(Error);
  expect(String((failure as Error).message)).toMatch(/permission denied/i);
}
