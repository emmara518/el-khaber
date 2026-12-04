# Release Runbook — EL-KHABIR final GO candidate `4a730e1` (2026-12-02)

**Prepared:** 2026-12-02 · **Scope:** Client, API, Admin, Landing for release candidate `integration/final-go-20261130` @ `4a730e1310bd48283713ed0ae9fb5b3e230613a5` (`4a730e1`)
**Status:** operational reference. This document does **not** authorize a deployment, rollback, database change, or settings change. Production actions require owner authorization (blocker G-16) and must be executed with this runbook's recorded anchors.
**Companion evidence:** `rc5-evidence/perf-remediation/agent-release-report.md` (full delta review, compatibility proofs, verification transcript).

Rules inherited from `ops/OPERATIONS_RUNBOOK.md` §1 apply verbatim: never paste or log secrets; never run destructive database commands; never deploy without owner authorization and a recorded rollback anchor; verify through production aliases only (Vercel Authentication 302-protects raw deployment URLs).

---

## 1. Verified production inventory (2026-12-02, read-only)

| Component | Production URL | Vercel project | Current deployment | Source identity |
|---|---|---|---|---|
| API | https://khabir-api.vercel.app | `khabir-api` (`prj_DYVX8X9zIkdyJOTo5SBnVeKVIFLd`) | `dpl_BPS1CnbtUKotzCqDgsDkNhM4dJSX` | `e68dff7`, live `/version` = `rc5-c45e58e` / `e68dff7a3383` |
| Client | https://el-khabir.vercel.app (+ https://el-khabir-uat.vercel.app) | `el-khabir-uat` (`prj_hBSqKNpHkt3arABVLAOwOQPrbMba`) | `dpl_3maz6Y219YgQmJ1p78toQFfpUmGm` | build `d6b9ed0` |
| Admin | https://khabir-admin-prod.vercel.app | `khabir-admin-prod` (`prj_u5hhDVRljJfcN3erNfTJk8JHupar`) | `dpl_EKZLLQVqjuTkMWfhHfQxP287cEPF` | `c45e58e` family |
| Landing | https://khabir-landing-prod.vercel.app | `khabir-landing-prod` (`prj_fOEZaivIhwxOwjemQCzXIA0NtBTE`) | `dpl_2eBUY2npZgEyHWKjVuyn4uWkLEdK` | `c45e58e` family |

- Team `egypthub`; CLI account `momoemara321-4058` (Vercel CLI 54.18.7).
- **Client domain note:** `el-khabir.vercel.app` is a **manual alias** (created 2026-11-19) pointing at `dpl_3maz…`, which also holds the automatic production aliases of the `el-khabir-uat` project. Every client forward-deploy/rollback must re-point this alias explicitly (§5.1 / §6.2).
- **KYC is LIVE** (supersedes the RC5 ops runbook): `GET /api/v1/kyc/status` unauthenticated → **401** (auth-gated), not 404.

## 2. What this release changes (verified delta `e68dff7..4a730e1`)

- **API behavior:** login lockout now returns `429 RATE_LIMITED` + honest `Retry-After` (was masked 401); all 429s use the canonical envelope (Arabic message, no raw `ThrottlerException` text; string-body 404s report `NOT_FOUND` instead of `INTERNAL_ERROR`); latency wins: `GET /me` single query, `GET /service-requests` relation filters, `/ready` merged into one CTE (fail-closed checks unchanged).
- **New additive API modules:** `GET/POST/DELETE /favorites` (customer-only); `GET /admin/plans/manage`, `PATCH /admin/plans/:id` (super+finance, audited), plan entitlements attach/detach, `GET /admin/subscriptions`.
- **Contract change (the only breaking one):** `POST /service-requests/:id/review` now **requires** `problem_resolved` (missing → `400 VALIDATION_ERROR`); review DTOs expose `problemResolved` (null when unset).
- **Client (apps/mobile web export):** favorites tab (المفضلة) + heart toggles; web session persistence across reloads (F-2); honest subscription empty states; locations load only when authenticated; mojibake copy + favicon fixes; perf: route-level code splitting, WOFF2 fonts, new `/home` route + SPA rewrite, Vercel RUM (`@vercel/analytics`, `@vercel/speed-insights`).
- **Dependencies:** workspace overrides for cross-spawn (critical), ws + tar (high), tar 8.0.2 (13 advisories). `patches/` unchanged.
- **Database: none.** Zero Prisma schema/migration changes in the delta; production is at **33/33 migrations, up to date** (verified read-only via `prisma migrate status` against `DIRECT_URL`).

## 3. Compatibility verdict — deployment ORDER

The single breaking pair is review creation:

| Pair | Outcome |
|---|---|
| Old client `d6b9ed0` → new API | review create **400** (payload lacks `problem_resolved`) |
| New client → old API `e68dff7` | **safe** (old schema strips the field; DB column nullable; review created) |
| New client → new API | works (mandatory Yes/No step in the rating form) |

Both deployed clients already map `RATE_LIMITED` (mobile `api-error.ts` and admin `admin-api.ts`), so the 429 envelope change is compatible in both directions. `/favorites` and `/admin/plans*` are additive (old clients never call them). Session persistence is client-only.

**RECOMMENDED ORDER: CLIENT → API → ADMIN → LANDING (API+client in one maintenance window).**
Client-first is safe against the deployed API at every moment; API-first would 400 all review creation from the live old client for the whole gap. Residual risk after the API flip: users holding an already-open old-client session cannot create reviews until they reload (web index.html revalidates, so the window is minutes–hours). Monitor the review-create 400 rate (§5.4).

Owner fallback (only if zero user impact is mandated): temporary API-side grace — make `problem_resolved` optional and persist `NULL` for stale clients (`packages/shared-validation/src/index.ts`, `apps/api/src/reviews/reviews.service.ts`; the column is already nullable), then enforce in a later release. Default recommendation: not needed.

## 4. Pre-deploy checklist (all read-only gates)

- [ ] Owner authorization recorded (G-16) for this runbook execution.
- [ ] CI green on the release SHA: run `46939787086` (5/5: P0 HTTP E2E candidate, negative control, expo web export, api docker image, install/typecheck/lint/tests) — verified 2026-12-02. Re-check if the SHA moves.
- [ ] Local gates from a clean checkout at `4a730e1`: `pnpm install --frozen-lockfile` → `pnpm -r typecheck` → `pnpm lint` → `pnpm test` → `node scripts/audit-gate.mjs` (candidate closes the tar/ws/cross-spawn advisories that failed at baseline) → real-DB HTTP E2E `node apps/api/scripts/run-http-e2e.mjs` (expect 76/76 as in the sprint run).
- [ ] Migration check: `prisma migrate status` with production `DATABASE_URL`/`DIRECT_URL` → "33 migrations found … Database schema is up to date!". **No `prisma migrate deploy` in this release.**
- [ ] Record rollback anchors (§6 table) and current `/version` output in the incident/release record.
- [ ] **API env value updates staged in Vercel before the API deploy** (values take effect with the next deployment): `GIT_COMMIT_SHA` = `4a730e1310bd48283713ed0ae9fb5b3e230613a5`, `APP_VERSION` = owner-approved release label (e.g. `rc6-4a730e1`; current is `rc5-c45e58e`).
- [ ] Verify `UAT_API_PROXY_ORIGIN` (client project, production) points at the **API domain** (`khabir-api.vercel.app`), not a pinned deployment URL — then the API promotion is transparent to the client proxy. Read-only dashboard check.
- [ ] `vercel rollback status` clean for all four projects; no promotion/rollback in progress.

## 5. Deployment procedure (direct-upload, same as prior releases)

General: deploy from a clean local checkout at `4a730e1` (or promote a deployment built from it), `--yes` for non-interactive runs, and record every new deployment ID as the next rollback anchor immediately.

### 5.1 Client — project `el-khabir-uat` (FIRST)

1. From the repo root, deploy with the project's existing config (`apps/mobile/vercel.json`: monorepo build command `EXPO_PUBLIC_API_URL=/api/v1 pnpm --filter @khabir/mobile export:web`, output `dist-web`, same-origin `/api/v1` proxy, new SPA rewrite). Use the same direct-upload procedure used for `dpl_3maz…` on 2026-12-01.
2. Verify the deployment `Ready` and `target: production`.
3. **Re-point the manual alias:** `vercel alias set <new-deployment-url> el-khabir.vercel.app` — this also becomes the undo anchor for `el-khabir-uat.vercel.app` (automatic alias moves with the production target).

### 5.2 API — project `khabir-api` (SECOND, same window)

1. Confirm the §4 env updates are saved (`GIT_COMMIT_SHA`, `APP_VERSION`).
2. Deploy from the repo root (root `vercel.json`: build shared packages → `prisma generate` → `@khabir/api build`, single `api/v1/fn.js` lambda, rewrite `/api/v1/(.*) → fn`). No migration step exists or is needed.
3. Post-deploy identity: `GET https://khabir-api.vercel.app/api/v1/version` must show the new `APP_VERSION` label and `commit` = `4a730e1a3383…` (12-char prefix of the release SHA).

### 5.3 Admin — project `khabir-admin-prod` (THIRD — after the API)

Standalone Next build as documented in the RC5 ops runbook (7.2); `API_PROXY_ORIGIN` already configured. The new plans panel requires the candidate API — never deploy Admin before the API.

### 5.4 Landing — project `khabir-landing-prod` (LAST, cosmetic)

Same direct-upload procedure as 2026-11-30; no env changes.

## 6. Rollback runbook

**Database: no rollback surface for this release** — zero migrations in the delta; recorded verification = `prisma migrate status` → 33/33 up to date. Never roll back migrations.

| Surface | Current (anchor to keep) | Immediate prior (first rollback target) | Deeper (mission-verified) |
|---|---|---|---|
| API | `dpl_BPS1CnbtUKotzCqDgsDkNhM4dJSX` (e68dff7) | `dpl_7hdLr3ahf5ED7Lm4tx4WCWxHdjAK` (e6c340a — verified ancestor commit) | `dpl_8JDprCeuUK9Qo7hqTqGcHSvd3jVU` (c45e58e) |
| Client | `dpl_3maz6Y219YgQmJ1p78toQFfpUmGm` (d6b9ed0 build) | `dpl_8cygviWmkWSGt5FedyHe5HdeJDu5` (2026-11-19) | — |
| Admin | `dpl_EKZLLQVqjuTkMWfhHfQxP287cEPF` | `dpl_6WPbmUtnP7eCoJfkKXzkLd2dTWN5` (c45e58e) | `dpl_HhK7k662khj94izLZdGq2pX7T95p` (ee4abaf era) |
| Landing | `dpl_2eBUY2npZgEyHWKjVuyn4uWkLEdK` | `dpl_4EAYqWCr36sW8AjegfNKPt61tNV3` (c45e58e) | `dpl_9LngfiZ2qSHqmTc5V5Pa3vo1M8gr` (ee4abaf era) |

**Caveat — do NOT roll the API back to `dpl_ARpTNTM7k2gWMLfDVqdkd1d8g2Nf` (ae3267b) except as a last resort with owner sign-off:** that build carries the old KYC edge 404 block, which would re-disable the now-live KYC routes.

### 6.1 API rollback

```bash
vercel rollback dpl_7hdLr3ahf5ED7Lm4tx4WCWxHdjAK --yes
# undo a bad rollback:
vercel promote dpl_<candidate-api-deployment> --yes
```

Cross-surface safety: an API-only rollback with the new client live is **safe** (the new client's `problem_resolved` is stripped by the old schema; review creation still succeeds; the favorites tab degrades to its honest error state).

### 6.2 Client rollback

```bash
vercel rollback dpl_8cygviWmkWSGt5FedyHe5HdeJDu5 --yes
vercel alias set https://<rolled-back-deployment-url> el-khabir.vercel.app
```

The automatic aliases (`el-khabir-uat.vercel.app`, `el-khabir-uat-egypthub.vercel.app`) move with the rollback; **the manual alias does not** — always re-point it. Client-only rollback against the NEW API is **not safe** (old review payload → 400): if the client rolls back, roll the API back too (§6.1), or hold the API rollback decision with the owner.

### 6.3 Admin / Landing rollback

`vercel rollback <prior-deployment-id> --yes` per the table; verify roots return 200 afterward.

### 6.4 Recovery verification checklist (after any rollback)

- [ ] `GET /api/v1/health` → 200 `{"data":{"status":"ok","service":"api"}}`
- [ ] `GET /api/v1/ready` → 200, `database`/`migrations`/`schema` all `ok` (503 = fail-closed, stop and investigate)
- [ ] `GET /api/v1/version` → matches the rolled-back release identity
- [ ] Public catalog: `/api/v1/services`, `/api/v1/appliance-categories`, `/api/v1/faults` → 200
- [ ] Client home 200 (both domains); admin/landing roots 200
- [ ] KYC unauthenticated → **401** (404 would mean the old edge block is active — investigate immediately)
- [ ] `vercel inspect https://<surface>` → intended deployment is current; `vercel rollback status` → no pending rollback
- [ ] Last 15 minutes of logs show no new 5xx: `vercel logs --project khabir-api --environment production --since 15m --status-code 5xx --json`

## 7. Post-deploy smoke (after the full window)

```bash
curl -sS https://khabir-api.vercel.app/api/v1/health
curl -sS https://khabir-api.vercel.app/api/v1/ready
curl -sS https://khabir-api.vercel.app/api/v1/version
curl -sS -o /dev/null -w '%{http_code}\n' https://khabir-api.vercel.app/api/v1/services
curl -sS -o /dev/null -w '%{http_code}\n' https://el-khabir.vercel.app/
curl -sS -o /dev/null -w '%{http_code}\n' https://el-khabir.vercel.app/home
```

- [ ] `/version` = new `APP_VERSION` label, commit `4a730e1a…`.
- [ ] `/ready` 200 all-ok (validates the merged READINESS_SQL CTE against production).
- [ ] KYC unauth → 401.
- [ ] Journey probe (real HTTP, generated identities — `node apps/api/scripts/uat-smoke.mjs --web https://el-khabir.vercel.app --api https://khabir-api.vercel.app/api/v1 --prefix <run-id>`): register/login all roles, session refresh, IDOR boundaries, customer request create+cancel, merchant pricing, technician onboarding state.
- [ ] **Resolution-feedback probe:** complete a customer request end-to-end and submit a review **with `problem_resolved`** → 201; repeat **without** the field → 400 VALIDATION_ERROR (confirms the new contract is active); technician profile shows the resolved badge.
- [ ] **Favorites probe:** customer favorites list loads (empty state), heart toggle adds/removes (201/204), duplicate add → 409 CONFLICT.
- [ ] **Admin probe:** admin login (note: lockout now 429 `RATE_LIMITED` + Retry-After, no longer masked 401), plans tab loads (`/admin/plans/manage`), plan edit rejected for non-super/finance roles.
- [ ] Client session persistence: reload keeps the session (F-2), `/home` route deep-link works.
- [ ] RUM: Speed Insights / Analytics receiving page data for the new build.

## 8. Monitoring watchpoints (first 24–48 h)

| Signal | Where | Expectation |
|---|---|---|
| 5xx rate | `vercel logs --project khabir-api --environment production --status-code 5xx --json`; Vercel Observability | flat; any spike → triage per ops runbook §6 |
| 429 `RATE_LIMITED` rate | logs filter on code `RATE_LIMITED` | **expected redistribution** (was masked 401s + `INTERNAL_ERROR` throttler hits); thresholds unchanged, so absolute lockout volume should match the pre-release baseline |
| Review-create 400 `VALIDATION_ERROR` | logs | small burst immediately after the API flip from stale un-refreshed old clients, decaying to ~0; a sustained rate means the client rollout is not reaching users → escalate |
| Latency | Observability p95 for `GET /me`, `GET /service-requests`, `GET /service-requests/:id`, `/ready` | should improve (single-query wins); regression → check Supabase pooler health |
| Client RUM | @vercel/analytics + speed-insights dashboards | data flowing; watch web-vitals after the code-splitting change |
| Open gap (unchanged) | Vercel alert rule `ar_default` has **no notification destination**; no synthetic uptime monitor (G-10 items G10-1..G10-3 remain open) | detection is still human-in-the-loop until closed |

## 9. Owner decision points

| # | Decision | Notes |
|---|---|---|
| O-1 | **`ADMIN_MFA_BYPASS_EMAILS` retirement timing** | Temporary owner-approved MFA bypass (reda-elgohary / ahmed-nabil). Before removal: verify TOTP enrollment is intact for both accounts (clearing the var restores the TOTP step without re-enrollment). The bypass writes `admin.login.mfa_bypassed` audit rows — review usage first. Removing the env var requires a redeploy to take effect. |
| O-2 | `APP_VERSION` label for the candidate (e.g. `rc6-4a730e1`) | Must be set with `GIT_COMMIT_SHA` before the API deploy (§4). |
| O-3 | **Plan pricing data** | The new admin plans panel can edit name/price/interval/isActive/sortOrder (super+finance, audited). Owner must confirm the live catalogue matches the agreed pricing before/shortly after launch. |
| O-4 | Stale-client review-create 400 tolerance | Accept the minutes–hours window (recommended), or invoke the temporary server-side grace shim (§3 fallback). |
| O-5 | Monitoring closure (G10-1..G10-3) | Notification destination, on-call, uptime monitor — still open from the RC5 runbook. |
