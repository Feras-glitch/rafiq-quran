'use strict';
const A = RQAudioCore;
let selectedReciter = 'husary-64',
  audioPlayingReciter = A.RECITER;
try {
  const saved = localStorage.getItem('rafiq-reciter');
  if (saved) selectedReciter = A.reciter(saved).id;
} catch {}
let audioDbPromise,
  audioRun = 0,
  audioTimer,
  audioBlobUrl,
  audioQueue = [],
  audioIndex = 0,
  audioGap = 1,
  audioDownloading = false,
  audioAbort = null;
function audioDb() {
  if (!audioDbPromise)
    audioDbPromise = new Promise((ok, no) => {
      const r = indexedDB.open('rafiq-audio-v1', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  return audioDbPromise;
}
async function clipGet(id) {
  const db = await audioDb();
  return new Promise((ok, no) => {
    const r = db.transaction('clips').objectStore('clips').get(id);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function clipAll() {
  const db = await audioDb();
  return new Promise((ok, no) => {
    const r = db.transaction('clips').objectStore('clips').getAll();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function clipSave(records) {
  const db = await audioDb();
  await new Promise((ok, no) => {
    const tx = db.transaction('clips', 'readwrite'),
      store = tx.objectStore('clips');
    for (const record of records) store.add(record);
    tx.oncomplete = ok;
    tx.onabort = () =>
      no(
        tx.error?.name === 'ConstraintError'
          ? Error('حُفظ صوت لهذا الموضع في نافذة أخرى؛ أُلغيت العملية لحماية الملفات. أعد المحاولة أو المعاينة.')
          : tx.error || Error('تعذر حفظ الصوت.')
      );
    tx.onerror = () => {};
  });
}
function reciterSelector() {
  const child = typeof isChildView === 'function' && isChildView();
  return `<label class="field">اختر القارئ<select id="audioReciter">${child ? A.FAMILIES.map(f => `<option value="${f.id}" ${f.id === A.family(selectedReciter).id ? 'selected' : ''}>${f.name}</option>`).join('') : A.RECITERS.map(r => `<option value="${r.id}" ${r.id === selectedReciter ? 'selected' : ''}>${r.name}</option>`).join('')}</select></label>${child ? '<details class="reciter-editions" id="reciterEditions"><summary>خيارات الصوت</summary><label class="field">نسخة التلاوة<select id="audioEdition"></select></label><p class="muted">لكل نسخة تنزيلاتها وتوقيتها المطابق.</p></details>' : ''}<p class="muted" id="reciterHint"></p>`;
}
function rememberReciter(id) {
  stopRecitation();
  selectedReciter = A.reciter(id).id;
  try {
    localStorage.setItem('rafiq-reciter', selectedReciter);
  } catch {}
  refreshReciterControls();
  refreshAudioStats().catch(e => toast(e.message));
}
function refreshReciterControls() {
  const r = A.reciter(selectedReciter),
    whole = A.requiredFiles(selectedReciter, readerSurah, readerFrom, readerTo).some(file => A.isSurah(file.reciter)),
    f = A.family(selectedReciter);
  if ($('#audioEdition')) {
    $('#audioEdition').innerHTML = f.editions
      .map(id => `<option value="${id}" ${id === selectedReciter ? 'selected' : ''}>${A.reciter(id).name}</option>`)
      .join('');
    $('#reciterEditions').hidden = f.editions.length === 1;
    $('#audioReciter').value = f.id;
  }
  const supportsWords = ['husary-64', 'ayman-timed', 'awsi-surah'].includes(selectedReciter);
  if ($('#followWords')) {
    $('#followWords').disabled = !supportsWords;
    $('#followWords').checked = supportsWords && wordFollowEnabled;
  }
  wordFollowStatus(
    supportsWords
      ? 'متابعة كلمات تجريبية لهذه النسخة؛ بعض الآيات دون تظليل. ليست تقييمًا للقراءة.'
      : selectedReciter === 'awsi-surah'
        ? 'العوسي: متابعة الآية كاملة؛ تظليل الكلمات لم يُضف بعد.'
        : 'هذه النسخة صوت عادي دون توقيت كلمات مطابق.'
  );
  if ($('#reciterHint'))
    $('#reciterHint').textContent =
      whole && selectedReciter !== 'ayman-timed'
        ? 'العوسي: متابعة الآية، وتظليل الكلمات عند وجود توقيت محلي مطابق من ورشة الكبار. يُجهّز ملف السورة كاملًا.'
        : selectedReciter === 'ayman-timed'
          ? 'أيمن سويد: نسخة تعليمية بتوقيت كلمات آلي تجريبي؛ بعض الآيات دون تظليل. يختلف ملفها عن نسخة أيمن سويد العادية، ويُنزل ملف السورة كاملًا.'
          : selectedReciter === 'ayman-64'
            ? 'أيمن سويد: تشغيل وتكرار آيات المقطع وتنزيلها. تظليل الكلمات يحتاج توقيتًا مطابقًا لهذه النسخة ولم يُضف بعد.'
            : 'استماع وتكرار آيات المقطع المحدد.';
  if (selectedReciter === 'ayman-timed' && readerSurah === 75 && $('#reciterHint'))
    $('#reciterHint').textContent +=
      ' سورة القيامة كلها تعمل بنسخة أيمن العادية دون تظليل، لأن تسجيلها في النسخة الموقّتة مبتور؛ يُضم صوتها عند تنزيل هذا المقطع.';
  for (const id of ['audioRepeats', 'audioCycles', 'audioGap']) if ($('#' + id)) $('#' + id).disabled = false;
  if ($('#playRange')) $('#playRange').textContent = '▶ أستمع إلى المقطع';
  if ($('#downloadAudio')) $('#downloadAudio').textContent = whole ? '↓ تنزيل ملف السورة للمقطع' : '↓ تنزيل صوت المقطع';
  if ($('#audioSource')) {
    $('#audioSource').textContent = r.source;
    $('#audioSource').href = r.site;
  }
}
function audioControls() {
  return `<section class="audio-panel"><div class="section-title"><h3>استمع وكرّر</h3><span class="badge">اختر صوتك المفضل</span></div>${reciterSelector()}<div class="audio-options"><label class="field">تكرار كل آية<select id="audioRepeats">${[1, 2, 3, 5, 10].map(n => `<option value="${n}">${RQ.plural(n, 'مرة واحدة', 'مرتان', 'مرات', 'مرة')}</option>`).join('')}</select></label><label class="field">دورات المقطع<select id="audioCycles">${[1, 2, 3, 5].map(n => `<option value="${n}">${fmt(n)}</option>`).join('')}</select></label><label class="field">مهلة الترديد<select id="audioGap"><option value="1">ثانية</option><option value="3">٣ ثوانٍ</option><option value="5">٥ ثوانٍ</option><option value="0">بلا مهلة</option></select></label></div><div class="actions"><button class="btn" id="playRange">▶ تشغيل المقطع المحدد</button><button class="btn outline" id="stopAudio">إيقاف</button><button class="btn outline" id="downloadAudio">↓ تنزيل صوت المقطع</button><button class="btn outline" id="downloadSurahTalqin" title="كل آيات السورة بصوت الحصري المعلّم وأيمن سويد، ليعمل التلقين أسبوعًا بلا إنترنت">↓ السورة كاملة بالشيخين</button><button class="btn outline" id="cancelAudioDownload" ${audioDownloading ? '' : 'hidden'}>إلغاء التنزيل</button></div><audio id="ayahPlayer" controls preload="none" hidden></audio><p class="muted" id="audioStatus" role="status">اختر مقطعًا ثم اضغط تشغيل. تُستخدم النسخ المحلية تلقائيًا عند توفرها.</p>${wordFollowPanel()}<div class="muted" id="audioCacheStatus"></div><p class="muted source">المصدر: <a id="audioSource" href="https://everyayah.com/" target="_blank" rel="noopener">EveryAyah</a>. ملفات المصدر دون تعديل؛ مراجعة المطابقة التعليمية النهائية لم تكتمل.</p></section>`;
}
function audioPage() {
  return (
    heading('الصوت والتنزيلات', 'تنزيل حسب الحاجة، وتشغيل محلي، ونقل المحتوى بين الأجهزة') +
    `<section class="card">${readerControls()}${audioControls()}</section><div class="grid" style="margin-top:22px"><section class="card"><h2>نقل التلاوات دون إنترنت</h2><p class="muted">تُصدر الآيات المحفوظة ضمن نطاق المقطع الحالي. للقارئ المختار؛ نسختا العوسي وأيمن التجريبية تُصدران ملفات السور المطلوبة كاملة، مع ملف أيمن العادي للآية المستثناة عند وجودها في المقطع. حزمة الصوت المشتركة تتطلب ٠٫٢٠ أو أحدث. هذه حزمة صوت تعليمية منفصلة عن ملفات الطلاب والتقييمات.</p><button class="btn outline" id="exportAudio">تجهيز حزمة صوت للمقطع</button> <button class="btn outline" id="exportAllAudio">حزم كل التلاوات المنزّلة</button><div id="allAudioStatus" class="muted" role="status"></div><div class="actions" id="audioDownloadReady"></div></section><section class="card"><h2>استيراد حزمة صوت</h2><p class="muted">ملفات .rqaudio. تحقّق من المرسل؛ اسم القارئ داخل الملف لا يثبت صحة محتواه. لا يستبدل الاستيراد تسجيلًا محفوظًا بصوت مختلف.</p><button class="btn outline" id="importAudio">اختيار حزمة صوت</button><input id="audioPackInput" type="file" accept=".rqaudio,application/json,application/octet-stream" multiple hidden><div id="audioImportSummary"></div></section></div><div class="note">النص يعمل محليًا بعد تجهيز التطبيق. الصوت يحتاج إلى تنزيل سابق أو استيراد حزمة صوت. حذف بيانات التطبيق أو المتصفح يحذف التنزيلات.</div>`
  );
}
function audioStatus(text) {
  if ($('#audioStatus')) $('#audioStatus').textContent = text;
}
async function refreshAudioStats() {
  if (!$('#audioCacheStatus')) return;
  const id = selectedReciter,
    s = readerSurah,
    f = readerFrom,
    t = readerTo,
    rows = await clipAll();
  if (!$('#audioCacheStatus') || id !== selectedReciter || s !== readerSurah || f !== readerFrom || t !== readerTo) return;
  const count = rows.filter(r => A.matches(r, s, f, t, id)).length;
  $('#audioCacheStatus').textContent =
    `المقطع الحالي: ${fmt(count)} من ${fmt(A.requiredFiles(id, s, f, t).length)} ملف محفوظ للقارئ المختار · جميع التنزيلات: ${countAr(rows.length, 'file')} (${size(rows.reduce((n, r) => n + r.blob.size, 0))})`;
}
// Talqin resume (review 0.37): an interrupted session keeps its place per child and portion; it rewinds to the start of the ayah it was on.
function talqinResumeKey() {
  return 'rafiq-talqin-resume:' + (state?.activeStudentId || '') + ':' + [readerSurah, readerFrom, readerTo, audioPlayingReciter].join(':');
}
function talqinSaved() {
  try {
    const v = JSON.parse(localStorage.getItem(talqinResumeKey()) || 'null');
    return v && Number.isInteger(v.index) && Number.isInteger(v.length) && Date.now() - v.at < 7 * 864e5 ? v : null;
  } catch {
    return null;
  }
}
function talqinRemember() {
  const e = audioLastEntry;
  if (!e?.phase || e.phase === 'compare') return;
  try {
    if (audioIndex > 0 && audioIndex < audioQueue.length) {
      let i = audioIndex;
      while (i > 0 && audioQueue[i - 1]?.ayah === audioQueue[audioIndex]?.ayah && audioQueue[i - 1]?.phase !== 'link') i--;
      if (i === 0) {
        localStorage.removeItem(talqinResumeKey());
        return;
      }
      localStorage.setItem(
        talqinResumeKey(),
        JSON.stringify({ index: i, length: audioQueue.length, ayah: audioQueue[audioIndex]?.ayah || 0, at: Date.now() })
      );
    } else localStorage.removeItem(talqinResumeKey());
  } catch {}
}
// A failed sheikh clip inside talqin shows what the child can do now instead of a silent stop (review 0.37 P0 #9).
function talqinFailed(message) {
  if (typeof message === 'string' && typeof NETWORK_ENGLISH !== 'undefined' && NETWORK_ENGLISH.test(message.trim()))
    message = 'تعذر تنزيل صوت التلقين: تحقق من اتصال الإنترنت ثم أعد المحاولة.'; /* build 29 */
  const inTalqin = !!audioLastEntry?.phase && audioLastEntry.phase !== 'compare';
  stopRecitation();
  audioStatus(message);
  const box = $('#talqinPhase');
  if (!inTalqin || !box) return;
  box.innerHTML = `<div class="talqin-offline" role="alert"><strong>الشيخ لم يصل بعد</strong><p>صوت هذه الآية غير محفوظ على الجهاز، ولا يوجد اتصال الآن. اختر ما تفعله:</p><div class="actions"><button type="button" class="btn child-primary" id="talqinParent">اقرأ لي يا بابا</button><button type="button" class="btn outline" id="talqinMushaf">أتدرّب من المصحف</button></div><p class="muted">عند عودة الاتصال اضغط «ابدأ التلقين»، أو «أكمل من حيث توقفت» إن ظهر.</p></div>`;
  $('#talqinParent').onclick = () => {
    box.innerHTML = '<p class="child-instruction">اطلب من أبيك أو أمك أن يقرأ الآية من المصحف، ثم ردّدها بعده ثلاث مرات.</p>';
  };
  $('#talqinMushaf').onclick = () => {
    box.innerHTML = '<p class="child-instruction">اقرأ الآية من المصحف على مهلك، كلمة كلمة.</p>';
    document.querySelector('.mushaf-page,.reader,.ayah')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
}
function showTalqinDone() {
  const box = $('#talqinPhase');
  if (box)
    box.innerHTML = `<div class="talqin-done" role="status"><strong>أتممت التلقين. أحسنت!</strong><p>الخطوة التالية: اضغط «جاهز للتدرّب» في الأسفل.</p></div>`;
  audioStatus('أتممت التلقين. أحسنت!');
}
/* Build 23 (owner, 14 Nov 2026; review N-FRESH-04): with «أحتاج وقتًا أطول» the child's turn has no timer. The app waits until the child taps
   «انتهيت، نكمل», and then moves on exactly one step. The wait belongs to one run of the recitation and one place in it: stopping, leaving the page or
   changing the child ends the run (stopRecitation), and a tap that arrives later, or a second tap, does nothing. */
let talqinWaiting = null;
function talqinWaitFor(token, entry) {
  const box = $('#talqinPhase');
  if (!box) {
    stopRecitation();
    return;
  }
  const index = audioIndex,
    slot = entry.phase === 'alone' ? 'turn-alone' : 'turn-repeat',
    cue = typeof voiceButton === 'function' && typeof isChildView === 'function' && isChildView() ? voiceButton(slot, '🔊 اسمع') : '';
  talqinWaiting = { token, index, student: typeof state !== 'undefined' ? state.activeStudentId : undefined };
  box.insertAdjacentHTML(
    'beforeend',
    `<div class="talqin-wait"><button type="button" class="btn child-primary talqin-done" id="talqinDone">✓ انتهيت، نكمل</button>${typeof talqinReplayIndex === 'function' && talqinReplayIndex(index) >= 0 ? '<button type="button" class="btn outline talqin-again" id="talqinAgain">🔁 أسمع الآية مرة أخرى</button>' : ''}${cue}<p class="muted">خذ وقتك. لا شيء يبدأ حتى تضغط.</p></div>`
  );
  const button = $('#talqinDone'),
    again = $('#talqinAgain');
  button.onclick = () => {
    button.disabled = true;
    if (again) again.disabled = true;
    talqinContinue(token, index);
  };
  if (again)
    again.onclick = () => {
      again.disabled = true;
      button.disabled = true;
      talqinReplay(token, index);
    };
  if (cue) box.querySelectorAll('[data-voice]').forEach(b => (b.onclick = () => playVoice(b.dataset.voice).catch(e => toast(e.message))));
  audioStatus('دورك. اضغط «انتهيت، نكمل» حين تنتهي.');
}
/* Build 27 (review of build 26, U1): beside the child's turn, «أسمع الآية مرة أخرى» plays again the sheikh's last reading of this ayah, then comes back
   to the same turn and waits again. It never moves the child forward and, like «انتهيت، نكمل», acts once and only on the turn it was shown for. */
function talqinReplayIndex(index) {
  const turn = audioQueue[index];
  if (!turn) return -1;
  for (let j = index - 1; j >= 0; j--) {
    const e = audioQueue[j];
    if (e.ayah !== turn.ayah || (e.surah && turn.surah && e.surah !== turn.surah)) break;
    if (e.play !== false) return j;
  }
  return -1;
}
function talqinReplay(token, index) {
  const w = talqinWaiting,
    from = talqinReplayIndex(index);
  if (!w || w.token !== token || w.index !== index || token !== audioRun || audioIndex !== index || from < 0) return false;
  talqinWaiting = null;
  audioIndex = from;
  playNextAyah(token).catch(e => {
    if (token === audioRun) talqinFailed(e.message);
  });
  return true;
}
function talqinContinue(token, index) {
  const w = talqinWaiting;
  if (!w || w.token !== token || w.index !== index || token !== audioRun || audioIndex !== index) return false;
  talqinWaiting = null;
  audioIndex++;
  playNextAyah(token).catch(e => {
    if (token === audioRun) talqinFailed(e.message);
  });
  return true;
}
function stopRecitation() {
  talqinWaiting = null;
  talqinRemember();
  if (typeof keepAwake === 'function') keepAwake('recitation', false);
  audioRun++;
  audioLastEntry = null;
  clearReciterSegment();
  stopWordFollow();
  clearTimeout(audioTimer);
  const player = $('#ayahPlayer');
  if (player) {
    player.pause();
    player.hidden = true;
    player.removeAttribute('src');
    player.load();
    player.onended = null;
  }
  if (audioBlobUrl) {
    URL.revokeObjectURL(audioBlobUrl);
    audioBlobUrl = null;
  }
  document.querySelectorAll('.ayah.playing,.fixed-word.playing').forEach(e => e.classList.remove('playing'));
  audioQueue = [];
  audioStatus('توقّف التشغيل.');
}
let audioLastEntry = null,
  audioLastDuration = 0,
  audioChainDuration = 0;
function talqinSlow() {
  try {
    return localStorage.getItem('rafiq-talqin-slow:' + (state?.activeStudentId || '')) === '1';
  } catch {
    return false;
  }
}
function setTalqinSlow(on) {
  try {
    localStorage.setItem('rafiq-talqin-slow:' + (state?.activeStudentId || ''), on ? '1' : '0');
  } catch {}
}
function talqinReciter() {
  let id = null;
  try {
    id = localStorage.getItem('rafiq-talqin-reciter');
  } catch {}
  return A.TALQIN.includes(id) ? id : A.TALQIN[0];
}
function talqinCueSlot(entry) {
  if (entry.play !== false || entry.round !== 1 || !['repeat', 'alone'].includes(entry.phase)) return null;
  const slot = entry.phase === 'alone' ? 'turn-alone' : 'turn-repeat';
  const can =
    typeof canSpeak === 'function'
      ? canSpeak
      : typeof hasVoice === 'function'
        ? hasVoice
        : null; /* build 28: a recorded or the device voice */
  return can && typeof isChildView === 'function' && isChildView() && can(slot) ? slot : null;
}
function talqinStatus(entry) {
  const box = $('#talqinPhase');
  if (!box) return;
  const p = typeof RQTalqin !== 'undefined' ? RQTalqin.progress(audioQueue, audioIndex) : null;
  box.innerHTML = `<strong>${esc(entry.label)}</strong>${entry.of > 1 ? ` <span class="muted">${fmt(entry.round)} من ${fmt(entry.of)}</span>` : ''}${p ? `<small>الآية ${fmt(p.ayahIndex)} من ${fmt(p.ayahs)}</small>` : ''}`;
  const bar = $('#talqinProgress');
  if (bar && p) bar.value = p.percent;
}
// Talqin: listen → repeat → together → alone → link, one ayah at a time, with silent turns for the child.
// «الشيخ ثم أنا»: the model recitation of the portion once, ayah by ayah, then the child's own recording of it. Comparison, not grading.
async function playCompare(edition, selfAudio) {
  if (!(await prepareMediaPlayback())) return;
  audioPlayingReciter = A.reciter(edition).id;
  audioLastEntry = null;
  audioLastDuration = 0;
  const q = [];
  if (readerFrom === 1)
    q.push({ surah: readerSurah, ayah: 1, basmala: true, play: true, phase: 'compare', label: 'الشيخ يقرأ', round: 1, of: 1, pause: 0.4 });
  for (let a = readerFrom; a <= readerTo; a++)
    q.push({ surah: readerSurah, ayah: a, play: true, phase: 'compare', label: 'الشيخ يقرأ', round: 1, of: 1, pause: 0.4 });
  q.push({
    surah: readerSurah,
    ayah: readerFrom,
    self: true,
    src: selfAudio,
    play: true,
    phase: 'compare',
    label: 'والآن صوتك',
    round: 1,
    of: 1,
    pause: 0
  });
  audioQueue = q;
  audioGap = 0.4;
  audioIndex = 0;
  const token = audioRun;
  try {
    await playNextAyah(token);
  } catch (e) {
    if (token === audioRun) {
      talqinFailed(e.message);
      toast(e.message);
    }
  }
}
// On the day the surah's last ayah is learned, join it to an adjacent surah the child already studied (mushaf order first).
function surahBridge(surah, to) {
  const s = surahs.find(x => x.id === surah);
  if (!s || to !== s.count || typeof state === 'undefined') return null;
  const studied = id => {
    const n = surahs.find(x => x.id === id);
    return n &&
      state.events.some(
        e => e.studentId === state.activeStudentId && ['submission', 'practice'].includes(e.type) && e.payload?.surah === n.name
      )
      ? n
      : null;
  };
  const next = studied(surah + 1),
    prev = studied(surah - 1);
  if (next)
    return { prevSurah: surah, prevFrom: Math.max(1, s.count - 1), prevTo: s.count, nextSurah: next.id, nextTo: Math.min(2, next.count) };
  if (prev)
    return {
      prevSurah: prev.id,
      prevFrom: Math.max(1, prev.count - 1),
      prevTo: prev.count,
      nextSurah: surah,
      nextTo: Math.min(2, s.count)
    };
  return null;
}
async function playTalqin(edition, resume = false) {
  if (!(await prepareMediaPlayback())) return;
  if (typeof keepAwake === 'function') keepAwake('recitation', true);
  audioPlayingReciter = A.reciter(edition).id;
  audioLastEntry = null;
  audioLastDuration = 0;
  const age = typeof student === 'function' ? RQ.ageOf(student()) : null,
    small = Number.isInteger(age) && age <= 8;
  const chainFrom = readerFrom > 1 && readerTo <= 20 ? 1 : readerFrom;
  audioChainDuration = 0;
  audioQueue = RQTalqin.sequence(readerSurah, readerFrom, readerTo, {
    ...(small ? {} : { listen: 2, repeat: 2 }),
    ...(talqinSlow() ? { pauseFactor: 2 } : {}),
    chainFrom,
    bridge: surahBridge(readerSurah, readerTo)
  });
  audioGap = 1;
  audioIndex = 0;
  if (resume) {
    const saved = talqinSaved();
    if (saved && saved.length === audioQueue.length) audioIndex = Math.min(saved.index, audioQueue.length - 1);
  }
  const token = audioRun;
  try {
    await playNextAyah(token);
  } catch (e) {
    if (token === audioRun) {
      talqinFailed(e.message);
      toast(e.message);
    }
  }
}
async function playRange() {
  if (!(await prepareMediaPlayback())) return;
  if (typeof keepAwake === 'function') keepAwake('recitation', true);
  audioPlayingReciter = selectedReciter;
  audioQueue = A.playlist(readerSurah, readerFrom, readerTo, +$('#audioRepeats').value, +$('#audioCycles').value);
  audioGap = +$('#audioGap').value;
  audioIndex = 0;
  const token = audioRun;
  try {
    await playNextAyah(token);
  } catch (e) {
    if (token === audioRun) {
      talqinFailed(e.message);
      toast(e.message);
    }
  }
}
async function playNextAyah(token) {
  if (token !== audioRun) return;
  const entry = audioQueue[audioIndex],
    player = $('#ayahPlayer');
  if (!player) return;
  if (!entry) {
    const phase = audioLastEntry?.phase;
    audioIndex = audioQueue.length;
    stopRecitation();
    audioStatus(
      phase === 'compare'
        ? 'هل سمعت الفرق؟ يمكنك إعادة التسجيل أو اعتماده.'
        : phase
          ? 'أتممت التلقين. أحسنت!'
          : 'اكتمل المقطع. أحسنت المتابعة!'
    );
    if (phase && phase !== 'compare') document.dispatchEvent(new CustomEvent('rq-talqin-done'));
    return;
  }
  audioLastEntry = entry;
  if (entry.label) talqinStatus(entry);
  if (entry.play === false) {
    document.querySelectorAll('.ayah.playing,.fixed-word.playing').forEach(e => e.classList.remove('playing'));
    if (!entry.surah || entry.surah === readerSurah)
      document
        .querySelectorAll(`.ayah[data-ayah="${entry.ayah}"],.fixed-word[data-ayah="${entry.ayah}"]`)
        .forEach(e => e.classList.add('playing'));
    const cue = talqinCueSlot(entry);
    if (cue) {
      await playVoiceAndWait(cue);
      if (token !== audioRun) return;
    }
    if (talqinSlow() && entry.phase && entry.phase !== 'compare') {
      talqinWaitFor(token, entry);
      return;
    }
    const wait =
      (typeof RQTalqin !== 'undefined' ? RQTalqin.pauseFor(entry, entry.total ? audioChainDuration : audioLastDuration, undefined) : 3) *
      1000;
    audioStatus(entry.label);
    audioTimer = setTimeout(() => {
      if (token !== audioRun) return;
      audioIndex++;
      playNextAyah(token).catch(e => {
        if (token === audioRun) {
          talqinFailed(e.message);
        }
      });
    }, wait);
    return;
  }
  if (entry.self) {
    clearReciterSegment();
    stopWordFollow();
    if (audioBlobUrl) {
      URL.revokeObjectURL(audioBlobUrl);
      audioBlobUrl = null;
    }
    document.querySelectorAll('.ayah.playing,.fixed-word.playing').forEach(e => e.classList.remove('playing'));
    player.src = entry.src;
    player.hidden = false;
    player.onended = () => {
      if (token !== audioRun) return;
      audioIndex++;
      audioTimer = setTimeout(
        () =>
          playNextAyah(token).catch(e => {
            if (token === audioRun) {
              talqinFailed(e.message);
            }
          }),
        (entry.pause ?? 0.5) * 1000
      );
    };
    player.onerror = () => {
      if (token === audioRun) {
        stopRecitation();
        audioStatus('تعذر تشغيل تسجيلك.');
      }
    };
    audioStatus(entry.label || 'صوتك');
    try {
      await player.play();
    } catch {
      if (token === audioRun) audioStatus('اضغط تشغيل في مشغّل الصوت للمتابعة.');
    }
    return;
  }
  const sourceReciter = A.playbackReciter(audioPlayingReciter, entry.surah, entry.ayah),
    fallback = sourceReciter !== audioPlayingReciter,
    surahMode = A.isSurah(sourceReciter);
  if (entry.basmala && !surahMode && !(await clipGet(A.key(1, 1, sourceReciter))) && !navigator.onLine) {
    audioIndex++;
    return playNextAyah(token);
  }
  const record = await clipGet(entry.basmala && !surahMode ? A.key(1, 1, sourceReciter) : A.key(entry.surah, entry.ayah, sourceReciter));
  if (token !== audioRun) return;
  clearReciterSegment();
  let timed =
    entry.basmala && !surahMode
      ? null
      : await (surahMode ? prepareReciterSegment(entry, record, token) : prepareWordFollow(entry, record, token, sourceReciter));
  if (token !== audioRun) return;
  if (entry.basmala && surahMode) {
    const b = timed ? RQSegments.basmalaRange(await segmentManifests.get(audioPlayingReciter), entry.surah) : null;
    if (!b) {
      audioIndex++;
      return playNextAyah(token);
    }
    timed = { blob: timed.blob, clip: b, row: null };
    stopWordFollow();
  }
  if (fallback) wordFollowStatus('هذه الآية تعمل بصوت أيمن سويد العادي دون تظليل؛ توقيت النسخة التجريبية غير مطابق لمدتها.');
  if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl);
  let source;
  if (timed?.blob || record) {
    audioBlobUrl = URL.createObjectURL(timed?.blob || record.blob);
    source = audioBlobUrl;
  } else if (!navigator.onLine) {
    return talqinFailed(`${entry.ayah ? 'الآية ' + fmt(entry.ayah) : 'السورة كاملة'} غير محفوظة. نزّلها عند الاتصال أو استورد حزمة صوت.`);
  } else source = entry.basmala && !surahMode ? A.url(1, 1, sourceReciter) : A.url(entry.surah, entry.ayah, sourceReciter);
  if ($('#audioSource')) {
    $('#audioSource').textContent =
      record?.acquisition === 'imported' ? 'ملف مستورد؛ لم تتحقق هوية قارئه' : A.reciter(sourceReciter).source;
    $('#audioSource').href = A.reciter(sourceReciter).site;
  }
  const actualWordTiming = ['husary-64', 'ayman-timed', 'awsi-surah'].includes(sourceReciter);
  if ($('#followWords')) {
    $('#followWords').disabled = !actualWordTiming;
    $('#followWords').checked = actualWordTiming && wordFollowEnabled;
  }
  player.src = source;
  player.hidden = false;
  attachWordFollow(player, timed?.row, token);
  const advance = () => {
    if (token !== audioRun) return;
    audioIndex++;
    if (Number.isFinite(player.duration) && player.duration > 0)
      audioLastDuration = timed?.clip ? Math.max(0.5, timed.clip.end - timed.clip.start) : player.duration;
    audioChainDuration = ['chain', 'bridge', 'link'].includes(entry.phase) ? audioChainDuration + audioLastDuration : 0;
    if (!entry.ayah) {
      stopRecitation();
      audioStatus('اكتملت السورة. أحسنت المتابعة!');
      return;
    }
    const gap = entry.pause ?? audioGap;
    if (!entry.label) audioStatus(entry.basmala ? 'مهلة للترديد · البسملة' : `مهلة للترديد · الآية ${fmt(entry.ayah)}`);
    audioTimer = setTimeout(
      () =>
        playNextAyah(token).catch(e => {
          if (token === audioRun) {
            talqinFailed(e.message);
            toast(e.message);
          }
        }),
      gap * 1000
    );
  };
  if (timed?.clip) {
    segmentCleanup = RQSegments.attach(player, timed.clip, {
      done: advance,
      fail: e => {
        if (token === audioRun) {
          talqinFailed(e.message);
        }
      },
      active: () => token === audioRun
    });
    player.onended = null;
  } else player.onended = advance;
  player.onerror = () => {
    if (token === audioRun) talqinFailed('تعذر تشغيل الصوت. تحقق من الاتصال أو من سلامة الملف المحلي.');
  };
  document.querySelectorAll('.ayah.playing,.fixed-word.playing').forEach(e => e.classList.remove('playing'));
  if (entry.surah === readerSurah)
    document
      .querySelectorAll(
        entry.basmala ? '.basmala,.fixed-basmala' : `.ayah[data-ayah="${entry.ayah}"],.fixed-word[data-ayah="${entry.ayah}"]`
      )
      .forEach(e => e.classList.add('playing'));
  audioStatus(
    `${entry.ayah ? 'الآية ' + fmt(entry.ayah) : 'السورة كاملة'}${Number.isInteger(entry.repeat) ? ` · التكرار ${fmt(entry.repeat)}` : ''}${Number.isInteger(entry.cycle) ? ` · الدورة ${fmt(entry.cycle)}` : ''} · ${record ? 'من الجهاز' : 'من الإنترنت'}${record?.acquisition === 'imported' ? ' · مستورد غير متحقق من مصدره' : ''}${fallback ? ' · نسخة أيمن العادية دون تظليل' : ''}`
  );
  try {
    if (timed?.clip) {
      await new Promise((ok, no) => {
        const alarm = setTimeout(() => {
            clean();
            no(Error('تعذر تجهيز موضع الآية؛ أعد التشغيل.'));
          }, 15000),
          clean = () => {
            clearTimeout(alarm);
            player.removeEventListener('loadedmetadata', ready);
            player.removeEventListener('error', error);
          },
          ready = () => {
            clean();
            ok();
          },
          error = () => {
            clean();
            no(Error('تعذر تحميل الصوت.'));
          };
        player.addEventListener('loadedmetadata', ready);
        player.addEventListener('error', error);
        player.load();
      });
      if (token !== audioRun) return;
      if (timed.clip.end > player.duration + 0.1) throw Error('مدة الصوت لا تطابق التوقيت.');
    }
    await player.play();
  } catch {
    if (token === audioRun) audioStatus('اضغط تشغيل في مشغّل الصوت للمتابعة؛ قد يمنع المتصفح التشغيل التلقائي.');
  }
}
// Fetch one ayah (or basmala) clip into the shared clip store unless it is already there.
// The basmala clip lives under surah 1 (file.surah); the passed surah is only the fallback (review 0.37 P0 #8: the basmala was never stored).
async function fetchClip(file, surah, signal) {
  const { reciter, ayah: a } = file;
  surah = Number.isInteger(file.surah) ? file.surah : surah;
  if (signal.aborted) throw new DOMException('canceled', 'AbortError');
  const id = A.key(surah, a, reciter);
  if (await clipGet(id)) return false;
  const controller = new AbortController(),
    relay = () => controller.abort();
  signal.addEventListener('abort', relay, { once: true });
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(A.url(surah, a, reciter), { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) throw Error('تعذر تنزيل إحدى الآيات من المصدر.');
    const mime = response.headers.get('content-type') || '';
    if (!mime.includes('audio/')) throw Error('المصدر لم يُرجع ملفًا صوتيًا.');
    const blob = await response.blob();
    if (!blob.size || blob.size > A.MAX_CLIP) throw Error('حجم ملف الآية غير صالح.');
    try {
      await clipSave([
        {
          id,
          reciter,
          surah,
          ayah: a,
          blob: new Blob([blob], { type: A.reciter(reciter).mime || 'audio/mpeg' }),
          source: A.url(surah, a, reciter),
          acquisition: 'downloaded',
          savedAt: new Date().toISOString()
        }
      ]);
    } catch (e) {
      // Saved meanwhile by the quiet prefetch or another window: the same public clip is already present.
      if (await clipGet(id)) return false;
      throw e;
    }
    return true;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', relay);
  }
}
// Quietly fetch the current portion for both talqin sheikhs so the child's lesson works offline later. One run per portion key; failures stay silent.
const prefetched = new Set();
async function prefetchPortion(surah, from, to) {
  const key = [surah, from, to].join(':');
  if (prefetched.has(key) || !navigator.onLine || audioDownloading) return;
  prefetched.add(key);
  const signal = new AbortController().signal;
  for (const reciter of A.TALQIN) {
    try {
      for (const file of A.requiredFiles(reciter, surah, from, to)) await fetchClip(file, surah, signal);
    } catch {}
  }
}
/* Build 28 (owner, 19 Nov 2026; cold review of build 27): the talqin of both parts, in the teaching voice of al-Husary, saved on the device once, so the
   first step of a lesson never waits for a connection. Files already saved are skipped; a stop keeps what is saved; it can be resumed later. */
const TALQIN_ALL_RECITER = 'husary-muallim';
function talqinAllFiles() {
  const seen = new Set(),
    files = [];
  for (const s of surahs)
    for (const f of A.requiredFiles(TALQIN_ALL_RECITER, s.id, 1, s.count)) {
      const k = A.key(Number.isInteger(f.surah) ? f.surah : s.id, f.ayah, f.reciter);
      if (seen.has(k)) continue;
      seen.add(k);
      files.push({ ...f, surah: Number.isInteger(f.surah) ? f.surah : s.id });
    }
  return files;
}
async function talqinAllCount() {
  const have = new Set((await clipAll()).map(r => r.id)),
    files = talqinAllFiles();
  return { saved: files.filter(f => have.has(A.key(f.surah, f.ayah, f.reciter))).length, total: files.length };
}
function talqinAllMarkup() {
  return `<section class="card talqin-all" id="talqinAll"><h2>صوت التلقين على الجهاز</h2><p>صوت الشيخ الحصري المعلّم للجزأين كاملين، يُنزَّل مرة واحدة، فلا يحتاج الدرس إلى الإنترنت بعدها. نحو ١٠٠ ميغابايت؛ الأفضل على شبكة Wi‑Fi.</p><p class="muted" id="talqinAllStatus" role="status">…</p><progress id="talqinAllBar" max="1" value="0"></progress><div class="actions"><button type="button" class="btn" id="talqinAllGo">↓ نزّل صوت التلقين كله</button><button type="button" class="btn outline" id="talqinAllStop" hidden>إيقاف</button></div></section>`;
}
async function showTalqinAll() {
  if (!$('#talqinAll')) return;
  const c = await talqinAllCount();
  if (!$('#talqinAllStatus')) return;
  $('#talqinAllStatus').textContent =
    c.saved >= c.total ? `✓ صوت التلقين كله محفوظ على الجهاز (${fmt(c.total)} ملف).` : `محفوظ ${fmt(c.saved)} من ${fmt(c.total)} ملف.`;
  $('#talqinAllBar').max = c.total;
  $('#talqinAllBar').value = c.saved;
  try {
    if (c.saved >= c.total) localStorage.setItem('rafiq-talqin-all', 'complete');
    else localStorage.removeItem('rafiq-talqin-all');
  } catch {}
  if (!audioDownloading) $('#talqinAllGo').hidden = c.saved >= c.total;
}
async function downloadAllTalqin() {
  if (audioDownloading) return toast('يوجد تنزيل جارٍ؛ انتظر اكتماله.');
  if (!navigator.onLine) return toast('لا اتصال الآن. اتصل بالإنترنت ثم أعد المحاولة.');
  const files = talqinAllFiles(),
    have = new Set((await clipAll()).map(r => r.id));
  let done = files.filter(f => have.has(A.key(f.surah, f.ayah, f.reciter))).length;
  audioDownloading = true;
  audioAbort = new AbortController();
  const signal = audioAbort.signal,
    show = () => {
      if ($('#talqinAllStatus'))
        $('#talqinAllStatus').textContent = `يُنزَّل: ${fmt(done)} من ${fmt(files.length)} ملف. ما اكتمل محفوظ على الجهاز.`;
      if ($('#talqinAllBar')) $('#talqinAllBar').value = done;
    };
  if ($('#talqinAllGo')) $('#talqinAllGo').hidden = true;
  if ($('#talqinAllStop')) $('#talqinAllStop').hidden = false;
  try {
    for (const f of files) {
      if (have.has(A.key(f.surah, f.ayah, f.reciter))) continue;
      await fetchClip(f, f.surah, signal);
      done++;
      show();
    }
    toast('اكتمل التنزيل. صوت التلقين كله على الجهاز الآن.');
  } catch (e) {
    toast(
      signal.aborted
        ? 'توقف التنزيل؛ ما اكتمل باقٍ على الجهاز، ويكمل من حيث توقف.'
        : e.name === 'AbortError'
          ? 'انتهت مهلة التنزيل؛ أعد المحاولة لاستكمال الناقص.'
          : e.message
    );
  } finally {
    audioDownloading = false;
    audioAbort = null;
    if ($('#talqinAllStop')) $('#talqinAllStop').hidden = true;
    showTalqinAll().catch(() => {});
  }
}
function bindTalqinAll() {
  if (!$('#talqinAll')) return;
  $('#talqinAllGo').onclick = () => void downloadAllTalqin();
  $('#talqinAllStop').onclick = () => audioAbort?.abort();
  showTalqinAll().catch(() => {});
}
// Whole surah, both talqin reciters: what a child needs for a week of talqin without a connection.
async function downloadSurahTalqin() {
  if (audioDownloading) return toast('يوجد تنزيل جارٍ؛ انتظر اكتماله.');
  const surah = readerSurah,
    s = surahs.find(x => x.id === surah),
    files = [];
  for (const r of A.TALQIN) for (const f of A.requiredFiles(r, surah, 1, s.count)) files.push(f);
  audioDownloading = true;
  audioAbort = new AbortController();
  const signal = audioAbort.signal;
  $('#cancelAudioDownload')?.removeAttribute('hidden');
  let done = 0;
  try {
    for (const file of files) {
      await fetchClip(file, surah, signal);
      done++;
      audioStatus(`سورة ${s.name} بالشيخين: ${fmt(done)} من ${countAr(files.length, 'file')}. ما اكتمل محفوظ على الجهاز.`);
      if (done % 10 === 0) await refreshAudioStats();
    }
    await refreshAudioStats();
    audioStatus(`اكتملت سورة ${s.name} بصوت الحصري المعلّم وأيمن سويد. التلقين يعمل الآن دون اتصال.`);
    toast('حُفظت السورة كاملة بالشيخين.');
  } catch (e) {
    if (signal.aborted) toast('توقف التنزيل؛ الآيات المكتملة باقية على الجهاز.');
    else toast(e.name === 'AbortError' ? 'انتهت مهلة التنزيل؛ أعد المحاولة لاستكمال الناقص.' : e.message);
  } finally {
    audioDownloading = false;
    audioAbort = null;
    $('#cancelAudioDownload')?.setAttribute('hidden', '');
  }
}
async function downloadRange() {
  if (audioDownloading) return toast('يوجد تنزيل جارٍ؛ انتظر اكتماله.');
  const selection = selectedReciter,
    surah = readerSurah,
    files = A.requiredFiles(selection, surah, readerFrom, readerTo);
  audioDownloading = true;
  audioAbort = new AbortController();
  const signal = audioAbort.signal;
  $('#cancelAudioDownload')?.removeAttribute('hidden');
  let done = 0;
  try {
    for (const file of files) {
      await fetchClip(file, surah, signal);
      done++;
      audioStatus(
        `تنزيل سورة ${surahs.find(s => s.id === surah).name}: ${fmt(done)} من ${countAr(files.length, 'file')} بصوت ${A.family(selection).name}. ما اكتمل محفوظ على الجهاز.`
      );
      await refreshAudioStats();
    }
    audioStatus('اكتمل التنزيل بصوت ' + A.family(selection).name + '. أصبح الصوت متاحًا دون اتصال.');
    toast('حُفظ صوت المقطع على هذا الجهاز.');
  } catch (e) {
    if (signal.aborted) toast('توقف التنزيل؛ الآيات المكتملة باقية على الجهاز.');
    else toast(e.name === 'AbortError' ? 'انتهت مهلة التنزيل؛ أعد المحاولة لاستكمال الآيات الناقصة.' : e.message);
  } finally {
    audioDownloading = false;
    audioAbort = null;
    $('#cancelAudioDownload')?.setAttribute('hidden', '');
  }
}
async function blobDataUrl(blob) {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(Error('تعذر قراءة الصوت'));
    r.readAsDataURL(blob);
  });
}
async function exportAudioRange() {
  const accessTicket = requireAdult();
  const reciter = selectedReciter,
    s = readerSurah,
    from = readerFrom,
    to = readerTo,
    rows = (await clipAll()).filter(r => A.matches(r, s, from, to, reciter));
  if (!rows.length) return toast('لا توجد آيات منزّلة في المقطع المحدد.');
  const required = A.requiredFiles(reciter, s, from, to);
  if (required.some(f => f.reciter !== reciter) && rows.length < required.length)
    return toast('نزّل جميع ملفات هذا المقطع، بما فيها آية أيمن البديلة، قبل تجهيز حزمة نقله.');
  const clips = [];
  for (const row of rows)
    clips.push({ reciter: row.reciter || reciter, surah: row.surah, ayah: row.ayah, audio: await blobDataUrl(row.blob) });
  const pack = {
    format: 'rafiq-audio',
    version: clips.some(c => c.reciter !== reciter) ? 2 : 1,
    reciter,
    source: A.reciter(reciter).site,
    clips
  };
  const blob = new Blob([JSON.stringify(pack)], { type: 'application/octet-stream' });
  if (blob.size > LIMIT) throw Error('حزمة الصوت كبيرة؛ اختر مقطعًا أقصر.');
  checkAdultTicket(accessTicket);
  offerDownload(blob, `rafiq-audio-${reciter}-${s}-${Date.now()}.rqaudio`, '#audioDownloadReady');
}
/* Review of build 5 (م16), build 7: the recitations come from three outside servers. «حزم كل التلاوات المنزّلة» writes everything downloaded on this
   device as a series of ordinary .rqaudio packs (one reciter each, at most 100 files and 80 MB), to keep outside the device and import on another one
   — or on this one after a server changes or closes. The import takes several packs at once. */
const ALL_PACK_BYTES = 80 * 1024 * 1024,
  ALL_PACK_CLIPS = 100;
let allAudioPacks = null;
async function exportAllAudio() {
  const accessTicket = requireAdult(),
    rows = (await clipAll()).filter(r => r.blob && r.reciter && A.reciter(r.reciter)),
    groups = [];
  if (!rows.length) return toast('لا توجد تلاوات منزّلة على هذا الجهاز.');
  rows.sort((a, b) => a.reciter.localeCompare(b.reciter) || a.surah - b.surah || a.ayah - b.ayah);
  for (const r of rows) {
    let g = groups.at(-1);
    const add = Math.ceil((r.blob.size * 4) / 3) + 200;
    if (!g || g.reciter !== r.reciter || g.rows.length >= ALL_PACK_CLIPS || g.bytes + add > ALL_PACK_BYTES) {
      g = { reciter: r.reciter, rows: [], bytes: 0 };
      groups.push(g);
    }
    g.rows.push(r);
    g.bytes += add;
  }
  checkAdultTicket(accessTicket);
  allAudioPacks = { groups, index: 0, stamp: Date.now() };
  await offerAllAudioPack();
}
async function offerAllAudioPack() {
  const st = allAudioPacks;
  if (!st) return;
  const g = st.groups[st.index],
    clips = [];
  for (const r of g.rows) clips.push({ reciter: r.reciter, surah: r.surah, ayah: r.ayah, audio: await blobDataUrl(r.blob) });
  const blob = new Blob(
    [JSON.stringify({ format: 'rafiq-audio', version: 1, reciter: g.reciter, source: A.reciter(g.reciter).site, clips })],
    {
      type: 'application/octet-stream'
    }
  );
  offerDownload(blob, `rafiq-audio-${g.reciter}-all-${st.stamp}-${st.index + 1}.rqaudio`, '#audioDownloadReady');
  const box = $('#allAudioStatus');
  if (box)
    box.innerHTML = `الحزمة ${fmt(st.index + 1)} من ${fmt(st.groups.length)} · ${esc(A.reciter(g.reciter).name)} · ${countAr(g.rows.length, 'file')}. احفظها، ثم ${st.index + 1 < st.groups.length ? '<button type="button" class="btn outline" id="nextAllAudio">الحزمة التالية ←</button>' : 'اكتملت الحزم.'}`;
  $('#nextAllAudio')?.addEventListener('click', () => {
    st.index++;
    offerAllAudioPack().catch(e => toast(e.message));
  });
}
async function previewAudioImport(file) {
  return previewAudioImports(file ? [file] : []);
}
async function previewAudioImports(files) {
  const accessTicket = requireAdult();
  if (!files.length) return;
  const records = [],
    names = new Set();
  let clipCount = 0,
    v2 = false;
  for (const file of files) {
    if (file.size > LIMIT) throw Error('حزمة الصوت تتجاوز ٩٦ ميغابايت.');
    const pack = A.validatePack(JSON.parse(await file.text()), surahs);
    names.add(A.reciter(pack.reciter).name);
    clipCount += pack.clips.length;
    if (pack.version === 2) v2 = true;
    for (const clip of pack.clips) {
      const reciter = pack.version === 2 ? clip.reciter : pack.reciter,
        bin = atob(clip.audio.split(',')[1]),
        bytes = (() => {
          const out = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
          return out;
        })(),
        id = A.key(clip.surah, clip.ayah, reciter),
        old = await clipGet(id);
      if (old) {
        const existing = new Uint8Array(await old.blob.arrayBuffer());
        if (existing.length !== bytes.length || existing.some((v, i) => v !== bytes[i]))
          throw Error('تعارض في ملف آية محفوظ؛ لم تُستورد الحزمة.');
      } else
        records.push({
          id,
          reciter,
          surah: clip.surah,
          ayah: clip.ayah,
          blob: new Blob([bytes], { type: A.reciter(reciter).mime || 'audio/mpeg' }),
          source: 'حزمة مستوردة؛ المرسل مسؤول عن محتواها',
          acquisition: 'imported',
          savedAt: new Date().toISOString()
        });
    }
  }
  for (const r of records.splice(0)) if (!records.some(x => x.id === r.id)) records.push(r); /* the same ayah in two packs is saved once */
  checkAdultTicket(accessTicket);
  const box = $('#audioImportSummary');
  if (!box) return;
  box.innerHTML = `<div class="note">${files.length === 2 ? 'حزمتان · ' : files.length > 2 ? fmt(files.length) + (files.length <= 10 ? ' حزم · ' : ' حزمة · ') : ''}${[...names].map(esc).join('، ')} · ${countAr(clipCount, 'file')} صوتية · ${fmt(records.length)} جديد. ${v2 ? 'تضم ملف أيمن العادي للآية المستثناة؛ تتطلب الإصدار ٠٫٢٠ أو أحدث. ' : ''}تحقّق من المرسل قبل الحفظ.</div><button class="btn" id="confirmAudioImport">تأكيد حفظ الصوت</button><button class="btn outline" id="cancelAudioImport">إلغاء</button>`;
  $('#confirmAudioImport').onclick = async () => {
    checkAdultTicket(accessTicket);
    await clipSave(records);
    box.innerHTML = '';
    await refreshAudioStats();
    toast('حُفظت الآيات الصوتية المستوردة.');
  };
  $('#cancelAudioImport').onclick = () => (box.innerHTML = '');
}
function bindAudio() {
  /* build 23: a page drawn again while the child's turn waits keeps the «انتهيت، نكمل» button; a page without the lesson ends the wait */
  if (talqinWaiting) {
    const entry = audioQueue[talqinWaiting.index];
    if (!$('#talqinPhase') || !entry) stopRecitation();
    else if (!$('#talqinDone')) {
      talqinStatus(entry);
      talqinWaitFor(talqinWaiting.token, entry);
    }
  }
  if (!$('#ayahPlayer')) return;
  bindWordFollow();
  refreshReciterControls();
  if ($('#audioReciter'))
    $('#audioReciter').onchange = () => {
      const value = $('#audioReciter').value;
      rememberReciter($('#audioEdition') ? A.selectFamily(value, selectedReciter) : value);
    };
  if ($('#audioEdition')) $('#audioEdition').onchange = () => rememberReciter($('#audioEdition').value);
  if ($('#playRange'))
    $('#playRange').onclick = () =>
      playRange().catch(e => {
        talqinFailed(e.message);
        toast(e.message);
      });
  if ($('#startTalqin'))
    $('#startTalqin').onclick = () =>
      playTalqin(talqinReciter()).catch(e => {
        talqinFailed(e.message);
        toast(e.message);
      });
  if ($('#resumeTalqin'))
    $('#resumeTalqin').onclick = () =>
      playTalqin(talqinReciter(), true).catch(e => {
        talqinFailed(e.message);
        toast(e.message);
      });
  if ($('#talqinSlow'))
    $('#talqinSlow').onclick = () => {
      const on = !talqinSlow();
      setTalqinSlow(on);
      $('#talqinSlow').setAttribute('aria-pressed', String(on));
      $('#talqinSlow').classList.toggle('child-primary', on);
      $('#talqinSlow').classList.toggle('outline', !on);
      toast(on ? 'سنعطيك وقتًا أطول لتردّد.' : 'عدنا إلى الوقت المعتاد.');
    };
  document.querySelectorAll('[data-talqin-reciter]').forEach(
    b =>
      (b.onclick = () => {
        stopRecitation();
        try {
          localStorage.setItem('rafiq-talqin-reciter', b.dataset.talqinReciter);
        } catch {}
        document.querySelectorAll('[data-talqin-reciter]').forEach(x => {
          x.classList.toggle('child-primary', x === b);
          x.classList.toggle('outline', x !== b);
          x.setAttribute('aria-pressed', String(x === b));
        });
      })
  );
  if ($('#stopAudio')) $('#stopAudio').onclick = () => stopAllMedia(true);
  if ($('#compareSheikh'))
    $('#compareSheikh').onclick = async () => {
      try {
        const src = await selfAudioForCompare();
        if (!src) return toast('لا يوجد تسجيل لمقارنته بعد.');
        if (typeof prepareChildReader === 'function' && isChildView()) prepareChildReader();
        await playCompare(talqinReciter(), src);
      } catch (e) {
        talqinFailed(e.message);
        toast(e.message);
      }
    };
  if ($('#downloadAudio')) $('#downloadAudio').onclick = downloadRange;
  if ($('#downloadSurahTalqin')) $('#downloadSurahTalqin').onclick = downloadSurahTalqin;
  if ($('#cancelAudioDownload')) $('#cancelAudioDownload').onclick = () => audioAbort?.abort();
  $('#exportAudio')?.addEventListener('click', exportAudioRange);
  $('#importAudio')?.addEventListener('click', () => $('#audioPackInput').click());
  $('#audioPackInput')?.addEventListener('change', e => {
    const list = [...e.target.files];
    e.target.value = '';
    withAdultFiles(list, 'audio', files => previewAudioImports(files)).catch(e => toast(e.message));
  });
  $('#exportAllAudio')?.addEventListener('click', () => exportAllAudio().catch(e => toast(e.message)));
  refreshAudioStats().catch(e => toast(e.message));
}
/* build 23: leaving the page ends a child's turn that is waiting for «انتهيت، نكمل»; nothing plays afterwards */
if (typeof window !== 'undefined')
  window.addEventListener('hashchange', () => {
    if (talqinWaiting) stopRecitation();
  });
