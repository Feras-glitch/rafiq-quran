/* وضع المرافقة (build 30): مقطع اليوم يأتي من لوحة المعلمة عبر الخادم. دوال صافية بلا شبكة ولا تخزين.
   Companion mode: today's passage (page + lines) comes from the teacher's dashboard. Pure helpers: no network, no storage. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQCompanion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CODE = /^[A-Z2-9]{16}$/,
    DAY = /^\d{4}-\d{2}-\d{2}$/,
    CHILD = /^c[1-3]$/,
    MAX_AGE_DAYS = 7;
  // The link the parent copies from the dashboard: rq1.<base64url of {u: server, k: public key, c: device code}>.
  function parseLink(text) {
    const t = String(text ?? '').trim();
    if (!t.startsWith('rq1.') || t.length > 2000) return null;
    let o;
    try {
      const b = t.slice(4).replace(/-/g, '+').replace(/_/g, '/');
      const bin = typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary');
      o = JSON.parse(decodeURIComponent(Array.from(bin, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join('')));
    } catch {
      return null;
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const { u, k, c } = o;
    if (typeof u !== 'string' || typeof k !== 'string' || typeof c !== 'string') return null;
    let url;
    try {
      url = new URL(u);
    } catch {
      return null;
    }
    // Only a Supabase project: the Android shell lets exactly this host family and this one function through.
    if (!/^[a-z0-9-]{1,63}\.supabase\.co$/.test(url.hostname) || url.port) return null;
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !/^\/?$/.test(url.pathname)) return null;
    if (!k || k.length > 600 || /[^A-Za-z0-9._-]/.test(k)) return null;
    const code = c.replace(/-/g, '').toUpperCase();
    if (!CODE.test(code)) return null;
    return { u: url.origin, k, c: code };
  }
  // What the server returned, kept only if every field is what the contract says.
  function cleanRows(rows) {
    if (!Array.isArray(rows)) return [];
    const out = [];
    for (const r of rows.slice(0, 16)) {
      if (!r || typeof r !== 'object') continue;
      const { child, day, page } = r,
        a = r.line_from ?? r.from,
        b = r.line_to ?? r.to; // the server's shape, or rows this device already cleaned and kept
      if (!CHILD.test(String(child)) || !DAY.test(String(day))) continue;
      if (![page, a, b].every(Number.isInteger) || page < 1 || page > 604 || a < 1 || b > 15 || a > b) continue;
      out.push({ child, day, page, from: a, to: b });
    }
    return out.sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : 0));
  }
  function dayDiff(a, b) {
    return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  }
  // Today's row; if the teacher wrote none today (Thursday, Friday, no session yet), the latest one of the last week, marked stale.
  function pick(rows, today) {
    if (!DAY.test(String(today))) return null;
    for (const r of cleanRows(rows)) {
      const d = dayDiff(r.day, today);
      if (d === 0) return { ...r, stale: false };
      if (d > 0 && d <= MAX_AGE_DAYS) return { ...r, stale: true };
    }
    return null;
  }
  /* The page lines the dashboard counts are the printed lines 1–15, headers and basmala included.
     An ayah belongs to the passage in which it ENDS, so consecutive passages never overlap and never skip an ayah;
     a passage in which no ayah ends (a long ayah) is the ayah its last word belongs to. One segment per surah, in mushaf order. */
  function segments(data, page, from, to) {
    if (!data?.lines || !data?.words) return [];
    const ls = data.lines.filter(l => l.type === 'ayah' && l.page === page && l.line >= from && l.line <= to);
    if (!ls.length) return [];
    const first = ls[0].first,
      last = ls.at(-1).last,
      inRange = data.words.filter(w => w[0] >= first && w[0] <= last);
    if (!inRange.length) return [];
    const lastOf = new Map();
    for (const w of data.words) lastOf.set(w[1] + ':' + w[2], w[0]);
    const ended = [];
    for (const w of inRange) {
      const key = w[1] + ':' + w[2];
      if (lastOf.get(key) === w[0]) ended.push([w[1], w[2]]);
    }
    if (!ended.length) {
      const w = inRange.at(-1);
      ended.push([w[1], w[2]]);
    }
    const out = [];
    for (const [s, a] of ended) {
      const g = out.at(-1);
      if (g && g.surah === s) g.toAyah = Math.max(g.toAyah, a);
      else out.push({ surah: s, fromAyah: a, toAyah: a });
    }
    return out.map(g => ({ ...g, id: `companion:${g.surah}:${g.fromAyah}-${g.toAyah}` }));
  }
  /* Build 32: recordings the child sends to the teacher. The server takes 512 KiB pieces, all full but the last, at most 24 (12 MiB). */
  const CHUNK = 524288,
    MAX_BYTES = 24 * CHUNK,
    CLIENT = /^[A-Za-z0-9_-]{8,100}$/,
    STATUSES = ['awaiting', 'declined', 'pending', 'by-heart', 'little-help', 'again', 'expired'],
    RECITATIONS = ['correct', 'mistakes', 'unchecked'];
  const b64decode = s => (typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'));
  const b64encode = bin => (typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64'));
  // A recording's data URL → its bare type (the codec parameter dropped) and bytes; null if it is not audio the server accepts.
  function audioParts(dataUrl) {
    const s = String(dataUrl ?? ''),
      i = s.indexOf(',');
    if (!s.startsWith('data:audio/') || i < 0 || !/;base64$/i.test(s.slice(0, i))) return null;
    const mime = s.slice(5, i).split(';')[0].toLowerCase();
    if (!/^audio\/[a-z0-9.+-]{1,40}$/.test(mime)) return null;
    let bin;
    try {
      bin = b64decode(s.slice(i + 1));
    } catch {
      return null;
    }
    if (!bin.length || bin.length > MAX_BYTES) return null;
    const bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    return { mime, bytes, chunks: Math.ceil(bytes.length / CHUNK) };
  }
  function chunkBase64(bytes, idx) {
    const part = bytes.subarray(idx * CHUNK, (idx + 1) * CHUNK);
    let bin = '';
    for (let k = 0; k < part.length; k += 8192) bin += String.fromCharCode.apply(null, part.subarray(k, k + 8192));
    return b64encode(bin);
  }
  // The verdicts the server returns for this child's device, kept only if every field is what the contract says.
  function cleanVerdicts(rows) {
    if (!Array.isArray(rows)) return [];
    const out = [];
    for (const r of rows.slice(0, 100)) {
      if (!r || typeof r !== 'object' || !CLIENT.test(String(r.client_id)) || !STATUSES.includes(r.status)) continue;
      const rec = r.recitation == null ? null : RECITATIONS.includes(r.recitation) ? r.recitation : undefined;
      if (rec === undefined || (r.status === 'by-heart') !== (rec !== null)) continue;
      if (r.note != null && (typeof r.note !== 'string' || r.note.length > 300)) continue;
      if (r.judged_by != null && !['aya', 'asst'].includes(r.judged_by)) continue;
      if (r.judged_at != null && (typeof r.judged_at !== 'string' || Number.isNaN(Date.parse(r.judged_at)))) continue;
      out.push({
        clientId: r.client_id,
        status: r.status,
        recitation: rec,
        note: r.note || '',
        judgedBy: r.judged_by || null,
        judgedAt: r.judged_at || null
      });
    }
    return out;
  }
  const judged = status => ['by-heart', 'little-help', 'again'].includes(status);
  // What the child reads under the attempt
  function sentText(e) {
    if (!e) return '';
    const who = e.judgedBy === 'asst' ? 'المساعدة' : 'المعلمة';
    if (e.status === 'sending') return 'تُرسل الآن…';
    if (e.status === 'failed') return 'لم تُرسل' + (e.error ? ': ' + e.error : '');
    if (e.status === 'awaiting') return 'أُرسلت · تنتظر أن يرسلها أهلك إلى المعلمة';
    if (e.status === 'declined') return 'أبقاها أهلك عندك ولم يرسلوها إلى المعلمة';
    if (e.status === 'pending') return 'وصلت إلى المعلمة · تنتظر حكمها';
    if (e.status === 'expired') return 'لم يصلها حكم خلال أسبوعين';
    const v =
      e.status === 'by-heart'
        ? { correct: 'من حفظك وتلاوتك صحيحة', mistakes: 'من حفظك مع أخطاء في التلاوة', unchecked: 'من حفظك' }[e.recitation]
        : { 'little-help': 'من حفظك بمساعدة قليلة', again: 'تُعاد' }[e.status];
    return v ? `حكم ${who}: ${v}` : '';
  }
  return {
    parseLink,
    cleanRows,
    pick,
    segments,
    dayDiff,
    MAX_AGE_DAYS,
    CHUNK,
    MAX_BYTES,
    audioParts,
    chunkBase64,
    cleanVerdicts,
    judged,
    sentText
  };
});
