'use strict';
// Build 29: the permanent 12-week simulation (task from the cold review of build 28). It opens the real app in Chromium, creates a family account through
// the real screens, then lives 84 days with the app's own functions (currentTask, sessionSteps, cumulativePlan, add, addFamilyJudgement, weekShow …);
// only the disk and the adults' lock are in memory and the clock moves. Run: node tests/browser/sim-12w/run.cjs [out.json]
// It fails (exit 1) when, in any scenario:
//   1. a session stops: a step the app offers cannot be done (row.stuck, row.blocked);
//   2. the cycle starves: after the first month, the longest absence of a memorized piece passes MAX_GAP days;
//   3. the surahs the family declared are not recited: the «أسمّع سورة أحفظها» step must reach every declared surah;
//   4. the week's show does not close: it stays due more than WEEK_OPEN active days in a row.
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path');
const { chromium } = require('playwright');
const DIST = path.join(__dirname, '../../../dist'),
  PORT = 8831,
  PASS = 'sim-pass-2026-12w',
  MAX_GAP = 16 /* measured on build 29: 11–13 days (the cold review measured 47–77 on build 28) */,
  WEEK_OPEN = 8;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html',
    file = path.join(DIST, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
const SCENARIOS = [
  { key: 'a6', name: 'سارة', age: 6, gender: 'girl', start: '2026-11-28', days: 84, seed: 6 },
  { key: 'a8', name: 'عمر', age: 8, start: '2026-11-28', days: 84, seed: 8, sick: [[35, 40]], pickQuota: '8' },
  { key: 'a10d', name: 'يوسف', age: 10, start: '2026-11-28', days: 84, seed: 10, declared: 78, maxGap: 28 } /* 37 surahs declared and recited two a day enter the cycle together: 22 days measured on build 29, «zero review» on build 28; an-Naba': all of Juz' Amma declared known */
];
(async () => {
  await new Promise(ok => server.listen(PORT, '127.0.0.1', ok));
  const browser = await chromium.launch(),
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', timezoneId: 'Africa/Cairo', bypassCSP: true }),
    page = await ctx.newPage(),
    errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  await page.goto(`http://127.0.0.1:${PORT}/index.html`);
  await page.waitForSelector('#newAccount', { timeout: 30000 });
  await page.click('#newAccount');
  await page.fill('input[name=name]', 'أسرة المحاكاة');
  await page.fill('input[name=password]', PASS);
  await page.fill('input[name=confirm]', PASS);
  await page.check('input[name=understood]');
  await page.click('#accountEntry button[type=submit]');
  await page.waitForSelector('#codeSaved', { timeout: 30000 });
  await page.check('#codeSaved');
  await page.click('#codeDone');
  await page.waitForTimeout(1500);
  if (await page.locator('input[name=password]:visible').count()) {
    await page.locator('input[name=password]:visible').first().fill(PASS);
    await page.locator('#accountEntry button[type=submit]').first().click();
  }
  for (let i = 0; i < 300; i++) {
    if (await page.evaluate(() => typeof ready !== 'undefined' && ready === true && typeof mushaf !== 'undefined' && !!mushaf?.words).catch(() => false)) break;
    await page.waitForTimeout(100);
    if (i === 299) throw Error('the app did not become ready after sign-in');
  }
  await page.addScriptTag({ path: path.join(__dirname, 'simcore.js') });
  await page.evaluate(() => window.__installSim());
  const failures = [],
    summary = {};
  for (const cfg of SCENARIOS.filter(c => !process.env.ONLY || process.env.ONLY.split(',').includes(c.key))) {
    const r = await page.evaluate(async c => window.__runScenario(c), cfg);
    const active = r.log.filter(x => !x.missed);
    const stuck = active.filter(x => x.stuck || x.blocked);
    const gaps = r.log.filter(x => x.d >= 30 && x.plan).map(x => x.plan.maxGap);
    const maxGap = gaps.length ? Math.max(...gaps) : 0;
    let open = 0,
      longestOpen = 0;
    for (const x of active) {
      open = x.weekDue && !x.week ? open + 1 : 0;
      longestOpen = Math.max(longestOpen, open);
    }
    const declared = cfg.declared ? (await page.evaluate(k => RQJourney.AUTO_ORDER.slice(0, RQJourney.AUTO_ORDER.indexOf(k) + 1), cfg.declared)) : [];
    const priorDone = new Set(r.log.flatMap(x => x.recitals.filter(y => y.prior).map(y => y.surah)));
    const unrecited = declared.filter(id => !priorDone.has(id));
    const minutes = [...new Set(r.log.filter(x => x.plan).map(x => x.plan.minutes))];
    summary[cfg.key] = { activeDays: active.length, stuckDays: stuck.length, firstStuck: stuck[0] ? { d: stuck[0].d, stuck: stuck[0].stuck, blocked: stuck[0].blocked } : null, maxGapAfterMonth: maxGap, longestWeekOpen: longestOpen, weekShows: active.filter(x => x.week).length, weekDueDays: active.filter(x => x.weekDue).length, declared: declared.length, declaredUnrecited: unrecited.length, minutes, newLines: r.log.reduce((n, x) => n + x.newLines, 0), passed: r.log.at(-1).passed };
    if (stuck.length) failures.push(`${cfg.key}: the session stopped on ${stuck.length} active days (first: day ${stuck[0].d}, ${stuck[0].stuck || ''} ${stuck[0].blocked?.msg || ''})`);
    if (maxGap > (cfg.maxGap || MAX_GAP)) failures.push(`${cfg.key}: after the first month a memorized piece went ${maxGap} days without review (bound ${cfg.maxGap || MAX_GAP})`);
    if (unrecited.length) failures.push(`${cfg.key}: ${unrecited.length} of ${declared.length} declared surahs were never recited`);
    if (longestOpen > WEEK_OPEN) failures.push(`${cfg.key}: the week's show stayed due ${longestOpen} active days in a row (bound ${WEEK_OPEN})`);
  }
  if (errors.length) failures.push('page errors: ' + errors.slice(0, 3).join(' | '));
  const out = { at: new Date().toISOString(), bounds: { MAX_GAP, WEEK_OPEN }, summary, failures };
  console.log(JSON.stringify(out, null, 1));
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
  await browser.close();
  server.close();
  process.exit(failures.length ? 1 : 0);
})().catch(e => {
  console.error('ERR', e.stack || e.message);
  process.exit(2);
});
