/* أصوات البيت: instruction phrases and surah stories recorded by a parent, the sheikh or the teacher, stored in the account's private store (voice:<slot>) and played in the child's screens. No synthetic speech. */
const VOICE_PREFIX = 'voice:',
  VOICE_FORMAT = 'rafiq-voice-prompt',
  VOICE_LIMIT = 2 * 1024 * 1024;
const VOICE_SLOTS = Object.freeze([
  { slot: 'home', group: 'التعليمات', text: 'السلام عليكم. اليوم نسمع ونردّد ثم نسمع صوتنا.' },
  { slot: 'step-listen', group: 'التعليمات', text: 'اسمع الشيخ، ثم ردّد بعده آية آية.' },
  { slot: 'turn-repeat', group: 'التعليمات', text: 'دورك: ردّد الآية.' },
  { slot: 'turn-alone', group: 'التعليمات', text: 'اقرأ الآية وحدك.' },
  { slot: 'step-practice', group: 'التعليمات', text: 'اقرأ على مهلك، وكرّر ما تحتاج إليه.' },
  { slot: 'step-record', group: 'التعليمات', text: 'الآن سجّل بصوتك ما حفظت.' },
  { slot: 'step-approve', group: 'التعليمات', text: 'اسمع نفسك. إن أعجبك، اعتمد محاولتك.' },
  { slot: 'compare', group: 'التعليمات', text: 'اسمع الشيخ، ثم اسمع صوتك. هل سمعت الفرق؟' },
  { slot: 'saved', group: 'التعليمات', text: 'أحسنت! اطلب من أهلك أن يسمعوك.' },
  { slot: 'review', group: 'التعليمات', text: 'اليوم نراجع ما حفظناه قبل. حاول من ذاكرتك أولًا.' },
  { slot: 'complete', group: 'التعليمات', text: 'أتممت تكليفك! راجعه حتى يصل تكليف جديد.' },
  { slot: 'activity', group: 'التعليمات', text: 'استراحة مفيدة: خذ وقتك، لا مؤقت ولا نقاط.' }
]);
let voiceLibrary = new Map(),
  voiceRecorder = null,
  voiceRecordingSlot = null,
  voicePlayer = null;
function voiceSlotsAll() {
  return [
    ...VOICE_SLOTS,
    ...surahs.map(s => ({
      slot: 'story-' + s.id,
      group: 'حكايات السور',
      text: 'حكاية سورة ' + s.name + ': عمّ تتكلم، وثلاث كلمات ومعانيها، وعمل واحد في الحياة.'
    }))
  ];
}
function voiceValid(v) {
  return (
    v &&
    v.format === VOICE_FORMAT &&
    v.version === 1 &&
    typeof v.slot === 'string' &&
    /^data:audio\/[a-z0-9.+-]+(;[a-z0-9-]+=[A-Za-z0-9.,+-]+)*;base64,[A-Za-z0-9+/]+={0,2}$/.test(v.audio || '') &&
    v.audio.length <= Math.ceil((VOICE_LIMIT * 4) / 3) + 100
  );
}
// Startup reads only the voice keys; the audio of a phrase is read when it is first played (review 0.37 perf: ~60 recordings decrypted at every start). A damaged row only silences its own phrase.
let voiceKeys = new Set();
async function loadVoices() {
  try {
    window.RQNative?.speechState?.(); /* starts the device voice early, so it is ready at the first instruction */
    window.speechSynthesis?.getVoices?.();
  } catch {}
  voiceLibrary = new Map();
  voiceKeys = new Set();
  if (!db) return;
  const keys = await new Promise((ok, no) => {
    const tx = db.transaction('data'),
      r = tx.objectStore('data').getAllKeys();
    let out = [];
    r.onsuccess = () => {
      out = r.result.filter(k => typeof k === 'string' && k.startsWith(VOICE_PREFIX));
    };
    tx.oncomplete = () => ok(out);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
  for (const k of keys) voiceKeys.add(k.slice(VOICE_PREFIX.length));
}
async function voiceRow(slot) {
  if (voiceLibrary.has(slot)) return voiceLibrary.get(slot);
  if (!voiceKeys.has(slot) || !db) return null;
  const v = await new Promise(ok => {
    let value = null;
    try {
      const tx = db.transaction('data'),
        r = tx.objectStore('data').get(VOICE_PREFIX + slot);
      r.onsuccess = () => {
        value = r.result;
      };
      tx.oncomplete = () => ok(value);
      tx.onerror = tx.onabort = () => ok(null);
    } catch {
      ok(null);
    }
  });
  if (!voiceValid(v) || v.slot !== slot) {
    voiceKeys.delete(slot);
    return null;
  }
  if (voiceLibrary.size >= 8) voiceLibrary.delete(voiceLibrary.keys().next().value);
  voiceLibrary.set(slot, v);
  return v;
}
function hasVoice(slot) {
  return voiceKeys.has(slot);
}
/* Build 28 (owner, 19 Nov 2026): a child who does not read yet hears every instruction. A phrase a parent, the teacher or the sheikh recorded comes
   first; until it is recorded, the device's own Arabic voice says it (Android's text-to-speech through the shell, or the browser's). The adults can
   turn the device voice off in «أصوات البيت». Nothing leaves the device; when no Arabic voice is installed the phrase stays silent, as before. */
function machineSpeechOn() {
  try {
    return localStorage.getItem('rafiq-device-voice') !== 'off';
  } catch {
    return true;
  }
}
function machineArabicVoice() {
  try {
    return (window.speechSynthesis?.getVoices?.() || []).find(v => /^ar\b|^ar[-_]/i.test(v.lang)) || null;
  } catch {
    return null;
  }
}
function machineSpeechReady() {
  if (typeof window === 'undefined' || !machineSpeechOn()) return false;
  if (window.RQNative?.speechVersion) return window.RQNative.speechState() === 1;
  return !!machineArabicVoice();
}
function voiceText(slot) {
  return voiceSlotsAll().find(s => s.slot === slot)?.text || '';
}
function canSpeak(slot) {
  return hasVoice(slot) || (VOICE_SLOTS.some(s => s.slot === slot) && machineSpeechReady());
}
function machineSpeak(text, done) {
  if (!text || !machineSpeechReady()) return false;
  if (window.RQNative?.speechVersion) {
    window.RQNative.speak(text);
    if (done) setTimeout(done, Math.min(8000, 900 + text.length * 90));
    return true;
  }
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ar';
    u.voice = machineArabicVoice();
    u.rate = 0.85;
    if (done) u.onend = u.onerror = () => done();
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}
function machineSilence() {
  try {
    if (window.RQNative?.speechVersion) window.RQNative.stopSpeaking();
    else window.speechSynthesis?.cancel();
  } catch {}
}
function voiceButton(slot, label = '🔊') {
  return canSpeak(slot)
    ? `<button type="button" class="btn voice-play" data-voice="${slot}" aria-label="اسمع التعليمات">${label}</button>`
    : '';
}
// Home voices use their own player and never stop the recitation player: a cue must not end a talqin session.
function voiceElement() {
  if (!voicePlayer) {
    voicePlayer = document.createElement('audio');
    voicePlayer.hidden = true;
    if (voicePlayer.dataset) voicePlayer.dataset.homeVoice = '1';
    document.body.appendChild(voicePlayer);
  }
  return voicePlayer;
}
async function playVoice(slot) {
  const v = await voiceRow(slot);
  if (!v) return machineSpeak(voiceText(slot));
  const p = voiceElement();
  p.pause();
  p.src = v.audio;
  try {
    await p.play();
    return true;
  } catch {
    return false;
  }
}
// Plays a cue and resolves when it ends (or fails, or after a safety timeout), so the caller can start the child's silent turn afterwards.
async function playVoiceAndWait(slot, maxMs = 8000) {
  const v = await voiceRow(slot);
  return new Promise(resolve => {
    if (!v) return machineSpeak(voiceText(slot), () => resolve(true)) || resolve(false);
    const p = voiceElement();
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      clearTimeout(t);
      p.onended = p.onerror = null;
      resolve(ok);
    };
    const t = setTimeout(() => finish(true), maxMs);
    p.onended = () => finish(true);
    p.onerror = () => finish(false);
    p.pause();
    p.src = v.audio;
    p.play().catch(() => finish(false));
  });
}
function stopVoice() {
  machineSilence();
  if (voicePlayer) {
    voicePlayer.pause();
    voicePlayer.removeAttribute('src');
    voicePlayer.load();
  }
}
// Auto-play a screen's phrase after a child's tap (a user gesture already happened); silent when none is recorded or the browser refuses.
function voiceCue(slot) {
  if (!isChildView() || !canSpeak(slot)) return;
  setTimeout(() => {
    playVoice(slot).catch(() => {});
  }, 300);
}
async function saveVoice(slot, audio, by) {
  const value = { format: VOICE_FORMAT, version: 1, slot, audio, by, recordedAt: new Date().toISOString() };
  if (!voiceValid(value)) throw Error('التسجيل غير صالح أو أكبر من ميغابايتين.');
  await new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite');
    tx.objectStore('data').put(value, VOICE_PREFIX + slot);
    tx.oncomplete = ok;
    tx.onerror = tx.onabort = () => no(tx.error || Error('تعذر حفظ التسجيل.'));
  });
  voiceLibrary.set(slot, value);
  voiceKeys.add(slot);
}
async function deleteVoice(slot) {
  await new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite');
    tx.objectStore('data').delete(VOICE_PREFIX + slot);
    tx.oncomplete = ok;
    tx.onerror = tx.onabort = () => no(tx.error);
  });
  voiceLibrary.delete(slot);
  voiceKeys.delete(slot);
}
function voiceManager() {
  if (voiceRecorder) return voiceRecorder;
  const native = typeof nativeAudioCapture === 'function' ? nativeAudioCapture() : null;
  voiceRecorder = RQRecorder.create({
    maxBytes: VOICE_LIMIT,
    getUserMedia: c => (native ? native.getUserMedia() : navigator.mediaDevices.getUserMedia(c)),
    makeRecorder: s => (native ? native.makeRecorder(s) : new MediaRecorder(s, { audioBitsPerSecond: 64000 })),
    cancelPending: () => (native ? native.cancelPending() : window.RQNative?.cancelMicrophoneRequest?.()),
    pausePlayback: () => {
      stopRecitation();
      stopVoice();
    },
    onState: phase => {
      if (typeof keepAwake === 'function') keepAwake('voice-recording', phase !== 'idle');
      const b = document.querySelector(`[data-voice-record="${voiceRecordingSlot}"]`);
      if (b) b.textContent = phase === 'recording' ? '■ إيقاف وحفظ' : phase === 'requesting' ? '…' : '● تسجيل';
      if (phase === 'idle') voiceRecordingSlot = null;
    },
    onDraft: async blob => {
      const slot = voiceRecordingSlot;
      const audio = await readAudio(new Blob([blob], { type: blob.type || 'audio/webm' }));
      await saveVoice(slot, audio, runtimeAccount?.role || 'family');
      render();
      toast('حُفظ الصوت.');
    },
    onError: e => toast(voiceErrorText(e))
  });
  return voiceRecorder;
}
// Engine errors arrive in English («Could not start audio source»); the family sees what to do instead.
function voiceErrorText(e) {
  const n = e?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError')
    return 'لم يُسمح بالميكروفون. اسمح لرفيق القرآن بالميكروفون من إعدادات الهاتف، ثم أعد المحاولة.';
  if (n === 'NotReadableError' || n === 'AbortError' || /audio source/i.test(e?.message || ''))
    return 'تعذر تشغيل الميكروفون؛ قد يكون تطبيق آخر يستعمله. أغلقه وأعد المحاولة، أو اختر ملفًا صوتيًا مسجّلًا.';
  if (n === 'NotFoundError') return 'لا يوجد ميكروفون متاح. اختر ملفًا صوتيًا مسجّلًا بدلًا منه.';
  if (n === 'QuotaExceededError') return 'التسجيل أطول من المسموح (ميغابايتان). سجّل جملة أقصر.';
  return e?.message || 'تعذر التسجيل.';
}
/* Review 1.0 (10 Nov 2026): a child who cannot read yet needs to hear what each screen asks. The twelve instruction phrases are the part that matters
   (the surah stories are optional), so they come first, one at a time: read, record, stop, and the next one appears. A human voice, as before: no
   generated speech. The adults' home reminds until the twelve are recorded. */
function voiceBasicsDone() {
  return VOICE_SLOTS.filter(s => hasVoice(s.slot)).length;
}
function voiceWizardMarkup() {
  const done = voiceBasicsDone(),
    next = VOICE_SLOTS.find(s => !hasVoice(s.slot));
  return `<section class="card voice-wizard" id="voiceWizard"><h2>الأساسية أولًا: ${fmt(VOICE_SLOTS.length)} جملة قصيرة</h2><p>نحو دقيقتين. بعدها يسمع الطفل الذي لا يقرأ ما تطلبه كل شاشة، بصوتك.</p><p class="muted">سُجّل ${fmt(done)} من ${fmt(VOICE_SLOTS.length)}</p>${next ? `<p class="voice-wizard-text">«${esc(next.text)}»</p><div class="actions"><button type="button" class="btn" data-voice-record="${next.slot}">● تسجيل</button></div><p class="muted">اضغط «تسجيل»، اقرأ الجملة، ثم اضغط «إيقاف وحفظ»؛ تظهر الجملة التالية.</p>` : '<p class="note">✓ اكتملت التعليمات الأساسية. تستطيع إعادة أي جملة من القائمة.</p>'}</section>`;
}
function voiceReminderMarkup() {
  if (typeof needsSetup === 'function' && needsSetup()) return '';
  const done = voiceBasicsDone();
  if (done < VOICE_SLOTS.length && machineSpeechReady())
    return `<div class="note" id="voiceReminder">صوت الجهاز يقرأ للطفل تعليمات الشاشات الآن. صوتك أقرب إليه: سجّل ${fmt(VOICE_SLOTS.length)} جملة قصيرة، نحو دقيقتين${done ? ` (سُجّل ${fmt(done)})` : ''}. <a class="btn outline" href="#voices">أسجّلها بصوتي ←</a></div>`;
  return done >= VOICE_SLOTS.length
    ? ''
    : `<div class="note" id="voiceReminder">الطفل الذي لا يقرأ بعد لا يسمع تعليمات الشاشات حتى تسجّلها بصوتك: ${fmt(VOICE_SLOTS.length)} جملة قصيرة، نحو دقيقتين${done ? ` (سُجّل ${fmt(done)})` : ''}. <a class="btn outline" href="#voices">أسجّلها الآن ←</a></div>`;
}
function voicesPage() {
  requireAdult();
  const all = voiceSlotsAll(),
    groups = [...new Set(all.map(s => s.group))];
  return `${heading('أصوات البيت', 'تعليمات مسموعة وحكايات السور بصوت ولي الأمر أو الشيخ أو المعلم')}<section class="card"><p>سجّل كل جملة بصوتك مرة واحدة؛ يسمعها الطفل بزر 🔊 في شاشته بدل قراءة النص. حكاية السورة تُسمع أول يوم في السورة ويوم إتمامها. ما لم تسجّله من التعليمات يقوله صوت الجهاز العربي، إن كان فيه صوت عربي، حتى تسجّله. حد كل تسجيل ميغابايتان. تدخل هذه الأصوات في النسخة الاحتياطية الكاملة وتُستعاد معها، ولا تُرسل في ملفات التكليف أو التسليم.</p><label class="field device-voice"><input type="checkbox" id="deviceVoice" ${machineSpeechOn() ? 'checked' : ''}> صوت الجهاز يقرأ للطفل التعليمات التي لم تُسجَّل بعد <span class="muted">(${typeof window !== 'undefined' && (window.RQNative?.speechVersion || machineArabicVoice()) ? (machineSpeechReady() ? 'الصوت العربي جاهز' : 'لم يُعثر على صوت عربي في الجهاز بعد') : 'غير متاح في هذا المتصفح'})</span></label><button type="button" class="btn outline" id="deviceVoiceTry">🔊 جرّب صوت الجهاز</button><p class="muted">التعليمات: ${fmt(voiceBasicsDone())} من ${fmt(VOICE_SLOTS.length)} · حكايات السور (اختيارية): ${fmt(voiceKeys.size - voiceBasicsDone())} من ${fmt(all.length - VOICE_SLOTS.length)}.</p></section>${voiceWizardMarkup()}${groups
    .map(
      g =>
        `<section class="card"><h2>${esc(g)}</h2>${all
          .filter(s => s.group === g)
          .map(
            s =>
              `<article class="voice-row"><p>${esc(s.text)}</p><div class="actions"><button type="button" class="btn ${hasVoice(s.slot) ? 'outline' : ''}" data-voice-record="${s.slot}">● تسجيل</button><button type="button" class="btn outline" data-voice-file="${s.slot}">📁 ملف</button>${hasVoice(s.slot) ? `<button type="button" class="btn outline" data-voice="${s.slot}">▶ استماع</button><button type="button" class="btn outline" data-voice-delete="${s.slot}">حذف</button>` : ''}</div></article>`
          )
          .join('')}</section>`
    )
    .join('')}`;
}
function bindVoices() {
  const dv = document.querySelector('#deviceVoice');
  if (dv)
    dv.onchange = () => {
      try {
        localStorage.setItem('rafiq-device-voice', dv.checked ? 'on' : 'off');
      } catch {}
      render();
    };
  const tryBtn = document.querySelector('#deviceVoiceTry');
  if (tryBtn)
    tryBtn.onclick = () =>
      machineSpeak(VOICE_SLOTS[0].text) ||
      toast('لا يوجد صوت عربي جاهز في هذا الجهاز. ثبّت صوتًا عربيًا من إعدادات «تحويل النص إلى كلام».');
  document.querySelectorAll('[data-voice-file]').forEach(
    b =>
      (b.onclick = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'audio/*';
        input.onchange = async () => {
          const f = input.files?.[0];
          if (!f) return;
          try {
            if (!/^audio\//.test(f.type || '')) throw Error('اختر ملفًا صوتيًا (حتى ميغابايتين).');
            if (f.size > VOICE_LIMIT) throw Error('الملف أكبر من ميغابايتين.');
            const audio = await readAudio(f);
            await saveVoice(b.dataset.voiceFile, audio, runtimeAccount?.role || 'family');
            render();
            toast('حُفظ الصوت من الملف.');
          } catch (e) {
            toast(e.message || 'تعذر حفظ الملف.');
          }
        };
        input.click();
      })
  );
  document.querySelectorAll('[data-voice]').forEach(b => (b.onclick = () => playVoice(b.dataset.voice).catch(e => toast(e.message))));
  document.querySelectorAll('[data-voice-record]').forEach(
    b =>
      (b.onclick = async () => {
        const m = voiceManager();
        if (voiceRecordingSlot === b.dataset.voiceRecord) {
          await m.stop(true);
          return;
        }
        if (voiceRecordingSlot) await m.stop(false);
        voiceRecordingSlot = b.dataset.voiceRecord;
        await m.start({ slot: voiceRecordingSlot });
      })
  );
  document.querySelectorAll('[data-voice-delete]').forEach(
    b =>
      (b.onclick = async () => {
        if (b.dataset.armed !== '1') {
          b.dataset.armed = '1';
          b.textContent = 'اضغط مرة أخرى للحذف';
          setTimeout(() => {
            if (b.isConnected) {
              b.dataset.armed = '';
              b.textContent = 'حذف';
            }
          }, 4000);
          return;
        }
        await deleteVoice(b.dataset.voiceDelete);
        render();
        toast('حُذف الصوت.');
      })
  );
}
function storySlot(surahName) {
  const s = surahs.find(x => x.name === surahName);
  return s ? 'story-' + s.id : 'story-none';
}
