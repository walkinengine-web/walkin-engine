const { clientFromEnv } = require('./lib/pg-client');
(async () => {
  const c = clientFromEnv();
  await c.connect();
  const r = await c.query(
    `select "tenantId",
       ("credentials"->>'locationId') lid,
       ("credentials" ? 'refreshToken') hasRT,
       ("credentials"->>'expiresAt') expiresAt,
       (length("credentials"->>'accessToken') > 0) hasAT,
       ("lastSyncAt") lastSync
      from integrations
      where provider='GOOGLE_BUSINESS_PROFILE' and "status"='CONNECTED'
        and ("credentials" ? 'refreshToken')`
  );
  console.log('Tenant w/ refresh token:', JSON.stringify(r.rows, null, 2));
  await c.end();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
