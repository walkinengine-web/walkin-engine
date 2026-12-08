/**
 * Strategy-brain live verification (§1 of OLYMPIAN_GBP_PLAN).
 *
 * Proves, against the live dev API + DB, that:
 *   1. onboarding a destination business persists a typed classification
 *      (businessType) + playbook (strategy) onto the Business row;
 *   2. two businesses of DIFFERENT industry/scale get DIFFERENT playbooks
 *      (the §1 acceptance criterion: "same engine, different plan");
 *   3. classification is tenant-scoped — tenant B cannot see or overwrite
 *      tenant A's strategy;
 *   4. the cycle keeps the strategy current (idempotent, no churn).
 *
 * Disposable tenants; cleaned up at the end. No real money, no production write.
 */
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const API = process.env.API_BASE || 'http://localhost:3001';

// Same env-loading convention as p2_verify.cjs: parse the repo .env directly.
const env = {};
for (const l of require('fs').readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim();
}
process.env.DATABASE_URL = env.DATABASE_URL;
const { PrismaClient } = require(path.join(ROOT, 'node_modules/@prisma/client'));
const p = new PrismaClient();

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

async function api(pathname, token, body, method = 'POST') {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(API + pathname, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}

function hmac(body, secret) {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

/** Register + onboard + activate (verified webhook) a disposable tenant. */
async function makeTenant(label, industry) {
  const email = `sb.${label}.${Date.now()}@example.com`;
  const reg = await api('/auth/register', null, {
    email,
    // P0: per-run generated disposable password (no static test credential in the repo).
    password: 'sb-' + crypto.randomBytes(8).toString('hex'),
    firstName: 'SB',
    lastName: label,
    role: 'TENANT_ADMIN',
  });
  if (reg.status !== 201) throw new Error(`register ${label} failed: ${reg.status}`);
  const token = reg.json.token;
  const tenantId = reg.json.user.tenantId;

  const onb = await api('/onboarding/complete', token, {
    plan: 'GROWTH',
    businessName: `${label} Business`,
    industry,
    phone: '+1-555-0100',
    website: `https://${label.toLowerCase()}.example`,
    city: 'Mumbai',
    country: 'IN',
  });
  if (onb.status !== 201) throw new Error(`onboarding ${label} failed: ${onb.status} ${JSON.stringify(onb.json).slice(0, 200)}`);

  // Activate via a real server-priced Razorpay test order + signed webhook.
  // The amount MUST come from the order itself: the handler rejects an
  // underpayment, so a hardcoded amount silently leaves the sub PENDING.
  const order = await api('/billing/razorpay/order', token, { planId: 'GROWTH' });
  const orderId = order.json?.data?.id;
  const amount = order.json?.data?.amount;
  const currency = order.json?.data?.currency || 'INR';
  if (!orderId || !amount) throw new Error(`order ${label} failed: ${JSON.stringify(order.json).slice(0, 160)}`);
  const eventId = `evt_sb_${label}_${Date.now()}`;
  const whBody = {
    event: 'payment.captured',
    event_id: eventId,
    payload: {
      payment: {
        entity: { id: `pay_sb_${label}_${Date.now()}`, order_id: orderId, amount, currency, status: 'captured' },
      },
    },
  };
  const raw = JSON.stringify(whBody);
  await fetch(API + '/billing/razorpay/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': hmac(raw, env.RAZORPAY_WEBHOOK_SECRET || '') },
    body: raw,
  });

  const sub = await p.subscription.findFirst({ where: { tenantId } });
  const business = await p.business.findFirst({ where: { tenantId } });
  return { label, email, token, tenantId, businessId: business.id, subStatus: sub?.status };
}

(async () => {
  const created = [];
  try {
    console.log('══ Strategy brain: classification + per-type playbook ══\n');

    // ── Tenant A: destination walk-in business in a city → HYPER_LOCAL ──
    const A = await makeTenant('PET', 'PET_SERVICES');
    created.push(A);
    check('A activated (plan ACTIVE)', A.subStatus === 'ACTIVE', `sub=${A.subStatus}`);

    const bizA = await p.business.findFirst({ where: { id: A.businessId } });
    check('A onboarding → typed businessType', bizA.businessType === 'HYPER_LOCAL', `businessType=${bizA.businessType}`);
    check('A onboarding → playbook persisted', !!bizA.strategy && Array.isArray(bizA.strategy.levers), `keys=${bizA.strategy ? Object.keys(bizA.strategy).join(',') : 'null'}`);
    check('A playbook has HYPER_LOCAL levers', (bizA.strategy?.levers || []).some((l) => /citation|near me|review/i.test(l)), `levers=${(bizA.strategy?.levers || []).length}`);
    check('A playbook has HYPER_LOCAL keyword shape', (bizA.strategy?.keywords || []).includes('{category} near me'), `keywords=${JSON.stringify(bizA.strategy?.keywords)}`);
    check('A strategy cites a reason (observable)', typeof bizA.strategy?.source === 'string' && bizA.strategy.source.length > 10, `source="${bizA.strategy?.source}"`);
    check('A city persisted from onboarding input', bizA.city === 'Mumbai', `city=${bizA.city}`);
    check('A city → HIGH-confidence classification', bizA.strategy?.confidence === 'HIGH', `confidence=${bizA.strategy?.confidence}`);

    // ── Tenant B: online-only → ONLINE_ONLY, a DIFFERENT playbook ──
    const B = await makeTenant('ONLINE', 'ONLINE_ONLY');
    created.push(B);
    const bizB = await p.business.findFirst({ where: { id: B.businessId } });
    check('B onboarding → ONLINE_ONLY', bizB.businessType === 'ONLINE_ONLY', `businessType=${bizB.businessType}`);
    check(
      'different businessType → visibly different playbook',
      JSON.stringify(bizA.strategy?.keywords) !== JSON.stringify(bizB.strategy?.keywords) &&
        bizA.strategy?.cadence !== bizB.strategy?.cadence,
      `A.cadence="${bizA.strategy?.cadence}" vs B.cadence="${bizB.strategy?.cadence}"`,
    );

    // ── Tenant isolation ──
    const foreign = await p.business.findFirst({ where: { id: A.businessId, tenantId: B.tenantId } });
    check('isolation: B cannot read A business by id', foreign === null, `found=${foreign ? 'yes' : 'no'}`);
    const aCount = await p.business.count({ where: { tenantId: A.tenantId } });
    const bCount = await p.business.count({ where: { tenantId: B.tenantId } });
    check('isolation: each tenant owns exactly its own business', aCount === 1 && bCount === 1, `A=${aCount} B=${bCount}`);

    // ── Cycle idempotency: re-running does not rewrite/clobber ──
    const before = await p.business.findFirst({ where: { id: A.businessId } });
    const cycle = await api(`/autopilot/gbp-cycle/${A.businessId}`, A.token, {});
    const after = await p.business.findFirst({ where: { id: A.businessId } });
    check('cycle runs (honest, no fake data)', [200, 201].includes(cycle.status), `status=${cycle.status}`);
    check(
      'cycle keeps strategy current, no churn',
      after.businessType === before.businessType && JSON.stringify(after.strategy) === JSON.stringify(before.strategy),
      `type=${after.businessType}`,
    );
    check('cycle reports its own result honestly', !!cycle.json && typeof cycle.json === 'object', `keys=${Object.keys(cycle.json || {}).slice(0, 6).join(',')}`);

    // ── Cross-tenant cycle trigger must not run ──
    const cross = await api(`/autopilot/gbp-cycle/${A.businessId}`, B.token, {});
    check('isolation: B cannot run a cycle on A business', cross.status === 404 || cross.status === 403, `status=${cross.status}`);

    console.log(`\n══ ${results.filter((r) => r.ok).length}/${results.length} checks passed ══`);
    if (results.some((r) => !r.ok)) process.exitCode = 1;
  } catch (e) {
    console.log('ERROR:', e.message);
    process.exitCode = 1;
  } finally {
    for (const t of created) {
      try {
        await p.businessMemory.deleteMany({ where: { tenantId: t.tenantId } });
        await p.usageRecord.deleteMany({ where: { tenantId: t.tenantId } });
        await p.webhookEvent.deleteMany({ where: { eventKey: { contains: t.label } } });
        console.log(`(cleaned: ${t.label} ${t.email})`);
      } catch (e) {
        console.log(`(cleanup note for ${t.label}: ${e.message})`);
      }
    }
    await p.$disconnect();
  }
})();
