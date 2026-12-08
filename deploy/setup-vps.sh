#!/usr/bin/env bash
# ============================================================================
# WalkIn Engine — VPS one-shot deploy (Ubuntu/Debian + CloudonFire starter)
#
# What it does, end to end, on the VPS:
#   1. Installs Node 20, Docker, Caddy, pm2, and adds swap (starter plans are
#      RAM-light; the Next + Nest builds OOM without it).
#   2. Creates the production .env from the template (generated secrets).
#   3. Starts Postgres + Redis (Docker, localhost-only ports).
#   4. npm ci, builds the shared package, prisma generate + migrate deploy,
#      builds api + web.
#   5. Starts the app via pm2 (1 API process = HTTP + AI queue processors).
#   6. Writes the Caddy reverse proxy (auto-HTTPS) and opens only 80/443.
#
# HOW TO RUN IT
#   - You first put the code on the VPS. Easiest:
#       cd /opt && sudo git clone <your-repo-url> walkin
#     (or rsync/zip-upload the repo to /opt/walkin).
#   - Then, on the VPS, point the two A records at the VPS IP in your
#     CloudonFire DNS panel:
#       yoursite.com        A  <VPS_IP>
#       api.yoursite.com   A  <VPS_IP>
#   - Then run:
#       cd /opt/walkin
#       sudo ./deploy/setup-vps.sh yoursite.com api.yoursite.com
#     (use bare domains WITHOUT https:// or a trailing slash)
#
# Idempotent: safe to re-run after code updates (it rebuilds + re-migrates +
# reloads). It will NOT wipe your database.
# ============================================================================
set -euo pipefail

SITE="${1:-}"
APISITE="${2:-}"
if [[ -z "$SITE" || -z "$APISITE" ]]; then
  echo "Usage: sudo ./deploy/setup-vps.sh <site-domain> <api-domain>"
  echo "  e.g. sudo ./deploy/setup-vps.sh walkinengine.com api.walkinengine.com"
  exit 1
fi

APP="/opt/walkin"
cd "$APP"

# Generated secrets
AUTH_SECRET="$(openssl rand -hex 32)"
CRED_KEY="$(openssl rand -base64 32)"
POSTGRES_PASSWORD=$(openssl rand -hex 16)
REDIS_PASSWORD=$(openssl rand -hex 16)

echo "==> WalkIn Engine deploy  |  site=$SITE  api=$APISITE  in=$APP"

# ----------------------------------------------------------------------------
# 1. Base tools (Node 20, Docker, Caddy, pm2, swap)
# ----------------------------------------------------------------------------
sudo apt-get update -qq

if ! command -v node >/dev/null || [[ "$(node -p process.versions.node | cut -d. -f1)" != "20" ]]; then
  echo "==> Installing Node 20"
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -q
  sudo apt-get install -y -q nodejs
fi
echo "node $(node -v), npm $(npm -v)"

if ! command -v docker >/dev/null; then
  echo "==> Installing Docker + compose plugin"
  curl -fsSL https://get.docker.com | sudo sh -q
  sudo systemctl enable --now docker
  if ! docker compose version >/dev/null 2>&1; then
    sudo apt-get install -y -q docker-compose-plugin
  fi
fi

if ! command -v caddy >/dev/null; then
  echo "==> Installing Caddy"
  sudo apt-get install -y -q caddy || {
    curl -fsSL https://getcaddy.com | sudo bash
  }
fi

sudo npm install -g pm2

# 2GB swap so the builds don't OOM on a starter plan.
if [[ ! -f /swapfile ]]; then
  echo "==> Adding 2GB swap"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile && sudo swapon /swapfile
  sudo grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

# ----------------------------------------------------------------------------
# 2. Production .env (from template; secrets generated; provider keys carried
#    over from a copied dev .env when present, so nothing needs manual entry)
# ----------------------------------------------------------------------------
echo "==> Writing $APP/.env (production)"
# `|` delimiter: substitution values can contain `/` (URLs, base64 secrets).
sed -e "s|__SITE__|$SITE|g" \
    -e "s|__APISITE__|$APISITE|g" \
    -e "s|__AUTH_SECRET__|$AUTH_SECRET|g" \
    -e "s|__CRED_KEY__|$CRED_KEY|g" \
    -e "s|__POSTGRES_PASSWORD__|$POSTGRES_PASSWORD|g" \
    -e "s|__REDIS_PASSWORD__|$REDIS_PASSWORD|g" \
    "$APP/deploy/.env.production.template" > "$APP/.env"
chmod 600 "$APP/.env"

# If the user uploaded the dev .env alongside the repo, carry over the
# integration keys that actually work, so AI / Google / payments / email are
# live from the first boot. We overwrite the URLs/DB values that must point at
# the VPS, not the developer's laptop.
if [[ -f "$APP/.env.backup-dev" ]]; then
  echo "==> Carrying provider keys over from .env.backup-dev"
  for KEY in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_PROJECT_ID GOOGLE_BUSINESS_API_KEY \
             LLM_PROVIDER OPENAI_API_KEY OPENAI_DEFAULT_MODEL OPENAI_REASONING_MODEL ANTHROPIC_API_KEY \
             RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET \
             SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASSWORD SERPER_API_KEY \
             WHATSAPP_ACCESS_TOKEN WHATSAPP_PHONE_NUMBER_ID WHATSAPP_VERIFY_TOKEN WHATSAPP_APP_SECRET \
             TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN DATAFORSEO_LOGIN DATAFORSEO_PASSWORD SEMRUSH_API_KEY; do
    LINE=$(grep -E "^${KEY}=" "$APP/.env.backup-dev" | head -1)
    [[ -z "$LINE" ]] && continue
    VAL="${LINE#*=}"
    if [[ "$VAL" != "" && "$VAL" != "\"\"" ]]; then
      # insert or replace in the production .env
      if grep -qE "^${KEY}=" "$APP/.env"; then
        sed -i.bak "s|^${KEY}=.*|${LINE}|" "$APP/.env"
      else
        echo "$LINE" >> "$APP/.env"
      fi
      rm -f "$APP/.env.bak"
    fi
  done
  echo "   keys carried: $(grep -cE '^(GOOGLE_CLIENT_ID|OPENAI_API_KEY|RAZORPAY_KEY_ID|SMTP_HOST)=' "$APP/.env") main provider groups"
fi

# Production-only URL/DB values always win over whatever the dev .env had.
cat >> "$APP/.env" <<ENVOVERRIDE
# --- production overrides (written by setup-vps.sh; do not edit) ---
NODE_ENV=production
APP_URL=https://$SITE
API_URL=https://$APISITE
NEXT_PUBLIC_API_URL=https://$APISITE
NEXT_PUBLIC_APP_URL=https://$SITE
GOOGLE_REDIRECT_URI=https://$APISITE/api/auth/google/callback
DATABASE_URL=postgresql://walkin:${POSTGRES_PASSWORD}@127.0.0.1:5432/walkin_engine?schema=public
DIRECT_DATABASE_URL=postgresql://walkin:${POSTGRES_PASSWORD}@127.0.0.1:5432/walkin_engine?schema=public
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=${REDIS_PASSWORD}
PORT=3001
LOCAL_RANK_BROWSER_OPT_IN=false
ENVOVERRIDE

echo "   .env ready."
echo "   Still-empty optional keys (AI/Google/payments/email) — fill when available:"
echo "   sudo nano $APP/.env   (then: pm2 restart all)"

# ----------------------------------------------------------------------------
# 3. Databases (Postgres + Redis), localhost-only
# ----------------------------------------------------------------------------
echo "==> Starting Postgres + Redis (Docker)"
set -a; source "$APP/.env"; set +a   # exports POSTGRES_PASSWORD / REDIS_PASSWORD
sudo docker compose -f "$APP/deploy/docker-compose.db.yml" up -d
echo "   waiting for DBs to be healthy..."
for i in $(seq 1 30); do
  if sudo docker compose -f "$APP/deploy/docker-compose.db.yml" ps | grep -q "(healthy)" \
     && sudo docker compose -f "$APP/deploy/docker-compose.db.yml" ps | grep -c "(healthy)" | grep -q 2; then
    echo "   both healthy"; break
  fi
  sleep 3
done

# ----------------------------------------------------------------------------
# 4. Install deps + build + migrate
# ----------------------------------------------------------------------------
export NODE_OPTIONS=--max-old-space-size=1400
echo "==> npm ci (workspace)"
npm ci

echo "==> building @walkin/shared"
npm run build --workspace @walkin/shared

echo "==> prisma generate + migrate deploy"
npx prisma generate --schema packages/database/prisma/schema.prisma
# Prisma CLI discovers ./prisma/schema.prisma relative to CWD (searching up),
# and the schema lives in packages/database — apps/api has no prisma/ dir.
( cd packages/database && npx prisma migrate deploy )

echo "==> building API"
npm run build:api

echo "==> building WEB (baking $APISITE into the client)"
NEXT_PUBLIC_API_URL="$APISITE" NEXT_PUBLIC_APP_URL="$SITE" npm run build:web

# ----------------------------------------------------------------------------
# 5. Start the app via pm2
# ----------------------------------------------------------------------------
echo "==> starting app (pm2)"
sudo mkdir -p "$APP/logs"
pm2 start "$APP/deploy/pm2/ecosystem.config.cjs"
pm2 save
sudo pm2 startup -t systemd >/dev/null 2>&1 || true
pm2 up "$APP/deploy/pm2/ecosystem.config.cjs" || true

# ----------------------------------------------------------------------------
# 6. Caddy (auto-HTTPS) + firewall
# ----------------------------------------------------------------------------
echo "==> writing Caddy config"
sed -e "s/__SITE__/$SITE/g" -e "s/__APISITE__/$APISITE/g" \
    "$APP/deploy/Caddyfile.template" | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo systemctl enable --now caddy
sleep 2
sudo caddy reload --config /etc/caddy/Caddyfile || true

echo "==> firewall: allow only 80/443"
sudo ufw allow 80/tcp  >/dev/null 2>&1 || true
sudo ufw allow 443/tcp >/dev/null 2>&1 || true
sudo ufw --force enable 2>/dev/null || true

# ----------------------------------------------------------------------------
echo
echo "============================================================"
echo "  DEPLOYED."
echo "   Web:  https://$SITE"
echo "   API:  https://$APISITE   (docs: https://$APISITE/api/docs)"
echo "============================================================"
echo
echo "  Health checks:"
echo "    curl -s https://$APISITE/health"
echo
echo "  Things to do NEXT (not blocking):"
echo "   1. Fill the empty secrets in $APP/.env (LLM key = AI actually works,"
echo "      Google OAuth = GBP connect, Razorpay = paid plans, SMTP = email)."
echo "      Then:  pm2 restart all"
echo "   2. In Google Cloud console add this as an authorized redirect URI:"
echo "      https://$APISITE/api/auth/google/callback"
echo "   3. In your Razorpay dashboard register the webhook:"
echo "      https://$APISITE/billing/razorpay/webhook"
echo "   4. Point BOTH A records at the VPS IP (if not already):"
echo "      $SITE        A  <VPS_IP>"
echo "      $APISITE     A  <VPS_IP>"
echo
echo "  Tail logs:  pm2 logs"
