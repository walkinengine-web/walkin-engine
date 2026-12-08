const { clientFromEnv } = require('./lib/pg-client');

// Read Google credentials from .env (never printed).
const fs = require('fs');
const path = require('path');
const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2];
}

const READ_MASK = 'name,title,websiteUri,phoneNumbers,storefrontAddress,categories,regularHours,specialHours,serviceArea,latlng';

(async () => {
  const c = clientFromEnv();
  await c.connect();
  const row = (await c.query(
    `select "tenantId", credentials from integrations
     where provider='GOOGLE_BUSINESS_PROFILE' and "status"='CONNECTED' and ("credentials" ? 'refreshToken')
     limit 1`
  )).rows[0];
  const creds = row.credentials;
  const locationId = String(creds.locationId || '');

  // Refresh token.
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: creds.refreshToken,
  });
  let token;
  let refreshNote = '';
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
    });
    const d = await r.json();
    if (!r.ok || !d.access_token) {
      token = creds.accessToken || null;
      refreshNote = `refresh HTTP ${r.status}: ${d.error || 'no token'}`;
    } else {
      token = d.access_token;
      refreshNote = 'refreshed OK';
      await c.query(
        `update integrations set "credentials" = jsonb_set("credentials", '{accessToken}', $1, false)
         where "tenantId"=$2`,
        [JSON.stringify(token), row.tenantId]
      );
    }
  } catch (e) { refreshNote = `refresh threw: ${e.message}`; token = creds.accessToken || null; }
  console.log('REFRESH:', refreshNote);
  if (!token) { console.log('NO TOKEN available, aborting.'); await c.end(); return; }

  const url = `https://mybusinessbusinessinformation.googleapis.com/v1/locations/${locationId}?readMask=${encodeURIComponent(READ_MASK)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  console.log('GBP FETCH HTTP', res.status);
  if (res.ok) {
    const loc = await res.json();
    // Print ONLY the fields we care about — no tokens, no full raw dump of sensitive items.
    const safe = {
      name: loc.name,
      title: loc.title,
      websiteUri: loc.websiteUri,
      phoneNumbers: loc.phoneNumbers,
      categories: loc.categories,
      hasStorefrontAddress: !!loc.storefrontAddress,
      hasRegularHours: !!loc.regularHours,
      latlng: loc.latlng,
    };
    console.log('LIVE GBP LOCATION (real Google data):', JSON.stringify(safe, null, 2));
  } else {
    console.log('body:', (await res.text()).slice(0, 300));
  }
  await c.end();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
