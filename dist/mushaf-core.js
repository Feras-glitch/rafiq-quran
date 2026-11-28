/* Pure fixed-line planning; never derive quotas from screen wrapping. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQMushaf = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const EDITION = 'qpc-v2-1421h',
    QUOTAS = ['ayah', '1', '2', '3', '4', '5', '6', '7', '8', '10', '15', 'page', 'pages2', 'surah'];
  function index(data) {
    if (data._index) return data._index;
    const words = new Map(data.words.map(w => [w[0], w])),
      lineByWord = new Map();
    for (const l of data.lines) if (l.type === 'ayah') for (let n = l.first; n <= l.last; n++) lineByWord.set(n, l);
    return (data._index = { words, lineByWord });
  }
  function validate(data) {
    if (data?.metadata?.edition !== EDITION || data.words?.length !== 5964 || data.lines?.length !== 645)
      throw Error('بيانات تخطيط المصحف غير مكتملة.');
    const ids = data.lines.filter(l => l.type === 'ayah').flatMap(l => Array.from({ length: l.last - l.first + 1 }, (_, i) => l.first + i));
    if (
      ids.length !== data.words.length ||
      ids.some((id, i) => id !== data.words[i][0]) ||
      new Set(data.words.map(w => w[1] + ':' + w[2])).size !== 995
    )
      throw Error('تعارض في ربط كلمات المصحف بالسطور.');
    index(data);
    return data;
  }
  function bounds(data, surah, from, to) {
    return data.words.filter(w => w[1] === surah && w[2] >= from && w[2] <= to);
  }
  const MARK = /^[\u0660-\u0669]+$/;
  function isMarker(w) {
    return !!w && MARK.test(w[4]);
  }
  function sameAyah(a, b) {
    return !!a && !!b && a[1] === b[1] && a[2] === b[2];
  }
  function ayahEnd(ix, id) {
    return !sameAyah(ix.words.get(id), ix.words.get(id + 1));
  }
  function units(data) {
    return Array.isArray(data.units?.items) ? data.units.items : [];
  }
  function unitOf(data, surah, ayah) {
    return units(data).find(u => u.surah === surah && ayah >= u.from && ayah <= u.to) || null;
  }
  // A valid portion end: the last token of an ayah that does not sit inside a connected unit still open after it.
  function validEnd(data, ix, id) {
    if (!ayahEnd(ix, id)) return false;
    const w = ix.words.get(id),
      u = unitOf(data, w[1], w[2]);
    return !u || w[2] >= u.to;
  }
  function lineOrder(data) {
    const ix = index(data);
    if (!ix.order) {
      ix.order = new Map();
      data.lines.forEach((l, i) => ix.order.set(l, i));
    }
    return ix.order;
  }
  function lineIndexOf(data, id) {
    return lineOrder(data).get(index(data).lineByWord.get(id));
  }
  // Snap a line-cut end to the nearest ayah/unit boundary: forward when the completion costs at most one extra line, else back to the last complete ayah inside the portion, else keep the cut.
  // Inside an ayah too long for the quota (73:20, 74:31 at three lines) the cut falls back to the last word carrying a waqf sign (never ۙ), so the child stops where a reader may stop.
  const WAQF = /[\u06D6\u06D7\u06D8\u06DA\u06DB]/,
    NO_WAQF = /\u06D9/;
  function waqfWord(ix, id) {
    const w = ix.words.get(id);
    return !!w && WAQF.test(w[4]) && !NO_WAQF.test(w[4]);
  }
  // A waqf cut is allowed only outside a connected unit: inside one the meaning is still open even where a reader may pause.
  // Waqf signs that differ between Madinah editions are never used as a cut until a certified sheikh rules (review 0.37 sci #17: 74:31 «مَلَٰٓئِكَةٗۖ» is «لا» in the 1405 edition).
  // 89:23:3 «بِجَهَنَّمَۚ»: the reviewer forbids stopping there, inside the long «إذا» of 89:21–23 (sci §5.3).
  const DISPUTED_WAQF = Object.freeze(['74:31:6', '89:23:3']);
  function waqfEnd(data, ix, id) {
    if (!waqfWord(ix, id)) return false;
    {
      const w = ix.words.get(id);
      if (DISPUTED_WAQF.includes(w[1] + ':' + w[2] + ':' + w[3])) return false;
    }
    const w = ix.words.get(id);
    return !unitOf(data, w[1], w[2]);
  }
  function anyEnd(data, ix, id) {
    return validEnd(data, ix, id) || waqfEnd(data, ix, id);
  }
  // Never a raw cut: when neither an ayah/unit end nor a permitted waqf is near, the portion grows forward to the next valid end.
  function snapEnd(data, fw, tw, last) {
    const ix = index(data);
    if (validEnd(data, ix, tw)) return tw;
    let f = tw;
    while (f < last && !validEnd(data, ix, f)) f++;
    if (validEnd(data, ix, f) && lineIndexOf(data, f) - lineIndexOf(data, tw) <= 1) return f;
    for (let b = tw - 1; b >= fw; b--) if (validEnd(data, ix, b)) return b;
    let g = tw;
    while (g < last && !anyEnd(data, ix, g)) g++; // A waqf cut that would leave four words or fewer of the ayah for tomorrow completes the ayah instead (review 0.37 sci #1: 67:2 «وهو العزيز الغفور» alone).
    const finish = c => {
      let e = c;
      while (e < last && !validEnd(data, ix, e)) e++;
      return validEnd(data, ix, e) && e - c <= 4 ? e : c;
    };
    if (waqfEnd(data, ix, g) && lineIndexOf(data, g) - lineIndexOf(data, tw) <= 1) return finish(g);
    for (let b = tw; b > fw; b--) if (waqfEnd(data, ix, b)) return finish(b);
    g = tw;
    while (g < last && !anyEnd(data, ix, g)) g++;
    return g;
  }
  // Light day: one ayah, or one connected unit; an ayah longer than three lines stops at its last permitted waqf within three lines.
  function lightEnd(data, fw, last) {
    const ix = index(data);
    let e = fw;
    while (e < last && !validEnd(data, ix, e)) e++;
    if (lineIndexOf(data, e) - lineIndexOf(data, fw) <= 2) return e;
    let best = null;
    for (let b = fw; b < e && lineIndexOf(data, b) - lineIndexOf(data, fw) <= 2; b++) if (waqfEnd(data, ix, b)) best = b;
    return best ?? e;
  }
  // An assignment that starts or ends inside a connected unit widens to the whole unit (107:1–4 would otherwise leave «فويل للمصلين» alone).
  function unitRange(data, surah, from, to) {
    const a = unitOf(data, surah, from),
      b = unitOf(data, surah, to);
    return { from: a ? Math.min(from, a.from) : from, to: b ? Math.max(to, b.to) : to };
  }
  function plan(data, surah, from, to, quota = '3', startWord = 0) {
    if (!QUOTAS.includes(quota)) throw Error('مقدار حفظ غير مدعوم.');
    ({ from, to } = unitRange(data, surah, from, to));
    const words = bounds(data, surah, from, to);
    if (!words.length) throw Error('المقطع خارج الجزأين المتاحين.');
    const ix = index(data),
      first = words[0][0],
      last = words.at(-1)[0],
      ls = data.lines.filter(l => l.type === 'ayah' && l.last >= first && l.first <= last);
    let start = ls.findIndex(l => startWord >= l.first && startWord <= l.last);
    if (start < 0) start = 0;
    const available = ls.slice(start),
      page = available[0].page;
    if (quota === 'surah') {
      let fw = first;
      while (fw < last && isMarker(ix.words.get(fw))) fw++;
      return { edition: EDITION, quota, fromWord: fw, toWord: last };
    }
    if (quota === 'ayah') {
      let fw = Math.max(first, ls[start].first, startWord);
      while (fw < last && isMarker(ix.words.get(fw))) fw++;
      return { edition: EDITION, quota, fromWord: fw, toWord: lightEnd(data, fw, last) };
    }
    const chosen = /^\d+$/.test(quota) ? available.slice(0, +quota) : available.filter(l => l.page < page + (quota === 'page' ? 1 : 2));
    let fw = Math.max(first, chosen[0].first, startWord);
    while (fw < last && isMarker(ix.words.get(fw))) fw++;
    let tw = Math.min(last, chosen.at(-1).last);
    if (tw < fw) tw = fw;
    tw = snapEnd(data, fw, tw, last);
    return { edition: EDITION, quota, fromWord: fw, toWord: tw };
  }
  function validateStudy(data, study, surah, from, to) {
    if (
      !study ||
      study.edition !== EDITION ||
      !QUOTAS.includes(study.quota) ||
      !Number.isInteger(study.fromWord) ||
      !Number.isInteger(study.toWord) ||
      study.fromWord > study.toWord
    )
      throw Error('مرجع سطور غير صالح.');
    const ix = index(data),
      { words } = ix,
      a = words.get(study.fromWord),
      b = words.get(study.toWord);
    if (!a || !b || a[1] !== surah || b[1] !== surah || a[2] !== from || b[2] !== to)
      throw Error('مرجع السطور لا يطابق سورة التسجيل وآياته.');
    const start = ix.lineByWord.get(study.fromWord),
      end = ix.lineByWord.get(study.toWord),
      n = data.lines.filter(l => l.type === 'ayah' && l.last >= study.fromWord && l.first <= study.toWord).length,
      snapped = ayahEnd(ix, study.toWord) || waqfWord(ix, study.toWord) ? 1 : 0;
    if (!anyEnd(data, ix, study.toWord) && study.toWord !== bounds(data, surah, from, to).at(-1)?.[0])
      throw Error('المقطع ينتهي في غير موضع وقف.');
    if (study.quota === 'surah') {
      const all = data.words.filter(w => w[1] === surah);
      let first = all[0][0];
      while (isMarker(ix.words.get(first))) first++;
      if (from !== 1 || to !== all.at(-1)[2] || study.fromWord !== first || study.toWord !== all.at(-1)[0])
        throw Error('تسميع السورة يجب أن يشمل السورة كلها.');
    } else if (study.quota === 'ayah') {
      const u = unitOf(data, surah, from);
      if (to > from && !(u && to <= u.to)) throw Error('اليوم الخفيف آية واحدة أو وحدة واحدة.');
    } else if (
      (/^\d+$/.test(study.quota) && n > +study.quota + snapped) ||
      (study.quota === 'page' && end.page > start.page + snapped) ||
      (study.quota === 'pages2' && end.page > start.page + 1 + snapped)
    ) {
      // Allowed overage: a portion grown forward because no ayah end or permitted waqf existed earlier (snapEnd never cuts raw).
      const ls = data.lines.filter(l => l.type === 'ayah'),
        si = ls.indexOf(start),
        cap = /^\d+$/.test(study.quota)
          ? ls[si + +study.quota]
          : ls.filter(l => l.page <= start.page + (study.quota === 'page' ? 1 : 2)).at(-1);
      let grown = !!cap && study.toWord > cap.last;
      for (let id = (cap ? cap.last : study.toWord) + 1; grown && id < study.toWord; id++) if (anyEnd(data, ix, id)) grown = false;
      if (!grown) throw Error('المقطع يتجاوز المقدار المسجل.');
    }
    return study;
  }
  function details(data, study) {
    const ix = index(data),
      a = ix.words.get(study.fromWord),
      b = ix.words.get(study.toWord),
      start = ix.lineByWord.get(study.fromWord),
      end = ix.lineByWord.get(study.toWord);
    if (!a || !b || !start || !end) throw Error('موضع الحفظ غير متاح.');
    return {
      surah: a[1],
      fromAyah: a[2],
      toAyah: b[2],
      start,
      end,
      lineCount: data.lines.filter(l => l.type === 'ayah' && l.last >= study.fromWord && l.first <= study.toWord).length,
      startsMidVerse:
        !!ix.words.get(study.fromWord - 1) && ix.words.get(study.fromWord - 1)[1] === a[1] && ix.words.get(study.fromWord - 1)[2] === a[2],
      endsMidVerse:
        !!ix.words.get(study.toWord + 1) && ix.words.get(study.toWord + 1)[1] === b[1] && ix.words.get(study.toWord + 1)[2] === b[2]
    };
  }
  function nextStart(data, study, surah, from, to) {
    const rows = bounds(data, surah, from, to),
      last = rows.at(-1)?.[0];
    if (study.toWord >= last) return null;
    const ix = index(data);
    let n = Math.max(study.toWord + 1, rows[0][0]);
    while (n < last && isMarker(ix.words.get(n))) n++;
    return n;
  }
  // Returns the next start word, or -1 when the previous study already reached the end of the assignment (nothing new to start).
  function localDayOf(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  } /* same day policy as RQRevision.eventDay */
  const lessonsOf = (events, studentId, assignmentId, surah) =>
    events
      .filter(
        e =>
          e.type === 'submission' &&
          e.studentId === studentId &&
          e.payload.kind === 'memorization' &&
          !e.payload.reviewOf &&
          e.payload.purpose !== 'surah-recital' &&
          (e.payload.assignmentId || '') === assignmentId &&
          e.payload.study?.edition === EDITION &&
          e.payload.surah === surah
      )
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  /* Review of build 5 (م1, م4): the portion recorded today stays today's portion — the home says it is done, and a change of the daily amount, or a
     recording of today (which made dailyCursor start the task over), never cuts it again. Only «أكمل مقطعًا آخر» (a cursor past it) opens the next one. */
  function todayStudy(events, studentId, day, assignmentId, surah, cursor = 0) {
    const last = lessonsOf(events, studentId, assignmentId, surah).at(-1);
    if (!last || (last.payload.studyDay || localDayOf(last.createdAt)) !== day || cursor > last.payload.study.toWord) return null;
    return last.payload.study;
  }
  function dailyCursor(data, events, studentId, day, assignmentId, surah, from, to, cursor = 0) {
    const previous = lessonsOf(events, studentId, assignmentId, surah).at(-1);
    if (!previous || (previous.payload.studyDay || localDayOf(previous.createdAt)) >= day || cursor > previous.payload.study.toWord)
      return cursor;
    const id = data.words.find(w => w[0] === previous.payload.study.fromWord)?.[1];
    if (!id) return cursor;
    const next = nextStart(data, previous.payload.study, id, from, to);
    return next === null ? -1 : Math.max(cursor, next);
  }
  // How much of a surah a set of approved portions covers (word ranges [fromWord,toWord]); markers excluded.
  function surahCoverage(data, surah, portions) {
    const all = data.words.filter(w => w[1] === surah && !isMarker(w));
    if (!all.length) return { covered: 0, total: 0, complete: false };
    const hit = new Set();
    for (const p of portions || []) {
      if (!Number.isInteger(p?.fromWord) || !Number.isInteger(p?.toWord)) continue;
      for (const w of all) if (w[0] >= p.fromWord && w[0] <= p.toWord) hit.add(w[0]);
    }
    return { covered: hit.size, total: all.length, complete: hit.size === all.length };
  }
  // Owner decision 0.39: a surah certificate needs the whole surah recited in one recording before an adult and approved (teacher review, signed, or the family's
  // «سمّعها من حفظه» with the recitation judged «صحيحة بلا أخطاء» — build 6).
  // 0.43 (external audit A01): one rule decides whether a judgement certifies memorization, for portions and for the whole-surah recital alike.
  // «approved» alone is not enough: full marks, first-attempt evidence, the same child, and a cold recording really recorded cold.
  const CERT_EVIDENCE = Object.freeze(['observed-first', 'cold-recording']);
  /* Review of build 5 (ح1, owner decision 10 Nov 2026): memorization and a correct recitation are two judgements. «memorizes» needs recall from memory
     at the first attempt (full recall, first-attempt evidence, the same child, a cold recording really cold); it moves the child on (the mastery gate) and
     needs no word about tajweed. «certifies» adds a judged correct and fluent recitation: the family's second answer «صحيحة بلا أخطاء», or a teacher's rubric. */
  function firstRecallOf(sub, review) {
    const p = review?.payload,
      c = p?.criteria;
    if (!sub || !p || !c) return false;
    if (review.studentId !== undefined && review.studentId !== sub.studentId) return false;
    if (p.kind && p.kind !== (sub.payload?.kind || 'memorization')) return false;
    if (c.recall !== 3) return false;
    if (!CERT_EVIDENCE.includes(p.recallEvidence)) return false;
    if (p.recallEvidence === 'cold-recording' && sub.payload?.retrievalEvidence?.phase !== 'cold-recall') return false;
    /* same rule as RQLearning.recordedAsClaimed, used by «مصحفي بصوتي» (N43-03) */ return true;
  }
  const memorizes = (sub, review) => firstRecallOf(sub, review);
  function certifies(sub, review) {
    const p = review?.payload,
      c = p?.criteria;
    return p?.result === 'approved' && !!c && c.accuracy === 3 && c.fluency === 3 && firstRecallOf(sub, review);
  }
  /* Build 11 (owner, 10 Nov 2026): two separate stamps for a surah.
       «الحفظ» — memorization. A recording the child made alone cannot show the mushaf was closed, so a recital judged «من حفظه» is provisional; it is
       established only by a direct recital before a person (سرد مباشر): a whole recital recorded in the live page (payload.witnessed) and judged
       recited from memory by whoever heard it.
       «التلاوة» — the recitation: a whole recital whose words and tajweed were judged correct (accuracy and fluency 3), by the sheikh on the recording
       or by the family. The two may come from different recordings and different people.
     status 'certified': both stamps; 'memorized': established, the recitation not (yet) approved; 'provisional': judged from memory on a recording
     only — the next surah opens, the certificate waits for the direct recital; 'ready': the portions cover every word, the child is invited to recite
     it whole. witnessReview(id): the accepted judgement of the recital that assessed memorization — a later judgement of the recitation alone does not
     erase it. */
  const recitationOk = review => review?.payload?.criteria?.accuracy === 3 && review.payload.criteria.fluency === 3;
  function completedSurahs(data, surahs, events, studentId, latestReview, witnessReview = latestReview) {
    const subs = events.filter(
        e => e.type === 'submission' && e.studentId === studentId && e.payload?.kind !== 'reading' && e.payload?.study
      ),
      witness = e => witnessReview(e.id) || latestReview(e.id),
      held = subs.filter(e => memorizes(e, witness(e))),
      out = [];
    const whole = (list, s) =>
        list.filter(e => e.payload.surah === s.name && e.payload.purpose === 'surah-recital' && e.payload.study.quota === 'surah'),
      last = list => list.sort((a, b) => a.r.createdAt.localeCompare(b.r.createdAt)).at(-1);
    for (const s of surahs) {
      const all = whole(subs, s),
        mem = all.filter(e => memorizes(e, witness(e))).map(e => ({ e, r: witness(e) })),
        sard = last(mem.filter(x => x.e.payload.witnessed === true && x.r.payload.recallEvidence === 'observed-first')),
        recit = last(all.map(e => ({ e, r: latestReview(e.id) })).filter(x => recitationOk(x.r))),
        attempts = subs.filter(e => e.payload.surah === s.name).length,
        stamp = x =>
          x
            ? {
                recitalId: x.e.id,
                reviewId: x.r.id,
                at: x.r.createdAt,
                signed: !!x.r.proof,
                by: x.r.payload.by === 'family' ? 'family' : 'teacher'
              }
            : null;
      if (mem.length) {
        const m = sard || last(mem),
          status = sard ? (recit ? 'certified' : 'memorized') : 'provisional';
        out.push({
          surah: s,
          status,
          recitalId: m.e.id,
          attempts,
          memory: { ...stamp(m), level: sard ? 'established' : 'provisional' },
          recitation: stamp(recit),
          ...(status === 'certified'
            ? {
                approvedAt: [m.r.createdAt, recit.r.createdAt].sort().at(-1),
                signed: !!recit.r.proof,
                by: recit.r.payload.by === 'family' ? 'family' : 'teacher'
              }
            : { judgedAt: m.r.createdAt, by: m.r.payload.by === 'family' ? 'family' : 'teacher' })
        });
        continue;
      }
      const mine = held.filter(e => e.payload.surah === s.name);
      if (!mine.length) continue;
      const cov = surahCoverage(
        data,
        s.id,
        mine.map(e => e.payload.study)
      );
      if (!cov.complete) continue;
      const pending = subs.filter(e => e.payload.surah === s.name && e.payload.purpose === 'surah-recital' && !latestReview(e.id));
      out.push({ surah: s, status: 'ready', attempts: mine.length, pendingRecital: pending.length > 0, recitation: stamp(recit) });
    }
    return out;
  }
  /* Build 12 (owner, 10 Nov 2026): «السرد دائمًا في جلسة واحدة، لذلك اسمه سرد. سورة، ربع، حزب، جزء: كلٌّ منها يُسرد في جلسة واحدة».
     The sixteen quarters of the two juz' in the Madinah mushaf (hizb 57–60, quarters 225–240). The four that begin inside a surah are where the mushaf
     data carries the sign ۞ (tests/build12); the others begin a surah. A unit is recited (مسرود) when one session — one sitting in the live page, its
     takes recorded one after the other — covers every part of it, each part a direct recital judged recited from memory by whoever heard it. */
  const QUARTERS = [
      [67, 1],
      [68, 1],
      [69, 1],
      [70, 19],
      [72, 1],
      [73, 20],
      [75, 1],
      [76, 19],
      [78, 1],
      [80, 1],
      [82, 1],
      [84, 1],
      [87, 1],
      [90, 1],
      [94, 1],
      [100, 9]
    ],
    FIRST_QUARTER = 225,
    FIRST_HIZB = 57,
    FIRST_JUZ = 29;
  function sardUnits(surahs) {
    const count = id => surahs.find(s => s.id === id).count,
      before = ([s, a]) => (a > 1 ? [s, a - 1] : [s - 1, count(s - 1)]),
      endOf = i => (i + 1 < QUARTERS.length ? before(QUARTERS[i + 1]) : [114, count(114)]),
      unit = (kind, number, first, last, extra = {}) => {
        const from = QUARTERS[first],
          to = endOf(last),
          segments = [];
        for (let s = from[0]; s <= to[0]; s++)
          segments.push({ surah: s, from: s === from[0] ? from[1] : 1, to: s === to[0] ? to[1] : count(s) });
        return { id: kind + ':' + number, kind, number, from, to, segments, ...extra };
      },
      out = [];
    for (let j = 0; j < 2; j++) {
      out.push(unit('juz', FIRST_JUZ + j, j * 8, j * 8 + 7));
      for (let h = 0; h < 2; h++) {
        const hizb = FIRST_HIZB + j * 2 + h,
          q = j * 8 + h * 4;
        out.push(unit('hizb', hizb, q, q + 3, { juz: FIRST_JUZ + j }));
        for (let k = 0; k < 4; k++)
          out.push(unit('rub', FIRST_QUARTER + q + k, q + k, q + k, { juz: FIRST_JUZ + j, hizb, quarter: k + 1 }));
      }
    }
    return out;
  }
  /* Review of build 13 (N-A66-B13-01): a session id alone is a claim. One sitting is every part once, in the order of the mushaf, each recorded after
     the one before it and within the hour of it. Records that say otherwise — parts in reverse, a part twice, parts days apart — are not a sard, and
     are shown as such instead of being counted. */
  const SARD_GAP_MINUTES = 60;
  /* Review of build 15 (N-A69-B15-01): lessons are cut by lines, so a recording may begin or end inside an ayah and still be named by the numbers
     of its first and last ayat. A part of a sitting, and a whole surah, is all the words of its ayat: where a record names its words (its mushaf
     reference) they must be exactly those, first to last. A record that names no words holds the words of its ayat. */
  const spans = new WeakMap();
  function wordSpan(data, surah, from, to) {
    if (!data?.words) return null;
    let m = spans.get(data);
    if (!m) {
      m = new Map();
      for (const w of data.words) {
        const k = w[1] + ':' + w[2],
          x = m.get(k);
        if (!x) m.set(k, [w[0], w[0]]);
        else {
          if (w[0] < x[0]) x[0] = w[0];
          if (w[0] > x[1]) x[1] = w[0];
        }
      }
      spans.set(data, m);
    }
    const a = m.get(surah + ':' + from),
      b = m.get(surah + ':' + to);
    return a && b ? [a[0], b[1]] : null;
  }
  function fullWords(data, e, surah, from, to) {
    const t = e.payload?.study;
    if (!data || !t || !Number.isInteger(t.fromWord) || !Number.isInteger(t.toWord)) return true;
    const w = wordSpan(data, surah, from, to);
    if (!w) return false;
    /* a reference begins after the marks that open an ayah (۞) and may end before the number that closes it: no word of the text may be left out */
    const words = index(data).words;
    let first = w[0],
      last = w[1];
    while (first < last && isMarker(words.get(first))) first++;
    while (last > first && isMarker(words.get(last))) last--;
    return t.fromWord <= first && t.toWord >= last;
  }
  function sitting(u, takes, name, witnessReview, data) {
    const parts = u.segments.map((seg, i) =>
      takes.filter(
        e =>
          e.payload.sard.part === i &&
          e.payload.sard.of === u.segments.length &&
          e.payload.surah === name.get(seg.surah) &&
          e.payload.fromAyah === seg.from &&
          e.payload.toAyah === seg.to &&
          fullWords(data, e, seg.surah, seg.from, seg.to)
      )
    );
    if (parts.some(p => !p.length)) return { state: 'partial' }; /* a session that stopped before its end is not a sard */
    const one = parts.map(p => p[0]),
      times = one.map(p => Date.parse(p.createdAt));
    if (
      takes.length !== u.segments.length ||
      times.some((t, i) => !Number.isFinite(t) || (i && (t < times[i - 1] || t - times[i - 1] > SARD_GAP_MINUTES * 60000)))
    )
      return { state: 'irregular' };
    const reviews = one.map(p => witnessReview(p.id));
    if (reviews.some(r => !r)) return { state: 'waiting' };
    if (!one.every((p, i) => memorizes(p, reviews[i]) && reviews[i].payload.recallEvidence === 'observed-first'))
      return { state: 'helped' };
    return {
      state: 'established',
      parts: one,
      at: reviews
        .map(r => r.createdAt)
        .sort()
        .at(-1),
      day: one[0].payload.studyDay || localDayOf(one[0].createdAt),
      reviewId: reviews[0].id
    };
  }
  const sardSessions = (events, studentId) => {
    const bySession = new Map();
    for (const e of events) {
      const t = e.payload?.sard;
      if (e.type !== 'submission' || e.studentId !== studentId || !t || e.payload.witnessed !== true) continue;
      const key = t.unit + '|' + t.session;
      if (!bySession.has(key)) bySession.set(key, []);
      bySession.get(key).push(e);
    }
    return bySession;
  };
  /* For each unit: the session that recited it whole, if any. events: this child's; witnessReview(id): the judgement that assessed memorization. */
  function sardStatus(units, surahs, events, studentId, witnessReview, data) {
    const name = new Map(surahs.map(s => [s.id, s.name])),
      bySession = sardSessions(events, studentId);
    return units.map(u => {
      let established = null,
        waiting = false,
        irregular = false;
      for (const [key, takes] of bySession) {
        if (!key.startsWith(u.id + '|')) continue;
        const x = sitting(u, takes, name, witnessReview, data);
        if (x.state === 'waiting') waiting = true;
        if (x.state === 'irregular') irregular = true;
        if (x.state !== 'established') continue;
        if (!established || established.at < x.at)
          established = { session: key.slice(u.id.length + 1), at: x.at, day: x.day, reviewId: x.reviewId };
      }
      return { ...u, established, waiting: !established && waiting, irregular: !established && irregular };
    });
  }
  /* What a child recited joined, from memory, before a person, and when — the sittings by which «عرض الأسبوع» closes (review of build 13,
     N-A69-B13-01). Review of build 14 (N-A69-R14-01, R14-02): a sitting is one of three things and nothing else.
     - A sard of a quarter, hizb or juz': judged against that unit as the mushaf defines it, never against what the records say the unit was.
     - A weekly show: it has no fixed definition, so it is what was recited — every part once, numbered in order, in the order of the mushaf, no
       ayah twice — and it closes only what it holds.
     - A direct recital of a whole surah, judged «من حفظه».
     An ordinary review of a portion, heard directly or not, is none of these: portions reviewed apart were never joined. Each part carries the
     number of its sitting, so that whoever asks can require that one sitting held all of a lesson. */
  function witnessedCover(surahs, events, studentId, witnessReview, data) {
    const name = new Map(surahs.map(s => [s.id, s.name])),
      idOf = new Map(surahs.map(s => [s.name, s.id])),
      count = new Map(surahs.map(s => [s.name, s.count])),
      known = new Map(sardUnits(surahs).map(u => [u.id, u])),
      out = [];
    let n = 0;
    const add = (p, x) =>
      out.push({ surah: idOf.get(p.payload.surah), from: p.payload.fromAyah, to: p.payload.toAyah, at: Date.parse(p.createdAt), ...x });
    for (const [key, takes] of sardSessions(events, studentId)) {
      const unit = key.slice(0, key.lastIndexOf('|'));
      let u = known.get(unit);
      if (!u) {
        if (!/^week:\d{8}$/.test(unit)) continue;
        const byPart = [...takes].sort((a, b) => a.payload.sard.part - b.payload.sard.part),
          ok = e =>
            idOf.has(e.payload.surah) &&
            Number.isInteger(e.payload.fromAyah) &&
            Number.isInteger(e.payload.toAyah) &&
            e.payload.fromAyah >= 1 &&
            e.payload.toAyah >= e.payload.fromAyah &&
            e.payload.toAyah <= count.get(e.payload.surah);
        if (takes.length !== takes[0].payload.sard.of || byPart.some((e, i) => e.payload.sard.part !== i || !ok(e))) continue;
        const segments = byPart.map(e => ({ surah: idOf.get(e.payload.surah), from: e.payload.fromAyah, to: e.payload.toAyah }));
        if (
          segments.some(
            (g, i) => i && (g.surah < segments[i - 1].surah || (g.surah === segments[i - 1].surah && g.from <= segments[i - 1].to))
          )
        )
          continue;
        u = { id: unit, segments };
      }
      const x = sitting(u, takes, name, witnessReview, data);
      if (x.state !== 'established') continue;
      n++;
      for (const p of x.parts)
        add(p, { sitting: n, begun: Date.parse(x.parts[0].createdAt), unit, session: key.slice(unit.length + 1), day: x.day });
    }
    for (const e of events) {
      if (e.type !== 'submission' || e.studentId !== studentId || e.payload?.witnessed !== true || e.payload.sard) continue;
      if (e.payload.fromAyah !== 1 || e.payload.toAyah !== count.get(e.payload.surah))
        continue; /* the whole surah, or it is a review of a portion */
      if (!fullWords(data, e, idOf.get(e.payload.surah), 1, e.payload.toAyah))
        continue; /* every word of it, not only its first and last ayat */
      const r = witnessReview(e.id);
      if (!r || !memorizes(e, r) || r.payload.recallEvidence !== 'observed-first') continue;
      n++;
      add(e, {
        sitting: n,
        begun: Date.parse(e.createdAt),
        unit: null,
        session: null,
        day: e.payload.studyDay || localDayOf(e.createdAt)
      });
    }
    return out;
  }
  return {
    sardUnits,
    sardStatus,
    witnessedCover,
    wordSpan,
    SARD_GAP_MINUTES,
    QUARTERS,
    surahCoverage,
    certifies,
    memorizes,
    completedSurahs,
    dailyCursor,
    todayStudy,
    EDITION,
    QUOTAS,
    index,
    validate,
    plan,
    validateStudy,
    details,
    nextStart,
    bounds,
    isMarker,
    ayahEnd,
    validEnd,
    unitOf,
    DISPUTED_WAQF,
    units,
    unitRange,
    snapEnd,
    waqfWord,
    waqfEnd,
    anyEnd,
    lightEnd
  };
});
