const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
const s = env.SEMRUSH_API_KEY;
(async () => {
  if (!s) { console.log('no key'); return; }
  const H = { 'Authorization': `Token ${s}` };
  const tests = [
    ['kw_info', `https://api.semrush.com/data/kw_info?keyword=pet shop delhi&database=in`],
    ['top_queries', `https://api.semrush.com/data/top_queries?domain=dreamtails.in&database=in&limit=2`],
    ['backlinks', `https://api.semrush.com/data/backlinks?domain=dreamtails.in&limit=1`],
    ['kw_volume', `https://api.semrush.com/data/kw_volume?keyword=pet shop delhi&database=in&limit=1`],
  ];
  for (const [label, u] of tests) {
    try {
      const r = await fetch(u, { headers: H });
      const b = await r.text();
      let parsed;
      try { parsed = JSON.parse(b); } catch {}
      console.log(`${label}: HTTP ${r.status} | count=${parsed?.count ?? '-'} | ${b.slice(0, 140)}`);
    } catch (e) { console.log(`${label}: THROW ${e.message}`); }
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
