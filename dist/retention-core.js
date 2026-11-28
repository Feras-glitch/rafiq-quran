/* Build 19 (owner, 13 Nov 2026): which recordings' sound may be removed, and from when. Nothing is removed here: the adults see a notice and confirm.
   - Refused: the latest accepted judgement on the recording, by a teacher or by the family, says its recitation has mistakes, or that it must be recited
     again, or that it is not memorized yet. Its sound may go a week after that judgement.
   - A surah in the child's voice mushaf: once a recording of the whole surah is approved into it, the surah's other recordings may go a week after that
     approval, or a week after their own judgement when it came later.
   The whole-surah recordings in the voice mushaf always stay. An approved recording stays as a reference, unless its surah is whole in the voice mushaf:
   the owner's words, «التسجيلات المعتمدة تبقى كمرجعية ولا تحذف إلا إذا تم اعتماد تسجيل السورة كاملة وإضافتها لمصحف الطفل؛ عند ذلك التسجيلات الأخرى
   المتعلقة بالسورة … يتم التنبيه لحذفها بعد أسبوع» (build 20 corrects the wording of build 19, review N-R19-02). A recording nobody judged never goes.
   The record itself, its judgements, its dates and the digest a teacher signed always stay; only the sound is removed (storage prune). */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./core.js') : root.RQ, node ? require('./voice-mushaf-core.js') : root.RQVoiceMushaf);
  if (node) module.exports = api;
  else root.RQRetention = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RQ, VM) {
  'use strict';
  const WEEK = 7 * 864e5;
  /* the family's answer about the recitation; a by-heart judgement saved before build 6 recorded full marks, so it reads as «correct» (as in app.js) */
  const recitationOf = p =>
    p?.by !== 'family' || p.familyJudgement !== 'by-heart'
      ? null
      : p.familyRecitation || (p.result === 'approved' ? 'correct' : 'unchecked');
  /* The owner's three cases. The family: «نعيدها غدًا» (again) and «بمساعدة قليلة» (not memorized yet), or «سمّعها من حفظه» with «فيها أخطاء».
     A judgement the family entered for a teacher reads the same. «لم أنتبه لها» is not a refusal.
     A teacher's own judgement, build 23 (review N-FRESH-01): the same three cases read from its marks: a recitation with mistakes or to be recited again
     (accuracy or fluency 1–2), or memorization not complete (recall 1–2). A mark of 0 was not assessed: «تلاوته صحيحة» with the memorization left
     unjudged is an approved recitation, not a refusal (build 19 read every judgement short of a full approval as one). */
  function refused(p) {
    if (!p) return false;
    if (p.by === 'family')
      return (
        p.familyJudgement === 'again' ||
        p.familyJudgement === 'little-help' ||
        (p.familyJudgement === 'by-heart' && recitationOf(p) === 'mistakes')
      );
    const short = v => Number.isInteger(v) && v >= 1 && v <= 2,
      c = p.criteria || {};
    return short(c.accuracy) || short(c.fluency) || short(c.recall);
  }
  const charsOf = audio => (typeof audio === 'string' ? audio.length : audio?.format === 'rafiq-local-audio' ? audio.chars : 0);
  /* The recordings of one child whose sound may be removed at `now`, with the reason and the day it became possible. `data` is the mushaf; without it
     the voice mushaf is unknown and only refused recordings are offered. */
  function candidates(state, studentId, data, now = Date.now()) {
    const kept = new Set(),
      since = new Map();
    const c = data ? VM.collection(state, studentId, data) : { available: false, surahs: [] };
    if (c.available)
      for (const s of c.surahs)
        if (s.clips.length) {
          for (const clip of s.clips) kept.add(clip.submissionId);
          since.set(s.name, Math.min(...s.clips.map(clip => Date.parse(clip.approvedAt))));
        }
    /* build 20 (review of build 19, N-R19-01): a recording that a teacher's signature in form 1 (made before build 20) vouches for keeps its sound: that
       form covers the sound itself, so without it the signature could no longer be proven and would stop counting */
    const legacy = new Set(state.reviewAuthority?.legacyReviewIds || []),
      vouched = new Set();
    if (legacy.size) for (const e of state.events) if (e.type === 'review' && legacy.has(e.id)) vouched.add(e.payload.submissionId);
    const out = [];
    for (const e of state.events) {
      if (e.type !== 'submission' || e.studentId !== studentId || e.pruned !== undefined || kept.has(e.id) || vouched.has(e.id)) continue;
      const r = RQ.latestReview(state, e.id);
      if (!r) continue;
      const judged = Date.parse(r.createdAt);
      let reason = null,
        from = Infinity;
      if (refused(r.payload)) {
        reason = 'refused';
        from = judged + WEEK;
      }
      if (since.has(e.payload.surah)) {
        const f = Math.max(since.get(e.payload.surah), judged) + WEEK;
        if (f < from) {
          reason = 'surah-complete';
          from = f;
        }
      }
      const chars = charsOf(e.payload.audio);
      if (!reason || from > now || chars < 1) continue;
      out.push({
        id: e.id,
        studentId,
        surah: e.payload.surah,
        range: e.payload.range || '',
        reason,
        /* build 20 (N-R19-02): said aloud in the confirmation, since the owner's rule takes approved recordings too once their surah is whole in the mushaf */
        approved: r.payload.result === 'approved',
        from: new Date(from).toISOString(),
        chars
      });
    }
    return out;
  }
  /* about the bytes the sound takes on the device: base64 carries 3 bytes in 4 characters */
  const bytesOf = list => Math.round(list.reduce((n, x) => n + x.chars, 0) * 0.75);
  return { WEEK, refused, candidates, bytesOf };
});
