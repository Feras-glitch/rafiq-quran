/* Gentle presentation helpers. No mastery, review schedule, or mutable event writes. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQJourney = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function validDay(day) {
    return (
      typeof day === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      Number.isFinite(Date.parse(day + 'T12:00:00Z')) &&
      new Date(day + 'T12:00:00Z').toISOString().slice(0, 10) === day
    );
  }
  function garden(events, studentId, today) {
    if (!validDay(today)) throw Error('تاريخ عرض غير صالح.');
    const days = new Set();
    for (const e of events) {
      if (e.studentId !== studentId || !['practice', 'submission'].includes(e.type)) continue;
      const day = e.payload?.studyDay || localDay(e.createdAt);
      if (validDay(day) && day <= today) days.add(day);
    }
    const n = days.size,
      trees = Math.floor(n / 35),
      row = n - trees * 35;
    return { days: n, leaves: n, trees, row, slots: Math.max(7, Math.ceil((row + 1) / 7) * 7), today: days.has(today) };
  }
  /* Build 8 (owner, 10 Nov 2026: «يرى الأطفال تقدمهم الحقيقي»): the garden shows what the child holds, not the days he came. One plant for each surah
     he has begun: a seedling while he is still recording it, a plant when it is all recorded, leaves when he recited it whole from memory, a flower
     when the recital was also judged correct (the certificate). A memorized surah not recited for THIRST_DAYS is thirsty — it never dies or goes
     back; reciting it waters it. stageOf(id): 'progress' | 'recorded' | 'memorized' | 'certified' | null. */
  const THIRST_DAYS = 10;
  function surahGarden({ surahs = [], events = [], studentId, today, stageOf = () => null } = {}) {
    if (!validDay(today)) throw Error('تاريخ عرض غير صالح.');
    const last = new Map();
    for (const e of events) {
      if (e.studentId !== studentId || e.type !== 'submission' || e.payload?.kind === 'reading') continue;
      const day = e.payload.studyDay || localDay(e.createdAt);
      if (validDay(day) && day <= today && (last.get(e.payload.surah) || '') < day) last.set(e.payload.surah, day);
    }
    const out = [];
    for (const s of surahs) {
      const stage = stageOf(s.id);
      if (!stage) continue;
      const day = last.get(s.name) || null,
        days = day ? Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(day + 'T12:00:00Z')) / 864e5) : null;
      out.push({
        id: s.id,
        name: s.name,
        stage,
        last: day,
        days,
        thirsty: ['memorized', 'certified'].includes(stage) && (days === null || days > THIRST_DAYS)
      });
    }
    return out;
  }
  /* Build 8, the retention number: of the cold recitals an adult judged, made 7–29 days (and 30 days or more) after the material was first recorded,
     how many were recited from memory without help (recall 3). items: [{days, recall}]. */
  function retention(items) {
    const band = (a, b) => {
      const list = items.filter(x => x.days >= a && x.days < b);
      return { total: list.length, held: list.filter(x => x.recall === 3).length };
    };
    return { week: band(7, 30), month: band(30, Infinity) };
  }
  // The child's calendar day, not UTC: a recording at 01:00 in Riyadh belongs to that day (review 0.37 medium).
  function localDay(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function lightKey(accountId, studentId) {
    if (!accountId || !studentId) throw Error('اختر حسابًا وطالبًا أولًا.');
    return 'rq-light-day:' + accountId + ':' + studentId;
  }
  function lightActive(value, today) {
    return validDay(today) && value === today;
  }
  // Light day (owner review 0.37, P0 #2): one ayah or one connected unit, never a raw line cut.
  const DAILY = ['3', '4', '5', '6', '7', '8', '10', '15', 'page', 'pages2'],
    LIGHT = Object.fromEntries(DAILY.map(q => [q, 'ayah']));
  function quota(normal, light) {
    if (!DAILY.includes(normal)) throw Error('مقدار غير صالح.');
    return light ? LIGHT[normal] : normal;
  }
  // Owner decision (1 Nov 2026): a daily minimum of new memorization by age, and no maximum. 6–7: 4 lines, 8–10: 8 lines, 11 and over: a mushaf page (15 lines).
  // The child picks the minimum or more; going below it is the adults' light day only. 'page' (to the end of the current page) can be shorter than 15 lines, so the
  // page minimum is the numeric '15'.
  const NOMINAL = { 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 10: 10, 15: 15, page: 15, pages2: 30 },
    CHILD_OPTIONS = ['4', '5', '6', '7', '8', '10', '15', 'pages2'];
  function minimumQuota(age) {
    return Number.isInteger(age) && age >= 11 ? '15' : Number.isInteger(age) && age >= 8 ? '8' : '4';
  }
  /* Owner decision (10 Nov 2026): the daily portion starts from the age and then follows how the child's recitals are judged. Evidence: the judged
   memorization recitals of the last ADAPT_DAYS days, {again, effort, easy} (the adults' or the teacher's judgements only; an unjudged recording is no evidence).
   Fewer than ADAPT_MIN judgements: the age's portion. Struggle = (again + ½ effort) / all: 0.7 or more → two steps down the ladder, 0.4 or more → one step
   down, 0.1 or less over at least six judgements → one step up. A transparent rule to be tuned with use, not a fitted model. The adults may pin the portion
   (quotaFixed with dailyQuota), and then nothing adapts. While the child is stepped down, a larger portion he once picked is not used. */
  /* build 7 (review of build 5, ت4): 5 and 7 lines on the ladder, so one step down from 8 is 7, not 6 (a quarter less, not a half) */
  const LADDER = ['3', '4', '5', '6', '7', '8', '10', '15'],
    ADAPT_DAYS = 14,
    ADAPT_MIN = 4;
  function adaptShift(ev) {
    const again = ev?.again || 0,
      effort = ev?.effort || 0,
      easy = ev?.easy || 0,
      n = again + effort + easy;
    if (n < ADAPT_MIN) return 0;
    const struggle = (again + effort / 2) / n;
    return struggle >= 0.7 ? -2 : struggle >= 0.4 ? -1 : struggle <= 0.1 && n >= 6 ? 1 : 0;
  }
  function adaptiveMinimum(age, ev) {
    const base = minimumQuota(age),
      shift = adaptShift(ev),
      i = LADDER.indexOf(base);
    return { quota: LADDER[Math.min(LADDER.length - 1, Math.max(0, i + shift))], base, shift };
  }
  function effectiveQuota(stored, age, light, { evidence = null, fixed = false } = {}) {
    if (fixed && DAILY.includes(stored)) return light ? LIGHT[stored] : stored;
    const m = adaptiveMinimum(age, evidence),
      min = m.quota,
      q = m.shift >= 0 && DAILY.includes(stored) && NOMINAL[stored] >= NOMINAL[min] && !(stored === 'page' && min === '15') ? stored : min;
    return light ? LIGHT[q] : q;
  }
  function quotaOptions(age, { evidence = null, fixed = false } = {}) {
    if (fixed) return [];
    const m = adaptiveMinimum(age, evidence);
    return m.shift < 0 ? [m.quota] : CHILD_OPTIONS.filter(q => NOMINAL[q] >= NOMINAL[m.quota]);
  }
  // No maximum: the first new portion of the day is the minimum; after it, the child may go on to further portions as soon as the day's review is done (review before new).
  function continueLoad(events, studentId, day, reviewRemaining) {
    const load = newLoad(events, studentId, day, Infinity),
      blocked = load.used > 0 && reviewRemaining > 0;
    return { ...load, limit: Infinity, remaining: load.used === 0 ? 1 : blocked ? 0 : Infinity, blockedByReview: blocked };
  }
  function taskKey(p) {
    return JSON.stringify([
      p.surah,
      p.kind || 'memorization',
      p.study?.edition || '',
      p.study?.fromWord || p.fromAyah || '',
      p.study?.toWord || p.toAyah || p.range || ''
    ]);
  }
  function newLoad(events, studentId, day, limit = 1) {
    const keys = new Set(
      events
        .filter(
          e =>
            e.type === 'submission' &&
            e.studentId === studentId &&
            e.payload.kind === 'memorization' &&
            !e.payload.reviewOf &&
            e.payload.purpose !== 'surah-recital' /* a whole-surah recital (incl. «أحفظها من قبل») is not new memorization */ &&
            (e.payload.studyDay || localDay(e.createdAt)) === day
        )
        .map(e => taskKey(e.payload))
    );
    return { keys, used: keys.size, limit, remaining: Math.max(0, limit - keys.size) };
  }
  // Owner decision (2 Nov 2026): the app moves on by itself to the next surah when the child has finished the current task, or the current surah is known
  // («أحفظها من قبل»). Order: Juz ʿAmma upward from An-Nas (114 → 78), then Juz Tabarak in mushaf order (67 → 77). A teacher's own assignment, while unfinished,
  // always comes first; a reading assignment is never replaced. Nothing is stored: the task is derived, its id 'auto:<surah id>' ties its portions together.
  const AUTO_ORDER = Object.freeze([...Array.from({ length: 37 }, (_, i) => 114 - i), ...Array.from({ length: 11 }, (_, i) => 67 + i)]);
  // Owner decision (9 Nov 2026): the child may pick the surah (and ayah) he studies and move between surahs; the teacher's unfinished task stays as a notice.
  // Whichever was set last wins: a child's pick made after the teacher's task, or a teacher's task set after the pick. A finished pick falls back to the path.
  /* Owner decision (10 Nov 2026), the mastery gate: recording a surah to its end no longer finishes it. A surah is finished («passed») when the child has
   recited it whole from memory and an adult judged the recital good (or it is known «من قبل»). Until then it «waits for its recital». The child may go on
   to the next surah while at most GATE_LIMIT-1 surahs wait; when GATE_LIMIT wait, nothing new opens (not the path, not his own pick) until he recites the
   oldest one that has no recital waiting for the adults. A teacher's own unfinished task is the adults' decision and still comes first.
   isDone(id): his recordings cover the surah, or it is passed. isPassed(id): recited whole and judged good, or known. Without isPassed the gate is off
   (callers and tools written before it). recitalPending(id): a whole-surah recital of it is recorded and no adult has judged it yet. */
  const GATE_LIMIT = 2;
  function currentTask({
    last = null,
    lastFinished = false,
    isDone = () => false,
    isPassed = null,
    recitalPending = () => false,
    surahs = [],
    chosen = null,
    gateLimit = GATE_LIMIT
  } = {}) {
    const teacherActive = !!last && (last.payload.kind === 'reading' || !lastFinished);
    const waiting = isPassed ? AUTO_ORDER.filter(id => isDone(id) && !isPassed(id)) : [],
      gated = waiting.length >= gateLimit,
      withWaiting = task => (isPassed && task ? { ...task, waiting } : task);
    const gateTask = () => {
      const target = waiting.find(id => !recitalPending(id)),
        id = target ?? waiting[0],
        s = surahs.find(x => x.id === id);
      return s
        ? {
            payload: {
              surah: s.name,
              fromAyah: 1,
              toAyah: s.count,
              kind: 'memorization',
              range: 'السورة كاملة',
              note: 'سمّعها كاملة من حفظك أمام أحد الكبار لتفتح السورة التالية.'
            },
            id: 'auto:' + s.id,
            auto: true,
            gate: { surah: s.id, pending: target === undefined },
            waiting
          }
        : null;
    };
    if (chosen && !chosen.finished && !gated && (!teacherActive || Date.parse(chosen.at) >= Date.parse(last.createdAt || 0))) {
      const s = surahs.find(x => x.id === chosen.surah);
      if (s) {
        const from = Math.min(Math.max(1, chosen.fromAyah || 1), s.count);
        return withWaiting({
          payload: {
            surah: s.name,
            fromAyah: from,
            toAyah: s.count,
            kind: 'memorization',
            range: from > 1 ? 'من الآية ' + from + ' إلى آخر السورة' : 'السورة كاملة',
            note: 'اخترتَ هذه السورة.'
          },
          id: 'pick:' + s.id + ':' + from,
          auto: false,
          chosen: true,
          teacherPending: teacherActive ? { payload: last.payload, id: last.id } : null
        });
      }
    }
    if (teacherActive) return withWaiting({ payload: last.payload, id: last.id, auto: false });
    if (gated) {
      const g = gateTask();
      if (g) return g;
    }
    const next = AUTO_ORDER.find(id => !isDone(id)),
      s = next && surahs.find(x => x.id === next);
    if (!s) {
      if (waiting.length) {
        const g = gateTask();
        if (g) return g;
      }
      /* everything is recorded; the surahs still waiting are recited one by one */ if (last)
        return { payload: last.payload, id: last.id, auto: false, allDone: true };
      /* the whole path is done and no teacher task was ever set: stay on the last surah of the path as finished, never back to the introductory task (N-A19-02) */ const end =
        surahs.find(x => x.id === AUTO_ORDER.at(-1));
      return end
        ? {
            payload: {
              surah: end.name,
              fromAyah: 1,
              toAyah: end.count,
              kind: 'memorization',
              range: 'السورة كاملة',
              note: 'أتممت جزأي عمّ وتبارك.'
            },
            id: 'auto:' + end.id,
            auto: true,
            allDone: true
          }
        : null;
    }
    return withWaiting({
      payload: {
        surah: s.name,
        fromAyah: 1,
        toAyah: s.count,
        kind: 'memorization',
        range: 'السورة كاملة',
        note: 'انتقل إليها التطبيق بعد إتمام ما قبلها.'
      },
      id: 'auto:' + s.id,
      auto: true
    });
  }
  return {
    surahGarden,
    retention,
    THIRST_DAYS,
    AUTO_ORDER,
    GATE_LIMIT,
    LADDER,
    ADAPT_DAYS,
    ADAPT_MIN,
    adaptShift,
    adaptiveMinimum,
    currentTask,
    localDay,
    taskKey,
    newLoad,
    continueLoad,
    garden,
    lightKey,
    lightActive,
    quota,
    minimumQuota,
    effectiveQuota,
    quotaOptions,
    NOMINAL
  };
});
