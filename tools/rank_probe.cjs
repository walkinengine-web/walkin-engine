const { clientFromEnv } = require('./lib/pg-client');
const c = clientFromEnv();
(async()=>{
  await c.connect();
  const rows = await c.query(`
    SELECT k."term" AS term, s."status", s."position", s."provider", s."metadata", s."checkedAt"
    FROM "ranking_snapshots" s LEFT JOIN "keywords" k ON k.id = s."keywordId"
    WHERE s."provider"='google_maps_browser'
    ORDER BY s."checkedAt" DESC LIMIT 30`);
  console.log('total google_maps_browser snapshot rows:', rows.rows.length);
  for (const r of rows.rows) {
    let md = {};
    try { md = typeof r.metadata === 'string' ? JSON.parse(r.metadata) : (r.metadata||{}); } catch(e){}
    const results = md.results || [];
    const names = results.map(x => (x.name||x.title||'')).filter(Boolean);
    console.log('\n=== term:', JSON.stringify(r.term), '| status:', r.status, '| position:', r.position, '| results_len:', results.length, '| matchedName:', md.matchedName, '| searchQuery:', JSON.stringify(md.searchQuery));
    if (names.length) console.log('   first 12 names:', JSON.stringify(names.slice(0,12)));
  }
  const claimed = ['Zigly','Fuzytails','Anil','My Pets Mart','Heads Up','Ramal'];
  const all = await c.query(`SELECT "metadata" FROM "ranking_snapshots" WHERE "provider"='google_maps_browser'`);
  const blob = all.rows.map(r=>JSON.stringify(r.metadata||{})).join(' ');
  console.log('\n--- claimed competitor names present in DB metadata? ---');
  for (const n of claimed) console.log(' ', JSON.stringify(n), ':', blob.includes(n));
  await c.end();
})().catch(e=>{console.error('ERR', e.message);process.exit(1)});
