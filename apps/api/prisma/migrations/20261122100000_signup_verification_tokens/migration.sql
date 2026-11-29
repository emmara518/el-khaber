-- Signup email verification tokens: one-time, hashed at rest, account-bound.
CREATE TABLE "signup_verification_tokens" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "token_hash" CHAR(64) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "signup_verification_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "signup_verification_tokens_token_hash_key" UNIQUE ("token_hash"),
  CONSTRAINT "signup_verification_tokens_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "signup_verification_tokens_user_id_idx"
  ON "signup_verification_tokens"("user_id");
CREATE INDEX "signup_verification_tokens_expires_at_idx"
  ON "signup_verification_tokens"("expires_at");
