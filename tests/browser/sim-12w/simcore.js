// Build 29: the permanent 12-week simulation, from the cold review of build 28 (tests/independent/1.0-cold-review-7b738c0/method/scripts/simcore.js).
// Changes from that copy: the «أسمّع سورة أحفظها» step (declared surahs) is taken; nothing else.
// Runs inside the page. Uses the app's own planning functions; persistence and the adult lock are stubbed (in-memory only).
window.__installSim = function () {
  if (window.__sim) return;
  const RealDate = Date;
  let now = RealDate.now();
  class SimDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(now); else super(...a); }
    static now() { return now; }
  }
  window.Date = SimDate;
  const S = (window.__sim = { RealDate, setNow: t => (now = t), now: () => now });
  const freeze = ev => (Object.isFrozen(ev) ? ev : Object.freeze(ev));
  const authority = st => RQTrust.authority(securityConfig, {}, st.events, st.students.map(s => s.id), familyOwn);
  const apply = async fn => {
    const after = fn({ ...state });
    const ev = freeze(after.events);
    state = { ...state, ...after, events: ev };
    state.reviewAuthority = authority(state);
  };
  update = apply;
  updateSettings = apply;
  requireAdult = () => 'sim';
  checkAdultTicket = () => {};
  addFamilyOwn = async ids => { for (const id of ids) familyOwn.add(id); };
  reconcileAuthority = async next => ({ ...next, events: freeze(next.events), reviewAuthority: authority(next) });
  S.realRender = render;
  render = () => {};
  toast = () => {};
  S.AUDIO = 'data:audio/webm;base64,AAAA';
  S.rng = seed => { let x = seed >>> 0 || 1; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); };
};
window.__runScenario = async function (cfg) {
  const S = window.__sim, DAY = 864e5;
  const rnd = S.rng(cfg.seed || 1);
  // fresh state for this child
  familyOwn.clear();
  const child = { id: 'sim' + cfg.key, name: cfg.name, age: cfg.age, ageAt: cfg.start.slice(0, 7), gender: cfg.gender || 'boy', level: 'foundation', ...(cfg.declared ? { declared: RQJourney.AUTO_ORDER.slice(0, RQJourney.AUTO_ORDER.indexOf(cfg.declared) + 1) } : {}), ...(cfg.fixedQuota ? { quotaFixed: true, dailyQuota: cfg.fixedQuota } : {}), ...(cfg.pickQuota ? { dailyQuota: cfg.pickQuota } : {}), ...(cfg.reviewMinutes ? { reviewMinutes: cfg.reviewMinutes } : {}) };
  RQ.validateStudent(child);
  state = { ...state, students: [child], activeStudentId: child.id, events: Object.freeze([]), role: 'family' };
  state.reviewAuthority = RQTrust.authority(securityConfig, {}, state.events, [child.id], familyOwn);
  const t0 = S.RealDate.parse(cfg.start + 'T08:00:00+02:00');
  let clock = t0;
  const tick = (ms = 60000) => { clock += ms; S.setNow(clock); };
  const wordsOf = new Map(mushaf.words.map(w => [w[0], w]));
  const heard = { name: 'الأستاذة سارة', rank: 'mujaz' };
  const lastSeen = new Map(); // word -> day index last recited
  const log = [];
  const pendingJudge = []; // {subId, dueDay, kind, ...}
  const judgeProb = (kind, lines, gapDays) => {
    const base = cfg.age <= 6 ? 0.78 : cfg.age <= 8 ? 0.84 : 0.9;
    let p = base;
    if (kind === 'lesson') p = base + 0.05;
    if (kind === 'review') p = base * Math.exp(-Math.max(0, gapDays - 1) / (cfg.tau || 45));
    if (kind === 'recital' || kind === 'week') p = (base + 0.04) * Math.exp(-lines / (cfg.recitalScale || 250));
    if (cfg.skill) p = Math.min(0.98, p * cfg.skill);
    return p;
  };
  const judge = async (sub, kind, lines, gapDays) => {
    const p = judgeProb(kind, lines, gapDays), r = rnd();
    let j, rec;
    if (r < p) { j = 'by-heart'; const q = rnd(); rec = q < 0.6 ? 'correct' : q < 0.85 ? 'mistakes' : 'unchecked'; }
    else if (r < p + (1 - p) * 0.72) j = 'little-help';
    else j = 'again';
    let marks;
    if (!cfg.noMarks && (j !== 'by-heart' || rec === 'mistakes')) {
      const st = sub.payload.study;
      if (st) { marks = []; const n = 1 + Math.floor(rnd() * 2); for (let i = 0; i < n; i++) { let w = st.fromWord + Math.floor(rnd() * (st.toWord - st.fromWord + 1)); while (w <= st.toWord && RQMushaf.isMarker(wordsOf.get(w))) w++; if (w <= st.toWord && !marks.includes(w)) marks.push(w); } if (!marks.length) marks = undefined; }
    }
    tick(120000);
    await addFamilyJudgement(sub.id, j, rec, { relay: 'teacher', heardBy: heard, marks });
    return { j, rec };
  };
  const addSub = async payload => { tick(); return add('submission', { ...payload, studyDay: localDay(), audio: S.AUDIO }); };
  const cold = { version: 1, phase: 'cold-recall', firstRecall: null };
  const linesOfStudy = st => RQMushaf.details(mushaf, st).lineCount;
  const gapOf = (st, d) => { let g = 0, any = false; for (let w = st.fromWord; w <= st.toWord; w++) { const l = lastSeen.get(w); if (l !== undefined) { any = true; g = Math.max(g, d - l); } } return any ? g : 0; };
  const mark = (st, d) => { for (let w = st.fromWord; w <= st.toWord; w++) lastSeen.set(w, d); };
  const passedCount = () => completedSurahs(child.id).filter(c => ['certified', 'memorized', 'provisional'].includes(c.status)).length;
  let finishedDay = null, juz30Day = null;
  for (let d = 0; d < cfg.days; d++) {
    clock = t0 + d * DAY; S.setNow(clock);
    const day = localDay(), dow = new Date().getDay();
    const row = { d, day, dow, missed: false, newLines: 0, newPortions: [], reviews: [], reviewLines: 0, recitals: [], second: null, week: null, gate: null, quota: null, plan: null, judged: [] };
    // adults judge what waited
    for (let i = pendingJudge.length - 1; i >= 0; i--) {
      const x = pendingJudge[i];
      if (x.dueDay <= d) { pendingJudge.splice(i, 1); const sub = state.events.find(e => e.id === x.subId); const res = await judge(sub, x.kind, x.lines, x.gap); row.judged.push({ kind: x.kind, surah: sub.payload.surah, ...res, late: d - x.day }); }
    }
    const off = (cfg.offDays || [5]).includes(dow), sick = (cfg.sick || []).some(([a, b]) => d >= a && d <= b), rndMiss = rnd() < (cfg.missProb ?? 0.04);
    const p0 = student();
    row.quota = RQJourney.effectiveQuota(p0.dailyQuota, RQ.ageOf(p0), false, quotaOpts(p0));
    const plan0 = cumulativePlan();
    row.plan = plan0 ? { budget: plan0.lineBudget, minutes: plan0.minutes, selected: plan0.selected.filter(x => !x.attempt).length, selLines: plan0.lines, deferred: plan0.diagnostics.deferredCount, homeLines: plan0.diagnostics.homeLines, cycleDays: plan0.diagnostics.cycleDays, maxGap: plan0.diagnostics.maxGap, knownLines: plan0.knownLines, overdue: plan0.diagnostics.overdueCount, reasons: plan0.selected.filter(x => !x.attempt).reduce((m, x) => ((m[x.reason] = (m[x.reason] || 0) + x.coverage.lines.size), m), {}) } : null;
    const t = currentTask();
    row.gate = t?.gate ? (t.gate.pending ? 'pending' : 'recite') : null;
    row.waiting = (t?.waiting || []).length;
    row.surah = t?.payload?.surah;
    if (off || sick || rndMiss) { row.missed = off ? 'off' : sick ? 'sick' : 'miss'; row.passed = passedCount(); log.push(row); continue; }
    const lagFor = kind => (kind === 'recital' ? cfg.lagRecital || 0 : cfg.lagOther || 0);
    const queueJudge = async (sub, kind, lines, gap) => {
      const lag = lagFor(kind);
      if (lag <= 0) return judge(sub, kind, lines, gap);
      pendingJudge.push({ subId: sub.id, dueDay: d + lag, kind, lines, gap, day: d });
      return null;
    };
    const doLesson = async () => {
      const c = plannedChildContext(), a = c.assignment;
      if (a.complete || a.doneToday) return false;
      if (!newToday().remaining && !newToday().keys.has(RQJourney.taskKey({ ...a, kind: c.kind }))) return false;
      tick(5 * 60000);
      await add('practice', { surah: a.surah, assignmentId: c.assignmentId || '', source: 'talqin', reciter: 'husary-muallim', fromAyah: a.fromAyah, toAyah: a.toAyah });
      const sub = await addSub({ ...a, retrievalEvidence: { version: 1, phase: 'corrected-practice', firstRecall: null }, assignmentId: c.assignmentId, kind: c.kind });
      const lines = linesOfStudy(a.study);
      mark(a.study, d);
      const sid = surahs.find(s => s.name === a.surah).id;
      const res = await queueJudge(sub, 'lesson', lines, 0);
      row.newLines += lines; row.newPortions.push({ surah: sid, from: a.fromAyah, to: a.toAyah, lines, fromWord: a.study.fromWord, toWord: a.study.toWord, j: res?.j || 'wait' });
      return true;
    };
    const doReview = async reviewId => {
      const item = (cumulativePlan()?.selected || []).find(x => x.review.id === reviewId && !x.attempt);
      if (!item) return false;
      const ctx = RQLearning.reviewContext(item, student());
      try { validateStudyPayload(ctx.assignment); } catch (e) { row.blocked = { msg: e.message, surah: ctx.assignment.surah, from: ctx.assignment.fromAyah, to: ctx.assignment.toAyah, quota: ctx.assignment.study?.quota, reason: item.reason, src: item.submission.payload.purpose || 'lesson', srcRange: [item.submission.payload.fromAyah, item.submission.payload.toAyah] }; if (!cfg.workaround) return false; { const n = RQMushaf.details(mushaf, ctx.assignment.study).lineCount; const q = ['1','2','3','4','5','6','7','8','10','15'].find(x => +x >= n) || 'pages2'; ctx.assignment.study = { ...ctx.assignment.study, quota: q }; row.worked = (row.worked || 0) + 1; } try { validateStudyPayload(ctx.assignment); } catch (e2) { row.blocked.msg2 = e2.message; return false; } }
      const lines = item.coverage.lines.size, st = ctx.assignment.study, gap = st ? gapOf(st, d) : 0;
      const sub = await addSub({ ...ctx.assignment, retrievalEvidence: cold, assignmentId: ctx.assignmentId, kind: ctx.kind });
      if (st) { mark(st, d); for (const k of item.coverage.lines) uniq.add(k); }
      const res = await queueJudge(sub, 'review', lines, gap);
      row.reviews.push({ surah: ctx.assignment.surah, lines, reason: item.reason, gap, j: res?.j || 'wait' }); row.reviewLines += lines;
      return true;
    };
    const doRecital = async (surahId, prior = false) => {
      const s = surahs.find(x => x.id === surahId);
      let ctx = recitalContextFor(s, prior, child.id);
      if (cfg.witnessed !== false) ctx = liveCold(ctx);
      const a = ctx.assignment, lines = linesOfStudy(a.study), gap = gapOf(a.study, d);
      const sub = await addSub({ ...a, retrievalEvidence: cold, assignmentId: '', kind: 'memorization' });
      mark(a.study, d);
      const res = await queueJudge(sub, 'recital', lines, gap);
      row.recitals.push({ surah: s.id, lines, j: res?.j || 'wait', rec: res?.rec, prior });
      return true;
    };
    const uniq = new Set();
    let guard = 0;
    const maxNew = cfg.maxNew || 1;
    const newUsed = () => RQJourney.newLoad(state.events, child.id, day, Infinity).used;
    while (guard++ < 80) {
      const steps = sessionSteps(plannedChildContext());
      let n = steps.next;
      if (n && n.key === 'new' && newUsed() >= maxNew) {
        // the app offers another new lesson (the task moved on); the family's rule stops new material here
        row.newAgain = true;
        n = steps.steps.find(x => !x.done && !x.locked && x.key !== 'new') || null;
        if (n && (n.key === 'cycle')) row.cycleViaMore = true;
      }
      if (!n) {
        const task = currentTask();
        const w = !task?.gate && (task?.waiting || []).find(id => !state.events.some(e => e.type === 'submission' && e.payload.purpose === 'surah-recital' && e.payload.surah === surahs.find(s => s.id === id).name && (!RQ.latestReview(state, e.id) || RQJourney.localDay(e.createdAt) === day)));
        if (w && rnd() < (cfg.reciteWaiting ?? 0.75)) { await doRecital(w); continue; }
        break;
      }
      let ok = false;
      if (n.key === 'prev' || n.key === 'cycle') ok = await doReview(n.review);
      else if (n.key === 'new') {
        if (newUsed() > 0) {
          // «أكمل مقطعًا آخر»: move the cursor past today's portion when it is in the same surah
          const c = plannedChildContext(), a = c.assignment;
          if (a.doneToday) {
            const sidn = surahs.find(s => s.name === a.surah).id;
            const word = RQMushaf.nextStart(mushaf, a.study, sidn, 1, surahs.find(s => s.id === sidn).count);
            if (!word) break;
            const key = baseStudyKey();
            await updateSettings(s => ({ ...s, students: s.students.map(p => (p.id === s.activeStudentId ? { ...p, studyStart: { key, word } } : p)) }));
          }
        }
        ok = await doLesson();
      }
      else if (n.key === 'recital') ok = await doRecital(n.surah);
      else if (n.key === 'known') { ok = await doRecital(n.surah, true); if (ok) row.known = (row.known || 0) + 1; }
      else if (n.key === 'second') {
        tick(10 * 60000);
        const l = todayLesson(child.id);
        if (l && rnd() < (cfg.secondProb ?? 0.8)) { const alone = rnd() < 0.8; await add('practice', { surah: l.payload.surah, assignmentId: l.payload.assignmentId || '', fromAyah: l.payload.fromAyah, toAyah: l.payload.toAyah, studyDay: localDay(), source: 'second', outcome: alone ? 'alone' : 'help' }, child.id); row.second = alone ? 'alone' : 'help'; row.secondLines = RQMushaf.details(mushaf, l.payload.study).lineCount; ok = true; } else { row.second = 'skipped'; break; }
      }
      if (!ok) { row.stuck = n.key; break; }
    }
    // «أكمل مقطعًا آخر» for an eager child: after the day's review, further portions of the same surah
    if (maxNew > 1 && !row.stuck) {
      let g2 = 0;
      while (g2++ < 6 && newUsed() < maxNew && newUsed() > 0 && rnd() < (cfg.extraProb ?? 1)) {
        const load = newToday(); if (!load.remaining) break;
        const c = plannedChildContext(), a = c.assignment;
        if (a.complete || currentTask()?.gate) break;
        if (a.doneToday) {
          const sidn = surahs.find(s => s.name === a.surah).id;
          const word = RQMushaf.nextStart(mushaf, a.study, sidn, 1, surahs.find(s => s.id === sidn).count);
          if (!word) break;
          const key = baseStudyKey();
          await updateSettings(s => ({ ...s, students: s.students.map(p => (p.id === s.activeStudentId ? { ...p, studyStart: { key, word } } : p)) }));
        }
        if (!(await doLesson())) break;
      }
    }
    // second recital after the 3-hour gap
    const opens = secondOpensAt(child.id);
    if (opens && !secondDoneToday(child.id) && row.second === null) {
      clock = Math.max(clock, opens + 5 * 60000); S.setNow(clock);
      const l = todayLesson(child.id);
      if (l && localDay() === day && rnd() < (cfg.secondProb ?? 0.8)) { const alone = rnd() < 0.8; await add('practice', { surah: l.payload.surah, assignmentId: l.payload.assignmentId || '', fromAyah: l.payload.fromAyah, toAyah: l.payload.toAyah, studyDay: localDay(), source: 'second', outcome: alone ? 'alone' : 'help' }, child.id); row.second = alone ? 'alone' : 'help'; row.secondLines = RQMushaf.details(mushaf, l.payload.study).lineCount; } else row.second = 'skipped';
    }
    // weekly show when due (the teacher at home hears it)
    const wk = weekShow(child.id);
    row.weekDue = !!wk.due;
    if (wk.due && wk.unit && cfg.weekShow !== false && (cfg.weekDow === undefined || dow === cfg.weekDow || wk.overdue)) {
      const session = uid(); let lines = 0, ok = 0;
      for (let i = 0; i < wk.unit.segments.length; i++) {
        const ctx = sardContext(wk.unit, session, i, child.id), a = ctx.assignment;
        try { validateStudyPayload(a); } catch (e) { row.weekError = e.message; break; }
        const sub = await addSub({ ...a, assignmentId: '', kind: 'memorization' });
        const ln = linesOfStudy(a.study); lines += ln; const gap = gapOf(a.study, d); mark(a.study, d);
        const res = await judge(sub, 'week', ln, gap); if (res.j === 'by-heart') ok++;
      }
      row.week = { parts: wk.unit.segments.length, lines, byHeart: ok, days: wk.days };
    }
    row.reviewUnique = uniq.size; row.reviewPieces = row.reviews.length;
    const t2 = currentTask();
    row.gateEnd = t2?.gate ? (t2.gate.pending ? 'pending' : 'recite') : null;
    row.waitingEnd = (t2?.waiting || []).length;
    row.passed = passedCount();
    row.allDone = !!t2?.allDone;
    const done30 = RQJourney.AUTO_ORDER.slice(0, 37).every(id => completedSurahs(child.id).some(c => c.surah.id === id && c.status !== 'ready') || (child.declared || []).includes(id));
    if (done30 && juz30Day === null) juz30Day = d;
    log.push(row);
    if (row.allDone && !t2.waiting?.length && finishedDay === null) { finishedDay = d; if (cfg.stopWhenDone) break; }
  }
  const certs = completedSurahs(child.id);
  // end-of-run view of the review ledger, by the app's own rule (last day a word was recited in a review attempt)
  const planEnd = cumulativePlan(), cov = RQCumulative.createCoverage(mushaf), seen = new Map();
  for (const e of state.events) if (e.type === 'submission' && e.payload.reviewOf) { const dd = RQRevision.eventDay(e); for (const w of cov(e.payload).words) if (!seen.has(w) || seen.get(w) < dd) seen.set(w, dd); }
  const pieces = (planEnd?.all || []).map(p => { let m = null; for (const w of p.coverage.words) { const x = seen.get(w) || p.firstDay; if (m === null || x < m) m = x; } return { surah: p.submission.payload.surah, from: p.submission.payload.fromAyah, to: p.submission.payload.toAyah, lines: p.coverage.lines.size, words: p.coverage.words.size, lane: p.lane, due: p.due, last: p.lastRating, firstDay: p.firstDay, stale: m, stage: p.stage, quota: p.submission.payload.study?.quota, purpose: p.submission.payload.purpose || '' }; });
  const ret = retentionOf(child.id);
  const sard = sardUnitsNow(child.id).filter(u => u.established).map(u => u.id);
  const evCount = state.events.length;
  const garden = RQJourney.surahGarden({ surahs, events: state.events, studentId: child.id, today: localDay(), stageOf: id => gardenStage(surahs.find(x => x.id === id), child.id, certs) });
  return { cfg: { ...cfg, lag: undefined }, pieces, endDay: localDay(), log, finishedDay, juz30Day, statuses: certs.map(c => [c.surah.id, c.status]), retention: ret, sard, evCount, thirsty: garden.filter(g => g.thirsty).length, stages: garden.reduce((m, g) => ((m[g.stage] = (m[g.stage] || 0) + 1), m), {}), pendingJudge: pendingJudge.length };
};
