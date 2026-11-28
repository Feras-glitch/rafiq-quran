/* Talqin (تلقين) sequence builder: listen → repeat after the reciter → together → alone → link with the previous ayah. Pure; the player runs the entries. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQTalqin = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const PHASES = Object.freeze({
    listen: 'اسمع',
    repeat: 'ردّد بعد الشيخ',
    together: 'اقرأ مع الشيخ',
    alone: 'اقرأ وحدك',
    link: 'اربط بما قبلها'
  });
  const DEFAULTS = Object.freeze({
    listen: 3,
    repeat: 3,
    together: 1,
    alone: 1,
    link: true,
    chain: true,
    chainFrom: null,
    bridge: null,
    pauseFactor: 1.3,
    minPause: 2,
    maxPause: 12,
    maxChainPause: 90
  });
  // Entries are played in order. play:true entries play one ayah (or the basmala); silent entries wait `pause` seconds for the child.
  function sequence(surah, from, to, options = {}) {
    const o = { ...DEFAULTS, ...options };
    if (!Number.isInteger(surah) || !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from)
      throw Error('نطاق تلقين غير صالح.');
    for (const k of ['listen', 'repeat', 'together', 'alone'])
      if (!Number.isInteger(o[k]) || o[k] < 0 || o[k] > 10) throw Error('عدد تكرار غير صالح.');
    const q = [];
    let step = 0;
    const push = e => q.push({ surah, step: step++, ...e });
    if (from === 1) push({ ayah: 1, basmala: true, play: true, phase: 'listen', label: 'البسملة', pause: 0.6 });
    for (let a = from; a <= to; a++) {
      for (let i = 0; i < o.listen; i++)
        push({ ayah: a, play: true, phase: 'listen', label: PHASES.listen, round: i + 1, of: o.listen, pause: 0.8 });
      for (let i = 0; i < o.repeat; i++) {
        push({ ayah: a, play: true, phase: 'repeat', label: PHASES.repeat, round: i + 1, of: o.repeat, pause: 0 });
        push({ ayah: a, play: false, phase: 'repeat', label: 'دورك: ردّد الآية', round: i + 1, of: o.repeat, pauseFactor: o.pauseFactor });
      }
      for (let i = 0; i < o.together; i++)
        push({ ayah: a, play: true, phase: 'together', label: PHASES.together, round: i + 1, of: o.together, pause: 0.8 });
      for (let i = 0; i < o.alone; i++)
        push({ ayah: a, play: false, phase: 'alone', label: PHASES.alone, round: i + 1, of: o.alone, pauseFactor: o.pauseFactor });
      if (o.link && a > from) {
        push({ ayah: a - 1, play: true, phase: 'link', label: PHASES.link, pause: 0 });
        push({ ayah: a, play: true, phase: 'link', label: PHASES.link, pause: 0.8 });
        push({ ayah: a, play: false, phase: 'link', label: 'دورك: اقرأ الآيتين معًا', pauseFactor: o.pauseFactor, total: true });
      }
    }
    // Kuttab-style closing round: the sheikh reads from the chain start (the surah's first ayah when the surah is short) to today's last ayah, then the child reads it all alone.
    const chainFrom = Number.isInteger(o.chainFrom) ? o.chainFrom : from;
    if (o.chain && chainFrom >= 1 && chainFrom <= from && to > chainFrom) {
      const label = chainFrom < from ? 'نقرأ من أول السورة إلى هنا' : 'نقرأ المقطع كله';
      for (let a = chainFrom; a <= to; a++) push({ ayah: a, play: true, phase: 'chain', label, pause: a === to ? 0.8 : 0 });
      push({
        ayah: to,
        play: false,
        phase: 'chain',
        label: chainFrom < from ? 'دورك: اقرأ من أول السورة إلى هنا' : 'دورك: اقرأ المقطع كله',
        pauseFactor: o.pauseFactor,
        total: true
      });
    }
    // Surah bridge on the day a surah is finished: the seam between two adjacent surahs (end of one, basmala, start of the next) so the juz holds together when recited through.
    const br = o.bridge;
    if (
      br &&
      Number.isInteger(br.prevSurah) &&
      Number.isInteger(br.nextSurah) &&
      Number.isInteger(br.prevFrom) &&
      Number.isInteger(br.prevTo) &&
      Number.isInteger(br.nextTo) &&
      br.prevFrom <= br.prevTo &&
      br.nextTo >= 1
    ) {
      const label =
        'نصل السورتين: آخر ' +
        (br.prevSurah === surah ? 'سورتنا' : 'السورة السابقة') +
        ' بأول ' +
        (br.nextSurah === surah ? 'سورتنا' : 'التي بعدها');
      for (let a = br.prevFrom; a <= br.prevTo; a++) push({ surah: br.prevSurah, ayah: a, play: true, phase: 'bridge', label, pause: 0 });
      push({ surah: br.nextSurah, ayah: 1, basmala: true, play: true, phase: 'bridge', label, pause: 0 });
      for (let a = 1; a <= br.nextTo; a++)
        push({ surah: br.nextSurah, ayah: a, play: true, phase: 'bridge', label, pause: a === br.nextTo ? 0.8 : 0 });
      push({
        surah: br.nextSurah,
        ayah: br.nextTo,
        play: false,
        phase: 'bridge',
        label: 'دورك: صِل السورتين كما سمعت',
        pauseFactor: o.pauseFactor,
        total: true
      });
    }
    return q;
  }
  // A silent entry waits in proportion to the recording it follows; durations come from the player once known.
  function pauseFor(entry, lastDurationSeconds, o = DEFAULTS) {
    if (entry.play) return entry.pause ?? 0;
    const base =
      Number.isFinite(lastDurationSeconds) && lastDurationSeconds > 0
        ? lastDurationSeconds * (entry.pauseFactor || o.pauseFactor)
        : o.minPause * 2;
    return Math.min(entry.total ? o.maxChainPause : o.maxPause, Math.max(o.minPause, base));
  }
  function progress(q, index) {
    if (q.some(e => e.phase === 'compare')) return null;
    const total = q.length,
      done = Math.min(index, total);
    const ayahs = [...new Set(q.filter(e => !e.basmala && e.phase !== 'chain' && e.phase !== 'bridge').map(e => e.ayah))];
    const current = q[Math.min(index, total - 1)];
    return {
      total,
      done,
      percent: total ? Math.round((done / total) * 100) : 0,
      ayahIndex: current?.phase === 'chain' || current?.phase === 'bridge' ? ayahs.length : current ? ayahs.indexOf(current.ayah) + 1 : 0,
      ayahs: ayahs.length
    };
  }
  return { PHASES, DEFAULTS, sequence, pauseFor, progress };
});
