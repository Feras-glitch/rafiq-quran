'use strict';
/* Build 8, «أتابع بإصبعي» (owner, 10 Nov 2026): the child follows the mushaf lines with his finger while the sheikh recites, so the sound of each word
   meets its written form in its place on the page. The app has ready word timings for Al-Husary's murattal recitation (939 of the 995 ayat), so it can
   tell how many words his finger reached in time, lesson after lesson — following is measured, not reading: reading is the child reading aloud
   alone. The older «قسّم آية مع العوسي» stays beside it as an optional activity. Nothing here is a judgement; the score is a practice record. */
let fingerRun = null,
  fingerLast = null; /* the result of the last run, shown again after the page is drawn (saving the record draws it) */
function fingerFollowMarkup() {
  if (!mushaf) return '';
  const last = fingerLast && fingerLast.student === state.activeStudentId ? fingerLast.text : '';
  return `<details class="finger-follow" id="fingerFollow"${last ? ' open' : ''}><summary>☝ أتابع بإصبعي</summary><p class="child-instruction">الشيخ الحصري يقرأ، وأنت تمرّ بإصبعك على كل كلمة حين يقولها.</p><div class="actions"><button type="button" class="btn child-primary" id="fingerStart">▶ أبدأ المتابعة</button><button type="button" class="btn outline" id="fingerStop" hidden>■ إيقاف</button></div><p class="muted" id="fingerStatus" role="status">${esc(last)}</p><div id="fingerBox"></div><audio id="fingerPlayer" preload="auto" hidden></audio></details>`;
}
async function fingerClip(s, a, row, signal) {
  const id = A.key(s, a, RQTiming.RECITER);
  let rec = await clipGet(id);
  if (!rec?.blob && navigator.onLine) {
    try {
      await fetchClip({ reciter: RQTiming.RECITER, ayah: a }, s, signal);
    } catch {}
    rec = await clipGet(id);
  }
  if (!rec?.blob) return null;
  return RQTiming.compatible(row, await rec.blob.arrayBuffer()) ? rec.blob : null;
}
async function startFingerFollow() {
  const c = childContext(),
    a = c.assignment,
    sid = surahs.find(x => x.name === a.surah)?.id,
    box = $('#fingerBox'),
    status = $('#fingerStatus'),
    player = $('#fingerPlayer');
  if (!sid || !box || !player || fingerRun) return;
  await stopAllMedia(true);
  const run = (fingerRun = { abort: new AbortController(), words: 0, hit: 0, url: null });
  const done = () => {
    if (run.url) URL.revokeObjectURL(run.url);
    if (fingerRun === run) fingerRun = null;
    if ($('#fingerStop')) $('#fingerStop').hidden = true;
    if ($('#fingerStart')) $('#fingerStart').hidden = false;
  };
  try {
    $('#fingerStart').hidden = true;
    $('#fingerStop').hidden = false;
    status.textContent = 'جارٍ تجهيز صوت الشيخ…';
    const timings = await loadWordTimings(),
      from = a.fromAyah || 1,
      to = a.toAyah || surahs.find(x => x.id === sid).count,
      clips = [];
    for (let n = from; n <= to && timings; n++) {
      const row = timings.verses[sid + ':' + n];
      if (!row) continue;
      const blob = await fingerClip(sid, n, row, run.abort.signal);
      if (run.abort.signal.aborted) return;
      if (blob) clips.push({ ayah: n, row, blob });
    }
    if (!clips.length) {
      status.textContent = 'صوت الحصري المرتّل لهذا المقطع غير محفوظ على الجهاز. يُحفظ عند أول اتصال بالإنترنت؛ أو اطلب من الكبار تنزيله.';
      return;
    }
    box.innerHTML = `<div class="verses planned-verses finger-verses" id="fingerVerses" style="font-size:${Math.max(32, state.readerSize)}px">${mushafRangeMarkup(sid, from, to, a.study) || ''}</div>`;
    if (typeof fitMushafLines === 'function') fitMushafLines();
    const area = $('#fingerVerses');
    let touches = new Map(),
      active = null;
    const touch = e => {
      if (!active) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.fixed-word[data-word]');
      if (!el || !area.contains(el)) return;
      const id = +el.dataset.word;
      if (!active.ids.has(id) || touches.has(id)) return;
      touches.set(id, player.currentTime * 1000);
      el.classList.add('finger-touched');
    };
    area.addEventListener('pointerdown', touch);
    area.addEventListener('pointermove', e => {
      if (e.buttons || e.pointerType === 'touch') touch(e);
    });
    for (const clip of clips) {
      if (run.abort.signal.aborted || !player.isConnected) return;
      touches = new Map();
      active = { ids: new Set(clip.row.segments.map(x => x[0])) };
      area.querySelector(`.fixed-word[data-word="${clip.row.segments[0][0]}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      status.textContent = `الآية ${fmt(clip.ayah)}: مرّ بإصبعك على الكلمات مع الشيخ.`;
      if (run.url) URL.revokeObjectURL(run.url);
      run.url = URL.createObjectURL(clip.blob);
      player.src = run.url;
      await new Promise((ok, no) => {
        player.onended = ok;
        player.onerror = () => no(Error('تعذر تشغيل صوت الشيخ.'));
        run.abort.signal.addEventListener('abort', ok, { once: true });
        player.play().catch(no);
      });
      active = null;
      if (run.abort.signal.aborted) return;
      const r = RQTiming.fingerScore(clip.row, touches);
      run.words += r.words;
      run.hit += r.hit;
    }
    if (!player.isConnected || !run.words) return;
    fingerLast = {
      student: c.studentId,
      text: `تابعتَ ${fmt(run.hit)} من ${fmt(run.words)} كلمة في وقتها. ${run.hit * 10 >= run.words * 8 ? 'أحسنت!' : 'أعدها مرة أخرى على مهلك.'}`
    };
    await add(
      'practice',
      {
        surah: a.surah,
        assignmentId: c.assignmentId || '',
        fromAyah: from,
        toAyah: to,
        studyDay: localDay(),
        source: 'finger',
        words: run.words,
        hit: run.hit
      },
      c.studentId
    );
    if ($('#fingerStatus')) $('#fingerStatus').textContent = fingerLast.text;
  } catch (e) {
    if (!run.abort.signal.aborted && $('#fingerStatus')) $('#fingerStatus').textContent = e.message || 'تعذرت المتابعة.';
  } finally {
    done();
  }
}
function stopFingerFollow() {
  if (!fingerRun) return;
  fingerRun.abort.abort();
  $('#fingerPlayer')?.pause();
}
function bindFingerFollow() {
  if (fingerRun && !$('#fingerPlayer')) stopFingerFollow(); /* the page was drawn again: the run ends */
  $('#fingerStart')?.addEventListener('click', () => void startFingerFollow());
  $('#fingerStop')?.addEventListener('click', () => {
    stopFingerFollow();
    if ($('#fingerStatus')) $('#fingerStatus').textContent = 'توقفت المتابعة.';
  });
}
/* the last finger-follow scores of a child, newest last, for the adults */
function fingerScores(sid = state.activeStudentId, n = 5) {
  return state.events
    .filter(e => e.type === 'practice' && e.studentId === sid && e.payload?.source === 'finger')
    .slice(-n)
    .map(e => ({ day: e.payload.studyDay || RQJourney.localDay(e.createdAt), words: e.payload.words, hit: e.payload.hit }));
}
