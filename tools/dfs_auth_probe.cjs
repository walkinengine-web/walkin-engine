// DfS credential sanity check: /v3/account + /v3/credits prove basic-auth validity
// without spending on a SERP task. If creds are valid, these return 200 with JSON;
// if the account is wrong/suspended, they return 401/403 with a status message.
const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
(async () => {
  const login = env.DATAFORSEO_LOGIN, password = env.DATAFORSEO_PASSWORD;
  if (!login || !password) { console.log('DfS creds missing in .env'); return; }
  const auth = 'Basic ' + Buffer.from(`${login}:${password}`).toString('base64');
  for (const u of ['https://api.dataforseo.com/v3/account', 'https://api.dataforseo.com/v3/credits']) {
    const r = await fetch(u, { method: 'GET', headers: { Authorization: auth } });
    const t = await r.text();
    console.log(u.replace('https://api.dataforseo.com', ''), 'HTTP', r.status, t.slice(0, 400));
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
