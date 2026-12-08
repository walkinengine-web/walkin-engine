// Confirm which external data sources actually work right now (for "real data").
const fs = require('fs');
const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim();
}

const log = (label, ok, extra) => console.log((ok ? 'OK ' : 'XX ') + label + (extra ? '  -> ' + extra : ''));

(async () => {
  // 1) Google legacy Maps / Places text search (the "real local results" source if a key works)
  for (const k of ['GOOGLE_MAPS_API_KEY', 'GOOGLE_PLACES_API_KEY', 'GOOGLE_BUSINESS_API_KEY']) {
    const key = env[k];
    if (!key) { log(k, false, 'empty'); continue; }
    try {
      const u = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent('coffee shop delhi')}&key=${key}`;
      const j = await (await fetch(u)).json();
      log(k, j.status === 'OK', `status=${j.status} results=${(j.results || []).length} ${j.error_message || ''}`);
    } catch (e) { log(k, false, e.message.slice(0, 80)); }
  }

  // 2) New Places API (places.googleapis.com/v1)
  for (const k of ['GOOGLE_PLACES_API_KEY', 'GOOGLE_MAPS_API_KEY']) {
    const key = env[k];
    if (!key) { log('PLACES v1 ' + k, false, 'empty'); continue; }
    try {
      const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName' },
        body: JSON.stringify({ textQuery: 'coffee shop delhi' }),
      });
      const j = await r.json();
      log('PLACES v1 ' + k, !j.error, j.error ? `error=${j.error.message}` : `results=${(j.places || []).length}`);
    } catch (e) { log('PLACES v1 ' + k, false, e.message.slice(0, 80)); }
  }

  // 3) DataForSEO (the configured rank provider) — is the account actually authorized?
  if (env.DATAFORSEO_LOGIN && env.DATAFORSEO_PASSWORD) {
    try {
      const basic = 'Basic ' + Buffer.from(`${env.DATAFORSEO_LOGIN}:${env.DATAFORSEO_PASSWORD}`).toString('base64');
      const r = await fetch('https://api.dataforseo.com/v3/serp/google/keywords/coffee%20shop%20delhi?country_name=IN', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: basic }, body: JSON.stringify([{}]),
      });
      const t = await r.text();
      log('DATAFORSEO keyword SERP', r.status === 200 && !/Not Authorized/.test(t), `http=${r.status} ${t.slice(0, 120)}`);
    } catch (e) { log('DATAFORSEO', false, e.message.slice(0, 80)); }
  } else log('DATAFORSEO', false, 'empty creds');

  // 4) Semrush
  if (env.SEMRUSH_API_KEY) {
    try {
      const r = await fetch(`https://api.semrush.com/data/.json/?keyword=coffee shop delhi&database=in&key=${env.SEMRUSH_API_KEY}`);
      const t = await r.text();
      log('SEMRUSH', r.status === 200, `http=${r.status} ${t.slice(0, 100)}`);
    } catch (e) { log('SEMRUSH', false, e.message.slice(0, 80)); }
  } else log('SEMRUSH', false, 'empty key');

  // 5) OMNIROUTE (a routing/proxy key seen in env) — just note presence
  log('OMNIROUTE present', Boolean(env.OMNIROUTE_API_KEY), env.OMNIROUTE_BASE_URL || '');

  // 6) Browser availability
  try {
    const pw = require('playwright-core');
    log('PLAYWRIGHT-CORE', true, 'resolves ' + require('path').join('..', 'chromium?'));
    // Try to find an executable
    const candidates = [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ];
    for (const c of candidates) if (fs.existsSync(c)) log('BROWSER', true, c);
    const exe = pw.chromium.executablePath();
    log('PLAYWRIGHT bundled chromium', fs.existsSync(exe), exe);
  } catch (e) { log('PLAYWRIGHT', false, e.message.slice(0, 80)); }
})();
