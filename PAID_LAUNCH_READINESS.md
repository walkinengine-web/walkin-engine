# WalkIn Engine — Paid SaaS Launch Readiness Assessment

Evidence-based launch audit. Every claim carries a status:
**VERIFIED** (fresh test/live evidence) · **IMPLEMENTED** (code exists, not fully verified) · **GATED** (needs external creds/approval) · **MISSING** (not implemented) · **FAILED** (verification failed) · **N/A** (with reason).

Assumed load: **multi-tenant SaaS at early commercial scale** (hundreds of tenants, dozens of concurrent agent cycles, queue-based background work) — judged against the queue/worker architecture that exists.

## Fresh evidence baseline (pilot-closure phase, re-run after all fixes)

| Check | Command | Result |
|---|---|---|
| API tsc | `cd apps/api && npx tsc --noEmit` | EXIT 0 |
| Jest | `cd apps/api && npx jest --ci --maxWorkers=2` | **14 suites, 88/88 pass** |
| Web tsc / build | `cd apps/web && npx tsc --noEmit` / `npm run build` | EXIT 0 / EXIT 0 |
| Launch simulation | `node tools/launch-sim.mjs` | 11 REAL/VERIFIED + 4 GATED, 0 FAILED, exit 0 (output in `FINAL_GO_NO_GO_REPORT.md`) |
| Redis/queue health | `GET /health/dependencies` | `taskProcessingHealthy:true, redis:up, queue:up`; down-state reporting verified |
| B9 backup drill | `scripts/backup-db.sh` + `scripts/restore-db.sh` | 01:15 cron dump + restore into scratch DB → full row parity; drill DB dropped (BACKUP_DRILL.md) |
| B10 gate | `POST /api/auth/google/connect` | GROWTH tenant → 403 `GBP_CONNECT_BLOCKED`; FREE_TRIAL → 201 consent URL |
| B5 lifecycle | `POST /approvals/…` | PENDING→APPROVED→EXECUTED→VERIFIED + re-execute 403 + cross-tenant 404 (live) |
| B7 webhook | `POST /billing/razorpay/webhook` (bad sig) | 200 `{"status":"invalid"}` (was 401 under the JWT guard; now `@Public()` + signature auth) |

Blocker numbering in this phase: B5 approvals · B6 usage metering · B7
billing · B8 legal/consent · B9 backup/DR · B10 Google compliance (old docs
called B8=metering/B9=legal; reconciled in PAID_LAUNCH_BLOCKERS.md).

## Area classifications

### A. Core application and production deployment — **GATED (infra) / VERIFIED (code)**
- API tsc build clean; production artifact `apps/api/dist/main.js` boots, `/health` 200 — VERIFIED.
- Dockerfiles (api/worker/root) path-correct (flat dist, `prisma generate --schema …`, no dead scripts) — IMPLEMENTED; **`docker build` never executed here (no Docker daemon)** — GATED.
- `docker-compose.staging.yml` + `.env.staging.example` provide a fully isolated staging stack (own network/DB/redis/OAuth client; `:-?` required secrets, no prod fallbacks) — IMPLEMENTED, not container-tested.
- No Kubernetes manifests exist despite `docs/DEPLOYMENT.md` referencing `k8s/` — **MISSING** (doc drift).

### B. Authentication, authorization, tenant isolation — **VERIFIED**
- JWT is source of truth; `JwtAuthGuard` + `TenantGuard` neutralize foreign-tenant headers — locked by `test/tenant-isolation.spec.ts`.
- Cross-tenant business access → 404; no-auth → 401 — VERIFIED live (re-probed this audit).
- **Fixed this audit:** `DELETE /users/:id` was unscoped (any TENANT_ADMIN could delete any tenant's user) → now tenant-scoped (cross-tenant → 404).
- **Fixed this audit:** no self-service data-erasure path existed → added `DELETE /users/me` and `DELETE /tenants/me` (target the JWT principal only; `DELETE /users/me` verified live: account deleted, token dies).

### C. Runtime agent permission enforcement + approvals (B5) — **VERIFIED**
- `ToolPolicyService` gates every `ToolExecutor.execute` call, deny-by-default: bound agent → tenant/business ownership → active → granted-tool allowlist → risk-class vs `Agent.permissionLevel` → **customer express consent (B8/B10)** → external-write `ActionApproval` requirement; external writes **consume** the approval (APPROVED→EXECUTED, FIFO, no re-use). Locked by `test/tool-policy-enforcement.spec.ts` (13 tests incl. consent + no-bypass cases).
- **B5 CLOSED this phase:** `apps/api/src/approvals/` implements the full lifecycle (PENDING → APPROVED|REJECTED → EXECUTED → VERIFIED) with tenant ownership (cross-tenant → 404), admin actor check, 72h TTL expiry, idempotent create, and a persisted transition history (+ `ActionLog` on VERIFIED). `test/approval-lifecycle.spec.ts` (6 tests) + live lifecycle probe all pass.

### D. Google OAuth / GBP policy compliance (B10) — **GATE ENFORCED; per-client architecture documented**
- **B10 CLOSED this phase as an enforced gate:** `assertGbpConnectCompliance` in `google-oauth.service.ts` returns **403 for paid tenants** on shared-project GBP connect unless `GOOGLE_GBP_SHARED_PROJECT_OPT_IN=true` (operator-accepted disclosed interim). Enforced at both `beginConnect` and `handleCallback`. Live: GROWTH → 403 `GBP_CONNECT_BLOCKED`; FREE_TRIAL → 201 consent URL. `test/google-compliance-gate.spec.ts` (5 tests).
- Automated GBP writes now **additionally** require the customer's recorded express consent (B8) — Google policy on automated actions.
- See `INTEGRATION_COMPLIANCE_REPORT.md` for the compliant end-state (per-client project/OAuth, 48h disclosure, 7-day disassociation). B1/B2/B3 remain GATED (no authorized credentials); cached GBP token lapsed 2026-11-17.

### E. DataForSEO / ranking — **GATED**
- Adapter built + honesty-locked (`test/dfseo-local-honesty.spec.ts`); live DfS account → 401 Not Authorized / 404 modules (B1). `getProviderStatus()` reports honestly. Browser-scraper path off by default (compliance). No licensed source → ranks stay `observed=0`. **Not ready for paid rank promises.**

### F. CRM / WhatsApp / email / notifications — **IMPLEMENTED (mock) / GATED (live)**
- Provider seam + labeled mock persists real tenant-scoped rows; `test/crm-notification-mock.spec.ts` locks it. No real provider configured (`isConfigured()=false`) — results honestly labeled mock (B4). No SMTP send path exercised live.

### G. Subscription billing / payments (B7) — **IMPLEMENTED + LIVE-VERIFIED (real-money capture GATED)**
- **Fixed earlier:** `POST /billing/subscription` P2002 500 → upsert (live: ACTIVE; cancel CANCELLED).
- **B7 CLOSED this phase:** in-product checkout (`apps/web` BillingPanel: order → Razorpay.js → server-side verify → invoices), webhook now `@Public()` + signature-authenticated (was 401-blocking all provider calls), `rawBody` middleware fixed (was 500 "stream encoding"), event handlers for `payment.captured` (activate + invoice), `payment.failed` (PAST_DUE → agent work pauses), `refund.processed` (invoice row), `GET /billing/invoices`, and a daily renewal/expiry sweep (`BillingRenewalScheduler`). Live: real order `order_U1MbNBox6Tnz72`; invalid signature → `valid:false` and webhook → 200 `invalid`.
- **GATED (honest):** no live captured payment/refund exercised (test keys only; no real-money purchase per constraints). Stripe remains a demo stub — Razorpay is the pilot gateway.

### H. Individual + agency multi-tenant workflows — **VERIFIED (isolation) / PARTIAL (agency)**
- Agency creating multiple isolated client businesses works; cross-tenant 404 verified live; plan business-limit now enforced (GROWTH: 4th business → 400 "Upgrade your plan").
- No agency-specific roles (client switching, per-client seats, agency-level billing/invoicing) — **MISSING** (not required for closed pilot if agency = one tenant with N businesses, which the limit now respects).

### I. AI usage / cost / quotas (B6) — **IMPLEMENTED + UNIT-LOCKED (live rows blocked by U3)**
- B6 CLOSED this phase: `UsageService` records `UsageRecord` rows (AI tokens + estimated cost, rank checks, messaging) and enforces plan quotas (`maxAgents`, `maxTasksPerDay`, `maxApiCallsPerDay`) + a hard daily AI-spend cap — gate-before-action in the task processor, meter-after. `test/usage-metering.spec.ts` (7 tests) + `test/business-limit.spec.ts` lock it; the agent/business limit 400s were observed live.
- **Live row evidence not yet obtainable (U3):** every agent task in this environment fails at the LLM call (`401 invalid API key` — the configured DeepSeek key ending `…d4e6` is rejected), so `tokensUsed=0` and metering correctly writes nothing. Unit-locked; live rows appear the moment valid LLM credentials are in `.env`.

### J. Privacy / consent / retention / deletion / legal (B8) — **CLOSED**
- B8 CLOSED this phase: consent API (`/consent` + `/consent/history`, Event-trail audit so we can prove *when* consent was given) captured at onboarding (required ToS/Privacy/Pilot checkboxes + optional express automated-actions consent, which the tool policy now enforces as `CONSENT_REQUIRED` for GBP writes); opt-out UI in Settings; legal pages `/terms`, `/privacy-policy` (retention + deletion schedule + third-party disclosures), `/pilot-agreement`, `/legal/integrations`. Self-service erasure live-verified (`DELETE /users/me` — account gone, token dead; `DELETE /tenants/me`).
- **Documented residual:** integration credentials (incl. Google refresh tokens) unencrypted at rest (mitigated by DB storage encryption + masked read boundaries) — see SECURITY_RELEASE_AUDIT S9.

### K. Monitoring / backups / DR / incident (B9) — **BACKUPS CLOSED; monitoring GATED**
- B9 CLOSED this phase: `BackupScheduler` (15-min pg_dump → gzip, chmod 600, 7-day retention) + `scripts/backup-db.sh` / `restore-db.sh`; **fresh drill executed** — scheduler dump at 01:15 + restore into a scratch DB with full row-count parity (tenants 133/133, businesses 83/83, users 131/131, subscriptions 71/71), drill DB dropped. Documented RPO 15 min / RTO ~30 min; Redis is memory-only here (recovery = restart + task re-derivation from Postgres). See BACKUP_DRILL.md.
- Sentry now initializes when `SENTRY_DSN` is set; no off-host backup storage, OTel, or alert channel yet (U5). Health: `/health` (DB) + `/health/dependencies` (Redis/queue) — VERIFIED both states.

### L. Onboarding / UX / support / mobile — **MUCH IMPROVED this phase**
- Onboarding → dashboard golden path verified in browser (no CORS failures, no uncaught JS); onboarding now carries the required consent checkboxes.
- **Added this phase:** in-product payment/plan UI (Settings → Billing & Plan: subscription status, plan checkout, invoices, consent/opt-out card). No support channel or mobile-viewport verification yet — deferred for pilot (support-managed onboarding).

## Fixes/closures this phase (all re-verified: tsc 0, jest 14/88, live probes)
- **B5** `approvals/` module — full ActionApproval lifecycle + policy consume + 6 tests.
- **B6** `usage/` module — metering + quota/spend enforcement wired into task processor, agent creation, rank checks, messaging + 10 tests.
- **B7** `billing.controller` (`@Public()` webhook, captured/failed/refund handlers, invoices), `billing.service` (onPaymentCaptured/onPaymentFailed/recordInvoice/getInvoices), `billing-renewal.scheduler.ts` (expiry sweep), `billing-panel.tsx` (checkout + consent UI), `raw-body.middleware` fix.
- **B8** `consent/` module — Event-trail consent state + onboarding capture + web legal pages + opt-out UI; consent enforced in tool policy.
- **B9** `backup-scheduler.ts` + `scripts/backup-db.sh`/`restore-db.sh` + executed restore drill.
- **B10** Google compliance gate in `google-oauth.service.ts` (paid tenants 403 on shared-project proxy).
- **Config:** `.env` duplicate `DATAFORSEO_LOGIN/PASSWORD` removed (they shadowed the real credentials).
- Carried from prior audit: subscription upsert, cross-tenant user deletion closed, self-erasure, AUTH_SECRET fail-fast, global throttler.

## Classification summary
- **VERIFIED:** auth/tenant isolation, agent permission gate **with approvals (B5)**, consent enforcement (B8), quota/limit enforcement (B6), plan business-limit, subscription create/cancel, B10 paid-tenant gate, B9 backup+restore drill, billing webhook/verify (B7, test keys).
- **IMPLEMENTED (unit-locked, live evidence blocked by external creds):** AI-execution metering rows (U3 — invalid LLM key), live Razorpay capture/refund (U2).
- **GATED:** B1 (rank source), B2 (GBP OAuth client), B3 (GBP reviews/posts), B4 (CRM/notification provider), off-host backup storage + alerts (U5), Docker image build (U4).
- **FAILED (external):** configured LLM keys rejected 401 → agent work fails until valid keys (U3).

**Overall: see `FINAL_GO_NO_GO_REPORT.md`.**
