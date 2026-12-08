# LLM Provider Diagnostic (U3)

Date: 2026-11-18 · Environment: local dev (`apps/api` via `ts-node`, Postgres :5432, Redis :6379)
Secrets were never printed. Fingerprints show the first 4 and last 4 characters only.

## Verdict: U3 is RESOLVED for the configured provider (OpenAI). DeepSeek is still invalid but not in use.

| Provider | Key fingerprint | Live probe (1 minimal completion) | Used by the app? |
|---|---|---|---|
| OpenAI | `sk-p…L40A` (len 164) | **HTTP 200**, model `gpt-4o-2024-08-06` | **Yes**: `LLM_PROVIDER="openai"` |
| DeepSeek | `sk-6…d4e6` (len 35) | **HTTP 401** `authentication_error`: "Your api key ****d4e6 is invalid" | No, after the fixes below |
| Anthropic | `sk-a…-key` (len 29) | not probed; the value is a placeholder | No code path uses it for agents |
| OmniRoute | `your…-key` (len 21) | not probed; placeholder | `omni-route.provider.ts` only, not on the agent path |
| BroCode (`BROCODE_*`) | present in `.env` | not probed | **Not read anywhere in `apps/api/src`.** The value also contains spaces, so it does not look like a valid key. |

Command: `node tools/llm_diag.mjs` prints masked fingerprints and HTTP statuses. Exit 0.

## Root cause of the historical 401
1. The DeepSeek key ending `…d4e6` is rejected by DeepSeek (401). That is the 401 recorded in earlier reports.
2. `LLMProviderService.getProviderKind()` honours `LLM_PROVIDER`, which is now `openai`, and the OpenAI key is valid. Agent runs therefore succeed.
3. **Three code paths ignored `LLM_PROVIDER` and still pointed at DeepSeek** (fixed, see FD-01 and FD-04):
   - Every `AgentExecution` row was stamped `provider=DEEPSEEK, model=deepseek-chat` even though OpenAI served it. That is false observability.
   - The `generate_content` tool always called DeepSeek, so it would 401 on every content task.
   - The legacy inline `POST /tasks/:id/execute` path also hardcoded the DeepSeek label (path removed, FD-02).

No credentials were invented, no responses were faked, and no provider was switched silently. OpenAI was already the explicitly configured provider.

## Controlled real model requests (evidence)
- 27/27 agents run through the real queue, AgentExecutor, OpenAI and tools path. Every row reads `OPENAI/gpt-4o` with real token counts (342–1,611 tokens each). See `AGENT_BY_AGENT_TEST_REPORT.md`.
- `AI_EXECUTION` usage rows are now written. For example, task `cmwlxyzu…` recorded 1,431 tokens. Earlier reports said "metering silent because of U3"; that is no longer the case.

## Configuration still needed (not secrets in chat)
| Item | Why | Action |
|---|---|---|
| `USAGE_COST_*` (P0.2 — RESOLVED this phase) | The old flat `0.1` USD/1M understated gpt-4o spend ~25–100×. Now input/output-aware: `UsageService` costs from real `prompt_tokens`/`completion_tokens` at verified gpt-4o list rates ($2.50 in / $10.00 out per 1M; `VERIFIED_MODEL_RATES`), blended fallback `6.25`. The task processor records input+output token counts on each `AgentExecution` + `UsageRecord`. Per-tenant `USAGE_HARD_SPEND_PER_DAY` and a new global `USAGE_GLOBAL_SPEND_PER_DAY` platform cap both enforced in `checkQuota`. Overridable via env; rates are list prices, not negotiated. | Done — `usage.service.ts`, `task.processor.ts`, `llm-provider.service.ts`; tests in `usage-metering.spec.ts`. |
| DeepSeek | The key is invalid | Rotate it in the DeepSeek console, or delete `DEEPSEEK_API_KEY`. |
| `ANTHROPIC_API_KEY`, `OMNIROUTE_API_KEY`, `BROCODE_*` | Placeholders or unused | Remove them, or wire them deliberately. Not needed for this release. |
| Transient LLM errors | `executeAgentRun` returns `success:false` instead of throwing, so Bull never retries a 429 or 5xx | Open item OD-08 |
