// Live check: mint a SUPER_ADMIN token with the running API's AUTH_SECRET,
// then hit the real local-rank endpoints for the Dream Tails tenant.
// No secrets or tokens are printed.
const fs = require('fs');
const axios = require('E:/N GBP/node_modules/axios');

function envValue(name) {
  const src = fs.readFileSync('./.env', 'utf8');
  const m = src.split(/\r?\n/).find(l => l.startsWith(`${name}=`));
  let v = m ? m.slice(name.length + 1).trim() : '';
  // dotenv strips surrounding quotes; match that behavior.
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
  }
  return v;
}

async function main() {
  const secret = envValue('AUTH_SECRET');
  const jwt = require('E:/N GBP/node_modules/jsonwebtoken');
  const token = jwt.sign({ sub: 'live-probe', tenantId: 'cmwj3dfqu0005fduaic1tcekr', role: 'SUPER_ADMIN' }, secret, { expiresIn: '10m' });
  const H = { Authorization: `Bearer ${token}` };
  const base = 'http://localhost:3001';
  const businessId = 'cmwj3dfrr000bfduauq62m7f2';

  const status = await axios.get(`${base}/seo/local-rank/provider-status`, { headers: H }).catch(e => ({ error: e.message, status: e.response?.status, data: e.response?.data }));
  console.log('PROVIDER STATUS:', JSON.stringify(status.data ?? status.error));

  // One real Google Maps local-rank check: "pet shop Gurgaon" centered on the store.
  const r = await axios.post(
    `${base}/seo/local-rank/check/${businessId}`,
    { term: 'pet shop in Gurgaon', depth: 20 },
    { headers: H, timeout: 150000 },
  ).catch(e => ({ error: e.message, status: e.response?.status, data: e.response?.data }));
  const d = r.data;
  console.log('CHECK:', d?.status, 'position=', d?.position, 'matched=', d?.matchedName, 'depth=', d?.checkDepth, 'query=', d?.searchQuery);
  if (d?.error) console.log('CHECK ERROR:', d.error);
  if (d?.results?.length) {
    console.log('OBSERVED TOP RESULTS:');
    for (const it of d.results.slice(0, 10)) console.log(`  #${it.rank} ${it.name} | rating ${it.rating} | ${it.reviewCount} reviews`);
  }
}

main().catch(e => console.error('FATAL:', e.message));
