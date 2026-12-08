# Production Readiness Report — WalkIn Engine (READ-ONLY)

Companion to `WALKIN_ENGINE_CURRENT_STATUS_AUDIT.md`. Status key: **V** verified · **I** unverified · **P** partial · **B** broken · **M** missing · **X** blocked on external creds.
All load-bearing claims re-verified against source after draft; corrections to the initial sub-audit are marked.

## 1. Safe checks actually run (2026-12-08)
| Check | Result |
|---|---|
| API `tsc --noEmit` | ✅ exit 0 |
| API `nest build` | ✅ `dist/main.js` |
| API `jest` | ✅ **38 suites / 316 tests passed** |
| Web `vitest` | ✅ **35/35 passed** |
| Web `next build` | ✅ exit 0 (stale `.next/types` cache regenerated; source clean) |
| Web `tsc --noEmit` | ⚠️ exit 1 — **all errors from stale generated `.next/types` cache (gitignored)**, source clean |
| `git check-ignore` / `git ls-files` on artifacts | ❌ `.env.bak.1794831890`, `apps/api/backups/*.sql.gz` × 7, `EventLog.dll` **are tracked, NOT ignored** |
| `npm audit --omit=dev` | ⚠️ high-severity advisories in transitive deps (body-parser, express, legacy `bull`) |
| Destructive / live-mutation ops | **Not run** (per scope: no DB writes, no GBP edits, no billing) |

## 2. Readiness by domain (verified states)
| Domain | Readiness | Verdict |
|---|---|---|
| AuthN/Z (JWT/bcrypt/next-auth/Roles) | **V** | global guards in `main.ts` ordered Jwt → Tenant → Roles (correct) |
| Multi-tenant isolation (Prisma) | **V** | request-scoped proxy + `assertTenant`, ~145 methods/55 files (sample-verified) |
| Multi-tenant isolation (in-memory) | **P** | ~11 services hold `Map`s; tenant-keying unverified |
| OAuth token storage | **V** | `credential-cipher.service.ts` AES-256-GCM; **prod refuses boot without `CREDENTIAL_ENCRYPTION_KEY`**; legacy-plaintext rows idempotent for migration |
| Secrets hygiene | **B** | `.env.bak.*` + `backups/*.sql.gz` + `EventLog.dll` tracked in git; no in-repo pre-commit secret scan found |
| Dependency health | **P** | `npm audit` high-severity (body-parser/express/bull); legacy `bull` coexists with `bullmq` |
| GBP read/monitor | **V** | real v4 clients, honest zero-state |
| GBP writes (review reply / post / profile patch) | **V (approval-gated)** | real Google v4 calls; two-step human approval enforced in code; `APPROVAL_REQUIRED` short-circuits |
| Write verification | **P** | post read-back real (`listPosts`); **reply read-back not wired** |
| Local SEO real data | **V / X** | Playwright Maps observed ranks (no fabrication); DataForSEO watch (creds-gated); geo-grid entitlement X |
| Reviews/reputation | **V** | draft → human approval → publish; sentiment + Tier-A guard |
| Billing | **V code / X live** | 76 tests; provider keys empty in prod `.env` |
| LLM features | **X** | graceful "not configured"; key-gated |
| Redis/BullMQ | **V** | 2 queues; stale-task reaper integration-tested |
| Cron workers | **P** | services unit-tested; cron-tick paths untested |
| Google policy compliance | **V** | 429/403 gate + backoff tested; writes human-approved; honest "API Access Required" handling |
| Audit logs / error handling | **V** | `audit` module + winston rotating files; per-write status contracts |
| Observability (Sentry) | **M** | dep present, not wired at runtime |
| Deploy | **I** | `deploy/` scripts + Dockerfiles + compose; **live VPS proof not re-run in this audit (owner step)** |

## 3. Launch blockers (must-fix before customer GBP onboarding)
1. **Purge git-tracked secret-shaped artifacts** (`.env.bak.1794831890`, `backups/*.sql.gz`, `EventLog.dll`) + git-history scrub + `.gitignore` + pre-commit secret scan.
2. **Patch transitive dependency advisories**; drop legacy `bull`.
3. **Verify/fix tenant-keying of all in-memory Maps** (cross-tenant + multi-process).
4. **Confirm `CREDENTIAL_ENCRYPTION_KEY` is provisioned in prod `.env`** (without it, prod boot correctly refuses to start — so verify, don't assume).
5. **Provision provider keys** (LLM / Google OAuth / DataForSEO / Razorpay-Stripe) — until then features report "not configured" (documented behavior, not a bug).

## 4. Readiness score (weighted, post-correction)
| Pillar (weight) | Score | Notes |
|---|---|---|
| Security (30%) | 0.70 | cipher + guards strong; git artifacts + deps drag it |
| Stability (20%) | 0.85 | builds/tests green; compliance gate tested |
| GBP functional (25%) | 0.68 read / 0.61 approval-gated | per matrix methodology |
| Data integrity (15%) | 0.80 | observed ranks, no fabrication; in-memory Maps unverified |
| Ops/deploy (10%) | 0.60 | scripts exist; no live health CI; Sentry unwired |

**Weighted production readiness ≈ 0.73 (73%) for the approval-gated product model (read/monitor/draft/with-human-approved-publish); ≈ 0.50 if the bar is unattended autonomous editing (not enabled by design).**

## 5. Customer onboarding verdict
- **Onboard for read/monitor/draft + approval-gated publishing:** ready **after the 5 launch blockers** — the write architecture (two-step approval, roles, consent, honest statuses, Google read-back) is already the safe model.
- **Unattended auto-publish:** **do not** — not implemented and deliberately out of scope; enabling it would require new consent semantics.
- **Billing live:** **NOT ready** — keys empty; shows "not configured" until owner supplies them.
- **Live VPS/staging proof:** pending owner step per `CLAUDE.md` deploy discipline (staging first, external clean-path verification).

## 6. Follow-up checks NOT performed (live-system or credential-gated)
- Live `/health` on VPS (would hit running system).
- Real-Google e2e of the approval-gated writes (needs a connected tenant + approval).
- Real-LLM e2e (key-gated).
- VPS deploy re-verification.
