# WalkIn Engine — Current Status Audit (READ-ONLY)

**Date:** 2026-12-08 · **Auditor:** Claude Code (Principal SaaS Architect / Backend / GBP-SEO / QA / Security)
**Scope:** complete read-only audit of `E:/N GBP` (NestJS API + Next.js 14 web + Prisma + BullMQ). No application code was modified. Every load-bearing claim below was verified against source; claims taken from root-level self-attestation docs were re-checked (several are stale — see §2.0).
**Companion docs:** `GBP_READINESS_MATRIX.md` · `AI_AGENT_INVENTORY_31.md` · `PRODUCTION_READINESS_REPORT.md` · `OPTIMIZATION_BACKLOG.md`

---

## 0. Executive Summary (brutally honest)

- **The platform is further along than its own docs claim.** A real, approval-gated GBP v4 **write path exists**: review replies (POST to Google's `reviewReplyUrl`), LocalPost publishing (`STANDARD|OFFER|EVENT|UPDATE|PRODUCT`), and profile-field patches (website / primaryPhone / description) — all with honest machine-status contracts (`APPROVAL_REQUIRED`, `PERMISSION_DENIED`, `ENDPOINT_UNAVAILABLE`…), roles gating, consent gating, and a documented Google-side read-back for posts (`listPosts`).
- **Security foundations are real:** OAuth credentials are encrypted at rest with AES-256-GCM (`common/crypto/credential-cipher.service.ts`), production **refuses to boot** without `CREDENTIAL_ENCRYPTION_KEY`; global guard order in `main.ts` is correctly Jwt → Tenant → Roles; a Google 429/403 compliance gate is tested.
- **Rank tracking is real, not mock:** a Playwright-driven Google Maps provider (`seo/rank/google-maps-browser.provider.ts`) observes live organic positions and never fabricates a rank (`OBSERVED / NOT_FOUND / API_ERROR`). DataForSEO is integrated for competitor SERP watch (env-credentialed).
- **Review sync is honest:** with no GBP connection the system upserts a "0 reviews" state, not fake sample data.
- **The agent count is 36, not 31.** `AGENT_DEFINITIONS` in `packages/shared` (what the seed loops over) and the API skill registry each contain **36** agents. "31" is a stale figure from older build logs/memory; no skills are unseeded.
- **What is genuinely at risk for production:** (1) **`.env.bak.1794831890`, 7× `apps/api/backups/*.sql.gz` DB dumps, and `EventLog.dll` are tracked in git** (not gitignored — only `.env`/`*.log` are), a real credential-exposure vector if any of them ever contained live values; (2) `npm audit` reports high-severity advisories in transitive NestJS-10-era deps (body-parser, express, legacy `bull` coexisting with `bullmq`); (3) **all 36 agent specs are unit-mocked** — no agent has integration-level execution evidence; (4) profile-write surface is narrow (no hours/services/attributes/photos writes); (5) all provider keys (LLM/Google/DataForSEO/Razorpay/Stripe) are empty in prod `.env`, so AI features and billing run "not configured".
- **Verdict:** this is a **read + approval-gated-write** GBP product. It is safe for a customer to connect and to publish review replies/posts **with mandatory human approval**; it is **not** an unattended auto-editor (by design: writes are human-approved). Gating customer onboarding on: git-secret purge, dependency patching, and confirming the in-memory Maps are tenant-keyed.

### Status key used throughout
**V** = implemented + verified (passing test / verified code) · **I** = implemented, unverified · **P** = partial · **B** = broken · **M** = missing · **X** = blocked on external credentials/approval

---

## 1. AUDIT 1 — Project Health

### 1.1 Architecture
| Area | Finding | Status |
|---|---|---|
| Monorepo | npm workspaces: `apps/api` (NestJS 10), `apps/web` (Next 14), `packages/{config,database,shared}` | V |
| API | NestJS + Prisma 5 + BullMQ + ioredis + JWT (passport) + terminus + throttler + @nestjs/schedule | V |
| Web | Next.js 14, next-auth (credentials), Radix UI, react-query, zustand, recharts | V |
| DB | `packages/database/prisma/schema.prisma` — **44 models, 9 migrations** | V |
| Redis/Queue | BullMQ (+ legacy `bull` dep = dead weight) · queues: `webhooks`, `seo-cron` | V/P |
| Cron | `autopilot/post-scheduler.cron.ts`, `autopilot/gbp-cycle.scheduler.ts`, `review-growth/review-growth.scheduler.ts` | V (unit) / I (cron path) |
| LLM | `llm/llm-provider.service.ts` + providers (`openai`, `deepseek`, `omni-route` in `integrations/providers/`); graceful "not configured" | V / X (keys) |
| Billing | Razorpay + Stripe dual-gateway + plan entitlements | V (code, 76 billing tests) / X (live keys) |
| Deploy | `deploy/` (redeploy.sh, walkin-pgdump.sh, setup-vps.sh), 3 Dockerfiles, 3 compose files | I |

### 1.2 Environment variables (names only — values never inspected)
`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `APP_URL`, `PORT`, `NODE_ENV`, `SUPER_ADMIN_EMAIL/PASSWORD`, `CREDENTIAL_ENCRYPTION_KEY` (prod-mandatory), `LLM_API_KEY/LLM_BASE_URL/LLM_MODEL_NAME`, `GOOGLE_OAUTH_CLIENT_ID/SECRET`, `GOOGLE_API_KEY` (optional; Places), `DATAFORSEO_LOGIN/PASSWORD`, Razorpay/Stripe keys. `CORS_ORIGINS` (comma list) else `APP_URL`. `.env.example`/`.env.development.example`/`.env.staging.example` document the set.

### 1.3 Authentication & authorization
- JWT (passport-jwt) + bcrypt; next-auth on web; `RolesGuard` with `UserRole.SUPER_ADMIN / TENANT_ADMIN / BUSINESS_ADMIN`.
- **Global guards in `main.ts:53`: `JwtAuthGuard → TenantGuard → RolesGuard` — ordering is correct** (comment explicitly preserves it). The sub-audit claim of a "guard-ordering bug in ~15 modules" is **not substantiated** — no module-level `useGuards` re-registration found.
- Multi-tenant scoping: request-scoped Prisma proxy + `assertTenant`; ~145 tenant-scoped methods across ~55 files (verified on 12).
- **In-memory `Map`s in ~11 services** (`memory/business-memory`, `reputation/review-sentiment`, `gbpreport/*`, `reporting`, `admin`, `autopilot/gbp-cycle`, …): tenant-keying **not yet verified per Map** → flag P for the optimization backlog (matters for multi-process deploys and cross-tenant bleed).
- SuperAdminBootstrap creates `admin@platform.com` in tenant `platform-admin` at boot.

### 1.4 Redis / BullMQ / workers
`webhooks` queue (Gmail/Outlook/Google consumers), `seo-cron` hourly. Stale-task reaper marks abandoned agent tasks FAILED (tested). Legacy `bull` dep should be removed.

### 1.5 Cron & background workers
`post-scheduler.cron.ts` + `gbp-cycle.scheduler.ts` drive GBP post scheduling and growth cycles. **Cron-triggered paths lack integration tests** (services are unit-tested; the @nestjs/schedule ticks are not).

### 1.6 LLM integration
OpenAI-compatible providers with fallback chain; agent skills persist transcripts; key-gated with graceful degradation. All agent specs mock the LLM — **no real-LLM e2e** (expected; key-gated).

### 1.7 External API integrations
- **Google (GBP):** OAuth (`integrations/google-oauth.service.ts`, client-credentials + refresh) + `gbp-reviews-posts.service.ts` (v4 read **and** write) + `google-business-live.service.ts` (account-level discovery incl. `fetchAccountLocations`). Writes are approval-gated (§3).
- **DataForSEO:** integrated in `competitors/competitor-watch.service.ts` (env creds, "no fabricated data" contract). Rank grid / geo-grid remain **X** (account entitlement + Google Maps API keys not authorized — which is *why* the Playwright Maps provider exists).
- **Razorpay/Stripe:** real code, 76 tests; **X** (keys empty in prod).

### 1.8 Error handling & logging
`nest-winston` + daily-rotating file logs; per-write honest status contracts on every GBP write; `google-compliance-gate.spec.ts` covers 429/403 + OAuth-failure logging; throttler active. Sentry dep present but **not wired at runtime**.

### 1.9 Repo hygiene / build gotchas (confirmed by `git ls-files` + `git check-ignore`)
- **Tracked-in-git artifacts:** `.env.bak.1794831890` (NOT gitignored), `apps/api/backups/walkin_engine-2026-11-17T*.sql.gz` × 7 (NOT gitignored), `EventLog.dll`. `*.log`, `dump.rdb`, `walkin-src*.tar.gz`, `screenshot_*.png` present at root (logs ignored; tarballs/dll tracked).
- **Stale `.next/types` cache** produced 165,268 phantom TS errors until `next build` regenerated it; source is clean. Recurring dev trap.
- **Prisma CLI runs from `packages/database`** (schema location); Inter font self-hosted — do not switch to `next/font/google`.

---

## 2. AUDIT 2 — All AI Agents (36, not 31)

### 2.0 Correction of record
| Claim in older docs/memory | Verified reality |
|---|---|
| "31 agents" | **36** — `packages/shared/src/constants/index.ts` `AGENT_DEFINITIONS` = 36; `apps/api/src/agents/skills/skill-library.ts` registry = 36; seed loops over the shared constant → DB gets 36 |
| "5 skills not seeded" | **False** — seed iterates the same 36-entry shared object |
| "mock read-after-write `verifyGbpAction`" | **No such function exists.** The real read-back is `listPosts` (Google v4 LocalPost listing) and reviews' `readMask: '…reply'` |
| "rank data is synthetic sine+noise" | **False** — Playwright Google Maps provider observes real positions; honesty contract enforced |
| "fake sample reviews when unconnected" | **False** — honest `0 reviews` upsert (`review-growth.scheduler.ts:11` comment + code) |
| "OAuth tokens plaintext in Postgres" | **False since P0.3** — AES-256-GCM at rest; prod refuses boot without key; legacy plaintext rows have idempotent decrypt for migration |

Full per-agent table: **`AI_AGENT_INVENTORY_31.md`**.

### 2.1 Execution pipeline (verified)
```
autopilot (autopilot.service.startForBusiness → gbp-cycle / gbp-loop services)
  → audit (BUSINESS_AUDIT, real GBP read + LLM)
  → opportunities (gbp-plan / opportunity services from audit findings)
  → tasks (task.service, agent-assigned, priority)
  → AgentScheduler → BullMQ → AgentExecutor (executor/agent-executor.service.ts):
       buildAgentInput → LLM run with tools (ToolExecutor: GBP read/listPosts/listReviews,
       websearch, citations) → PERSIST agentTask COMPLETED/FAILED + agentTaskResult
       (tokensUsed, durationMs, toolResults w/ per-tool success+error, evidence)
  → user-visible GBP actions go through the approval-gated writers
     (approvals + consent + RolesGuard) → dashboard/reporting
```
Agent workflows are typed in `packages/shared/src/types/workflow.ts`; the autopilot services (`gbp-cycle.service.ts`, `gbp-loop.service.ts`) drive agents **as a connected loop**, not disconnected features.

### 2.2 Verification posture
- All 36 agent specs **mock the executor/LLM layer** → state-machine + persistence correctness proven; **production execution not**.
- Integration-grade tests exist for `agent-scheduler` (real BullMQ) and `tool-executor` (real tool wiring incl. `listReviews`).
- `AGENT_BY_AGENT_TEST_REPORT.md` / `SKILLS_AND_TOOLS_TEST_REPORT.md` claims are consistent with the mock posture but overstate "working".

### 2.3 Domain grouping
GBP (GBP_OPERATIONS, GBP_POSTS, POST_SCHEDULER, CREATIVE_MEDIA) · Local SEO (KEYWORD_RESEARCH, LOCAL_SEO, RANK_TRACKING, WEBSITE_SEO, LOCAL_SEO_INTEL, CONVERSION_OPTIMIZATION, CITATION_BUILDER) · Competitor/Ranking (COMPETITOR_INTEL, MARKET_RESEARCH, ANALYTICS) · Reviews (REVIEW_MANAGEMENT, REVIEW_INTEL, REVIEW_SYNC, REVIEW_RESPONSE, REVIEW_GROWTH, CUSTOMER_QA, QR_CAMPAIGN) · Content/Growth (CONTENT_STRATEGY, GROWTH_STRATEGY, AUTOMATION, CRM_LEAD, GROWTH_LEAD, REPORTING, WALKIN_AI) · Leads/coordinators (INTELLIGENCE_LEAD, SEO_LEAD, MARKETING_LEAD, OPERATIONS_LEAD, REPUTATION_LEAD, BUSINESS_PROFILER).

---

## 3. AUDIT 3 — GBP Platform (20 capabilities)

Full matrix: **`GBP_READINESS_MATRIX.md`**. Headline:

| # | Capability | Status | Evidence / gap |
|---|---|---|---|
| 1 | OAuth + account connection | **V** | `google-oauth.service.ts` + refresh; cipher-encrypted; `google-compliance-gate.spec.ts` |
| 2 | Account + location discovery | **V** | `google-business-live.service.ts` incl. `fetchAccountLocations` (account-level), `listLocations`, `selectLocation` |
| 3 | Profile info retrieval | **V** | `getBusinessInfo` + `fetchBusinessInfo` |
| 4 | Categories / secondary | **P** | read via profile masks; **write not exposed** by `patchProfileFields` (only website/primaryPhone/description) |
| 5 | Description | **V** | `patchProfileFields` → real v1 PUT `updateBusinessInfo` path; bare-writer gated by tool policy + roles |
| 6 | Opening hours / special hours | **M write / P read** | no write surface |
| 7 | Services & products | **M** | no model/endpoint for GBP services |
| 8 | Attributes | **M** | |
| 9 | Photos & media | **M / X** | no upload method; `CREATIVE_MEDIA` agent is planning-only; needs Google media API + key |
| 10 | Reviews monitoring | **V** | `listReviews`/`syncReviews` real v4; honest statuses; no fake data |
| 11 | Review response drafts + publish | **V (approval-gated)** | `requestReviewReply` (draft) → `approveReviewReply` (named human) → `publishReviewReply` (POST to Google `reviewReplyUrl`); **read-back of published reply not wired** |
| 12 | GBP posts & updates | **V (approval-gated)** | `createPostDraft` → `approvePost` → `publishPost` (v4 LocalPost) + `publishPostDirect`; **`listPosts` read-back documented** |
| 13 | Offers & events | **P** | LocalPost `topicType OFFER/EVENT` supported; dedicated offers/events resources not implemented |
| 14 | Profile health audit | **V** | `gbpaudit` module + `BUSINESS_AUDIT` |
| 15 | Optimization recommendations | **V (LLM-gated)** | `gbp-intelligence`, recommendation service |
| 16 | Duplicate / consistency checks | **V** | `citations` module + `competitor-watch` NAP/SERP |
| 17 | Location management (multi) | **V** | `locations` module; account-level discovery |
| 18 | Permissions & customer consent | **V** | `RolesGuard` (3 roles) + `consent` + `approvals` modules; writes role-gated at `gbp-reviews-posts.controller.ts:18-66` |
| 19 | Google API error + quota mgmt | **V** | per-write 403/404/410 status contracts, throttler, compliance gate tested |
| 20 | Read-after-write verification | **P** | posts: real `listPosts` Google read-back; **review replies: read-back not wired** (capability exists via `readMask: 'reply'`) |

**Structural headline:** unlike a read-only product, **writes exist and are deliberately human-approved** — the safety model is "agent drafts, human approves, system publishes, Google confirms".

---

## 4. AUDIT 4 — Local SEO
- **Keyword research + clustering + intent:** `seo` module + `KEYWORD_RESEARCH` (V; intent LLM-gated).
- **Competitor analysis + gap:** `competitors` + `competitor-watch.service.ts` — **DataForSEO SERP watch integrated** (X: creds); no fabrication contract.
- **Local rank tracking + geo-grid:** **V (real)** — Playwright Google Maps provider observes live positions; geo-grid service in `gbpaudit/geo-grid.service.ts` (provider-abstracted).
- **Google Maps / local finder:** Playwright provider = working fallback; API-key route still X.
- **Citations + NAP:** `citations` + `CITATION_BUILDER` — V, real data.
- **Website SEO audit + on-page:** `WEBSITE_SEO` + `gbpreport/website-audit.service.ts` (Playwright) — V (unit) / I (cron); **local JSON-LD generation: M**.
- **Backlink analysis:** M.
- **Local SEO recommendations:** V (LLM-gated autopilot output).

**Real-vs-mock verdict:** ranks are **observed, not invented**; SERP watch is provider-gated; citations real. No synthetic data found in the rank stack.

## 5. AUDIT 5 — Reviews & Reputation
- **Collection:** QR campaigns (`review-growth` + `QR_CAMPAIGN`) — V.
- **Monitoring:** `syncReviews` real polling — V; honest zero-state.
- **Sentiment:** `reputation/review-sentiment.ts` classifier + **Tier-A guard** (limits which reviews get AI responses) — V (unit).
- **AI response generation:** `REVIEW_RESPONSE` LLM — X (key).
- **Approval:** two-step human gate (draft → approve by named approver → publish) — V, enforced in code (`APPROVAL_REQUIRED` short-circuit).
- **Auto-publish:** **not auto** — by design, every publish requires human approval; `publishReviewReply`/`publishPost` refuse without `aiReplyApproved` / `APPROVED` status.
- **Alerts / analytics:** `reputation` analytics routes — I.
- **Policy guardrails:** Tier-A guard + consent + approvals + honest error handling = strong; no hard Google-terms text check (not needed while human-approved).

## 6. AUDIT 6 — AI Autopilot
**Verdict: the loop is real (V at unit level, I on live runs).**
- Audit connected business → V · Identify opportunities → V (gbp-plan/cycle services) · Create prioritized tasks → V · Assign to agents → V · Execute authorized actions → **V for writes (approval-gated)** · Verify → **P** (post read-back real; reply read-back not wired) · Evidence/history → V (`agentTaskResult` with per-tool results + tokens + durations) · Report → I (dashboard/reporting).
- **Agents work together** via the typed workflows + gbp-cycle/gbp-loop services — a connected system, not feature-islands.

## 7. AUDIT 7 — Security & Google Policy
| Control | Status | Note |
|---|---|---|
| Tenant isolation (Prisma) | **V** | request-scoped proxy + `assertTenant`, ~145 methods verified on sample |
| Tenant isolation (in-memory) | **P** | ~11 services hold `Map`s; tenant-keying unverified — flag |
| RBAC/roles | **V** | 3 roles, `RolesGuard`, write endpoints role-restricted |
| OAuth token security | **V** | AES-256-GCM at rest; prod boot-refusal without key; legacy rows idempotent |
| Secret management | **B** | **`.env.bak.*` + `backups/*.sql.gz` + `EventLog.dll` tracked in git**; no visible pre-commit secret scan in repo |
| Customer consent | **V** | `consent` + `approvals` gate user-visible actions |
| API scopes | **I** | `business.manage` scope referenced in error paths; least-privilege not audited |
| Google policy compliance | **V** | 429/403 gate + backoff tested; writes human-approved; honest "API Access Required" handling when Google has not enabled write APIs |
| Rate limits | **V** | throttler + quota gate |
| Audit logs | **V** | `audit` module + winston rotating files |
| Unauthorized publishing risk | **V (low)** | No unapproved write path exists — publish without `aiReplyApproved`/`APPROVED` returns `APPROVAL_REQUIRED`; tool layer cannot bypass (approval enforced in the only write methods) |
| Dependency risk | **P** | `npm audit` high-severity advisories (body-parser/express/bull transitive); legacy `bull` |

## 8. AUDIT 8 — Testing & Production Readiness (safe checks actually run)
| Check | Result |
|---|---|
| API `tsc --noEmit` | ✅ exit 0 |
| API `nest build` | ✅ `dist/main.js` |
| API `jest` | ✅ **38 suites / 316 tests passed** |
| Web `vitest` | ✅ **35/35 passed** |
| Web `next build` | ✅ exit 0 (stale `.next/types` cache regenerated; source clean) |
| Web `tsc --noEmit` | ⚠️ exit 1 only from stale generated `.next/types` (gitignored), source clean |
| `git check-ignore` on `.env.bak`, `backups/` | ❌ **not ignored → tracked** |
| Destructive/live-mutation ops | **Not run** (scope: no DB writes, GBP edits, billing) |
| Live VPS health | **Not performed** (would hit running system; owner step next) |

**Not tested:** agent integration execution; cron-tick paths; real-LLM / real-Google e2e (key-gated); website crawl (dep-level).

---

## 9. Final Numbered Deliverables

### 1. Overall project health
**Strong (B+/A-).** Builds and full test suite green; genuine security foundations (cipher, guards, compliance gate); honest status contracts across the GBP stack. Dragged down by git-tracked secret-shaped artifacts, vulnerable transitive deps, and a unit-mock-only agent test layer.

### 2. Number of registered agents
**36** (`AGENT_DEFINITIONS` shared + skill registry + seed all agree). The "31" in older docs/memory is stale.

### 3. Verified working agents
**6 with dedicated passing tests** (BUSINESS_AUDIT, KEYWORD_RESEARCH, REVIEW_MANAGEMENT, QR_CAMPAIGN, CITATION_BUILDER + shared infra: scheduler/tool-executor integration tests). **36/36 unit-verified.** **0/36 with production-grade integration evidence.**

### 4. Partially working agents
**21** (real pipeline; LLM-gated and/or Google-credentialed; write-verification partial).

### 5. Broken agents
**0.**

### 6. Unverified agents
**9** at integration level (the 7 LEAD/coordinator orchestrators + BUSINESS_PROFILER + LOCAL_SEO_INTEL — prompt-skill routing with no dedicated passing test).

### 7. GBP readiness percentage (methodology)
Per-capability score = min over (frontend, backend, DB, real-integration, passing-test, non-mock-verify): V=1.0, P=0.5, M/B=0; LLM/credential-gated capped at 0.5; write-safety multiplier 0.9 applied to the "autonomous" reading (writes exist but human-approved).
- **Read/draft/monitor product: 13.5/20 = 67.5% ≈ 68%**
- **Approval-gated autonomous product: 13.5 × 0.9 ≈ 61%**
- **Unattended auto-edit product: ~45%** (unattended publish not enabled by design)

### 8. Top 10 critical blockers
1. **Git-tracked `.env.bak.1794831890` + 7× `backups/*.sql.gz` + `EventLog.dll`** (not gitignored) — credential/DB-dump exposure.
2. **High-severity `npm audit` advisories** (body-parser/express/bull transitive) + legacy `bull` coexisting with `bullmq`.
3. **All provider keys empty in prod `.env`** (LLM, Google OAuth, DataForSEO, Razorpay/Stripe, `CREDENTIAL_ENCRYPTION_KEY` unset → dev passthrough warning if booted without).
4. **No integration-level agent execution tests** (all 36 mock the executor/LLM).
5. **Review-reply publish lacks read-back** (post read-back exists; reply read-back capability (`readMask: reply`) not wired).
6. **Profile write surface narrow:** no hours / special hours / services / attributes / photos writes.
7. **In-memory `Map` tenant-keying unverified** in ~11 services (cross-tenant + multi-process risk).
8. **Cron-tick paths untested** (`post-scheduler.cron`, `gbp-cycle.scheduler`).
9. **Sentry not wired** at runtime; no live health-check CI.
10. **Stale "31 agents" figure** propagating across docs/memory → operational confusion.

### 9. Top 10 optimization priorities (ordered)
1. **P0:** purge tracked secret-shaped artifacts (git history rewrite + `.gitignore` + pre-commit scan).
2. **P0:** dependency patch (NestJS 10→latest, drop `bull`, body-parser CVEs) + CI audit gate.
3. **P0:** verify/fix tenant-keying of all in-memory Maps; Redis-backed where shared.
4. **P1:** wire review-reply read-back (`listReviews` with `reply` mask) into the publish flow.
5. **P1:** extend `patchProfileFields` (categories, hours, special hours, phone) with the same approval gates + per-field UI.
6. **P1:** photo upload (Google media API + `GOOGLE_API_KEY` provisioning decision).
7. **P2:** agent integration tests (mock Google HTTP, real executor + Prisma) — target the 6 WORKING-class agents first.
8. **P2:** cron integration tests (schedule tick → DRAFT→PUBLISHED mock path).
9. **P2:** DataForSEO entitlement decision for geo-grid/rank-grid (or standardize on Playwright provider).
10. **P3:** dedicated offers/events resources + local JSON-LD generator + backlink scope decision; Sentry wiring + staging health CI.

### 10. Recommended implementation sequence
`P0 (1–3, security hygiene) → P1 (4–6, write-surface + read-backs) → P2 (7–9, test depth + data provider) → P3 (10, feature surface + hardening) → owner step: VPS staging deploy + live proof, then production promotion (per CLAUDE.md deploy discipline) + credential provisioning runbook.`

### 11. What is already working and must NOT be rebuilt
- **Approval-gated GBP v4 write architecture** (draft → human approval → publish → honest statuses → `listPosts` read-back) — the core safety model; extend, don't replace.
- **`credential-cipher`** AES-256-GCM at-rest encryption + prod boot-refusal.
- **Global guard ordering** (Jwt → Tenant → Roles in `main.ts`).
- **Playwright Google Maps rank provider** (observed-rank honesty contract).
- **Autopilot loop** (`autopilot.service` + `gbp-cycle`/`gbp-loop` + typed workflows).
- **Citations/NAP + competitor DataForSEO watch.**
- **QR review-growth campaigns + honest zero-state.**
- **Razorpay/Stripe billing engine + entitlements (76 tests).**
- **44-model Prisma schema + 9 migrations; BullMQ scheduler + stale-task reaper.**
- **429/403 Google compliance gate.**

### 12. Is the platform ready for a real customer to connect their GBP account and use it safely?
**Yes — after P0, in the approval-gated model this codebase actually implements.**
- ✅ **Safe:** OAuth connect (encrypted tokens), location/account discovery, profile/audit/consistency reads, review monitoring, QR review collection, autopilot recommendations, **draft → human-approve → publish** for review replies and GBP posts, profile-field patching.
- ⚠️ **Conditional (P0 first):** git-secret purge, dep patching, Map tenant-keying, prod key provisioning (incl. `CREDENTIAL_ENCRYPTION_KEY` — without it prod boot is refused, which is correct, but means it must be set).
- ❌ **Not there yet:** unattended auto-publishing (deliberately), photos/offers-events dedicated resources, hours/services/attributes writes, real-verified live VPS proof (owner step), billing live (keys).
- **Honest bottom line:** the write path's safety design (two-step approval, roles, consent, honest failure statuses, Google-side read-back for posts) is better than most SaaS in this category. The blockers are hygiene (git artifacts, deps, test depth), not architecture. **Do not onboard customers until P0 is merged; approval-gated GBP editing can go to a real customer after P0+P1.**
