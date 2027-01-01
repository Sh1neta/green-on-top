// Browser check: on every screen size the crossing and all signal buttons fit on screen during play.
// Needs Playwright, which is not a dependency: PLAYWRIGHT=<path to playwright module> node tests/layout-check.js
const path = require('path');
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const url = 'file:///' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/');
const sizes = [
  ['iPhone SE', devices['iPhone SE']],
  ['Pixel 7', devices['Pixel 7']],
  ['Pixel 7 landscape', devices['Pixel 7 landscape']],
  ['desktop 1280x800', { viewport: { width: 1280, height: 800 } }],
];

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  for (const [name, dev] of sizes) {
    const ctx = await browser.newContext(dev);
    await ctx.addInitScript(() => localStorage.setItem('green-on-top.v1', JSON.stringify({ unlocked: 5, best: {}, daily: {} })));
    const page = await ctx.newPage();
    await page.goto(url);
    await page.locator('.levels button').nth(4).click(); // Rush Hour: four signal buttons
    await page.locator('#overlay button.primary').click();
    const n = await page.locator('#signals button').count();
    for (let i = 0; i < n; i++) await page.locator('#signals button').nth(i).click();
    const m = await page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect();
      const canvas = box(document.querySelector('canvas'));
      const buttons = [...document.querySelectorAll('#signals button')].map(box);
      return { vw: innerWidth, vh: innerHeight, docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth,
        canvas: { top: Math.round(canvas.top), bottom: Math.round(canvas.bottom), size: Math.round(canvas.width) },
        lowestButton: Math.round(Math.max(...buttons.map((b) => b.bottom))) };
    });
    const ok = m.canvas.top >= 0 && m.canvas.bottom <= m.vh && m.lowestButton <= m.vh && m.docH <= m.vh && m.docW <= m.vw;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(m)}`);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, name.replace(/\W+/g, '-') + '.png') });
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
