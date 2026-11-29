'use strict';
let adultView = false,
  completedChildContext = null;
const childSessions = new Map(),
  childReviewContexts = new Map(),
  voiceCued = new Set();
// Story and completion phrases are cued once per surah per session, after a tap (home → lesson, or landing on a completed task).
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function')
  document.addEventListener('rq-talqin-done', () => {
    if (typeof isChildView !== 'function' || !isChildView() || typeof add !== 'function') return;
    const c = childContext(),
      a = c.assignment;
    add('practice', {
      surah: a.surah,
      assignmentId: c.assignmentId || '',
      source: 'talqin',
      reciter: typeof talqinReciter === 'function' ? talqinReciter() : '',
      fromAyah: a.fromAyah,
      toAyah: a.toAyah
    })
      .catch(() => {})
      .then(() => {
        if (typeof showTalqinDone === 'function') showTalqinDone();
      });
  });
function talqinResumeOffer(sel) {
  if (typeof talqinSaved !== 'function' || typeof RQAudioCore === 'undefined') return null;
  const keep = audioPlayingReciter;
  try {
    audioPlayingReciter = RQAudioCore.reciter(sel).id;
    return talqinSaved();
  } finally {
    audioPlayingReciter = keep;
  }
}
// Words the teacher marked in reviews of this student's attempts at this surah (latest review per attempt).
// A06 (0.43): only active marks are shown. A mark closes when a later passing judgement (approved, or full accuracy) covers the word and does not mark it again;
// a practice judgement without marks proves nothing. The history stays in the events.
function activeMarks(subs, reviewOf) {
  const out = new Set();
  for (const s of subs.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const r = reviewOf(s.id);
    if (!r) continue;
    const st = s.payload?.study,
      marks = new Set(r.marks || []),
      passed = r.result === 'approved' || r.criteria?.accuracy === 3;
    if (passed && st && Number.isInteger(st.fromWord) && Number.isInteger(st.toWord))
      for (const m of [...out]) if (m >= st.fromWord && m <= st.toWord && !marks.has(m)) out.delete(m);
    for (const m of marks) out.add(m);
  }
  return out;
}
function teacherMarksFor(surahName, sid = state.activeStudentId) {
  return activeMarks(
    state.events.filter(s => s.type === 'submission' && s.studentId === sid && s.payload?.surah === surahName),
    reviewFor
  );
}
/* Build 8: «مواضعي الصعبة». The words whoever heard the child marked (still active by the rule above, in every surah), and the words a brother or
   sister marked in «سمّع لأخيك» during the last two weeks. Grouped by ayah, for the say-then-reveal drill. */
const PEER_DAYS = 14;
let wordPlace = null;
function hardSpots(sid = state.activeStudentId) {
  if (!mushaf?.words) return [];
  if (!wordPlace || wordPlace.data !== mushaf) wordPlace = { data: mushaf, map: new Map(mushaf.words.map(w => [w[0], w])) };
  const bySurah = new Map(),
    ids = new Set();
  for (const e of state.events) {
    if (e.type !== 'submission' || e.studentId !== sid || !e.payload?.surah) continue;
    if (!bySurah.has(e.payload.surah)) bySurah.set(e.payload.surah, []);
    bySurah.get(e.payload.surah).push(e);
  }
  for (const subs of bySurah.values()) for (const m of activeMarks(subs, reviewFor)) ids.add(m);
  const since = new Date();
  since.setDate(since.getDate() - PEER_DAYS);
  const from = localDay(since),
    latest = new Map();
  for (const e of state.events)
    if (
      e.type === 'practice' &&
      e.studentId === sid &&
      e.payload?.source === 'peer' &&
      (e.payload.studyDay || RQJourney.localDay(e.createdAt)) >= from
    )
      latest.set(
        e.payload.surah + ':' + e.payload.fromAyah + ':' + e.payload.toAyah,
        e
      ); /* a later hearing of the same portion replaces the earlier one */
  for (const e of latest.values()) for (const m of e.payload.stumbles || []) ids.add(m);
  const byAyah = new Map();
  for (const id of [...ids].sort((a, b) => a - b)) {
    const w = wordPlace.map.get(id);
    if (!w) continue;
    const k = w[1] + ':' + w[2];
    if (!byAyah.has(k)) byAyah.set(k, { surah: w[1], ayah: w[2], words: [] });
    byAyah.get(k).words.push(id);
  }
  return [...byAyah.values()];
}
/* Build 8: «سمّع لأخيك» takes the place of «أنا المعلم الصغير» (teaching the air could not be checked). One child recites his portion from memory,
   a brother or sister holds the device, follows the text and taps the words he stumbles on. It is practice for both: saved as a practice record with
   the listener's name, it opens no surah, gives no certificate and changes no portion; the marked words go to «مواضعي الصعبة». */
let peerGame = null;
function peerPage() {
  const c = activityTarget(),
    a = c.assignment,
    me = student(),
    others = state.students.filter(p => p.id !== me.id),
    head = `<section class="child-welcome activity-intro"><span class="quiet-symbol" aria-hidden="true">✧</span><h1>سمّع لأخيك</h1><p>واحد يسمّع من حفظه، وأخوه يتابع النص ويضغط الكلمة التي تعثر فيها.</p>${activityModes()}</section>`;
  if (!others.length || !mushaf || !a.study)
    return (
      head +
      `<div class="empty">هذا النشاط لطفلين على هذا الجهاز. اطلب من أحد الكبار أن يسمعك من «يسمعني أحد الكبار».</div><a class="btn outline" href="#home">أعود إلى رحلتي</a>`
    );
  if (!peerGame || peerGame.reciter !== me.id || peerGame.key !== a.study.fromWord + '-' + a.study.toWord)
    peerGame = { reciter: me.id, key: a.study.fromWord + '-' + a.study.toWord, listener: null, stumbles: new Set(), done: false };
  const g = peerGame;
  if (g.done)
    return (
      head +
      `<section class="card similar" id="peerGame"><div class="quiet-success">✧ بارك الله فيكما</div><p>${g.stumbles.size ? `عُلّمت ${countAr(g.stumbles.size, 'place')}؛ تجدها في «مواضعي الصعبة».` : 'سمّعها بلا تعثر.'}</p><div class="actions"><button type="button" class="btn outline" id="peerAgain">مرة أخرى</button><a class="btn child-next" href="#home">أعود إلى رحلتي</a></div></section>`
    );
  if (!g.listener)
    return (
      head +
      `<section class="card similar" id="peerGame"><h2>من يسمع ${esc(me.name)}؟</h2><div class="who-grid">${others.map(p => `<button type="button" class="who-card" data-peer-listener="${esc(p.id)}"><strong>${esc(p.name)}</strong></button>`).join('')}</div></section>`
    );
  const sid = surahs.find(x => x.name === a.surah)?.id,
    words = RQMushaf.bounds(mushaf, sid, a.fromAyah, a.toAyah).filter(
      w => w[0] >= a.study.fromWord && w[0] <= a.study.toWord && !RQMushaf.isMarker(w)
    ),
    listener = state.students.find(p => p.id === g.listener);
  return (
    head +
    `<section class="card similar" id="peerGame"><p class="child-instruction">يا ${esc(listener?.name || '')}: أمسك الجهاز وتابع، واضغط الكلمة التي يتعثر فيها ${esc(me.name)}. يا ${esc(me.name)}: سمّع من حفظك ولا تنظر.</p><p class="muted">سورة ${esc(a.surah)} · ${esc(a.range || '')}</p><div class="fixed-mushaf mark-words peer-words">${words.map(w => `<button type="button" class="mark-word ${g.stumbles.has(w[0]) ? 'marked' : ''}" data-peer-word="${w[0]}" aria-pressed="${g.stumbles.has(w[0])}">${esc(w[4])}</button>`).join(' ')}</div><div class="actions"><button type="button" class="btn child-primary" id="peerDone">انتهينا</button><button type="button" class="btn outline" id="peerCancel">نلغي</button></div></section>`
  );
}
function bindPeer() {
  document.querySelectorAll('[data-peer-listener]').forEach(
    b =>
      (b.onclick = () => {
        peerGame.listener = b.dataset.peerListener;
        render();
      })
  );
  document.querySelectorAll('[data-peer-word]').forEach(
    b =>
      (b.onclick = () => {
        const id = +b.dataset.peerWord;
        if (peerGame.stumbles.has(id)) peerGame.stumbles.delete(id);
        else peerGame.stumbles.add(id);
        b.classList.toggle('marked');
        b.setAttribute('aria-pressed', b.classList.contains('marked'));
      })
  );
  $('#peerDone')?.addEventListener('click', async e => {
    const c = activityTarget(),
      a = c.assignment;
    e.currentTarget.disabled = true;
    try {
      await add(
        'practice',
        {
          surah: a.surah,
          assignmentId: c.assignmentId || '',
          fromAyah: a.fromAyah,
          toAyah: a.toAyah,
          studyDay: localDay(),
          source: 'peer',
          listener: peerGame.listener,
          stumbles: [...peerGame.stumbles].sort((x, y) => x - y)
        },
        c.studentId
      );
      peerGame.done = true;
      render();
    } catch (err) {
      toast(err.message);
      render();
    }
  });
  $('#peerCancel')?.addEventListener('click', () => {
    peerGame = null;
    render();
  });
  $('#peerAgain')?.addEventListener('click', () => {
    peerGame = null;
    render();
  });
  document.querySelectorAll('[data-open-hard]').forEach(
    b =>
      (b.onclick = () => {
        activityMode = 'hard';
        activityPicked = true;
        sayGame = null;
        if (location.hash === '#activities') render();
        else location.hash = 'activities';
      })
  );
}
function applyTeacherMarks() {
  if (typeof isChildView !== 'function' || !isChildView()) return;
  const c = childContext();
  if (!c?.assignment?.surah) return;
  const marks = teacherMarksFor(c.assignment.surah);
  if (!marks.size) return;
  let n = 0;
  document.querySelectorAll('#main .fixed-word[data-word]').forEach(el => {
    if (marks.has(+el.dataset.word)) {
      el.classList.add('teacher-mark');
      n++;
    }
  });
  const hint = document.querySelector('#teacherMarksHint');
  if (hint) hint.hidden = !n;
}
// «يسمعني أحد الكبار»: a relative without an account hears the child read from a large page and leaves one honest mark. Stored as a practice note, never as an assessment.
function witnessPage() {
  if (!isChildView()) return home();
  prepareChildReader();
  const c = childContext(),
    a = c.assignment;
  return `<section class="witness"><h1>اسمعني</h1><p class="muted">سورة ${esc(a.surah)} · ${esc(childPassageLabel(a))}. يقرأ ${esc(student().name)} من ذاكرته، ويتابع الكبير من هذه الصفحة.</p><div class="verses planned-verses witness-verses" style="font-size:${Math.max(40, state.readerSize + 8)}px">${mushafRangeMarkup(readerSurah, readerFrom, readerTo, a.study) || verseMarkup()}</div><div class="actions witness-actions"><button class="btn child-primary" data-witness="good">✓ سمعتُه وأحسن</button><button class="btn outline" data-witness="again">↻ يحتاج تدريبًا بعد</button></div><p class="muted">هذه شهادة من البيت تُسجَّل كتدريب، ولا تُحتسب تقييمًا.</p><a class="btn outline" href="#home">→ العودة</a></section>`;
}
function childPassageLabel(a) {
  return Number.isInteger(a.fromAyah) && Number.isInteger(a.toAyah)
    ? a.fromAyah === a.toAyah
      ? 'الآية ' + fmt(a.fromAyah)
      : 'الآيات ' + fmt(a.fromAyah) + '–' + fmt(a.toAyah)
    : esc(a.range || '');
}
function lastWitness() {
  const today = localDay();
  return state.events
    .filter(
      e =>
        e.studentId === state.activeStudentId &&
        e.type === 'practice' &&
        e.payload?.source === 'witness' &&
        localDay(new Date(e.createdAt)) === today
    )
    .at(-1);
}
function rhythmMarkup(hasDraft) {
  const r = RQLearning.dayRhythm(state.events, state.activeStudentId, localDay(), hasDraft);
  return `<div class="rhythm" aria-label="إيقاع اليوم">${r.map(x => `<span class="rhythm-step ${x.done ? 'done' : ''}">${x.done ? '✓' : '○'} ${x.label}</span>`).join('<span class="rhythm-sep">·</span>')}</div>`;
}
function cueOnce(key, slot) {
  if (typeof voiceCue !== 'function' || voiceCued.has(key)) return;
  voiceCued.add(key);
  voiceCue(slot);
}
// Today's review comes from the minutes plan (owner decision 0.39); the old per-day count of pieces is no longer a limit.
function reviewToday() {
  const p = cumulativePlan(),
    done = RQRevision.dailyLimit(state, state.activeStudentId, localDay(), Infinity).done;
  if (!p) return { done, remaining: Infinity, stalled: false };
  return { done, remaining: p.selected.filter(x => !x.attempt).length, stalled: !!p.stalled };
}
const reviewReasonLabels = {
  teacher: 'موعد حدده معلمك',
  recent: 'ما حفظته هذا الأسبوع',
  weak: 'مقطع احتجت فيه مساعدة',
  cycle: 'دورة السور',
  reading: 'قراءة'
};
const cumulativeLaneLabels = { recent: 'تثبيت الأسبوع الأول', weekly: 'مراجعة محفوظ الأسابيع', monthly: 'صيانة المحفوظ القديم' };
let cumulativeCache = null;
function cumulativePlan() {
  if (!mushaf) return null;
  /* build 27: one plan kept per child (the adults' «اليوم» reads every child's next step), all dropped together when the records change */
  const cacheKey = localDay() + state.activeStudentId;
  if (!(cumulativeCache?.events === state.events && cumulativeCache.students === state.students && cumulativeCache.mushaf === mushaf))
    cumulativeCache = { events: state.events, students: state.students, mushaf, values: new Map() };
  if (cumulativeCache.values.has(cacheKey)) return cumulativeCache.values.get(cacheKey);
  const coverage = RQCumulative.createCoverage(mushaf),
    withSurah = p => coverage({ ...p, surahId: surahs.find(s => s.name === p.surah)?.id }),
    plans = RQLearning.reviewQueue(RQRevision.plans(state, state.activeStudentId, mushaf), state.events, state.activeStudentId);
  const value = RQCumulative.organize(
    state,
    state.activeStudentId,
    localDay(),
    plans,
    withSurah,
    RQRevision.eventDay,
    RQRevision.plus,
    (payload, exclude, budget) => RQRevision.splitRange(mushaf, payload, { budget, exclude })
  );
  cumulativeCache.values.set(cacheKey, value);
  return value;
}
function cumulativePanel() {
  const p = cumulativePlan();
  if (!p) return '';
  return `<details><summary>دورة السور ومدة اليوم</summary><p>اليوم ${countAr(p.minutes, 'minute')}، أي نحو ${RQ.plural(p.lineBudget, 'سطر واحد', 'سطران', 'سطور', 'سطرًا')}. ${p.diagnostics.homeLines ? `في الدورة ${countAr(p.diagnostics.homeLines, 'line')} خارج الأسبوع الأخير؛ نبدأ كل يوم بما غاب أطول. أطول غياب الآن: ${p.diagnostics.maxGap ? countAr(p.diagnostics.maxGap, 'day') : 'لا غياب'}.` : 'تبدأ الدورة بعد أسبوع من أول حفظ.'}</p>${p.diagnostics.cycleTooLong ? '<p class="note">غاب بعض المحفوظ أكثر من عشرة أيام. زد مدة المراجعة اليومية، أو اختر له يومًا خفيفًا.</p>' : ''}${p.diagnostics.priorityHeavy ? '<p class="note">مواعيد المعلم وما احتاج مساعدة وحفظ الأسبوع تأخذ أغلب الوقت اليوم؛ اختر له يومًا خفيفًا أو زد مدة المراجعة حتى تتحرك الدورة.</p>' : ''}<label class="field">أقصى طول لمقطع المراجعة<select id="reviewLines">${[6, 10, 15, 30].map(n => `<option value="${n}" ${n === (student().reviewLines || 10) ? 'selected' : ''}>${RQ.plural(n, 'سطر واحد', 'سطران', 'سطور', 'سطرًا')}</option>`).join('')}</select></label><p class="muted">مستقلة عن الحفظ الجديد. تُحسب السطور من مواضع المصحف الأصلية؛ السطر الجزئي يُحسب سطرًا احتياطًا. نحافظ على التسجيلات الأصلية. نبني مقاطع المراجعة الآلية من تاريخ الكلمات، ونقسم المقترح الطويل بما يناسب السعة؛ مواعيد المعلم تبقى بحدودها.</p><div class="note">نطاق التدريب: ${RQ.plural(p.knownLines, 'سطر واحد', 'سطران', 'سطور', 'سطرًا')} بها كلمات مسجلة · تغطية نطاق التدريب بمحاولات المراجعة خلال ٧ أيام: ${p.knownWords ? fmt(Math.round((100 * p.covered7) / p.knownWords)) : fmt(0)}٪ · خلال ٣٠ يومًا: ${p.knownWords ? fmt(Math.round((100 * p.covered30) / p.knownWords)) : fmt(0)}٪.<br>هذه تغطية محاولات، ولا تعني نسبة الحفظ أو الإتقان. الكلمات المتداخلة تُحسب مرة واحدة.</div><div class="note" role="status">متأخر عن موعده: ${p.diagnostics.overdueCount ? fmt(p.diagnostics.overdueCount) : 'لا شيء'} · مؤجَّل إلى الغد: ${p.diagnostics.deferredCount ? fmt(p.diagnostics.deferredCount) : 'لا شيء'}.${p.diagnostics.oldestDays ? ' أقدم استحقاق متأخر ' + fmt(p.diagnostics.oldestDays) + ' يومًا منذ ' + esc(p.diagnostics.oldestDue) + '.' : ''}${p.diagnostics.blocked.length ? '<br>يوجد تكليف معلم يتجاوز السعة؛ راجع تقسيمه مع المعلم.' : ''}${(
    p.diagnostics.appointments || []
  )
    .filter(a => !a.complete)
    .map(
      a =>
        '<br>موعد المعلم في سورة ' +
        esc(a.surah) +
        ' أطول من مقدار اليوم؛ يُراجَع على ' +
        fmt(a.parts) +
        ' أجزاء متتابعة، أُنجز منها ' +
        fmt(a.done) +
        '.' +
        (a.longAyah ? ' فيه آية أطول من مقدار اليوم تُراجَع وحدها.' : '')
    )
    .join('')}${(p.diagnostics.appointments || [])
    .filter(a => a.complete)
    .map(a => '<br>اكتملت أجزاء موعد المعلم في سورة ' + esc(a.surah) + '؛ هذا لا يعتمد السورة كاملة.')
    .join(
      ''
    )}</div>${p.diagnostics.lanes.some(l => l.oldestDays >= 7) ? '<p class="note">تأخرت إحدى فئات المراجعة أسبوعًا أو أكثر. راجع الحمل مع المعلم وخفف الحفظ الجديد حتى تصبح الخطة قابلة للتنفيذ.</p>' : ''}<p>اليوم: ${fmt(p.lines)} من ${RQ.plural(p.lineBudget, 'سطر واحد', 'سطران', 'سطور', 'سطرًا')}، تشمل ما راجعه الطفل اليوم وما أُعد له. ${p.unplaced.length ? 'بعض المقاطع لا تدخل الأيام السبعة القادمة لأن الدورة أطول من أسبوع.' : ''}</p>${p.oversized.length ? '<p class="note">حتى يُحل هذا لا تُفتح للطفل مقاطع حفظ إضافية بعد مقطع اليوم. يوجد مقطع يتجاوز سعة اليوم بمفرده. زد السعة إن ناسبت الطفل، أو اطلب من المعلم تقسيمه؛ لن يُفتح تلقائيًا فوق الحد.</p>' : ''}${p.unmeasurable ? '<p class="muted">بعض التسجيلات القديمة لا تحمل حدودًا كافية لحساب السطور وتحتاج مراجعة المعلم.</p>' : ''}<div style="overflow-x:auto"><table class="cumulative-table"><thead><tr><th>اليوم</th><th>المقاطع المقترحة</th><th>السطور</th></tr></thead><tbody>${p.forecast.map(d => `<tr><td>${esc(dayLabelAr(d.day))}</td><td>${d.items.length ? d.items.map(x => `${esc(x.submission.payload.surah)} · ${x.submission.payload.kind === 'reading' ? 'قراءة مستقلة' : reviewReasonLabels[x.reason] || cumulativeLaneLabels[x.lane]}`).join('، ') : 'لا يوجد توزيع من القائمة الحالية'}</td><td>${fmt(d.lines)}</td></tr>`).join('')}</tbody></table></div><p class="muted">هذا توزيع أولي لقائمة الانتظار خلال سبعة أيام، يتغير مع الأداء ولا يشمل المراجعات الجديدة التي ستنشأ بعد تقييم المحاولات. لا تُحذف المتأخرات، ولا تمثل السعة المتاحة موعدًا مضمونًا لإنهاء المحفوظ.</p></details>`;
}
function retrievalRatingMarkup() {
  const s = events('submission').at(-1);
  if (!s || s.payload.kind === 'reading' || !s.payload.reviewOf) return '';
  const rating = events('practice')
    .filter(e => e.payload.retrieval?.submissionId === s.id)
    .at(-1);
  return s.payload.retrievalEvidence?.firstRecall
    ? '<p class="note">حُفظ وصفك قبل المساعدة مع تسجيل التدريب. يبقى تقييم الصحة لمعلمك.</p>'
    : rating
      ? '<p class="note">حُفظ وصفك. وصفك لا يغيّر حكم من يسمعك.</p>'
      : `<section class="gentle-feedback"><h3>كيف كان التذكّر قبل المساعدة؟</h3><p>اختر ما حدث في أول محاولة، قبل الاستماع أو النظر. كل إجابة تساعدنا.</p><div class="actions">${[
          ['again', 'احتجت مساعدة'],
          ['effort', 'سمّعتها وحدي']
        ] /* build 8: two answers; «بسهولة» was the child rating himself, and it widened the interval */
          .map(([v, t]) => `<button class="btn outline" data-retrieval="${v}">${t}</button>`)
          .join('')}</div><p class="muted">اختياري، ولا يوجد تصحيح آلي لصوتك.</p></section>`;
}
async function saveRetrievalRating(rating) {
  const s = events('submission').at(-1);
  if (!s || s.payload.kind === 'reading' || events('practice').some(e => e.payload.retrieval?.submissionId === s.id)) return;
  await add('practice', { surah: s.payload.surah, studyDay: localDay(), retrieval: { submissionId: s.id, rating } }, s.studentId);
  toast('حُفظ وصفك. ما احتجت فيه مساعدة يعود غدًا.');
}
function reviewScheduleFields(r, kind) {
  const manual = kind === 'reading' || (!!r && r.scheduleMode !== 'adaptive-v1' && !!r.nextDate);
  return `<label class="field">طريقة موعد المراجعة<select name="scheduleMode"><option value="adaptive-v1" ${kind === 'reading' ? 'disabled' : ''} ${manual ? '' : 'selected'}>متكيّف مع الاسترجاع</option><option value="manual" ${manual ? 'selected' : ''}>موعد يحدده المعلم</option></select></label><p class="muted">المتكيّف يستخدم ثبات الاستدعاء، ثم وصف الطفل عند غياب التقييم. التقييم الأحدث للمعلم مقدّم على الوصف الذاتي للمحاولة نفسها. الموعد اليدوي له الأولوية.</p><label class="field">موعد المراجعة<input name="nextDate" type="date" value="${r?.nextDate || addDays(1)}" ${manual ? '' : 'disabled'} required></label>`;
}
function revisionAdultPanel() {
  const plans = RQRevision.plans(state, state.activeStudentId, mushaf);
  const auto = typeof currentTask === 'function' ? currentTask() : null;
  return `<section class="card"><h2>خطة تثبيت الحفظ</h2>${auto?.auto ? `<p class="note">التكليف الحالي: سورة ${esc(auto.payload.surah)}، انتقل إليها التطبيق تلقائيًا بعد إتمام ما قبلها (عمّ من الناس صعودًا، ثم تبارك بترتيب المصحف). أي تكليف تضعه أنت يتقدّم عليها.</p>` : ''}${quotaAdultMarkup()}${gateAdultMarkup()}${lightDayMarkup()}${cumulativePanel()}<p>كل يوم: ما حُفظ في آخر سبعة أيام، ثم ما احتاج فيه مساعدة، ثم نصيب اليوم من دورة السور يبدأ بما غاب أطول. إن غاب شيء من المحفوظ أكثر من عشرة أيام نبّهناك هنا لتزيد دقائق المراجعة. وصف الطفل لنفسه لا يباعد شيئًا، وقوله «احتجت مساعدة» يعيد المقطع غدًا.</p><label class="field">مدة المراجعة اليومية<select id="reviewMinutes">${[5, 10, 15, 20, 30].map(n => `<option value="${n}" ${n === (student().reviewMinutes || cumulativePlan()?.minutes || RQCumulative.minutesFor(student())) ? 'selected' : ''}>${countAr(n, 'minute')}${n === (cumulativePlan()?.suggestedMinutes || RQCumulative.minutesFor(student())) ? ' (المقترح لعمره ولما حفظه هذا الأسبوع)' : ''}</option>`).join('')}</select></label><p class="muted">إن لم تختر مدة، تزيد المدة مع ما حفظه في آخر سبعة أيام: نحو ٣ أسطر في اليوم ١٥ دقيقة، و٤–٥ أسطر ٢٠ دقيقة، و٦ أسطر فأكثر ٣٠ دقيقة. هذا ثمن الحفظ الكثير: بدونه يغيب القديم.</p><p class="note">المدة تقديرية: تُحسب بعشرين ثانية لكل سطر، ولم تُقَس بعد على أطفال حقيقيين. إن طالت الجلسة أو قصرت عن المختار فعدّل المدة.</p><p class="muted">الترتيب كل يوم: موعد المعلم، ثم ما حُفظ في آخر سبعة أيام (يومًا بيوم، الطفل يسمّع أولًا)، ثم ما احتاج فيه مساعدة، ثم نصيب اليوم من دورة السور. نقدّر الوقت بعشرين ثانية لكل سطر: تسميع بارد ثم تحقق مع الشيخ.</p><details><summary>الأساس العلمي وحدود التطبيق</summary><p>تدعم الأبحاث الاسترجاع والممارسة الموزعة، ومنها دراسات على الأطفال. هذه السياسة تحتاج تجربة ميدانية ومتابعة، ولا تقيس احتمال النسيان أو جودة التلاوة آليًا.</p><p><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC4786565/" target="_blank" rel="noopener">دراسة الاسترجاع لدى أطفال المرحلة الابتدائية</a> · <a href="https://www.yorku.ca/ncepeda/publications/CVRWP2008.html" target="_blank" rel="noopener">دراسة الفواصل الزمنية والاحتفاظ</a></p></details></section>`;
}
function clearChildReview() {
  childReviewContexts.delete(state.activeStudentId);
  try {
    sessionStorage.removeItem(accountReviewKey(state.activeStudentId));
  } catch {}
}
function activeChildReviewContext() {
  let id = childReviewContexts.get(state.activeStudentId)?.assignment.reviewOf.reviewId;
  try {
    id = id || sessionStorage.getItem(accountReviewKey(state.activeStudentId));
  } catch {}
  if (!id) return null;
  const plan = cumulativePlan(),
    split = !!plan?.diagnostics.appointments?.some(a => a.reviewId === id);
  /* A08: a split appointment is recited part by part, never as the whole range */ const item =
    (plan?.selected || []).find(x => x.review.id === id && !x.attempt) ||
    (split ? null : childReviewQueue().find(x => x.review.id === id && !x.attempt));
  if (!item) {
    clearChildReview();
    return null;
  }
  return RQLearning.reviewContext(item, student());
}
function childReviewQueue() {
  return RQLearning.reviewQueue(RQ.reviewsDue(state, state.activeStudentId, localDay(), mushaf), state.events, state.activeStudentId);
}
function childReviewBoard() {
  const queue = childReviewQueue(),
    waiting = queue.filter(x => x.attempt),
    load = cumulativePlan(),
    limit = reviewToday(),
    allTodo = queue.filter(
      x => !x.attempt && Number.isInteger(x.submission.payload.fromAyah) && Number.isInteger(x.submission.payload.toAyah)
    ),
    todo = load?.selected || allTodo.slice(0, limit.remaining),
    legacy = queue.filter(x => !x.attempt && !Number.isInteger(x.submission.payload.fromAyah)),
    item = todo[0];
  return `<section class="card child-review-board" aria-label="مراجعتي اليوم"><span class="badge">نثبّت ما تعلّمناه</span><h2>ماذا أراجع اليوم؟</h2>${item ? `<p>${reviewReasonLabels[item.reason] || cumulativeLaneLabels[item.lane] || 'نثبّت ما تعلّمناه'} · ${load ? `${fmt(todo.length)} ${todo.length === 1 ? 'مقطع' : 'مقاطع'} في نحو ${countAr(load.minutes, 'minute')}` : 'نبدأ بمقطع واحد، على مهلك.'}</p><h3>سورة ${esc(item.submission.payload.surah)}</h3><p>${esc(item.submission.payload.range)} · ${esc(kindNames[item.submission.payload.kind])}</p>${item.part ? `<p class="note">موعد معلمك أطول من مقدار اليوم، فنقسمه: هذا الجزء ${fmt(item.part.index)} من ${fmt(item.part.total)}. إكمال الأجزاء ليس تسميعًا للسورة كاملة.${item.part.overBudget ? ' هذه الآية وحدها أطول من مقدار اليوم؛ نراجعها وحدها على مهلك.' : ''}</p>` : ''}${item.review.payload.nextStep ? `<p class="note">خطوتي: ${esc(item.review.payload.nextStep)}</p>` : ''}<button class="btn child-primary" data-begin-review="${esc(item.review.id)}">🎙 أسمّع من حفظي</button>${todo.length > 1 ? '<p class="muted">بعده نختار المقطع التالي.</p>' : ''}` : `<p>${waiting.length ? 'أحسنت! محاولات المراجعة محفوظة.' : legacy.length ? 'تحتاج مراجعة قديمة إلى تحديد الآيات بمساعدة معلمك. يمكنك متابعة درسك.' : allTodo.length ? 'انتهت جلسة اليوم. نكمل على مهلك في جلسة قادمة.' : 'لا توجد مراجعة مستحقة الآن. يمكنك متابعة درسك.'}</p>`}${load?.oversized.length ? '<p class="note">يوجد مقطع أطول من مقدار المراجعة. اطلب مساعدة أسرتك لتجهيزه.</p>' : ''}${limit.done ? `<p class="note">راجعت اليوم ${limit.done === 1 ? 'مقطعًا واحدًا' : limit.done === 2 ? 'مقطعين' : fmt(limit.done) + ' ' + (limit.done % 100 >= 3 && limit.done % 100 <= 10 ? 'مقاطع' : 'مقطعًا')}. ${limit.remaining ? 'خطوة جميلة لتثبيت حفظك.' : 'انتهت مراجعة اليوم. تدور بقية السور في الأيام القادمة.'}</p>` : ''}${waiting.length ? `<p class="note">${fmt(waiting.length)} محاولة مراجعة محفوظة بانتظار رسالة المعلم. تساعدك أسرتك في إرسال التسجيلات. حفظ المحاولة لا يعني اعتماد الإتقان.</p>` : ''}</section>`;
}
/* reviews skipped for this sitting because they would not open (build 29, ح1) */
const childSkippedReviews = new Set();
async function beginChildReview(reviewId) {
  await stopAllMedia(true);
  if (recordingDrafts.has(state.activeStudentId)) {
    toast('لديك محاولة محفوظة. استمع إليها واعتمدها أولًا، ثم ابدأ المراجعة.');
    if (location.hash === '#lesson') render();
    else location.hash = 'lesson';
    return;
  }
  if (!reviewToday().remaining) return toast('أنجزت مراجعة اليوم. أحسنت.');
  const item = (cumulativePlan()?.selected || childReviewQueue()).find(x => x.review.id === reviewId && !x.attempt);
  if (!item) return toast('تغيّرت قائمة المراجعة. أعد فتح رحلتك.');
  const ctx = RQLearning.reviewContext(item, student());
  try {
    validateStudyPayload(ctx.assignment);
  } catch (e) {
    /* build 29 (ح1): a review part that cannot open is reported, never a wall in front of today's session */
    if (typeof logError === 'function') logError('review', e, 'beginChildReview');
    childSkippedReviews.add(reviewId);
    toast('هذا المقطع لا يُفتح الآن؛ ننتقل إلى ما بعده.');
    render();
    return;
  }
  childReviewContexts.set(state.activeStudentId, ctx);
  try {
    sessionStorage.setItem(accountReviewKey(state.activeStudentId), reviewId);
  } catch {}
  completedChildContext = null;
  hiddenVerses = false;
  childSessions.clear();
  if (location.hash === '#lesson') render();
  else location.hash = 'lesson';
}
function isChildView() {
  return adultLocked() || (state.role === 'student' && !adultView);
}
function childContext() {
  const draft = recordingDrafts.get(state.activeStudentId);
  return (
    draft?.context ||
    (page === 'lesson' && completedChildContext?.studentId === state.activeStudentId ? completedChildContext : null) ||
    activeChildReviewContext() ||
    activeRecitalContext() ||
    plannedChildContext()
  );
}
// Owner decision 0.39: reviews and the whole-surah recital start cold: the child recites from memory before any sheikh audio or mushaf text in the session; that first recording is the evidence.
function coldTask(a) {
  return !!a && (!!a.reviewOf || a.purpose === 'surah-recital');
}
const recitalContexts = new Map();
function recitalKey(sid) {
  return 'rq-recital:' + (typeof runtimeAccount !== 'undefined' && runtimeAccount ? runtimeAccount.id + ':' : '') + sid;
}
function activeRecitalContext() {
  const sid = state.activeStudentId;
  let v = recitalContexts.get(sid);
  try {
    v = v || sessionStorage.getItem(recitalKey(sid)) || null;
  } catch {}
  if (!v || !mushaf) return null;
  const prior = String(v).startsWith('p:'),
    id = +String(v).replace(/^p:/, '');
  const s = surahs.find(x => x.id === id);
  if (!s) return null;
  return recitalContextFor(s, prior, sid);
}
function recitalContextFor(s, prior, sid = state.activeStudentId) {
  const study = RQMushaf.plan(mushaf, s.id, 1, s.count, 'surah');
  // «أحفظها من قبل»: the same whole-surah recital, marked origin 'prior' so its judgement decides whether the surah is known (RQRevision.priorRecitals).
  return {
    studentId: sid,
    studentName: student().name,
    assignment: {
      surah: s.name,
      fromAyah: 1,
      toAyah: s.count,
      kind: 'memorization',
      range: 'السورة كاملة',
      note: prior ? 'أحفظها من قبل: أسمّع السورة كاملة من حفظي' : 'تسميع السورة كاملة للشهادة',
      purpose: 'surah-recital',
      ...(prior ? { origin: 'prior' } : {}),
      study
    },
    assignmentId: '',
    kind: 'memorization'
  };
}
function priorStatusOf(surahName, sid = state.activeStudentId) {
  return typeof RQRevision === 'undefined' ? null : RQRevision.priorRecitals(state, sid).get(surahName) || null;
}
function clearRecital() {
  recitalContexts.delete(state.activeStudentId);
  try {
    sessionStorage.removeItem(recitalKey(state.activeStudentId));
  } catch {}
}
async function beginSurahRecital(surahId, prior = false) {
  await stopAllMedia(true);
  if (recordingDrafts.has(state.activeStudentId)) {
    toast('لديك محاولة محفوظة. اعتمدها أولًا، ثم سمّع السورة.');
    return;
  }
  const s = surahs.find(x => x.id === +surahId);
  if (!s) return;
  if (prior && priorStatusOf(s.name)?.pending) return toast('تسميعك لهذه السورة بانتظار حكم الكبار.');
  clearChildReview();
  const v = prior ? 'p:' + s.id : String(s.id);
  recitalContexts.set(state.activeStudentId, v);
  try {
    sessionStorage.setItem(recitalKey(state.activeStudentId), v);
  } catch {}
  completedChildContext = null;
  hiddenVerses = false;
  childSessions.clear();
  if (location.hash === '#lesson') render();
  else location.hash = 'lesson';
}
function childSession() {
  const c = childContext(),
    key = JSON.stringify([
      c.studentId,
      c.assignmentId,
      c.assignment.surah,
      c.assignment.range,
      c.kind,
      c.assignment.study?.fromWord,
      c.assignment.study?.toWord,
      c.assignment.reviewOf?.reviewId
    ]);
  if (!childSessions.has(key))
    childSessions.set(key, {
      step: recordingDrafts.has(c.studentId) ? 4 : coldTask(c.assignment) ? 3 : 1,
      done: false,
      firstRecall: null,
      helpOpened: false
    });
  return childSessions.get(key);
}
/* Review of build 5 (م12): when yesterday's portion ends just before today's, the child is asked to recite across the join before recording.
   Build 8: the counter of five readings in a row is gone (massed repetition gives fluency that does not last); the second recital after a gap, in
   «جلسة اليوم», takes its place. */
function linkMarkup(c) {
  const a = c.assignment,
    today = localDay(),
    before = state.events
      .filter(
        e =>
          e.type === 'submission' &&
          e.studentId === c.studentId &&
          e.payload.kind === 'memorization' &&
          !e.payload.reviewOf &&
          !e.payload.purpose &&
          e.payload.surah === a.surah &&
          (e.payload.studyDay || RQJourney.localDay(e.createdAt)) < today
      )
      .at(-1);
  if (!before || !Number.isInteger(before.payload.toAyah) || before.payload.toAyah !== (a.fromAyah || 1) - 1) return '';
  return `<p class="link-hint">🔗 الربط: اقرأ الآية ${arabicDigits(before.payload.toAyah)} من درس أمس، ثم أكمل درس اليوم دون توقف.</p>`;
}
function childRecordingContext() {
  const c = childContext(),
    j = childSession(),
    load = newToday(c.studentId);
  if (coldTask(c.assignment)) {
    const cold = !j.helpOpened;
    return {
      ...c,
      assignment: {
        ...c.assignment,
        retrievalEvidence: {
          version: 1,
          phase: cold ? 'cold-recall' : 'corrected-practice',
          firstRecall: cold ? null : j.firstRecall || null
        }
      }
    };
  }
  if (
    c.kind === 'memorization' &&
    !c.assignment.reviewOf &&
    !load.remaining &&
    !load.keys.has(RQJourney.taskKey({ ...c.assignment, kind: c.kind }))
  )
    throw Error('راجع ما عليك اليوم أولًا، ثم أكمل الحفظ الجديد.');
  return {
    ...c,
    assignment: { ...c.assignment, retrievalEvidence: { version: 1, phase: 'corrected-practice', firstRecall: j.firstRecall || null } }
  };
}
function childTask() {
  const c = childContext();
  return { ...c.assignment, kind: c.kind };
}
function prepareChildReader() {
  const a = childTask();
  readerSurah = surahs.find(s => s.name === a.surah).id;
  readerFrom = a.fromAyah || 1;
  readerTo = a.toAyah || surahs.find(s => s.id === readerSurah).count;
}
function latestChildReview() {
  const list = events('submission')
    .map(s => ({ submission: s, review: RQ.latestReview(state, s.id) }))
    .filter(x => x.review);
  list.sort((a, b) => Date.parse(a.review.createdAt) - Date.parse(b.review.createdAt) || a.review.id.localeCompare(b.review.id));
  return list.at(-1);
}
function feedbackMarkup(r, kind) {
  const f = RQLearning.feedback(r, kind);
  if (!f) return '';
  /* fresh review (build 18): what the adults at home heard and judged is theirs, not the teacher's; a judgement they relay for the teacher stays hers */
  const home = r.by === 'family' && r.familyRelay !== 'teacher';
  return `<section class="gentle-feedback"><span class="badge">${esc(f.label)}</span><h3>${home ? 'رسالة أهلي' : 'رسالة معلمي'}</h3>${f.stars.map(t => `<p class="strength"><span aria-hidden="true">★</span> ${esc(t)}</p>`).join('')}${f.nextStep ? `<div class="next-step"><strong>خطوتي القادمة</strong><p>${esc(f.nextStep)}</p></div>` : ''}${
    r.marks?.length && mushaf
      ? `<p class="marked-words">✎ انتبه لهذه الكلمات: <span class="fixed-mushaf">${r.marks
          .map(id => RQMushaf.index(mushaf).words.get(id))
          .filter(Boolean)
          .map(w => esc(w[4]))
          .join(' · ')}</span></p>`
      : ''
  }${r.teacherAudio ? `<button class="btn outline" data-teacher-listen>♫ أسمع رسالة معلمي</button><audio controls ${privateAudioAttrs('review', state.events.find(e => e.type === 'review' && e.payload === r)?.id)}></audio>` : ''}</section>`;
}
function feedbackFields(r, s) {
  const coldSub = s?.payload?.retrievalEvidence?.phase === 'cold-recall';
  return `<fieldset class="feedback-fields"><legend>★ نجمتان وخطوة</legend><p class="muted">اكتب نجاحين حقيقيين، ثم توجيهًا واحدًا يستطيع الطفل تطبيقه.</p><label class="field">النجمة الأولى<input name="starOne" maxlength="300" required placeholder="مثال: أحسنت نطق الحروف في أول المقطع" value="${esc(r?.starOne || '')}"></label><label class="field">النجمة الثانية<input name="starTwo" maxlength="300" required placeholder="مثال: قرأت بهدوء وحافظت على ترتيب الآيات" value="${esc(r?.starTwo || '')}"></label><label class="field">خطوة واحدة للمحاولة القادمة<input name="nextStep" maxlength="300" required placeholder="حدد كلمة أو موضعًا واحدًا للتدرب عليه" value="${esc(r?.nextStep || '')}"></label><label class="field">العبارة التي يراها الطفل<select name="progress">${[
    ['practice', 'نتدرّب عليها'],
    ['improving', 'أصبحت أفضل'],
    ['mastered', 'أتقنت هذا المقطع']
  ]
    .map(
      ([v, t]) =>
        `<option value="${v}" ${v === (r?.result === 'approved' ? 'mastered' : r?.progress || 'practice') ? 'selected' : ''}>${t}</option>`
    )
    .join(
      ''
    )}</select></label><p class="muted">اختيار «أتقنت» يعتمد هذا التكليف فقط بعد اتساق المعايير. جودة التسجيل المصحح لا تثبت الاسترجاع الأول.</p><label class="field">دليل تقييم الاستدعاء<select name="recallEvidence"><option value="not-assessed">لم أقيّم الاسترجاع الأول</option><option value="corrected-recording" ${r?.recallEvidence === 'corrected-recording' ? 'selected' : ''}>سمعت تسجيل التدريب بعد التصحيح</option><option value="observed-first" ${r?.recallEvidence === 'observed-first' ? 'selected' : ''}>شاهدت أو سمعت المحاولة الأولى قبل المساعدة</option><option value="cold-recording" ${r?.recallEvidence === 'cold-recording' || (!r && coldSub) ? 'selected' : ''} ${coldSub ? '' : 'disabled'}>سمعت التسميع البارد المسجّل قبل أي مساعدة${coldSub ? '' : ' (لا ينطبق على هذا التسجيل)'}</option></select></label><p class="muted">اختر الدليل الذي راجعته فعلًا. الفواصل الأطول من أسبوع تحتاج تقييم معلم للاسترجاع الأول.</p><label class="field">رسالة صوتية قصيرة باسم الطفل (اختيارية)<input name="teacherAudio" type="file" accept="audio/*"></label>${r?.teacherAudio ? '<label class="check"><input name="keepTeacherAudio" type="checkbox" value="yes" checked> الاحتفاظ بالرسالة الصوتية السابقة إذا لم تُرفق رسالة جديدة</label>' : ''}</fieldset>`;
}
function childPassageMarkup(a) {
  const known = Number.isInteger(a.fromAyah) && Number.isInteger(a.toAyah);
  return `<p class="child-passage">${known ? `${a.fromAyah === a.toAyah ? 'الآية ' + fmt(a.fromAyah) : 'الآيات ' + fmt(a.fromAyah) + '–' + fmt(a.toAyah)}${a.study ? (coldTask(a) ? ' · من حفظي' : ' · أتدرّب على درسي') : ''}` : esc(a.range)}</p>${a.study ? `<details class="passage-details"><summary>تفاصيل مقطعي</summary><p>${esc(a.range)}</p><p>${esc(studyDescription(a.study))}</p></details>` : ''}`;
}
/* Owner decision (10 Nov 2026): the children share the device; each says who he is, with no password. Shown when the device opens the account by itself
   and whenever a child taps «لستُ فلانًا». */
/* The mastery gate in the child's words (owner decision, 10 Nov 2026). */
function gateOf() {
  const task = typeof currentTask === 'function' ? currentTask() : null;
  return task?.gate ? { ...task.gate, name: surahs.find(s => s.id === task.gate.surah)?.name || '', count: task.waiting.length } : null;
}
function gateMarkup(g = gateOf()) {
  if (!g) return '';
  return g.pending
    ? `<p class="child-passage gate">✧ سمّعتَ سورة ${esc(g.name)} كاملة. ننتظر أن يسمعها الكبار ويحكموا، ثم تبدأ سورة جديدة. راجع اليوم ما حفظت.</p>`
    : `<p class="child-passage gate">✧ أتممتَ تسجيل ${g.count > 1 ? RQ.plural(g.count, 'سورة', 'سورتين', 'سور', 'سورة') : 'سورة ' + esc(g.name)}. قبل سورة جديدة: سمّع سورة ${esc(g.name)} كاملة من حفظك أمام أحد الكبار.</p><button type="button" class="btn child-primary" data-recite-surah="${g.surah}">أسمّع سورة ${esc(g.name)} كاملة ←</button>`;
}
function waitingRecitalMarkup() {
  const task = typeof currentTask === 'function' ? currentTask() : null;
  if (!task || task.gate || !task.waiting?.length) return '';
  const id = task.waiting[0],
    s = surahs.find(x => x.id === id);
  if (!s) return '';
  const pending = state.events.some(
    e =>
      e.type === 'submission' &&
      e.studentId === state.activeStudentId &&
      e.payload.purpose === 'surah-recital' &&
      e.payload.surah === s.name &&
      !RQ.latestReview(state, e.id)
  );
  return pending
    ? `<p class="welcome-note">✧ سمّعتَ سورة ${esc(s.name)} كاملة؛ ننتظر حكم الكبار.</p>`
    : `<p class="witness-cta">✧ سورة ${esc(s.name)} تنتظر أن تسمّعها كاملة. <button type="button" class="btn outline" data-recite-surah="${s.id}">أسمّعها الآن</button></p>`;
}
/* Owner decision (10 Nov 2026, build 7): the sign-in stays open for the children, and on «من أنت؟» each child enters by picking his own picture among
   twelve, in an order that changes every time. The first time he chooses it (and confirms it); the adults see it on the students' page and may let him
   choose again. Three wrong pictures send him back to the names. A child cannot change his picture once chosen. */
let whoStep = null;
const WHO_TRIES = 3;
function shuffled(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function whoMarkup() {
  const colors = ['green', 'blue', 'gold', 'purple'];
  if (whoStep) return pictureMarkup();
  /* build 28 (cold review, خ1): before the adults add the children there is nobody to pick — the empty first profile is never offered */
  if (typeof onlyPlaceholder === 'function' && runtimeAccount?.role === 'family' && onlyPlaceholder())
    return `<section class="child-welcome who" id="whoAmI"><span class="quiet-symbol" aria-hidden="true">✧</span><h1>السلام عليكم</h1><p class="lead">لم تُضف أسماء الأطفال بعد. اطلب من أحد الكبار أن يفتح «مساحة الكبار» ويكتب اسمك.</p></section>`;
  return `<section class="child-welcome who" id="whoAmI"><span class="quiet-symbol" aria-hidden="true">✧</span><h1>السلام عليكم. من أنت؟</h1>${whoNotice ? `<p class="note">${esc(whoNotice)}</p>` : ''}<div class="who-grid">${(typeof shownStudents === 'function' ? shownStudents() : state.students).map((s, i) => `<button type="button" class="who-card" data-who="${esc(s.id)}"><span class="account-photo account-${colors[i % colors.length]}" aria-hidden="true">${esc(Array.from(s.name)[0])}</span><strong>${esc(s.name)}</strong></button>`).join('')}</div></section>`;
}
let whoNotice = '';
function pictureMarkup() {
  const p = state.students.find(x => x.id === whoStep.sid),
    keys = Object.keys(RQ.PICTURES);
  if (!p) {
    whoStep = null;
    return whoMarkup();
  }
  if (whoStep.confirm)
    return `<section class="child-welcome who" id="whoPicture"><h1>هذه صورتك يا ${esc(p.name)}؟</h1><p class="who-big" aria-hidden="true">${RQ.PICTURES[whoStep.confirm]}</p><p>ستدخل بها كل مرة. تذكّرها، ولا تخبر بها إخوتك.</p><div class="actions"><button type="button" class="btn child-primary" id="pictureYes">نعم، هذه صورتي</button><button type="button" class="btn outline" id="pictureOther">أختار غيرها</button></div></section>`;
  if (!whoStep.order) whoStep.order = shuffled(keys);
  return `<section class="child-welcome who" id="whoPicture"><h1>${p.picture ? `اختر صورتك يا ${esc(p.name)}` : `اختر صورة لك يا ${esc(p.name)}`}</h1><p>${p.picture ? 'اضغط الصورة التي اخترتها من قبل.' : 'هذه أول مرة: اختر صورة تحبها، ستدخل بها كل مرة.'}</p>${whoStep.wrong ? `<p class="note" role="alert">ليست صورتك. حاول مرة أخرى.</p>` : ''}<div class="picture-grid">${whoStep.order.map(k => `<button type="button" class="picture-card" data-picture="${k}" aria-label="صورة ${fmt(whoStep.order.indexOf(k) + 1)}">${RQ.PICTURES[k]}</button>`).join('')}</div><button type="button" class="link-button" id="pictureBack">→ لستُ ${esc(p.name)}</button></section>`;
}
async function enterAs(sid) {
  whoPending = false;
  whoStep = null;
  whoNotice = '';
  if (sid !== state.activeStudentId) await switchStudent(sid);
  if (location.hash && location.hash !== '#home') location.hash = 'home';
  else render();
}
function bindWho() {
  document.querySelectorAll('[data-who]').forEach(
    b =>
      (b.onclick = () => {
        whoStep = { sid: b.dataset.who, tries: 0 };
        whoNotice = '';
        render();
      })
  );
  document.querySelectorAll('[data-picture]').forEach(
    b =>
      (b.onclick = async () => {
        const p = state.students.find(x => x.id === whoStep?.sid);
        if (!p) return render();
        const k = b.dataset.picture;
        if (!p.picture) {
          whoStep.confirm = k;
          return render();
        }
        if (k === p.picture) {
          document.querySelectorAll('[data-picture]').forEach(x => (x.disabled = true));
          try {
            await enterAs(p.id);
          } catch (e) {
            whoPending = true;
            toast(e.message);
            render();
          }
          return;
        }
        whoStep.tries++;
        whoStep.wrong = true;
        whoStep.order = null;
        if (whoStep.tries >= WHO_TRIES) {
          whoStep = null;
          whoNotice = 'اطلب من الكبار أن يذكّروك بصورتك.';
        }
        render();
      })
  );
  $('#pictureYes')?.addEventListener('click', async e => {
    const sid = whoStep.sid,
      k = whoStep.confirm;
    e.currentTarget.disabled = true;
    try {
      if (sid !== state.activeStudentId) await switchStudent(sid);
      await updateSettings(st => ({
        ...st,
        students: st.students.map(p => (p.id === sid && !p.picture ? { ...p, picture: k } : p))
      }));
      await enterAs(sid);
      toast('حُفظت صورتك. ادخل بها كل مرة.');
    } catch (err) {
      whoPending = true;
      toast(err.message);
      render();
    }
  });
  $('#pictureOther')?.addEventListener('click', () => {
    whoStep.confirm = null;
    render();
  });
  $('#pictureBack')?.addEventListener('click', () => {
    whoStep = null;
    render();
  });
  const again = $('#notMe');
  if (again)
    again.onclick = () => {
      whoPending = true;
      whoStep = null;
      render();
    };
}
/* Build 8, «جلسة اليوم» (panel of 10 Nov 2026): the child's home gives one next step, in this order — recite what he memorized before today
   (cold), the new lesson, a piece of the surah cycle (which also puts a gap after the new lesson), then the new lesson once more from memory.
   The steps are the app's own flows; this only orders them. The second recital is not recorded: he recites, uncovers the text and says how it went. */
let secondOpen = false;
const FIRST_REASONS = ['teacher', 'recent', 'weak'];
/* Today's recorded lesson, from the records: a short surah finished in one day moves the assignment on to the next surah at once, and the second
   recital must still be of what he recorded today. */
function todayLesson(sid = state.activeStudentId) {
  const today = localDay();
  return (
    state.events
      .filter(
        e =>
          e.type === 'submission' &&
          e.studentId === sid &&
          !e.payload.reviewOf &&
          !e.payload.purpose &&
          e.payload.origin !== 'prior' &&
          e.payload.kind !== 'reading' &&
          Number.isInteger(e.payload.fromAyah) &&
          Number.isInteger(e.payload.toAyah) &&
          (e.payload.studyDay || localDay(new Date(e.createdAt))) === today
      )
      .at(-1) || null
  );
}
function secondDoneToday(sid = state.activeStudentId) {
  const l = todayLesson(sid),
    today = localDay();
  return (
    !!l &&
    state.events.some(
      e =>
        e.type === 'practice' &&
        e.studentId === sid &&
        e.payload?.source === 'second' &&
        (e.payload.studyDay || RQJourney.localDay(e.createdAt)) === today &&
        e.payload.surah === l.payload.surah &&
        e.payload.fromAyah === l.payload.fromAyah
    )
  );
}
/* Build 13 (agreed 10 Nov 2026): the second recital of today's portion is worth something only after a gap — recited a minute after the recording it is
   the same recital twice. It opens SECOND_GAP_HOURS after the lesson was recorded; until then the session rests, and the card says when to come back. */
const SECOND_GAP_HOURS = 3;
function secondOpensAt(sid = state.activeStudentId) {
  const l = todayLesson(sid);
  return l ? Date.parse(l.createdAt) + SECOND_GAP_HOURS * 3600e3 : null;
}
const clockAr = ms => new Date(ms).toLocaleTimeString('ar-EG-u-nu-arab', { hour: 'numeric', minute: '2-digit' });
const DECLARED_PER_DAY = 2;
function declaredToRecite(sid = state.activeStudentId) {
  const p = state.students.find(s => s.id === sid);
  if (!p?.declared?.length || typeof RQRevision === 'undefined') return [];
  const prior = RQRevision.priorRecitals(state, sid),
    today = localDay(),
    doneToday = state.events.filter(
      e =>
        e.type === 'submission' &&
        e.studentId === sid &&
        e.payload.origin === 'prior' &&
        (e.payload.studyDay || RQJourney.localDay(e.createdAt)) === today
    ).length;
  if (doneToday >= DECLARED_PER_DAY) return [];
  return RQJourney.AUTO_ORDER.filter(id => p.declared.includes(id))
    .map(id => surahs.find(s => s.id === id))
    .filter(s => s && !prior.get(s.name));
}
function sessionSteps(c = childContext()) {
  const a = c.assignment,
    sel = (cumulativePlan()?.selected || []).filter(x => !x.attempt && !childSkippedReviews.has(x.review.id)),
    first = sel.filter(x => FIRST_REASONS.includes(x.reason)),
    cycle = sel.filter(x => !FIRST_REASONS.includes(x.reason)),
    gate = gateOf(),
    draft = recordingDrafts.has(c.studentId),
    /* build 29 (cold review of build 28): one new lesson makes today's «new» step done, also on the day it completed a surah and the next surah is
       already offered — the session ends; more new is the child's choice from the lesson card, not the session's next step */
    lessonDone = !!a.doneToday || !!a.complete || !!gate?.pending || !!todayLesson(c.studentId),
    steps = [];
  if (first.length)
    steps.push({
      key: 'prev',
      label: `أسمّع ما حفظته قبل اليوم${first.length > 1 ? ' (' + fmt(first.length) + ')' : ''}`,
      done: false,
      review: first[0].review.id
    });
  /* build 29 (cold review of build 28, ع2): a surah the adults declared known enters review only through one recital of it whole. Until each is
     recited, today's session asks for up to two of them before the new lesson, from An-Nas upward; once recited they join the cycle like any other. */
  const known = declaredToRecite(c.studentId);
  if (known.length)
    steps.push({
      key: 'known',
      label: `أسمّع سورة ${known[0].name} من حفظي (أحفظها من قبل)`,
      done: false,
      surah: known[0].id
    });
  steps.push(
    gate && !gate.pending
      ? { key: 'recital', label: `أسمّع سورة ${gate.name} كاملة`, done: false, surah: gate.surah }
      : {
          key: 'new',
          label: gate?.pending ? 'الجديد ينتظر أن يسمعني الكبار' : a.complete ? 'أتممتُ تكليفي' : `درسي الجديد: سورة ${a.surah}`,
          done: lessonDone
        }
  );
  if (cycle.length)
    steps.push({
      key: 'cycle',
      label: `مراجعة من دورتي${cycle.length > 1 ? ' (' + fmt(cycle.length) + ')' : ''}`,
      done: false,
      review: cycle[0].review.id
    });
  const opens = secondOpensAt(c.studentId),
    locked = opens !== null && Date.now() < opens && !secondDoneToday(c.studentId);
  if (opens !== null)
    steps.push({
      key: 'second',
      label: 'أسمّع درس اليوم مرة ثانية' + (locked ? ' · بعد الساعة ' + clockAr(opens) : ''),
      done: secondDoneToday(c.studentId),
      locked
    });
  const next = draft ? { key: 'draft', label: 'أتابع محاولتي المحفوظة' } : steps.find(x => !x.done && !x.locked) || null;
  return { steps, next, reviewed: reviewToday().done, rest: !next && locked ? opens : null };
}
function sessionMarkup(c, s = sessionSteps(c)) {
  const n = s.next,
    go = !n
      ? ''
      : n.key === 'recital'
        ? `<button type="button" class="btn child-primary" id="sessionNext" data-recite-surah="${n.surah}">${esc(n.label)} ←</button>`
        : n.key === 'known'
          ? `<button type="button" class="btn child-primary" id="sessionNext" data-recite-prior="${n.surah}">${esc(n.label)} ←</button>`
          : `<button type="button" class="btn child-primary" id="sessionNext" data-session="${n.key}"${n.review ? ` data-session-review="${esc(n.review)}"` : ''}>${n.key === 'new' ? 'أبدأ درسي' : esc(n.label)} ←</button>`;
  const week = typeof weekShow === 'function' ? weekShow(c.studentId) : null;
  return `<section class="session-card" id="sessionCard" aria-label="جلسة اليوم"><h2>جلسة اليوم</h2>${week?.due ? '<p class="session-week" id="sessionWeek">✧ حان عرض الأسبوع: تسمّع جديدك الذي لم تعرضه متصلًا أمام من يسمعك.</p>' : ''}<ol class="session-steps">${s.steps.map(x => `<li class="${x.done ? 'done' : x === n ? 'current' : ''}"${x === n ? ' aria-current="step"' : ''}><span aria-hidden="true">${x.done ? '✓' : x === n ? '●' : '○'}</span> ${esc(x.label)}</li>`).join('')}</ol>${s.reviewed ? `<p class="muted">راجعتَ اليوم ${s.reviewed === 1 ? 'مقطعًا واحدًا' : s.reviewed === 2 ? 'مقطعين' : fmt(s.reviewed) + (s.reviewed <= 10 ? ' مقاطع' : ' مقطعًا')}.</p>` : ''}${n ? go : s.rest ? `<p class="session-rest" id="sessionRest" role="status">✓ أحسنت. استرح الآن.</p><p class="muted">عُد بعد الساعة ${clockAr(s.rest)} لتسمّع درس اليوم مرة ثانية من حفظك: ما يُسمَّع بعد فاصل يثبت أكثر.</p>` : `<p class="child-done" role="status">✓ انتهت جلسة اليوم. بارك الله فيك! ${voiceButton('saved')}</p><p class="muted">قبل النوم: سمّع درس اليوم مرة لأحد من أهلك.</p>`}</section>`;
}
function secondMarkup(l) {
  const a = l.payload,
    sid = surahs.find(x => x.name === a.surah)?.id;
  return `<section class="child-welcome second-recital" id="secondRecital"><h1>سمّع درس اليوم مرة ثانية</h1><p>سورة ${esc(a.surah)} · ${esc(childPassageLabel(a))}</p><p class="child-instruction">سمّعه الآن من حفظك، بصوتك، دون أن تنظر. ثم اكشف الآيات وتحقّق.</p><div id="secondText" hidden><div class="verses planned-verses" style="font-size:${Math.max(32, state.readerSize)}px">${(sid && mushafRangeMarkup(sid, a.fromAyah, a.toAyah)) || ''}</div><p class="child-instruction">كيف كان تسميعك؟</p><div class="actions"><button type="button" class="btn child-primary" data-second="alone">✓ سمّعته وحدي</button><button type="button" class="btn outline" data-second="help">↻ احتجت أن أنظر</button></div></div><div class="actions" id="secondAsk"><button type="button" class="btn child-primary" id="secondReveal">سمّعته، أكشف الآيات ←</button><button type="button" class="link-button" id="secondBack">→ أعود إلى رحلتي</button></div></section>`;
}
function bindSession() {
  document.querySelectorAll('#sessionNext, [data-session-go]').forEach(next => {
    if (next.dataset.session)
      next.onclick = async () => {
        const k = next.dataset.session;
        if (k === 'prev' || k === 'cycle') return beginChildReview(next.dataset.sessionReview);
        if (k === 'second') {
          secondOpen = true;
          return render();
        }
        location.hash = 'lesson';
      };
  });
  $('#secondReveal')?.addEventListener('click', () => {
    $('#secondText').hidden = false;
    $('#secondAsk').hidden = true;
    if (typeof fitMushafLines === 'function') fitMushafLines();
  });
  $('#secondBack')?.addEventListener('click', () => {
    secondOpen = false;
    render();
  });
  document.querySelectorAll('[data-second]').forEach(
    b =>
      (b.onclick = async () => {
        const c = childContext(),
          l = todayLesson(c.studentId),
          a = l?.payload;
        if (!a) return;
        b.disabled = true;
        try {
          await add(
            'practice',
            {
              surah: a.surah,
              assignmentId: a.assignmentId || '',
              fromAyah: a.fromAyah,
              toAyah: a.toAyah,
              studyDay: localDay(),
              source: 'second',
              outcome: b.dataset.second
            },
            c.studentId
          );
          secondOpen = false;
          render();
          toast(b.dataset.second === 'alone' ? 'أحسنت! ثبّتَّ درس اليوم.' : 'لا بأس؛ يعود إليك غدًا في أول الجلسة.');
        } catch (e) {
          b.disabled = false;
          toast(e.message);
        }
      })
  );
}
let homePrefetch = 0;
function childHome() {
  if (whoPending && state.students.length > 1) return whoMarkup();
  whoPending = false;
  if (secondOpen) {
    const l = todayLesson();
    if (l && !secondDoneToday() && Date.now() >= secondOpensAt()) return secondMarkup(l);
    secondOpen = false;
  }
  completedChildContext = null;
  clearChildReview();
  const c = childContext(),
    a = c.assignment;
  if (typeof prefetchPortion === 'function' && Number.isInteger(a.fromAyah) && Number.isInteger(a.toAyah)) {
    const sid = surahs.find(s => s.name === a.surah)?.id;
    clearTimeout(homePrefetch); /* review of build 5 (ت3): one prefetch for the page shown, not one for every render */
    if (sid) homePrefetch = setTimeout(() => prefetchPortion(sid, a.fromAyah, a.toAyah).catch(() => {}), 1500);
  }
  const latest = latestChildReview(),
    draft = recordingDrafts.has(c.studentId),
    done = !!a.doneToday && !a.complete && !draft && !(typeof gateOf === 'function' && gateOf()) /* review of build 5, م1 */,
    steps = sessionSteps(c),
    /* fresh review (build 18, P3-3): one start action. When today's session begins with something other than the new lesson (a review, a whole-surah
       recital, the second recital), the lesson card does not offer a second way in; it says where the lesson starts. */
    via = !!steps.next && !['new', 'draft'].includes(steps.next.key);
  if (a.complete && !draft) cueOnce('complete:' + c.studentId + ':' + a.surah, 'complete');
  const full = `<section class="child-welcome"><span class="quiet-symbol" aria-hidden="true">✧</span><p>السلام عليكم يا ${esc(student().name)} ${voiceButton('home')}${state.students.length > 1 ? ` <button type="button" class="link-button" id="notMe">لستُ ${esc(student().name)}</button>` : ''}</p><h1>خطوة جميلة مع القرآن</h1><p>نستمع، نتدرّب، ثم نسمع صوتنا.</p>${sessionMarkup(c, steps)}<div class="child-task"><span class="badge">${draft ? 'محاولتك محفوظة' : a.complete ? 'أتممتَ تكليفك' : done ? '✓ أتممتَ درس اليوم' : 'درسك اليوم'} · ${esc(kindNames[c.kind])}</span><h2>سورة ${esc(a.surah)} ${voiceButton(storySlot(a.surah), '📖 حكاية السورة')}</h2>${gateOf() && !draft ? gateMarkup() : a.complete && !draft ? `<p class="child-passage">${typeof currentTask === 'function' && currentTask()?.allDone ? '✧ أتممت جزأي عمّ وتبارك. بارك الله فيك! نراجعهما معًا، ويضع لك الكبار ما بعدهما.' : a.known ? '✧ تحفظ هذه السورة من قبل وسمّعتها كاملة، فهي في مراجعتك. اطلب من الكبار تكليفًا جديدًا.' : '✧ أتممتَ ما كلّفك به معلمك في هذه السورة. راجعها حتى يصل تكليف جديد.'} ${voiceButton('complete')}</p>` : childPassageMarkup(a)}${done ? `<p class="child-done" role="status">✓ سجّلت درس اليوم. أحسنت! ${voiceButton('saved')}</p>${typeof nextStudyMarkup === 'function' ? nextStudyMarkup() : ''}` : ''}${!a.reviewOf && !a.complete && !done ? lightDayMarkup() : ''}${via ? `<p class="muted lesson-via-session" id="lessonViaSession">${a.complete || done ? 'التدريب الإضافي بعد أن تُتمّ جلسة اليوم.' : 'يبدأ درسك الجديد من «جلسة اليوم» في الأعلى.'}</p>` : steps.next ? '' /* build 27 (review of build 26, U1): «أبدأ درسي» in «جلسة اليوم» is the one way in; the lesson card does not repeat it */ : `<a href="#lesson" class="btn outline">${draft ? 'أتابع محاولتي' : a.complete ? 'أعيد آخر مقطع للتدريب' : done ? 'أعيد درس اليوم للتدريب' : 'ابدأ رحلتي اليوم'} ←</a>`}${draft ? '' : waitingRecitalMarkup()}</div>${a.complete ? '' : rhythmMarkup(draft)}<p class="welcome-note">تعلّم على مهلك. يمكنك المحاولة مرة أخرى.</p>${hardSpots().length ? `<button class="btn outline" data-open-hard>✎ مواضعي الصعبة (${fmt(hardSpots().length)})</button> ` : ''}<button class="btn outline" data-open-activity>✧ أختار استراحة مفيدة</button> ${voiceButton('activity')}${a.complete ? '' : `<p class="witness-cta">${lastWitness() ? (lastWitness().payload.outcome === 'good' ? '✓ سمعك أحد الكبار اليوم وأحسنت.' : '↻ سمعك أحد الكبار اليوم؛ تدرّب ثم أعد.') : '<a class="btn outline" href="#witness">☺ يسمعني أحد الكبار</a>'}</p>`}</section>${latest ? `<section class="child-latest"><h2>${latest.review.payload.by === 'family' && latest.review.payload.familyRelay !== 'teacher' ? 'وصلتك رسالة من أهلك' : 'وصلتك رسالة من معلمك'}</h2><p>سورة ${esc(latest.submission.payload.surah)} · ${esc(latest.submission.payload.range)}</p>${feedbackMarkup(latest.review.payload, latest.submission.payload.kind)}</section>` : ''}${gardenMarkup()}${/* Review 1.0 (10 Nov 2026): the child's home is one screen: today's lesson, the review when one is due, the teacher's message and the garden. Everything else waits under «المزيد» (it stays open once he opens it, for this visit). */ ''}<details class="child-more" id="childMore"${childMoreOpen ? ' open' : ''}><summary>✧ المزيد: أختار سورتي، سوري السابقة، مصحفي بصوتي، وأنشطة أخرى</summary>${typeof childChooserMarkup === 'function' ? childChooserMarkup() : ''}${childReviewBoard()}${typeof surahCertificatesMarkup === 'function' ? surahCertificatesMarkup() : ''}${voiceMushafSummary()}${typeof childAwsiMarkup === 'function' ? childAwsiMarkup() : ''}</details>`;
  /* build 34: بصائر بعد الحفظ، في وقت يختاره الطفل (معتمد 4) */
  const bx = typeof basairHomeCard === 'function' ? basairHomeCard() : '';
  return youngMode() ? youngHomeMarkup(c, steps, full, bx) : full + bx;
}
/* Build 28 (owner, 19 Nov 2026; cold review of build 27): the youngest children, who do not read yet, see one large button that starts the next step
   of today's session and hear what it is (recorded or device voice). Everything else of the child's page is one tap away under «المزيد». On for a child
   of seven or younger unless the adults turn it off in the plan; the adults can also turn it on for an older child. */
function youngMode(s = student()) {
  return typeof s?.simple === 'boolean' ? s.simple : RQ.ageOf(s) <= 7;
}
function youngHomeMarkup(c, steps, full, bx = '') {
  const n = steps.next,
    p = student(),
    words = !n
      ? null
      : {
          new: ['▶', 'أبدأ درسي', 'سورة ' + c.assignment.surah],
          draft: ['▶', 'أكمل محاولتي', 'سورة ' + c.assignment.surah],
          prev: ['🔁', 'أراجع ما حفظت', 'من ذاكرتي أولًا'],
          cycle: ['🔁', 'أراجع سورة قديمة', 'من ذاكرتي أولًا'],
          recital: ['🎙', 'أسمّع السورة كلها', n.label.replace(/^أسمّع /, '')],
          known: ['🎙', 'أسمّع سورة أحفظها', n.label.replace(/^أسمّع سورة | من حفظي.*$/g, '')],
          second: ['🎙', 'أسمّع درسي مرة ثانية', n.locked ? 'بعد قليل' : 'من ذاكرتي']
        }[n.key] || ['▶', n.label, ''],
    attrs = !n
      ? ''
      : n.key === 'recital'
        ? `data-recite-surah="${n.surah}"`
        : n.key === 'known'
          ? `data-recite-prior="${n.surah}"`
          : `data-session="${n.key}"${n.review ? ` data-session-review="${esc(n.review)}"` : ''}`;
  cueOnce(
    'young:' + c.studentId + ':' + localDay() + ':' + (n?.key || 'done'),
    n ? (n.key === 'prev' || n.key === 'cycle' ? 'review' : 'home') : 'saved'
  );
  return `<section class="child-young" id="childYoung"><p class="young-hello"><span class="young-initial" aria-hidden="true">${esc(Array.from(p.name)[0])}</span>السلام عليكم يا ${esc(p.name)} ${voiceButton(n && (n.key === 'prev' || n.key === 'cycle') ? 'review' : 'home', '🔊')}</p>${
    n
      ? `<button type="button" class="young-go" id="sessionNext" ${attrs}${n.locked ? ' disabled' : ''}><span class="young-icon" aria-hidden="true">${words[0]}</span><strong>${esc(words[1])}</strong>${words[2] ? `<small>${esc(words[2])}</small>` : ''}</button>`
      : `<div class="young-done" role="status"><span aria-hidden="true">🌸</span><strong>أحسنت! انتهت جلسة اليوم</strong></div><a class="young-go young-soft" href="#voiceMushaf"><span class="young-icon" aria-hidden="true">۞</span><strong>مصحفي بصوتي</strong></a>`
  }${n ? '' : bx}<details class="child-more young-more"><summary>المزيد</summary>${full.replace('id="sessionNext"', 'data-session-go="1"')}</details></section>`;
}
let childMoreOpen = false;
function talqinBlock() {
  const sel = typeof talqinReciter === 'function' ? talqinReciter() : 'husary-muallim',
    names = { 'husary-muallim': 'الشيخ الحصري', 'ayman-64': 'الشيخ أيمن سويد' };
  return `<div class="talqin"><p class="child-instruction">نتعلم آية آية: اسمع، ثم ردّد بعد الشيخ، ثم اقرأ وحدك. ${voiceButton('step-listen')}</p><div class="talqin-reciters" role="group" aria-label="اختر الشيخ">${RQAudioCore.TALQIN.map(id => `<button type="button" class="btn ${id === sel ? 'child-primary' : 'outline'}" data-talqin-reciter="${id}" aria-pressed="${id === sel}">${names[id] || id}</button>`).join('')}</div><div class="actions"><button class="btn child-primary talqin-start" id="startTalqin">▶ ابدأ التلقين</button>${talqinResumeOffer(sel) ? `<button class="btn outline" id="resumeTalqin">↻ أكمل من حيث توقفت</button>` : ''}<button class="btn outline" id="stopAudio">■ إيقاف</button></div><div id="talqinPhase" class="talqin-phase" aria-live="polite"></div><button type="button" class="btn ${typeof talqinSlow === 'function' && talqinSlow() ? 'child-primary' : 'outline'} talqin-slow" id="talqinSlow" aria-pressed="${typeof talqinSlow === 'function' && talqinSlow()}">⏳ أحتاج وقتًا أطول لأردّد</button><progress id="talqinProgress" max="100" value="0" aria-label="تقدم التلقين"></progress></div>`;
}
function simpleChildAudio() {
  const a = childTask();
  return `<div class="child-listen"><span class="quiet-symbol" aria-hidden="true">♫</span><p>استمع بهدوء إلى المقطع.</p>${a.referenceAudio ? `<p class="muted">النموذج الذي أرفقه معلمك</p><audio id="referencePlayer" controls ${privateAudioAttrs('assignment', lastAssignment()?.id)}></audio><button class="btn child-primary" id="listenReference">▶ أستمع إلى المقطع</button><button class="btn outline" id="childStopReference">■ إيقاف</button>` : `${talqinBlock()}<select id="audioRepeats" hidden><option value="1">1</option></select><select id="audioCycles" hidden><option value="1">1</option></select><select id="audioGap" hidden><option value="1">1</option></select><audio id="ayahPlayer" controls preload="none" hidden></audio><p class="muted" id="audioStatus" role="status"></p><details class="audio-more"><summary>أستمع إلى المقطع كاملًا</summary>${reciterSelector()}<div class="actions"><button class="btn outline" id="playRange">▶ أستمع إلى المقطع</button></div>${wordFollowPanel()}</details>`}</div>`;
}
function childLesson() {
  prepareChildReader();
  const c = childContext(),
    a = c.assignment,
    j = childSession();
  if (
    j.step === 1 &&
    !a.reviewOf &&
    !state.events.some(e => e.studentId === c.studentId && e.type === 'submission' && e.payload?.surah === a.surah)
  )
    cueOnce('story:' + c.studentId + ':' + a.surah, storySlot(a.surah));
  const cold = coldTask(a),
    names = cold ? ['', 'أتحقّق مع الشيخ', 'أسمّع من حفظي', 'أسمع نفسي'] : ['أستمع', 'أتدرّب', 'أسجّل', 'أسمع نفسي'],
    order = cold ? [3, 4, 2] : [1, 2, 3, 4];
  if (cold && j.step === 1) j.step = 3;
  let content = '';
  if (j.step === 1)
    content =
      (a.reviewOf
        ? '<div class="child-listen"><p>حاول تذكّر المقطع أولًا دون تشغيل الصوت أو فتح المصحف. يمكنك المحاولة بصوتك أو في نفسك. ' +
          voiceButton('review') +
          '</p><p>إذا احتجت مساعدة، فهذا جزء من التعلّم.</p><p>قبل فتح المصحف، كيف كان تذكرك؟</p><div class="actions"><button class="btn outline" data-first-recall="again">احتجت مساعدة</button><button class="btn outline" data-first-recall="effort">سمّعتها وحدي</button></div><p>يمكنك المتابعة دون وصف. وصفك ليس تقييمًا لصحة التلاوة.</p></div>'
        : simpleChildAudio() + (typeof fingerFollowMarkup === 'function' ? fingerFollowMarkup() : '')) +
      `<button class="btn child-next" data-journey="2">${a.reviewOf ? 'حاولت، أتحقّق من المصحف' : 'جاهز للتدرّب'} ←</button>`;
  if (j.step === 2 && cold)
    content = `<p class="child-instruction">الآن تحقّق: اسمع الشيخ، ثم اقرأ المقطع من المصحف. أين اختلف حفظك؟ ${voiceButton('compare')}</p><div class="verses planned-verses" id="verses" style="font-size:${Math.max(32, state.readerSize)}px">${mushafRangeMarkup(readerSurah, readerFrom, readerTo, a.study) || verseMarkup()}</div>${simpleChildAudio()}${RQLearning.latestForContext(state.events, c) ? `<div class="compare-box"><div class="actions"><button class="btn child-primary" id="compareSheikh">🔁 الشيخ ثم أنا</button><button class="btn outline" id="stopAudio">■ إيقاف</button></div><audio id="ayahPlayer" controls preload="none" hidden></audio><select id="audioRepeats" hidden><option value="1">1</option></select><select id="audioCycles" hidden><option value="1">1</option></select><select id="audioGap" hidden><option value="1">1</option></select><p class="muted" id="audioStatus" role="status"></p></div>` : ''}${retrievalRatingMarkup()}<p class="muted">إذا احتجت، أعد التسجيل بعد التحقق؛ يُحفظ تدريبًا مصحّحًا، ويبقى تسميعك الأول هو الدليل.</p><a class="btn child-next" href="#home">أعود إلى رحلتي</a>`;
  else if (j.step === 2)
    content = `<p class="child-instruction">اقرأ درسك الملوّن على مهلك، وكرّر ما تحتاج إليه. ${voiceButton('step-practice')}</p><p class="muted teacher-marks-hint" id="teacherMarksHint" hidden>✎ الكلمات التي تحتها خط ذهبي علّمها معلمك لتنتبه لها هذه المرة.</p>${a.note ? `<details><summary>توجيه معلمي</summary><p>${esc(a.note)}</p></details>` : ''}<div class="verses planned-verses" id="verses" style="font-size:${Math.max(32, state.readerSize)}px">${hiddenVerses ? verseMarkup() : mushafRangeMarkup(readerSurah, readerFrom, readerTo, a.study) || verseMarkup()}</div>${a.reviewOf ? simpleChildAudio() : ''}<button class="btn outline" id="childReveal">${hiddenVerses ? '۞ أظهر الآيات' : 'أجرّب من ذاكرتي'}</button>${a.reviewOf ? '' : linkMarkup(c)}<button class="btn child-next" id="childPractice">تدرّبت، أريد التسجيل ←</button>`;
  if (j.step === 3)
    content = `<p class="child-instruction">${cold ? (a.purpose === 'surah-recital' ? 'سمّع السورة كلها من حفظك أمام أحد الكبار، ثم احفظ التسجيل. لا تفتح المصحف ولا تسمع الشيخ قبلها.' : 'سمّع المقطع من حفظك أولًا، قبل أن تسمع الشيخ أو تفتح المصحف. تسجيلك الأول هو الدليل؛ لا بأس إن تعثّرت.') : c.kind === 'reading' ? 'اقرأ من المصحف وسجّل صوتك.' : 'سجّل محاولتك بهدوء. يمكنك الرجوع للآيات إذا احتجت.'} ${voiceButton(cold ? 'review' : 'step-record')}</p>${c.kind === 'reading' ? `<div class="verses planned-verses" style="font-size:${Math.max(32, state.readerSize)}px">${mushafRangeMarkup(readerSurah, readerFrom, readerTo, a.study) || verseMarkup()}</div>` : ''}<div class="record-box"><p class="note notice" id="recordError" role="alert" hidden></p><button class="btn outline" id="microphoneSettings" type="button" hidden>إعدادات الميكروفون</button><span class="record-icon" aria-hidden="true">◉</span><p id="recordStatus" role="status">الميكروفون مغلق.</p><div class="actions"><button class="btn child-primary" id="record">● أبدأ التسجيل</button><button class="btn child-primary" id="stopLocalRecording" hidden>■ أنهي التسجيل</button></div></div><details><summary>أحتاج مساعدة في التسجيل</summary><label class="field">يمكن للكبار إرفاق ملف صوتي<input id="audioFile" type="file" accept="audio/*"></label></details>`;
  if (j.step === 4)
    content = `${j.done ? `<div class="quiet-success" role="status">✧ أحسنت! حفظت محاولتك. ${voiceButton('saved')}${(last => (last && typeof companionCanSend === 'function' && companionCanSend(last) ? companionSubMarkup(last, false) : '<br><small>اطلب من أسرتك إرسالها إلى المعلم من مساحة الكبار.</small>'))(RQLearning.latestForContext(state.events, c))}</div>` : `<p class="child-instruction">استمع إلى صوتك، ثم اختر ما يناسبك. ${voiceButton('step-approve')}</p>`}<div id="draftPreview">${draftMarkup()}</div>${!cold && (recordingDrafts.has(c.studentId) || RQLearning.latestForContext(state.events, c)) ? `<div class="compare-box"><p class="child-instruction">اسمع الشيخ يقرأ مقطعك، ثم اسمع صوتك مباشرة. هل سمعت الفرق؟ ${voiceButton('compare')}</p><div class="actions"><button class="btn child-primary" id="compareSheikh">🔁 الشيخ ثم أنا</button><button class="btn outline" id="stopAudio">■ إيقاف</button></div><audio id="ayahPlayer" controls preload="none" hidden></audio><select id="audioRepeats" hidden><option value="1">1</option></select><select id="audioCycles" hidden><option value="1">1</option></select><select id="audioGap" hidden><option value="1">1</option></select><p class="muted" id="audioStatus" role="status"></p></div>` : ''}${j.done && cold ? `<button class="btn child-next" data-journey="2">أتحقّق مع الشيخ ←</button>` : j.done ? `<button class="btn outline" data-open-activity>✧ أختار نشاطًا قصيرًا</button>${retrievalRatingMarkup()}${nextStudyMarkup()}<a class="btn child-next" href="#home">أعود إلى رحلتي</a>` : ''}`;
  return `<section class="child-lesson"><div class="child-lesson-head">${a.purpose === 'surah-recital' ? '<p class="badge">✧ تسميع السورة كاملة للشهادة</p>' : a.reviewOf ? '<p class="badge">مراجعتي اليوم · أسمّع من حفظي أولًا</p>' : ''}<p>سورة ${esc(a.surah)}</p>${childPassageMarkup(a)}<span class="badge">${esc(kindNames[c.kind])}</span>${j.step < 3 && !cold ? quotaMarkup() : ''}<ol class="journey-progress" aria-label="خطوات درسي">${order
    .map((st, i) => {
      const at = order.indexOf(j.step);
      return `<li class="${i === at ? 'current' : i < at ? 'passed' : ''}" ${i === at ? 'aria-current="step"' : ''}><span>${fmt(i + 1)}</span>${names[st - 1]}</li>`;
    })
    .join(
      ''
    )}</ol></div><section class="card child-stage"><h1 tabindex="-1" id="childStageTitle">${names[j.step - 1]}</h1><p class="journey-caption">الخطوة ${fmt(order.indexOf(j.step) + 1)} من ${fmt(order.length)} · خطوة واحدة في كل مرة</p>${content}</section>${!cold && j.step > 1 && !j.done ? `<button class="btn outline child-back" data-journey="${j.step - 1}">→ الخطوة السابقة</button>` : '<a class="child-back" href="#home">→ العودة إلى رحلتي</a>'}</section>`;
}
function childFollow() {
  const subs = events('submission').slice().reverse().slice(0, 40); /* the latest forty (review of build 5, م10) */
  return `${childReviewBoard()}<section class="child-history"><h1>محاولاتي والرسائل عنها</h1><p>كل محاولة تساعدك على التعلّم.</p>${
    subs.length
      ? subs
          .map(s => {
            const r = reviewFor(s.id);
            return `<article class="card"><h2>سورة ${esc(s.payload.surah)}</h2><p>${esc(s.payload.range)} · ${esc(kindNames[s.payload.kind])}</p>${s.pruned !== undefined ? prunedNote(s, true) : `<button class="btn outline" data-attempt-listen>♫ أستمع لمحاولتي</button><audio controls ${privateAudioAttrs('submission', s.id)}></audio>`}${r ? feedbackMarkup(r, s.payload.kind) : (p => (p ? `${feedbackMarkup(p, s.payload.kind)}<p class="note">وصلت رسالة معلمك؛ يؤكد الكبار بطاقة المعلم ليُعتمد تقييمه.</p>` : typeof companionCanSend === 'function' && companionCanSend(s) ? '' : '<p class="note">محاولتك محفوظة. تصل رسالة معلمك بعد إرسالها واستيراد تقييمه بمساعدة الكبار.</p>'))(typeof pendingReviewFor === 'function' ? pendingReviewFor(s.id) : null)}${typeof companionSubMarkup === 'function' ? companionSubMarkup(s, !!r) : ''}${typeof certifiesSub === 'function' && certifiesSub(s, r) ? `<button class="btn outline" data-cert="${s.id}">✧ شهادة تشجيعي</button>` : ''}</article>`;
          })
          .join('')
      : '<div class="card empty">ستجد تسجيلاتك هنا بعد اعتمادها.<br><a class="btn" href="#lesson">أبدأ درسي</a></div>'
  }</section>`;
}
function refreshChildLesson() {
  if (!isChildView() || page !== 'lesson') return;
  $('#main').innerHTML = childLesson();
  bind();
  bindDraft();
  bindAudio();
  bindLearning();
  bindActivities();
  bindMushaf();
  bindManualTimings();
  updateRecordingUI();
}
async function moveChildStep(n) {
  if (!isChildView()) return;
  await stopAllMedia(true);
  const j = childSession();
  j.step = Math.max(1, Math.min(4, n));
  if (j.step >= 2) j.helpOpened = true;
  if (j.step !== 4) j.done = false;
  hiddenVerses = false;
  refreshChildLesson();
  $('#childStageTitle')?.focus();
}
function childDraftReady(ctx) {
  if (isChildView() && ctx.studentId === state.activeStudentId) {
    childSession().step = 4;
    childSession().done = false;
    refreshChildLesson();
  }
}
function beginChildRetry(ctx) {
  if (isChildView() && page === 'lesson') {
    childSession().step = 3;
    childSession().done = false;
    hiddenVerses = false;
    refreshChildLesson();
  }
  void startRecording(ctx);
}
function childApprovalDone(sid, ctx) {
  if (ctx?.assignment?.purpose === 'surah-recital' && sid === state.activeStudentId) clearRecital();
  if (isChildView() && sid === state.activeStudentId) {
    completedChildContext = ctx;
    const j = childSession();
    j.step = 4;
    j.done = true;
  }
}
function comparisonMarkup(draft, submitted) {
  const target = draft ? { ...draft.context.assignment, kind: draft.context.kind } : submitted?.payload;
  if (!target) return '';
  let history = RQLearning.comparable(state.events, state.activeStudentId, target).filter(
    s => s.pruned === undefined
  ); /* build 19: no sound to hear */
  if (!draft) history = history.filter(s => s.id !== submitted?.id);
  const previous = history.at(-1);
  if (!previous) return '';
  return `<details class="attempt-comparison"><summary>♫ أسمع محاولتي السابقة وألاحظ تحسّني</summary><p>نفس المقطع ونفس نوع المهمة. استمع لكل محاولة وحدها.</p><button class="btn outline" id="listenPrevious">▶ محاولتي السابقة</button><audio id="previousPlayer" controls ${privateAudioAttrs('submission', previous.id)}></audio><button class="btn outline" id="compareCurrent">▶ ${draft ? 'محاولتي الجديدة' : 'آخر محاولة'}</button><p>ما الذي أصبح أسهل عليك؟</p><div class="chips">${['القراءة بهدوء', 'تذكّر الآيات', 'نطق الكلمات'].map(t => `<button type="button" class="chip reflect-choice" aria-pressed="false">${t}</button>`).join('')}</div><p class="reflection-response" role="status"></p></details>`;
}
function bindComparison() {
  $('#listenPrevious')?.addEventListener('click', async () => {
    if (await prepareMediaPlayback())
      try {
        const player = $('#previousPlayer');
        await preparePrivateAudio(player);
        await player?.play();
      } catch {
        toast('اضغط تشغيل في المشغّل للاستماع.');
      }
  });
  $('#compareCurrent')?.addEventListener('click', listenToDraft);
  document.querySelectorAll('.reflect-choice').forEach(
    b =>
      (b.onclick = () => {
        const parent = b.closest('details');
        parent.querySelectorAll('.reflect-choice').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        parent.querySelector('.reflection-response').textContent = 'جميل أنك تلاحظ ما تتعلّمه. يمكنك مناقشته مع معلمك.';
      })
  );
}
function bindLearning() {
  bindWho();
  bindSession();
  if (typeof bindFingerFollow === 'function') bindFingerFollow();
  bindQuotaAdult();
  const more = $('#childMore');
  if (more)
    more.ontoggle = () => {
      childMoreOpen = more.open;
    };
  bindJourney();
  if (typeof bindChildChooser === 'function') bindChildChooser();
  applyTeacherMarks();
  document.querySelectorAll('[data-witness]').forEach(
    b =>
      (b.onclick = async () => {
        const c = childContext(),
          a = c.assignment;
        b.disabled = true;
        try {
          await add('practice', {
            surah: a.surah,
            assignmentId: c.assignmentId || '',
            fromAyah: a.fromAyah,
            toAyah: a.toAyah,
            source: 'witness',
            outcome: b.dataset.witness
          });
          toast(b.dataset.witness === 'good' ? 'بارك الله فيك. سُجّل أن أحد الكبار سمعك.' : 'لا بأس؛ تدرّب ثم اطلب أن يسمعك مرة أخرى.');
          location.hash = 'home';
        } catch (e) {
          b.disabled = false;
          toast(e.message);
        }
      })
  );
  document.querySelectorAll('[data-first-recall]').forEach(b => {
    b.disabled = !!childSession().helpOpened;
    b.onclick = async () => {
      if (childSession().helpOpened) return;
      childSession().firstRecall = { rating: b.dataset.firstRecall, day: localDay(), source: 'child-before-help' };
      await moveChildStep(2);
    };
  });
  $('#reviewLines')?.addEventListener('change', async e => {
    const reviewLines = +e.target.value;
    await updateSettings(st => ({ ...st, students: st.students.map(p => (p.id === st.activeStudentId ? { ...p, reviewLines } : p)) }));
    render();
    toast('حُفظت سعة سطور المراجعة، مستقلة عن الحفظ الجديد.');
  });
  $('#reviewMinutes')?.addEventListener('change', async e => {
    const reviewMinutes = +e.target.value;
    await updateSettings(st => ({ ...st, students: st.students.map(p => (p.id === st.activeStudentId ? { ...p, reviewMinutes } : p)) }));
    render();
    toast('حُفظت مدة المراجعة اليومية.');
  });
  document.querySelectorAll('[data-retrieval]').forEach(b => (b.onclick = () => saveRetrievalRating(b.dataset.retrieval)));
  document.querySelectorAll('[data-begin-review]').forEach(b => (b.onclick = () => beginChildReview(b.dataset.beginReview)));
  $('#adultSpace').onclick = async () => {
    await stopAllMedia(true);
    if (isChildView()) await openAdultSpace();
    else {
      lockAdultAccess();
      adultView = false;
      state.role = 'student';
      render();
    }
  };
  document.querySelectorAll('[data-journey]').forEach(b => (b.onclick = () => moveChildStep(+b.dataset.journey)));
  $('#childPractice')?.addEventListener('click', async e => {
    const b = e.currentTarget;
    b.disabled = true;
    const c = childContext();
    try {
      await add('practice', { surah: c.assignment.surah, assignmentId: c.assignmentId, studyDay: localDay() }, c.studentId);
    } catch (err) {
      b.disabled = false;
      return toast(err.message);
    }
    await moveChildStep(3);
  });
  $('#childReveal')?.addEventListener('click', () => {
    hiddenVerses = !hiddenVerses;
    refreshChildLesson();
  });
  $('#listenReference')?.addEventListener('click', async () => {
    if (await prepareMediaPlayback()) {
      const player = $('#referencePlayer');
      await preparePrivateAudio(player);
      player?.play().catch(() => toast('اضغط تشغيل في المشغّل.'));
    }
  });
  $('#childStopReference')?.addEventListener('click', () => stopAllMedia(true));
  document.querySelectorAll('[data-teacher-listen],[data-attempt-listen]').forEach(
    b =>
      (b.onclick = async () => {
        if (await prepareMediaPlayback()) {
          const player = b.nextElementSibling;
          await preparePrivateAudio(player);
          player.play().catch(() => toast('اضغط تشغيل في المشغّل للاستماع.'));
        }
      })
  );
}
/* Review 1.0: a plan day is shown as a weekday and date in Arabic, not as an ISO date. */
function dayLabelAr(day) {
  const d = new Date(day + 'T12:00:00');
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString('ar-EG-u-nu-arab', { weekday: 'long', day: 'numeric', month: 'long' }) : day;
}
/* Owner decisions (10 Nov 2026), shown to the adults: the daily portion and why it is what it is, the control to pin it, and the surahs waiting for their recital. */
function quotaAdultMarkup() {
  const p = student(),
    ev = quotaEvidence(p.id),
    m = RQJourney.adaptiveMinimum(RQ.ageOf(p), ev),
    n = ev.again + ev.effort + ev.easy,
    q = RQJourney.effectiveQuota(p.dailyQuota, RQ.ageOf(p), false, { evidence: ev, fixed: p.quotaFixed === true });
  const why = p.quotaFixed
    ? 'ثبّتَّه أنت؛ لا يتغيّر مع الأحكام.'
    : n < RQJourney.ADAPT_MIN
      ? `يبدأ بمقدار العمر (${quotaLabels[m.base]}). يتكيّف بعد ${fmt(RQJourney.ADAPT_MIN)} أحكام على تسميعه في أسبوعين؛ عنده الآن ${fmt(n)}.`
      : m.shift < 0
        ? `نقص عن مقدار العمر (${quotaLabels[m.base]}) لأن كثيرًا من تسميعه احتاج إعادة أو مساعدة. يعود حين يثبت.`
        : m.shift > 0
          ? `زاد عن مقدار العمر (${quotaLabels[m.base]}) لأن تسميعه ثابت.`
          : `مقدار العمر؛ أحكام الأسبوعين لا تدعو إلى تغييره.`;
  return `<div class="quota-adult"><p><strong>مقدار الحفظ الجديد في اليوم:</strong> ${quotaLabels[q]}. ${why}</p><p class="muted">أحكام آخر أسبوعين: ${fmt(ev.easy)} من حفظه · ${fmt(ev.effort)} بمساعدة قليلة · ${fmt(ev.again)} إعادة. بعد المقطع الأول ومراجعة اليوم يستطيع أن يكمل مقطعًا آخر. المتأخر لا يُحذف.</p><label class="field">مقدار ${esc(p.name)}<select id="quotaMode"><option value="auto"${p.quotaFixed ? '' : ' selected'}>يتكيّف مع تسميعه (المقترح)</option>${RQJourney.LADDER.map(v => `<option value="${v}"${p.quotaFixed && p.dailyQuota === v ? ' selected' : ''}>أثبّته على ${quotaLabels[v]}</option>`).join('')}</select></label></div>`;
}
function gateAdultMarkup() {
  const task = typeof currentTask === 'function' ? currentTask() : null,
    w = task?.waiting || [];
  if (!w.length) return '';
  const names = w.map(id => surahs.find(s => s.id === id)?.name).filter(Boolean);
  return `<p class="note"><strong>سور تنتظر التسميع كاملة:</strong> ${names.map(esc).join('، ')}. تُحسب السورة تامة حين يسمّعها الطفل كاملة من حفظه وتحكم أنت بـ«سمّعها من حفظه». ${task.gate ? 'لن تُفتح له سورة جديدة حتى يسمّع؛ تكليفك أنت يتقدّم دائمًا.' : `تُفتح له سورة جديدة ما دام المنتظر أقل من ${fmt(RQJourney.GATE_LIMIT)}.`}</p>`;
}
function bindQuotaAdult() {
  const sel = $('#quotaMode');
  if (!sel) return;
  sel.onchange = async () => {
    const v = sel.value;
    try {
      const ticket = requireAdult();
      await updateSettings(
        s => ({
          ...s,
          students: s.students.map(p => {
            if (p.id !== s.activeStudentId) return p;
            const { quotaFixed, ...rest } = p;
            return v === 'auto' ? rest : { ...rest, quotaFixed: true, dailyQuota: v };
          })
        }),
        ticket
      );
      completedChildContext = null;
      childSessions.clear();
      render();
      toast(v === 'auto' ? 'المقدار يتكيّف مع تسميعه.' : 'ثُبّت المقدار.');
    } catch (e) {
      toast(e.message);
      render();
    }
  };
}
