# WALKIN ENGINE — LAUNCH BLOCKERS

> Current as of 2026-11-29. Each blocker is rated P0–P3. Owner-required actions
> are flagged explicitly. Everything else is code-complete and verified.
>
> **B3 RESOLVED (2026-11-29):** Google OAuth re-authorized with the pilot's Google account.
> New refresh token stored, token refresh returns HTTP 200, live reads verified
> (23 reviews, avg 5.0, 50 posts). Duplicate integration bug fixed in
> google-oauth.service.ts — re-auths now update the existing row instead of creating
> a new one. Build clean, tests pass (240/240).

---

## P0 — Launch Blocked

*(None — all resolved)*

---

## P1 — Must Fix Before Public Launch

*(None currently)*

---

## P2 — Acceptable If Documented

### B4: CRM/notification provider not selected

**Impact:** CRM leads and notifications use labeled mock (`isConfigured()=false`, `live=false`). No external delivery.

**Fix (when ready):** Customer selects a provider (Twilio, WhatsApp Business, email). One DI-binding swap — no code rewrite.

**Code status:** ✅ Provider-independent seam complete. Mock honestly labeled.

---

## P3 — Cosmetic / Post-Launch

- Resources page cards show "Coming soon" (by design — content to be written)
- Contact page has placeholder address/hours (real data to be filled in)
- Team roster placeholder (real people to be added)
- Google Maps API key currently INVALID (REQUEST_DENIED) — replace with valid key if Maps features needed

---

## RESOLVED BLOCKERS (history)

| Blocker | Resolution | Date |
|---------|-----------|------|
| B1 — No licensed rank source | DataForSEO SERP + Local/maps modules authorized, HTTP 200 verified | 2026-11-29 |
| B2 — GBP OAuth client mismatch | Token refresh returns HTTP 200 with `business.manage` scope | 2026-11-19 |
| B3 — GBP token refresh failing | Re-authorized with the pilot's Google account, new token stored, live reads verified (23 reviews, avg 5.0, 50 posts) | 2026-11-29 |

---

## OWNER ACTION REQUIRED

| Action | Priority | How |
|--------|----------|-----|
| Restart API after latest fix | Low | Stop + start `node dist/main.js` to pick up duplicate-integration fix |
| Deploy to production | When ready | Follow `PRODUCTION_CONFIG_CHECKLIST.md` |
