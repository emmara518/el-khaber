-- Signup verification tokens are service-only. Match the defense-in-depth
-- posture of the other identity/KYC token tables: RLS on, client roles denied.
ALTER TABLE "signup_verification_tokens" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "signup_verification_tokens" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "signup_verification_tokens" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "signup_verification_tokens" FROM authenticated;
  END IF;
END $$;
