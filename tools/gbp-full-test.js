import http from 'http';

const API_BASE = 'http://localhost:3001';

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const data = options.body ? JSON.stringify(options.body) : null;
    const req = http.request(url, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { 'Authorization': `Bearer ${options.token}` } : {}),
      },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(body) }); }
        catch { resolve({ status: res.statusCode, data: body }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  console.log('=== GBP Full Integration Test ===\n');

  // 1. Register
  const ts = Date.now();
  const email = `gbp-${ts}@test.com`;
  console.log('1. Registering user...');
  const reg = await request('/auth/register', {
    method: 'POST',
    body: { email, password: ('Test'.repeat(8)), firstName: 'Test', lastName: 'User' },
  });
  const token = reg.data?.token;
  if (!token) { console.log('Failed:', JSON.stringify(reg.data)); process.exit(1); }
  console.log(`   ✓ Status: ${reg.status}\n`);

  // 2. Create business
  console.log('2. Creating business...');
  const biz = await request('/businesses', {
    method: 'POST',
    token,
    body: { name: 'DREAM TAILS PETS SHOP & SPA', industry: 'PET_SERVICES', category: 'Pet Grooming & Spa', address: 'Test' },
  });
  const businessId = biz.data?.data?.id;
  if (!businessId) { console.log('Failed:', JSON.stringify(biz.data)); process.exit(1); }
  console.log(`   ✓ Status: ${biz.status} | ID: ${businessId}\n`);

  // 3. Initiate OAuth
  console.log('3. Starting Google OAuth...');
  const oauth = await request('/api/auth/google/connect', {
    method: 'POST',
    token,
    body: { businessId },
  });
  const authUrl = oauth.data?.url;
  console.log(`   ✓ Status: ${oauth.status}`);
  if (authUrl) {
    console.log(`   ✓ Auth URL: ${authUrl.substring(0, 80)}...`);
  }

  // 4. Check integrations status
  console.log('\n4. GET /integrations/status');
  const status = await request('/integrations/status', { token });
  console.log(`   Status: ${status.status}`);
  console.log(`   Data: ${JSON.stringify(status.data, null, 2).substring(0, 400)}\n`);

  // 5. Check GBP live (before OAuth - should show NOT_ENABLED)
  console.log('5. GET /integrations/google-business/live (pre-OAuth)');
  const live = await request('/integrations/google-business/live', { token });
  console.log(`   Status: ${live.status}`);
  console.log(`   Data: ${JSON.stringify(live.data, null, 2).substring(0, 500)}\n`);

  // 6. List integrations
  console.log('6. GET /integrations');
  const integrations = await request('/integrations', { token });
  console.log(`   Status: ${integrations.status}`);
  console.log(`   Data: ${JSON.stringify(integrations.data, null, 2).substring(0, 400)}\n`);

  console.log('=== Test Complete ===');
  console.log('\nNOTE: OAuth URL generated above.');
  console.log('Complete OAuth in browser with your Google account (the one linked to the GCP project)');
  console.log('Then re-run this script to verify live data fetch.');
}

main().catch(console.error);
