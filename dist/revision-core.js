/* Transparent scheduling policy, not a fitted forgetting model or mastery score. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQRevision = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // Arabic-Indic digits in every child-facing label (review 0.37: «ص 604 س 8»).
  const ar = n => String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  /* Build 8 (panel of 10 Nov 2026): no interval beyond 30 days — the evidence for long gaps is on short separate facts, not a verbatim text recited
     by a child; the daily plan is the cycle (RQCumulative), which brings every memorized line back sooner. The child is no longer offered «تذكرت بسهولة»
     (children overrate their recall): his two answers are «احتجت مساعدة» (back tomorrow) and «سمّعتها وحدي» (no widening). Older records that carry a
     self-rated «easy» keep the rule they were saved under (never past seven days without an adult). */
  const INTERVALS = [1, 3, 7, 14, 30];
  const sorted = xs => xs.slice().sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  /* the stored quota that admits a part of this size (as in splitRange): one ayah, or the line count 1/2/3/6/10 (one line of slack), or a page, or two */
  function partQuota(words, lineByWord, begin, end) {
    const first = words.get(begin),
      last = words.get(end);
    if (first[1] === last[1] && first[2] === last[2]) return 'ayah';
    const n = new Set();
    for (let k = begin; k <= end; k++) if (lineByWord.has(k)) n.add(lineByWord.get(k));
    const q = ['1', '2', '3', '6', '10'].find(x => n.size <= +x + 1);
    if (q) return q;
    const pageOf = id => +String(lineByWord.get(id)).split(':')[0];
    return pageOf(end) - pageOf(begin) <= 1 ? 'page' : 'pages2';
  }
  function plus(day, n) {
    const d = new Date(day + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function key(p) {
    return JSON.stringify([
      p.surah,
      p.fromAyah || p.range,
      p.toAyah || '',
      p.kind === 'reading' ? 'reading' : 'memorization',
      p.study?.edition || '',
      p.study?.fromWord || '',
      p.study?.toWord || ''
    ]);
  }
  // Day policy (review of 15d103a, N-A18-03): a record's day is its stored studyDay; without one, the calendar day of createdAt on the device showing the plan
  // (as RQJourney.localDay, used for the daily new-memorization count). No historical time zone is inferred: none is stored.
  function localDay(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function eventDay(e) {
    return e.payload.studyDay || localDay(e.createdAt);
  }
  function outcome(review) {
    const r = review.payload;
    if (r.criteria?.recall === 1) return 'again';
    if (r.criteria?.recall === 2) return 'effort';
    if (r.criteria?.recall === 3) return 'easy';
    return r.criteria?.recall === undefined && r.result === 'approved' ? 'easy' : null;
  }
  function advance(observations) {
    const days = new Map(),
      rank = { again: 0, effort: 1, easy: 2, unknown: 3 };
    for (const o of observations) {
      const old = days.get(o.day);
      if (!old || rank[o.rating] < rank[old.rating]) days.set(o.day, o);
    }
    const ordered = [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
    let stage = 0,
      due = null,
      last = null;
    for (const o of ordered) {
      if (!due) {
        due = plus(o.day, 1);
        last = o;
        continue;
      }
      if (o.rating === 'again') {
        stage = 0;
        due = plus(o.day, 1);
      } else if (o.rating === 'effort') {
        stage = Math.max(0, stage - 1);
        due = plus(o.day, Math.min(3, INTERVALS[stage]));
      } else if (o.day >= due) {
        if (o.rating === 'easy') stage = Math.min(o.teacher ? INTERVALS.length - 1 : Math.max(2, stage), stage + 1);
        due = plus(o.day, o.rating === 'unknown' ? 1 : INTERVALS[stage]);
      }
      last = o;
    }
    return { stage, due, intervalDays: INTERVALS[stage], lastRating: last?.rating || 'unknown' };
  }
  // Authority lists become Sets once per authority object (review 0.37 perf: includes() on every review made screens O(n²)).
  const authoritySets = new WeakMap();
  function authSets(p) {
    let s = authoritySets.get(p);
    if (!s) {
      s = {
        rejected: new Set(p.rejectedReviewIds || []),
        strict: new Set(p.strictStudents || []),
        verified: new Set(p.verifiedReviewIds || []),
        family: new Set(p.familyReviewIds || [])
      };
      authoritySets.set(p, s);
    }
    return s;
  }
  function reviewAllowed(state, e) {
    const p = state.reviewAuthority;
    if (!p || typeof p !== 'object') return true;
    const s = authSets(p);
    if (s.rejected.has(e.id)) return false;
    if (e.payload?.by === 'family') return s.family.has(e.id);
    return !s.strict.has(e.studentId) || s.verified.has(e.id);
  }
  // «أحفظها من قبل» (owner decision, 1 Nov 2026): a whole-surah recital the child makes from memory for a surah he already knows (payload.origin 'prior').
  // Its judgement decides: recall 3 (by-heart) or 2 (little help) → the surah is known: it enters the review cycle (2 brings it back within days) and the
  // new lesson skips it; recall 1 (again) → not known: it stays out of the cycle and the surah is memorized in portions; unjudged → no effect yet.
  // A later 'again' on a surah already known is an ordinary observation (it comes back tomorrow), never a revocation. The recording is always kept.
  const priorCache = new WeakMap();
  function priorRecitals(state, studentId) {
    const events = state.events;
    let c = Array.isArray(events) ? priorCache.get(events) : null;
    const stamp = Array.isArray(events) ? events.length + ':' + (events.at(-1)?.id || '') : '';
    /* an array grown in place (tests, drafts) is a new stamp */ if (
      c &&
      c.auth === state.reviewAuthority &&
      c.stamp === stamp &&
      c.map.has(studentId)
    )
      return c.map.get(studentId);
    const result = priorCompute(state, studentId);
    if (Array.isArray(events)) {
      if (!c || c.auth !== state.reviewAuthority || c.stamp !== stamp) {
        c = { auth: state.reviewAuthority, stamp, map: new Map() };
        priorCache.set(events, c);
      }
      c.map.set(studentId, result);
    }
    return result;
  }
  function priorCompute(state, studentId) {
    const ev = sorted(state.events.filter(e => e.studentId === studentId && (e.type !== 'review' || reviewAllowed(state, e)))),
      last = new Map();
    for (const e of ev) if (e.type === 'review') last.set(e.payload.submissionId, e);
    const bySurah = new Map();
    for (const s of ev) {
      if (s.type !== 'submission' || s.payload.origin !== 'prior' || s.payload.purpose !== 'surah-recital') continue;
      const r = last.get(s.id),
        rating = r ? outcome(r) : null,
        judged = rating === 'again' ? 'again' : rating ? 'known' : 'pending';
      const x = bySurah.get(s.payload.surah) || { surah: s.payload.surah, recitals: [], known: false };
      x.recitals.push({ submission: s, review: r || null, rating, judged });
      if (judged === 'known') x.known = true;
      bySurah.set(s.payload.surah, x);
    }
    for (const x of bySurah.values()) {
      const latest = x.recitals.at(-1);
      x.latest = latest;
      x.status = x.known ? 'known' : latest.judged;
      x.pending = latest.judged === 'pending';
      x.excluded = new Set(x.recitals.filter(r => r.judged === 'pending' || (r.judged === 'again' && !x.known)).map(r => r.submission.id));
      /* a re-test the teacher set on a recital that is not known is not memorized material either, until a «من قبل» recital is judged known. The chain is followed
   transitively through reviewOf (an attempt on an attempt…), for this student only, to a fixed point (cycles and missing parents are harmless); a lesson
   recording without such a link is never excluded (N-A18-R3-02). */ if (!x.known) {
        const ids = new Set(x.recitals.map(r => r.submission.id));
        let grew = true;
        while (grew) {
          grew = false;
          for (const s of ev)
            if (s.type === 'submission' && !ids.has(s.id) && ids.has(s.payload.reviewOf?.submissionId)) {
              ids.add(s.id);
              x.excluded.add(s.id);
              grew = true;
            }
        }
      }
    }
    return bySurah;
  }
  function priorExcluded(state, studentId) {
    const out = new Set();
    for (const x of priorRecitals(state, studentId).values()) for (const id of x.excluded) out.add(id);
    return out;
  }
  function exactPlans(state, studentId) {
    const ev = sorted(state.events.filter(e => e.studentId === studentId && (e.type !== 'review' || reviewAllowed(state, e)))),
      groups = new Map(),
      skip = priorExcluded(state, studentId);
    for (const s of ev.filter(e => e.type === 'submission')) {
      const k = key(s.payload);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    }
    /* build 18 (fresh review of 1.0, P1-1): one pass gives each group its judgements and each recording its last judgement and last self-rating, in
       the order of the records — the same answers as filtering every record for every group and every recording, without the square */
    const groupOf = new Map(),
      byGroup = new Map(),
      lastReview = new Map(),
      lastSelf = new Map();
    for (const [k, subs] of groups) {
      byGroup.set(k, []);
      for (const s of subs) groupOf.set(s.id, k);
    }
    for (const e of ev)
      if (e.type === 'review') {
        const k = groupOf.get(e.payload.submissionId);
        if (k !== undefined) {
          byGroup.get(k).push(e);
          lastReview.set(e.payload.submissionId, e);
        }
      } else if (e.type === 'practice' && e.payload.retrieval) lastSelf.set(e.payload.retrieval.submissionId, e);
    const result = [];
    for (const [k, subs] of groups) {
      const reviews = byGroup.get(k),
        latest = reviews.at(-1);
      if (latest && latest.payload.scheduleMode !== 'adaptive-v1' && latest.payload.nextDate) {
        const source = subs.find(s => s.id === latest.payload.submissionId);
        result.push({
          key: k,
          submission: source,
          review: latest,
          automatic: false,
          firstDay: eventDay(subs[0]),
          due: latest.payload.nextDate,
          ...(skip.has(source.id)
            ? { notKnown: true }
            : {}) /* a teacher's date on a «من قبل» recital that is not known: kept as an appointment, never memorized material (N-A18-R2-03) */
        });
        continue;
      }
      /* «أحفظها من قبل» not known: out of the automatic cycle only; a teacher's explicit date above is kept (N-A18-01) */ subs.splice(
        0,
        subs.length,
        ...subs.filter(s => !skip.has(s.id))
      );
      if (!subs.length) continue;
      if (subs[0].payload.kind === 'reading') continue;
      const observations = subs.map(s => {
        const r = lastReview.get(s.id),
          self = lastSelf.get(s.id);
        const teacherRating = r ? outcome(r) : null;
        return {
          day: eventDay(s),
          rating:
            teacherRating ||
            (s.payload.retrievalEvidence?.firstRecall?.day === eventDay(s) ? s.payload.retrievalEvidence.firstRecall.rating : null) ||
            self?.payload.retrieval.rating ||
            'unknown',
          teacher: !!teacherRating && ['observed-first', 'cold-recording'].includes(r.payload.recallEvidence)
        };
      });
      const schedule = advance(observations),
        source = subs.at(-1);
      result.push({
        key: k,
        submission: source,
        automatic: true,
        firstDay: eventDay(subs[0]),
        ...schedule,
        review: {
          id: 'auto_' + source.id,
          studentId,
          type: 'review',
          createdAt: source.createdAt,
          payload: {
            submissionId: source.id,
            result: 'practice',
            note: '',
            nextDate: schedule.due,
            nextStep: latest?.payload.nextStep || 'حاول التذكر أولًا، ثم تحقّق من المصحف واستمع للتصحيح.'
          }
        }
      });
    }
    return result.sort((a, b) => a.due.localeCompare(b.due) || a.key.localeCompare(b.key));
  }
  /* Derive a non-overlapping ledger from immutable evidence. No synthetic events are stored.
   Callers without edition data retain the legacy exact-range planner. */
  /* build 18 (P1-1): the plans of a student depend only on the records, the authority and the mushaf; the child's home, the adults' home and the follow
     page asked for them several times per drawing. Kept per records array; a copy is returned, since a caller may sort it. */
  const planCache = new WeakMap(),
    dataIds = new WeakMap();
  let dataSeq = 0;
  function plans(state, studentId, data) {
    const ev = state.events;
    if (!Array.isArray(ev) || !ev.length) return plansOf(state, studentId, data);
    const stamp = ev.length + ':' + (ev.at(-1)?.id || '');
    let c = planCache.get(ev);
    if (!c || c.auth !== state.reviewAuthority || c.stamp !== stamp) {
      c = { auth: state.reviewAuthority, stamp, map: new Map() };
      planCache.set(ev, c);
    }
    if (data && typeof data === 'object' && !dataIds.has(data)) dataIds.set(data, ++dataSeq);
    const k = studentId + '|' + (data && typeof data === 'object' ? dataIds.get(data) : 'none');
    if (!c.map.has(k)) c.map.set(k, plansOf(state, studentId, data));
    return c.map.get(k).slice();
  }
  function plansOf(state, studentId, data) {
    const exact = exactPlans(state, studentId);
    if (!data?.words?.length) return exact;
    const words = new Map(data.words.map(w => [w[0], w]));
    const events = sorted(state.events.filter(e => e.studentId === studentId && (e.type !== 'review' || reviewAllowed(state, e))));
    const reviews = new Map(),
      self = new Map();
    for (const e of events) {
      if (e.type === 'review') reviews.set(e.payload.submissionId, e);
      if (e.type === 'practice' && e.payload.retrieval) self.set(e.payload.retrieval.submissionId, e);
    }
    function bounds(s) {
      const p = s.payload;
      if (p.kind === 'reading' || !p.study || p.study.edition !== data.metadata.edition) return null;
      const { fromWord: a, toWord: b } = p.study;
      if (!Number.isInteger(a) || !Number.isInteger(b) || a > b) return null;
      const first = words.get(a),
        last = words.get(b);
      if (!first || !last || first[1] !== last[1] || first[2] !== p.fromAyah || last[2] !== p.toAyah) return null;
      return { a, b, surah: first[1] };
    }
    const groups = new Map(),
      eligible = new Set(),
      skip = priorExcluded(state, studentId);
    for (const s of events.filter(e => e.type === 'submission' && !skip.has(e.id))) {
      const range = bounds(s);
      if (!range) continue;
      eligible.add(s.id);
      const group = JSON.stringify([s.payload.surah, range.surah, s.payload.study.edition]);
      if (!groups.has(group)) groups.set(group, []);
      const review = reviews.get(s.id),
        rating = review ? outcome(review) : null,
        marks = (review?.payload.marks || []).filter(m => m >= range.a && m <= range.b);
      groups.get(group).push({
        ...range,
        s,
        marks,
        observation: {
          day: eventDay(s),
          rating:
            rating ||
            (s.payload.retrievalEvidence?.firstRecall?.day === eventDay(s) ? s.payload.retrievalEvidence.firstRecall.rating : null) ||
            self.get(s.id)?.payload.retrieval.rating ||
            'unknown',
          teacher: !!rating && ['observed-first', 'cold-recording'].includes(review.payload.recallEvidence)
        }
      });
    }
    // Explicit teacher appointments retain their complete original task, even if they overlap.
    const retained = exact.filter(p => !p.automatic || !eligible.has(p.submission.id));
    // A08: an appointment whose every word the child has recited in parts (attempts carrying its review id) is complete for the planner; it no longer
    // reserves its range, so the surah returns to the automatic cycle with those attempts as its history (N-A08-R2-01).
    const partsComplete = (p, range) => {
      const covered = new Set();
      for (const e of events) {
        if (
          e.type !== 'submission' ||
          e.payload.reviewOf?.reviewId !== p.review?.id ||
          e.payload.reviewOf?.submissionId !== p.submission.id ||
          Date.parse(e.createdAt) < Date.parse(p.review.createdAt)
        )
          continue;
        const r = bounds(e);
        if (!r || (r.a === range.a && r.b === range.b)) continue;
        for (let n = r.a; n <= r.b; n++) covered.add(n);
      }
      if (!covered.size) return false;
      for (let n = range.a; n <= range.b; n++) if (!covered.has(n) && words.has(n)) return false;
      return true;
    };
    const reserved = retained
      .filter(p => !p.automatic && p.submission.payload.kind !== 'reading')
      .map(p => ({ p, range: bounds(p.submission) }))
      .filter(x => x.range && !partsComplete(x.p, x.range));
    const lineByWord = new Map();
    for (const l of data.lines) if (l.type === 'ayah') for (let n = l.first; n <= l.last; n++) lineByWord.set(n, l.page + ':' + l.line);
    const budget = state.students?.find(s => s.id === studentId)?.reviewLines || 10;
    // Teacher word marks: the ayah holding a marked word becomes its own ledger segment and its observation that day counts as 'again', so it returns sooner while the rest keeps its interval.
    const ayahSpan = new Map();
    for (const w of data.words) {
      const k = w[1] + ':' + w[2],
        cur = ayahSpan.get(k);
      if (!cur) ayahSpan.set(k, { a: w[0], b: w[0] });
      else {
        cur.a = Math.min(cur.a, w[0]);
        cur.b = Math.max(cur.b, w[0]);
      }
    }
    // A mark widens to its whole connected unit (review 0.37 P0 #6): a unit is never reviewed in halves.
    const unitItems = Array.isArray(data.units?.items) ? data.units.items : [];
    const spanOf = id => {
      const w = words.get(id);
      if (!w) return null;
      const u = unitItems.find(u => u.surah === w[1] && w[2] >= u.from && w[2] <= u.to);
      if (!u) return ayahSpan.get(w[1] + ':' + w[2]);
      const a = ayahSpan.get(w[1] + ':' + u.from),
        b = ayahSpan.get(w[1] + ':' + u.to);
      return a && b ? { a: a.a, b: b.b } : ayahSpan.get(w[1] + ':' + w[2]);
    };
    const Mu = typeof RQMushaf !== 'undefined' ? RQMushaf : typeof require === 'function' ? require('./mushaf-core.js') : null,
      ixm = Mu ? Mu.index(data) : null;
    // Budget splits fall on an ayah/unit end or a permitted waqf only; with none in reach the segment grows past the budget instead of cutting raw.
    const cutOk = id => (Mu ? Mu.anyEnd(data, ixm, id) : true);
    const result = [...retained];
    for (const rows of groups.values()) {
      const blocks = reserved.filter(
        x => x.p.submission.payload.surah === rows[0].s.payload.surah && x.p.submission.payload.study.edition === data.metadata.edition
      );
      /* build 29 (cold review of build 28, ع3): a mark brings its ayah back as its own piece until a later recital covers it again; then it rejoins its
         piece. Neighbouring pieces that now share one schedule are recited as one (below). Before, every mark and every attempt left a permanent cut,
         and a six-year-old reached about thirty recordings a day. */
      const timeOf = x => x.s.createdAt || '',
        markedSpans = rows
          .flatMap(x =>
            x.marks
              .map(spanOf)
              .filter(Boolean)
              .filter(sp => !rows.some(y => timeOf(y) > timeOf(x) && y.a <= sp.a && y.b >= sp.b))
          )
          .filter(Boolean);
      const points = [
        ...new Set([
          ...rows.flatMap(x => [x.a, x.b + 1]),
          ...blocks.flatMap(x => [x.range.a, x.range.b + 1]),
          ...markedSpans.flatMap(sp => [
            Math.max(
              sp.a,
              rows.reduce((m, x) => Math.min(m, x.a), Infinity)
            ),
            Math.min(
              sp.b,
              rows.reduce((m, x) => Math.max(m, x.b), -Infinity)
            ) + 1
          ])
        ])
      ].sort((a, b) => a - b);
      const segments = [];
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i],
          b = points[i + 1] - 1,
          history = rows.filter(x => x.a <= a && x.b >= b);
        if (!history.length || blocks.some(x => x.range.a <= b && x.range.b >= a)) continue;
        const schedule = advance(
          history.map(x => (x.marks.some(m => m >= a && m <= b) ? { ...x.observation, rating: 'again' } : x.observation))
        );
        const prev = segments.at(-1);
        /* neighbours with the same schedule are one piece: one recording, one judgement (each part keeps its own evidence in the ledger) */
        if (prev && prev.b + 1 === a && JSON.stringify(prev.schedule) === JSON.stringify(schedule)) {
          prev.b = b;
          for (const x of history) if (!prev.history.includes(x)) prev.history.push(x);
          continue;
        }
        segments.push({ a, b, history: [...history], schedule });
      }
      for (const seg of segments) {
        const { a, b, schedule } = seg,
          history = seg.history.sort((x, y) => timeOf(x).localeCompare(timeOf(y)));
        const source = history.at(-1).s,
          firstDay = history.map(x => eventDay(x.s)).sort()[0];
        // Split only derived automatic tasks at source line boundaries, never audio or stored events.
        let begin = a,
          lines = new Set();
        function emit(end) {
          const first = words.get(begin),
            last = words.get(end);
          /* build 29 (cold review of build 28, ح1): a part cut from a longer recording (a whole-surah recital, a marked word) carries the quota of its
             own size, not the source's — a «surah» quota on part of a surah was refused when the child opened it, and today's session stopped there */
          const study = { ...source.payload.study, fromWord: begin, toWord: end, quota: partQuota(words, lineByWord, begin, end) };
          const payload = {
            ...source.payload,
            study,
            fromAyah: first[2],
            toAyah: last[2],
            range: 'الآيات ' + ar(first[2]) + '–' + ar(last[2]) + ' · المقطع المظلّل'
          };
          const reviewId = 'auto_words_' + begin + '_' + end;
          const startLine = lineByWord.get(begin).split(':').map(ar),
            endLine = lineByWord.get(end).split(':').map(ar);
          payload.range =
            'ص ' +
            startLine[0] +
            ' س ' +
            startLine[1] +
            ' — ص ' +
            endLine[0] +
            ' س ' +
            endLine[1] +
            ' · ' +
            (first[2] === last[2] ? 'الآية ' + ar(first[2]) : 'الآيات ' + ar(first[2]) + '–' + ar(last[2])) +
            ' · المقطع المظلّل';
          result.push({
            key: JSON.stringify([data.metadata.edition, rows[0].surah, begin, end]),
            submission: { ...source, payload },
            automatic: true,
            firstDay,
            ...schedule,
            ledger: { edition: data.metadata.edition, fromWord: begin, toWord: end, evidenceIds: history.map(x => x.s.id) },
            review: {
              id: reviewId,
              studentId,
              type: 'review',
              createdAt: source.createdAt,
              payload: {
                submissionId: source.id,
                result: 'practice',
                note: '',
                nextDate: schedule.due,
                nextStep: reviews.get(source.id)?.payload.nextStep || 'حاول التذكر أولًا، ثم تحقّق من المصحف واستمع للتصحيح.'
              }
            }
          });
        }
        for (let n = a; n <= b; n++) {
          const line = lineByWord.get(n);
          if (!line) throw Error('حدود سجل المراجعة لا تطابق سطور الطبعة.');
          if (!lines.has(line) && lines.size >= budget) {
            let cut = n - 1;
            while (cut >= begin && !cutOk(cut)) cut--;
            if (cut >= begin) {
              emit(cut);
              begin = cut + 1;
              lines = new Set();
              for (let k = begin; k < n; k++) lines.add(lineByWord.get(k));
            }
          }
          lines.add(line);
        }
        emit(b);
      }
    }
    return result.sort((a, b) => a.due.localeCompare(b.due) || a.key.localeCompare(b.key));
  }
  // A08 (1.0): a teacher's appointment larger than the day's budget is recited in consecutive parts. The parts are derived here from the task's
  // words minus the words the child already recited for this appointment (exclude), cut at an ayah or unit end or a permitted waqf, each within
  // `budget` lines. A single ayah longer than the budget cannot be cut: it becomes a part of its own, flagged overBudget, never dropped.
  // Nothing is stored: parts are recomputed from evidence, so a changed daily budget re-plans only what remains.
  function splitRange(data, payload, { budget = 10, exclude = new Set() } = {}) {
    if (!data?.words?.length || !payload?.study || payload.study.edition !== data.metadata.edition) return null;
    const words = new Map(data.words.map(w => [w[0], w])),
      { fromWord: a, toWord: b } = payload.study;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a > b || !words.has(a) || !words.has(b)) return null;
    const lineByWord = new Map();
    for (const l of data.lines) if (l.type === 'ayah') for (let n = l.first; n <= l.last; n++) lineByWord.set(n, l.page + ':' + l.line);
    const Mu = typeof RQMushaf !== 'undefined' ? RQMushaf : typeof require === 'function' ? require('./mushaf-core.js') : null,
      ixm = Mu ? Mu.index(data) : null;
    // A part ends at an ayah (or unit) end, so no ayah is split between two days; only an ayah that alone exceeds the budget is cut at a permitted waqf, and if even that is impossible it stays whole, over budget.
    const ayahEndOk = id => (Mu ? Mu.validEnd(data, ixm, id) : true),
      waqfOk = id => (Mu ? Mu.anyEnd(data, ixm, id) : true);
    const parts = [];
    let begin = null,
      lines = new Set(),
      over = false;
    // A part carries the stored quota that admits it (the line count plus the snapped end), so the child's recording for the part is validated like any other recording of that size; a part never spans more than three pages.
    const pageOf = line => +line.split(':')[0],
      quotaFor = (first, last, begin, end) => {
        if (first[2] === last[2]) return 'ayah';
        const n = new Set();
        for (let k = begin; k <= end; k++) n.add(lineByWord.get(k));
        const q = ['1', '2', '3', '6', '10'].find(x => n.size <= +x + 1);
        if (q) return q;
        const span = pageOf(lineByWord.get(end)) - pageOf(lineByWord.get(begin));
        return span <= 1 ? 'page' : 'pages2';
      };
    const emit = end => {
      const first = words.get(begin),
        last = words.get(end);
      const study = { ...payload.study, fromWord: begin, toWord: end, quota: quotaFor(first, last, begin, end) };
      const startLine = lineByWord.get(begin).split(':').map(ar),
        endLine = lineByWord.get(end).split(':').map(ar);
      parts.push({
        ...payload,
        study,
        fromAyah: first[2],
        toAyah: last[2],
        range:
          'ص ' +
          startLine[0] +
          ' س ' +
          startLine[1] +
          ' — ص ' +
          endLine[0] +
          ' س ' +
          endLine[1] +
          ' · ' +
          (first[2] === last[2] ? 'الآية ' + ar(first[2]) : 'الآيات ' + ar(first[2]) + '–' + ar(last[2])) +
          ' · جزء من موعد المعلم',
        overBudget: over
      });
      begin = null;
      lines = new Set();
      over = false;
    };
    // Recited words (exclude) end a part only at an ayah/unit end or a permitted waqf: a recited stretch that stops at a plain word is recited again up to
    // that boundary, and a part never begins at a plain word either (it backs up to the previous boundary, re-including recited words), so the exclusion itself never creates a boundary.
    const skipping = n => exclude.has(n) && (begin === null || waqfOk(n - 1));
    for (let n = a; n <= b; n++) {
      if (skipping(n)) {
        if (begin !== null) emit(n - 1);
        continue;
      }
      const line = lineByWord.get(n);
      if (!line) throw Error('حدود سجل المراجعة لا تطابق سطور الطبعة.');
      if (begin === null) {
        begin = n;
        while (begin > a && !waqfOk(begin - 1)) begin--;
        lines = new Set();
        for (let k = begin; k < n; k++) lines.add(lineByWord.get(k));
      } else if (!lines.has(line) && (lines.size >= budget || pageOf(line) > pageOf(lineByWord.get(begin)) + 2)) {
        let cut = n - 1;
        while (cut >= begin && !ayahEndOk(cut)) cut--;
        if (cut < begin) {
          cut = n - 1;
          while (cut >= begin && !waqfOk(cut)) cut--;
        }
        if (cut >= begin) {
          const rest = [];
          for (let k = cut + 1; k < n; k++) rest.push(lineByWord.get(k));
          emit(cut);
          begin = cut + 1;
          lines = new Set(rest);
        } else over = true;
      }
      lines.add(line);
      if (lines.size > budget) over = true;
      if (over && ayahEndOk(n)) emit(n); /* an over-budget ayah (or unit) ends its part at once: the next ayah starts a new one */
    }
    if (begin !== null) emit(b);
    return parts;
  }
  function due(state, studentId, day, data) {
    return plans(state, studentId, data).filter(p => p.due <= day);
  }
  function dailyLimit(state, studentId, day, max = state.students?.find(p => p.id === studentId)?.reviewLimit || 3) {
    const done = new Set(
      state.events
        .filter(e => e.type === 'submission' && e.studentId === studentId && e.payload.reviewOf && eventDay(e) === day)
        .map(e => key(e.payload))
    );
    return { done: done.size, remaining: Math.max(0, max - done.size), max };
  }
  return {
    INTERVALS,
    plus,
    key,
    eventDay,
    localDay,
    advance,
    plans,
    due,
    dailyLimit,
    reviewAllowed,
    splitRange,
    priorRecitals,
    priorExcluded,
    outcome
  };
});
