// SUPER_ADMIN: SaaS-level "kitne clients + kya kaam hua" view (all real data).
const fs = require('fs');
const path = require('path');
const jwt = require(path.join(__dirname, '..', 'node_modules', 'jsonwebtoken'));
process.env.DATABASE_URL = fs.readFileSync('.env', 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
(async () => {
  const admin = await p.user.findFirst({ where: { role: 'SUPER_ADMIN' }, select: { id: true, email: true } });
  await p.$disconnect();
  if (!admin) { console.log('No SUPER_ADMIN user exists — skipping'); return; }
  const env = {};
  for (const l of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim(); }
  const token = jwt.sign({ sub: admin.id, role: 'SUPER_ADMIN' }, env.AUTH_SECRET, { expiresIn: '1h' });
  const r = await fetch('http://localhost:3001/admin/clients', { headers: { Authorization: 'Bearer ' + token } });
  const j = await r.json();
  if (r.status >= 400) { console.log('API ERR', r.status, JSON.stringify(j).slice(0, 300)); process.exit(1); }
  const d = j.data ?? j;
  console.log('=== SaaS PLATFORM VIEW (real persisted data) ===');
  console.log(JSON.stringify(d.totals, null, 1));
  for (const c of d.clients) {
    if (!c.ranks.length && !c.profile && !c.health && !c.openRecommendations && !c.agentTasks.total && !c.leads.total) continue;
    console.log(`\nCLIENT: ${c.name} (${c.city ?? 'no city'})`);
    for (const rk of c.ranks.slice(0, 5)) console.log(`   rank: "${rk.term}" -> ${rk.status}${rk.position ? ' #' + rk.position : ''} (${new Date(rk.at).toLocaleString('en-IN')})`);
    if (c.profile) console.log(`   profile: ${c.profile.status} completion=${c.profile.completionScore}`);
    if (c.health) console.log(`   health: ${c.health.status} score=${c.health.overallScore}`);
    if (c.openRecommendations) console.log(`   open recommendations: ${c.openRecommendations}`);
    if (c.leads.total) console.log(`   leads: ${c.leads.total}`, JSON.stringify(c.leads.byStatus));
    if (c.agentTasks.total) console.log(`   agent tasks: ${c.agentTasks.total}`, JSON.stringify(c.agentTasks.byStatus));
  }
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
