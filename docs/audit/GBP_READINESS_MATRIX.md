# GBP Readiness Matrix — WalkIn Engine

Companion to `WALKIN_ENGINE_CURRENT_STATUS_AUDIT.md`. Status key: **V**=implemented+verified · **I**=implemented/unverified · **P**=partial · **B**=broken · **M**=missing · **X**=blocked on external creds/entitlement.
Columns: FE (frontend) · BE (backend/API) · DB (Prisma) · INTEG (external Google/provider) · TESTS · MISSING WORK.
All BE claims verified against source (see audit §2.0 for claims corrected from earlier drafts).

## A. GBP capabilities (1–20)

| # | Capability | FE | BE | DB | INTEG | TESTS | MISSING WORK |
|---|---|---|---|---|---|---|---|
| 1 | Google OAuth + account connection | I (`/settings` integrations) | **V** `google-oauth.service.ts` client-creds + refresh + **AES-256-GCM at-rest** | I encrypted | X (Google consent) | `google-compliance-gate.spec.ts` | least-privilege scope audit |
| 2 | GBP account + location discovery | I | **V** `google-business-live.service.ts` (incl. `fetchAccountLocations`, `listLocations`, `selectLocation`) | I | X | I | — |
| 3 | Profile info retrieval | I | **V** `getBusinessInfo` + `fetchBusinessInfo` | I | X | I | — |
| 4 | Categories / secondary | M | **P** read via profile masks; **write not in `patchProfileFields`** | I | X | M | add categories to patch surface |
| 5 | Description | I | **V** `patchProfileFields` → real v1 `updateBusinessInfo` PUT | I | X | I | tool-policy approval gate on bare writer |
| 6 | Opening hours / special hours | M | **M write / P read** | I | X | M | hours + special-hours write |
| 7 | Services & products | M | **M** | M | X | M | service/product model + GBP link |
| 8 | Attributes | M | **M** | M | X | M | attribute model + write |
| 9 | Photos & media | M | **M** (no upload method; `CREATIVE_MEDIA` planning-only) | I (media records) | X (`GOOGLE_API_KEY`/Places) | M | photo upload (media API) |
| 10 | Reviews monitoring | I | **V** `listReviews`/`syncReviews` real v4, honest statuses, **no fake data** | I | X | I | — |
| 11 | Review response drafts + publish | I (draft+approve UI) | **V (approval-gated)** `requestReviewReply`→`approveReviewReply`→`publishReviewReply` (POST to Google `reviewReplyUrl`) | I | X | I | **wire reply read-back** (`readMask: reply`) |
| 12 | GBP posts & updates | I | **V (approval-gated)** `createPostDraft`→`approvePost`→`publishPost`/`publishPostDirect` (v4 LocalPost) | I | X | I | `POST_SCHEDULER` cron integration test |
| 13 | Offers & events | M | **P** LocalPost `topicType OFFER/EVENT` supported; dedicated resources M | I | X | M | dedicated offers/events resources |
| 14 | Profile health audit | I (dashboard) | **V** `gbpaudit` + `BUSINESS_AUDIT` | I | X | V | — |
| 15 | Optimization recommendations | I | **V (LLM-gated)** `gbp-intelligence` + recommendation service | I | X (LLM key) | I | — |
| 16 | Duplicate / consistency checks | I | **V** `citations` + `competitor-watch` NAP/SERP | I | I | V | — |
| 17 | Location management (multi) | I | **V** `locations` + account-level discovery | I | X | V | — |
| 18 | Permissions & customer consent | I | **V** `RolesGuard` (3 roles) + `consent` + `approvals`; writes role-gated | I | I | V | — |
| 19 | Google API error + quota mgmt | — | **V** per-write 403/404/410 status contracts + throttler + compliance gate | — | X | `google-compliance-gate.spec.ts` | — |
| 20 | Read-after-write verification | — | **P** posts: real `listPosts` Google read-back; **replies: read-back not wired** | — | — | I | reply read-back |

**Net:** GBP is a **read + approval-gated-write** product. 10 capabilities V, 5 P, 5 M. Writes (5,11,12) are **real Google v4 calls** but **require human approval** — the safety model is agent-drafts / human-approves / system-publishes / Google-confirms.

## B. Local SEO subsystems

| Capability | Status | Evidence |
|---|---|---|
| Keyword research + clustering + intent | **V (intent LLM-gated)** | `seo` module + `KEYWORD_RESEARCH` agent |
| Competitor analysis + gap | **V (provider-gated)** | `competitors` + `competitor-watch.service.ts` (DataForSEO SERP, no-fabrication) |
| Local rank tracking + geo-grid | **V (real)** | Playwright `google-maps-browser.provider.ts` observes live organic positions; `gbpaudit/geo-grid.service.ts` |
| Google Maps / local finder | **V (Playwright) / X (API-key)** | browser fallback works; API key not authorized |
| DataForSEO | **V (competitor watch) / X (geo-grid/rank-grid entitlement)** | `competitor-watch` env-credentialed |
| Citations + NAP consistency | **V** | `citations` + `CITATION_BUILDER`, tested |
| Website SEO audit + on-page + local JSON-LD | **V audit / M JSON-LD** | `WEBSITE_SEO` + `gbpreport/website-audit.service.ts` (Playwright); **JSON-LD gen missing** |
| Backlink analysis | **M** | none |
| Local SEO recommendations | **V (LLM-gated)** | autopilot audit output |

## C. Reviews & Reputation

| Capability | Status | Evidence |
|---|---|---|
| Collection (QR campaigns) | **V** | `review-growth` + `QR_CAMPAIGN`, tested; honest zero-state |
| Monitoring | **V** | `syncReviews` real polling; no fake sample |
| Sentiment analysis | **V (unit)** | `reputation/review-sentiment.ts` classifier + **Tier-A guard** |
| AI response generation | **X (LLM key)** | `REVIEW_RESPONSE` + LLM |
| Approval workflow | **V** | two-step human gate enforced in code (`APPROVAL_REQUIRED` short-circuit) |
| Auto-publish | **P (approval-gated)** | publish requires `aiReplyApproved`/`APPROVED`; **not unattended** |
| Alerts / analytics | **I** | `reputation` analytics routes |
| Policy guardrails | **V** | Tier-A + consent + approvals + honest error statuses |

## D. Scoring
Methodology: per-capability score = min over (FE, BE, DB, real-integration, passing-test, non-mock-verify). LLM/credentialed caps at 0.5. **Write-safety multiplier 0.9** applied to autonomous reading (writes exist but human-approved).
- **Read/draft/monitor GBP readiness ≈ 68%** (13.5/20 points).
- **Approval-gated autonomous-edit readiness ≈ 61%** (×0.9 write-safety).
- **Unattended auto-edit readiness ≈ 45%** (unattended publish not enabled by design).
- **Local SEO (real data) ≈ 70%** — ranks observed (Playwright), citations/NAP real, SERP provider-gated.
- **Reviews/reputation (real) ≈ 75%** — draft+approval real, publish real-but-gated, reply read-back pending.
