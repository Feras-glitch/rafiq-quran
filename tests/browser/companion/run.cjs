'use strict';
// Build 30: وضع المرافقة in the real app. Signs in a new family account through the real screens, links a child to the teacher's dashboard with a
// pasted link, answers the device-passage request from a fake server, and checks the lesson the child gets. Run: node tests/browser/companion/run.cjs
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
  PORT = 8832,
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
  await page.addScriptTag({ path: path.join(__dirname, '../sim-12w/simcore.js') });
  await page.evaluate(() => window.__installSim());
  const results = [], fail = [];
  const ok = (name, cond, data) => { results.push(name); if (!cond) fail.push(name + ' ' + JSON.stringify(data).slice(0, 600)); console.log((cond ? 'PASS ' : 'FAIL ') + name, JSON.stringify(data ?? '').slice(0, 200)); };
  // a child of six and the fake server
  await page.evaluate(() => {
    const S = window.__sim;
    familyOwn.clear();
    const child = { id: 'kid3', name: 'ماجد', age: 6, ageAt: '2026-11', gender: 'boy', level: 'foundation' };
    RQ.validateStudent(child);
    state = { ...state, students: [child], activeStudentId: child.id, events: Object.freeze([]), role: 'family' };
    state.reviewAuthority = RQTrust.authority(securityConfig, {}, state.events, [child.id], familyOwn);
    S.setNow(S.RealDate.parse('2026-12-05T09:00:00+02:00'));
    window.__rows = [{ child: 'c3', day: '2026-12-05', page: 591, line_from: 3, line_to: 6 }]; /* what the dashboard sends from 0.17.1: four ayah lines */
    window.__calls = [];
    const real = window.fetch;
    window.fetch = async (u, o) => {
      if (String(u).includes('/rest/v1/rpc/passage_for_device')) {
        window.__calls.push({ u: String(u), body: o.body, apikey: o.headers.apikey, auth: o.headers.Authorization, credentials: o.credentials });
        if (window.__down) throw new TypeError('Failed to fetch');
        return new Response(JSON.stringify(window.__rows), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return real(u, o);
    };
  });
  await page.evaluate(() => { window.__realLocked = adultLocked; adultLocked = () => false; });
  const before = await page.evaluate(() => ({ companion: !!currentTask()?.companion, surah: assignment().surah }));
  ok('بلا ربط: خطة التطبيق نفسها', before.companion === false, before);
  // the plan page card, the pasted link
  const link = 'rq1.' + Buffer.from(JSON.stringify({ u: 'https://ncivlfsueqwfbsjnieio.supabase.co', k: 'sb_publishable_test-Key.1', c: 'ABCDEFGHJKMNPQRS' })).toString('base64url');
  await page.evaluate(() => { render = window.__sim.realRender; adultView = true; state.role = 'family'; location.hash = 'plan'; render(); });
  await page.waitForSelector('#companionCard #companionLink');
  await page.fill('#companionLink', 'not a link');
  await page.click('#companionSave');
  ok('رابط غير صالح يُرفض', await page.evaluate(() => !companionGet()), null);
  await page.fill('#companionLink', link);
  await page.click('#companionSave');
  await page.waitForFunction(() => window.__calls.length >= 1 && (companionGet()?.fetchedAt || 0) > 0);
  const call = await page.evaluate(() => window.__calls[0]);
  ok('الطلب: الدالة وحدها، بالمفتاح العام والرمز، بلا ملفات تعريف', call.u === 'https://ncivlfsueqwfbsjnieio.supabase.co/rest/v1/rpc/passage_for_device' && JSON.parse(call.body).p_code === 'ABCDEFGHJKMNPQRS' && call.apikey === 'sb_publishable_test-Key.1' && call.auth === 'Bearer sb_publishable_test-Key.1' && call.credentials === 'omit', call);
  const card = await page.evaluate(() => document.querySelector('#companionCard')?.innerText || '');
  ok('بطاقة الخطة: مربوط، ومقطع اليوم ص ٥٩١ السطور ٣–٦', card.includes('مربوط بلوحة المعلمة') && card.includes('٥٩١') && card.includes('٣–٦'), card.slice(0, 300));
  // the child's task
  await page.evaluate(() => { render = () => {}; adultView = false; state.role = 'student'; });
  const t = await page.evaluate(() => { const c = plannedChildContext(), a = c.assignment, d = RQMushaf.details(mushaf, a.study); return { companion: !!currentTask().companion, surah: a.surah, from: a.fromAyah, to: a.toAyah, quota: a.study.quota, lines: d.lineCount, note: a.note, id: c.assignmentId }; });
  ok('درس الطفل: الطارق ١–٩ كاملاً (أربعة أسطر آيات) بلا تقطيع', t.companion && t.surah === 'الطارق' && t.from === 1 && t.to === 9 && t.quota === '15' && t.lines === 4, t);
  ok('ملاحظة الدرس تذكر المعلمة', /مقطع اليوم من المعلمة/.test(t.note), t.note);
  ok('اختيار المقدار مقفل في وضع المرافقة', await page.evaluate(() => quotaMarkup().includes('حددته المعلمة')), null);
  // the child records it
  const done = await page.evaluate(async () => {
    const S = window.__sim, c = plannedChildContext(), a = c.assignment;
    S.setNow(Date.now() + 300000);
    await add('practice', { surah: a.surah, assignmentId: c.assignmentId, source: 'talqin', reciter: 'husary-muallim', fromAyah: a.fromAyah, toAyah: a.toAyah });
    S.setNow(Date.now() + 60000);
    await add('submission', { ...a, retrievalEvidence: { version: 1, phase: 'corrected-practice', firstRecall: null }, assignmentId: c.assignmentId, kind: c.kind, studyDay: localDay(), audio: S.AUDIO });
    const after = plannedChildContext().assignment;
    return { doneToday: !!after.doneToday, surah: after.surah, from: after.fromAyah, to: after.toAyah };
  });
  ok('بعد التسجيل: مقطع اليوم منجز، ولا يقفز التطبيق إلى غيره', done.doneToday && done.surah === 'الطارق' && done.from === 1 && done.to === 9, done);
  // next day: the teacher's next passage
  const next = await page.evaluate(async () => {
    const S = window.__sim;
    S.setNow(S.RealDate.parse('2026-12-06T09:00:00+02:00'));
    window.__rows = [{ child: 'c3', day: '2026-12-06', page: 591, line_from: 7, line_to: 12 }, ...window.__rows]; /* 7–9 and 12: the header of al-A'la in between */
    await companionFetch(state.activeStudentId, true);
    const a = plannedChildContext().assignment;
    return { surah: a.surah, from: a.fromAyah, to: a.toAyah, doneToday: !!a.doneToday };
  });
  ok('الأحد: الجزء الأول من المقطع الطارق ١٠–١٧', next.surah === 'الطارق' && next.from === 10 && next.to === 17 && !next.doneToday, next);
  // offline: the last passage stays
  const off = await page.evaluate(async () => {
    window.__down = true;
    const r = await companionFetch(state.activeStudentId, true);
    const a = plannedChildContext().assignment;
    return { r, err: companionGet().error, surah: a.surah, from: a.fromAyah };
  });
  ok('انقطاع الشبكة: يبقى آخر مقطع، ويُسجَّل الخطأ', off.r === false && off.err && off.surah === 'الطارق' && off.from === 10, off);
  // a passage over two surahs: the second part follows the first on the same day
  const rec = async () => page.evaluate(async () => {
    const S = window.__sim, c = plannedChildContext(), a = c.assignment;
    S.setNow(Date.now() + 300000);
    await add('practice', { surah: a.surah, assignmentId: c.assignmentId, source: 'talqin', reciter: 'husary-muallim', fromAyah: a.fromAyah, toAyah: a.toAyah });
    S.setNow(Date.now() + 60000);
    await add('submission', { ...a, retrievalEvidence: { version: 1, phase: 'corrected-practice', firstRecall: null }, assignmentId: c.assignmentId, kind: c.kind, studyDay: localDay(), audio: S.AUDIO });
    const n = plannedChildContext().assignment;
    return { surah: n.surah, from: n.fromAyah, to: n.toAyah, doneToday: !!n.doneToday };
  });
  const part2 = await rec();
  ok('بعد الجزء الأول: الجزء الثاني في اليوم نفسه، الأعلى ١–٢', part2.surah === 'الأعلى' && part2.from === 1 && part2.to === 2 && !part2.doneToday, part2);
  const part3 = await rec();
  ok('بعد الجزء الثاني: مقطع اليوم منجز', part3.surah === 'الأعلى' && part3.to === 2 && part3.doneToday, part3);
  // the teacher repeats Sunday's passage on Monday: it starts again from its first part
  const rep = await page.evaluate(async () => {
    const S = window.__sim;
    S.setNow(S.RealDate.parse('2026-12-07T09:00:00+02:00'));
    window.__down = false; // back online after the offline check
    window.__rows = [{ child: 'c3', day: '2026-12-07', page: 591, line_from: 7, line_to: 12 }, ...window.__rows];
    await companionFetch(state.activeStudentId, true);
    const a = plannedChildContext().assignment;
    return { surah: a.surah, from: a.fromAyah, to: a.toAyah, doneToday: !!a.doneToday };
  });
  ok('مقطع أعادته المعلمة يوماً آخر يبدأ من جزئه الأول (الطارق ١٠–١٧)', rep.surah === 'الطارق' && rep.from === 10 && rep.to === 17 && !rep.doneToday, rep);
  // Thursday: no passage today → yesterday's, marked as the last one
  const thu = await page.evaluate(async () => {
    const S = window.__sim;
    window.__down = false;
    S.setNow(S.RealDate.parse('2026-12-10T09:00:00+02:00'));
    window.__rows = [{ child: 'c3', day: '2026-12-09', page: 591, line_from: 13, line_to: 15 }];
    await companionFetch(state.activeStudentId, true);
    const a = plannedChildContext().assignment;
    return { surah: a.surah, from: a.fromAyah, to: a.toAyah, note: a.note };
  });
  ok('الخميس: آخر مقطع من المعلمة (الأعلى ٣–١٠)', thu.surah === 'الأعلى' && thu.from === 3 && thu.to === 10 && /آخر مقطع من المعلمة/.test(thu.note), thu);
  // a week without passages → the app's own plan returns
  const old = await page.evaluate(() => { window.__sim.setNow(window.__sim.RealDate.parse('2026-12-20T09:00:00+02:00')); return { companion: !!currentTask()?.companion }; });
  ok('أسبوع بلا مقاطع: تعود خطة التطبيق', old.companion === false, old);
  // unlink
  await page.evaluate(() => { window.__sim.setNow(window.__sim.RealDate.parse('2026-12-10T09:00:00+02:00')); render = window.__sim.realRender; adultView = true; state.role = 'family'; location.hash = 'plan'; render(); });
  await page.waitForSelector('#companionClear');
  page.once('dialog', d => d.accept());
  await page.click('#companionClear');
  const un = await page.evaluate(() => ({ linked: !!companionGet(), companion: !!currentTask()?.companion, card: !!document.querySelector('#companionLink') }));
  ok('فك الربط: تعود خطة التطبيق وتظهر خانة الربط', !un.linked && !un.companion && un.card, un);
  if (errors.length) fail.push('page errors: ' + errors.slice(0, 3).join(' | '));
  console.log(fail.length ? 'FAILED:\n' + fail.join('\n') : `COMPANION OK (${results.length} حالة)`);
  await browser.close();
  server.close();
  process.exit(fail.length ? 1 : 0);
})().catch(e => {
  console.error('ERR', e.stack || e.message);
  process.exit(2);
});
