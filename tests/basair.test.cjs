/* بصائر (البناء 34): نواة الأنشطة. النص الحقيقي مشفّر وخارج المستودع، فالاختبار يبني سورة تجريبية بمعانٍ مصطنعة،
   ويأخذ نص الآيات من بيانات المصحف التي في المستودع. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { gzipSync } = require('node:zlib');
const { createHash, webcrypto } = require('node:crypto');
const B = require('../dist/basair-core.js');
const mushaf = require('../dist/data/mushaf.json');

const ayah = B.ayahIndex(mushaf.words);
const S = 86;
const verses = Array.from({ length: 17 }, (_, i) => ({ n: i + 1, t: `معنى تجريبي للآية رقم ${i + 1} {كلمة${i + 1}} وشرحها.`, occ: false }));
const MEANS = ['شمس', 'قمر', 'نهر', 'جبل', 'بحر', 'شجر', 'حجر', 'نور', 'ريح', 'مطر', 'ثلج', 'برق', 'رمل', 'ورد', 'نخل', 'عين', 'غيم'],
  WORDS = ['سهم', 'درع', 'قوس', 'سيف', 'رمح', 'خيل', 'بيت', 'باب', 'سقف', 'جدار', 'طريق', 'سوق', 'بئر', 'دلو', 'حبل', 'قلم', 'لوح'];
const glosses = Array.from({ length: 17 }, (_, i) => ({ a: i + 1, w: [1], m: MEANS[i], text: WORDS[i] }));
const surah = {
  s: S,
  name: 'الطارق',
  verses: [{ n: null, t: 'مقدمة' }, ...verses],
  basair: {
    glosses,
    visual: { 1: 'free', 3: 'free', 11: 'free' },
    pictures: { 1: 'night-star', 3: 'night-star', 11: 'rain-clouds' },
    halaqa: [],
    amal: [{ ayat: [4, 4], t: 'عمل' }],
    hash: '0123456789abcdef'
  }
};
const ctx = { ayah };
const unit = { id: B.unitId(S, 1, 4), surah: S, from: 1, to: 4 };

test('نص الآية من المصحف بلا رقمها', () => {
  const t = ayah.get('86:1');
  assert.ok(t && t.length > 4);
  assert.ok(!/[٠-٩]/.test(t));
  assert.equal(ayah.has('86:17'), true);
  assert.equal(ayah.has('86:18'), false);
});

test('المساران بالمعرّفات وحدها', () => {
  assert.equal(B.trackOf('c1'), 'contemplator');
  assert.equal(B.trackOf('c2'), 'contemplator');
  assert.equal(B.trackOf('c3'), 'explorer');
  assert.equal(B.trackOf('x'), null);
});

test('الجلسة حتمية: البذرة نفسها تعطي البنود نفسها، واليوم الآخر يغيّرها', () => {
  const a = B.session(surah, unit, 'contemplator', '2026-12-05|0', ctx),
    b = B.session(surah, unit, 'contemplator', '2026-12-05|0', ctx),
    c = B.session(surah, unit, 'contemplator', '2026-12-06|0', ctx);
  assert.deepEqual(a, b);
  assert.equal(a.length, 5);
  assert.notDeepEqual(a, c);
  assert.ok(new Set(a.map(i => i.t)).size >= 3, 'مزيج من القوالب الثلاثة');
});

test('كل بند ثلاثة خيارات من السورة نفسها، والصحيح بينها مرة واحدة', () => {
  for (const d of ['2026-12-05', '2026-12-06', '2026-12-07'])
    for (const it of B.session(surah, unit, 'contemplator', d, ctx)) {
      if (it.t === 'VERSE_ORDER') {
        assert.equal(it.ayat.length, 3);
        assert.deepEqual(
          [...it.ayat].sort((x, y) => x - y),
          it.answer
        );
        assert.notDeepEqual(it.ayat, it.answer, 'لا يُعرض مرتباً');
        assert.ok(it.answer[0] >= 1 && it.answer[2] <= 4);
        continue;
      }
      assert.equal(it.options.length, 3);
      assert.equal(new Set(it.options).size, 3);
      assert.ok(it.answer >= 0 && it.answer < 3);
      if (it.t === 'WORD_MEANING') {
        const all = glosses.map(g => g.m);
        assert.ok(it.options.every(o => all.includes(o)));
        assert.equal(it.options[it.answer], glosses[it.a - 1].m);
      }
      if (it.t === 'WHICH_VERSE') {
        assert.equal(it.options[it.answer], ayah.get(S + ':' + it.a));
        assert.ok(it.ayat.every(n => n >= 1 && n <= 17));
        assert.ok(!it.meaning.includes('{'));
      }
    }
});

test('مشتت المعنى لا يكون معنى الكلمة نفسها ولا ما يحتويه', () => {
  const g2 = [...glosses, { a: 2, w: [3], m: 'شمس', text: 'سهم' }, { a: 3, w: [2], m: 'شمس مشرقة وزيادة', text: 'آخر' }];
  const s2 = { ...surah, basair: { ...surah.basair, glosses: g2 } };
  for (let k = 0; k < 40; k++) {
    const it = B.build({ id: 'g:WORD_MEANING:v86-1-1', t: 'WORD_MEANING', a: 1, g: glosses[0] }, s2, 'd' + k, ctx);
    const wrong = it.options.filter((_, i) => i !== it.answer);
    assert.ok(!wrong.includes('شمس مشرقة وزيادة'));
    assert.equal(it.options.filter(o => o === 'شمس').length, 1);
  }
});

test('بعد الإخفاق تُفضَّل بنود لم تُسأل', () => {
  const first = B.session(surah, { ...unit, to: 9, id: B.unitId(S, 1, 9) }, 'contemplator', 'x|0', ctx),
    again = B.session(
      surah,
      { ...unit, to: 9, id: B.unitId(S, 1, 9) },
      'contemplator',
      'x|1',
      ctx,
      first.map(i => i.id)
    );
  const reused = again.filter(i => first.some(f => f.id === i.id)).length;
  assert.ok(reused <= 1, 'تكرار قليل: ' + reused);
});

test('المستكشف بلا صور: لا بنود (استماع و«أشرح بصوتي» بلا درجة)', () => {
  assert.deepEqual(B.session(surah, unit, 'explorer', 'd', ctx), []);
  const withPics = { ...ctx, hasImage: () => true, pictures: { 'night-star': {}, 'rain-clouds': {}, 'sprout-earth': {}, camels: {} } };
  const items = B.session(surah, { id: B.unitId(S, 1, 12), surah: S, from: 1, to: 12 }, 'explorer', 'd', withPics);
  assert.ok(items.length >= 2 && items.every(i => i.t === 'PICK_IMAGE'));
  for (const it of items) assert.equal(it.options[it.answer], surah.basair.pictures[it.a]);
});

test('الاجتياز 4 من 5، والمقطع القصير يحتاج بنوده كلها', () => {
  assert.equal(B.passes(4, 5), true);
  assert.equal(B.passes(3, 5), false);
  assert.equal(B.passes(3, 3), true);
  assert.equal(B.passes(2, 3), false);
  assert.equal(B.passes(0, 0), false);
});

test('ترتيب الآيات يُصحَّح بالترتيب كاملاً', () => {
  const it = { t: 'VERSE_ORDER', answer: [2, 3, 4] };
  assert.equal(B.check(it, [2, 3, 4]), true);
  assert.equal(B.check(it, [3, 2, 4]), false);
  assert.equal(B.check({ t: 'WORD_MEANING', answer: 1 }, 1), true);
});

test('جدول المراجعة من يوم الاجتياز، والإتقان بعد مراجعتين آخرهما بعد 14 يوماً', () => {
  let r = B.afterSession(null, unit, 'contemplator', '2026-12-05', 4, 5);
  assert.equal(r.status, 'passed');
  assert.equal(r.due, '2026-12-06');
  const days = [];
  let d = r.due;
  for (let k = 0; k < 7; k++) {
    r = B.afterReview(r, d, true);
    days.push(r.due);
    d = r.due;
  }
  assert.deepEqual(days, ['2026-12-08', '2026-12-12', '2026-12-19', '2027-01-04', '2027-02-03', '2027-03-05', '2027-06-03']);
  assert.equal(r.gold, true);
  /* الإخفاق يعيد الجدول من يومه */
  const f = B.afterReview(r, '2027-06-03', false);
  assert.equal(f.due, '2027-06-04');
  assert.equal(f.streak, 0);
});

test('لا درع قبل فاصل 14 يوماً', () => {
  let r = B.afterSession(null, unit, 'contemplator', '2026-12-05', 5, 5);
  r = B.afterReview(r, '2026-12-06', true);
  r = B.afterReview(r, '2026-12-08', true);
  r = B.afterReview(r, '2026-12-12', true);
  assert.equal(r.gold, false);
  r = B.afterReview(r, '2026-12-19', true);
  assert.equal(r.gold, false, 'فاصل 7 أيام');
  r = B.afterReview(r, '2027-01-04', true);
  assert.equal(r.gold, true, 'فاصل 16 يوماً بعد مراجعة ناجحة');
});

test('المراجعة المتأخرة لا تتكدّس في يوم واحد', () => {
  let r = B.afterSession(null, unit, 'contemplator', '2026-12-05', 5, 5);
  r = B.afterReview(r, '2026-12-20', true);
  assert.equal(r.due, '2026-12-21');
});

test('المسموع لا يُعد مجتازاً، والإخفاق لا يمحو اجتيازاً سابقاً', () => {
  const l = B.afterSession(null, unit, 'explorer', '2026-12-05', 0, 0);
  assert.equal(l.status, 'listened');
  const p = B.afterSession(null, unit, 'contemplator', '2026-12-05', 5, 5);
  assert.equal(B.afterSession(p, unit, 'contemplator', '2026-12-06', 1, 5).status, 'passed');
  assert.equal(B.afterSession(null, unit, 'contemplator', '2026-12-06', 1, 5).status, 'failed');
});

test('بوابة المراجعة: الأقدم أولاً وثلاثة على الأكثر', () => {
  const units = {};
  for (let k = 1; k <= 5; k++) units['86:' + k + '-' + k] = { status: 'passed', due: '2026-12-0' + k };
  units.x = { status: 'failed', due: '2026-12-01' };
  const g = B.due(units, '2026-12-09');
  assert.equal(g.length, 3);
  assert.deepEqual(
    g.map(x => x.due),
    ['2026-12-01', '2026-12-02', '2026-12-03']
  );
  assert.equal(B.due(units, '2026-11-30').length, 0);
  assert.ok(B.reviewItem(surah, unit, 'contemplator', '2026-12-09', ctx).review);
});

test('الاعتماد يسقط إن تغيّرت البصمة', () => {
  assert.equal(B.approved(surah, [{ surah: 86, hash: '0123456789abcdef', status: 'approved' }]), true);
  assert.equal(B.approved(surah, [{ surah: 86, hash: 'ffffffffffffffff', status: 'approved' }]), false);
  assert.equal(B.approved(surah, [{ surah: 86, hash: '0123456789abcdef', status: 'flagged' }]), false);
  assert.equal(B.approved(surah, []), false);
});

test('الشرح المسجَّل: المطابق ثم المحتوي ثم المتقاطع', () => {
  const audio = [
    { id: 'a', surah: 86, from: 1, to: 10 },
    { id: 'b', surah: 86, from: 3, to: 5 },
    { id: 'c', surah: 86, from: 1, to: 4 },
    { id: 'd', surah: 67, from: 1, to: 4 }
  ];
  assert.equal(B.explainFor(audio, unit).id, 'c');
  assert.equal(
    B.explainFor(
      audio.filter(x => x.id !== 'c'),
      unit
    ).id,
    'a'
  );
  assert.equal(B.explainFor([audio[1]], unit).id, 'b');
  assert.equal(B.explainFor([audio[3]], unit), null);
});

test('عمل الأسبوع يظهر لمقطع يتقاطع معه', () => {
  assert.equal(B.amalFor(surah, [unit]).length, 1);
  assert.equal(B.amalFor(surah, [{ ...unit, from: 5, to: 8 }]).length, 0);
});

test('سطر السجل يطابق قيود الخادم', () => {
  const r = B.logRow('passed', unit, 'contemplator', '2026-12-05', 4, 5, 'n1');
  assert.match(r.id, /^[A-Za-z0-9_-]{8,100}$/);
  assert.deepEqual(
    { ...r, id: 0 },
    { id: 0, day: '2026-12-05', surah: 86, from: 1, to: 4, track: 'contemplator', kind: 'passed', correct: 4, total: 5 }
  );
});

test('فك النص: المفتاح الصحيح يفتحه، والخاطئ يُرفض قبل المحاولة', async () => {
  const hex = 'ab'.repeat(32),
    plain = Buffer.from(JSON.stringify({ v: 1, surahs: [surah] })),
    key = await webcrypto.subtle.importKey('raw', Buffer.from(hex, 'hex'), 'AES-GCM', false, ['encrypt']),
    iv = webcrypto.getRandomValues(new Uint8Array(12)),
    enc = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, gzipSync(plain))),
    blob = {
      v: 1,
      keyId: createHash('sha256')
        .update('tafsir-key-id:' + hex)
        .digest('hex')
        .slice(0, 16),
      iv: Buffer.from(iv).toString('base64'),
      data: Buffer.from(enc).toString('base64')
    };
  assert.equal(await B.keyId(hex), blob.keyId);
  const d = await B.decrypt(blob, hex);
  assert.equal(d.surahs[0].basair.hash, '0123456789abcdef');
  await assert.rejects(B.decrypt(blob, 'cd'.repeat(32)), /لا يطابق/);
  await assert.rejects(B.decrypt(blob, 'xyz'), /لا مفتاح/);
});

test('صورة من مجموعة الجواب لا تكون مشتتاً', () => {
  const pics = { 'night-star': {}, 'lamps-stars': {}, 'rain-clouds': {}, 'sprout-earth': {}, camels: {} },
    groups = { 'night-star': 'night', 'lamps-stars': 'night' },
    c = { ...ctx, hasImage: () => true, pictures: pics, kin: id => groups[id] || null };
  for (let k = 0; k < 30; k++) {
    const it = B.build({ id: 'g:PICK_IMAGE:v86-1', t: 'PICK_IMAGE', a: 1, pic: 'night-star' }, surah, 'd' + k, c);
    assert.ok(it && !it.options.includes('lamps-stars'), JSON.stringify(it?.options));
  }
});

test('الآيات المتطابقة النص: لا تجتمع في الترتيب، ولا تتكرر خياراً، ولا يكون معناها مشتتاً لأختها', () => {
  const dup = new Map(ctx.ayah);
  dup.set(`${S}:2`, ctx.ayah.get(`${S}:3`));
  const c = { ...ctx, ayah: dup },
    u = { id: B.unitId(S, 1, 5), surah: S, from: 1, to: 5 },
    norm = x => x.replace(/[\u064B-\u0652\u0670]/g, '');
  for (let k = 0; k < 30; k++) {
    const o = B.build({ id: 'g:VERSE_ORDER:x', t: 'VERSE_ORDER', a: 1, from: 1, to: 5 }, surah, 'o' + k, c);
    assert.ok(o && !(o.ayat.includes(2) && o.ayat.includes(3)), JSON.stringify(o && o.ayat));
    const w = B.build({ id: `g:WHICH_VERSE:v${S}-5`, t: 'WHICH_VERSE', a: 5 }, surah, 'w' + k, c);
    assert.equal(new Set(w.options.map(norm)).size, w.options.length);
    const m = B.build({ id: `g:VERSE_MEANING:v${S}-3`, t: 'VERSE_MEANING', a: 3 }, surah, 'm' + k, c);
    assert.ok(!m.ayat.includes(2), JSON.stringify(m.ayat));
  }
  const tiny = B.build({ id: 'g:VERSE_ORDER:y', t: 'VERSE_ORDER', a: 1, from: 1, to: 3 }, surah, 'z', c);
  assert.equal(tiny, null, 'لا ترتيب ممكن');
  assert.ok(B.session(surah, u, 'contemplator', 'q', c).length >= 4);
});

test('صورة لها أكثر من مجموعة: لا تكون مشتتاً لأي صورة تشاركها مجموعة', () => {
  const pics = { dawn: {}, 'sun-forenoon': {}, mountains: {}, 'high-sky': {}, camels: {}, 'sprout-earth': {}, 'spring-water': {} },
    groups = { dawn: ['mountain', 'sun'], 'sun-forenoon': ['sky', 'sun'], mountains: 'mountain', 'high-sky': 'sky' },
    c = { ...ctx, hasImage: () => true, pictures: pics, kin: id => groups[id] || null },
    opts = pic => B.build({ id: 'g:PICK_IMAGE:v86-1', t: 'PICK_IMAGE', a: 1, pic }, surah, 'm' + pic, c).options;
  for (let k = 0; k < 20; k++) {
    const sun = B.build({ id: 'g:PICK_IMAGE:v86-1', t: 'PICK_IMAGE', a: 1, pic: 'sun-forenoon' }, surah, 's' + k, c).options;
    assert.ok(!sun.includes('dawn') && !sun.includes('high-sky'), sun.join());
    const mtn = B.build({ id: 'g:PICK_IMAGE:v86-1', t: 'PICK_IMAGE', a: 1, pic: 'mountains' }, surah, 'n' + k, c).options;
    assert.ok(!mtn.includes('dawn'), mtn.join());
  }
  assert.ok(opts('camels').length === 3);
});

test('بيان الصور: لكل صورة ملفها ومصدرها ورخصتها ومجموعتها، والملف موجود', () => {
  const fs = require('node:fs'),
    vm = require('node:vm'),
    ctx2 = {};
  vm.runInNewContext(fs.readFileSync(__dirname + '/../dist/basair-images.js', 'utf8'), ctx2);
  const m = ctx2.RQ_BASAIR_IMAGES,
    sw = fs.readFileSync(__dirname + '/../dist/sw.js', 'utf8');
  assert.ok(Object.keys(m).length >= 12);
  for (const [id, v] of Object.entries(m)) {
    assert.equal(v.file, id + '.webp');
    assert.ok(fs.existsSync(__dirname + '/../dist/basair-img/' + v.file), v.file);
    assert.match(v.source, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    assert.match(v.license, /^(CC0|Public domain|CC BY(-SA)? [0-9.]+)$/);
    assert.ok(v.by && v.group);
    assert.ok(sw.includes(`'./basair-img/${v.file}'`), 'في ذاكرة العمل دون اتصال: ' + v.file);
  }
});

/* ===== 0.24: نتائج المراجعة المستقلة ===== */
test('مشتتات الكلمة: لا معنى من مجموعتها، ولا معنى يتداخل معها أو يحتوي الكلمة نفسها', () => {
  const gl = [
    { a: 1, w: [2], m: 'بالنجم الذي يطرق ليلاً', text: 'وٱلطارق', k: 'k0' },
    { a: 2, w: [4], m: 'النجم العظيم', text: 'ٱلطارق', k: 'k0' },
    { a: 3, w: [2], m: 'يثقب السماء بضيائه', text: 'ٱلثاقب', k: 'k0' },
    { a: 4, w: [3], m: 'أسرة عالية', text: 'مرفوعة' },
    { a: 5, w: [1], m: 'مرتفعة المكان', text: 'عالية' },
    ...glosses.slice(5)
  ];
  const s2 = { ...surah, basair: { ...surah.basair, glosses: gl } };
  for (let k = 0; k < 40; k++) {
    const it = B.build({ id: 'g:WORD_MEANING:v86-1-2', t: 'WORD_MEANING', a: 1, g: gl[0] }, s2, 'd' + k, ctx);
    assert.ok(!it.options.includes('النجم العظيم') && !it.options.includes('يثقب السماء بضيائه'), it.options.join(' | '));
    const it2 = B.build({ id: 'g:WORD_MEANING:v86-5-1', t: 'WORD_MEANING', a: 5, g: gl[4] }, s2, 'd' + k, ctx);
    assert.ok(!it2.options.includes('أسرة عالية'), 'معنى يحتوي الكلمة «عالية» نفسها: ' + it2.options.join(' | '));
  }
});

test('البنود المعكوسة: المعنى ← الكلمة، والآية ← المعنى، صحيحة الجواب', () => {
  const specs = B.pool(surah, unit, 'contemplator', ctx);
  assert.ok(specs.some(x => x.t === 'MEANING_WORD') && specs.some(x => x.t === 'VERSE_MEANING'));
  for (const sp of specs.filter(x => x.t === 'MEANING_WORD' || x.t === 'VERSE_MEANING')) {
    const it = B.build(sp, surah, 'd', ctx);
    assert.equal(it.options.length, 3);
    assert.equal(new Set(it.options).size, 3);
    if (it.t === 'MEANING_WORD') assert.equal(it.options[it.answer], glosses[it.a - 1].text);
    else assert.equal(it.options[it.answer], B.meaningOf(surah, it.a));
  }
});

test('المقطع الفاشل يُعاد ببنود لم تُسأل، ولا يتكرر «رتّب الآيات»', () => {
  const u = { id: B.unitId(S, 1, 3), surah: S, from: 1, to: 3 },
    first = B.session(surah, u, 'contemplator', '2026-12-05|0', ctx),
    again = B.session(
      surah,
      u,
      'contemplator',
      '2026-12-06|1',
      ctx,
      first.map(i => i.id)
    );
  assert.equal(again.length, 5);
  assert.equal(again.filter(i => first.some(f => f.id === i.id)).length, 0, 'لا بند مكرر');
});

test('وجها المعنى الواحد لا يجتمعان في جلسة، فالأول لا يكشف جواب الثاني', () => {
  const src = id => id.replace(/^g:(WORD_MEANING|MEANING_WORD):/, 'g:').replace(/^g:(WHICH_VERSE|VERSE_MEANING):/, 'a:');
  for (let k = 0; k < 40; k++) {
    const ids = B.session(surah, unit, 'contemplator', 'w' + k, ctx).map(i => i.id);
    assert.equal(ids.length, 5);
    assert.equal(new Set(ids.map(src)).size, 5, ids.join(' '));
  }
  const tiny = { id: B.unitId(S, 1, 1), surah: S, from: 1, to: 1 };
  assert.equal(B.session(surah, tiny, 'contemplator', 'w', ctx).length, 4, 'البنك الصغير يبقى كاملاً');
});

test('الآية المستثناة (quiet) لا تدخل الأسئلة المولّدة ولا مشتتاتها', () => {
  const s2 = { ...surah, basair: { ...surah.basair, quiet: [2] } };
  for (let k = 0; k < 20; k++)
    for (const it of B.session(s2, unit, 'contemplator', 'q' + k, ctx)) {
      if (it.t !== 'VERSE_ORDER') assert.notEqual(it.a, 2);
      if (it.t === 'WHICH_VERSE' || it.t === 'VERSE_MEANING') assert.ok(!it.ayat.includes(2));
      if (it.t === 'WORD_MEANING') assert.ok(!it.options.includes(glosses[1].m));
    }
});

test('البوابة تستبعد ما لا يُفتح قبل الاقتطاع', () => {
  const units = {};
  for (let k = 1; k <= 4; k++) units['86:' + k + '-' + k] = { surah: k < 4 ? 87 : 67, status: 'passed', due: '2026-12-0' + k };
  const g = B.due(units, '2026-12-09', r => r.surah === 67);
  assert.deepEqual(
    g.map(x => x.id),
    ['86:4-4']
  );
  assert.equal(B.due(units, '2026-12-09', () => true, Infinity).length, 4);
});

test('معرّف السجل يحمل الطفل، فلا يتطابق سطرا الكبيرين', () => {
  const a = B.logRow('passed', unit, 'contemplator', '2026-12-05', 4, 5, '1', 'c1'),
    b = B.logRow('passed', unit, 'contemplator', '2026-12-05', 4, 5, '1', 'c2');
  assert.notEqual(a.id, b.id);
  assert.match(a.id, /^bx-c1-86-/);
});
