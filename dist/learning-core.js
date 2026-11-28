/* Shared learning rules: preserve task boundaries when comparing attempts. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQLearning = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function sameTask(a, b) {
    if (!a || !b || a.surah !== b.surah || (a.kind || 'memorization') !== (b.kind || 'memorization')) return false;
    if (a.study || b.study) {
      if (
        !a.study ||
        !b.study ||
        a.study.edition !== b.study.edition ||
        a.study.fromWord !== b.study.fromWord ||
        a.study.toWord !== b.study.toWord
      )
        return false;
    }
    const bounded =
      Number.isInteger(a.fromAyah) && Number.isInteger(a.toAyah) && Number.isInteger(b.fromAyah) && Number.isInteger(b.toAyah);
    return bounded ? a.fromAyah === b.fromAyah && a.toAyah === b.toAyah : !!a.range && a.range === b.range;
  }
  function comparable(submissions, studentId, target) {
    return submissions
      .filter(s => s.type === 'submission' && s.studentId === studentId && sameTask(s.payload, target))
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  }
  function latestForContext(submissions, ctx) {
    const target = { ...ctx.assignment, kind: ctx.kind };
    return comparable(submissions, ctx.studentId, target)
      .filter(
        s =>
          (s.payload.assignmentId || '') === (ctx.assignmentId || '') &&
          (s.payload.reviewOf?.submissionId || '') === (ctx.assignment.reviewOf?.submissionId || '') &&
          (s.payload.reviewOf?.reviewId || '') === (ctx.assignment.reviewOf?.reviewId || '')
      )
      .at(-1);
  }
  // One honest line for the family: last seven days, counts only (talqin sessions, practice, attempts, teacher replies, light days), no judgement.
  function weekSummary(events, studentId, today) {
    const end = new Date(today + 'T23:59:59'),
      start = new Date(end.getTime() - 7 * 86400000);
    const mine = events.filter(e => e.studentId === studentId && new Date(e.createdAt) > start && new Date(e.createdAt) <= end),
      day = e => eventLocalDay(e);
    const talqin = mine.filter(e => e.type === 'practice' && e.payload?.source === 'talqin'),
      witnessed = mine.filter(e => e.type === 'practice' && e.payload?.source === 'witness'),
      practice = mine.filter(e => e.type === 'practice' && !['talqin', 'witness'].includes(e.payload?.source)),
      subs = mine.filter(e => e.type === 'submission'),
      reviews = mine.filter(e => e.type === 'review'),
      activeDays = new Set(mine.filter(e => ['practice', 'submission'].includes(e.type)).map(day)).size,
      surahs = [...new Set(subs.map(s => s.payload?.surah).filter(Boolean))];
    return {
      activeDays,
      talqinSessions: talqin.length,
      witnessed: witnessed.length,
      practiceSessions: practice.length,
      attempts: subs.length,
      teacherReplies: reviews.length,
      surahs,
      quiet: activeDays === 0
    };
  }
  // Today's rhythm: three short touches instead of one long sitting. Derived from what actually happened, never from a timer.
  // Local calendar day of an event (review 0.37: UTC days put a 01:00 Riyadh session on the previous day).
  function eventLocalDay(e) {
    if (e?.payload?.studyDay) return e.payload.studyDay;
    const d = new Date(e.createdAt);
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function dayRhythm(events, studentId, today, hasDraft = false) {
    const mine = events.filter(e => e.studentId === studentId && eventLocalDay(e) === today),
      talqin = mine.filter(e => e.type === 'practice' && e.payload?.source === 'talqin').length,
      recited = mine.some(
        e =>
          (e.type === 'submission' && e.payload?.retrievalEvidence?.phase === 'cold-recall') ||
          (e.type === 'practice' && e.payload?.source === 'witness')
      );
    return [
      { key: 'morning', label: 'أسمع الشيخ وأردّد', done: talqin >= 1 },
      { key: 'afternoon', label: 'أردّد مرة ثانية', done: talqin >= 2 },
      { key: 'evening', label: 'أسمّع من حفظي', done: recited }
    ];
  }
  // Owner decision 0.39: a cold recording (recited before any audio or text in the session) proves first recall as well as an adult watching it.
  const FIRST_RECALL = Object.freeze(['observed-first', 'cold-recording']);
  // N43-03 (0.44): a judgement that cites a cold recording must rest on a recording that was really cold. Shared by the certificate (RQMushaf.certifies) and «مصحفي بصوتي».
  function recordedAsClaimed(review, sub) {
    return review?.recallEvidence !== 'cold-recording' || sub?.payload?.retrievalEvidence?.phase === 'cold-recall';
  }
  function mastered(review, kind) {
    if (review?.result !== 'approved') return false;
    const c = review.criteria;
    if (!c) return false;
    return c.accuracy === 3 && c.fluency === 3 && (kind === 'reading' || (c.recall === 3 && FIRST_RECALL.includes(review.recallEvidence)));
  }
  function validateAssessment(review, kind) {
    if (review.result === 'approved') {
      if (!mastered(review, kind)) throw Error('اعتماد هذا التكليف يحتاج تقييمًا متقنًا في المعايير المطلوبة. عدّل القرار أو المعايير.');
      if (kind !== 'reading' && !FIRST_RECALL.includes(review.recallEvidence))
        throw Error(
          'اعتماد الاستدعاء يحتاج المحاولة الأولى قبل المساعدة: مشاهدتها، أو تسميعًا باردًا مسجّلًا. يمكن حفظ تقييم التدريب دون اعتماد الإتقان.'
        );
    }
    return review;
  }
  // A05 (0.43): the kind comes from the submission when the judgement does not carry it (historic reading reviews).
  /* build 28 (cold review of build 27, خ2): what the child reads says what the judgement said. «أصبحت أفضل» compared him with nothing and covered a
     recitation judged to have mistakes; now mistakes read as places to mend, help as something to make firm, by heart as by heart. The stored judgement
     (and its signature) is unchanged: only the words shown to the child are derived from it. */
  function progress(review, kind) {
    if (review?.result === 'approved')
      return mastered(review, review?.kind || kind || 'memorization') ? 'أتقنت هذا المقطع' : 'تقييم يحتاج مراجعة المعلم';
    const c = review?.criteria || {},
      low = v => Number.isInteger(v) && v >= 1 && v <= 2;
    if (c.accuracy === 1 || c.fluency === 1 || c.recall === 1) return 'نعيدها معًا';
    if (c.recall === 2)
      return low(c.accuracy) && review?.recallEvidence !== 'observed-first' ? 'بمساعدة، وفيها مواضع نصلحها' : 'حفظتها بمساعدة، نثبّتها';
    if (low(c.accuracy) || low(c.fluency)) return 'فيها مواضع نصلحها';
    if (c.recall === 3) return 'سمّعتها من حفظك';
    // an older judgement with no criteria keeps the words its adult chose
    return !review?.criteria && review?.progress === 'improving' ? 'أصبحت أفضل' : 'نتدرّب عليها';
  }
  function feedback(review, kind) {
    if (!review) return null;
    return {
      stars: [review.starOne, review.starTwo].filter(s => typeof s === 'string' && s.trim()),
      nextStep: review.nextStep || review.note || '',
      label: progress(review, kind)
    };
  }
  function reviewQueue(due, events, studentId) {
    /* build 18 (fresh review, P1-1): the attempts are looked up by the recording they review, not by walking every record for every item */
    const byOrigin = new Map();
    for (const s of events)
      if (s.type === 'submission' && s.studentId === studentId && s.payload?.reviewOf?.submissionId) {
        const k = s.payload.reviewOf.submissionId;
        if (!byOrigin.has(k)) byOrigin.set(k, []);
        byOrigin.get(k).push(s);
      }
    return due
      .filter(x => x.submission.studentId === studentId && x.review.studentId === studentId)
      .map(x => {
        const attempt = (byOrigin.get(x.submission.id) || [])
          .filter(
            s =>
              s.type === 'submission' &&
              s.studentId === studentId &&
              s.payload.reviewOf?.submissionId === x.submission.id &&
              s.payload.reviewOf?.reviewId === x.review.id &&
              sameTask(s.payload, x.submission.payload) &&
              Date.parse(s.createdAt) >= Date.parse(x.review.createdAt)
          )
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id))
          .at(-1);
        return { ...x, attempt };
      })
      .sort(
        (a, b) =>
          a.review.payload.nextDate.localeCompare(b.review.payload.nextDate) ||
          Date.parse(a.review.createdAt) - Date.parse(b.review.createdAt) ||
          a.review.id.localeCompare(b.review.id)
      );
  }
  function reviewContext(item, profile) {
    const p = item.submission.payload;
    if (
      item.submission.studentId !== profile.id ||
      item.review.studentId !== profile.id ||
      item.review.payload.submissionId !== item.submission.id
    )
      throw Error('هذه المراجعة غير مرتبطة بالطالب الحالي.');
    if (!Number.isInteger(p.fromAyah) || !Number.isInteger(p.toAyah))
      throw Error('يحتاج هذا التسجيل القديم إلى تحديد الآيات بمساعدة المعلم قبل بدء المراجعة.');
    const assignment = {
      surah: p.surah,
      range: p.range,
      note: item.review.payload.nextStep || item.review.payload.note || '',
      reviewOf: { submissionId: item.submission.id, reviewId: item.review.id }
    };
    for (const k of ['fromAyah', 'toAyah', 'study']) if (p[k] !== undefined) assignment[k] = JSON.parse(JSON.stringify(p[k]));
    return { studentId: profile.id, studentName: profile.name, assignment, assignmentId: p.assignmentId || '', kind: p.kind };
  }
  return {
    FIRST_RECALL,
    weekSummary,
    dayRhythm,
    mastered,
    validateAssessment,
    sameTask,
    comparable,
    latestForContext,
    progress,
    feedback,
    reviewQueue,
    reviewContext,
    recordedAsClaimed
  };
});
