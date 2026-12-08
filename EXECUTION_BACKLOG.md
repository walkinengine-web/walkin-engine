# WALKIN ENGINE — EXECUTION_BACKLOG.md

> Live backlog, prioritized per the autonomous directive (§3 order). Top = next to do.
> Evidence links in `IMPLEMENTATION_STATUS.md` and `BLOCKERS.md`.

## 2026-12-04 session — §10 POST_SCHEDULER made real (scheduled GBP posts now publish)

The last concrete plan gap that was *in-control and not working*: the platform
plan lists `POST_SCHEDULER` as a real agent and E2E scenario #3 promises
"AI schedules post → auto-publishes → performance tracked" — but SCHEDULED
posts sat in the DB forever (no executor, no cron; `marketing.publishPost`
only flipped a local status for GBP posts, never touching Google). Built:

- **`apps/api/src/autopilot/post-scheduler.service.ts`** (new
  `PostSchedulerService`, the real POST_SCHEDULER executor) —
  `publishDue(tenantId, businessId?)`:
  - guardrails first (same contract as the §2 loop): P0.1 plan gate →
    `PLAN_NOT_ACTIVE`; B10 consent → `CONSENT_REQUIRED`; per-business
    `hasGbpConnected` → `DISCONNECTED` (a mixed-connection tenant still
    publishes its connected businesses; any trip = zero Google calls).
  - due `SCHEDULED` GBP posts (`scheduledAt <= now`, platform `GBP|GOOGLE`):
    **low-risk topics** (STANDARD/UPDATE/availability) → Tier A auto-approve +
    the REAL v4 `GbpReviewsPostsService.publishPost` write; **high-risk**
    (OFFER/EVENT/PRODUCT) → Tier B PENDING `ActionApproval` (deduped per post;
    the loop's existing executor publishes it after the owner taps) — never
    silent; no provisioned `GBP_POSTS` agent → honest `NO_AGENT`.
  - a failed publish marks the row `FAILED` + the real Google status (never
    `PUBLISHED`, never retried by the sweep); REPORT notification +
    `POST_SCHEDULER` audit event (loop's pattern).
- **`apps/api/src/autopilot/post-scheduler.cron.ts`** (new) — every 15 min,
  `sweepAllTenants()` publishes every due SCHEDULED GBP post across tenants.
- **Wiring:** both in `AutopilotModule` (providers + export; `ScheduleModule`
  already forRoot'd there); `MarketingModule` now imports `AutopilotModule` so
  `POST /marketing/posts/:postId/publish` routes GBP/GOOGLE posts through the
  real v4 publisher (`PostSchedulerService.publishOne` — owner = approval)
  instead of the local status flip; non-GBP posts keep local-only publish.
  New manual trigger `POST /autopilot/posts/publish-due/:businessId`
  (tenant-scoped, admin roles) on the existing `GbpCycleController`.
- **The owner-approval surface (plan §3.3.1 "client approval" + the Tier-B
  hand-off):** the Tier-B queue above only works if the client can actually
  tap it — and there was no UI for it (the Action Center only listed tasks;
  `GET /approvals` had no consumer). Added:
  - `apps/web/src/components/action-center.tsx` — a "Needs your approval"
    card on top of the activity table: lists PENDING `ActionApproval` rows
    (`GET /approvals?status=PENDING`), shows the action + risk + reason, and
    Approve/Reject → `POST /approvals/:id/approve|reject`. Approving a
    `POST_PUBLISH` row is what lets the loop publish the post to Google.
    The approvals fetch degrades to "no pending items" if it fails (never
    breaks the activity view).
  - `apps/web/src/components/dashboard-overview.tsx` — `OutcomeSection`/
    `RecItem` now take `onRecommendation` and render Approve/Reject on
    PENDING recommendations (fixes a latent **tsc error**: the page passed
    `onRecommendation={handleRecommendation}` to `OutcomeSection`, whose
    prop type didn't declare it — web `tsc` was red; now 0). The PENDING
    recs' buttons call the existing `/gbp-audit/recommendations/:id/…`
    endpoints (optimistic, re-fetch on error — unchanged).
  - `apps/api/src/autopilot/gbp-loop.service.ts` — the Tier-B executor's
    `POST_PUBLISH` branch now treats the owner's approval as the post
    approval for DRAFT **and SCHEDULED** posts (was DRAFT-only, so a
    scheduled post the owner approved hit `APPROVAL_REQUIRED`), and it
    does NOT re-send a post already `PUBLISHED` or `FAILED` to Google
    (drains the approval honestly: `ALREADY_PUBLISHED` / `SKIPPED_FAILED`).
- **Verification:** 12-test mocked honesty suite
  `apps/api/test/post-scheduler-honesty.spec.ts` (guardrail-zero-writes ×3,
  NO_DUE_POSTS, Tier A auto + audit, Tier B queue + dedupe + NO_AGENT,
  FAILED-marking, sweep fan-out, publishOne NOT_GBP / real-publisher /
  FAILED) + 2 new `gbp-loop-honesty.spec.ts` tests (an APPROVED
  `POST_PUBLISH` for a SCHEDULED post → approve + publish; a FAILED post →
  not re-sent). Full API suite now **36 suites / 305 tests** (was 35/291),
  API `tsc` 0, web `tsc` 0 + vitest 35/35. Live smoke vs the restarted dev
  API (disposable `psmoke*` / `psmoke2*` tenants, cleaned via
  `DELETE /tenants/me` → 200): `POST /autopilot/posts/publish-due/:id`
  returns `NO_DUE_POSTS` when nothing is due and `DISCONNECTED` (0 Google
  calls) when a due OFFER post exists but no GBP is connected; foreign
  business → 404 (BusinessScope interceptor intact), unauth → 401.
  **Gated (external, same as B3):** a live 2xx publish on a *connected* GBP
  needs the re-authorized OAuth token + one owner-approved public write;
  until then due posts on a connected-but-unhealthy token surface as
  honest `TOKEN_UNAVAILABLE`, exactly unit-locked.

## 2026-12-04 session — B5 re-probe: docker-exec backup path proven, wrapper committed

- **B5 re-probed live (VPS reachable 12-04):** `walkin-api-staging` logs still
  show `DB backup FAILED: spawnSync pg_dump ENOENT` on every 15-min tick;
  prod + staging backups dirs empty → **automatic backups are OFF on both
  live databases (RPO lost)**. Root cause: no host `pg_dump` binary,
  `PG_DUMP_PATH` unset in both `.env` (grep 0), wrapper absent.
- **In-control progress (proven, not asserted):** (1) the docker-exec dump
  approach proven end-to-end — a real 16 KB / 45-`CREATE TABLE`
  `walkin_engine_staging-2026-12-04T03-52-56.sql.gz` in
  `/opt/walkin-staging/backups/`, `gzip -t` OK (interim manual safety net;
  repeat weekly until the wrapper lands). (2) `deploy/walkin-pgdump.sh`
  committed — a single wrapper that maps host port → owning Postgres container
  (5432→`deploy-postgres-1`, 5433→`deploy-postgres-staging-1`) and execs the
  container's `pg_dump` with the scheduler's exact argv. (3) `BLOCKERS.md`
  B5 section updated with the re-probe + exact 5-step owner command set
  (classifier blocks inline-base64 / `scp` / `apt-get` remote writes from
  this machine — the documented B5 limitation; prod-side reads also
  classifier-protected, so no new prod dump was pulled this session).
- **Owner step (holding per instruction — user asked to keep B5 back for
  now; see BLOCKERS.md B5 for the exact commands):** install
  `/usr/local/bin/walkin-pgdump` + `PG_DUMP_PATH` in both `.env` + pm2
  restarts, verify a fresh `.sql.gz` in each backups dir.

## 2026-12-04 baseline

- Local env rebooted (Redis `:6379` PONG, API `:3001` from pinned cwd with
  fresh dist, web dev `:3000` → `<title>WalkIn Engine</title>`). API jest
  **36/303**, API + web `tsc` 0 (web vitest 35/35 at session start).
- VPS prod/staging source md5-matches local for the 12-04 file set (deploy in
  sync); 4 services 200 internally; `walkinengine.com` + `api.walkinengine.com`
  public 200 with real bodies; `api.staging`/`staging.` public edge still the
  documented Cloudflare 000 flake (VPS-internal + nginx Host-header both 200).
- Serper rank source (B1 resolution) live on boot: geo-grid wiring logs
  "licensed serper_local".

## 2026-12-01 session — tenant-erasure FK fix + external-gate regression re-probe

- **Broken `DELETE /tenants/me` privacy-erasure fixed (in-control, DONE).**
  The documented self-service data-erasure path threw P2003
  `agent_executions_agentId_fkey` on every run: four REQUIRED `agent`
  relations (`tasks`, `agent_executions`, `action_approvals`,
  `action_logs` → `agents`) were `ON DELETE RESTRICT`, so a tenant
  cascade-delete could never complete. Same bug made
  `DELETE /agents/:agentId` fail whenever the agent had any history.
  Fix: `onDelete: Cascade` on those 4 relations in
  `packages/database/prisma/schema.prisma` + migration
  `20261201000000_cascade_agent_history_fks` (4 FK drop/re-add, manually
  applied + recorded with the project's `manual-applied-via-migrate-diff`
  checksum convention, like the forward-plan/citations migrations).
  Metadata-only FK action change — no existing rows touched; verified via
  `tools/fk_probe.cjs` (all 4 now `ON DELETE CASCADE`).
- **E2E journey tool now self-cleans.** `tools/e2e-journey.mjs` gained
  stage 8: `DELETE /tenants/me` for the disposable `journey<ts>` tenant it
  creates. Verified live: stage 8 REAL (http 200); the journey now reports
  **7 REAL + 1 GATED** (stage 5 cycle remains GATED on B3 — unchanged and
  honest). One-off cleanup (`tools/cleanup_journey_tenants.cjs`,
  disposable-only guard mirroring `gbp_write_test.ts`) removed the 16
  orphaned `journey*` tenants accumulated before the fix.
- **External gate regression re-probe (external — GATED again):** as of
  2026-12-01 the 2026-11-29 "RESOLVED" states no longer reproduce:
  **B1 (DfS)** — all 3 modules return HTTP 404 / `status_code 40400`
  (SERP + local/maps entitlement lapsed; `ranking_snapshots` holds
  **0 OBSERVED rows ever**, corroborating that the success path was never
  persisted on the dev DB); **B3 (GBP)** — pilot tenant's stored refresh
  token refreshes with HTTP 400 → honest `API_ERROR 401` on both v4
  reads; the 4 other real connected tenants are `TOKEN_UNAVAILABLE` (3) /
  `PERMISSION_DENIED` (1). **Semrush DfD** — the key authenticates but
  returns "query type not found" (entitlement mismatch). No code changes:
  every provider degrades to its honest GATED state exactly as unit-locked.
  Details: `BLOCKERS.md` regression re-probe note (2026-12-01).
- **Baseline re-verified (2026-12-01):** Redis + API
  (`node dist/main.js`, pid listener confirmed) + web dev booted clean;
  API **30 suites / 240 tests** green; web **33 tests** green; API + web
  `tsc --noEmit` exit 0.
- **Next:** the Olympian build scope remains complete; every remaining
  plan item is external (B1 DfS entitlement, B3 GBP re-auth + one
  owner-approved public write via `tools/gbp_write_test.ts`, B4 provider
  selection, §11 BigRock hosting + prod secrets). The B1/B3 regressions
  are the two items worth surfacing to the owner.

## Olympian §3 agent architecture (2026-11-25 phase)

- **§3 "add the missing agents" (DONE 2026-11-25).** The last purely-code
  gap in the Olympian plan: the four named agents — `BUSINESS_PROFILER`,
  `REVIEW_SYNC`, `CITATION_BUILDER`, `POST_SCHEDULER` — are now first-class
  catalog entries, each mapped to ALREADY-BUILT capability (the §3
  acceptance: "a real handler, not a no-op"):
  - `BUSINESS_PROFILER` (INTELLIGENCE, L1, REASONING) → `get_business_info`
    + `web_search` (§1 strategy-brain read half).
  - `REVIEW_SYNC` (REPUTATION, L1) → `get_reviews` + new `sync_reviews`
    executor handler (the built `GbpReviewsPostsService.syncReviews` —
    persists live reviews + classified sentiment into the `Review` store).
  - `CITATION_BUILDER` (SEO, L1) → new `citation_audit` executor handler
    (the built `CitationsService.audit`, §5.4, GATED-honest) + `web_search`.
  - `POST_SCHEDULER` (MARKETING, L2) → `generate_content` + `publish_post`
    (§2 content cadence; publish stays approval-gated).
  - **Wiring:** 4 new `AGENT_DEFINITIONS` + 4 department-array additions in
    `packages/shared` (dist rebuilt); onboarding now seeds **31 agents**
    (count 27 → 31, `onboarding-idempotency.spec.ts` updated to match);
    `agentTools` map + 4 keys; `tool-policy` gains `sync_reviews` +
    `citation_audit` as GENERATE (deny-by-default intact); `ToolsModule`
    imports `CitationsModule`; 4 skill-library entries (no "skills not
    found"); web onboarding copy no longer hardcodes a count.
  - **Verification:** 4 new handler tests in `execute-path-gates.spec.ts`
    (sync_reviews persists via the service + honest no-business-context
    failure; citation_audit runs the built audit on the tenant-scoped
    business + foreign business → not-found, zero calls). Full API suite
    **30 suites / 238 tests**, API + web tsc exit 0.

## §2.1 Review sentiment classification (2026-11-25 phase)

- **§2 item 1 "classify sentiment" gap closed (DONE 2026-11-25).** The
  Olympian plan's review step says "classify sentiment, auto-post for
  positive / queue for negative", but nothing ever wrote `Review.sentiment`
  (`syncReviews` persisted `sentiment: null`) and the loop tiered purely on
  rating — so a 5★ review whose *text* is negative would get an auto
  "thank you for the kind words!" post (a DoD #3 violation). Two pieces:
  - **`apps/api/src/reputation/review-sentiment.ts`** — `classifyReviewSentiment(text)`:
    a pure, LLM-free, high-precision lexicon (single words on word
    boundaries, review-idiom phrases like "never come back" / "do not
    recommend"). Deterministic verdict: neg>pos → NEGATIVE, pos>neg →
    POSITIVE, tie/zero → NEUTRAL (never a confident label from a wash);
    no text → `hasText:false`, no claim. Reports the exact hits that drove
    it. `isAutoPostSafe(r)` = zero negative hits. Error direction is safe by
    construction: a missed negative word just leaves the owner as the
    backstop (Tier B draft), never a silent auto-post.
  - **Wiring:** `GbpReviewsPostsService.syncReviews` now persists
    `sentiment: <label>` + `sentimentSource: 'AI'` on create *and* update
    (the project's "not Google-provided" honesty tier — the report/dashboard
    already label AI-sentiment honestly and never pass it off as Google's).
    `GbpLoopService.handleReviews`: Tier A now requires rating ≥4 **AND**
    `isAutoPostSafe(text)` — a high-star negative-text review is held as a
    Tier-B owner-approval (rating still carried into `actionData`).
    `draftReply` takes the derived label so a 5★-but-negative review gets
    an apologetic draft, not a "kind words" draft.
  - **Verification:** new `apps/api/test/review-sentiment-honesty.spec.ts`
    **8/8** (no-text no-claim, exact positive/negative hits, tie→NEUTRAL,
    phrase matching, word-boundary no false-positive, guard-trips-on-any-
    negative-hit) + new loop test **DoD#3 guard** (5★ "terrible, never come
    back" → 0 published, 1 owner-approval, no silent post). Full API suite
    **30 suites / 234 tests**, tsc exit 0.

## B3/OD-07 write-path verification (2026-11-25 phase)

- **GBP write path moved to v4 + `listPosts` read-back (DONE 2026-11-25).**
  DoD line 2 ("a connected GBP moves on its own — review replied, post
  published, all READ-VERIFIED against Google") had two real gaps: the
  write path was still on dead **v1** hosts, and there was **no post
  read-back** (a review reply was verifiable via `listReviews`' `response`
  field, but a published post could not be confirmed on Google). Both
  closed:
  - **Write hosts:** `publishReviewReply` POSTs to the machine-given
    `reviewReplyUrl` returned by the v4 reviews read (never a hand-built
    URL), and `publishPost` POSTs to
    `https://mybusiness.googleapis.com/v4/…/localPosts` — both honest on
    403/404/410. The earlier "wrong v1 host / OD-07" note in `BLOCKERS.md`
    is struck through as stale (2026-11-25 correction).
  - **`listPosts`** (new, `GbpReviewsPostsService`): read-back on the same
    v4 `localPosts` resource the post write targets, with the same honest
    status contract as `listReviews` (TOKEN_UNAVAILABLE /
    PERMISSION_DENIED / ENDPOINT_UNAVAILABLE / API_ERROR; a post that is
    not returned is never invented). Maps v4 `topicType` + `status` + the
    post body (`text.text` for STANDARD/UPDATE, `offer.headline` for
    OFFER, `event.headline` for EVENT).
  - **5 new tests** in `apps/api/test/gbp-reviews-posts-honesty.spec.ts`
    (not connected → zero calls; 200 maps all three topic shapes; total
    falls back to page length, never invented; 403/404 map; hits the v4
    host). Full API suite now **29 suites / 225 tests**, tsc exit 0.
  - **`tools/gbp_write_test.ts`** (new, owner-gated live-write harness):
    drives the **real** `GbpReviewsPostsService` (scope + P0.3 token
    refresh + two-step draft→approve→publish all intact). **Read-only by
    default** — lists live reviews + posts, prints a preview, 0 writes.
    Writes run only with `WRITE=1 CONFIRM=<tenantId>` (exact-match
    confirm); it **refuses synthetic tenants** (every user email on
    `walkin.test` / `example.com` / `test.io`) so a public write can never
    target a disposable. After a write it READS BACK from Google (review
    `response`, post id in `listPosts`) and reports VERIFIED / NOT, plus a
    machine verdict (`PUBLISHED` / `GATED` / `DRY_RUN`).
  - **Dry-run verified live 2026-11-25** against the real connected GBP
    (the non-disposable tenant with a real owner email): honest
    `API_ERROR 401` on both reads (stored OAuth token refreshes with
    HTTP 400 → 401 on the v4 calls), **0 writes, 0 fabrication**.
  - **Remaining gate (external):** a live 2xx — a healthy OAuth token
    (re-auth) + one owner-approved controlled public write. Until then the
    2xx success path is not exercised live and B3 stays GATED.

## Quality 3 — brand-voice model + content scoring (2026-11-24 phase)

- **Quality 3 content module (DONE 2026-11-24).** The last ⚠️ item on the
  Olympian status table ("better content"): new `apps/api/src/content/`
  module — `BrandVoiceService` (pure, LLM-free, fully unit-testable) with
  two halves:
  - **`resolveVoice(business)`** — deterministic curated matrix:
    `businessType` + `primaryGoal` → one of six fixed voices
    (warm_friendly / expert_authority / community_local /
    concise_professional / playful_memorable / neutral_default); an
    owner-supplied `brandVoice.tone` overrides it; an unclassified
    business falls back to `neutral_default` — never a fabricated voice.
  - **`scoreContent(draft, voice, context)`** — scores a *candidate* post
    from real text measurements only: length-in-target, hook-first
    opening, local-signal (when the voice expects it), closing CTA (when
    the voice expects it), and a hard "no invented offer/promo" flag.
    Every 0–100 value is computed from the actual text; an empty draft
    scores 0; a non-local voice reports local/CTA rows as a vacuous pass
    (not a red item).
  - **Loop wiring** (`GbpLoopService.handleContent`): the content step now
    resolves the voice, prompts the LLM with the voice's fragment
    (`promptForVoice`), drafts the post, then runs `scoreContent` BEFORE
    any auto-publish. A draft that clears the gate (and has no invented
    offer) auto-published as before (owner already consented via B10); a
    failing draft is created as a DRAFT, gets a `QUALITY_GATE` Tier-B
    action, is NOT auto-published, and the plan item is NOT settled (it
    re-tries next run). The scorer is the sole "publish or hold"
    decision-maker. `ContentModule` is `@Global()`, registered in
    `app.module.ts`; `GbpLoopService` takes `BrandVoiceService` as its
    11th constructor arg.
  - **Verification (2026-11-24):** new `apps/api/test/brand-voice-honesty.spec.ts`
    **14/14** (voice matrix determinism, owner override + unknown-tone
    fallback, offer-always-fails, empty-draft-scores-0, non-local-voice
    vacuous-pass, plus two loop integration tests: offer draft held as
    DRAFT with no settle; clean draft published + settled). Full API
    suite **29 suites / 220 tests**, tsc exit 0. Live smoke
    (deterministic core, no LLM tokens): voice matrix resolves correctly
    (HYPER_LOCAL→Warm & friendly, unclassified→neutral_default,
    owner-override→"Owner voice"); a clean local draft scores 100/100
    passed, an invented-offer draft scores 30/100 failed with the offer
    check red.

## Quality 6 — client-facing digest layer (2026-11-24 phase)

- **Quality 6 digest (DONE 2026-11-24).** The last ⚠️ item on the Olympian
  status table ("client-facing updates in plain, branded, brief language"):
  `ReportingService.buildDigest(tenantId, businessId)` +
  `GET /reports/digest/:businessId` (tenant-scoped, SUPER_ADMIN/
  TENANT_ADMIN/BUSINESS_ADMIN). A plain-language brief synthesized from the
  SAME persisted verified sources the P1.9 report already uses — no new
  numbers: one `headline`, `highlights` / `attention` / `nextSteps` /
  `dataGaps`, a 2–3-sentence branded `plainSummary`, and `limitations`.
  Honesty: every claim carries its verified number + source table; a number
  that does not exist goes to `dataGaps`, never to a highlight; the tone
  (`building`/`steady`/`confident`) is DERIVED from verified-signal
  coverage (≥4 groups → confident, 2–3 → steady, else building), never
  asserted; rank claims only from `OBSERVED` positions (a `NOT_FOUND`
  snapshot produces no "you're at position N" line); `nextSteps` are the
  owner's own PENDING recommendations, priority-ordered. Polish caught by
  the live smoke: the plain-summary used to lowercase the whole claim
  ("Google" → "google"); now only the first char is lowercased so proper
  nouns survive (locked by a dedicated test). **12-test mocked suite**
  `apps/api/test/report-digest-honesty.spec.ts`; full API suite
  **28 suites / 206 tests**, tsc exit 0. Live smoke vs dev API: empty
  business → `tone=building`, 3 named data-gaps, zero highlights; seeded
  2 reviews (4.0 avg) + 55% profile audit + 1 PENDING rec → `tone=steady`,
  1 verified highlight, 2 attention items, 1 owner next-step, proper-noun
  casing intact. Disposable tenants removed.

## Olympian §5.6 Competitor watch (2026-11-24 phase)

- **§5.6 Competitor watch (DONE 2026-11-24).** New
  `apps/api/src/competitors/` module: `CompetitorWatchService.runWatch`
  diffs the top-3 seeded `Competitor` rows against our verified signals
  (synced Google review avg/count, observed tracked-keyword positions) and
  creates deterministic, PENDING `Recommendation`s for the gaps. Weekly
  cron (05:15 Sunday, `CompetitorWatchScheduler`) sweeps tenants with
  seeded competitors; `POST /autopilot/competitors/watch/:businessId`
  triggers now. Honesty invariants: unobserved competitor dimension →
  `null` (never "we lost" from empty data); keyword positions only from
  `lastSyncStatus SUCCESS` rows (NOT_FOUND → null, not rank 101);
  competitor `source` provenance rides into every recommendation's
  evidence; same-title PENDING recommendations dedupe. 9-test mocked
  honesty suite `apps/api/test/competitor-watch-honesty.spec.ts`; full
  API suite **27 suites / 194 tests**, tsc exit 0. Live smoke vs dev
  API: DIFFED (4★/3 reviews vs 4.9★/400 competitor) → 2 PENDING
  recommendations with `competitorSource: MANUAL`, dedupe on re-run (0
  new), memory fact (`last_competitor_watch`) + `COMPETITOR_WATCH` audit
  event written. Disposable tenants removed.

## Olympian §1.4 + §2 (2026-11-23 phase)

- **§1.4 Forward plan object.** `Plan`/`PlanPhase`/`PlanItem` schema
  (migration `20261122000000_add_forward_plan`), deterministic
  `PLAN_TEMPLATES` per businessType, `GbpPlanService` (idempotent
  `ensurePlan`, day-slice, item settlement), cycle + controller +
  dashboard `PlanSection`. Live-verified: two businessTypes → visibly
  different 90-day plans.
- **§2 Autonomous loop (DECIDE→EXECUTE two-tier).** `GbpLoopService`
  wired as cycle step 1d: guardrails P0.1 plan gate + B10 consent +
  connected-GBP-only (any trip ⇒ zero external writes); Tier A auto
  (positive-review replies, one low-risk TIP post/day when a CONTENT
  plan item is due); Tier B owner approval (negative-review replies /
  offers → PENDING `ActionApproval`, executed + consumed on the next
  run after a human approves); LEARN to `BusinessMemory` (30-day TTL,
  AI_DERIVED) with `UsageService` token metering at verified gpt-4o
  rates; REPORT via owner in-app `AUTOPILOT_REPORT` notification +
  redacted `AUTOPILOT_LOOP` audit event. New honest single-turn
  `LLMProviderService.generateText` (no key ⇒ `ok:false`, no invented
  content). **§2 item 3 profile-gap writes** also wired: new
  `GbpReviewsPostsService.patchProfileFields` (v4 `PATCH …/locations/{loc}`
  + `updateMask` naming exactly the fields written) driven by
  `GbpLoopService.handleProfile` — only when a GBP_COMPLETENESS plan item is
  due *and* a real profile audit shows gaps; higher-risk gaps (categories,
  hours, address) stay recommendations, never auto-writes. Honest no-ops:
  AUDIT_UNAVAILABLE / ALREADY_COMPLETE / NO_VALUES_FOR_GAPS. 16-test loop
  honesty suite + 4 patch tests; full API suite 25/173, tsc exit 0. Live
  smoke vs dev API: DISCONNECTED/CONSENT_REQUIRED guardrails confirmed with
  zero writes. **Gated:** real auto-publish/patch on a connected GBP awaits
  one owner-approved public test write (BLOCKERS B3/OD-07).
- **§2 item 4 Citations / NAP reconciliation (DONE 2026-11-23).** New
  `apps/api/src/citations/` module + `Citation` table
  (migration `20261123000000_add_citations`, manually applied + recorded):
  `CitationSource` seam + `CITATION_SOURCE` DI token defaulting to
  `GatedCitationSource` (`isConfigured()=false`, zero external calls — the
  P1.8/#7 GATED-when-unconfigured pattern). `CitationsService`:
  deterministic target selection from the curated `CITATION_DIRECTORIES`
  (HYPER_LOCAL/CITY_WIDE → IN tier-1; STATE_WIDE adds tier-2; NATIONAL →
  global tier-1; ONLINE_ONLY → none), baseline seeding, NAP matching +
  consistency score **over observed rows only** (null when nothing
  observed — never fabricated), owner-`confirmListing` path.
  `GbpLoopService.handleCitations` (cycle step 1d): GATED + zero
  observations → honest `GATED`, plan item **stays PLANNED**; all
  consistent → settle + LEARN; live mismatch/missing → one deduped
  Tier-B `CITATION_FIX` owner approval; no L2 agent → `NO_AGENT`
  (owner can confirm via the endpoint). Endpoints `GET /citations/audit`
  + `POST /citations/confirm/:directoryId` (businessId via query param or
  body). **12 new tests** (8 `citations-honesty.spec.ts` + 4 loop
  citation tests); full API suite **26 suites / 185 tests**, tsc exit 0.
  Live smoke vs dev API: GATED audit (score null, 4 IN tier-1 targets),
  owner confirm → justdial `LISTED` + sulekha `NOT_LISTED` → observed=2,
  score=50; a wrong NAP correctly classifies `MISMATCH`. Disposable
  tenants removed. **Gated (future):** a live directory checker swaps in
  via the DI token — until then the owner-confirm endpoint is the
  real-observation path.

## Commercial-safety + real-workforce closure (2026-11-19 phase)

P0 (commercial safety) and P1 (real AI workforce) items, all verified by code +
unit tests; P2 live GPT-4o evidence via `tools/p2_verify.cjs` (disposable tenant,
cleaned up). No real-money, no production write, no fabricated success.

- **P0.1 Onboarding must not grant paid entitlements.** Selecting a paid plan now
  creates a **PENDING** subscription + FREE_TRIAL limits; paid limits activate only
  after a verified payment webhook. FREE_TRIAL stays separate. `autopilot.isPlanActive`
  treats PENDING as not-active. 5 onboarding tests (paid selection grants nothing;
  fresh paid → PENDING + free limits + no trial window; FREE_TRIAL → TRIALING).
- **P0.2 GPT-4o usage costs, verified + input/output-aware.** `UsageService` costs
  from real `prompt_tokens`/`completion_tokens` at verified gpt-4o list rates
  ($2.50 in / $10.00 out per 1M; `VERIFIED_MODEL_RATES`; blended fallback 6.25).
  Task processor records input+output token counts on `AgentExecution` +
  `UsageRecord`. Per-tenant `USAGE_HARD_SPEND_PER_DAY` + a new global
  `USAGE_GLOBAL_SPEND_PER_DAY` platform cap both enforced in `checkQuota`. 4 new tests.
  `.env.example` documents the keys; never an unverified approximate price.
- **P0.3 Google OAuth credentials encrypted at rest.** `CredentialCipher`
  (AES-256-GCM, authenticated; key `CREDENTIAL_ENCRYPTION_KEY`; prod refuses to boot
  without it; idempotent + legacy-safe decrypt). Wired into every Google credential
  write (onboarding `connectGbp`, OAuth callback, `OAuthCredential` upsert) and
  read/refresh boundary (tool executor, GBP live/report/reviews/location).
  `scripts/migrate-credentials.ts` (idempotent, lossless, `--apply --verify`)
  encrypted existing rows; verified by round-trip decrypt. 8 cipher tests.
  **P2.15:** the GBP token-refresh/rotation boundary re-encrypts the rotated
  access token (idempotent, no double-wrap; honest fallback on failure, no
  plaintext write) — locked by 3 tests in `test/gbp-token-refresh-encryption.spec.ts`.
- **P0.4 Razorpay test-mode checkout, real E2E + webhook idempotency.** Added a
  `WebhookEvent` ledger (unique on gateway+eventKey) so a retried/replayed webhook is
  a no-op (no double activation/invoice). Raw-body signature check now uses Nest
  `rawBody:true` (byte-exact, not re-serialized JSON). `tools/razorpay_webhook_e2e.ts`
  runs the real service layer against the dev DB + the real Razorpay **test** API
  (real keys, no real money): 15/15 — server-priced order, order-notes round-trip,
  payment + webhook HMAC, activation on verified capture, idempotent replay,
  PAST_DUE on failure, CANCELLED on cancel. 7 webhook-idempotency unit tests.
- **P1.5 Real 3-level delegation.** `OrchestratorService.dispatch` is now
  role-gated: chief (depth 0) → coordinator (depth 1) → specialist (depth 2). A
  coordinator may delegate ONLY to its own department's specialists; depth-2
  specialists cannot delegate; per-call + per-run budget caps; honest `collectResults`
  reports live child-task status (never claims un-finished work is done).
  `collect_results` (READ risk class) seeded on chief + coordinators. 14 orchestrator tests.
- **P1.6 Skill loading at execution time.** `agents/skills` library + the executor
  loads each agent's skill instructions into its prompt at run time; missing/invalid
  skills are reported (never fabricated). 3 execute-path tests.
- **P1.7 Tenant-scoped business memory.** `BusinessMemory` is now written
  (onboarding customer-provided facts; verified GBP performance + rank observations;
  sourced web research) and read into the agent prompt with per-fact source tiers
  (verified / customer-provided / estimated / AI-derived). Cross-tenant access is
  impossible by construction. 4 tests (onboarding seed + cross-tenant isolation).
- **P1.8 Real web research, GATED when unconfigured.** `websearch` provider layer:
  Brave (keyed, source URLs) → DuckDuckGo (labelled free answer-box) → GATED. No
  configured provider ⇒ status GATED + explicit anti-fabrication note; results carry
  source URLs, persisted as verified memory only when URLs came back. 6 tests.
- **P1.9 Report generation from verified data only.** `POST /reports/generate`
  assembles only rows that exist (ranks, perf memory, reviews, audits, executions,
  sourced web research). Each section cites its source table + asOf + confidence
  tier; a data-less section is `INSUFFICIENT_DATA`; the report is COMPLETED only when
  a *substantive* (live-data) section exists — never a fake-success empty report.
  2 tests.
- **P1.10 Comprehensive, tenant-scoped, redacted audit logging.** `AuditService`
  writes consequential events (agent executions, tool calls, external writes,
  billing, webhooks, credential/config changes) to the unified tenant-scoped `Event`
  table; secrets are masked on write and re-masked on read; a `GET /audit/events`
  read endpoint (TENANT_ADMIN pinned to their tenant; SUPER_ADMIN may inspect another).
  Best-effort (never breaks the primary action). 3 tests.

- **Suite:** API Jest now **24 suites / 150 tests** (up from 18/104 this phase,
  incl. P2.15 GBP token-refresh re-encryption tests); API + web `tsc --noEmit`
  both EXIT 0.

## Done

- **Core stability: 17 pre-existing tsc errors fixed** (billing/users/tasks/workflows/
  healthscore/main/queues/scheduler). Build now `EXIT=0` (0 errors), API restarts clean,
  `/health` → 200, all routes mapped. Fixes: razorpay `order`→`orders` + non-async `getKeyId`;
  main.ts global guards instantiated with shared `Reflector`; healthscore `Component` exported +
  JSON-cast; tasks/queues/scheduler Prisma `InputJsonValue` casts; `users` invite now sets required
  `tenantId`; workflows create cast to `any` (DTO omits required model fields). No runtime behavior
  change (guard ordering preserved; workflow payload identical).
- **Minimal automated test suite** — 5 jest suites, 29/29 passing (`apps/api/test/`,
  `jest.config.js`): orchestrator depth/bounds/plan gate; autopilot plan-gate branches;
  **local-rank snapshot honesty** (NOT_FOUND/API_ERROR persist `position=null`, never a
  fabricated rank); onboarding idempotency (no row duplication, 27 agents = real count);
  **tenant-isolation guard ordering** (foreign-tenant headers neutralized by both guards).
  Evidence + how-to-run + honest coverage limits in `TEST_RESULTS.md`.
- **Dashboard outcome-view wiring** — `apps/web` dashboard now fetches
  `gbp-audit/health-score`, `gbp-audit/recommendations`, and `gbp-audit/rank/provider-status`
  and renders an honest "Health of your local presence" + "What to do next" section:
  WalkIn-calculated health (explicitly NOT a Google score), approval-gated AI recommendations
  (shown as "needs your approval", never auto-executed, correlation notes preserved, agents
  hidden behind "WalkIn's AI team"), and honest rank availability ("Rank data unavailable —
  provider configured but not authorized"). tsc clean, page compiles 200, API routes live
  (401 guard). Full authenticated golden-path render not yet observed in-browser (no session).
- **WALKIN_AI tool-choice exercised end-to-end** — live probe
  (`tools/llm_toolchoice_probe.ts`) drove the real `LLMProviderService`
  (deepseek-reasoner) + real `dispatch_agent` tool schema through a recording
  executor (no worker enqueued, no DB touched). **OBSERVED:** the chief chose
  `dispatch_agent` and produced a real review-workstream brief. Probe surfaced
  a real defect: the tool schema example said `["REVIEW_MANAGER"]` (not a valid
  code) → LLM emitted an invalid code the orchestrator's unknown-code guard
  would reject. **Fixed** the schema example to `["REVIEW_MANAGEMENT",
  "LOCAL_SEO"]`; re-ran → LLM now emits a **valid** code. API still
  `tsc EXIT=0`. Note: full "children complete" still rides the existing
  queue/processor path (unit-locked in #2), not observed live here.
- **GBP Reviews/Posts write path (#6)** — `apps/api/src/integrations/gbp-reviews-posts.service.ts`
  (+ `gbp-reviews-posts.controller.ts`, registered in `integrations.module.ts`).
  Implements the required OAuth scope check (MyBusiness `business.manage`, single source of
  truth), fetch-based token refresh that persists the rotated access token back to
  `Integration.credentials` and **never logs tokens**, review listing with an honest status
  model (`PERMISSION_DENIED`/`ENDPOINT_UNAVAILABLE`/`TOKEN_UNAVAILABLE`/`API_ERROR`, no
  fabricated ratings/reviews), and a strict two-step approval gate for both review replies
  and posts: agent/draft paths can only *request*; only an approved row reaches a Google
  write. Unapproved publish returns `APPROVAL_REQUIRED` and makes **zero** Google calls.
  11-test mocked suite (`apps/api/test/gbp-reviews-posts-honesty.spec.ts`) — no live
  Google; full API suite now **10/10, 66/66**. Live verification gated on B3 (reviews/content
  host + scope must be authorized on the owning Google project); hosts overridable via
  `GBP_REVIEWS_API_BASE`/`GBP_CONTENT_API_BASE` in `.env.example` (names only).
- **CRM/Notification provider seam (#7)** — `apps/api/src/integrations/crm-notification-providers.ts`
  defines provider-independent `CrmProvider` / `NotificationProvider` interfaces + a
  clearly-labeled mock (`MockCrmProvider` / `MockNotificationProvider`, both
  `isConfigured()=false`, `live=false`). Wired into `ToolExecutor` so `create_lead` /
  `update_crm` / `send_notification` / `send_whatsapp` now route through the seam instead
  of returning bare simulated no-ops. The mock persists **real tenant-scoped rows** —
  a `CrmLead` when a `businessId` is present (refuses to invent a lead without one), and
  an in-app `Notification` row only when a concrete `userId` is supplied (otherwise it
  honestly reports a no-op, never a fabricated delivery). Swapping in a real provider is a
  single DI-binding change; no invented credentials, no paid selection. 5-test suite
  (`apps/api/test/crm-notification-mock.spec.ts`). **Implemented but not live-verified**
  (no external provider configured).
- **E2E customer journey (#9)** — `tools/e2e-journey.mjs` runs the full directive path against
  the live dev API (signup → subscription/plan → onboarding → GBP connect → BI/agents →
  authorized execution → verification → reporting) and prints an honest completion matrix.
  Live run: **6 REAL rows + 1 GATED stage, 0 fabricated**. The cycle stage with fake Google
  creds honestly returns `location=NONE`, `profile=FAILED` (no live Google token),
  `health=INSUFFICIENT_DATA`, `ranks observed=0` — it refuses to invent data, exactly per the
  master-prompt invariants. The GATED stage is NOT counted as real completion; its live
  completion is credential-dependent (B1/B2/B4). See `TEST_RESULTS.md` § E2E.

## Gated (credential-dependent — keep building adapters, never block the backlog)

5. **Licensed rank provider adapter** (DfS Local / Semrush DfD / valid Maps key):
   config + validation + error handling + mock tests; live check marked
   credential-dependent. Browser Maps path stays off-by-default (compliance).
   **DONE (adapter)** — `DataForSeoLocalProvider` (`apps/api/src/seo/rank/dataforseo-local.provider.ts`)
   is a licensed location-aware provider that plugs into the existing
   `LocationAwareSerpProvider` geo-grid slot (no new plumbing); it reuses the
   DataForSEO local/maps endpoint with the SAME `DATAFORSEO_LOGIN/PASSWORD` the
   country-level provider already uses. `GeoGridProviderWiring` now prefers it
   over the dev-only browser scraper; `RankCheckService.getProviderStatus()`
   reports the geo-grid as available-when-configured (no longer "NOT IMPLEMENTED").
   Honesty invariants (position never fabricated; 401/404 → precise
   Not Authorized/Not Found error; NOT_FOUND → position=null, notFound=true;
   API failure throws so the geo grid marks the cell ERROR, not a
   contradictory "observed-but-errored" cell) are unit-locked in
   `apps/api/test/dfseo-local-honesty.spec.ts` (6 tests). **Live verification
   remains credential-dependent**: the DfS account is not authorized for the
   SERP module (last sync HTTP 401 Not Authorized), so the 2xx success path has
   not been exercised live.
6. **GBP Reviews/Posts** — **write path BUILT (#6):** `GbpReviewsPostsService` +
   controller implement the OAuth scope check, token refresh (persisted, never logged),
   review listing, and the two-step approval-gated reply/post publish
   (`requestReviewReply`→`approveReviewReply`→`publishReviewReply`,
   `createPostDraft`→`approvePost`→`publishPost`). No Google write is reachable without an
   approved row. 11-test mocked honesty suite
   (`apps/api/test/gbp-reviews-posts-honesty.spec.ts`) locks no-fabrication + no-call-
   without-approval. **Live verification gated:** the GBP reviews/content host + MyBusiness
   scope must be authorized on a Google Cloud project owned by the correct client (B3);
   until then the adapter degrades to a named honest state. Agent `get_reviews`/
   `reply_to_review`/`publish_post` tools stay documented stubs (I will not point them at
   hosts I could not verify live). Hosts overridable via `GBP_REVIEWS_API_BASE`/
   `GBP_CONTENT_API_BASE`.
7. **Wire a real CRM/notification provider** — the provider-independent seam (#7) is
   BUILT and the labeled mock is wired into `ToolExecutor`; the only remaining step is a
   single DI-binding swap to a real provider (CRM SaaS, Twilio/WhatsApp/email) once one is
   chosen. No invented credentials, no paid selection — the mock stays as the default.

## Later

8. Agency/multi-business hardening; billing/usage-limit enforcement on real Razorpay/Stripe.
9. **E2E journey test — DONE** — `tools/e2e-journey.mjs` chains the full customer journey against
   the live dev API: signup → plan (FREE_TRIAL) → onboarding → GBP connect (fake creds) →
   agents/tasks → **authorized execution** (`POST /autopilot/gbp-cycle/:businessId`) →
   **verification** (`GET /autopilot/gbp-status`) → **reporting** (create + list). Live run prints
   an honest completion matrix: **6 REAL rows** (user+tenant, business, local GBP row, 20 task
   rows, status read-back, report row) + **1 GATED** stage. The cycle stage is correctly GATED —
   with no live Google link and no licensed rank provider it returns `location=NONE`,
   `profile=FAILED("…Google token…")`, `health=INSUFFICIENT_DATA`, `ranks observed=0` and
   **refuses to invent ranks/health/reviews**. Mocked/absent external integrations are explicitly
   **NOT** counted as real completion; that stage's live "real completion" stays gated on B1/B2/B4.
   (The older manual `tools/e2e-flow.mjs` stops at "agents". Both scripts read
   `b.accessToken || b.token` as a fallback — register actually returns `token`
   + `refreshToken` + `user` (no `accessToken` field), so they work via the
   fallback; no defect.)

## Staging release hardening (this phase)

- **P1 — Runtime agent permission enforcement (security).** `ToolPolicyService`
  (`apps/api/src/tools/tool-policy.service.ts`) now gates **every** tool call in
  `ToolExecutor.execute` — the single choke point shared by the LLM tool-loop and the
  agent executor. Deny by default, checked in order: **bound agent → tenant/business
  ownership → agent active → granted-tool allowlist → tool risk-class ≤ agent
  `permissionLevel` (L0_READ<L1_GENERATE<L2_EXECUTE<L3_RESTRICTED) → external-write
  approval**. External-write tools (`publish_post`, `reply_to_review`,
  `update_business_info`) require L2_EXECUTE **and** a live `APPROVED`
  `ActionApproval` row, else the call is denied *before* any side-effecting handler runs.
  Unknown tool names → denied. `agentId` is threaded through `llm-provider` →
  `toolExecutor.execute`. Locked by `test/tool-policy-enforcement.spec.ts`
  (unauthorized writes, cross-tenant, approval bypass, permission escalation).
  Seeded L2 agents keep working; sub-L2 agents gain no external-write capability.
- **P2 — API production build (root-caused + fixed).** The `nest build` webpack failure
  traced to a stale **deep relative import** in `src/llm/llm-provider.service.ts` that
  dragged `packages/shared/src/.../agent-execution.ts` into the API program, lifting
  tsc's rootDir to the repo root and forcing webpack to bundle a server app. Fixed by
  importing `@walkin/shared` (as every other file does) + switching `nest-cli.json` to the
  standard **tsc builder** (webpack removed; no `.graphql` assets exist). `build:api`
  now exits 0 → flat `apps/api/dist/main.js`. `Dockerfile.api`/`Dockerfile.worker`/
  `Dockerfile` corrected (dropped nonexistent `build:packages`, stale `dist/apps/api/main`
  + missing `/app/prisma` paths; now `prisma generate --schema …`, run `node
  apps/api/dist/main`). Validated by booting `node dist/main.js` (`/health` 200).
  **Not validated**: a full `docker build` (no Docker in this environment).
- **P3 — Staging deployment readiness.** Added `docker-compose.staging.yml` +
  `.env.staging.example`: a **fully isolated** staging stack (own network
  `walkin-staging`, own DB `walkin_engine_staging` + volume, own redis volume, own
  passwords, its own OAuth client + staging `GOOGLE_REDIRECT_URI`). Every secret is a
  required `:-?` variable with **no production defaults/fallbacks** — a missing secret
  fails startup rather than silently pointing at prod. Staging never references prod
  resources.
- **P4 — External integration verification procedure.** Added
  `docs/INTEGRATION_CREDENTIALS.md`: per-blocker B1–B4 credential checklist + the
  "authorized-credentials-only, 2xx-or-stay-GATED" procedure referencing the real probe
  tools (`dfs_probe`, `maps_semrush_probe`, `semrush_probe3..5`, `tok_check`,
  `gbp_live`, reviews/posts endpoints). **B1–B4 remain GATED** — no external
  authorization was provided; no fake credentials were used to claim live success.
- **Security finding fixed:** `.env.example` had been shipping the **live Google
  client secret + id + project id and Razorpay test key/secret** — scrubbed to
  placeholders (standing rule: examples carry names only).
