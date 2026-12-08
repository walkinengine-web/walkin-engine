const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
(async () => {
  const groups = await p.user.groupBy({ by: ['role'], _count: true });
  console.log('user roles:', JSON.stringify(groups));
  const t = await p.tenant.findFirst({ where: { status: 'ACTIVE' }, select: { id: true, status: true } });
  console.log('sample ACTIVE tenant:', JSON.stringify(t));
  await p.$disconnect();
})().catch(e => { console.error('ERR', e.message.slice(0, 150)); process.exit(1); });
