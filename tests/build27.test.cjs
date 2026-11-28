'use strict';
// Build 27 (owner, 18 Nov 2026): the three findings of the independent review of build 26 (N-B26-01..03) and its usability items U1–U6, all approved.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { decl } = require('./source.cjs');
const read = f => fs.readFileSync('dist/' + f, 'utf8');
const codes = require('../dist/data/qcf2-codes.json'), data = require('../dist/data/mushaf.json');

const loader = () => vm.runInNewContext(decl(read('mushaf.js'), 'function loadQcfCodes(') + ';loadQcfCodes');

test('N-B26-02: the released glyph map is accepted, word for word', () => {
  const m = loader()(codes);
  assert.ok(m, 'accepted');
  assert.equal(m.size, Object.keys(codes.words).length);
  for (const [id, code] of Object.entries(codes.words)) assert.equal(m.get(+id), code);
});
test('N-B26-02: two valid codes of one page swapped, one code changed, or one word dropped: the map is refused and the lines keep their Arabic text', () => {
  const load = loader(), ids = data.words.slice(0, 2).map(w => String(w[0]));
  const swapped = structuredClone(codes);
  [swapped.words[ids[0]], swapped.words[ids[1]]] = [swapped.words[ids[1]], swapped.words[ids[0]]];
  assert.equal(load(swapped), null);
  const changed = structuredClone(codes);
  changed.words[ids[0]] = String.fromCodePoint(changed.words[ids[0]].codePointAt(0) + 1);
  assert.equal(load(changed), null);
  const dropped = structuredClone(codes);
  delete dropped.words[ids[1]];
  assert.equal(load(dropped), null);
  assert.match(read('mushaf.js'), /const qcf = !!qcfCodes &&/, 'without a map no line is drawn with the page fonts');
});

function fitWith(load) {
  const word = data.words[0], other = data.words.find(w => w[0] !== word[0]);
  const span = { textContent: codes.words[word[0]], dataset: { word: String(word[0]) } },
    removed = [], added = [],
    line = { dataset: { line: '562:3' }, querySelectorAll: () => [span], classList: { remove: (...c) => removed.push(...c), add: c => added.push(c) } };
  const notices = [],
    document = { querySelector: () => line, querySelectorAll: s => (s.includes('fixed-line') ? [line] : []), fonts: { load } };
  vm.runInNewContext(decl(read('mushaf.js'), 'function fitMushafLines(') + ';fitMushafLines()', { document, toast: m => notices.push(m), mushaf: data });
  return { span, word, other, removed, added, notices };
}
test('N-B26-01: a page font that fails gives the line back its Arabic words and the general font, and says so once', async () => {
  const r = fitWith(async f => {
    if (f.includes('QCF')) throw Error('blocked');
    return [{}];
  });
  await new Promise(setImmediate);
  assert.equal(r.span.textContent, r.word[4]);
  assert.ok(r.removed.includes('qcf') && r.removed.includes('qcf562'), 'the page font class is gone');
  assert.equal(r.notices.filter(n => n.includes('خط صفحة المصحف')).length, 1);
});
test('N-B26-01: a page font the browser does not find (an empty answer) is a failure too', async () => {
  const r = fitWith(async f => (f.includes('QCF') ? [] : [{}]));
  await new Promise(setImmediate);
  assert.equal(r.span.textContent, r.word[4]);
});
test('N-B26-01: a page font that loads keeps the glyph of the printed page', async () => {
  const r = fitWith(async () => [{}]);
  await new Promise(setImmediate);
  assert.equal(r.span.textContent, codes.words[r.word[0]]);
  assert.deepEqual(r.removed, []);
});

function renderChild(hash, { student = 'a', waitingFor = 'a' } = {}) {
  const box = { innerHTML: '', insertAdjacentHTML() {} }, noop = () => {};
  const ctx = { ready: true, accountLeaving: false, runtimeAccount: null, adultLocked: () => false, state: { role: 'student', activeStudentId: student, students: [{ id: 'a' }, { id: 'b' }] },
    isChildView: () => true, location: { hash }, COLD_SAFE_PAGES: ['lesson'], page: 'lesson', downloadUrl: null, whoPending: false, document: { querySelectorAll: () => [] },
    $: id => (id === '#main' ? box : null), clearTimeout, playbackGeneration: 0, recordingManager: null, talqinWaiting: { token: 1, index: 0, student: waitingFor },
    audioRun: 1, audioQueue: [{}], audioTimer: null, audioBlobUrl: null };
  ctx.titles = Object.fromEntries('home lesson follow activities voiceMushaf witness'.split(' ').map(k => [k, k]));
  for (const k of 'home plan settingsPage lesson reader audioPage library transfer follow students about activitiesPage voiceMushafPage voicesPage witnessPage livePage'.split(' ')) ctx[k] = () => k;
  for (const k of 'nav bind bindTeacherDrafts bindAccess bindDeferredFiles bindDraft bindAudio bindLearning bindActivities bindVoiceMushaf bindVoices bindReminders bindMushaf bindManualTimings bindReciterTiming bindVault bindAccountProfile updateRecordingUI connection showClockBanner pauseOtherAudio talqinRemember clearReciterSegment stopWordFollow audioStatus'.split(' ')) ctx[k] = noop;
  vm.runInNewContext([decl(read('audio.js'), 'function stopRecitation('), decl(read('recording.js'), 'function stopAllMedia('), decl(read('app.js'), 'function render('), 'render()'].join('\n'), ctx);
  return { wait: ctx.talqinWaiting, run: ctx.audioRun, queue: ctx.audioQueue };
}
test('N-B26-03: redrawing the lesson for the same child keeps his turn, the run and the queue', () => {
  const r = renderChild('#lesson');
  assert.ok(r.wait);
  assert.equal(r.run, 1);
  assert.equal(r.queue.length, 1);
});
test('N-B26-03: leaving the lesson, or the lesson of another child, ends the turn', () => {
  assert.equal(renderChild('#home').wait, null);
  assert.equal(renderChild('#lesson', { student: 'b', waitingFor: 'a' }).wait, null);
});

function replayEnv() {
  const played = [];
  const ctx = { audioQueue: [
      { ayah: 1, play: true, phase: 'listen' }, { ayah: 1, play: true, phase: 'repeat' }, { ayah: 1, play: false, phase: 'repeat' },
      { ayah: 2, play: false, phase: 'alone' }],
    audioIndex: 2, audioRun: 5, talqinWaiting: { token: 5, index: 2 }, played, talqinFailed() {} };
  ctx.playNextAyah = async t => played.push([t, ctx.audioIndex]);
  vm.runInNewContext(decl(read('audio.js'), 'function talqinReplayIndex(') + '\n' + decl(read('audio.js'), 'function talqinReplay(') + ';this.replay=talqinReplay;this.at=talqinReplayIndex;', ctx);
  return ctx;
}
test('U1: «أسمع الآية مرة أخرى» plays again the sheikh\'s last reading of this ayah and comes back to the same turn; it acts once', () => {
  const c = replayEnv();
  assert.equal(c.at(2), 1, 'the reading just before the turn');
  assert.equal(c.at(3), -1, 'a turn with no reading of its ayah before it offers no replay');
  assert.equal(c.replay(5, 2), true);
  assert.deepEqual(c.played, [[5, 1]]);
  assert.equal(c.talqinWaiting, null);
  assert.equal(c.replay(5, 2), false, 'a second tap does nothing');
  assert.equal(c.played.length, 1);
});
test('U1: the replay button sits beside «انتهيت، نكمل» and never stands alone; after a stop it does nothing', () => {
  const c = replayEnv();
  c.audioRun = 6;
  assert.equal(c.replay(5, 2), false, 'an old run');
  const src = read('audio.js');
  assert.match(src, /id="talqinDone">✓ انتهيت، نكمل<\/button>\$\{typeof talqinReplayIndex === 'function' && talqinReplayIndex\(index\) >= 0 \? '<button type="button" class="btn outline talqin-again" id="talqinAgain">🔁 أسمع الآية مرة أخرى/);
});
test('U1: the child has one way into today\'s lesson; the button says «أبدأ درسي»', () => {
  const l = read('learning.js');
  assert.match(l, /n\.key === 'new' \? 'أبدأ درسي' :/);
  assert.match(l, /: steps\.next \? '' \/\* build 27/);
});
test('U2: the adults\' «اليوم» has one line per child — surah, passage, what is on him now — and a door to his plan', () => {
  const a = read('app.js'), m = decl(a, 'function childrenTodayMarkup(');
  assert.match(m, /ما على كل طفل الآن/);
  assert.match(m, /data-plan-of=/);
  assert.match(decl(a, 'function childNowFor('), /finally \{\s*state\.activeStudentId = keep;/, 'the chosen child is put back');
});
test('U3: the plan speaks to the parent (no «تدرّب» or «سجّل») and holds the daily amount for the chosen child', () => {
  const p = decl(read('app.js'), 'function plan(');
  assert.doesNotMatch(p, />تدرّب<|>سجّل<|>راجع</);
  assert.match(p, /افتح درس \$\{esc\(student\(\)\.name\)\}/);
  assert.match(p, /مقدار الحفظ لـ\$\{esc\(student\(\)\.name\)\}<\/h2>\$\{quotaAdultMarkup\(\)\}/);
});
test('U4: what waits for a judgement comes first with its number; the live recital is its own card after it', () => {
  const w = decl(read('app.js'), 'function waitingMarkup(');
  assert.match(w, /تسجيلات تحتاج حكمي: \$\{fmt\(total\)\}/);
  assert.match(w, /<\/section>\$\{live\}`;/);
});
test('U5: the teacher sees how far he is («حكمت على … من …») and the next recording comes into view', () => {
  const r = read('remote-teacher.js');
  assert.match(r, /حكمت على \$\{fmt\(reply\.length\)\} من \$\{fmt\(wait\.length \+ reply\.length\)\}/);
  assert.match(r, /const next = document\.querySelector\('\[data-rt-item\]'\);/);
});
test('U6: folded notices are named by their most pressing topic; the backup row tells the date of the last backup', () => {
  const ctx = {};
  vm.runInNewContext(decl(read('app.js'), 'function noticeTopic(') + ';this.t=noticeTopic;', ctx);
  assert.equal(ctx.t('<div class="note" id="backupReminder">'), 'حان وقت نسخة احتياطية');
  assert.equal(ctx.t('<div id="pruneNotice">'), 'صوت تسجيلات قديمة يمكن حذفه');
  assert.equal(ctx.t('<div id="pinHintBox">'), 'الرقم القصير للكبار');
  assert.match(decl(read('app.js'), 'function settingsPage('), /'آخر نسخة: '/);
});
test('owner: the child\'s door is «مصحفي بصوتي»', () => {
  assert.match(decl(read('app.js'), 'function nav('), /\['voiceMushaf', 'مصحفي بصوتي', '۞'\]/);
});
