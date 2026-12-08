const { clientFromEnv } = require('./lib/pg-client');
const c = clientFromEnv();
(async()=>{
  await c.connect();
  const kw = await c.query(`SELECT count(*) FROM "keywords" WHERE "isTracked" = true`);
  console.log('tracked keywords:', kw.rows[0].count);
  const kwAll = await c.query(`SELECT "term", "isTracked" FROM "keywords" ORDER BY "createdAt" LIMIT 10`);
  console.log('sample keywords:', JSON.stringify(kwAll.rows));
  await c.end();
})().catch(e=>{console.error(e.message);process.exit(1)});
