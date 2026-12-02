# Backup and recovery — temporary launch policy

**Status:** automated backups are **active for on-demand runs** through the `production-db-backup` workflow. The daily `schedule` is pending activation on the default branch (`main`).
**Owner decision:** PITR is deferred for the initial launch (no billing change).
**Target RPO:** up to 24 hours once the daily schedule is active. On-demand runs are available now.
**Last verified:** 2026-11-30 (GitHub run + restore rehearsal).

## 1. Active configuration

| Control | Status |
|---|---|
| Repository secrets | `PRODUCTION_DATABASE_URL` (session-mode pooler, port 5432) and `BACKUP_ENCRYPTION_KEY` are configured; values are never printed or stored in git |
| On-demand trigger | Push a tag named `backup-*` (for example `backup-20261201`) to run one backup |
| Daily schedule | `30 2 * * *` — **not active yet** because the workflow is not on `main` |
| Dump | `pg_dump --format=custom --no-owner --no-privileges` against PostgreSQL 17.6 |
| Encryption | AES-256-CBC + PBKDF2 (OpenSSL), key held in `BACKUP_ENCRYPTION_KEY` |
| Integrity | `pg_restore --list` before upload, SHA-256 recorded next to the artifact |
| Storage | GitHub Actions artifact, outside the production database |
| Retention | 14 days per run |
| Access | Repository-scoped artifact, encrypted at rest with the owner-held key |
| Failure detection | Workflow failure creates an incident issue addressed to the owner account |

## 2. First successful run (2026-11-30)

| Item | Value |
|---|---|
| Workflow run | `46538863824` — success, 1m30s |
| Artifact | `khabir-prod-backup-20261130T234143Z` |
| Artifact size | 483,922 bytes (encrypted) |
| Expires | `2026-12-14T23:43:10Z` (14 days) |
| SHA-256 | `d13ac70af4dd04da7a9cc27fb45a9753b3b2dea5c81eb071b3e24d11dba8fbf6` |
| Secret leakage scan | Clean: no database URL, password, or encryption key in the run log; zero `postgresql://` occurrences |
| Artifact contents | `.dump.enc` + `.sha256` only — no plaintext dump |

### Restore rehearsal from the GitHub artifact

Restored with `pg_restore --schema=public --no-owner --no-privileges --exit-on-error`
into a disposable `postgis/postgis:17-3.4` container (never production):

| Check | Result |
|---|---|
| Public tables | 44 |
| RLS enabled | 43 |
| Migrations finished | 33 |
| Users | 4 |
| Admin users | 3 |
| Service requests / KYC submissions | 0 / 0 (no live data yet) |
| PostGIS extension | present |
| Restore exit | 0 |

An identical rehearsal was also completed from a locally produced encrypted dump
(940,117-byte dump, 816 `pg_restore --list` entries, SHA-256 `e221dc70…c5894ff`).

## 3. Why the daily schedule is not active yet

GitHub evaluates `schedule` (and accepts `workflow_dispatch`) only for workflows that exist on the
default branch. `main` is guarded by the `main-ci-gate` ruleset:

- required checks: `install / typecheck / lint / tests` and `expo web export`
- no bypass actors

`main` is 1,107 files behind the release branch and its `ci.yml` produces only
`install · typecheck · lint`, so a workflow-only PR can never satisfy the ruleset.
Activation therefore needs one owner-level repository action:

1. merge the current release line into `main` (so the required checks exist), then merge the
   backup workflow, or
2. amend the `main-ci-gate` ruleset (required checks or bypass actors) for the workflow-only PR.

Until then, run backups on demand with a `backup-*` tag. This is a repository-policy boundary,
not a defect in the workflow.

## 4. Recovery procedure

1. Download the required `khabir-prod-backup-<stamp>` artifact.
2. Verify `sha256sum -c khabir-prod-<stamp>.dump.enc.sha256`.
3. Decrypt:
   `openssl enc -d -aes-256-cbc -pbkdf2 -in <file>.enc -out <file>.dump -pass env:BACKUP_ENCRYPTION_KEY`.
4. Restore into a **new** PostgreSQL 17 + PostGIS instance:
   - app-critical data (validated): `pg_restore --schema=public --no-owner --no-privileges --dbname=<target> <file>.dump`
   - full-database fidelity requires a Supabase-compatible target, because the dump contains
     Supabase-managed schemas/extensions that a vanilla PostgreSQL image does not provide.
5. Point a staging API at the restored database and run `/api/v1/ready` plus the smoke suite.
6. Only after validation, request owner authorization for any production cutover.

Never restore over the live production database.

## 5. Key management

- `BACKUP_ENCRYPTION_KEY` is stored in the owner's secret vault and in
  `el-khabir-secrets/BACKUP_ENCRYPTION_KEY.txt` on the operator machine (not in git).
- Losing the key makes every encrypted artifact unrecoverable.
- Rotating the key only affects future backups; old artifacts need the old key.

## 6. Limitations

- Daily scheduling awaits the default-branch action in §3; on-demand runs are proven.
- PITR is not enabled: maximum loss is the time since the last successful run.
- Artifacts expire after 14 days; keep any long-term copy in an owner-controlled vault.
- Object-storage lock protection (R2 `khabir-prod-proofs`, 7-day rule) protects KYC proof
  documents; it is unrelated to database backup retention.
