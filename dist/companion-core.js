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
  return { parseLink, cleanRows, pick, segments, dayDiff, MAX_AGE_DAYS };
});
