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
  console.log('=== GBP Reviews Sync Test ===\n');

  // 1. Register fresh user
  const ts = Date.now();
  const email = `sync-${ts}@test.com`;
  console.log(`1. Registering ${email}...`);
  const reg = await request('/auth/register', {
    method: 'POST',
    body: { email, password: ('Test'.repeat(8)), firstName: 'Test', lastName: 'User' },
  });
  const token = reg.data?.token;
  if (!token) { console.log('Failed:', JSON.stringify(reg.data)); process.exit(1); }
  console.log(`   ✓ Status: ${reg.status}\n`);

  // 2. Create business
  console.log('2. Creating DREAM TAILS PETS SHOP & SPA...');
  const biz = await request('/businesses', {
    method: 'POST',
    token,
    body: { name: 'DREAM TAILS PETS SHOP & SPA', industry: 'PET_SERVICES', category: 'Pet Grooming', address: 'Test' },
  });
  const businessId = biz.data?.data?.id;
  if (!businessId) { console.log('Failed:', JSON.stringify(biz.data)); process.exit(1); }
  console.log(`   ✓ Business ID: ${businessId}\n`);

  // 3. Initiate Google OAuth
  console.log('3. Starting Google OAuth...');
  const oauth = await request('/api/auth/google/connect', {
    method: 'POST',
    token,
    body: { businessId },
  });
  const authUrl = oauth.data?.url;
  console.log(`   Status: ${oauth.status}`);
  if (authUrl) {
    console.log(`   ✓ OAuth URL generated\n`);
  }

  // 4. Sync reviews from Google
  console.log('4. Syncing reviews from Google...');
  const sync = await request(`/gbp-reviews-posts/${businessId}/reviews/sync`, {
    method: 'POST',
    token,
  });
  console.log(`   Status: ${sync.status}`);
  console.log(`   Response: ${JSON.stringify(sync.data, null, 2).substring(0, 600)}\n`);

  // 5. Get reviews
  console.log('5. GET /reputation/reviews');
  const reviews = await request(`/reputation/reviews?businessId=${businessId}`, { token });
  console.log(`   Status: ${reviews.status}`);
  console.log(`   Count: ${Array.isArray(reviews.data) ? reviews.data.length : 0}`);
  if (Array.isArray(reviews.data) && reviews.data.length > 0) {
    console.log(`   Sample: ${JSON.stringify(reviews.data[0], null, 2).substring(0, 300)}\n`);
  } else {
    console.log(`   Data: ${JSON.stringify(reviews.data, null, 2).substring(0, 300)}\n`);
  }

  // 6. Get stats
  console.log('6. GET /reputation/stats/:businessId');
  const stats = await request(`/reputation/stats/${businessId}`, { token });
  console.log(`   Status: ${stats.status}`);
  console.log(`   Data: ${JSON.stringify(stats.data, null, 2).substring(0, 400)}\n`);
}

main().catch(console.error);
