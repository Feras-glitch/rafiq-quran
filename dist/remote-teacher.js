'use strict';
/* Build 10, «معلمي عن بُعد» (owner, 10 Nov 2026). The teacher or sheikh is usually far away, and the child records in his own time. The signed exchange
   between a family account and a teacher account existed since 0.39 behind «متقدم» — five kinds of packages, a pass-phrase typed at every file. This
   file puts it in three buttons on each side, on top of the same packages, signature and verification:
     the family:  «اربط معلمًا» once (his card, his fingerprint compared, what he is, the exchange word) · «أرسل إلى المعلم» · «افتح رد المعلم»
     the teacher: «افتح ملف أسرة» · a plain judgement on each recording, with the words, a note and a voice comment · «أرسل الرد»
   Every approval is of a recording, signed with the teacher's key; nothing here approves what was only heard. The files are sealed with the exchange
   word (the same PBKDF2 + AES-GCM envelope as before), kept on each device inside its encrypted store. */
const rtSentKey = () => 'rq-teacher-sent:' + (runtimeAccount?.id || '');
function rtSent() {
  try {
    const v = JSON.parse(localStorage.getItem(rtSentKey()) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
function rtMarkSent(ids, on = true) {
  const v = rtSent(),
    day = localDay();
  for (const id of ids)
    if (on) v[id] = day;
    else delete v[id];
  try {
    localStorage.setItem(rtSentKey(), JSON.stringify(v));
  } catch {}
}
const rtWord = sid => securityConfig.exchange?.[sid] || '';
const rtTeacher = (sid = state.activeStudentId) => securityConfig.teachers.find(t => t.studentId === sid) || null;
const rtRank = t => (t?.rank === 'teacher' ? ' (غير مجاز)' : t?.rank === 'mujaz' ? ' (مجاز)' : '');
/* the teacher behind a signed approval, as this device knows him: the card the family linked, or this device's own identity */
function teacherByFingerprint(fp, sid = state.activeStudentId) {
  if (!fp) return null;
  const t =
    securityConfig.teachers.find(x => x.card.fingerprint === fp && x.studentId === sid) ||
    securityConfig.teachers.find(x => x.card.fingerprint === fp);
  if (t) return { name: t.card.name, rank: t.rank || null };
  return securityConfig.identity?.card.fingerprint === fp ? { name: securityConfig.identity.card.name, rank: null } : null;
}
function signedApprovalLine(fp, sid) {
  const t = teacherByFingerprint(fp, sid);
  return t ? `اعتمده: ${esc(t.name)}${rtRank(t)} بتوقيعه` : 'اعتمده معلم بتوقيعه';
}
/* a recording the linked teacher has judged: its accepted judgement is a signed one */
function rtSigned(subId) {
  const r = RQ.latestReview(state, subId);
  return !!r && (state.reviewAuthority?.verifiedReviewIds || []).includes(r.id);
}
const rtRecordings = sid =>
  state.events.filter(
    e =>
      e.type === 'submission' &&
      e.studentId === sid &&
      e.payload.audio &&
      e.pruned === undefined /* build 19: no sound to send */ &&
      e.payload.kind !== 'revision' &&
      !rtSigned(e.id)
  );
const rtReplies = sid => {
  const sent = rtSent(),
    mine = new Set(state.reviewAuthority?.verifiedReviewIds || []);
  return state.events.filter(e => e.type === 'review' && e.studentId === sid && e.proof && mine.has(e.id) && !sent[e.id]);
};
async function rtSealed(kind, ids, word, ticket) {
  const pack = RQ.buildPack(state, kind, ids, uid(), new Date().toISOString()),
    complete = [];
  for (const e of pack.events) {
    complete.push(await RQStorage.resolveEvent(db, e));
    checkAdultTicket(ticket);
  }
  pack.events = complete;
  const blob = new Blob([JSON.stringify(await RQCrypto.encrypt(pack, word))], { type: 'application/octet-stream' });
  if (blob.size > RQ.LIMIT) throw Error('الملف يتجاوز ٩٦ ميغابايت. أرسل على دفعتين: احكموا على بعض التسجيلات أولًا.');
  checkAdultTicket(ticket);
  return blob;
}
/* ---------- the family ---------- */
function remoteTeacherMarkup() {
  if (runtimeAccount?.role !== 'family' || state.role !== 'family' || !student()) return '';
  const p = student(),
    t = rtTeacher(p.id);
  if (!t)
    return `<section class="card remote-teacher" id="remoteTeacher"><h2>معلمي عن بُعد</h2><p>المعلم أو الشيخ يسمع تسجيلات ${esc(p.name)} في تطبيقه، ويعتمدها بتوقيعه أو يردّ بملاحظاته. اطلب منه «بطاقة المعلم» ثم اربطه مرة واحدة.</p><div class="actions"><button type="button" class="btn outline" id="rtLink">اربط معلمًا لـ${esc(p.name)}</button></div></section>`;
  const sent = rtSent(),
    list = rtRecordings(p.id),
    fresh = list.filter(e => !sent[e.id]),
    away = list.length - fresh.length;
  return `<section class="card remote-teacher" id="remoteTeacher"><h2>معلمي عن بُعد</h2><p><strong>${esc(t.card.name)}</strong>${rtRank(t)} · معلم ${esc(p.name)}</p><p class="muted" id="rtCounts">${fresh.length ? countAr(fresh.length, 'record') + ' لم يُرسل بعد' : 'لا تسجيلات جديدة للإرسال'}${away ? ' · ' + countAr(away, 'record') + ' عند المعلم ينتظر ردّه' : ''}</p><div class="actions"><button type="button" class="btn" id="rtSend"${fresh.length ? '' : ' disabled'}>📤 أرسل إلى المعلم${fresh.length ? ' (' + fmt(fresh.length) + ')' : ''}</button><button type="button" class="btn outline" id="rtOpen">📥 افتح رد المعلم</button></div><div id="rtReady" class="actions"></div><details class="rt-settings"><summary>إعدادات الربط</summary><p class="muted">بصمة مفتاحه: <code dir="ltr" style="overflow-wrap:anywhere;white-space:normal">${fingerprintText(t.card.fingerprint)}</code></p><p class="muted">الملفات بينكما مشفرة بكلمة التبادل المحفوظة على هذا الجهاز. اعتماده موقّع بمفتاحه، ويُتحقق منه عند فتح ردّه.</p><div class="actions">${away ? '<button type="button" class="btn outline" id="rtResend">أعد إرسال ما لم يردّ عليه</button>' : ''}<button type="button" class="btn outline" id="rtLink">غيّر المعلم أو كلمة التبادل</button><button type="button" class="btn outline" id="rtUnlink">افصل المعلم عن ${esc(p.name)}</button></div></details></section>`;
}
/* build 28: the exchange word is made for the family — sixteen random digits in four groups, read to the teacher once in the same call (the family may
   still type its own); the teacher's side accepts it with or without the spaces */
function rtNewWord() {
  const d = new Uint32Array(4);
  crypto.getRandomValues(d);
  return Array.from(d, x => String(x % 10000).padStart(4, '0')).join(' ');
}
function rtLinkDialog(card) {
  requireAdult();
  const d = $('#importDialog'),
    sid = state.activeStudentId,
    old = securityConfig.teachers.find(t => t.studentId === sid && t.card.fingerprint === card.fingerprint);
  d.innerHTML = `<h2>ربط معلم</h2><p>الاسم في بطاقته: <strong>${esc(card.name)}</strong></p><p class="match-code" dir="ltr" aria-label="رقم المطابقة">${matchCode(card.fingerprint)}</p><p>اتصل بالمعلم واسأله عن «رقم المطابقة» الظاهر عنده في مكتب المعلم. إن كان هذا الرقم نفسه فالبطاقة بطاقته؛ وصول الملف وحده لا يثبت صاحبه.</p><details class="full-fp"><summary>البصمة الكاملة</summary><p><code dir="ltr" style="overflow-wrap:anywhere;white-space:normal">${fingerprintText(card.fingerprint)}</code></p></details><form id="rtLinkForm"><label class="check"><input name="compared" type="checkbox" required> طابقتُ رقم المطابقة مع المعلم</label><label class="field">صفته<select name="rank"><option value="mujaz"${old?.rank === 'teacher' ? '' : ' selected'}>مجاز (شيخ أو معلم أو معلمة)</option><option value="teacher"${old?.rank === 'teacher' ? ' selected' : ''}>غير مجاز</option></select></label><label class="field">رمز التبادل: اقرأه للمعلم في المكالمة نفسها، يكتبه مرة واحدة عند فتح أول ملف منكم<input name="word" minlength="12" maxlength="200" required autocomplete="off" dir="ltr" inputmode="numeric" value="${esc(rtWord(sid) ? rtWord(sid) : rtNewWord())}"></label>${state.students.length > 1 ? '<label class="check"><input name="all" type="checkbox" checked> هو معلم كل أولادي على هذا الجهاز</label>' : ''}<p class="muted">الصفة ما تكتبه أنت؛ التطبيق لا يتحقق منها. الرمز يُحفظ هنا، ولا يُكتب بعد اليوم.</p><p class="note" id="rtLinkError" hidden></p><div class="actions"><button class="btn">اربط</button><button type="button" class="btn outline" id="rtLinkCancel">إلغاء</button></div></form>`;
  if (!d.open) d.showModal();
  $('#rtLinkCancel').onclick = () => d.close();
  $('#rtLinkForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter || e.target.querySelector('button');
    b.disabled = true;
    try {
      requireAdult();
      const f = new FormData(e.target),
        word = String(f.get('word') || '').trim(),
        rank = f.get('rank') === 'teacher' ? 'teacher' : 'mujaz',
        ids = f.get('all') ? (typeof shownStudents === 'function' ? shownStudents() : state.students).map(s => s.id) : [sid];
      if (!f.get('compared')) throw Error('طابق البصمة أولًا.');
      if (word.length < 12) throw Error('كلمة التبادل ١٢ حرفًا على الأقل.');
      /* one teacher for a child: linking another replaces the one before */
      const teachers = [
          ...securityConfig.teachers.filter(t => !ids.includes(t.studentId)),
          ...ids.map(id => ({ studentId: id, card, rank }))
        ],
        exchange = { ...(securityConfig.exchange || {}) };
      for (const id of ids) exchange[id] = word;
      await saveSecurity({
        ...securityConfig,
        teachers,
        exchange,
        strictStudents: [...new Set([...securityConfig.strictStudents, ...ids])]
      });
      d.close();
      render();
      toast(`رُبط ${card.name}. أرسل إليه التسجيلات من «معلمي عن بُعد».`);
    } catch (err) {
      const box = $('#rtLinkError');
      if (box) {
        box.textContent = err.message;
        box.hidden = false;
      } else toast(err.message);
      if (b.isConnected) b.disabled = false;
    }
  };
}
function rtPick(accept, run) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      await withAdultFiles([file], 'home', () => run(file));
    } catch (e) {
      toast(e.message || 'تعذر فتح الملف.');
    }
  };
  input.click();
}
async function rtOpenCard(file) {
  const ticket = requireAdult();
  if (file.size > 65536) throw Error('هذا ليس ملف بطاقة معلم.');
  const value = JSON.parse(await file.text());
  if (value.format !== 'rafiq-teacher-card') throw Error('اختر «بطاقة المعلم» التي أرسلها المعلم.');
  const card = await RQTrust.validateCard(value);
  checkAdultTicket(ticket);
  rtLinkDialog(card);
}
/* a file from the other side: opened with the exchange words this device holds; a word it does not know yet is asked once and kept */
async function rtOpenFile(file) {
  const ticket = requireAdult();
  if (!file.size) throw Error('الملف فارغ.');
  if (file.size > RQ.LIMIT) throw Error('الملف أكبر من ٩٦ ميغابايت.');
  let value;
  try {
    value = JSON.parse(await file.text());
  } catch {
    throw Error('هذا ليس ملف تبادل من رفيق القرآن.');
  }
  checkAdultTicket(ticket);
  if (value?.format !== 'rafiq-encrypted') return previewImport(value);
  for (const word of new Set(Object.values(securityConfig.exchange || {}))) {
    let pack = null;
    try {
      pack = await RQCrypto.decrypt(value, word);
    } catch {}
    checkAdultTicket(ticket);
    if (pack) {
      /* build 29 (cold review of build 28, ح2): a family file opened with a code this device already knows still records that code for every child
         in it; otherwise the teacher could not send his reply for a family's second child («لا كلمة تبادل محفوظة لهذه الأسرة») */
      const missing = (pack.students || []).filter(s => s?.id && securityConfig.exchange?.[s.id] !== word);
      if (missing.length) {
        const exchange = { ...(securityConfig.exchange || {}) };
        for (const s of missing) exchange[s.id] = word;
        await saveSecurity({ ...securityConfig, exchange });
      }
      return previewImport(pack);
    }
  }
  rtWordDialog(value);
}
function rtWordDialog(envelope) {
  requireAdult();
  const d = $('#importDialog');
  d.innerHTML = `<h2>رمز التبادل</h2><p>هذا الملف مشفر برمز لا يعرفه هذا الجهاز بعد. اكتب الرمز الذي قرأته عليك الأسرة (المسافات لا تهم)، أو الكلمة التي اتفقتَ عليها مع صاحب الملف؛ تُحفظ له ولا تُطلب ثانية.</p><form id="rtWordForm"><label class="field">كلمة التبادل<input name="word" minlength="12" maxlength="200" required autocomplete="off"></label><p class="note" id="rtWordError" hidden></p><div class="actions"><button class="btn">افتح الملف</button><button type="button" class="btn outline" id="rtWordCancel">إلغاء</button></div></form>`;
  if (!d.open) d.showModal();
  $('#rtWordCancel').onclick = () => d.close();
  $('#rtWordForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter || e.target.querySelector('button');
    b.disabled = true;
    try {
      const ticket = requireAdult(),
        word = String(new FormData(e.target).get('word') || '').trim();
      let pack,
        used = word;
      for (const w of [
        ...new Set([word, word.replace(/\s+/g, ' '), word.replace(/\s+/g, ''), word.replace(/\D+/g, '').replace(/(\d{4})(?=\d)/g, '$1 ')])
      ]) {
        try {
          pack = await RQCrypto.decrypt(envelope, w);
          used = w;
          break;
        } catch {}
      }
      if (!pack) throw Error('الرمز لا يفتح هذا الملف. تحقق منه مع صاحبه.');
      checkAdultTicket(ticket);
      RQ.validatePack(pack);
      const exchange = { ...(securityConfig.exchange || {}) };
      for (const s of pack.students || []) exchange[s.id] = used;
      await saveSecurity({
        ...securityConfig,
        exchange,
        strictStudents: [...new Set([...securityConfig.strictStudents, ...(pack.students || []).map(s => s.id)])]
      });
      await previewImport(pack);
    } catch (err) {
      const box = $('#rtWordError');
      if (box) {
        box.textContent = err.message;
        box.hidden = false;
      } else toast(err.message);
      if (b.isConnected) b.disabled = false;
    }
  };
}
async function rtSend() {
  const ticket = requireAdult(),
    p = student(),
    word = rtWord(p.id);
  if (!rtTeacher(p.id) || !word) throw Error('اربط المعلم أولًا.');
  const sent = rtSent(),
    ids = rtRecordings(p.id)
      .filter(e => !sent[e.id])
      .map(e => e.id);
  if (!ids.length) throw Error('لا تسجيلات جديدة للإرسال.');
  const blob = await rtSealed('submission', ids, word, ticket);
  offerDownload(blob, `rafiq-to-teacher-${Date.now()}.rqpack`, '#rtReady');
  rtMarkSent(ids);
  const c = $('#rtCounts');
  if (c) c.textContent = `جُهّز ملف فيه ${countAr(ids.length, 'record')}. أرسله إلى المعلم بواتساب أو البريد.`;
}
/* ---------- the teacher ---------- */
let rtComment = null; /* { sub, audio } — the voice comment recorded for the recording being judged */
let rtCommentRecorder = null,
  rtCommentFor = null;
function rtCommentManager() {
  if (rtCommentRecorder) return rtCommentRecorder;
  const native = typeof nativeAudioCapture === 'function' ? nativeAudioCapture() : null;
  rtCommentRecorder = RQRecorder.create({
    maxBytes: 2 * 1024 * 1024,
    getUserMedia: c => (native ? native.getUserMedia() : navigator.mediaDevices.getUserMedia(c)),
    makeRecorder: s => (native ? native.makeRecorder(s) : new MediaRecorder(s, { audioBitsPerSecond: 64000 })),
    cancelPending: () => (native ? native.cancelPending() : window.RQNative?.cancelMicrophoneRequest?.()),
    pausePlayback: () => {
      stopRecitation();
      if (typeof releasePrivateAudio === 'function') releasePrivateAudio();
    },
    onState: phase => {
      if (typeof keepAwake === 'function') keepAwake('teacher-comment', phase !== 'idle');
      const b = document.querySelector(`[data-tvoice="${rtCommentFor}"]`);
      if (b) b.textContent = phase === 'recording' ? '■ أوقف التعليق واحفظه' : phase === 'requesting' ? '…' : '● سجّل تعليقًا بصوتك';
    },
    onDraft: async blob => {
      rtComment = { sub: rtCommentFor, audio: await readAudio(new Blob([blob], { type: blob.type || 'audio/webm' })) };
      rtCommentFor = null;
      const s = document.querySelector(`[data-tvoice-state="${rtComment.sub}"]`);
      if (s) s.textContent = '✓ تعليقك الصوتي جاهز، ويُرسل مع الحكم.';
    },
    onError: e => toast(typeof voiceErrorText === 'function' ? voiceErrorText(e) : e.message)
  });
  return rtCommentRecorder;
}
/* Build 11 (owner, 10 Nov 2026): the sheikh approves the words, the pronunciation and the tajweed — that is what a recording can show, and what admits
   it to the child's voice mushaf. Memorization is a separate question: a recording the child made alone shows it only provisionally; a direct recital
   recorded while someone heard it (payload.witnessed) establishes it, when the teacher himself was the one who heard. */
const TEACHER_RECITATION = [
  ['correct', '✓ تلاوته صحيحة'],
  ['mistakes', '✎ في تلاوته أخطاء'],
  ['redo', '↻ يعيد التسجيل']
];
function teacherJudgeMarkup(s) {
  const cold = s.payload.retrievalEvidence?.phase === 'cold-recall',
    reading = s.payload.kind === 'reading',
    live = s.payload.witnessed === true,
    memory = !reading && (live || cold);
  return `<div class="family-judge teacher-judge" data-tjudge-box="${esc(s.id)}"><p class="muted">${reading ? 'تسجيل قراءة من المصحف.' : live ? 'سرد مباشر: سُجّل والطفل يسمّع أمام من يسمعه.' : cold ? (s.payload.purpose === 'surah-recital' ? 'تسميع السورة كاملة، سجّله الطفل وحده والنص مخفي في التطبيق.' : 'تسميع من الحفظ، سجّله الطفل وحده والنص مخفي في التطبيق.') : 'تسجيل الدرس بعد التدريب، والنص أمام الطفل.'} حكمك على اللفظ والكلمات والتجويد هو ما يُدخل التسجيل مصحف الطفل بصوته.</p><details class="family-marks" data-marks-for="${esc(s.id)}"><summary>علّم الكلمات التي أخطأ فيها</summary></details><label class="field">ملاحظة للطفل (اختيارية)<textarea data-tnote maxlength="300" rows="2" placeholder="موضع واحد محدد يتدرّب عليه"></textarea></label><div class="actions"><button type="button" class="btn outline" data-tvoice="${esc(s.id)}">● سجّل تعليقًا بصوتك</button><span class="muted" data-tvoice-state="${esc(s.id)}">${rtComment?.sub === s.id ? '✓ تعليقك الصوتي جاهز، ويُرسل مع الحكم.' : ''}</span></div>${
    memory
      ? `<label class="field">الحفظ<select data-tmemory><option value="">لا أحكم على الحفظ</option><option value="by-heart">سمّع من حفظه</option><option value="little-help">احتاج مساعدة</option><option value="again">لم يحفظه بعد</option></select></label><p class="muted">${live ? 'احكم على الحفظ إن كنتَ أنت من سمعه، حضورًا أو بمكالمة: حكمك يثبته.' : 'تسجيل الطفل وحده لا يثبت الحفظ: حكمك هنا حفظ مؤقت، ويثبت بالسرد المباشر.'}</p>`
      : ''
  }<p><strong>التلاوة</strong> <span class="muted">(يُحفظ الحكم ويُوقَّع عند الضغط)</span></p><div class="actions" role="group" aria-label="التلاوة">${TEACHER_RECITATION.map(([k, label]) => `<button type="button" class="btn outline" data-teacher-judge="${esc(s.id)}" data-recitation="${k}">${label}</button>`).join('')}</div></div>`;
}
async function rtEnsureSigner() {
  if (signingIdentity) return;
  if (!securityConfig.identity) throw Error('أنشئ هويتك أولًا من «هويتي وتوقيعي».');
  const d = $('#importDialog');
  await new Promise((ok, no) => {
    d.innerHTML = `<h2>توقيعك</h2><p>اكتب كلمة حماية هويتك مرة واحدة؛ يبقى التوقيع مفتوحًا ما دمت تحكم، حتى تغلق التطبيق.</p><form id="rtSignForm"><label class="field">كلمة حماية الهوية<input name="password" type="password" autocomplete="current-password" required></label><p class="note" id="rtSignError" hidden></p><div class="actions"><button class="btn">افتح التوقيع</button><button type="button" class="btn outline" id="rtSignCancel">إلغاء</button></div></form>`;
    if (!d.open) d.showModal();
    $('#rtSignCancel').onclick = () => {
      d.close();
      no(Object.assign(Error('لم يُفتح التوقيع.'), { name: 'AbortError' }));
    };
    $('#rtSignForm').onsubmit = async e => {
      e.preventDefault();
      const b = e.submitter || e.target.querySelector('button');
      b.disabled = true;
      try {
        const ticket = requireAdult(),
          identity = await RQTrust.unlockIdentity(securityConfig.identity, new FormData(e.target).get('password'));
        checkAdultTicket(ticket);
        keepSigner(identity);
        d.close();
        ok();
      } catch (err) {
        const box = $('#rtSignError');
        box.textContent = err.message;
        box.hidden = false;
        b.disabled = false;
      }
    };
  });
}
const TEACHER_SCORE = { correct: 3, mistakes: 2, redo: 1 },
  TEACHER_RECALL = { 'by-heart': 3, 'little-help': 2, again: 1 };
async function addTeacherJudgement(subId, recitation, memory, { marks, note } = {}) {
  if (runtimeAccount?.role !== 'teacher') throw Error('الحكم الموقّع متاح في حساب المعلم.');
  requireAdult();
  const sub = state.events.find(e => e.id === subId && e.type === 'submission'),
    score = TEACHER_SCORE[recitation];
  if (!sub || !score || (memory && !TEACHER_RECALL[memory])) throw Error('اختر تسجيلًا وحكمًا صالحين.');
  await rtEnsureSigner();
  const reading = sub.payload.kind === 'reading',
    live = sub.payload.witnessed === true,
    cold = sub.payload.retrievalEvidence?.phase === 'cold-recall',
    recall = !reading && memory && (live || cold) ? TEACHER_RECALL[memory] : 0,
    approved = score === 3 && (reading || recall === 3),
    voice =
      score === 3 &&
      mushaf &&
      RQVoiceMushaf.scope(
        sub.payload,
        mushaf,
        surahs.find(x => x.name === sub.payload.surah)
      )
        ? 'approved-recording'
        : 'excluded';
  marks = Array.isArray(marks) && marks.length ? [...new Set(marks)].sort((a, b) => a - b) : undefined;
  note = String(note || '')
    .trim()
    .slice(0, 300);
  const audio = rtComment?.sub === subId ? rtComment.audio : undefined;
  await add(
    'review',
    {
      submissionId: subId,
      kind: sub.payload.kind,
      result: approved ? 'approved' : 'practice',
      note: '',
      nextDate: '',
      scheduleMode: 'adaptive-v1',
      criteria: reading ? { accuracy: score, fluency: score } : { accuracy: score, fluency: score, recall },
      recallEvidence: recall ? (live ? 'observed-first' : 'cold-recording') : 'not-assessed',
      progress: approved ? 'mastered' : score === 1 || recall === 1 ? 'practice' : 'improving',
      starOne: 'سمع معلمك تسجيلك',
      starTwo: score === 3 ? 'تلاوتك صحيحة' : recall === 3 ? 'سمّعت من حفظك' : 'حاولت بنفسك',
      nextStep:
        note ||
        (score === 3 ? 'راجعه في دورة السور' : score === 2 ? 'صحّح المواضع المعلَّمة ثم أعد التسجيل' : 'تدرّب مع الشيخ ثم أعد التسجيل'),
      ...(marks ? { marks } : {}),
      ...(audio ? { teacherAudio: audio } : {}),
      voiceMushaf: voice
    },
    sub.studentId
  );
  if (audio) rtComment = null;
  render();
  toast(
    voice !== 'approved-recording'
      ? 'حُفظ حكمك بتوقيعك. أرسل الرد إلى الأسرة.'
      : typeof voiceWhole !== 'function' || voiceWhole(sub.payload)
        ? 'اعتمدتَ تلاوته بتوقيعك، وتدخل السورة مصحف الطفل بصوته.'
        : 'اعتمدتَ تلاوة هذا المقطع بتوقيعك. تدخل السورة مصحف الطفل حين تُسجَّل كاملة في تسجيل واحد.'
  );
}
function teacherDeskMarkup() {
  if (runtimeAccount?.role !== 'teacher' || state.role !== 'teacher') return '';
  const id = securityConfig.identity,
    p = student(),
    rows = (typeof shownStudents === 'function' ? shownStudents() : state.students)
      .map(s => ({ s, wait: rtRecordings(s.id).length, reply: rtReplies(s.id).length }))
      .filter(r => r.wait || r.reply || r.s.id === p?.id),
    wait = p ? rtRecordings(p.id).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)) : [],
    reply = p ? rtReplies(p.id) : [];
  return `<section class="card teacher-desk" id="teacherDesk"><h2>مكتب المعلم</h2>${id ? `<p class="my-match">رقم المطابقة: <strong dir="ltr">${matchCode(id.card.fingerprint)}</strong> <span class="muted">· تقرؤه للأسرة حين تربطك</span></p><p>توقيعك باسم <strong>${esc(id.card.name)}</strong>. <button type="button" class="link-button" id="rtMyCard">أرسل بطاقتي إلى أسرة</button></p>` : '<p class="note">أنشئ هويتك أولًا: بها تُوقَّع أحكامك، وبطاقتها ترسلها إلى الأسر.</p>'}<details class="rt-identity"${id ? '' : ' open'}><summary>هويتي وتوقيعي</summary>${trustPanel()}</details><div class="actions"><button type="button" class="btn" id="rtOpen">📥 افتح ملف أسرة</button></div><div id="rtReady" class="actions"></div>${
    rows.length
      ? `<div class="chips rt-students">${rows.map(r => `<button type="button" class="chip${r.s.id === p?.id ? ' on' : ''}" data-rt-student="${esc(r.s.id)}">${esc(r.s.name)}${r.wait ? ' · ' + fmt(r.wait) + ' ينتظر' : ''}${r.reply ? ' · ' + fmt(r.reply) + ' ردّ' : ''}</button>`).join('')}</div>`
      : ''
  }${
    p && (wait.length || reply.length)
      ? `<h3>تسجيلات ${esc(p.name)} التي تنتظر حكمك (${fmt(wait.length)})</h3><p class="rt-progress" id="rtProgress" role="status"><strong>حكمت على ${fmt(reply.length)} من ${fmt(wait.length + reply.length)}</strong>${wait.length ? ' · التالي في الأعلى' : ' · أرسل الرد إلى الأسرة'}</p><progress max="${wait.length + reply.length}" value="${reply.length}" aria-label="تقدّم الحكم"></progress>${wait
          .slice(0, 20)
          .map(
            s =>
              `<article class="waiting-item rt-item" data-rt-item="${esc(s.id)}"><p><strong>سورة ${esc(s.payload.surah)}</strong> · ${esc(s.payload.range || '')}${s.payload.purpose === 'surah-recital' ? ' · السورة كاملة' : ''} <span class="muted">· ${esc(new Date(s.createdAt).toLocaleDateString('ar-EG-u-nu-arab', { day: 'numeric', month: 'long' }))}</span></p>${privateAudioButton('▶ أسمع التسجيل')}<audio controls ${privateAudioAttrs('submission', s.id)}></audio>${teacherJudgeMarkup(s)}</article>`
          )
          .join(
            ''
          )}${wait.length > 20 ? `<p class="muted">وبعدها ${countAr(wait.length - 20, 'record')}.</p>` : ''}<div class="actions"><button type="button" class="btn" id="rtReply"${reply.length ? '' : ' disabled'}>📤 أرسل الرد إلى أسرة ${esc(p.name)}${reply.length ? ' (' + fmt(reply.length) + ')' : ''}</button></div>`
      : '<p class="muted">لا تسجيلات تنتظر حكمك. افتح الملف الذي أرسلته الأسرة.</p>'
  }</section>`;
}
async function rtReply() {
  const ticket = requireAdult(),
    p = student(),
    word = rtWord(p.id);
  if (!word) throw Error('لا كلمة تبادل محفوظة لهذه الأسرة. افتح ملفها أولًا.');
  const ids = rtReplies(p.id).map(e => e.id);
  if (!ids.length) throw Error('لا أحكام جديدة للإرسال.');
  const blob = await rtSealed('review', ids, word, ticket);
  offerDownload(blob, `rafiq-teacher-reply-${Date.now()}.rqpack`, '#rtReady');
  rtMarkSent(ids);
}
function bindRemoteTeacher() {
  const guard = fn => async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await fn(e);
    } catch (err) {
      if (err.name !== 'AbortError') toast(err.message || 'تعذر إتمام العملية.');
    } finally {
      if (b.isConnected) b.disabled = false;
    }
  };
  document.querySelectorAll('#rtLink').forEach(b => (b.onclick = () => rtPick('.rqteacher,application/json', rtOpenCard)));
  $('#rtOpen')?.addEventListener('click', () => rtPick('.rqpack,application/json,application/octet-stream', rtOpenFile));
  $('#rtSend')?.addEventListener('click', guard(rtSend));
  $('#rtReply')?.addEventListener('click', guard(rtReply));
  $('#rtResend')?.addEventListener(
    'click',
    guard(async () => {
      requireAdult();
      rtMarkSent(
        rtRecordings(state.activeStudentId).map(e => e.id),
        false
      );
      render();
      toast('كل ما لم يردّ عليه المعلم جاهز للإرسال من جديد.');
    })
  );
  $('#rtUnlink')?.addEventListener(
    'click',
    guard(async () => {
      requireAdult();
      const sid = state.activeStudentId,
        exchange = { ...(securityConfig.exchange || {}) };
      delete exchange[sid];
      await saveSecurity({ ...securityConfig, teachers: securityConfig.teachers.filter(t => t.studentId !== sid), exchange });
      render();
      toast('فُصل المعلم. أحكامه السابقة محفوظة، ولا تُحتسب موقّعة حتى يُربط من جديد.');
    })
  );
  $('#rtMyCard')?.addEventListener(
    'click',
    guard(async () => {
      requireAdult();
      const card = securityConfig.identity.card;
      offerDownload(
        new Blob([JSON.stringify(card)], { type: 'application/json' }),
        `rafiq-teacher-card-${card.fingerprint.slice(0, 12)}.rqteacher`,
        '#rtReady'
      );
      toast('أرسل البطاقة إلى الأسرة، ثم طابقا البصمة هاتفيًا.');
    })
  );
  document.querySelectorAll('[data-rt-student]').forEach(
    b =>
      (b.onclick = guard(async () => {
        if (b.dataset.rtStudent !== state.activeStudentId) await switchStudent(b.dataset.rtStudent);
      }))
  );
  document.querySelectorAll('[data-tvoice]').forEach(
    b =>
      (b.onclick = async () => {
        const m = rtCommentManager();
        try {
          if (rtCommentFor === b.dataset.tvoice) return void (await m.stop(true));
          if (rtCommentFor) await m.stop(false);
          await stopAllMedia(true);
          rtCommentFor = b.dataset.tvoice;
          await m.start({ sub: rtCommentFor });
        } catch (e) {
          rtCommentFor = null;
          toast(e.message || 'تعذر تسجيل التعليق.');
        }
      })
  );
  document.querySelectorAll('[data-teacher-judge]').forEach(
    b =>
      (b.onclick = guard(async () => {
        if (!recordingHeard(b.dataset.teacherJudge)) return toast('استمع إلى التسجيل أولًا، ولو بدايته، ثم احكم.'); /* build 28 */
        const box = b.closest('[data-tjudge-box]'),
          field = box.querySelector('input[name=marks]');
        if (rtCommentFor) await rtCommentManager().stop(true);
        await addTeacherJudgement(b.dataset.teacherJudge, b.dataset.recitation, box.querySelector('[data-tmemory]')?.value || '', {
          marks: field
            ? String(field.value || '')
                .split(',')
                .filter(Boolean)
                .map(Number)
            : undefined,
          note: box.querySelector('[data-tnote]').value
        });
        /* build 27 (review of build 26, U5): after a judgement the next recording is in view, ready to be heard */
        const next = document.querySelector('[data-rt-item]');
        if (next) {
          next.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
          next.querySelector('button')?.focus?.({ preventScroll: true });
        } else document.querySelector('#rtReply')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      }))
  );
}
