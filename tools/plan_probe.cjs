// Verify the planSelected fix: read the tenant's real plan, then hit
// /onboarding/status live and confirm planSelected === (plan !== FREE_TRIAL).
const fs = require('fs');
const { pg, resolveDatabaseUrl } = require('./lib/pg-client');
function envValue(name) {
  const src = fs.readFileSync('./.env', 'utf8');
  const m = src.split(/\r?\n/).find(l => l.startsWith(`${name}=`));
  let v = m ? m.slice(name.length + 1).trim() : '';
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v;
}
async function main() {
  const TENANT = 'cmwj3dfqu0005fduaic1tcekr';
  const client = new pg.Client(resolveDatabaseUrl());
  await client.connect();
  const t = await client.query(`SELECT "plan" FROM "tenants" WHERE id = $1`, [TENANT]);
  await client.end();
  const plan = t.rows[0] ? t.rows[0].plan : null;
  const expected = plan !== 'FREE_TRIAL';
  console.log('TENANT PLAN:', plan, '→ expected planSelected =', expected);

  const jwt = require('E:/N GBP/node_modules/jsonwebtoken');
  const axios = require('E:/N GBP/node_modules/axios');
  const token = jwt.sign({ sub: 'live-probe', tenantId: TENANT, role: 'SUPER_ADMIN' }, envValue('AUTH_SECRET'), { expiresIn: '5m' });
  const r = await axios.get('http://localhost:3001/onboarding/status', { headers: { Authorization: `Bearer ${token}` } }).catch(e => ({ status: e.response?.status, data: e.response?.data, err: e.message }));
  const payload = r.data?.data || r.data;
  console.log('LIVE planSelected =', JSON.stringify(payload && payload.planSelected), '(tenant plan:', (payload && payload.tenant && payload.tenant.plan) || plan, ')');
  console.log(payload && payload.planSelected === expected ? 'MATCH ✅ (fix confirmed live)' : 'MISMATCH ⚠️');
}
main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
