'use strict';
// Build 28 (owner, 19 Nov 2026): the defects the cold review of build 27 reproduced (خ1, خ2, خ4, خ5, خ7, خ9).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const RQ = require('../dist/core.js'), L = require('../dist/learning-core.js');
const { decl } = require('./source.cjs');
const read = f => fs.readFileSync('dist/' + f, 'utf8');
const at = '2026-10-20T08:00:00.000Z',
  placeholder = { id: 'p0', name: 'طالب جديد', age: 8, level: 'foundation' },
  kid = id => ({ id, name: 'سارة ' + id, age: 10, level: 'foundation', gender: 'girl' }),
  sub = (id, sid) => ({ id, type: 'submission', studentId: sid, createdAt: at, payload: { surah: 'الإخلاص', range: '١–٤', note: '', kind: 'reading', audio: 'data:audio/wav;base64,AAAA' } }),
  pack = (students, events) => ({ format: RQ.APP, version: 2, packageId: 'p-' + students.map(s => s.id).join(''), students, events });

function placeholderEnv(students, events, role = 'family', waiting = {}) {
  const a = read('app.js'), ctx = { state: { students, events, activeStudentId: students[0].id }, runtimeAccount: { role } };
  ctx.student = () => ctx.state.students.find(s => s.id === ctx.state.activeStudentId);
  ctx.rtRecordings = id => waiting[id] || [];
  vm.runInNewContext(['const usedStudents = new WeakMap();', decl(a, 'function emptyPlaceholder('), decl(a, 'function shownStudents('), decl(a, 'function settleActiveStudent('), decl(a, 'function onlyPlaceholder('), 'this.shown=shownStudents;this.settle=settleActiveStudent;this.only=onlyPlaceholder;'].join('\n'), ctx);
  return ctx;
}
test('خ1: after a restore or a family file the empty first profile is not offered, and the view moves to a real child', () => {
  const c = placeholderEnv([placeholder, kid('a'), kid('b')], [sub('x', 'a')]);
  assert.deepEqual(c.shown().map(s => s.id), ['a', 'b']);
  c.settle();
  assert.equal(c.state.activeStudentId, 'a');
  assert.equal(c.only(), false);
});
test('خ1: a teacher opens on the student whose recordings wait', () => {
  const c = placeholderEnv([placeholder, kid('a'), kid('b')], [sub('x', 'b')], 'teacher', { b: [1] });
  c.settle();
  assert.equal(c.state.activeStudentId, 'b');
});
test('خ1: a profile named «طالب جديد» that has records is a real child; alone, the empty profile is still the account\'s only one', () => {
  const c = placeholderEnv([placeholder, kid('a')], [sub('y', 'p0')]);
  assert.deepEqual(c.shown().map(s => s.id), ['p0', 'a']);
  const d = placeholderEnv([placeholder], []);
  assert.deepEqual(d.shown().map(s => s.id), ['p0']);
  assert.equal(d.only(), true);
});
test('خ1: the child picker and the header never offer the empty first profile', () => {
  assert.match(decl(read('learning.js'), 'function whoMarkup('), /onlyPlaceholder\(\)\)\s*return `<section class="child-welcome who" id="whoAmI">.*لم تُضف أسماء الأطفال بعد/s);
  const a = read('app.js');
  assert.match(decl(a, 'function emptyPlaceholder('), /name === 'طالب جديد' && !used\.has\(s\.id\)/);
  assert.match(decl(a, 'function render('), /settleActiveStudent\(\);/);
  assert.match(a, /none\s*\?\s*`<option value="\$\{esc\(state\.students\[0\]\.id\)\}" selected>/);
});
test('خ2: the child reads what the judgement said — mistakes are not «أصبحت أفضل»', () => {
  const r = criteria => ({ result: 'practice', progress: 'improving', criteria });
  assert.equal(L.progress(r({ accuracy: 2, fluency: 2, recall: 3 })), 'فيها مواضع نصلحها', 'teacher: mistakes');
  assert.equal(L.progress(r({ accuracy: 2, fluency: 2, recall: 0 })), 'فيها مواضع نصلحها');
  assert.equal(L.progress(r({ accuracy: 1, fluency: 1, recall: 0 })), 'نعيدها معًا', 'teacher: record again');
  assert.equal(L.progress(r({ accuracy: 0, fluency: 0, recall: 3 })), 'سمّعتها من حفظك', 'family: by heart');
  assert.equal(L.progress({ ...r({ accuracy: 2, fluency: 2, recall: 2 }), recallEvidence: 'observed-first' }), 'حفظتها بمساعدة، نثبّتها', 'family: a little help');
  assert.equal(L.progress(r({ accuracy: 1, fluency: 1, recall: 1 })), 'نعيدها معًا', 'family: again tomorrow');
  for (const c of [{ accuracy: 2, fluency: 2, recall: 3 }, { accuracy: 1, fluency: 1 }, { accuracy: 0, fluency: 0, recall: 3 }])
    assert.notEqual(L.progress(r(c)), 'أصبحت أفضل');
});
test('خ4: a recording is judged after it is heard (played on this device), unless the adult heard it live', () => {
  const src = read('private-audio.js');
  const run = (heard, witnessed) => {
    const box = {};
    vm.runInNewContext(decl(src, 'function recordingHeard(') + ';box.h=recordingHeard("s1");', { box, heardRecordings: new Set(heard ? ['s1'] : []), state: { events: [{ id: 's1', type: 'submission', payload: { witnessed } }] } });
    return box.h;
  };
  assert.equal(run(false, false), false);
  assert.equal(run(true, false), true);
  assert.equal(run(false, true), true, 'a direct recital');
  assert.match(src, /document\.addEventListener\(\s*'play',[\s\S]{0,200}heardRecordings\.add\(d\.timingId\)/);
  assert.match(read('app.js'), /if \(!recordingHeard\(b\.dataset\.familyJudge\)\) return toast\(/);
  assert.match(read('remote-teacher.js'), /if \(!recordingHeard\(b\.dataset\.teacherJudge\)\) return toast\(/);
});
test('خ5: a girl is a girl — profile field, forms, and the adults\' words about her', () => {
  assert.equal(RQ.validateStudent(kid('g')), undefined);
  assert.throws(() => RQ.validateStudent({ ...kid('g'), gender: 'x' }), /ولد أو بنت/);
  const a = read('app.js'), ctx = {};
  vm.runInNewContext(decl(a, 'function gv(') + ';this.gv=gv;', ctx);
  assert.equal(ctx.gv({ gender: 'girl' }, 'درسه', 'درسها'), 'درسها');
  assert.equal(ctx.gv({}, 'درسه', 'درسها'), 'درسه');
  assert.match(a, /name="childGender"/);
  assert.match(a, /gv\(p, 'لم يسجّل اليوم', 'لم تسجّل اليوم'\)/);
  assert.match(read('live-recital.js'), /p\.gender === 'girl' \? ' تسمّع' : ' يسمّع'/);
});
test('خ7: while the child records, one stop button in his card; the banner then has none', () => {
  const r = read('recording.js');
  assert.match(r, /\$\('#record'\)\.hidden = active && !!local;/);
  assert.match(r, /\$\{local \? '' : `<button class="btn" id="stopRecording"/);
});
test('خ9: lists, ticks and small text buttons are at least 44 px', () => {
  const css = read('style.css');
  assert.match(css, /select\{min-height:44px\}/);
  assert.match(css, /\.link-button\{min-height:44px/);
  assert.match(css, /label:has\(>input\[type=checkbox\]\),label:has\(>input\[type=radio\]\)\{min-height:44px/);
});

// ---- build 28, the owner's decisions of 19 Nov 2026 (1: device voice, 2: simpler teacher linking; the gate and the daily amounts unchanged) ----
test('decision 1: a phrase nobody recorded is said by the device\'s Arabic voice; a recorded one comes first; the adults can turn it off', () => {
  const v = read('voices.js');
  const ctx = { localStorage: { v: null, getItem() { return this.v; } }, window: { RQNative: { speechVersion: () => 1, speechState: () => 1, speak(t) { ctx.said = t; } } }, said: null };
  vm.runInNewContext(['const VOICE_SLOTS=[{slot:"home",text:"السلام عليكم"}];', 'let voiceKeys=new Set();', 'const surahs=[];', decl(v, 'function hasVoice('), decl(v, 'function machineSpeechOn('), decl(v, 'function machineArabicVoice('), decl(v, 'function machineSpeechReady('), decl(v, 'function voiceSlotsAll('), decl(v, 'function voiceText('), decl(v, 'function canSpeak('), decl(v, 'function machineSpeak('), 'this.can=canSpeak;this.speak=machineSpeak;this.keys=voiceKeys;'].join('\n'), ctx);
  assert.equal(ctx.can('home'), true);
  assert.equal(ctx.speak('السلام عليكم'), true);
  assert.equal(ctx.said, 'السلام عليكم');
  assert.equal(ctx.can('story-67'), false, 'only the instruction phrases, not the surah stories');
  ctx.localStorage.v = 'off';
  assert.equal(ctx.can('home'), false, 'turned off by the adults');
  ctx.keys.add('home');
  assert.equal(ctx.can('home'), true, 'a recorded phrase always plays');
  assert.match(v, /async function playVoice\(slot\) \{\s*const v = await voiceRow\(slot\);\s*if \(!v\) return machineSpeak\(voiceText\(slot\)\);/);
  const java = fs.readFileSync('native/android/src/org/rafiq/quran/MainActivity.java', 'utf8');
  assert.match(java, /@JavascriptInterface public void speak\(final String text\)/);
  assert.match(fs.readFileSync('native/android/AndroidManifest.xml', 'utf8'), /android\.intent\.action\.TTS_SERVICE/);
});
test('young child: one large button for the next step, on by default at seven or younger, the adults can switch it', () => {
  const l = read('learning.js'), ctx = { RQ };
  vm.runInNewContext(decl(l, 'function youngMode(') + ';this.y=youngMode;', ctx);
  assert.equal(ctx.y({ age: 6, level: 'foundation' }), true);
  assert.equal(ctx.y({ age: 8, level: 'foundation' }), false);
  assert.equal(ctx.y({ age: 6, simple: false }), false);
  assert.equal(ctx.y({ age: 10, simple: true }), true);
  assert.match(l, /return youngMode\(\) \? youngHomeMarkup\(c, steps, full, bx\) : full \+ bx;/); // build 34: بطاقة بصائر
  assert.match(decl(l, 'function youngHomeMarkup('), /class="young-go" id="sessionNext"/);
  assert.match(decl(l, 'function youngHomeMarkup('), /full\.replace\('id="sessionNext"', 'data-session-go="1"'\)/, 'the rest of the page under «المزيد», nothing lost');
  assert.throws(() => RQ.validateStudent({ ...kid('y'), simple: 'yes' }), /واجهة الصغير/);
});
test('known before: the adults say up to which surah the child knows; the path opens after it; the certificate still needs the recital', () => {
  const a = read('app.js'), ctx = { RQJourney: require('../dist/journey-core.js'), surahs: RQ.surahs, esc: x => x };
  vm.runInNewContext(decl(a, 'function declaredPrefix(') + ';this.p=declaredPrefix;', ctx);
  assert.equal(JSON.stringify(ctx.p(112)), '[114,113,112]');
  assert.equal(ctx.p(78).length, 37, 'all of Juz ʿAmma');
  assert.equal(ctx.p(77).length, 48);
  assert.equal(ctx.p(0).length, 0);
  assert.match(a, /known = name => prior\.get\(name\)\?\.status === 'known' \|\| declared\.has\(name\)/);
  assert.equal(RQ.validateStudent({ ...kid('k'), declared: [114, 113] }), undefined);
  assert.throws(() => RQ.validateStudent({ ...kid('k'), declared: [114, 114] }), /المحفوظة من قبل/);
  assert.throws(() => RQ.validateStudent({ ...kid('k'), declared: [1] }), /المحفوظة من قبل/);
});
test('decision 2: a six-digit match number from the fingerprint, the same on both sides; the exchange code is made for the family', () => {
  const t = read('trust.js'), ctx = {};
  vm.runInNewContext(decl(t, 'const matchCode') + ';this.m=matchCode;', ctx);
  const fp = 'a'.repeat(64);
  assert.match(ctx.m(fp), /^\d{3} \d{3}$/);
  assert.equal(ctx.m(fp), ctx.m(fp));
  assert.notEqual(ctx.m('0'.repeat(63) + '1'), ctx.m('f'.repeat(64)));
  const r = read('remote-teacher.js'), c2 = { crypto: require('node:crypto').webcrypto };
  vm.runInNewContext(decl(r, 'function rtNewWord(') + ';this.w=rtNewWord;', c2);
  assert.match(c2.w(), /^\d{4} \d{4} \d{4} \d{4}$/);
  assert.match(r, /word\.replace\(\/\\s\+\/g, ''\)/, 'the teacher may type it without the spaces');
  assert.match(r, /matchCode\(card\.fingerprint\)/);
  assert.match(r, /رقم المطابقة: <strong dir="ltr">\$\{matchCode\(id\.card\.fingerprint\)\}/);
});
test('decision 2: the adults\' space and the signature close after five minutes without a touch, not five minutes in all', () => {
  const A = require('../dist/access-core.js');
  const s = A.session ? A.session() : null;
  const src = read('access-core.js');
  assert.match(src, /touch\(now = Date\.now\(\)\) \{\s*if \(revision !== null && now < until\) until = now \+ SESSION_MS;/);
  assert.match(read('access.js'), /for \(const type of \['pointerdown', 'keydown'\]\)/);
  assert.doesNotMatch(decl(read('trust.js'), 'function keepSigner('), /setTimeout/);
});
test('talqin offline: the whole talqin of both parts in one download, files saved skipped, a notice until it is complete', () => {
  const a = read('audio.js');
  assert.match(a, /const TALQIN_ALL_RECITER = 'husary-muallim';/);
  assert.match(decl(a, 'async function downloadAllTalqin('), /if \(have\.has\(A\.key\(f\.surah, f\.ayah, f\.reciter\)\)\) continue;/);
  assert.match(read('app.js'), /id="talqinOffline"/);
});
test('mushaf check: each of the 43 pages can be marked by a named reviewer against the printed mushaf; the about page says what is and is not checked', () => {
  const v = read('mushaf-verify.js');
  assert.match(v, /VERIFY_FIRST = 562,\s*VERIFY_LAST = 604;/);
  assert.match(v, /if \(!ok && !note\) throw Error\(/, 'a difference must say where');
  assert.match(read('app.js'), /<h2>حالة هذه النسخة<\/h2>/);
  assert.match(read('index.html'), /<script src="mushaf-verify\.js"><\/script>/);
});
test('the owner kept the gate and the daily amounts as they are', () => {
  assert.match(fs.readFileSync('dist/journey-core.js', 'utf8'), /const GATE_LIMIT = 2;/);
});
