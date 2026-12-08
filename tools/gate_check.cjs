const { clientFromEnv } = require('./lib/pg-client');
const c = clientFromEnv();
(async()=>{
  await c.connect();
  const gbpEnvOptIn = process.env.LOCAL_RANK_BROWSER_OPT_IN;
  console.log('env LOCAL_RANK_BROWSER_OPT_IN (in this shell):', JSON.stringify(gbpEnvOptIn));
  const snap = await c.query(`SELECT status, count(*) FROM "ranking_snapshots" WHERE "provider"='google_maps_browser' GROUP BY status`);
  console.log('google_maps_browser snapshots:', JSON.stringify(snap.rows));
  const kw = await c.query(`SELECT count(*) FROM "keyword" WHERE "isTracked"`);
  console.log('tracked keywords:', kw.rows[0].count);
  await c.end();
})().catch(e=>{console.error(e.message);process.exit(1)});
