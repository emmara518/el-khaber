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
