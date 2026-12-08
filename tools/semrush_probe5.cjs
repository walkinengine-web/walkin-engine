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
    ['keyword_overview', `https://api.semrush.com/data/keyword_overview?keyword=pet shop delhi&database=in&limit=1`],
    ['keyword_volume',   `https://api.semrush.com/data/keyword_volume?keyword=pet shop delhi&database=in&limit=1`],
    ['top_queries',      `https://api.semrush.com/data/top_queries?domain=dreamtails.in&database=in&limit=2`],
    ['domain_overview',  `https://api.semrush.com/data/domain_overview?domain=dreamtails.in&database=in&limit=1`],
  ];
  for (const [label, u] of tests) {
    try {
      const r = await fetch(u, { headers: H });
      let b = await r.text();
      let parsed; try { parsed = JSON.parse(b); } catch {}
      if (parsed && parsed.data && parsed.data.length) {
        const row = parsed.data[0];
        console.log(`${label}: HTTP ${r.status} count=${parsed.count} | cols=${Object.keys(row).slice(0,12).join(',')}`);
      } else {
        console.log(`${label}: HTTP ${r.status} | ${b.slice(0,160)}`);
      }
    } catch (e) { console.log(`${label}: THROW ${e.message}`); }
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
