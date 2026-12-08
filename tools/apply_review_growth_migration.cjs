// Applies the review-growth-engine migration to the dev DB and records it in
// _prisma_migrations (same manual-apply + record pattern as the FK-cascade
// and citations migrations). Idempotent: recorded → no-op.
const fs = require('fs');
const path = require('path');
const { Client } = require(path.join(__dirname, '..', 'node_modules', 'pg'));

const root = path.join(__dirname, '..');
const url = fs.readFileSync(path.join(root, '.env'), 'utf8').match(/^DATABASE_URL=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const sqlFile = path.join(root, 'packages/database/prisma/migrations/20261202000000_add_review_growth_engine/migration.sql');
const sql = fs.readFileSync(sqlFile, 'utf8');
const MIGRATION_NAME = '20261202000000_add_review_growth_engine';

(async () => {
  const c = new Client({ connectionString: url });
  await c.connect();
  await c.query('BEGIN');
  try {
    const exists = await c.query(`SELECT 1 FROM _prisma_migrations WHERE migration_name = $1`, [MIGRATION_NAME]);
    if (exists.rowCount > 0) {
      await c.query('COMMIT');
      console.log('already recorded — no-op');
      await c.end();
      return;
    }
    // Statements are newline-separated DDL (CREATE / CREATE INDEX / ALTER).
    const stmts = sql
      .replace(/--[^\n]*/g, '') // strip comments
      .split(/;\s*(?:\n|$)/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const s of stmts) await c.query(s);
    await c.query(
      `INSERT INTO _prisma_migrations
         (id, checksum, migration_name, finished_at, logs, started_at, applied_steps_count)
       VALUES (gen_random_uuid(), $1, $2, now(), '', now(), 0)`,
      ['manual-applied-via-migrate-diff', MIGRATION_NAME],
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
