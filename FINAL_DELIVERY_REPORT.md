# WALKIN ENGINE — FINAL DELIVERY REPORT

> Authoritative, delivery-oriented summary. Last updated 2026-05-13.
> For the full 27-agent tool-capability matrix and deep per-module notes, see
> `WALKIN_ENGINE_GBP_SEO_IMPLEMENTATION_REPORT.md` (§A–R). For resumable
> progress, `IMPLEMENTATION_STATUS.md`. For external gates, `BLOCKERS.md`.
>
> Standing honesty rule applied throughout: when a dependency is unavailable we
> show an honest state (Not Connected / API Access Required / Data Unavailable /
> Provider Not Configured / Insufficient Data / Last Sync Failed / Permission
> Required) — **never** a fabricated value, and an internally calculated score is
> **never** presented as a Google-official score.

---

## 1. What was built (implemented capabilities)

- **NestJS 10 monorepo API** (`apps/api`) + **Next.js dashboard** (`apps/web`,
  App Router) + `@walkin/shared` (27 agent definitions) + `@walkin/database`
  (Prisma schema + seed). Both compile clean (`tsc` EXIT=0, verified this session).
- **GBP v1 integration** (read-only, live) — business profile, performance,
  reviews metadata. Live-verified on a real connected location.
- **GBP Reviews/Posts write path** (#6) — `GbpReviewsPostsService` + controller:
  the MyBusiness scope check (single source of truth), fetch-based token refresh
  that persists the rotated token and never logs it, review listing with a
  named honest-status model, and a strict two-step approval gate for review
  replies and posts (agent/draft paths can only *request*; only an approved
  row can publish; unapproved publish makes zero Google calls). Live-
  verification credential-gated (B3).
- **27-agent workforce** seeded + **real orchestration**: `WALKIN_AI` (chief)
  carries a bounded `dispatch_agent` tool backed by `OrchestratorService`,
  enqueuing genuine `task` rows (`type:'orchestrated'`, `parentTaskId` set,
  `orchestratorDepth:1`) that the BullMQ `TaskProcessor` runs through the full
  AgentExecutor → LLM → tools path. Bounded: depth-1 children can't recurse,
  ≤5 codes/call, per-run budget, plan-gated, unknown codes rejected.
- **Local rank + geo-grid** with a licensed, compliance-clean path (below) plus
  a dev-only browser fallback that is **off by default**.
- **Honest audit/health/recommendation/sync pipeline** (`gbp-audit` module):
  profile/website audits, WalkIn-calculated health score, approval-gated
  recommendations, idempotent + backoff sync jobs.
- **Dashboard outcome-view** that hides the agents and shows results: health
  score (labeled "not a Google score"), "needs your approval" recommendations,
  and an honest rank-availability line.

## 2. Verified agent workflows (evidence, not assumption)

- **Chief tool-choice is OBSERVED live**, not just unit-tested. The contained
  probe `tools/llm_toolchoice_probe.ts` drove the **real** LLM provider
  (`deepseek-reasoner`) + the **real** `dispatch_agent` schema through a
  recording executor (no worker enqueued, no DB touched). Result: WALKIN_AI
  chose `dispatch_agent` (2 calls) and authored a real, policy-conscious
  workstream brief. The probe also exposed a genuine defect — the tool schema's
  example advertised a non-existent agent code (`REVIEW_MANAGER`), which the
  orchestrator's unknown-code guard would reject; the example was fixed to
  `["REVIEW_MANAGEMENT", "LOCAL_SEO"]` and the re-run now emits valid codes.
- **Children completion** rides the existing queue/processor path, which is
  unit-locked in the test suite (§4). This is the one step not re-run live
  here.

## 3. Working integrations

| Integration | Status | Evidence |
|---|---|---|
| GBP v1 (read-only) | ✅ LIVE | `tools/gbp_live.cjs` → HTTP 200, real location |
| LLM (DeepSeek) | ✅ LIVE | `deepseek-reasoner`/`deepseek-chat` serve the agents; probe §2 used the real client |
| DuckDuckGo web search | ✅ works | `web_search` tool |
| DataForSEO rank | ⚠️ configured, NOT authorized | last sync HTTP 401 Not Authorized; SERP/local modules 404 on this tier |
| Google Maps key | ❌ INVALID | `REQUEST_DENIED` |
| Semrush DfD | ⚠️ no entitlement | key authenticates but every DfD table → 400 "query type not found" |

## 4. Tests + results

- **Jest (unit, mock-driven):** `apps/api/test/` — **10 suites, 66/66 passing** (incl. `integration-secret-masking.spec.ts`, `tool-policy-enforcement.spec`)
  (orchestrator bounds/depth/plan-gate, autopilot `isPlanActive` branches,
  local-rank snapshot honesty, **licensed `DataForSeoLocalProvider` geo-grid
  honesty** — position never fabricated, 401/404/API-failure → precise errors
  so grid cells mark ERROR, onboarding idempotency, tenant-isolation guard
  ordering, **GBP Reviews/Posts write-path honesty** — no fabricated reviews/
  ratings, unapproved publish makes **zero** Google calls, token refreshed but
  never logged, **CRM/Notification labeled-mock providers** — self-label as
  mock, persist only real tenant-scoped rows, never fabricate a delivery).
  Run command + coverage limits in `TEST_RESULTS.md`.
- **Live LLM tool-choice probe:** `tools/llm_toolchoice_probe.ts` → `OBSERVED`
  (exit 0).
- **Honesty invariants the tests lock down:** never fabricate a rank;
  **never auto-publish** (GBP write path is approval-gated, zero Google calls
  without an approved row); tenant isolation via JWT (both guards neutralize a
  foreign-tenant header); no row duplication on re-onboarding.

## 5. What was added this session (the licensed rank provider, backlog #5)

- `apps/api/src/seo/rank/dataforseo-local.provider.ts` — a **licensed,
  location-aware** provider implementing the existing `LocationAwareSerpProvider`
  slot against DataForSEO's local/maps endpoint, reusing the same
  `DATAFORSEO_LOGIN/PASSWORD` (no new secret to manage).
- `geo-grid-provider-wiring.ts` now **prefers the licensed provider** over the
  dev-only browser scraper; `rank-check.service.ts` `getProviderStatus()` now
  reports the geo-grid honestly (available-when-configured, live entitlement
  unconfirmed) instead of "FEATURE NOT IMPLEMENTED".
- 6 new unit tests. Honesty: a non-observed outcome returns `position=null`
  (`notFound=true`), and every authorization/transport failure **throws** so the
  geo grid marks the cell ERROR — never a contradictory "observed-but-errored"
  cell, never an invented rank.
- **Live verification remains credential-dependent**: the DfS account is not
  authorized for the SERP module (401), so the 2xx success path has not been
  exercised live. Until then, rank answers "Rank Data Unavailable" and geo-grid
  cells render honest UNAVAILABLE/ERROR.

## 6. Credential-dependent features (blocked on external gates, B1–B4)

- **B1 — Rank/geo-grid data.** Adapter is built; still needs a DfS account
  authorized for the SERP/local modules (or a valid Maps key, or Semrush DfD
  entitlement).
- **B2 — GBP token refresh.** The client id/secret that owns the stored refresh
  token (refresh → 401 `invalid_client`). Cached access token was valid to
  2026-11-17; on lapse the UI reports "reconnect", never fabricated data.
- **B3 — GBP Reviews/Posts host + scope not authorized for this account.** The
  **write path is BUILT** (`GbpReviewsPostsService` + controller: scope check,
  token refresh never logged, review listing, two-step approval-gated
  reply/post publish; unapproved publish = zero Google calls) with an 11-test
  mocked honesty suite. But live verification is gated: the MyBusiness scope +
  the Reviews & Content APIs must be enabled on a Google Cloud project owned by
  the correct client, and the reviews/content hosts could not be verified live
  this session (WebSearch/WebFetch returned empty/404), so the adapter degrades
  to a named honest state until an authorized project connects. Agent
  `get_reviews`/`reply_to_review`/`publish_post` tools stay documented honest
  stubs (I will not point them at hosts I could not verify live). Hosts are
  overridable via `GBP_REVIEWS_API_BASE`/`GBP_CONTENT_API_BASE`.
- **B4 — CRM/notification provider (not live-verified).** #7 builds the
  provider-independent seam (`CrmProvider`/`NotificationProvider` + a clearly-labeled
  mock that persists real tenant-scoped `CrmLead` / in-app `Notification` rows), wired
  into `ToolExecutor`. No external CRM or channel provider is configured
  (`isConfigured()=false`, `live=false`), so `create_lead` / `send_notification` /
  `send_whatsapp` honestly report "mock — no external delivery." A real provider is a
  single DI-binding swap; that swap is the live-verification gate.

## 7. Unsupported / deliberately not done

- No unauthorized Google Search/Maps scraping. The browser Maps scraper exists
  only as a **dev-only, off-by-default** opt-in (`LOCAL_RANK_BROWSER_OPT_IN`)
  for troubleshooting; production rank must come from a licensed provider.
- No auto-publish without the configured permission + approval policy; no
  internal score labeled as Google-official; no fabricated ranks, reviews,
  competitors, or SEO scores.

## 8. Exact launch instructions

```bash
# 1. DB (Postgres) — localhost:5432, user walkin / pass from your environment (DATABASE_PASSWORD) / db walkin_engine
#    (Prisma schema already applied; confirmed tables exist, no migration needed)

# 2. Build the API
cd "E:/N GBP/apps/api"
node ../../node_modules/typescript/bin/tsc -p tsconfig.json      # EXIT=0

# 3. Run the API (base path has NO /api prefix)
cd "E:/N GBP/apps/api" && node dist/apps/api/src/main.js
#    health: curl http://localhost:3001/health  -> 200

# 4. Frontend
cd "E:/N GBP/apps/web" && node ../../node_modules/next/next dev  # http://localhost:3000

# 5. Tests (mock-driven, no credentials needed)
cd "E:/N GBP/apps/api" && node ../../node_modules/jest/bin/jest.js --config jest.config.js   # 66/66

# 6. Live tool-choice probe (needs the live DeepSeek key in .env)
cd "E:/N GBP/tools" && node ../node_modules/tsx/dist/cli.mjs llm_toolchoice_probe.ts         # OBSERVED

# 7. E2E customer journey (#9) — full path against the live API, honest matrix
cd "E:/N GBP" && node tools/e2e-journey.mjs     # 6 REAL rows + 1 GATED stage, 0 fabricated
```

To enable the licensed rank path, set `DATAFORSEO_LOGIN`/`DATAFORSEO_PASSWORD`
in the API's `.env` (names only in `.env.example`; the real values stay in the
env, never in source). The geo-grid provider will report available-when-configured
and produce honest cells once the DfS account is authorized for the module.

## 9. Honest production-readiness assessment

- **Working end-to-end today, with credentials in place:** onboarding, the
  agent/agent-orchestration loop (tool-choice observed live + children
  completion unit-locked), GBP read-only fetch, the LLM channel, the
  dashboard outcome-view, and the audit/health/recommendation/sync pipeline.
- **Not yet production-ready on data:** rank/geo-grid (needs a licensed,
  authorized provider — B1), GBP reviews/posts (B3), and CRM/notifications
  (B4) all currently answer with honest "unavailable"/mock states rather than
  real data. GBP token refresh is degraded (B2).
- **Conclusion:** the product is a coherent, honest, test-backed scaffold
  where the core customer journey (register → onboarding → GBP connect →
  autopilot agent cycle → dashboard outcomes) runs on real, available data and
  degrades honestly where it does not. It is **not** "production-ready" in the
  sense of serving every capability on live data today — that requires the
  four external gates in §6 (an authorized rank provider, the correct GBP OAuth
  client, enabled GBP review/post scopes, and a chosen CRM/notification
  provider). No capability has been falsely declared complete; every gap is
  either gated (documented) or mock-labeled (documented).
- **The full customer journey is exercised end-to-end** by `tools/e2e-journey.mjs`
  (#9): register → plan → onboarding → GBP connect → agents/tasks → authorized
  execution → verification → reporting, against the live API. It prints an honest
  completion matrix (**6 REAL rows + 1 GATED stage, 0 fabricated**): the one gated
  stage is the live-GBP-data cycle, which with fake Google creds correctly refuses
  to invent ranks/health/reviews and degrades to `NONE / FAILED / INSUFFICIENT_DATA`.
  Mocked integrations are **not** counted as real completion.

## 10. Staging release hardening (this phase)

Security (P1):
- **Runtime agent permission enforcement.** New `apps/api/src/tools/tool-policy.service.ts`
  gates **every** tool execution in `ToolExecutor.execute` (the single choke point
  shared by the LLM tool-loop and agent executor). Deny by default, checked in order:
  bound agent → tenant/business ownership → agent active → granted-tool allowlist →
  tool risk class vs `Agent.permissionLevel` (L0_READ<L1_GENERATE<L2_EXECUTE<
  L3_RESTRICTED) → external-write approval. External-write tools (`publish_post`,
  `reply_to_review`, `update_business_info`) require L2_EXECUTE **and** a live
  `APPROVED` `ActionApproval` row; otherwise the call is denied with
  `PERMISSION_DENIED`/`APPROVAL_REQUIRED` **before** any side-effecting handler runs.
  Unknown tool names are denied (default deny). `agentId` is threaded through
  `llm-provider` → `toolExecutor.execute`. Locked by
  `test/tool-policy-enforcement.spec.ts` (11 tests: unauthorized writes, cross-tenant,
  approval bypass, permission escalation, un-granted/unknown tool, no-agent, inactive).
  Seeded L2 agents keep their existing tool calls; sub-L2 agents gain no external-write
  capability.

API production build (P2):
- Root cause of the failing `nest build` (webpack): a stale **deep relative import** in
  `src/llm/llm-provider.service.ts`
  (`'../../../../packages/shared/src/types/agent-execution'`) dragged a package *source*
  file into the API program, lifting tsc's inferred rootDir to the repo root and forcing
  webpack to bundle a server app (terminus's optional ORM peers + mapbox pre-gyp → 20 errors).
  Fixed by importing `@walkin/shared` (like every other file). `nest-cli.json` now uses the
  standard **tsc builder** (`webpack` removed; no `.graphql` assets exist). `npm run build:api`
  exits 0 and emits flat `apps/api/dist/main.js` matching `package.json` (`main: dist/main.js`,
  `start:prod: node dist/main`). Validated: `node dist/main.js` boots, `/health` → 200.
- `Dockerfile.api` / `Dockerfile.worker` / `Dockerfile` corrected: dropped the nonexistent
  `build:packages` script, the stale `dist/apps/api/main` nested paths and the missing `/app/prisma`
  copy; now build `@walkin/shared`, `prisma generate --schema packages/database/prisma/schema.prisma`,
  `build:api`, and run `node apps/api/dist/main` (copies the shared package + node_modules for
  runtime resolution). Note: a full `docker build` was **not** executed here (no Docker in this
  environment); the artifact + entrypoint were validated by running the built output directly.
- Root `db:generate` script now passes `--schema packages/database/prisma/schema.prisma`
  (was relying on a default location that doesn't exist).

Staging deployment readiness (P3):
- Added `docker-compose.staging.yml` + `.env.staging.example`: a **fully isolated** staging stack
  (own network `walkin-staging`, own DB name/volume `walkin_engine_staging`, own redis volume,
  own passwords, its own OAuth client + staging-registered `GOOGLE_REDIRECT_URI`). All staging
  secrets are `:-?` **required** variables with no production defaults/fallbacks, so a missing
  secret fails startup rather than silently pointing at prod. Staging never references prod
  resources (no shared network, volume, password, or OAuth client).

External integration verification (P4):
- Added `docs/INTEGRATION_CREDENTIALS.md`: per-blocker B1–B4 credential checklist + a
  "authorized-credentials-only, 2xx-or-stay-GATED" verification procedure referencing the real
  probe tools. **B1–B4 all remain GATED** — no external authorization was provided this phase and
  no fake credentials were used to claim live success.

Security findings / secret handling:
- `.env.example` previously shipped the **live Google client secret + client id + project id and
  Razorpay test key/secret**; scrubbed to placeholders (standing rule: examples carry names only).
- Integration credential read-boundary masking (from the prior audit) remains in place.
