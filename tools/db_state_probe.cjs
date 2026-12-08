// Read-only dev-DB state probe (reuses the db_probe.cjs env pattern).
// Confirms two things after a session:
//   1. how many orphaned disposable `journey*` tenants exist (E2E journey
//      tool leaves one per run until the cleanup stage lands);
//   2. whether any ranking_snapshots ever reached OBSERVED (i.e. whether the
//      DataForSEO 2xx success path was actually exercised before the 404
//      regression), and what the latest snapshot statuses are.
const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
(async () => {
  const journey = await p.tenant.findMany({ where: { slug: { startsWith: 'journey' } }, select: { id: true, slug: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
  console.log('journey tenants:', journey.length);
  for (const t of journey.slice(0, 6)) console.log(' ', t.id, t.slug, t.createdAt.toISOString());

  const byStatus = await p.rankingSnapshot.groupBy({ by: ['status', 'provider'], _count: { _all: true } });
  console.log('\nranking snapshots by status/provider:');
  for (const row of byStatus) console.log(' ', row.provider, row.status, row._count._all);

  const latest = await p.rankingSnapshot.findMany({ orderBy: { checkedAt: 'desc' }, take: 5, select: { provider: true, status: true, position: true, notFound: true, checkedAt: true } });
  console.log('\nlatest 5 snapshots:');
  for (const s of latest) console.log(' ', s.provider, s.status, 'pos=' + s.position, s.notFound ? '(notFound)' : '', s.checkedAt.toISOString());

  await p.$disconnect();
})().catch((e) => { console.error('DB ERR:', e.message.slice(0, 400)); process.exit(1); });
