const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  if (await page.$('[data-who]')) { for (const w of await page.$$('[data-who]')) if ((await w.innerText()).includes('مريم')) { await w.click(); break; } await page.waitForTimeout(500); await page.click('[data-picture="bee"]'); await page.waitForTimeout(2000); }
  // recite An-Nas whole (child alone)
  await page.click('[data-recite-surah="114"]'); await page.waitForTimeout(1500);
  console.log('---- recital page'); await L.dump(page, 'main', 900);
  await page.screenshot({ path: 'ui_recital_step.png', fullPage: true });
  await page.click('#record'); await page.waitForTimeout(3500); await page.click('#stopLocalRecording'); await page.waitForTimeout(2000);
  await page.click('#approveDraft'); await page.waitForTimeout(2500);
  await L.dump(page, 'main', 900);
  await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1500);
  console.log('---- child home after recital'); await L.dump(page, '#sessionCard', 600); await L.dump(page, '.child-task', 600);
  // adults
  await U.adult(page); await page.waitForTimeout(1000);
  await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1500);
  // select Maryam in adult header
  await page.selectOption('#activeStudent', { label: 'مريم' }).catch(() => {}); await page.waitForTimeout(1500);
  console.log('---- adult home'); await L.dump(page, '#waiting', 2500); await L.forms(page, '#waiting');
  await page.screenshot({ path: 'ui_adult_waiting.png', fullPage: true });
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
