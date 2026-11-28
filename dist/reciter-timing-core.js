/* Adult-authored Awsi timing, bound to the existing exact surah audio bytes.
   Owner decisions (9 Nov 2026): the word timing is made by tapping each word as it is heard (one tap starts the word and ends the one before), adults
   and children alike; a child's segmentation is his own draft until an adult approves it, and then it becomes the shared timing with the child's name. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQReciterTiming = api;
})(globalThis, function () {
  'use strict';
  const FORMAT = 'rafiq-reciter-word-timing',
    LATENCY_MS = 180,
    SNAP_MS = 120,
    MIN_WORD_MS = 40,
    QUIET_MS = 30,
    idOk = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v),
    isoOk = v => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));
  function wordsOf(mushaf, s, a) {
    return mushaf.words.filter(w => w[1] === s && w[2] === a && !/^[٠-٩]+$/.test(w[4]));
  }
  function checkSegments(v, mushaf, manifest) {
    const r = manifest?.surahs?.[v?.surah];
    if (
      v?.format !== FORMAT ||
      v.version !== 1 ||
      v.reciter !== 'awsi-surah' ||
      v.edition !== mushaf?.metadata?.edition ||
      !Number.isInteger(v.surah) ||
      !r ||
      v.audioMd5 !== r.md5 ||
      v.audioBytes !== r.bytes ||
      !Number.isInteger(v.ayah)
    )
      throw Error('ملف التوقيت لا يطابق طبعة المصحف وملف العوسي المحدد.');
    const clip = r.verses.find(c => c[0] === v.ayah),
      ws = wordsOf(mushaf, v.surah, v.ayah);
    if (!clip || !ws.length || !Array.isArray(v.segments) || v.segments.length !== ws.length)
      throw Error('أكمل توقيت كل كلمات الآية قبل الحفظ.');
    let end = clip[1];
    for (let i = 0; i < ws.length; i++) {
      const s = v.segments[i];
      if (
        !Array.isArray(s) ||
        s.length !== 3 ||
        s.some(n => !Number.isSafeInteger(n)) ||
        s[0] !== ws[i][0] ||
        s[1] < end ||
        s[2] <= s[1] ||
        s[2] > clip[2]
      )
        throw Error('توقيت متداخل أو كلمة خارج حدود الآية.');
      end = s[2];
    }
    return {
      format: FORMAT,
      version: 1,
      reciter: v.reciter,
      edition: v.edition,
      surah: v.surah,
      ayah: v.ayah,
      audioMd5: r.md5,
      audioBytes: r.bytes,
      segments: v.segments.map(s => s.slice())
    };
  }
  /* The shared timing: made by an adult, or a child's segmentation approved by an adult (origin child-approved, with the child's id; the name is shown
   from the current profile, so a deleted child leaves no name behind). */
  /* Review of 69432b3 (N-A20-01): the approval keeps the child's segmentation it was made from (source), apart from the adult's corrected segments, so a
   later different segmentation of the same child is not shown as approved. A row approved before this (no source) stays valid as a timing, and approves no draft. */
  function validate(v, mushaf, manifest) {
    const clean = checkSegments(v, mushaf, manifest);
    if (v.origin === 'child-approved') {
      if (!idOk(v.by) || !isoOk(v.approvedAt) || typeof v.corrected !== 'boolean') throw Error('اعتماد تقسيم الطفل غير صالح.');
      const out = { ...clean, origin: 'child-approved', by: v.by, approvedAt: v.approvedAt, corrected: v.corrected };
      if (v.source !== undefined) {
        let src;
        try {
          src = checkSegments({ ...v, segments: v.source }, mushaf, manifest).segments;
        } catch {
          throw Error('اعتماد تقسيم الطفل غير صالح.');
        }
        if (v.corrected !== !same(src, clean.segments)) throw Error('اعتماد تقسيم الطفل غير صالح.');
        out.source = src;
      }
      return out;
    }
    if (v.origin !== undefined && v.origin !== 'adult-manual') throw Error('مصدر التوقيت غير صالح.');
    return { ...clean, origin: 'adult-manual' };
  }
  /* A child's own segmentation: his draft, never the shared timing until an adult approves it. */
  function validateChild(v, mushaf, manifest) {
    const clean = checkSegments(v, mushaf, manifest);
    if (v.origin !== 'child' || !idOk(v.studentId) || !isoOk(v.createdAt)) throw Error('تقسيم الطفل غير صالح.');
    return { ...clean, origin: 'child', studentId: v.studentId, createdAt: v.createdAt };
  }
  function same(x, y) {
    return (
      Array.isArray(x) &&
      Array.isArray(y) &&
      x.length === y.length &&
      x.every((s, i) => Array.isArray(y[i]) && s.length === y[i].length && s.every((n, j) => n === y[i][j]))
    );
  }
  /* Is this child's saved segmentation the one the adults approved? 'approved', 'earlier' (an earlier segmentation of his is the approved one), or null. */
  function approvalOf(shared, child) {
    if (!shared || shared.origin !== 'child-approved' || !child || shared.by !== child.studentId) return null;
    return same(shared.source, child.segments) ? 'approved' : 'earlier';
  }
  function key(s, a) {
    return `reciter-word-timing:awsi-surah:${s}:${a}`;
  }
  function childKey(studentId, s, a) {
    return `awsi-child:${studentId}:${s}:${a}`;
  }
  /* Only the keys the app writes (review of 69432b3, N-A11-01): numbers without leading zeros, so no second key may stand for the same row. */
  function parseKey(k) {
    if (typeof k !== 'string') return null;
    let m = /^reciter-word-timing:awsi-surah:([1-9]\d{0,2}):([1-9]\d{0,2})$/.exec(k),
      p = null;
    if (m) p = { kind: 'shared', surah: +m[1], ayah: +m[2] };
    else if ((m = /^awsi-child:([A-Za-z0-9_-]{1,80}):([1-9]\d{0,2}):([1-9]\d{0,2})$/.exec(k)))
      p = { kind: 'child', studentId: m[1], surah: +m[2], ayah: +m[3] };
    if (!p || k !== (p.kind === 'shared' ? key(p.surah, p.ayah) : childKey(p.studentId, p.surah, p.ayah))) return null;
    return p;
  }
  /* A stored row against its key: what the backup and the restore accept (review: no row may land under another row's key). */
  function checkRow(k, v, mushaf, manifest) {
    const p = parseKey(k);
    if (!p) throw Error('مفتاح توقيت العوسي غير صالح.');
    if (p.kind === 'shared') {
      const c = validate(v, mushaf, manifest);
      if (c.surah !== p.surah || c.ayah !== p.ayah) throw Error('توقيت العوسي لا يطابق مفتاحه.');
      return c;
    }
    const c = validateChild(v, mushaf, manifest);
    if (c.surah !== p.surah || c.ayah !== p.ayah || c.studentId !== p.studentId) throw Error('تقسيم الطفل لا يطابق مفتاحه.');
    return c;
  }
  /* Loudness of the clip, one value per stepMs, from decoded samples (mono). */
  function envelope(samples, sampleRate, stepMs = 10) {
    const step = Math.max(1, Math.round((sampleRate * stepMs) / 1000)),
      out = [];
    for (let i = 0; i < samples.length; i += step) {
      let sum = 0,
        n = 0;
      for (let j = i; j < Math.min(samples.length, i + step); j++) {
        sum += samples[j] * samples[j];
        n++;
      }
      out.push(Math.sqrt(sum / Math.max(1, n)));
    }
    return { stepMs, values: out };
  }
  /* Taps → segments. taps: [[wordId, mediaMs], …] in the order made; the latest tap of a word counts. Each tap starts its word and ends the one before.
   The human lag (LATENCY_MS of wall time, so latency × rate of media time) is taken off. With an envelope, each boundary moves to the quietest point
   within ±SNAP_MS; a quiet stretch there becomes the gap between the two words. Returns the segments only when every word has a tap in reading order. */
  function fromTaps({ words, taps, clip, rate = 1, latencyMs = LATENCY_MS, endMs = null, env = null }) {
    const [, from, to] = clip,
      last = new Map();
    for (const [id, ms] of taps) if (words.some(w => w[0] === id) && Number.isFinite(ms)) last.set(id, Math.round(ms));
    const lag = Math.round(latencyMs * rate),
      starts = words.map(w => (last.has(w[0]) ? Math.min(to - 1, Math.max(from, last.get(w[0]) - lag)) : null)),
      missing = words.filter((w, i) => starts[i] === null).map(w => w[0]),
      disorder = [];
    for (let i = 1; i < words.length; i++)
      if (starts[i] !== null && starts[i - 1] !== null && starts[i] <= starts[i - 1]) disorder.push(words[i][0]);
    if (missing.length || disorder.length) return { segments: null, missing, disorder };
    const ends = starts.map((s, i) =>
      i + 1 < starts.length ? starts[i + 1] : Math.min(to, Math.max(s + MIN_WORD_MS, endMs === null ? to : Math.round(endMs)))
    );
    const segs = words.map((w, i) => [w[0], starts[i], ends[i]]);
    if (env && env.values?.length) {
      const at = ms =>
          Math.min(
            env.values.length - 1,
            Math.max(0, Math.floor((ms - (env.offsetMs || 0)) / env.stepMs))
          ) /* the envelope may start at the clip */,
        sorted = env.values.slice().sort((a, b) => a - b),
        floor = sorted[0],
        quiet =
          floor +
          (sorted[Math.floor(sorted.length / 2)] - floor) *
            0.2; /* quiet: near the softest level of the ayah, well below its middle loudness */
      for (let i = 0; i + 1 < segs.length; i++) {
        const b = segs[i][2],
          lo = Math.max(segs[i][1] + MIN_WORD_MS, b - SNAP_MS),
          hi = Math.min(segs[i + 1][2] - MIN_WORD_MS, b + SNAP_MS);
        if (hi <= lo) continue;
        let best = b,
          bestV = Infinity,
          runStart = null,
          run = null;
        for (let ms = lo; ms <= hi; ms += env.stepMs) {
          const v = env.values[at(ms)];
          if (v < bestV) {
            bestV = v;
            best = ms;
          }
          if (v <= quiet) {
            if (runStart === null) runStart = ms;
            if (!run || ms - runStart > run[1] - run[0]) run = [runStart, ms];
          } else runStart = null;
        }
        if (run && run[1] - run[0] >= QUIET_MS) {
          segs[i][2] = run[0];
          segs[i + 1][1] = run[1];
        } else {
          segs[i][2] = best;
          segs[i + 1][1] = best;
        }
      }
    }
    for (const s of segs) if (s[2] <= s[1]) return { segments: null, missing: [], disorder: [s[0]] };
    return { segments: segs, missing: [], disorder: [] };
  }
  /* Owner decision (10 Nov 2026): a first timing is proposed by the app, and the adults correct it (the taps and the nudges remain). This is an estimate
   from the sound and the text, not a recognition of the words: (1) the silence before and after the recitation inside the ayah's bounds is trimmed;
   (2) the pauses inside it (quiet stretches of PAUSE_MS or more) cut it into breaths; (3) the words are dealt to the breaths so that each breath's share
   of the letters is as close as possible to its share of the sounding time; (4) inside a breath each word gets time by its weight — its letters, a
   doubled letter and a long vowel counting more, the last word of a breath lengthened as the reciter lengthens it — and each inner boundary moves to a short
   silence near it, or else to the quietest point within ±EST_SNAP_MS. It always returns a complete, ordered timing inside the ayah; how close it is must be judged by ear. */
  const PAUSE_MS = 160,
    EST_SNAP_MS = 90;
  function wordWeight(text) {
    const s = String(text || ''),
      letters = (s.match(/[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]/g) || []).length,
      shadda = (s.match(/\u0651/g) || []).length,
      long = (s.match(/[\u0627\u0648\u064A\u0649\u0670]/g) || []).length,
      madd = (s.match(/\u0653/g) || []).length;
    return Math.max(1, letters + shadda + long * 0.5 + madd * 3);
  }
  function estimate({ words, clip, env }) {
    const [, from, to] = clip,
      n = words.length;
    if (!n || to - from < n * MIN_WORD_MS) return { segments: null, breaths: 0 };
    const step = env?.stepMs || 10,
      off = env?.offsetMs || 0,
      val = ms => {
        if (!env?.values?.length) return 1;
        const i = Math.floor((ms - off) / step);
        return i < 0 || i >= env.values.length ? 0 : env.values[i];
      };
    let quiet = 0;
    if (env?.values?.length) {
      const sorted = env.values.slice().sort((a, b) => a - b),
        floor = sorted[0];
      quiet = floor + (sorted[Math.floor(sorted.length / 2)] - floor) * 0.2;
    }
    const loud = ms => !env?.values?.length || val(ms) > quiet;
    let a = from,
      b = to;
    while (a < to - step && !loud(a)) a += step;
    while (b > a + step && !loud(b - step)) b -= step;
    if (b - a < n * MIN_WORD_MS) {
      a = from;
      b = to;
    }
    /* breaths: [start,end) of sounding stretches, split at pauses */
    const breaths = [];
    let s = a,
      run = null;
    for (let ms = a; ms < b; ms += step) {
      if (!loud(ms)) {
        if (run === null) run = ms;
      } else {
        if (run !== null && ms - run >= PAUSE_MS && run - s >= MIN_WORD_MS) {
          breaths.push([s, run]);
          s = ms;
        }
        run = null;
      }
    }
    breaths.push([s, b]);
    const weights = words.map(w => wordWeight(w[4])),
      total = weights.reduce((x, y) => x + y, 0);
    let parts = breaths;
    if (parts.length > n) parts = mergeShortest(parts, n);
    /* deal the words to the breaths: cut k breaths → choose k-1 word boundaries so each cumulative share of weight follows the cumulative share of sound */
    const sound = parts.map(p => p[1] - p[0]),
      all = sound.reduce((x, y) => x + y, 0),
      cuts = [];
    let acc = 0,
      wi = 0,
      wacc = 0;
    for (let i = 0; i < parts.length - 1; i++) {
      acc += sound[i];
      const target = (total * acc) / all,
        minAt = wi + 1,
        maxAt = n - (parts.length - 1 - i);
      let best = minAt,
        bestD = Infinity,
        run2 = wacc;
      for (let j = wi; j < maxAt; j++) {
        run2 += weights[j];
        const at = j + 1;
        if (at < minAt) continue;
        const d = Math.abs(run2 - target);
        if (d < bestD) {
          bestD = d;
          best = at;
        }
      }
      for (let j = wi; j < best; j++) wacc += weights[j];
      wi = best;
      cuts.push(best);
    }
    cuts.push(n);
    const segs = [];
    let first = 0;
    parts.forEach((p, i) => {
      const lastIdx = cuts[i],
        ws = weights.slice(first, lastIdx).map((w, j, arr) => (j === arr.length - 1 && arr.length > 1 ? w * 1.5 : w)),
        sum = ws.reduce((x, y) => x + y, 0),
        span = p[1] - p[0];
      let t0 = p[0];
      ws.forEach((w, j) => {
        const end = j === ws.length - 1 ? p[1] : Math.round(t0 + (span * w) / sum);
        segs.push([words[first + j][0], Math.round(t0), end]);
        t0 = end;
      });
      first = lastIdx;
    });
    /* inside a breath: a short silence near the estimated boundary (QUIET_MS or more, within half the shorter neighbour) is taken as the boundary and left
    as the gap; otherwise the boundary moves to the quietest point within ±EST_SNAP_MS. Between breaths the pause stays as the gap. */
    if (env?.values?.length)
      for (let i = 0; i + 1 < segs.length; i++) {
        if (segs[i][2] !== segs[i + 1][1]) continue;
        const bnd = segs[i][2],
          reach = Math.min(600, Math.floor(Math.min(segs[i][2] - segs[i][1], segs[i + 1][2] - segs[i + 1][1]) / 2)),
          lo = Math.max(segs[i][1] + MIN_WORD_MS, bnd - reach),
          hi = Math.min(segs[i + 1][2] - MIN_WORD_MS, bnd + reach);
        let gap = null,
          runStart = null;
        for (let ms = lo; ms <= hi + step; ms += step) {
          const q = ms <= hi && !loud(ms);
          if (q) {
            if (runStart === null) runStart = ms;
          } else if (runStart !== null) {
            if (ms - runStart >= QUIET_MS) {
              const mid = (runStart + ms) / 2;
              if (!gap || Math.abs(mid - bnd) < Math.abs((gap[0] + gap[1]) / 2 - bnd)) gap = [runStart, ms];
            }
            runStart = null;
          }
        }
        if (gap) {
          segs[i][2] = gap[0];
          segs[i + 1][1] = gap[1];
          continue;
        }
        const lo2 = Math.max(segs[i][1] + MIN_WORD_MS, bnd - EST_SNAP_MS),
          hi2 = Math.min(segs[i + 1][2] - MIN_WORD_MS, bnd + EST_SNAP_MS);
        let best = bnd,
          bestV = val(bnd);
        for (let ms = lo2; ms <= hi2; ms += step) {
          const v = val(ms);
          if (v < bestV * 0.85) {
            bestV = v;
            best = ms;
          }
        }
        segs[i][2] = best;
        segs[i + 1][1] = best;
      }
    for (let i = 0; i < segs.length; i++) {
      if (segs[i][2] - segs[i][1] < MIN_WORD_MS) return even(words, clip, parts.length);
    }
    return { segments: segs, breaths: parts.length };
  }
  function mergeShortest(parts, n) {
    const p = parts.map(x => x.slice());
    while (p.length > n) {
      let k = 0;
      for (let i = 1; i < p.length; i++) if (p[i][1] - p[i][0] < p[k][1] - p[k][0]) k = i;
      if (k === 0) {
        p[1][0] = p[0][0];
        p.shift();
      } else {
        p[k - 1][1] = p[k][1];
        p.splice(k, 1);
      }
    }
    return p;
  }
  function even(words, clip, breaths) {
    const [, from, to] = clip,
      stepMs = (to - from) / words.length;
    return {
      segments: words.map((w, i) => [
        w[0],
        Math.round(from + i * stepMs),
        i + 1 === words.length ? to : Math.round(from + (i + 1) * stepMs)
      ]),
      breaths
    };
  }
  /* Moves the start of word i by delta ms (the end of the word before moves with it), within the clip and keeping every word at least MIN_WORD_MS. */
  function nudge(segments, i, delta, clip) {
    const s = segments.map(x => x.slice()),
      [, from] = clip;
    const lo = i > 0 ? s[i - 1][1] + MIN_WORD_MS : from,
      hi = s[i][2] - MIN_WORD_MS,
      next = Math.min(hi, Math.max(lo, s[i][1] + delta));
    if (i > 0 && s[i - 1][2] === s[i][1]) s[i - 1][2] = next;
    else if (i > 0) s[i - 1][2] = Math.min(s[i - 1][2], next);
    s[i][1] = next;
    return s;
  }
  /* How close a child's taps came to the shared timing, word by word (for his own view only; it never changes either timing). */
  function compare(childSegs, sharedSegs, toleranceMs = 250) {
    if (!Array.isArray(childSegs) || !Array.isArray(sharedSegs) || childSegs.length !== sharedSegs.length) return null;
    let close = 0;
    for (let i = 0; i < childSegs.length; i++) if (Math.abs(childSegs[i][1] - sharedSegs[i][1]) <= toleranceMs) close++;
    return { close, total: childSegs.length };
  }
  /* build 7 (م13): how far the adults moved a proposal before saving — the words whose start moved by more than PROPOSAL_TOLERANCE ms */
  const PROPOSAL_TOLERANCE = 120;
  function proposalScore(proposed, saved) {
    if (!Array.isArray(proposed) || !Array.isArray(saved) || proposed.length !== saved.length || !proposed.length) return null;
    let moved = 0;
    for (let i = 0; i < saved.length; i++) if (Math.abs(saved[i][1] - proposed[i][1]) > PROPOSAL_TOLERANCE) moved++;
    return { words: saved.length, moved };
  }
  return {
    proposalScore,
    PROPOSAL_TOLERANCE,
    FORMAT,
    LATENCY_MS,
    SNAP_MS,
    MIN_WORD_MS,
    validate,
    validateChild,
    approvalOf,
    key,
    childKey,
    parseKey,
    checkRow,
    envelope,
    fromTaps,
    estimate,
    wordWeight,
    nudge,
    compare,
    wordsOf
  };
});
