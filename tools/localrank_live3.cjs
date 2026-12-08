// Verify the browser rank snapshots actually persisted to Postgres.
const { pg, resolveDatabaseUrl } = require('./lib/pg-client');

async function main() {
  const client = new pg.Client(resolveDatabaseUrl());
  await client.connect();
  const businessId = 'cmwj3dfrr000bfduauq62m7f2';
  const res = await client.query(
    `SELECT k."term", s."status", s."position", s."checkDepth", s."provider", s."checkedAt"
     FROM "ranking_snapshots" s JOIN "keywords" k ON s."keywordId" = k.id
     WHERE k."businessId" = $1 ORDER BY s."checkedAt" DESC LIMIT 15`,
    [businessId],
  );
  console.log('PERSISTED SNAPSHOTS (newest first):');
  res.rows.forEach(s => console.log(`  ${s.term} | ${s.status} | pos=${s.position} | depth=${s.checkDepth} | ${s.provider} | ${new Date(s.checkedAt).toISOString()}`));
  if (!res.rows.length) console.log('  (none yet)');
  await client.end();
}

main().catch(e => console.error('FATAL:', e.message));
