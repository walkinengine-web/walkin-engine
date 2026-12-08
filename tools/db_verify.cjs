const { clientFromEnv } = require('./lib/pg-client');
(async () => {
  const c = clientFromEnv();
  await c.connect();

  const tables = await c.query(`select table_name from information_schema.tables where table_schema='public' order by table_name`);
  const tnames = tables.rows.map(r => r.table_name);
  const wanted = ['health_scores','recommendations','geo_grid_points','sync_jobs'];
  console.log('TABLES EXIST:', wanted.map(w => `${w}=${tnames.includes(w)}`).join(' '));

  const kw = await c.query('select count(*) n, count("position") withpos from keywords where "isTracked"');
  console.log('KEYWORDS(tracked)', kw.rows);

  const snap = await c.query('select "status", count(*) n from ranking_snapshots group by "status" order by n desc');
  console.log('SNAPSHOTS', snap.rows);

  const wa = await c.query('select "status", count(*) n from website_audits group by "status"');
  console.log('WEBSITE_AUDITS', wa.rows);

  const pa = await c.query('select count(*) n from profile_audits');
  console.log('PROFILE_AUDITS', pa.rows);

  const gbp = await c.query(
    `select "tenantId", "businessId", ("credentials"->>'locationId') lid, ("credentials" ? 'refreshToken') hasRT,
       ("credentials" ? 'accessToken') hasAT
      from integrations
      where provider='GOOGLE_BUSINESS_PROFILE' and "status"='CONNECTED'`
  );
  console.log('GBP CONNECTED (no secrets printed):', gbp.rows);

  await c.end();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
