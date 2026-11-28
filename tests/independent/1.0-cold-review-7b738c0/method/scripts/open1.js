const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo', permissions: ['microphone'] });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
  page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 300)));
  page.on('requestfailed', r => console.log('REQFAILED', r.url().slice(0, 120)));
  await page.goto('http://127.0.0.1:8772/index.html');
  await page.waitForTimeout(2500);
  console.log(await page.evaluate(() => document.body.innerText.slice(0, 2500)));
  console.log(await page.evaluate(() => document.querySelector('#accountEntry')?.innerHTML.slice(0, 4000)));
  await page.screenshot({ path: 'shot_entry.png' });
  await browser.close();
})();
