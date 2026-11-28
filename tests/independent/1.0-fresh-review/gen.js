/* Runs inside the app page (Playwright evaluate) in the flows harness: generates months of use for every student of the open family account. Review 1.0, 13 Nov 2026. */
async (o) => {
  const kids = state.students.map(s => s.id), fam = runtimeAccount.id, id = () => crypto.randomUUID().replace(/-/g, '');
  const order = [114,113,112,111,110,109,108,107,106,105,104,103,102,101,100,99,98,97,96,95,94,93,92,91,90,89,88,87,86,85,84,83,82,81,80,79,78,67,68,69,70,71,72,73,74,75,76,77];
  const sur = i => surahs.find(s => s.id === i), events = [], own = [], errs = {};
  let bad = 0;
  const push = e => { try { RQ.validateEvent(e); events.push(e); return true; } catch (err) { bad++; const k = e.type + ':' + err.message; errs[k] = (errs[k] || 0) + 1; return false; } };
  const review = (sub, at, judgement = 'by-heart', correct = true) => {
    const p = { submissionId: sub.id, kind: 'memorization', result: correct ? 'approved' : 'practice', note: '', nextDate: '', scheduleMode: 'adaptive-v1',
      criteria: { accuracy: correct ? 3 : 0, fluency: correct ? 3 : 0, recall: judgement === 'by-heart' ? 3 : judgement === 'little-help' ? 2 : 1 },
      recallEvidence: 'observed-first', progress: correct ? 'mastered' : 'improving', starOne: 'سمعه أحد الكبار في البيت', starTwo: 'سمّع من حفظه', nextStep: 'نراجعه في دورة السور',
      by: 'family', familyJudgement: judgement, ...(judgement === 'by-heart' ? { familyRecitation: correct ? 'correct' : 'unchecked' } : {}), familyAccount: fam,
      voiceMushaf: correct && sub.payload.fromAyah === 1 && sub.payload.toAyah === sur(surahs.find(s=>s.name===sub.payload.surah).id).count ? 'approved-recording' : 'excluded' };
    const e = { id: id(), type: 'review', studentId: sub.studentId, createdAt: at, payload: p };
    if (push(e)) own.push(e.id);
    return e;
  };
  const end = Date.parse(o.end);
  for (const [k, kid] of kids.entries()) {
    let si = 0, at = 1;
    const held = [];
    for (let d = o.days; d >= 1; d--) {
      const day = new Date(end - d * 864e5), iso = day.toISOString().slice(0, 10);
      if (day.getUTCDay() === 5) continue;
      const T = (h, m = 0) => `${iso}T${String(h).padStart(2, '0')}:${String(m + k).padStart(2, '0')}:00.000Z`;
      const s = sur(order[si % order.length]), n = Math.min(s.count, at + (k === 2 ? 2 : 4));
      let study; try { study = RQMushaf.plan(mushaf, s.id, at, n, 'pages2'); RQMushaf.validateStudy(mushaf, study, s.id, at, n); } catch { study = undefined; }
      const les = { id: id(), type: 'submission', studentId: kid, createdAt: T(5), payload: { surah: s.name, fromAyah: at, toAyah: n, range: at === n ? 'الآية ' + fmt(at) : 'الآيات ' + fmt(at) + '–' + fmt(n), kind: 'memorization', note: '', audio: 'data:audio/webm;base64,AAAA', studyDay: iso, ...(study ? { study } : {}) } };
      if (push(les)) { const r = review(les, T(6)); held.push({ les, r }); }
      push({ id: id(), type: 'practice', studentId: kid, createdAt: T(9), payload: { surah: s.name, fromAyah: at, toAyah: n, source: 'second', outcome: 'alone', studyDay: iso } });
      for (let j = 0; j < (o.reviews || 2) && held.length > 3; j++) {
        const old = held[(d * 7 + j * 13 + k) % (held.length - 1)];
        const rv = { id: id(), type: 'submission', studentId: kid, createdAt: T(14 + Math.floor(j / 10), (j % 10) * 5), payload: { ...old.les.payload, studyDay: iso, reviewOf: { submissionId: old.les.id, reviewId: old.r.id }, retrievalEvidence: { version: 1, phase: 'cold-recall', firstRecall: null } } };
        if (push(rv)) review(rv, T(15 + Math.floor(j / 10), (j % 10) * 5), (d + j) % 9 ? 'by-heart' : 'little-help');
      }
      at = n + 1;
      if (at > s.count) {
        const whole = { id: id(), type: 'submission', studentId: kid, createdAt: T(16), payload: { surah: s.name, fromAyah: 1, toAyah: s.count, range: 'السورة كاملة', kind: 'memorization', note: '', audio: 'data:audio/webm;base64,AAAA', studyDay: iso, purpose: 'surah-recital', study: RQMushaf.plan(mushaf, s.id, 1, s.count, 'surah'), retrievalEvidence: { version: 1, phase: 'cold-recall', firstRecall: null }, witnessed: true } };
        if (push(whole)) review(whole, T(17));
        si++; at = 1;
      }
    }
  }
  const t0 = performance.now();
  for (let i = 0; i < events.length; i += 1500) {
    const batch = events.slice(i, i + 1500);
    await RQStorage.change(db, st => ({ next: { ...st, events: RQ.sortEvents([...st.events, ...batch]) } }), { view: true });
  }
  const t1 = performance.now();
  await addFamilyOwn(own);
  return { made: events.length, bad, errs, own: own.length, insertMs: Math.round(t1 - t0), kids: kids.length,
    types: events.reduce((m, e) => ((m[e.type] = (m[e.type] || 0) + 1), m), {}) };
}
