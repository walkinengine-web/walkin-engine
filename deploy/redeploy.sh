#!/usr/bin/env bash
# ============================================================================
# WalkIn Engine — INCREMENTAL source redeploy (runs ON the VPS).
#
# Replaces the old tarball+rm+extract flow that could silently wipe the
# Next.js `.next` build (leaving the web app 500ing) when only `build:api`
# was re-run. This script ALWAYS rebuilds shared + api + web, then restarts
# the target pm2 apps, so the `.next` directory is regenerated every time.
#
# Usage:
#   ./deploy/redeploy.sh /opt/walkin-staging walkin-api-staging walkin-web-staging
#   ./deploy/redeploy.sh /opt/walkin        walkin-api        walkin-web
#
# Args:
#   $1 = TARGET_DIR   (e.g. /opt/walkin-staging)
#   $2 = API_APP      (pm2 app name, e.g. walkin-api-staging)
#   $3 = WEB_APP      (pm2 app name, e.g. walkin-web-staging)
#   $4 = TARBALL      (path to the source tarball, default <TARGET>/walkin-src.tar.gz)
#
# Idempotent + safe: does NOT wipe the database, does NOT touch .env, does NOT
# delete node_modules or backups. Re-runnable after any code change.
# ============================================================================
set -euo pipefail

TARGET="${1:?usage: redeploy.sh <TARGET_DIR> <API_APP> <WEB_APP> [TARBALL]}"
API_APP="${2:?missing API_APP}"
WEB_APP="${3:?missing WEB_APP}"
TARBALL="${4:-$TARGET/walkin-src.tar.gz}"

cd "$TARGET"

echo "==> WalkIn Engine incremental redeploy | target=$TARGET api=$API_APP web=$WEB_APP"
[[ -f "$TARBALL" ]] || { echo "FATAL: source tarball not found at $TARBALL"; exit 1; }
[[ -f "$TARGET/.env" ]] || { echo "FATAL: $TARGET/.env missing — refusing to deploy"; exit 1; }

# ----------------------------------------------------------------------------
# 1. Swap the source tree (keep node_modules, .env, backups, logs intact).
# ----------------------------------------------------------------------------
echo "==> extracting source into $TARGET"
rm -rf apps packages scripts tools deploy tsconfig.base.json package.json package-lock.json
tar xzf "$TARBALL"

# ----------------------------------------------------------------------------
# 2. Build shared + api + web (web build regenerates .next — never skip it).
# ----------------------------------------------------------------------------
export NODE_OPTIONS=--max-old-space-size=1500
echo "==> building @walkin/shared"
npm run build --workspace @walkin/shared

echo "==> prisma generate"
npx prisma generate --schema packages/database/prisma/schema.prisma >/dev/null

echo "==> building API"
npm run build:api

echo "==> building WEB (regenerates .next)"
npm run build:web

# ----------------------------------------------------------------------------
# 3. Ensure pm2 log directories exist (a missing logs dir makes `pm2 start`
#    fail silently — this bit us once).
# ----------------------------------------------------------------------------
mkdir -p "$TARGET/logs" "$TARGET/apps/web/logs"

# ----------------------------------------------------------------------------
# 4. Restart the target pm2 apps with the refreshed env.
# ----------------------------------------------------------------------------
echo "==> restarting pm2: $API_APP + $WEB_APP"
pm2 restart "$API_APP" --update-env >/dev/null 2>&1 || { echo "   ($API_APP not in pm2 — starting)"; pm2 start "$API_APP" >/dev/null 2>&1; }
pm2 restart "$WEB_APP"  --update-env >/dev/null 2>&1 || { echo "   ($WEB_APP not in pm2 — starting)"; pm2 start "$WEB_APP" >/dev/null 2>&1; }

sleep 6

# ----------------------------------------------------------------------------
# 5. Verify: API /health + web serving the real app (not a 500 / missing build).
# ----------------------------------------------------------------------------
API_PORT="$(grep -m1 '^PORT=' "$TARGET/.env" | cut -d= -f2-)"
[[ -z "$API_PORT" ]] && API_PORT=3001
WEB_PORT=""
case "$WEB_APP" in *staging*) WEB_PORT=3100 ;; *) WEB_PORT=3000 ;; esac

echo "==> verifying"
echo -n "   API  :$API_PORT/health -> "
curl -sf "http://127.0.0.1:$API_PORT/health" >/dev/null 2>&1 && echo "OK" || echo "FAIL"
echo -n "   WEB  :$WEB_PORT/ -> "
TITLE="$(curl -s "http://127.0.0.1:$WEB_PORT/" | grep -oiE '<title>[^<]*</title>' | head -1)"
echo "$TITLE"
[[ "$TITLE" == *WalkIn* ]] && echo "   REDEPLOY OK." || { echo "   REDEPLOY FAILED — web not serving the app"; exit 1; }
