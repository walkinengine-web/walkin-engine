// Discovery: locate a GBP on Google Maps and report city + real coordinates.
const { chromium } = require(require('path').join(__dirname, '..', 'node_modules', 'playwright-core'));
const fs = require('fs');

const BROWSER =
  (fs.readFileSync('.env', 'utf8').match(/^LOCAL_RANK_BROWSER_EXECUTABLE=(.*)$/m)?.[1] || '').replace(/^"|"$/g, '').trim() ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';
const query = process.argv[2] || 'Dream Tails Pet Shop & Spa';

(async () => {
  const browser = await chromium.launch({ executablePath: BROWSER, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const ctx = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    locale: 'en-IN',
    viewport: { width: 1366, height: 900 },
  });
  const page = await ctx.newPage();
  await page.goto('https://www.google.com/maps/search/' + encodeURIComponent(query), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('a[href*="/maps/place/"]', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(4000);

  const raw = await page.evaluate(() => {
    const anchors = Array.from(document.querySelectorAll('a[href*="/maps/place/"]'));
    const seen = new Set();
    const out = [];
    for (const a of anchors) {
      const art = a.closest('[role="article"]') || a;
      const name = (a.getAttribute('aria-label') || '').trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const after = (art.textContent || '').replace(name, '');
      out.push({ name, snippet: after.trim().slice(0, 200), href: a.getAttribute('href') });
    }
    return out.slice(0, 5);
  });

  console.log(`Maps results for "${query}": ${raw.length}`);
  raw.forEach((r, i) => console.log(`\n# ${i + 1}  ${r.name}\n   ${r.snippet}\n   href=${r.href.slice(0, 160)}`));

  // Open the top match's place page to read city + latlng (the real data source).
  if (raw[0]) {
    const p2 = await ctx.newPage();
    await p2.goto(raw[0].href, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await p2.waitForTimeout(6000);
    const detail = await p2.evaluate(() => {
      const body = document.body.innerText || '';
      const latlng = body.match(/(\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
      // address line: "FIRST FLOOR, Sai Marcket, ... , <city>, <state> <pin>"
      return { text: body.slice(0, 600) };
    });
    console.log('\n=== place page top text ===\n' + detail.text);
    await browser.close();
  }
})().catch((e) => { console.error('ERR', e.message?.slice(0, 300)); process.exit(1); });
