/* Derived recording collection. No audio edits, saved approvals or mastery events. */
(function (root, factory) {
  const api = factory(
    typeof module === 'object' && module.exports ? require('./core.js') : root.RQ,
    typeof module === 'object' && module.exports ? require('./learning-core.js') : root.RQLearning
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQVoiceMushaf = api;
})(globalThis, function (RQ, L) {
  'use strict';
  const indexes = new WeakMap();
  function sourceWords(data, surah) {
    if (!indexes.has(data)) {
      const map = new Map();
      for (const w of data.words)
        if (!/^[٠-٩]+$/.test(w[4])) {
          if (!map.has(w[1])) map.set(w[1], []);
          map.get(w[1]).push(w);
        }
      indexes.set(data, map);
    }
    return indexes.get(data).get(surah) || [];
  }
  function scope(payload, data, surah) {
    const from = payload.fromAyah,
      to = payload.toAyah;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > surah.count) return null;
    const all = sourceWords(data, surah.id),
      words = all.filter(w => w[2] >= from && w[2] <= to);
    if (!words.length) return null;
    const st = payload.study;
    if (
      st &&
      (st.edition !== data.metadata.edition ||
        st.fromWord > words[0][0] ||
        st.toWord < words.at(-1)[0] ||
        !Number.isInteger(st.fromWord) ||
        !Number.isInteger(st.toWord) ||
        all.some(w => w[0] >= st.fromWord && w[0] <= st.toWord && (w[2] < from || w[2] > to)))
    )
      return null;
    return { from, to };
  }
  /* Build 9 (owner, 10 Nov 2026): one voice mushaf, each recording marked by who approved it. A teacher's signed review; a sheikh or teacher holding an
     ijazah, or a teacher, named by the family; the family itself. The family's judgements enter on the same terms as the certificate. */
  const TIER = { family: 1, teacher: 2, mujaz: 3, signed: 4 };
  function tierOf(review) {
    const p = review.payload;
    if (p.by !== 'family') return 'signed';
    if (p.familyRelay !== 'teacher') return 'family';
    return p.heardBy?.rank === 'mujaz' ? 'mujaz' : 'teacher';
  }
  function plan(clips, count) {
    const at = new Map();
    for (const clip of clips) {
      if (!at.has(clip.from)) at.set(clip.from, []);
      at.get(clip.from).push(clip);
    }
    for (const list of at.values())
      list.sort(
        (a, b) =>
          b.to - a.to ||
          (TIER[b.tier] || 0) - (TIER[a.tier] || 0) /* the same span approved twice: the higher approval is the one heard */ ||
          Date.parse(b.approvedAt) - Date.parse(a.approvedAt) ||
          b.reviewId.localeCompare(a.reviewId)
      );
    const dp = new Array(count + 2);
    dp[count + 1] = { covered: 0, clips: [] };
    for (let a = count; a >= 1; a--) {
      let best = dp[a + 1];
      for (const c of at.get(a) || []) {
        const tail = dp[c.to + 1],
          covered = c.to - a + 1 + tail.covered;
        if (covered > best.covered || (covered === best.covered && tail.clips.length + 1 < best.clips.length))
          best = { covered, clips: [c, ...tail.clips] };
      }
      dp[a] = best;
    }
    return dp[1];
  }
  function collection(state, studentId, data) {
    if (data?.metadata?.edition !== 'qpc-v2-1421h' || !Array.isArray(data.words))
      return { available: false, surahs: [], covered: 0, clips: 0 };
    const verified = new Set([...(state.reviewAuthority?.verifiedReviewIds || []), ...(state.reviewAuthority?.familyReviewIds || [])]),
      rejected = new Set(state.reviewAuthority?.rejectedReviewIds || []),
      latest = new Map();
    for (const r of state.events) {
      if (r.type !== 'review' || r.studentId !== studentId || !verified.has(r.id) || rejected.has(r.id)) continue;
      const old = latest.get(r.payload.submissionId);
      if (
        !old ||
        Date.parse(r.createdAt) > Date.parse(old.createdAt) ||
        (Date.parse(r.createdAt) === Date.parse(old.createdAt) && r.id.localeCompare(old.id) > 0)
      )
        latest.set(r.payload.submissionId, r);
    }
    const chapters = RQ.surahs.map(s => ({ ...s, clips: [], pending: 0, partial: 0 })),
      byName = new Map(chapters.map(s => [s.name, s]));
    for (const event of state.events) {
      /* build 19: a recording whose sound an adult removed cannot be heard */
      if (event.type !== 'submission' || event.studentId !== studentId || event.pruned !== undefined) continue;
      const chapter = byName.get(event.payload.surah);
      if (!chapter) continue;
      const review = latest.get(event.id);
      if (
        !review ||
        !verified.has(review.id) ||
        review.studentId !== studentId ||
        /* build 11 (owner): admitted by the approval of the recitation alone; whether it was from memory is said beside it, not required */
        review.payload.criteria?.accuracy !== 3 ||
        review.payload.criteria?.fluency !== 3
      )
        continue;
      if (review.payload.voiceMushaf !== 'approved-recording') {
        if (review.payload.voiceMushaf !== 'excluded') chapter.pending++;
        continue;
      }
      const span = scope(event.payload, data, chapter);
      if (!span) {
        chapter.partial++;
        continue;
      }
      const audio = event.payload.audio;
      if (
        !(
          (typeof audio === 'string' && audio.startsWith('data:audio/')) ||
          (audio?.format === 'rafiq-local-audio' && audio.field === 'audio' && audio.chars > 0)
        )
      )
        continue;
      chapter.clips.push({
        submissionId: event.id,
        reviewId: review.id,
        surah: chapter.id,
        ...span,
        recordedAt: event.createdAt,
        approvedAt: review.createdAt,
        kind: event.payload.kind,
        fingerprint: review.proof?.fingerprint || '',
        tier: tierOf(review),
        by: review.payload.heardBy?.name || '',
        memory: event.payload.kind !== 'reading' && review.payload.criteria.recall === 3
      });
    }
    let covered = 0,
      clips = 0;
    const tiers = { signed: 0, mujaz: 0, teacher: 0, family: 0 },
      tierSurahs = { signed: 0, mujaz: 0, teacher: 0, family: 0 };
    let whole = 0,
      waiting = 0;
    for (const s of chapters) {
      /* Build 13 (owner, 11 Nov 2026): «السورة كاملة فقط». The child's mushaf is built of surahs: a surah enters when one approved recording holds
         all of it. An approved recording of part of a surah is kept aside, heard from the same page, and waits for the whole surah. Nothing stored
         changes: this is derived, as before. */
      const order = (a, b) =>
        a.from - b.from || a.to - b.to || Date.parse(b.approvedAt) - Date.parse(a.approvedAt) || b.reviewId.localeCompare(a.reviewId);
      s.portions = s.clips.filter(c => !(c.from === 1 && c.to === s.count)).sort(order);
      s.clips = s.clips.filter(c => c.from === 1 && c.to === s.count);
      waiting += s.portions.length;
      if (s.clips.length) whole++;
      s.clips.sort(
        (a, b) =>
          a.from - b.from || a.to - b.to || Date.parse(b.approvedAt) - Date.parse(a.approvedAt) || b.reviewId.localeCompare(a.reviewId)
      );
      const ids = new Set();
      for (const c of s.clips) for (let a = c.from; a <= c.to; a++) ids.add(a);
      s.covered = ids.size;
      const chosen = plan(s.clips, s.count);
      s.playlist = chosen.clips;
      s.listeningCovered = chosen.covered;
      s.continuous = chosen.covered === s.count;
      s.wholeTake = s.clips.some(c => c.from === 1 && c.to === s.count);
      s.missing = Array.from({ length: s.count }, (_, i) => i + 1).filter(a => !ids.has(a));
      covered += s.covered;
      clips += s.clips.length;
      /* each ayah counted once, under the highest approval it has */
      const best = new Map();
      for (const c of s.clips) for (let a = c.from; a <= c.to; a++) if ((TIER[best.get(a)] || 0) < TIER[c.tier]) best.set(a, c.tier);
      for (const t of best.values()) tiers[t]++;
      if (s.playlist[0]) tierSurahs[s.playlist[0].tier]++;
    }
    return { available: true, surahs: chapters, covered, clips, tiers, tierSurahs, whole, waiting };
  }
  function eligible(state, studentId, data, id) {
    /* the approved portions kept aside may be heard too */
    return collection(state, studentId, data).surahs.some(
      s => s.clips.some(c => c.submissionId === id) || s.portions.some(c => c.submissionId === id)
    );
  }
  return { scope, plan, collection, eligible, TIER };
});
