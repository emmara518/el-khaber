export const RUNTIME_ROLE_SQL = `
  SELECT
    current_user AS "currentUser",
    pg_get_userbyid(c.relowner) AS "usersOwner",
    c.relrowsecurity AS "usersRls",
    c.relforcerowsecurity AS "usersForceRls",
    r.rolbypassrls AS "bypassRls",
    r.rolsuper AS "isSuperuser",
    has_table_privilege(current_user, 'public.users', 'SELECT') AS "canSelect"
  FROM pg_class c
  JOIN pg_roles r ON r.rolname = current_user
  WHERE c.relname = 'users'
    AND c.relnamespace = 'public'::regnamespace
`;

export interface RuntimeRoleState {
  currentUser: string;
  usersOwner: string;
  usersRls: boolean;
  usersForceRls: boolean;
  bypassRls: boolean;
  isSuperuser: boolean;
  canSelect: boolean;
}

export const REQUIRED_SCHEMA_SQL = `
  SELECT
    to_regclass('public.users') IS NOT NULL AS "users",
    to_regclass('public.service_requests') IS NOT NULL AS "serviceRequests",
    to_regclass('public.kyc_submissions') IS NOT NULL AS "kycSubmissions",
    to_regclass('public.kyc_documents') IS NOT NULL AS "kycDocuments",
    to_regclass('public.signup_verification_tokens') IS NOT NULL AS "signupVerificationTokens",
    EXISTS (
      SELECT 1
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public'
        AND t.typname = 'ServiceRequestStatus'
        AND e.enumlabel = 'rejected'
    ) AS "rejectedEnum"
`;

export interface RequiredSchemaState {
  users: boolean;
  serviceRequests: boolean;
  kycSubmissions: boolean;
  kycDocuments: boolean;
  signupVerificationTokens: boolean;
  rejectedEnum: boolean;
}

/**
 * Fail-closed schema prerequisite check. Migration-ledger checks alone
 * cannot detect a database that is missing required tables or the approved
 * lifecycle enum value, so readiness verifies the actual runtime schema.
 */
export function assessRequiredSchema(row: RequiredSchemaState | undefined): string | null {
  if (row === undefined) {
    return 'required schema state could not be resolved';
  }
  if (!row.users) return 'required table public.users is missing';
  if (!row.serviceRequests) return 'required table public.service_requests is missing';
  if (!row.kycSubmissions) return 'required table public.kyc_submissions is missing';
  if (!row.kycDocuments) return 'required table public.kyc_documents is missing';
  if (!row.signupVerificationTokens) return 'required table public.signup_verification_tokens is missing';
  if (!row.rejectedEnum) return 'required ServiceRequestStatus value rejected is missing';
  return null;
}

/**
 * RLS is enabled on the public schema with no permissive policies. The
 * accepted runtime contract is therefore: the role owns the tables (without
 * FORCE RLS), has BYPASSRLS, or is a superuser. A role without one of those
 * properties would see zero rows while a plain count query still succeeds,
 * which is exactly the misleading readiness state this check rejects.
 *
 * Returns null when the runtime role is acceptable, otherwise a safe reason.
 */
export function assessRuntimeRole(row: RuntimeRoleState | undefined): string | null {
  if (row === undefined) {
    return 'could not resolve the runtime role against public.users';
  }
  if (!row.canSelect) {
    return 'runtime role cannot SELECT public.users';
  }
  const ownsUsers = row.usersOwner === row.currentUser;
  const bypassesRls = row.isSuperuser || row.bypassRls || (ownsUsers && !row.usersForceRls);
  if (row.usersRls && !bypassesRls) {
    return 'RLS is enabled on public.users and the runtime role is not the owner/BYPASSRLS';
  }
  return null;
}

/**
 * Single-roundtrip readiness statement. The four prerequisite checks
 * (unfinished migrations, users-table readability, runtime-role/RLS
 * contract, required schema) used to run as four parallel queries —
 * four roundtrips against a cross-region database and up to four pool
 * connections per /ready call. Composing them as CTEs keeps every check
 * on EVERY call (no caching, nothing can go stale) while collapsing the
 * cost to one roundtrip. Any statement failure still fails closed (503):
 * a missing table, an unreadable users row, or an unreachable database
 * aborts the merged statement exactly like the individual queries did.
 */
export const READINESS_SQL = `
  WITH "pending_migrations" AS (
    SELECT count(*)::int AS pending
    FROM "_prisma_migrations"
    WHERE finished_at IS NULL AND rolled_back_at IS NULL
  ),
  "users_read" AS (
    SELECT count(*)::int AS count FROM "users"
  ),
  "runtime_role" AS (
    ${RUNTIME_ROLE_SQL}
  ),
  "required_schema" AS (
    ${REQUIRED_SCHEMA_SQL}
  )
  SELECT
    (SELECT pending FROM "pending_migrations") AS "pending",
    (SELECT count FROM "users_read") AS "usersCount",
    (SELECT "currentUser" FROM "runtime_role") AS "currentUser",
    (SELECT "usersOwner" FROM "runtime_role") AS "usersOwner",
    (SELECT "usersRls" FROM "runtime_role") AS "usersRls",
    (SELECT "usersForceRls" FROM "runtime_role") AS "usersForceRls",
    (SELECT "bypassRls" FROM "runtime_role") AS "bypassRls",
    (SELECT "isSuperuser" FROM "runtime_role") AS "isSuperuser",
    (SELECT "canSelect" FROM "runtime_role") AS "canSelect",
    (SELECT "users" FROM "required_schema") AS "schemaUsers",
    (SELECT "serviceRequests" FROM "required_schema") AS "schemaServiceRequests",
    (SELECT "kycSubmissions" FROM "required_schema") AS "schemaKycSubmissions",
    (SELECT "kycDocuments" FROM "required_schema") AS "schemaKycDocuments",
    (SELECT "signupVerificationTokens" FROM "required_schema") AS "schemaSignupVerificationTokens",
    (SELECT "rejectedEnum" FROM "required_schema") AS "schemaRejectedEnum"
`;

/** Shape of the single merged readiness row. */
export interface ReadinessSqlRow {
  pending: number;
  usersCount: number;
  currentUser: string | null;
  usersOwner: string | null;
  usersRls: boolean | null;
  usersForceRls: boolean | null;
  bypassRls: boolean | null;
  isSuperuser: boolean | null;
  canSelect: boolean | null;
  schemaUsers: boolean | null;
  schemaServiceRequests: boolean | null;
  schemaKycSubmissions: boolean | null;
  schemaKycDocuments: boolean | null;
  schemaSignupVerificationTokens: boolean | null;
  schemaRejectedEnum: boolean | null;
}

/**
 * Map the merged row onto the two assessment inputs. A role row that
 * resolved to nothing (missing users table → NULL scalar subqueries)
 * maps to `undefined` so the existing assessor reports its established
 * unresolved reason — identical behavior to the previous four-query form.
 */
export function resolveReadinessStates(row: ReadinessSqlRow | undefined): {
  pending: number;
  roleState: RuntimeRoleState | undefined;
  schemaState: RequiredSchemaState | undefined;
} {
  const pending = Number(row?.pending ?? 0);

  const roleComplete =
    row !== undefined &&
    typeof row.currentUser === 'string' &&
    typeof row.usersOwner === 'string' &&
    typeof row.usersRls === 'boolean' &&
    typeof row.usersForceRls === 'boolean' &&
    typeof row.bypassRls === 'boolean' &&
    typeof row.isSuperuser === 'boolean' &&
    typeof row.canSelect === 'boolean';
  const roleState: RuntimeRoleState | undefined = roleComplete
    ? {
        currentUser: row.currentUser as string,
        usersOwner: row.usersOwner as string,
        usersRls: row.usersRls as boolean,
        usersForceRls: row.usersForceRls as boolean,
        bypassRls: row.bypassRls as boolean,
        isSuperuser: row.isSuperuser as boolean,
        canSelect: row.canSelect as boolean,
      }
    : undefined;

  // The schema CTE always yields exactly one row; its booleans are never
  // NULL (IS NOT NULL / EXISTS). A NULL here can only mean the statement
  // degraded, so map it to false — every assessor then fails closed.
  const schemaState: RequiredSchemaState | undefined =
    row === undefined
      ? undefined
      : {
          users: row.schemaUsers === true,
          serviceRequests: row.schemaServiceRequests === true,
          kycSubmissions: row.schemaKycSubmissions === true,
          kycDocuments: row.schemaKycDocuments === true,
          signupVerificationTokens: row.schemaSignupVerificationTokens === true,
          rejectedEnum: row.schemaRejectedEnum === true,
        };

  return { pending, roleState, schemaState };
}
