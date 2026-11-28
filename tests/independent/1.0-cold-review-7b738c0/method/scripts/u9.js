const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  const enter = async () => { if (await page.$('[data-who]')) { for (const w of await page.$$('[data-who]')) if ((await w.innerText()).includes('مريم')) { await w.click(); break; } await page.waitForTimeout(500); await page.click('[data-picture="bee"]'); await page.waitForTimeout(2000); } };
  await enter();
  const rec = async () => { await page.click('#record'); await page.waitForTimeout(3000); await page.click('#stopLocalRecording'); await page.waitForTimeout(1800); await page.click('#approveDraft'); await page.waitForTimeout(2200); };
  for (let i = 0; i < 2; i++) {
    console.log('session:', await page.evaluate(() => document.querySelector('#sessionCard')?.innerText.replace(/\n/g, ' | ')));
    await page.click('#sessionNext'); await page.waitForTimeout(1200); await rec();
    await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1500);
  }
  console.log('session:', await page.evaluate(() => document.querySelector('#sessionCard')?.innerText.replace(/\n/g, ' | ')));
  console.log('task card:', await page.evaluate(() => document.querySelector('.child-task')?.innerText.replace(/\n/g, ' | ').slice(0, 400)));
  await page.screenshot({ path: 'ui_home_gate_pending.png', fullPage: true });
  // adult judges
  await U.adult(page); await page.waitForTimeout(800);
  await page.selectOption('#activeStudent', { label: 'مريم' }).catch(() => {}); await page.waitForTimeout(1200);
  await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1200);
  for (let round = 0; round < 6; round++) {
    const it = (await page.$$('#waiting .waiting-item'))[0]; if (!it) break;
    const title = (await it.innerText()).split('\n')[0];
    await (await it.$('[data-play-private]')).click(); await page.waitForTimeout(1200);
    await (await it.$('[data-judgement="by-heart"]')).click(); await page.waitForTimeout(1800);
    console.log('judged:', title);
  }
  await page.evaluate(() => { location.hash = 'follow'; }); await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('main details').forEach(d => (d.open = true))); await page.waitForTimeout(500);
  const subId = await page.evaluate(() => state.events.find(e => e.type === 'submission' && e.payload.purpose === 'surah-recital' && e.payload.surah === 'الإخلاص').id);
  await page.evaluate(id => { const b = document.querySelector(`[data-judge-box="${id}"]`); let a = b.parentElement; while (a && !a.querySelector('[data-play-private]')) a = a.parentElement; a?.querySelector('[data-play-private]')?.click(); }, subId);
  await page.waitForTimeout(1200);
  await (await page.$(`[data-judge-box="${subId}"] [data-recitation="mistakes"]`)).click(); await page.waitForTimeout(2000);
  await page.evaluate(() => document.querySelectorAll('main details').forEach(d => (d.open = true))); await page.waitForTimeout(700);
  const box2 = await page.$(`[data-judge-box="${subId}"]`);
  const words = await box2.$$('.mark-word');
  const texts = await Promise.all(words.map(w => w.innerText()));
  console.log('words', texts.join(' / '));
  await words[4].click(); await page.waitForTimeout(300); // «ٱللَّهُ» of ayah 2
  await (await box2.$('[data-save-marks]')).click(); await page.waitForTimeout(2000);
  console.log('toast:', await page.evaluate(() => document.querySelector('#toast')?.innerText));
  console.log('plans:', await page.evaluate(() => JSON.stringify(RQRevision.plans(state, state.activeStudentId, mushaf).map(p => ({ s: p.submission.payload.surah, from: p.submission.payload.fromAyah, to: p.submission.payload.toAyah, q: p.submission.payload.study.quota, due: p.due, last: p.lastRating })))));
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
