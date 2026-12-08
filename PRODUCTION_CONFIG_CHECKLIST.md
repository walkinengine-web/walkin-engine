# WALKIN ENGINE — PRODUCTION CONFIGURATION CHECKLIST

> Last updated: 2026-11-29. Every item below must be configured before
> deploying to production. Staging can use defaults where noted.

---

## ENVIRONMENT VARIABLES

### Required (Production)

| Variable | Purpose | Staging Default | Production Required |
|----------|---------|-----------------|---------------------|
| `NODE_ENV` | Environment mode | `development` | `production` |
| `APP_SECRET` | Session signing | `change_this_to_a_secure_random_string_min_32_chars` | **Generate new 32+ char random** |
| `AUTH_SECRET` | JWT signing | `<generate-a-new-32+-char-random-string>` | **Generate new 32+ char random** |
| `CREDENTIAL_ENCRYPTION_KEY` | AES-256-GCM key for OAuth tokens | Not set (dev passthrough) | **Generate 32-byte base64** |
| `DATABASE_URL` | PostgreSQL connection | `postgresql://<your-db-user>:<your-db-password>@localhost:5432/walkin_engine` | Production DB URL |
| `REDIS_URL` | Redis connection | `redis://:<your-redis-password>@localhost:6379` | Production Redis URL |

### Google OAuth

| Variable | Purpose | Current | Production Required |
|----------|---------|---------|---------------------|
| `GOOGLE_CLIENT_ID` | OAuth client ID | `<your-google-client-id>.apps.googleusercontent.com` | Production OAuth client (different from test) |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret | `<your-google-client-secret>` | Production client secret |
| `GOOGLE_REDIRECT_URI` | OAuth callback | `http://localhost:3001/api/auth/google/callback` | `https://yourdomain.com/api/auth/google/callback` |
| `GOOGLE_PROJECT_ID` | GCP project | `<your-gcp-project-id>` | Production GCP project |
| `GOOGLE_PLACES_API_KEY` | Places API | `AIzaSy...` | Production key with restrictions |
| `GOOGLE_MAPS_API_KEY` | Maps API | `AIzaSy...` | **Currently INVALID** — get new key |
| `GOOGLE_BUSINESS_API_KEY` | Business API | `your-google-business-profile-api-key` | If needed |

### AI Providers

| Variable | Purpose | Current | Production Required |
|----------|---------|---------|---------------------|
| `OPENAI_API_KEY` | OpenAI LLM | `sk-proj-...` | Production key with spend limits |
| `LLM_PROVIDER` | Default provider | `openai` | `openai` |
| `OPENAI_DEFAULT_MODEL` | Default model | `gpt-4o` | `gpt-4o` or `gpt-4o-mini` |
| `OPENAI_REASONING_MODEL` | Reasoning model | `gpt-4o` | `gpt-4o` |
| `ANTHROPIC_API_KEY` | Anthropic fallback | `sk-ant-your-anthropic-api-key` | If using Anthropic |
| `DEEPSEEK_API_KEY` | DeepSeek fallback | `<sk-your-deepseek-api-key>` | **Currently 401** — fix or remove |

### SEO/Ranking

| Variable | Purpose | Current | Production Required |
|----------|---------|---------|---------------------|
| `DATAFORSEO_LOGIN` | DataForSEO auth | `<your-dataforseo-login>` | Production account login |
| `DATAFORSEO_PASSWORD` | DataForSEO auth | `<your-dataforseo-password>` | Production account password |
| `SEMRUSH_API_KEY` | Semrush fallback | Not set | If using Semrush |

### Billing

| Variable | Purpose | Current | Production Required |
|----------|---------|---------|---------------------|
| `RAZORPAY_KEY_ID` | Razorpay public key | Test key | Production key |
| `RAZORPAY_KEY_SECRET` | Razorpay secret | Test secret | Production secret |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook verification | Test secret | Production secret |

### Optional (Out of Scope for v1)

| Variable | Purpose | Notes |
|----------|---------|-------|
| `SENTRY_DSN` | Error monitoring | Recommended for production |
| `BRAVE_API_KEY` | Web search | Optional — currently GATED |
| `GOOGLE_GBP_SHARED_PROJECT_OPT_IN` | B10 compliance | Set `true` only if disclosed interim accepted |
| `LOCAL_RANK_BROWSER_OPT_IN` | Browser scraper | **Never in production** — compliance risk |

---

## GOOGLE CLOUD CONSOLE (Production OAuth Client)

1. Create new OAuth 2.0 Client ID (type: Web application)
2. Add authorized redirect URIs:
   - `https://yourdomain.com/api/auth/google/callback`
3. Add authorized JavaScript origins:
   - `https://yourdomain.com`
4. Ensure scopes are granted:
   - `openid`, `email`, `profile`, `https://www.googleapis.com/auth/business.manage`
5. If publishing to external users: submit for verification (Google OAuth consent screen)

---

## RAZORPAY PRODUCTION SETUP

1. Switch Razorpay dashboard to **Live Mode**
2. Generate new API keys (Key ID + Key Secret)
3. Set webhook URL: `https://yourdomain.com/billing/razorpay/webhook`
4. Update webhook secret in `.env`
5. Test with real card (capture + refund) before going live

---

## DATABASE (Production)

- [ ] Create production PostgreSQL database
- [ ] Run migrations: `npx prisma migrate deploy`
- [ ] Seed initial data (if needed): `npx ts-node prisma/seed.ts`
- [ ] Enable SSL: add `?sslmode=require` to DATABASE_URL
- [ ] Set up automated backups (daily)
- [ ] Verify connection pooling (PgBouncer recommended for >50 connections)

---

## REDIS (Production)

- [ ] Deploy Redis (recommend Redis Cloud or managed Redis)
- [ ] Set strong password
- [ ] Enable persistence (RDB + AOF)
- [ ] Configure max memory policy
- [ ] Set up monitoring

---

## DEPLOYMENT CHECKLIST

- [ ] Build API: `npm run build:api` → `dist/main.js`
- [ ] Build Web: `npm run build` → `.next/`
- [ ] Set all environment variables (see above)
- [ ] Run database migrations
- [ ] Start Redis
- [ ] Start API: `node dist/main.js`
- [ ] Start Web: `npm start` (Next.js production server)
- [ ] Verify health: `curl https://yourdomain.com/health`
- [ ] Verify dependencies: `curl https://yourdomain.com/health/dependencies`
- [ ] Test OAuth flow end-to-end
- [ ] Test billing webhook with Razorpay test card
- [ ] Test DataForSEO integration
- [ ] Run full E2E journey
- [ ] Enable HTTPS (Let's Encrypt / CloudFlare)
- [ ] Set up domain DNS
- [ ] Configure firewall (allow 80, 443, 22 only)
- [ ] Set up monitoring (UptimeRobot / Pingdom)
- [ ] Set up logging (structured logs to file/cloud)
- [ ] Test backup/restore procedure
- [ ] Document rollback procedure

---

## SECURITY HARDENING

- [ ] Change all default passwords
- [ ] Use strong `APP_SECRET` and `AUTH_SECRET` (32+ chars, random)
- [ ] Enable `CREDENTIAL_ENCRYPTION_KEY` (AES-256-GCM)
- [ ] Set `CORS_ORIGIN` to production domain only
- [ ] Enable HTTPS everywhere
- [ ] Set security headers (Helmet.js already configured)
- [ ] Rate limiting enabled (ThrottlerModule)
- [ ] Input validation enabled (class-validator)
- [ ] SQL injection protected (Prisma parameterized queries)
- [ ] XSS protected (React auto-escapes)
- [ ] CSRF tokens for state-changing operations
- [ ] Webhook signature verification (Razorpay)
- [ ] Audit logging enabled
- [ ] Error messages don't leak sensitive data
- [ ] No secrets in frontend bundles
- [ ] No secrets in Git

---

## MONITORING & OBSERVABILITY

- [ ] Health checks: `/health`, `/health/dependencies`, `/health/readiness`, `/health/liveness`
- [ ] Error tracking: Sentry (optional, DSN configurable)
- [ ] API metrics: response time, error rate, throughput
- [ ] Database metrics: connection count, query time, slow queries
- [ ] Redis metrics: memory usage, hit rate, evictions
- [ ] Queue metrics: BullMQ dashboard or custom
- [ ] LLM metrics: token usage, cost per tenant, spend cap alerts
- [ ] Uptime monitoring: external ping every 5 minutes
- [ ] Log aggregation: structured JSON logs to cloud

---

## ROLLBACK PLAN

1. Keep previous Docker image / build artifact
2. Database migrations are additive only (no destructive changes)
3. Rollback command: `git revert <commit>` → rebuild → redeploy
4. Feature flags for risky changes (if needed)
5. Blue-green deployment recommended for zero downtime

---

*This checklist is a living document. Update after each deployment.*
