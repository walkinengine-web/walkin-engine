// Applies the cascade-FK migration to the dev DB and records it in
// _prisma_migrations (the manual-apply + record pattern this project uses for
// hand-written migrations: forward-plan + citations did exactly this).
// Idempotent: if already recorded/applied it no-ops.
const fs = require('fs');
const path = require('path');
const { Client } = require(path.join(__dirname, '..', 'node_modules', 'pg'));

const root = path.join(__dirname, '..');
const envFile = path.join(root, '.env');
const url = fs.readFileSync(envFile, 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const sqlFile = path.join(root, 'packages/database/prisma/migrations/20261201000000_cascade_agent_history_fks/migration.sql');
const sql = fs.readFileSync(sqlFile, 'utf8');
const MIGRATION_NAME = '20261201000000_cascade_agent_history_fks';

(async () => {
  const c = new Client({ connectionString: url });
  await c.connect();
  await c.query('BEGIN');
  try {
    const exists = await c.query(
      `SELECT 1 FROM _prisma_migrations WHERE migration_name = $1`,
      [MIGRATION_NAME],
    );
    if (exists.rowCount > 0) {
      await c.query('COMMIT');
      console.log('already recorded — no-op');
      await c.end();
      return;
    }
    // Apply each DDL statement (they are semicolon-separated single statements).
    const stmts = sql.split(/\n(?=ALTER)/).map((s) => s.trim()).filter((s) => s.startsWith('ALTER'));
    for (const s of stmts) await c.query(s);
    // Record the migration the same way `prisma migrate` would.
    await c.query(
      `INSERT INTO _prisma_migrations
         (id, checksum, migration_name, finished_at, logs, started_at, applied_steps_count)
       VALUES (gen_random_uuid(), $1, $2, now(), '', now(), 0)`,
      ['0', MIGRATION_NAME],
    );
    await c.query('COMMIT');
    console.log(`applied + recorded ${MIGRATION_NAME} (${stmts.length} statements)`);
  } catch (e) {
    await c.query('ROLLBACK');
    console.error('APPLY FAILED (rolled back):', e.message);
    process.exit(1);
  }
  await c.end();
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
