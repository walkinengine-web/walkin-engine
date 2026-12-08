# WalkIn Engine — Redis-Dependent Verification (separate record)

Recorded apart from the general audit. Captures the task-processing / queue
health evidence, which depends on Redis + BullMQ and must not be conflated with
core `/health`.

## Health indicator separation (requirement #2, #3, #4)

- **Core `/health`** — database only (`PrismaHealthIndicator`). Stays `ok` when
  Redis is down. This is the *core-service* indicator.
- **`GET /health/dependencies`** (new) — Redis + BullMQ readiness, kept **separate**:
  - `taskProcessingHealthy` — `true` **only** when Redis PINGs AND the `tasks`
    queue returns counts. Never true while Redis is unavailable.
  - `redis` — `up`/`down` via a PING on the tasks queue's own ioredis connection
    (no second pool).
  - `queue` — `tasks` BullMQ per-state counts via `getJobCounts()`.
  - `taskProcessingHealthy:false` is returned explicitly on a Redis outage, so
    the task-processing system is **never reported fully healthy** while Redis
    is down.

Implementation: `apps/api/src/health/redis-health.service.ts`
(+ wiring in `health.module.ts`, endpoint in `health.controller.ts`).
tsc EXIT=0, `build:api` EXIT=0.

### Down-state proof (Redis stopped)
```
GET /health/dependencies →
{"taskProcessingHealthy":false,
 "redis":{"status":"down","error":"Reached the max retries per request limit (which is 20)..."},
 "queue":{"status":"unknown","note":"not checked — redis down"}}
GET /health → {"status":"ok", ...database up}   (core stays ok, by design)
```

## Redis restart + verification (requirement #5)

Memory pre-start: **~7–8 GB free of 16 GB** (well above Redis's 256 MB cap) —
sufficient, so the restart was safe.

| # | Check | Command / source | Result |
|---|---|---|---|
| 1 | redis-cli ping | `tools/redis/redis-cli.exe -a <pw> ping` | `PONG`, exit 0 |
| 2 | API Redis connectivity | `GET /health/dependencies` | `redis.status = up` (`pong: PONG`) |
| 3 | BullMQ queue health | `GET /health/dependencies` | `queue.status = up`, name `tasks`, counts returned |
| 4 | Task enqueue → processing → completion | `node tools/e2e-journey.mjs` (enqueues 20 tasks) + queue read-back | queue counts moved: `waiting:22 active:1 completed:4 failed:0`; journey observed `lastCycle=COMPLETED` (DB read-back, not fabricated) |
| 5 | Autopilot cycle execution | journey stage 5 (`POST /autopilot/gbp-cycle/:businessId`) | cycle mechanism ran end-to-end; the *data* stage is honestly GATED (fake GBP creds → `location=NONE, profile=FAILED`), which is the external gate, not a Redis/queue defect |

Journey overall: **6 REAL + 1 GATED + 0 FAILED**, exit 0 — unchanged from the
pre-Redis-down run, confirming the task-processing path restored to healthy.

## What is vs. is not proven here

- **Proven:** Redis PING, API↔Redis connectivity, BullMQ queue round-trip,
  tasks moving through the queue (completed>0, failed=0), autopilot cycle
  execution + status read-back.
- **Not proven / still GATED (external, not Redis):** live GBP data in the
  cycle stage (needs an authorized GBP OAuth client + licensed rank source —
  B1/B2), so the cycle's *data* output remains honest "unavailable", never
  fabricated. See `BLOCKERS.md` + `docs/INTEGRATION_CREDENTIALS.md`.
