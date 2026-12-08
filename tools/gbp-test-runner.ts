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
  console.log('=== Post-OAuth GBP Verification ===\n');

  // Step 1: Register
  const timestamp = Date.now();
  const email = `gbp-${timestamp}@test.com`;
  console.log(`1. Registering ${email}...`);
  const reg: any = await request('/auth/register', {
    method: 'POST',
    body: { email, password: ('Test'.repeat(8)), firstName: 'GBP', lastName: 'Test' },
  });
  console.log(`   Status: ${reg.status}`);
  const token = reg.data?.token;
  if (!token) { console.log('   Failed:', JSON.stringify(reg.data)); process.exit(1); }
  console.log(`   Registered! Token acquired\n`);

  // Step 2: Create business
  console.log('2. Creating business: DREAM TAILS PETS SHOP & SPA...');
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
  console.log(`   Status: ${biz.status}`);
  const bizData = biz.data?.data || biz.data;
  const businessId = bizData?.id;
  if (!businessId) {
    console.log('   Failed:', JSON.stringify(biz.data));
    process.exit(1);
  }
  console.log(`   Created! Business ID: ${businessId}\n`);

  // Step 3: Connect GBP via real OAuth
  console.log('3. Initiating Google OAuth...');
  const connect: any = await request('/api/auth/google/connect', {
    method: 'POST',
    token,
    body: { returnTo: '/integrations', businessId },
  });
  console.log(`   Status: ${connect.status}`);
  const connectData = connect.data?.data || connect.data;
  console.log(`   Response: ${JSON.stringify(connectData, null, 2).slice(0, 500)}\n`);

  const authUrl = connectData?.url || connect.data?.url;
  if (authUrl) {
    console.log('   =============================================');
    console.log(`   OAuth URL ready!`);
    console.log('   =============================================');
    console.log('');
    console.log('   INSTRUCTIONS:');
    console.log('   1. Tumhara browser mein ye URL open karo:');
    console.log(`      ${authUrl}`);
    console.log('');
    console.log('   2. apna Google account (jo GCP project se joda hai) se sign in karo');
    console.log('   3. "DREAM TAILS PETS SHOP & SPA" select karo');
    console.log('   4. Permissions approve karo');
    console.log('');
    console.log('   5. Redirect ho jayega → phir yahan wapas aake Enter press karo');
    console.log('      taaki verification start ho jaye');
  } else {
    console.log('   No authUrl returned. Response:', JSON.stringify(connect.data));
  }
}

main().catch(console.error);
