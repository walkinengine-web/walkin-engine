const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
(async () => {
  const login = env.DATAFORSEO_LOGIN, password = env.DATAFORSEO_PASSWORD;
  if (login && password) {
    const basic = 'Basic ' + Buffer.from(`${login}:${password}`).toString('base64');
    // DfS local business listings module.
    const url = 'https://api.dataforseo.com/v3/local/serp/google/keywords/pet shop delhi?device=desktop&language_code=en&country_name=IN';
    const r = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json', Authorization: basic }, body: JSON.stringify([{}]) });
    console.log('DfS local/serp HTTP', r.status, (await r.text()).slice(0, 400));
    // Re-verify the B1 live-verified endpoints with the current credentials.
    for (const u of [
      'https://api.dataforseo.com/v3/serp/google/keywords/pet%20shop?device=desktop&language_code=en&country_name=IN',
      'https://api.dataforseo.com/v3/serp/google/maps/advanced/pet%20shop?device=desktop&language_code=en&country_name=IN&latitude=30.6608&longitude=76.8621',
    ]) {
      const rr = await fetch(u, { method:'POST', headers:{ 'Content-Type':'application/json', Authorization: basic }, body: JSON.stringify([{}]) });
      const txt = await rr.text();
      console.log('DfS', u.replace('https://api.dataforseo.com',''), 'HTTP', rr.status, txt.slice(0, 400));
    }
  }
  // Scan env for any alternative geo/maps/search providers (names only).
  const names = Object.keys(env).filter(k => /GOOGLE_MAPS|MAPS_API|CS_API|SEARCH_ENGINE_API|SERP|GEO|BING|YELP|F5BIZ|DATASERATO|SEMRUSH|AHERF|LOCALFALCON|KEYSCREEN|INDEXTROVER/i.test(k));
  console.log('Env provider-related keys:', JSON.stringify(names));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
