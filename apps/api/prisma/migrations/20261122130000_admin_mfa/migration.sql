-- Admin MFA: encrypted TOTP secret, one-time recovery codes, replay counter.
ALTER TABLE "admin_users"
  ADD COLUMN "mfa_secret_encrypted" TEXT,
  ADD COLUMN "mfa_enabled_at" TIMESTAMP(3),
  ADD COLUMN "mfa_last_used_counter" INTEGER;

CREATE TABLE "admin_mfa_recovery_codes" (
  "id" UUID NOT NULL,
  "admin_id" UUID NOT NULL,
  "code_hash" CHAR(64) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_mfa_recovery_codes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_mfa_recovery_codes_code_hash_key" UNIQUE ("code_hash"),
  CONSTRAINT "admin_mfa_recovery_codes_admin_id_fkey"
    FOREIGN KEY ("admin_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "admin_mfa_recovery_codes_admin_id_idx"
  ON "admin_mfa_recovery_codes"("admin_id");

ALTER TABLE "admin_mfa_recovery_codes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "admin_mfa_recovery_codes" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "admin_mfa_recovery_codes" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "admin_mfa_recovery_codes" FROM authenticated;
  END IF;
END $$;
