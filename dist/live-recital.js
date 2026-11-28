'use strict';
/* Build 9, «تسميع مباشر» (owner, 10 Nov 2026). The children have teachers at home: the child recites before the teacher and she judges at once. Until now
   a judgement needed the child to record alone first and an adult to listen to the recording afterwards — twice the time. Here the adult holds the
   device with the text in front of him, the app records while the child recites, and the recording is judged on the spot with the ordinary judgement
   box (who heard him, the words he stumbled on, from memory or with help, and the recitation). The recording is kept: it is what the child's voice
   mushaf is built from. A take that was interrupted stays an unapproved attempt, as any other. */
let live = null;
/* Build 11: whatever is recorded here was recited before a person — a direct recital (سرد مباشر). The mark is what lets the judgement of whoever heard
   it establish the memorization; a recording the child made alone can only show it provisionally. */
function liveCold(ctx) {
  return {
    ...ctx,
    assignment: { ...ctx.assignment, witnessed: true, retrievalEvidence: { version: 1, phase: 'cold-recall', firstRecall: null } }
  };
}
/* Build 12 (owner, 10 Nov 2026): «السرد دائمًا في جلسة واحدة». A quarter, a hizb or a juz' is recited in one sitting: its parts are recorded one after
   the other without leaving the page, each a direct recital of its own (a whole surah, or the part of a surah where a quarter begins or ends), and one
   judgement is written on them all. A sitting that stops before its end leaves ordinary recordings behind, and no sard. */
function sardLabel(u) {
  const of = id => surahs.find(s => s.id === id),
    a = `سورة ${of(u.from[0]).name}${u.from[1] > 1 ? ' من الآية ' + fmt(u.from[1]) : ''}`,
    b = `سورة ${of(u.to[0]).name}${u.to[1] < of(u.to[0]).count ? ' حتى الآية ' + fmt(u.to[1]) : ''}`,
    title =
      u.kind === 'week'
        ? 'جديد الأسبوع'
        : u.kind === 'rub'
          ? `الربع ${fmt(u.quarter)} من الحزب ${fmt(u.hizb)}`
          : u.kind === 'hizb'
            ? `الحزب ${fmt(u.number)}`
            : u.number === 30
              ? 'جزء عمّ'
              : 'جزء تبارك';
  return `${title} (${u.from[0] === u.to[0] ? a : a + ' إلى ' + b})`;
}
/* Build 13, «عرض الأسبوع» (agreed 10 Nov 2026): the portions are memorized apart, a day each, and break where they join. The child recites what is
   new, joined, in one sitting before whoever hears him — the same sitting as a sard, over the ranges of his lessons. A range too long for one
   recording's reference (two pages) is cut at ayah ends into as few parts as it takes.
   Build 14 (review of build 13, N-A69-B13-01/02/03): what is due is what was never shown, by coverage. A lesson stays due until an established
   sitting begun after it — a show, a sard, a direct recital of its whole surah — held all that was due at that time (build 16: all of it, in one). No date closes anything: a lesson recorded
   after the show of the same day, a lesson that came by a merge, a lesson older than a week all remain. Due after WEEK_DUE days of lessons not yet
   shown, or when one of them is older than WEEK_DAYS. */
const WEEK_DAYS = 7,
  WEEK_DUE = 4,
  WEEK_MAX_LINES = 30;
let weekMemo = null;
function sardChunks(s, from, to) {
  if (from === 1 && to === s.count) return [{ surah: s.id, from, to }];
  const out = [];
  for (let cur = from; cur <= to; ) {
    let end = to;
    for (; end > cur; end--) {
      try {
        RQMushaf.validateStudy(mushaf, RQMushaf.plan(mushaf, s.id, cur, end, 'pages2'), s.id, cur, end);
        break;
      } catch {}
    }
    out.push({ surah: s.id, from: cur, to: end });
    cur = end + 1;
  }
  return out;
}
function weekShow(sid = state.activeStudentId) {
  const none = { unit: null, days: 0, due: false, last: null };
  if (!mushaf?.words || !sid) return none;
  const today = localDay(),
    own = typeof familyOwn !== 'undefined' ? familyOwn : null,
    m = weekMemo;
  /* the memo holds what the answer was computed from: the records, the day, and the authority itself — a teacher replaced by another with as many
     judgements is another authority (N-A69-B13-03) */
  if (
    m &&
    m.sid === sid &&
    m.today === today &&
    m.events === state.events &&
    m.count === state.events.length &&
    m.tail === (state.events.at(-1)?.id || '') &&
    m.auth === state.reviewAuthority &&
    m.own === own &&
    m.ownSize === (own ? own.size : 0)
  )
    return m.value;
  const dayOf = e => e.payload.studyDay || localDay(new Date(e.createdAt)),
    cover = RQMushaf.witnessedCover(surahs, state.events, sid, id => witnessReview(id), mushaf),
    last =
      cover
        .filter(c => c.unit && c.unit.startsWith('week:'))
        .map(c => c.day)
        .sort()
        .at(-1) || null,
    open = new Map(),
    days = new Set(),
    lessons = [],
    sittings = new Map();
  let oldest = null;
  for (const e of state.events) {
    if (
      e.type !== 'submission' ||
      e.studentId !== sid ||
      e.payload.kind !== 'memorization' ||
      e.payload.reviewOf ||
      e.payload.purpose ||
      e.payload.origin === 'prior' ||
      !Number.isInteger(e.payload.fromAyah) ||
      !Number.isInteger(e.payload.toAyah)
    )
      continue;
    const s = surahs.find(x => x.name === e.payload.surah);
    if (s)
      lessons.push({ e, s, at: Date.parse(e.createdAt), from: Math.max(1, e.payload.fromAyah), to: Math.min(s.count, e.payload.toAyah) });
  }
  for (const c of cover) {
    if (!sittings.has(c.sitting)) sittings.set(c.sitting, { begun: c.begun, parts: [] });
    sittings.get(c.sitting).parts.push(c);
  }
  /* Build 16 (review of build 15, N-A69-B15-02): what was agreed is «الجديد متصلًا في جلسة واحدة», so that every joint between one day's lesson and
     the next is recited. A sitting therefore closes all that was due when it began, or nothing: if it held every ayah of every lesson then recorded
     and not yet shown, they are shown; if it left one out, the joints were not all recited and all of it stays due. Sittings are taken in the
     order they began. (Build 15 closed lesson by lesson, which two sittings of adjacent lessons could satisfy without the joint between them.) */
  const shown = new Set(),
    /* the joint: when another lesson of the same surah holds the ayah just before this one, that ayah belongs to this lesson's show too, so the
       passage from one day's lesson into the next is recited in one sitting (F03 of the build 15 recheck still holds with build 29's partial closing) */
    jointOf = l =>
      l.from > 1 && lessons.some(m => m !== l && m.s.id === l.s.id && m.from <= l.from - 1 && l.from - 1 <= m.to) ? l.from - 1 : l.from,
    holds = (x, l) => {
      for (let a = jointOf(l); a <= l.to; a++) if (!x.parts.some(c => c.surah === l.s.id && c.from <= a && a <= c.to)) return false;
      return true;
    };
  /* Build 29 (owner, 27 Nov 2026; cold review of build 28, ع4): a sitting closes every due lesson it held whole, joined in that one sitting; a lesson
     it did not hold stays due, alone. All-or-nothing let one stumble keep the whole show open, and it grew every day (to 75–391 lines in a simulation)
     and never closed. The joints between the lessons held in the sitting were recited in it. */
  for (const x of [...sittings.values()].sort((a, b) => a.begun - b.begun)) {
    const due = lessons.filter(
      l => !shown.has(l.e.id) && l.at <= x.begun
    ); /* a whole surah first recorded as a direct recital is due at its own beginning */
    for (const l of due) if (holds(x, l)) shown.add(l.e.id);
  }
  /* and the show has a ceiling: at most WEEK_MAX_LINES lines of the oldest lessons still due; the rest waits for the next show */
  let showLines = 0;
  const lineCount = l => {
    const ids = new Set();
    for (const w of mushaf.words) if (w[1] === l.s.id && w[2] >= l.from && w[2] <= l.to) ids.add(w[0]);
    return new Set(
      mushaf.lines.filter(x => x.type === 'ayah' && [...ids].some(id => id >= x.first && id <= x.last)).map(x => x.page + ':' + x.line)
    ).size;
  };
  for (const l of [...lessons].sort((a, b) => a.at - b.at)) {
    if (shown.has(l.e.id)) continue;
    const n = lineCount(l);
    if (showLines && showLines + n > WEEK_MAX_LINES) continue;
    showLines += n;
    if (!open.has(l.s.id)) open.set(l.s.id, new Set());
    for (let a = jointOf(l); a <= l.to; a++) open.get(l.s.id).add(a);
    days.add(dayOf(l.e));
    if (!oldest || dayOf(l.e) < oldest) oldest = dayOf(l.e);
  }
  const segments = [];
  for (const id of [...open.keys()].sort((a, b) => a - b)) {
    /* in the order of the mushaf */
    const s = surahs.find(x => x.id === id),
      ayat = [...open.get(id)].sort((a, b) => a - b);
    for (let i = 0; i < ayat.length; ) {
      let j = i;
      while (j + 1 < ayat.length && ayat[j + 1] === ayat[j] + 1) j++;
      segments.push(...sardChunks(s, ayat[i], ayat[j]));
      i = j + 1;
    }
  }
  const limit = new Date();
  limit.setDate(limit.getDate() - WEEK_DAYS);
  const overdue = !!oldest && oldest <= localDay(limit),
    value = {
      unit: segments.length
        ? {
            id: 'week:' + today.replace(/-/g, ''),
            kind: 'week',
            days: days.size,
            from: [segments[0].surah, segments[0].from],
            to: [segments.at(-1).surah, segments.at(-1).to],
            segments
          }
        : null,
      days: days.size,
      due: days.size >= WEEK_DUE || overdue,
      overdue,
      last
    };
  weekMemo = {
    sid,
    today,
    events: state.events,
    count: state.events.length,
    tail: state.events.at(-1)?.id || '',
    auth: state.reviewAuthority,
    own,
    ownSize: own ? own.size : 0,
    value
  };
  return value;
}
const weekDaysAr = n => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? fmt(n) + ' أيام' : fmt(n) + ' يومًا');
function sardUnitsNow(sid = state.activeStudentId) {
  if (!mushaf?.words) return [];
  return RQMushaf.sardStatus(RQMushaf.sardUnits(surahs), surahs, state.events, sid, id => witnessReview(id), mushaf);
}
function sardContext(u, session, i, sid = state.activeStudentId) {
  const seg = u.segments[i],
    s = surahs.find(x => x.id === seg.surah),
    base =
      seg.from === 1 && seg.to === s.count
        ? recitalContextFor(s, false, sid)
        : {
            studentId: sid,
            studentName: student().name,
            assignmentId: '',
            kind: 'memorization',
            assignment: {
              surah: s.name,
              fromAyah: seg.from,
              toAyah: seg.to,
              kind: 'memorization',
              range: `الآيات ${fmt(seg.from)}–${fmt(seg.to)}`,
              note: 'مقطع من سرد',
              purpose: 'sard',
              study: RQMushaf.plan(mushaf, s.id, seg.from, seg.to, 'pages2')
            }
          },
    cold = liveCold(base);
  return { ...cold, assignment: { ...cold.assignment, sard: { unit: u.id, session, part: i, of: u.segments.length } } };
}
function sardPartsMarkup(u) {
  return `<ol class="sard-parts">${u.segments
    .map(seg => {
      const s = surahs.find(x => x.id === seg.surah);
      return `<li>سورة ${esc(s.name)}${seg.from === 1 && seg.to === s.count ? '' : ' · الآيات ' + fmt(seg.from) + '–' + fmt(seg.to)}</li>`;
    })
    .join('')}</ol><p class="muted">تُسجَّل متتالية في جلسة واحدة، والنص أمامك في كل مقطع. إن توقفت الجلسة قبل آخرها لم تُحسب سردًا.</p>`;
}
const sardPart = ctx => `سورة ${ctx.assignment.surah}${ctx.assignment.purpose === 'sard' ? ' · ' + ctx.assignment.range : ''}`;
function liveOptions() {
  const out = [],
    sid = state.activeStudentId,
    me = student();
  if (!mushaf || !me) return out;
  const task = typeof currentTask === 'function' ? currentTask() : null,
    waitingJudgement = name =>
      state.events.some(
        e =>
          e.type === 'submission' &&
          e.studentId === sid &&
          e.payload.purpose === 'surah-recital' &&
          e.payload.surah === name &&
          !RQ.latestReview(state, e.id)
      );
  for (const id of task?.waiting || []) {
    const s = surahs.find(x => x.id === id);
    if (s && !waitingJudgement(s.name))
      out.push({ key: 'recital:' + id, label: `سورة ${s.name} كاملة · تسميع السورة`, ctx: liveCold(recitalContextFor(s, false, sid)) });
  }
  if (!task?.gate) {
    const c = plannedChildContext(),
      a = c.assignment;
    if (!a.complete && Number.isInteger(a.fromAyah) && Number.isInteger(a.toAyah))
      out.push({
        key: 'lesson',
        label: `درس اليوم: سورة ${a.surah} · ${childPassageLabel(a)}${a.doneToday ? ' (سُجّل اليوم)' : ''}`,
        ctx: {
          ...c,
          assignment: { ...a, witnessed: true, retrievalEvidence: { version: 1, phase: 'corrected-practice', firstRecall: null } }
        }
      });
  }
  for (const x of (cumulativePlan()?.selected || []).filter(x => !x.attempt)) {
    try {
      const ctx = RQLearning.reviewContext(x, me);
      validateStudyPayload(ctx.assignment);
      out.push({
        key: 'review:' + x.review.id,
        label: `مراجعة: سورة ${ctx.assignment.surah} · ${ctx.assignment.range}`,
        ctx: liveCold(ctx)
      });
    } catch {}
  }
  /* surahs held provisionally (judged from memory on a recording only): the direct recital that establishes them */
  for (const c of completedSurahs(sid).filter(c => c.status === 'provisional'))
    if (!out.some(o => o.key === 'recital:' + c.surah.id))
      out.push({
        key: 'sard:' + c.surah.id,
        label: `سرد مباشر: سورة ${c.surah.name} كاملة (حفظها مؤقت)`,
        ctx: liveCold(recitalContextFor(c.surah, false, sid))
      });
  const week = weekShow(sid);
  if (week.unit && (week.days >= 2 || week.due))
    out.push({
      key: 'unit:' + week.unit.id,
      label: `عرض الأسبوع: جديده الذي لم يُعرض، متصلًا في جلسة واحدة · دروس ${weekDaysAr(week.days)} · ${week.unit.segments.length === 1 ? 'مقطع واحد' : fmt(week.unit.segments.length) + ' مقاطع متتالية'}`,
      unit: week.unit
    });
  for (const u of sardUnitsNow(sid).filter(u => !u.established))
    out.push({
      key: 'unit:' + u.id,
      label: `سرد ${sardLabel(u)} · ${u.segments.length === 1 ? 'مقطع واحد' : fmt(u.segments.length) + ' مقاطع متتالية'}${u.waiting ? ' · سرد سابق ينتظر الحكم' : ''}`,
      unit: u
    });
  for (const s of surahs) {
    if (childSurahStatus(s, sid).kind !== 'new' || priorStatusOf(s.name, sid)?.pending) continue;
    out.push({ key: 'prior:' + s.id, label: `يحفظها من قبل: سورة ${s.name} كاملة`, ctx: liveCold(recitalContextFor(s, true, sid)) });
  }
  return out;
}
function livePage() {
  if (isChildView()) return home();
  const p = student(),
    sid = p.id;
  if (!live || live.sid !== sid) live = { sid, key: null, phase: 'idle', sub: null, finish: false };
  const recording = live.phase === 'recording' && typeof recordingManager !== 'undefined' && !!recordingManager?.active,
    head = heading('تسميع مباشر', esc(p.name) + (p.gender === 'girl' ? ' تسمّع' : ' يسمّع') + ' أمامك والتطبيق يسجّل؛ ثم تحكم فورًا'),
    text = ctx => {
      const a = ctx.assignment,
        s = surahs.find(x => x.name === a.surah);
      return `<div class="verses planned-verses live-verses" style="font-size:${Math.max(30, state.readerSize)}px">${(s && mushafRangeMarkup(s.id, a.fromAyah, a.toAyah, a.study)) || ''}</div>`;
    };
  if (live.phase === 'judge') {
    const sub = state.events.find(e => e.id === live.sub && e.type === 'submission' && e.studentId === sid);
    if (!sub) {
      live.phase = 'idle';
    } else {
      const r = RQ.latestReview(state, sub.id)?.payload,
        family = runtimeAccount?.role === 'family' && state.role === 'family';
      return `${head}<section class="card live-card" id="liveCard" data-live-phase="judge"><div class="quiet-success" role="status">✓ سُجّل تسميع ${esc(p.name)}: سورة ${esc(sub.payload.surah)} · ${esc(sub.payload.range || '')}</div>${family ? familyJudgeMarkup(sub) : '<p class="note">قيّم هذا التسجيل من صفحة «المتابعة والتقييم».</p>'}${
        r
          ? r.voiceMushaf === 'approved-recording'
            ? voiceWhole(sub.payload)
              ? `<p class="live-voice" role="status">♪ دخل هذا التسجيل مصحف ${esc(p.name)} بصوته. ${approvalLine(r)}.</p>`
              : `<p class="live-voice" id="livePortion" role="status">♪ اعتُمدت تلاوة هذا المقطع وحُفظ. ${approvalLine(r)}. تدخل السورة مصحف ${esc(p.name)} بصوته حين تُسجَّل كاملة في تسجيل واحد.</p>`
            : r.familyJudgement === 'by-heart'
              ? voiceWhole(sub.payload)
                ? '<p class="muted">يدخل التسجيل مصحفه بصوته حين تُحكم تلاوته «صحيحة بلا أخطاء»، منك أو من الشيخ على هذا التسجيل.</p>'
                : ''
              : ''
          : ''
      }<div class="actions"><button type="button" class="btn outline" id="liveAgain">أسمع تسميعًا آخر</button><a class="btn outline" href="#home">عودة</a></div></section>`;
    }
  }
  if (live.phase === 'sard-judge' && live.sard) {
    const takes = live.sard.subs.map(id => state.events.find(e => e.id === id)).filter(Boolean),
      u =
        live.sard.unit.kind === 'week'
          ? RQMushaf.sardStatus([live.sard.unit], surahs, state.events, sid, id => witnessReview(id), mushaf)[0]
          : sardUnitsNow(sid).find(x => x.id === live.sard.unit.id),
      family = runtimeAccount?.role === 'family' && state.role === 'family';
    if (takes.length && u)
      return `${head}<section class="card live-card live-sard" id="liveCard" data-live-phase="sard-judge"><div class="quiet-success" role="status">✓ سُجّل ${u.kind === 'week' ? 'عرض' : 'سرد'} ${esc(sardLabel(u))} في جلسة واحدة: ${fmt(takes.length)} ${takes.length === 1 ? 'مقطع' : 'مقاطع'}.</div><p><strong>حكم واحد على السرد كله</strong> <span class="muted">يُكتب على كل مقاطعه.</span></p>${family ? familyJudgeMarkup(takes[0]) : '<p class="note">قيّم مقاطع السرد من صفحة «المتابعة والتقييم».</p>'}${
        u.established
          ? `<p class="live-voice" id="sardDone" role="status">✓ ثبت ${u.kind === 'week' ? 'عرض' : 'سرد'} ${esc(sardLabel(u))}.</p>`
          : witnessReview(takes[0].id)
            ? '<p class="muted" id="sardNot">لم يثبت السرد بهذا الحكم: يثبت حين يُسرد كله من الحفظ في جلسة واحدة.</p>'
            : ''
      }<p class="muted">الكلمات وصحة التلاوة لكل مقطع من صفحة المتابعة، أو يعتمدها الشيخ على التسجيلات.</p><div class="actions"><button type="button" class="btn outline" id="liveAgain">أسمع تسميعًا آخر</button><a class="btn outline" href="#home">عودة</a></div></section>`;
    live.phase = 'idle';
    live.sard = null;
  }
  if (recording || live.phase === 'recording') {
    const t = live.sard,
      n = t ? t.unit.segments.length : 0,
      now = t
        ? `${t.unit.kind === 'week' ? 'عرض' : 'سرد'} ${sardLabel(t.unit)} · المقطع ${fmt(t.index + 1)} من ${fmt(n)}: ${live.ctx ? sardPart(live.ctx) : ''}`
        : live.label || '',
      doneLabel = !t
        ? '■ انتهى التسميع، أحكم الآن'
        : t.index + 1 < n
          ? `■ انتهى هذا المقطع ← التالي: ${sardPart(sardContext(t.unit, t.session, t.index + 1))}`
          : '■ انتهى السرد، أحكم الآن';
    return `${head}<section class="card live-card" id="liveCard" data-live-phase="recording"><p class="child-instruction" id="liveNow">● ${esc(now)}</p><p class="muted" id="recordStatus" role="status"></p><p class="note" id="recordError" hidden></p>${live.ctx ? text(live.ctx) : ''}<div class="actions"><button type="button" class="btn child-primary" id="liveDone">${esc(doneLabel)}</button><button type="button" class="btn outline" id="liveCancel">${t ? 'أوقف السرد' : 'ألغِ هذا التسجيل'}</button></div><p class="muted">النص أمامك أنت، لا أمام ${esc(p.name)}. ما تعثر فيه تعلّمه بعد انتهائه.</p></section>`;
  }
  const options = liveOptions(),
    draft = recordingDrafts.get(sid);
  if (!options.some(o => o.key === live.key)) live.key = options[0]?.key || null;
  const chosen = options.find(o => o.key === live.key);
  return `${head}<section class="card live-card" id="liveCard" data-live-phase="idle">${
    draft
      ? `<div class="note" id="liveDraft"><p>لـ${esc(p.name)} محاولة مسجّلة لم تُعتمد: سورة ${esc(draft.context.assignment.surah)} · ${esc(draft.context.assignment.range || '')}. تسجيل جديد يحلّ محلها.</p><button type="button" class="btn outline" id="liveJudgeDraft">أحكم على المحاولة المسجّلة</button></div>`
      : ''
  }${
    options.length
      ? `<label class="field">ماذا يسمّع ${esc(p.name)} الآن؟<select id="liveWhat">${options.map(o => `<option value="${esc(o.key)}"${o.key === live.key ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label><div class="actions"><button type="button" class="btn child-primary" id="liveStart">● أبدأ التسجيل، ويبدأ ${esc(p.name)}</button></div><p class="muted" id="recordStatus" role="status"></p><p class="note" id="recordError" hidden></p><details class="live-text"><summary>النص الذي سيسمّعه</summary>${chosen ? (chosen.unit ? sardPartsMarkup(chosen.unit) : text(chosen.ctx)) : ''}</details>`
      : '<div class="empty">لا شيء يُسمَّع الآن: تحقق من تحميل بيانات المصحف، أو اختر طالبًا آخر من أعلى الصفحة.</div>'
  }<p class="muted">التسجيل يبقى على هذا الجهاز مع تسجيلات الطفل، ومنه يُبنى مصحفه بصوته. إن انقطع التسجيل بقي محاولةً غير معتمدة.</p></section>`;
}
/* Called when a recording became the child's attempt. True when the live recital took it over (it is approved and judged at once). */
function liveDraftReady(ctx) {
  if (!live || live.phase !== 'recording' || isChildView() || ctx.studentId !== live.sid || ctx.studentId !== state.activeStudentId)
    return false;
  if (!live.finish) {
    live.phase = 'idle'; /* stopped some other way (the screen went off, another sound): it stays an unapproved attempt */
    if (live.sard) {
      live.sard = null;
      toast('انقطع السرد. ما سُجّل منه بقي تسجيلات منفردة، ولا يُحسب سردًا.');
    }
    if (page === 'live') render();
    return false;
  }
  live.finish = false;
  void (async () => {
    try {
      /* the attempt is handed over while the recorder is still closing; the approval waits for it */
      for (let i = 0; i < 60 && recordingManager?.active; i++) await new Promise(r => setTimeout(r, 50));
      const e = await approveRecordingDraft(true);
      if (!e) throw Error('تعذر حفظ التسجيل؛ المحاولة باقية غير معتمدة.');
      if (live.sard) {
        live.sard.subs.push(e.id);
        if (live.sard.index + 1 < live.sard.unit.segments.length) {
          /* the next part of the same sitting starts at once */
          live.sard.index++;
          live.ctx = sardContext(live.sard.unit, live.sard.session, live.sard.index);
          live.phase = 'recording';
          render();
          await startRecording(live.ctx);
          if (live.phase === 'recording' && !recordingManager?.active) throw Error('تعذر بدء المقطع التالي؛ انقطع السرد.');
          return;
        }
        live.phase = 'sard-judge';
      } else {
        live.sub = e.id;
        live.phase = 'judge';
      }
    } catch (err) {
      live.phase = 'idle';
      live.sard = null;
      toast(err.message || 'تعذر حفظ التسجيل.');
    }
    render();
  })();
  return true;
}
function bindLive() {
  if (page !== 'live' || !live) return;
  if (typeof updateRecordingUI === 'function') updateRecordingUI();
  /* one judgement for the whole sard: what is pressed in the box of its first part is written on every part */
  const card = $('#liveCard');
  if (card?.dataset.livePhase === 'sard-judge' && live.sard)
    card.addEventListener(
      'click',
      async e => {
        const b = e.target.closest?.('[data-family-judge]');
        if (!b) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        b.disabled = true;
        try {
          const x = judgeExtras(b);
          for (const id of live.sard.subs)
            await addFamilyJudgement(id, b.dataset.judgement, b.dataset.recitation, { relay: x.relay, heardBy: x.heardBy });
        } catch (err) {
          toast(err.message || 'تعذر حفظ الحكم.');
        }
        render();
      },
      true
    );
  $('#liveWhat')?.addEventListener('change', e => {
    live.key = e.target.value;
    render();
  });
  $('#liveStart')?.addEventListener('click', async () => {
    try {
      requireAdult();
      if (typeof assertClock === 'function') assertClock();
      const opt = liveOptions().find(o => o.key === live.key);
      if (!opt) return toast('تغيّرت القائمة؛ اختر من جديد.');
      const sard = opt.unit ? { unit: opt.unit, session: uid(), index: 0, subs: [] } : null;
      Object.assign(live, {
        phase: 'recording',
        sard,
        ctx: sard ? sardContext(sard.unit, sard.session, 0) : opt.ctx,
        label: opt.label,
        finish: false,
        sub: null
      });
      render();
      await startRecording(live.ctx);
      if (live.phase === 'recording' && !recordingManager?.active) {
        live.phase = 'idle';
        live.sard = null;
        render();
      }
    } catch (e) {
      live.phase = 'idle';
      render();
      toast(e.message || 'تعذر بدء التسجيل.');
    }
  });
  $('#liveDone')?.addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    live.finish = true;
    await stopAllMedia(true);
    if (live.phase === 'recording' && !recordingManager?.active && !recordingDrafts.has(live.sid)) {
      live.phase = 'idle'; /* nothing was recorded */
      render();
    }
  });
  $('#liveCancel')?.addEventListener('click', async () => {
    const sard = live.sard;
    live.finish = false;
    live.phase = 'idle';
    live.sard = null;
    try {
      await recordingManager?.stop(false);
    } catch {}
    render();
    toast(
      sard
        ? sard.subs.length
          ? 'أُوقف السرد. ما سُجّل منه بقي تسجيلات منفردة، ولا يُحسب سردًا.'
          : 'أُوقف السرد. لم يُحفظ شيء.'
        : 'أُلغي التسجيل. لم يُحفظ شيء.'
    );
  });
  $('#liveJudgeDraft')?.addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    try {
      requireAdult();
      const ev = await approveRecordingDraft(true);
      if (ev) Object.assign(live, { sub: ev.id, phase: 'judge' });
    } catch (err) {
      toast(err.message || 'تعذر اعتماد المحاولة.');
    }
    render();
  });
  $('#liveAgain')?.addEventListener('click', () => {
    Object.assign(live, { phase: 'idle', sub: null, key: null, sard: null });
    render();
  });
}
