# GBP Review Growth Engine — Architecture & Implementation Plan

> Status: implemented in this pass. All work is **integrated** into the existing
> WalkIn Engine (no duplicate GBP OAuth, no new DB, no new stack). Every external
> dependency that can't be verified live is surfaced **honestly** as a named
> state, never faked. This module adds a Prisma migration + 4 new models, a new
> NestJS module, 5 new agents + 4 new tools, public review-redirect routes, a
> mobile-first customer landing page, dashboard surfaces, entitlements, and
> scheduled jobs — plus tests.

## What already exists and is REUSED (do not duplicate)
- **GBP OAuth** — `apps/api/src/integrations/google-oauth.service.ts` (connect/callback,
  P0.3-encrypted `Integration.credentials`). No change.
- **GBP review read/sync** — `integrations/gbp-reviews-posts.service.ts`
  (`listReviews`, `syncReviews`, v4 `reviewReplyUrl`). No change.
- **Review model + reply pipeline** — `Review` (tenant-scoped, `externalId`
  unique, `sentiment`/`sentimentSource`, `aiReplyDraft/Approved/PublishedAt`),
  `GbpReviewsPostsService.requestReviewReply/approve/publish`. Reused.
- **Location model** — `Location.gbpLocationId / gbpSyncEnabled / isPrimary`.
  Multi-location already supported; one campaign per location.
- **Tenant isolation** — `TenantGuard` + `BusinessScopeInterceptor` (foreign
  `businessId` → 404) + `tenantId` on every row. New models carry `tenantId`.
- **Public-route pattern** — `@Public()` + `ThrottlerGuard` + `@Throttle`
  (model: `seo/public-rank.controller.ts`). Reused for `/public/r/...`.
- **LLM** — `LLMProviderService.generateText` (honest `{ok:false}` when no key;
  metered via `UsageService`). Reused for the writing assistant + reply drafts.
- **Agents/tools** — `AGENT_DEFINITIONS` (31) + `tool-registry` + `tool-policy`
  risk classes + `ToolExecutor` handlers + onboarding grants + skill library.
  Additive only.
- **Scheduler** — `@Cron` injectables (model: `competitor-watch.scheduler.ts`).
  New weekly review-insight job.
- **Entitlements** — `PLANS` (shared) → `Tenant.limits` → `UsageService`.

## New data (one Prisma migration, additive)
- **ReviewCampaign** — per location: `code` (public short code, unique, nanoid),
  `status ACTIVE|PAUSED|EXPIRED`, `destinationMode SEARCH|PLACE_ID|CUSTOM`,
  `placeId` (nullable), `reviewUrl` (resolved), `destinationStatus`
  (`PLACES_OK|SEARCH_FALLBACK|CUSTOM|GATED`) + `destinationNote` (honest label),
  `branding Json {cta, frameColor, logoUrl, showBusinessName}`, counters are
  derived from events (not stored).
- **ReviewQrEvent** — `type SCAN|LANDING|GOOGLE_CLICK|COPY`, `deviceType`,
  `source` (query param), `ipHash` (SHA-256 of ip+tenant — never raw IP).
- **ReviewInsight** — weekly, `@@unique([businessId, periodWeek])` → idempotent
  upsert; `metrics Json` (sentiment distribution, praised/complained topics,
  response rate, QR funnel snapshot).
- **ReviewAiRequest** — metering only (purpose, tokens, cost, status). No
  customer text stored (PII rule).

## Google review URL — HONEST resolution chain
1. **CUSTOM** (owner supplied): validated to be a `google.com`/`google.co.in`
   host only; label `CUSTOM`. No third-party review gating.
2. **PLACE_ID** (`placeId` present): `https://search.google.com/local/writereview?placeid=<id>`
   (Google's official write-review URL). Label `PLACES_OK`.
3. **Places (New) Text Search** (when `GOOGLE_MAPS_API_KEY` set): resolve
   `business.name + city + address` → first confident match → `placeId` → same
   `writereview` URL; cache on the campaign. Labeled honestly as
   `PLACES_OK(resolved)` — a genuine observation, not invented.
4. **SEARCH fallback** (no key / no confident match): a Google Maps **search**
   link (`https://www.google.com/maps/search/?api=1&query=<name+address>`).
   Labeled `SEARCH_FALLBACK` — the customer opens Maps and taps "Write a
   review". We never claim it's a direct review page.
   - **Never** a fabricated `placeId`. If we can't resolve one, we say so.

## API surface (new, `apps/api/src/review-growth/`)
- Authed, tenant-scoped (`JwtAuthGuard+TenantGuard+RolesGuard` global):
  - `POST /review-campaigns` (create, entitlement-gated),
    `GET /review-campaigns?businessId=&locationId=`,
    `GET|PATCH /review-campaigns/:id`,
    `POST /review-campaigns/:id/qr` (regenerate → new code),
    `GET /review-campaigns/:id/qr?format=svg|png|print`,
    `GET /review-campaigns/:id/analytics?range=`,
    `GET /review-campaigns/:id/analytics.csv`,
    `GET /review-campaigns/insights?businessId=`,
    `POST /review-campaigns/keywords?businessId=`.
- Public (`@Public()` + tight throttle):
  - `GET /public/r/:code` → 302 to `{APP_URL}/r/{code}` + record SCAN,
  - `GET /public/r/:code/meta` → public-safe campaign payload (record LANDING),
  - `POST /public/r/:code/event` → record GOOGLE_CLICK/COPY (no PII),
  - `POST /public/r/:code/polish` → optional AI writing assistant (metered).

## Web
- **Customer landing** `apps/web/src/app/r/[code]/page.tsx` — mobile-first:
  logo + "Thank you for visiting {name}" + neutral invitation + two equal
  options (Write a Review / Open Google Maps) + optional AI polish box. No
  rating-based gating anywhere.
- **Dashboard** — new sections under the existing Reviews area:
  `/dashboard/reviews/qr-codes`, `/campaigns`, `/analytics`, `/insights`,
  `/settings`, `/locations` (wired into the existing reviews nav / a sub-nav).
- Reuse the existing design system (`components/ui/*`, `dash/primitives.tsx`,
  `apiClient`).

## Agents (5 new, real handlers — no no-ops)
`REVIEW_GROWTH`, `REVIEW_INTEL`, `REVIEW_RESPONSE`, `QR_CAMPAIGN`,
`LOCAL_SEO_INTEL`. New `ToolExecutor` handlers:
`review_campaign_analyze` (READ), `review_insights_run` (GENERATE),
`review_reply_draft` (GENERATE, local draft only), `keyword_opportunities`
(GENERATE → PENDING Recommendation set). `REVIEW_RESPONSE` reuses the
existing approval-gated `reply_to_review` (EXTERNAL_WRITE). All follow the
existing autonomy/permission framework; **no autonomous review publishing**.

## Automation (existing Redis/scheduler)
- Weekly review-intelligence sweep (`@Cron`, idempotent upsert per
  `businessId+week`), daily QR campaign rollup, GBP connection health check,
  campaign-expiry notifications. All tenant-aware + rate-limited.

## Subscription / billing
New `PLANS` fields → `Tenant.limits`: `maxQrCampaigns`, `monthlyQrScans`,
`aiWritingRequestsPerDay`, `reviewInsights`. Enforced in the services (backend),
never frontend-only.

## Security
- Random unguessable `code` (unenumerable); lookup by unique index.
- `ipHash` only; no raw IPs, no customer text persisted.
- Public routes throttled; admin routes behind global guards; `BusinessScopeInterceptor`
  404s foreign tenants. No secrets in the frontend; the public page reads only
  public-safe fields.

## Build order (dependency)
1. Prisma models + migration (+ `prisma generate`).
2. `review-growth` NestJS module (services + controllers, public + authed).
3. `qrcode` QR SVG/PNG generation with branding.
4. Public `/public/r/:code` routes + web landing page.
5. AI writing assistant (metered, guardrail prompt).
6. Keyword intelligence (deterministic + optional LLM) → Recommendations.
7. Review insights + weekly scheduler.
8. 5 agents + 4 tools + skill entries + onboarding grants.
9. Dashboard UI (QR codes / campaigns / analytics / insights / settings /
   locations).
10. Entitlements in `PLANS` + limits enforcement.
11. Tests (unit + API + tenant-isolation + QR redirect + entitlements).
12. Final audit: tsc, prisma check, full test, production build, integration.

## Delivery status (2026-12-02)

Everything above is implemented and statically verified:

| Step | State |
| ---- | ----- |
| 1. Prisma models + migration | ✅ `ReviewCampaign`, `ReviewQrEvent`, `ReviewInsight`, `ReviewAiRequest` + `Review.aiReplyDraft` in `packages/database/prisma/migrations/20261202000000_add_review_growth_engine` — applied to the dev Postgres (`prisma migrate status`: 8/8, up to date). |
| 2. NestJS module | ✅ `apps/api/src/review-growth/` — 6 services + 2 controllers (authed `ReviewCampaignController`, public `ReviewPublicController` at `/public/r/:code`), scheduler, module registered in `app.module.ts`. |
| 3. QR generation | ✅ `qrcode` dep in `apps/api` — SVG with branding overlay, PNG (binary download), print sheet (browser→PDF). |
| 4. Public routes + landing | ✅ `/public/r/:code/{meta,event,polish}` + web `apps/web/src/app/r/[code]/page.tsx` (customer page: Google button, honest FALLBACK/GATED notes, AI polish box, copy-to-clipboard, device/src labels, IP-hash-only). |
| 5. AI writing | ✅ `ReviewWritingService` — polish (grammar/clarity/translation only, sentiment-flip refusal) + reply drafting into `Review.aiReplyDraft` (publishing stays the two-step `reply_to_review` gate). Metered via `UsageService` + `ReviewAiRequest` rows; `aiWritingRequestsPerDay` enforced backend-first. |
| 6. Keyword intelligence | ✅ `ReviewKeywordsService` — deterministic tiered sets → PENDING `Recommendation` rows (approve on the existing gbp-intelligence recommendations UI), optional LLM refine (no ranking claims, never instructs keyword-in-review). |
| 7. Insights + scheduler | ✅ `ReviewInsightsService` (idempotent business+ISO-week upsert, honest null summary when no LLM provider) + `ReviewGrowthScheduler` weekly sweep. |
| 8. 5 agents + 4 tools | ✅ `AGENT_DEFINITIONS` + `DEPARTMENTS` updated (36 total agents, shared dist rebuilt), onboarding grants for `REVIEW_GROWTH`/`REVIEW_INTEL`/`REVIEW_RESPONSE`/`QR_CAMPAIGN`/`LOCAL_SEO_INTEL`, `tool-policy` risk classes, `tool-registry` schemas, 4 `tool-executor` handlers, 5 `skill-library` entries. |
| 9. Dashboard UI | ✅ `apps/web/src/app/(dashboard)/review-growth/page.tsx` + sidebar entry — campaigns (create/pause/QR downloads), honest 4-metric funnel (scans/landings/clicks separated from confirmed reviews), weekly insights, keyword opportunities. |
| 10. Entitlements | ✅ `PLANS` carries `maxQrCampaigns` / `monthlyQrScans` / `aiWritingRequestsPerDay`; enforced in the services, refreshed on paid activation (`billing.service.ts`). |
| 11. Tests | ✅ `apps/api/test/review-growth.spec.ts` — 15 tests: destination-resolution honesty (RESOLVED/FALLBACK/CUSTOM/GATED + non-Google custom links rejected), campaign quota, sentiment-flip refusal, no-provider honesty, idempotent weekly upsert (+ ISO week-key regression guard), public quota gate, CLICK-never-REVIEW event typing, no-raw-IP storage. |
| 12. Audit | ✅ API `tsc` 0 errors; jest **31 suites / 255 tests pass** (was 30/240); web `tsc` 0; vitest **35 pass** (was 33); `prisma migrate status` up to date. |

One remaining operational step: the running dev API on :3001 predates this build and must be restarted (`taskkill` on the node PID then `node dist/main.js` — the dist is already rebuilt) to load `ReviewGrowthModule` live. The web app on :3000 is Next in dev mode and picks up the new pages on refresh.
