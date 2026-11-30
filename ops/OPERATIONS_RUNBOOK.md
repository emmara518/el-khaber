# Production Operations Runbook — EL-KHABIR RC5

**Prepared:** 2026-11-30 · **Scope:** API, Admin, Landing for release candidate `ee4abaf00fa8060ba9a5fa52f348b80922632030`
**Status:** operational reference. This document does **not** authorize a deployment, rollback, database change, or settings change. Production actions require owner authorization (blocker G-16).

This is the minimum incident-response and rollback procedure. Database backup/restore policy is owned by the Gate 3 material (`BACKUP_RECOVERY_RUNBOOK.md`); it is referenced here, not duplicated.

## 1. Rules

- Never paste or log secrets, tokens, reset links, KYC documents, or full contact data. Use request IDs and actor IDs.
- Never run `prisma migrate reset`, `prisma db push`, or destructive database commands against production.
- Do not change Vercel project settings, alert rules, or environment variables during an incident without explicit owner approval.
- Do not deploy without owner authorization and a recorded rollback anchor (current production deployment ID).
- Vercel deployment URLs are protected by Vercel Authentication (HTTP 302). Verify through the production aliases only, or with `vercel curl`.

## 2. Production inventory (verified 2026-11-30, read-only)

| Component | Production URL | Vercel project | Current deployment | Created (UTC) | Source identity |
|---|---|---|---|---|---|
| API | https://khabir-api.vercel.app | `khabir-api` (`prj_DYVX8X9zIkdyJOTo5SBnVeKVIFLd`) | `dpl_ARpTNTM7k2gWMLfDVqdkd1d8g2Nf` | 2026-11-29T22:36:22Z | `/version` = `rc5-e1793b0`, commit `e1793b0aae39`; pinned candidate `ee4abaf` |
| Admin | https://khabir-admin-prod.vercel.app | `khabir-admin-prod` (`prj_u5hhDVRljJfcN3erNfTJk8JHupar`) | `dpl_HhK7k662khj94izLZdGq2pX7T95p` | 2026-11-29T21:58:39Z | pinned candidate `ee4abaf` (source delta from deployed `e1793b0` is empty) |
| Landing | https://khabir-landing-prod.vercel.app | `khabir-landing-prod` (`prj_fOEZaivIhwxOwjemQCzXIA0NtBTE`) | `dpl_9LngfiZ2qSHqmTc5V5Pa3vo1M8gr` | 2026-11-29T22:03:03Z | pinned candidate `ee4abaf` (source delta from deployed `e1793b0` is empty) |

Vercel team `egypthub`; authenticated CLI account `momoemara321-4058` (Vercel CLI 54.18.7). That account is the project owner of record, **not** a confirmed on-call rotation.

## 3. Health and readiness endpoints

| Check | Request | Expected |
|---|---|---|
| Liveness | `GET https://khabir-api.vercel.app/api/v1/health` | `200` `{"data":{"status":"ok","service":"api"}}` |
| Readiness | `GET https://khabir-api.vercel.app/api/v1/ready` | `200` with `database`, `migrations`, `schema` all `ok`; `503` when any check fails (fail-closed) |
| Release identity | `GET https://khabir-api.vercel.app/api/v1/version` | `200` `{"data":{"status":"ok","version":"rc5-e1793b0","commit":"e1793b0aae39"}}` |
| Public catalog | `GET /api/v1/services`, `/api/v1/appliance-categories`, `/api/v1/faults` | `200` |
| Admin | `GET https://khabir-admin-prod.vercel.app/` | `200` |
| Landing | `GET https://khabir-landing-prod.vercel.app/` | `200` |
| KYC disabled (security) | `GET /api/v1/kyc/status`, `/api/v1/admin/kyc/pending` | **`404`** (Vercel rewrite to `/api/v1/__kyc_disabled`) |

Quick triage:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://khabir-api.vercel.app/api/v1/health
curl -sS https://khabir-api.vercel.app/api/v1/ready
curl -sS https://khabir-api.vercel.app/api/v1/version
```

If KYC paths do not return `404`, treat it as a **SEV1 security exposure** and follow the security escalation before any rollback.

## 4. Detection — what is actually configured (verified 2026-11-30)

| Capability | State |
|---|---|
| Vercel runtime logs | Available. Structured JSON with `requestId`, method/path/status/duration; secrets/tokens redacted. No 5xx logged in the 24 h before verification. |
| Vercel alert rule | Only the team default rule `ar_default` ("Default Alert Rule"), filter `severity in ('high','critical')`, `isDefault: true`. |
| Alert notifications | **`notifications: []` — no email, Slack, webhook, or SMS destination.** No project-specific rules. No rule for `/ready` or 5xx rate. |
| Alert events (24 h) | None (`{"groups":[]}`). |
| Synthetic uptime check | **Not running.** The uptime workflow exists only on branch `ops/monitoring-20261129` (commit `7ee5dc0`); it is not on the default branch, so GitHub never schedules it. |
| Result | An outage is currently detected by a human noticing, not by a page. This is open blocker **G-10**. |

Useful log queries (read-only):

```bash
vercel logs --project khabir-api --environment production --since 1h --status-code 5xx --json
vercel logs --project khabir-api --environment production --since 1h --level error --json
```

## 5. Severity and escalation

| Severity | Examples | Response |
|---|---|---|
| SEV1 | Auth bypass, KYC exposure, database unavailable/corruption, migration failure, production alias down | Page owner immediately; freeze deploys and migrations; incident commander assigned; updates every 15 min |
| SEV2 | Signup/login outage, email delivery outage, admin unavailable, sustained 5xx | Page primary; updates every 30 min |
| SEV3 | Isolated endpoint errors, degraded noncritical feature | Notify channel; next business day |

**On-call (not yet established — GO blocker):**

| Role | Name | Contact | Status |
|---|---|---|---|
| Incident commander / on-call primary | **NOT PROVIDED** | **NOT PROVIDED** | OWNER ACTION — no release record names a person |
| Backup / escalation | **NOT PROVIDED** | **NOT PROVIDED** | OWNER ACTION |
| Vercel account holder (factual) | CLI account `momoemara321-4058`, team `egypthub` | Vercel account email on file | Identified account only, not an on-call commitment |

Do not invent a name here. The owner must fill the primary and backup rows, the notification channel, and the response-time expectation before GO.

## 6. Incident response — first 15 minutes

1. Confirm the symptom with `/health`, `/ready`, and the affected user path; record UTC time, status, and `requestId`.
2. Check deployment state and whether a rollback/promotion is already in progress:
   `vercel inspect https://khabir-api.vercel.app` and `vercel rollback status khabir-api`.
3. Freeze: no new deployments or migrations until the failure mode is understood (owner/engineer decision).
4. Classify severity (section 5) and assign an incident commander.
5. Scope the fault: `/ready` 503 with `database` failing → database path; 5xx only → application; KYC not 404 → configuration/security path.
6. Preserve evidence: copy the relevant `vercel logs` query output and alert group details. Never copy credentials or user documents.
7. Mitigate with the smallest safe action: application rollback/redeploy (section 7), forward fix, or database recovery per Gate 3.
8. Verify recovery (section 8) before declaring resolution.
9. Notify the owner/on-call and post concise status updates. No speculative root cause.
10. Post-incident: timeline, root cause, corrective actions, and owner risk acceptance if residual risk remains.

## 7. Rollback

**Preconditions**

- Confirm the target deployment is `Ready`, `target: production`, and belongs to the same project.
- Record the current deployment ID before changing the alias — it is the undo target.
- The production database is at 33/33 migrations. Never roll back migrations. Any API image must be at or after the rate-limit fix: the pinned source supplies `rate_limit_buckets.id` and `updated_at` explicitly, so `e1793b0`/`ee4abaf` builds are compatible.
- No rollback or promotion is currently pending (verified for all three projects).

### 7.1 API

Known production targets:

| Deployment | Created (UTC) | State | Note |
|---|---|---|---|
| `dpl_ARpTNTM7k2gWMLfDVqdkd1d8g2Nf` | 2026-11-29T22:36:22Z | Ready | **Current.** Only deployment whose live config includes the KYC edge rewrite. |
| `dpl_2cb5SooMYpgbML2rXKHXG54n3avU` | 2026-11-29T21:46:14Z | Ready | Direct predecessor. **No KYC rewrite** — promoting it re-exposes `/api/v1/kyc/*` and `/api/v1/admin/kyc/*`. |
| `dpl_Hm39fshvV31dfmajNiLCYrnkLLR5` | 2026-11-29T21:34:57Z | Ready | Earlier build; same KYC caveat. |

**Option A — config-safe (preferred):** rebuild and redeploy the pinned candidate `ee4abaf`, which contains the KYC rewrite in `vercel.json`. Build reproducibility is proven (Gate 1: 7/7 build, 11/11 typecheck, 1,206 tests). Record the new deployment ID as the next rollback anchor.

**Option B — fast alias rollback (only with KYC mitigation):**

```bash
vercel rollback dpl_2cb5SooMYpgbML2rXKHXG54n3avU --yes
```

Immediately after the alias moves:

1. Re-check KYC: `/api/v1/kyc/status` and `/api/v1/admin/kyc/pending` must return `404`. If they do not, re-apply the KYC edge block before anything else (deploy the pinned `vercel.json`, or stop the affected routes).
2. Verify `/ready`, `/health`, `/version`, and the public catalog.
3. Undo with `vercel promote dpl_ARpTNTM7k2gWMLfDVqdkd1d8g2Nf --yes` if the rollback makes things worse.

Hardening (owner decision, not performed here): move the KYC rewrites into project-level routing so any future deployment or rollback keeps the block.

**Rollback guard caveat:** `apps/api/scripts/check-rollback-target.mjs` currently refuses `ee4abaf`, `e1793b0`, and `ae3267b` because the historical floor commit `c903e06` does not exist in the reconstructed release repository (`git rev-parse` fails; the guard exits 1). This is a guard/tooling limitation, not evidence that the image is incompatible: the rate-limit fix is present in the deployed source. Do not treat `REFUSED` as a hard stop without checking this runbook; schedule a follow-up to make the guard usable (allowlist the reconstructed floor or map deployments to commits).

### 7.2 Admin

Verified: **one** successful production deployment (`dpl_HhK7…`) plus one failed deployment. There is no older `Ready` production deployment, so an alias rollback target does not exist.

Recovery = rebuild and redeploy from pinned `ee4abaf` using the same direct-upload procedure used on 2026-11-29 (standalone build with `vercel.json` `{"framework":"nextjs","installCommand":"pnpm install","buildCommand":"pnpm build"}`; `API_PROXY_ORIGIN` must be configured in the Vercel project for the same-origin `/api/v1` proxy). Estimate 10–15 minutes. Record the current deployment ID as the anchor before any future deploy so a real rollback target exists next time.

### 7.3 Landing

Same situation as Admin: only the current deployment exists. Recovery = rebuild and redeploy from pinned `ee4abaf`; record an anchor before future deploys.

### 7.4 Database

- No application-driven database rollback.
- Failed or partial migration: stop traffic, inspect `_prisma_migrations`, then forward-fix or restore from a verified provider backup per the Gate 3 recovery runbook.
- Restore only into an isolated replacement database, validate, then switch. Preserve the old database for forensics.
- Provider PITR is **not enabled** (open external dependency, G-09).

### 7.5 Storage / KYC

- Do not delete storage objects during a rollback.
- KYC remains a deferred feature and must stay edge-blocked (`404`) at all times.

## 8. Recovery verification checklist

- [ ] `GET /api/v1/health` → `200`, status `ok`.
- [ ] `GET /api/v1/ready` → `200`, `database`/`migrations`/`schema` all `ok`.
- [ ] `GET /api/v1/version` → expected release identity (`rc5-e1793b0` until a new release is approved).
- [ ] Public catalog: `/api/v1/services`, `/api/v1/appliance-categories`, `/api/v1/faults` → `200`.
- [ ] Admin and Landing roots → `200`.
- [ ] KYC paths → `404` (edge block intact).
- [ ] `vercel inspect https://khabir-api.vercel.app` → current deployment `Ready`, alias bound to the intended deployment.
- [ ] `vercel rollback status <project>` → no pending rollback.
- [ ] Last 15 minutes of logs show no new 5xx: `vercel logs --project khabir-api --environment production --since 15m --status-code 5xx --json`.
- [ ] No new alert group for the incident window.
- [ ] Stable for 30 minutes before closing; owner notified and evidence attached to the incident record.

## 9. Open operational items (owner / engineering)

| ID | Action | Owner | Blocks GO? |
|---|---|---|---|
| G10-1 | Add a real notification destination to the Vercel alert rule (email/Slack/webhook) and send one test alert; record the transcript | Owner | **Yes** |
| G10-2 | Name on-call primary + backup with contact and response expectation | Owner | **Yes** |
| G10-3 | Enable an uptime monitor: external provider, or land `production-uptime.yml` on the default branch `main` (see `ops/UPTIME_MONITORING.md`) | Owner + Eng | **Yes** |
| G10-4 | Record the current deployment ID as rollback anchor before every future deploy; script the Admin/Landing deploy so it is reproducible | Eng | No (process) |
| G10-5 | Decide whether to move the KYC edge block to project-level routing | Owner | No (hardening) |
| G10-6 | Make `check-rollback-target.mjs` usable in the reconstructed release repo | Eng | No (tooling) |

## 10. Evidence

- `rc5-evidence/GO_CLOSURE/MONITORING_SETUP.md`, `MONITORING_FINAL.md`, `MONITORING_INCIDENT_RUNBOOK.md`, `ROLLBACK_RUNBOOK.md`, `PRODUCTION_DEPLOYMENT_RUNBOOK.md`.
- `rc5-evidence/GO_CLOSURE/FINAL_GO_CHECKLIST.md` (Gate 7 / G-10), `FINAL_GO_BLOCKERS.md`.
- Gate 7 read-only verification logs: `el-khabir-gates/evidence/gate7-*` (2026-11-30).
