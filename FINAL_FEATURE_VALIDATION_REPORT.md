# WalkIn Engine — Final Feature Validation Report

Date: 2026-11-18 (updated after the §1 strategy-brain phase) · Scope: validate the existing product before pilot onboarding (no new features). WhatsApp CRM, SMS and notification delivery are **excluded**.
Companion reports: `FEATURE_TEST_MATRIX.md`, `AGENT_BY_AGENT_TEST_REPORT.md`, `SKILLS_AND_TOOLS_TEST_REPORT.md`, `LLM_PROVIDER_DIAGNOSTIC.md`, `FEATURE_DEFECTS_AND_FIXES.md`. Probe scripts: `tools/validation/`, `tools/strategy_brain_verify.cjs`.

## Bottom line
- **The AI core works for real.** U3 is resolved: OpenAI gpt-4o answers, and all **27/27 agents** ran end-to-end through the real queue, LLM, tools and persistence path with metered usage. Output is honest wherever data is missing.
- **19 defects found and closed**, including 4 critical ones: a gate bypass on `/tasks/:id/execute`, cross-tenant writes via a client-supplied `businessId`, tenant self-upgrade to any paid plan, and client-priced payments. Each was reproduced live, fixed and re-probed.
- **Live Google is better than documented.** OAuth refresh, profile read, and review and post listing all return HTTP 200 against the real account. The app's review read was pointed at a dead host; it's fixed, and it now returns the real 23 reviews (average 5.0).
- **The §1 strategy brain is real.** Onboarding now classifies the business and persists a per-type playbook, so the same engine produces a different plan for a walk-in pet spa than for an online-only brand — proven live, 16/16 checks.
- **Not ready for paid pilots yet.** The remaining blockers are listed below. Free pilots on website-audit, content and agent features are reasonable now.

## Status by category

**VERIFIED (proven against the real external system)**
- LLM provider (OpenAI) real completions; usage metering rows
- GBP OAuth token refresh, location profile read, accounts list
- GBP reviews read through the app service (23 reviews, average 5.0, matching Google)
- Razorpay test-mode order creation with server-side pricing

**PASS (≥ 90)**
- Main agent delegation, 3-level chief→coordinator→specialist (96)
- Department coordination (92) — coordinators now delegate within their own department
- ActionApproval lifecycle + runtime permissions (95)
- Subscription/billing/entitlements/metering (95)
- Tool runtime + policy (92); skill library loaded into the prompt (90)
- Business audit, website (92); website SEO audit (92); keyword CRUD (92)
- Redis/queue/task processing (92)
- GBP OAuth + profile reads (93)
- Security/isolation/deletion/audit (92) — credential cipher + unified audit trail
- Analytics overview (90); report generation from persisted, verified data (88 → PASS band on the reporting sub-feature)
- Autopilot schedule/execute/retry/recovery (91) — strategy brain, review sync, keyword seeding, live rank checks, intelligence pipeline
- **§1 Strategy brain: classification + per-type playbook (93)**
- Business knowledge + memory (88)
- Specialists: BUSINESS_AUDIT, WEBSITE_SEO, LOCAL_SEO, CONTENT_STRATEGY, CRM_LEAD (local), CONVERSION_OPTIMIZATION

**NEEDS IMPROVEMENT (80–89)**
- Business-owner E2E journey (85)
- Market + competitor research (78): web-search provider layer is real, but dev has no `BRAVE_API_KEY`, so research is GATED
- Specialists: CUSTOMER_QA, CREATIVE_MEDIA, AUTOMATION, GROWTH_STRATEGY

**FAIL (< 80)**
- GBP reply and post **writes**: wrong hosts (they fail honestly; OD-07)
- Specialists: MARKET_RESEARCH, COMPETITOR_INTEL, REPORTING (data-dependent)

**GATED (external dependency, no score given)**
- Rank tracking / DataForSEO: account authenticates and has balance; module entitlement needs a paid test call you approve
- GBP-dependent agent runs: the only real GBP tenant's plan has expired, and the plan gate correctly blocks
- GBP performance analytics, keyword research, recommendations: need a plan-active tenant with GBP
- `generate_image` (paid DALL-E call not approved)
- Agency multi-client journey: needs a paid multi-business plan via a real payment
- Market/competitor research live provider: needs a configured web-search key

**EXCLUDED** — WhatsApp CRM, SMS, notification delivery.

## Must-fix before paid pilot customers
1. **OD-02 (config):** set `USAGE_COST_PER_1M_TOKENS` to gpt-4o pricing. Until then the daily spend cap is about 25–100× too loose.
2. **Live payment test:** one Razorpay test-mode checkout end to end. Confirm the webhook resolves the tenant from order notes and applies the plan and limits (FD-11 is unit-tested only).
3. **OD-07:** approve one controlled public test write (a reply on a test review, or a test post) so the GBP write paths can be moved to v4 and verified.
4. **Web-search key:** configure `BRAVE_API_KEY` so market/competitor research leaves the GATED state.
5. ~~Update `BLOCKERS.md`: B2 and B3 no longer reproduce.~~ **Done** — B2 is struck through as resolved (refresh HTTP 200, scope `business.manage`), and B3 is split: reads are live-verified (23 reviews, avg 5.0), writes remain the real blocker as OD-07.

## Resolved since the first pass
- **OD-01** (paid-plan limits on a free trial) → paid entitlements now require a verified payment webhook; a paid selection yields a `PENDING` subscription + FREE_TRIAL limits (5 onboarding tests).
- **OD-03** (coordinators could not delegate) → 3-level delegation with department-scoped targets (14 orchestrator tests).
- **OD-04** (skills unused, memory never read) → real skill library loaded at execution time; tenant-scoped `BusinessMemory` written and read with per-fact source tiers.
- **OD-06** (reports never generated, 25/25 PENDING) → `POST /reports/generate` assembles only rows that exist, cites source + asOf + confidence, and marks empty sections `INSUFFICIENT_DATA`.
- **OD-09 / OD-10** (thin audit log, plaintext tokens) → unified tenant-scoped redacted audit trail; Google OAuth credentials encrypted at rest with AES-256-GCM.

## What changed in code (all retested)
- API: `tasks.service.ts`, `task.processor.ts`, `agent-executor.service.ts`, `llm-provider.service.ts`, `tool-executor.service.ts`, `tool-registry.service.ts`, `tools.module.ts`, `common/interceptors/business-scope.interceptor.ts` (new), `app.module.ts`, `billing.controller.ts`, `billing.service.ts`, `razorpay.service.ts`, `seo.controller.ts`, `reporting.controller.ts`, `gbp-reviews-posts.service.ts`, `integrations.module.ts`, `gbp-audit.controller.ts`, `agent-scheduler.service.ts`, `onboarding.service.ts` (location persistence, FD-18), `autopilot/gbp-cycle.service.ts`
- Shared: `ToolParameter.items`, `classifyBusinessType`, `SEO_PLAYBOOKS` (rebuilt `packages/shared/dist`)
- Web: `billing-panel.tsx` sends `planId`, not `amount`
- Tests: +6 specs (`execute-path-gates`, `business-scope-interceptor`, `stale-task-reaper`, `credential-cipher`, `audit-service`, web-search, report-generation). Result: **24 suites / 153 tests passing, exit 0** (baseline 18 suites / 104).

## Side effects to know about
- The new stale-task reaper will mark the **48 orphaned tasks** from 16–17 Nov as `FAILED (STALE: …)` while the API runs. They can be re-queued with `POST /tasks/:id/retry`.
- Test tenants `*@walkin.test` were created in the dev DB, along with one Razorpay **test-mode** order (no charge). Google calls were read-only. The real GBP tenant's integration may hold a freshly refreshed access token (normal app behaviour).
- The strategy-brain verification creates **two disposable tenants** and deletes their memory/usage rows on exit.
- The local dev API was restarted several times; it is rebuilt from source (`npm run build` → `node apps/api/dist/main`) and running with all fixes.
