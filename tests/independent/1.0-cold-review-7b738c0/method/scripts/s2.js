const L = require('./lib.js');
(async () => {
  const { browser, page } = await L.start('prof1');
  await page.goto('http://127.0.0.1:8772/index.html');
  await page.waitForTimeout(2500);
  await L.dump(page, 'body', 600);
  if (await page.$('.account-card:not(.account-new)')) { await page.click('.account-card:not(.account-new)'); await page.waitForTimeout(500); }
  if (await page.$('input[name=password]')) {
    await page.fill('input[name=password]', 'review-pass-2026');
    if (await page.$('input[name=remember]')) await page.check('input[name=remember]');
    await page.click('#accountEntry button[type=submit]');
  }
  await page.waitForTimeout(5000);
  await L.dump(page, 'body', 3500);
  await L.forms(page, 'body');
  await page.screenshot({ path: 'shot_s2.png', fullPage: true });
  await browser.close();
})();
