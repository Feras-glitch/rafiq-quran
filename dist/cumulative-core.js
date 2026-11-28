/* Cumulative workload planning over source words; no changes to Quran data. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQCumulative = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const days = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
  function lane(first, today) {
    const age = days(first, today);
    return age < 7 ? 'recent' : age < 30 ? 'weekly' : 'monthly';
  }
  function createCoverage(data) {
    const words = new Map(data.words.map(w => [w[0], w])),
      lineByWord = new Map();
    for (const l of data.lines) if (l.type === 'ayah') for (let n = l.first; n <= l.last; n++) lineByWord.set(n, l.page + ':' + l.line);
    return p => {
      let selected;
      if (p.study) {
        if (p.study.edition !== data.metadata.edition) return { words: new Set(), lines: new Set() };
        selected = [];
        for (let n = Math.max(data.words[0][0], p.study.fromWord); n <= Math.min(data.words.at(-1)[0], p.study.toWord); n++) {
          const w = words.get(n);
          if (w) selected.push(w);
        }
      } else
        selected = data.words.filter(w => w[1] === p.surahId && Number.isInteger(p.fromAyah) && w[2] >= p.fromAyah && w[2] <= p.toAyah);
      return { words: new Set(selected.map(w => w[0])), lines: new Set(selected.map(w => lineByWord.get(w[0])).filter(Boolean)) };
    };
  }
  function rotation(day) {
    const a = ['recent', 'weekly', 'monthly'],
      n = Math.floor(Date.parse(day + 'T12:00:00Z') / 86400000) % 3;
    return [...a.slice(n), ...a.slice(0, n)];
  }
  const union = sets => new Set(sets.flatMap(s => [...s]));
  function choose(
    items,
    {
      lineBudget = 10,
      itemBudget = 3,
      doneWords = new Set(),
      doneLines = new Set(),
      doneLanes = new Set(),
      laneOrder = ['recent', 'weekly', 'monthly']
    } = {}
  ) {
    let occupied = new Set(doneLines),
      used = new Set(doneWords);
    const selected = [],
      oversized = [];
    let candidates = items.filter(x => ![...x.coverage.words].some(w => used.has(w)));
    const order = laneOrder;
    let weakTaken = false;
    while (selected.length < itemBudget && candidates.length) {
      let pick = candidates.find(x => !x.automatic) || (!weakTaken && candidates.find(x => x.lastRating === 'again'));
      if (!pick)
        pick =
          order
            .filter(g => !doneLanes.has(g))
            .map(g => candidates.find(x => x.lane === g))
            .find(Boolean) || candidates[0];
      candidates = candidates.filter(x => x !== pick);
      const next = union([occupied, pick.coverage.lines]);
      if (next.size > lineBudget) {
        if (pick.coverage.lines.size > lineBudget) oversized.push(pick);
        continue;
      }
      selected.push(pick);
      if (pick.lastRating === 'again') weakTaken = true;
      occupied = next;
      for (const w of pick.coverage.words) used.add(w);
      doneLanes.add(pick.lane);
      candidates = candidates.filter(x => ![...x.coverage.words].some(w => used.has(w)));
    }
    return { selected, oversized, lines: occupied.size, remainingLines: Math.max(0, lineBudget - occupied.size) };
  }
  // 0.38 line-budget planner, kept for comparison and tests. The app uses organize() below (owner decision 0.39).
  function organizeLines(state, id, today, plans, coverage, dayOf, plus) {
    const profile = state.students.find(p => p.id === id),
      lineBudget = profile?.reviewLines || 10,
      maxItems = profile?.reviewLimit || 3;
    const ev = state.events.filter(e => e.studentId === id && e.type === 'submission'),
      decorate = p => ({ ...p, lane: lane(p.firstDay || dayOf(p.submission), today), coverage: coverage(p.submission.payload) }),
      all = plans.map(decorate).filter(p => p.coverage.words.size);
    const memory = all.filter(p => p.submission.payload.kind !== 'reading'),
      known = union(memory.map(p => p.coverage.words)),
      knownLines = union(memory.map(p => p.coverage.lines));
    const reviews = ev.filter(e => e.payload.reviewOf),
      doneToday = reviews.filter(e => dayOf(e) === today),
      doneWords = union(doneToday.map(e => coverage(e.payload).words)),
      doneLines = union(doneToday.map(e => coverage(e.payload).lines));
    const doneKeys = new Set(
      doneToday.map(e =>
        JSON.stringify([
          e.payload.surah,
          e.payload.study?.fromWord,
          e.payload.study?.toWord,
          e.payload.fromAyah,
          e.payload.toAyah,
          e.payload.kind === 'reading' ? 'reading' : 'memorization',
          e.payload.study?.edition
        ])
      )
    );
    const doneLanes = new Set(all.filter(p => [...p.coverage.words].some(w => doneWords.has(w))).map(p => p.lane));
    const due = all.filter(p => !p.attempt && p.due <= today);
    const result = choose(due, {
      lineBudget,
      itemBudget: Math.max(0, maxItems - doneKeys.size),
      doneWords,
      doneLines,
      doneLanes: new Set(doneLanes),
      laneOrder: rotation(today)
    });
    const coverageIn = n =>
      union(reviews.filter(e => days(dayOf(e), today) >= 0 && days(dayOf(e), today) < n).map(e => coverage(e.payload).words));
    const seen7 = coverageIn(7),
      seen30 = coverageIn(30);
    const forecast = [],
      placed = new Set();
    for (let n = 0; n < 7; n++) {
      const day = plus(today, n),
        pool = all.filter(p => !p.attempt && p.due <= day && !placed.has(p.key));
      const slots = choose(pool, {
        lineBudget,
        itemBudget: n ? maxItems : Math.max(0, maxItems - doneKeys.size),
        doneWords: n ? new Set() : doneWords,
        doneLines: n ? new Set() : doneLines,
        doneLanes: n ? new Set() : new Set(doneLanes),
        laneOrder: rotation(day)
      });
      for (const p of slots.selected) placed.add(p.key);
      forecast.push({ day, items: slots.selected, lines: slots.lines });
    }
    const selectedKeys = new Set(result.selected.map(p => p.key)),
      pending = due.filter(p => ![...p.coverage.words].some(w => doneWords.has(w)));
    const oldest = pending.map(p => p.due).sort()[0] || null;
    const diagnostics = {
      overdueCount: pending.filter(p => p.due < today).length,
      oldestDue: oldest,
      oldestDays: oldest ? Math.max(0, days(oldest, today)) : 0,
      deferredCount: pending.filter(p => !selectedKeys.has(p.key)).length,
      blocked: pending.filter(p => p.coverage.lines.size > lineBudget),
      lanes: ['recent', 'weekly', 'monthly'].map(lane => {
        const items = pending.filter(p => p.lane === lane);
        return { lane, count: items.length, oldestDays: items.length ? Math.max(0, ...items.map(p => days(p.due, today))) : 0 };
      })
    };
    return {
      ...result,
      diagnostics,
      all,
      due,
      lineBudget,
      maxItems,
      knownWords: known.size,
      knownLines: knownLines.size,
      covered7: [...known].filter(w => seen7.has(w)).length,
      covered30: [...known].filter(w => seen30.has(w)).length,
      forecast,
      unplaced: all.filter(p => !p.attempt && p.due <= plus(today, 6) && !placed.has(p.key)),
      unmeasurable: plans.length - all.length
    };
  }

  // Owner decision 0.39 (from the 0.37 review): review is planned in minutes, not in a count of pieces, and memorized surahs turn in a cycle.
  // Each day, in this order, until the minutes are used: the teacher's own appointments; everything memorized in the last 7 days (recited daily, child first);
  // pieces the child needed help with ('again'); then the cycle. Since 0.41 the cycle is least-recently-reviewed: the older memorized pieces whose oldest word was
  // reviewed longest ago come first, so a piece deferred today is first tomorrow and nothing starves (0.41 review: fixed day slots left words unseen for 32–40 days).
  const SECONDS_PER_LINE = 20,
    CYCLE_SHARE = 0.7,
    RECENT_SHARE = 0.5;
  const L_sameTask = (a, b) => a.surah === b.surah && a.study?.fromWord === b.study?.fromWord && a.study?.toWord === b.study?.toWord;
  function ageMinutes(profile) {
    const age = typeof RQ !== 'undefined' && RQ.ageOf ? RQ.ageOf(profile) : profile?.age; /* the age grows (build 6, م5) */
    return Number.isInteger(age) && age <= 8 ? 10 : 15;
  }
  /* Build 29 (owner accepted longer sessions, 27 Nov 2026; the 12-week simulation of the cold review: a child memorizing 8 lines a day needs about
     30 minutes of review, not 10). Without a time chosen by an adult, the minutes follow what was memorized in the last 7 days: about 3 lines a day
     keep 15 minutes, 4–5 lines a day 20, 6 or more 30. Never below the age's own minutes; a time the adult chose always stands. */
  function loadMinutes(recentLines) {
    return recentLines >= 40 ? 30 : recentLines >= 25 ? 20 : recentLines >= 15 ? 15 : 0;
  }
  function minutesFor(profile, recentLines = 0) {
    return profile?.reviewMinutes || Math.max(ageMinutes(profile), loadMinutes(recentLines));
  }
  function organize(state, id, today, plans, coverage, dayOf, plus, split = null, { lineBudget: budgetOverride } = {}) {
    const profile = state.students.find(p => p.id === id),
      recentLines = (() => {
        const lines = new Set();
        for (const p of plans)
          if (lane(p.firstDay || dayOf(p.submission), today) === 'recent')
            for (const l of coverage(p.submission.payload).lines) lines.add(l);
        return lines.size;
      })(),
      minutes = minutesFor(profile, recentLines),
      lineBudget =
        budgetOverride ||
        Math.max(
          6,
          Math.floor((minutes * 60) / SECONDS_PER_LINE)
        ); /* budgetOverride: tests only, to reach the long-ayah case the real minimum (15 lines) cannot reach with this edition (longest ayah 7 lines) */
    const ev = state.events.filter(e => e.studentId === id && e.type === 'submission'),
      decorate = p => ({ ...p, lane: lane(p.firstDay || dayOf(p.submission), today), coverage: coverage(p.submission.payload) });
    let all = plans.map(decorate).filter(p => p.coverage.words.size);
    // A08 (1.0): a teacher's appointment larger than the day's budget becomes consecutive parts, derived from its words minus the words the child already
    // recited for it (attempts carrying this review's id). The first part keeps the appointment's date, the next ones follow day by day; a changed budget
    // re-splits only what remains. When every word was recited the appointment is complete for the planner; it never counts as a full-surah recital.
    const appointments = [];
    if (split)
      all = all.flatMap(p => {
        if (p.automatic || p.submission.payload.kind === 'reading' || p.attempt) return [p];
        const attempts = ev.filter(
          s =>
            s.payload.reviewOf?.reviewId === p.review.id &&
            s.payload.reviewOf?.submissionId === p.submission.id &&
            Date.parse(s.createdAt) >= Date.parse(p.review.createdAt) &&
            !L_sameTask(s.payload, p.submission.payload)
        );
        if (!attempts.length && p.coverage.lines.size <= lineBudget)
          return [p]; /* fits the day and nothing recited yet: the appointment as the teacher set it */
        const done = union(attempts.map(s => coverage(s.payload).words));
        const parts = split(p.submission.payload, done, lineBudget);
        if (!parts) return [p];
        const doneCount = new Set(
            attempts.map(s =>
              s.payload.study ? s.payload.study.fromWord + '-' + s.payload.study.toWord : s.payload.fromAyah + '-' + s.payload.toAyah
            )
          ).size /* distinct ranges: a repeated recording of one part counts once; every attempt stays in the record */,
          total = doneCount + parts.length;
        appointments.push({
          key: p.key,
          reviewId: p.review.id,
          surah: p.submission.payload.surah,
          range: p.submission.payload.range,
          due: p.due,
          complete: !parts.length,
          parts: total,
          done: doneCount,
          longAyah: parts.filter(x => x.overBudget).length
        });
        if (!parts.length) return [];
        const start = p.due > today ? p.due : today;
        return parts.map((payload, i) => ({
          ...p,
          key: p.key + '|part:' + payload.study.fromWord + '-' + payload.study.toWord,
          submission: { ...p.submission, payload },
          coverage: coverage(payload),
          due: i ? plus(start, i) : p.due,
          part: { index: doneCount + i + 1, total, done: doneCount, overBudget: !!payload.overBudget, appointment: p.key }
        }));
      });
    const memory = all.filter(p => p.submission.payload.kind !== 'reading' && !p.notKnown),
      known = union(memory.map(p => p.coverage.words)),
      knownLines = union(memory.map(p => p.coverage.lines));
    const reviews = ev.filter(e => e.payload.reviewOf),
      doneToday = reviews.filter(e => dayOf(e) === today),
      doneWords = union(doneToday.map(e => coverage(e.payload).words)),
      doneLines = union(doneToday.map(e => coverage(e.payload).lines));
    // Last day each word was recited in a review (any review attempt counts; it is attendance, not a grade).
    const seenDay = new Map();
    for (const e of reviews) {
      const d = dayOf(e);
      if (d > today) continue;
      for (const w of coverage(e.payload).words) if (!seenDay.has(w) || seenDay.get(w) < d) seenDay.set(w, d);
    }
    const firstWord = p => Math.min(...p.coverage.words),
      home = all.filter(p => p.lane !== 'recent' && p.submission.payload.kind !== 'reading' && !p.notKnown); // A02 (0.43): a teacher's far manual date no longer takes its words out of the cycle; the appointment stays a separate, visible lane.
    const staleOf = (p, seen) => {
      let m = null;
      for (const w of p.coverage.words) {
        const d = seen.get(w) || p.firstDay || dayOf(p.submission);
        if (m === null || d < m) m = d;
      }
      return m;
    };
    const homeLines = home.reduce((n, p) => n + p.coverage.lines.size, 0);
    function pick(day, { done = new Set(), busy = new Set(), seen = seenDay, recentDone = 0 } = {}) {
      const order = [],
        keys = new Set(),
        add = (list, reason) => {
          for (const p of list)
            if (!keys.has(p.key)) {
              keys.add(p.key);
              order.push({ ...p, reason });
            }
        };
      // Owner decision (1 Nov 2026, no maximum): a portion memorized on the day itself is not reviewed that day; its first review is the next day, as in the
      // interval table. Otherwise every extra portion would first have to be reviewed before the next one (review before new).
      const open = all.filter(
        p =>
          !p.attempt &&
          (!p.automatic || (p.firstDay || '') < day) /* a teacher's own date is kept as set */ &&
          ![...p.coverage.words].some(w => done.has(w))
      );
      add(
        open.filter(p => !p.automatic && p.due <= day).sort((a, b) => (b.part?.overBudget ? 1 : 0) - (a.part?.overBudget ? 1 : 0)),
        'teacher'
      );
      /* a long-ayah part books its day first */ add(
        open.filter(
          p =>
            !p.part &&
            !p.notKnown /* not memorized material: only the teacher lane, on its date (N-A18-R3-01) */ &&
            lane(p.firstDay || dayOf(p.submission), day) === 'recent' /* the lane of the planned day, also in the forecast */ &&
            p.submission.payload.kind !== 'reading'
        ),
        'recent'
      );
      add(
        open.filter(p => !p.part && !p.notKnown && p.lastRating === 'again' && p.due <= day),
        'weak'
      ); /* parts come only in order, on their days */
      /* cycle eligibility of the planned day, like the recent lane: a piece leaving its first week on a forecast day joins the cycle that day (N-A18-R2-01) */ add(
        open
          .filter(
            p =>
              !p.part && !p.notKnown && p.submission.payload.kind !== 'reading' && lane(p.firstDay || dayOf(p.submission), day) !== 'recent'
          )
          .map(p => ({ p, s: staleOf(p, seen) }))
          .sort((a, b) => a.s.localeCompare(b.s) || firstWord(a.p) - firstWord(b.p))
          .map(x => x.p),
        'cycle'
      );
      add(
        open.filter(p => p.submission.payload.kind === 'reading' && p.due <= day),
        'reading'
      );
      let occupied = new Set(busy);
      const selected = [],
        oversized = [],
        deferred = [],
        used = new Set(),
        capped = [];
      // The last week may take at most RECENT_SHARE of the minutes, so the cycle always moves (heavy new memorization otherwise starves every older surah).
      /* build 29 (cold review of build 28, ع1): the share counts the recent lines already recited today — the plan is computed again after every
         recital, and starting the count at zero each time let the recent lane take the whole day and starve the cycle (old surahs went 30–77 days
         unreviewed in a simulation). The stalest cycle piece may also overrun the day a little rather than let younger, smaller pieces pass it. */
      let recentLines = recentDone,
        cycleTaken = false,
        cycleHeld = false;
      const recentCap = Math.ceil(lineBudget * RECENT_SHARE);
      for (const p of order) {
        if ([...p.coverage.words].some(w => used.has(w))) continue;
        if (p.coverage.lines.size > lineBudget) {
          if (p.part?.overBudget) {
            /* an ayah longer than the day: recited alone, on its day, never dropped; a second one waits for the next day */ if (
              selected.length
            ) {
              deferred.push(p);
              continue;
            }
            occupied = union([occupied, p.coverage.lines]);
            selected.push(p);
            for (const w of p.coverage.words) used.add(w);
            continue;
          }
          oversized.push(p);
          continue;
        }
        if (p.reason === 'recent' && recentLines + p.coverage.lines.size > recentCap) {
          capped.push(p);
          continue;
        }
        if (p.reason === 'cycle' && cycleHeld) {
          deferred.push(p);
          continue;
        }
        const next = union([occupied, p.coverage.lines]);
        if (next.size > lineBudget && !(p.reason === 'cycle' && !cycleTaken && next.size <= Math.ceil(lineBudget * 1.5))) {
          deferred.push(p);
          if (p.reason === 'cycle') cycleHeld = true;
          continue;
        }
        if (p.reason === 'recent') recentLines += next.size - occupied.size;
        if (p.reason === 'cycle') cycleTaken = true;
        occupied = next;
        selected.push(p);
        for (const w of p.coverage.words) used.add(w);
      }
      // The recent share only keeps the cycle moving; it never leaves a piece that fits the day unserved (review of 15d103a, N-A18-02): once every other piece
      // has had its place, the unused minutes are lent to the recent pieces held back by the share, in order.
      for (const p of capped) {
        if ([...p.coverage.words].some(w => used.has(w))) continue;
        const next = union([occupied, p.coverage.lines]);
        if (next.size > lineBudget) {
          deferred.push(p);
          continue;
        }
        occupied = next;
        selected.push(p);
        for (const w of p.coverage.words) used.add(w);
      }
      return { selected, oversized, deferred, lines: occupied.size };
    }
    const recentWordsToday = union(
        all.filter(p => !p.notKnown && lane(p.firstDay || dayOf(p.submission), today) === 'recent').map(p => p.coverage.words)
      ),
      recentDone = union(
        doneToday.filter(e => [...coverage(e.payload).words].some(w => recentWordsToday.has(w))).map(e => coverage(e.payload).lines)
      ).size;
    const result = pick(today, { done: doneWords, busy: doneLines, recentDone });
    const coverageIn = n =>
      union(reviews.filter(e => days(dayOf(e), today) >= 0 && days(dayOf(e), today) < n).map(e => coverage(e.payload).words));
    const seen7 = coverageIn(7),
      seen30 = coverageIn(30);
    // Forecast assumes each planned piece is recited on its day, so the cycle visibly moves on.
    const forecast = [],
      sim = new Map(seenDay),
      simDone =
        new Set(); /* only the parts the forecast itself assumes recited; today's ordinary reviews come back when due (N-A08-R3-01) */
    let cycleLinesSum = 0;
    for (let n = 0; n < 7; n++) {
      const day = plus(today, n),
        r = n ? pick(day, { seen: sim, done: simDone }) : result;
      forecast.push({ day, items: r.selected, lines: r.lines });
      for (const p of r.selected) {
        for (const w of p.coverage.words) {
          sim.set(w, day);
          if (p.part)
            simDone.add(w); /* a recited part is done for the week's forecast, so the next day shows the next part (N-A08-R2-02) */
        }
        if (p.reason === 'cycle') cycleLinesSum += p.coverage.lines.size;
      }
    }
    const perDay = Math.max(1, cycleLinesSum / 7),
      cycleDays = homeLines ? Math.max(1, Math.ceil(homeLines / perDay)) : 0,
      stalest = home.map(p => staleOf(p, seenDay)).sort()[0] || null,
      maxGap = stalest ? Math.max(0, days(stalest, today)) : 0;
    const inWeek = new Set(forecast.flatMap(d => d.items.map(p => p.key))),
      due = all.filter(p => !p.attempt && p.due <= today),
      pending = due.filter(p => ![...p.coverage.words].some(w => doneWords.has(w)));
    const oldest = pending.map(p => p.due).sort()[0] || null,
      priorityLines = result.selected.filter(p => p.reason !== 'cycle').reduce((n, p) => n + p.coverage.lines.size, 0);
    const diagnostics = {
      mode: 'minutes-v2',
      minutes,
      suggestedMinutes: Math.max(ageMinutes(profile), loadMinutes(recentLines)),
      cycleDays,
      homeLines,
      maxGap,
      cycleTooLong: maxGap > 10,
      priorityHeavy: priorityLines > lineBudget * CYCLE_SHARE,
      overdueCount: pending.filter(p => p.due < today).length,
      oldestDue: oldest,
      oldestDays: oldest ? Math.max(0, days(oldest, today)) : 0,
      deferredCount: result.deferred.length,
      blocked: all.filter(p => !p.automatic && !p.part && p.coverage.lines.size > lineBudget),
      appointments,
      longAyahs: all.filter(p => p.part?.overBudget).length,
      lanes: ['recent', 'weekly', 'monthly'].map(l => {
        const items = pending.filter(p => p.lane === l);
        return { lane: l, count: items.length, oldestDays: items.length ? Math.max(0, ...items.map(p => days(p.due, today))) : 0 };
      })
    };
    return {
      selected: result.selected,
      oversized: result.oversized,
      stalled:
        result.oversized.length > 0 ||
        (!result.selected.length &&
          !doneToday.length &&
          result.deferred.length >
            0) /* a piece that cannot fit even an empty day is an obstruction however much was reviewed today; a day whose budget is used up is not (N-A18-02, N-A18-R2-02) */,
      lines: result.lines,
      remainingLines: Math.max(0, lineBudget - result.lines),
      diagnostics,
      all,
      due,
      lineBudget,
      minutes,
      suggestedMinutes: diagnostics.suggestedMinutes,
      maxItems: result.selected.length,
      knownWords: known.size,
      knownLines: knownLines.size,
      covered7: [...known].filter(w => seen7.has(w)).length,
      covered30: [...known].filter(w => seen30.has(w)).length,
      forecast,
      unplaced: home.filter(p => !inWeek.has(p.key)),
      unmeasurable: plans.length - all.length,
      selectedKeys: new Set(result.selected.map(p => p.key))
    };
  }
  return { days, lane, createCoverage, choose, organize, organizeLines, minutesFor, SECONDS_PER_LINE };
});
