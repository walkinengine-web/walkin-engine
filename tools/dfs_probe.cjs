const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
(async () => {
  const login = env.DATAFORSEO_LOGIN, password = env.DATAFORSEO_PASSWORD;
  if (!login || !password) { console.log('DfS creds missing in .env'); return; }
  const kw = 'pet shop delhi';
  const params = new URLSearchParams({ device:'desktop', language_code:'en', country_name:'IN', depth:'20' });
  const url = `https://api.dataforseo.com/v3/serp/google/keywords/${encodeURIComponent(kw)}?${params}`;
  const r = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json', Authorization:'Basic ' + Buffer.from(`${login}:${password}`).toString('base64') }, body: JSON.stringify([{}]) });
  console.log('DfS Google Keyword SERP HTTP', r.status);
  if (r.status === 200) {
    const d = await r.json();
    const item = d.data?.tasks?.[0]?.result?.items?.[0] || d.items?.[0];
    console.log('item status:', item?.status_code, item?.status_message || '');
    console.log('organic count:', item?.result?.items?.length ?? 0);
  } else {
    console.log('body:', (await r.text()).slice(0, 300));
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
