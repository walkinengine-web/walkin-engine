# WALKIN ENGINE — OLYMPIAN GBP GROWTH PLATFORM

> Complete build + strategy plan. Senior GBP/Local-SEO Manager × Lead Developer.
> Target: a SaaS where a client connects one Google Business Profile (via their
> Gmail), and autonomous AI runs every lever that pushes that GBP to the top of
> the local pack — differentiated per business type.

---

## 0. WHAT "OLYMPIAN LEVEL" MEANS HERE

A good tool executes a task. An Olympian platform **thinks like a top
local-SEO operator who never sleeps and scales to every client.** That is six
qualities, and each maps to a concrete system in this codebase:

| Quality | Concrete requirement in WalkIn | Status today |
|---|---|---|
| 1. Understands the business | Detect type/scale/area, build a strategy, confirm with owner | ✅ **built (§1 strategy brain)** — `classifyBusinessType` + `SEO_PLAYBOOKS` persist `businessType`, levers, keywords, cadence, kpi, confidence + source; live-verified 16/16 |
| 2. Plans, not just acts | 90-day roadmap + weekly sprints + daily priorities, auto-generated | ✅ **built (§1.4 forward plan)** — `Plan`/`PlanPhase`/`PlanItem` + `GbpPlanService`; deterministic `PLAN_TEMPLATES` per businessType drive a 3-phase (Foundation/Growth/Domination) 90-day plan; the daily cycle ensures the plan and reads its day-slice; surfaced in the dashboard. Live-verified: two different businessTypes produce different phases/levers/north-star |
| 3. Creates better content | Brand-voice, hook-first, local-signal posts & replies | ✅ **built (Quality 3, 2026-11-24)** — `BrandVoiceService`: a deterministic voice matrix (businessType + goal → tone; owner `brandVoice` override wins) + a pure content scorer (hook-first, local-signal, CTA, length, hard "no invented offer" flag) now gates the loop's auto-published posts — a draft below the bar is created as a DRAFT and held for owner review (`QUALITY_GATE`), never auto-published |
| 4. Acts proactively | Watches reviews/ranks/competitors, fires low-risk actions, alerts on the rest | ✅ **built (§2 autonomous loop)** — `GbpLoopService` closes OBSERVE→DECIDE→EXECUTE→LEARN→REPORT: Tier A (positive reviews, low-risk posts, profile-gap patches via v4 `PATCH` + `updateMask`, NAP citation observation) publishes auto, Tier B (negative reviews, offers, citation fixes) queues owner approvals; guarded by P0.1 plan gate + B10 consent + connected-GBP-only; live-verified 16/16 loop + 4 patch + 4 citation tests, guardrails live against dev API |
| 5. Learns | Per-client memory (what worked), cross-client patterns | ✅ **built (P1.7)** — tenant-scoped `BusinessMemory` is written (customer-provided facts, verified GBP/rank observations, sourced web research) **and read back into agent prompts** with per-fact source tiers (verified / customer-provided / estimated / AI-derived) |
| 6. Communicates like a pro | Client-facing updates in plain, branded, brief language | ✅ **built (P1.9 report + Quality-6 digest, 2026-11-24)** — reports generate from persisted verified data with per-section source + asOf + confidence; new `GET /reports/digest/:businessId` adds the plain-language layer: one headline, going-well / needs-a-look / next-steps / data-gaps, a 2–3-sentence branded `plainSummary`, and a tone (`building`/`steady`/`confident`) DERIVED from verified-signal coverage — a claim never appears without its number + source table, thin data never reads as confidence |

The whole plan below is: build 1→6 in dependency order, reusing the agent
catalog (31 agents after §3: 1 chief + 6 coordinators + 24 specialists),
the tool policy engine, the autonomous GBP cycle, and the approval/consent
gates that already exist. **We are not building a new engine — we are making
the existing engine smart, autonomous, and differentiated.**

---

## 1. STRATEGY LAYER — "THE BRAIN" (do this first; everything else adapts)

This is the differentiator. Same AI, different plan per client, driven by a
typed **Business Strategy Object**. Nothing downstream (posts, keywords,
citations, rank targets) should be the same across a plumber and a national
brand.

### 1.1 New data model
Add to `packages/database/prisma/schema.prisma` → `Business`:

```
businessType    String?   // HYPER_LOCAL | CITY_WIDE | STATE_WIDE | NATIONAL | ONLINE_ONLY
serviceArea     String?   // "Andheri West, Mumbai (~3km)"
primaryGoal     String?   // MORE_CALLS | MORE_VISITS | MORE_REVIEW_VELCITY | MORE_BOOKINGS | BRAND
customerType    String?   // B2C | B2B | BOTH
brandVoice      Json?     // { tone, formality, language, emoji, cta_style }
strategy        Json?     // the generated plan (phases, keyword set, cadence, targets)
```
Migration is additive; old tenants default to `HYPER_LOCAL` (safe).

### 1.2 Classifier agent (new)
New agent `BUSINESS_PROFILER` under INTELLIGENCE. Reads `Business` record +
connected GBP profile + website, emits the typed strategy object. Confidence
tiers:

- **HIGH** (industry + address unambiguous) → auto-fill, show the owner a
  "looks right?" confirm.
- **MEDIUM** → show editable fields, owner confirms.
- **LOW** (no GBP, no website) → owner answers 4 short questions.

Output feeds `Business.strategy` and drives every other agent's prompts.

### 1.3 Strategy templates (the SEO brain)
Codify 5 playbooks in `packages/shared/src/constants` so agents don't improvise
the strategy themselves:

| businessType | Priority levers | Keyword shape | Cadence | North-star KPI |
|---|---|---|---|---|
| HYPER_LOCAL | GBP completeness, citations/NAP, review velocity, "near me" | `category in area`, `emergency/24hr + area`, `near me` | 3 posts/wk, reply <1h | Local-pack #1–3 |
| CITY_WIDE | per-branch GBP, branch keywords, city guides | `category + city/branch-area` | 2/wk per branch | #1–3 per branch + city brand |
| STATE_WIDE | brand + multi-city citations, service-area pages | `category + state/region` | 1/wk + seasonal | top-3 brand + region |
| NATIONAL | website SEO primary, GBP secondary, backlinks/content | product/category, brand, comparisons | content engine | organic page-1 product terms |
| ONLINE_ONLY | product pages, schema, reviews on marketplaces | product terms | content engine | organic + conversion |

### 1.4 Forward plan object
Extend `GbpCycleService` (apps/api/src/autopilot/gbp-cycle.service.ts) to also
write a `Plan` row: 3 phases (Foundation / Growth / Domination), each a list of
`Recommendation` items with target + deadline + impact. The daily cycle
executes the day's slice; the plan is the *why*, not just the *what*.
Surface it in the client dashboard ("here's the 90-day game and today's move").

**Acceptance:** a fresh client gets a typed strategy + 90-day plan in one
agent pass; two clients of different `businessType` produce visibly different
keyword sets, cadence and targets.

**Done (2026-11-23):** `packages/database/prisma` migration
`20261122000000_add_forward_plan` (applied) → `plans` / `plan_phases` /
`plan_items`. `PLAN_TEMPLATES` in `packages/shared/src/constants` (one 3-phase
template per `BusinessType`, each item = lever + target + day + impact +
AUTO/APPROVAL autonomy, optional `closesRecommendationTitle` link).
`apps/api/src/autopilot/gbp-plan.service.ts` (`GbpPlanService`):
`ensurePlan` (idempotent; supersedes only when the businessType changed),
`getPlan`, `getDueItems` (the cycle's day-slice), `completeItem` (+ phase/plan
status rollup). Wired into `GbpCycleService.runCycle` (step 1b-ii) and
`GbpCycleResult.plan`; `GET/POST /autopilot/plan` on
`gbp-cycle.controller.ts`; dashboard `PlanSection` in
`apps/web/src/components/dashboard-overview.tsx` ("Your 90-day game" +
"Today's move"). Live-verified: HYPER_LOCAL vs NATIONAL → different
phases/levers/north-star (12 items each, days 0–87), rebuild idempotent,
cross-tenant read → 404/null, DB FKs clean, disposable smoke tenants
removed.

---

## 2. THE AUTONOMOUS LOOP (what actually moves the GBP)

Today the daily `runCycle` re-observes data but doesn't *act*. Olympian = a
closed loop that does:

```
OBSERVE (live GBP: reviews, ranks, profile) 
  → ANALYZE (strategy brain: what's the gap vs. the plan?)
  → DECIDE (which action, priority, risk level)
  → EXECUTE (low-risk auto; high-risk → approval + consent gate)
  → LEARN (record what happened, update memory + next plan)
  → REPORT (one-line to owner, weekly digest)
```

Concrete additions to the cycle, in order:

1. **Reviews** — pull live reviews, persist to `Review` table (see §2.1),
   classify sentiment, auto-draft reply, auto-post for positive / queue for
   negative (negative → owner approval, never silent).
2. **Content** — generate the day's post from the strategy cadence, create as
   DRAFT, auto-publish low-risk topics (tips/availability), gate offers/events.
3. **Profile** — close completeness gaps (services, attributes, hours,
   description with keywords) via the GBP write API.
4. **Citations** — for HYPER_LOCAL/CITY_WIDE: reconcile NAP across top
   directories (start with a fixed top-50 list; new module, §5).
5. **Learn** — after each execution, write the outcome to `businessMemory`
   and adjust the plan (e.g. "posts at 9am get 3× views → shift schedule").

### 2.1 The `Review` table has no writer (must-fix)
`requestReviewReply → publishReviewReply` reads the `Review` table, but nothing
ever persists reviews into it. Add `GbpReviewsPostsService.syncReviews(tenant,
business)` that stores `listReviews()` results (upsert by `externalId`), and
call it at the top of the cycle and on connect. Without this, the entire reply
pipeline is dead.

### 2.2 Two-tier execution (autonomy with guardrails)
Reuse the existing `ActionApproval` + `ToolPolicyService` + B10 consent:

- **Tier A — auto (no human):** profile completeness, positive-review replies,
  educational/availability posts, citation fixes. L1 agents.
- **Tier B — approval:** offers/events/promos, negative-review replies,
  price changes. L2 agents → owner one-click approve.
- **Never:** anything without recorded `automatedActionsConsent` (B10) →
  `ToolPolicyService` already denies external writes without it. Keep it.

**Acceptance:** with consent on + plan active, a connected GBP produces real
auto-published posts/replies in a day; a negative review lands as an
approval, not a silent post; a disconnected GBP never fabricates data.

**Done (2026-11-23):** `apps/api/src/autopilot/gbp-loop.service.ts`
(`GbpLoopService`) — the loop half of the daily cycle (§2.2 two-tier
execution). `runLoop(tenant, business)`:
1. **Guards (any trip ⇒ zero external writes):** P0.1 plan gate →
   `PLAN_NOT_ACTIVE`; B10 consent (`ConsentService.automatedActionsConsent`)
   → `CONSENT_REQUIRED`; `AutopilotService.hasGbpConnected` false →
   `DISCONNECTED` (nothing observed, nothing fabricated).
2. **EXECUTE Tier B first:** APPROVED `ActionApproval` rows (REVIEW_REPLY /
   POST_PUBLISH) get their publish executed via the existing
   `GbpReviewsPostsService` publish path, then `consume` + `verify`
   (no re-use; a failed publish keeps the row APPROVED for retry).
3. **DECIDE + EXECUTE reviews:** open Google reviews (no response, no draft)
   — rating ≥4 → Tier A: LLM-drafted reply (honest canned fallback when no
   provider key) → draft → auto-approve → publish; rating <4 → Tier B:
   draft ONLY (Review row stays unapproved) + PENDING `ActionApproval`
   (HIGH risk, draft + rating in `actionData`), deduped.
4. **CONTENT:** only when a CONTENT lever item is due in the plan's
   day-slice (`GbpPlanService.getPlan().today`), one auto TIP post per
   business per UTC day: LLM draft → `createPostDraft` → auto-approve →
   `publishPost`; success settles the driving plan item via
   `completeItem` (LEARN loop into the plan). No LLM ⇒ honest
   `CONTENT_UNAVAILABLE`, never invented copy.
5. **LEARN:** outcome written to `BusinessMemory`
   (`performance`/`last_loop_<day>`, AI_DERIVED, 30-day TTL); LLM tokens
   metered through `UsageService` (verified gpt-4o rates).
6. **REPORT:** one in-app `AUTOPILOT_REPORT` notification to the owner when
   anything happened; `AuditService` writes a redacted `AUTOPILOT_LOOP` event.

Wiring: step 1d of `GbpCycleService.runCycle` (after review sync, before
keywords) — loop failures are recorded, never break the cycle; `GbpLoopResult`
added to `GbpCycleResult.loop` + `emptyResult`; `POST /autopilot/loop/:businessId`
manual trigger on `gbp-cycle.controller.ts`; `AutopilotModule` now imports
Consent/Approvals/LLM/Usage (+ GbpReviewsPosts, already there);
`LLMProviderService.generateText` (new honest single-turn helper, no-key ⇒
`ok:false`). Missing reputation/posts agents degrade Tier B to "draft only"
— recorded, never faked.

**§2 item 3 — profile-gap writes (DONE 2026-11-23):** the GBP write-API
profile surface now exists. `GbpReviewsPostsService.patchProfileFields` does a
v4 `PATCH …/locations/{loc}` with an `updateMask` naming exactly the fields
written (website / primaryPhone / description) — never a whole-location
overwrite, never a field without a customer-provided value; empty inputs →
NOOP; same honest status contract as the review/content writes. `GbpLoopService`
`handleProfile` step acts only when a GBP_COMPLETENESS plan item is due today
*and* a real profile audit (COMPLETED/PARTIAL) shows gaps: it maps the
missing fields to customer-provided `Business` values and patches. Higher-risk
gaps (categories, hours, address) stay recommendation items, never auto-writes.
Honest no-ops: no audit → AUDIT_UNAVAILABLE, complete → ALREADY_COMPLETE
(settles the item), gaps with no customer value → NO_VALUES_FOR_GAPS. A
successful patch settles the driving plan item + records a memory fact
(LEARN).

**Verification (2026-11-23):** `apps/api/test/gbp-loop-honesty.spec.ts`
**16/16** (added profile: patch-applied, AUDIT_UNAVAILABLE,
ALREADY_COMPLETE, NO_VALUES_FOR_GAPS) and
`apps/api/test/gbp-reviews-posts-honesty.spec.ts` **added 4** for
`patchProfileFields` (NOOP / TOKEN_UNAVAILABLE / APPLIED-with-updateMask /
403→PERMISSION_DENIED). Full API suite **25 suites / 173 tests** pass, API
`tsc --noEmit` exit 0. Live smoke vs dev API: plan-active + consent-on +
**disconnected** GBP → `DISCONNECTED` (zero writes, no fabrication);
consent-off → `CONSENT_REQUIRED`. Disposable tenants removed.
**Remaining (gated):** real auto-patch on a *connected* GBP awaits owner
approval for one public test write (BLOCKERS.md B3/OD-07) — the loop will
execute it the moment a connected + consented + plan-active tenant exists.
**§2 item 4 — Citations / NAP reconciliation (DONE 2026-11-23):** the §5.4
module now exists as `apps/api/src/citations/`:
- **Schema:** `Citation` table (per business × directory; migration
  `20261123000000_add_citations`, manually applied + recorded). A `PLANNED`
  row is a baseline (expected NAP only); `LISTED`/`MISMATCH`/`NOT_LISTED`
  require a real observation — `observedNap` + `observedSource`
  (`checker:<provider>` or `owner`) + `observedAt`. No code path marks a row
  observed from a baseline alone.
- **Provider seam:** `CitationSource` interface + `CITATION_SOURCE` DI token,
  default `GatedCitationSource` (`isConfigured()=false`, zero external calls
  — same GATED-when-unconfigured pattern as P1.8 web-search / #7 CRM). A real
  directory checker swaps in via one `useClass` change.
- **`CitationsService`:** deterministic target selection from the curated
  `CITATION_DIRECTORIES` (HYPER_LOCAL/CITY_WIDE → IN tier-1; STATE_WIDE adds
  tier-2; NATIONAL → global tier-1; ONLINE_ONLY → none). `audit()` seeds
  baselines, re-classifies observed rows against the current expected NAP,
  and computes the consistency score **only over observed rows** (null when
  nothing observed — never fabricated). `confirmListing()` is the
  owner-observation path (the no-credentials way to record real data).
- **Loop:** `GbpLoopService.handleCitations` runs when a CITATIONS plan item
  is due today. GATED + zero observations → honest `GATED` action, item
  **stays PLANNED** (never settled on unobserved data). All observed
  consistent → item settled + memory fact (LEARN). Live mismatch/missing →
  one deduped Tier-B `CITATION_FIX` owner approval (findings in `actionData`);
  no L2 agent provisioned → findings recorded as `NO_AGENT`, owner can still
  confirm via the endpoint.
- **Endpoints:** `GET /citations/audit?businessId=…` +
  `POST /citations/confirm/:directoryId?businessId=…` (tenant-scoped;
  businessId via query param or body).

**Verification (2026-11-23):** new `apps/api/test/citations-honesty.spec.ts`
**8/8** (target determinism, GATED ⇒ null score, owner-observations drive
the score, phone/name normalization, foreign-row no-op, idempotent
baselines) + **4 loop citation tests** in `gbp-loop-honesty.spec.ts`
(GATED-not-settled, all-consistent-settles+LEARN, deduped Tier-B fix, no-op
when no item due). Full API suite **26 suites / 185 tests**, tsc exit 0. Live
smoke vs dev API: GATED audit (score null, 4 IN tier-1 targets), owner
confirm → justdial `LISTED` + sulekha `NOT_LISTED` → observed=2, score=50;
wrong NAP correctly classifies `MISMATCH` (the address exact-match engine
working, not a bug). Disposable tenants removed. **Gated (future):** a live
directory checker (provider API / owner data feed) replaces the Gated source
via the DI token — until then the owner-confirm endpoint is the real-
observation path.

**§2 item 1 — review sentiment classification (DONE 2026-11-25).** The plan's
review step says "classify sentiment, auto-post for positive / queue for
negative", but nothing ever wrote `Review.sentiment` (`syncReviews` persisted
`null`) and the loop tiered purely on rating — so a 5★ review whose *text* is
negative would get an auto "thank you for the kind words!" post (a
Definition-of-Done #3 violation: "a negative review never auto-publishes
without an owner tap"). Closed with two pieces:
- `apps/api/src/reputation/review-sentiment.ts` — `classifyReviewSentiment`:
  pure, LLM-free, high-precision lexicon (word-boundary single words +
  review-idiom phrases like "never come back" / "do not recommend").
  Deterministic verdict: neg>pos → NEGATIVE, pos>neg → POSITIVE, tie/zero →
  NEUTRAL (never a confident label from a wash); no text → no claim.
  `isAutoPostSafe` = zero negative hits. Error direction is safe by
  construction: a missed negative word leaves the owner as the backstop
  (Tier B draft), never a silent auto-post.
- Wiring: `syncReviews` persists `sentiment: <label>` +
  `sentimentSource: 'AI'` on create *and* update (the project's
  "not Google-provided" honesty tier — the report already labels AI-sentiment
  honestly). `GbpLoopService.handleReviews`: Tier A now requires rating ≥4
  **AND** `isAutoPostSafe(text)` — a high-star negative-text review is held
  as a Tier-B owner-approval (rating still carried into `actionData`);
  `draftReply` takes the derived label so a 5★-but-negative review gets an
  apologetic draft, not a "kind words" draft.

**Verification (2026-11-25):** `apps/api/test/review-sentiment-honesty.spec.ts`
**8/8** (no-text no-claim, exact positive/negative hits, tie→NEUTRAL, phrase
matching, word-boundary no false-positive, guard-trips-on-any-negative-hit)
+ new loop test **DoD#3 guard** (`gbp-loop-honesty.spec.ts`: 5★ "terrible,
never come back" → 0 published, 1 owner-approval, no silent post). Full API
suite **30 suites / 234 tests**, tsc exit 0.

---

## 3. AGENT ARCHITECTURE (reuse the 27 + add the missing four — §3 DONE)

Current: 1 chief (`WALKIN_AI`) + 6 coordinators + 20 specialists, 6
departments (packages/shared/src/constants). The chief delegates to a
coordinator via `dispatch_agent`; specialists execute tools. Good. Additions:

| New agent | Dept | Why | Tools |
|---|---|---|---|
| `BUSINESS_PROFILER` | INTELLIGENCE | §1 brain | get_business_info, web_search |
| `REVIEW_SYNC` | REPUTATION | §2.1 persists reviews | get_reviews (reads), write to Review row |
| `CITATION_BUILDER` | SEO | §2.4 NAP across directories | web_search, update_business_info (local dir) |
| `POST_SCHEDULER` | MARKETING | §2 cadence engine | publish_post, generate_content |

Wire new tools into `tool-registry` + `tool-policy` risk map (READ / GENERATE /
EXTERNAL_WRITE). Keep deny-by-default.

**Acceptance:** each new agent has a real handler, a policy tier, and a
persisted execution row (no "created a task but did nothing" — that was a
prior defect class; keep the `executeTask`-goes-through-queue invariant).

**§3 DONE (2026-11-25):** the four agents are now first-class — each maps to
ALREADY-BUILT capability, not an empty shell (the acceptance criterion):
- `BUSINESS_PROFILER` (INTELLIGENCE, L1, REASONING) → `get_business_info` +
  `web_search` (the §1 strategy brain's read half).
- `REVIEW_SYNC` (REPUTATION, L1) → `get_reviews` + new `sync_reviews`
  executor handler = the built `GbpReviewsPostsService.syncReviews` (persists
  live reviews + classified sentiment into the `Review` store the reply
  pipeline reads).
- `CITATION_BUILDER` (SEO, L1) → new `citation_audit` executor handler = the
  built `CitationsService.audit` (§5.4 NAP, GATED-honest) + `web_search`.
- `POST_SCHEDULER` (MARKETING, L2) → `generate_content` + `publish_post`
  (the §2 content cadence; publish stays approval-gated).

Wiring: 4 new `AGENT_DEFINITIONS` entries + 4 department-array additions
(`packages/shared`, dist rebuilt) → onboarding auto-seeds all 31 agents
(count 27 → 31, `onboarding-idempotency.spec.ts` updated); `agentTools` map
gets the 4 keys; `tool-policy` gains `sync_reviews` + `citation_audit` as
`GENERATE` (local mutation, deny-by-default intact); `ToolsModule` imports
`CitationsModule`; 4 skill-library entries so each agent loads a real
method (no "skills not found"); web copy no longer hardcodes a count.
**Verification:** 4 new handler tests in `execute-path-gates.spec.ts`
(sync_reviews persists via the service + honest no-business-context failure;
citation_audit runs the built audit on the tenant-scoped business + foreign
business → not-found, zero calls). Full API suite **30/238**, API + web tsc
exit 0.

---

## 4. WRITE PATH (GBP mutations) — already started, finish it

Done this session: `GbpReviewsPostsService` now targets the **v4** endpoints
that actually exist (the old v1 `mybusinessreviews`/`mybusinesscontent` hosts
404):
- review reply → live `reviewReplyUrl` Google returns per review (no invented URL)
- post → `mybusiness.googleapis.com/v4/.../localPosts` with `topicType`
- tests updated (12 passing)

Blocked: the **real** Dream Tails GBP refresh token is dead (`invalid_grant`)
and its access token lapsed — so no live write can complete until the owner
reconnects Google once. This is a credential gate, **not** a code gate. The
code is ready; it will publish the moment a valid token exists.

**Action needed from you:** reconnect Google Business for the pilot GBP in the
UI (one click) so the write path can be verified against the real account.
I will not fake a "published" state, and I won't run a live write to Google
without that.

---

## 5. NEW MODULES TO BUILD (in priority order)

1. **Strategy/Profiler** (§1) — highest leverage, small surface. 1 new agent +
   5 playbook constants + schema columns.
2. **Review sync** (§2.1) — unblocks the whole reputation pipeline. 1 method +
   cycle hook.
3. **Autonomous loop + tiering** (§2) — the actual product. Reuses cycle +
   approvals + consent.
4. **Citation builder** (§2.4) — ✅ **DONE (§2 item 4, 2026-11-23).**
   `citations/` module built: curated `CITATION_DIRECTORIES` target list
   (tiered, per business type), NAP audit, consistency score over observed
   rows only, GATED provider seam + owner-confirm path, wired into the
   autonomous loop. See the §2 item 4 record above.
5. **Per-client memory recall** — ✅ **DONE (P1.7).** `BusinessMemory` is written
   (onboarding customer-provided facts, verified GBP performance + rank
   observations, sourced web research) **and read back into agent prompts** with
   per-fact source tiers (verified / customer-provided / estimated / AI-derived).
   Cross-tenant reads are impossible by construction (a foreign `businessId`
   yields empty). Remaining idea: cross-client pattern aggregation, which is a
   genuine new feature and out of the validation sprint's scope.
6. **Competitor watch** — ✅ **DONE (§5.6, 2026-11-24).** New
   `apps/api/src/competitors/` module: `CompetitorWatchService.runWatch`
   diffs the top-3 seeded `Competitor` rows against our verified signals
   (synced Google review avg/count, observed tracked-keyword positions) and
   creates deterministic, provenance-carrying, PENDING `Recommendation`s
   for the gaps. Weekly cron (05:15 Sunday) sweeps tenants with seeded
   competitors; `POST /autopilot/competitors/watch/:businessId` triggers
   now. Honesty invariants: an unobserved competitor dimension is `null`
   (never "we lost" from empty data); keyword positions come only from
   `lastSyncStatus SUCCESS` rows (NOT_FOUND → null, not rank 101);
   competitor `source` provenance rides into every recommendation's
   evidence; existing PENDING recommendations with the same title win
   (dedupe). 9-test mocked honesty suite; full API suite
   **27 suites / 194 tests**, tsc exit 0. Live smoke vs dev API:
   DIFFED (our 4★/3 reviews vs a 4.9★/400 competitor) → 2 PENDING
   recommendations with `competitorSource: MANUAL`, dedupe on re-run (0
   new), memory fact + `COMPETITOR_WATCH` audit event written.

**Quality 6 — client-facing digest layer (DONE 2026-11-24).** The
"Olympian feel the owner actually sees" that was the last ⚠️ item:
`ReportingService.buildDigest(tenantId, businessId)` +
`GET /reports/digest/:businessId` (tenant-scoped, admin roles). It is a
plain-language brief synthesized from the **same** persisted verified
sources the P1.9 report already uses — no new numbers. Shape:
- one `headline`, `highlights` (what's going well), `attention` (what
  needs a look), `nextSteps` (the owner's own PENDING recommendations,
  priority-ordered), `dataGaps` (the honest inverse of every claim), a
  2–3-sentence branded `plainSummary`, and `limitations`.
- Every claim carries its verified number **and** its source table; a
  number that does not exist never lands in highlights/attention — it
  goes to `dataGaps`.
- `tone` (`building` / `steady` / `confident`) is **derived** from how
  many verified-signal groups exist (coverage), never asserted — thin
  data never reads as confidence.
- Rank claims come only from `OBSERVED` positions (a `NOT_FOUND`
  snapshot produces no "you're at position N" line, matching the §5.6
  and B1 rank invariants); profile/website/reputation claims come only
  from the matching persisted audits/reviews.

Honesty + polish: **12-test mocked suite**
`apps/api/test/report-digest-honesty.spec.ts` (empty → "building", zero
claims; rank-only-from-observed; tone-derivation; proper-noun casing in
the plain summary, so "Google" is not mangled to "google"). Full API
suite **28 suites / 206 tests**, tsc exit 0. Live smoke vs dev API:
empty business → `tone=building`, 3 named data-gaps, zero highlights;
seeding 2 reviews (4.0 avg) + a 55% profile audit + 1 PENDING
recommendation → `tone=steady`, 1 verified highlight, 2 attention
items, 1 owner next-step. Disposable tenants removed.

**Quality 3 — brand-voice model + content scoring (DONE 2026-11-24).** The
last ⚠️ on the Olympian table ("better content"): `apps/api/src/content/`
module — `BrandVoiceService` (pure, LLM-free, fully unit-testable) with
two halves:
- **`resolveVoice(business)`** — a deterministic curated matrix:
  `businessType` + `primaryGoal` → one of six fixed voices
  (warm_friendly / expert_authority / community_local /
  concise_professional / playful_memorable / neutral_default); an
  owner-supplied `brandVoice.tone` overrides it; an unclassified business
  falls back to `neutral_default` — never a fabricated voice.
- **`scoreContent(draft, voice, context)`** — scores a *candidate* post
  from real text measurements only: length-in-target, hook-first opening,
  local-signal (when the voice expects it), closing CTA (when the voice
  expects it), and a **hard "no invented offer/promo" flag**. Every 0–100
  value is computed from the actual text; an empty draft scores 0.

**Loop wiring** (`GbpLoopService.handleContent`): the content step now
resolves the voice, prompts the LLM with the voice's fragment
(`promptForVoice`), drafts the post, then runs `scoreContent` **before**
any auto-publish. A draft that clears the gate (and has no invented offer)
auto-published as before (owner already consented via B10); a failing
draft is created as a DRAFT, gets a `QUALITY_GATE` Tier-B action, is NOT
auto-published, and the plan item is NOT settled (it re-tries next run).
The scorer is the sole "publish or hold" decision-maker.

**Verification (2026-11-24):** new `apps/api/test/brand-voice-honesty.spec.ts`
**14/14** (voice matrix determinism, owner override + unknown-tone
fallback, offer-always-fails, empty-draft-scores-0, non-local-voice
vacuous-pass, plus two loop integration tests: offer draft held as
DRAFT with no settle; clean draft published + settled). Full API suite
**29 suites / 220 tests**, tsc exit 0. Live smoke (deterministic core, no
LLM tokens): voice matrix resolves correctly (HYPER_LOCAL→Warm & friendly,
unclassified→neutral_default, owner-override→"Owner voice"); a clean local
draft scores 100/100 passed, an invented-offer draft scores 30/100 failed
with the offer check red.

---

## 6. PRICING + TRIAL (grexa-aligned, free-tier provider)

Locked this session in `PLANS` (packages/shared) + billing:
- **7-day free trial** (FREE_TRIAL, `trialDays:7`) — full access, no card.
- **Discovery (STARTER):** ₹6,999 / 6mo · ₹9,999 / 1yr
- **Growth (GROWTH):** ₹15,000 / 3mo · ₹30,000 / 6mo · ₹60,000 / 1yr
- **Scale:** monthly, custom terms later.

Server prices the order from the chosen **term** (client only picks plan +
term; never the price). Payment webhook is the single source of truth for
activation; an under-payment records an invoice but does **not** grant paid
limits. Non-billable plans can't be "activated" by a stray webhook. Web panel
updated to plan→term selection. LLM/web-search stay on the free tier for now
(Brave key is the upgrade path later).

**Action needed from you:** confirm the two numbers above match what you'll
actually sell (I used grexa.ai's published Discovery/Growth terms).

---

## 7. THE LIVE PROOF (pilot on Happy Clean Pet Shop / Dream Tails GBP)

The connected GBP is `Dream Tails Pet Shop & Spa` (tenant
`cmwji40qb...`, Google `<pilot-gbp-owner-account>` — the happycleanpetsspa owner's
account). Verification sequence once the token is reconnected:

1. `syncReviews` → live reviews persist to `Review`.
2. Run cycle → profile gaps closed, day's post drafted.
3. Auto-reply one positive review (Tier A) → real Google post.
4. Queue one offer post as DRAFT (Tier B) → owner approves in UI → publishes.
5. Read back from Google (list reviews/posts) to confirm, honestly.

Every step is read-verified against Google; nothing is simulated. If a step
fails it surfaces as `API_ERROR` / `PERMISSION_DENIED`, never as a fake
success (that honesty invariant is already locked in tests).

---

## 8. PHASING + SEQUENCE

- **Week 1:** §1 (strategy brain + schema + profilers) + §2.1 (review sync).
  → A connected client gets a real differentiated plan and populated reviews.
- **Week 2:** §2 (autonomous loop + tiering) + §4 finish (reconnect token,
  live-write proof on the pilot GBP). → It acts on its own, safely.
- **Week 3:** §5.3 citations + §5.5 memory recall. → Compounding effect.
- **Week 4:** ✅ §5.6 competitor watch (built 2026-11-24 — see §5.6
  record) + ✅ client-facing digest/report polish (Quality 6,
  2026-11-24): `GET /reports/digest/:businessId` layers a plain-language
  brief (headline, going-well / needs-a-look / next-steps / data-gaps,
  branded `plainSummary`) on top of the P1.9 verified-data report; the
  tone (`building`/`steady`/`confident`) is derived from verified-signal
  coverage, never asserted, and no claim ships without its number + source
  table. See the Quality-6 record below.

Each week ends with a re-test: `npx tsc` clean, full jest green, and the pilot
GBP cycle producing a new, real, verifiable artifact.

---

## 9. DEFINITION OF DONE (Olympian, not demo)

- Two clients of different `businessType` produce **different** strategies and
  different 90-day plans from the same engine.
- With consent on, a connected GBP moves on its own: new review replied, post
  published, profile gap closed — all read-verified against Google.
- A negative review or a promo **never** auto-publishes without an owner tap.
- Disconnecting the token stops all Google writes immediately; no fabrication.
- A paid plan's limits activate only on a verified, correctly-priced payment.
- Every agent action persists a real execution row + audit event.

---

## 11. PRODUCTION HOSTING — BigRock VPS

BigRock.in is the target host (VPS). The repo already ships the full Docker
stack (`Dockerfile`, `Dockerfile.api`, `Dockerfile.worker`,
`docker-compose.yml` → postgres + redis + api + worker + web). On the VPS:

```
# 1. VPS sizing: 2 vCPU / 4 GB minimum (compose wants ~3 GB total memory
#    limits: api 1G + worker 2G + db/redis). BigRock VPS-2 (or equivalent).
# 2. Get on the box:
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
# 3. Clone + build:
git clone <repo> /opt/walkin && cd /opt/walkin
cp .env.example .env      # fill in production values (see checklist below)
# 4. Up:
docker compose -f docker-compose.yml up -d --build
# 5. Point your domain (e.g. app.walkinengine.in):
#    - A record → VPS public IP
#    - Caddy/Nginx reverse proxy :80/:443 → web:3000 + api:3001
#    - Let's Encrypt cert via `certbot` or Caddy `tls` (auto-renew)
```

Production `.env` checklist (must differ from dev):
- `NODE_ENV=production` → forces `CREDENTIAL_ENCRYPTION_KEY` (tokens encrypted
  at rest; without it the API refuses to boot — by design).
- `AUTH_SECRET` (strong, random ≥32 chars).
- `RAZORPAY_KEY_ID/SECRET` + `RAZORPAY_WEBHOOK_SECRET` — point the webhook at
  `https://<your-domain>/api/billing/razorpay/webhook`.
- `GOOGLE_CLIENT_ID/SECRET` + `GOOGLE_REDIRECT_URI=https://<your-domain>/api/auth/google/callback`
  (must exactly match the URI registered in the Google Cloud project
  `<your-gcp-project-id>`).
- `NEXT_PUBLIC_API_URL=https://<your-domain>/api` (build-time var — bake into
  the web image, rebuild after changing it).
- `USAGE_COST_PER_1M_TOKENS=6.25` (gpt-4o blended; keep the spend cap honest).

BigRock-specific notes: their VPS images default to Ubuntu LTS + UFW; open
80/443 only (never expose 5432/6379/3001 publicly — the compose files map
those to the host, so add a UFW rule denying them from the outside). Snapshot
the BigRock volume before `prisma migrate deploy`.

---

## 10. OPEN ITEMS FOR YOU

1. ~~Reconnect Google~~ — **done**: the Dream Tails connection is healthy
   (live read: 23 reviews, 5.0 avg via the app service).
2. **Pricing confirmed** — grexa term-based (Discovery 6999/9999,
   Growth 15000/30000/60000) + 7-day free trial; implemented & tested.
3. ~~"big roack"~~ — **clarified**: BigRock.in is the production VPS host.
   Section 11 covers it (no new code — the Docker stack is already built for it).
4. **Citations: India + global** — ✅ **shipped + consuming module built.**
   `CITATION_DIRECTORIES` in `packages/shared/src/constants` (13 India +
   12 global, tiered) **and** the citation builder module (§5.4,
   `apps/api/src/citations/`) that consumes it are both done — see the
   §2 item 4 record (GATED provider seam + owner-confirm path + loop
   wiring + 26/185 test suite).
5. **Tier-B approval channel** — in-app only for this release (WhatsApp out
   of scope per sprint).
6. **Live write** — ✅ **harness built (`tools/gbp_write_test.ts`), owner-gated.**
   Drives the real `GbpReviewsPostsService` (scope / token-refresh (P0.3) /
   two-step draft→approve→publish all intact). **Read-only by default**:
   lists live reviews + posts (new `listPosts` v4 read-back, 5-test honesty
   suite) and prints a preview; writes only run with `WRITE=1 CONFIRM=<tenant>`,
   and the harness refuses synthetic (`walkin.test`/`example.com`/`test.io`)
   tenants. After a write it READS BACK from Google (review `response`
   field, post id in `listPosts`) and reports VERIFIED/NOT honestly. Dry-run
   verified 2026-11-25 against the real connected GBP: reads returned an
   honest `API_ERROR 401` (the stored OAuth token is expired → refresh 400),
   **0 writes, 0 fabrication**. Remaining gate = the live 2xx success path
   (a healthy token / re-auth, then one approved controlled public write).

Tell me which week-1 items to start and I'll build them on this codebase.
