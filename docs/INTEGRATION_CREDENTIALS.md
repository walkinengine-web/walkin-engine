# WalkIn Engine — Integration Credential Checklist & Verification Procedure

> Purpose: precise, credential-gated checklist for unblocking B1–B4.
> **Rule (standing):** an integration is marked **VERIFIED** only after a
> successful *real* external call with *authorized* credentials. No fake
> credentials, no mocked result may be recorded as live success. A missing or
> unauthorized integration stays **GATED**.

Statuses: `GATED` (credential/entitlement missing) · `VERIFYING` (real call in
flight) · `VERIFIED` (2xx real external response observed) · `FAIL` (real call
made, returned an error — record the HTTP status, keep GATED).

---

## B1 — Licensed local-rank source

Exactly **one** of these, each verified by a single real 2xx probe. No
combination needed.

| Option | What to supply | Verification command | PASS condition |
|---|---|---|---|
| DataForSEO local/SERP module | A DfS account **entitled** for the local/maps + SERP modules (the current account returns 401 Not Authorized / 404 modules) | `node tools/dfs_probe.cjs` then `node tools/dfs_geo_probe.cjs` | Both return a 2xx item with real result rows; NOT a 401/404/400 |
| Valid Google Maps/Places key | A Maps/Places API key with **rank/place search entitlement** (current key → `REQUEST_DENIED`) | `node tools/maps_semrush_probe.cjs` | A 2xx place-search response with organic results |
| Semrush DfD entitlement | A Semrush key with **Domain-Data-For-D** tables enabled (current key → 400 "query type not found") | `node tools/semrush_probe3.cjs` (then 4, 5) | DfD table returns 2xx with data, not 400 |

While none is available the system's honest default is preserved: rank answer =
"Rank Data Unavailable", geo-grid cells = UNAVAILABLE/ERROR. **Do not enable the
dev-only browser scraper** (`LOCAL_RANK_BROWSER_OPT_IN`) as a substitute — it is
off-by-default for compliance and is not a licensed source.

## B2 — GBP OAuth client mismatch

The stored refresh token was issued by a **different** client than the
`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` in `.env` (refresh → 401
`invalid_client`).

- **Supply:** the client id/secret that actually owns the stored refresh token,
  **or** a fresh authorization flow so the new credentials own the token.
- **Verify (token refresh):** `node tools/tok_check.cjs` → expect a 2xx refresh
  (not 401 `invalid_client`). Then `node tools/gbp_live.cjs` → 2xx read on the
  target location.
- Until refresh returns 2xx, the cached access token (expiring ~2026-11-17) keeps
  live reads working; after lapse the UI must report "reconnect", never invent
  data. Keep **GATED** until `tok_check.cjs` shows a 2xx refresh.

## B3 — GBP Reviews / Posts scope + host

Live review listing and approval-gated reply/post publish are not yet exercised
against real Google.

- **Supply:** a Google Cloud project (a) owned by the **correct** client that
  owns the GBP location, (b) with the **MyBusiness** (`business.manage`) scope
  granted, and (c) with the Reviews/Content hosts reachable (override via
  `GBP_REVIEWS_API_BASE` / `GBP_CONTENT_API_BASE` if non-default).
- **Verify:**
  1. `GET /integrations/google-business/reviews` (with a connected, in-scope GBP)
     → a real review list or an honest `PERMISSION_DENIED`/`ENDPOINT_UNAVAILABLE`
     (record which).
  2. Draft → approve → publish a review reply and a post through
     `GbpReviewsPostsService`; each must return `PUBLISHED` on a 2xx Google
     response. **No unapproved write may reach Google** (locked by
     `test/gbp-reviews-posts-honesty.spec.ts`).
- Mark VERIFIED only when a real Google 2xx write is observed; otherwise GATED.

## B4 — CRM / notification provider

The provider-independent seam is built; the default is a **clearly-labeled mock**
(`isConfigured()=false`, `live=false`) that persists real tenant-scoped rows and
honestly reports no external delivery.

- **Supply:** a chosen real provider (CRM SaaS, Twilio/WhatsApp, or email) and
  its credentials (`.env` names per `.env.example`).
- **Verify:** one live delivery (e.g. a real SMS/email/CRM row created by the
  provider) and confirm the tool result reports `live=true`. Until then the
  mock stays in place and results are labeled MOCK — never counted as live.

---

## General procedure (apply to every item)

1. **Authorized credentials only.** Confirm the credential you are testing is
   the one the target resource belongs to. If unsure, stop — do not guess.
2. **Run the named probe.** Use the exact command in the table; capture the
   HTTP status.
3. **Record the outcome.** `VERIFIED` = 2xx real external response. `FAIL` = a
   real call returned 4xx/5xx (record the code + message). **Never** record a
   mocked/no-call result as live success.
4. **On GATED/FAIL:** leave the adapter's honest degraded state in place and do
   not fabricate data. Unblock later with a single DI/config swap where noted.
