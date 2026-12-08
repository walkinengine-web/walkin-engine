# Skills and Tools Test Report

## Skills: PASS 90 (implemented and live-verified in P1.6)

**Original finding (baseline, now superseded).** `Agent.skills` held one label per agent and **no execution code read it**; `AgentSkill` had **0 rows**; skills influenced neither prompts nor tool selection. Score then: **10/100 FAIL**.

**P1.6 fix.** A real skill library now exists in `apps/api/src/agents/skills/`:
- `skill-library.ts` — a written skill per specialist/coordinator: `slug`, `name`, `summary`, `instructions[]`, `outputContract`. Each encodes the honesty rules that matter for that role (e.g. MARKET_RESEARCH: "every finding must carry the source it came from… do NOT produce a plausible-sounding market picture"; COMPETITOR_INTEL: "a name you guessed is not a competitor").
- `skill-loader.service.ts` — resolves an agent's declared skills to their definitions. An unknown or missing skill is **reported**, never fabricated into a generic instruction.
- `agent-executor.service.ts` — the resolved instructions and output contract are injected into the system prompt **at execution time**, and the loaded skill slugs are recorded on the execution (surfaced in the audit trail).

**Live evidence (P2, `tools/p2_verify.cjs`).** **30/30 executions** reported non-empty `skillsLoaded`; the audit trail carries the loaded skill slugs per execution. An agent declaring a non-existent skill is flagged rather than silently given a default.

**Behavioural confirmation.** Tool-less agents that previously invented facts (CUSTOMER_QA inventing opening hours and gluten-free options) now state what is missing — the skill's honesty contract is visible in the output (FD-12 + P1.6 together).

**Remaining.** `AgentSkill` (the per-tenant DB override table) is still empty by design: the library is code-defined and shared, so a tenant-specific custom skill is not yet a supported feature. Not required for this release.

## Tool runtime
Pipeline (verified): `ToolRegistry.getToolsForAgent` (grant + integration-aware visibility) → LLM function call → `ToolExecutor.execute` → `ToolPolicyService` (deny by default) → handler → `ToolResult` persisted in `AgentExecution.metadata.toolResults`.

| Tool | Risk | Handler | Live result | Status / score |
|---|---|---|---|---|
| `audit_website` | READ | `WebsiteAuditService` real HTTP fetch | example.com fetched, score 35, persisted | **PASS 93** (real) |
| `generate_content` | GENERATE | configured LLM (fixed FD-04) | real copy from 3 agents | **PASS 91** (real) |
| `create_lead` | GENERATE | mock CRM provider → real `CrmLead` row | row persisted, labelled `live:false` | PASS (local); CRM sync out of scope |
| `dispatch_agent` | GENERATE | `OrchestratorService` → real child task | child COMPLETED; bounds unit-tested | **PASS 94** |
| `get_analytics` / `generate_report` | READ | GBP performance API (when connected); `generate_report` now assembles a report from persisted verified data with per-section source + asOf + confidence and `INSUFFICIENT_DATA` when empty | P2 live: report COMPLETED with live data, INSUFFICIENT_DATA without — never a fake success | **PASS 88** (report generation); GBP performance sections GATED on a plan-active GBP tenant |
| `analyze_keywords` | READ | GBP report | honest "connect GBP" | GATED |
| `track_rankings` | READ | `LocalRankService` (browser provider, off by default for compliance) | `API_ERROR` + snapshot persisted, never fabricated | GATED (licensed rank source) |
| `web_search` | READ | `WebSearchService`: **Brave** (keyed, source URLs) → **DuckDuckGo answer box** (labelled low-fidelity fallback) → `GATED` | P1.8: with no `BRAVE_API_KEY` the response is `GATED`/`NO_RESULTS` carrying explicit "do not invent competitors" notes; with a key it returns real results with source URLs, persisted as verified web-research memory | **GATED (web-search key)** — provider layer real and honest; baseline FAIL 55 superseded |
| `get_reviews` | READ | **now** live GBP v4 review read (FD-15/16) | service-level live: 23 reviews, avg 5.0 | VERIFIED at service level; agent run GATED (real tenant plan expired) |
| `get_business_info` | READ | GBP Business Information v1 | direct live read HTTP 200 (title, phone, categories, website) | VERIFIED at API level; agent run GATED |
| `reply_to_review` | EXTERNAL_WRITE | honest stub ("not posted") | not called against Google | FAIL (OD-07); approval gate verified |
| `publish_post` | EXTERNAL_WRITE | honest stub, returns a draft | not called against Google | FAIL (OD-07); approval gate verified |
| `update_business_info` | EXTERNAL_WRITE | **none**: previously returned a fabricated "Tool executed successfully" | now `success:false, no execution handler` (FD-05) | FAIL (not implemented), now honest |
| `generate_image` | GENERATE | OpenAI DALL-E 3 | **not run** (paid call, no spend approval) | GATED (cost approval) |
| `send_notification` / `send_whatsapp` | GENERATE | mock | **excluded from sprint scope** | n/a |

## Policy enforcement: PASS 95
- Unit: `test/tool-policy-enforcement.spec.ts`. Covers grant allowlist, level ceiling (L0 < READ … L2 = EXTERNAL_WRITE), B10 consent, approval required, approval TTL and single use, foreign agent → deny, unknown tool → deny.
- Live: un-granted tools are invisible to the LLM. External-write tools are hidden without a GBP connection. A successful external write consumes its approval. The no-handler path no longer consumes it (FD-05).
- Regression specs added: `execute-path-gates.spec.ts` (6), `business-scope-interceptor.spec.ts` (4), `stale-task-reaper.spec.ts` (2).
