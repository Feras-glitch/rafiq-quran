(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./core.js') : root.RQ);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQAudioCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RQ) {
  'use strict';
  const TALQIN = Object.freeze(['husary-muallim', 'ayman-64']);
  const RECITER = 'husary-128',
    BASE = 'https://everyayah.com/data/Husary_128kbps/',
    MAX_CLIP = 8 * 1024 * 1024;
  const RECITERS = Object.freeze(
    [
      {
        id: 'husary-64',
        name: 'الحصري · متابعة الكلمات',
        mode: 'ayah',
        base: 'https://everyayah.com/data/Husary_64kbps/',
        source: 'EveryAyah · Husary 64kbps · quran-align timings',
        site: 'https://everyayah.com/'
      },
      {
        id: RECITER,
        name: 'محمود خليل الحصري',
        mode: 'ayah',
        base: BASE,
        source: 'EveryAyah · Husary 128kbps',
        site: 'https://everyayah.com/'
      },
      {
        id: 'husary-muallim',
        name: 'الحصري · المعلّم (للتلقين)',
        mode: 'ayah',
        base: 'https://everyayah.com/data/Husary_Muallim_128kbps/',
        source: 'EveryAyah · Husary Muallim 128kbps',
        site: 'https://everyayah.com/'
      },
      {
        id: 'ayman-64',
        name: 'أيمن سويد',
        mode: 'ayah',
        base: 'https://everyayah.com/data/Ayman_Sowaid_64kbps/',
        source: 'EveryAyah · Ayman Sowaid 64kbps',
        site: 'https://everyayah.com/'
      },
      {
        id: 'ayman-timed',
        name: 'أيمن سويد · متابعة الكلمات التجريبية',
        mode: 'timed-surah',
        base: 'https://huggingface.co/datasets/zaibihassan/Quranic-Recitation-Data/resolve/2b942537e5781ab3319a53e2171a61958c9d640f/Ayman%20Suwaid%20%28Muallim%29/Full%20Surah/',
        source: 'Quranic-Recitation-Data · Ayman Suwaid Muallim · ASR v15 · تجريبي',
        site: 'https://huggingface.co/datasets/zaibihassan/Quranic-Recitation-Data',
        mime: 'audio/ogg'
      },
      {
        id: 'awsi-surah',
        name: 'عبد الرحمن العوسي',
        mode: 'timed-surah',
        base: 'https://cdn.mp3quran.net/audio/abdulrahman-oosi/r1/',
        source: 'MP3Quran · عبد الرحمن العوسي · حفص',
        site: 'https://www.mp3quran.net/ar/aloosi'
      }
    ].map(Object.freeze)
  );
  function reciter(id = RECITER) {
    const r = RECITERS.find(r => r.id === id);
    if (!r) throw Error('قارئ غير مدعوم.');
    return r;
  }
  const isSurah = id => reciter(id).mode === 'timed-surah';
  const FAMILIES = Object.freeze(
    [
      { id: 'husary', name: 'محمود خليل الحصري', default: 'husary-64', editions: ['husary-64', 'husary-128', 'husary-muallim'] },
      { id: 'ayman', name: 'أيمن سويد', default: 'ayman-64', editions: ['ayman-timed', 'ayman-64'] },
      { id: 'awsi', name: 'عبد الرحمن العوسي', default: 'awsi-surah', editions: ['awsi-surah'] }
    ].map(f => Object.freeze({ ...f, editions: Object.freeze(f.editions) }))
  );
  function family(id) {
    reciter(id);
    return FAMILIES.find(f => f.editions.includes(id));
  }
  function selectFamily(id, previous) {
    const f = FAMILIES.find(f => f.id === id);
    if (!f) throw Error('قارئ غير مدعوم.');
    return f.editions.includes(previous) ? previous : f.default;
  }
  // Pinned Muallim metadata excludes 75:40: its end exceeds the actual Opus duration.
  // Surah 75 of the Muallim set is a truncated recording (verses 17–39 in 18 s); the whole surah plays from the plain Ayman edition.
  function playbackReciter(id, s, a) {
    reciter(id);
    return id === 'ayman-timed' && s === 75 ? 'ayman-64' : id;
  }
  const BASMALA = { surah: 1, ayah: 1 };
  function requiredFiles(id, s, from, to) {
    validateRange(s, from, to);
    const seen = new Set(),
      files = [];
    if (from === 1 && !isSurah(playbackReciter(id, s, 1))) {
      const r = playbackReciter(id, s, 1);
      seen.add(key(1, 1, r));
      files.push({ reciter: r, surah: 1, ayah: 1, basmala: true });
    }
    for (let a = from; a <= to; a++) {
      const r = playbackReciter(id, s, a),
        ayah = isSurah(r) ? 0 : a,
        k = key(s, ayah, r);
      if (!seen.has(k)) {
        seen.add(k);
        files.push({ reciter: r, surah: s, ayah });
      }
    }
    return files;
  }
  function matches(row, s, from, to, id = RECITER) {
    return requiredFiles(id, s, from, to).some(
      f => row.id === key(f.surah, f.ayah, f.reciter) && row.surah === f.surah && row.ayah === f.ayah
    );
  }
  const pad = n => String(n).padStart(3, '0'),
    key = (s, a, id = RECITER) => `${reciter(id).id}/${s}/${isSurah(id) ? 0 : a}`;
  function validateRange(s, from, to) {
    if (
      !Number.isInteger(s) ||
      s < 67 ||
      s > 114 ||
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 1 ||
      to < from ||
      to > (RQ.surahs.find(x => x.id === s)?.count || 0)
    )
      throw Error('نطاق صوتي غير صالح.');
  }
  function url(s, a, id = RECITER) {
    const r = reciter(id);
    if (s === 1 && a === 1 && r.mode === 'ayah') return r.base + '001001.mp3';
    validateRange(s, r.mode === 'timed-surah' ? 1 : a, r.mode === 'timed-surah' ? 1 : a);
    if (r.mode === 'timed-surah' && a !== 0) validateRange(s, a, a);
    if (id === 'ayman-timed') return r.base + pad(s) + '/' + pad(s) + '.opus';
    return r.base + pad(s) + (r.mode === 'timed-surah' ? '' : pad(a)) + '.mp3';
  }
  function playlist(s, from, to, repeats = 1, cycles = 1) {
    validateRange(s, from, to);
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > 10 || !Number.isInteger(cycles) || cycles < 1 || cycles > 5)
      throw Error('عدد تكرار غير صالح.');
    const q = [];
    for (let c = 0; c < cycles; c++) {
      if (from === 1) q.push({ surah: s, ayah: 1, basmala: true, repeat: 1, cycle: c + 1 });
      for (let a = from; a <= to; a++) for (let r = 0; r < repeats; r++) q.push({ surah: s, ayah: a, repeat: r + 1, cycle: c + 1 });
    }
    return q;
  }
  // 0.43: all of Al-Qiyamah plays from plain Ayman under the timed edition (playbackReciter), with its basmala clip, so its package carries those files.
  function validatePack(p, surahs) {
    if (
      !p ||
      p.format !== 'rafiq-audio' ||
      ![1, 2].includes(p.version) ||
      !RECITERS.some(r => r.id === p.reciter) ||
      !Array.isArray(p.clips) ||
      !p.clips.length ||
      p.clips.length > 100
    )
      throw Error('حزمة صوت غير مدعومة أو فارغة.');
    const seen = new Set();
    for (const c of p.clips) {
      const id = p.version === 2 ? c.reciter : p.reciter;
      if (
        !RECITERS.some(r => r.id === id) ||
        (id !== p.reciter && !(p.reciter === 'ayman-timed' && id === 'ayman-64' && (c.surah === 75 || (c.surah === 1 && c.ayah === 1))))
      )
        throw Error('نسخة صوت غير متوافقة مع الحزمة.');
      const s = c.surah === 1 && c.ayah === 1 && !isSurah(id) ? { id: 1, count: 1 } : surahs.find(s => s.id === c.surah);
      if (
        !s ||
        !Number.isInteger(c.ayah) ||
        (isSurah(id) ? c.ayah !== 0 : c.ayah < 1 || c.ayah > s.count) ||
        typeof c.audio !== 'string' ||
        c.audio.length > Math.ceil((MAX_CLIP * 4) / 3) + 100 ||
        !(
          reciter(id).mime === 'audio/ogg'
            ? /^data:audio\/ogg;base64,[A-Za-z0-9+/]+={0,2}$/
            : /^data:audio\/mpeg;base64,[A-Za-z0-9+/]+={0,2}$/
        ).test(c.audio)
      )
        throw Error('ملف آية صوتي غير صالح.');
      const k = key(c.surah, c.ayah, id);
      if (seen.has(k)) throw Error('آية مكررة في الحزمة.');
      seen.add(k);
    }
    return p;
  }
  return {
    BASMALA,
    TALQIN,
    RECITER,
    BASE,
    MAX_CLIP,
    RECITERS,
    FAMILIES,
    family,
    selectFamily,
    playbackReciter,
    requiredFiles,
    reciter,
    isSurah,
    matches,
    key,
    url,
    playlist,
    validatePack
  };
});
