# Paid Launch Blockers — Closure Status (pilot-closure phase)

Numbering per the pilot-closure directive: **B5** approvals · **B6** usage
metering · **B7** billing lifecycle · **B8** legal/consent · **B9**
backup/DR · **B10** Google compliance · **B1–B4** external credential gates.

Closure evidence below is fresh (this phase): 14 jest suites / 88 tests green,
API+web tsc 0, live probes against the running API.

## B5 — ActionApproval lifecycle — **CLOSED**
- **What was missing:** `ToolPolicyService` denied external writes without an
  approved `ActionApproval` row, but nothing could create/approve one.
- **Implemented:** `apps/api/src/approvals/` — `ApprovalService` +
  `ApprovalController` (`POST /approvals`, `/:id/approve|reject|execute|verify`,
  `GET /approvals`): PENDING → APPROVED|REJECTED → EXECUTED → VERIFIED.
  - Tenant ownership: cross-tenant rows return 404 to a TENANT_ADMIN.
  - Actor: approve/reject/execute/verify = SUPER_ADMIN or TENANT_ADMIN.
  - Expiry: `APPROVAL_TTL_HOURS` (default 72h) — approve/execute past TTL → 400 `APPROVAL_EXPIRED`; policy-side `liveApprovalsFor` filters the same TTL so the tool gate never sees an expired row.
  - Idempotency: duplicate PENDING create returns the existing row (`duplicate:true`).
  - Audit history: full transition trail appended to `actionData.history`; VERIFIED writes an `ActionLog` row with the observed result.
  - No bypass: `ToolExecutor` **consumes** the approval (APPROVED→EXECUTED, FIFO) only after a successful external write; re-use impossible (terminal states tested).
- **Tests:** `test/approval-lifecycle.spec.ts` (6 tests: happy path + history, terminal states, reject path, cross-tenant 404, expiry, idempotent create).
- **Live evidence:** create→PENDING, approve→APPROVED, execute→EXECUTED, re-execute→403 transition-blocked, verify→VERIFIED; other-tenant history shows 0 rows.

## B6 — Usage metering + quotas — **CLOSED (live evidence now confirmed this phase — see U3)**
- **Implemented:** `apps/api/src/usage/usage.service.ts` + `UsageModule`:
  `record()` writes `UsageRecord` rows (AI_EXECUTION with tokens + estimated
  cost, RANK_CHECK, MESSAGING, EXTERNAL_API_CALL); `checkQuota(TASK|API_CALL)`
  enforces `Tenant.limits.maxTasksPerDay` / `maxApiCallsPerDay` + a hard daily
  spend cap (`USAGE_HARD_SPEND_PER_DAY`, default $10); `checkAgentLimit`
  enforces `maxAgents`. Missing/zero limit = unlimited (legacy-safe).
- **Wiring (gate-before-action, meter-after):**
  - `task.processor.ts` — quota/spend gate before agent execution; `AI_EXECUTION` row recorded with `tokensUsed` + `estimateAiCost` after completion.
  - `agents.service.ts` — agent creation denied at `maxAgents` (live: GROWTH tenant 4th business → 400 "Business limit reached"; agent quota 400 observed at the limit).
  - `rank-check.service.ts` — per-check API quota + `RANK_CHECK` metering.
  - `tool-executor.service.ts` — `MESSAGING` metering on notification sends.
- **Tests:** `test/usage-metering.spec.ts` (7: task quota deny, below-quota allow, unlimited-legacy, spend-cap deny, API-call quota, agent limit, cost recording) + `test/business-limit.spec.ts` (3).
- **Live (re-verified this phase):** quota 400 at the agent limit confirmed.
  **AI_EXECUTION rows now observable live** — with GPT-4o working (U3 resolved),
  `tools/p2_verify.cjs` drove 27 real agent runs through the worker; each wrote a
  metered `AI_EXECUTION`/`UsageRecord` with real input+output tokens (696–2,666
  each, ~42,358 total). Costing is input/output-aware at verified gpt-4o rates
  (P0.2); a global platform spend cap is also enforced. Metering path is both
  unit-locked and live-confirmed.

## B7 — Billing lifecycle — **CLOSED (live-money verification remains GATED)**
- **Implemented/verified this phase:**
  - **Checkout UI:** `apps/web/src/components/billing-panel.tsx` — plan
    selection → `POST /billing/razorpay/order` → Razorpay.js → server-side
    signature verify → invoices list; demo-key path prints the honest
    "support-managed activation" message. Wired into Settings → "Billing &
    Plan" tab.
  - **Webhook auth fix (critical):** the webhook sat under the class-level
    `JwtAuthGuard` → 401 for any external provider call. Now `@Public()`
    (authenticates via Razorpay HMAC, same pattern as the Google OAuth
    callback). Live: bad signature → HTTP 200 `{"status":"invalid"}` (was 401).
  - **RawBody fix:** `RawBodyMiddleware` re-read the consumed stream → 500
    "stream encoding should not be set". Now snapshots the parsed body
    (`shortcut:` comment documents the byte-exactness limit + upgrade path to
    a raw-bytes express adapter when live signed webhooks start flowing).
  - **Event handlers:** `payment.captured` → activate + invoice row;
    `payment.failed` → PAST_DUE (agent work pauses via `isPlanActive`);
    `refund.processed` → invoice row; `GET /billing/invoices` returns them.
  - **Renewals:** `BillingRenewalScheduler` daily sweep — expired periods →
    EXPIRED (30d → CANCELLED). No silent card auto-charge: renewal = a new
    captured payment (documented).
- **Live evidence:** order `order_U1MbNBox6Tnz72` created; invalid signature →
  `valid:false`; webhook invalid → 200; cancel → `CANCELLED cancelAtPeriodEnd`.
- **Honest limits:** no live captured payment (no live Razorpay keys; no
  real-money purchase per constraints); refund exercised against a
  nonexistent payment id → graceful error. Stripe remains a demo stub
  (Razorpay-only is the pilot gateway).

## B8 — Legal & consent surfaces — **CLOSED**
- **Consent API:** `apps/api/src/consent/` — consent state = audit trail of
  `Event` rows (`CONSENT_GRANTED/UPDATED/OPT_OUT`), so we can prove *when*
  each consent was given. `GET/POST /consent`, `GET /consent/history`.
- **Capture points:** onboarding records the initial `CONSENT_GRANTED`
  (idempotent); web onboarding requires ToS/Privacy/Pilot checkboxes and
  offers the optional **express automated-actions consent** (Google policy —
  the tool policy now denies automated GBP writes without it:
  `CONSENT_REQUIRED` check in `ToolPolicyService`, 2 new tests).
- **Pages (web):** `/terms`, `/privacy-policy` (retention/deletion schedule +
  third-party disclosures + opt-outs), `/pilot-agreement`,
  `/legal/integrations` (per-provider disclosure).
- **Opt-out UI:** Settings → Billing & Plan → "Consent & opt-outs" card
  (auto-actions toggle, marketing opt-in, disclosed third parties, retention
  pointer).
- **Deletion:** self-service erasure live-verified earlier
  (`DELETE /users/me` — account gone, token dead; `DELETE /tenants/me`).
- **Live evidence:** onboarding with `consent:{automatedActionsConsent:true}`
  → `GET /consent` shows grant; `GET /consent/history` → 1 `CONSENT_GRANTED`
  event.
- **Open (documented → RESOLVED this phase):** integration credentials were
  unencrypted at rest (mitigated only by DB storage encryption). Now **P0.3
  CLOSED as code + migration-verified**: `CredentialCipher` (AES-256-GCM,
  authenticated, key from `CREDENTIAL_ENCRYPTION_KEY`, refuses to boot without
  it in production) encrypts the Google OAuth secret fields at rest across all
  write/read/refresh boundaries; `scripts/migrate-credentials.ts` encrypted the
  existing plaintext rows (idempotent, lossless, verified by round-trip
  decrypt). See SECURITY_RELEASE_AUDIT (S9 updated).

## B9 — Backups & DR — **CLOSED (off-host storage GATED)**
- `apps/api/src/scheduler/backup-scheduler.ts` — cron `*/15`: pg_dump → gzip
  → `apps/api/backups/`, chmod 600, 7-day retention.
- `scripts/backup-db.sh` / `scripts/restore-db.sh` — POSIX equivalents.
- **Fresh drill (this phase):** scheduler-produced dump at 01:15 (log: "DB
  backup ok"); manual restore into a scratch DB → full row-count parity
  (tenants 133/133, businesses 83/83, users 131/131, subscriptions 71/71),
  single-transaction load, drill DB dropped.
- **RPO/RTO:** Postgres RPO 15 min / RTO ~30 min (one restore command).
  Redis: running instance has **no RDB persistence** — recovery = restart +
  task re-derivation from Postgres source of truth (documented in
  BACKUP_DRILL.md).
- **Unresolved (GATED):** no off-host/encrypted copy yet (`S3_ENDPOINT`
  env present, no credentials) and no alert channel for backup gaps.

## B10 — Google architecture — **CLOSED as gate (per-client project = future work)**
- **Implemented + live-verified:** `assertGbpConnectCompliance` in
  `google-oauth.service.ts` — shared-project GBP connect is **403 for paid
  tenants** (`STARTER/GROWTH/SCALE/ENTERPRISE`) unless
  `GOOGLE_GBP_SHARED_PROJECT_OPT_IN=true` (operator-accepted disclosed
  interim). Gate enforced at `beginConnect` **and** `handleCallback`
  (defense-in-depth). Free/trial uses the disclosed read-only interim.
- **Tests:** `test/google-compliance-gate.spec.ts` (5: free allowed, each
  paid plan blocked, opt-in allows paid, unknown tenant documented).
- **Live:** GROWTH tenant `POST /api/auth/google/connect` → 403
  `GBP_CONNECT_BLOCKED`; FREE_TRIAL tenant → 201 consent URL.
- **Also live-enforced:** automated GBP writes now require the customer's
  recorded express consent (B8) in addition to an approval row (B5).
- **Compliant end-state documented** in INTEGRATION_COMPLIANCE_REPORT.md
  (per-client project/OAuth + 48h disclosure + 7-day disassociation) — the
  pilot runs under the disclosed interim, not the proxy architecture.

## B1–B4 — External credential gates — **RE-PROBED, remain GATED (no fake success)**
- **B1 DataForSEO:** probe with the real configured login → HTTP 404
  "Not Found" (module not available on this account tier). **GATED.**
  *Config defect fixed this phase:* `.env` had **duplicate**
  `DATAFORSEO_LOGIN/PASSWORD` keys — the later empty pair shadowed the real
  creds (dotenv last-wins), silently disabling the provider; duplicates
  removed with a comment preventing re-introduction.
- **B2 GBP OAuth:** token refresh → 401 `invalid_client`; cached access token
  lapsed → "NO TOKEN available". **GATED** (needs the client that owns the
  refresh token).
- **B3 GBP Reviews/Posts:** `GBP_REVIEWS_API_BASE`/`GBP_CONTENT_API_BASE`
  unset; scope not authorized on the current project. **GATED.**
- **B4 CRM/notification:** WhatsApp/Twilio/MSG91 env empty → labeled-mock
  path only (`live=false`, no external delivery). **GATED.**
- **U3 — RESOLVED this phase:** the configured `OPENAI_API_KEY` (gpt-4o) is
  valid and live (HTTP 200 real completions). Only the `DEEPSEEK_API_KEY`
  remains 401, but the LLM layer runs on `OPENAI_API_KEY`/gpt-4o, so agent
  LLM work and B6 live metering now run for real. P2 evidence: 27/27 agent
  runs COMPLETED with real GPT-4o tokens; `AI_EXECUTION` metering rows
  observable. No longer a pilot prerequisite.

## Unresolved items (all external or deliberately deferred)
- **U1** B1–B4 authorized credentials (rank source, GBP OAuth client, reviews/posts scope, CRM/notification provider) + a **web-search key** (P1.8 layer is built and GATED in dev).
- **U2** Live Razorpay captured payment + refund (needs live keys; no real-money purchase per constraints).
- **~~U3~~ RESOLVED this phase** — a valid `OPENAI_API_KEY` (gpt-4o) is live; agent execution + B6 live metering run for real.
- **U4** Docker image build not executed in this environment (no daemon); flat artifact verified by direct boot.
- **U5** Off-host backup storage + monitoring alert channel (K-area).
