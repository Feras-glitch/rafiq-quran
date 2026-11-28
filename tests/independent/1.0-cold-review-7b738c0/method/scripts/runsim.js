const L = require('./lib.js'), fs = require('fs');
const scen = JSON.parse(process.argv[2]);
const out = process.argv[3];
(async () => {
  const { browser, page } = await L.start(process.env.PROF || 'prof1');
  await page.goto('http://127.0.0.1:8772/index.html');
  await page.waitForTimeout(2000);
  if (await page.$('.account-card:not(.account-new)')) { await page.click('.account-card:not(.account-new)'); await page.waitForTimeout(500); }
  if (await page.$('input[name=password]')) { await page.fill('input[name=password]', 'review-pass-2026'); await page.click('#accountEntry button[type=submit]'); }
  await page.waitForFunction(() => typeof mushaf !== 'undefined' && mushaf && mushaf.words && typeof runtimeAccount !== 'undefined' && runtimeAccount, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.addScriptTag({ path: __dirname + '/simcore.js' });
  await page.evaluate(() => window.__installSim());
  const results = {};
  for (const cfg of scen) {
    const t = Date.now();
    const lagSrc = cfg.lagSrc; 
    const r = await page.evaluate(async ([cfg]) => window.__runScenario(cfg), [cfg]);
    results[cfg.key] = r;
    console.log(cfg.key, 'days', r.log.length, 'events', r.evCount, 'finished', r.finishedDay, 'juz30', r.juz30Day, 'sec', ((Date.now() - t) / 1000).toFixed(1));
  }
  fs.writeFileSync(out, JSON.stringify(results));
  await browser.close();
})().catch(e => { console.error('ERR', e.message.slice(0, 2000)); process.exit(1); });
