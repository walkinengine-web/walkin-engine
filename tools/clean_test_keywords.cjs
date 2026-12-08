// Remove pipeline-test keyword pollution from Dream Tails: the "pet shop in delhi"
// row (position=1 was a Samaria match, not Dream Tails) plus snapshots tied to it.
const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
(async () => {
  const kws = await p.keyword.findMany({ where: { businessId: 'cmwj9r56k0050vxcpr2l8wsne', term: 'pet shop in delhi' } });
  for (const k of kws) {
    const snaps = await p.rankingSnapshot.deleteMany({ where: { keywordId: k.id } });
    await p.keyword.delete({ where: { id: k.id } });
    console.log(`deleted keyword "${k.term}" + ${snaps.count} snapshots`);
  }
  if (!kws.length) console.log('no "pet shop in delhi" keyword found — nothing to clean');
  const left = await p.keyword.findMany({ where: { businessId: 'cmwj9r56k0050vxcpr2l8wsne' }, select: { term: true, position: true } });
  console.log('remaining keywords:', JSON.stringify(left));
  await p.$disconnect();
})().catch((e) => { console.error('ERR', e.message.slice(0, 200)); process.exit(1); });
