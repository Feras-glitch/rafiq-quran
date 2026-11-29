/* بصائر (البناء 34، قرارات 29 نوفمبر 2026): نواة صافية بلا واجهة ولا شبكة. تفك نص التفسير ومحتوى الأنشطة بمفتاح الخادم، وتولّد بنود المقطع
   بحتمية (البذرة معرّف البند مع اليوم)، وتحسب الاجتياز (4 من 5 من المحاولة الأولى) وجدول المراجعة (1 و3 و7 و14 و30 و60 و90 يوماً بعد الاجتياز)
   والإتقان (مراجعتان ناجحتان متتاليتان، آخرهما بعد 14 يوماً فأكثر من سابقتها). المشتتات من السورة نفسها وحدها. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQBasair = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const INTERVALS = Object.freeze([1, 3, 7, 14, 30, 60, 90]),
    ITEMS = 5,
    GATE = 3,
    OPTIONS = 3,
    EXPLAIN_SECONDS = 30;
  /* المساران (معتمد 2): الكبيران متدبّران، والأصغر مستكشف. المعرّفات وحدها، بلا أسماء */
  const TRACKS = Object.freeze({ c1: 'contemplator', c2: 'contemplator', c3: 'explorer' });
  const trackOf = child => TRACKS[child] || null;

  const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
  function normalize(s) {
    return String(s ?? '')
      .replace(MARKS, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[^ء-ي0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  const plain = t => String(t ?? '').replace(/[{}]/g, '');

  /* مولّد حتمي: xmur3 للبذرة ثم mulberry32 */
  function rng(seed) {
    let h = 1779033703 ^ String(seed).length;
    for (const ch of String(seed)) {
      h = Math.imul(h ^ ch.codePointAt(0), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    let a = h >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* نص الآية من كلمات المصحف [id, surah, ayah, pos, text]؛ آخر كلمة في الآية رقمها فتُترك */
  function ayahIndex(words) {
    const m = new Map();
    for (const w of words || []) {
      if (/^[٠-٩0-9]+$/.test(w[4])) continue;
      const k = w[1] + ':' + w[2];
      m.set(k, (m.has(k) ? m.get(k) + ' ' : '') + w[4]);
    }
    return m;
  }

  function day(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) throw Error('يوم غير صالح');
    return d;
  }
  function plusDays(d, n) {
    const t = new Date(day(d) + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    return Math.round((Date.parse(day(b) + 'T00:00:00Z') - Date.parse(day(a) + 'T00:00:00Z')) / 86400000);
  }

  /* فك النص: AES-256-GCM ثم gzip. المعرّف يطابق المفتاح قبل المحاولة */
  const hexBytes = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
  const b64Bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function keyId(hex) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tafsir-key-id:' + hex));
    return [...new Uint8Array(d)]
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 16);
  }
  async function decrypt(blob, hex) {
    if (!blob || blob.v !== 1 || !/^[0-9a-f]{64}$/.test(String(hex))) throw Error('لا مفتاح صالحاً للنص');
    if ((await keyId(hex)) !== blob.keyId) throw Error('المفتاح لا يطابق هذه النسخة من النص');
    const key = await crypto.subtle.importKey('raw', hexBytes(hex), 'AES-GCM', false, ['decrypt']);
    const gz = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64Bytes(blob.iv) }, key, b64Bytes(blob.data));
    const text = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const data = JSON.parse(text);
    if (!data || data.v !== 1 || !Array.isArray(data.surahs)) throw Error('نص غير متوقع');
    return data;
  }

  /* الاعتماد (معتمد 8): آية أو المربي، سورةً سورة. يسقط إن تغيّر المحتوى بعده (البصمة) */
  function approved(s, reviews) {
    if (!s?.basair?.hash) return false;
    const r = (reviews || []).find(x => +x.surah === s.s);
    return !!r && r.status === 'approved' && r.hash === s.basair.hash;
  }

  const meaningOf = (s, a) => {
    const v = s.verses.find(x => x.n === a);
    return v ? plain(v.t) : '';
  };

  /* بنك البنود لمقطع: المعرّفات من القالب ومفتاح المصدر، فلا تتغير بين النسخ */
  function pool(s, unit, track, ctx = {}) {
    const b = s.basair || {},
      inRange = a => a >= unit.from && a <= unit.to,
      out = [];
    if (track === 'contemplator') {
      for (const g of b.glosses || [])
        if (inRange(g.a)) out.push({ id: `g:WORD_MEANING:v${s.s}-${g.a}-${g.w.join('.')}`, t: 'WORD_MEANING', a: g.a, g });
      for (let a = unit.from; a <= unit.to; a++)
        if (meaningOf(s, a) && ctx.ayah?.has(s.s + ':' + a)) out.push({ id: `g:WHICH_VERSE:v${s.s}-${a}`, t: 'WHICH_VERSE', a });
      if (unit.to - unit.from + 1 >= 3)
        out.push({ id: `g:VERSE_ORDER:v${s.s}-${unit.from}-${unit.to}`, t: 'VERSE_ORDER', a: unit.from, from: unit.from, to: unit.to });
    } else if (track === 'explorer') {
      for (let a = unit.from; a <= unit.to; a++) {
        const pic = b.pictures?.[a];
        if (pic && b.visual?.[a] === 'free' && ctx.hasImage?.(pic)) out.push({ id: `g:PICK_IMAGE:v${s.s}-${a}`, t: 'PICK_IMAGE', a, pic });
      }
    }
    return out;
  }

  /* يبني البند من مواصفته: سؤال وثلاثة خيارات من السورة نفسها، مرتبة بالبذرة */
  function build(spec, s, seed, ctx = {}) {
    const rand = rng(spec.id + '|' + seed),
      b = s.basair || {};
    if (spec.t === 'WORD_MEANING') {
      const own = normalize(spec.g.text),
        right = normalize(spec.g.m),
        seen = new Set([right]),
        wrong = [];
      /* الأقرب من موضع الكلمة أولاً (أقرب إلى سياقها)، ثم بالبذرة */
      const near = g => Math.min(Math.ceil(Math.abs(g.a - spec.a) / 3), 4);
      for (const g of shuffle(b.glosses || [], rand).sort((x, y) => near(x) - near(y))) {
        const m = normalize(g.m);
        if (normalize(g.text) === own || seen.has(m) || m.includes(right) || right.includes(m)) continue;
        seen.add(m);
        wrong.push(g.m);
        if (wrong.length === OPTIONS - 1) break;
      }
      if (wrong.length < OPTIONS - 1) return null;
      const options = shuffle([spec.g.m, ...wrong], rand);
      return {
        id: spec.id,
        t: spec.t,
        surah: s.s,
        a: spec.a,
        w: spec.g.w,
        word: spec.g.text,
        ask: 'ما معنى هذه الكلمة؟',
        options,
        answer: options.indexOf(spec.g.m)
      };
    }
    if (spec.t === 'WHICH_VERSE') {
      const own = ctx.ayah.get(s.s + ':' + spec.a),
        right = normalize(own),
        meaning = normalize(meaningOf(s, spec.a)),
        cand = [];
      for (const v of s.verses)
        if (v.n && v.n !== spec.a && ctx.ayah.has(s.s + ':' + v.n)) {
          const t = ctx.ayah.get(s.s + ':' + v.n);
          if (normalize(t) === right || normalize(plain(v.t)) === meaning) continue;
          cand.push({ n: v.n, t, near: Math.abs(v.n - spec.a) });
        }
      /* الأقرب أولاً، ثم بالبذرة: المشتت من جوار الآية أصعب وأعدل من آية بعيدة */
      const near = shuffle(cand, rand).sort((x, y) => Math.min(x.near, 4) - Math.min(y.near, 4));
      if (near.length < OPTIONS - 1) return null;
      const opts = shuffle([{ n: spec.a, t: own }, ...near.slice(0, OPTIONS - 1)], rand);
      return {
        id: spec.id,
        t: spec.t,
        surah: s.s,
        a: spec.a,
        ask: 'أي آية تقول هذا المعنى؟',
        meaning: meaningOf(s, spec.a),
        options: opts.map(o => o.t),
        ayat: opts.map(o => o.n),
        answer: opts.findIndex(o => o.n === spec.a)
      };
    }
    if (spec.t === 'VERSE_ORDER') {
      /* ثلاث آيات متتالية من المقطع، يرتبها الطفل */
      const start = spec.from + Math.floor(rand() * (spec.to - spec.from - 1)),
        ayat = [start, start + 1, start + 2];
      if (ayat.some(a => !ctx.ayah.has(s.s + ':' + a))) return null;
      let order = shuffle(ayat, rand);
      if (order.every((a, i) => a === ayat[i])) order = [order[1], order[0], ...order.slice(2)];
      return {
        id: spec.id,
        t: spec.t,
        surah: s.s,
        a: ayat[0],
        ask: 'رتّب الآيات كما في المصحف',
        ayat: order,
        options: order.map(a => ctx.ayah.get(s.s + ':' + a)),
        answer: ayat
      };
    }
    if (spec.t === 'PICK_IMAGE') {
      /* صورة من مجموعة الجواب (سماء الليل، الأرض الخضراء، …) لا تكون مشتتاً: تشبهه فتُربك الصغير */
      const kin = ctx.kin || (() => null),
        near = p => p !== spec.pic && ctx.hasImage?.(p) && !(kin(p) && kin(p) === kin(spec.pic)),
        others = [...new Set(Object.values(b.pictures || {}))].filter(near),
        extra = Object.keys(ctx.pictures || {}).filter(p => near(p) && !others.includes(p)),
        wrong = [...shuffle(others, rand), ...shuffle(extra, rand)].slice(0, OPTIONS - 1);
      if (wrong.length < OPTIONS - 1) return null;
      const options = shuffle([spec.pic, ...wrong], rand);
      return {
        id: spec.id,
        t: spec.t,
        surah: s.s,
        a: spec.a,
        ask: 'اسمع الآية، واختر الصورة التي تناسبها',
        options,
        answer: options.indexOf(spec.pic)
      };
    }
    return null;
  }

  /* بنود الجلسة الخمسة (معتمد 1): مزيج يبدأ بقالب من كل نوع ثم يكمل بالبذرة. بعد إخفاق يُفضَّل ما لم يُسأل في المحاولة السابقة (معتمد ب 10) */
  function session(s, unit, track, seed, ctx = {}, avoid = []) {
    const specs = pool(s, unit, track, ctx),
      rand = rng(unit.id + '|' + seed),
      fresh = shuffle(specs, rand).sort((x, y) => avoid.includes(x.id) - avoid.includes(y.id)),
      picked = [],
      types = new Set();
    for (const sp of fresh)
      if (!types.has(sp.t)) {
        const it = build(sp, s, seed, ctx);
        if (it) {
          picked.push(it);
          types.add(sp.t);
        }
      }
    for (const sp of fresh) {
      if (picked.length >= ITEMS) break;
      if (picked.some(p => p.id === sp.id)) continue;
      const it = build(sp, s, seed, ctx);
      if (it) picked.push(it);
    }
    return shuffle(picked.slice(0, ITEMS), rand);
  }

  /* الاجتياز (معتمد 14): 4 من 5 من المحاولة الأولى. مقطع بنوده أقل من خمسة يحتاجها كلها */
  const need = total => (total >= ITEMS ? ITEMS - 1 : total);
  const passes = (correct, total) => total > 0 && correct >= need(total);
  function check(item, answer) {
    if (item.t === 'VERSE_ORDER')
      return Array.isArray(answer) && answer.length === item.answer.length && answer.every((a, i) => a === item.answer[i]);
    return answer === item.answer;
  }

  /* سجل المقطع على الجهاز: status passed | listened | failed، والمراجعة من يوم الاجتياز */
  function afterSession(rec, unit, track, d, correct, total) {
    const r = { ...(rec || {}), surah: unit.surah, from: unit.from, to: unit.to, track, attempts: (rec?.attempts || 0) + 1, last: day(d) };
    if (!total) return { ...r, status: rec?.status === 'passed' ? 'passed' : 'listened', heardDay: d };
    if (passes(correct, total)) {
      if (rec?.status === 'passed') return r;
      return { ...r, status: 'passed', since: d, step: 0, due: plusDays(d, INTERVALS[0]), streak: 0, reviewed: null, gold: !!rec?.gold };
    }
    return { ...r, status: rec?.status === 'passed' ? 'passed' : 'failed' };
  }
  function afterReview(rec, d, ok) {
    if (!rec || rec.status !== 'passed') return rec;
    const gap = rec.reviewed ? daysBetween(rec.reviewed, d) : daysBetween(rec.since, d);
    if (!ok) return { ...rec, since: d, step: 0, due: plusDays(d, INTERVALS[0]), streak: 0, reviewed: d };
    /* بعد آخر الفواصل (90 يوماً) تبقى المراجعة كل 90 يوماً من آخر مراجعة */
    const streak = (rec.streak || 0) + 1,
      gold = !!rec.gold || (streak >= 2 && gap >= 14),
      next = rec.step + 1;
    if (next >= INTERVALS.length) return { ...rec, due: plusDays(d, INTERVALS.at(-1)), streak, reviewed: d, gold };
    const at = plusDays(rec.since, INTERVALS[next]),
      soon = plusDays(d, 1);
    return { ...rec, step: next, due: at < soon ? soon : at, streak, reviewed: d, gold };
  }
  /* بوابة المراجعة (معتمد ب 9): المستحق من المقاطع المجتازة، الأقدم أولاً، ثلاثة على الأكثر */
  function due(units, d) {
    return Object.entries(units || {})
      .filter(([, r]) => r.status === 'passed' && r.due && r.due <= d)
      .sort((x, y) => (x[1].due < y[1].due ? -1 : x[1].due > y[1].due ? 1 : x[0] < y[0] ? -1 : 1))
      .slice(0, GATE)
      .map(([id, r]) => ({ id, ...r }));
  }
  function reviewItem(s, unit, track, d, ctx) {
    const specs = pool(s, unit, track, ctx);
    for (const sp of shuffle(specs, rng(unit.id + '|' + d + '|review'))) {
      const it = build(sp, s, d + '|review', ctx);
      if (it) return { ...it, review: true };
    }
    return null;
  }

  /* الشرح المسجَّل لمقطع: المطابق أولاً، ثم ما يحتويه، ثم ما يتقاطع معه */
  function explainFor(audio, unit) {
    const same = (audio || []).filter(x => +x.surah === unit.surah && x.from <= unit.to && x.to >= unit.from);
    const rank = x => (x.from === unit.from && x.to === unit.to ? 0 : x.from <= unit.from && x.to >= unit.to ? 1 : 2);
    return same.sort((x, y) => rank(x) - rank(y) || x.from - y.from)[0] || null;
  }

  /* عمل الأسبوع (معتمد 13): ما يتقاطع مع مقاطع الطفل */
  function amalFor(s, units) {
    return (s?.basair?.amal || []).filter(m => units.some(u => u.surah === s.s && m.ayat[0] <= u.to && m.ayat[1] >= u.from));
  }

  const unitId = (surah, from, to) => `${surah}:${from}-${to}`;
  function logRow(kind, unit, track, d, correct = 0, total = 0, nonce = '') {
    const id = ('bx-' + unit.surah + '-' + unit.from + '-' + unit.to + '-' + d.replace(/-/g, '') + '-' + kind + '-' + nonce)
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 100);
    return { id, day: day(d), surah: unit.surah, from: unit.from, to: unit.to, track, kind, correct, total };
  }

  return {
    INTERVALS,
    ITEMS,
    GATE,
    OPTIONS,
    EXPLAIN_SECONDS,
    trackOf,
    normalize,
    plain,
    rng,
    shuffle,
    ayahIndex,
    plusDays,
    daysBetween,
    keyId,
    decrypt,
    approved,
    meaningOf,
    pool,
    build,
    session,
    need,
    passes,
    check,
    afterSession,
    afterReview,
    due,
    reviewItem,
    explainFor,
    amalFor,
    unitId,
    logRow
  };
});
