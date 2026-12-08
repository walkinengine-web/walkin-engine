const BASE = 'http://localhost:3001';
const ts = Date.now();
const email = `flow${ts}@walkin.test`;
const json = (r) => r.json();

async function step(label, fn) {
  try {
    const out = await fn();
    console.log(`\n=== ${label} ===`);
    console.log(JSON.stringify(out, null, 2).slice(0, 1500));
    return out;
  } catch (e) {
    console.log(`\n=== ${label} FAILED ===\n${e.message}`);
    return null;
  }
}

// 1. register
const reg = await step('1. REGISTER', async () => {
  const r = await fetch(`${BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: ('Test'.repeat(8)), firstName: 'Flow', lastName: 'Tester' }),
  });
  const body = await json(r);
  console.log(`[register] http ${r.status}`);
  return { status: r.status, token: body.accessToken || body.token, email };
});
if (!reg?.token) process.exit(1);

const AUTH = { 'Authorization': `Bearer ${reg.token}`, 'Content-Type': 'application/json' };

// 2. onboarding complete
const onb = await step('2. ONBOARDING /complete', async () => {
  const r = await fetch(`${BASE}/onboarding/complete`, {
    method: 'POST', headers: AUTH,
    body: JSON.stringify({ businessName: 'Flow Cafe', industry: 'Restaurant', phone: '+15551234567', website: 'https://flowcafe.example', plan: 'FREE_TRIAL' }),
  });
  const b = await json(r);
  console.log(`[onboarding] http ${r.status}`);
  return b;
});
const businessId = onb?.data?.business?.id;
console.log(`\nbusinessId = ${businessId}`);

// 3. connect gbp
await step('3. CONNECT-GBP', async () => {
  const r = await fetch(`${BASE}/onboarding/connect-gbp`, {
    method: 'POST', headers: AUTH,
    body: JSON.stringify({ businessId, credentials: { locationId: 'LCS-123', refreshToken: 'rt-abc' } }),
  });
  const b = await json(r);
  console.log(`[connect-gbp] http ${r.status}`);
  return b;
});

// 4. dashboard overview
await step('4. DASHBOARD /overview', async () => {
  const r = await fetch(`${BASE}/dashboard/overview`, { headers: AUTH });
  const b = await json(r);
  console.log(`[dashboard] http ${r.status}`);
  return b;
});

// 5. businesses
await step('5. BUSINESSES', async () => {
  const r = await fetch(`${BASE}/businesses`, { headers: AUTH });
  const b = await json(r);
  console.log(`[businesses] http ${r.status}`);
  return b;
});

// 6. agents
await step('6. AGENTS', async () => {
  const r = await fetch(`${BASE}/agents`, { headers: AUTH });
  const b = await json(r);
  console.log(`[agents] http ${r.status}, count=${Array.isArray(b?.data) ? b.data.length : '?'}`);
  return b;
});

console.log('\nDONE');
