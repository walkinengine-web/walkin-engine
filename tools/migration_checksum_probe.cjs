// Read-only: compare how the manually-recorded migrations' checksums look,
// so a new manual record matches the project's established convention.
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
(async () => {
  const p = new PrismaClient();
  const rows = await p.$queryRawUnsafe(
    `SELECT migration_name, checksum, finished_at IS NOT NULL AS done, applied_steps_count
     FROM _prisma_migrations ORDER BY migration_name`,
  );
  for (const r of rows) console.log(r.migration_name, '| checksum:', JSON.stringify(r.checksum), '| done:', r.done, '| steps:', r.applied_steps_count);
  await p.$disconnect();
})().catch((e) => { console.error('DB ERR:', e.message.slice(0, 200)); process.exit(1); });
