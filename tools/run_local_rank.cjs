// End-to-end: mint a JWT (signed with the app's AUTH_SECRET) and hit the NEW
// local-rank endpoint so it drives a REAL Google Maps search via Chrome and
// persists a genuine RankingSnapshot. No secrets are printed.
const fs = require('fs');
const path = require('path');
const jwt = require(require('path').join(__dirname,'..','node_modules','jsonwebtoken'));

const env = {};
for (const l of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim();
}
const SECRET = env.AUTH_SECRET;
if (!SECRET) { console.error('AUTH_SECRET missing'); process.exit(1); }

const sub = 'cmwj9q84v004wvxcpnjtf2yb1';      // Dream Tails tenant user
const tenantId = 'cmwj9q81w004uvxcpjlwhyugh';
const businessId = 'cmwj9r56k0050vxcpr2l8wsne'; // Dream Tails
const token = jwt.sign({ sub, email: 'ppintu17022@gmail.com', role: 'TENANT_ADMIN', tenantId }, SECRET, { expiresIn: '1h' });

const term = process.argv[2] || 'pet shop in delhi';
const targetNames = process.argv[3] ? process.argv[3].split('|') : ['Dream Tails'];

(async () => {
  const r = await fetch(`http://localhost:3001/seo/local-rank/check/${businessId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ term, targetNames, depth: 20 }),
  });
  const j = await r.json();
  if (r.status !== 201 && r.status !== 200) {
    console.log('API', r.status, JSON.stringify(j).slice(0, 300));
    process.exit(1);
  }
  console.log('=== REAL Google Maps local-rank result for Dream Tails ===');
  console.log('searchQuery :', j.searchQuery);
  console.log('status      :', j.status, ' | position:', j.position, ' | depth:', j.checkDepth, ' | snapshot:', j.snapshotId);
  if (j.matchedName) console.log('matched GBP :', j.matchedName, '-> rank #' + j.position);
  else console.log('"Dream Tails" was NOT found in the top ' + j.checkDepth + ' real results (honest NOT_FOUND).');
  if (j.error) console.log('provider note:', j.error);
  console.log('--- real observed results (live Google Maps, sponsored excluded) ---');
  (j.results || []).forEach(it => console.log(`  #${it.rank}  ${it.name}  ${it.rating != null ? '★'+it.rating : ''} (${it.reviewCount ?? '-'})`));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
