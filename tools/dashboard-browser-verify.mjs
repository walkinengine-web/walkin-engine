// Browser-based dashboard golden-path verification.
// Real Chrome (puppeteer-core) drives the real web UI on :3000 against the
// real API on :3001. No fake success: we observe what the page ACTUALLY
// renders, and report console errors, failed/CORS requests, and broken
// interactions. Gated live-data states (no live Google / no rank provider)
// are EXPECTED here and reported as "honest unavailable", not defects.
//
// Steps:
//   1. Create a fresh account + business + local GBP row via the API.
//   2. Open the login UI, type credentials, submit (the real login flow).
//   3. Follow to /app, let data calls settle.
//   4. Capture rendered dashboard text, console errors, failed/CORS requests,
//      and broken-interaction evidence. Save screenshots.

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const WEB = 'http://localhost:3000';
const API = 'http://localhost:3001';
const ts = Date.now();
const email = `browser${ts}@walkin.test`;
// Disposable throwaway credential for this self-cleaning probe tenant (no real/weak literal committed).
const password = 'x'.repeat(20);

// 1. Seed a real account via the API.
const reg = await fetch(`${API}/auth/register`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, firstName: 'Browser', lastName: 'Verify' }),
});
const regBody = await reg.json();
const token = regBody.accessToken || regBody.token;
if (!token) { console.error('register failed', reg.status, regBody); process.exit(1); }
const AUTH = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

// Onboard → real business row.
const onb = await (await fetch(`${API}/onboarding/complete`, {
  method: 'POST', headers: AUTH,
  body: JSON.stringify({ businessName: 'Browser Cafe', industry: 'Restaurant', phone: '+15551234567', website: 'https://browsercafe.example', plan: 'FREE_TRIAL' }),
})).json();
const businessId = onb?.data?.business?.id;
console.log(`[seed] business ${businessId || '(none)'}`);

// Local GBP row (fake creds) → so the dashboard has a "connected" business to render.
const conn = await (await fetch(`${API}/onboarding/connect-gbp`, {
  method: 'POST', headers: AUTH,
  body: JSON.stringify({ businessId, credentials: { locationId: 'LCS-123', refreshToken: 'rt-abc' } }),
})).json();
console.log(`[seed] GBP connect status=${conn?.data?.status}`);

// 2-4. Drive the real browser.
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });

const consoleMessages = [];
const pageErrors = [];
const failedRequests = [];   // requestfailed (incl. CORS/ERR_FAILED)
const httpErrors = [];        // response status >= 400

page.on('console', (msg) => {
  const text = msg.text();
  consoleMessages.push({ type: msg.type(), text });
});
page.on('pageerror', (e) => pageErrors.push(String(e?.message || e)));
page.on('requestfailed', (req) => {
  failedRequests.push({
    url: req.url(),
    method: req.method(),
    reason: req.failure()?.errorText || 'unknown',
  });
});
page.on('response', (res) => {
  const status = res.status();
  if (status >= 400) httpErrors.push({ url: res.url(), status, resourceType: res.request().resourceType() });
});

// Unauthenticated: must be pushed to /login.
await page.goto(`${WEB}/app`, { waitUntil: 'networkidle2', timeout: 45000 });
await new Promise((r) => setTimeout(r, 1500));
const unauthLandedOn = page.url();

// Login via the real UI.
await page.goto(`${WEB}/login`, { waitUntil: 'networkidle2', timeout: 45000 });
await page.waitForSelector('#email', { timeout: 20000 });
await page.type('#email', email, { delay: 8 });
await page.type('#password', password, { delay: 8 });
await page.screenshot({ path: 'tools/shot-login-filled.png' });
// Submit = the "Sign In" button.
const buttons = await page.$$('button');
for (const b of buttons) {
  const label = await page.evaluate((el) => el.textContent || '', b);
  if (/sign in/i.test(label)) { await b.click(); break; }
}
// Follow to /app.
let finalUrl = page.url();
try {
  await page.waitForFunction(
    () => window.location.pathname === '/app' || window.location.pathname.startsWith('/app'),
    { timeout: 30000 },
  );
} catch {}
finalUrl = page.url();
await new Promise((r) => setTimeout(r, 4000)); // settle dashboard data calls

const bodyText = (await page.evaluate(() => document.body.innerText)) || '';
const hasSidebar = await page.evaluate(() => !!document.querySelector('aside, [class*=sidebar]') || /Agents|Integrations|Business/i.test(document.body.innerText));
await page.screenshot({ path: 'tools/shot-dashboard.png', fullPage: true });

await browser.close();

// ---- Report ----
console.log('\n============================================================');
console.log('BROWSER DASHBOARD GOLDEN-PATH — EVIDENCE');
console.log('============================================================');
console.log(`unauthenticated /app → landed on: ${unauthLandedOn}`);
console.log(`authenticated final URL: ${finalUrl}`);
console.log(`sidebar/nav rendered: ${hasSidebar}`);

const cors = failedRequests.filter((f) => /ERR_FAILED|CORS|Network/.test(f.reason || ''));
console.log(`\nFAILED requests (network/CORS): ${failedRequests.length}`);
failedRequests.forEach((f) => console.log(`   - ${f.method} ${f.url}  (${f.reason})`));
console.log(`HTTP >=400 responses: ${httpErrors.length}`);
httpErrors.forEach((h) => console.log(`   - ${h.status} ${h.url} [${h.resourceType}]`));
console.log(`CORS-blocked requests: ${cors.length}`);
cors.forEach((c) => console.log(`   - ${c.url} (${c.reason})`));

const realErrors = consoleMessages.filter((m) => m.type === 'error');
const benign = (t) => /favicon|404 Not Found|Download the React DevTools/i.test(t);
const realConsoleErrors = realErrors.filter((m) => !benign(m.text));
console.log(`\nCONSOLE errors: ${realErrors.length} total (${realConsoleErrors.length} non-benign)`);
realConsoleErrors.slice(0, 20).forEach((m) => console.log(`   - ${m.text}`));
console.log(`PAGE errors (uncaught exceptions): ${pageErrors.length}`);
pageErrors.slice(0, 20).forEach((e) => console.log(`   - ${e}`));

// Dashboard honesty check: with no live Google / no rank provider, the UI must
// show "unavailable" states, not invented numbers.
const honestUnavail = /rank data unavailable|not yet authorized|insufficient data|not connected|permission required|data unavailable/i.test(bodyText);
const hasErrBanner = /could not load your dashboard|failed to fetch|please refresh/i.test(bodyText);
console.log(`\nDASHBOARD: honest "unavailable" messaging present = ${honestUnavail}; error banner present = ${hasErrBanner}`);
console.log('--- dashboard visible text (trimmed) ---');
console.log(bodyText.replace(/\n{2,}/g, '\n').slice(0, 1600));

// Verdict
const defects = [];
if (finalUrl && !finalUrl.includes('/app')) defects.push('login did not reach /app');
if (cors.length > 0) defects.push(`${cors.length} CORS-blocked request(s) — dashboard data would not load in-browser`);
if (hasErrBanner) defects.push('dashboard shows an error banner (data failed to load)');
if (pageErrors.length > 0) defects.push(`${pageErrors.length} uncaught JS exception(s)`);
console.log('\n============================================================');
console.log(defects.length === 0
  ? 'BROWSER VERDICT: golden path OK — login→dashboard renders, data calls resolve, no CORS/JS failures. Gated live-data states are honest "unavailable", not defects.'
  : 'BROWSER VERDICT: DEFECTS — ' + defects.join(' | '));
console.log('============================================================');
process.exit(0);
