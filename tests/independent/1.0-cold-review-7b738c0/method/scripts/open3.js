const L = require('./lib.js');
(async () => {
  const { browser, page } = await L.start();
  await page.goto('http://127.0.0.1:8772/index.html');
  await page.waitForSelector('#newAccount');
  await page.click('#newAccount');
  await page.waitForSelector('input[name=name]');
  await page.fill('input[name=name]', 'أسرة الاختبار');
  await page.fill('input[name=password]', 'review-pass-2026');
  await page.fill('input[name=confirm]', 'review-pass-2026');
  await page.check('input[name=understood]');
  await page.click('#accountEntry button[type=submit]');
  await page.waitForTimeout(6000);
  await L.dump(page, 'body', 3000);
  await L.forms(page, 'body');
  await page.screenshot({ path: 'shot_after_create.png', fullPage: true });
  await browser.close();
})();
