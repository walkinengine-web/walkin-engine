# Optimization Backlog — WalkIn Engine (READ-ONLY audit)

Companion to `WALKIN_ENGINE_CURRENT_STATUS_AUDIT.md`. Ordered P0 → P3. Each item: why (verified evidence), what, acceptance criteria. **No application code was changed by this audit.**
Reflects the *corrected* picture (approval-gated GBP writes exist; rank data is observed, not mock; tokens are encrypted at rest). Do **not** rebuild the "Do-NOT-rebuild" list at the bottom.

## P0 — Security & data hygiene (gate for any customer GBP connect)
| ID | Item | Evidence | Acceptance |
|---|---|---|---|
| P0-1 | **Purge git-tracked secret-shaped artifacts**: `.env.bak.1794831890`, `apps/api/backups/walkin_engine-*.sql.gz` (×7), `EventLog.dll`; add `.gitignore` entries; git-history scrub (BFG/filter-repo); add a **pre-commit secret scan** (gitleaks/trufflehog) in-repo | `git ls-files` shows them tracked; `git check-ignore` confirms they are **not** ignored | clean `git status`; no `.env*`/`.sql.gz`/`.dll` in `git ls-files`; scanner in CI |
| P0-2 | **Patch transitive dep advisories**: bump NestJS 10→latest, address body-parser/express CVEs, **remove legacy `bull`** (keep `bullmq`) | `npm audit --omit=dev` reports high-severity advisories | `npm audit --audit-level=high` clean |
| P0-3 | **Verify/fix tenant-keying** of in-memory `Map`s in ~11 services (`memory/business-memory`, `reputation/review-sentiment`, `gbpreport/*`, `reporting`, `admin`, `autopilot/gbp-cycle`, …) | Maps present; per-Map tenant-keying unverified | two tenants see disjoint data in every Map-backed service; Redis-backed where multi-process |
| P0-4 | **Confirm `CREDENTIAL_ENCRYPTION_KEY` provisioned in prod `.env`** (prod boot correctly refuses to start without it — verify, don't assume) | `credential-cipher.service.ts` throws in prod when key absent | prod boot log shows encryption active (not dev passthrough) |

## P1 — Write-surface + read-back depth
| ID | Item | Evidence | Acceptance |
|---|---|---|---|
| P1-1 | **Wire review-reply read-back** into the publish flow (`listReviews` with `readMask: '…reply'` confirm the posted reply) | `publishReviewReply` posts to Google `reviewReplyUrl` but doesn't re-read; `listPosts` read-back exists only for posts | a published reply is marked confirmed only after Google returns it |
| P1-2 | **Extend `patchProfileFields`** to categories, opening hours, special hours — same approval + role gates | current patch surface = website/primaryPhone/description only | each new field has a unit test + honest status contract |
| P1-3 | **Photo upload** (Google media API) + `GOOGLE_API_KEY` provisioning decision | capability 9 missing; key unconfigured | upload + read-back test (owner-gated) |
| P1-4 | **Tool-policy approval gate on the bare writers** (`publishPostDirect`, `patchProfileFields`) | service comments say the gate is at the tool-policy layer; verify it's enforced for all entry points | integration test: bare writer rejects without an approved draft |

## P2 — Test depth + data provider
| ID | Item | Evidence | Acceptance |
|---|---|---|---|
| P2-1 | **Agent integration tests** for the 5 WORKING-class agents + GBP/reviews paths (mock Google HTTP, real executor + Prisma) | all 36 agent specs mock executor/LLM | ≥8 agent paths proven through real tool executor + DB |
| P2-2 | **Cron integration tests** (`post-scheduler.cron.ts`, `gbp-cycle.scheduler.ts`): schedule tick → DRAFT→PUBLISHED (mock Google) | cron-tick paths untested | scheduled post transitions via real @nestjs/schedule tick |
| P2-3 | **Guard-ordering regression test** (401 vs 200 matrix across all controllers) | P0 hardening | every controller asserts 401 on bad token |
| P2-4 | **DataForSEO entitlement decision** for geo-grid/rank-grid (or standardize on the Playwright Maps provider as the rank source) | geo-grid/rank-grid blocked on DataForSEO local/maps entitlement | provider decision documented; CI asserts |
| P2-5 | **Live health-check CI** hitting `/health` + smoke e2e on staging | no CI health gating | CI fails on 5xx or missing `/health` |

## P3 — Missing feature surface + hardening
| ID | Item | Evidence | Acceptance |
|---|---|---|---|
| P3-1 | **Dedicated offers & events resources** (capability 13 — currently only LocalPost `topicType OFFER/EVENT`) | partial | end-to-end create/approve/publish (mock then real) |
| P3-2 | **Local JSON-LD schema generator** for the customer website | not found | generator + test against sample business data |
| P3-3 | **Backlink analysis** — build or explicitly scope "not supported" | missing | feature decision documented |
| P3-4 | **Wire Sentry** at runtime (dep present, unused) | dep-only | error events surface in staging |
| P3-5 | **Reconcile "31 vs 36" across docs/memory** so operators stop using the stale count | audit §2.0 | all docs say 36; a test asserts shared-constant count === registry count |
| P3-6 | **Owner step:** VPS staging deploy + live proof, then production promotion (per `CLAUDE.md`); provider-key provisioning runbook in `docs/ENVIRONMENT_SETUP.md` (names only) | deploy not re-verified in this read-only audit | staging live proof; prod promotion; keys documented |

## Do-NOT-rebuild list (verified working)
- **Approval-gated GBP v4 write architecture** — `requestReviewReply`→`approveReviewReply`→`publishReviewReply`; `createPostDraft`→`approvePost`→`publishPost`/`publishPostDirect`; `patchProfileFields`; `listPosts` read-back; per-write honest status contracts. *Extend, don't replace.*
- **`credential-cipher`** (AES-256-GCM at-rest, prod boot-refusal, key rotation, legacy idempotent decrypt).
- **Global guard ordering** (Jwt → Tenant → Roles in `main.ts`).
- **Playwright Google Maps rank provider** (observed-rank honesty: never invents a position).
- **Autopilot loop** (`autopilot.service` + `gbp-cycle`/`gbp-loop` + typed workflows) — agents work together.
- **Citations/NAP + competitor DataForSEO watch** (no-fabrication contract).
- **QR review-growth campaigns + honest zero-state** (`review-growth.scheduler.ts`).
- **Razorpay/Stripe billing engine + entitlements** (76 tests).
- **44-model Prisma schema + 9 migrations; BullMQ scheduler + stale-task reaper; 429/403 Google compliance gate.**

## Sequencing
`P0 (security hygiene) → P1 (write depth + read-backs) → P2 (test depth + data provider) → P3 (feature surface + hardening) → owner step (staging live proof → production promotion → credential provisioning).`
