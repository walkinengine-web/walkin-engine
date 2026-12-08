# Customer Beta Test Plan — WalkIn Engine (Closed Paid Pilot, post-closure)

Purpose: a small, supervised pilot (≤5 businesses, real owners, paid onboarding
by support) that verifies the launch path end-to-end with honest labeling of
every gated stage. **Not** a public self-serve launch — see
`FINAL_GO_NO_GO_REPORT.md`. Updated for the closure phase: B5 (approvals), B6
(metering/quotas), B7 (billing UI + webhooks), B8 (consent/legal), B9
(backup/DR), B10 (Google gate) are all implemented + tested; remaining entries
are external-credential gates (B1–B4, U1–U3).

## Entry criteria (must all hold before inviting a customer)
1. `AUTH_SECRET` set; production fail-fast on missing secret verified.
2. Global throttler live (60 req/min/IP; 429 observed) + `/health/dependencies`
   reporting (Redis/queue up-down both verified).
3. **B6 quotas live:** `maxBusinesses` (4th → 400 "Upgrade your plan"),
   `maxAgents`, `maxTasksPerDay`/`maxApiCallsPerDay` gates + hard daily AI
   spend cap (`USAGE_HARD_SPEND_PER_DAY`) — verified in `test/usage-metering.spec.ts`
   and `test/business-limit.spec.ts`; agent limit 400 observed live.
4. **Valid LLM credentials (U3):** every agent task currently fails at the LLM
   call with `401 invalid API key` (the configured DeepSeek key is rejected).
   A pilot needs a working LLM key or no agent work runs — this is now the top
   pilot prerequisite.
5. **B8 consent captured at onboarding** (required ToS/Privacy/Pilot
   checkboxes + optional express automated-actions consent; recorded as an
   Event-trail; opt-out in Settings).
6. **B10 Google decision recorded per pilot customer:** customer-owned
   per-client project/OAuth (compliant), or the disclosed read-only interim
   (paid GBP connect is 403-blocked unless `GOOGLE_GBP_SHARED_PROJECT_OPT_IN=true`).
7. **B7 payment:** Razorpay live keys + one real `payment.captured` + one real
   refund observed (U2) — or support-manual activation for the pilot, with the
   checkout UI showing its honest "support-managed" state on demo keys.
8. **B9 backup:** 15-min dumps running + a restore drill passed (last drill:
   full row parity — BACKUP_DRILL.md).

## Simulation scripts (already built — run per pilot customer, record output)
- `node tools/launch-sim.mjs` — individual-customer + agency flow, stage-labeled
  (REAL/GATED/FAILED/VERIFIED). Re-run and diff against baseline: the GATED data
  stages may become REAL only when authorized credentials exist; anything else
  changing is a regression.
- Browser golden path: `node tools/dashboard-browser-verify.mjs` (0 CORS
  failures, 0 uncaught JS, no fabricated data states).
- `node tools/e2e-journey.mjs` — 6 REAL + 1 GATED honesty matrix.

## Test cases (numbered for the pilot runbook)

### Independent customer
| # | Case | Pass |
|---|---|---|
| C1 | Signup → onboarding (plan + consent chosen) | tenant+business+subscription rows; consent `CONSENT_GRANTED` Event recorded |
| C2 | Payment (or support-enrolled) | subscription `ACTIVE`, period correct; webhook (if paid) resolved a real tenant |
| C3 | Connect GBP (customer-owned) | row `CONNECTED`; live read returns their real location (no fake data). Paid plan via shared project → 403 unless opt-in (B10) |
| C4 | First audit + health score | real score from their profile, or honest `INSUFFICIENT_DATA` — never invented |
| C5 | Agent recommendation | recommendation rows with approval state |
| C6 | Approve → execute → verify | **B5 workflow exists** (`/approvals` + approve/execute/verify): PENDING→APPROVED→EXECUTED→VERIFIED, re-execute blocked, cross-tenant 404. Automated GBP actions additionally require the customer's recorded consent (B8) |
| C7 | Report | report row readable in dashboard |
| C8 | Cancel subscription | `CANCELLED`, `cancelAtPeriodEnd`; access stops at period end (`isPlanActive`); expiry sweep → EXPIRED |
| C9 | Data erasure | `DELETE /users/me` + (admin) `DELETE /tenants/me` cascade clean |

### Agency (multi-business tenant)
| # | Case | Pass |
|---|---|---|
| A1 | Create N client businesses within plan limit | N+1th → 400 "Upgrade your plan" (limit enforced, live-verified) |
| A2 | Isolation | business A token → business B id = 404 (cross-tenant 404 VERIFIED in sim) |
| A3 | Per-business integrations + cycles | each cycle scoped to its own business (tenant-scoped queries) |
| A4 | Plan upgrade lifts the cap | limits update via `tenants` plan change; next create succeeds |

## Cost / abuse guard
- **B6 metering now live-enforced:** per-task quota + hard daily spend cap gate
  execution; `AI_EXECUTION`/`RANK_CHECK`/`MESSAGING` rows accumulate in
  `usage_records`. Support watches `GET /billing/usage` + the daily spend cap
  (`USAGE_HARD_SPEND_PER_DAY` default $10) — no more manual tokensUsed tallying.

## Exit / incident criteria
- Any cross-tenant read/write, any fabricated data state, any unthrottled
  endpoint, or a GBP automated action without recorded consent/approval →
  **stop onboarding new pilots**, open a P1.

## Honest labeling rule
Every pilot-facing screen that depends on B1–B4 must show its gated state
("Rank Data Unavailable", "Google connection required", "Mock — no external
delivery"). Never present a mock/gated state as a live result.
