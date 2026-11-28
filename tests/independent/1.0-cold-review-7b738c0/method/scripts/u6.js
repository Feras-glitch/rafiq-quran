const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  await U.adult(page); await page.waitForTimeout(800);
  await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1200);
  await page.selectOption('#activeStudent', { label: 'مريم' }).catch(() => {}); await page.waitForTimeout(1500);
  const judgeAll = async () => {
    for (let round = 0; round < 4; round++) {
      const items = await page.$$('#waiting .waiting-item');
      if (!items.length) break;
      const it = items[0];
      const title = (await it.innerText()).split('\n')[0];
      await (await it.$('[data-play-private]')).click(); await page.waitForTimeout(1500);
      const whole = title.includes('السورة كاملة');
      await (await it.$('[data-judgement="by-heart"]')).click(); await page.waitForTimeout(2000);
      console.log('judged by-heart:', title, '| toast:', await page.evaluate(() => document.querySelector('#toast')?.innerText));
    }
  };
  await judgeAll();
  await page.waitForTimeout(500);
  console.log('---- after judging'); await L.dump(page, 'main', 1800);
  // go to follow log to set recitation = mistakes and marks on the whole-surah recital
  await page.evaluate(() => { location.hash = 'follow'; }); await page.waitForTimeout(1500);
  await L.dump(page, 'main', 3000); await L.forms(page, 'main');
  await page.screenshot({ path: 'ui_adult_follow.png', fullPage: true });
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
