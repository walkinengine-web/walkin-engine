# B9 — Backup & Disaster Recovery (evidence)

## What was built
- `apps/api/src/scheduler/backup-scheduler.ts` — in-app cron `*/15 * * * *`:
  `pg_dump` (plain) → gzip → `apps/api/backups/`, chmod 600, 7-day retention
  prune. Failures log-critical (limitation: no external alert channel yet — K).
- `scripts/backup-db.sh` / `scripts/restore-db.sh` — POSIX equivalents (env-driven,
  same retention), for hosts without the Node app.

## Restore drill — closure-phase re-run (fresh, against a scheduler-produced dump)
```
Latest cron dump:  walkin_engine-2026-11-17T20-00-00-020Z.sql.gz   (BackupScheduler "DB backup ok" in api-audit.log)
createdb walkin_engine_drill2
gunzip -c <dump> | psql -d walkin_engine_drill2 --single-transaction -v ON_ERROR_STOP=1   # EXIT 0
table parity live vs restored (all MATCH):
  tenants=141=141  businesses=92=92  users=139=139  agents=2106=2106  tasks=746=746  subscriptions=78=78
DROP DATABASE walkin_engine_drill2
```
(Earlier same-phase drill: 133/133, 83/83, 131/131, 71/71 — counts grow with
live test traffic; the scheduler dump used here was produced by the in-app
cron, confirming the 15-min automation is running.)

## Documented RPO / RTO
| | Target | Basis |
|---|---|---|
| RPO (Postgres) | **15 min** | 15-min cron dumps; worst case = last successful dump |
| RTO (Postgres) | **~30 min** | one `restore-db.sh <dump>` run (drill: single-transaction load < 2 min for 1.75 MB dump; +30 min allowance for sizing up with real data) |
| RPO/RTO (Redis) | n/a — **not durable** | BullMQ job state is in-memory; on Redis loss, in-flight agent tasks are lost. Mitigation: tasks are re-derivable — `AgentSchedulerService`/`GbpCycleScheduler` re-enqueue the full sweep, and task rows in Postgres are the source of truth. **Documented, not solved** (persistence = out of pilot scope) |

## What's NOT covered (honest)
- No off-host/secure storage of dumps (same host; prod should ship to S3 — `S3_ENDPOINT` env already in `.env.example`). GATED on real storage creds.
- No monitoring alert on backup gap (K-area).
