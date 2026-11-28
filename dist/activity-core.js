/* Optional practice only. Never emits learning, review or mastery events. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQActivity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function wholeRuns(data, surah, task) {
    if (data?.metadata?.edition !== 'qpc-v2-1421h' || !Array.isArray(data.words)) throw Error('بيانات المصحف غير متاحة للنشاط.');
    if (
      !Number.isInteger(surah) ||
      surah < 67 ||
      surah > 114 ||
      !Number.isInteger(task?.fromAyah) ||
      !Number.isInteger(task?.toAyah) ||
      task.fromAyah < 1 ||
      task.toAyah < task.fromAyah
    )
      throw Error('نطاق نشاط غير صالح.');
    const study = task.study;
    if (
      study &&
      (study.edition !== data.metadata.edition ||
        !Number.isInteger(study.fromWord) ||
        !Number.isInteger(study.toWord) ||
        study.fromWord > study.toWord)
    )
      throw Error('مرجع النشاط لا يطابق المصحف.');
    const grouped = new Map();
    for (const w of data.words)
      if (w[1] === surah && w[2] >= task.fromAyah && w[2] <= task.toAyah) {
        if (!grouped.has(w[2])) grouped.set(w[2], []);
        grouped.get(w[2]).push(w);
      }
    const eligible = [...grouped]
      .sort((a, b) => a[0] - b[0])
      .filter(([, ws]) => !study || ws.every(w => w[0] >= study.fromWord && w[0] <= study.toWord));
    // Require a contiguous group of whole verses; never widen a partial-line task.
    const runs = [];
    for (const row of eligible) {
      if (!runs.length || row[0] !== runs.at(-1).at(-1)[0] + 1) runs.push([]);
      runs.at(-1).push(row);
    }
    // Connected units (e.g. 107:4-5) are one item: an ayah of a unit is never shown, ordered or recalled alone. A unit only partly inside the task is dropped.
    const units = Array.isArray(data.units?.items) ? data.units.items.filter(u => u.surah === surah) : [];
    return runs
      .map(run => {
        const out = [];
        for (let i = 0; i < run.length; i++) {
          const u = units.find(u => run[i][0] >= u.from && run[i][0] <= u.to);
          if (!u) {
            out.push(run[i]);
            continue;
          }
          if (run[i][0] !== u.from) continue;
          const span = run.slice(i, i + (u.to - u.from + 1));
          if (span.length !== u.to - u.from + 1 || span.at(-1)[0] !== u.to) continue;
          out.push([u.from, span.flatMap(r => r[1]), u.to]);
          i += span.length - 1;
        }
        return out;
      })
      .filter(r => r.length);
  }
  const verseText = v =>
    v.words
      .filter(w => !/^[٠-٩]+$/.test(w[4]))
      .map(w => w[4])
      .join(' ');
  // Identical ayat (e.g. 109:3 and 109:5, the refrain of 77) are the same answer: compare by text, never by number alone.
  function sameText(verses, a, b) {
    const x = verses.find(v => v.ayah === a),
      y = verses.find(v => v.ayah === b);
    return !!x && !!y && verseText(x) === verseText(y);
  }
  // A16 (0.43): long portions are played in windows that rotate over the whole portion (start, middle and end equally likely),
  // instead of always the first verses. Windows never split a connected unit: they are taken from whole runs only.
  function draw(random) {
    const r = random();
    if (!Number.isFinite(r) || r < 0 || r >= 1) throw Error('تعذر تجهيز النشاط.');
    return r;
  }
  function windowOf(list, size, random) {
    if (list.length <= size) return list;
    const starts = [];
    for (let i = 0; i <= list.length - size; i += size) starts.push(i);
    if (starts.at(-1) !== list.length - size) starts.push(list.length - size);
    const at = starts[Math.floor(draw(random) * starts.length)];
    return list.slice(at, at + size);
  }
  function round(data, surah, task, random = Math.random) {
    const runs = wholeRuns(data, surah, task).filter(r => r.length >= 2),
      run = runs.length > 1 ? runs[Math.floor(draw(random) * runs.length)] : runs[0];
    if (!run) return null;
    const verses = windowOf(run, 6, random).map(([ayah, ws]) => ({ ayah, words: ws.map(w => w.slice()) })),
      options = verses.map(v => v.ayah);
    for (let i = options.length - 1; i > 0; i--) {
      const r = random();
      if (!Number.isFinite(r) || r < 0 || r >= 1) throw Error('تعذر تجهيز النشاط.');
      const j = Math.floor(r * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    // A shuffled deck must not accidentally display the answer in order.
    if (options.every((a, i) => a === verses[i].ayah)) options.push(options.shift());
    return { surah, verses, options, chosen: [], hint: false, message: '' };
  }
  // Only tapped cards are used up: with identical ayat (109:3/5) the card tapped may differ from the slot it filled (review 0.37 P0 #7: filtering by chosen deadlocked).
  function choose(game, ayah) {
    if (
      !game ||
      !Number.isInteger(ayah) ||
      !game.options.includes(ayah) ||
      (game.used || []).includes(ayah) ||
      game.chosen.length >= game.verses.length
    )
      return game;
    const expected = game.verses[game.chosen.length].ayah;
    if (ayah !== expected && !sameText(game.verses, ayah, expected))
      return { ...game, message: 'حاول مرة أخرى على مهلك. يمكنك طلب مساعدة.', hint: false };
    const chosen = [...game.chosen, ayah === expected ? ayah : expected],
      used = [...(game.used || []), ayah];
    return {
      ...game,
      chosen,
      used,
      hint: false,
      message: chosen.length === game.verses.length ? 'أكملت الترتيب. خطوة جميلة!' : 'أحسنت، اختر الآية التالية.'
    };
  }
  function shuffled(list, random) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const r = random();
      if (!Number.isFinite(r) || r < 0 || r >= 1) throw Error('تعذر تجهيز النشاط.');
      const j = Math.floor(r * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function nextRound(data, surah, task, random = Math.random) {
    const runs = wholeRuns(data, surah, task),
      pool = runs.flat().map(([ayah, words]) => ({ ayah, words: words.map(w => w.slice()) })),
      text = v =>
        v.words
          .filter(w => !/^[٠-٩]+$/.test(w[4]))
          .map(w => w[4])
          .join(' '),
      pairs = [];
    for (const run of runs) for (let i = 0; i < run.length - 1; i++) pairs.push([run[i][0], run[i + 1][0]]);
    const questions = [];
    for (const [a, b] of shuffled(pairs, random).slice(0, 3)) {
      const prompt = pool.find(v => v.ayah === a),
        answer = pool.find(v => v.ayah === b),
        seen = new Set([
          text(answer),
          ...pairs.filter(([x]) => text(pool.find(v => v.ayah === x)) === text(prompt)).map(([, y]) => text(pool.find(v => v.ayah === y)))
        ]),
        others = shuffled(
          pool.filter(v => v.ayah !== b),
          random
        )
          .filter(v => {
            const key = text(v);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .slice(0, 2);
      if (!others.length) continue;
      questions.push({
        prompt: prompt.ayah,
        answer: answer.ayah,
        accept: pairs.filter(([x]) => text(pool.find(v => v.ayah === x)) === text(prompt)).map(([, y]) => y),
        options: shuffled([answer.ayah, ...others.map(v => v.ayah)], random)
      });
    }
    return questions.length ? { surah, verses: pool, questions, index: 0, answered: false, done: false, hint: false, message: '' } : null;
  }
  function answerNext(game, ayah) {
    const q = game?.questions[game.index];
    if (!q || game.done || game.answered || !q.options.includes(ayah)) return game;
    if (ayah !== q.answer && !sameText(game.verses, ayah, q.answer) && !(q.accept || []).includes(ayah))
      return { ...game, hint: false, message: 'جرّب مرة أخرى بهدوء. يمكنك طلب تلميح.' };
    return { ...game, answered: true, hint: false, message: 'أحسنت. هذه الآية تأتي بعدها في المقطع.' };
  }
  function continueNext(game) {
    if (!game?.answered || game.done) return game;
    if (game.index + 1 === game.questions.length) return { ...game, done: true, message: 'أكملت النشاط. بارك الله في جهدك.' };
    return { ...game, index: game.index + 1, answered: false, hint: false, message: '' };
  }
  function recallRound(data, surah, task, random = Math.random) {
    const verses = windowOf(wholeRuns(data, surah, task).flat(), 3, random).map(([ayah, words]) => ({
      ayah,
      words: words.map(w => w.slice())
    }));
    return verses.length ? { surah, verses, stage: 0, revealed: [] } : null;
  }
  function curtainMove(game, stage) {
    if (!game || !Number.isInteger(stage) || stage < 0 || stage > 3) return game;
    return { ...game, stage, revealed: [] };
  }
  function hiddenWord(game, id) {
    if (!game || game.revealed.includes(id)) return false;
    const words = game.verses.flatMap(v => v.words).filter(w => !/^[٠-٩]+$/.test(w[4])),
      i = words.findIndex(w => w[0] === id);
    return i >= 0 && (game.stage === 3 || (game.stage === 2 && i % 3 !== 0) || (game.stage === 1 && i % 3 === 2));
  }
  function revealWord(game, id) {
    if (!hiddenWord(game, id)) return game;
    return { ...game, revealed: [...game.revealed, id] };
  }
  function teacherRound(data, surah, task, random = Math.random) {
    const round = recallRound(data, surah, task, random);
    return round ? { ...round, index: 0, phase: 'prepare', done: false } : null;
  }
  function teacherMove(game, action) {
    if (!game || game.done) return game;
    if (action === 'teach' && game.phase === 'prepare') return { ...game, phase: 'teach' };
    if (action === 'check' && game.phase === 'teach') return { ...game, phase: 'check' };
    if (action === 'next' && game.phase === 'check')
      return game.index + 1 === game.verses.length ? { ...game, done: true } : { ...game, index: game.index + 1, phase: 'prepare' };
    return game;
  }
  function bridgeRound(data, surah, task, random = Math.random) {
    const runs = wholeRuns(data, surah, task).filter(r => r.length >= 2);
    if (!runs.length) return null;
    const run = runs[0],
      pairs = shuffled(
        run.slice(1).map((v, i) => [run[i], v]),
        random
      ).slice(0, 3);
    return {
      surah,
      verses: run.map(([ayah, words]) => ({ ayah, words: words.map(w => w.slice()) })),
      pairs: pairs.map(([a, b]) => [a[0], b[0]]),
      index: 0,
      phase: 'prepare',
      help: false,
      done: false
    };
  }
  function startRound(data, surah, task, random = Math.random) {
    const verses = shuffled(wholeRuns(data, surah, task).flat(), random)
      .slice(0, 3)
      .map(([ayah, words]) => ({ ayah, words: words.map(w => w.slice()) }));
    return verses.length ? { surah, verses, index: 0, phase: 'prepare', help: false, done: false } : null;
  }
  function practiceMove(g, action) {
    if (!g || g.done) return g;
    if (action === 'help' && g.phase === 'recall') return { ...g, help: true };
    if (action === 'recall' && g.phase === 'prepare') return { ...g, phase: 'recall' };
    if (action === 'check' && g.phase === 'recall') return { ...g, phase: 'check' };
    if (action === 'next' && g.phase === 'check') {
      const count = g.pairs?.length || g.verses.length;
      return g.index + 1 >= count ? { ...g, done: true } : { ...g, index: g.index + 1, phase: 'prepare', help: false };
    }
    return g;
  }
  /* Review 1.0 (10 Nov 2026), «أين تختلف؟»: the places a memorizer mixes up are the ayat that begin alike and then part. They are found in the app's own
   mushaf text, never typed by hand: two different ayat whose first SIMILAR_MIN words or more are the same once the vowel marks and pause signs are taken
   off, each going on to something else. Only pairs inside the surahs the child has memorized are shown. */
  const SIMILAR_MIN = 3,
    simCache = new WeakMap();
  function simNorm(s) {
    return String(s)
      .normalize('NFD')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u08D3-\u08FF]/g, '')
      .replace(/\u0671/g, '\u0627');
  }
  function similarPairs(mushaf) {
    if (simCache.has(mushaf)) return simCache.get(mushaf);
    const ayat = new Map();
    for (const w of mushaf.words) {
      if (/^[٠-٩]+$/.test(w[4])) continue;
      const k = w[1] + ':' + w[2];
      if (!ayat.has(k)) ayat.set(k, { surah: w[1], ayah: w[2], words: [], norm: [] });
      const a = ayat.get(k);
      a.words.push(w[4]);
      a.norm.push(simNorm(w[4]));
    }
    const list = [...ayat.values()],
      heads = new Map(),
      pairs = [];
    for (const a of list) {
      if (a.norm.length <= SIMILAR_MIN) continue;
      const h = a.norm.slice(0, SIMILAR_MIN).join(' ');
      if (!heads.has(h)) heads.set(h, []);
      heads.get(h).push(a);
    }
    for (const group of heads.values())
      for (let i = 0; i < group.length; i++)
        for (let j = i + 1; j < group.length; j++) {
          const a = group[i],
            b = group[j];
          let n = 0;
          while (n < a.norm.length && n < b.norm.length && a.norm[n] === b.norm[n]) n++;
          if (n < a.norm.length && n < b.norm.length) pairs.push({ a, b, prefix: n });
        }
    pairs.sort(
      (x, y) => y.prefix - x.prefix || x.a.surah - y.a.surah || x.a.ayah - y.a.ayah || x.b.surah - y.b.surah || x.b.ayah - y.b.ayah
    );
    simCache.set(mushaf, pairs);
    return pairs;
  }
  function similarRound(mushaf, allowed, index = 0) {
    const set = new Set(allowed),
      list = similarPairs(mushaf).filter(p => set.has(p.a.surah) && set.has(p.b.surah));
    if (!list.length) return null;
    const i = ((index % list.length) + list.length) % list.length,
      p = list[i],
      ask = i % 2 ? 'b' : 'a',
      side = x => ({ surah: x.surah, ayah: x.ayah, words: x.words.slice() });
    return { index: i, total: list.length, prefix: p.prefix, a: side(p.a), b: side(p.b), ask, firstChoice: (i >> 1) % 2 ? 'b' : 'a' };
  }
  /* Review of build 5 (ت6), build 7: «ماذا بعدها؟». An ayah that comes back word for word in the same surah (the refrain of Al-Mursalat, «كلا سوف
     تعلمون», the verses of Al-Kafirun) is not hard to say; what is hard is what follows each time. Groups are taken from the mushaf text: the same words
     (marks and pause signs off) at two or more places of one surah, followed by different ayat. A round shows the ayah before, the repeated one, and asks
     which ayah comes next; the choices are what follows its other occurrences. */
  const repCache = new WeakMap();
  function ayatOf(mushaf) {
    const ayat = new Map();
    for (const w of mushaf.words) {
      if (/^[٠-٩]+$/.test(w[4])) continue;
      const k = w[1] + ':' + w[2];
      if (!ayat.has(k)) ayat.set(k, { surah: w[1], ayah: w[2], words: [], norm: [] });
      const x = ayat.get(k);
      x.words.push(w[4]);
      x.norm.push(simNorm(w[4]));
    }
    return ayat;
  }
  function repeatGroups(mushaf) {
    if (repCache.has(mushaf)) return repCache.get(mushaf);
    const ayat = ayatOf(mushaf),
      bySame = new Map(),
      out = [];
    for (const a of ayat.values()) {
      const k = a.surah + '|' + a.norm.join(' ');
      if (!bySame.has(k)) bySame.set(k, []);
      bySame.get(k).push(a);
    }
    for (const group of bySame.values()) {
      if (group.length < 2) continue;
      const places = group
        .map(a => ({ ayah: a.ayah, before: ayat.get(a.surah + ':' + (a.ayah - 1)), after: ayat.get(a.surah + ':' + (a.ayah + 1)) }))
        .filter(p => p.before && p.after);
      const nexts = new Set(places.map(p => p.after.norm.join(' ')));
      if (places.length >= 2 && nexts.size >= 2) out.push({ surah: group[0].surah, words: group[0].words.slice(), places });
    }
    out.sort((x, y) => x.surah - y.surah || x.places[0].ayah - y.places[0].ayah);
    repCache.set(mushaf, out);
    return out;
  }
  function repeatRound(mushaf, allowed, index = 0) {
    const set = new Set(allowed),
      rounds = [];
    for (const g of repeatGroups(mushaf)) if (set.has(g.surah)) for (const p of g.places) rounds.push({ g, p });
    if (!rounds.length) return null;
    const i = ((index % rounds.length) + rounds.length) % rounds.length,
      { g, p } = rounds[i],
      right = p.after.norm.join(' '),
      seen = new Set([right]),
      wrong = [];
    for (const q of g.places) {
      const k = q.after.norm.join(' ');
      if (!seen.has(k)) {
        seen.add(k);
        wrong.push(q.after);
      }
    }
    const pick = wrong.slice(0, 2),
      choices = [
        { key: 'right', ayah: p.after.ayah, words: p.after.words.slice() },
        ...pick.map((w, n) => ({ key: 'wrong' + n, ayah: w.ayah, words: w.words.slice() }))
      ];
    const turn = i % choices.length,
      ordered = [...choices.slice(turn), ...choices.slice(0, turn)];
    return {
      index: i,
      total: rounds.length,
      surah: g.surah,
      ayah: p.ayah,
      before: { ayah: p.before.ayah, words: p.before.words.slice() },
      repeated: g.words.slice(),
      times: g.places.length,
      choices: ordered
    };
  }
  /* Build 13, «أكمل من هنا» (agreed 10 Nov 2026): a child who can recite only from the top of a surah holds it weakly, and that is how those who
     memorize are examined — an ayah from anywhere, and he goes on from it. held: [{surah, from, to}] ranges he recorded as memorization. Each question
     is an ayah whose following ayah he also holds; the answer is up to `span` held ayat after it. Deterministic for a seed. */
  function continueRound(mushaf, held, seed = 1, count = 5, span = 3) {
    const has = new Set();
    for (const r of held || []) for (let a = r.from; a <= r.to; a++) has.add(r.surah + ':' + a);
    const wordsOf = new Map();
    for (const w of mushaf.words) {
      if (/^[٠-٩]+$/.test(w[4]) || String(w[4]).includes('۞')) continue;
      const k = w[1] + ':' + w[2];
      if (!has.has(k)) continue;
      if (!wordsOf.has(k)) wordsOf.set(k, []);
      wordsOf.get(k).push(w[4]);
    }
    const all = [...wordsOf.keys()].map(k => k.split(':').map(Number)).filter(([s, a]) => wordsOf.has(s + ':' + (a + 1)));
    let x = (seed >>> 0) % 2147483647 || 1;
    const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    const picked = [];
    for (const [s, a] of all) {
      if (picked.length >= count) break;
      if (picked.some(p => p.surah === s && Math.abs(p.ayah - a) <= span)) continue; /* not two questions that answer one another */
      const next = [];
      for (let k = a + 1; k <= a + span && wordsOf.has(s + ':' + k); k++) next.push({ ayah: k, words: wordsOf.get(s + ':' + k) });
      picked.push({ surah: s, ayah: a, words: wordsOf.get(s + ':' + a), next });
    }
    return picked;
  }
  return {
    continueRound,
    SIMILAR_MIN,
    similarPairs,
    similarRound,
    repeatGroups,
    repeatRound,
    bridgeRound,
    startRound,
    practiceMove,
    round,
    choose,
    nextRound,
    answerNext,
    continueNext,
    recallRound,
    curtainMove,
    hiddenWord,
    revealWord,
    teacherRound,
    teacherMove
  };
});
