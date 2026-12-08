// Data fix: remove the 2 wrong-city test keywords + the too-short "Dream Tails"
// search, keep the right local set: "pet shop in Zirakpur" + "Dream Tails Pet Shop & Spa".
const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
const BIZ = 'cmwj9r56k0050vxcpr2l8wsne', TEN = 'cmwj9q81w004uvxcpjlwhyugh';
(async () => {
  for (const term of ['pet shop in amritsar', 'pet shop sai market amritsar', 'Dream Tails']) {
    const kws = await p.keyword.findMany({ where: { businessId: BIZ, term } });
    for (const k of kws) {
      const s = await p.rankingSnapshot.deleteMany({ where: { keywordId: k.id } });
      await p.keyword.delete({ where: { id: k.id } });
      console.log(`removed "${term}" (+${s.count} snapshots)`);
    }
  }
  const mk = (term) => p.keyword.upsert({
    where: { tenantId_businessId_term: { tenantId: TEN, businessId: BIZ, term } },
    update: { latitude: 30.6608, longitude: 76.8621 },
    create: { tenantId: TEN, businessId: BIZ, term, intent: 'LOCAL', isTracked: true, latitude: 30.6608, longitude: 76.8621 },
  });
  await mk('pet shop in Zirakpur');
  await mk('Dream Tails Pet Shop & Spa');
  const left = await p.keyword.findMany({ where: { businessId: BIZ }, select: { term: true } });
  console.log('final keyword set:', left.map(k => k.term).join(' | '));
  await p.$disconnect();
})().catch((e) => { console.error('ERR', e.message.slice(0, 200)); process.exit(1); });
