// Probe: does the marketing home page overflow horizontally on a phone viewport?
// Usage: node tools/mobile_overflow_probe.mjs  (web dev server must be on :3000)
import { chromium } from 'playwright-core';

const VIEWPORTS = [
  { w: 360, h: 740, name: 'iPhone-ish 360px' },
  { w: 390, h: 844, name: 'iPhone 14 390px' },
  { w: 414, h: 896, name: 'iPhone Plus 414px' },
  { w: 768, h: 1024, name: 'tablet 768px' },
];

// Use the installed system browser (Edge) — no Playwright download needed.
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
let bad = 0;

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(800);

  const res = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const doc = document.documentElement;
    // Which elements are wider than the viewport AND actually stick out?
    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      const w = el.offsetWidth;
      // overflow to the right beyond the viewport edge
      if (r.right > vw + 1 && w > 0 && w <= vw * 4) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          cls: (el.className && String(el.className).slice(0, 60)) || '',
          right: Math.round(r.right),
          w: w,
        });
      }
    }
    return {
      viewportW: vw,
      scrollW: doc.scrollWidth,
      clientW: doc.clientWidth,
      overflows: doc.scrollWidth > doc.clientWidth + 1,
      scrollWMinusClient: doc.scrollWidth - doc.clientWidth,
      offenders: offenders.slice(0, 8),
    };
  });

  const ok = !res.overflows;
  if (!ok) bad++;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${vp.name.padEnd(16)} | scrollW=${res.scrollW} clientW=${res.clientW} ` +
      `(diff ${res.scrollWMinusClient}px)` +
      (res.offenders.length ? ` | offenders: ${JSON.stringify(res.offenders)}` : '')
  );
  await ctx.close();
}

await browser.close();
console.log(bad === 0 ? '\nALL VIEWPORTS CLEAN (no horizontal overflow)' : `\n${bad} viewport(s) overflow`);
process.exit(bad === 0 ? 0 : 1);
