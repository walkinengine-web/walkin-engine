const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
const s = env.SEMRUSH_API_KEY;
(async () => {
  if (!s) { console.log('no semrush key'); return; }
  const headers = { 'Authorization': `Token ${s}` };

  // Data on Demand: keyword overview
  const u1 = `https://api.semrush.com/data/kw_overview?keyword=pet shop delhi&database=in&limit=1`;
  const r1 = await fetch(u1, { headers });
  let d1 = await r1.text();
  console.log('kw_overview HTTP', r1.status, '|', d1.slice(0, 320));

  // Keyword volume
  const u2 = `https://api.semrush.com/data/kw_volume?keyword=pet shop delhi&database=in&limit=1`;
  const r2 = await fetch(u2, { headers });
  let d2 = await r2.text();
  console.log('kw_volume HTTP', r2.status, '|', d2.slice(0, 320));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
