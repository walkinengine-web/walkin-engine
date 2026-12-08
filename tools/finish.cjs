// Data fix: drop the own-name keyword (Maps opens the place page, no result
// list — meaningless for rank tracking). Then run the cycle + show the client's
// real SaaS view via the API.
const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const jwt = require(path.join(__dirname, '..', 'node_modules', 'jsonwebtoken'));
const p = new PrismaClient();
const env = {};
for (const l of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim();
}
const BIZ = 'cmwj9r56k0050vxcpr2l8wsne', TEN = 'cmwj9q81w004uvxcpjlwhyugh', USER = 'cmwj9q84v004wvxcpnjtf2yb1';
(async () => {
  const kw = await p.keyword.findFirst({ where: { businessId: BIZ, term: 'Dream Tails Pet Shop & Spa' } });
  if (kw) {
    const s = await p.rankingSnapshot.deleteMany({ where: { keywordId: kw.id } });
    await p.keyword.delete({ where: { id: kw.id } });
    console.log(`removed own-name keyword (+${s.count} snapshots)`);
  }
  await p.$disconnect();

  const token = jwt.sign({ sub: USER, role: 'TENANT_ADMIN', tenantId: TEN }, env.AUTH_SECRET, { expiresIn: '1h' });
  const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };

  // 1) Full autonomous cycle (real browser rank checks + profile + health)
  let r = await fetch(`http://localhost:3001/autopilot/gbp-cycle/${BIZ}`, { method: 'POST', headers: H, body: '{}' });
  let j = await r.json();
  if (r.status >= 400) { console.log('cycle ERR', r.status, JSON.stringify(j).slice(0, 200)); process.exit(1); }
  console.log('CYCLE:', j.location.source, j.location.city, `| keywords ${j.keywords.observed}O/${j.keywords.notFound}NF/${j.keywords.errors}E`,
    '| profile', j.profile.status, '| health', j.health.status, '| open recs', j.openRecommendations);

  // 2) Client's SaaS view (what the dashboard/admin will show for this client)
  r = await fetch(`http://localhost:3001/autopilot/gbp-status?businessId=${BIZ}`, { headers: H });
  j = await r.json();
  if (r.status >= 400) { console.log('status ERR', r.status, JSON.stringify(j).slice(0, 200)); process.exit(1); }
  const c = j.businesses[0];
  console.log('\nCLIENT SaaS VIEW:', c.name, '(' + c.city + ')');
  console.log('  lastCycle:', c.lastCycle && c.lastCycle.status, c.lastCycle && c.lastCycle.at);
  for (const rk of c.ranks) console.log(`  rank "${rk.term}": ${rk.status}${rk.position ? ' #' + rk.position : ''} @ ${new Date(rk.at).toLocaleString('en-IN')}`);
  console.log('  profile:', c.profile, '| health:', c.health, '| openRecs:', c.openRecommendations, '| leads:', c.leads);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
