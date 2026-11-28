const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(0);
  await U.adult(page); await page.waitForTimeout(800);
  await page.selectOption('#activeStudent', { label: 'مريم' }).catch(() => {}); await page.waitForTimeout(1200);
  await page.evaluate(() => { location.hash = 'follow'; }); await page.waitForTimeout(1500);
  const boxes = await page.$$('[data-judge-box]');
  console.log('boxes', boxes.length);
  for (const b of boxes) console.log('BOX:', (await b.evaluate(e => e.closest('article,details,li,div.card,section')?.innerText || e.innerText)).slice(0, 500).replace(/\n+/g, ' | '));
  // open whatever <details> hold them
  await page.evaluate(() => document.querySelectorAll('main details').forEach(d => (d.open = true)));
  await page.waitForTimeout(500);
  // the whole-surah recital
  const subId = await page.evaluate(() => state.events.find(e => e.type === 'submission' && e.payload.purpose === 'surah-recital').id);
  const box = await page.$(`[data-judge-box="${subId}"]`);
  await page.evaluate(id => { const b = document.querySelector(`[data-judge-box="${id}"]`); const a = b.closest('article, li, section, div'); (a.querySelector('[data-play-private]') || document.querySelector('[data-play-private]'))?.click(); }, subId);
  await page.waitForTimeout(1200);
  await (await box.$('[data-recitation="mistakes"]')).click(); await page.waitForTimeout(2000);
  console.log('toast:', await page.evaluate(() => document.querySelector('#toast')?.innerText));
  await page.evaluate(() => document.querySelectorAll('main details').forEach(d => (d.open = true)));
  await page.waitForTimeout(700);
  const box2 = await page.$(`[data-judge-box="${subId}"]`);
  const words = await box2.$$('.mark-word');
  console.log('mark words', words.length);
  if (words.length) { await words[Math.min(9, words.length - 1)].click(); await page.waitForTimeout(300); await (await box2.$('[data-save-marks]')).click(); await page.waitForTimeout(2000); }
  console.log('toast:', await page.evaluate(() => document.querySelector('#toast')?.innerText));
  console.log(await page.evaluate(() => JSON.stringify(state.events.filter(e => e.type === 'review').map(e => ({ sub: e.payload.submissionId.slice(0, 6), j: e.payload.familyJudgement, rec: e.payload.familyRecitation, marks: e.payload.marks, res: e.payload.result, ev: e.payload.recallEvidence, crit: e.payload.criteria })))));
  console.log('plans:', await page.evaluate(() => JSON.stringify(RQRevision.plans(state, state.activeStudentId, mushaf).map(p => ({ r: p.submission.payload.range, from: p.submission.payload.fromAyah, to: p.submission.payload.toAyah, q: p.submission.payload.study.quota, due: p.due, last: p.lastRating })))));
  await page.screenshot({ path: 'ui_adult_follow2.png', fullPage: true });
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
