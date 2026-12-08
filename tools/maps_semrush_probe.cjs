const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
(async () => {
  // 1) Google Maps legacy Places text search.
  const g = env.GOOGLE_MAPS_API_KEY;
  if (g) {
    const u = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=pet shop delhi&key=${g}`;
    const r = await fetch(u);
    const d = await r.json();
    console.log('GOOGLE MAPS textsearch HTTP', r.status, '| status:', d.status, '| results:', (d.results||[]).length, '| error:', d.error_message||'');
    if (d.results && d.results[0]) console.log('first result:', d.results[0].name, '|', d.results[0].geometry?.location);
  }
  // 2) Semrush keyword overview (simple GET).
  const s = env.SEMRUSH_API_KEY;
  if (s) {
    const su = `https://api.semrush.com/data/.json/?keyword=pet shop delhi&database=in&key=${s}`;
    const r2 = await fetch(su);
    let body2 = await r2.text();
    console.log('SEMRUSH HTTP', r2.status, '| snippet:', body2.slice(0, 200));
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
