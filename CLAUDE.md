# WalkIn Engine — Working Rules

## 🔒 SECRET PROTECTION — NEVER leak credentials in chat or code

- **Never paste actual API keys, passwords, tokens, OAuth secrets, encryption keys,
  or any credential into chat output, commit messages, or code comments.** Use
  placeholder values or references instead.
- The repo has a **pre-commit hook** (`.git/hooks/pre-commit`) that blocks commits
  containing patterns matching common secret formats (OpenAI `sk-proj-`, Anthropic
  `sk-ant-`, Google `AIzaSy` / `GOCSPX-`, AWS `AKIA`, GitHub `ghp_` / `github_pat_`,
  Bearer tokens, private key blocks, etc.).
- `.env` files are already `.gitignore`d — never bypass this.
- If a credential is ever exposed, treat it as compromised: rotate immediately
  via the provider's dashboard, then update the VPS `.env` and restart services.
- This rule applies in every session, every language, every context.

## ⚠️ NON-NEGOTIABLE: "Done" only means live-verified by Claude
For ANY work that touches a running system (VPS deploy, config, DNS, API, web,
DB, queue, feature), I must NOT tell the user it is done / live / working until
I have run a **live test myself** and it PASSES. "Done" is only claimed after
I show the user the actual live result. No side-loading, no "it should work,"
no internal-only `curl 127.0.0.1` passed off as live.

**A live test means (all must be shown, not just asserted):**
1. **External / clean-path check** — fetch the real public URL through a path
   that does NOT depend on the local dev machine's DNS (pin to the edge IP,
   or fetch from the VPS over public DNS, or an external checker). VPS-internal
   `curl 127.0.0.1:3001` proves the process is up, NOT that users can reach it.
2. **Correct content, not just 200** — confirm the returned body is the real
   app (e.g. `<title>WalkIn Engine</title>`, `{"status":"ok"}`), not a cached
   / suspended / default page.
3. **Both environments when both exist** — production AND staging, prod + www,
   api + api.staging. All hostnames, not one.
4. **State the result explicitly** to the user: exactly which URLs passed,
   which failed, and why a failure is a local-DNS/propagation artifact vs. a
   real server problem. Distinguish "VPS is live, your ISP cache is stale"
   from "the site is actually down."

If I cannot complete a live test (e.g. a subdomain just propagated and Cloudflare
edge is still flaky, or it's the user's own ISP cache), I say exactly that and
give the user the one command/URL that proves it on their end — I do not claim it
is live.

## Environment map (quick reference)
- **VPS:** `89.251.29.95` (CloudonFire, Ubuntu 22.04). SSH key-only:
  `ssh -i ~/.ssh/walkin_vps_key root@89.251.29.95`. Password login is disabled.
- **Production:** `/opt/walkin` — web `:3000`, api `:3001`, Postgres `walkin_engine` `:5432`,
  Redis `:6379`. pm2 `walkin-web` / `walkin-api`.
- **Staging:** `/opt/walkin-staging` — web `:3100`, api `:3101`, Postgres
  `walkin_engine_staging` `:5433`, Redis `:6380`. pm2 `walkin-*-staging`.
  Staging is the experiment sandbox; never point it at the production DB.
- **Public edge:** Cloudflare (SSL mode = **Flexible**). nginx on VPS `:80` routes
  `walkinengine.com`/`www` → `:3000`, `api.` → `:3001`, `staging.` → `:3100`,
  `api.staging.` → `:3101`. VPS has NO `:443` listener — Cloudflare terminates TLS.
- **Old suspended server:** `2.57.91.93` (PPT-Cloud) still serves a
  "Your domain is suspended" page. Stale ISP/OS DNS cache here is the #1 cause
  of users seeing the wrong page even when the real app is live on Cloudflare.

## Build / deploy gotchas
- **Inter is self-hosted** at `apps/web/src/fonts/inter-var.woff2` (`next/font/local`).
  Do NOT switch back to `next/font/google` — it fails VPS builds (Google fetch timeouts).
- **`apps/web/src/lib/api.ts` → `resolveApiUrl()`**: `NEXT_PUBLIC_API_URL` wins at
  build time, else runtime host mapping. Production build bakes
  `https://api.walkinengine.com`; staging bakes `https://api.staging.walkinengine.com`.
- **API CORS**: `main.ts` reads `CORS_ORIGINS` (comma list) when present, else `APP_URL`.
- **Prisma CLI must run from `packages/database`** (where the schema lives), not `apps/api`.
- **Provider keys (LLM/Google/Razorpay/SMTP)** are empty in the prod `.env`; AI features
  show "not configured" until the user supplies keys. To add them: edit `/opt/walkin/.env`
  + `pm2 restart walkin-api` (production) — never put real keys in this repo.
- **New Cloudflare subdomains** take a few minutes to register at the edge (interim
  TLS/SNI failures / flaky `000`); retest before calling it broken.

## Deploy discipline
- Code changes: land in **staging first** (`/opt/walkin-staging`), verify live there,
  then promote to production. Production is the stable release target.
- Re-deploy is idempotent; it does not wipe the DB.
