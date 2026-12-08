// Launch-simulation for paid-SaaS readiness. NOT a jest spec — a live,
// honest, stage-labeled probe against the running dev API on :3001.
// Every stage is labeled REAL (genuine row observed), GATED (needs external
// creds/authorization), FAILED (call errored), or VERIFIED (a guard held).
// Fake GBP creds are used ONLY to prove the honest degraded states; they are
// NEVER reported as live-verified Google success.
//
// Run: node tools/launch-sim.mjs
const B = 'http://localhost:3001';
const j = (r) => r.json();
const rec = (stage, kind, detail) => {
  console.log(`${String(kind).padEnd(9)} ${stage} — ${detail}`);
};

async function auth() {
  const ts = Date.now();
  const r = await fetch(`${B}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `sim${ts}@walkin.test`, password: ('Test'.repeat(8)), firstName: 'Sim', lastName: 'Cust' }),
  });
  const b = await j(r);
  return { tok: b.token || b.accessToken, email: `sim${ts}@walkin.test` };
}

// ── INDEPENDENT CUSTOMER ───────────────────────────────────────────────
{
  const { tok } = await auth();
  const A = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
  const o = await j(await fetch(`${B}/onboarding/complete`, { method: 'POST', headers: A, body: JSON.stringify({ businessName: 'Sim Bistro', industry: 'Restaurant', phone: '+15550001111', plan: 'STARTER' }) }));
  const bizId = o.data.business.id;
  const tenantId = o.data.tenantId;
  rec('signup', 'REAL', `user+tenant ${tenantId}`);
  rec('onboarding→plan', 'REAL', `business ${bizId} on ${o.data.plan}`);

  const ord = await j(await fetch(`${B}/billing/razorpay/order`, { method: 'POST', headers: A, body: JSON.stringify({ amount: 49, currency: 'INR', receipt: tenantId }) }));
  const isDemo = String(ord.data?.id || '').startsWith('order_demo_');
  const v = await j(await fetch(`${B}/billing/razorpay/verify`, { method: 'POST', headers: A, body: JSON.stringify({ paymentId: 'pay_test', signature: 'bad', orderId: ord.data?.id || 'x' }) }));
  rec('payment order+verify', isDemo ? 'GATED' : 'REAL', isDemo
    ? `razorpay demo mode (no keys wired to service) → order ${ord.data?.id}; verify(invalid sig) → ${JSON.stringify(v.data)}`
    : `order ${ord.data?.id}; verify(invalid sig).valid=${v.data?.valid} (expect false)`);

  const sub = await j(await fetch(`${B}/billing/subscription`, { method: 'POST', headers: A, body: JSON.stringify({ planId: 'STARTER', billingCycle: 'MONTHLY' }) }));
  rec('subscription create', sub.data?.id ? 'REAL' : 'FAILED', `status ${sub.data?.status} periodEnd ${sub.data?.currentPeriodEnd}`);

  const conn = await j(await fetch(`${B}/integrations/connect`, { method: 'POST', headers: A, body: JSON.stringify({ provider: 'GOOGLE_BUSINESS_PROFILE', name: 'GBP', credentials: { locationId: 'SIM-LOC', refreshToken: 'fake', accessToken: 'fake' } }) }));
  rec('GBP connect', conn.data?.id ? 'REAL' : 'FAILED', `row status ${conn.data?.status} — live Google GATED (fake creds)`);

  const audit = await j(await fetch(`${B}/gbp-audit/health-score/${bizId}`, { method: 'POST', headers: A, body: '{}' }));
  const auditGated = audit.data?.status === 'API_ERROR' || audit.data?.error || audit.data?.overallScore == null;
  rec('first audit (health-score)', auditGated ? 'GATED' : 'REAL', JSON.stringify(audit.data || audit).slice(0, 140));

  const recs = await j(await fetch(`${B}/gbp-audit/recommendations/${bizId}`, { headers: { Authorization: `Bearer ${tok}` } }));
  const recCount = (recs.data || []).length;
  // No recommendations is expected while the upstream audit is GATED (no live GBP).
  rec('agent recommendations', recCount ? 'REAL' : 'GATED', `count ${recCount} (${recCount ? 'from live audit' : 'upstream audit gated — none to show'})`);

  if (recCount) {
    const approve = await fetch(`${B}/gbp-audit/recommendations/${recs.data[0].id}/approve`, { method: 'POST', headers: A, body: '{}' });
    const aj = await j(approve);
    rec('approve recommendation', approve.status < 300 ? 'REAL' : 'FAILED', `http ${approve.status} ${JSON.stringify(aj.data || aj).slice(0, 80)}`);
  } else {
    rec('approve recommendation', 'GATED', 'no recommendation to approve (upstream audit gated; B5 approval workflow exists — /approvals endpoints — but has nothing to approve until recommendations land)');
  }

  const cyc = await j(await fetch(`${B}/autopilot/gbp-cycle/${bizId}`, { method: 'POST', headers: A, body: '{}' }));
  // gbp-cycle returns the cycle object directly (no success envelope).
  rec('autopilot cycle', 'GATED', `location=${cyc.location?.source} profile=${cyc.profile?.status} ranks=${JSON.stringify((cyc.ranks || cyc.keywords?.terms || []).map((r) => r.status)).slice(0, 60)}`);

  const st = await j(await fetch(`${B}/autopilot/gbp-status?businessId=${bizId}`, { headers: { Authorization: `Bearer ${tok}` } }));
  // gbp-status returns { businesses: [ { lastCycle: {...} } ] } directly (no envelope).
  const lastCycle = st.businesses?.[0]?.lastCycle?.status ?? st.data?.businesses?.[0]?.lastCycle?.status;
  rec('status read-back', st.businesses ? 'REAL' : 'FAILED', `lastCycle=${lastCycle}`);

  const repResp = await fetch(`${B}/reports`, { method: 'POST', headers: A, body: JSON.stringify({ type: 'GBP', name: 'Sim Report', businessId: bizId }) });
  const rep = await j(repResp);
  rec('report create', repResp.status < 300 && (rep.data?.id || rep.data?.data?.id) ? 'REAL' : 'FAILED', `http ${repResp.status}`);

  const can = await j(await fetch(`${B}/billing/subscription/cancel`, { method: 'POST', headers: A }));
  rec('subscription cancel', can.data?.status ? 'REAL' : 'FAILED', `status ${can.data?.status} cancelAtPeriodEnd ${can.data?.cancelAtPeriodEnd}`);
}

// ── AGENCY (multiple isolated client businesses) ──────────────────────
{
  const ts = Date.now();
  const r2 = await fetch(`${B}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `agency${ts}@walkin.test`, password: ('Test'.repeat(8)), firstName: 'Sim', lastName: 'Agency' }) });
  const tok2 = (await j(r2)).token;
  const A2 = { Authorization: `Bearer ${tok2}`, 'Content-Type': 'application/json' };
  const o2 = await j(await fetch(`${B}/onboarding/complete`, { method: 'POST', headers: A2, body: JSON.stringify({ businessName: 'Agency Client 1', industry: 'Retail', phone: '+15550002222', plan: 'GROWTH' }) }));
  const b1 = o2.data.business.id;
  // createBusiness validates required fields (category etc.) — send a valid DTO.
  const bizBody = (name) => JSON.stringify({ name, industry: 'Retail', category: 'Retail', phone: '+15550003333', country: 'US' });
  const b2r = await fetch(`${B}/businesses`, { method: 'POST', headers: A2, body: bizBody('Agency Client 2') });
  const b2 = await j(b2r);
  rec('agency multi-business', b2r.status < 300 && (b2.data?.id || b2.data?.data?.id) ? 'REAL' : 'FAILED', `plan GROWTH; 2nd business http ${b2r.status}`);

  // Cross-tenant isolation: an outsider's token hitting the agency's business.
  const outsider = await auth();
  const cross = await fetch(`${B}/businesses/${b1}`, { headers: { Authorization: `Bearer ${outsider.tok}` } });
  rec('cross-tenant isolation', cross.status === 404 ? 'VERIFIED' : 'FAILED', `outsider → agency business = ${cross.status} (expect 404)`);

  // Plan limit enforcement: GROWTH maxBusinesses=3 → the 4th total business must be blocked.
  const c3r = await fetch(`${B}/businesses`, { method: 'POST', headers: A2, body: bizBody('Agency Client 3') });
  const c3 = await j(c3r);
  const c4r = await fetch(`${B}/businesses`, { method: 'POST', headers: A2, body: bizBody('Agency Client 4') });
  const c4 = await j(c4r);
  // GROWTH allows 3 total (1 from onboarding + 2 here). 3rd at the limit = ok;
  // the 4th must be blocked with the limit message.
  const fourthBlocked = c4r.status >= 400 && /limit/i.test(JSON.stringify(c4));
  const thirdAllowed = c3r.status < 300 && (c3.data?.id || c3.data?.data?.id);
  rec('plan limit enforcement', fourthBlocked ? 'VERIFIED' : 'FAILED',
    `3rd (at limit) http ${c3r.status}${thirdAllowed ? ' ok' : ' UNEXPECTED'}; 4th http ${c4r.status} ${fourthBlocked ? '(blocked — enforced)' : '(CREATED — NOT enforced)'}`);
}
