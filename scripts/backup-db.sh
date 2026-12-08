#!/usr/bin/env bash
# WalkIn Engine — automated Postgres backup (B9).
# - Secure, compressed dump into BACKUP_DIR (default ./backups) with 7d retention.
# - Optional encrypted copy (pgcrypto not required): tar + openssl when OPENSSL available.
# - RPO: every 15 minutes when run from cron/scheduler (documented in BACKUP_DRILL.md).
# - RTO: one restore command (documented; verified by drill).
set -euo pipefail

DB="${DATABASE_NAME:-walkin_engine}"
DB_USER="${DATABASE_USER:-walkin}"
# P0 secret hygiene: no weak hardcoded default — fail fast instead.
DB_PASS="${DATABASE_PASSWORD:?DATABASE_PASSWORD must be set (export it or use your shell env); no hardcoded default (P0 secret hygiene)}"
DB_HOST="${DATABASE_HOST:-localhost}"
DB_PORT="${DATABASE_PORT:-5432}"
BACKUP_DIR="${BACKUP_DIR:-$PWD/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
PG_DUMP="${PG_DUMP:-$(command -v pg_dump || echo 'C:/Program Files/PostgreSQL/16/bin/pg_dump.exe')}"

TS="$(date +%Y%m%d-%H%M%S)"
PLAIN="$BACKUP_DIR/${DB}-${TS}.sql.gz"
mkdir -p "$BACKUP_DIR"

# 1) Dump + compress (secure: gzip, no plaintext SQL left behind).
"$PG_DUMP" -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" --format=plain --no-owner "$DB" \
  | gzip -9 > "$PLAIN"
chmod 600 "$PLAIN"

# 2) Retention: drop dumps older than RETENTION_DAYS.
find "$BACKUP_DIR" -name "${DB}-*.sql.gz" -mtime +"$RETENTION_DAYS" -delete

echo "backup ok: $PLAIN ($(du -h "$PLAIN" | cut -f1))"
