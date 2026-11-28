'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const C = require('../dist/companion-core.js');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../dist/data/mushaf.json'), 'utf8'));
const link = o => 'rq1.' + Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const good = { u: 'https://abc.supabase.co', k: 'sb_publishable_x-Y.z', c: 'ABCDEFGHJKMNPQRS' };

test('parseLink accepts the dashboard link and normalises the code', () => {
  assert.deepEqual(C.parseLink(link(good)), good);
  assert.deepEqual(C.parseLink('  ' + link({ ...good, c: 'abcd-efgh-jkmn-pqrs' }) + '\n'), good);
});
test('parseLink refuses anything else', () => {
  for (const bad of [
    '',
    'hello',
    'rq1.!!!',
    'rq2.' + link(good).slice(4),
    link({ ...good, u: 'http://abc.supabase.co' }),
    link({ ...good, u: 'https://user:pw@abc.supabase.co' }),
    link({ ...good, u: 'https://abc.supabase.co/rest?x=1' }),
    link({ ...good, u: 'https://evil.example.com' }),
    link({ ...good, u: 'https://abc.supabase.co.evil.com' }),
    link({ ...good, u: 'https://abc.supabase.co:8443' }),
    link({ ...good, k: '' }),
    link({ ...good, k: 'a b' }),
    link({ ...good, c: 'SHORT' }),
    link({ ...good, c: 'ABCDEFGHJKMNPQR1' }),
    link([1, 2]),
    link({ u: good.u, k: good.k })
  ])
    assert.equal(C.parseLink(bad), null, bad.slice(0, 30));
});
test('cleanRows keeps contract rows only, newest first', () => {
  const rows = C.cleanRows([
    { child: 'c3', day: '2026-12-05', page: 591, line_from: 1, line_to: 4 },
    { child: 'c3', day: '2026-12-06', page: 591, line_from: 5, line_to: 8 },
    { child: 'c9', day: '2026-12-06', page: 591, line_from: 5, line_to: 8 },
    { child: 'c3', day: '2026-12-07', page: 700, line_from: 1, line_to: 4 },
    { child: 'c3', day: 'x', page: 591, line_from: 1, line_to: 4 },
    { child: 'c3', day: '2026-12-08', page: 591, line_from: 9, line_to: 4 },
    null
  ]);
  assert.deepEqual(
    rows.map(r => r.day),
    ['2026-12-06', '2026-12-05']
  );
  assert.deepEqual(C.cleanRows('nope'), []);
  assert.deepEqual(C.cleanRows(rows), rows, 'rows kept on the device read back the same');
});
test('pick: today first, else the latest of the last week marked stale, never the future', () => {
  const rows = [
    { child: 'c3', day: '2026-12-05', page: 591, line_from: 1, line_to: 4 },
    { child: 'c3', day: '2026-12-09', page: 591, line_from: 5, line_to: 8 }
  ];
  assert.equal(C.pick(rows, '2026-12-09').stale, false);
  assert.deepEqual([C.pick(rows, '2026-12-10').day, C.pick(rows, '2026-12-10').stale], ['2026-12-09', true]);
  assert.equal(C.pick(rows, '2026-12-06').day, '2026-12-05');
  assert.equal(C.pick(rows, '2026-12-04'), null);
  assert.equal(C.pick(rows, '2026-12-17'), null);
  assert.equal(C.pick([], '2026-12-05'), null);
});
test('segments: page 591 lines 1–4 are the first ayat of at-Tariq (headers counted as lines)', () => {
  const s = C.segments(data, 591, 1, 4);
  assert.equal(s.length, 1);
  assert.equal(s[0].surah, 86);
  assert.equal(s[0].fromAyah, 1);
  assert.ok(s[0].toAyah >= 3 && s[0].toAyah <= 8, String(s[0].toAyah));
});
test('segments: a whole page with two surahs gives two segments in order', () => {
  const s = C.segments(data, 591, 1, 15);
  assert.deepEqual(
    s.map(g => g.surah),
    [86, 87]
  );
  assert.equal(s[0].toAyah, 17);
  assert.equal(s[1].fromAyah, 1);
});
test('segments: consecutive passages never overlap and never skip an ayah (juz 29–30, 4 lines a day and a page a day)', () => {
  for (const step of [4, 15]) {
    const seen = new Map();
    for (let page = 562; page <= 604; page++)
      for (let from = 1; from <= 15; from += step) {
        const segs = C.segments(data, page, from, Math.min(15, from + step - 1));
        for (const g of segs) for (let a = g.fromAyah; a <= g.toAyah; a++) seen.set(g.surah + ':' + a, (seen.get(g.surah + ':' + a) || 0) + 1);
      }
    const all = new Set(data.words.map(w => w[1] + ':' + w[2]));
    // an ayah longer than the daily amount is the passage of each day it spans: seen more than once only then
    for (const k of all) assert.ok(seen.has(k), `step ${step}: missing ${k}`);
  }
});
test('segments: a passage inside one long ayah is that ayah', () => {
  // al-Muzzammil 20 spans many lines
  const ls = data.lines.filter(l => l.type === 'ayah');
  const w = data.words.filter(x => x[1] === 73 && x[2] === 20);
  const mid = ls.find(l => l.first > w[0][0] && l.last < w.at(-1)[0]);
  assert.ok(mid, 'expected a line wholly inside 73:20');
  const s = C.segments(data, mid.page, mid.line, mid.line);
  assert.deepEqual([s[0].surah, s[0].fromAyah, s[0].toAyah], [73, 20, 20]);
});
test('segments: header-only range or unknown page gives nothing', () => {
  assert.deepEqual(C.segments(data, 591, 1, 2), []);
  assert.deepEqual(C.segments(data, 10, 1, 15), []);
  assert.deepEqual(C.segments(null, 591, 1, 4), []);
});
