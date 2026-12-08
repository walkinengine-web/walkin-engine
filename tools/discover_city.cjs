// Confirm the real city of the GBP's address ("Sai Market, Showroom 14")
// by searching that address on Google Maps and reading the top card.
const { chromium } = require(require('path').join(__dirname, '..', 'node_modules', 'playwright-core'));
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'] });
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', locale: 'en-IN', viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('https://www.google.com/maps/search/' + encodeURIComponent('Sai Market Showroom 14'), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('a[href*="/maps/place/"]', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(5000);
  const info = await page.evaluate(() => {
    const a = document.querySelector('a[href*="/maps/place/"]');
    const art = a ? (a.closest('[role="article"]') || a) : null;
    const lines = art ? Array.from(art.querySelectorAll('div')).map(d => d.textContent.trim()).filter(t => t && t.length > 2).slice(0, 20) : [];
    return { name: a && a.getAttribute('aria-label'), lines, url: location.href.slice(0,140) };
  });
  console.log('top card name:', info.name);
  info.lines.forEach(l => console.log('  |', l));
  console.log('URL:', info.url);
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0,200)); process.exit(1); });
