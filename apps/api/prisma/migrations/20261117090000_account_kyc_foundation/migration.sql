-- Account + KYC foundation (no commerce/cart).
--
-- ADDITIVE ONLY. Two account capabilities land here:
--   1. `locations.archived_at` — soft-archive stamp so a saved address can be
--      retired without destroying service-request history.
--   2. Technician/merchant KYC submissions and their documents. Binaries never
--      enter the database: `kyc_documents` stores the object-storage key plus
--      the validated media metadata only.
--
-- Decisions stay ADMIN-authoritative (`reviewed_by_admin_id`) and submissions
-- are append-only by version, so a rejected attempt remains on record. At most
-- one submission per user may be ACTIVE (draft | pending | approved); that is
-- a PARTIAL UNIQUE index because Prisma cannot express a filtered index.
--
-- The application accesses these tables through Prisma with the trusted
-- backend role. Same deny-by-default PostgREST posture as the rest of the
-- public schema: RLS enabled, no permissive policies.

-- 1. Location soft-archive.
ALTER TABLE "locations" ADD COLUMN "archived_at" TIMESTAMPTZ;

CREATE INDEX "locations_user_id_archived_at_idx"
  ON "locations" ("user_id", "archived_at");

-- 2. KYC enums.
CREATE TYPE "KycStatus" AS ENUM ('draft', 'pending', 'approved', 'rejected');
CREATE TYPE "KycRole" AS ENUM ('technician', 'merchant');
CREATE TYPE "KycDocumentType" AS ENUM (
  'national_id_front',
  'national_id_back',
  'selfie',
  'commercial_register'
);

-- 3. KYC submissions.
CREATE TABLE "kyc_submissions" (
  "id"                   UUID         NOT NULL,
  "user_id"              UUID         NOT NULL,
  "role"                 "KycRole"    NOT NULL,
  "status"               "KycStatus"  NOT NULL DEFAULT 'draft',
  "version"              INTEGER      NOT NULL DEFAULT 1,
  "submitted_at"         TIMESTAMP(3),
  "reviewed_at"          TIMESTAMP(3),
  "reviewed_by_admin_id" UUID,
  "rejection_reason"     TEXT,
  "created_at"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"           TIMESTAMP(3) NOT NULL,
  CONSTRAINT "kyc_submissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "kyc_submissions_user_id_version_key"
    UNIQUE ("user_id", "version"),
  CONSTRAINT "kyc_submissions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "kyc_submissions_reviewed_by_admin_id_fkey"
    FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "admin_users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "kyc_submissions_user_id_status_idx"
  ON "kyc_submissions" ("user_id", "status");

CREATE INDEX "kyc_submissions_status_idx"
  ON "kyc_submissions" ("status");

-- One active submission per user. Rejected submissions are excluded so the
-- next attempt can be opened without touching the previous version's record.
CREATE UNIQUE INDEX "kyc_submissions_active_user_id_key"
  ON "kyc_submissions" ("user_id")
  WHERE "status" IN ('draft', 'pending', 'approved');

-- updated_at is maintained by Prisma; the trigger stays as defence-in-depth
-- for raw SQL writes (same pattern as the other domain tables).
CREATE TRIGGER kyc_submissions_set_updated_at
  BEFORE UPDATE ON "kyc_submissions"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. KYC documents.
CREATE TABLE "kyc_documents" (
  "id"            UUID              NOT NULL,
  "submission_id" UUID              NOT NULL,
  "type"          "KycDocumentType" NOT NULL,
  "storage_key"   VARCHAR(512)      NOT NULL,
  "mime_type"     VARCHAR(128)      NOT NULL,
  "byte_size"     INTEGER           NOT NULL,
  "confirmed_at"  TIMESTAMP(3),
  "created_at"    TIMESTAMP(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "kyc_documents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "kyc_documents_submission_id_type_key"
    UNIQUE ("submission_id", "type"),
  CONSTRAINT "kyc_documents_submission_id_fkey"
    FOREIGN KEY ("submission_id") REFERENCES "kyc_submissions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "kyc_documents_submission_id_idx"
  ON "kyc_documents" ("submission_id");

-- 5. Deny-by-default PostgREST posture.
ALTER TABLE public."kyc_submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."kyc_documents" ENABLE ROW LEVEL SECURITY;
