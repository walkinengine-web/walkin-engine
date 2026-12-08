const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
const s = env.SEMRUSH_API_KEY;
(async () => {
  if (!s) { console.log('no semrush key'); return; }

  // Variant A: Data on Demand with query_type
  const a = `https://api.semrush.com/data/.json/?keyword=pet shop delhi&database=in&query_type=overview&key=${s}`;
  const ra = await fetch(a);
  let da = await ra.text();
  console.log('A (query_type=overview) HTTP', ra.status, '|', da.slice(0, 220));

  // Variant B: v1.4 keyword overview (POST-style via query params on /data)
  // Try keyword_volume endpoint
  const b = `https://api.semrush.com/data/.json/?keyword=pet shop delhi&database=in&query_type=volume&key=${s}`;
  const rb = await fetch(b);
  let db = await rb.text();
  console.log('B (query_type=volume) HTTP', rb.status, '|', db.slice(0, 300));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
