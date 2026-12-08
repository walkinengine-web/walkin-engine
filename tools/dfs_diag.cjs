// DfS diagnostics: isolate whether it's the login (account) or the password.
//  - REAL login + WRONG pw on /v3/account:
//      401/403 => the account/login EXISTS, password is the problem.
//      404     => the login itself is not found (wrong login / suspended / no such account).
//  - REAL login + REAL pw on /v3/account:
//      200     => credentials fully valid; a 404 on /serp/ modules is a module-entitlement issue.
//      404/401 => account-level problem.
const fs = require('fs'); const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2];
}
const login = env.DATAFORSEO_LOGIN;
const realPw = env.DATAFORSEO_PASSWORD;
async function hit(label, u, user, pass) {
  const auth = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
  const r = await fetch(u, { method: 'GET', headers: { Authorization: auth } });
  const t = await r.text();
  console.log(label, '-> HTTP', r.status, t.slice(0, 250));
}
(async () => {
  if (!login || !realPw) { console.log('creds missing in .env'); return; }
  const acct = 'https://api.dataforseo.com/v3/account';
  await hit('1) REAL login + WRONG pw ', acct, login, 'wrong-password-x');
  await hit('2) REAL login + REAL pw  ', acct, login, realPw);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
