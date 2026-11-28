/* Timed ranges use the media clock; checksums bind timing to a particular file. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQSegments = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function validate(data, surahs, mushaf) {
    if (
      data?.format !== 'rafiq-ayah-segments' ||
      data.version !== 1 ||
      !['awsi-surah', 'ayman-timed'].includes(data.reciter) ||
      !data.surahs
    )
      throw Error('بيانات توقيت الآيات غير صالحة.');
    for (const s of surahs) {
      const r = data.surahs[s.id];
      if (
        !r ||
        !/^[a-f0-9]{32}$/.test(r.md5) ||
        !Number.isSafeInteger(r.bytes) ||
        r.bytes < 1 ||
        r.bytes > 8 * 1024 * 1024 ||
        !Number.isSafeInteger(r.durationMs) ||
        !Array.isArray(r.verses) ||
        (data.reciter === 'awsi-surah' ? r.verses.length !== s.count : r.verses.length > s.count)
      )
        throw Error('توقيت السورة غير مكتمل.');
      let end = 0,
        ayah = 0;
      for (let i = 0; i < r.verses.length; i++) {
        const v = r.verses[i];
        if (
          v.length !== 3 ||
          v.some(n => !Number.isSafeInteger(n)) ||
          v[0] <= ayah ||
          v[0] > s.count ||
          v[1] < end ||
          v[2] <= v[1] ||
          v[2] > r.durationMs + 100
        )
          throw Error('حدود توقيت الآيات غير صالحة.');
        end = v[2];
        ayah = v[0];
      }
      if (mushaf && !r.suspended) {
        const slow = r.verses.filter(v => {
          const n = mushaf.words.filter(w => w[1] === s.id && w[2] === v[0] && !/^[٠-٩]+$/.test(w[4])).length;
          return n && (v[2] - v[1]) / n < 300;
        });
        if (slow.length)
          throw Error(
            `توقيت السورة ${s.id} غير معقول: آيات أقصر من ٣٠٠ ملّي ثانية للكلمة (${slow.map(v => v[0]).join('، ')}). أوقف السورة أو أعد جلب الملف.`
          );
      }
    }
    if (data.reciter === 'ayman-timed') {
      if (!mushaf || data.edition !== mushaf.metadata.edition) throw Error('طبعة توقيت الكلمات غير مطابقة.');
      const byId = new Map(mushaf.words.map(w => [w[0], w]));
      for (const [s, r] of Object.entries(data.surahs))
        for (const [a, segments] of Object.entries(r.words || {})) {
          const expected = mushaf.words.filter(w => w[1] === +s && w[2] === +a && !/^[٠-٩]+$/.test(w[4])).map(w => w[0]),
            clip = r.verses.find(v => v[0] === +a);
          if (
            !clip ||
            segments.length !== expected.length ||
            segments.some((v, i) => v[0] !== expected[i] || v[1] < clip[1] || v[2] > clip[2])
          )
            throw Error('ربط الكلمات لا يطابق حدود الآية.');
          let end = 0;
          for (const v of segments) {
            const w = byId.get(v[0]);
            if (
              !w ||
              w[1] !== +s ||
              w[2] !== +a ||
              v.some(n => !Number.isSafeInteger(n)) ||
              v[1] < end ||
              v[2] <= v[1] ||
              v[2] > r.durationMs
            )
              throw Error('توقيت كلمات غير مطابق.');
            end = v[2];
          }
        }
    }
    return data;
  }
  function suspended(data, s) {
    return data?.surahs?.[s]?.suspended || null;
  }
  // The surah file begins with the basmala (and, for the Muallim set, the isti'adha); play it from 0 up to the first ayah.
  function basmalaRange(data, s) {
    const r = data?.surahs?.[s],
      v = r?.verses?.[0];
    if (!v || v[0] !== 1 || v[1] < 500) return null;
    return { start: 0, end: v[1] / 1000 };
  }
  function range(data, s, a) {
    const r = data?.surahs[s],
      v = r?.verses.find(v => v[0] === a);
    if (!v || v[0] !== a) throw Error('لا يتوفر توقيت مطابق لهذه الآية. اختر «أيمن سويد» العادي للاستماع دون تظليل.');
    return { start: v[1] / 1000, end: v[2] / 1000 };
  }
  function attach(
    player,
    clip,
    {
      done,
      fail,
      active = () => true,
      raf = requestAnimationFrame,
      cancel = cancelAnimationFrame,
      timer = setTimeout,
      untimer = clearTimeout
    } = {}
  ) {
    let frame = null,
      alarm = null,
      finished = false,
      disposed = false,
      ready = false;
    const clear = () => {
      if (frame !== null) cancel(frame);
      if (alarm !== null) untimer(alarm);
      frame = alarm = null;
    };
    const finish = () => {
      if (finished || disposed || !active()) return;
      finished = true;
      clear();
      player.pause();
      done();
    };
    const check = () => {
      frame = null;
      if (disposed || finished || !active()) return clear();
      if (!player.paused && !player.seeking && player.currentTime >= clip.end) return finish();
      if (!player.paused && !player.seeking) frame = raf(check);
    };
    const arm = () => {
      clear();
      if (disposed || finished || !active() || !ready || player.paused || player.seeking) return;
      if (player.currentTime < clip.start) {
        player.currentTime = clip.start;
        return;
      }
      check();
      if (!finished)
        alarm = timer(
          () => {
            alarm = null;
            arm();
          },
          Math.max(0, ((clip.end - player.currentTime) * 1000) / (player.playbackRate || 1))
        );
    };
    const seek = () => {
      clear();
      if (ready && (player.currentTime < clip.start || player.currentTime > clip.end)) player.currentTime = clip.start;
    };
    const metadata = () => {
      if (!Number.isFinite(player.duration) || clip.end > player.duration + 0.1) {
        clear();
        player.pause();
        return fail(Error('مدة الصوت لا تطابق توقيت الآية.'));
      }
      ready = true;
      player.currentTime = clip.start;
    };
    const starts = ['playing', 'seeked', 'ratechange', 'timeupdate'],
      stops = ['pause', 'waiting', 'stalled'];
    starts.forEach(e => player.addEventListener(e, arm));
    stops.forEach(e => player.addEventListener(e, clear));
    player.addEventListener('seeking', seek);
    player.addEventListener('ended', finish);
    player.addEventListener('loadedmetadata', metadata);
    return () => {
      disposed = true;
      clear();
      starts.forEach(e => player.removeEventListener(e, arm));
      stops.forEach(e => player.removeEventListener(e, clear));
      player.removeEventListener('seeking', seek);
      player.removeEventListener('ended', finish);
      player.removeEventListener('loadedmetadata', metadata);
    };
  }
  return { validate, range, attach, suspended, basmalaRange };
});
