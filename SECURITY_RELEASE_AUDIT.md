# Security Release Audit — WalkIn Engine (Paid Launch)

Scope: authentication, authorization, tenant isolation, runtime agent permission
enforcement, credential handling, secret redaction, audit logging, rate limiting,
abuse protection, recovery. Findings carry severity + evidence (file:line,
test name, or live command output).

## Pilot-closure additions (re-verified: tsc EXIT 0, jest **14 suites / 88 tests**, live probes)

| # | Severity | Item | State | Evidence |
|---|---|---|---|---|
| C1 | **CRITICAL→FIXED** | Agent external writes had **no approval path** (policy denied everything, no way to authorize) | Closed (B5) | `apps/api/src/approvals/` full lifecycle PENDING→APPROVED/REJECTED→EXECUTED→VERIFIED; cross-tenant rows → 404; 72h TTL expiry; idempotent create; execution **consumes** the approval (FIFO, no re-use) in `tool-executor.service.ts`; `test/approval-lifecycle.spec.ts` (6) + live probe: approve/execute/re-execute-403/verify all observed |
| C2 | **HIGH→FIXED** | AI task/API-call quotas + spend cap **unenforced** (S7 below is now closed) | Closed (B6) | `usage/usage.service.ts` gates `task.processor` (quota + `$` cap **before** execution), `agents.service` (`maxAgents`), `rank-check.service` (`maxApiCallsPerDay` + metering), `tool-executor` (messaging metering); `test/usage-metering.spec.ts` (7) + live: agent-limit 400 observed; **live `AI_EXECUTION` rows blocked by U3 (invalid LLM key → 0 tokens, metering correctly silent)** |
| C3 | **CRITICAL→FIXED** | Razorpay **webhook was behind `JwtAuthGuard`** → external provider calls 401; `payment.failed`/renewal/invoice/refund unhandled | Closed (B7) | webhook now `@Public()` + HMAC-authenticated (live bad-sig → 200 `{"status":"invalid"}`, was 401/500 before); event handlers for captured/failed/refund; `GET /billing/invoices`; daily expiry sweep `billing-renewal.scheduler.ts` (EXPIRED after period end, CANCELLED at 30d) |
| C4 | **HIGH→FIXED** | No **express consent** for automated GBP actions (Google third-party policy) + no legal surface | Closed (B8/B10) | consent Event-trail API + onboarding capture; `tool-policy.service.ts` now denies external writes without recorded `automatedActionsConsent` (`CONSENT_REQUIRED`, 2 new tests in `tool-policy-enforcement.spec.ts`); web `/terms`, `/privacy-policy`, `/pilot-agreement`, `/legal/integrations`; Settings consent opt-out card |
| C5 | **HIGH→GATE** | Shared Google project proxying all paid end-clients' GBP access (policy violation) | Closed as enforced gate (B10) | `assertGbpConnectCompliance` in `google-oauth.service.ts`: paid plans → **403 `GBP_CONNECT_BLOCKED`** at both `beginConnect` and `handleCallback` unless `GOOGLE_GBP_SHARED_PROJECT_OPT_IN=true`; free/trial = disclosed interim. Live: GROWTH 403 / FREE_TRIAL 201. `test/google-compliance-gate.spec.ts` (5) |
| C6 | **MEDIUM→FIXED** | No automated DB backup/restore | Closed (B9) | 15-min `BackupScheduler` (pg_dump→gzip, 600 perms, 7d retention) + shell scripts; **restore drill executed this phase** with full row-count parity (see BACKUP_DRILL.md) |
| C7 | **MEDIUM→FIXED** | `.env` **duplicate `DATAFORSEO_LOGIN/PASSWORD`** keys — later empty pair shadowed the real credentials (dotenv last-wins) → provider silently disabled | Fixed | duplicates removed with a comment; probe now runs with the real login (B1 still GATED on module entitlement — honest 404, not fabricated) |

## Fixed this audit (prior phase, re-verified under the new 14/88 baseline)

| # | Severity | Defect | Fix | Evidence |
|---|---|---|---|---|
| S1 | **CRITICAL** | `DELETE /users/:id` had **no tenant scoping**: any `TENANT_ADMIN` could delete a user from another tenant (data destruction across tenants). | `apps/api/src/users/users.controller.ts:87-92` now passes the caller's tenant (SUPER_ADMIN stays global); `UsersService.deleteUser(id, callerTenantId)` returns 404 cross-tenant. | Live: outsider token → foreign business 404 (re-probed); service-level guard in code |
| S2 | **HIGH** | No self-service data erasure (privacy right-to-delete) — only SUPER_ADMIN `DELETE /tenants/:id`. | Added `DELETE /users/me` and `DELETE /tenants/me` (JWT principal only, declared before parametric routes to avoid route-shadowing). | Live: `DELETE /users/me` → 200, subsequent authenticated call → 404 (token dead) |
| S3 | **HIGH** | Plan entitlements stored but never enforced — unbounded capability per tenant (commercial + abuse risk). | `maxBusinesses` now enforced in `BusinessesService.createBusiness` (deny when limit present; unlimited fallback for legacy). `test/business-limit.spec.ts` (3 tests). | Live GROWTH tenant: 4th & 5th business → `400 "Business limit reached for your plan (3)"`. Remaining limits (`maxAgents`, `maxTasksPerDay`, `maxApiCallsPerDay`) **still unenforced — see S7** |
| S4 | **HIGH** | Razorpay webhook in production: demo-mode signature check auto-passed (`verifyWebhookSignature` → `valid:true` with no keys) → an attacker could POST a signed-lookalike webhook and activate a paid subscription for free. | `razorpay.service.ts` — in `NODE_ENV=production` without keys, webhook signature check now returns `valid:false`. Webhook handler no longer creates subscriptions for unresolvable tenants (`'unknown'`/missing `notes.tenantId` → logged + skipped). | Code-verified; dev `.env` has test keys so the real signature path is active in dev |
| S5 | **HIGH** | No rate limiting: `@nestjs/throttler` was installed but never registered → all routes unthrottled (credential stuffing, AI-cost amplification). | `ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }])` + global `APP_GUARD` in `app.module.ts`. | Live: 65 rapid `/health` → 60×200 then **5×429** with `Retry-After`; per-IP default tracker |
| S6 | **HIGH** | Production boot would silently run on the hardcoded fallback JWT secret (`auth.module.ts` `AUTH_SECRET || 'walkin-engine-secret-key…'`) — anyone who knows the source can forge tokens. | `main.ts` now exits(1) in production when `AUTH_SECRET` is unset. | Code-verified (dev `.env` has AUTH_SECRET set; prod fail-fast added) |

## Verified (pre-existing, re-confirmed this audit)

| Area | Evidence | Status |
|---|---|---|
| Tenant isolation | `test/tenant-isolation.spec.ts` (foreign-tenant header neutralized by both guards) + live cross-tenant probe → 404 | VERIFIED |
| Agent tool policy (deny-by-default) | `test/tool-policy-enforcement.spec.ts` (11 tests: no-agent, inactive, un-granted, level escalation, external-write approval, cross-tenant snapshot, unknown tool) | VERIFIED |
| Integration secret masking at read boundaries | `test/integration-secret-masking.spec.ts` + live probes (`<redacted>` on every read/POST/PUT edge; markers survive) | VERIFIED |
| No secrets in API logs | `grep eyJ… api-audit.log` → 0 hits; GBP refresh never logged | VERIFIED |
| Passwords | bcrypt cost 12 at register/login | VERIFIED |
| Refresh tokens | stateless JWTs (30d) — revocation = blacklist, **not implemented** (see S8) | IMPLEMENTED (gap noted) |
| Redis/queue separation of concerns | `GET /health/dependencies` reports `taskProcessingHealthy` accurately in up **and** down states | VERIFIED |

## Open findings (not fixed — flagged)

- **S7 — CLOSED (see C2 above)**: quotas + hard daily spend cap enforced pre-execution in `task.processor`; metering writes `AI_EXECUTION` rows. **Live row evidence now exists** — U3 is resolved (OpenAI gpt-4o HTTP 200), the 27-agent P2 run recorded real tokens (696–2,666 each, ~42,358 total), and P0.2 made costing input/output-aware with a global `USAGE_GLOBAL_SPEND_PER_DAY` cap. (The earlier "awaits valid LLM keys — U3" note is superseded.)
- **S8 MEDIUM — no refresh-token revocation / no logout invalidation**: `POST /auth/logout` is a no-op; a leaked 30-day refresh token grants account access until expiry.
- **S9 MEDIUM — RESOLVED this phase (P0.3)**: `Integration.credentials` (incl. Google refresh tokens) + `OAuthCredential` were plaintext JSON. Now field-level **AES-256-GCM authenticated encryption** at rest:
  `common/crypto/credential-cipher.service.ts` (key from `CREDENTIAL_ENCRYPTION_KEY`,
  derived via scrypt/base64; envelope `ENC:v1:<ver|iv|tag|ct>`; tamper detection on
  decrypt; idempotent + legacy-safe so un-migrated plaintext rows keep working).
  Wired at every Google credential write (onboarding `connectGbp`, OAuth callback,
  credential upsert) and read/refresh boundary (tool executor, GBP live/report/
  reviews/location services) — decrypted in place, re-encrypted on token rotation.
  **Production refuses to boot without the key** (no silent plaintext fallback);
  dev runs in loud passthrough. `scripts/migrate-credentials.ts` (idempotent,
  lossless, `--apply --verify`) encrypted existing rows; read-back verified by
  round-trip decrypt. `CREDENTIAL_ENCRYPTION_KEY` documented in `.env.example`.
  Secret masking on API read boundaries (`maskIntegrationSecrets`) unchanged —
  both layers now protect tokens: encrypted at rest, redacted in flight.
- **S10 LOW — `SentryExceptionFilter` is dead code** (never registered as a global filter); Sentry now initializes (this audit) but only uncaught-exception capture works.
- **S11 LOW — `webhooks` queue has no producer** (dead queue; if ever wired, its free-form `url` fetch would be an SSRF vector).
- **S12 LOW — swagger docs live in prod** (`/api/docs`); consider disabling outside dev/staging.
- **Not checked**: pen-test of auth flow under real OAuth, WAF/edge throttling, secrets rotation runbook.

## Recovery
- Rollback: previous `dist/` + `docker-compose` recreate (staging isolated); DB migrations are forward-only (additive) this audit — no destructive migration introduced.
- No production data was modified; all fixes are code + tests + dev-DB test rows.
