// One-time data fix: save the real GBP location (from the live Google listing)
// into the business record so the autonomous cycle becomes location-aware.
const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
(async () => {
  const b = await p.business.update({
    where: { id: 'cmwj9r56k0050vxcpr2l8wsne' },
    data: {
      latitude: 30.6608,
      longitude: 76.8621,
      city: 'Zirakpur',
      state: 'Punjab',
      country: 'IN',
      gbpAccountName: 'Dream Tails Pet Shop & Spa',
    },
  });
  console.log('business updated:', b.city, b.latitude, b.longitude, '| gbpAccountName:', b.gbpAccountName);

  // Also point the seeded keyword seeds at the real city + coords.
  await p.keyword.updateMany({
    where: { businessId: b.id },
    data: { latitude: b.latitude, longitude: b.longitude },
  });
  const kws = await p.keyword.findMany({ where: { businessId: b.id }, select: { id: true, term: true, latitude: true } });
  console.log('keywords now centered at real location:', kws.map(k => `${k.term} @ ${k.latitude}`).join(' | '));
  await p.$disconnect();
})().catch((e) => { console.error('ERR', e.message.slice(0, 200)); process.exit(1); });
