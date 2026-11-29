'use strict';
const $ = s => document.querySelector(s),
  esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const { APP, LIMIT, AUDIO_LIMIT, surahs } = RQ,
  kindNames = { reading: 'قراءة من المصحف', memorization: 'حفظ من الذاكرة', revision: 'مراجعة' },
  levels = { foundation: 'تأسيس', building: 'بناء', mastery: 'إتقان' };
let db,
  state = RQ.migrate(),
  quran = null,
  page = 'home',
  part = 30,
  ready = false,
  readerSurah = 112,
  readerFrom = 1,
  readerTo = 4,
  hiddenVerses = false,
  recordContext = null,
  downloadUrl = null,
  pendingPack = null,
  toastTimer,
  offlineReady = false,
  writeQueue = Promise.resolve();
const titles = {
  home: 'رحلتي اليوم',
  plan: 'الخطة',
  settings: 'الإعدادات',
  lesson: 'غرفة التعلم',
  reader: 'المصحف التعليمي',
  audio: 'الصوت والتنزيلات',
  library: 'خريطة السور',
  transfer: 'النسخ الاحتياطي',
  follow: 'المتابعة والتقييم',
  students: 'ملفات الطلاب',
  about: 'عن التطبيق وحسابي',
  verify: 'مطابقة المصحف',
  activities: 'استراحة مفيدة',
  voiceMushaf: 'مصحفي بصوتي',
  voices: 'أصوات البيت',
  witness: 'يسمعني أحد الكبار',
  basair: 'بصائر',
  live: 'تسميع مباشر'
};
const student = () => state.students.find(s => s.id === state.activeStudentId),
  events = t => state.events.filter(e => e.type === t && e.studentId === state.activeStudentId),
  lastAssignment = () => events('assignment').at(-1);
const DEFAULT_TASK = {
  surah: 'الإخلاص',
  range: 'السورة كاملة',
  fromAyah: 1,
  toAyah: 4,
  note: 'تدريب تمهيدي؛ يمكنك طلب تكليف مناسب من المعلم.'
};
// Owner decision (2 Nov 2026): the current task moves on by itself (RQJourney.currentTask). A surah is done when it is known («أحفظها من قبل»), certified or
// ready, or the child's own memorization recordings cover all of it; the teacher's task is finished when its recordings cover its range or its surah is known.
let taskCache = null;
function currentTask() {
  const sid = state.activeStudentId,
    day = typeof localDay === 'function' ? localDay() : '';
  if (
    taskCache &&
    taskCache.events === state.events &&
    taskCache.students === state.students /* a new pick */ &&
    taskCache.authority === state.reviewAuthority /* a judgement accepted or rejected changes what is known (N-A19-03) */ &&
    taskCache.sid === sid &&
    taskCache.day === day &&
    taskCache.mushaf === (typeof mushaf !== 'undefined' ? mushaf : null) &&
    taskCache.comp === (typeof companionStamp === 'function' ? companionStamp(sid) : '')
  )
    return taskCache.value;
  const last = lastAssignment(),
    m = typeof mushaf !== 'undefined' ? mushaf : null;
  let value;
  if (!m?.words || typeof RQRevision === 'undefined') value = last ? { payload: last.payload, id: last.id, auto: false } : null;
  else {
    const prior = RQRevision.priorRecitals(state, sid),
      subs = state.events.filter(
        e =>
          e.type === 'submission' &&
          e.studentId === sid &&
          e.payload.kind === 'memorization' &&
          !e.payload.reviewOf &&
          !e.payload.purpose &&
          e.payload.study
      ),
      ready = new Set(
        RQMushaf.completedSurahs(
          m,
          surahs,
          state.events,
          sid,
          id => RQ.latestReview(state, id),
          typeof witnessReview === 'function' ? witnessReview : undefined
        ).map(c => c.surah.id)
      );
    /* build 28: a surah the adults declared known counts as known «من قبل» (it opens the path after it); its certificate still asks for its recital */
    const declared = new Set((state.students.find(p => p.id === sid)?.declared || []).map(id => surahs.find(x => x.id === id)?.name)),
      known = name => prior.get(name)?.status === 'known' || declared.has(name),
      covers = (surahId, list, from, to) => {
        const words = m.words.filter(w => w[1] === surahId && w[2] >= from && w[2] <= to && !RQMushaf.isMarker(w)).map(w => w[0]),
          hit = new Set();
        for (const s of list) for (let w = s.payload.study.fromWord; w <= s.payload.study.toWord; w++) hit.add(w);
        return words.length > 0 && words.every(w => hit.has(w));
      };
    const isDone = id => {
      const s = surahs.find(x => x.id === id);
      return (
        !!s &&
        (known(s.name) ||
          ready.has(id) ||
          covers(
            id,
            subs.filter(e => e.payload.surah === s.name),
            1,
            s.count
          ))
      );
    };
    /* the mastery gate (owner decision, 10 Nov 2026): passed = recited whole and the recital judged recited from memory, or known «من قبل».
       Review of build 5 (ح1): the gate asks for memorization only; the certificate also asks for a correct recitation. */
    const certified = new Set(
        RQMushaf.completedSurahs(
          m,
          surahs,
          state.events,
          sid,
          id => RQ.latestReview(state, id),
          typeof witnessReview === 'function' ? witnessReview : undefined
        )
          .filter(c => c.status === 'certified' || c.status === 'memorized' || c.status === 'provisional')
          .map(c => c.surah.id)
      ),
      isPassed = id => {
        const s = surahs.find(x => x.id === id);
        return !!s && (known(s.name) || certified.has(id));
      };
    const recitalPending = id => {
      const s = surahs.find(x => x.id === id);
      return (
        !!s &&
        state.events.some(
          e =>
            e.type === 'submission' &&
            e.studentId === sid &&
            e.payload.purpose === 'surah-recital' &&
            e.payload.surah === s.name &&
            !RQ.latestReview(state, e.id)
        )
      );
    };
    let finished = !last;
    if (last && last.payload.kind !== 'reading') {
      const s = surahs.find(x => x.name === last.payload.surah),
        kind = last.payload.kind || 'memorization',
        own = state.events.filter(
          e =>
            e.type === 'submission' &&
            e.studentId === sid &&
            (e.payload.kind || 'memorization') === kind /* a revision task is finished by revision recordings (N-A19-01) */ &&
            !e.payload.reviewOf &&
            !e.payload.purpose &&
            e.payload.study &&
            (e.payload.assignmentId || '') === last.id &&
            e.payload.surah === last.payload.surah
        );
      finished = !!s && (known(s.name) || covers(s.id, own, last.payload.fromAyah || 1, last.payload.toAyah || s.count));
    }
    const pick = state.students.find(p => p.id === sid)?.chosenTask || null,
      ps =
        pick &&
        surahs.find(
          x => x.id === pick.surah
        ); /* the child's own pick (owner decision, 9 Nov 2026): finished when known or his recordings cover it from the chosen ayah */
    const chosen = ps
      ? {
          ...pick,
          finished:
            known(ps.name) ||
            covers(
              ps.id,
              subs.filter(e => e.payload.surah === ps.name),
              pick.fromAyah || 1,
              ps.count
            )
        }
      : null;
    /* build 8: the three-day grace of build 6 is gone — no new surah opens while recitals wait for whoever hears the child; his day is review */
    /* build 30 (وضع المرافقة): a device linked to the teacher's dashboard takes today's passage from it; the app's own plan steps aside */
    const comp =
      typeof companionTask === 'function'
        ? companionTask(sid, (surahId, from, to, taskIdOf) => {
            const s = surahs.find(x => x.id === surahId);
            return (
              !!s &&
              covers(
                surahId,
                subs.filter(e => e.payload.surah === s.name && (e.payload.assignmentId || '') === taskIdOf),
                from,
                to
              )
            );
          })
        : null;
    value = comp || RQJourney.currentTask({ last, lastFinished: finished, isDone, isPassed, recitalPending, surahs, chosen });
  }
  taskCache = {
    events: state.events,
    students: state.students,
    authority: state.reviewAuthority,
    sid,
    day,
    mushaf: m,
    comp: typeof companionStamp === 'function' ? companionStamp(sid) : '',
    value
  };
  return value;
}
const assignment = () => currentTask()?.payload || DEFAULT_TASK,
  taskId = () => currentTask()?.id || '';
const reviewFor = id => RQ.latestReview(state, id)?.payload;
// A04 (0.43): every way of changing the child goes through one step — lock signing (W15), stop media, then switch, so an unlocked signature never follows another child.
/* In the child's space a child picks himself from «من أنا؟» with no adult ticket; the save guard (guardLocalUpdate) allows only that change there. */
let whoPending = false;
async function switchStudent(
  sid,
  { ticket = isChildView() ? undefined : requireAdult(), change = s => ({ ...s, activeStudentId: sid }) } = {}
) {
  if (typeof lockSigning === 'function') lockSigning();
  await stopAllMedia(true);
  await updateSettings(change, ticket);
  await loadRecordingDrafts();
  const b = student().bookmark;
  if (b) {
    readerSurah = b.surah;
    readerFrom = b.from;
    readerTo = b.to;
  }
  render();
}
// A09 (0.43): an adult can delete one child's file on this device: profile, recordings, judgements, assignments and drafts.
// It is the only path that removes saved records (RQStorage.purge); copies already sent to a teacher or saved in a backup are not withdrawn.
function studentFootprint(sid) {
  const ev = state.events.filter(e => e.studentId === sid),
    n = t => ev.filter(e => e.type === t).length;
  return {
    total: ev.length,
    submissions: n('submission'),
    reviews: n('review'),
    assignments: n('assignment'),
    other: ev.length - n('submission') - n('review') - n('assignment'),
    draft: recordingDrafts.has(sid)
  };
}
function deleteStudentDialog(sid) {
  requireAdult();
  const s = state.students.find(x => x.id === sid);
  if (!s) return;
  const f = studentFootprint(sid);
  let d = document.querySelector('#deleteDialog');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'deleteDialog';
    d.setAttribute('aria-label', 'حذف ملف الطفل');
    document.body.append(d);
  }
  d.innerHTML = `<h2>حذف ملف «${esc(s.name)}»</h2><p>يُحذف من هذا الجهاز نهائيًا:</p><ul><li>ملف الطفل واسمه</li>${f.submissions ? `<li>${RQ.plural(f.submissions, 'تسجيل واحد', 'تسجيلان', 'تسجيلات', 'تسجيلًا')}</li>` : ''}${f.reviews ? `<li>${RQ.plural(f.reviews, 'تقييم واحد', 'تقييمان', 'تقييمات', 'تقييمًا')}</li>` : ''}${f.assignments ? `<li>${RQ.plural(f.assignments, 'تكليف واحد', 'تكليفان', 'تكليفات', 'تكليفًا')}</li>` : ''}${f.other ? `<li>${RQ.plural(f.other, 'سجل آخر', 'سجلان آخران', 'سجلات أخرى', 'سجلًا آخر')}</li>` : ''}${f.draft ? '<li>المسودة الصوتية غير المحفوظة</li>' : ''}<li>توقيتات الكلمات التي ضبطتموها لتسجيلاته</li></ul><p>يبقى: أصوات البيت (للأسرة كلها)، وتوقيت كلمات العوسي، والتلاوات المنزّلة، والسجلات المتضررة التي تعذّرت قراءتها فلا يُعرف صاحبها. وإن صار أحدها مقروءًا لاحقًا وكان لهذا الطفل، لا يعود.</p><p class="note">لا يمكن التراجع. ما أُرسل إلى معلم أو حُفظ في نسخة احتياطية لا يُسحب، واستعادة نسخة قديمة تعيده. احفظ نسخة احتياطية أولًا إن أردت الاحتفاظ به.</p><label class="field">اكتب اسم الطفل للتأكيد<input id="deleteConfirmName" autocomplete="off" maxlength="60"></label><p role="alert" id="deleteError"></p><div class="actions"><button class="btn danger" id="confirmDeleteStudent" disabled>حذف نهائي</button> <button class="btn outline" id="cancelDeleteStudent" type="button">إلغاء</button></div>`;
  const input = d.querySelector('#deleteConfirmName'),
    go = d.querySelector('#confirmDeleteStudent');
  input.oninput = () => {
    go.disabled = input.value.trim() !== s.name.trim();
  };
  d.querySelector('#cancelDeleteStudent').onclick = () => d.close();
  go.onclick = async () => {
    go.disabled = true;
    try {
      await deleteStudent(sid);
      d.close();
      toast('حُذف ملف «' + s.name + '» من هذا الجهاز.');
    } catch (error) {
      d.querySelector('#deleteError').textContent = error.message;
      go.disabled = false;
    }
  };
  d.showModal();
  input.focus();
}
async function deleteStudent(sid) {
  const ticket = requireAdult();
  if (!state.students.some(x => x.id === sid)) throw Error('الملف غير موجود.');
  if (typeof lockSigning === 'function') lockSigning();
  await stopAllMedia(true);
  const p = writeQueue.then(async () => {
    if (accountLeaving) throw Error('أُغلق الحساب؛ أعد الدخول.');
    const next = await RQStorage.purge(
      db,
      sid,
      (latest, extra) => {
        checkStoredAccess(extra.get('adult-access-v1'));
        checkAdultTicket(ticket);
        const removed = latest.events.filter(e => e.studentId === sid).map(e => e.id);
        let students = latest.students.filter(x => x.id !== sid);
        if (!students.length) students = [{ id: uid(), name: 'طالب جديد', age: 8, level: 'foundation' }];
        const active =
          latest.activeStudentId === sid || !students.some(x => x.id === latest.activeStudentId) ? students[0].id : latest.activeStudentId;
        return {
          next: { ...latest, role: state.role, students, activeStudentId: active, events: latest.events.filter(e => e.studentId !== sid) },
          removed,
          deletes: ['draft:' + sid, 'partial:' + sid]
        };
      },
      { keys: ['adult-access-v1'] }
    );
    state = await reconcileAuthority(next);
  });
  writeQueue = p.catch(() => {});
  await p;
  recordingDrafts.delete(sid);
  await loadRecordingDrafts();
  render();
}
// A03 (0.43, after the external audit): during a cold task every page except these two counts as help once the child leaves it,
// so a page or activity added later can never leak the text silently (the old list named the revealing pages and missed «activities»).
const COLD_SAFE_PAGES = Object.freeze(['home', 'lesson']);
// A01: badges, certificate buttons and the surah certificate share one rule (RQMushaf.certifies; RQLearning.mastered for reading).
function certifiesSub(s, r) {
  if (!s || r?.result !== 'approved') return false;
  return s.payload.kind === 'reading' ? RQLearning.mastered(r, 'reading') : RQMushaf.certifies(s, { payload: r, studentId: s.studentId });
}
// A review that arrived but is not yet trusted: the teacher's words are shown to the child; approval, certificate and the voice mushaf still wait for trust.
const pendingReviewFor = id => {
  const s = state.events.find(e => e.id === id && e.type === 'submission');
  return RQ.sortEvents
    ? RQ.sortEvents(
        state.events.filter(e => e.type === 'review' && e.payload.submissionId === id && (!s || e.studentId === s.studentId))
      ).at(-1)?.payload
    : state.events.filter(e => e.type === 'review' && e.payload.submissionId === id && (!s || e.studentId === s.studentId)).at(-1)?.payload;
};
const localDay = (date = new Date()) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = n => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localDay(d);
};
// Parser errors arrive in English from the engine; the family sees one Arabic sentence instead (review 0.37).
function friendlyError(e, fallback = 'تعذرت العملية.') {
  if (e?.name === 'SyntaxError' || e instanceof SyntaxError)
    return 'الملف أو الرمز ليس من رفيق القرآن أو تلف أثناء النقل؛ تعذرت قراءة محتواه.';
  if (typeof e?.message === 'string' && NETWORK_ENGLISH.test(e.message.trim()))
    return 'تعذر التنزيل: تحقق من اتصال الإنترنت ثم أعد المحاولة.';
  return e?.message || fallback;
}
const fmt = n => Number(n).toLocaleString('ar-EG'),
  // Arabic number agreement (review 0.37: «١ سطور», «٣ سجل جديد», «١ يوم مسجل»): 1 and 2 have their own forms, 3–10 take the plural, 11–99 the accusative singular.
  AR_NOUNS = {
    line: ['سطر واحد', 'سطران', 'أسطر', 'سطرًا', 'سطر'],
    record: ['سجل واحد', 'سجلان', 'سجلات', 'سجلًا', 'سجل'],
    year: ['سنة واحدة', 'سنتان', 'سنوات', 'سنة', 'سنة'],
    place: ['موضع واحد', 'موضعين', 'مواضع', 'موضعًا', 'موضع'],
    surah: ['سورة واحدة', 'سورتان', 'سور', 'سورة', 'سورة'],
    day: ['يوم واحد', 'يومان', 'أيام', 'يومًا', 'يوم'],
    file: ['ملف واحد', 'ملفان', 'ملفات', 'ملفًا', 'ملف'],
    student: ['طالب واحد', 'طالبان', 'طلاب', 'طالبًا', 'طالب'],
    minute: ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة', 'دقيقة'],
    recording: ['تسجيل واحد', 'تسجيلان', 'تسجيلات', 'تسجيلًا', 'تسجيل']
  },
  countAr = (n, noun) => {
    const f = AR_NOUNS[noun];
    n = Number(n);
    if (n === 1) return f[0];
    if (n === 2) return f[1];
    const m = n % 100;
    return fmt(n) + ' ' + (n === 0 || (m >= 3 && m <= 10) ? f[2] : m === 0 || m === 1 || m === 2 ? f[4] : f[3]);
  },
  size = n =>
    n < 1024 * 1024
      ? `${fmt(Math.ceil(n / 1024))} كيلوبايت`
      : `${(n / (1024 * 1024)).toLocaleString('ar-EG', { maximumFractionDigits: 1 })} ميغابايت`;
/* build 29 (cold review of build 28): the browser's own network messages are English («Failed to fetch»); the child and the parent read Arabic */
const NETWORK_ENGLISH =
  /^(Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed|Network request failed|The network connection was lost\.?)$/i;
function toast(s) {
  if (typeof s === 'string' && NETWORK_ENGLISH.test(s.trim())) s = 'تعذر التنزيل: تحقق من اتصال الإنترنت ثم أعد المحاولة.';
  clearTimeout(toastTimer);
  $('#toast').textContent = s;
  $('#toast').style.display = 'block';
  toastTimer = setTimeout(() => ($('#toast').style.display = 'none'), 6000);
}
function update(fn, ticket, { full = false, signal } = {}) {
  const p = writeQueue.then(async () => {
    if (accountLeaving) throw Error('أُغلق الحساب؛ أعد الدخول.');
    const next = await RQStorage.change(
      db,
      (latest, extra) => {
        checkStoredAccess(extra.get('adult-access-v1'));
        if (ticket !== undefined) checkAdultTicket(ticket);
        const before = { ...latest, role: state.role, activeStudentId: state.activeStudentId },
          after = fn(before);
        guardLocalUpdate(before, after);
        return { next: after };
      },
      { keys: ['adult-access-v1'], cache: full ? undefined : state.events, view: !full, signal }
    );
    state = await reconcileAuthority(next);
    if (adultLocked()) {
      state.role = 'student';
      adultView = false;
    }
  });
  writeQueue = p.catch(() => {});
  return p;
}
function updateSettings(fn, ticket) {
  const p = writeQueue.then(async () => {
    if (accountLeaving) throw Error('أُغلق الحساب؛ أعد الدخول.');
    const result = await RQStorage.settings(
      db,
      state.events,
      (latest, extra) => {
        checkStoredAccess(extra.get('adult-access-v1'));
        if (ticket !== undefined) checkAdultTicket(ticket);
        const before = { ...latest, role: state.role, activeStudentId: state.activeStudentId },
          after = fn(before);
        guardLocalUpdate(before, after);
        return { next: after };
      },
      { keys: ['adult-access-v1'] }
    );
    state = result.reusedEvents ? { ...result.state, reviewAuthority: state.reviewAuthority } : await reconcileAuthority(result.state);
    if (adultLocked()) {
      state.role = 'student';
      adultView = false;
    }
  });
  writeQueue = p.catch(() => {});
  return p;
}

async function add(type, payload, sid = state.activeStudentId) {
  if (type === 'review' && runtimeAccount?.role !== 'teacher')
    throw Error('التقييم الموقّع متاح في حساب المعلم؛ في حساب الأسرة استعمل حكم الأسرة.');
  if (type === 'assignment' && !['teacher', 'family'].includes(runtimeAccount?.role))
    throw Error('إضافة التكليف متاحة لحساب المعلم أو الأسرة.');
  const ticket = ['review', 'assignment'].includes(type) ? requireAdult() : undefined;
  assertClock();
  let e = { id: uid(), type, studentId: sid, createdAt: new Date().toISOString(), payload };
  if (type === 'review') {
    if (
      payload.recallEvidence === 'cold-recording' &&
      state.events.find(x => x.id === payload.submissionId)?.payload?.retrievalEvidence?.phase !== 'cold-recall'
    )
      throw Error('«التسميع البارد» يخص تسجيلًا سُجّل قبل أي مساعدة؛ هذا التسجيل ليس كذلك.');
    RQLearning.validateAssessment(payload, state.events.find(s => s.id === payload.submissionId)?.payload.kind);
    if (!signingIdentity) throw Error('افتح هوية التوقيع من تبادل الملفات قبل حفظ تقييم موثق.');
    if (signingIdentity)
      e = await RQTrust.signReview(
        e,
        await RQStorage.resolveEvent(
          db,
          state.events.find(s => s.id === payload.submissionId)
        ),
        signingIdentity
      );
  }
  RQ.validateEvent(e);
  validateStudyPayload(payload);
  await update(s => ({ ...s, events: RQ.sortEvents([...s.events, e]) }), ticket);
  render();
  return e;
}
// Father-teacher path (owner decision 0.39): three buttons, no signature, counted only in this family account. «سمّعها من حفظه» is an adult watching the first attempt.
// Adaptive, not a fixed appointment (0.41 review: a manual date on a long surah reserved its words and took the surah out of review): 'again' brings it back tomorrow, 'effort' within three days, both inside the minutes plan.
// Review of build 5 (ح1, owner decision 10 Nov 2026): «سمّعها من حفظه» witnesses memorization only. A second question asks about the recitation itself;
// only «صحيحة بلا أخطاء» records full accuracy and fluency and so can certify the surah. Until it is answered nothing is said about tajweed (0 = not assessed).
const FAMILY_JUDGEMENTS = {
  'by-heart': {
    label: '✓ سمّعها من حفظه',
    result: 'practice',
    recall: 3,
    accuracy: 0,
    fluency: 0,
    progress: 'improving',
    evidence: 'observed-first'
  },
  'little-help': {
    label: '◐ بمساعدة قليلة',
    result: 'practice',
    recall: 2,
    accuracy: 2,
    fluency: 2,
    progress: 'improving',
    evidence: 'observed-first'
  },
  again: {
    label: '↻ نعيدها غدًا',
    result: 'practice',
    recall: 1,
    accuracy: 1,
    fluency: 1,
    progress: 'practice',
    evidence: 'observed-first'
  }
};
const FAMILY_RECITATION = {
  correct: { label: 'صحيحة بلا أخطاء', result: 'approved', accuracy: 3, fluency: 3, progress: 'mastered' },
  mistakes: { label: 'فيها أخطاء في النطق أو الأحكام', result: 'practice', accuracy: 2, fluency: 2, progress: 'improving' },
  unchecked: { label: 'لم أنتبه لها', result: 'practice', accuracy: 0, fluency: 0, progress: 'improving' }
};
/* the recitation answer of a family judgement; a by-heart judgement saved before build 6 recorded full marks, so it reads as «correct» */
const familyRecitationOf = p =>
  p?.by !== 'family' || p.familyJudgement !== 'by-heart' ? null : p.familyRecitation || (p.result === 'approved' ? 'correct' : 'unchecked');
/* Build 8 (owner decision, 10 Nov 2026): the teacher or sheikh who hears the child is the reference, the father a fallback. The teacher hears him
   outside the app, so the family enters her judgement and says so («من سمعه؟»); such a judgement is not replaced by the family's own. Whoever judges
   may also tap the words he stumbled on: they show to the child and feed «مواضعي الصعبة». */
const judgeSourceDefault = () => {
  try {
    const v = localStorage.getItem('rq-judge-source') || 'family',
      at = +localStorage.getItem('rq-judge-source-at') || 0;
    /* build 29 (cold review of build 28): a named teacher is remembered for one sitting (6 hours); after that «من سمعه؟» starts at the family again,
       so a parent's judgement the next day is not written in the sheikh's name */
    if (v !== 'family' && Date.now() - at > 6 * 3600000) return 'family';
    if (v === 'family' || v === 'teacher') return v;
    const h = JSON.parse(v);
    return h && typeof h.name === 'string' && ['teacher', 'mujaz'].includes(h.rank) ? { name: h.name, rank: h.rank } : 'family';
  } catch {
    return 'family';
  }
};
/* Build 9: the teachers and sheikhs this family has named in its judgements, newest first — the list «من سمعه؟» offers. Nothing is kept beside the records. */
/* owner, 10 Nov 2026: whoever approves the correctness of a recitation is, as a rule, a holder of an ijazah; «غير مجاز» stays so that what is written is true */
const HEARER_RANKS = { mujaz: 'مجاز (شيخ أو معلم أو معلمة)', teacher: 'غير مجاز' };
function knownHearers() {
  const seen = new Map();
  for (let i = state.events.length - 1; i >= 0; i--) {
    const h = state.events[i].type === 'review' ? state.events[i].payload.heardBy : null;
    if (h && !seen.has(h.name + '|' + h.rank)) seen.set(h.name + '|' + h.rank, { name: h.name, rank: h.rank });
  }
  return [...seen.values()].slice(0, 12);
}
const hearerLabel = h => esc(h.name) + (h.rank === 'mujaz' ? ' (مجاز)' : ' (غير مجاز)');
/* What a recording's approval says about who approved it: 'signed' (a teacher's own signed review), 'mujaz', 'teacher' (named or not, entered by the family), 'family'. */
function approvalLine(p, signed = false) {
  if (signed || p?.by !== 'family') return 'اعتمده معلم بتوقيعه';
  if (p.familyRelay !== 'teacher') return 'اعتمده الأهل';
  return (p.heardBy ? 'اعتمده: ' + hearerLabel(p.heardBy) : 'اعتمده معلم لم يُكتب اسمه') + ' · كما أدخلته الأسرة';
}
async function addFamilyJudgement(submissionId, judgement, recitation, { relay, marks, heardBy } = {}) {
  if (runtimeAccount?.role !== 'family') throw Error('حكم الأسرة متاح في حساب الأسرة.');
  const ticket = requireAdult(),
    sub = state.events.find(e => e.id === submissionId && e.type === 'submission'),
    last = RQ.latestReview(state, submissionId);
  if (sub?.pruned !== undefined) throw Error('حُذف صوت هذا التسجيل، فلا يُحكم عليه من جديد.'); /* build 19 */
  if (judgement === 'by-heart' && recitation === undefined) recitation = familyRecitationOf(last?.payload) || 'unchecked';
  if (judgement !== 'by-heart') recitation = undefined;
  const base = FAMILY_JUDGEMENTS[judgement],
    rec = recitation === undefined ? null : FAMILY_RECITATION[recitation];
  if (!base || !sub || (judgement === 'by-heart' && !rec)) throw Error('اختر تسجيلًا صالحًا.');
  assertClock();
  /* reading has no recall to witness: «من حفظه» on a reading task says nothing, so it takes the recitation answer alone */
  const j = rec ? { ...base, ...rec } : base;
  if (relay === undefined) relay = last?.payload.by === 'family' ? last.payload.familyRelay : undefined;
  if (relay !== 'teacher') relay = undefined;
  if (relay && heardBy === undefined) heardBy = last?.payload.by === 'family' ? last.payload.heardBy : undefined;
  if (!relay || !heardBy) heardBy = undefined;
  else heardBy = { name: cleanName(heardBy.name).slice(0, 60), rank: heardBy.rank === 'mujaz' ? 'mujaz' : 'teacher' };
  if (heardBy && !heardBy.name) throw Error('اكتب اسم من سمعه.');
  if (marks === undefined) marks = last?.payload.by === 'family' ? last.payload.marks : undefined;
  marks = Array.isArray(marks) && marks.length ? [...new Set(marks)].sort((a, b) => a - b) : undefined;
  const voice =
    j.accuracy === 3 &&
    j.fluency === 3 &&
    sub.payload.audio &&
    typeof mushaf !== 'undefined' &&
    mushaf &&
    typeof RQVoiceMushaf !== 'undefined' &&
    RQVoiceMushaf.scope(
      sub.payload,
      mushaf,
      surahs.find(x => x.name === sub.payload.surah)
    )
      ? 'approved-recording'
      : 'excluded';
  if (last?.payload.by === 'family' && last.payload.familyRelay === 'teacher' && !relay)
    throw Error('حكمت عليه المعلمة، وحكمها هو المرجع. لتعديله اختر «المعلمة أو الشيخ» في «من سمعه؟».');
  if (
    last?.payload.by === 'family' &&
    last.payload.familyJudgement === judgement &&
    familyRecitationOf(last.payload) === (recitation ?? null) &&
    (last.payload.familyRelay || undefined) === relay &&
    RQ.canonical(last.payload.heardBy || null) === RQ.canonical(heardBy || null) &&
    (last.payload.voiceMushaf || 'excluded') === voice /* an approval from before build 9 may be entered again to admit the recording */ &&
    RQ.canonical(last.payload.marks || []) === RQ.canonical(marks || [])
  ) {
    toast('هذا هو حكمك الحالي على التسجيل.');
    return last;
  }
  const payload = {
    submissionId,
    kind: sub.payload.kind,
    result: j.result,
    note: '',
    nextDate: '',
    scheduleMode: 'adaptive-v1',
    criteria:
      sub.payload.kind === 'reading'
        ? { accuracy: j.accuracy, fluency: j.fluency }
        : { accuracy: j.accuracy, fluency: j.fluency, recall: j.recall },
    recallEvidence: sub.payload.kind === 'reading' ? 'not-assessed' : j.evidence,
    progress: j.progress,
    starOne: relay ? (heardBy ? 'سمعه: ' + heardBy.name : 'سمعته المعلمة') : 'سمعه أحد الكبار في البيت',
    starTwo: judgement === 'by-heart' ? (j.result === 'approved' ? 'سمّع من حفظه وتلاوته صحيحة' : 'سمّع من حفظه') : 'حاول بنفسه',
    nextStep:
      judgement === 'by-heart'
        ? recitation === 'mistakes'
          ? 'نصحح مواضع التلاوة مع الشيخ'
          : 'نراجعه في دورة السور'
        : judgement === 'again'
          ? 'نعيده غدًا بعد الاستماع إلى الشيخ'
          : 'نراجع المواضع التي احتاج فيها مساعدة',
    by: 'family',
    familyJudgement: judgement,
    ...(recitation ? { familyRecitation: recitation } : {}),
    ...(relay ? { familyRelay: relay } : {}),
    ...(heardBy ? { heardBy } : {}),
    ...(marks ? { marks } : {}),
    familyAccount: runtimeAccount.id,
    /* Build 9 (owner: «كالشهادة»): the recording enters the child's voice mushaf on the same terms as the certificate — recited from memory and the
       recitation judged correct — when it covers whole ayat and has its audio. Until build 8 every family judgement was kept out. */
    voiceMushaf: voice
  };
  RQLearning.validateAssessment(payload, sub.payload.kind);
  const e = { id: uid(), type: 'review', studentId: sub.studentId, createdAt: new Date().toISOString(), payload };
  RQ.validateEvent(e);
  validateStudyPayload(payload);
  await addFamilyOwn([e.id]);
  await update(s => ({ ...s, events: RQ.sortEvents([...s.events, e]) }), ticket);
  state = await reconcileAuthority(state);
  try {
    localStorage.setItem('rq-judge-source', relay ? (heardBy ? JSON.stringify(heardBy) : 'teacher') : 'family');
    localStorage.setItem('rq-judge-source-at', String(Date.now()));
  } catch {}
  render();
  toast(
    judgement !== 'by-heart'
      ? relay
        ? 'حُفظ حكم المعلمة. تعود في موعدها.'
        : 'حُفظ حكم الأسرة. تعود في موعدها.'
      : recitation === 'correct'
        ? 'حُفظ: سمّعها من حفظه وتلاوته صحيحة.'
        : 'حُفظ: سمّعها من حفظه. وكيف كانت تلاوته؟'
  );
  return e;
}
function familyJudgeLabel(p) {
  const j = FAMILY_JUDGEMENTS[p?.familyJudgement]?.label || '',
    r = familyRecitationOf(p);
  return (
    (r && r !== 'unchecked' ? j + ' · التلاوة: ' + FAMILY_RECITATION[r].label : j) +
    (p?.marks?.length ? ' · ' + countAr(p.marks.length, 'place') + ' معلَّمة' : '')
  );
}
const familyJudgeWho = p =>
  p?.familyRelay === 'teacher'
    ? p.heardBy
      ? 'حكم ' + hearerLabel(p.heardBy) + ' (أدخله الأهل)'
      : 'حكم المعلمة (أدخله الأهل)'
    : 'حكم الأسرة';
function bindMarkWords(root) {
  root.querySelectorAll('.mark-word').forEach(
    b =>
      (b.onclick = () => {
        b.classList.toggle('marked');
        b.setAttribute('aria-pressed', b.classList.contains('marked'));
        const f = b.closest('fieldset');
        f.querySelector('input[name=marks]').value = [...f.querySelectorAll('.mark-word.marked')].map(x => x.dataset.mark).join(',');
      })
  );
}
document.addEventListener('change', e => {
  const s = e.target.closest?.('[data-judge-source]'),
    box = s?.closest('[data-judge-box]')?.querySelector('[data-judge-new]');
  if (box) box.hidden = s.value !== 'new';
});
function judgeExtras(el) {
  const box = el.closest('[data-judge-box]'),
    v = box?.querySelector('[data-judge-source]')?.value || 'family';
  let heardBy = null;
  if (v === 'new') {
    const name = cleanName(box.querySelector('[data-hearer-name]').value).slice(0, 60);
    if (!name) throw Error('اكتب اسم من سمعه، أو اختر «بلا اسم».');
    heardBy = { name, rank: box.querySelector('[data-hearer-rank]').value === 'mujaz' ? 'mujaz' : 'teacher' };
  } else if (v.startsWith('h:')) heardBy = knownHearers()[+v.slice(2)] || null;
  return {
    relay: v === 'family' ? null : 'teacher',
    heardBy: v === 'family' ? undefined : heardBy,
    /* a marks field never opened leaves the saved marks as they are */
    marks: box?.querySelector('input[name=marks]')
      ? String(box.querySelector('input[name=marks]').value || '')
          .split(',')
          .filter(Boolean)
          .map(Number)
      : undefined
  };
}
function familyJudgeMarkup(s) {
  let r = RQ.latestReview(state, s.id),
    teacherRecitation = false;
  if (runtimeAccount?.role !== 'family' || state.role !== 'family') return '';
  if (s.pruned !== undefined) return '<p class="muted">حُذف صوته، فلا يُحكم عليه من جديد؛ يبقى حكمه الأخير.</p>'; /* build 19 */
  if (r && r.payload.by !== 'family') {
    /* build 11: the teacher judged the recitation on the recording; whether a direct recital was from memory is said by whoever heard it */
    if (!(s.payload.witnessed === true && s.payload.kind !== 'reading' && !(r.payload.criteria?.recall >= 1)))
      return '<p class="muted">حكم عليه المعلم؛ حكمه هو المعتمد.</p>';
    const w = witnessReview(s.id);
    r = w?.payload.by === 'family' ? w : null;
    teacherRecitation = true;
  }
  const rec = teacherRecitation ? null : familyRecitationOf(r?.payload),
    hearers = knownHearers(),
    want =
      r?.payload.by === 'family' ? (r.payload.familyRelay === 'teacher' ? r.payload.heardBy || 'teacher' : 'family') : judgeSourceDefault(),
    at = typeof want === 'object' ? hearers.findIndex(h => h.name === want.name && h.rank === want.rank) : -1,
    src = typeof want === 'object' ? (at >= 0 ? 'h:' + at : 'family') : want;
  return `<div class="family-judge" data-judge-box="${esc(s.id)}">${teacherRecitation ? '<p class="muted">حكم المعلم على تلاوته بتوقيعه. هذا سرد مباشر: الحفظ يشهد به من سمعه.</p>' : ''}<p class="muted">${r ? familyJudgeWho(r.payload) + ': ' + esc(familyJudgeLabel(r.payload)) + ' · يمكنك تحديثه' : 'هل سُمع؟ سجّل الحكم (بلا توقيع؛ يُحتسب في حساب الأسرة هذا فقط):'}</p><label class="field judge-source">من سمعه؟<select data-judge-source>${hearers.map((h, i) => `<option value="h:${i}"${src === 'h:' + i ? ' selected' : ''}>${hearerLabel(h)}</option>`).join('')}<option value="new">ملف معلم أو شيخ جديد…</option><option value="teacher"${src === 'teacher' ? ' selected' : ''}>المعلمة أو الشيخ (بلا اسم)</option><option value="family"${src === 'family' ? ' selected' : ''}>أنا (الأهل)</option></select></label><div class="judge-new" data-judge-new hidden><p><strong>ملف المعلم</strong> <span class="muted">يُكتب مرة واحدة، ثم تختاره عند كل حكم.</span></p><label class="field">اسمه كما يُكتب على الاعتماد<input data-hearer-name maxlength="60" autocomplete="off" placeholder="الشيخ أحمد، الأستاذة مريم"></label><label class="field">صفته<select data-hearer-rank>${Object.entries(
    HEARER_RANKS
  )
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join(
      ''
    )}</select></label><p class="muted">التطبيق يكتب ما تدخله ولا يتحقق منه. الإجازة يمنحها الشيخ نفسه؛ هذا وصف لمن سمع، لا إجازة للتسجيل.</p></div><details class="family-marks" data-marks-for="${esc(s.id)}"${r?.payload.by === 'family' && r.payload.marks?.length ? ' open' : ''}><summary>علّم الكلمات التي تعثر فيها</summary>${r?.payload.by === 'family' && r.payload.marks?.length ? wordMarksField(s, r.payload) : ''}${r?.payload.by === 'family' ? `<button type="button" class="btn outline" data-save-marks="${esc(s.id)}">احفظ العلامات</button>` : '<p class="muted">تُحفظ مع الحكم.</p>'}</details><div class="actions" role="group" aria-label="الحكم">${Object.entries(
    FAMILY_JUDGEMENTS
  )
    .map(([k, v]) => {
      const on = r?.payload.by === 'family' && r.payload.familyJudgement === k;
      return `<button type="button" class="btn ${on ? '' : 'outline'}" aria-pressed="${on}" data-family-judge="${esc(s.id)}" data-judgement="${k}">${on ? '● ' : ''}${v.label}</button>`;
    })
    .join('')}</div>${
    rec
      ? `<div class="family-recitation"><p><strong>وكيف كانت تلاوته؟</strong> <span class="muted">الشهادة لا تُمنح إلا مع «صحيحة بلا أخطاء».</span></p><div class="actions" role="group" aria-label="صحة التلاوة">${Object.entries(
          FAMILY_RECITATION
        )
          .map(
            ([k, v]) =>
              `<button type="button" class="btn ${rec === k ? '' : 'outline'}" aria-pressed="${rec === k}" data-family-judge="${esc(s.id)}" data-judgement="by-heart" data-recitation="${k}">${rec === k ? '● ' : ''}${v.label}</button>`
          )
          .join('')}</div></div>`
      : ''
  }${
    r?.payload.familyJudgement === 'by-heart' && s.payload.kind !== 'reading' && s.payload.witnessed !== true
      ? '<p class="muted provisional-note">تسجيل الطفل وحده: هذا حفظ مؤقت، يفتح له ما بعده. يثبت حين يسرد أمامك أو أمام الشيخ من «تسميع مباشر».</p>'
      : ''
  }</div>`;
}
function metrics() {
  const subs = events('submission');
  return {
    subs: subs.length,
    reading: subs.filter(s => s.payload.kind === 'reading' && RQLearning.mastered(reviewFor(s.id), s.payload.kind)).length,
    memorization: subs.filter(s => s.payload.kind !== 'reading' && RQLearning.mastered(reviewFor(s.id), s.payload.kind)).length,
    practice: events('practice').filter(e => !e.payload.retrieval).length
  };
}
function heading(title, desc) {
  return `<div class="page-heading"><div><h1>${esc(title)}</h1><div class="muted">${esc(desc)}</div></div><span class="badge">الإصدار ١٫٠</span></div>`;
}
function nav() {
  document.body.classList.toggle('child-mode', isChildView());
  $('#adultSpace').textContent = isChildView() ? 'مساحة الكبار' : 'العودة للطفل';
  $('#adultSpace').hidden = state.role !== 'student';
  document.querySelectorAll('.role-label').forEach(e => (e.hidden = isChildView()));
  if ($('#switchAccount')) $('#switchAccount').hidden = isChildView(); // Icons and child labels are keyed by page id, never by position in a filtered list (review 0.37: «undefined» in the child bar).
  /* Build 26 (owner, 14 Nov 2026): a few fixed doors per person, at the bottom of a phone; every page stays, reached from its door.
     The child: today, my mushaf, my attempts, a break. The family: today, the plan, the children, the settings. The teacher: who waits, my students,
     my account. A page outside the doors lights the door it belongs to. During the child's lesson the doors step aside (body.in-lesson). */
  const doors = isChildView()
      ? [
          ['home', 'اليوم', '◉'],
          ['voiceMushaf', 'مصحفي بصوتي', '۞'],
          ['follow', 'محاولاتي', '◎'],
          ['activities', 'استراحة', '✧']
        ]
      : runtimeAccount?.role === 'teacher'
        ? [
            ['home', 'من ينتظر', '◉'],
            ['students', 'طلابي', '♧'],
            ['settings', 'حسابي', '⚙']
          ]
        : [
            ['home', 'اليوم', '◉'],
            ['plan', 'الخطة', '▦'],
            ['students', 'الأطفال', '♧'],
            ['settings', 'الإعدادات', '⚙']
          ],
    owner = isChildView()
      ? { lesson: 'home', witness: 'activities', basair: 'home' }
      : {
          live: 'home',
          follow: 'students',
          voiceMushaf: 'students',
          lesson: 'plan',
          reader: 'plan',
          library: 'plan',
          transfer: 'settings',
          audio: 'settings',
          about: 'settings',
          verify: 'settings',
          voices: 'settings',
          activities: 'plan',
          witness: 'plan',
          basair: 'students'
        },
    here = owner[page] || page;
  document.body.classList.toggle('in-lesson', isChildView() && page === 'lesson');
  /* build 29 (cold review of build 28, ع5): the young child's lesson shows the step and its button first; the passage details, the daily amount and
     the step list stay out of his way, and the page opens on the step */
  document.body.classList.toggle('young-lesson', isChildView() && page === 'lesson' && typeof youngMode === 'function' && youngMode());
  $('#nav').innerHTML = doors
    .map(
      ([id, t, icon]) =>
        `<a href="#${id}" class="${here === id ? 'active' : ''}"${here === id ? ' aria-current="page"' : ''}><b aria-hidden="true">${icon}</b><span>${t}</span></a>`
    )
    .join('');
  $('#role').value = state.role;
  const none = onlyPlaceholder();
  $('#activeStudent').innerHTML = none
    ? `<option value="${esc(state.students[0].id)}" selected>${runtimeAccount?.role === 'teacher' ? 'لا طلاب بعد' : 'لم يُضف طفل بعد'}</option>`
    : shownStudents()
        .filter(s => !isChildView() || s.id === state.activeStudentId)
        .map(s => `<option value="${esc(s.id)}" ${s.id === state.activeStudentId ? 'selected' : ''}>${esc(s.name)}</option>`)
        .join('');
  $('#headerTitle').textContent = none ? runtimeAccount?.name || 'رفيق القرآن' : student().name;
}
/* build 28 (cold review of build 27, خ5): words about a child agree with the child — «بنت» reads in the feminine */
function gv(s, masc, fem) {
  return s?.gender === 'girl' ? fem : masc;
}
/* build 28 (cold review of build 27, خ1): an account is born with one empty profile («طالب جديد», no record) because the app always has a chosen
   child; until a real child (or a teacher's first student) exists it is never shown as a child */
let youngScrolledFor = '';
function onlyPlaceholder() {
  return state.students.length === 1 && emptyPlaceholder(state.students[0]);
}
const usedStudents = new WeakMap();
function emptyPlaceholder(s) {
  let used = usedStudents.get(state.events);
  if (!used) usedStudents.set(state.events, (used = new Set(state.events.map(e => e.studentId))));
  return s?.name === 'طالب جديد' && !used.has(s.id);
}
/* the children to offer: the empty first profile is left out as soon as a real child is there (after a restore or a family's file it stays stored,
   with nothing of its own, and is never offered) */
function shownStudents() {
  const real = state.students.filter(s => !emptyPlaceholder(s));
  return real.length ? real : state.students;
}
/* when the chosen child is that empty profile and real children exist, the view moves to a real one — for a teacher, the first with recordings waiting */
function settleActiveStudent() {
  if (!emptyPlaceholder(student())) return;
  const real = shownStudents();
  if (real[0] === student()) return;
  const waiting =
    typeof rtRecordings === 'function' && runtimeAccount?.role === 'teacher' ? real.find(s => rtRecordings(s.id).length) : null;
  state.activeStudentId = (waiting || real[0]).id;
}
/* Review 1.0 (10 Nov 2026): the adults' first screen answers one question: who is waiting to be heard? Each child with the number of his recordings
   no adult has judged yet; the current child's latest ones can be played and judged right here (the family's three buttons), the others are one tap away. */
/* Review 1.0 (10 Nov 2026): the first time a family account opens, it asks who the children are (name and age; the age sets the starting daily portion)
   instead of leaving a profile called «طالب جديد» aged 8. The first child keeps the id of that first profile. */
function needsSetup() {
  return (
    runtimeAccount?.role === 'family' &&
    state.role === 'family' &&
    state.students.length === 1 &&
    state.students[0].name === 'طالب جديد' &&
    !state.events.length
  );
}
/* Review of build 5 (ت2, م5): a name is plain text (no «<» or «>»), and an age entered now is remembered with its month so it grows by itself */
const thisMonth = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
function cleanName(v) {
  const name = String(v || '').trim();
  if (/[<>]/.test(name)) throw Error('اكتب الاسم حروفًا فقط، دون العلامتين < و >.');
  return name;
}
/* build 28 (cold review, ٥): what a child already knows, said once by the adults: the path's first surahs, from An-Nas upward, up to the one chosen
   (all of Juz ʿAmma, then Juz Tabarak from Al-Mulk). A known surah opens the path after it and goes to the child's «سور أحفظها من قبل» to be recited
   whole; the certificate is still given by that recital. */
function declaredPrefix(lastId) {
  const order = RQJourney.AUTO_ORDER,
    i = order.indexOf(lastId);
  return i < 0 ? [] : order.slice(0, i + 1);
}
function declaredOptions(current) {
  const order = RQJourney.AUTO_ORDER;
  return (
    `<option value="0">لا شيء بعد</option>` +
    order
      .map((id, i) => {
        const s = surahs.find(x => x.id === id),
          label =
            i === 0
              ? 'سورة الناس'
              : i === 36
                ? 'جزء عمّ كله (حتى النبأ)'
                : i === 47
                  ? 'الجزأين كاملين'
                  : i > 36
                    ? 'جزء عمّ، ومن تبارك حتى ' + s.name
                    : 'من الناس حتى ' + s.name;
        return `<option value="${id}" ${id === current ? 'selected' : ''}>${esc(label)}</option>`;
      })
      .join('')
  );
}
function setupRow(i) {
  return `<div class="form-grid setup-row"><label class="field">اسم الطفل${i ? '' : ' الأول'}<input name="childName" maxlength="60" autocomplete="off" ${i ? '' : 'required'}></label><label class="field">عمره<input name="childAge" type="number" inputmode="numeric" min="4" max="17" ${i ? '' : 'required'}></label><label class="field">ولد أم بنت؟<select name="childGender"><option value="boy">ولد</option><option value="girl">بنت</option></select></label><label class="field">يحفظ من قبل<select name="childKnown">${declaredOptions(0)}</select></label></div>`;
}
function setupMarkup() {
  if (!needsSetup()) return '';
  return `<section class="card setup" id="firstSetup"><h2>أهلًا بكم. من سيحفظ معنا؟</h2><p class="muted">اكتب اسم كل طفل وعمره. يكبر العمر وحده كل سنة، ويمكنك إضافة شهر الميلاد لاحقًا. لكل طفل ملفه ودرسه، ويمكنك التعديل لاحقًا من «ملفات الطلاب».</p><form id="setupForm"><div id="setupRows">${setupRow(0)}${setupRow(1)}${setupRow(2)}</div><div class="actions"><button class="btn outline" type="button" id="setupMore">＋ طفل آخر</button><button class="btn">حفظ والبدء</button></div></form></section>`;
}
function bindSetup() {
  const form = $('#setupForm');
  if (!form) return;
  $('#setupMore').onclick = () => {
    const rows = $('#setupRows');
    if (rows.children.length >= 8) return;
    rows.insertAdjacentHTML('beforeend', setupRow(rows.children.length));
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const names = [...form.querySelectorAll('[name=childName]')].map(x => x.value.trim()),
      month = thisMonth(),
      ages = [...form.querySelectorAll('[name=childAge]')].map(x => +x.value),
      genders = [...form.querySelectorAll('[name=childGender]')].map(x => x.value),
      knowns = [...form.querySelectorAll('[name=childKnown]')].map(x => +x.value || 0),
      first = state.students[0],
      list = [];
    try {
      for (let i = 0; i < names.length; i++) {
        if (!names[i]) continue;
        const s = {
          ...(list.length ? {} : first),
          id: list.length ? uid() : first.id,
          name: cleanName(names[i]),
          age: ages[i],
          ageAt: month,
          gender: genders[i] === 'girl' ? 'girl' : 'boy',
          ...(knowns[i] ? { declared: declaredPrefix(knowns[i]) } : {}),
          level: 'foundation'
        };
        RQ.validateStudent(s);
        if (list.some(x => x.name === s.name)) throw Error('اسمان متطابقان؛ ميّز بينهما.');
        list.push(s);
      }
      if (!list.length) throw Error('اكتب اسم طفل واحد على الأقل.');
      const ticket = requireAdult();
      await updateSettings(
        st => ({ ...st, students: list }) /* the first child keeps the first profile's id, so the active child does not change here */,
        ticket
      );
      render();
      toast(list.length > 1 ? 'حُفظت ملفات الأطفال. اختر الطفل من أعلى الصفحة.' : 'حُفظ ملف الطفل.');
    } catch (err) {
      toast(err.message);
    }
  };
}
/* build 23 (review N-FRESH-03): a recording whose sound was removed cannot be heard or judged again, so it never waits here, even when the judgement
   it had no longer counts (its teacher unlinked); the follow log says so where it is listed (prunedNote) */
function waitingSubs(sid) {
  return state.events
    .filter(e => e.type === 'submission' && e.studentId === sid && e.pruned === undefined && !RQ.latestReview(state, e.id))
    .sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt));
}
function waitingMarkup() {
  const rows = shownStudents().map(s => ({ s, subs: waitingSubs(s.id) })),
    total = rows.reduce((n, r) => n + r.subs.length, 0),
    family = runtimeAccount?.role === 'family' && state.role === 'family';
  /* build 27 (review of build 26, U4): the recordings that wait for a judgement come first, with their number; the live recital is its own card
     after them, for when the adult wants to hear the child now rather than judge what he recorded */
  const live = family
    ? `<section class="card live-door"><h2>تسميع مباشر</h2><p class="muted">${gv(student(), 'يسمّع', 'تسمّع')} أمامك والتطبيق يسجّل، ثم تحكم فورًا.</p>${typeof weekShow === 'function' && weekShow().due ? `<p class="note" id="weekDue">حان عرض الأسبوع لـ${esc(student().name)}: دروس ${weekDaysAr(weekShow().days)} لم تُسمَّع متصلةً بعد${weekShow().overdue ? '، ومنها ما مضى عليه أسبوع' : ''}. من «${gv(student(), 'أسمعه', 'أسمعها')} الآن».</p>` : ''}<p><a class="btn outline" href="#live" id="liveOpen">🎙 ${gv(student(), 'أسمعه', 'أسمعها')} الآن: تسميع مباشر</a></p></section>`
    : '';
  return `<section class="card waiting" id="waiting"><h2>${total ? `تسجيلات تحتاج حكمي: ${fmt(total)}` : 'تسجيلات تحتاج حكمي'}</h2>${total ? '' : '<p class="muted">لا تسجيلات تنتظر الآن. ما يسجّله الأطفال يظهر هنا.</p>'}${rows
    .map(({ s, subs }) => {
      const current = s.id === state.activeStudentId;
      if (!subs.length && !current) return '';
      return `<div class="waiting-child"><div class="section-title"><h3>${esc(s.name)} · ${subs.length ? RQ.plural(subs.length, 'تسجيل واحد ينتظر', 'تسجيلان ينتظران', 'تسجيلات تنتظر', 'تسجيلًا ينتظر') : 'لا شيء ينتظر'}</h3>${current ? '' : `<button class="btn outline" type="button" data-student="${esc(s.id)}">أسمع ${esc(s.name)} ←</button>`}</div>${
        current
          ? subs
              .slice(0, 5)
              .map(
                e =>
                  `<article class="waiting-item"><p><strong>سورة ${esc(e.payload.surah)}</strong> · ${esc(e.payload.range || '')}${e.payload.purpose === 'surah-recital' ? ' · السورة كاملة' : ''} <span class="muted">· ${esc(new Date(e.createdAt).toLocaleDateString('ar-EG-u-nu-arab', { weekday: 'long', day: 'numeric', month: 'long' }))}</span></p>${privateAudioButton()}<audio controls ${privateAudioAttrs('submission', e.id)}></audio>${family ? familyJudgeMarkup(e) : '<p><a class="btn outline" href="#follow">أقيّمه ←</a></p>'}</article>`
              )
              .join('') +
            (subs.length > 5 ? `<p><a href="#follow">وباقي التسجيلات (${fmt(subs.length - 5)}) في المتابعة والتقييم ←</a></p>` : '')
          : ''
      }</div>`;
    })
    .join('')}</section>${live}`;
}
/* Build 26 (owner, 14 Nov 2026): the adults' «اليوم». The first-run setup when it is due, then one notice (the most pressing; the others folded under
   it), then who waits to be heard, then where each child is today, and the door to the child's session. The plan, the teacher link and the
   settings have their own doors; nothing that was here is gone (see plan() and settingsPage()). */
/* build 28: remembered on this device once all the talqin files are saved (set by the download card in «الإعدادات») */
function talqinAllSaved() {
  try {
    return localStorage.getItem('rafiq-talqin-all') === 'complete';
  } catch {
    return false;
  }
}
function adultNotices() {
  return [
    backupCeilingMarkup(),
    backupReminderMarkup(),
    typeof retentionNoticeMarkup === 'function' ? retentionNoticeMarkup() : '',
    runtimeAccount?.role === 'family' && !needsSetup() && !talqinAllSaved()
      ? '<div class="note" id="talqinOffline">صوت التلقين لم يُحفظ كله على الجهاز بعد، فيحتاج الدرس إلى الإنترنت. نزّله مرة واحدة: <a class="btn outline" href="#settings">نزّله الآن ←</a></div>'
      : '',
    typeof voiceReminderMarkup === 'function' && runtimeAccount?.role !== 'teacher' ? voiceReminderMarkup() : '',
    typeof adultPin !== 'undefined' && !adultPin && runtimeAccount && !needsSetup()
      ? '<div class="note" id="pinHintBox">مساحة الكبار تُفتح الآن بكلمة الحساب الطويلة. <button type="button" class="btn outline" id="pinHint">عيّن رقمًا قصيرًا للكبار</button></div>'
      : ''
  ].filter(Boolean);
}
/* build 27 (review of build 26, U6): the folded notices are named by the topic of the most pressing one among them, not by a general title */
function noticeTopic(html) {
  const topics = [
    ['backupCeiling', 'النسخة الاحتياطية تقترب من حدّها'],
    ['backupReminder', 'حان وقت نسخة احتياطية'],
    ['prune', 'صوت تسجيلات قديمة يمكن حذفه'],
    ['talqinOffline', 'صوت التلقين لم يُنزَّل بعد'],
    ['voiceReminder', 'أصوات البيت'],
    ['pinHint', 'الرقم القصير للكبار']
  ];
  return (topics.find(([id]) => new RegExp(`id="${id}`).test(html)) || [0, 'تنبيه'])[1];
}
function noticesMarkup() {
  const [first, ...rest] = adultNotices();
  return `${first || ''}${rest.length ? `<details class="more-notices"><summary>${esc(noticeTopic(rest[0]))}${rest.length > 1 ? ` · و${rest.length === 2 ? 'تنبيه آخر' : `${fmt(rest.length - 1)} تنبيهات أخرى`}` : ''}</summary>${rest.join('')}</details>` : ''}<div class="note notice" id="storageWarn" hidden></div>`;
}
/* Build 27 (review of build 26, U2): one line per child says what is on him now, in the adults' words — his surah and passage, and the next step of
   his session (the same steps the child sees on his «اليوم») — and opens his plan with one tap. A count of recordings alone did not tell the parent
   what to do today. The steps are read for each child in turn; the chosen child is put back whatever happens. */
function childNowFor(p) {
  const keep = state.activeStudentId;
  try {
    state.activeStudentId = p.id;
    const c = childContext(),
      a = c.assignment,
      s = sessionSteps(c),
      n = s.next,
      words = !n
        ? gv(p, '✓ أنهى جلسة اليوم', '✓ أنهت جلسة اليوم')
        : n.key === 'draft'
          ? gv(p, 'عنده محاولة محفوظة لم تُعتمد', 'عندها محاولة محفوظة لم تُعتمد')
          : n.key === 'prev'
            ? gv(p, 'المراجعة أولًا: ما حفظه قبل اليوم', 'المراجعة أولًا: ما حفظته قبل اليوم')
            : n.key === 'recital'
              ? `${gv(p, 'يسمّع', 'تسمّع')} سورة ${n.label.replace(/^أسمّع سورة | كاملة$/g, '')} كاملة`
              : n.key === 'cycle'
                ? 'مراجعة من دورته'
                : n.key === 'second'
                  ? gv(p, 'يسمّع درس اليوم مرة ثانية', 'تسمّع درس اليوم مرة ثانية') + (n.locked ? ' (لاحقًا اليوم)' : '')
                  : a.complete
                    ? gv(p, 'أتمّ تكليفه؛ ينتظر تكليفًا جديدًا', 'أتمّت تكليفها؛ تنتظر تكليفًا جديدًا')
                    : n.label.startsWith('الجديد ينتظر')
                      ? gv(p, 'الجديد ينتظر أن يسمعه الكبار', 'الجديد ينتظر أن يسمعها الكبار')
                      : gv(p, 'درسه الجديد', 'درسها الجديد');
    return { surah: a.surah, range: childPassageLabel(a), words };
  } catch {
    return null;
  } finally {
    state.activeStudentId = keep;
  }
}
/* the next step of each child is read after the page is drawn (it builds each child's review plan; a year of records made «اليوم» slow to open) */
function fillChildrenNow() {
  const boxes = [...document.querySelectorAll('[data-child-now]')];
  if (!boxes.length) return;
  const at = boxes[0];
  setTimeout(() => {
    for (const box of document.querySelectorAll('[data-child-now]')) {
      if (!at.isConnected) return;
      const p = state.students.find(s => s.id === box.dataset.childNow),
        now = p && childNowFor(p);
      if (!now) continue;
      const due = RQ.reviewsDue(state, p.id, localDay(), mushaf).length;
      box.innerHTML = ` — سورة ${esc(now.surah)} <small>${esc(now.range)}</small><b class="child-now">${esc(now.words)}</b>${due ? `<small class="child-due">مراجعات مستحقة: ${fmt(due)}</small>` : ''}`;
    }
  }, 0);
}
function childrenTodayMarkup() {
  if (runtimeAccount?.role === 'teacher' || state.students.length === 0 || onlyPlaceholder()) return '';
  const today = localDay();
  return `<section class="card children-today"><h2>ما على كل طفل الآن</h2>${shownStudents()
    .map(p => {
      const recorded = state.events.filter(
          e => e.type === 'submission' && e.studentId === p.id && (e.payload.studyDay || RQJourney.localDay(e.createdAt)) === today
        ).length,
        due = 0; /* build 28: the revisions due are counted after the page is drawn (fillChildrenNow), with the child's next step */
      return `<div class="child-today-row"><div><strong>${esc(p.name)}</strong><span class="child-now-box" data-child-now="${esc(p.id)}" aria-live="polite"></span><span>${recorded ? `${gv(p, 'سجّل', 'سجّلت')} اليوم: ${fmt(recorded)}` : gv(p, 'لم يسجّل اليوم', 'لم تسجّل اليوم')}${due ? ` · مراجعات مستحقة: ${fmt(due)}` : ''}</span></div><button type="button" class="btn outline" data-plan-of="${esc(p.id)}">خطة ${esc(p.name)} ←</button></div>`;
    })
    .join('')}<div class="actions"><button type="button" class="btn" id="openChildSession">افتح جلسة الطفل</button></div></section>`;
}
/* build 29 (cold review of build 28, ع6): a family account whose children were never added (only the untouched first profile, no record) opens on
   a request for an adult, never as a child called «طالب جديد» — e.g. when the app was closed before the setup was filled in */
function untouchedPlaceholder() {
  const s = state.students[0];
  return runtimeAccount?.role === 'family' && onlyPlaceholder() && !s.ageAt && !s.born && !s.picture && !s.gender && !state.events.length;
}
function home() {
  if (isChildView() && untouchedPlaceholder())
    return `<section class="child-welcome who" id="whoAmI"><span class="quiet-symbol" aria-hidden="true">✧</span><h1>السلام عليكم</h1><p class="lead">لم تُضف أسماء الأطفال بعد. اطلب من أحد الكبار أن يفتح «مساحة الكبار» ويكتب اسمك.</p></section>`;
  if (isChildView()) return childHome();
  if (needsSetup()) return heading('اليوم', 'أضف أطفالك أولًا') + setupMarkup() + noticesMarkup(); /* build 28 (cold review, خ1) */
  const teacher = runtimeAccount?.role === 'teacher' && state.role === 'teacher';
  return (
    heading(
      teacher ? 'من ينتظر حكمي' : 'اليوم',
      teacher ? 'التسجيلات التي وصلتك، الأقدم أولًا' : 'تسجيلات تنتظر حكمك، وما على كل طفل الآن'
    ) +
    `${setupMarkup()}${noticesMarkup()}${typeof teacherDeskMarkup === 'function' ? teacherDeskMarkup() : ''}${teacher ? '' /* the teacher's desk lists what waits for him */ : waitingMarkup()}${childrenTodayMarkup()}`
  );
}
/* Build 26: the plan of the chosen child (the child is chosen in the header): today's task, the counts, the week, the revisions due, the map of the
   surahs, and the doors to the learning room, the teaching mushaf and the reviews. What the adults' first page used to show below the waiting list. */
function plan() {
  const teacherPlan = runtimeAccount?.role === 'teacher',
    m = metrics(),
    a = assignment(),
    due = RQ.reviewsDue(state, state.activeStudentId, localDay(), mushaf);
  return (
    heading('الخطة', `خطة ${student().name}: درس اليوم، والأسبوع، والمراجعات`) +
    `<div class="actions plan-doors"><a class="btn" href="#lesson">غرفة التعلم</a><a class="btn outline" href="#reader">المصحف التعليمي</a><a class="btn outline" href="#library">خريطة السور</a><a class="btn outline" href="#follow">سجل المتابعة</a></div>${typeof companionMarkup === 'function' ? companionMarkup() : ''}<section class="stats"><div class="stat"><span class="stat-icon">۞</span><div><strong>${fmt(m.reading)}</strong><small>تكليفات قراءة معتمدة</small></div></div><div class="stat"><span class="stat-icon">✓</span><div><strong>${fmt(m.memorization)}</strong><small>تكليفات حفظ ومراجعة معتمدة</small></div></div><div class="stat"><span class="stat-icon">✧</span><div><strong>${fmt(m.practice)}</strong><small>جلسات تدريب منجزة</small></div></div></section><div class="grid"><section class="card"><div class="section-title"><h2>ما على ${esc(student().name)} اليوم</h2></div><div class="task"><span class="task-num">١</span><div class="task-info"><strong>سورة ${esc(a.surah)}</strong><small>${esc(a.range)}${currentTask()?.chosen ? ' · اختارها الطفل' : ''}</small></div><a class="btn outline" href="#lesson">افتح درس ${esc(student().name)}</a></div><div class="task"><span class="task-num">٢</span><div class="task-info"><strong>${gv(student(), 'تسجيلاته', 'تسجيلاتها')}</strong><small>${m.subs ? RQ.plural(m.subs, 'تسجيل واحد', 'تسجيلان', 'تسجيلات', 'تسجيلًا') + ' على الجهاز' : 'لا تسجيلات بعد'}</small></div><a class="btn outline" href="#follow">${gv(student(), 'سجل متابعته', 'سجل متابعتها')}</a></div><div class="task"><span class="task-num">٣</span><div class="task-info"><strong>مراجعات مستحقة: ${fmt(due.length)}</strong><small>مواعيد النظام ومواعيد المعلم اليدوية</small></div><a class="btn outline" href="#follow">${gv(student(), 'مراجعاته', 'مراجعاتها')}</a></div></section>${typeof quotaAdultMarkup === 'function' && !teacherPlan ? `<section class="card plan-quota" id="planQuota"><h2>مقدار الحفظ لـ${esc(student().name)}</h2>${quotaAdultMarkup()}</section>` : ''}${!teacherPlan ? `<section class="card plan-known" id="planKnown"><h2>ما يحفظه ${esc(student().name)} من قبل</h2><label class="field">من سورة الناس صعودًا<select id="knownSelect">${declaredOptions((student().declared || []).at(-1) || 0)}</select></label><p class="muted">يبدأ الحفظ الجديد بعدها. وتبقى في «سور أحفظها من قبل» عند الطفل ليسمّعها كاملة، فينال شهادتها.</p></section>` : ''}${!teacherPlan && typeof youngMode === 'function' ? `<section class="card plan-young" id="planYoung"><h2>شاشة ${esc(student().name)}</h2><label class="field"><input type="checkbox" id="youngToggle" ${youngMode() ? 'checked' : ''}> زر واحد كبير وتعليمات مسموعة (لمن لا يقرأ بعد)</label><p class="muted">يعمل تلقائيًا لمن عمره سبع سنوات أو أقل. بقية الشاشة تبقى تحت «المزيد».</p></section>` : ''}<div>${weekLineMarkup()}<section class="card quote"><span class="symbol">✧</span><h2>نتقدم بالإتقان</h2><p>تدريب قصير، ومراجعة منتظمة، وفرصة جديدة للتحسن في كل محاولة.</p><span class="muted">رسالة تربوية</span></section><div class="note" id="offlineStatus">${offlineReady ? '✓ ملفات التطبيق والنص القرآني متاحة من ذاكرة هذا المتصفح.' : 'العمل دون اتصال يحتاج إلى أول فتح كامل واتصال آمن؛ سيظهر تأكيد التجهيز عند نجاحه.'}</div><div class="note notice">${esc(accessNotice())}</div></div></div>`
  );
}
/* Build 26: the settings door gathers the backup, the home voices, the remote teacher, the sound, the removal of old sound, the account and the
   about page; each is the page it was, one tap away. */
function settingsPage() {
  const teacher = runtimeAccount?.role === 'teacher';
  const row = (href, title, note, icon) =>
    `<a class="settings-row" href="${href}"><span class="settings-icon" aria-hidden="true">${icon}</span><span><strong>${title}</strong><small>${note}</small></span></a>`;
  return (
    heading(teacher ? 'حسابي' : 'الإعدادات', 'كل ما يُضبط مرة ثم يُترك') +
    `<section class="settings-list">${[
      row(
        '#transfer',
        'النسخ الاحتياطي والاستعادة',
        (teacher ? 'ملفات الطلاب، ونسختك الاحتياطية' : 'احفظ نسخة خارج الهاتف كل أسبوع') +
          ' · ' +
          (lastBackupAt()
            ? 'آخر نسخة: ' +
              new Date(lastBackupAt()).toLocaleDateString('ar-EG-u-nu-arab', { weekday: 'long', day: 'numeric', month: 'long' })
            : 'لم تُحفظ نسخة بعد على هذا الجهاز'),
        '⇄'
      ),
      teacher ? '' : row('#voices', 'أصوات البيت', 'جمل التعليمات بصوتكم، وحكايات السور', '☺'),
      row('#audio', 'الصوت والتنزيلات', 'القارئ، وتنزيل السور للعمل دون اتصال', '♫'),
      row(
        '#verify',
        'مطابقة المصحف',
        typeof verifyStatusLine === 'function' && verifyMarks
          ? verifyStatusLine().replace(/<[^>]+>/g, '')
          : 'مراجعة الصفحات ٥٦٢–٦٠٤ بمصحف مطبوع',
        '۞'
      ),
      row('#about', 'الحساب وعن التطبيق', 'كلمة السر، والرقم القصير، ورمز الاستعادة، وسجل الأخطاء', '◇')
    ].join(
      ''
    )}</section>${!teacher && typeof talqinAllMarkup === 'function' ? talqinAllMarkup() : ''}${typeof remoteTeacherMarkup === 'function' ? remoteTeacherMarkup() : ''}${
      teacher
        ? ''
        : `<section class="card"><h2>حذف صوت التسجيلات القديمة</h2>${(typeof retentionNoticeMarkup === 'function' && retentionNoticeMarkup()) || '<p class="muted">لا شيء الآن.</p>'}</section>`
    }`
  );
}
function readerControls() {
  const s = surahs.find(s => s.id === readerSurah);
  return `<div class="reader-controls"><label class="field">السورة<select id="readerSurah">${surahs.map(s => `<option value="${s.id}" ${s.id === readerSurah ? 'selected' : ''}>${s.id}. ${s.name}</option>`).join('')}</select></label><label class="field">من آية<input type="number" min="1" max="${s.count}" id="readerFrom" value="${readerFrom}"></label><label class="field">إلى آية<input type="number" min="1" max="${s.count}" id="readerTo" value="${readerTo}"></label><button class="btn" id="applyRange">عرض المقطع</button></div>`;
}
function reader() {
  const s = surahs.find(s => s.id === readerSurah);
  return (
    heading('المصحف التعليمي', 'جزء عم وجزء تبارك · نص عثماني برواية حفص') +
    `<section class="card">${readerControls()}<div class="reader-toolbar"><label>حجم الخط <input type="range" id="readerSize" min="26" max="52" value="${state.readerSize}"></label><button class="btn outline" id="hideVerses">${hiddenVerses ? 'إظهار الآيات' : 'إخفاء الآيات للتسميع'}</button><button class="btn outline" id="bookmark">حفظ موضع القراءة</button></div>${audioControls()}<div class="mushaf-head"><span>۞</span><h2>سورة ${s.name}</h2><small>${fmt(readerFrom)}–${fmt(readerTo)} من ${RQ.plural(s.count, 'آية واحدة', 'آيتين', 'آيات', 'آية')}</small></div><div id="verses" class="verses" style="font-size:${state.readerSize}px">${verseMarkup()}</div><div class="note source">${mushaf ? 'خريطة السطور: مصحف المدينة ١٤٢١هـ عبر QUL، وخط حفص للمجمع بإصدار 0.18. العرض النصي ليس نسخة مصورة مطابقة لكل تفاصيل الصفحة. النص السابق للمقارنة: ' : 'النص: '}<a href="https://tanzil.net" target="_blank" rel="noopener">مشروع تنزيل · Uthmani 1.1</a>، محفوظ دون تعديل للمقارنة والرجوع. <a href="data/TANZIL-LICENSE.txt" target="_blank">بيانات الترخيص</a></div></section><div class="note notice">عرض الخط يحتاج إلى مراجعة بصرية على الأجهزة المستهدفة قبل الاستخدام التعليمي العام. إخفاء الآيات تدريب ذاتي؛ لا يعتمد الإتقان تلقائيًا.</div>`
  );
}
function verseMarkup() {
  if (mushaf && !hiddenVerses) return mushafRangeMarkup(readerSurah, readerFrom, readerTo);
  if (!quran) return '<div class="empty">تعذر تحميل النص القرآني. اتصل بالإنترنت وأعد فتح التطبيق.</div>';
  if (hiddenVerses)
    return '<div class="empty conceal">المقطع مخفي الآن.<br><small>سمّع بهدوء، ثم أظهر الآيات للتحقق أو أرسل تسجيلك للمعلم.</small></div>';
  return quran.verses
    .filter(v => v.surah === readerSurah && v.ayah >= readerFrom && v.ayah <= readerTo)
    .map(v => {
      let t = v.text,
        b = '';
      const plain = x => x.replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, ''),
        prefix = plain(quran.basmala);
      if (v.ayah === 1 && v.surah !== 9 && plain(t).startsWith(prefix + ' ')) {
        const words = t.split(' ');
        b = `<div class="basmala">${esc(quran.basmala)}</div>`;
        t = words.slice(4).join(' ');
      }
      return (
        b +
        `<span class="ayah" data-ayah="${v.ayah}">${esc(t)} <span class="ayah-num" aria-label="آية ${v.ayah}">﴿${fmt(v.ayah)}﴾</span> </span>`
      );
    })
    .join('');
}
function lesson() {
  if (isChildView()) return childLesson();
  const a = assignment();
  return (
    heading('غرفة التعلم', 'سورة ' + a.surah + ' · ' + a.range) +
    `<div class="grid"><section class="card"><span class="badge">تكليف ${esc(student().name)}</span><h2 style="margin-top:15px">سورة ${esc(a.surah)}</h2><p>${esc(a.range)}</p><div class="note">${esc(a.note)}</div><div class="actions"><button class="btn" id="openAssignment">۞ قراءة المقطع من المصحف</button><button class="btn outline" id="downloadAssignmentSurah">↓ نزّل السورة كاملة بالشيخين</button></div><p class="muted" id="audioStatus" role="status"></p><div class="step"><b>١</b> اقرأ المقطع من المصحف وتدرّب على مواضع الصعوبة.</div><div class="step"><b>٢</b> استمع إلى نموذج صحيح، ثم كرر بقدر حاجتك.</div>${a.referenceAudio ? `<p class="muted">تلاوة تعليمية أرفقها المعلم؛ غير مراجعة من المنصة.</p>${privateAudioButton('▶ أستمع إلى نموذج المعلم')}<audio id="referencePlayer" controls ${privateAudioAttrs('assignment', lastAssignment()?.id)}></audio><label class="check"><input type="checkbox" id="repeatAudio"> تكرار المقطع الصوتي</label>` : '<div class="note">افتح المقطع في المصحف لتشغيل القارئ والاستماع أو تنزيل التلاوة. ويمكن للمعلم إرفاق نموذج صوتي خاص.</div>'}<div class="step"><b>٣</b> سجّل محاولتك، ثم شاركها مع المعلم.</div><button class="btn outline" id="practice">✓ أنجزت جلسة تدريب</button></section><section class="card"><h2>تسميعي</h2><p class="muted">سجّل، ثم استمع لصوتك، وأعد المحاولة إن أردت. لن تُجهّز المحاولة للإرسال حتى تعتمدها.</p><label class="field">نوع المهمة<select id="taskKind">${Object.entries(
      kindNames
    )
      .map(([v, t]) => `<option value="${v}" ${v === (a.kind || 'memorization') ? 'selected' : ''}>${t}</option>`)
      .join(
        ''
      )}</select></label><div class="record-box"><p class="note notice" id="recordError" role="alert" hidden></p><button class="btn outline" id="microphoneSettings" type="button" hidden>إعدادات الميكروفون</button><div class="record-icon">◉</div><p id="recordStatus">اقرأ براحة واطمئنان.</p><div class="actions" style="justify-content:center"><button class="btn" id="record" ${recordContext ? 'disabled' : ''}>● بدء التسجيل</button><button class="btn outline" id="stopLocalRecording" ${recordContext ? '' : 'hidden'}>■ إيقاف التسجيل</button></div></div><div id="draftPreview">${draftMarkup()}</div><label class="field">أو إرفاق تسجيل صوتي<input type="file" id="audioFile" accept="audio/*"></label><div class="muted">حد التسجيل ١٢ ميغابايت. الحفظ على هذا الجهاز لا يرسل الصوت إلى المعلم تلقائيًا.</div><a href="#transfer" class="btn outline">انتقل إلى إرسال الملفات ←</a></section></div>`
  );
}
function library() {
  const arr = surahs.filter(s => s.juz === part);
  return (
    heading('خريطة السور', '٤٨ سورة · ٩٩٥ آية متاحة للقراءة') +
    `<div class="tab-row"><button data-part="30" class="${part === 30 ? 'selected' : ''}">جزء عم · ٣٧ سورة</button><button data-part="29" class="${part === 29 ? 'selected' : ''}">جزء تبارك · ١١ سورة</button></div><div class="surah-grid">${arr.map(s => `<button class="surah" data-read="${s.id}"><span class="muted">${fmt(s.id)} / </span><strong>سورة ${s.name}</strong><small>${RQ.plural(s.count, 'آية واحدة', 'آيتان', 'آيات', 'آية')} · افتح للقراءة ←</small></button>`).join('')}</div>`
  );
}
function students() {
  return (
    heading('ملفات الطلاب', 'ملف مستقل لكل طفل مع معرّف ثابت ينتقل معه بين الأجهزة') +
    `<div class="grid"><section class="card"><h2>إضافة طالب</h2><form id="newStudent"><label class="field">اسم مستعار للطالب<input name="name" required maxlength="60" placeholder="مثال: القارئ الصغير"></label><div class="form-grid"><label class="field">العمر<input name="age" type="number" min="4" max="17" value="8" required></label><label class="field">شهر الميلاد (اختياري)<input name="born" type="month" min="2008-01"></label><label class="field">ولد أم بنت؟<select name="gender"><option value="boy">ولد</option><option value="girl">بنت</option></select></label></div><button class="btn">إضافة ملف الطالب</button></form></section><section class="card"><h2>طلاب هذا الجهاز</h2>${shownStudents()
      .map(
        s =>
          `<div class="task"><span class="task-num">♧</span><div class="task-info"><strong>${esc(s.name)}</strong><small>${countAr(RQ.ageOf(s), 'year')}${s.born ? ' · من شهر الميلاد' : ''} · ${s.picture ? `صورة دخوله <span class="picture-mini">${RQ.PICTURES[s.picture]}</span>` : 'يختار صورته عند أول دخول'}</small></div>${s.picture ? `<button class="btn outline" type="button" data-reset-picture="${esc(s.id)}">يختار صورة جديدة</button>` : ''}<button class="btn outline" data-student="${esc(s.id)}">${s.id === state.activeStudentId ? 'الحالي' : 'اختيار'}</button><button class="btn outline" type="button" data-rename-student="${esc(s.id)}">تعديل الاسم والعمر</button><button class="btn outline danger" type="button" data-delete-student="${esc(s.id)}">حذف ملف الطفل</button></div>`
      )
      .join(
        ''
      )}<div class="note">لربط جهاز الأسرة بجهاز المعلم: صدّر «بطاقة الطالب» من تبادل الملفات واستوردها على الجهاز الآخر. تشابه الاسم لا يدمج طفلين مختلفين.</div></section></div>`
  );
}
/* Review 1.0 (10 Nov 2026): a household needs the backup; exchanging files with a teacher on another device, the QR codes and the signing identity are
   for whoever needs them. They stay whole and unchanged behind «متقدم», shown from the start for a teacher account or an account that already imported
   a file, and remembered on this device once switched on or off. */
/* Review 1.0 (10 Nov 2026): a backup made by hand is forgotten. The adults' home says so when there is no backup, or when a week has passed and there are
   recordings newer than the last one. On the phone the time is the one the system confirmed (RQNative.lastBackupSaved); elsewhere, the time a backup file
   was last prepared on this device. The page also shows how much room the account takes, and warns when the device is nearly full. */
function lastBackupAt() {
  try {
    if (window.RQNative && typeof window.RQNative.lastBackupSaved === 'function') {
      const n = Number(window.RQNative.lastBackupSaved());
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
  } catch {}
  try {
    return Number(localStorage.getItem('rq-last-backup:' + runtimeAccount.id)) || 0;
  } catch {
    return 0;
  }
}
function noteBackupPrepared() {
  try {
    localStorage.setItem('rq-last-backup:' + runtimeAccount.id, String(Date.now()));
  } catch {}
}
function backupReminderMarkup(now = Date.now()) {
  if (!runtimeAccount || needsSetup()) return '';
  const subs = state.events.filter(e => e.type === 'submission');
  if (!subs.length) return '';
  const last = lastBackupAt(),
    newest = Math.max(...subs.map(e => Date.parse(e.createdAt))),
    days = last ? Math.floor((now - last) / 864e5) : 0;
  if (last && (days < 7 || newest <= last)) return '';
  return `<div class="note notice" id="backupReminder">${last ? `مرّ ${RQ.plural(days, 'يوم', 'يومان', 'أيام', 'يومًا')} على آخر نسخة احتياطية، وبعدها تسجيلات جديدة.` : 'لم تُحفظ نسخة احتياطية بعد؛ تسجيلات الأطفال على هذا الجهاز وحده.'} حذف التطبيق أو تلف الجهاز يُضيعها. <a class="btn" href="#transfer">انسخ الآن ←</a></div>`;
}
/* fresh review (build 18): one backup file holds up to RQBackupStream.MAX_EVENTS records. The adults hear of it from 80%, on their home and where the
   backup is prepared, not on the day the backup refuses. */
function backupCeilingMarkup() {
  const B = window.RQBackupStream,
    n = state.events.length;
  if (!B || !B.WARN_EVENTS || n < B.WARN_EVENTS) return '';
  return `<div class="note notice" id="backupCeiling">${n > B.MAX_EVENTS ? 'سجلات هذا الحساب تجاوزت ما يتسع له' : 'سجلات هذا الحساب تقترب مما يتسع له'} ملف النسخة الاحتياطية الواحد: ${fmt(n)} من ${fmt(B.MAX_EVENTS)} سجل. ${n > B.MAX_EVENTS ? 'لن تُجهَّز نسخة جديدة حتى يُحدَّث التطبيق؛ آخر نسخة سليمة عندك تبقى صالحة.' : 'احفظ نسخة الآن، واطلب تحديث التطبيق قبل بلوغ الحد.'}</div>`;
}
const BACKUP_FILE_WARN = 1.2 * 1073741824;
function showStorageUse() {
  const box = $('#storageUse'),
    warn = $('#storageWarn');
  if ((!box && !warn) || !navigator.storage?.estimate) return;
  navigator.storage
    .estimate()
    .then(({ usage, quota }) => {
      if (!usage || !quota) return;
      const mb = n => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' غيغابايت' : Math.max(1, Math.round(n / 1048576)) + ' ميغابايت'),
        full = usage / quota;
      if (box && box.isConnected)
        box.textContent = `يأخذ التطبيق على هذا الجهاز ${arabicDigits(mb(usage))} من ${arabicDigits(mb(quota))} متاحة له.`;
      if (warn && warn.isConnected && full >= 0.8) {
        warn.hidden = false;
        warn.textContent = `مساحة التطبيق على هذا الجهاز أوشكت أن تمتلئ (${arabicDigits(String(Math.round(full * 100)))}٪). احفظ نسخة احتياطية، ثم أفرغ مساحة في الجهاز.`;
      } else if (warn && warn.isConnected && window.RQNative && usage >= BACKUP_FILE_WARN) {
        /* build 29 (cold review of build 28, ع8): on Android one backup file holds at most 2 GB. From 1.2 GB of data the adults are told, before the
           day a backup is refused */
        warn.hidden = false;
        warn.textContent = `بيانات التطبيق ${arabicDigits(mb(usage))}، والنسخة الاحتياطية على أندرويد ملف واحد حدّه ٢ غيغابايت. احذف صوت التسجيلات القديمة من «الإعدادات» قبل أن تبلغه.`;
      }
    })
    .catch(() => {});
}
function advancedOn() {
  try {
    const v = localStorage.getItem('rq-advanced');
    if (v === '1') return true;
    if (v === '0') return false;
  } catch {}
  return runtimeAccount?.role === 'teacher' || state.role === 'teacher' || state.imports.length > 0;
}
function transfer() {
  const adv = advancedOn();
  return (
    heading(
      adv ? 'النسخ والتبادل' : 'النسخ الاحتياطي',
      adv
        ? 'اختر الطالب أولًا، ثم صدّر المطلوب أو راجع الحزمة قبل استيرادها'
        : 'نسخة كاملة مشفرة تحفظها خارج هذا الجهاز، وتستعيدها عند الحاجة'
    ) +
    `<div class="note">النسخة الاحتياطية الكاملة تشمل سجلات كل الأطفال وتسجيلاتهم ومسوداتهم، وتوقيت الكلمات، ومنه توقيت العوسي وتقسيمات الأطفال. التلاوات المنزلة لا تدخلها؛ تُنزَّل من جديد أو تُنقل من صفحة الصوت.${adv ? ' ملف التسليم للمعلم يضم المحاولات التي حفظتها للإرسال، دون المسودات. هوية التوقيع وبصمات الثقة تُنقل وتُربط منفصلة.' : ''}</div>${adv ? `<div class="note">الطالب الحالي: <strong>${esc(student().name)}</strong> · يمكن تشفير الملفات بعبارة مرور. التشفير يحمي محتوى الحزمة، لكنه لا يثبت هوية المرسل أو اعتماد المعلم.</div>` : ''}<div class="grid"><section class="card"><h2>${adv ? 'تجهيز ملف للإرسال' : 'نسخة احتياطية جديدة'}</h2><label class="field"${adv ? '' : ' hidden'}>محتوى الحزمة<select id="exportKind"><option value="profile">بطاقة الطالب لربط الأجهزة</option><option value="assignment">تكليفات المعلم</option><option value="submission" ${state.role === 'student' ? 'selected' : ''}>تسجيلات الطالب والتدريب</option><option value="review" ${state.role === 'teacher' ? 'selected' : ''}>تقييمات المعلم</option><option value="backup"${adv ? '' : ' selected'}>نسخة احتياطية كاملة لجميع الطلاب (.rqbackup)</option></select></label><div id="exportSelection"></div><label class="check"><input type="checkbox" id="encrypt" checked> تشفير الحزمة بعبارة مرور</label><label class="field" id="passwordField">عبارة المرور (١٢ حرفًا على الأقل)<input type="password" id="exportPassword" autocomplete="new-password" minlength="12"></label><p class="muted">احتفظ بعبارة المرور وشاركها مع المستلم بطريقة منفصلة. لا تحفظها المنصة ولا يمكن استعادتها.</p><button class="btn" id="export">${adv ? 'تجهيز ملف التبادل' : 'تجهيز النسخة الاحتياطية'}</button><div id="downloadReady" class="actions"></div>${confirmedBackupMarkup()}<p class="muted" id="storageUse"></p><small class="muted">يمكن حفظ الملف أو مشاركته من الجهاز إن كان المتصفح يدعم ذلك.</small></section><section class="card"><h2>${adv ? 'استقبال ملف' : 'استعادة نسخة'}</h2><p>${adv ? 'استورد بطاقة الطالب أولًا لتبادل التعلم. ' : ''}لاستعادة نسخة احتياطية اختر ملف ‎.rqbackup‎ وأدخل عبارة مروره. سترى ملخصًا قبل أي حفظ.</p><button class="btn outline" type="button" id="verifyBackup">✓ تحقق من نسخة</button><button class="btn outline" type="button" id="scanRecordings">افحص تسجيلات هذا الجهاز</button><button class="btn outline" id="import">↑ اختيار ملف</button>${adv && typeof qrScanPanel === 'function' ? qrScanPanel() : ''}<div class="note notice">بيانات الحساب مشفرة على هذا الجهاز، لكن الملف الذي تصدّره يخرج كما تختار: بلا عبارة مرور يقرؤه من يحمله. اختر عبارة مرور للنسخ الكاملة.</div>${adv ? `<div class="muted">حزم مستوردة: ${fmt(state.imports.length)} · ملف التبادل حتى ٩٦ ميغابايت؛ النسخة الاحتياطية بلا هذا الحد</div><div class="step"><b>١</b> المعلم يرسل التكليف.</div><div class="step"><b>٢</b> الطالب يتدرب ويسجل دون اتصال.</div><div class="step"><b>٣</b> المعلم يستورد التسجيل ويرسل التقييم.</div><div class="step"><b>٤</b> الأسرة تستورد التقييم وتتابع المراجعة.</div>` : ''}</section></div><p class="advanced-toggle"><button class="btn outline" type="button" id="advancedToggle">${adv ? 'إخفاء التبادل مع معلم والتوقيع' : 'متقدم: تبادل الملفات مع معلم على جهاز آخر، والتوقيع'}</button></p>` +
    (adv ? trustPanel() : '')
  );
}
function rubric(s) {
  const evidence = s.payload.retrievalEvidence,
    info =
      evidence?.phase === 'cold-recall'
        ? s.payload.purpose === 'surah-recital'
          ? 'تسميع السورة كاملة. يصرّح جهاز الطفل أنه سُجّل قبل أي صوت أو نص في الجلسة؛ استمع إليه قبل أن تعتمده دليلًا للاسترجاع الأول وللشهادة.'
          : 'تسميع بارد. يصرّح جهاز الطفل أنه سُجّل من الحفظ قبل أي صوت أو نص في الجلسة؛ استمع إليه قبل أن تعتمده دليلًا للاسترجاع الأول.'
        : evidence
          ? 'هذا تسجيل تدريب بعد التحقق والتصحيح. ' +
            (evidence.firstRecall
              ? 'وصف الطفل قبل المساعدة: ' +
                { again: 'احتاج مساعدة', effort: 'تذكر بجهد', easy: 'تذكر بسهولة' }[evidence.firstRecall.rating]
              : 'لم يوصف الاسترجاع الأول.')
          : 'هذا تسجيل قديم أو مرفق؛ لا يثبت وحده ظروف الاسترجاع الأول.';
  const criteria = reviewFor(s.id)?.criteria || {};
  return (
    '<p class="note">' +
    esc(info) +
    '</p>' +
    ['accuracy', 'fluency', ...(s.payload.kind !== 'reading' ? ['recall'] : [])]
      .map(
        k =>
          `<label class="field">${{ accuracy: 'صحة التلاوة', fluency: 'استرسال القراءة', recall: 'ثبات الاستدعاء' }[k]}<select name="${k}">${['لم يُقيّم', 'يحتاج دعمًا', 'يتحسن', 'متقن لهذا المقطع'].map((t, v) => `<option value="${v}" ${v === (criteria[k] || 0) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
      )
      .join('')
  );
}
/* Review of build 5 (م10): the log drew every recording with its player — 0.4 s at a thousand records on a desktop, several seconds on a weak phone.
   It shows the latest thirty judged recordings; older ones come thirty at a time.
   Fresh review (build 18, P3-4): after six weeks the page was some forty phone screens. Recordings that wait for a judgement come ten at a time (the newest
   first), and a judged recording is one line that opens on a tap; it stays open for this visit once opened or just judged. */
const FOLLOW_PAGE = 30,
  FOLLOW_WAITING = 10;
let followLimit = FOLLOW_PAGE,
  followWaiting = FOLLOW_WAITING,
  followFor = '';
const followOpen = new Set();
function followShown(subs) {
  if (followFor !== state.activeStudentId) {
    followFor = state.activeStudentId;
    followLimit = FOLLOW_PAGE;
    followWaiting = FOLLOW_WAITING;
    followOpen.clear();
  }
  let waiting = 0;
  return subs
    .slice()
    .reverse()
    .filter((s, i) => (reviewFor(s.id) ? i < followLimit : waiting++ < followWaiting));
}
function follow() {
  if (isChildView()) return childFollow();
  const a = assignment(),
    subs = events('submission'),
    due = RQ.reviewsDue(state, state.activeStudentId, localDay(), mushaf),
    orphan = events('review').filter(r => !subs.some(s => s.id === r.payload.submissionId));
  return (
    heading(
      state.role === 'teacher' ? 'التكليف والتقييم' : 'إنجازي وملاحظات معلمي',
      student().name + ' · الحفظ والقراءة يُتابعان كلٌّ على حدة'
    ) +
    (typeof numbersMarkup === 'function' && mushaf ? numbersMarkup() : '') +
    (typeof sardCardMarkup === 'function' && mushaf && !isChildView() ? sardCardMarkup() : '') +
    revisionAdultPanel() +
    pendingReviewPanel() +
    surahCertificatesMarkup() +
    /* build 18: after months of use the due list was a wall of names; the count and the five oldest */
    `<div class="note">${
      due.length
        ? `مراجعات مستحقة اليوم أو قبله: ${due.length > 5 ? fmt(due.length) + '، أقدمها: ' : ''}${due
            .slice()
            .sort((x, y) => String(x.review.payload.nextDate).localeCompare(String(y.review.payload.nextDate)))
            .slice(0, 5)
            .map(x => esc(x.submission.payload.surah) + ' (' + esc(x.review.payload.nextDate) + ')')
            .join('، ')}${due.length > 5 ? '…' : ''}`
        : 'لا توجد مراجعات مستحقة الآن.'
    }</div>` +
    (orphan.length
      ? `<div class="note notice">يوجد ${fmt(orphan.length)} تقييم مستورد ينتظر وصول تسجيله المرتبط. استورد حزمة التسجيلات لإظهاره في سياقه.</div>`
      : '') +
    (['teacher', 'family'].includes(state.role) && (state.role === 'teacher' || runtimeAccount?.role === 'family')
      ? `<section class="card"><h2>تكليف جديد</h2><form id="assign"><div class="form-grid"><label class="field">السورة<select id="surah">${surahs.map(s => `<option value="${s.name}" ${s.name === a.surah ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label><div class="form-grid"><label class="field">من آية<input id="assignFrom" type="number" min="1" value="${a.fromAyah || 1}" required></label><label class="field">إلى آية<input id="assignTo" type="number" min="1" value="${a.toAyah || surahs.find(s => s.name === a.surah).count}" required></label></div></div><label class="field">مسار التكليف<select id="assignKind">${Object.entries(
          kindNames
        )
          .map(([v, t]) => `<option value="${v}" ${v === (a.kind || 'memorization') ? 'selected' : ''}>${t}</option>`)
          .join(
            ''
          )}</select></label><label class="field">${state.role === 'family' ? 'تعليمات للطفل' : 'تعليمات المعلم'}<textarea id="assignNote" maxlength="1000" required>${esc(a.note)}</textarea></label><label class="field">إرفاق نموذج تلاوة اختياري (حتى ١٢ ميغابايت)<input id="referenceFile" type="file" accept="audio/*"></label><p class="muted">أرفق صوتًا لديك حق استخدامه، وتحقق من مطابقته للمقطع. المنصة لا تتحقق آليًا من المحتوى أو الرواية.</p><button class="btn">حفظ تكليف الطالب الحالي</button> <a class="btn outline" href="#transfer">تصدير التكليف</a></form></section>`
      : '') +
    `<section class="card review-log" style="margin-top:20px"><div class="section-title"><h2>سجل التسميع</h2>${state.role === 'teacher' && subs.some(s => !reviewFor(s.id)) ? `<span class="badge">${RQ.plural(subs.filter(s => !reviewFor(s.id)).length, 'محاولة واحدة بلا تقييم', 'محاولتان بلا تقييم', 'محاولات بلا تقييم', 'محاولة بلا تقييم')}</span> <button type="button" class="btn outline" id="nextUnreviewed">↓ التالي بلا تقييم</button>` : ''}</div>${
      subs.length
        ? '<div class="reviews-grid">' +
          followShown(subs)
            .map(s => {
              const r = reviewFor(s.id);
              return `<article class="review ${r ? '' : 'unreviewed'}" data-submission="${s.id}">${r ? `<details class="review-row" data-row="${s.id}"${followOpen.has(s.id) ? ' open' : ''}><summary>سورة ${esc(s.payload.surah)} · ${esc(s.payload.range)} <small class="muted">${new Date(s.createdAt).toLocaleDateString('ar-EG')}</small></summary>` : ''}<div class="section-title"><h3>سورة ${esc(s.payload.surah)} · ${esc(s.payload.range)}</h3><span class="badge">${r ? (r.result === 'approved' && !certifiesSub(s, r) ? 'اعتماد ناقص: لا يُحسب إتقانًا' : r.by === 'family' ? familyJudgeWho(r) + ': ' + esc(familyJudgeLabel(r)) : r.result === 'approved' ? (strictStudent() ? 'اعتماد بتوقيع معلم موثوق' : 'اعتماد محلي غير موثق') : 'يحتاج إلى تدريب') : state.role === 'family' ? 'بانتظار حكمك أو حكم المعلم' : 'بانتظار تقييم المعلم'}</span>${s.payload.retrievalEvidence?.phase === 'cold-recall' ? ' <span class="badge">🎙 تسميع بارد</span>' : ''}${s.payload.purpose === 'surah-recital' ? ` <span class="badge">✧ السورة كاملة${s.payload.origin === 'prior' ? ' · أحفظها من قبل' : ''}</span>` : ''}</div><p class="muted">${esc(kindNames[s.payload.kind])} · ${new Date(s.createdAt).toLocaleString('ar-EG')}</p>${s.pruned !== undefined ? prunedNote(s) : `${privateAudioButton()}<audio controls ${privateAudioAttrs('submission', s.id)}></audio>`}${familyJudgeMarkup(s)}${r && r.by !== 'family' ? feedbackMarkup(r, s.payload.kind) : ''}${
                r && r.by !== 'family'
                  ? `<div class="note">ملاحظة المعلم: ${esc(r.note)}<br>المراجعة: ${esc(r.nextDate || 'لم تُحدد')}<br>${
                      r.criteria
                        ? Object.entries(r.criteria)
                            .map(
                              ([k, v]) => `${{ accuracy: 'التلاوة', fluency: 'الاسترسال', recall: 'الاستدعاء' }[k] || esc(k)}: ${fmt(v)}/٣`
                            )
                            .join(' · ')
                        : ''
                    }</div>`
                  : ''
              }${state.role === 'teacher' && s.pruned === undefined ? `<details><summary>${r ? 'إضافة تقييم أحدث' : 'تقييم التسجيل'}</summary><form data-review="${s.id}"><div class="form-grid">${rubric(s)}</div>${wordMarksField(s, r)}${feedbackFields(r, s)}<label class="field">ملاحظة إضافية للكبار (اختيارية)<textarea name="note" maxlength="1000">${esc(r?.note || '')}</textarea></label>${reviewScheduleFields(r, s.payload.kind)}<label class="check"><input type="checkbox" name="voiceMushaf" value="approved-recording" ${r?.voiceMushaf === 'approved-recording' ? 'checked' : ''}> استمعت إلى الملف المسجل نفسه، وهو تلاوة لهذا المقطع دون شرح أو مساعدة مسموعة، وأوافق إضافته إلى «مصحفي بصوتي» بعد اعتماد التقييم.</label><p class="muted">يتطلب الإضافة آيات كاملة. إلغاء هذا الخيار في تقييم أحدث يستبعد الملف من المصحف، ويحفظ المحاولة في السجل.</p><div class="chips">${[1, 3, 7, 14, 30].map(n => `<button type="button" class="chip date-preset" data-days="${n}">بعد ${RQ.plural(n, 'يوم', 'يومين', 'أيام', 'يومًا')}</button>`).join('')}</div><button class="btn" style="margin-top:14px">حفظ التقييم</button></form></details>` : ''}${certifiesSub(s, r) ? `<button class="btn outline" data-cert="${s.id}">شهادة تشجيع لهذا التكليف</button>` : ''}${r ? '</details>' : ''}</article>`;
            })
            .join('') +
          '</div>' +
          (shown => {
            const waiting = subs.filter(s => !reviewFor(s.id)).length,
              moreWaiting = waiting - shown.filter(s => !reviewFor(s.id)).length,
              moreJudged = subs.length - waiting - shown.filter(s => reviewFor(s.id)).length;
            return (
              (moreWaiting > 0
                ? `<button type="button" class="btn outline" id="followMoreWaiting">اعرض ${countAr(Math.min(FOLLOW_WAITING, moreWaiting), 'record')} أخرى تنتظر الحكم</button> `
                : '') +
              (moreJudged > 0
                ? `<button type="button" class="btn outline" id="followMore">اعرض ${countAr(Math.min(FOLLOW_PAGE, moreJudged), 'record')} أقدم</button>`
                : '')
            );
          })(followShown(subs))
        : '<div class="empty">ابدأ بأول تسجيل من غرفة التعلم، أو استورد حزمة تسميع.</div>'
    }</section>`
  );
}
function about() {
  return (
    heading('عن التطبيق وحسابي', 'المصادر، وبطاقة الحساب، وحماية البيانات') +
    `<section class="card status-card"><h2>حالة هذه النسخة</h2><p>نسخة للاستعمال في البيت. نص الصفحات ٥٦٢–٦٠٤ وتخطيطها من مصحف المدينة <strong>طبعة ١٤٢١هـ</strong>، مطابق آليًا لبيانات مجمع الملك فهد (QPC) كلمةً كلمة وسطرًا سطرًا. وطبعة ١٤٠٥هـ القديمة تختلف عنها في بعض حدود الصفحات، فليكن مصحف الطفل الورقي من طبعة ١٤٢١هـ، ويُعرض بخطوط صفحات المجمع (QCF V2) دون تعديل. والتطبيق ليس صادرًا عن المجمع ولا معتمدًا منه. <strong>دور الشيخ:</strong> يحكم على تسجيلات الأطفال من حساب المعلم بتوقيعه، ويراجع صفحات المصحف في «مطابقة المصحف». صفة «مجاز» يكتبها الأهل عند ربطه، والتطبيق لا يتحقق منها. ${typeof verifyStatusLine === 'function' && verifyMarks ? verifyStatusLine() : 'مراجعة مختص للصفحات صفحةً صفحة لم تكتمل بعد.'} <a class="btn outline" href="#verify">مطابقة المصحف ←</a></p></section><section class="card"><h2>المصدر وحدود الاعتماد</h2><p>العرض الأساسي للسطور: كلمات QPC Hafs وخريطة QPC V2 لطبعة ١٤٢١هـ الموزعتان عبر QUL، ورموز كلماتها بخطوط صفحات المجمع QCF V2 (الصفحات ٥٦٢–٦٠٤) دون تعديل، وخط KFGQPC HAFS Uthmanic Script بإصدار 0.18 احتياطًا عند تعذّر خط الصفحة. جُلبت الملفات من نسخ وسيطة موثقة البصمات؛ لا تمثل حزمة رسمية حديثة محققة مباشرة من الناشر، والتطبيق غير معتمد من المجمع.</p><p>العرض الاحتياطي: <a href="https://tanzil.net" target="_blank" rel="noopener">Tanzil Project</a>، النص العثماني إصدار 1.1، وخط Scheherazade New من SIL إصدار 4.500. حُفظت محارف نص المصدر؛ فصل البسملة في العرض لا يغير أصل البيانات. Scheherazade ليس خط عثمان طه. لم تكتمل المراجعة المتخصصة للعرض والتلاوات على الأجهزة.</p><p class="note">مراجعة ٢٠ أكتوبر ٢٠٢٦: تعلن منصة المجمع حزمة حفص بالتحديث 15.0 وخط 3.0، بتاريخ ٣٠ سبتمبر ٢٠٢٦. تعذّر تنزيل الحزمة الرسمية بسبب خطأ اتصال، فلم تتم مطابقة بصمتها أو استبدال النسخة الحالية 0.18. فحص النسخة الحالية يطابق ملفاتها المحفوظة؛ اعتماد التحديث الجديد ومراجعته البصرية ما زالا قيد الانتظار.</p><div class="actions"><a href="data/official-hafs-audit.json" class="btn outline" target="_blank">سجل مراجعة الحزمة الرسمية</a><a href="data/MUSHAF-SOURCES.txt" class="btn outline" target="_blank">مصادر المصحف والنسخ</a><a href="assets/KFGQPC-LICENSE.txt" class="btn outline" target="_blank">ترخيص خط المجمع</a><a href="data/TANZIL-LICENSE.txt" class="btn outline" target="_blank">ترخيص النص</a><a href="assets/OFL.txt" class="btn outline" target="_blank">ترخيص الخط</a></div><p class="muted">الشهادات تشجيعية وغير موقعة وليست إجازة قرآنية. التقييمات غير الموثوقة معلّقة؛ اعتماد المعلم يحتاج توقيعًا وربطًا محليًا لبطاقته. تشفير التبادل لا يشفر قاعدة البيانات المحلية. لا يوجد تصحيح آلي للتلاوة.</p><p id="offlineDetail" class="note">${offlineReady ? 'التطبيق والنص مُجهزان من ذاكرة المتصفح.' : 'لم يتأكد تجهيز الذاكرة دون اتصال في هذا المتصفح.'} يلزم اختبار فتحه بعد قطع الاتصال على جهازك؛ مسح بيانات المتصفح يحذف السجلات المحلية.</p></section>${accountProfilePanel()}${accessPanel()}${vaultPanel()}${remindersPanel()}` +
    errorLogMarkup()
  );
}
function errorLogMarkup() {
  const log = readErrorLog();
  return `<section class="card error-log"><h2>سجل الأخطاء على هذا الجهاز</h2>${
    log.length
      ? `<p class="muted">${countAr(log.length, 'record')} · آخرها ${esc(new Date(log.at(-1).at).toLocaleString('ar-EG'))}. فيه نص الخطأ ومكانه فقط، بلا أسماء ولا تسجيلات. انسخه وأرسله لمن يصلح التطبيق.</p><details><summary>اعرض الأخطاء</summary><ol class="error-list">${log
          .slice()
          .reverse()
          .map(
            x =>
              `<li><strong>${esc(x.message)}</strong><br><small>${esc(x.at)} · ${esc(x.kind)} · ${esc(x.page || '')} · ${esc(String(x.build || ''))} · ${esc(x.where || '')}</small></li>`
          )
          .join(
            ''
          )}</ol></details><div class="actions"><button type="button" class="btn outline" id="copyErrorLog">انسخ السجل</button><button type="button" class="btn outline" id="clearErrorLog">امسح السجل</button></div>`
      : '<p class="muted">لا أخطاء مسجّلة. إن تعطل شيء يُحفظ وصفه هنا ليُصلح.</p>'
  }</section>`;
}
function bindErrorLog() {
  $('#copyErrorLog')?.addEventListener('click', async () => {
    const text = readErrorLog()
      .map(x => [x.at, x.build, x.kind, x.page, x.message, x.where].join(' | '))
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('نُسخ سجل الأخطاء.');
    } catch {
      toast('تعذر النسخ؛ افتح القائمة وانسخ النص يدويًا.');
    }
  });
  $('#clearErrorLog')?.addEventListener('click', () => {
    try {
      localStorage.removeItem(ERROR_LOG);
    } catch {}
    render();
  });
}
/* Review of build 5 (م2): a device whose clock runs behind the newest record (a cheap tablet loses its date when the battery runs flat) re-offered
   recorded portions and stored records dated before older ones. When the clock is more than a day and a half behind, nothing new is recorded or
   judged until it is set, or until an adult confirms that today's date is right (a clock once set too far ahead left future dates behind). */
const CLOCK_SLACK = 36 * 3600e3;
function clockState(now = Date.now()) {
  let high = 0;
  for (const e of state.events) {
    const t = Date.parse(e.createdAt);
    if (t > high) high = t;
  }
  let accepted = 0;
  try {
    accepted = +localStorage.getItem('rq-clock-accepted:' + (runtimeAccount?.id || '')) || 0;
  } catch {}
  return now < high - CLOCK_SLACK && high > accepted ? { ok: false, days: Math.ceil((high - now) / 864e5), high } : { ok: true };
}
function assertClock() {
  const c = clockState();
  if (!c.ok)
    throw Error(
      `تاريخ هذا الجهاز متأخر ${countAr(c.days, 'day')} عن آخر ما حُفظ في التطبيق. اضبط التاريخ والوقت من إعدادات الجهاز ثم أعد المحاولة؛ بقي كل شيء كما هو.`
    );
}
/* Build 8: a whole-surah recital that waits for whoever hears the child holds his new lessons (no grace any more), so the phone says so once a day
   until it is judged. Text only; the lock screen shows no name. */
function remindWaitingRecitals() {
  try {
    if (!window.RQNative?.notifyWaiting) return;
    const today = localDay(),
      key = 'rq-waiting-reminded:' + (runtimeAccount?.id || '');
    if (localStorage.getItem(key) === today) return;
    const waiting = state.events.filter(
      e => e.type === 'submission' && e.payload.purpose === 'surah-recital' && !RQ.latestReview(state, e.id)
    );
    if (!waiting.length) return;
    const names = [...new Set(waiting.map(e => state.students.find(p => p.id === e.studentId)?.name).filter(Boolean))];
    window.RQNative.notifyWaiting(
      `${names.join('، ')}: ${countAr(waiting.length, 'record')} من تسميع السور ينتظر حكمك. لا يُفتح جديد قبله.`.slice(0, 190)
    );
    localStorage.setItem(key, today);
  } catch {}
}
function showClockBanner() {
  const box = $('#clockBanner');
  if (!box) return;
  const c = clockState();
  box.hidden = c.ok;
  if (c.ok) return box.replaceChildren();
  box.innerHTML = isChildView()
    ? '<strong>⏰ تاريخ الجهاز غير مضبوط.</strong> اطلب من الكبار ضبطه؛ تحفظ تسجيلاتك بعدها.'
    : `<strong>⏰ تاريخ الجهاز متأخر ${countAr(c.days, 'day')} عن آخر تسجيل.</strong> لن يُحفظ تسجيل أو حكم جديد حتى يُضبط التاريخ والوقت من إعدادات الجهاز. <button type="button" class="btn outline" id="clockAccept">التاريخ الآن صحيح؛ تابع</button>`;
  $('#clockAccept')?.addEventListener('click', () => {
    try {
      requireAdult();
      localStorage.setItem('rq-clock-accepted:' + (runtimeAccount?.id || ''), String(c.high));
    } catch (e) {
      return toast(e.message || 'تعذر حفظ التأكيد.');
    }
    render();
  });
}
function render() {
  if (!ready || accountLeaving) return;
  if (typeof settleActiveStudent === 'function') settleActiveStudent(); /* build 28 (cold review, خ1) */
  if (runtimeAccount) {
    RQAccounts.assertRole(runtimeAccount, state.role);
    const roleSelect = $('#role');
    roleSelect.innerHTML = `<option value="student">الطفل</option><option value="${runtimeAccount.role}">${runtimeAccount.role === 'teacher' ? 'المعلم' : 'الأسرة'}</option>`;
    $('#currentAccountAvatar').textContent = Array.from(runtimeAccount.name)[0];
    $('#currentAccountAvatar').title = runtimeAccount.name;
    $('#switchAccount').onclick = requestAccountSwitch;
  }
  if (adultLocked()) {
    adultView = false;
    state.role = 'student';
  }
  /* build 27 (N-B26-03): a redraw of the lesson the child is in (same page, same child) keeps his pending talqin turn; leaving the lesson, or another
     child, stops it as before (bindAudio puts the «انتهيت، نكمل» button back) */
  const keepTalqin =
    typeof talqinWaiting !== 'undefined' &&
    !!talqinWaiting &&
    page === 'lesson' &&
    (location.hash.slice(1) || 'home') === 'lesson' &&
    talqinWaiting.student === state.activeStudentId;
  void stopAllMedia(true, keepTalqin); // A cold recital stops being cold once the child opens a page that shows the text or plays the sheikh (0.41 review: the witness page leaked the passage).
  if (isChildView() && page && !COLD_SAFE_PAGES.includes(page) && typeof coldTask === 'function') {
    try {
      const c = childContext();
      if (coldTask(c.assignment)) childSession().helpOpened = true;
    } catch {}
  }
  if (downloadUrl) {
    URL.revokeObjectURL(downloadUrl);
    downloadUrl = null;
  }
  page = location.hash.slice(1) || 'home';
  if (!['lesson', 'activities'].includes(page)) completedChildContext = null;
  if (page !== 'activities') {
    activityContext = null;
    activityKey = '';
  }
  if (!titles[page] || (isChildView() && !['home', 'lesson', 'follow', 'activities', 'voiceMushaf', 'witness', 'basair'].includes(page)))
    page = 'home';
  if (whoPending && isChildView() && state.students.length > 1) page = 'home';
  /* «من أنا؟» comes before any child page */ nav();
  $('#main').innerHTML = {
    home,
    plan,
    settings: settingsPage,
    lesson,
    reader,
    audio: audioPage,
    library,
    transfer,
    follow,
    students,
    about,
    activities: activitiesPage,
    voiceMushaf: voiceMushafPage,
    voices: voicesPage,
    verify: typeof mushafVerifyPage === 'function' ? mushafVerifyPage : home,
    witness: witnessPage,
    basair: typeof basairPage === 'function' ? basairPage : home,
    live: typeof livePage === 'function' ? livePage : home
  }[page]();
  /* build 26: in the child's lesson the doors step aside; a way back to «اليوم» stays at the top */
  if (isChildView() && page === 'lesson') $('#main').insertAdjacentHTML('afterbegin', '<a class="lesson-exit" href="#home">→ اليوم</a>');
  bind();
  bindTeacherDrafts();
  bindAccess();
  bindDeferredFiles();
  bindDraft();
  bindAudio();
  bindLearning();
  bindActivities();
  bindVoiceMushaf();
  if (typeof bindCompanion === 'function') bindCompanion();
  if (typeof bindBasair === 'function') bindBasair();
  if (typeof bindRetention === 'function') bindRetention();
  if (typeof bindLive === 'function') bindLive();
  if (typeof bindRemoteTeacher === 'function') bindRemoteTeacher();
  bindVoices();
  bindReminders();
  if (typeof bindQr === 'function') bindQr();
  bindMushaf();
  bindManualTimings();
  bindReciterTiming();
  bindVault();
  bindAccountProfile();
  updateRecordingUI();
  connection();
  showClockBanner();
}
function openReader(sid, from = 1, to) {
  readerSurah = sid;
  readerFrom = from;
  readerTo = to || surahs.find(s => s.id === sid).count;
  hiddenVerses = false;
  if (location.hash === '#reader') render();
  else location.hash = 'reader';
}
/* Review of build 5 (ت9): a damaged recording was found only when someone played it or made a backup. The scan opens every recording of this
   account (decrypts and validates it, nothing is written) and names the damaged ones while a good backup may still hold them. */
async function scanRecordings(button) {
  requireAdult();
  const list = state.events.filter(e => ['submission', 'assignment', 'review'].includes(e.type)),
    bad = [];
  button.disabled = true;
  try {
    for (let i = 0; i < list.length; i++) {
      if (i % 20 === 0) button.textContent = `جارٍ الفحص ${fmt(i)} من ${fmt(list.length)}`;
      try {
        await RQStorage.resolveEvent(db, list[i]);
      } catch {
        bad.push(list[i]);
      }
    }
  } finally {
    button.disabled = false;
    button.textContent = 'افحص تسجيلات هذا الجهاز';
  }
  const name = id => state.students.find(p => p.id === id)?.name || '';
  toast(
    bad.length
      ? `وجدنا ${countAr(bad.length, 'record')} تالفًا: ${bad
          .slice(0, 5)
          .map(e => `${name(e.studentId)} · سورة ${e.payload.surah || ''} · ${new Date(e.createdAt).toLocaleDateString('ar-EG')}`)
          .join('؛ ')}. بقيت كما هي؛ استعدها من نسخة احتياطية سابقة إن وُجدت.`
      : `فحصنا ${countAr(list.length, 'record')}؛ كلها سليمة.`
  );
  if (bad.length) logError('integrity', Error(`damaged rows: ${bad.length}`), 'scanRecordings');
}
function bind() {
  /* build 26: «افتح جلسة الطفل» is the header's role switch to the child */
  const openChild = $('#openChildSession');
  if (openChild)
    openChild.onclick = () => {
      const r = $('#role');
      r.value = 'student';
      r.dispatchEvent(new Event('change', { bubbles: true }));
    };
  fillChildrenNow();
  if (typeof bindTalqinAll === 'function') bindTalqinAll();
  if (document.body.classList.contains('young-lesson')) {
    /* build 29 (ع5): once per step, the young child's page opens on the step */
    const stepKey = state.activeStudentId + ':' + (document.querySelector('#childStageTitle')?.textContent || '');
    if (stepKey !== youngScrolledFor) {
      youngScrolledFor = stepKey;
      document.querySelector('.child-stage')?.scrollIntoView?.({ block: 'start' });
    }
  }
  if (typeof bindMushafVerify === 'function') bindMushafVerify();
  if (typeof loadVerifyMarks === 'function' && verifyMarks === null && $('a.settings-row[href="#verify"]'))
    loadVerifyMarks()
      .then(() => location.hash === '#settings' && render())
      .catch(() => {});
  /* build 28: what the chosen child already knows */
  const ks = $('#knownSelect');
  if (ks)
    ks.onchange = async () => {
      try {
        const ticket = requireAdult(),
          sid = state.activeStudentId,
          list = declaredPrefix(+ks.value || 0);
        await updateSettings(
          st => ({
            ...st,
            students: st.students.map(s => {
              if (s.id !== sid) return s;
              const next = { ...s };
              if (list.length) next.declared = list;
              else delete next.declared;
              return next;
            })
          }),
          ticket
        );
        toast(list.length ? 'حُفظ. يبدأ الحفظ الجديد بعد ما يحفظه.' : 'حُفظ: لا سور محفوظة من قبل.');
        render();
      } catch (e) {
        toast(e.message);
        render();
      }
    };
  /* build 28: the young child's screen, on or off for the chosen child */
  const yt = $('#youngToggle');
  if (yt)
    yt.onchange = async () => {
      try {
        const ticket = requireAdult(),
          sid = state.activeStudentId,
          on = yt.checked;
        await updateSettings(st => ({ ...st, students: st.students.map(s => (s.id === sid ? { ...s, simple: on } : s)) }), ticket);
        toast(on ? 'تظهر له الآن شاشة الزر الواحد.' : 'تظهر له الآن الشاشة الكاملة.');
        render();
      } catch (e) {
        toast(e.message);
        render();
      }
    };
  /* build 27: «خطة فلان ←» on the adults' «اليوم» chooses that child and opens his plan */
  document.querySelectorAll('[data-plan-of]').forEach(
    b =>
      (b.onclick = () => {
        const sid = b.dataset.planOf;
        (sid === state.activeStudentId ? Promise.resolve() : switchStudent(sid))
          .then(() => {
            if (location.hash === '#plan') render();
            else location.hash = '#plan';
          })
          .catch(e => toast(e.message));
      })
  );
  bindErrorLog();
  $('#scanRecordings')?.addEventListener('click', e => void scanRecordings(e.currentTarget).catch(err => toast(err.message)));
  $('#followMoreWaiting')?.addEventListener('click', () => {
    followWaiting += FOLLOW_WAITING;
    render();
  });
  document.querySelectorAll('details.review-row').forEach(d => {
    d.ontoggle = () => (d.open ? followOpen.add(d.dataset.row) : followOpen.delete(d.dataset.row));
  });
  $('#followMore')?.addEventListener('click', () => {
    followLimit += FOLLOW_PAGE;
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  });
  bindTrust();
  bindSetup();
  showStorageUse();
  $('#advancedToggle')?.addEventListener('click', () => {
    try {
      localStorage.setItem('rq-advanced', advancedOn() ? '0' : '1');
    } catch {}
    render();
  });
  document.querySelectorAll('[data-part]').forEach(
    b =>
      (b.onclick = () => {
        part = +b.dataset.part;
        render();
      })
  );
  document.querySelectorAll('[data-read]').forEach(b => (b.onclick = () => openReader(+b.dataset.read)));
  document
    .querySelectorAll('[data-student]')
    .forEach(b => (b.onclick = () => void switchStudent(b.dataset.student).catch(error => toast(error.message))));
  $('#newStudent')?.addEventListener('submit', async e => {
    e.preventDefault();
    const d = new FormData(e.target),
      born = String(d.get('born') || ''),
      s = {
        id: uid(),
        name: cleanName(d.get('name')),
        ...(born ? { born, age: RQ.ageOf({ born }) } : { age: +d.get('age'), ageAt: thisMonth() }),
        gender: d.get('gender') === 'girl' ? 'girl' : 'boy',
        level:
          'foundation' /* review 1.0: the level was shown and used by nothing; the field stays in the stored profile for compatibility */
      };
    RQ.validateStudent(s);
    await switchStudent(s.id, { change: st => ({ ...st, students: [...st.students, s], activeStudentId: s.id }) });
    toast('حُفظ ملف مستقل. صدّر بطاقته لربطه بالجهاز الآخر.');
  });
  $('#openAssignment')?.addEventListener('click', () => {
    const a = assignment();
    openReader(surahs.find(s => s.name === a.surah).id, a.fromAyah || 1, a.toAyah);
  });
  $('#practice')?.addEventListener('click', async () => {
    await add('practice', { surah: assignment().surah, assignmentId: taskId() });
    toast('سُجل التدريب؛ اعتماد الإتقان يحدده المعلم.');
  });
  $('#record')?.addEventListener('click', () => startRecording());
  $('#stopLocalRecording')?.addEventListener('click', () => stopAllMedia(true));
  $('#audioFile')?.addEventListener('change', async e => {
    const f = e.target.files[0];
    if (f) {
      const ctx = captureContext();
      await saveAudio(f, ctx);
    }
  });
  $('#repeatAudio')?.addEventListener('change', e => ($('#referencePlayer').loop = e.target.checked));
  $('#readerSurah')?.addEventListener('change', e => {
    if (page === 'audio') {
      readerSurah = +e.target.value;
      readerFrom = 1;
      readerTo = surahs.find(s => s.id === readerSurah).count;
      render();
    } else openReader(+e.target.value);
  });
  $('#applyRange')?.addEventListener('click', () => {
    const a = +$('#readerFrom').value,
      b = +$('#readerTo').value,
      max = surahs.find(s => s.id === readerSurah).count;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a || b > max) return toast('اختر نطاقًا صحيحًا داخل السورة.');
    readerFrom = a;
    readerTo = b;
    render();
  });
  $('#readerSize')?.addEventListener('input', e => {
    $('#verses').style.fontSize = e.target.value + 'px';
    document.querySelectorAll('.fixed-line').forEach(l => (l.style.fontSize = e.target.value + 'px'));
  });
  $('#readerSize')?.addEventListener('change', async e => {
    const n = +e.target.value;
    await updateSettings(s => ({ ...s, readerSize: n }));
    fitMushafLines();
  });
  $('#hideVerses')?.addEventListener('click', () => {
    hiddenVerses = !hiddenVerses;
    render();
  });
  $('#bookmark')?.addEventListener('click', async () => {
    const mark = { surah: readerSurah, from: readerFrom, to: readerTo };
    await updateSettings(s => ({ ...s, students: s.students.map(p => (p.id === s.activeStudentId ? { ...p, bookmark: mark } : p)) }));
    toast('حُفظ موضع القراءة لهذا الطالب.');
  });
  $('#exportKind')?.addEventListener('change', exportSelection);
  $('#encrypt')?.addEventListener('change', e => {
    $('#passwordField').hidden = !e.target.checked;
    $('#downloadReady').innerHTML = '';
  });
  $('#export')?.addEventListener('click', exportPack);
  $('#import')?.addEventListener('click', () => {
    importMode = 'import';
    $('#importFile').click();
  });
  $('#verifyBackup')?.addEventListener('click', () => {
    importMode = 'verify';
    $('#importFile').click();
  });
  if (page === 'transfer') exportSelection();
  $('#surah')?.addEventListener('change', e => {
    const c = surahs.find(s => s.name === e.target.value).count;
    $('#assignFrom').value = 1;
    $('#assignTo').value = c;
  });
  $('#assign')?.addEventListener('submit', assignSubmit);
  document.querySelectorAll('[data-review]').forEach(f => {
    f.onsubmit = e => reviewSubmit(e, f);
    f.elements.scheduleMode.onchange = () => {
      f.elements.nextDate.disabled = f.elements.scheduleMode.value !== 'manual';
    };
    f.querySelectorAll('[data-days]').forEach(
      b =>
        (b.onclick = () => {
          f.elements.scheduleMode.value = 'manual';
          f.elements.nextDate.disabled = false;
          f.elements.nextDate.value = addDays(+b.dataset.days);
        })
    );
  });
  document.querySelectorAll('[data-cert]').forEach(b => (b.onclick = () => certificate(b.dataset.cert)));
  document.querySelectorAll('[data-surah-cert]').forEach(b => (b.onclick = () => surahCertificate(b.dataset.surahCert)));
  document.querySelectorAll('[data-delete-student]').forEach(
    b =>
      (b.onclick = () => {
        try {
          deleteStudentDialog(b.dataset.deleteStudent);
        } catch (error) {
          toast(error.message);
        }
      })
  );
  document.querySelectorAll('[data-reset-picture]').forEach(
    b =>
      (b.onclick = async () => {
        const sid = b.dataset.resetPicture;
        try {
          const ticket = requireAdult();
          await updateSettings(
            st => ({
              ...st,
              students: st.students.map(p => {
                if (p.id !== sid) return p;
                const { picture, ...rest } = p;
                return rest;
              })
            }),
            ticket
          );
          render();
          toast('يختار صورة جديدة عند دخوله التالي.');
        } catch (e) {
          toast(e.message);
        }
      })
  );
  document.querySelectorAll('[data-rename-student]').forEach(
    b =>
      (b.onclick = async () => {
        const sid = b.dataset.renameStudent,
          cur = state.students.find(x => x.id === sid);
        if (!cur) return;
        const input = document.createElement('input'),
          age = document.createElement('input'),
          born = document.createElement('input');
        input.maxLength = 60;
        input.value = cur.name;
        input.setAttribute('aria-label', 'اسم الطالب');
        age.type = 'number';
        age.min = '4';
        age.max = '17';
        age.value = String(RQ.ageOf(cur));
        age.setAttribute('aria-label', 'العمر');
        born.type = 'month';
        born.min = '2008-01';
        born.value = cur.born || '';
        born.setAttribute('aria-label', 'شهر الميلاد (اختياري)');
        const gender = document.createElement('select');
        gender.setAttribute('aria-label', 'ولد أم بنت؟');
        gender.innerHTML = '<option value="boy">ولد</option><option value="girl">بنت</option>';
        gender.value = cur.gender === 'girl' ? 'girl' : 'boy';
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'btn';
        save.textContent = 'حفظ';
        b.replaceWith(input, age, born, gender, save);
        input.focus();
        save.onclick = async () => {
          try {
            const name = cleanName(input.value);
            if (!name) return toast('اكتب اسمًا.');
            const next = { ...cur, name, gender: gender.value === 'girl' ? 'girl' : 'boy' };
            delete next.born;
            delete next.ageAt;
            if (born.value) Object.assign(next, { born: born.value, age: RQ.ageOf({ born: born.value }) });
            else if (+age.value !== RQ.ageOf(cur) || cur.born || !cur.ageAt) Object.assign(next, { age: +age.value, ageAt: thisMonth() });
            else Object.assign(next, { age: cur.age, ageAt: cur.ageAt });
            RQ.validateStudent(next);
            const ticket = requireAdult();
            await updateSettings(st => ({ ...st, students: st.students.map(p => (p.id === sid ? next : p)) }), ticket);
            render();
            toast('حُفظ ملف الطفل.');
          } catch (e) {
            toast(e.message);
          }
        };
      })
  );
  document
    .querySelectorAll('[data-recite-surah]')
    .forEach(b => (b.onclick = () => beginSurahRecital(b.dataset.reciteSurah).catch(e => toast(e.message))));
  document
    .querySelectorAll('[data-recite-prior]')
    .forEach(b => (b.onclick = () => beginSurahRecital(b.dataset.recitePrior, true).catch(e => toast(e.message))));
  document.querySelectorAll('[data-save-marks]').forEach(
    b =>
      (b.onclick = async () => {
        const last = RQ.latestReview(state, b.dataset.saveMarks)?.payload;
        followOpen.add(b.dataset.saveMarks);
        if (!last?.familyJudgement) return;
        b.disabled = true;
        try {
          await addFamilyJudgement(b.dataset.saveMarks, last.familyJudgement, familyRecitationOf(last) || undefined, judgeExtras(b));
        } catch (e) {
          toast(e.message);
        } finally {
          if (b.isConnected) b.disabled = false;
        }
      })
  );
  document.querySelectorAll('[data-family-judge]').forEach(
    b =>
      (b.onclick = async () => {
        const group = [...document.querySelectorAll(`[data-family-judge="${CSS.escape(b.dataset.familyJudge)}"]`)];
        if (group.some(x => x.disabled)) return;
        if (!recordingHeard(b.dataset.familyJudge)) return toast('استمع إلى التسجيل أولًا، ولو بدايته، ثم احكم.');
        group.forEach(x => (x.disabled = true));
        followOpen.add(
          b.dataset.familyJudge
        ); /* the row just judged stays open in the log, so the adult sees the judgement and can add to it */
        try {
          await addFamilyJudgement(b.dataset.familyJudge, b.dataset.judgement, b.dataset.recitation, judgeExtras(b));
        } catch (e) {
          toast(e.message);
        } finally {
          group.forEach(x => {
            if (x.isConnected) x.disabled = false;
          });
        }
      })
  );
  if ($('#nextUnreviewed'))
    $('#nextUnreviewed').onclick = () => {
      const all = [...document.querySelectorAll('article.review.unreviewed')],
        y = window.scrollY + 120,
        next = all.find(a => a.getBoundingClientRect().top + window.scrollY > y) || all[0];
      if (!next) return;
      next.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const d = next.querySelector('details');
      if (d) d.open = true;
      next.querySelector('form select,form input,form textarea')?.focus({ preventScroll: true });
    };
  bindMarkWords(document);
  /* the family's word marks are drawn when the adult opens them (a log of thirty recordings would carry thousands of word buttons otherwise) */
  document.querySelectorAll('details.family-marks').forEach(d => {
    d.ontoggle = () => {
      if (!d.open || d.querySelector('fieldset')) return;
      const sub = state.events.find(e => e.id === d.dataset.marksFor);
      if (!sub) return;
      d.querySelector('summary').insertAdjacentHTML('afterend', wordMarksField(sub, null));
      bindMarkWords(d);
    };
  });
  if ($('#downloadAssignmentSurah'))
    $('#downloadAssignmentSurah').onclick = () => {
      const a = assignment(),
        sid = surahs.find(x => x.name === a.surah)?.id;
      if (!sid) return toast('لم تُحدد سورة التكليف.');
      readerSurah = sid;
      if (!navigator.onLine) return toast('التنزيل يحتاج اتصالًا.');
      downloadSurahTalqin();
    };
}
async function assignSubmit(e) {
  e.preventDefault();
  const form = e.target;
  return teacherSubmit(form, async ticket => {
    const sid = state.activeStudentId,
      a = {
        surah: $('#surah').value,
        fromAyah: +$('#assignFrom').value,
        toAyah: +$('#assignTo').value,
        kind: $('#assignKind').value,
        note: $('#assignNote').value.trim()
      };
    let widened = false;
    if (a.kind !== 'reading' && typeof mushaf !== 'undefined' && mushaf) {
      const sid2 = RQ.surahs.find(s => s.name === a.surah)?.id,
        u = sid2 ? RQMushaf.unitRange(mushaf, sid2, a.fromAyah, a.toAyah) : null;
      if (u && (u.from !== a.fromAyah || u.to !== a.toAyah)) {
        a.fromAyah = u.from;
        a.toAyah = u.to;
        widened = true;
      }
    }
    a.range = `الآيات ${fmt(a.fromAyah)}–${fmt(a.toAyah)}`;
    RQ.validateEvent({ id: 'check', type: 'assignment', studentId: sid, createdAt: new Date().toISOString(), payload: a });
    const file = teacherDraftFile(form, 'referenceFile');
    if (file) a.referenceAudio = await readAudio(file);
    checkAdultTicket(ticket);
    await add('assignment', a, sid);
    clearTeacherDraft(form);
    render();
    toast(widened ? `حُفظ التكليف موسّعًا إلى ${a.range} حتى لا تنقطع آيات متصلة المعنى.` : 'حُفظ تكليف الطالب. صدّره من تبادل الملفات.');
  });
}
async function reviewSubmit(e, form) {
  followOpen.add(form.dataset.review); /* build 18: the row the teacher just judged stays open in the log */
  e.preventDefault();
  return teacherSubmit(form, async ticket => {
    const d = new FormData(form),
      sub = state.events.find(s => s.id === form.dataset.review),
      criteria = { accuracy: +d.get('accuracy'), fluency: +d.get('fluency') };
    if (d.has('recall')) criteria.recall = +d.get('recall');
    if (
      d.get('voiceMushaf') === 'approved-recording' &&
      (!mushaf ||
        !RQVoiceMushaf.scope(
          sub.payload,
          mushaf,
          surahs.find(s => s.name === sub.payload.surah)
        ))
    )
      return toast('إضافة المصحف تحتاج تسجيل آيات كاملة. سجّل المقطع بحدود آيات كاملة ثم راجعه.');
    const feedback = {
      starOne: d.get('starOne').trim(),
      starTwo: d.get('starTwo').trim(),
      nextStep: d.get('nextStep').trim(),
      progress: d.get('progress')
    };
    if (!feedback.starOne || !feedback.starTwo || !feedback.nextStep) return toast('اكتب نقطتي قوة وخطوة واحدة محددة للطفل.');
    const file = teacherDraftFile(form, 'teacherAudio');
    if (file) feedback.teacherAudio = await readAudio(file);
    else if (d.get('keepTeacherAudio') === 'yes') feedback.teacherAudio = reviewFor(sub.id)?.teacherAudio;
    checkAdultTicket(ticket);
    await add(
      'review',
      {
        submissionId: sub.id,
        kind: sub.payload.kind,
        result: d.get('progress') === 'mastered' ? 'approved' : 'practice',
        note: d.get('note').trim(),
        nextDate: d.get('scheduleMode') === 'manual' ? d.get('nextDate') : '',
        scheduleMode: d.get('scheduleMode'),
        criteria,
        ...(d.get('marks') ? { marks: String(d.get('marks')).split(',').filter(Boolean).map(Number) } : {}),
        recallEvidence: d.get('recallEvidence') || 'not-assessed',
        voiceMushaf: d.get('voiceMushaf') === 'approved-recording' ? 'approved-recording' : 'excluded',
        ...feedback
      },
      sub.studentId
    );
    clearTeacherDraft(form);
    render();
    toast('حُفظ التقييم المحلي. صدّره ليصل إلى الأسرة.');
  });
}

function captureContext() {
  if (isChildView()) return childRecordingContext();
  return {
    studentId: state.activeStudentId,
    studentName: student().name,
    assignment: { ...assignment() },
    assignmentId: taskId(),
    kind: $('#taskKind')?.value || assignment().kind || 'memorization'
  };
}
async function readAudio(blob) {
  if (!blob.type.startsWith('audio/') || blob.size === 0 || blob.size > AUDIO_LIMIT)
    throw Error('اختر ملفًا صوتيًا غير فارغ وأقل من ١٢ ميغابايت.');
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(Error('تعذر قراءة الصوت'));
    r.readAsDataURL(blob);
  });
}
async function saveAudio(blob, ctx) {
  await stopAllMedia(true);
  await stageDraft(blob, ctx);
}
function exportEvents(kind) {
  return RQ.buildPack(state, kind, null, 'preview', new Date().toISOString()).events;
}
function exportSelection() {
  const kind = $('#exportKind').value,
    ev = exportEvents(kind),
    encrypt = $('#encrypt');
  if (encrypt) {
    if (kind === 'backup') encrypt.checked = true;
    encrypt.disabled = kind === 'backup';
    $('#passwordField').hidden = !encrypt.checked;
  }
  $('#exportSelection').innerHTML =
    kind === 'profile'
      ? '<div class="note">بطاقة الربط تحمل اسم الطالب ومعرّفه وعمره ومستواه، دون تسجيلات.</div>'
      : kind === 'backup'
        ? `<div class="note">نسخة احتياطية كاملة: ${countAr(state.students.length, 'student')} و${countAr(ev.length, 'record')}، مع المسودات وتوقيت الكلمات وأصوات البيت. مشفرة دائمًا بعبارة مرور، وتُكتب سجلًا سجلًا دون حد ٩٦ ميغابايت. لا تشمل هوية التوقيع أو بصمات الثقة أو تنزيلات الشيوخ. تُستعاد في رفيق القرآن ١٫٠ أو أحدث.</div>${backupCeilingMarkup()}`
        : ev.length
          ? `<p class="muted">حدد السجلات المطلوبة لتصغير الحزمة:</p><div class="export-list">${ev
              .slice()
              .reverse()
              .map(
                e =>
                  `<label class="check"><input type="checkbox" name="exportEvent" value="${e.id}" checked><span>${esc(e.payload.surah || (e.type === 'review' ? 'تقييم تسميع' : 'تدريب'))} · ${esc(e.payload.range || new Date(e.createdAt).toLocaleDateString('ar-EG'))} <small>${size(RQStorage.eventSize(e))}</small></span></label>`
              )
              .join('')}</div>`
          : '<div class="empty">لا توجد سجلات من هذا النوع.</div>';
  $('#downloadReady').innerHTML = '';
}
async function exportPack() {
  const accessTicket = requireAdult();
  const button = $('#export'),
    kind = $('#exportKind').value,
    ids = ['backup', 'profile'].includes(kind) ? null : [...document.querySelectorAll('[name="exportEvent"]:checked')].map(i => i.value),
    encrypted = $('#encrypt').checked,
    password = $('#exportPassword').value;
  button.disabled = true;
  try {
    if (kind === 'backup') {
      $('#exportPassword').value = '';
      await exportBackup(password);
      return;
    }
    const pack = RQ.buildPack(state, kind, ids, uid(), new Date().toISOString());
    if (kind !== 'profile' && !pack.events.length) return toast('حدد سجلًا واحدًا على الأقل.');
    {
      const complete = [];
      for (const event of pack.events) {
        complete.push(await RQStorage.resolveEvent(db, event));
        checkAdultTicket(accessTicket);
      }
      pack.events = complete;
    }
    let body = pack;
    if (encrypted) {
      if (!crypto.subtle) throw Error('التشفير يحتاج HTTPS أو التطبيق المثبت.');
      body = await RQCrypto.encrypt(pack, password);
    }
    const blob = new Blob([JSON.stringify(body)], { type: 'application/octet-stream' });
    if (blob.size > LIMIT) throw Error('الحزمة تتجاوز ٩٦ ميغابايت. اختر عددًا أقل من التسجيلات، أو النسخة الاحتياطية الكاملة.');
    checkAdultTicket(accessTicket);
    offerDownload(blob, `rafiq-${kind}-${Date.now()}.rqpack`, '#downloadReady');
    if (!encrypted && typeof offerQr === 'function') offerQr(pack, '#downloadReady');
    $('#exportPassword').value = '';
    toast('الحزمة جاهزة. اضغط تنزيل الملف أو حفظه على الهاتف.');
  } finally {
    button.disabled = false;
  }
}
function offerDownload(blob, name, target, options = {}) {
  requireAdult();
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(blob);
  const box = $(target);
  if (!box) return;
  box.innerHTML = `<a class="btn" href="${downloadUrl}" download="${name}">↓ تنزيل الملف (${size(blob.size)})</a>${window.RQNative ? '<button class="btn" id="nativeSave">حفظ في ملفات الهاتف</button>' : ''}${!options.noShare && navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: 'application/octet-stream' })] }) ? '<button class="btn outline" id="sharePack">مشاركة الملف</button>' : ''}`;
  $('#nativeSave')?.addEventListener('click', async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await saveNativePackage(blob, name);
      if (RQNativeExport.supported(window.RQNative)) options.onNativeSaved?.();
    } catch (error) {
      if (error.name !== 'AbortError') toast(error.message);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
  $('#sharePack')?.addEventListener('click', async () => {
    try {
      await navigator.share({ files: [new File([blob], name, { type: 'application/octet-stream' })], title: 'رفيق القرآن' });
    } catch (e) {
      if (e.name !== 'AbortError') toast('تعذرت المشاركة؛ نزّل الملف وأرفقه يدويًا.');
    }
  });
}
let importMode = 'import';
$('#importFile').onchange = async e => {
  const files = [...e.target.files],
    verify = importMode === 'verify';
  e.target.value = '';
  importMode = 'import';
  if (!files.length) return;
  try {
    await withAdultFiles(files, 'transfer', selected => (verify ? verifyBackupFile(selected) : importSelectedFiles(selected)));
  } catch (error) {
    toast(friendlyError(error, 'تعذر فتح الملفات.'));
  }
};
function passwordDialog(envelope) {
  const accessTicket = requireAdult();
  const d = $('#importDialog');
  d.innerHTML = `<h2>فتح حزمة مشفرة</h2><p>أدخل عبارة المرور التي شاركها المرسل معك.</p><form id="decryptForm"><label class="field">عبارة المرور<input id="importPassword" type="password" autocomplete="off" required></label><p id="decryptError" class="muted" role="alert"></p><div class="actions"><button class="btn">فتح ومعاينة</button><button class="btn outline" type="button" id="cancelImport">إلغاء</button></div></form>`;
  const operation = createImportTask(d);
  if (!d.open) d.showModal();
  $('#cancelImport').onclick = () => {
    cancelImportTask();
    d.close();
  };
  $('#decryptForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.target.querySelector('button');
    b.disabled = true;
    try {
      if (!crypto.subtle) throw Error('فك التشفير يحتاج HTTPS أو localhost.');
      const password = $('#importPassword').value;
      $('#importPassword').value = '';
      const p = await RQCrypto.decrypt(envelope, password);
      operation.check();
      checkAdultTicket(accessTicket);
      await previewImport(p, { check: () => operation.check() });
    } catch (err) {
      if (operation.signal.aborted) return;
      const box = $('#decryptError');
      if (box && d.open) box.textContent = err.message;
      else toast(err.message);
      b.disabled = false;
    }
  };
}
function profileChangeMarkup(changes) {
  if (!changes.length) return '';
  const labels = {
    dailyQuota: 'مقدار الحفظ الجديد',
    reviewLines: 'أقصى طول لمقطع المراجعة',
    reviewLimit: 'عدد مقاطع المراجعة (قديم)',
    newLimit: 'حد الجديد اليومي',
    reviewMinutes: 'مدة المراجعة اليومية'
  };
  const value = (field, v) =>
    v === undefined
      ? 'الإعداد الافتراضي'
      : field === 'dailyQuota'
        ? {
            ayah: 'آية واحدة',
            1: 'سطر واحد',
            2: 'سطران',
            3: '٣ أسطر',
            4: '٤ أسطر',
            6: '٦ أسطر',
            8: '٨ أسطر',
            10: '١٠ أسطر',
            15: 'صفحة (١٥ سطرًا)',
            page: 'صفحة',
            pages2: 'صفحتان'
          }[v] || esc(v)
        : field === 'reviewMinutes'
          ? countAr(v, 'minute')
          : field === 'reviewLines'
            ? countAr(v, 'line')
            : fmt(v);
  return `<fieldset><legend>إعدادات مختلفة بين الجهازين</legend><p>احتفظ بإعدادات هذا الجهاز، أو اختر القيم التي تريد تحديثها من الحزمة. الخيارات غير محددة مسبقًا.</p>${changes.map((c, i) => `<label class="check"><input type="checkbox" data-profile-change="${i}"><span>${esc(c.name)} · ${labels[c.field] || esc(c.field)}: الحالي ${value(c.field, c.current)} ← الوارد ${value(c.field, c.incoming)}</span></label>`).join('')}</fieldset>`;
}
async function previewImport(p, { check = () => {} } = {}) {
  check();
  const accessTicket = requireAdult();
  if (['rafiq-learning-backup', 'rafiq-learning-part'].includes(p?.format))
    throw Error('هذه نسخة من إصدار تطويري سابق؛ لا تُقرأ في الإصدار ١٫٠. صدّر نسخة احتياطية جديدة (.rqbackup).');
  RQ.validatePack(p); // Preview reads the light view and resolves only the events this pack touches (review 0.37: reading every recording's audio to preview a short review).
  const view = await RQStorage.readView(db),
    byId = new Map(view.events.map(e => [e.id, e])),
    need = new Set();
  for (const e of p.events || []) {
    need.add(e.id);
    if (e.type === 'review') need.add(e.payload?.submissionId);
  }
  for (const e of view.events) if (e.type === 'review' && need.has(e.payload?.submissionId)) need.add(e.id);
  const full = new Map();
  for (const id of need) {
    const v = byId.get(id);
    if (v) full.set(id, await RQStorage.resolveEvent(db, v));
  }
  const previewState = { ...view, events: view.events.map(e => full.get(e.id) || e) };
  await RQTrust.verifyImport([...full.values()], p.events);
  for (const e of p.events || []) validateStudyPayload(e.payload || {});
  check();
  checkAdultTicket(accessTicket);
  const result = RQ.previewMerge(previewState, p),
    d = $('#importDialog');
  pendingPack = p;
  const profiles = p.version === 1 ? [{ id: p.studentId, name: 'ملف من النسخة السابقة' }] : p.students;
  d.innerHTML = `<h2>راجع الحزمة قبل الاستيراد</h2><p>الطلاب: ${profiles.map(s => esc(s.name)).join('، ')}</p><div class="note">سجلات جديدة: ${fmt(result.fresh.length)}<br>ملفات طلاب جديدة: ${fmt(result.profiles.length)}<br>سجلات موجودة سابقًا: ${fmt(p.events.length - result.fresh.length)}</div>${(n => (n ? `<p class="note" id="importWitnessed">في الملف ${fmt(n)} من التسجيلات الجديدة يقول إنه تسميع مباشر أمام شخص. هذا قول الجهاز الذي صدر عنه الملف، ولا يُتحقق منه هنا: لا يثبت به حفظ إلا بحكم «من حفظه» من معلم موثوق أو منكم على التسجيل نفسه.</p>` : ''))(result.fresh.filter(e => e.type === 'submission' && e.payload?.witnessed === true).length)}${profileChangeMarkup(result.profileChanges)}<p class="note">تقييمات موقعة: ${fmt(p.events.filter(e => e.type === 'review' && e.proof).length)} · غير موقعة: ${fmt(p.events.filter(e => e.type === 'review' && !e.proof).length)}. التوقيع الصحيح يحتاج أيضًا إلى ربط بصمة المعلم بالطالب ووصول التسجيل الأصلي.</p><p class="muted">لن تُستبدل أسماء الطلاب الموجودة. ${result.duplicate ? 'سبق استيراد الحزمة؛ لن تتكرر البيانات.' : 'تحقق من الطالب والمرسل قبل الحفظ.'}</p><div class="actions"><button class="btn" id="confirmImport">تأكيد الاستيراد</button><button class="btn outline" id="cancelImport">إلغاء</button></div>`;
  const operation = createImportTask(d);
  if (!d.open) d.showModal();
  $('#cancelImport').onclick = () => {
    cancelImportTask();
    pendingPack = null;
    d.close();
  };
  $('#confirmImport').onclick = async () => {
    const pack = pendingPack;
    if (!pack) return;
    const profileUpdates = result.profileChanges
      .filter((c, i) => d.querySelector('[data-profile-change="' + i + '"]')?.checked)
      .map(c => ({ studentId: c.studentId, field: c.field, expected: c.current, value: c.incoming }));
    $('#confirmImport').disabled = true;
    let count = 0;
    try {
      await writeQueue;
      operation.check();
      const saved = await RQStorage.read(db);
      operation.check();
      await RQTrust.verifyImport(saved.events, pack.events);
      const snapshot = RQTrust.snapshot(saved.events);
      await update(
        st => {
          operation.check();
          if (RQTrust.snapshot(st.events) !== snapshot) throw Error('تغيّرت السجلات أثناء التحقق؛ أعد معاينة الحزمة قبل حفظها.');
          const r = RQ.previewMerge(st, pack, { profileUpdates });
          count = r.fresh.length;
          return r.next;
        },
        accessTicket,
        { full: true, signal: operation.signal }
      );
      if (operation.signal.aborted) {
        render();
        return;
      }
      d.close();
      pendingPack = null;
      render();
      toast(`تم الحفظ. السجلات الجديدة: ${countAr(count, 'record')}. اختر الطالب من القائمة العليا عند الحاجة.`);
    } catch (err) {
      if (operation.signal.aborted) return;
      toast(err.message);
      if ($('#confirmImport')) $('#confirmImport').disabled = false;
    }
  };
}
// Surahs the student has completed: approved submissions whose word portions cover every word of the surah.
// Teacher taps the words the child stumbled on; they travel in the review and are shown to the child softly at the next revision.
function wordMarksField(s, r) {
  if (!mushaf || !s.payload.study) return '';
  const sid = surahs.find(x => x.name === s.payload.surah)?.id;
  if (!sid) return '';
  const words = RQMushaf.bounds(mushaf, sid, s.payload.fromAyah, s.payload.toAyah).filter(
      w => w[0] >= s.payload.study.fromWord && w[0] <= s.payload.study.toWord && !RQMushaf.isMarker(w)
    ),
    marked = new Set(r?.marks || []);
  return `<fieldset class="word-marks"><legend>مواضع التعثر (اضغط الكلمة)</legend><p class="muted">تظهر للطفل مظللة بهدوء عند مراجعته القادمة، دون كلمة «خطأ».</p><div class="fixed-mushaf mark-words">${words.map(w => `<button type="button" class="mark-word ${marked.has(w[0]) ? 'marked' : ''}" data-mark="${w[0]}" aria-pressed="${marked.has(w[0])}">${esc(w[4])}</button>`).join(' ')}</div><input type="hidden" name="marks" value="${[...marked].join(',')}"></fieldset>`;
}
function weekLineMarkup() {
  const w = RQLearning.weekSummary(state.events, state.activeStudentId, localDay()),
    p = RQ.plural;
  const line = w.quiet
    ? `هذا الأسبوع لم يفتح ${esc(student().name)} درسًا. لا لوم؛ جلسة قصيرة اليوم تكفي للعودة.`
    : `هذا الأسبوع: ${w.activeDays === 1 ? 'يوم واحد نشط' : w.activeDays === 2 ? 'يومان نشطان' : p(w.activeDays, 'يوم واحد', 'يومان', 'أيام', 'يومًا') + ' نشطة'} · ${w.talqinSessions ? p(w.talqinSessions, 'جلسة تلقين واحدة', 'جلستا تلقين', 'جلسات تلقين', 'جلسة تلقين') : 'لا تلقين بعد'} · ${w.attempts ? p(w.attempts, 'تسميع واحد', 'تسميعان', 'تسميعات', 'تسميعًا') : 'لا تسميع بعد'}${w.teacherReplies ? ' · ' + p(w.teacherReplies, 'ردّ واحد من المعلم', 'ردّان من المعلم', 'ردود من المعلم', 'ردًّا من المعلم') : ''}${w.witnessed ? ' · ' + p(w.witnessed, 'سمعه أحد الكبار مرة', 'سمعه أحد الكبار مرتين', 'مرات سمعه فيها الكبار', 'مرة سمعه فيها الكبار') : ''}${w.surahs.length ? ' · في ' + w.surahs.map(s => 'سورة ' + esc(s)).join(' و') : ''}.`;
  return `<section class="card week-line"><span class="badge">سطر الأسبوع</span><p>${line}</p></section>`;
}
/* Build 18 (fresh review of 1.0, P1-1): the garden asked for the certificates once per surah, and each answer walked every record once per recording —
   48 × recordings × records at every drawing of the child's home (5 s on a phone after two months for three children). Both are now computed once for
   the records, the authority and the family's registry they come from. The cache hangs on the function itself, so the function still stands alone.
   A copy of the list is returned: a caller may sort it. */
function completedSurahs(sid = state.activeStudentId) {
  if (!mushaf?.words) return [];
  const ev = state.events,
    own = typeof familyOwn !== 'undefined' ? familyOwn : null,
    auth = state.reviewAuthority,
    key = [
      ev.length,
      ev.at(-1)?.id || '',
      own ? own.size : 0,
      (auth?.verifiedReviewIds || []).length,
      (auth?.familyReviewIds || []).length
    ].join(':');
  let c = completedSurahs.cache;
  if (!c || c.ev !== ev || c.auth !== auth || c.own !== own || c.data !== mushaf || c.key !== key)
    c = completedSurahs.cache = { ev, auth, own, data: mushaf, key, bySid: new Map() };
  if (!c.bySid.has(sid))
    c.bySid.set(
      sid,
      RQMushaf.completedSurahs(mushaf, surahs, state.events, sid, id => RQ.latestReview(state, id), witnessReview)
    );
  return c.bySid.get(sid).slice();
}
/* Build 11: the accepted judgement of a recording that assessed memorization. A signed judgement of the recitation alone (the remote sheikh on the
   recording of a direct recital) becomes the latest judgement, and must not erase what the one who heard the recital said of the memorization.
   Build 18 (P1-1): one pass over the records answers for every recording, by the same rule — the latest accepted judgement that said something of
   memorization, a later one of equal time winning by its place in the records. */
function witnessReview(subId) {
  const ev = state.events,
    own = typeof familyOwn !== 'undefined' ? familyOwn : null,
    auth = state.reviewAuthority,
    key = [ev.length, ev.at(-1)?.id || '', own ? own.size : 0, (auth?.verifiedReviewIds || []).length].join(':');
  let ix = witnessReview.index;
  if (!ix || ix.ev !== ev || ix.auth !== auth || ix.own !== own || ix.key !== key) {
    const signed = new Set(auth?.verifiedReviewIds || []),
      best = new Map();
    for (const e of ev) {
      if (e.type !== 'review' || !(e.payload.criteria?.recall >= 1)) continue;
      if (!signed.has(e.id) && !(e.payload.by === 'family' && !e.proof && typeof familyOwn !== 'undefined' && familyOwn.has(e.id)))
        continue;
      const b = best.get(e.payload.submissionId);
      if (!b || b.createdAt.localeCompare(e.createdAt) <= 0) best.set(e.payload.submissionId, e);
    }
    ix = witnessReview.index = { ev, auth, own, key, best };
  }
  return ix.best.get(subId) || null;
}
/* Build 11: the certificate carries the two stamps — who heard the direct recital, and who approved the recitation. */
function certificateStamps(item) {
  const find = id => state.events.find(e => e.id === id),
    m = find(item.memory?.reviewId),
    r = find(item.recitation?.reviewId),
    day = at => esc(new Date(at).toLocaleDateString('ar-EG-u-nu-arab', { day: 'numeric', month: 'long' })),
    signedName = e =>
      (t => (t ? esc(t.name) + (t.rank === 'mujaz' ? ' (مجاز)' : t.rank === 'teacher' ? ' (غير مجاز)' : '') : 'المعلم'))(
        typeof teacherByFingerprint === 'function' ? teacherByFingerprint(e.proof?.fingerprint, e.studentId) : null
      ),
    witness = !m
      ? ''
      : m.proof
        ? signedName(m)
        : m.payload.heardBy
          ? hearerLabel(m.payload.heardBy)
          : m.payload.familyRelay === 'teacher'
            ? 'المعلم'
            : 'أحد الأهل',
    recitation = !r
      ? ''
      : r.proof
        ? typeof signedApprovalLine === 'function'
          ? signedApprovalLine(r.proof.fingerprint, r.studentId)
          : 'اعتمده معلم بتوقيعه'
        : approvalLine(r.payload);
  return `الحفظ: سرد مباشر أمام ${witness} · ${m ? day(m.createdAt) : ''}<br>التلاوة: ${recitation} · ${r ? day(r.createdAt) : ''}<br>`;
}
function surahCertificate(surahId) {
  const child = isChildView();
  if (!child) requireAdult();
  const item = completedSurahs().find(c => c.surah.id === +surahId && c.status === 'certified');
  if (!item) return;
  const p = student(),
    opening = mushaf.words
      .filter(w => w[1] === item.surah.id && w[2] === 1 && !RQMushaf.isMarker(w))
      .map(w => w[4])
      .join(' ');
  $('#main').innerHTML =
    `${heading('شهادة إتمام سورة', 'تشجيعية · تُلصق في دفتر الإنجاز')}<div class="certificate surah-certificate"><span class="logo">۞</span><p>رفيق القرآن</p><h2>شهادة إتمام</h2><h3>${esc(p.name)}</h3><p>أتمّ حفظ</p><h2 class="cert-surah">سورة ${esc(item.surah.name)}</h2><p class="cert-opening fixed-mushaf">${esc(opening)}</p><p>${RQ.plural(item.surah.count, 'آية واحدة', 'آيتان', 'آيات', 'آية')} · سردها كاملة من حفظه · ${esc(new Date(item.approvedAt).toLocaleDateString('ar-EG-u-nu-arab', { year: 'numeric', month: 'long', day: 'numeric' }))}</p><p>بارك الله فيك، وجعل القرآن ربيع قلبك.</p>${child ? '' : `<small>${certificateStamps(item)} · شهادة تشجيعية، ليست إجازة قرآنية</small>`}</div><div class="actions">${child ? '' : '<button class="btn" id="printCert">طباعة / حفظ PDF</button>'}<button class="btn outline" id="backCert">${child ? 'أعود' : 'عودة'}</button></div>`;
  if ($('#printCert')) $('#printCert').onclick = () => printNow();
  $('#backCert').onclick = render;
}
// «أحفظها من قبل» (owner decision, 1 Nov 2026): any surah not yet certified can be recited whole from memory; the adults' judgement decides (RQRevision.priorRecitals).
const JUZ_GROUPS = [
  { name: 'جزء عمّ', from: 78, to: 114 },
  { name: 'جزء تبارك', from: 67, to: 77 }
];
function priorSurahsMarkup(all) {
  const child = isChildView(),
    prior = RQRevision.priorRecitals(state, state.activeStudentId),
    skip = new Set(all.map(c => c.surah.id));
  if (child) {
    const groups = JUZ_GROUPS.map(g => ({ g, list: surahs.filter(x => x.id >= g.from && x.id <= g.to && !skip.has(x.id)) })).filter(
      x => x.list.length
    );
    if (!groups.length) return '';
    return `<details class="prior-surahs"><summary>📖 سور أحفظها من قبل</summary><p class="muted">إن كنت تحفظ سورة من قبل، سمّعها كاملة من حفظك في تسجيل واحد. يحكم عليها الكبار: إن كانت محفوظة دخلت مراجعتك، ولا يأتيك فيها درس جديد.</p>${groups
      .map(
        ({ g, list }) =>
          `<h3>${g.name}</h3><div class="actions">${list
            .map(x => {
              const st = prior.get(x.name) || ((student().declared || []).includes(x.id) ? { status: 'known' } : null);
              return st?.pending
                ? `<button class="btn outline" disabled data-prior-pending="${x.id}">⏳ سورة ${esc(x.name)} · بانتظار حكم الكبار</button>`
                : st?.status === 'known'
                  ? `<button class="btn outline" data-recite-prior="${x.id}">◐ سورة ${esc(x.name)} · تحفظها، سمّعها لتنال شهادتها</button>`
                  : `<button class="btn outline" data-recite-prior="${x.id}">🎙 سورة ${esc(x.name)}</button>`;
            })
            .join(' ')}</div>`
      )
      .join('')}</details>`;
  }
  const rows = [...prior.values()],
    a = assignment(),
    cur = prior.get(a.surah),
    certifiedIds = new Set(all.filter(c => c.status === 'certified').map(c => c.surah.id));
  if (!rows.length) return '';
  const dates = new Map(
    RQRevision.plans(state, state.activeStudentId, mushaf)
      .filter(p => p.notKnown)
      .map(p => [p.submission.payload.surah, p.due])
  ); /* a teacher's date on a surah that is not known (review of 40c598f) */
  return `<h2>«أحفظها من قبل»</h2><p class="muted">تسميع السورة كاملة من الحفظ. «سمّعها من حفظه»: تدخل المراجعة ويتخطاها الدرس الجديد، والشهادة إن اكتمل الحكم. «بمساعدة قليلة»: تدخل المراجعة قريبًا ويتخطاها الدرس، والشهادة بعد تسميع لاحق يُعتمد. «نعيدها غدًا»: تُحفظ في الدرس بالمقاطع، والتسجيل محفوظ.</p>${cur?.status === 'known' && (a.kind || 'memorization') === 'memorization' ? `<p class="note">التكليف الحالي (سورة ${esc(a.surah)}) يحفظه الطفل من قبل، فلا درس جديد فيه. أعطه تكليفًا جديدًا.</p>` : ''}<div class="actions">${rows.map(x => `<span class="badge">سورة ${esc(x.surah)} · ${x.pending ? 'تسميع بانتظار حكمك' : x.status === 'known' ? (certifiedIds.has(surahs.find(s => s.name === x.surah)?.id) ? 'يحفظها · شهادتها في دفتر الإنجاز' : x.recitals.some(r => r.rating === 'easy') ? 'يحفظها' : 'يحفظها بمساعدة قليلة · تُراجع قريبًا · الشهادة بعد تسميع يُعتمد') : 'تُحفظ في الدرس من جديد' + (dates.has(x.surah) ? ' · موعد تسميع حدده المعلم في ' + esc(dates.get(x.surah)) + '؛ لم تُعتمد محفوظة بعد' : '')}</span>`).join(' ')}</div>`;
}
function surahCertificatesMarkup() {
  const all = completedSurahs(),
    done = all.filter(c => c.status === 'certified'),
    ready = all.filter(c => c.status === 'ready'),
    held = all.filter(c => c.status === 'memorized'),
    prov = all.filter(c => c.status === 'provisional'),
    priorPart = mushaf?.words ? priorSurahsMarkup(all) : '';
  if (!all.length && !priorPart) return '';
  const child = isChildView();
  return `<section class="card surah-certs">${done.length ? `<h2>${child ? '✧ سور أتممتها' : 'شهادات السور المكتملة'}</h2><p class="muted">${child ? 'سمّعت كل سورة منها كاملة أمام أحد الكبار.' : 'سردها الطفل كاملة أمام من سمعه، واعتُمدت تلاوتها. اطبع الشهادة ليلصقها الطفل في دفتر الإنجاز.'}</p><div class="actions">${done.map(c => `<button class="btn outline" data-surah-cert="${c.surah.id}">${child ? '✧ ' : '🖨 '}سورة ${esc(c.surah.name)}</button>`).join('')}</div>` : ''}${held.length ? `<h2>${child ? '✓ سور حفظتها' : 'سور حفظها، وشهادتها تنتظر'}</h2><p class="muted">${child ? 'سردتها كاملة من حفظك أمام من سمعك. شهادتها حين تُعتمد تلاوتك.' : 'سردها كاملة أمام من سمعه فثبت حفظها. الشهادة حين تُعتمد تلاوتها: من الشيخ على التسجيل، أو تحكم أنت «صحيحة بلا أخطاء».'}</p><div class="actions">${held.map(c => `<span class="badge">سورة ${esc(c.surah.name)}</span>`).join(' ')}</div>` : ''}${prov.length ? `<h2>${child ? '◐ سور تنتظر أن أسردها أمام أحد' : 'حفظ مؤقت، ينتظر السرد المباشر'}</h2><p class="muted">${child ? 'سمّعتها في تسجيل وحدك. اسردها كاملة أمام أحد الكبار ليثبت حفظها.' : 'سُمّعت من الحفظ في تسجيل الطفل وحده، ففُتح له ما بعدها. الحفظ يثبت بسرد السورة كاملة أمامك أو أمام الشيخ من «تسميع مباشر»، والشهادة بالختمين: الحفظ والتلاوة.'}</p><div class="actions">${prov.map(c => `<span class="badge">سورة ${esc(c.surah.name)}${c.recitation ? ' · تلاوتها معتمدة' : ''}</span>`).join(' ')}</div>` : ''}${ready.length ? `<h2>${child ? '🎙 سور جاهزة للتسميع كاملة' : 'سور جاهزة للشهادة'}</h2><p class="muted">${child ? 'حفظت كل مقاطعها. سمّعها كلها من حفظك أمام أحد الكبار لتنال شهادتها.' : 'سمّع كل مقاطعها من حفظه. الشهادة بختمين: سرد السورة كاملة أمام من يسمعه («تسميع مباشر»)، واعتماد تلاوتها.'}</p><div class="actions">${ready.map(c => (child ? `<button class="btn ${c.pendingRecital ? 'outline' : 'child-primary'}" data-recite-surah="${c.surah.id}">${c.pendingRecital ? '⏳ ' : '🎙 '}سورة ${esc(c.surah.name)}${c.pendingRecital ? ' · بانتظار حكم الكبار' : ''}</button>` : `<span class="badge">سورة ${esc(c.surah.name)}${c.pendingRecital ? ' · تسميع كامل بانتظار حكمك' : ''}</span>`)).join(' ')}</div>` : ''}${priorPart}</section>`;
}
function certificate(id) {
  const child = isChildView();
  if (!child) requireAdult();
  const s = state.events.find(e => e.id === id && e.type === 'submission'),
    r = reviewFor(id);
  if (!s || !RQLearning.mastered(r, s.payload.kind)) return;
  const p = state.students.find(p => p.id === s.studentId);
  $('#main').innerHTML =
    `${heading('شهادة تشجيعية', 'لتكليف محدد · لا تعني إتمام السورة أو الجزء')}<div class="certificate"><span class="logo">۞</span><p>رفيق القرآن</p><h2>شهادة تشجيع</h2><h3>${esc(p.name)}</h3><p>تقديرًا لإنجاز تكليف ${esc(kindNames[s.payload.kind])}</p><h3>سورة ${esc(s.payload.surah)}${Number.isInteger(s.payload.fromAyah) && Number.isInteger(s.payload.toAyah) ? ` · ${s.payload.fromAyah === s.payload.toAyah ? 'الآية ' + fmt(s.payload.fromAyah) : 'الآيات ' + fmt(s.payload.fromAyah) + '–' + fmt(s.payload.toAyah)}` : ' · ' + esc(s.payload.range)}</h3><p>بارك الله في جهدك وزادك علمًا وإتقانًا.</p>${child ? '' : `<small>تجريبية · ${r?.payload?.by === 'family' ? (r.payload.heardBy ? 'تستند إلى حكم ' + esc(hearerLabel(r.payload.heardBy)) + ' كما أدخلته الأسرة، غير موقّع' : 'تستند إلى حكم أدخلته الأسرة، غير موقّع') : strictStudent(s.studentId) ? 'تستند إلى تقييم موقّع لمعلم موثوق؛ الشهادة المطبوعة نفسها غير موقعة رقميًا' : 'تقييم محلي غير موثق الهوية'} · ليست إجازة قرآنية</small>`}</div><div class="actions">${child ? '' : '<button class="btn" id="printCert">طباعة / حفظ PDF</button>'}<button class="btn outline" id="backCert">${child ? 'أعود إلى محاولاتي' : 'عودة للسجل'}</button></div>`;
  if ($('#printCert')) $('#printCert').onclick = () => printNow();
  $('#backCert').onclick = render;
}
function connection() {
  $('#connection').textContent = navigator.onLine ? 'اتصال متاح' : 'دون اتصال';
}
$('#importDialog').addEventListener('close', () => {
  const dialog = $('#importDialog');
  if (!dialog.open) {
    dialog.replaceChildren();
    dialog.oncancel = null;
    dialog.onclose = null;
    pendingPack = null;
  }
});
$('#role').onchange = async e => {
  const role = e.target.value;
  try {
    if (role === 'student' && adultLocked()) {
      /* the adults' session already ended (five minutes, or the app left): going to the child's view needs no password (build 6) */
      adultView = false;
      lockAdultAccess();
      return render();
    }
    const ticket = requireAdult();
    await updateSettings(s => ({ ...s, role }), ticket);
    rememberAdultRole(role);
    adultView = false;
    if (role === 'student') lockAdultAccess();
  } catch (err) {
    toast(err.message || 'تعذر تغيير الواجهة.');
  }
  render();
};
$('#activeStudent').onchange = e => void switchStudent(e.target.value).catch(error => toast(error.message));
window.addEventListener('hashchange', render);
window.addEventListener('online', connection);
window.addEventListener('offline', connection);
window.addEventListener('beforeunload', e => {
  if (recordContext) {
    e.preventDefault();
    e.returnValue = '';
  }
});
/* Review of build 5 (م7): a failure nobody sees cannot be fixed. Every uncaught error and rejection is kept on this device (the last 50, message and
   place only — never the child's data), and the adults read or copy them in «عن التطبيق». A synchronous error was silent before. */
const APP_BUILD = 10038,
  ERROR_LOG = 'rq-error-log',
  ERROR_KEEP = 50;
function readErrorLog() {
  try {
    const v = JSON.parse(localStorage.getItem(ERROR_LOG) || '[]');
    return Array.isArray(v) ? v.filter(x => x && typeof x.at === 'string' && typeof x.message === 'string').slice(-ERROR_KEEP) : [];
  } catch {
    return [];
  }
}
function logError(kind, err, where = '') {
  const message = String(err?.message || err || 'خطأ غير معروف').slice(0, 300),
    stack = String(err?.stack || where || '')
      .split('\n')
      .slice(0, 4)
      .join(' | ')
      .slice(0, 400);
  try {
    const log = readErrorLog();
    log.push({ at: new Date().toISOString(), kind, message, where: stack, page: typeof page === 'string' ? page : '', build: APP_BUILD });
    localStorage.setItem(ERROR_LOG, JSON.stringify(log.slice(-ERROR_KEEP)));
  } catch {}
  return message;
}
window.addEventListener('unhandledrejection', e => {
  logError('rejection', e.reason);
  toast(e.reason?.message || 'تعذر إكمال العملية؛ تحقق من مساحة التخزين ثم أعد المحاولة.');
});
window.addEventListener('error', e => {
  if (!e.error && !e.message) return; /* a resource that failed to load (an image, an audio file) has its own message where it is used */
  logError('error', e.error || e.message, (e.filename || '').split('/').pop() + ':' + (e.lineno || 0));
  toast(e.error?.message || 'حدث خطأ غير متوقع؛ حُفظ وصفه في «عن التطبيق». أعد المحاولة.');
});
/* build 7 (م11): long recordings are sealed and opened off the page's thread */
try {
  if (typeof Worker === 'function') RQVaultStorage.useWorker(() => new Worker('vault-worker.js'));
} catch {}
(async () => {
  if (window.RQPreflightOk === false) return; /* preflight.js says what to update (build 6, م6) */
  try {
    if (typeof location !== 'undefined' && location.protocol === 'file:') {
      document.documentElement?.classList?.remove('fonts-pending');
      $('#main').innerHTML =
        '<section class="card"><h1>هذه النسخة لا تُفتح كملف محلي</h1><p>عند فتح التطبيق من ملف HTML محلي تستطيع أي صفحة محلية أخرى في المتصفح نفسه قراءة حسابات الأطفال وتسجيلاتهم. استعمل تطبيق أندرويد أو الموقع عبر HTTPS.</p></section>';
      return;
    }
    void prepareOfflineShell();
    try {
      if (document.fonts?.load) await Promise.race([document.fonts.load('32px HafsOfficial'), new Promise(r => setTimeout(r, 4000))]);
    } catch {}
    document.documentElement?.classList?.remove('fonts-pending');
    const accountSession = await RQAccountsUI.enter();
    db = accountSession.database;
    state = { ...(await RQStorage.readView(db)) };
    if (typeof cleanupStagedRestores === 'function') void cleanupStagedRestores();
    await loadAdultAccess({ authenticatedStartup: !accountSession.device });
    if (accountSession.device) {
      startDeviceSession(accountSession);
      whoPending = state.students.length > 1;
    } else startAccountSession(accountSession);
    if (typeof loadFamilyOwn === 'function') await loadFamilyOwn().catch(() => {});
    await loadSecurity();
    await loadRecordingDrafts();
    try {
      await loadVoices();
    } catch {}
    if (window.RQEmbedded) quran = window.RQEmbedded;
    else
      try {
        const controller = new AbortController(),
          timeout = setTimeout(() => controller.abort(), 8000);
        let r;
        try {
          r = await fetch('./data/quran.json', { signal: controller.signal });
        } finally {
          clearTimeout(timeout);
        }
        if (r.ok) {
          const data = await r.json();
          if (data.verses?.length === 995) quran = data;
        }
      } catch {}
    const b = student().bookmark;
    if (b) {
      readerSurah = b.surah;
      readerFrom = b.from;
      readerTo = b.to;
    }
    if (window.RQNative || window.RQEmbedded || location.protocol === 'rafiq:') offlineReady = true;
    try {
      const data = window.RQEmbeddedMushaf || (await (await fetch('./data/mushaf.json')).json());
      mushaf = RQMushaf.validate(data);
      /* build 25: the page fonts' glyph codes; the general font stays where they are missing (the single-file edition has none) */
      if (!window.RQEmbeddedMushaf)
        try {
          qcfCodes = loadQcfCodes(await (await fetch('./data/qcf2-codes.json')).json());
        } catch {
          qcfCodes = null;
        }
    } catch {
      toast('لم يكتمل تحميل تخطيط المصحف؛ سيُستخدم العرض السابق حتى تعيد فتح التطبيق.');
    }
    ready = true;
    remindWaitingRecitals();
    render();
  } catch (err) {
    (runtimeAccount ? $('#main') : $('#accountEntry')).innerHTML =
      '<div class="card">' +
      esc(err.message || 'تعذر فتح التخزين المحلي. افتح التطبيق في متصفح يسمح بالتخزين لتجنب فقدان العمل.') +
      '</div>';
  }
})();

// Printing in the APK covers the app with the system print dialog; the page must not lock or re-render under it (0.41 review F5).
function printNow() {
  if (window.RQNative) {
    window.RQPrinting = true;
    setTimeout(() => {
      window.RQPrinting = false;
    }, 120000);
    window.RQNative.printPage();
  } else window.print();
}
window.addEventListener('focus', () => {
  window.RQPrinting = false;
});
// Android back: close the top dialog first (a QR camera keeps running behind otherwise).
function appBack() {
  const d = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (d) {
    if (typeof qrScanStop === 'function' && qrScanStop) qrScanStop();
    d.close();
    return true;
  }
  return false;
}
window.RQApp = {
  onBack: appBack,
  onBackground: () => {
    if (window.RQPrinting) return;
    RQAccountsUI.onBackground();
    lockAdultAccess();
    lockSigning();
    nativeExporter?.cancel();
    void stopAllMedia(true);
    /* build 7: whoever picks the phone up next says who he is, with his picture */
    if (ready && state.students.length > 1) {
      whoPending = true;
      if (typeof whoStep !== 'undefined') whoStep = null;
      if (!document.querySelector('dialog[open]')) setTimeout(render, 0); /* never under an open restore or export */
    }
  }
};
// In the APK, a source or licence file of the app opens in a dialog; leaving the page would reload the app and ask for the password again (0.41 review).
document.addEventListener('click', async e => {
  const a = e.target.closest('a');
  if (!window.RQNative || !a) return;
  if (a.hasAttribute('download')) {
    e.preventDefault();
    toast('استعمل زر «حفظ في ملفات الهاتف».');
    return;
  }
  if (a.target !== '_blank') return;
  e.preventDefault();
  let local = null;
  try {
    const u = new URL(a.href, location.href);
    if (u.origin === location.origin) local = u;
  } catch {}
  if (!local) {
    window.RQNative.openLink(a.href);
    return;
  }
  try {
    const t = await (await fetch(local.href)).text(),
      d = $('#lineDialog');
    d.innerHTML = `<h2>${esc(local.pathname.split('/').pop())}</h2><pre style="white-space:pre-wrap;max-height:60vh;overflow:auto;direction:ltr;text-align:left">${esc(t.slice(0, 200000))}</pre><div class="actions"><button class="btn" type="button" id="closeTextDialog">إغلاق</button></div>`;
    if (!d.open) d.showModal();
    $('#closeTextDialog').onclick = () => d.close();
  } catch {
    toast('تعذر فتح الملف.');
  }
});

async function prepareOfflineShell() {
  if (!window.RQNative && !window.RQEmbedded && location.protocol !== 'rafiq:' && 'serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js');
      navigator.serviceWorker.addEventListener('message', e => {
        if (e.data?.type === 'OFFLINE_READY') {
          offlineReady = true;
          if ($('#offlineStatus'))
            $('#offlineStatus').textContent = '✓ ملفات التطبيق والنص مُجهزة في ذاكرة هذا المتصفح. صدّر نسخة احتياطية لسجلاتك.';
          if ($('#offlineDetail'))
            $('#offlineDetail').textContent =
              'التطبيق والنص مُجهزان من ذاكرة المتصفح. اختبر فتحهما بعد قطع الاتصال على جهازك؛ مسح بيانات المتصفح يحذف السجلات المحلية.';
        }
      });
      const reg = await navigator.serviceWorker.ready;
      reg.active?.postMessage({ type: 'CHECK_OFFLINE' });
    } catch {
      toast('لم يتأكد تجهيز العمل دون اتصال؛ تصفح النسخة المتصلة متاح.');
    }
  }
}
