'use strict';
let manualEditor = null;
const manualDescriptions = new Map();
function manualAudioAttrs(kind, id) {
  return id ? `data-timing-kind="${esc(kind)}" data-timing-id="${esc(id)}"` : '';
}
async function describeManual(kind, id) {
  const event = state.events.find(e => e.id === id && e.type === kind && e.studentId === state.activeStudentId);
  if (!event) throw Error('التسجيل غير متاح للطالب الحالي.');
  const key = state.activeStudentId + ':' + kind + ':' + id,
    cached = manualDescriptions.get(key);
  if (cached?.event === event) return cached;
  const generation = audioRun,
    sid = state.activeStudentId,
    original = await RQStorage.resolveEvent(db, event);
  if (generation !== audioRun || sid !== state.activeStudentId || !state.events.includes(event) || accountLeaving)
    throw Error('تغيّر التسجيل أثناء تحميله.');
  const d = RQManualTiming.describe(
    state.events.map(e => (e === event ? original : e)),
    sid,
    kind,
    id,
    mushaf,
    surahs
  );
  d.event = event;
  const encoded = d.audio.split(',')[1],
    bin = atob(encoded),
    bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (!bytes.length || bytes.byteLength > AUDIO_LIMIT) throw Error('حجم الصوت غير صالح للتوقيت.');
  d.target = { ...d.target, ...RQManualTiming.fingerprint(bytes) };
  manualDescriptions.clear();
  manualDescriptions.set(key, d);
  return d;
}
function manualRead(target) {
  return new Promise((ok, no) => {
    const r = db.transaction('data').objectStore('data').get(RQManualTiming.storageKey(target));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
function manualWrite(value, description, expectedRevision) {
  const clean = RQManualTiming.validate(value, description);
  if (description.target.studentId !== state.activeStudentId || isChildView())
    return Promise.reject(Error('افتح مساحة الكبار للطالب المرتبط قبل حفظ التوقيت.'));
  return new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite'),
      store = tx.objectStore('data'),
      key = RQManualTiming.storageKey(clean.target),
      st = store.get('state');
    let result;
    /* N43-04 (0.44): the child must still exist, checked in this write */ st.onsuccess = () => {
      if (!st.result?.students?.some(s => s.id === clean.target.studentId)) {
        tx.abort();
        no(Error('حُذف ملف هذا الطفل؛ لم يُحفظ التوقيت.'));
        return;
      }
      const r = store.get(key);
      r.onsuccess = () => {
        if ((r.result?.revision || 0) !== expectedRevision) {
          tx.abort();
          no(Error('تغيّر التوقيت في نافذة أخرى. أعد فتحه قبل الحفظ.'));
          return;
        }
        result = { ...clean, revision: expectedRevision + 1, updatedAt: new Date().toISOString() };
        store.put(result, key);
      };
    };
    tx.oncomplete = () => ok(result);
    tx.onerror = () => no(tx.error);
    tx.onabort = () => no(tx.error || Error('لم يُحفظ التوقيت؛ النسخة السابقة باقية.'));
  });
}
function manualError(error) {
  const el = $('#manualTimingMessage');
  if (el) el.textContent = error.message || String(error);
  else toast(error.message || String(error));
}
async function openManualTiming(kind, id) {
  if (isChildView()) return;
  const accessTicket = requireAdult();
  await stopAllMedia(true);
  const d = await describeManual(kind, id),
    saved = await manualRead(d.target);
  if (d.target.studentId !== state.activeStudentId || isChildView()) return;
  const value = saved
    ? RQManualTiming.validate(saved, d)
    : { format: 'rafiq-manual-timing', version: 1, origin: 'manual', target: d.target, durationMs: 1, segments: [] };
  manualEditor = { description: d, value, revision: saved?.revision || 0, selected: d.words[0][0] };
  const dialog = $('#manualTimingDialog');
  dialog.innerHTML = `<h2>إعداد توقيت الكلمات</h2><p>اختر كلمة، وشغّل الصوت. حدّد بداية نطقها ونهايته، ثم أضف توقيتها. يمكنك إبطاء التشغيل من المشغّل.</p><p class="muted">توقيت يدوي لهذا الملف فقط، وليس حكمًا بصحة القراءة. يُسمح بتكرار الكلمة وترك كلمات دون توقيت. لا يُحفظ شيء قبل الضغط على «حفظ التوقيت».</p>${kind === 'submission' ? '' : `<label class="check"><input type="checkbox" id="manualQuranConfirm"> هذا الملف نموذج تلاوة للمقطع، وليس شرحًا أو رسالة ملاحظات.</label>`}<audio id="manualPlayer" controls preload="metadata" src="${d.audio}"></audio><div class="manual-word-grid">${d.words.map(w => `<button type="button" data-manual-word="${w[0]}" aria-pressed="${w[0] === manualEditor.selected}">${esc(w[4])}</button>`).join(' ')}</div><p id="manualSelectedWord"></p><div class="form-grid"><label class="field">البداية بالثواني<input type="number" min="0" step="0.01" id="manualStart" value="0"><button type="button" class="btn outline" id="markManualStart">البداية من موضع الصوت</button></label><label class="field">النهاية بالثواني<input type="number" min="0" step="0.01" id="manualEnd" value="0"><button type="button" class="btn outline" id="markManualEnd">النهاية من موضع الصوت</button></label></div><button class="btn outline" type="button" id="addManualSegment">إضافة توقيت الكلمة</button><p id="manualTimingMessage" role="status"></p><ol id="manualSegments"></ol><div class="actions"><button class="btn" type="button" id="saveManualTiming">حفظ التوقيت على الجهاز</button><button class="btn outline" type="button" id="exportManualTiming">تجهيز ملف التوقيت</button><button class="btn outline" type="button" id="closeManualTiming">إغلاق</button></div><div id="manualTimingDownload"></div>`;
  dialog.showModal();
  const player = $('#manualPlayer');
  player.onloadedmetadata = () => {
    if (manualEditor?.description === d && Number.isFinite(player.duration))
      manualEditor.value.durationMs = Math.round(player.duration * 1000);
  };
  document.querySelectorAll('[data-manual-word]').forEach(
    b =>
      (b.onclick = () => {
        manualEditor.selected = +b.dataset.manualWord;
        document.querySelectorAll('[data-manual-word]').forEach(el => el.setAttribute('aria-pressed', String(el === b)));
        refreshManualSegments();
      })
  );
  $('#markManualStart').onclick = () => ($('#manualStart').value = (player.currentTime || 0).toFixed(2));
  $('#markManualEnd').onclick = () => ($('#manualEnd').value = (player.currentTime || 0).toFixed(2));
  $('#addManualSegment').onclick = () => {
    try {
      ensureManualRecitation();
      if (!Number.isFinite(player.duration) || player.duration <= 0) throw Error('انتظر تحميل الصوت أو شغّله قبل ضبط التوقيت.');
      manualEditor.value.durationMs = Math.round(player.duration * 1000);
      const start = Number($('#manualStart').value),
        end = Number($('#manualEnd').value);
      if (!$('#manualStart').value || !$('#manualEnd').value || !Number.isFinite(start) || !Number.isFinite(end))
        throw Error('أدخل بداية ونهاية صحيحتين.');
      manualEditor.value = RQManualTiming.addSegment(
        manualEditor.value,
        [manualEditor.selected, Math.round(start * 1000), Math.round(end * 1000)],
        d
      );
      $('#manualTimingMessage').textContent = 'أُضيفت الكلمة إلى المسودة؛ احفظ التوقيت عندما تنتهي.';
      refreshManualSegments();
    } catch (e) {
      manualError(e);
    }
  };
  $('#saveManualTiming').onclick = async () => {
    try {
      ensureManualRecitation();
      const current = await describeManual(kind, id);
      if (!RQManualTiming.sameTarget(current.target, d.target)) throw Error('تغيّر ملف الصوت. أعد فتح المحرر.');
      checkAdultTicket(accessTicket);
      const result = await manualWrite(manualEditor.value, current, manualEditor.revision);
      manualEditor.revision = result.revision;
      $('#manualTimingMessage').textContent = 'حُفظ التوقيت لهذا التسجيل. يمكنك متابعة تعديله أو إغلاق المحرر.';
      toast('حُفظ توقيت الكلمات؛ التسجيل والتقييم لم يتغيرا.');
    } catch (e) {
      manualError(e);
    }
  };
  $('#exportManualTiming').onclick = () => {
    try {
      ensureManualRecitation();
      const clean = RQManualTiming.validate(manualEditor.value, d);
      offerDownload(
        new Blob([JSON.stringify(clean)], { type: 'application/octet-stream' }),
        `rafiq-timing-${kind}-${Date.now()}.rqtiming`,
        '#manualTimingDownload'
      );
    } catch (e) {
      manualError(e);
    }
  };
  $('#closeManualTiming').onclick = () => dialog.close();
  dialog.onclose = () => {
    manualEditor = null;
    manualDescriptions.clear();
    void stopAllMedia(true);
    dialog.innerHTML = '';
    bindManualTimings();
  };
  refreshManualSegments();
}
function ensureManualRecitation() {
  if (!manualEditor || isChildView() || manualEditor.description.target.studentId !== state.activeStudentId)
    throw Error('افتح المحرر من مساحة الكبار للطالب الصحيح.');
  if (manualEditor.description.target.kind !== 'submission' && !$('#manualQuranConfirm')?.checked)
    throw Error('أكد أن الصوت تلاوة قرآنية للمقطع قبل ربطه بالكلمات.');
}
function refreshManualSegments() {
  if (!manualEditor) return;
  const e = manualEditor,
    word = e.description.words.find(w => w[0] === e.selected);
  $('#manualSelectedWord').textContent = 'الكلمة المختارة: ' + word[4];
  $('#manualSegments').innerHTML = e.value.segments
    .map(
      (s, i) =>
        `<li>${esc(e.description.words.find(w => w[0] === s[0])[4])} · ${(s[1] / 1000).toFixed(2)}–${(s[2] / 1000).toFixed(2)} ث <button type="button" class="btn outline" data-remove-manual="${i}">إزالة من المسودة</button></li>`
    )
    .join('');
  document.querySelectorAll('[data-remove-manual]').forEach(
    b =>
      (b.onclick = () => {
        e.value = { ...e.value, segments: e.value.segments.filter((_, i) => i !== +b.dataset.removeManual) };
        refreshManualSegments();
      })
  );
}
function manualImportMarkup() {
  return `<section class="card" id="manualImportPanel"><h2>نقل توقيت الكلمات</h2><p class="muted">استورد التسجيل أولًا، ثم ملف .rqtiming المرتبط به. ملف التوقيت لا يتضمن الصوت، ولا يثبت الإتقان أو هوية مُعدّه. يمكن نقله منفصلًا أو ضمن نسخة التعلم الموسعة.</p><button class="btn outline" id="chooseManualTiming">اختيار ملف توقيت</button><input type="file" id="manualTimingFile" accept=".rqtiming,application/json,application/octet-stream" hidden><div id="manualImportPreview"></div></section>`;
}
async function previewManualImport(file) {
  if (!file) return;
  if (isChildView()) throw Error('الاستيراد متاح للكبار.');
  if (file.size > 512 * 1024) throw Error('ملف التوقيت كبير؛ الحد ٥١٢ كيلوبايت.');
  const value = JSON.parse(await file.text()),
    d = await describeManual(value.target?.kind, value.target?.eventId),
    clean = RQManualTiming.validate(value, d),
    saved = await manualRead(d.target),
    box = $('#manualImportPreview');
  if (!box) return;
  box.innerHTML = `<p class="note">${fmt(clean.segments.length)} توقيتًا يدويًا · ${saved ? 'سيستبدل توقيت هذا التسجيل بعد التأكيد؛ احتفظ بملف السابق إن احتجته.' : 'توقيت جديد للتسجيل المرتبط.'} لم يتم تعديل الصوت أو تقييم المعلم.</p><button class="btn" id="confirmManualImport">تأكيد حفظ التوقيت</button><button class="btn outline" id="cancelManualImport">إلغاء</button>`;
  $('#confirmManualImport').onclick = async () => {
    try {
      await manualWrite(clean, d, saved?.revision || 0);
      box.innerHTML = '';
      toast('حُفظ ملف التوقيت للتسجيل المطابق.');
    } catch (e) {
      toast(e.message);
    }
  };
  $('#cancelManualImport').onclick = () => (box.innerHTML = '');
}
function bindManualTimings() {
  document.querySelectorAll('audio[data-timing-id]').forEach(player => {
    if (player.dataset.timingBound) return;
    player.dataset.timingBound = '1';
    const kind = player.dataset.timingKind,
      id = player.dataset.timingId,
      box = document.createElement('div');
    box.className = 'manual-follow-panel';
    player.insertAdjacentElement('afterend', box);
    player.manualTimingBox = box;
    if (
      !isChildView() &&
      !player.closest('.waiting-item') /* review 1.0: the quick list on the adults' home is for hearing and judging only */
    ) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn outline';
      button.textContent = 'ضبط توقيت كلمات هذا التسجيل';
      button.onclick = () => openManualTiming(kind, id).catch(e => toast(e.message));
      box.append(button);
    }
    const text = document.createElement('p');
    text.className = 'manual-follow-status muted';
    box.append(text);
    const words = document.createElement('div');
    words.className = 'manual-follow-text follow-verse';
    box.append(words);
  });
  if (page === 'follow' && !isChildView() && !$('#manualImportPanel')) {
    $('#main').insertAdjacentHTML('beforeend', manualImportMarkup());
    $('#chooseManualTiming').onclick = () => $('#manualTimingFile').click();
    $('#manualTimingFile').onchange = e => {
      const file = e.target.files[0];
      e.target.value = '';
      withAdultFiles(file ? [file] : [], 'follow', files => previewManualImport(files[0])).catch(e => toast(e.message));
    };
  }
}
document.addEventListener(
  'play',
  async e => {
    const player = e.target;
    if (!(player instanceof HTMLAudioElement) || !player.dataset.timingId || !player.manualTimingBox) return;
    const token = audioRun,
      sid = state.activeStudentId,
      box = player.manualTimingBox,
      text = box.querySelector('.manual-follow-status'),
      words = box.querySelector('.manual-follow-text');
    try {
      const d = await describeManual(player.dataset.timingKind, player.dataset.timingId),
        saved = await manualRead(d.target);
      if (
        token !== audioRun ||
        sid !== state.activeStudentId ||
        !player.isConnected ||
        player.paused ||
        player.getAttribute('src') !== d.audio
      )
        return;
      if (!saved) return;
      const value = RQManualTiming.validate(saved, d);
      text.textContent = 'متابعة أعدّها الكبار لهذا التسجيل؛ ليست تقييمًا للقراءة.';
      let ayah = null;
      const mark = id => {
        words.querySelectorAll('.manual-word-current').forEach(el => el.classList.remove('manual-word-current'));
        if (hiddenVerses || id === null) return;
        const word = d.words.find(w => w[0] === id);
        if (!word) return;
        if (ayah !== word[2]) {
          ayah = word[2];
          words.innerHTML = d.words
            .filter(w => w[2] === ayah)
            .map(w => `<span data-manual-follow="${w[0]}">${esc(w[4])}</span>`)
            .join(' ');
        }
        words.querySelector(`[data-manual-follow="${id}"]`)?.classList.add('manual-word-current');
      };
      attachWordFollow(player, value, token, { mark, status: message => (text.textContent = message) });
    } catch {
      if (player.isConnected) text.textContent = 'تعذر التحقق من توقيت الكلمات؛ يمكنك الاستماع دون تظليل.';
    }
  },
  true
);
