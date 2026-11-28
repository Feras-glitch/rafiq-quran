const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  page.on('console', m => { if (/unhandled|Uncaught/i.test(m.text())) console.log('LOG', m.text().slice(0, 300)); });
  console.log('childView', await page.evaluate(() => [isChildView(), state.role, state.activeStudentId, whoPending]));
  await L.dump(page, 'main', 800);
  await page.screenshot({ path: 'ui_child_who.png', fullPage: true });
  // pick Maryam
  const who = await page.$$('[data-who]');
  console.log('who cards', who.length);
  for (const w of who) { if ((await w.innerText()).includes('مريم')) { await w.click(); break; } }
  await page.waitForTimeout(600);
  await L.dump(page, 'main', 600);
  await page.screenshot({ path: 'ui_child_picture.png', fullPage: true });
  await page.click('[data-picture="bee"]'); await page.waitForTimeout(400);
  await L.dump(page, 'main', 400);
  await page.click('#pictureYes'); await page.waitForTimeout(2500);
  await L.dump(page, 'main', 1500);
  await page.screenshot({ path: 'ui_child_home8.png', fullPage: true });
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
