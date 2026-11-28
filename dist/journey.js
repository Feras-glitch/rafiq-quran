'use strict';
const lightDayMemory = new Map();
function lightDayKey() {
  return RQJourney.lightKey(runtimeAccount?.id || 'legacy', state.activeStudentId);
}
function lightDayActive() {
  const key = lightDayKey();
  let value = lightDayMemory.get(key);
  try {
    value = sessionStorage.getItem(key) || value;
  } catch {}
  return RQJourney.lightActive(value, localDay());
}
// Owner decision (1 Nov 2026): going below the daily minimum is the adults' choice only; the child sees whether a light day is on, and asks for one.
function lightDayMarkup() {
  const active = lightDayActive(),
    draft = recordingDrafts.has(state.activeStudentId);
  if (typeof isChildView === 'function' && isChildView())
    return active
      ? '<p class="note">☀ يوم خفيف اختاره الكبار: آية واحدة من الجديد اليوم.</p>'
      : '<p class="muted">تحتاج يومًا أخفّ؟ اطلبه من الكبار.</p>';
  return `<details class="light-day-picker"><summary>${active ? '☀ اليوم الخفيف مفعّل لهذا الطفل' : 'يوم خفيف (تحت الحد الأدنى)'}</summary><p>في اليوم الخفيف نجهز آية واحدة من المقطع الجديد (أو آيتين متصلتين لا تنفصلان في المعنى)، ونبقي المراجعة المستحقة ظاهرة. لأيام المرض والانشغال؛ لا خصم ولا عقوبة.</p><button class="btn outline" id="toggleLightDay" aria-pressed="${active}" ${draft ? 'disabled' : ''}>${active ? 'إلغاء اليوم الخفيف' : 'اختيار يوم خفيف اليوم'}</button><p class="muted">${draft ? 'اعتمد محاولتك المحفوظة قبل تغيير مقدار التدريب.' : 'اختيار مؤقت لليوم في هذه النافذة؛ لا يغيّر تكليف المعلم أو مقدارك المعتاد أو مواعيد المراجعة.'}</p><p class="muted" id="lightDayStatus" role="status"></p></details>`;
}
/* Build 8: «حديقة سوري» — one plant for each surah, by what the child holds of it (RQJourney.surahGarden). The count of days stays as one quiet line. */
/* build 18 (fresh review, P1-1): the garden passes the certificates it computed once; asked alone, a stage computes them itself */
function gardenStage(s, sid = state.activeStudentId, certs = completedSurahs(sid)) {
  const done = certs.find(c => c.surah.id === s.id);
  if (done?.status === 'certified') return 'certified';
  if (done?.status === 'memorized' || done?.status === 'provisional') return 'memorized';
  const k = childSurahStatus(s, sid).kind;
  return k === 'known' ? 'memorized' : k === 'done' || k === 'waiting' ? 'recorded' : k === 'new' ? null : 'progress';
}
const GARDEN_ICON = { progress: '🌱', recorded: '🪴', memorized: '🌿', certified: '🌸' },
  GARDEN_TEXT = { progress: 'أحفظها الآن', recorded: 'سجّلتها كلها', memorized: 'حفظتها', certified: 'حفظتها وتلاوتي صحيحة' };
function gardenMarkup() {
  if (!mushaf?.words) return '';
  const today = localDay(),
    certs = completedSurahs(state.activeStudentId),
    plants = RQJourney.surahGarden({
      surahs,
      events: state.events,
      studentId: state.activeStudentId,
      today,
      stageOf: id =>
        gardenStage(
          surahs.find(x => x.id === id),
          state.activeStudentId,
          certs
        )
    }),
    g = RQJourney.garden(state.events, state.activeStudentId, today),
    thirsty = plants.filter(p => p.thirsty);
  return `<section class="effort-garden surah-garden" aria-label="حديقة سوري"><div class="section-title"><h2>حديقة سوري</h2><span class="badge">${plants.length ? countAr(plants.length, 'surah') : 'تبدأ مع أول سورة'}</span></div>${
    plants.length
      ? `<div class="garden-surahs">${plants.map(p => `<span class="garden-surah is-${p.stage}${p.thirsty ? ' thirsty' : ''}" title="${GARDEN_TEXT[p.stage]}${p.thirsty ? ' · عطشى' : ''}"><b aria-hidden="true">${GARDEN_ICON[p.stage]}${p.thirsty ? '💧' : ''}</b><small>${esc(p.name)}</small></span>`).join('')}</div><p class="muted">🌱 أحفظها الآن · 🪴 سجّلتها كلها · 🌿 حفظتها · 🌸 حفظتها وتلاوتي صحيحة</p>${thirsty.length ? `<p class="garden-thirst">💧 ${thirsty.length === 1 ? 'سورة ' + esc(thirsty[0].name) + ' عطشى' : countAr(thirsty.length, 'surah') + ' عطشى'}: لم تسمّعها منذ أكثر من ${countAr(RQJourney.THIRST_DAYS, 'day')}. اسقِها بتسميعها في مراجعتك.</p>` : ''}`
      : '<p>كل سورة تبدأ حفظها تصير نبتة هنا، وتكبر حين تحفظها.</p>'
  }${(done => (done.length ? `<p class="garden-sard">✓ سردتَ في جلسة واحدة: ${done.map(u => esc(sardLabel(u).replace(/ \(.*$/, ''))).join('، ')}.</p>` : ''))(typeof sardUnitsNow === 'function' ? sardUnitsNow().filter(u => u.established) : [])}<p class="muted">${g.days ? 'تدرّبت في ' + countAr(g.days, 'day') + '.' : ''} النبتة لا تموت؛ تعطش فقط إن طال تركها. ليست درجة ولا سباقًا مع أحد.</p></section>`;
}
/* Build 8, for the adults: the retention number, the finger-follow trend, and the one-page report for whoever hears the child. */
/* The age of a recital is the age of what it recites — of its youngest word, counted from the first day that word was recorded as memorization
   (reviews of builds 13 and 14: N-A53-B13-01, N-A53-R14-01). Lessons are cut by lines, so an ayah may be learned over two days: three lines of it a
   month ago do not age the rest of it learned yesterday. A record says which words it holds by its mushaf reference; one without a reference holds
   the words of its ayat, and where the mushaf is not at hand it is counted by ayah, an ayah learned in parts being as young as its latest part.
   Build 17 (review of build 16, N-A53-B16-01): each recital is judged from the records up to its own day, taken in order. What was recorded after it
   says nothing about it, so a later lesson cannot change the age of a recital already judged. */
/* build 23 (review N-FRESH-02): a record without its study day belongs to the child's local day, as everywhere else (RQRevision.eventDay), not to
   the UTC date: at 00:30 in Cairo that is the day before, and 29 days became «after a month». */
function retentionOf(sid = state.activeStudentId) {
  const dayOf = e => e.payload.studyDay || RQJourney.localDay(e.createdAt),
    ayat = e => Number.isInteger(e.payload.fromAyah) && Number.isInteger(e.payload.toAyah) && e.payload.toAyah - e.payload.fromAyah < 400,
    subs = state.events
      .filter(e => e.type === 'submission' && e.studentId === sid && e.payload?.kind !== 'reading')
      .map(e => ({ e, d: dayOf(e) }))
      .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)),
    data = typeof mushaf !== 'undefined' && mushaf?.words && typeof surahs !== 'undefined' ? mushaf : null,
    span = new Map();
  if (data)
    for (const w of data.words) {
      const k = w[1] + ':' + w[2],
        x = span.get(k);
      if (!x) span.set(k, [w[0], w[0]]);
      else {
        if (w[0] < x[0]) x[0] = w[0];
        if (w[0] > x[1]) x[1] = w[0];
      }
    }
  const wordsOf = e => {
      const t = e.payload.study;
      if (t && Number.isInteger(t.fromWord) && Number.isInteger(t.toWord) && t.toWord >= t.fromWord && t.toWord - t.fromWord < 20000)
        return [t.fromWord, t.toWord];
      const id = data && ayat(e) ? surahs.find(x => x.name === e.payload.surah)?.id : null,
        a = id ? span.get(id + ':' + e.payload.fromAyah) : null,
        b = id ? span.get(id + ':' + e.payload.toAyah) : null;
      return a && b ? [a[0], b[1]] : null;
    },
    /* all four hold only what was recorded up to the day being judged */
    firstWord = new Map(),
    firstAyah = new Map() /* of records that name no words */,
    firstAny = new Map() /* of all records, by ayah and by surah */,
    lastNew = new Map() /* by ayah: the latest day a record that names its words brought words not recorded before */,
    take = ({ e, d }) => {
      const w = wordsOf(e);
      if (!firstAny.has(e.payload.surah)) firstAny.set(e.payload.surah, d);
      let fresh = false;
      if (w)
        for (let i = w[0]; i <= w[1]; i++)
          if (!firstWord.has(i)) {
            firstWord.set(i, d);
            fresh = true;
          }
      if (ayat(e))
        for (let a = e.payload.fromAyah; a <= e.payload.toAyah; a++) {
          const k = e.payload.surah + ':' + a;
          if (!firstAny.has(k)) firstAny.set(k, d);
          if (!w && !firstAyah.has(k)) firstAyah.set(k, d);
          if (fresh) lastNew.set(k, d);
        }
    },
    items = [];
  let next = 0;
  for (const { e, d } of subs) {
    if (e.payload.retrievalEvidence?.phase !== 'cold-recall') continue;
    const r = RQ.latestReview(state, e.id)?.payload,
      recall = r?.criteria?.recall;
    if (!Number.isInteger(recall) || recall < 1) continue;
    while (next < subs.length && subs[next].d <= d) take(subs[next++]); /* the records of its own day are before it */
    const w = wordsOf(e),
      youngest = m => {
        let x = null;
        if (ayat(e))
          for (let a = e.payload.fromAyah; a <= e.payload.toAyah; a++) {
            const v = m.get(e.payload.surah + ':' + a);
            if (v === undefined) return null;
            if (x === null || v > x) x = v;
          }
        return x;
      };
    let from;
    if (w) {
      /* by word; records that name no words reach these ayat only as a whole, and the youngest of their ayat stands for all the words */
      const loose = youngest(firstAyah);
      from = '';
      for (let i = w[0]; i <= w[1]; i++) {
        const x = loose !== null && loose < firstWord.get(i) ? loose : firstWord.get(i);
        if (x > from) from = x;
      }
    } else {
      from = youngest(firstAny) || firstAny.get(e.payload.surah);
      if (ayat(e))
        for (let a = e.payload.fromAyah; a <= e.payload.toAyah; a++) {
          const x = lastNew.get(e.payload.surah + ':' + a);
          if (x !== undefined && x > from) from = x;
        }
    }
    items.push({ days: Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 864e5), recall });
  }
  return RQJourney.retention(items);
}
function numbersMarkup(sid = state.activeStudentId) {
  const r = retentionOf(sid),
    part = (x, label) => (x.total ? `${label}: ${fmt(x.held)} من ${fmt(x.total)}` : `${label}: لا تسميع محكوم بعد`),
    f = typeof fingerScores === 'function' ? fingerScores(sid) : [];
  return `<section class="card numbers-card" id="numbersCard"><h2>هل يثبت الحفظ؟</h2><p><strong>${part(r.week, 'بعد أسبوع')}</strong> · <strong>${part(r.month, 'بعد شهر')}</strong></p><p class="muted">من كل تسميع بارد حكمتَ عليه أو حكمت المعلمة: كم مرة سمّع من حفظه بلا مساعدة، بعد أسبوع وبعد شهر من أول تسجيل للمادة. قليل الأحكام لا يعطي رقمًا يُعتمد.</p>${f.length ? `<p>المتابعة بالإصبع (آخر ${countAr(f.length, 'record')}): ${f.map(x => fmt(Math.round((x.hit / x.words) * 100)) + '٪').join(' ← ')}</p>` : ''}<button type="button" class="btn outline" id="teacherReport">تقرير الأسبوع لمن يسمعه</button></section>`;
}
/* Build 12: «السرد» for the adults — the two juz', their hizbs and quarters, and which were recited whole in one sitting before a person. A juz' counts
   as memorized when it was recited whole. */
function sardCardMarkup(sid = state.activeStudentId) {
  const units = typeof sardUnitsNow === 'function' ? sardUnitsNow(sid) : [];
  if (!units.length) return '';
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString('ar-EG-u-nu-arab', { day: 'numeric', month: 'long' }),
    row = u =>
      `<li class="sard-${u.kind}${u.established ? ' done' : ''}" data-sard="${u.id}">${u.established ? '✓' : u.waiting ? '⏳' : '○'} ${esc(sardLabel(u))}${u.established ? ' · سُرد ' + day(u.established.day) : u.waiting ? ' · سُرد وينتظر الحكم' : u.irregular ? ' · <span class="sard-irregular">في السجل جلسة له لا تُعدّ سردًا: مقاطعها ليست متتالية في جلسة واحدة</span>' : ''}</li>`;
  return `<section class="card sard-card" id="sardCard"><h2>السرد</h2><p class="muted">السرد جلسة واحدة أمام من يسمع، تُسجَّل من «تسميع مباشر»: السورة، ثم الربع، ثم الحزب، ثم الجزء. يُعدّ الجزء محفوظًا حين يُسرد كاملًا.</p>${[
    30, 29
  ]
    .map(j => {
      const juz = units.find(u => u.id === 'juz:' + j),
        rubs = units.filter(u => u.kind === 'rub' && u.juz === j),
        hizbs = units.filter(u => u.kind === 'hizb' && u.juz === j),
        n = rubs.filter(u => u.established).length;
      return `<details${juz.established || n || hizbs.some(u => u.established) ? ' open' : ''}><summary><strong>${j === 30 ? 'جزء عمّ' : 'جزء تبارك'}</strong>: ${juz.established ? 'محفوظ، سُرد كاملًا ✓' : n ? 'سُرد منه ' + RQ.plural(n, 'ربع واحد', 'ربعان', 'أرباع', 'ربعًا') + ' من ثمانية' : 'لم يُسرد منه شيء بعد'}</summary><ul class="sard-list">${row(juz)}${hizbs
        .map(
          h =>
            row(h) +
            rubs
              .filter(r => r.hizb === h.number)
              .map(row)
              .join('')
        )
        .join('')}</ul></details>`;
    })
    .join('')}</section>`;
}
function teacherReport() {
  requireAdult();
  const p = student(),
    today = localDay(),
    start = new Date();
  start.setDate(start.getDate() - 6);
  const from = localDay(start),
    dayOf = e => e.payload.studyDay || RQJourney.localDay(e.createdAt),
    dayAr = d => new Date(d + 'T12:00:00').toLocaleDateString('ar-EG-u-nu-arab', { day: 'numeric', month: 'long' }),
    week = state.events.filter(e => e.studentId === p.id && dayOf(e) >= from && dayOf(e) <= today),
    subs = week.filter(e => e.type === 'submission'),
    lessons = subs.filter(e => !e.payload.reviewOf && !e.payload.purpose && e.payload.kind !== 'reading'),
    reviews = subs.filter(e => e.payload.reviewOf),
    recitals = subs.filter(e => e.payload.purpose === 'surah-recital'),
    waiting = subs.filter(e => !RQ.latestReview(state, e.id)),
    hard = typeof hardSpots === 'function' ? hardSpots(p.id) : [],
    r = retentionOf(p.id),
    line = e =>
      `<li>سورة ${esc(e.payload.surah)} · ${esc(e.payload.range || '')} · ${dayAr(dayOf(e))}${(j => (j ? ' · ' + esc(j.by === 'family' ? familyJudgeWho(j) + ': ' + familyJudgeLabel(j) : j.result === 'approved' ? 'معتمد' : 'يحتاج تدريبًا') : ' · لم يُحكم عليه'))(RQ.latestReview(state, e.id)?.payload)}</li>`,
    words = h =>
      mushaf.words
        .filter(w => h.words.includes(w[0]))
        .map(w => esc(w[4]))
        .join('، '),
    part = (x, label) => (x.total ? `${label}: ${fmt(x.held)} من ${fmt(x.total)}` : `${label}: لا تسميع محكوم بعد`);
  $('#main').innerHTML =
    `${heading('تقرير الأسبوع', esc(p.name) + ' · من ' + dayAr(from) + ' إلى ' + dayAr(today))}<div class="card teacher-report" id="teacherReportPage"><h2>الجديد (${fmt(lessons.length)})</h2>${lessons.length ? `<ul>${lessons.map(line).join('')}</ul>` : '<p class="muted">لا جديد هذا الأسبوع.</p>'}<h2>المراجعة (${fmt(reviews.length)})</h2>${reviews.length ? `<ul>${reviews.map(line).join('')}</ul>` : '<p class="muted">لا مراجعة مسجّلة.</p>'}${recitals.length ? `<h2>تسميع سور كاملة (${fmt(recitals.length)})</h2><ul>${recitals.map(line).join('')}</ul>` : ''}<h2>مواضع التعثر الآن (${fmt(hard.length)})</h2>${hard.length ? `<ul>${hard.map(h => `<li>سورة ${esc(surahs.find(s => s.id === h.surah).name)} · الآية ${fmt(h.ayah)}: <span class="quran">${words(h)}</span></li>`).join('')}</ul>` : '<p class="muted">لا كلمات معلَّمة.</p>'}<h2>الثبات</h2><p>${part(r.week, 'بعد أسبوع')} · ${part(r.month, 'بعد شهر')}</p><p class="muted">ينتظر حكمًا: ${fmt(waiting.length)} من تسجيلات الأسبوع. التقرير من سجلات التطبيق على هذا الجهاز؛ الحكم لمن سمع الطفل.</p></div><div class="actions"><button class="btn" id="printCert">طباعة / حفظ PDF</button><button class="btn outline" id="backCert">عودة</button></div>`;
  $('#printCert').onclick = () => printNow();
  $('#backCert').onclick = render;
}
function bindJourney() {
  $('#teacherReport')?.addEventListener('click', () => {
    try {
      teacherReport();
    } catch (e) {
      toast(e.message);
    }
  });
  $('#toggleLightDay')?.addEventListener('click', async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      if (typeof isChildView === 'function' && isChildView()) throw Error('اليوم الخفيف يختاره الكبار.');
      if (recordingDrafts.has(state.activeStudentId) || recordContext) throw Error('أنهِ محاولتك الحالية قبل تغيير مقدار التدريب.');
      const sid = state.activeStudentId,
        key = lightDayKey(),
        value = lightDayActive() ? '' : localDay();
      await stopAllMedia(true);
      if (state.activeStudentId !== sid) throw Error('تغيّر الطالب؛ أعد اختيار يومك.');
      let persisted = true;
      try {
        if (value) sessionStorage.setItem(key, value);
        else sessionStorage.removeItem(key);
      } catch {
        persisted = false;
      }
      if (value) lightDayMemory.set(key, value);
      else lightDayMemory.delete(key);
      completedChildContext = null;
      childSessions.clear();
      hiddenVerses = false;
      render();
      toast(value ? 'اخترت يومًا أخف. المراجعة المستحقة ما زالت في رحلتك.' : 'عدت إلى مقدارك المعتاد.');
      if (!persisted) toast('حُفظ الاختيار لهذه الجلسة فقط؛ قد يلزم اختياره بعد إعادة فتح الصفحة.');
    } catch (error) {
      toast(error.message);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
}

// The child chooses his surah and where to start (owner decision, 9 Nov 2026, option أ): free to move between surahs, each surah keeps its progress;
// an unfinished teacher task stays visible as a notice with a way back. Known or finished surahs are shown but cannot be picked.
function childSurahStatus(s, sid = state.activeStudentId) {
  if (priorStatusOf(s.name, sid)?.status === 'known') return { kind: 'known', text: 'تحفظها', resume: 1 };
  /* one pass over the record per child and record version, not one per surah (fresh review, build 18): the chooser and the garden ask for all 48 surahs */
  const ev = state.events,
    key = ev.length + ':' + (ev.at(-1)?.id || '');
  let c = childSurahStatus.index;
  if (!c || c.ev !== ev || c.key !== key || c.data !== mushaf)
    c = childSurahStatus.index = { ev, key, data: mushaf, bySid: new Map(), words: new Map() };
  let bySurah = c.bySid.get(sid);
  if (!bySurah) {
    c.bySid.set(sid, (bySurah = new Map()));
    for (const e of ev)
      if (
        e.type === 'submission' &&
        e.studentId === sid &&
        (e.payload.kind || 'memorization') === 'memorization' &&
        !e.payload.reviewOf &&
        !e.payload.purpose &&
        e.payload.study
      ) {
        const list = bySurah.get(e.payload.surah);
        list ? list.push(e) : bySurah.set(e.payload.surah, [e]);
      }
  }
  const subs = bySurah.get(s.name) || [];
  if (!subs.length) return { kind: 'new', text: 'لم تبدأها', resume: 1 };
  const hit = new Set();
  for (const e of subs) for (let w = e.payload.study.fromWord; w <= e.payload.study.toWord; w++) hit.add(w);
  if (!c.words.has(s.id))
    c.words.set(
      s.id,
      mushaf.words.filter(w => w[1] === s.id && !RQMushaf.isMarker(w))
    );
  const ws = c.words.get(s.id);
  if (ws.every(w => hit.has(w[0]))) {
    /* the mastery gate (10 Nov 2026): recorded to the end is not finished until the whole-surah recital is judged good */ const waits =
      !!currentTask()?.waiting?.includes(s.id);
    return waits ? { kind: 'waiting', text: 'تنتظر تسميعها كاملة', resume: 1 } : { kind: 'done', text: 'أتممتها ✓', resume: 1 };
  }
  let far = -1;
  ws.forEach((w, i) => {
    if (hit.has(w[0])) far = i;
  });
  const next = ws.slice(far + 1).find(w => !hit.has(w[0]));
  if (next) return { kind: 'partial', text: 'وصلت الآية ' + arabicDigits(next[2]), resume: next[2] };
  const gap = ws.find(w => !hit.has(w[0]));
  return {
    kind: 'partial',
    text: 'بقيت الآية ' + arabicDigits(gap[2]),
    resume: gap[2]
  }; /* he went on to the end from a later ayah: what is left before */
}
function childChooserMarkup() {
  if (!isChildView() || !mushaf) return '';
  const t = currentTask(),
    a = assignment(),
    cur = surahs.find(x => x.name === a.surah),
    rows = RQJourney.AUTO_ORDER.map(id => surahs.find(x => x.id === id))
      .filter(Boolean)
      .map(s => ({ s, st: childSurahStatus(s) })),
    pick = t?.chosen ? state.students.find(p => p.id === state.activeStudentId)?.chosenTask : null,
    teacher = t?.teacherPending?.payload;
  return `${teacher ? `<p class="note child-teacher-task">✎ تكليف معلمك ينتظرك: سورة ${esc(teacher.surah)} · ${esc(teacher.range || '')} <button class="btn outline" id="backToTeacher">أعود إليه</button></p>` : ''}<details class="card child-chooser"${pick ? ' open' : ''}><summary>✧ أختار السورة التي أحفظها</summary>${pick ? `<p>اخترتَ سورة ${esc(cur?.name || '')}، وتقدّمك في كل سورة محفوظ.</p>` : '<p>تستطيع أن تنتقل بين السور، وكل سورة تحفظ أين وصلت فيها.</p>'}<label class="field">السورة<select id="pickSurah">${rows.map(({ s, st }) => `<option value="${s.id}"${s.id === cur?.id ? ' selected' : ''}${st.kind === 'known' || st.kind === 'done' ? ' disabled' : ''} data-resume="${st.resume}">${esc(s.name)} — ${esc(st.text)}</option>`).join('')}</select></label><label class="field">أبدأ من الآية<select id="pickAyah"></select></label><div class="actions"><button class="btn" id="pickGo"${typeof gateOf === 'function' && gateOf() ? ' disabled' : ''}>أبدأ من هنا</button>${typeof gateOf === 'function' && gateOf() ? `<p class="note">تُفتح سورة جديدة بعد أن تسمّع سورة ${esc(gateOf().name)} كاملة ويحكم الكبار.</p>` : ''}${pick ? '<button class="btn outline" id="pickClear">أترك الاختيار لرفيق</button>' : ''}</div></details>`;
}
function bindChildChooser() {
  const sel = $('#pickSurah');
  if (sel) {
    const fill = () => {
      const s = surahs.find(x => x.id === +sel.value),
        o = sel.selectedOptions[0],
        pick = state.students.find(p => p.id === state.activeStudentId)?.chosenTask,
        start = pick && pick.surah === s.id && currentTask()?.chosen ? Math.max(+o.dataset.resume, pick.fromAyah) : +o.dataset.resume;
      $('#pickAyah').innerHTML = Array.from(
        { length: s.count },
        (_, i) =>
          `<option value="${i + 1}"${i + 1 === start ? ' selected' : ''}>${arabicDigits(i + 1)}${i + 1 === +o.dataset.resume && start > 1 ? ' — أكمل من هنا' : ''}</option>`
      ).join('');
    };
    sel.onchange = fill;
    fill();
  }
  const save = async chosenTask => {
    if (recordingDrafts.has(state.activeStudentId) || recordContext) throw Error('أنهِ محاولتك الحالية أولًا.');
    await updateSettings(st => ({ ...st, students: st.students.map(p => (p.id === st.activeStudentId ? { ...p, chosenTask } : p)) }));
    taskCache = null;
    render();
  };
  $('#pickGo')?.addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    try {
      const surah = +sel.value,
        fromAyah = +$('#pickAyah').value;
      if (sel.selectedOptions[0].disabled) throw Error('هذه السورة في مراجعتك.');
      await save({ surah, fromAyah, at: new Date().toISOString() });
      toast('بدأنا سورة ' + surahs.find(x => x.id === surah).name + '.');
    } catch (err) {
      toast(err.message);
      if (e.currentTarget?.isConnected) e.currentTarget.disabled = false;
    }
  });
  for (const id of ['#backToTeacher', '#pickClear'])
    $(id)?.addEventListener('click', async e => {
      e.currentTarget.disabled = true;
      try {
        await save(null);
      } catch (err) {
        toast(err.message);
      }
    });
}
