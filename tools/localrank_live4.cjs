// Location-aware check: same term, but centered on the store's real GBP
// coordinates (from the live GBP v1 fetch: 30.6607993, 76.8621201).
const fs = require('fs');
function envValue(name) {
  const src = fs.readFileSync('./.env', 'utf8');
  const m = src.split(/\r?\n/).find(l => l.startsWith(`${name}=`));
  let v = m ? m.slice(name.length + 1).trim() : '';
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v;
}
async function main() {
  const jwt = require('E:/N GBP/node_modules/jsonwebtoken');
  const axios = require('E:/N GBP/node_modules/axios');
  const token = jwt.sign(
    { sub: 'live-probe', tenantId: 'cmwj3dfqu0005fduaic1tcekr', role: 'SUPER_ADMIN' },
    envValue('AUTH_SECRET'),
    { expiresIn: '10m' },
  );
  const H = { Authorization: `Bearer ${token}` };
  const base = 'http://localhost:3001';
  const businessId = 'cmwj3dfrr000bfduauq62m7f2';

  const r = await axios
    .post(
      `${base}/seo/local-rank/check/${businessId}`,
      { term: 'pet shop in Gurgaon', depth: 30, center: { latitude: 30.6607993, longitude: 76.8621201 } },
      { headers: H, timeout: 180000 },
    )
    .catch(e => ({ error: e.message, status: e.response?.status, data: e.response?.data }));
  const d = r.data;
  console.log('LOC CHECK:', d?.status, 'position=', d?.position, 'matched=', d?.matchedName, 'depth=', d?.checkDepth, 'query=', d?.searchQuery);
  if (d?.error) console.log('LOC CHECK ERROR:', d.error);
  if (d?.results?.length) d.results.slice(0, 30).forEach(it => {
    const star = it.name && /dream tails/i.test(it.name) ? '  <== TARGET' : '';
    console.log(`  #${it.rank} ${it.name} | ${it.rating} (${it.reviewCount})${star}`);
  });
}
main().catch(e => console.error('FATAL:', e.message));
