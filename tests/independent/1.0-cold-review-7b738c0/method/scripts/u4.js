const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  if (await page.$('[data-who]')) { for (const w of await page.$$('[data-who]')) if ((await w.innerText()).includes('مريم')) { await w.click(); break; } await page.waitForTimeout(500); await page.click('[data-picture="bee"]'); await page.waitForTimeout(2000); }
  console.log('---- home after lesson'); await L.dump(page, 'main', 1800); await L.forms(page, 'main');
  await page.screenshot({ path: 'ui_home_after_lesson.png', fullPage: true });
  console.log(await page.evaluate(() => JSON.stringify(sessionSteps())));
  console.log(await page.evaluate(() => JSON.stringify(state.events.map(e => [e.type, e.payload.surah, e.payload.source || e.payload.purpose || '', e.payload.study?.quota, e.payload.audio?.length || (typeof e.payload.audio)]))));
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
