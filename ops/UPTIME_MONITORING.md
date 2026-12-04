# Uptime Monitoring – Activation Instructions

**Prepared:** 2026-11-30 · **Status update 2026-12-01:** **BLOCKED (structural) — see §0.**
**Related:** `.github/workflows/production-uptime.yml`, `ops/OPERATIONS_RUNBOOK.md`

## 0. Activation status (2026-12-01, verified)

The workflow is complete and validated (YAML parses; probe script passed locally and a real
GitHub Actions run of the sibling backup workflow succeeded), but it cannot be activated:

- `production-uptime.yml` is not on the default branch, and GitHub accepts `schedule` /
  `workflow_dispatch` only for workflows on the default branch.
- `main` and the release line (`integration/final-go-20261130` @ `e68dff7`) **share no common
  history** — GitHub rejects PR creation between them (`no history in common`; compare API 404;
  local `git merge-base` empty).
- The `main-ci-gate` ruleset requires `install / typecheck / lint / tests` + `expo web export`
  with **no bypass actors**, while `main`'s own `ci.yml` is broken (pnpm 11.8.0 vs
  `packageManager` pnpm@10.4.0) and produces only `install · typecheck · lint` — so
  workflow-only PRs can never pass.
- Release-line CI is independently green 5/5 including both required check names
  (run `46539577812`). Production endpoints 6/6 `200`; `/api/v1/version` = `rc5-c45e58e`
  matches `EXPECTED_VERSION`.
- Vercel alert rules exist for all three projects (severity high/critical → owner email);
  the Alerts UI is plan-limited, so delivery-test evidence is limited to rule creation.

**Minimal remediation (owner decision):**
1. Reconciliation merge on the release branch: `git merge main -s ours`
   (tree stays byte-identical to the validated release; main-only files remain in git history
   at `ae7055a`), push, open PR → green CI (merge tree = release tree) → merge.
   This activates **both** the 10-minute uptime schedule and the daily 02:30 UTC backup
   schedule, and supersedes PR #35. **Recommended.**
2. Or: amend the `main-ci-gate` ruleset (required checks / bypass actors) so a workflow-only
   PR can land.

After activation, verify with `gh workflow run production-uptime.yml --ref main` and confirm
the run + any incident-issue alerting.

## 1. What exists

- `.github/workflows/production-uptime.yml` (this branch) probes, every 10 minutes:
  - `GET /api/v1/health`, `/api/v1/ready`, `/api/v1/version`, `/api/v1/services`
  - Admin root, Landing root
  - the expected release identity (`EXPECTED_VERSION`)
- It uses no secrets, only GET requests, and exits non-zero on any failure (verified locally: pass run exit `0`; negative-control run exit `1`).
- The earlier version of this workflow exists on `origin/ops/monitoring-20261129` at commit `7ee5dc0` (same idea, API-only checks). It was never merged and never scheduled.

## 2. Why it is not running

GitHub evaluates `schedule:` **only on the repository default branch**.

| Fact | Value |
|---|---|
| Repository | `emmara518/el-khaber` (public) |
| Default branch | `main` (currently at `ae7055aa…`, unrelated to the release branch) |
| Release branch | `release/rc5-go-live-20261121` @ `ee4abaf` |
| Actions | Enabled (`allowed_actions: all`) |
| Registered workflows | Only `ci` (`.github/workflows/ci.yml`) |

Consequences:

- A scheduled workflow committed to `ops/monitoring-20261129`, `release/rc5-go-live-20261121`, or any gate branch **never runs**.
- `workflow_dispatch` also requires the workflow file to exist on the default branch before it appears in the Actions UI/API.
- GitHub disables scheduled workflows after 60 days without repository activity; re-enable if the repository goes quiet.
- Schedules can be delayed during high load; do not treat a 10-minute cron as a hard SLA.

## 3. Activation options

### Option A — external uptime monitor (recommended, no repo change)

1. Choose a provider (candidates already named in `MONITORING_SETUP.md`: Better Stack, UptimeRobot, or equivalent).
2. Create one monitor per URL, interval 1–5 minutes, timeout 20 s, **alert after 2 consecutive failures**:
   - `https://khabir-api.vercel.app/api/v1/health`
   - `https://khabir-api.vercel.app/api/v1/ready`
   - `https://khabir-admin-prod.vercel.app/`
   - `https://khabir-landing-prod.vercel.app/`
   - Optional content check: response body contains `"status":"ok"` for health and `"status":"ready"` for readiness.
3. Add at least two delivery channels (email + SMS or chat) and one escalation contact.
4. Send the provider's **test alert** and confirm receipt on every channel.
5. Record in the release evidence: provider, monitor IDs, interval, threshold, channels, test-alert timestamp, and a screenshot/transcript without secrets.

This option does not touch the repository and can close the detection gap immediately.

### Option B — workflow on the default branch

1. Owner approves landing `.github/workflows/production-uptime.yml` on `main` (a workflow-only change; it does not deploy the application).
2. Merge/cherry-pick the file to `main` and confirm the workflow is listed:
   `gh api repos/emmara518/el-khaber/actions/workflows`
3. Run it once manually and record the run URL:
   `gh workflow run production-uptime.yml --ref main` (after the file exists on `main`), or use **Actions → production-uptime → Run workflow**.
4. Confirm a failing run produces a GitHub failure notification to the owner (GitHub only emails the actor by default; add a real alert destination — see section 5).
5. Update `EXPECTED_VERSION` in the workflow at each release; a stale value turns every run red.

### Option C — manual checks

Until A or B exists, run the probes manually during launch windows (see `ops/OPERATIONS_RUNBOOK.md` section 3). This is not monitoring and does not close G-10.

## 4. Recommended thresholds

| Signal | Threshold | Action |
|---|---|---|
| `/health` | 2 consecutive failures | Page primary |
| `/ready` | 2 consecutive non-200 (503 = DB/migration/schema) | Page primary immediately |
| API 5xx | >1% over 5 minutes | Page primary |
| API p95 latency | >2 s over 10 minutes (excluding uploads) | Notify |
| Admin / Landing root | 2 consecutive non-200 | Notify |
| KYC paths returning non-404 | any occurrence | SEV1 security escalation |

## 5. Alert destination is still empty

Verified read-only on 2026-11-30: the only alert rule is `ar_default` ("Default Alert Rule", filter `severity in ('high','critical')`) and its `notifications` array is **empty**. No email, Slack, webhook, or SMS destination exists, and no project-specific rules exist.

That means the uptime workflow above would only show red check marks in GitHub; it would not page a human. Owner action:

1. In the Vercel dashboard for team `egypthub` → Alerts → notification rules, add an email/Slack/webhook destination (CLI equivalent: `vercel alerts rules inspect ar_default`, then `update` with an owner-approved body).
2. Send the provider/Vercel **test notification** and confirm delivery.
3. Add a rule for readiness/5xx if the default rule does not cover it.
4. Record the test-alert timestamp, destination, and provider message ID in the release evidence.

No test alert was sent by this gate: there is no approved destination and no owner authorization to send one. This remains a GO blocker.

## 6. Acceptance evidence for Gate 7 (G-10)

- [ ] Monitor exists (external provider or default-branch workflow run) with a recorded URL/run ID.
- [ ] One **delivered** test alert (timestamp, destination, transcript/screenshot, no secrets).
- [ ] Named on-call primary + backup with contact and response expectation.
- [ ] Thresholds above recorded as the active configuration.
- [ ] Failure path proven: a synthetic failing probe (for example a wrong path) produces a non-zero result/page.
- [ ] Evidence stored under the release evidence directory and referenced in the Gate 7 report.

## 7. Verification performed on 2026-11-30

| Check | Result |
|---|---|
| Live probes (API health/ready/version, catalog, admin, landing) | All `200`; release `rc5-e1793b0` |
| KYC edge block | `/api/v1/kyc/status` and `/api/v1/admin/kyc/pending` → `404` |
| Workflow YAML parse | Valid (PyYAML) |
| Workflow probe script, live endpoints | Exit `0`, all checks pass |
| Workflow probe script, negative control (bad base path) | Exit `1`, all failures annotated |
| GitHub scheduled workflows registered | Only `ci`; uptime workflow not present on default branch |
