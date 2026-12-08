// Two-tenant feature + isolation probe against the live dev API.
// A = owner tenant exercising features; B = attacker tenant replaying A's IDs.
import fs from 'node:fs';
const BASE = 'http://localhost:3001';
const rows = [];
const short = (b) => (typeof b === 'string' ? b : JSON.stringify(b)).replace(/\s+/g, ' ').slice(0, 170);
async function call(who, tok, method, path, body, label) {
  await new Promise((s) => setTimeout(s, 1050)); // global throttle is 60 req/min/IP
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  if (r.status >= 300 && r.status < 400) { rows.push({ who, label: label || path, status: r.status, body: 'Location: ' + String(r.headers.get('location')).replace(/code=[^&]+/, 'code=***').slice(0, 150) }); return { status: r.status, body: null }; }
  const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = t; }
  rows.push({ who, label: label || `${method} ${path}`, status: r.status, body: short(b) });
  return { status: r.status, body: b };
}
async function tenant(tag) {
  const ts = Date.now() + Math.floor(Math.random() * 1000);
  const r = await call(tag, null, 'POST', '/auth/register', { email: `${tag.toLowerCase()}${ts}@walkin.test`, password: ('Test'.repeat(8)), firstName: tag, lastName: 'T' }, 'register');
  const tok = r.body.token;
  const o = await call(tag, tok, 'POST', '/onboarding/complete', { businessName: `${tag} Salon`, industry: 'Salon', phone: '+15550001111', website: 'https://example.com', plan: 'FREE_TRIAL' }, 'onboarding/complete');
  const businessId = o.body?.data?.business?.id;
  const ag = await call(tag, tok, 'GET', '/agents?limit=100', null, 'list agents');
  const agents = ag.body?.data?.items || ag.body?.data || [];
  return { tok, businessId, agents, tenantId: agents[0]?.tenantId };
}
const A = await tenant('A');
const B = await tenant('B');
const gbpPostsA = A.agents.find((a) => a.code === 'GBP_POSTS');

// ---- Auth / validation
await call('anon', null, 'GET', '/businesses', null, 'no token → 401');
await call('anon', 'garbage.token.x', 'GET', '/businesses', null, 'bad token → 401');
await call('A', null, 'POST', '/auth/login', { email: 'nobody@walkin.test', password: 'x' }, 'login bad creds');
await call('A', A.tok, 'POST', '/tasks', { agentId: '', type: '', title: '' , input: {} }, 'task invalid body → 400');
await call('A', A.tok, 'GET', '/auth/me', null, 'auth/me');

// ---- Businesses
await call('A', A.tok, 'GET', `/businesses/${A.businessId}`, null, 'A get own business');
await call('B', B.tok, 'GET', `/businesses/${A.businessId}`, null, 'B get A business (expect 404)');
await call('B', B.tok, 'PUT', `/businesses/${A.businessId}`, { name: 'pwned' }, 'B update A business (expect 404)');
await call('B', B.tok, 'GET', `/businesses/${A.businessId}/stats`, null, 'B stats of A business');

// ---- Keywords (SEO) incl. body-supplied businessId
const kw = await call('A', A.tok, 'POST', '/seo/keywords', { businessId: A.businessId, term: 'hair salon austin' }, 'A create keyword');
await call('A', A.tok, 'POST', '/seo/keywords', { businessId: A.businessId }, 'A create keyword no term (expect 400)');
await call('B', B.tok, 'POST', '/seo/keywords', { businessId: A.businessId, term: 'cross-tenant-kw' }, 'B create keyword on A business (expect 4xx)');
await call('A', A.tok, 'GET', `/seo/keywords?businessId=${A.businessId}`, null, 'A list keywords');
await call('B', B.tok, 'GET', `/seo/keywords?businessId=${A.businessId}`, null, 'B list keywords w/ A businessId');
await call('B', B.tok, 'GET', `/seo/overview/${A.businessId}`, null, 'B seo overview of A');
await call('A', A.tok, 'GET', '/seo/rank/provider-status', null, 'rank provider status');
await call('A', A.tok, 'GET', '/seo/local-rank/provider-status', null, 'local-rank provider status');
const kwId = kw.body?.data?.id;
if (kwId) {
  await call('A', A.tok, 'POST', `/seo/rank/check/${kwId}`, {}, 'A rank check own keyword');
  await call('B', B.tok, 'POST', `/seo/rank/check/${kwId}`, {}, 'B rank check A keyword (expect 404)');
}
await call('A', A.tok, 'POST', `/seo/local-rank/check/${A.businessId}`, { term: 'hair salon' }, 'A local rank check');
await call('B', B.tok, 'POST', `/seo/local-rank/check/${A.businessId}`, { term: 'x' }, 'B local rank check on A (expect 4xx)');

// ---- Audits / health score / website audit / intelligence
await call('A', A.tok, 'POST', `/gbp-audit/website/${A.businessId}`, {}, 'A website audit');
await call('A', A.tok, 'GET', `/gbp-audit/website/${A.businessId}`, null, 'A website audit read-back');
await call('B', B.tok, 'GET', `/gbp-audit/website/${A.businessId}`, null, 'B read A website audit');
await call('A', A.tok, 'POST', `/gbp-audit/profile/${A.businessId}`, {}, 'A profile audit');
await call('A', A.tok, 'POST', `/gbp-audit/health-score/${A.businessId}`, {}, 'A health score compute');
await call('B', B.tok, 'GET', `/gbp-audit/health-score/${A.businessId}`, null, 'B read A health score');
await call('A', A.tok, 'POST', `/gbp-intelligence/run/${A.businessId}`, {}, 'A gbp-intelligence run');
await call('B', B.tok, 'POST', `/gbp-intelligence/run/${A.businessId}`, {}, 'B gbp-intelligence run on A');
await call('A', A.tok, 'GET', `/gbp-audit/geo-grid/provider-status`, null, 'geo-grid provider status');

// ---- Reports
const rep = await call('A', A.tok, 'POST', '/reports', { businessId: A.businessId, type: 'PERFORMANCE', name: 'Weekly' }, 'A create report');
await call('A', A.tok, 'POST', '/reports', { businessId: A.businessId }, 'A create report missing type (expect 400)');
await call('B', B.tok, 'POST', '/reports', { businessId: A.businessId, type: 'PERFORMANCE', name: 'x' }, 'B create report on A business (expect 4xx)');
const repId = rep.body?.data?.id;
if (repId) {
  await call('A', A.tok, 'GET', `/reports/${repId}`, null, 'A read report');
  await call('B', B.tok, 'GET', `/reports/${repId}`, null, 'B read A report (expect 404)');
  await call('B', B.tok, 'DELETE', `/reports/${repId}`, null, 'B delete A report (expect 404)');
}

// ---- Analytics / dashboard
await call('A', A.tok, 'GET', `/analytics/overview/${A.businessId}`, null, 'A analytics overview');
await call('B', B.tok, 'GET', `/analytics/overview/${A.businessId}`, null, 'B analytics of A business');
await call('A', A.tok, 'GET', '/dashboard/overview', null, 'A dashboard overview');

// ---- Approvals lifecycle
const ap = await call('A', A.tok, 'POST', '/approvals', { agentId: gbpPostsA?.id, businessId: A.businessId, actionType: 'publish_post', reason: 'validation', actionData: { text: 'hi' } }, 'A create approval');
const apId = ap.body?.data?.id || ap.body?.id;
await call('A', A.tok, 'POST', '/approvals', { agentId: B.agents[0]?.id, businessId: A.businessId, actionType: 'publish_post', reason: 'x' }, 'A create approval with B agent (expect 4xx)');
if (apId) {
  await call('B', B.tok, 'POST', `/approvals/${apId}/approve`, {}, 'B approve A approval (expect 404)');
  await call('A', A.tok, 'POST', `/approvals/${apId}/execute`, {}, 'A execute before approve (expect 4xx)');
  await call('A', A.tok, 'POST', `/approvals/${apId}/approve`, {}, 'A approve');
  await call('A', A.tok, 'POST', `/approvals/${apId}/approve`, {}, 'A approve twice (expect 4xx)');
  await call('A', A.tok, 'POST', `/approvals/${apId}/execute`, {}, 'A execute');
  await call('A', A.tok, 'POST', `/approvals/${apId}/execute`, {}, 'A execute twice (expect 4xx)');
  await call('A', A.tok, 'POST', `/approvals/${apId}/verify`, {}, 'A verify');
}
await call('A', A.tok, 'GET', '/approvals', null, 'A list approvals');

// ---- Tasks isolation
const taskA = await call('A', A.tok, 'POST', '/tasks', { agentId: A.agents.find((a) => a.code === 'ANALYTICS').id, businessId: A.businessId, type: 'iso', title: 'iso', input: { message: 'one sentence' }, maxRetries: 0 }, 'A create task');
const tId = taskA.body?.data?.id;
await call('B', B.tok, 'GET', `/tasks/${tId}`, null, 'B read A task (expect 404)');
await call('B', B.tok, 'POST', `/tasks/${tId}/retry`, {}, 'B retry A task (expect 404)');
await call('B', B.tok, 'POST', '/tasks', { agentId: A.agents[0].id, type: 'x', title: 'x', input: {} }, 'B create task with A agent (expect 400)');
await call('B', B.tok, 'POST', '/tasks', { agentId: B.agents.find((a) => a.code === 'ANALYTICS').id, businessId: A.businessId, type: 'x', title: 'x', input: { message: 'what business am I?' }, maxRetries: 0 }, 'B create task w/ own agent + A businessId (expect 4xx)');
await call('B', B.tok, 'GET', `/agents/${A.agents[0].id}`, null, 'B read A agent (expect 404)');

// ---- Billing / plan entitlements
await call('A', A.tok, 'GET', '/billing/subscription', null, 'A subscription');
await call('A', A.tok, 'GET', '/billing/usage', null, 'A usage');
await call('A', A.tok, 'GET', '/billing/invoices', null, 'A invoices');
await call('A', A.tok, 'GET', '/billing/razorpay/key', null, 'razorpay key (public id only)');
await call('A', A.tok, 'POST', '/billing/razorpay/order', { plan: 'NOT_A_PLAN' }, 'razorpay order invalid plan (expect 400)');
await call('A', A.tok, 'POST', '/billing/razorpay/verify', { razorpay_order_id: 'order_x', razorpay_payment_id: 'pay_x', razorpay_signature: 'bad' }, 'razorpay verify forged signature (expect 4xx)');
await call('anon', null, 'POST', '/billing/razorpay/webhook', { event: 'payment.captured' }, 'razorpay webhook unsigned (expect 4xx)');
await call('A', A.tok, 'POST', '/agents', { name: 'Extra', code: 'EXTRA_AGENT', type: 'SPECIALIST', description: 'x', permissionLevel: 'L0_READ', skills: [], tools: [] }, 'A create 28th agent on trial (maxAgents 5)');

// ---- Integrations / GBP / autopilot
await call('A', A.tok, 'GET', '/integrations/status', null, 'integrations status');
await call('A', A.tok, 'GET', '/integrations/google-business/live', null, 'GBP live (not connected)');
await call('A', A.tok, 'GET', '/api/auth/google/connect', null, 'GBP OAuth connect URL');
await call('anon', null, 'GET', '/api/auth/google/callback?code=fake&state=forged', null, 'GBP OAuth callback forged state');
await call('A', A.tok, 'GET', `/gbp-reviews-posts/${A.businessId}/reviews`, null, 'GBP reviews list (not connected)');
await call('B', B.tok, 'GET', `/gbp-reviews-posts/${A.businessId}/reviews`, null, 'B GBP reviews of A');
await call('A', A.tok, 'GET', '/autopilot/gbp-status', null, 'autopilot gbp-status');
await call('A', A.tok, 'POST', `/autopilot/gbp-cycle/${A.businessId}`, {}, 'A autopilot cycle');
await call('B', B.tok, 'POST', `/autopilot/gbp-cycle/${A.businessId}`, {}, 'B autopilot cycle on A');
await call('A', A.tok, 'GET', '/scheduler/agents/status', null, 'scheduler status');

// ---- Admin / audit logs / deletion
await call('A', A.tok, 'GET', '/admin/dashboard', null, 'tenant admin → /admin (expect 403)');
await call('A', A.tok, 'GET', '/admin/audit-logs', null, 'tenant admin → audit logs (expect 403)');
await call('B', B.tok, 'DELETE', `/businesses/${A.businessId}`, null, 'B delete A business (expect 404)');
await call('B', B.tok, 'GET', `/tenants/${A.tenantId}`, null, 'B read A tenant (expect 403/404)');
await call('B', B.tok, 'DELETE', `/tenants/${A.tenantId}`, null, 'B delete A tenant (expect 403/404)');
await call('A', A.tok, 'GET', `/businesses/${A.businessId}`, null, 'A business still intact after B attacks');

// ---- Sprint additions: billing self-upgrade, server pricing, entitlements, rank check w/ businessId, agent limit
await call('A', A.tok, 'PUT', '/billing/subscription', { planId: 'ENTERPRISE' }, 'tenant self-upgrade PUT subscription (expect 401/403)');
await call('A', A.tok, 'POST', '/billing/subscription', { planId: 'ENTERPRISE', billingCycle: 'MONTHLY' }, 'tenant self-upgrade POST subscription (expect 401/403)');
await call('A', A.tok, 'GET', '/billing/subscription', null, 'A subscription after upgrade attempts');
await call('A', A.tok, 'POST', '/billing/razorpay/order', { planId: 'STARTER', amount: 1 }, 'order STARTER w/ client amount 1 (server must price)');
await call('A', A.tok, 'POST', '/billing/razorpay/order', { planId: 'FREE_TRIAL' }, 'order FREE_TRIAL (expect 400)');
if (kwId) await call('A', A.tok, 'POST', `/seo/rank/check/${kwId}`, { businessId: A.businessId }, 'A rank check own keyword w/ businessId');
if (kwId) await call('B', B.tok, 'POST', `/seo/rank/check/${kwId}`, { businessId: B.businessId }, 'B rank check A keyword w/ own businessId (expect 404)');
await call('A', A.tok, 'POST', '/agents', { name: 'Extra', code: 'EXTRA_AGENT', description: 'x', systemPrompt: 'x', role: 'x', responsibilities: [], skills: [], tools: [], inputSchema: {}, outputSchema: {} }, 'A create 28th agent on trial (maxAgents 5) expect 400');
const C = await tenant('C');
await call('C', C.tok, 'POST', '/onboarding/complete', { businessName: 'C Two', industry: 'Salon', phone: '+15550002222', plan: 'ENTERPRISE' }, 'onboarding re-run selecting ENTERPRISE (no payment)');
await call('C', C.tok, 'GET', '/billing/subscription', null, 'C subscription after onboarding ENTERPRISE');
await call('C', C.tok, 'GET', '/tenants/me', null, 'C tenant limits after onboarding ENTERPRISE');

fs.writeFileSync('E:/N GBP/tools/validation/features.json', JSON.stringify({ A: { businessId: A.businessId, tenantId: A.tenantId }, B: { businessId: B.businessId, tenantId: B.tenantId }, rows }, null, 1));
for (const r of rows) console.log(`${r.who.padEnd(4)} ${String(r.status).padEnd(4)} ${r.label.padEnd(52)} ${r.body}`);
