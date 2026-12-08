// Probe 2: does the business's own name OBSERVE (found), and is the
// NOT_FOUND snapshot persisted in Postgres?
const fs = require('fs');

function envValue(name) {
  const src = fs.readFileSync('./.env', 'utf8');
  const m = src.split(/\r?\n/).find(l => l.startsWith(`${name}=`));
  let v = m ? m.slice(name.length + 1).trim() : '';
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  return v;
}

async function main() {
  const jwt = require('E:/N GBP/node_modules/jsonwebtoken');
  const axios = require('E:/N GBP/node_modules/axios');
  const token = jwt.sign(
    { sub: 'live-probe', tenantId: 'cmwj3dfqu0005fduaic1tcekr', role: 'SUPER_ADMIN' },
    envValue('AUTH_SECRET'),
    { expiresIn: '10m' },
  );
  const H = { Authorization: `Bearer ${token}` };
  const base = 'http://localhost:3001';
  const businessId = 'cmwj3dfrr000bfduauq62m7f2';

  const r = await axios
    .post(`${base}/seo/local-rank/check/${businessId}`, { term: 'Dream Tails Pet Shop', depth: 10 }, { headers: H, timeout: 150000 })
    .catch(e => ({ error: e.message, status: e.response?.status, data: e.response?.data }));
  const d = r.data;
  console.log('NAME CHECK:', d?.status, 'position=', d?.position, 'matched=', d?.matchedName, 'depth=', d?.checkDepth);
  if (d?.error) console.log('NAME CHECK ERROR:', d.error);
  if (d?.results?.length) d.results.slice(0, 5).forEach(it => console.log(`  #${it.rank} ${it.name}`));

  const { pg, resolveDatabaseUrl } = require('./lib/pg-client');
  const client = new pg.Client(resolveDatabaseUrl());
  await client.connect();
  const res = await client.query(
    `SELECT k."term", s."status", s."position", s."checkDepth", s."checkedAt", s."provider"
     FROM "rankingSnapshots" s JOIN "keywords" k ON s."keywordId" = k.id
     WHERE k."businessId" = $1 ORDER BY s."checkedAt" DESC LIMIT 10`,
    [businessId],
  );
  console.log('PERSISTED SNAPSHOTS:');
  res.rows.forEach(s => console.log(`  ${s.term} | ${s.status} | pos=${s.position} | depth=${s.checkDepth} | ${s.provider} | ${new Date(s.checkedAt).toISOString()}`));
  await client.end();
}

main().catch(e => console.error('FATAL:', e.message));
