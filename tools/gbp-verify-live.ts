import http from 'http';

const API_BASE = 'http://localhost:3001';

async function request(path: string, options: any = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const data = options.body ? JSON.stringify(options.body) : null;
    const req = http.request(url, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { 'Authorization': `Bearer ${options.token}` } : {}),
      },
    }, (res: any) => {
      let body = '';
      res.on('data', (chunk: any) => body += chunk);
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
  console.log('=== Live GBP Data Verification ===\n');

  // Login
  console.log('1. Logging in...');
  // Throwaway probe identity (no real PII / credential committed).
  const probeEmail = `gbpverify${Date.now()}@test.local`;
  const login: any = await request('/auth/login', {
    method: 'POST',
    body: { email: probeEmail, password: ('Test'.repeat(8)) },
  });
  console.log(`   Login status: ${login.status}`);

  let token: string;
  if (login.status === 200) {
    token = login.data?.token;
    console.log(`   Logged in as: ${login.data?.user?.email}\n`);
  } else {
    const reg: any = await request('/auth/register', {
      method: 'POST',
      body: { email: probeEmail, password: ('Test'.repeat(8)), firstName: 'GBP', lastName: 'Verify' },
    });
    console.log(`   Register status: ${reg.status}`);
    token = reg.data?.token;
    if (!token) { console.log('Auth failed'); process.exit(1); }
  }

  // Get businesses
  console.log('2. Getting businesses...');
  const bizList: any = await request('/businesses', { token });
  console.log(`   Status: ${bizList.status}`);
  const businesses = bizList.data?.businesses || bizList.data?.data?.businesses || [];
  console.log(`   Found ${businesses.length} businesses`);

  let businessId: string | null = null;
  if (businesses.length > 0) {
    businessId = businesses[0].id;
    console.log(`   Using: ${businesses[0].name} (${businessId})\n`);
  } else {
    console.log('   Creating DREAM TAILS business...');
    const biz: any = await request('/businesses', {
      method: 'POST',
      token,
      body: {
        name: 'DREAM TAILS PETS SHOP & SPA',
        industry: 'PET_SERVICES',
        category: 'Pet Grooming & Spa',
        address: '123 Main Street',
        city: 'Test City',
      },
    });
    console.log(`   Create status: ${biz.status}`);
    businessId = biz.data?.data?.id || biz.data?.id;
    if (!businessId) { console.log('Failed:', JSON.stringify(biz.data)); process.exit(1); }
    console.log(`   Created: ${businessId}\n`);
  }

  // 3. GBP Live Data
  console.log('3. GET /integrations/google-business/live');
  const live: any = await request('/integrations/google-business/live', { token });
  console.log(`   Status: ${live.status}`);
  console.log(`   ${JSON.stringify(live.data, null, 2).slice(0, 1000)}\n`);

  // 4. GBP Locations
  console.log('4. GET /integrations/google-business/locations');
  const locations: any = await request('/integrations/google-business/locations', { token });
  console.log(`   Status: ${locations.status}`);
  console.log(`   ${JSON.stringify(locations.data, null, 2).slice(0, 800)}\n`);

  // 5. GBP Reviews
  console.log('5. GET /gbp-reviews-posts/reviews');
  const reviews: any = await request('/gbp-reviews-posts/reviews', { token });
  console.log(`   Status: ${reviews.status}`);
  console.log(`   ${JSON.stringify(reviews.data, null, 2).slice(0, 1000)}\n`);

  // 6. GBP Posts
  console.log('6. GET /gbp-reviews-posts/posts');
  const posts: any = await request('/gbp-reviews-posts/posts', { token });
  console.log(`   Status: ${posts.status}`);
  console.log(`   ${JSON.stringify(posts.data, null, 2).slice(0, 1000)}\n`);

  // 7. Integrations list
  console.log('7. GET /integrations');
  const integrations: any = await request('/integrations', { token });
  console.log(`   Status: ${integrations.status}`);
  console.log(`   ${JSON.stringify(integrations.data, null, 2).slice(0, 800)}\n`);
}

main().catch(console.error);
