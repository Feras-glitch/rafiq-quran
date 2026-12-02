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
  /* 0.24 (المراجعة المستقلة 4): كلمات المعنى بلا السوابق (و ف ب ل ك ال) ولا الكلمات الوظيفية. معنيان يتداخلان في كلمة،
     أو معنى يحتوي الكلمة المسؤول عنها نفسها، لا يكون أحدهما مشتتاً للآخر */
  const STOP = new Set([
    'الذي',
    'التي',
    'الذين',
    'علي',
    'عن',
    'في',
    'من',
    'ما',
    'لا',
    'هو',
    'هي',
    'ذات',
    'ذي',
    'قد',
    'كان',
    'الي',
    'بعد',
    'قبل',
    'غير',
    'كل',
    'او',
    'ان',
    'لم',
    'لن'
  ]);
  function stems(t) {
    return normalize(t)
      .split(' ')
      .map(w => (w.length > 3 && /^[وفبلك]/.test(w) ? w.slice(1) : w))
      .map(w => (w.length > 4 && w.startsWith('ال') ? w.slice(2) : w))
      .filter(w => w.length >= 3 && !STOP.has(w));
  }
  const overlap = (xs, ys) => xs.some(x => ys.some(y => x.includes(y) || y.includes(x)));
  const quiet = (s, a) => (s.basair?.quiet || []).includes(a);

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
      /* 0.24 (المراجعة 3): لكل قالب وجهان، فيتسع البنك ويُعاد المقطع الفاشل بأسئلة أخرى: الكلمة ← معناها ومعناها ← الكلمة، والمعنى ← آيته والآية ← معناها */
      for (const g of b.glosses || [])
        if (inRange(g.a) && !quiet(s, g.a)) {
          out.push({ id: `g:WORD_MEANING:v${s.s}-${g.a}-${g.w.join('.')}`, t: 'WORD_MEANING', a: g.a, g });
          out.push({ id: `g:MEANING_WORD:v${s.s}-${g.a}-${g.w.join('.')}`, t: 'MEANING_WORD', a: g.a, g });
        }
      for (let a = unit.from; a <= unit.to; a++)
        if (meaningOf(s, a) && ctx.ayah?.has(s.s + ':' + a) && !quiet(s, a)) {
          out.push({ id: `g:WHICH_VERSE:v${s.s}-${a}`, t: 'WHICH_VERSE', a });
          out.push({ id: `g:VERSE_MEANING:v${s.s}-${a}`, t: 'VERSE_MEANING', a });
        }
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
    /* مشتتات الكلمة ومعناها: من معاني السورة نفسها، الأقرب من موضع الكلمة أولاً، بلا معنى من مجموعتها (k) ولا معنى يتداخل معها */
    const glossOptions = () => {
      const near = g => Math.min(Math.ceil(Math.abs(g.a - spec.a) / 3), 4),
        mine = [...stems(spec.g.m), ...stems(spec.g.text)],
        seenM = new Set([normalize(spec.g.m)]),
        seenW = new Set([normalize(spec.g.text)]),
        wrong = [];
      for (const g of shuffle(b.glosses || [], rand).sort((x, y) => near(x) - near(y))) {
        const m = normalize(g.m),
          w = normalize(g.text);
        if (g === spec.g || seenM.has(m) || seenW.has(w) || quiet(s, g.a)) continue;
        if (spec.g.k && g.k === spec.g.k) continue;
        if (overlap(mine, [...stems(g.m), ...stems(g.text)])) continue;
        seenM.add(m);
        seenW.add(w);
        wrong.push(g);
        if (wrong.length === OPTIONS - 1) break;
      }
      return wrong.length < OPTIONS - 1 ? null : shuffle([spec.g, ...wrong], rand);
    };
    if (spec.t === 'WORD_MEANING') {
      const gs = glossOptions();
      if (!gs) return null;
      const options = gs.map(g => g.m);
      return {
        id: spec.id,
        t: spec.t,
        surah: s.s,
        a: spec.a,
        w: spec.g.w,
        word: spec.g.text,
        ask: 'ما معنى هذه الكلمة؟',
        options,
        answer: gs.indexOf(spec.g)
      };
    }
    if (spec.t === 'MEANING_WORD') {
      const gs = glossOptions();
      if (!gs) return null;
      return {
        id: spec.id,
        t: spec.t,
        surah: s.s,
        a: spec.a,
        w: spec.g.w,
        meaning: spec.g.m,
        ask: 'أي كلمة معناها:',
        options: gs.map(g => g.text),
        answer: gs.indexOf(spec.g)
      };
    }
    if (spec.t === 'VERSE_MEANING') {
      /* البناء 41: آية نصها كنص الآية المسؤولة («ويل يومئذ للمكذبين») لا يكون معناها مشتتاً، فالنص المعروض واحد */
      const own = normalize(meaningOf(s, spec.a)),
        text = a => normalize(ctx.ayah?.get(s.s + ':' + a) || ''),
        ownText = text(spec.a),
        cand = [];
      for (const v of s.verses)
        if (v.n && v.n !== spec.a && !quiet(s, v.n) && normalize(plain(v.t)) !== own && !(ownText && text(v.n) === ownText))
          cand.push({ n: v.n, m: plain(v.t), near: Math.abs(v.n - spec.a) });
      const near = shuffle(cand, rand).sort((x, y) => Math.min(x.near, 4) - Math.min(y.near, 4));
      if (near.length < OPTIONS - 1 || !ctx.ayah?.has(s.s + ':' + spec.a)) return null;
      const opts = shuffle([{ n: spec.a, m: meaningOf(s, spec.a) }, ...near.slice(0, OPTIONS - 1)], rand);
      return {
        id: spec.id,
        t: spec.t,
        surah: s.s,
        a: spec.a,
        ask: 'ما معنى هذه الآية؟',
        options: opts.map(o => o.m),
        ayat: opts.map(o => o.n),
        answer: opts.findIndex(o => o.n === spec.a)
      };
    }
    if (spec.t === 'WHICH_VERSE') {
      const own = ctx.ayah.get(s.s + ':' + spec.a),
        right = normalize(own),
        meaning = normalize(meaningOf(s, spec.a)),
        seen = new Set([right]),
        cand = [];
      for (const v of s.verses)
        if (v.n && v.n !== spec.a && !quiet(s, v.n) && ctx.ayah.has(s.s + ':' + v.n)) {
          const t = ctx.ayah.get(s.s + ':' + v.n);
          /* البناء 41: لا تتكرر آية بنصها بين الخيارات */
          if (seen.has(normalize(t)) || normalize(plain(v.t)) === meaning) continue;
          seen.add(normalize(t));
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
      /* ثلاث آيات متتالية من المقطع، يرتبها الطفل. البناء 41: لا تجتمع فيها آيتان بنص واحد، فلا يُعرف ترتيبهما */
      const starts = [];
      for (let a = spec.from; a + 2 <= spec.to; a++) {
        const run = [a, a + 1, a + 2];
        if (run.every(x => ctx.ayah.has(s.s + ':' + x)) && new Set(run.map(x => normalize(ctx.ayah.get(s.s + ':' + x)))).size === 3)
          starts.push(a);
      }
      if (!starts.length) return null;
      const start = starts[Math.floor(rand() * starts.length)],
        ayat = [start, start + 1, start + 2];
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
      /* البناء 40: للصورة مجموعة أو أكثر (الفجر يشبه الجبال ويشبه الشمس)؛ تُستبعد إن اشتركت مع الجواب في واحدة */
      const kin = p => [].concat((ctx.kin && ctx.kin(p)) || []),
        near = p => p !== spec.pic && ctx.hasImage?.(p) && !kin(p).some(g => kin(spec.pic).includes(g)),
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
      /* avoid: ما سُئل من قبل، الأقدم أولاً: ما لم يُسأل قط أولاً، ثم الأقدم سؤالاً (المراجعة 3) */
      rank = id => avoid.lastIndexOf(id),
      fresh = shuffle(specs, rand).sort((x, y) => rank(x.id) - rank(y.id)),
      picked = [],
      types = new Set(),
      /* البناء 39: وجها المعنى الواحد (الكلمة ← معناها ومعناها ← الكلمة، والمعنى ← آيته والآية ← معناها) لا يجتمعان في جلسة، فالأول يكشف جواب الثاني. يجتمعان فقط إن لم يكفِ البنك */
      src = sp => (sp.g ? `g${sp.a}-${sp.g.w.join('.')}` : sp.t === 'WHICH_VERSE' || sp.t === 'VERSE_MEANING' ? `a${sp.a}` : sp.id),
      used = new Set(),
      take = sp => {
        const it = build(sp, s, seed, ctx);
        if (it) {
          picked.push(it);
          types.add(sp.t);
          used.add(src(sp));
        }
      };
    /* قالب من كل نوع، مما لم يُسأل قط؛ ثم الإكمال بالترتيب (ما لم يُسأل، ثم الأقدم) */
    for (const sp of fresh.filter(x => rank(x.id) < 0)) if (!types.has(sp.t) && !used.has(src(sp))) take(sp);
    for (const strict of [true, false])
      for (const sp of fresh) {
        if (picked.length >= ITEMS) break;
        if (picked.some(p => p.id === sp.id) || (strict && used.has(src(sp)))) continue;
        take(sp);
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
  /* بوابة المراجعة (معتمد ب 9): المستحق من المقاطع المجتازة، الأقدم أولاً، ثلاثة على الأكثر.
     ok يستبعد ما لا يُفتح (سورة سقط اعتمادها، أو مقطع لا يُبنى له بند) قبل الاقتطاع، فلا تنسدّ البوابة (المراجعة 9) */
  function due(units, d, ok = () => true, limit = GATE) {
    return Object.entries(units || {})
      .filter(([, r]) => r.status === 'passed' && r.due && r.due <= d)
      .sort((x, y) => (x[1].due < y[1].due ? -1 : x[1].due > y[1].due ? 1 : x[0] < y[0] ? -1 : 1))
      .map(([id, r]) => ({ id, ...r }))
      .filter(ok)
      .slice(0, limit);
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
  function logRow(kind, unit, track, d, correct = 0, total = 0, nonce = '', child = '') {
    const id = (
      'bx-' +
      (child ? child + '-' : '') +
      unit.surah +
      '-' +
      unit.from +
      '-' +
      unit.to +
      '-' +
      d.replace(/-/g, '') +
      '-' +
      kind +
      '-' +
      nonce
    )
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
