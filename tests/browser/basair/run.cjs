'use strict';
// Build 34: «بصائر» in the real app. Signs in a new family account through the real screens, links two children (c1 متدبّر، c3 مستكشف) to the
// dashboard through a fake server, replaces the encrypted text with a test one (the real key never enters the repository), and walks the child's
// session: the approval gate, listening, five items with a wrong answer, the log row, «أشرح بصوتي» to the parent, the next day's review gate.
// Run: node tests/browser/basair/run.cjs
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path'),
  { gzipSync } = require('node:zlib'),
  { createHash, webcrypto } = require('node:crypto');
const { chromium } = require('playwright');
const DIST = path.join(__dirname, '../../../dist'),
  PORT = 8834,
  PASS = 'basair-pass-2026',
  HEX = '5a'.repeat(32);
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml'
};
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
/* سورة تجريبية: الملك بمعانٍ مصطنعة ومعنى لكل كلمة أولى في كل آية */
function testSurah(n, count) {
  const verses = Array.from({ length: count }, (_, i) => ({ n: i + 1, t: `شرح تجريبي ${n}-${i + 1} {معنى ${n}-${i + 1}}.` }));
  const glosses = Array.from({ length: count }, (_, i) => ({ a: i + 1, w: [1], m: `معنى ${n}-${i + 1}`, text: `لفظ ${n}-${i + 1}` }));
  return {
    s: n,
    name: 'x',
    verses,
    fawaid: [],
    basair: {
      glosses,
      visual: {},
      pictures: {},
      halaqa: [],
      amal: [{ ayat: [1, 2], t: 'عمل تجريبي للأسبوع' }],
      hash: createHash('sha256')
        .update('t' + n)
        .digest('hex')
        .slice(0, 16)
    }
  };
}
async function testBlob() {
  const t86 = testSurah(86, 17);
  t86.basair.pictures = { 11: 'rain-clouds', 12: 'sprout-earth' };
  t86.basair.visual = { 11: 'free', 12: 'free' };
  const surahs = [testSurah(67, 30), t86],
    key = await webcrypto.subtle.importKey('raw', Buffer.from(HEX, 'hex'), 'AES-GCM', false, ['encrypt']),
    iv = webcrypto.getRandomValues(new Uint8Array(12)),
    enc = new Uint8Array(
      await webcrypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        gzipSync(
          Buffer.from(
            JSON.stringify({
              v: 1,
              surahs,
              pictures: {
                'rain-clouds': { desc: 'سحب ممطرة' },
                'sprout-earth': { desc: 'نبات يخرج' },
                pasture: { desc: 'مرعى' },
                camels: { desc: 'إبل' },
                'lamps-stars': { desc: 'نجوم' }
              }
            })
          )
        )
      )
    ),
    blob = {
      v: 1,
      keyId: createHash('sha256')
        .update('tafsir-key-id:' + HEX)
        .digest('hex')
        .slice(0, 16),
      iv: Buffer.from(iv).toString('base64'),
      data: Buffer.from(enc).toString('base64')
    };
  return { blob, hashes: Object.fromEntries(surahs.map(s => [s.s, s.basair.hash])) };
}
(async () => {
  await new Promise(ok => server.listen(PORT, '127.0.0.1', ok));
  const { blob, hashes } = await testBlob();
  const browser = await chromium.launch({
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']
    }),
    ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'ar-EG',
      timezoneId: 'Africa/Cairo',
      bypassCSP: true,
      permissions: ['microphone']
    }),
    page = await ctx.newPage(),
    errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  /* التلاوة من الشبكة تُقطع عمداً: السلوك عند تعذّر الصوت ثابت هنا وفي التكامل المستمر */
  await page.route(/everyayah\.com|mp3quran\.net|huggingface\.co/, r => r.abort());
  await page.goto(`http://127.0.0.1:${PORT}/index.html`);
  await page.waitForSelector('#newAccount', { timeout: 30000 });
  await page.click('#newAccount');
  await page.fill('input[name=name]', 'أسرة بصائر');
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
    if (
      await page
        .evaluate(() => typeof ready !== 'undefined' && ready === true && typeof mushaf !== 'undefined' && !!mushaf?.words)
        .catch(() => false)
    )
      break;
    await page.waitForTimeout(100);
    if (i === 299) throw Error('the app did not become ready after sign-in');
  }
  await page.addScriptTag({ path: path.join(__dirname, '../sim-12w/simcore.js') });
  await page.evaluate(() => window.__installSim());
  const results = [],
    fail = [];
  const ok = (name, cond, data) => {
    results.push(name);
    if (!cond) fail.push(name + ' ' + String(JSON.stringify(data)).slice(0, 600));
    console.log((cond ? 'PASS ' : 'FAIL ') + name, JSON.stringify(data ?? '').slice(0, 1500));
  };
  await page.evaluate(
    ({ blob }) => {
      const S = window.__sim;
      familyOwn.clear();
      const kids = [
        { id: 'kid1', name: 'دانة', age: 10, ageAt: '2026-11', gender: 'girl', level: 'foundation' },
        { id: 'kid3', name: 'ماجد', age: 6, ageAt: '2026-11', gender: 'boy', level: 'foundation' }
      ];
      kids.forEach(k => RQ.validateStudent(k));
      state = { ...state, students: kids, activeStudentId: 'kid1', events: Object.freeze([]), role: 'student' };
      state.reviewAuthority = RQTrust.authority(
        securityConfig,
        {},
        state.events,
        kids.map(k => k.id),
        familyOwn
      );
      S.setNow(S.RealDate.parse('2026-12-05T16:00:00+02:00'));
      RQ_BASAIR_BLOB = blob; /* var في basair-data.js: النسخة التجريبية بمفتاح تجريبي */
      const link = c => ({ u: 'https://ncivlfsueqwfbsjnieio.supabase.co', k: 'sb_publishable_test-Key.1', c });
      companionPut('kid1', {
        link: link('ABCDEFGHJKMNPQR2'),
        rows: [{ child: 'c1', day: '2026-12-05', page: 562, from: 3, to: 6 }],
        fetchedAt: Date.now(),
        error: ''
      });
      companionPut('kid3', {
        link: link('ABCDEFGHJKMNPQR3'),
        rows: [{ child: 'c3', day: '2026-12-05', page: 591, from: 3, to: 6 }],
        fetchedAt: Date.now(),
        error: ''
      });
      window.__bx = { calls: [], reviews: [], audio: [], log: [], rec: {} };
      const real = window.fetch,
        J = (x, st = 200) => new Response(JSON.stringify(x), { status: st, headers: { 'Content-Type': 'application/json' } });
      window.fetch = async (u, o) => {
        const fn = (String(u).match(/\/rest\/v1\/rpc\/([a-z_]+)$/) || [])[1];
        if (!fn) return real(u, o);
        const b = JSON.parse(o.body),
          child = { ABCDEFGHJKMNPQR2: 'c1', ABCDEFGHJKMNPQR3: 'c3' }[b.p_code];
        window.__bx.calls.push({ fn, b, credentials: o.credentials });
        if (!child) return J({ message: 'bad code' }, 403);
        if (fn === 'passage_for_device')
          return J(
            companionGet(child === 'c1' ? 'kid1' : 'kid3').rows.map(r => ({
              child: r.child,
              day: r.day,
              page: r.page,
              line_from: r.from,
              line_to: r.to
            }))
          );
        if (fn === 'basair_state') return J({ child, key: '5a'.repeat(32), reviews: window.__bx.reviews, audio: window.__bx.audio });
        if (fn === 'basair_log_put') {
          for (const r of b.p_rows) if (!window.__bx.log.some(x => x.id === r.id)) window.__bx.log.push({ ...r, child });
          return J(b.p_rows.length);
        }
        if (fn === 'recording_begin') {
          const n = Object.keys(window.__bx.rec).length + 1,
            id = '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
          window.__bx.rec[b.p_client_id] = { begin: b, parts: 0, child, id };
          return J([{ id, status: 'uploading', have: [] }]);
        }
        if (fn === 'recording_verdicts') return J(window.__bx.verdicts || []);
        if (fn === 'recording_chunk') {
          const r = Object.values(window.__bx.rec).find(x => x.id === b.p_id);
          r.parts++;
          return J(r.parts === r.begin.p_chunks ? 'awaiting' : 'uploading');
        }
        return J({ message: 'unexpected ' + fn }, 400);
      };
      adultView = false;
      render = S.realRender;
      location.hash = 'basair';
      render();
    },
    { blob }
  );
  const text = () => page.evaluate(() => document.querySelector('#basairRoot')?.innerText || '');
  /* «أشرح بصوتي» إلزامية: تسجيل ثم إرسال ثم إنهاء */
  const explainNow = async () => {
    if (await page.locator('[data-bx=explain]').count()) await page.click('[data-bx=explain]');
    await page.click('[data-bx=rec]');
    await page.waitForTimeout(1300);
    await page.click('[data-bx=rec]');
    await waitText(/أرسل شرحي/);
    await page.click('[data-bx=send]');
    const sent = await waitText(/أُرسل شرحك/);
    await page.click('[data-bx=end]');
    return sent;
  };
  const waitText = async (re, ms = 15000) => {
    for (let i = 0; i < ms / 100; i++) {
      if (re.test(await text())) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };
  // 1. الاعتماد: لا يُفتح المقطع قبل اعتماد سورته
  ok('قبل الاعتماد: المقطع ينتظر آية أو المربي', await waitText(/ينتظر اعتماد آية أو المربي/), await text());
  const st = await page.evaluate(() => window.__bx.calls.find(c => c.fn === 'basair_state'));
  ok('الطلب برمز الجهاز وبلا ملفات تعريف', st?.b.p_code === 'ABCDEFGHJKMNPQR2' && st.credentials === 'omit', st);
  ok('لا زر بدء قبل الاعتماد', !(await page.locator('[data-bx=start]').count()), null);
  ok('ولا «أنجزت مقاطع أسبوعك» قبل الاعتماد', !(await text()).includes('أنجزت'), await text());
  await page.evaluate(h => {
    window.__bx.reviews = [{ surah: 67, hash: h[67], status: 'approved' }];
  }, hashes);
  await page.evaluate(() => basairLoad(true));
  ok('بعد الاعتماد: زر البدء وعمل الأسبوع', await waitText(/ابدأ/), await text());
  ok('عمل الأسبوع يظهر', (await text()).includes('عمل تجريبي للأسبوع'), null);
  const card = await page.evaluate(() => {
    location.hash = 'home';
    render();
    return document.querySelector('.bx-home')?.innerText || '';
  });
  ok('بطاقة بصائر في صفحة الطفل', card.includes('بصائر'), card);
  await page.evaluate(() => {
    location.hash = 'basair';
    render();
  });
  await waitText(/ابدأ/);
  // 2. الجلسة: استماع ثم خمسة بنود، خطأ واحد يحذف الخيار
  await page.click('[data-bx=start]');
  ok('الاستماع: الآيات ومعانيها', await waitText(/استمع إلى الآيات/), (await text()).slice(0, 200));
  const unit = await page.evaluate(() => basairRun.unit);
  ok('المقطع من صفوف اللوحة: الملك من أولها', unit.surah === 67 && unit.from === 1 && unit.to >= 3, unit);
  await page.click('[data-bx=listen]');
  ok('تعذر الصوت يُذكر ولا يوقف الجلسة', await waitText(/تعذر تشغيل/), null);
  await page.click('[data-bx=items]');
  const n = await page.evaluate(() => basairRun.items.length);
  ok('خمسة بنود (أو بنود المقطع كلها إن قلّت)', n === 5 || n === (unit.to - unit.from + 1) * 2 + 1, n);
  let wrongOnce = false;
  for (let i = 0; i < n; i++) {
    const it = await page.evaluate(() => basairItem());
    if (it.t === 'VERSE_ORDER') {
      for (const a of it.answer) await page.click(`[data-bx=opt][data-k="${it.ayat.indexOf(a)}"]`);
    } else {
      if (!wrongOnce) {
        const bad = [0, 1, 2].find(k => k !== it.answer);
        await page.click(`[data-bx=opt][data-k="${bad}"]`);
        const off = await page.evaluate(k => document.querySelector(`[data-bx=opt][data-k="${k}"]`)?.disabled, bad);
        ok(
          'الخيار الخاطئ يُحذف ولا قفل',
          off === true && (await page.locator(`[data-bx=opt][data-k="${it.answer}"]:not([disabled])`).count()) === 1,
          off
        );
        wrongOnce = true;
      }
      await page.click(`[data-bx=opt][data-k="${it.answer}"]`);
    }
    await page.click('[data-bx=next]');
  }
  const res = await page.evaluate(() => ({
    result: basairRun.result,
    correct: basairRun.correct,
    rec: basairGet('kid1').units[basairRun.unit.id]
  }));
  ok('النتيجة: المحاولة الأولى وحدها تُحسب، 4 من 5 تجتاز', res.correct === n - 1 && res.result === (n >= 5 ? 'passed' : 'failed'), res);
  ok('المراجعة غداً', res.rec.due === '2026-12-06', res.rec);
  for (let i = 0; i < 50 && !(await page.evaluate(() => window.__bx.log.length)); i++) await page.waitForTimeout(100);
  const log = await page.evaluate(() => window.__bx.log);
  ok(
    'سطر السجل وصل الخادم',
    log.length === 1 && log[0].kind === res.result && log[0].surah === 67 && log[0].track === 'contemplator' && log[0].correct === n - 1,
    log
  );
  // 3. «أشرح بصوتي» إلى ولي الأمر
  await page.click('[data-bx=explain]');
  await page.click('[data-bx=rec]');
  await page.waitForTimeout(1600);
  await page.click('[data-bx=rec]');
  ok('التسجيل جاهز للاستماع', await waitText(/أرسل شرحي/), await text());
  await page.click('[data-bx=send]');
  ok('أُرسل الشرح إلى ولي الأمر', await waitText(/أُرسل شرحك/), await text());
  const ex = await page.evaluate(() => Object.values(window.__bx.rec)[0]?.begin);
  ok(
    'التسجيل من نوع explain للمقطع نفسه',
    ex?.p_kind === 'explain' && ex.p_surah === 67 && ex.p_from === unit.from && ex.p_to === unit.to && /^bx-ex-/.test(ex.p_client_id),
    ex
  );
  await page.click('[data-bx=end]');
  // 3ب. الاستئناف (المراجعة 2) والإخفاق (المراجعة 3): مقطع ثانٍ في اليوم نفسه
  await page.evaluate(() => {
    const v = companionGet('kid1');
    companionPut('kid1', {
      ...v,
      rows: [...v.rows, { child: 'c1', day: '2026-12-05', page: 562, from: 7, to: 10 }],
      fetchedAt: Date.now()
    });
    basairRun = null;
    render();
  });
  await waitText(/ابدأ/);
  await page.click('[data-bx=start]');
  const u2 = await page.evaluate(() => basairRun.unit);
  await page.click('[data-bx=listen]');
  await waitText(/تعذر تشغيل/);
  await page.click('[data-bx=items]');
  const firstItem = await page.evaluate(() => basairItem());
  const wrongK = firstItem.t === 'VERSE_ORDER' ? firstItem.ayat.indexOf(firstItem.answer[1]) : [0, 1, 2].find(k => k !== firstItem.answer);
  await page.click(`[data-bx=opt][data-k="${wrongK}"]`);
  /* إعادة فتح التطبيق: الجلسة في الذاكرة تضيع، والمحفوظة تُستأنف */
  await page.evaluate(() => {
    basairRun = null;
    location.hash = 'home';
    render();
    location.hash = 'basair';
    render();
  });
  await waitText(/ابدأ/);
  await page.click('[data-bx=start]');
  const resumed = await page.evaluate(() => ({
    id: basairItem()?.id,
    miss: [...basairRun.miss],
    phase: basairRun.phase,
    unit: basairRun.unit.id
  }));
  ok(
    'بعد إعادة الفتح: يُستأنف السؤال نفسه، والخطأ الأول محسوب',
    resumed.id === firstItem.id && resumed.miss.includes(firstItem.id) && resumed.phase === 'item' && resumed.unit === u2.id,
    resumed
  );
  for (let i = 0; i < 6; i++) {
    const it = await page.evaluate(() => basairItem());
    if (!it) break;
    const answered = await page.evaluate(() => basairRun.answered);
    if (!answered) {
      if (it.t === 'VERSE_ORDER') {
        const bad = it.ayat.indexOf(it.answer[1]);
        if (!(await page.evaluate(id => basairRun.miss.has(id), it.id))) await page.click(`[data-bx=opt][data-k="${bad}"]`);
        for (const a of it.answer)
          if (!(await page.evaluate(([x, k]) => basairRun.seq.includes(k), [a, it.ayat.indexOf(a)])))
            await page.click(`[data-bx=opt][data-k="${it.ayat.indexOf(a)}"]`);
      } else {
        if (!(await page.evaluate(id => basairRun.miss.has(id), it.id)))
          await page.click(`[data-bx=opt][data-k="${[0, 1, 2].find(k => k !== it.answer)}"]`);
        await page.click(`[data-bx=opt][data-k="${it.answer}"]`);
      }
    }
    await page.click('[data-bx=next]');
    if (await page.evaluate(() => basairRun.phase === 'result')) break;
  }
  const failed = await page.evaluate(() => ({
    result: basairRun.result,
    rec: basairGet('kid1').units[basairRun.unit.id],
    open: basairGet('kid1').open
  }));
  ok(
    'إخفاق: لا جلسة مفتوحة بعده، والمقطع «failed» اليوم',
    failed.result === 'failed' && failed.rec.status === 'failed' && !failed.open,
    failed
  );
  ok(
    'بعد النتيجة: لا خروج دون الشرح («أشرح بصوتي» إلزامية)',
    !(await page.locator('[data-bx=end]').count()) && (await page.locator('[data-bx=explain]').count()) === 1,
    await text()
  );
  await page.click('[data-bx=explain]');
  ok(
    'في شاشة الشرح: لا «لاحقاً» ولا تخطٍّ للطفل',
    !(await page.locator('[data-bx=end]').count()) && !(await page.locator('[data-bx=skip]').count()),
    await text()
  );
  /* ترك التطبيق قبل الشرح: يبقى مطلوباً عند العودة، قبل أي شيء */
  await page.evaluate(() => {
    basairRun = null;
    location.hash = 'home';
    render();
    location.hash = 'basair';
    render();
  });
  ok('الشرح المطلوب يسبق كل شيء عند العودة', await waitText(/بقي شرحك بصوتك/), await text());
  await page.click('[data-bx=start]');
  ok('ثم يُرسل فيُغلق', await explainNow(), await text());
  ok('لا شرح مطلوب بعد الإرسال', await page.evaluate(() => !basairGet('kid1').needExplain), null);
  const again = await page.evaluate(() => {
    basairRun = null;
    basairPaint();
    return { text: document.querySelector('#basairRoot').innerText, next: basairNextUnit('kid1')?.id || null };
  });
  ok('المقطع الفاشل لا يُعاد اليوم: «نعيده غداً»', again.next === null && again.text.includes('نعيده غداً'), again);
  // 3ج. الإرسال عند عودة الاتصال (المراجعة 10)
  const before = await page.evaluate(() => window.__bx.log.length);
  await page.evaluate(() => {
    basairPatch('kid1', x => ({
      ...x,
      outbox: [RQBasair.logRow('review-passed', { surah: 67, from: 1, to: 3 }, 'contemplator', '2026-12-05', 1, 1, 'net', 'c1')]
    }));
    window.dispatchEvent(new Event('online'));
  });
  for (let i = 0; i < 50 && (await page.evaluate(() => window.__bx.log.length)) === before; i++) await page.waitForTimeout(100);
  ok(
    'عودة الاتصال ترسل ما بقي في الصندوق',
    (await page.evaluate(() => window.__bx.log.length)) === before + 1,
    await page.evaluate(() => basairGet('kid1').outbox)
  );
  ok(
    'معرّف السطر يحمل الطفل',
    await page.evaluate(() => window.__bx.log.every(r => r.id.startsWith('bx-' + r.child + '-'))),
    await page.evaluate(() => window.__bx.log.map(r => r.id))
  );
  // 3د. حال «أشرح بصوتي» وملاحظة المعلمة (المراجعة 17)
  await page.evaluate(() => {
    const e = Object.values(basairGet('kid1').explains)[0];
    window.__bx.verdicts = [
      { client_id: e.client, status: 'heard', recitation: null, note: 'أحسنتِ الشرح', judged_by: 'aya', judged_at: '2026-12-05T15:00:00Z' }
    ];
  });
  await page.evaluate(() => basairLoad(true));
  ok('حال الشرح وملاحظة المعلمة على الجهاز', await waitText(/سمعته المعلمة · «أحسنتِ الشرح»/), await text());
  // 4. اليوم التالي: بوابة المراجعة
  await page.evaluate(() => {
    window.__sim.setNow(window.__sim.RealDate.parse('2026-12-06T16:00:00+02:00'));
    basairRun = null;
    location.hash = 'home';
    render();
    location.hash = 'basair';
    render();
  });
  ok('بوابة المراجعة: بند واحد مستحق', await waitText(/ابدأ بالمراجعة \(١\)/), await text());
  await page.click('[data-bx=start]');
  const rv = await page.evaluate(() => basairItem());
  ok('بند المراجعة من المقطع المجتاز', rv?.review === true && rv.surah === 67, rv);
  if (rv.t === 'VERSE_ORDER') for (const a of rv.answer) await page.click(`[data-bx=opt][data-k="${rv.ayat.indexOf(a)}"]`);
  else await page.click(`[data-bx=opt][data-k="${rv.answer}"]`);
  await page.click('[data-bx=next]');
  const after = await page.evaluate(() => Object.values(basairGet('kid1').units)[0]);
  ok('المراجعة الناجحة تنقل الموعد إلى اليوم الثالث', after.due === '2026-12-08' && after.streak === 1, after);
  // 5. المستكشف بلا صور: استماع و«أشرح بصوتي» بلا درجة
  await page.evaluate(h => {
    window.__bx.reviews.push({ surah: 86, hash: h[86], status: 'approved' });
    state.activeStudentId = 'kid3';
    basairRun = null;
    location.hash = 'basair';
    render();
  }, hashes);
  ok('المستكشف: زر البدء', await waitText(/ابدأ/), await text());
  await page.click('[data-bx=start]');
  const disabled = await page.evaluate(() => document.querySelector('[data-bx=items]')?.disabled);
  ok('المستكشف لا يتابع قبل الاستماع', disabled === true, disabled);
  await page.click('[data-bx=listen]');
  await waitText(/تعذر تشغيل/);
  await page.click('[data-bx=items]');
  const ex3 = await page.evaluate(() => ({ result: basairRun.result, rec: Object.values(basairGet('kid3').units)[0] }));
  ok('بلا صور: «سمعته» لا «اجتازه»', ex3.result === 'listened' && ex3.rec.status === 'listened' && !ex3.rec.due, ex3);
  for (let i = 0; i < 50 && (await page.evaluate(() => window.__bx.log.filter(r => r.child === 'c3').length)) < 1; i++)
    await page.waitForTimeout(100);
  const l3 = await page.evaluate(() => window.__bx.log.filter(r => r.child === 'c3'));
  ok(
    'سجل المستكشف: listened بلا درجة',
    l3.length === 1 && l3[0].kind === 'listened' && l3[0].total === 0 && l3[0].track === 'explorer',
    l3
  );
  ok('المستكشف: «أشرح بصوتي» بعد الاستماع، ثم يُرسل', await explainNow(), await text());
  // 6. المستكشف بالصور: مقطع الطارق 10–17 فيه صورتان من البيان الحقيقي
  await page.evaluate(() => {
    const v = companionGet('kid3');
    companionPut('kid3', {
      ...v,
      rows: [...v.rows, { child: 'c3', day: '2026-12-06', page: 591, from: 7, to: 10 }],
      fetchedAt: Date.now()
    });
    basairRun = null;
    render();
  });
  ok('المستكشف: مقطع الصور جاهز', await waitText(/ابدأ/), await text());
  await page.click('[data-bx=start]');
  await page.click('[data-bx=listen]');
  await waitText(/تعذر تشغيل/);
  await page.click('[data-bx=items]');
  const pics = await page.evaluate(() => basairRun.items.map(i => ({ t: i.t, a: i.a, options: i.options, answer: i.answer })));
  ok(
    'بندان «اختر الصورة» للآيتين 11 و12، وثلاث صور لكل بند',
    pics.length === 2 &&
      pics.every(p => p.t === 'PICK_IMAGE' && p.options.length === 3) &&
      pics
        .map(p => p.a)
        .sort()
        .join() === '11,12',
    pics
  );
  for (let i = 0; i < 2; i++) {
    for (let k = 0; k < 50; k++) {
      if (await page.evaluate(() => [...document.querySelectorAll('.bx-opt.pic img')].every(im => im.complete && im.naturalWidth === 640)))
        break;
      await page.waitForTimeout(100);
    }
    const loaded = await page.evaluate(() => [...document.querySelectorAll('.bx-opt.pic img')].map(im => im.naturalWidth));
    ok('الصور تُحمَّل من التطبيق نفسه (640×640)', loaded.length === 3 && loaded.every(w => w === 640), loaded);
    const it = await page.evaluate(() => basairItem());
    await page.click(`[data-bx=opt][data-k="${it.answer}"]`);
    await page.click('[data-bx=next]');
  }
  const ex4 = await page.evaluate(() => ({ result: basairRun.result, correct: basairRun.correct }));
  ok('بالصور: مجتاز بالبندين كليهما', ex4.result === 'passed' && ex4.correct === 2, ex4);
  await explainNow();
  const credits = await page.evaluate(() => {
    basairRun = null;
    basairPaint();
    return document.querySelector('.bx-credits')?.textContent || '';
  });
  ok('مصادر الصور ورخصها ظاهرة', /CC BY|CC0|Public domain/.test(credits) && credits.includes('مصادر الصور'), credits.slice(0, 200));
  // 7. تغيّر المحتوى بعد الاعتماد يغلقه
  await page.evaluate(() => {
    window.__bx.reviews = window.__bx.reviews.map(r => ({ ...r, hash: 'ffffffffffffffff' }));
    state.activeStudentId = 'kid1';
    basairRun = null;
  });
  await page.evaluate(() => basairLoad(true));
  ok('بصمة مختلفة: يعود المقطع إلى انتظار الاعتماد', await waitText(/ينتظر اعتماد/), await text());
  if (errors.length) fail.push('page errors: ' + errors.slice(0, 3).join(' | '));
  console.log(fail.length ? 'FAILED:\n' + fail.join('\n') : `BASAIR OK (${results.length} حالة)`);
  await browser.close();
  server.close();
  process.exit(fail.length ? 1 : 0);
})().catch(e => {
  console.error('ERR', e.stack || e.message);
  process.exit(2);
});
