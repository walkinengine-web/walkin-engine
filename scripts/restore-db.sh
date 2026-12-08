#!/usr/bin/env bash
# WalkIn Engine — Postgres restore (B9 disaster-recovery drill).
# Usage: restore-db.sh <backup.sql.gz> [target_db]
# Restores a compressed dump into a target database (default: a fresh
# `walkin_engine_restore` so the live DB is never clobbered in-place).
set -euo pipefail

DUMP="${1:?usage: restore-db.sh <backup.sql.gz> [target_db]}"
DB="${2:-walkin_engine_restore}"
DB_USER="${DATABASE_USER:-walkin}"
# P0 secret hygiene: no weak hardcoded default — fail fast instead.
DB_PASS="${DATABASE_PASSWORD:?DATABASE_PASSWORD must be set (export it or use your shell env); no hardcoded default (P0 secret hygiene)}"
DB_HOST="${DATABASE_HOST:-localhost}"
DB_PORT="${DATABASE_PORT:-5432}"
PSQL="${PSQL:-$(command -v psql || echo 'C:/Program Files/PostgreSQL/16/bin/psql.exe')}"

# Create the target db if missing (ignore existing).
if ! "$PSQL" -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" 2>/dev/null | grep -q 1; then
  "$PSQL" -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -c "CREATE DATABASE $DB;"
fi

gunzip -c "$DUMP" | "$PSQL" -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB" --single-transaction -v ON_ERROR_STOP=1
echo "restore ok into '$DB' from $DUMP"
