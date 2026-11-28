const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(1);
  // young child
  if (await page.$('#notMe')) { await page.click('#notMe'); await page.waitForTimeout(600); }
  if (await page.$('[data-who]')) { for (const w of await page.$$('[data-who]')) if ((await w.innerText()).includes('زياد')) { await w.click(); break; } await page.waitForTimeout(500); await page.click('[data-picture="lion"]'); await page.waitForTimeout(600); if (await page.$('#pictureYes')) await page.click('#pictureYes'); await page.waitForTimeout(2200); }
  console.log('young:', await page.evaluate(() => document.querySelector('main')?.innerText.replace(/\n+/g, ' | ').slice(0, 300)));
  await page.screenshot({ path: 'ui_young_home.png' });
  await U.adult(page); await page.waitForTimeout(800);
  await page.selectOption('#activeStudent', { label: 'مريم' }).catch(() => {}); await page.waitForTimeout(1200);
  await page.evaluate(() => { location.hash = 'live'; }); await page.waitForTimeout(1500);
  console.log('live:', await page.evaluate(() => document.querySelector('main')?.innerText.replace(/\n+/g, ' | ').slice(0, 1500)));
  await page.evaluate(() => { location.hash = 'plan'; }); await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('main details').forEach(d => (d.open = true)));
  console.log('plan cycle panel:', await page.evaluate(() => [...document.querySelectorAll('main details')].find(d => d.innerText.includes('دورة السور'))?.innerText.replace(/\n+/g, ' | ').slice(0, 1800)));
  await page.selectOption('#activeStudent', { label: 'هدى' }).catch(() => {}); await page.waitForTimeout(1200);
  await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1200);
  console.log('Huda garden/plan known lines:', await page.evaluate(() => JSON.stringify({ known: cumulativePlan()?.knownLines, plans: RQRevision.plans(state, state.activeStudentId, mushaf).length, task: currentTask()?.payload?.surah, liveOpts: liveOptions().length, liveFirst: liveOptions().slice(0, 4).map(o => o.label) })));
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
