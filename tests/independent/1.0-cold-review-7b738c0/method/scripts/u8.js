const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  const enter = async () => { if (await page.$('[data-who]')) { for (const w of await page.$$('[data-who]')) if ((await w.innerText()).includes('مريم')) { await w.click(); break; } await page.waitForTimeout(500); await page.click('[data-picture="bee"]'); await page.waitForTimeout(2000); } };
  await enter();
  const rec = async () => { await page.click('#record'); await page.waitForTimeout(3000); await page.click('#stopLocalRecording'); await page.waitForTimeout(1800); await page.click('#approveDraft'); await page.waitForTimeout(2200); };
  for (let i = 0; i < 2; i++) {
    console.log('session:', await page.evaluate(() => document.querySelector('#sessionCard')?.innerText.replace(/\n/g, ' | ')));
    await page.click('#sessionNext'); await page.waitForTimeout(1200);
    if (await page.$('#record')) { await rec(); } else { await page.click('[data-journey="2"]'); await page.waitForTimeout(800); await page.click('#childPractice'); await page.waitForTimeout(1200); await rec(); }
    await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1500);
  }
  console.log('session:', await page.evaluate(() => document.querySelector('#sessionCard')?.innerText.replace(/\n/g, ' | ')));
  console.log('task card:', await page.evaluate(() => document.querySelector('.child-task')?.innerText.replace(/\n/g, ' | ').slice(0, 500)));
  await page.screenshot({ path: 'ui_home_gate.png', fullPage: true });
  console.log(await page.evaluate(() => JSON.stringify(state.events.filter(e => e.type === 'submission').map(e => [e.payload.surah, e.payload.purpose || 'lesson', e.payload.fromAyah, e.payload.toAyah]))));
  console.log('task', await page.evaluate(() => JSON.stringify({ t: currentTask()?.payload?.surah, gate: currentTask()?.gate, waiting: currentTask()?.waiting })));
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
