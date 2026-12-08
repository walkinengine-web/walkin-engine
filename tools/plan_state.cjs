// Show which tenants have an active plan right now (what the autonomous cycle will run for).
const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
(async () => {
  const subs = await p.subscription.findMany({
    select: { tenantId: true, status: true, cancelAtPeriodEnd: true, currentPeriodEnd: true, trialEnd: true },
  });
  const tenants = await p.tenant.findMany({ where: { status: { in: ['ACTIVE', 'TRIAL'] } }, select: { id: true, status: true } });
  const now = new Date();
  const active = [];
  for (const t of tenants) {
    const sub = subs.find((s) => s.tenantId === t.id);
    let ok = false;
    if (!sub) ok = t.status === 'ACTIVE' || t.status === 'TRIAL';
    else if (sub.status === 'CANCELLED') ok = false;
    else {
      const end = sub.currentPeriodEnd ?? sub.trialEnd;
      ok = sub.status === 'ACTIVE' || sub.status === 'TRIALING' ? (end ? end >= now : true) : false;
    }
    if (ok) active.push({ tenantId: t.id, tenantStatus: t.status, subStatus: sub?.status, end: sub?.currentPeriodEnd ?? sub?.trialEnd });
  }
  console.log('ACTIVE-PLAN tenants now:', active.length, '/', tenants.length);
  active.slice(0, 10).forEach((a) => console.log(' ', a.tenantId, a.tenantStatus, a.subStatus ?? 'no-sub', a.end ? '(until ' + a.end.toISOString() + ')' : '(no end)'));
  await p.$disconnect();
})().catch((e) => { console.error('ERR', e.message.slice(0, 200)); process.exit(1); });
