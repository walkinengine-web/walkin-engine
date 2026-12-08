// Read-only FK constraint probe for the tenant-erasure fix.
// Lists the exact FK constraint names + actions on the relations that block
// `DELETE /tenants/me`, so the migration's ALTER ... DROP + ADD is precise.
const fs = require('fs');
const path = require('path');
process.env.DATABASE_URL = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));
const p = new PrismaClient();
(async () => {
  const tables = ['agent_executions', 'task', 'action_approvals', 'action_logs', 'agents'];
  for (const t of tables) {
    const rows = await p.$queryRawUnsafe(
      `SELECT c.conname, f.relname AS ref_table, pg_get_constraintdef(c.oid) AS def
       FROM pg_constraint c
       JOIN pg_class tl ON tl.oid = c.conrelid
       JOIN pg_class f ON f.oid = c.confrelid
       WHERE tl.relname = $1 AND c.contype = 'f'
       ORDER BY c.conname`,
      t,
    );
    console.log('==', t);
    for (const r of rows) console.log('   ', r.conname, '->', r.ref_table, '|', r.def);
  }
  await p.$disconnect();
})().catch((e) => { console.error('DB ERR:', e.message.slice(0, 300)); process.exit(1); });
