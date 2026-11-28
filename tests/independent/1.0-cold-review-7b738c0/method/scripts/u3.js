const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  page.on('console', m => { const t = m.text(); if (/unhandled|Uncaught|TypeError|Error:/i.test(t) && !/Failed to load/.test(t)) console.log('LOG', t.slice(0, 300)); });
  // enter as Maryam if asked
  if (await page.$('[data-who]')) { for (const w of await page.$$('[data-who]')) if ((await w.innerText()).includes('مريم')) { await w.click(); break; } await page.waitForTimeout(500); await page.click('[data-picture="bee"]'); await page.waitForTimeout(2000); }
  console.log(await page.evaluate(() => student().name));
  await page.click('#sessionNext'); await page.waitForTimeout(1500);
  console.log('---- step 1'); await L.dump(page, 'main', 1500); await L.forms(page, 'main');
  await page.screenshot({ path: 'ui_lesson_step1.png', fullPage: true });
  await page.click('#startTalqin'); await page.waitForTimeout(6000);
  console.log('---- talqin after 6s:', await page.evaluate(() => [document.querySelector('#talqinPhase')?.innerText, document.querySelector('#audioStatus')?.innerText, document.querySelector('#toast')?.innerText]));
  await page.screenshot({ path: 'ui_lesson_talqin.png', fullPage: true });
  await page.click('[data-journey="2"]'); await page.waitForTimeout(1200);
  console.log('---- step 2'); await L.dump(page, 'main', 1200); await L.forms(page, 'main');
  await page.screenshot({ path: 'ui_lesson_step2.png', fullPage: true });
  await page.click('#childPractice'); await page.waitForTimeout(1500);
  console.log('---- step 3'); await L.dump(page, 'main', 1200);
  await page.screenshot({ path: 'ui_lesson_step3.png', fullPage: true });
  await page.click('#record'); await page.waitForTimeout(4000);
  console.log('rec status', await page.evaluate(() => document.querySelector('#recordStatus')?.innerText));
  await page.click('#stopLocalRecording'); await page.waitForTimeout(2500);
  console.log('---- step 4'); await L.dump(page, 'main', 1500); await L.forms(page, 'main');
  await page.screenshot({ path: 'ui_lesson_step4.png', fullPage: true });
  await page.click('#approveDraft'); await page.waitForTimeout(2500);
  console.log('---- after approve'); await L.dump(page, 'main', 1500); await L.forms(page, 'main');
  await page.screenshot({ path: 'ui_lesson_done.png', fullPage: true });
  await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1500);
  console.log('---- home after lesson'); await L.dump(page, 'main', 1800); await L.forms(page, 'main');
  await page.screenshot({ path: 'ui_home_after_lesson.png', fullPage: true });
  console.log(await page.evaluate(() => JSON.stringify(sessionSteps())));
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
