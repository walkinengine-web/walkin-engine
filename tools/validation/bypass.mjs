// Gate-bypass probe: new tenant → expire its subscription (dev DB, own test tenant) →
// compare POST /tasks (queued path) vs POST /tasks/:id/execute (sync path).
import { execFileSync } from 'node:child_process';
const BASE = 'http://localhost:3001';
const DB = 'E:/N GBP/tools/validation/db.cjs';
const db = (code) => execFileSync('node', [DB, code], { encoding: 'utf8' });
const j = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
const ts = Date.now();
let r = await fetch(`${BASE}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `bypass${ts}@walkin.test`, password: ('Test'.repeat(8)), firstName: 'B', lastName: 'P' }) });
const rb = await j(r); const token = rb.token || rb.accessToken;
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
r = await fetch(`${BASE}/onboarding/complete`, { method: 'POST', headers: H, body: JSON.stringify({ businessName: 'Bypass Shop', industry: 'Retail', phone: '+15551230000', website: 'https://example.com', plan: 'FREE_TRIAL' }) });
const businessId = (await j(r))?.data?.business?.id;
const ab = await j(await fetch(`${BASE}/agents?limit=100`, { headers: H })); const agents = ab?.data?.items || ab?.data || ab?.items; if (!Array.isArray(agents)) { console.log("agents resp", JSON.stringify(ab).slice(0,300), "token?", !!token, "biz", businessId); process.exit(1); }
const a = agents.find((x) => x.code === 'ANALYTICS');
const tenantId = a.tenantId;
console.log(db(`const s = await p.subscription.findUnique({where:{tenantId:'${tenantId}'}}); if (s) await p.subscription.update({where:{tenantId:'${tenantId}'}, data:{status:'EXPIRED', currentPeriodEnd:new Date(Date.now()-86400000), trialEnd:new Date(Date.now()-86400000)}}); else await p.tenant.update({where:{id:'${tenantId}'}, data:{status:'SUSPENDED'}}); return {hadSub: !!s};`).trim());
const mk = async (label) => { const b = await j(await fetch(`${BASE}/tasks`, { method: 'POST', headers: H, body: JSON.stringify({ agentId: a.id, businessId, type: 'probe', title: label, input: { message: 'Reply with one sentence.' }, maxRetries: 0 }) })); return b?.data?.id; };
const t1 = await mk('queued-path');
await new Promise((s) => setTimeout(s, 6000));
const q = (await j(await fetch(`${BASE}/tasks/${t1}`, { headers: H })))?.data;
console.log('QUEUED PATH  status=', q.status, 'error=', q.error);
const ex = await j(await fetch(`${BASE}/tasks/${t1}/execute`, { method: 'POST', headers: H }));
const t1b = (await j(await fetch(`${BASE}/tasks/${t1}`, { headers: H })))?.data;
console.log('EXECUTE PATH http-msg=', ex?.message, 'status=', t1b.status, 'tokens=', t1b.executions?.[0]?.tokensUsed, 'error=', t1b.error);
console.log('usage rows for task:', db(`return p.usageRecord.count({where:{resourceId:'${t1}'}})`).trim());
