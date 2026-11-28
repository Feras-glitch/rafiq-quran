'use strict';
let recordingManager = null,
  recordTimer = null,
  recordStartedAt = 0,
  playbackGeneration = 0,
  nativeCapture = null,
  recordingError = '';
const recordingDrafts = new Map();
function pauseOtherAudio(except = null) {
  document.querySelectorAll('audio').forEach(a => {
    if (a !== except) a.pause();
  });
}
function microphoneError(e) {
  const name = e?.name || '';
  if (name === 'NotAllowedError')
    return 'لم يُسمح بالميكروفون. من إعدادات الهاتف افتح التطبيقات ← رفيق القرآن ← الأذونات ← الميكروفون، واختر السماح أثناء الاستخدام. تأكد أيضًا من تشغيل الوصول إلى الميكروفون في الهاتف.';
  if (name === 'NotReadableError' || name === 'TrackStartError' || /audio source/i.test(e?.message || ''))
    return 'تعذر فتح الميكروفون. أغلق أي مكالمة أو تطبيق يسجل الصوت، وتأكد من تفعيل الوصول إلى الميكروفون في الهاتف، ثم أعد المحاولة.';
  if (name === 'NotFoundError') return 'لم يعثر الجهاز على ميكروفون متاح. افصل سماعة البلوتوث مؤقتًا ثم أعد المحاولة.';
  if (name === 'AbortError') return 'أُلغي طلب التسجيل. يمكنك البدء مرة أخرى.';
  return e?.message || 'تعذر التسجيل؛ المحاولة السابقة محفوظة.';
}
// One native capture for the whole app: in the Android shell the WebView's getUserMedia may fail («Could not start audio source»), so every recorder (lesson and home voices) goes through the phone's own recorder (0.40 fix).
// Keep the phone awake while recording or during talqin (reasons are counted).
const awake = new Set();
function keepAwake(reason, on) {
  if (on) awake.add(reason);
  else awake.delete(reason);
  try {
    window.RQNative?.setKeepAwake?.(awake.size > 0);
  } catch {}
}
function nativeAudioCapture() {
  if (typeof RQNativeRecorder === 'undefined' || !RQNativeRecorder.supported(window.RQNative)) return null;
  if (!nativeCapture) {
    nativeCapture = RQNativeRecorder.create(window.RQNative, { maxBytes: AUDIO_LIMIT });
    window.RQNativeAudioEvent = event => nativeCapture.onEvent(event);
  }
  return nativeCapture;
}
function getRecordingManager() {
  if (!recordingManager) {
    const native = !!nativeAudioCapture();
    recordingManager = RQRecorder.create({
      maxBytes: AUDIO_LIMIT,
      getUserMedia: c => (native ? nativeCapture.getUserMedia() : navigator.mediaDevices.getUserMedia(c)),
      makeRecorder: s => (native ? nativeCapture.makeRecorder(s) : new MediaRecorder(s, { audioBitsPerSecond: 64000 })),
      pausePlayback: () => {
        playbackGeneration++;
        stopRecitation();
        pauseOtherAudio();
      },
      cancelPending: () => (native ? nativeCapture.cancelPending() : window.RQNative?.cancelMicrophoneRequest?.()),
      onState: (phase, ctx) => {
        partialPhase(phase, ctx);
        keepAwake('lesson-recording', phase !== 'idle');
        recordContext = phase === 'idle' ? null : ctx;
        if (phase === 'recording') recordStartedAt = Date.now();
        updateRecordingUI();
      },
      onDraft: stageDraft,
      onChunk: native
        ? null
        : savePartial /* the phone's recorder keeps its own file and is stopped and kept when the app leaves the screen */,
      onError: e => {
        recordingError = microphoneError(e);
        updateRecordingUI();
        toast(recordingError);
      }
    });
  }
  return recordingManager;
}
/* Review of build 5 (م3): a recording cut off by a reload, a closed window or a crash was lost without a word. While a recording runs in the browser
   or on the desktop, what was recorded so far is written every 15 seconds beside the draft (encrypted like it, under «partial:»). When the account opens
   again and a partial is left, it becomes the child's unapproved attempt — he listens to it before approving, as with any attempt. */
const PARTIAL_EVERY = 15000,
  PARTIAL_STALE = 60000;
let partialOpen = false,
  partialAt = 0,
  partialBusy = false,
  partialRelease = null;
/* a recording running in another window of this browser holds this lock, so its partial is not taken from under it */
const PARTIAL_LOCK = 'rafiq-recording-live';
function dataWrite(fn) {
  return new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite');
    fn(tx.objectStore('data'));
    tx.oncomplete = () => ok();
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
function partialPhase(phase, ctx) {
  if (phase === 'recording') {
    partialOpen = true;
    partialAt = Date.now();
    try {
      navigator.locks?.request(PARTIAL_LOCK, { mode: 'shared' }, () => new Promise(done => (partialRelease = done)));
    } catch {}
  } else if (phase !== 'requesting') {
    partialOpen = false;
    partialRelease?.();
    partialRelease = null;
  }
  if (phase === 'idle' && ctx?.studentId) void dataWrite(store => store.delete('partial:' + ctx.studentId)).catch(() => {});
}
async function savePartial(ctx, chunks, mime) {
  if (!partialOpen || partialBusy || Date.now() - partialAt < PARTIAL_EVERY || !chunks.length || !ctx?.studentId) return;
  partialBusy = true;
  partialAt = Date.now();
  try {
    const audio = await readAudio(new Blob(chunks, { type: mime || 'audio/webm' })),
      assignment = { ...ctx.assignment };
    delete assignment.referenceAudio;
    if (!partialOpen) return; /* the recording ended while the audio was read: the draft (or nothing) is what stays */
    await dataWrite(store =>
      store.put(
        {
          format: 'rafiq-partial-recording',
          version: 1,
          audio,
          context: { ...ctx, studyDay: ctx.studyDay || localDay(), assignment },
          at: new Date().toISOString()
        },
        'partial:' + ctx.studentId
      )
    );
  } catch {
  } finally {
    partialBusy = false;
  }
}
async function loadRecordingDrafts() {
  const sid = state.activeStudentId;
  const [draft, partial] = await new Promise((ok, no) => {
    const tx = db.transaction('data'),
      store = tx.objectStore('data'),
      r = store.get('draft:' + sid),
      q = store.get('partial:' + sid);
    let value, part;
    r.onsuccess = () => {
      value = r.result;
    };
    q.onsuccess = () => {
      part = q.result;
    };
    tx.oncomplete = () => ok([value, part]);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
  if (sid !== state.activeStudentId || accountLeaving) return;
  let live = Date.now() - Date.parse(partial?.at) < PARTIAL_STALE;
  if (partial && navigator.locks?.query)
    try {
      live = (await navigator.locks.query()).held.some(l => l.name === PARTIAL_LOCK);
    } catch {}
  if (sid !== state.activeStudentId || accountLeaving) return;
  if (partial && !recordingManager?.active && !live) {
    const usable =
      partial.format === 'rafiq-partial-recording' &&
      partial.context?.studentId === sid &&
      typeof partial.audio === 'string' &&
      partial.audio.startsWith('data:audio/') &&
      (!draft || draft.format === 'rafiq-undecodable' || String(draft.createdAt) < partial.at);
    const recovered = usable ? { id: uid(), audio: partial.audio, context: partial.context, createdAt: partial.at } : null;
    try {
      await dataWrite(store => {
        if (recovered) store.put(recovered, 'draft:' + sid);
        store.delete('partial:' + sid);
      });
      if (recovered) {
        recordingDrafts.clear();
        recordingDrafts.set(sid, recovered);
        setTimeout(() => toast('وجدنا تسجيلًا انقطع قبل أن يكتمل، فحفظناه محاولةً لم تُعتمد. استمع إليه، ثم اعتمده أو أعد التسجيل.'), 0);
        return;
      }
    } catch {}
  }
  recordingDrafts.clear();
  if (draft) {
    // A damaged or foreign draft is skipped with a notice instead of locking the account (review 0.37 P0 #5).
    if (draft.format === 'rafiq-undecodable' || draft.context?.studentId !== sid) {
      if (typeof toast === 'function')
        setTimeout(() => toast('تعذر فتح مسودة التسجيل المحفوظة لهذا الطالب؛ بقيت كما هي ولم تُحذف. سجّل محاولة جديدة.'), 0);
      return;
    }
    recordingDrafts.set(sid, draft);
  }
}

// The child's own recording for «الشيخ ثم أنا»: the unapproved draft, else the saved attempt for this context.
async function selfAudioForCompare() {
  const draft = recordingDrafts.get(state.activeStudentId);
  if (draft?.audio) return draft.audio;
  const submitted =
    typeof isChildView === 'function' && isChildView()
      ? RQLearning.latestForContext(state.events, childContext())
      : events('submission').at(-1);
  if (!submitted || submitted.pruned !== undefined) return null; /* build 19: its sound was removed */
  const full = await RQStorage.resolveEvent(db, submitted);
  return typeof full.payload.audio === 'string' ? full.payload.audio : null;
}
async function stageDraft(blob, ctx) {
  const audio = await readAudio(blob),
    assignment = { ...ctx.assignment };
  delete assignment.referenceAudio;
  const draft = {
    id: uid(),
    audio,
    context: { ...ctx, studyDay: ctx.studyDay || localDay(), assignment },
    createdAt: new Date().toISOString()
  }; // N43-04 (0.44): the audio is read before this transaction; the child may have been deleted meanwhile (here or in another window). Check inside the write.
  await new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite'),
      store = tx.objectStore('data'),
      st = store.get('state');
    let gone = false;
    st.onsuccess = () => {
      if (!st.result?.students?.some(s => s.id === ctx.studentId)) {
        gone = true;
        tx.abort();
        return;
      }
      store.put(draft, 'draft:' + ctx.studentId);
    };
    tx.oncomplete = ok;
    tx.onerror = () => no(gone ? Error('حُذف ملف هذا الطفل؛ لم تُحفظ المسودة.') : tx.error);
    tx.onabort = () => no(gone ? Error('حُذف ملف هذا الطفل؛ لم تُحفظ المسودة.') : tx.error);
  });
  recordingDrafts.set(ctx.studentId, draft);
  updateDraftUI();
  if (typeof childDraftReady === 'function') childDraftReady(ctx);
  if (typeof liveDraftReady === 'function' && liveDraftReady(ctx))
    return; /* build 9: a live recital before an adult goes straight to the judgement */
  toast(`حُفظت محاولة ${ctx.studentName}. يمكنك الاستماع إليها أو إعادة التسجيل ثم اعتمادها.`);
}
function previewContext() {
  const d = recordingDrafts.get(state.activeStudentId);
  if (d) return d.context;
  if (typeof isChildView === 'function' && isChildView()) return childContext();
  const s = events('submission').at(-1);
  if (!s) return captureContext();
  const assignment = { ...s.payload };
  delete assignment.audio;
  return {
    studentId: s.studentId,
    studentName: student().name,
    assignment,
    assignmentId: s.payload.assignmentId || '',
    kind: s.payload.kind
  };
}
function draftMarkup() {
  const draft = recordingDrafts.get(state.activeStudentId),
    submitted =
      typeof isChildView === 'function' && isChildView()
        ? RQLearning.latestForContext(state.events, childContext())
        : events('submission').at(-1);
  if (!draft && !submitted) return '<div class="empty">سجّل صوتك، ثم استمع إليه هنا.<br>يمكنك إعادة المحاولة قبل اعتماد التسجيل.</div>';
  const p = draft?.context.assignment || submitted.payload;
  return `<div class="child-preview"><div class="section-title"><h3>♫ تسجيلي</h3><span class="badge">${draft ? 'محاولتي الجديدة' : 'محاولتي المحفوظة'}</span></div><p class="muted">سورة ${esc(p.surah)} · ${esc(p.range)} · ${esc(kindNames[draft?.context.kind || submitted.payload.kind])}</p>${!draft && submitted.pruned !== undefined && typeof prunedNote === 'function' ? prunedNote(submitted, isChildView()) : `<audio id="draftPlayer" controls ${draft ? privateDraftAudioAttrs(draft) : privateAudioAttrs('submission', submitted.id)}></audio>`}${typeof comparisonMarkup === 'function' ? comparisonMarkup(draft, submitted) : ''}<div class="actions"><button class="btn listen-btn" id="listenDraft">▶ استمع لتسجيلي</button><button class="btn outline" id="stopDraft">■ إيقاف الاستماع</button><button class="btn outline" id="retryRecording">↻ إعادة التسجيل</button>${draft ? `<button class="btn approve-btn" id="approveDraft">✓ ${typeof isChildView === 'function' && isChildView() ? 'أحفظ محاولتي' : 'اعتماد هذه المحاولة'}</button>` : ''}</div><p class="muted">${typeof isChildView === 'function' && isChildView() ? (draft ? 'استمع، ثم احفظ محاولتك أو أعد التسجيل. تساعدك أسرتك في إرسالها لمعلمك.' : 'محاولتك محفوظة. يمكنك المحاولة من جديد متى أردت.') : draft ? 'ستبقى هذه المحاولة محفوظة حتى تكتمل محاولة جديدة. اعتمادها يضيفها إلى حزمة التسليم؛ لا يرسلها تلقائيًا.' : 'يمكنك تسجيل محاولة جديدة؛ يظل التسجيل السابق وتقييمه في السجل.'}</p></div>`;
}
function updateDraftUI() {
  const box = $('#draftPreview');
  if (!box) return;
  box.innerHTML = draftMarkup();
  bindDraft();
  updateRecordingUI();
}
function updateRecordingUI() {
  const manager = recordingManager,
    phase = manager?.phase || 'idle',
    active = phase !== 'idle';
  const labels = {
    requesting: 'جارٍ فتح الميكروفون؛ اسمح بالوصول إذا طلب الهاتف…',
    recording: '● جارٍ التسجيل',
    stopping: 'جارٍ إيقاف الميكروفون وإنهاء التسجيل…',
    saving: 'الميكروفون مغلق؛ جارٍ حفظ المحاولة…',
    idle: 'الميكروفون مغلق · يمكنك التسجيل أو الاستماع.'
  };
  const status = $('#recordStatus');
  if (status) status.textContent = labels[phase];
  const errorBox = $('#recordError');
  if (errorBox) {
    errorBox.textContent = recordingError;
    errorBox.hidden = !recordingError;
  }
  const settings = $('#microphoneSettings');
  if (settings) {
    settings.hidden = !recordingError || !window.RQNative?.openMicrophoneSettings;
    settings.onclick = () => window.RQNative.openMicrophoneSettings();
  }
  /* build 28 (cold review, خ7): while recording, the child's card shows one button, «■ أنهي التسجيل», in place of «أبدأ التسجيل»; the banner then
     shows the state only */
  const local = $('#stopLocalRecording');
  if ($('#record')) {
    $('#record').disabled = active;
    $('#record').hidden = active && !!local;
  }
  if (local) local.hidden = !active;
  for (const id of ['approveDraft', 'retryRecording']) if ($('#' + id)) $('#' + id).disabled = active;
  const banner = $('#recordBanner');
  if (!banner) return;
  banner.hidden = !active;
  if (active) {
    banner.innerHTML = `<span class="${phase === 'recording' ? 'recording' : ''}">${esc(recordContext?.studentName || '')} · ${labels[phase]} <span id="recordElapsed"></span></span>${local ? '' : `<button class="btn" id="stopRecording" ${['saving', 'stopping'].includes(phase) ? 'disabled' : ''}>${phase === 'requesting' ? 'إلغاء طلب التسجيل' : '■ إيقاف التسجيل'}</button>`}`;
    if ($('#stopRecording')) $('#stopRecording').onclick = () => stopAllMedia(true);
  }
  clearInterval(recordTimer);
  recordTimer = null;
  if (phase === 'recording')
    recordTimer = setInterval(() => {
      if ($('#recordElapsed')) $('#recordElapsed').textContent = ' · ' + fmt(Math.floor((Date.now() - recordStartedAt) / 1000)) + ' ث';
    }, 1000);
}
async function startRecording(context = null) {
  recordingError = '';
  updateRecordingUI();
  const native = typeof RQNativeRecorder !== 'undefined' && RQNativeRecorder.supported(window.RQNative);
  if (!native && (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder))
    return toast('التسجيل يحتاج متصفحًا داعمًا أو التطبيق المثبت. يمكنك إرفاق ملف صوتي.');
  await getRecordingManager().start({ ...(context || captureContext()), studyDay: localDay() });
}
// Since 0.40 both recorders share the phone's one capture: stopping media stops a home-voice recording too, so locking or leaving never keeps the microphone (0.41 review F3).
/* build 27 (N-B26-03): keepTalqin — redrawing the same lesson for the same child keeps his «انتهيت، نكمل» turn; anything else stops the recitation */
function stopAllMedia(keep = true, keepTalqin = false) {
  if (typeof releasePrivateAudio === 'function') releasePrivateAudio();
  playbackGeneration++;
  if (!keepTalqin) stopRecitation();
  pauseOtherAudio();
  const voice =
    typeof voiceRecorder !== 'undefined' && voiceRecorder && typeof voiceRecordingSlot !== 'undefined' && voiceRecordingSlot
      ? voiceRecorder.stop(keep)
      : null;
  /* build 10: the teacher's voice comment is a third use of the same microphone */
  const comment =
    typeof rtCommentRecorder !== 'undefined' && rtCommentRecorder && typeof rtCommentFor !== 'undefined' && rtCommentFor
      ? rtCommentRecorder.stop(keep)
      : null;
  return Promise.all([recordingManager?.stop(keep) || Promise.resolve(), voice || Promise.resolve(), comment || Promise.resolve()]).then(
    () => {}
  );
}
async function prepareMediaPlayback() {
  const token = ++playbackGeneration;
  stopRecitation();
  pauseOtherAudio();
  await (recordingManager?.stop(true) || Promise.resolve());
  return token === playbackGeneration;
}
async function listenToDraft() {
  if (!(await prepareMediaPlayback())) return;
  const player = $('#draftPlayer');
  if (!player) return;
  player.currentTime = 0;
  try {
    if (typeof preparePrivateAudio === 'function') await preparePrivateAudio(player);
    await player.play();
  } catch {
    toast('اضغط زر التشغيل في المشغّل للاستماع إلى التسجيل.');
  }
}
function bindDraft() {
  $('#listenDraft')?.addEventListener('click', listenToDraft);
  $('#stopDraft')?.addEventListener('click', () => stopAllMedia(true));
  $('#retryRecording')?.addEventListener('click', () => {
    const ctx = previewContext();
    if (typeof beginChildRetry === 'function') beginChildRetry(ctx);
    else startRecording(ctx);
  });
  $('#approveDraft')?.addEventListener('click', () => approveRecordingDraft().catch(e => toast(e.message || 'تعذر اعتماد المحاولة.')));
  if (typeof bindComparison === 'function') bindComparison();
}
/* Review of build 5: a second tap while the first approval is saving found the draft gone and threw «تغيّرت المسودة في نافذة أخرى» (uncaught) */
let approvingDraft = false;
async function approveRecordingDraft(quiet = false) {
  if (approvingDraft) return;
  approvingDraft = true;
  try {
    return await approveDraftOnce(quiet);
  } finally {
    approvingDraft = false;
  }
}
async function approveDraftOnce(quiet = false) {
  if (recordingManager?.active) return toast('أوقف التسجيل أولًا ثم اعتمد المحاولة.');
  const sid = state.activeStudentId,
    draft = recordingDrafts.get(sid);
  if (!draft) return;
  if (typeof assertClock === 'function') assertClock(); /* review of build 5, م2: the draft stays until the date is set */
  await stopAllMedia(true);
  const a = { ...draft.context.assignment };
  delete a.referenceAudio;
  const event = {
    id: uid(),
    type: 'submission',
    studentId: sid,
    createdAt: new Date().toISOString(),
    payload: {
      ...a,
      studyDay: draft.context.studyDay || localDay(new Date(draft.createdAt)),
      assignmentId: draft.context.assignmentId,
      kind: draft.context.kind,
      audio: draft.audio
    }
  };
  RQ.validateEvent(event);
  validateStudyPayload(event.payload);
  const next = await RQStorage.change(
    db,
    (latest, extra) => {
      if (typeof checkStoredAccess === 'function') checkStoredAccess(extra.get('adult-access-v1'));
      if (typeof accountLeaving !== 'undefined' && accountLeaving) throw Error('أُغلق الحساب قبل اعتماد المحاولة.');
      if (extra.get('draft:' + sid)?.id !== draft.id) throw Error('تغيّرت المسودة في نافذة أخرى؛ أعد فتح الدرس قبل الاعتماد.');
      return {
        next: { ...latest, role: state.role, activeStudentId: sid, events: RQ.sortEvents([...latest.events, event]) },
        deletes: ['draft:' + sid]
      };
    },
    { keys: ['draft:' + sid, 'adult-access-v1'], cache: state.events }
  );
  state = await reconcileAuthority(next);
  recordingDrafts.delete(sid);
  if (typeof childApprovalDone === 'function') childApprovalDone(sid, draft.context);
  /* Review of build 5 (م9): a whole-surah recital waits for an adult; on the phone a notification says so (text only, the child's name stays private) */
  if (event.payload.purpose === 'surah-recital')
    try {
      window.RQNative?.notifyWaiting?.(`${student().name}: تسميع سورة ${event.payload.surah} كاملة ينتظر حكمك.`);
    } catch {}
  if (quiet) return event;
  render();
  toast('حُفظت محاولتك. تساعدك أسرتك في إرسالها إلى المعلم.');
  return event;
}
document.addEventListener(
  'play',
  async e => {
    const target = e.target;
    if (!(target instanceof HTMLAudioElement)) return; // A home-voice cue («دورك: ردّد») plays inside talqin and must not stop it (found by the 0.38 browser flow).
    if (target.dataset?.homeVoice === '1') return;
    const id = target.id;
    if (target !== $('#ayahPlayer')) stopRecitation();
    pauseOtherAudio(target);
    if (recordingManager?.active) {
      target.pause();
      const token = ++playbackGeneration;
      await recordingManager.stop(true);
      if (token !== playbackGeneration) return;
      const fresh = id ? document.getElementById(id) : target;
      if (fresh?.isConnected) {
        if (typeof preparePrivateAudio === 'function') await preparePrivateAudio(fresh);
        fresh.play().catch(() => toast('الميكروفون مغلق. اضغط تشغيل للاستماع.'));
      }
    } else playbackGeneration++;
  },
  true
);
// 0.42: the Android shell marks a system rebuild of its screen (the WebView is only re-parented) for at most 15 s; that is not leaving the app.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !window.RQPrinting && !(window.RQRebuilding > Date.now())) void stopAllMedia(true);
});
window.addEventListener('pagehide', () => void stopAllMedia(true));
