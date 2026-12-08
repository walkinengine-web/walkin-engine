// One-off cleanup of orphaned disposable journey tenants that accumulated
// before e2e-journey.mjs gained its stage-8 cleanup.
// Safety: mirrors tools/gbp_write_test.ts — a tenant is deleted ONLY when it
// has at least one user and every user email is on a synthetic domain
// (@walkin.test / @example.com / @test.io). Anything else is listed, not touched.
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));

const SYNTHETIC_DOMAINS = /@(walkin\.test|example\.com|test\.io)$/i;

(async () => {
  const p = new PrismaClient();
  const tenants = await p.tenant.findMany({ where: { slug: { startsWith: 'journey' } } });
  let deleted = 0;
  for (const t of tenants) {
    const users = await p.user.findMany({ where: { tenantId: t.id }, select: { email: true } });
    const emails = users.map((u) => u.email || '').filter(Boolean);
    const disposable = emails.length > 0 && emails.every((e) => SYNTHETIC_DOMAINS.test(e));
    if (!disposable) {
      console.log(`SKIPPED (not all-synthetic or no users): ${t.id} ${t.slug} emails=${JSON.stringify(emails)}`);
      continue;
    }
    await p.tenant.delete({ where: { id: t.id } });
    deleted++;
    console.log(`deleted ${t.id} ${t.slug} (${emails[0]})`);
  }
  const remaining = await p.tenant.count({ where: { slug: { startsWith: 'journey' } } });
  console.log(`\ndone: ${deleted} deleted, ${remaining} journey tenants remaining`);
  await p.$disconnect();
})().catch((e) => { console.error('FATAL', e?.message ?? e); process.exit(1); });
