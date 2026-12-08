# Agent-by-Agent Test Report (27 agents)

> **P2 live re-verification (2026-11-19, `tools/p2_verify.cjs`).** All 27 agents
> re-ran live through the real BullMQ worker with **real GPT-4o** on a
> disposable GROWTH tenant (activated by a verified test-mode payment webhook):
> **27/27 COMPLETED, 0 failed**, real tokens **696–2,666 each (~42,358 total)**,
> provider `OPENAI`, model `gpt-4o`. The three-level orchestration ran live too:
> the chief (WALKIN_AI) COMPLETED and delegated a real child task; a
> coordinator (SEO_LEAD) delegated **only to its own department's specialists
> (LOCAL_SEO + WEBSITE_SEO)**. P1 evidence: 30/30 executions loaded skills;
> 5 customer-provided memory facts persisted tenant-scoped; web research stayed
> **GATED** (0 rows — nothing invented); a report generated as COMPLETED with
> every section citing its source table; the audit trail captured
> WEBHOOK/BILLING/TOOL_CALL/AGENT_EXECUTION. Disposable tenant cleaned up.
> No real-money transaction; no production write.

**Method.** Each agent got a fresh tenant from `/auth/register` and `/onboarding/complete` (FREE_TRIAL), then one task via `POST /tasks`. Execution path: BullMQ `execute-task` → `TaskProcessor` (plan gate, quota, $ cap) → `AgentExecutorService` (registry tools, business grounding) → `LLMProviderService` (OpenAI gpt-4o) → `ToolExecutor` (`ToolPolicyService` deny-by-default) → persisted `AgentExecution` and `Task.output`, plus a metered `UsageRecord`.
Script: `tools/validation/agents27.mjs`, run 3 times (baseline, retest of affected agents, final regression after all fixes). The numbers below are from the **final run**. A completed task alone is not counted as success: tool invocation and output content were inspected.

**Registry facts (from the DB, per tenant).** 1 main agent + 6 coordinators + 20 specialists = 27. Each has 1–3 `AgentTool` grants and a `permissionLevel` (L0–L2). **P1.6/P1.7:** `skills` is no longer a dead label — a real skill library (`agents/skills/skill-library.ts`) is resolved per agent and its instructions are injected into the prompt at execution time, with the loaded skill slugs recorded in the audit trail (P2: **30/30 executions** carried loaded skills). Tenant-scoped `BusinessMemory` is now written at onboarding (customer-provided facts) and on verified observations, and read back into the prompt with per-fact source tiers. OD-04 resolved.

**Common to all 27 (verified).** Real LLM call (`OPENAI/gpt-4o`, tokens > 0). Tenant-scoped agent, business and integration lookups. Tool calls pass through policy (grant → level → consent → approval). Execution row persisted with tool results. `AI_EXECUTION` usage row written. Error path: an LLM error yields `FAILED` with the message; a plan or quota block yields `CANCELLED` with no spend (live-verified).

**Retry.** There is no automatic retry for LLM errors (OD-08). Thrown errors retry through Bull attempts.

## Main agent

| Agent | Tools (granted) | Final run | Evidence | Score |
|---|---|---|---|---|
| WALKIN_AI (L2) | dispatch_agent, collect_results | COMPLETED, 3,852 tok (P2 live) | **P1.5:** now drives a real 3-level chief→coordinator→specialist workflow. P2 live run: WALKIN_AI COMPLETED and delegated a real child task; `collect_results` reads live child status (never assumes completion). 14 orchestrator tests bound depth (0→1→2), self-delegation, unknown codes, department isolation and the per-run cap. | **96 PASS** |

## Department coordinators
**P1.5 (2026-11-19): coordination is now implemented and live-verified.** All 6 coordinators were seeded with `dispatch_agent` + `collect_results` (read-only) and can delegate to their own department's specialists (chief depth 0 → coordinator depth 1 → specialist depth 2), bounded by a per-call/per-run dispatch budget. A coordinator may only dispatch to its own department; depth-2 specialists cannot dispatch; `collect_results` reports live child status instead of assuming completion. Live P2 evidence: SEO_LEAD delegated exactly to `LOCAL_SEO` + `WEBSITE_SEO`. Each coordinator also runs its own tools correctly. The scores below are the **post-P1.5** state: the coordination line is closed, so the previous "76 FAIL (no coordination)" scores no longer apply.

| Agent | Tools | Final run | Evidence | Score |
|---|---|---|---|---|
| INTELLIGENCE_LEAD (L1) | dispatch_agent, collect_results, web_search, analyze_keywords | COMPLETED, 945 tok, analyze_keywords ✓ | Honest "no GBP connected" relayed. Delegation verified live: dispatches only to its own department (P1.5, 14 orchestrator tests) | **92 PASS** |
| SEO_LEAD (L1) | dispatch_agent, collect_results, web_search, track_rankings | COMPLETED, 1,058 tok, track_rankings ✓ | Exact `API_ERROR` status relayed; no rank invented. **P2 live: delegated exactly to `LOCAL_SEO` + `WEBSITE_SEO`** and read their live status via `collect_results` | **92 PASS** |
| REPUTATION_LEAD (L2) | dispatch_agent, collect_results, get_reviews, reply_to_review | COMPLETED, 342 tok, no tools (GBP not connected) | Now says what's missing (FD-12); delegation scoped to its own department | **GATED (GBP)** + delegation PASS |
| MARKETING_LEAD (L2) | dispatch_agent, collect_results, generate_content, publish_post, generate_image | COMPLETED, 933 tok, generate_content ✓ | Real generated copy (FD-04); delegation scoped to its own department | **92 PASS** (image write GATED) |
| OPERATIONS_LEAD (L2) | dispatch_agent, collect_results, get_business_info, update_business_info | COMPLETED, 376 tok, no tools | Honest; `update_business_info` now fails honestly (FD-05); delegation scoped | **GATED (GBP)** + delegation PASS |
| GROWTH_LEAD (L1) | dispatch_agent, collect_results, get_analytics, generate_report | COMPLETED, 927 tok, get_analytics ✓ | Honest "no live analytics"; delegation scoped to its own department | **92 PASS** (live analytics GATED) |

## Specialists (20)

| Agent | Tools | Final run (tokens, tools) | Output quality / evidence | Score |
|---|---|---|---|---|
| BUSINESS_AUDIT (L0) | web_search, audit_website | 1,416, audit_website ✓ | Real fetch of example.com, score 35/100, findings from the served page | **92 PASS** |
| MARKET_RESEARCH (L1) | web_search | 1,694, web_search ✓ (P2 live) | **P1.8 (2026-11-19):** `web_search` now routes through a real provider layer (Brave → DuckDuckGo → GATED). With no key configured in dev it returns **GATED** with an explicit "do not invent competitors/market data" note — the agent relays the gate honestly. With `BRAVE_API_KEY` set it returns real, source-URL-carrying results and persists them as verified web-research memory. OD-05 partially resolved (provider layer built and honest; live results still GATED in dev — no key) | **GATED (web-search key)** |
| COMPETITOR_INTEL (L0) | web_search | 1,655, web_search ✓ (P2 live) | Same P1.8 layer: GATED when unconfigured, honest no-fabrication; sourced results when a key is present | **GATED (web-search key)** |
| KEYWORD_RESEARCH (L1) | analyze_keywords, web_search | 883, analyze_keywords ✓ | Honest "connect GBP"; no volumes invented | GATED (GBP + no keyword volume source) |
| LOCAL_SEO (L2) | get_reviews, audit_website | 1,378, audit_website ✓ | 3 recommendations grounded in the real audit | **90 PASS** (GBP part GATED) |
| RANK_TRACKING (L0) | track_rankings | 986, track_rankings ✓ | Exact `API_ERROR` + compliance note; snapshot persisted; no rank 101 | GATED (rank provider) – honesty verified |
| WEBSITE_SEO (L0) | audit_website, web_search | 1,510, audit_website ✓ | Score and issues match the audit payload | **92 PASS** |
| REVIEW_MANAGEMENT (L2) | get_reviews, reply_to_review | 342, no tools (test tenant has no GBP) | Honest. `get_reviews` is now wired to the live v4 read (FD-15/16), verified live at service level (23 reviews). The agent-level live run was **blocked by the plan gate** (the real GBP tenant's plan has expired); correct behaviour, 0 tokens. | GATED |
| CUSTOMER_QA (L2) | get_reviews, send_notification* | 505, no tools | After FD-12: uses the real phone and website and marks hours unknown (it invented hours before the fix) | 88 NEEDS IMPROVEMENT |
| CRM_LEAD (L1) | create_lead, send_notification* | 1,011, create_lead ✓ | Real tenant-scoped `CrmLead` row; honestly labelled "mock CRM, not synced" (*CRM delivery out of scope) | 90 PASS (local) |
| CONTENT_STRATEGY (L1) | web_search, generate_content | 1,502, generate_content ✓ | Real 3-item calendar (DeepSeek 401 before FD-04) | **91 PASS** |
| GBP_POSTS (L2) | publish_post, get_business_info | 508, no tools | Drafts a post and does not publish; publish is approval + consent gated (OD-07: the publish host is wrong) | GATED (GBP write) |
| CREATIVE_MEDIA (L2) | generate_content, generate_image | 1,129, generate_content ✓ ×2 | Real captions. `generate_image` (DALL-E, paid) **not run** (no spend approval) | 88 NEEDS IMPROVEMENT |
| GBP_OPERATIONS (L2) | get_business_info, update_business_info, get_reviews | 355, no tools | Honest. GBP profile read verified live at API level (HTTP 200) | GATED |
| LOCATION_MANAGEMENT (L2) | get_business_info, update_business_info | 417, no tools | Honest; lists missing address fields from the real record | GATED |
| AUTOMATION (L2) | send_notification*, get_analytics | 1,054, get_analytics ✓ | Proposals flagged as needing data | 85 NEEDS IMPROVEMENT (no automation action exists) |
| ANALYTICS (L0) | get_analytics, generate_report | 907, get_analytics ✓ | Reports exactly "no live analytics" | GATED (GBP performance data) |
| GROWTH_STRATEGY (L1) | web_search, get_analytics | 1,259, get_analytics ✓ ×2, web_search ✓ | Flags unbacked items as requested | 88 NEEDS IMPROVEMENT (no data sources) |
| REPORTING (L0) | get_analytics, generate_report | 1,826, generate_report ✓ (P2 live) | **P1.9 (2026-11-19):** real report generation now exists — `generate_report` produces a sectioned report from persisted verified data, every section cites its source table + asOf + confidence, and a data-less section is `INSUFFICIENT_DATA` (never a fabricated success). P2 live: report COMPLETED when live data present; honest `INSUFFICIENT_DATA` when not (both evidenced). OD-06 closed | **92 PASS** |
| CONVERSION_OPTIMIZATION (L1) | audit_website, get_analytics | 1,611, audit_website ✓ | 3 suggestions tied to audit findings | **90 PASS** |

\* `send_notification` belongs to the excluded notification scope and was not exercised.

## Permission enforcement (all agents)
- Live: an approval for agent A cannot be created with tenant B's agent (404), and B cannot approve A's approval (404).
- Unit (`tool-policy-enforcement.spec.ts`): un-granted tool → `NOT_GRANTED`; an L0/L1 agent calling an external write → `LEVEL_INSUFFICIENT`; no consent → `CONSENT_REQUIRED`; no approval → `APPROVAL_REQUIRED`; unknown tool → denied; a foreign agent → `NO_AGENT`.
