// Controlled READ-ONLY GBP probe for the single real connection. Prints HTTP
// statuses / error codes only — never tokens, never write calls.
const fs = require('fs');
const root = 'E:/N GBP';
const env = {};
for (const l of fs.readFileSync(root + '/.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, '').trim(); }
process.env.DATABASE_URL = env.DATABASE_URL;
const { PrismaClient } = require(root + '/node_modules/@prisma/client');
const p = new PrismaClient();
const T = 'cmwji40qb000pt03um4yfrvr1';
(async () => {
  const oc = await p.oAuthCredential.findFirst({ where: { tenantId: T, provider: 'GOOGLE_BUSINESS_PROFILE' } });
  const integ = await p.integration.findFirst({ where: { tenantId: T, provider: 'GOOGLE_BUSINESS_PROFILE' } });
  const creds = integ.credentials || {};
  console.log('credential keys:', Object.keys(creds).join(','), '| accountId?', !!(creds.accountId || creds.account_name), '| locationId?', !!creds.locationId);
  const refresh = oc?.refreshToken || creds.refreshToken;
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refresh }).toString() });
  const rb = await r.json().catch(() => ({}));
  console.log('token refresh: HTTP', r.status, rb.error ? `error=${rb.error} (${rb.error_description || ''})` : `ok, expires_in=${rb.expires_in}, scope=${rb.scope}`);
  let token = rb.access_token;
  if (!token) {
    token = oc?.accessToken || creds.accessToken;
    console.log('falling back to stored access token (expiresAt', oc?.expiresAt, ')');
  }
  const get = async (label, url) => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const t = await res.text();
    let j; try { j = JSON.parse(t); } catch { j = null; }
    const err = j?.error ? `${j.error.status || ''} ${String(j.error.message || '').slice(0, 140)}` : '';
    console.log(`${label}: HTTP ${res.status} ${err}${!err && j ? ' keys=' + Object.keys(j).slice(0, 8).join(',') : ''}`);
    return j;
  };
  const loc = String(creds.locationId || '').replace(/^locations\//, '');
  try { await get('APP-CONFIGURED reviews host (mybusinessreviews v1)', `https://mybusinessreviews.googleapis.com/v1/locations/${loc}/reviews?pageSize=5`); } catch (e) { console.log('APP reviews host: NETWORK', e.cause?.code || e.message); }
  try { await get('APP-CONFIGURED content host (mybusinesscontent v1)', `https://mybusinesscontent.googleapis.com/v1/locations/${loc}/content`); } catch (e) { console.log('APP content host: NETWORK', e.cause?.code || e.message); }
  const acc0 = 'accounts/' + String(creds.accountId).replace('accounts/', '');
  const rv = await get('v4 reviews sample', `https://mybusiness.googleapis.com/v4/${acc0}/locations/${loc}/reviews?pageSize=1`);
  const r0 = (rv && rv.reviews && rv.reviews[0]) || {};
  console.log('v4 review fields:', Object.keys(r0).join(','), '| starRating:', typeof r0.starRating, r0.starRating, '| reviewer keys:', Object.keys(r0.reviewer || {}).join(','), '| reply keys:', Object.keys(r0.reviewReply || {}).join(','), '| totalReviewCount:', rv && rv.totalReviewCount, 'avg:', rv && rv.averageRating);
  await p.$disconnect(); return;
  await get('business info (v1 location read)', `https://mybusinessbusinessinformation.googleapis.com/v1/locations/${loc}?readMask=title,websiteUri,phoneNumbers,categories`);
  const acc = await get('accounts list (v1)', 'https://mybusinessaccountmanagement.googleapis.com/v1/accounts');
  const accountName = creds.accountId ? `accounts/${String(creds.accountId).replace(/^accounts\//, '')}` : acc?.accounts?.[0]?.name;
  if (accountName) {
    await get('reviews list (v4, read-only)', `https://mybusiness.googleapis.com/v4/${accountName}/locations/${loc}/reviews?pageSize=5`);
    await get('localPosts list (v4, read-only)', `https://mybusiness.googleapis.com/v4/${accountName}/locations/${loc}/localPosts?pageSize=5`);
  } else console.log('no account name resolvable — reviews/posts list skipped');
  await p.$disconnect();
})().catch((e) => { console.error('ERR', e.message.slice(0, 200)); process.exit(1); });
