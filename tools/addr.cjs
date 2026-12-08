const { chromium } = require(require('path').join(__dirname, '..', 'node_modules', 'playwright-core'));
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'] });
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', locale: 'en-IN', viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('https://www.google.com/maps/search/' + encodeURIComponent('Dream Tails Pet Shop & Spa'), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('a[href*="/maps/place/"]', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const info = await page.evaluate(() => {
    // The left results panel article for the top match.
    const art = document.querySelector('[role="article"] a[href*="/maps/place/"]');
    const panel = document.querySelector('[role="main"]');
    const body = panel ? panel.innerText : document.body.innerText;
    // Address line usually contains a postal code + state; find it.
    const lines = body.split('\n').map(s=>s.trim()).filter(Boolean).slice(0, 40);
    return { cardUrl: art && art.getAttribute('href'), lines };
  });
  console.log('card URL:', info.cardUrl);
  console.log('--- panel lines ---');
  info.lines.forEach(l => console.log('  ', l));
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0,200)); process.exit(1); });
