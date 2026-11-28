'use strict';
let privateAudioRequest = 0;
/* build 28 (cold review of build 27, خ4): a recording is judged after it has been heard. Playing it (even its start) on this device opens its judgement;
   a direct recital is exempt, the adult judged what he heard live. Kept for the session only. */
const heardRecordings = new Set();
function recordingHeard(id) {
  const s = typeof state !== 'undefined' ? state.events.find(e => e.id === id && e.type === 'submission') : null;
  return heardRecordings.has(id) || s?.payload?.witnessed === true;
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function')
  document.addEventListener(
    'play',
    e => {
      const d = e.target?.dataset;
      if (d?.privateAudio && d.timingKind === 'submission' && d.timingId) heardRecordings.add(d.timingId);
    },
    true
  );
// Resolve exactly one local recording when requested. Never serialize its bytes into page markup.
function privateAudioAttrs(kind, id) {
  return `hidden preload="none" data-private-audio="1" ${manualAudioAttrs(kind, id)}`;
}
function privateDraftAudioAttrs(draft) {
  return `hidden preload="none" data-private-audio="1" data-private-draft="${esc(draft.id)}" data-private-student="${esc(draft.context.studentId)}"`;
}
function privateAudioButton(label = '▶ أستمع إلى التسجيل') {
  return `<button class="btn outline" type="button" data-play-private>${esc(label)}</button>`;
}
function privateAudioIdentity(player) {
  const d = player?.dataset || {};
  return JSON.stringify([d.timingKind, d.timingId, d.privateDraft, d.privateStudent]);
}
function releasePrivateAudio(except = null) {
  privateAudioRequest++;
  if (typeof manualDescriptions !== 'undefined' && !manualEditor) manualDescriptions.clear();
  document.querySelectorAll('audio[data-private-audio]').forEach(player => {
    if (player === except || !player.getAttribute('src')) return;
    player.pause();
    player.removeAttribute('src');
    player.load();
    player.hidden = true;
  });
}
async function preparePrivateAudio(player) {
  if (!player?.dataset?.privateAudio) return;
  if (player.dataset.voiceMushaf && !RQVoiceMushaf.eligible(state, state.activeStudentId, mushaf, player.dataset.timingId))
    throw Error('هذا التسجيل غير معتمد للمصحف حاليًا.');
  if (!player.isConnected || (typeof accountLeaving !== 'undefined' && accountLeaving)) throw Error('تغيّرت الصفحة؛ أعد اختيار التسجيل.');
  releasePrivateAudio(player);
  const request = privateAudioRequest,
    sid = state.activeStudentId,
    identity = privateAudioIdentity(player);
  let audio, event, original;
  if (player.dataset.privateDraft) {
    const draft = recordingDrafts.get(sid);
    if (!draft || draft.id !== player.dataset.privateDraft || draft.context.studentId !== player.dataset.privateStudent)
      throw Error('تغيّرت المسودة؛ افتح المحاولة الحالية.');
    audio = draft.audio;
  } else {
    const kind = player.dataset.timingKind,
      id = player.dataset.timingId,
      field = { submission: 'audio', assignment: 'referenceAudio', review: 'teacherAudio' }[kind];
    event = state.events.find(e => e.id === id && e.type === kind && e.studentId === sid);
    if (!event || !field) throw Error('التسجيل غير متاح للطالب الحالي.');
    if (event.pruned !== undefined) throw Error('حُذف صوت هذا التسجيل بعد تأكيد الكبار؛ بقي حكمه وتاريخه.'); /* build 19 */
    original = await RQStorage.resolveEvent(db, event);
    audio = original.payload[field];
    if (player.dataset.voiceMushaf) {
      const review = RQ.latestReview(state, event.id);
      if (!review) throw Error('تغيّر اعتماد التسجيل.');
      /* build 9: the family's own approval has no signature to check; it counts because this account issued it (its registry), as for the certificate */
      if (review.payload.by !== 'family' || review.proof) {
        const signed = await RQStorage.resolveEvent(db, review),
          check = await RQTrust.verifyReview(signed, original);
        if (check.status !== 'valid') throw Error('لم تتطابق بصمة التسجيل مع اعتماد المعلم؛ أوقفنا التشغيل.');
      }
    }
  }
  if (
    request !== privateAudioRequest ||
    sid !== state.activeStudentId ||
    !player.isConnected ||
    identity !== privateAudioIdentity(player) ||
    accountLeaving ||
    (event && !state.events.includes(event))
  )
    throw Error('تغير اختيار التسجيل؛ أعد المحاولة.');
  if (player.dataset.voiceMushaf && !RQVoiceMushaf.eligible(state, sid, mushaf, player.dataset.timingId))
    throw Error('تغيّر اعتماد التسجيل أثناء تحميله.');
  if (typeof audio !== 'string' || !audio.startsWith('data:audio/')) throw Error('تعذر تجهيز هذا التسجيل.');
  if (player.getAttribute('src') !== audio) player.src = audio;
  player.hidden = false;
}

document.addEventListener('click', async e => {
  const button = e.target.closest?.('[data-play-private]');
  if (!button) return;
  button.disabled = true;
  try {
    let player = button.nextElementSibling;
    if (!player?.dataset?.privateAudio) throw Error('تعذر العثور على المشغّل.');
    const identity = privateAudioIdentity(player);
    if (!(await prepareMediaPlayback())) return;
    if (!player.isConnected)
      player = [...document.querySelectorAll('audio[data-private-audio]')].find(a => privateAudioIdentity(a) === identity);
    await preparePrivateAudio(player);
    if (!player) throw Error('تغيّرت الصفحة؛ أعد اختيار التسجيل.');
    await player.play();
  } catch (error) {
    toast(error.message || 'اضغط تشغيل في المشغّل للاستماع.');
  } finally {
    if (button.isConnected) button.disabled = false;
  }
});
