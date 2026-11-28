const L = require('./lib.js');
(async () => {
  const { browser, page } = await L.start();
  await page.goto('http://127.0.0.1:8772/index.html');
  await page.waitForSelector('#newAccount');
  await page.click('#newAccount');
  await page.waitForTimeout(800);
  await L.dump(page, '#accountEntry');
  await L.forms(page, '#accountEntry');
  await page.screenshot({ path: 'shot_new.png' });
  await browser.close();
})();
