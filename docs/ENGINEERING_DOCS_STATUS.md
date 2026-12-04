# Engineering Documentation — Preservation Status

**Added:** 2026-12-04 (WP1.2 documentation-preservation commit)
**Purpose:** Explain why each restored `docs/` file is retained, and flag any
known drift from the current rc6 implementation.

The rc6 release tree did not include `docs/`. The owner approved preserving
useful engineering documentation rather than deleting all of it. The files
below were restored verbatim from `main` and are **not** rewritten in this
commit, so no technical decision is silently changed. Known drift is recorded
here instead.

> **Authority order (unchanged, per ADR-0003):**
> Constitution/API specification → NestJS implementation → OpenAPI export →
> generated client types. Where a document disagrees with the running code,
> the code is authoritative and the document should be updated deliberately.

## Preserved files

| File | Why it is still useful | Status |
|---|---|---|
| `docs/01_PROJECT.md` | Project constitution: identity, roles, scope boundaries, non-negotiables. | **Current** |
| `docs/02_PRODUCT.md` | Product thesis, modules, role requirements, trust model, metrics. | **Current** |
| `docs/03_USER_FLOWS.md` | Canonical user journeys (customer, technician, merchant, admin). | **Current baseline** — implementation details may have advanced |
| `docs/04_UI_UX.md` | Visual language, RTL rules, design principles. | **Baseline** — runtime tokens in `@khabir/ui-tokens` are authoritative |
| `docs/05_TECH_ARCHITECTURE.md` | Stack policy, modular boundaries, auth/authorization architecture. | **Baseline** — see drift note 1 |
| `docs/06_DATABASE.md` | Logical schema and domain model. | **Logical baseline** — see drift note 2 |
| `docs/07_API.md` | API contract and response-envelope baseline. | **Contract baseline** — see drift note 3 |
| `docs/08_SUBSCRIPTIONS.md` | Subscription/entitlement business model. | **Current baseline** |
| `docs/09_ADMIN.md` | Admin product baseline and role model. | **Baseline** — see drift note 4 |
| `docs/10_ENGINEERING_RULES.md` | Non-negotiable engineering rules and review gates. | **Current** |
| `docs/adr/0001-locked-stack.md` | Accepted stack decision and rationale. | **Accepted** |
| `docs/adr/0002-monorepo-layout.md` | Accepted package/app boundary decision. | **Accepted** |
| `docs/adr/0003-api-source-of-truth.md` | Accepted authority order for API artifacts. | **Accepted** — still governs |
| `docs/adr/0004-supabase-postgres.md` | Accepted managed-PostgreSQL decision. | **Accepted** |
| `docs/api/openapi.yaml` | Point-in-time OpenAPI export for reference and diffing. | **Snapshot** — see drift note 5 |
| `docs/local-dev.md` | Local setup, database provisioning, troubleshooting. | **Needs update** — see drift note 6 |
| `apps/mobile/.env.example` | Placeholder-only local env example (`EXPO_PUBLIC_API_URL=http://localhost:3000`). | **Current** — no secrets |

## Known drift / contradictions

1. **`05_TECH_ARCHITECTURE.md`** — describes the logical architecture but
   predates the final production hosting split (Vercel static client, Vercel
   API serverless function, Cloudflare Worker for email delivery). The runtime
   topology is documented in `ops/` on the release line.

2. **`06_DATABASE.md`** — logical model only. The authoritative schema is
   `apps/api/prisma/schema.prisma` plus the 34 migrations under
   `apps/api/prisma/migrations/`. The document does not include later additions
   such as signup verification tokens, KYC documents, admin MFA, and the
   technician rating index.

3. **`07_API.md`** — contract baseline. The authoritative implementation is the
   NestJS API; the generated OpenAPI export and client types are derived.
   Endpoints added after the document was written (web session cookies, admin
   MFA, signup verification resend) are not listed.

4. **`09_ADMIN.md`** — predates the rc6 admin session hardening. The current
   admin console uses an HttpOnly cookie session through the same-origin
   `/api/v1` proxy, CSRF protection, and mandatory TOTP/recovery-code MFA. The
   document's security section should be reconciled before it is used as an
   implementation reference.

5. **`docs/api/openapi.yaml`** — a generated snapshot, not an independent
   authority (ADR-0003). Regenerate it from the running API before relying on
   it; do not edit it by hand.

6. **`docs/local-dev.md`** — the documented Node baseline is **22.11.0**, while
   the rc6 release pins **22.23.4** (`.nvmrc`, `package.json` engines). The
   setup steps are still valid, but the pinned version must be updated
   deliberately by the owner; it is not changed silently here.

## Files intentionally not restored

No documentation file from `main` was dropped in this commit. All 16 files that
the rc6 tree would have deleted are preserved above. If the owner later decides
a file is obsolete, it should be removed in a dedicated documentation commit
with the reason recorded.
