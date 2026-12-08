# TEST_RESULTS.md — WalkIn Engine test evidence

## How to run

```bash
cd "E:/N GBP/apps/api"
node ../../node_modules/jest/bin/jest.js --config jest.config.js
```

Config: `apps/api/jest.config.js` (ts-jest preset, `testMatch: <rootDir>/test/**/*.spec.ts`).
No `@nestjs/testing` in the tree, so specs instantiate services directly with hand-built mocks — enough to exercise the real code paths without DI.

## Latest run (2026-11-17)

```
Test Suites: 10 passed, 10 total
Tests:       66 passed, 66 total
Snapshots:   0 total
```

| Suite | File | Covers |
|---|---|---|
| OrchestratorService.dispatch | `test/orchestrator.spec.ts` | chief-can't-self-delegate; 5-code cap; unknown-code reject; depth-1 gate; per-run budget; plan gate; happy path (depth=1 + parent link on every worker); inactive agents skipped, not failed |
| AutopilotService.isPlanActive | `test/plan-gate.spec.ts` | no-sub + TRIAL/ACTIVE; no-sub + SUSPENDED/NULL; ACTIVE w/ future vs past period end; unlimited (no end); CANCELLED immediate vs at-period-end |
| LocalRankService | `test/local-rank-honesty.spec.ts` | **OBSERVED persists a real 1-based position + change**; **NOT_FOUND persists position=null (never fabricated)**; **API_ERROR persists position=null + keyword ERROR**; missing business throws w/ no snapshot; `checkAllTracked` bounded counts + independent per-keyword errors |
| DataForSeoLocalProvider | `test/dfseo-local-honesty.spec.ts` | licensed geo-grid provider: unconfigured throws; **observed match returns the provider's real 1-based position (sponsored slots skipped)**; **absent target → NOT_FOUND position=null**; HTTP 401/404 and non-2xx item status → precise Not Authorized/Not Found errors (so geo-grid cells mark ERROR, never a fabricated position) |
| OnboardingService.onboardTenant | `test/onboarding-idempotency.spec.ts` | fresh run creates each row exactly once (27 agents = real AGENT_DEFINITIONS count); re-run does NOT duplicate business/agents/subscription; plan change updates limits once; existing user w/o tenant is a hard conflict |
| Tenant isolation | `test/tenant-isolation.spec.ts` | missing token rejected; **foreign-tenant header value neutralized by both guards, caller stays scoped to their own tenant**; well-formed own-tenant context untouched |
| GbpReviewsPostsService honesty | `test/gbp-reviews-posts-honesty.spec.ts` | **#6 mocked, no live Google** — `listReviews`: no GBP → connected:false "Not Connected" + zero fetch; no token → TOKEN_UNAVAILABLE + zero fetch; 200 → maps reviews + computes averageRating (null when no stars, never fabricated) + one fetch; 403 → PERMISSION_DENIED "Permission Required"; 404/410 → ENDPOINT_UNAVAILABLE "API Access Required"; expired token + client creds → refreshes, persists rotated token, then lists (2 fetch); expired + refresh-fails → falls back to stored token, still surfaces the real 403. `publishReviewReply`/`publishPost`: **APPROVAL_REQUIRED with zero Google call** when not approved; approved + 200 → PUBLISHED, marks the row, one Google call |
| CRM / Notification labeled mock | `test/crm-notification-mock.spec.ts` | **#7, no external provider** — providers self-label as mocks (`isConfigured()=false`, name contains "mock"); `MockCrmProvider` persists a **real tenant-scoped `CrmLead`** row when a business is present (`live=false`), refuses to invent a lead with no `businessId`; `MockNotificationProvider` reports a no-op (no row, `delivered=false`) when no recipient user is supplied, and persists an in-app `Notification` row only when a concrete `userId` exists — never a fabricated external delivery |
| Tool policy enforcement (P1 security) | `test/tool-policy-enforcement.spec.ts` | **Runtime agent permission enforcement, deny-by-default.** `ToolPolicyService.evaluate` (pure: snapshot in → decision out) + `buildSnapshot` (tenant-scoped agent load + granted tools + APPROVED non-executed `ActionApproval`s). Per call: bound agent (else NO_AGENT) → active → granted-tool allowlist (NOT_GRANTED) → tool risk-class ≤ `Agent.permissionLevel` (LEVEL_INSUFFICIENT, blocks escalation) → external-write tools need a live approved row (APPROVAL_REQUIRED). Unknown tool → denied. Cross-tenant: a foreign-tenant agent is loaded unscoped→null so every tool denies. Covers unauthorized writes, cross-tenant, approval bypass, permission escalation |
| Integration secret masking | `test/integration-secret-masking.spec.ts` | secret credential keys (`accessToken`/`refreshToken`/`apiKey`/`clientSecret`/…) are redacted at API read boundaries; non-secret markers the web UI keys on (`locationId`/`googleEmail`/`scope`/`accountId`) survive; JSON-string credential columns are parsed before masking; rows without credentials pass through untouched; nested business→integration arrays are masked |
| **#9 E2E customer journey** | `tools/e2e-journey.mjs` | Live dev-API journey (manual, not a jest spec): signup → plan → onboarding → GBP connect (fake creds) → agents/tasks → **authorized execution** (`POST /autopilot/gbp-cycle/:businessId`) → **verification** (`GET /autopilot/gbp-status`) → **reporting** (create+list). Honest completion matrix on a live run: **6 REAL rows** (user+tenant, business, local GBP row, 20 task rows, status read-back, report row) + **1 GATED** stage, **0 fabricated**. The cycle stage with fake Google creds honestly returns `location=NONE`, `profile=FAILED` (no live Google token), `health=INSUFFICIENT_DATA`, `ranks observed=0` — it **refuses to invent ranks/health/reviews**; that stage is GATED (credential-dependent B1/B2/B4), not counted as real completion |

## What these tests lock down (the honesty/security invariants)

- **Never fabricate a rank.** NOT_FOUND and API_ERROR both persist `position = null` to
  `ranking_snapshot` and flip the keyword's `lastSync_status`; only a genuinely observed
  position ever gets written. The local-rank provider stays off by default (compliance);
  these are mock-driven, so they prove the *service* never invents a number even when a
  provider hands it a not-found/error.
- **Tenant isolation is the invariant.** The JWT is the single source of truth. Both
  `JwtAuthGuard` and `TenantGuard` neutralize any `X-Tenant` / `X-Business` header that
  points at a different tenant.
- **Never auto-publish.** `GbpReviewsPostsService` gates every write to Google behind an
  explicit admin approval: an unapproved review reply or post returns
  `APPROVAL_REQUIRED` and makes **zero** Google calls (locked in the honesty suite). Only
  an approved `Review`/`Post` row can reach the reviews/content host, and the token is
  refreshed but never logged.
- **Never fabricate an external CRM/delivery.** The #7 labeled-mock providers
  (`MockCrmProvider`/`MockNotificationProvider`) report `isConfigured()=false` and
  `live=false`; they persist only real, tenant-scoped local rows (a `CrmLead` needs a
  `businessId`; a `Notification` needs a concrete `userId`) and honestly say no external
  delivery happened when the dependency is absent — never a simulated "sent".
- **No row duplication on re-onboarding**, and no silent second-tenant creation.

## Known caveat (not a failure)

- Jest reports `A worker process has failed to exit gracefully` after a green run. This is
  a benign open-handle warning from Nest's `Logger` (an active timer in the Nest runtime
  that isn't `.unref()`ed). It does not affect test results; all 66 pass. If it ever
  becomes a problem, add `--detectOpenHandles` and unref the offending timer.

## Live tool-choice probe (backlog #4)

This is a **live, credential-dependent** check, not a jest unit test — it drives the
*real* `LLMProviderService` (DeepSeek `deepseek-reasoner` channel) + the real
`dispatch_agent` schema through a recording executor, with no DB row written and no
worker enqueued.

```
cd "E:/N GBP/tools"
node ../node_modules/tsx/dist/cli.mjs llm_toolchoice_probe.ts
```

Result (2026-11-17): `OBSERVED` — WALKIN_AI chose `dispatch_agent` (2 calls) and
authored a real workstream brief. Exit codes: 0 observed / 3 not-observed / 1 LLM error /
2 schema build fail.

Two things the probe surfaced:
- A real defect in the tool schema — its example read `agentCodes: e.g. ["REVIEW_MANAGER"]`,
  which is **not** a valid code (the orchestrator's unknown-code guard rejects it). Fixed
  the example in `tool-registry.service.ts` to `["REVIEW_MANAGEMENT", "LOCAL_SEO"]`; the
  re-run now emits a code that passes the guard (`codes valid: true`).
- `FORCE_OPENAI=1` falls through to the OpenAI channel, which 404s on
  `deepseek-reasoner` (the model is hardcoded for reasoning agents). DeepSeek is the live
  channel for WALKIN_AI; the OpenAI knob is documented fallback only, not a working
  substitute for reasoning agents.

## Coverage limits (honest)

- These are **unit-level** tests of service logic with mocked Prisma/provider. They do
  **not** exercise the live LLM tool-choice path (backlog #4), the BullMQ queue end-to-end,
  or real GBP/DataForSEO credentials (credential-dependent, marked as such elsewhere).
  They do not prove the customer journey is live — that still requires credentials + a
  staging run. See `EXECUTION_BACKLOG.md` and `BLOCKERS.md`.
