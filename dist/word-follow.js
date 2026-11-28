'use strict';
let wordTimingsPromise,
  wordFollowFrame = null,
  wordFollowCleanup = null,
  wordFetchAbort = null,
  wordFollowEnabled = false,
  wordMarked = null;
function wordFollowPanel() {
  return `<section class="word-follow" aria-label="متابعة الكلمات"><label class="check"><input id="followWords" type="checkbox" ${wordFollowEnabled ? 'checked' : ''}> أتابع الكلمات مع الصوت</label><p class="muted" id="wordFollowStatus" role="status">التظليل التجريبي متاح مع الحصري ونسخة أيمن سويد التعليمية المحددة. العوسي يظلّل الكلمات عند وجود توقيت يدوي محلي مطابق. ليس تقييمًا للقراءة.</p><div class="follow-verse" id="followVerse" dir="rtl"></div><details class="timing-attribution"><summary>مصدر التوقيت وحدوده</summary><p class="muted">العوسي: توقيت الآيات من MP3Quran؛ توقيت الكلمات يضبطه الكبار محليًا من ورشة الصوت، ولم تُنجز تغطية السور كاملة. أيمن سويد التجريبي: نسخة Muallim وتوقيت آلي من Quranic-Recitation-Data، مع استبعاد مواضع غير متوافقة. لم تكتمل المراجعة السمعية المتخصصة أو مراجعة حقوق المصدر للإصدار العام.</p><a href="data/RECITER-TIMING-SOURCES.txt" download="RECITER-TIMING-SOURCES.txt">مصادر العوسي وأيمن وحدود التوقيت</a><p class="muted">Collin Fair · quran-align · إصدار 2016-11-24 · CC BY 4.0. المصدر: github.com/cpfair/quran-align. اشتُقت منه بيانات جزأي عم وتبارك ورُبطت بكلمات المصحف؛ استُبعدت الآيات ذات ملاحظات المحاذاة أو اختلاف ربط الكلمات. التوقيت آلي ولم تُراجع جميع مواضعه سمعيًا.</p><a href="data/TIMING-LICENSE.txt" download="TIMING-LICENSE.txt">رخصة بيانات التوقيت</a></details></section>`;
}
function wordFollowStatus(message) {
  const el = document.querySelector('#wordFollowStatus');
  if (el) el.textContent = message;
}
function markFollowWord(id) {
  if (!wordFollowEnabled || hiddenVerses) id = null;
  if (wordMarked === id) return;
  document.querySelectorAll('.word-current').forEach(el => el.classList.remove('word-current'));
  wordMarked = id;
  if (id !== null)
    document
      .querySelectorAll(`.fixed-word[data-word="${id}"],.follow-word[data-follow-word="${id}"]`)
      .forEach(el => el.classList.add('word-current'));
}
function stopWordFollow() {
  if (wordFollowFrame !== null) cancelAnimationFrame(wordFollowFrame);
  wordFollowFrame = null;
  if (wordFollowCleanup) wordFollowCleanup();
  wordFollowCleanup = null;
  wordFetchAbort?.abort();
  wordFetchAbort = null;
  markFollowWord(null);
}
function drawFollowVerse(entry) {
  const box = document.querySelector('#followVerse');
  if (!box) return;
  box.innerHTML = '';
  if (hiddenVerses) {
    box.textContent = 'أظهر الآيات أولًا إذا أردت متابعتها.';
    return;
  }
  if (!mushaf || !entry.ayah) return;
  const ws = mushaf.words.filter(w => w[1] === entry.surah && w[2] === entry.ayah);
  box.innerHTML = ws.map(w => `<span class="follow-word" data-follow-word="${w[0]}">${esc(w[4])}</span>`).join(' ');
}
async function loadWordTimings() {
  if (!mushaf) return null;
  if (!wordTimingsPromise)
    wordTimingsPromise = (async () => {
      const data =
        window.RQEmbeddedTimings ||
        (await fetch('data/husary-word-timings.json', { credentials: 'omit' }).then(r => {
          if (!r.ok) throw Error('timings unavailable');
          return r.json();
        }));
      return RQTiming.validate(data, mushaf);
    })();
  try {
    return await wordTimingsPromise;
  } catch {
    wordTimingsPromise = null;
    return null;
  }
}
async function prepareWordFollow(entry, record, token, reciter = audioPlayingReciter) {
  stopWordFollow();
  drawFollowVerse(entry);
  if (reciter !== RQTiming.RECITER) {
    wordFollowStatus('هذا التسجيل لا يحمل توقيت كلمات مطابقًا. يمكنك الاستماع، أو اختيار «الحصري · متابعة الكلمات».');
    return null;
  }
  wordFollowStatus('جارٍ التحقق من توقيت الكلمات وملف التلاوة…');
  const timings = await loadWordTimings();
  if (token !== audioRun) return null;
  const row = timings?.verses[entry.surah + ':' + entry.ayah];
  if (!row) {
    wordFollowStatus('لا يتوفر توقيت متحقق لهذه الآية؛ يستمر الصوت دون تظليل الكلمات.');
    return null;
  }
  let blob = record?.blob;
  if (!blob) {
    if (!navigator.onLine) return null;
    const controller = new AbortController();
    wordFetchAbort = controller;
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(A.url(entry.surah, entry.ayah, reciter), { signal: controller.signal, credentials: 'omit' });
      if (!response.ok || !(response.headers.get('content-type') || '').includes('audio/')) throw Error('audio unavailable');
      const declared = Number(response.headers.get('content-length'));
      if (declared > A.MAX_CLIP) throw Error('audio too large');
      blob = await response.blob();
    } catch {
      if (token === audioRun) wordFollowStatus('تعذر تجهيز متابعة الكلمات؛ يمكنك الاستماع دون تظليل.');
      return null;
    } finally {
      clearTimeout(timer);
      if (wordFetchAbort === controller) wordFetchAbort = null;
    }
  }
  if (token !== audioRun || !blob?.size || blob.size > A.MAX_CLIP) return null;
  const bytes = await blob.arrayBuffer();
  if (token !== audioRun) return null;
  if (!RQTiming.compatible(row, bytes)) {
    wordFollowStatus('ملف الصوت لا يطابق نسخة التوقيت؛ سيعمل دون تظليل الكلمات.');
    return { blob, row: null };
  }
  wordFollowStatus('متابعة كلمات تجريبية للحصري؛ قد تحتاج بعض المواضع إلى تصحيح. ليست تقييمًا للقراءة.');
  return { blob, row };
}
function attachWordFollow(player, row, token, options = {}) {
  if (!row) return;
  const mark = options.mark || markFollowWord,
    status = options.status || wordFollowStatus;
  let invalid = false;
  const clear = () => {
    if (wordFollowFrame !== null) cancelAnimationFrame(wordFollowFrame);
    wordFollowFrame = null;
    mark(null);
  };
  const pulse = () => {
    wordFollowFrame = null;
    if (token !== audioRun || invalid) return clear();
    if (!Number.isNaN(player.duration) && !RQTiming.fitsDuration(row, player.duration)) {
      invalid = true;
      status('مدة التسجيل لا تطابق توقيت الكلمات؛ أوقفنا التظليل.');
      return clear();
    }
    if (player.paused || player.ended || player.seeking || player.readyState < 3) return clear();
    mark(RQTiming.activeWord(row, player.currentTime * 1000));
    wordFollowFrame = requestAnimationFrame(pulse);
  };
  const start = () => {
    if (wordFollowFrame === null) pulse();
  };
  const starts = ['playing', 'seeked', 'ratechange', 'timeupdate', 'loadedmetadata'],
    stops = ['pause', 'waiting', 'stalled', 'seeking', 'ended', 'error', 'emptied'];
  starts.forEach(e => player.addEventListener(e, start));
  stops.forEach(e => player.addEventListener(e, clear));
  wordFollowCleanup = () => {
    starts.forEach(e => player.removeEventListener(e, start));
    stops.forEach(e => player.removeEventListener(e, clear));
    clear();
  };
  start();
}
function bindWordFollow() {
  document.querySelector('#followWords')?.addEventListener('change', e => {
    wordFollowEnabled = e.target.checked;
    markFollowWord(null);
  });
}
