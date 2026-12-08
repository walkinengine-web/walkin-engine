# AI Agent Inventory — WalkIn Engine (READ-ONLY)

Companion to `WALKIN_ENGINE_CURRENT_STATUS_AUDIT.md`. Status key: **WORKING** (dedicated passing test evidence) · **PARTIAL** (real pipeline; LLM-gated and/or Google-credentialed and/or partial write-verification) · **UNVERIFIED** (registry + prompt skill only, no dedicated passing test) · **BROKEN** (0 found).

## 0. Correction of record: it is 36 agents, and they are all seeded
- **Registry (API):** `apps/api/src/agents/skills/skill-library.ts` — `AGENT_DEFINITIONS` + `SKILL_LIBRARY`, **36 `slugFor(...)` entries**.
- **Shared constant (source of truth for the seed):** `packages/shared/src/constants/index.ts` `AGENT_DEFINITIONS` — **36 entries**.
- **Seed:** `packages/database/prisma/seed.ts:199` loops `Object.entries(AGENT_DEFINITIONS)` from `@walkin/shared` → **all 36 agents are seeded** (`agent-<code>-demo` upserts + agent tools).
- **"31" is a stale figure** from older build logs/memory; no skills are unseeded, and the earlier draft of this audit's "5 unseeded skills" claim is **retracted** (verified false against `seed.ts` + shared dist count = 36).

## 1. Execution pipeline (verified in code)
```
autopilot.service.startForBusiness (plan-gated: isPlanActive + hasGbpConnected)
  → gbp-cycle / gbp-loop services (typed workflows: packages/shared/src/types/workflow.ts)
  → audit (BUSINESS_AUDIT, real GBP read + LLM) → opportunities (gbp-plan) → tasks (agent-assigned, priority)
  → AgentScheduler → BullMQ → AgentExecutor (executor/agent-executor.service.ts):
       LLM agent run with tools (ToolExecutor: GBP listReviews/listPosts, websearch, citations)
       → PERSIST agentTask COMPLETED/FAILED + agentTaskResult
         (tokensUsed, durationMs, per-tool success/error, evidence)
  → user-visible GBP actions ONLY via approval-gated writers
     (gbp-reviews-posts.service: requestReviewReply → approveReviewReply → publishReviewReply;
      createPostDraft → approvePost → publishPost; patchProfileFields)
  → dashboard / reporting
```
Agents operate as a **connected loop** (autopilot cycle/loop services drive them together), not as disconnected features.

## 2. Verification posture (honest)
- **All 36 agent specs mock the executor/LLM layer** → state machine + persistence proven; production execution not.
- Integration-grade tests: `agent-scheduler.service.spec.ts` (real BullMQ) and `tool-executor.service.spec.ts` (real tool wiring, incl. `listReviews`).
- `AGENT_BY_AGENT_TEST_REPORT.md` / `SKILLS_AND_TOOLS_TEST_REPORT.md` claims are consistent with the mock posture; they overstate "working" without the integration caveat.
- **No `verifyGbpAction` mock exists** (retracted from earlier draft) — the write path's real verification is `listPosts` (post read-back) + Google's `reviewReplyUrl` write; the reply read-back is the one gap.

## 3. Per-agent table (36)

| # | Agent ID | Department | Responsibility | Tools / API | LLM | Persistence | Queue | Tests | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | WALKIN_AI | WALKIN_AI | Umbrella assistant / routing | orchestrator | yes | agentTask/Result | BullMQ | V | PARTIAL |
| 2 | INTELLIGENCE_LEAD | Intelligence | Coord: audit, market research, competitor + keyword | routes to sub-agents | yes | I | I | I | UNVERIFIED |
| 3 | SEO_LEAD | SEO | Coord: local SEO, rank tracking, website SEO | routes | yes | I | I | I | UNVERIFIED |
| 4 | REPUTATION_LEAD | Reputation | Coord: reviews, customer Q&A, CRM | routes | yes | I | I | I | UNVERIFIED |
| 5 | MARKETING_LEAD | Marketing | Coord: content, GBP posts, creative | routes | yes | I | I | I | UNVERIFIED |
| 6 | OPERATIONS_LEAD | Operations | Coord: GBP ops, locations, automation | routes | yes | I | I | I | UNVERIFIED |
| 7 | GROWTH_LEAD | Growth | Coord: analytics, growth, reporting, conversion | routes | yes | I | I | I | UNVERIFIED |
| 8 | BUSINESS_AUDIT | Intelligence | Full profile health audit | GBP read + LLM | yes | I | I | V | **WORKING** |
| 9 | MARKET_RESEARCH | Intelligence | Market research | websearch + DataForSEO watch | yes | I | I | I | PARTIAL |
| 10 | COMPETITOR_INTEL | Intelligence | Competitor + gap (SERP) | `competitor-watch` (DataForSEO, no fabrication) | yes | I | I | I | PARTIAL |
| 11 | KEYWORD_RESEARCH | SEO | Keyword research + clustering | seo module | yes | I | I | V | **WORKING** |
| 12 | LOCAL_SEO | SEO | Local SEO audit/recs | seo module | yes | I | I | I | PARTIAL |
| 13 | RANK_TRACKING | SEO | Local rank tracking | **Playwright Google Maps provider (real observed ranks)** | yes | I | I | I | PARTIAL |
| 14 | WEBSITE_SEO | SEO | On-page/website SEO audit | `website-audit.service` (Playwright) | yes | I | I | I | PARTIAL |
| 15 | REVIEW_MANAGEMENT | Reputation | Review ops + response drafts | reputation + approvals | yes | I | I | V | **WORKING** |
| 16 | CUSTOMER_QA | Reputation | Customer Q&A summaries | LLM | yes | I | I | I | PARTIAL |
| 17 | CRM_LEAD | CRM | CRM/lead orchestration | routes (crm-notification-providers) | yes | I | I | I | UNVERIFIED |
| 18 | CONTENT_STRATEGY | Marketing | Content plans | content module + LLM | yes | I | I | I | PARTIAL |
| 19 | GBP_POSTS | Marketing | GBP post drafting + approval-gated publish | `publishPost`/`publishPostDirect` (real v4) | yes | I | I | I | PARTIAL |
| 20 | CREATIVE_MEDIA | Marketing | Media planning (**no photo upload**) | LLM; no media API | yes | I | I | I | PARTIAL |
| 21 | GBP_OPERATIONS | Operations | GBP operations (read + profile patch) | GBP client + `patchProfileFields` | yes | I | I | I | PARTIAL |
| 22 | LOCATION_MANAGEMENT | Operations | Multi-location mgmt | locations module | no | I | I | I | PARTIAL |
| 23 | AUTOMATION | Growth | Automation workflows | typed workflows | yes | I | I | I | PARTIAL |
| 24 | ANALYTICS | Growth | Reporting/analytics | reporting module | yes | I | I | I | PARTIAL |
| 25 | GROWTH_STRATEGY | Growth | Growth recommendations | LLM + audit + gbp-cycle | yes | I | I | I | PARTIAL |
| 26 | REPORTING | Growth | Report generation | `gbpreport` module | yes | I | I | I | PARTIAL |
| 27 | CONVERSION_OPTIMIZATION | Growth | Conversion optimization | LLM + seo | yes | I | I | I | PARTIAL |
| 28 | LOCAL_SEO_INTEL | Intelligence | Local search intelligence | rank/geo-grid providers | yes | I | I | I | UNVERIFIED |
| 29 | REVIEW_INTEL | Reputation | Review intelligence | reputation module | yes | I | I | I | PARTIAL |
| 30 | REVIEW_SYNC | Reputation | Poll reviews from GBP (v4, honest zero-state) | `listReviews`/`syncReviews` | yes | I | I | I | PARTIAL |
| 31 | REVIEW_RESPONSE | Reputation | AI reply drafts (Tier-A guard, 2-step human approval → `publishReviewReply`) | approvals + consent; real Google POST | yes | I | I | I | PARTIAL |
| 32 | QR_CAMPAIGN | Growth | QR review campaigns | `review-growth`, tested | yes | I | I | V | **WORKING** |
| 33 | BUSINESS_PROFILER | WALKIN_AI | Business profiling | GBP read + LLM | yes | I | I | I | UNVERIFIED |
| 34 | CITATION_BUILDER | SEO | Citation/NAP building | citations module, real data, tested | yes | I | I | V | **WORKING** |
| 35 | POST_SCHEDULER | Marketing | Schedule GBP posts | `post-scheduler.cron.ts`; **cron path untested** | yes | I | I | I | PARTIAL |
| 36 | REVIEW_GROWTH | Growth | Review growth strategy | `review-growth` + LLM | yes | I | I | I | PARTIAL |

## 4. Aggregate
| Metric | Count |
|---|---|
| Total registered | **36** (registry = shared constant = seed) |
| Seeded into DB | **36** (all) |
| WORKING (dedicated passing test evidence) | **5** (BUSINESS_AUDIT, KEYWORD_RESEARCH, REVIEW_MANAGEMENT, QR_CAMPAIGN, CITATION_BUILDER) + shared infra (scheduler/tool-executor integration tests) |
| PARTIAL | **22** |
| UNVERIFIED | **9** (7 LEADs + BUSINESS_PROFILER + LOCAL_SEO_INTEL) |
| BROKEN | **0** |
| With **integration-level** execution evidence (real Google/LLM/DB) | **0** agents (mock-verified at the agent layer; the GBP write path and DataForSEO watch have their own service-level tests) |

> **Brutally honest:** all 36 agents exist and their state machines are unit-proven; the GBP write path they can trigger (via approval) is real v4 code, but **no agent has a production-grade integration test through real Google/LLM/DB**. The 5 "WORKING" means passing mock-jest tests, not verified production execution.
