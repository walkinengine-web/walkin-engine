const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
(async () => {
  const [bus, kws, snaps] = await Promise.all([
    p.business.findMany({ take: 5, select: { id: true, name: true, city: true, latitude: true, longitude: true, website: true } }),
    p.keyword.findMany({ take: 8, select: { id: true, businessId: true, term: true, latitude: true, longitude: true, isTracked: true } }),
    p.rankingSnapshot.count(),
  ]);
  console.log('BUSINESSES:');
  for (const b of bus) console.log(' ', b.id, '|', b.name, '|', b.city, '| lat', b.latitude, 'lng', b.longitude, '| web', b.website);
  console.log('KEYWORDS:', JSON.stringify(kws, null, 1));
  console.log('ranking snapshots total:', snaps);
  await p.$disconnect();
})().catch((e) => { console.error('DB ERR:', e.message.slice(0, 400)); process.exit(1); });
