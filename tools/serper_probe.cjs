// Serper.dev live probe — reads SERPER_API_KEY from E:\N GBP\.env and runs
// the exact calls the API providers make:
//   1. national rank  — POST https://google.serper.dev/search { q, gl, hl, num }
//   2. local pack     — same endpoint + `location` (lat,lng), reads local_pack
// Honest output: HTTP status + result counts + top items. No key -> clear note.
const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
const key = (env.SERPER_API_KEY || '').trim().replace(/^"|"$/g, '');
if (!key) {
  console.log('SERPER_API_KEY missing in .env.');
  console.log('Get a free key at https://serper.dev (signup includes free credits), then add:');
  console.log('  SERPER_API_KEY="your-key"   to  E:\\N GBP\\.env');
  process.exit(0);
}

async function search(body, label) {
  const r = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const t = await r.text();
  let d = null; try { d = JSON.parse(t); } catch {}
  if (r.status === 200 && d) {
    const organic = d.organic || [];
    const local = d.local_pack || d.places || [];
    console.log(`[${label}] HTTP 200 — organic: ${organic.length}, local: ${local.length}`);
    if (organic.length) console.log('  top organic:', organic.slice(0, 3).map(o => `#${o.position} ${o.title} (${o.link})`).join(' | '));
    if (local.length) console.log('  local:', local.slice(0, 3).map(o => `#${o.position} ${o.title || o.name}`).join(' | '));
  } else {
    console.log(`[${label}] HTTP ${r.status} —`, t.slice(0, 300));
  }
}

(async () => {
  await search({ q: 'pet shop delhi', gl: 'IN', hl: 'en', num: 10 }, 'national');
  await search({ q: 'pet grooming delhi', gl: 'IN', hl: 'en', num: 10, location: '28.6,77.2' }, 'local');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
