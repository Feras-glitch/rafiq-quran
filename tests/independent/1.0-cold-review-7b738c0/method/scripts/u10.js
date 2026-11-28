const U = require('./ui.js');
(async () => {
  const { browser, page, L } = await U.open(1);
  page.on('console', m => console.log('CONS', m.type(), m.text().slice(0, 250)));
  await page.evaluate(() => window.addEventListener('unhandledrejection', e => console.log('UNHANDLED: ' + (e.reason?.message || e.reason))));
  const enter = async () => { if (await page.$('[data-who]')) { for (const w of await page.$$('[data-who]')) if ((await w.innerText()).includes('مريم')) { await w.click(); break; } await page.waitForTimeout(500); await page.click('[data-picture="bee"]'); await page.waitForTimeout(2000); } };
  await enter();
  console.log('today', await page.evaluate(() => localDay()), 'child view', await page.evaluate(() => isChildView()));
  for (let i = 0; i < 6; i++) {
    const s = await page.evaluate(() => document.querySelector('#sessionCard')?.innerText.replace(/\n/g, ' | '));
    console.log('session:', s);
    const sel = await page.evaluate(() => (cumulativePlan()?.selected || []).filter(x => !x.attempt).map(x => [x.submission.payload.surah, x.submission.payload.fromAyah, x.submission.payload.toAyah, x.reason, x.submission.payload.study.quota]));
    console.log('plan:', JSON.stringify(sel));
    const btn = await page.$('#sessionNext'); if (!btn) break;
    const key = await btn.getAttribute('data-session');
    await btn.click(); await page.waitForTimeout(1800);
    const h = await page.evaluate(() => location.hash);
    console.log('clicked', key, '-> hash', h, 'toast:', await page.evaluate(() => (document.querySelector('#toast')?.style.display !== 'none' ? document.querySelector('#toast')?.innerText : '')));
    if (h !== '#lesson') { await page.screenshot({ path: 'ui_blocked_review.png', fullPage: true }); break; }
    if (key === 'new') break;
    console.log('lesson head:', await page.evaluate(() => document.querySelector('.child-lesson-head')?.innerText.replace(/\n/g, ' | ').slice(0, 200)));
    await page.click('#record'); await page.waitForTimeout(2500); await page.click('#stopLocalRecording'); await page.waitForTimeout(1800); await page.click('#approveDraft'); await page.waitForTimeout(2200);
    await page.evaluate(() => { location.hash = 'home'; }); await page.waitForTimeout(1500);
  }
  // try the other doors
  await page.evaluate(() => { location.hash = 'lesson'; }); await page.waitForTimeout(1500);
  console.log('direct #lesson:', await page.evaluate(() => document.querySelector('main')?.innerText.replace(/\n/g, ' | ').slice(0, 400)));
  await page.screenshot({ path: 'ui_blocked_lesson.png', fullPage: true });
  console.log('error log:', await page.evaluate(() => { try { return JSON.stringify(readErrorLog()).slice(0, 600); } catch (e) { return String(e); } }));
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 1500)); process.exit(1); });
