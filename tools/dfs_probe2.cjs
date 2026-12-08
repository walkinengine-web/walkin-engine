// DfS probe v2 — trailing-slash endpoints. DataForSEO's API returns 40400
// "Not Found" when a path is missing its required trailing slash, even for a
// fully valid account. v1 probes hit slashless paths and thus always 404'd.
const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
(async () => {
  const login = env.DATAFORSEO_LOGIN, pw = env.DATAFORSEO_PASSWORD;
  if (!login || !pw) { console.log('creds missing'); return; }
  const auth = 'Basic ' + Buffer.from(`${login}:${pw}`).toString('base64');
  // 1) /v3/account/ with trailing slash — free, proves auth + account status
  let r = await fetch('https://api.dataforseo.com/v3/account/', { method: 'GET', headers: { Authorization: auth } });
  console.log('GET /v3/account/ ->', r.status, (await r.text()).slice(0, 500));
  // 2) The SERP keyword task endpoint the rank-check code uses (with slash)
  const kw = encodeURIComponent('pet shop');
  const url = `https://api.dataforseo.com/v3/serp/google/keywords/${kw}/?device=desktop&language_code=en&country_name=IN&depth=10`;
  r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth }, body: JSON.stringify([{}]) });
  console.log('POST /v3/serp/google/keywords/.../ ->', r.status, (await r.text()).slice(0, 800));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
