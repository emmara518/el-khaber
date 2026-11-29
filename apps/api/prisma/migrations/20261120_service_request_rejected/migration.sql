-- Phase C â€” approved maintenance-request lifecycle: distinct `rejected` status.
--
-- INTEGRATED in the Phase C migration chain. Applied to the disposable local
-- test database only. Production application requires explicit approval.
--
-- Safety:
--   * additive enum value only â€” no data change, no backfill, no deletes;
--   * historical technician rejections were stored as `cancelled` and cannot
--     be distinguished; they remain `cancelled` (owner decision required if
--     historical relabeling is ever wanted);
--   * PostgreSQL supports ALTER TYPE ... ADD VALUE since 9.1; from PG 12 it
--     may run inside a transaction block as long as the new value is not used
--     in the same transaction. Prisma migrations satisfy that constraint.

ALTER TYPE "ServiceRequestStatus" ADD VALUE IF NOT EXISTS 'rejected';

