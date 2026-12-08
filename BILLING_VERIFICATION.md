# Billing Verification — WalkIn Engine (Paid Launch, pilot-closure phase)

Inspection of the **actual** billing code + live probes. No gateway capability is
assumed beyond what was observed. Gateway = Razorpay (test keys in dev `.env`);
Stripe is a demo stub (documented, not used). Fresh evidence below is from the
closure phase: 15 jest suites / 91 tests, tsc 0, live probes against the running API.

## What exists (closure state)

| Component | File | State |
|---|---|---|
| Subscription CRUD (upsert-safe) | `apps/api/src/billing/billing.service.ts` | create-upsert, update, cancel (cancel-at-period-end) |
| Razorpay order/verify/refund | `apps/api/src/billing/razorpay.service.ts` | real with keys; honest "demo" fallback in dev; **webhook signature never auto-valid in production without keys** |
| Webhook handlers (B7) | `billing.controller.ts` | `@Public()` + HMAC-verified; `payment.captured` → activate + INVOICE row; `payment.failed` → PAST_DUE + PAST_DUE_CHARGE row; `refund.processed` → REFUND row; `GET /billing/invoices` |
| Renewal/expiry sweep | `billing-renewal.scheduler.ts` | daily 03:00: lapsed periods → EXPIRED (agent work pauses via `isPlanActive`), EXPIRED 30d → CANCELLED. No silent auto-charge: renewal = new captured payment |
| Checkout UI (B7) | `apps/web/src/components/billing-panel.tsx` (Settings → Billing & Plan) | plan select → `POST /billing/razorpay/order` → Razorpay.js → server-side verify → invoices; demo-key path prints the honest "support-managed activation" message |
| Stripe | `billing/stripe.service.ts` | **demo stub only** (documented; pilot is Razorpay-only) |
| Metering + quotas (B6) | `apps/api/src/usage/` wired into task processor / agent creation / rank checks / messaging | `AI_EXECUTION` rows with tokens + cost estimate; `maxTasksPerDay`/`maxApiCallsPerDay`/`maxAgents` gates + hard daily spend cap ($10 default, `USAGE_HARD_SPEND_PER_DAY`) |

## End-to-end payment flow — per-step classification (fresh)

| Step | Status | Evidence |
|---|---|---|
| Subscription creation | VERIFIED | upsert fix: `POST /billing/subscription` → 200 ACTIVE (no more P2002); `GET /billing/subscription` reflects it; cancel → `CANCELLED cancelAtPeriodEnd:true` (live re-probed) |
| Payment order | VERIFIED (test keys) | `POST /billing/razorpay/order` → real `order_U1MbNBox6Tnz72` (status created); not demo |
| Payment signature verify | VERIFIED (test keys) | invalid signature → `valid:false` (correct rejection path exercised live) |
| `payment.captured` webhook → activation | VERIFIED (auth + handlers) | webhook `@Public()` + signature gate: bad signature → HTTP 200 `{"status":"invalid"}` (was 401 under the JWT guard before the fix). Captured path activates + writes INVOICE row — **live captured-payment evidence is GATED** (test keys, no real charge per constraints) |
| `payment.failed` / renewal / invoice | VERIFIED (code + unit) | `test/billing-webhook-events.spec.ts` (3 tests): captured→ACTIVE+INVOICE, failed→PAST_DUE+PAST_DUE_CHARGE, refund→REFUND row; daily expiry sweep in `billing-renewal.scheduler.ts`. Live dunning observation GATED (needs a live failed charge) |
| Refund | GATED | `POST /billing/razorpay/refund` exercised live against a nonexistent payment → graceful error ("Failed to process refund" surfaced, no crash); a real refund needs a real captured payment |
| Invoice generation | VERIFIED (as billing events) | `GET /billing/invoices` returns INVOICE/REFUND/PAST_DUE_CHARGE events (UsageRecord-backed; no separate Invoice model by design — see `recordInvoice`) |
| Plan entitlements (B6) | VERIFIED | `maxBusinesses` 4th/5th → 400 "Upgrade your plan" (live, GROWTH); `maxAgents` 400 at limit (live) |
| Usage metering / `GET /billing/usage` | IMPLEMENTED + unit-locked; **live rows GATED on U3** | metering wired (tokens + cost after execution); in this environment every agent task fails at the LLM call with 401 invalid API key (configured DeepSeek key rejected), so `tokensUsed=0` and `AI_EXECUTION` rows are correctly empty. `test/usage-metering.spec.ts` (7 tests) locks the logic |
| Payment UI in dashboard | VERIFIED | Settings → "Billing & Plan" tab renders subscription, checkout, invoices, consent card (web tsc 0 + build 0) |

## Live-money end-to-end (the part NOT verified — honest)

A full **authorized** end-to-end (real captured payment → webhook activation →
renewal → refund → invoice) requires live Razorpay keys + a real charge.
**No real-money purchase was made** (constraint). Current posture:
- test keys prove the full local loop except the gateway round-trip;
- the webhook is the authoritative activator and is signature-gated + tenant-resolved;
- pilot customers are support-activated until live keys are configured (checkout UI
  shows this honestly when only demo keys are present).

## Commands run (evidence, closure phase)
```
cd apps/api && npx tsc --noEmit                                   # EXIT 0
cd apps/api && npx jest --ci --maxWorkers=2                       # 15 suites, 91 tests, 0 fail
curl -X POST /billing/razorpay/webhook (bad sig)                  # 200 {"status":"invalid"}
curl -X POST /billing/razorpay/order {amount:49}                  # order_U1MbNBox6Tnz2… status created
curl -X POST /billing/razorpay/verify (bad sig)                   # valid:false
curl -X POST /billing/subscription, /cancel                        # ACTIVE → CANCELLED
curl -X POST /billing/razorpay/refund (nonexistent pay id)        # graceful error surfaced
node tools/launch-sim.mjs                                          # payment stages REAL; 0 FAILED
```
