# Backup and recovery — temporary launch policy

**Status:** prepared and versioned; activation requires two owner-provided GitHub secrets.
**Owner decision:** PITR is deferred for the initial launch (no billing change).
**Target RPO:** up to 24 hours. **Actual RPO is unproven until the workflow runs with credentials** — this document must not be read as a guarantee.

## 1. What exists today

| Control | Status |
|---|---|
| Manual production dump | Verified. `khabir-prod-preflight.dump`, 473,369 bytes, SHA-256 `DF3EB8F4CBDAEDF2F9B96C0B60B42B88A11A64F9ADE35CB43712AD2AC0A65306` |
| Restore rehearsal | Performed against a disposable PostgreSQL 17 + PostGIS 3.4 database; 43/43 application tables restored with RLS enabled and 33 migrations intact |
| Off-database storage | GitHub Actions artifact store (outside production), encrypted before upload |
| Retention | 14 days per artifact (at least 7 daily copies) |
| Access | Repository-scoped; contents encrypted with a key held only in repository secrets |
| Integrity check | `pg_restore --list` before upload + SHA-256 recorded |
| Failure detection | Workflow failure plus an incident issue addressed to the owner mailbox notifications |

Gate 3 evidence: `rc5-evidence/GO_CLOSURE` and `evidence/gate3-recovery/`.

## 2. Owner actions required to activate

In GitHub → repository `emmara518/el-khaber` → Settings → Secrets and variables → Actions:

1. `PRODUCTION_DATABASE_URL` — the production Postgres connection string with dump privileges.
   The password is not viewable in Supabase (by design) and Vercel marks the value as
   `sensitive` (not decryptable by the CLI), so this value must come from the owner's records
   or from a deliberate database-password rotation.
2. `BACKUP_ENCRYPTION_KEY` — a long random passphrase; store it in the owner's password manager.

After both secrets exist, trigger **Actions → production-db-backup → Run workflow** once and
confirm the artifact and checksum.

## 3. Recovery procedure

1. Download the required `khabir-prod-backup-<stamp>` artifact.
2. Verify `sha256sum -c khabir-prod-<stamp>.dump.enc.sha256`.
3. Decrypt: `openssl enc -d -aes-256-cbc -pbkdf2 -in <file>.enc -out <file>.dump -pass env:BACKUP_ENCRYPTION_KEY`.
4. Restore into a **new** PostgreSQL 17 + PostGIS instance:
   `pg_restore --no-owner --no-privileges --dbname=<target> <file>.dump`.
5. Point a staging API at the restored database and run `/api/v1/ready` plus the smoke suite.
6. Only after validation, request owner authorization for any production cutover.

Never restore over the live production database.

## 4. Limitations

- PITR is not enabled: the maximum acceptable loss is the time since the last successful backup.
- A backup that has never been restored is not evidence; run a restore rehearsal after activation.
- The workflow cannot run until the two secrets are configured; this is a credential boundary,
  not an engineering gap in the workflow itself.
- Object-storage lock protection (R2 `khabir-prod-proofs`, 7-day rule) protects KYC proof
  documents; it is unrelated to database backup retention.
