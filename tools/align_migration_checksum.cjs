// Aligns the cascade-FK migration's record to the project's manual-apply
// convention (checksum "manual-applied-via-migrate-diff", matching the two
// prior hand-applied migrations). Idempotent.
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
(async () => {
  const p = new PrismaClient();
  const r = await p.$queryRawUnsafe(
    `UPDATE _prisma_migrations SET checksum = 'manual-applied-via-migrate-diff'
     WHERE migration_name = '20261201000000_cascade_agent_history_fks'
     RETURNING migration_name, checksum`,
  );
  console.log('aligned:', JSON.stringify(r[0]));
  await p.$disconnect();
})().catch((e) => { console.error('DB ERR:', e.message.slice(0, 200)); process.exit(1); });
