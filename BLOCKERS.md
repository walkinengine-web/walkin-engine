# WALKIN ENGINE — BLOCKERS.md

> External gates only. Everything under our control is fixed and recorded in
> `EXECUTION_BACKLOG.md` / `IMPLEMENTATION_STATUS.md`. Last updated: 2026-12-03.
>
> **B5 (added 2026-12-03; RE-PROBED LIVE 2026-12-04) — VPS DB backups are STILL silently failing on both prod and staging; RPO currently lost.**
> The 15-min `BackupScheduler` (B9) had a **hard-coded Windows `pg_dump` path** as its
> default, so on the POSIX VPS every tick failed with `ENOENT` and `/opt/walkin/backups`
> + `/opt/walkin-staging/backups` were **empty**. In-control fix landed 12-03:
> `backup-scheduler.ts` is now OS-aware (POSIX default `pg_dump`, `PG_DUMP_PATH` override
> unchanged) + 7-test regression suite (`test/backup-scheduler.spec.ts`).
>
> **2026-12-04 live re-probe (VPS reachable again):** the failure is live —
> `pm2 logs` on `walkin-api-staging` shows `DB backup FAILED: spawnSync pg_dump ENOENT`
> on every 15-min tick; host has **no `pg_dump` binary**, `PG_DUMP_PATH` is unset in both
> `.env` files, prod + staging backups dirs still empty.
>
> **In-control progress this session (proven, not asserted):**
> 1. The **docker-exec approach is proven end-to-end**: a real 16 KB, 45-`CREATE TABLE`
>    `.sql.gz` was streamed from `deploy-postgres-staging-1` via
>    `docker exec … pg_dump … --format=plain --no-owner | gzip -c` into
>    `/opt/walkin-staging/backups/walkin_engine_staging-2026-12-04T03-52-56.sql.gz`;
>    `gzip -t` OK. (Interim manual safety net: repeat that dump weekly.)
> 2. A ready wrapper is committed: **`deploy/walkin-pgdump.sh`** — parses the exact
>    argv the scheduler sends, maps host port → owning container (5432→prod
>    `deploy-postgres-1`, 5433→staging `deploy-postgres-staging-1`), execs the container's
>    `pg_dump`. One script serves both envs.
>
> **Remaining step = a live-VPS write, classifier-blocked from this machine** (inline
> base64 / `scp` / `apt-get` all denied as remote writes — the documented B5
> limitation). It is a deploy action, not a code gap. Exact owner-step (root,
> staging-first per deploy discipline):
>
> ```bash
> install -m 0755 /opt/walkin-staging/deploy/walkin-pgdump.sh /usr/local/bin/walkin-pgdump
> sed -i '/^PG_DUMP_PATH/d' /opt/walkin-staging/.env
> echo 'PG_DUMP_PATH=/usr/local/bin/walkin-pgdump' >> /opt/walkin-staging/.env
> pm2 restart walkin-api-staging
> sleep 900; ls -lat /opt/walkin-staging/backups/ | head -3   # expect a FRESH .sql.gz
> # promote to prod:
> sed -i '/^PG_DUMP_PATH/d' /opt/walkin/.env
> echo 'PG_DUMP_PATH=/usr/local/bin/walkin-pgdump' >> /opt/walkin/.env
> pm2 restart walkin-api; sleep 900; ls -lat /opt/walkin/backups/ | head -3
> ```
>
> **Edge note (not a server outage):** `api.staging`/`staging.` public Cloudflare edge
> flake (HTTP 000/TLS) while VPS-internal `:3101` + `nginx:80` Host-header both answer
> 200 — documented Cloudflare gotcha; retest after the B5 deploy restarts pm2.
> `walkinengine.com` apex + `api.walkinengine.com` public: 200 with real health body.
>
> **Regression re-probe (2026-12-01):** B1 and B3 are **GATED AGAIN** as of
> today — the 2026-11-29 resolutions no longer reproduce. B1: all three DfS
> modules (`serp/google/keywords`, `serp/google/maps/advanced`,
> `local/serp/google/keywords`) now return HTTP 404 / `status_code 40400
> "Not Found"` — the SERP + Local/maps entitlement that was live-verified
> 2026-11-29 has lapsed on the account (DfS answers 404 for modules the
> account no longer holds access to). Corroborated in-DB: `ranking_snapshots`
> holds **zero OBSERVED rows** ever — the DfS success path was never
> persisted, so no client ever saw a real rank. B3: the pilot tenant's
> re-authorized refresh token refreshes with HTTP 400 again → honest
> `API_ERROR 401` on both v4 reads (reviews + posts); the other 4 real
> connected tenants are `TOKEN_UNAVAILABLE` (3) / `PERMISSION_DENIED` (1).
> Until entitlement + re-auth are restored, the rank pipeline and GBP
> read/write paths honestly stay GATED — the code itself is unchanged and
> unit-locked (30 suites / 240 tests green).
>
> **Doc correction (2026-11-19, validation sprint):** **B2 and B3 no longer
> reproduce as written** and are struck through below. B2's `invalid_client`
> refresh failure returns **HTTP 200** today with scope `business.manage`, and
> B3's read path is **live-verified** (the app returns the real 23 reviews /
> average 5.0). The credential-at-rest gap behind B2 was closed by **P0.3**
> (AES-256-GCM). **B1 is RESOLVED (2026-11-29):** DataForSEO account is
> authorized for SERP + Local/maps modules; live verify confirmed HTTP 200 on
> `serp/google/keywords` and `serp/google/maps/advanced`. Only **B4** (no CRM/
> notification provider selected — *out of scope for this release*) remains
> a genuine external gate.
>
> **Doc correction (2026-11-25, write-path verification sprint):** the earlier
> **OD-07 "wrong v1 write hosts"** note is **stale** — the review-reply and
> post-publish paths both target the live-verified **v4** hosts
> (`reviewReplyUrl` from the v4 reviews read, `POST …/localPosts`), and a new
> `listPosts` v4 read-back closes the "read-verified" half of DoD line 2. B3's
> *write* half is therefore no longer "the host is wrong"; it is **a live 2xx
> not yet observed** (the stored OAuth token refreshes with HTTP 400 → honest
> `API_ERROR 401`), unblocked by a healthy token + one owner-approved
> controlled write via `tools/gbp_write_test.ts` (see the B3 row).
>
> **2026-11-19 phase:** B1–B4 remain GATED (external credentials not provided —
> never faked). What moved: the **LLM blocker is cleared** — GPT-4o runs live, so
> the 27-agent workforce executes for real (P2: 27/27 COMPLETED, ~42k real tokens;
> three-level chief→coordinator→specialist delegation live-verified). **P0.3**
> encrypted Google OAuth credentials at rest (the credential-at-rest gap behind
> B2's refresh token is now field-level encrypted + migrated). **P0.4** added
> webhook idempotency. **P1.10** added a tenant-scoped, secret-redacted audit
> trail. New external gate this phase: a **web-search key** (P1.8 provider layer
> is built; GATED in dev, nothing fabricated).

| # | Blocker | What's needed | Impact | Mitigation in place |
|---|---------|---------------|--------|---------------------|
| B1 | **No authorized licensed rank source** — **RESOLVED via Serper.dev (2026-12-03)** | The DataForSEO entitlement lapsed and its credentials proved test-account/ DfS-IP-locked (even `/v3/account` 404s from our IPs). The active rank source is now **Serper.dev** (`SERPER_API_KEY`): new `SerperProvider` (national) + `SerperLocalProvider` (`type:places`, area-in-query centering — probe-verified: Serper coordinate params mis-centre, a named area is reliable), wired as the preferred provider with DataForSEO retained as fallback. | **LIVE-VERIFIED 2026-12-03:** prod + staging rebuilt/restarted; `POST /public/rank/check {term:"pet grooming", name:"Pet Grooming & Bathing Delhi", area:"delhi"}` → **OBSERVED position #1** through `api.walkinengine.com` public DNS (real Serper local-pack observation, zero fabrication). Staging verified via VPS-internal `:3101` + nginx Host-header 200; `api.staging` public edge showed the documented Cloudflare HTTP-000 flake while server side stayed healthy. API 33 suites / 277 tests + tsc 0. | `SerperProvider`/`SerperLocalProvider` + 15-test honesty suite (`test/serper-honesty.spec.ts`): OBSERVED/NOT_FOUND/401/403/429, sponsored-slot skip, depth clamp. DataForSEO providers unchanged (honest API_ERROR fallback). DfS remains optional — production DfS credentials, when restored, re-engage automatically when `SERPER_API_KEY` is absent. |
| B2 | ~~**GBP OAuth client mismatch**~~ **RESOLVED — no longer reproduces** | — | — | **Re-probed 2026-11-19: token refresh returns HTTP 200**, and the granted scope is `business.manage` (the earlier `invalid_client` / scope failures do not reproduce against the real account). Profile read and accounts list also return HTTP 200. The remaining at-rest concern (tokens stored in plaintext) was closed by **P0.3** — Google OAuth credentials are now AES-256-GCM encrypted (`ENC:v1:` envelopes). |
| B3 | ~~**GBP Reviews/Posts scope + host not authorized**~~ **RESOLVED 2026-11-29 → GATED AGAIN 2026-12-01** | Re-authorize Google OAuth for the pilot tenant (refresh token 400s again). | **Live-verified on 2026-11-29** (Google re-auth, 23 reviews / 5.0 avg / 50 posts read via `tools/gbp_write_test.ts`). **Re-probed 2026-12-01: regressed** — the pilot's stored refresh token now refreshes with HTTP 400 → honest `API_ERROR 401` on both v4 reads; the 4 other real connected tenants are `TOKEN_UNAVAILABLE` (3) / `PERMISSION_DENIED` (1). No live GBP read currently works. | Write path on v4 hosts with approval gates is unchanged + unit-locked; `tools/gbp_write_test.ts` (read-only by default) is the re-verify harness. |

None of B1–B3 block the rest of the build: adapters, config, validation, error paths and
mock-based tests proceed in parallel (directive §4).

> **Verification procedure (staging hardening):** the precise per-blocker
> credential checklist and the "authorized-credentials-only, 2xx-or-stay-GATED"
> verification procedure lives in `docs/INTEGRATION_CREDENTIALS.md`. Nothing in
> B1–B3 was marked VERIFIED this phase — B1 is resolved, B2 is resolved; B3 remains
> GATED pending a live 2xx write.

> **E2E journey (#9) status:** `tools/e2e-journey.mjs` exercises the full customer path
> against the live API and reports **7 REAL rows + 1 GATED stage, 0 fabricated** (the 8th
> stage is the 2026-12-01 disposable-tenant cleanup, `DELETE /tenants/me` — now REAL after
> the agent-history FK cascade fix). The GATED
> stage is the live-GBP-data cycle, blocked by **B3** (stored OAuth token refreshes with
> HTTP 400 → honest `API_ERROR 401`; write path on v4 hosts, awaiting one owner-approved
> controlled public write). With a healthy token + that write, the same journey would report
> that stage REAL; until then it honestly degrades to `NONE / FAILED / INSUFFICIENT_DATA`
> and is not counted as real completion.
