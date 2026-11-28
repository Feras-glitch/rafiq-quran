/* Audio compatibility checksum, not authentication. Timings are machine estimates. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQTiming = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const RECITER = 'husary-64';
  function md5(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input),
      length = Math.ceil((bytes.length + 9) / 64) * 64,
      buffer = new Uint8Array(length);
    buffer.set(bytes);
    buffer[bytes.length] = 128;
    const view = new DataView(buffer.buffer);
    view.setUint32(length - 8, (bytes.length * 8) >>> 0, true);
    view.setUint32(length - 4, Math.floor(bytes.length / 0x20000000), true);
    let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
    const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let offset = 0; offset < length; offset += 64) {
      let [a, b, c, d] = h;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) {
          f = (b & c) | (~b & d);
          g = i;
        } else if (i < 32) {
          f = (d & b) | (~d & c);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          f = b ^ c ^ d;
          g = (3 * i + 5) % 16;
        } else {
          f = c ^ (b | ~d);
          g = (7 * i) % 16;
        }
        const k = (Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0,
          n = (a + f + k + view.getUint32(offset + g * 4, true)) | 0,
          s = shifts[Math.floor(i / 16) * 4 + (i % 4)],
          priorD = d;
        d = c;
        c = b;
        b = (b + ((n << s) | (n >>> (32 - s)))) | 0;
        a = priorD;
      }
      h = [(h[0] + a) | 0, (h[1] + b) | 0, (h[2] + c) | 0, (h[3] + d) | 0];
    }
    return h.map(n => [0, 8, 16, 24].map(s => ((n >>> s) & 255).toString(16).padStart(2, '0')).join('')).join('');
  }
  function validate(data, mushaf) {
    if (
      data?.format !== 'rafiq-word-timings' ||
      data.version !== 1 ||
      data.reciter !== RECITER ||
      data.edition !== mushaf?.metadata?.edition ||
      !data.verses ||
      typeof data.verses !== 'object' ||
      Array.isArray(data.verses)
    )
      throw Error('بيانات توقيت الكلمات غير صالحة.');
    const byVerse = new Map();
    for (const w of mushaf.words) {
      if (/^[٠-٩]+$/.test(w[4])) continue;
      const key = w[1] + ':' + w[2];
      if (!byVerse.has(key)) byVerse.set(key, []);
      byVerse.get(key).push(w[0]);
    }
    for (const [key, row] of Object.entries(data.verses)) {
      const words = byVerse.get(key);
      if (!words || !row || !/^[a-f0-9]{32}$/.test(row.md5) || !Array.isArray(row.segments) || row.segments.length !== words.length)
        throw Error('توقيت لا يطابق كلمات الآية.');
      let end = -1;
      for (let i = 0; i < words.length; i++) {
        const s = row.segments[i];
        if (
          !Array.isArray(s) ||
          s.length !== 3 ||
          s.some(n => !Number.isSafeInteger(n)) ||
          s[0] !== words[i] ||
          s[1] < 0 ||
          s[1] < end ||
          s[2] <= s[1] ||
          s[2] > 600000
        )
          throw Error('حدود توقيت غير صالحة.');
        end = s[2];
      }
    }
    return data;
  }
  function activeWord(row, timeMs) {
    if (!row || !Number.isFinite(timeMs) || timeMs < 0) return null;
    const list = row.segments;
    let lo = 0,
      hi = list.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1,
        s = list[mid];
      if (timeMs < s[1]) hi = mid - 1;
      else if (timeMs >= s[2]) lo = mid + 1;
      else return s[0];
    }
    return null;
  }
  function compatible(row, bytes) {
    return !!row && md5(bytes) === row.md5;
  }
  function fitsDuration(row, seconds) {
    return !!row && Number.isFinite(seconds) && seconds > 0 && row.segments.at(-1)[2] <= seconds * 1000 + 100;
  }
  /* Build 8, «أتابع بإصبعي»: the child moves his finger over the mushaf words while the sheikh recites; a word counts when his finger first reached it
     no more than FINGER_SLACK ms before the sheikh began it or after he ended it. Following is not reading; it is the eye and the finger keeping the place. */
  const FINGER_SLACK = 500;
  function fingerScore(row, touches, slack = FINGER_SLACK) {
    if (!row || !Array.isArray(row.segments)) return { words: 0, hit: 0 };
    let hit = 0;
    for (const [id, start, end] of row.segments) {
      const t = touches instanceof Map ? touches.get(id) : touches?.[id];
      if (Number.isFinite(t) && t >= start - slack && t <= end + slack) hit++;
    }
    return { words: row.segments.length, hit };
  }
  return { RECITER, md5, validate, activeWord, compatible, fitsDuration, fingerScore, FINGER_SLACK };
});
