#!/usr/bin/env bash
# ============================================================================
# WalkIn Engine — IP-mode VPS deploy (Ubuntu 22.04, CloudonFire).
#
# Runs ON THE VPS at /opt/walkin. No domain / no Caddy yet: Web on :3000,
# API on :3001, both reachable at http://<VPS_IP>...  (Switch to the domain +
# Caddy + auto-HTTPS path later by running deploy/setup-vps.sh instead.)
#
# What it does:
#   1. Node 20, Docker, pm2, 2GB swap
#   2. Production .env from deploy/.env.production.template + IP overrides +
#      (optional) provider keys carried over from ./.env.backup-dev
#   3. Postgres 16 + Redis 7 in Docker (localhost-only ports)
#   4. npm ci, shared build, prisma generate + migrate deploy, api + web build
#      (web bakes NEXT_PUBLIC_API_URL=http://<IP>:3001 so the browser reaches
#       the API directly in IP mode)
#   5. pm2 (1 api proc = HTTP + queue processors, 1 web proc = next start)
#
# Idempotent: safe to re-run after code updates (rebuild + re-migrate + reload).
# Does NOT wipe the database.
#
#   IP  = 89.251.29.95   (override:  VPS_IP=1.2.3.4 sudo ./deploy/deploy-ip.sh)
# ============================================================================
set -euo pipefail

IP="${VPS_IP:-89.251.29.95}"
APP="/opt/walkin"
WEB_URL="http://$IP:3000"
API_URL="http://$IP:3001"
cd "$APP"

# Generated secrets. On a re-deploy, reuse the existing ones: the Postgres
# password is baked into the docker volume at first boot, and rotating
# CREDENTIAL_ENCRYPTION_KEY would make stored integrations undecryptable.
if [[ -f "$APP/.env" ]] && grep -q '^POSTGRES_PASSWORD=' "$APP/.env"; then
  # -m1: take the first occurrence only — an earlier run may have appended a
  # duplicate key; a multi-line value would break sed/env interpolation.
  POSTGRES_PASSWORD=$(grep -m1 '^POSTGRES_PASSWORD=' "$APP/.env" | cut -d= -f2-)
  REDIS_PASSWORD=$(grep -m1 '^REDIS_PASSWORD=' "$APP/.env" | cut -d= -f2-)
  AUTH_SECRET="$(grep -m1 '^AUTH_SECRET=' "$APP/.env" | cut -d= -f2-)"
  CRED_KEY="$(grep -m1 '^CREDENTIAL_ENCRYPTION_KEY=' "$APP/.env" | cut -d= -f2-)"
  echo "   reusing existing production secrets"
else
  AUTH_SECRET="$(openssl rand -hex 32)"
  CRED_KEY="$(openssl rand -base64 32)"
  POSTGRES_PASSWORD=$(openssl rand -hex 16)
  REDIS_PASSWORD=$(openssl rand -hex 16)
fi

echo "==> WalkIn Engine IP-mode deploy | ip=$IP app=$APP"

# ----------------------------------------------------------------------------
# 1. Base tools
# ----------------------------------------------------------------------------
if ! command -v node >/dev/null || [[ "$(node -p process.versions.node | cut -d. -f1)" != "20" ]]; then
  echo "==> Installing Node 20"
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash
  sudo apt-get install -y nodejs
fi
echo "node $(node -v), npm $(npm -v)"

if ! command -v docker >/dev/null; then
  echo "==> Installing Docker"
  curl -fsSL https://get.docker.com | sudo sh -q
  sudo systemctl enable --now docker
  sudo apt-get install -y -q docker-compose-plugin || true
fi

sudo npm install -g pm2

if [[ ! -f /swapfile ]]; then
  echo "==> Adding 2GB swap"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile && sudo swapon /swapfile
  sudo grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

# ----------------------------------------------------------------------------
# 2. Production .env (IP overrides; carry provider keys from .env.backup-dev)
# ----------------------------------------------------------------------------
echo "==> Writing $APP/.env (production, IP mode)"
# `|` delimiter: the substitution values contain `/` (URLs, base64 secrets).
sed -e "s|__SITE__|$WEB_URL|g" \
    -e "s|__APISITE__|$API_URL|g" \
    -e "s|__AUTH_SECRET__|$AUTH_SECRET|g" \
    -e "s|__CRED_KEY__|$CRED_KEY|g" \
    -e "s|__POSTGRES_PASSWORD__|$POSTGRES_PASSWORD|g" \
    -e "s|__REDIS_PASSWORD__|$REDIS_PASSWORD|g" \
    "$APP/deploy/.env.production.template" > "$APP/.env"
chmod 600 "$APP/.env"

# Carry over the dev .env's working provider keys (AI / Google / payments /
# email / integrations) so the first boot is live where credentials exist.
if [[ -f "$APP/.env.backup-dev" ]]; then
  echo "==> Carrying provider keys over from .env.backup-dev"
  for KEY in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_PROJECT_ID GOOGLE_BUSINESS_API_KEY GOOGLE_PLACES_API_KEY GOOGLE_MAPS_API_KEY \
             LLM_PROVIDER OPENAI_API_KEY OPENAI_DEFAULT_MODEL OPENAI_REASONING_MODEL ANTHROPIC_API_KEY DEEPSEEK_API_KEY DEEPSEEK_DEFAULT_MODEL \
             RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET \
             SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASSWORD \
             SERPER_API_KEY DATAFORSEO_LOGIN DATAFORSEO_PASSWORD SEMRUSH_API_KEY \
             WHATSAPP_ACCESS_TOKEN WHATSAPP_PHONE_NUMBER_ID WHATSAPP_VERIFY_TOKEN WHATSAPP_APP_SECRET \
             TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN OMNIROUTE_API_KEY OMNIROUTE_BASE_URL; do
    LINE=$(grep -E "^${KEY}=" "$APP/.env.backup-dev" | head -1)
    [[ -z "$LINE" ]] && continue
    VAL="${LINE#*=}"
    if [[ "$VAL" != "" && "$VAL" != "\"\"" ]]; then
      if grep -qE "^${KEY}=.*" "$APP/.env"; then
        sed -i.bak "s|^${KEY}=.*|${LINE}|" "$APP/.env"; rm -f "$APP/.env.bak"
      else
        echo "$LINE" >> "$APP/.env"
      fi
    fi
  done
fi

# IP-mode overrides (always win).
cat >> "$APP/.env" <<ENVOVERRIDE
# --- IP-mode production overrides (deploy-ip.sh; do not edit) ---
NODE_ENV=production
APP_URL=$WEB_URL
API_URL=$API_URL
SITE=$WEB_URL
APISITE=$API_URL
NEXT_PUBLIC_API_URL=$API_URL
NEXT_PUBLIC_APP_URL=$WEB_URL
GOOGLE_REDIRECT_URI=$API_URL/api/auth/google/callback
CORS_ORIGINS=$WEB_URL
DATABASE_URL=postgresql://walkin:${POSTGRES_PASSWORD}@127.0.0.1:5432/walkin_engine?schema=public
DIRECT_DATABASE_URL=postgresql://walkin:${POSTGRES_PASSWORD}@127.0.0.1:5432/walkin_engine?schema=public
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=${REDIS_PASSWORD}
PORT=3001
LOCAL_RANK_BROWSER_OPT_IN=false
ENVOVERRIDE

# The template and the override block above intentionally overlap on a few
# keys (DATABASE_URL / REDIS_PASSWORD / POSTGRES_PASSWORD). Duplicates break
# docker-compose env interpolation (a multiline value feeds redis's
# --requirepass as two arguments). Keep the first occurrence of each key;
# the values are identical, so first-wins is safe and idempotent.
awk -F= '
  /^[A-Za-z_][A-Za-z0-9_]*=/ { if (seen[$1]++) next }
  { print }
' "$APP/.env" > "$APP/.env.dedup" && mv "$APP/.env.dedup" "$APP/.env"
chmod 600 "$APP/.env"

echo "   .env ready ($(grep -cE '^[A-Za-z_][A-Za-z0-9_]*=' "$APP/.env") keys, no duplicates)."

# ----------------------------------------------------------------------------
# 3. Databases (Postgres + Redis), localhost-only
# ----------------------------------------------------------------------------
# Export ONLY the vars docker/prisma need. (Do NOT `source .env`: it sets
# NODE_ENV=production, which makes `npm ci` below skip devDependencies and
# break the builds.)
# -m1: the .env contains some keys twice (template + override block); only the
# first occurrence is authoritative. A multi-line value would break docker
# compose interpolation and redis's command line.
POSTGRES_PASSWORD=$(grep -m1 '^POSTGRES_PASSWORD=' "$APP/.env" | cut -d= -f2-)
REDIS_PASSWORD=$(grep -m1 '^REDIS_PASSWORD=' "$APP/.env" | cut -d= -f2-)
DATABASE_URL="$(grep -m1 '^DATABASE_URL=' "$APP/.env" | cut -d= -f2-)"
export POSTGRES_PASSWORD REDIS_PASSWORD DATABASE_URL
# `sudo` resets the environment (env_reset) — export the compose variables
# explicitly so the container env still resolves under sudo.
dbcompose() {
  sudo env "POSTGRES_PASSWORD=${POSTGRES_PASSWORD}" "REDIS_PASSWORD=${REDIS_PASSWORD}" \
    docker compose -f "$APP/deploy/docker-compose.db.yml" "$@"
}
dbcompose up -d
echo "   waiting for DBs to be healthy..."
for i in $(seq 1 40); do
  healthy=$(dbcompose ps | grep -c "healthy" || true)
  if [[ "$healthy" -ge 2 ]]; then echo "   both healthy"; break; fi
  sleep 3
done

# ----------------------------------------------------------------------------
# 4. Install + build + migrate
# ----------------------------------------------------------------------------
export NODE_OPTIONS=--max-old-space-size=1500
echo "==> npm ci (workspace)"
npm ci

echo "==> building @walkin/shared"
npm run build --workspace @walkin/shared

echo "==> prisma generate + migrate deploy"
npx prisma generate --schema packages/database/prisma/schema.prisma
# Prisma CLI discovers ./prisma/schema.prisma relative to CWD; the schema lives
# in packages/database (apps/api has no prisma/ dir), so run the CLI from there.
( cd packages/database && npx prisma migrate deploy )

echo "==> building API"
npm run build:api

echo "==> building WEB (baking $API_URL into the client)"
NEXT_PUBLIC_API_URL="$API_URL" NEXT_PUBLIC_APP_URL="$WEB_URL" npm run build:web

# ----------------------------------------------------------------------------
# 5. Start via pm2
# ----------------------------------------------------------------------------
echo "==> starting app (pm2)"
mkdir -p "$APP/logs"
pm2 start "$APP/deploy/pm2/ecosystem.config.cjs"
pm2 save
sudo pm2 startup -t systemd >/dev/null 2>&1 || true
pm2 up "$APP/deploy/pm2/ecosystem.config.cjs" || true
sleep 6

# ----------------------------------------------------------------------------
# 6. Verify
# ----------------------------------------------------------------------------
echo "==> verifying"
echo -n "   API  /health: "; curl -sf "http://127.0.0.1:3001/health" >/dev/null && echo "OK" || echo "FAIL"
echo -n "   WEB  /        : "; curl -sf -o /dev/null -w "%{http_code}" "http://127.0.0.1:3000/" && echo ""
pm2 list

echo
echo "============================================================"
echo "  DEPLOYED (IP mode).  Open:  $WEB_URL   (API: $API_URL)"
echo "  Docs:                     $API_URL/api/docs"
echo "  Tail logs:                pm2 logs"
echo "  Later (domain + HTTPS):   sudo ./deploy/setup-vps.sh <site> <api>"
echo "============================================================"
