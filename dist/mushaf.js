'use strict';
let mushaf = null;
/* Build 25 (owner, 14 Nov 2026): the King Fahd Complex page fonts of the Madina mushaf (QCF V2) draw each word as printed on its page. qcfCodes maps a
   word id to its glyph code in its page's font (data/qcf2-codes.json); without it, or for a word without a code, the line keeps the general Uthmanic font. */
let qcfCodes = null;
function loadQcfCodes(data) {
  if (!data || data.format !== 'rafiq-qcf2-codes' || data.version !== 1 || !data.words || typeof data.words !== 'object') return null;
  const m = new Map();
  for (const [id, code] of Object.entries(data.words))
    if (/^[0-9]{1,6}$/.test(id) && typeof code === 'string' && code.length >= 1 && code.length <= 3) m.set(+id, code);
  /* Build 27 (N-B26-02): a code that exists in its page's font is not proof that it is this word's code. The whole map must match the digest of the
     released map, word by word; otherwise nothing is drawn with the page fonts and every line keeps its Arabic text. Canonical form: «id:hex,hex» for
     each word in id order, joined with «;» (ASCII only), hashed with SHA-256 here, synchronously, so no caller can use the map before it is checked. */
  const QCF_CODES_SHA256 = '4e66285e2fb906a8cfe6801333f5fbce12891f8829706686a0c2632a77ffec58',
    canonical = [...m.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([id, code]) => id + ':' + Array.from(code, ch => ch.codePointAt(0).toString(16)).join(','))
      .join(';'),
    sha256 = s => {
      const K = [],
        H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
      for (let n = 2, c = 0; c < 64; n++) {
        let prime = true;
        for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
        if (prime) K[c++] = ((Math.cbrt(n) % 1) * 2 ** 32) | 0;
      }
      const bytes = [];
      for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 255);
      const bits = bytes.length * 8;
      bytes.push(0x80);
      while (bytes.length % 64 !== 56) bytes.push(0);
      for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? Math.floor(bits / 2 ** (8 * i)) & 255 : (bits >>> (8 * i)) & 255);
      const r = (x, n) => (x >>> n) | (x << (32 - n)),
        w = new Array(64);
      for (let o = 0; o < bytes.length; o += 64) {
        for (let i = 0; i < 16; i++)
          w[i] = (bytes[o + 4 * i] << 24) | (bytes[o + 4 * i + 1] << 16) | (bytes[o + 4 * i + 2] << 8) | bytes[o + 4 * i + 3];
        for (let i = 16; i < 64; i++) {
          const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3),
            s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let [a, b, c, d, e, f, g, h] = H;
        for (let i = 0; i < 64; i++) {
          const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0,
            t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
          h = g;
          g = f;
          f = e;
          e = (d + t1) | 0;
          d = c;
          c = b;
          b = a;
          a = (t1 + t2) | 0;
        }
        [a, b, c, d, e, f, g, h].forEach((v, i) => (H[i] = (H[i] + v) | 0));
      }
      return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
    };
  return m.size && sha256(canonical) === QCF_CODES_SHA256 ? m : null;
}
const quotaLabels = {
  ayah: 'آية واحدة أو وحدة واحدة',
  1: 'سطر واحد',
  2: 'سطران',
  3: '٣ سطور',
  4: '٤ أسطر',
  5: '٥ أسطر',
  6: '٦ سطور',
  7: '٧ أسطر',
  8: '٨ أسطر',
  10: '١٠ سطور',
  15: 'صفحة (١٥ سطرًا)',
  page: 'صفحة',
  pages2: 'صفحتان'
};
function baseStudyKey() {
  const a = assignment();
  return JSON.stringify([
    typeof taskId === 'function' ? taskId() : lastAssignment()?.id || '',
    a.surah,
    a.fromAyah || 1,
    a.toAyah || surahs.find(s => s.name === a.surah).count,
    a.kind || 'memorization'
  ]);
}
const arabicDigits = n => String(n).replace(/[0-9]/g, c => '٠١٢٣٤٥٦٧٨٩'[+c]);
function lastStudyOf(studentId, assignmentId, surah) {
  const e = state.events
    .filter(
      e =>
        e.type === 'submission' &&
        e.studentId === studentId &&
        e.payload.kind === 'memorization' &&
        !e.payload.reviewOf &&
        (e.payload.assignmentId || '') === assignmentId &&
        e.payload.surah === surah &&
        e.payload.study
    )
    .at(-1);
  return e ? e.payload.study : null;
}
/* Owner decision (10 Nov 2026): the daily portion follows the judged recitals of the last two weeks (RQJourney.adaptiveMinimum), unless the adults pinned it. */
function quotaEvidence(sid = state.activeStudentId) {
  const out = { again: 0, effort: 0, easy: 0 };
  if (typeof RQRevision === 'undefined') return out;
  const since = Date.now() - RQJourney.ADAPT_DAYS * 864e5,
    subs = new Map(
      state.events
        .filter(e => e.type === 'submission' && e.studentId === sid && (e.payload.kind || 'memorization') !== 'reading')
        .map(e => [e.id, e])
    );
  for (const id of subs.keys()) {
    const r = RQ.latestReview(state, id);
    if (!r || Date.parse(r.createdAt) < since) continue;
    const o = RQRevision.outcome(r);
    if (o && o in out) out[o]++;
  }
  return out;
}
function quotaOpts(p = student()) {
  return { evidence: quotaEvidence(p.id), fixed: p.quotaFixed === true };
}
function plannedChildContext() {
  const a = { ...assignment() },
    c = {
      studentId: state.activeStudentId,
      studentName: student().name,
      assignment: a,
      assignmentId: typeof taskId === 'function' ? taskId() : lastAssignment()?.id || '',
      kind: a.kind || 'memorization'
    };
  if (!mushaf) return c;
  const sid = surahs.find(s => s.name === a.surah).id,
    from = a.fromAyah || 1,
    to = a.toAyah || surahs.find(s => s.id === sid).count,
    p = student(),
    quota =
      typeof currentTask === 'function' && currentTask()?.companion
        ? '15'
        : RQJourney.effectiveQuota(
            p.dailyQuota,
            RQ.ageOf(p),
            lightDayActive(),
            quotaOpts(p)
          ) /* build 30: the teacher's passage is taken whole */,
    known =
      (a.kind || 'memorization') === 'memorization' &&
      typeof priorStatusOf === 'function' &&
      priorStatusOf(a.surah, c.studentId)?.status === 'known' /* «أحفظها من قبل» judged known: the new lesson skips the surah */,
    cursor = known
      ? -1
      : RQMushaf.dailyCursor(
          mushaf,
          state.events,
          c.studentId,
          localDay(),
          c.assignmentId,
          a.surah,
          from,
          to,
          p.studyStart?.key === baseStudyKey() ? p.studyStart.word : 0
        ),
    complete = cursor === -1 || !!(typeof currentTask === 'function' && currentTask()?.allDone) /* the whole path is done (N-A19-02) */,
    recorded =
      known || (a.kind || 'memorization') !== 'memorization'
        ? null
        : RQMushaf.todayStudy(
            state.events,
            c.studentId,
            localDay(),
            c.assignmentId,
            a.surah,
            p.studyStart?.key === baseStudyKey() ? p.studyStart.word : 0
          ) /* today's recorded portion stays today's (review of build 5, م1/م4) */,
    study = recorded
      ? recorded
      : complete
        ? lastStudyOf(c.studentId, c.assignmentId, a.surah) || RQMushaf.plan(mushaf, sid, from, to, quota, 0)
        : RQMushaf.plan(mushaf, sid, from, to, quota, cursor),
    d = RQMushaf.details(mushaf, study);
  a.study = study;
  a.complete = complete;
  if (recorded) a.doneToday = true;
  if (known) a.known = true;
  a.fromAyah = d.fromAyah;
  a.toAyah = d.toAyah;
  a.range = d.fromAyah === d.toAyah ? `الآية ${arabicDigits(d.fromAyah)}` : `الآيات ${arabicDigits(d.fromAyah)}–${arabicDigits(d.toAyah)}`;
  a.lineRange = `ص ${d.start.page} س ${d.start.line}–${d.end.page === d.start.page ? '' : d.end.page + ':'}${d.end.line}`;
  if (from !== d.fromAyah || to !== d.toAyah) delete a.referenceAudio;
  return c;
}
function studyDescription(study) {
  if (!mushaf || !study) return '';
  const d = RQMushaf.details(mushaf, study);
  return `${typeof countAr === 'function' ? countAr(d.lineCount, 'line') : fmt(d.lineCount) + ' سطور'} من التكليف · ${quotaLabels[study.quota]} مستهدف${d.endsMidVerse || d.startsMidVerse ? ' · الاستماع للآيات كاملة، والسياق بلون أهدأ' : ''}`;
}
function quotaMarkup() {
  const p = student(),
    opts = quotaOpts(p),
    adapt = RQJourney.adaptiveMinimum(RQ.ageOf(p), opts.evidence),
    min = adapt.quota;
  if (typeof currentTask === 'function' && currentTask()?.companion)
    return '<p class="note quota-fixed">مقطع اليوم حددته المعلمة.</p>'; /* build 30 */
  if (lightDayActive())
    return `<p class="note">☀ يوم خفيف اختاره الكبار: ${quotaLabels[RQJourney.effectiveQuota(p.dailyQuota, RQ.ageOf(p), true, opts)]} من الجديد. المقدار المعتاد محفوظ.</p>`;
  if (!mushaf) return '<p class="note">تعذر تحميل تخطيط السطور؛ أعد فتح التطبيق.</p>';
  const draft = recordingDrafts.has(state.activeStudentId) || !newToday().remaining,
    q = RQJourney.effectiveQuota(p.dailyQuota, RQ.ageOf(p), false, opts);
  if (opts.fixed) return `<p class="note quota-fixed">درسي اليوم: ${quotaLabels[q]}. اختاره لك الكبار.</p>`;
  return `<details class="quota-picker"><summary>درسي اليوم: ${quotaLabels[q]}</summary><p>${adapt.shift < 0 ? `مقطعي الآن ${quotaLabels[min]} حتى يثبت حفظي في المراجعة، ثم يكبر.` : `أقل حفظ لي في اليوم ${quotaLabels[min]}. أستطيع أن أختار أكثر،`} وبعد مراجعة اليوم أستطيع أن أكمل مقطعًا آخر.</p><div class="quota-options">${RQJourney.quotaOptions(
    RQ.ageOf(p),
    opts
  )
    .map(
      v =>
        `<button type="button" class="btn outline" data-quota="${v}" aria-pressed="${v === q}" ${draft ? 'disabled' : ''}>${quotaLabels[v]}</button>`
    )
    .join(
      ''
    )}</div><p class="muted">${draft ? 'اعتمد محاولتك المحفوظة، أو راجع ما عليك اليوم، لتغيير مقدار المقطع التالي.' : 'يمكنك تغيير المقدار دون تغيير تسجيلاتك السابقة. وقد ينتهي التكليف قبل المقدار المختار.'}</p></details>`;
}
/* build 28: «مطابقة المصحف» draws one whole page (opts.page): every line, title and basmala, whatever the range */
function mushafRangeMarkup(surah, from, to, study = null, opts = {}) {
  if (!mushaf) return null;
  const ix = RQMushaf.index(mushaf),
    all = RQMushaf.bounds(mushaf, surah, from, to);
  if (!all.length) return '<p class="empty">المقطع غير متاح.</p>';
  if (study) RQMushaf.validateStudy(mushaf, study, surah, from, to);
  const first = all[0][0],
    last = all.at(-1)[0],
    whole = !!opts.page,
    pages = whole
      ? [opts.page]
      : [...new Set(mushaf.lines.filter(l => l.type === 'ayah' && l.last >= first && l.first <= last).map(l => l.page))];
  return `<div class="fixed-mushaf" data-fixed-mushaf><div class="mushaf-tools"><p class="line-zoom-hint">كل سطر هنا سطر من المصحف كما في صفحته. اضغط على سطر لتكبيره.</p>${mushafSizeButton()}</div>${pages
    .map(
      page =>
        `<section class="mushaf-sheet" aria-label="صفحة ${page}"><div class="sheet-heading">مصحف المدينة · صفحة ${fmt(page)}</div>${mushaf.lines
          .filter(l => l.page === page)
          .map(l => {
            if (l.type === 'surah_name') {
              if (!whole && (l.surah !== surah || from !== 1)) return '';
              const s = surahs.find(s => s.id === l.surah);
              return s ? `<div class="fixed-surah">سورة ${esc(s.name)}</div>` : '';
            }
            if (l.type === 'basmallah') {
              const prior = mushaf.lines.filter(x => x.page === page && x.line < l.line && x.type === 'surah_name').at(-1);
              if (!whole && (prior?.surah !== surah || from !== 1)) return '';
              return `<div class="fixed-basmala" aria-label="البسملة">${esc(mushaf.metadata?.basmala?.text || 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ')}</div>`;
            }
            const ws = [];
            for (let n = l.first; n <= l.last; n++) {
              const w = ix.words.get(n);
              if (w) ws.push(w);
            }
            if (!whole && !ws.some(w => w[1] === surah && w[2] >= from && w[2] <= to)) return '';
            const qcf = !!qcfCodes && page >= 562 && page <= 604 && ws.every(w => qcfCodes.has(w[0]));
            return `<div class="fixed-line-row"><span class="fixed-line-number">${fmt(l.line)}</span><div class="fixed-line ${l.centered ? 'centered' : ''}${qcf ? ` qcf qcf${page}` : ''}" data-line="${page}:${l.line}" tabindex="0" role="button" aria-label="${esc(`تكبير السطر ${l.line} من الصفحة ${page}: ${ws.map(w => w[4]).join(' ')}`)}">${ws
              .map(w => {
                const selected = study ? w[0] >= study.fromWord && w[0] <= study.toWord : w[1] === surah && w[2] >= from && w[2] <= to,
                  end = /^[٠-٩]+$/.test(w[4]);
                return `<span class="fixed-word ${selected ? 'chosen' : 'context-word'} ${end ? 'fixed-end' : ''}" data-word="${w[0]}" data-ayah="${w[2]}">${esc(qcf ? qcfCodes.get(w[0]) : w[4])}</span>`;
              })
              .join(' ')}</div></div>`;
          })
          .join('')}</section>`
    )
    .join('')}</div>`;
}
/* Build 24 (owner, 14 Nov 2026, option b): the lines are shown as on the page of the Madina mushaf. Each line of the page stays one row, and the whole sheet
   takes one size, the largest at which its widest line fits, however small that is on a narrow phone; the words carry no boxes. Tapping a line still
   enlarges it. A child who needs larger type taps «كبّر الخط»: the lines then wrap at a readable size (FIT_MIN or the size the adults chose), as before
   this build; the choice is kept per child on this device. A size the adults raised above the default in the reader is their choice and wraps. */
const FIT_MIN = 17;
function mushafLarge() {
  try {
    return localStorage.getItem('rafiq-mushaf-large:' + (state?.activeStudentId || '')) === '1';
  } catch {
    return false;
  }
}
function setMushafLarge(on) {
  try {
    localStorage.setItem('rafiq-mushaf-large:' + (state?.activeStudentId || ''), on ? '1' : '0');
  } catch {}
}
function mushafSizeButton() {
  const large = mushafLarge();
  return `<button type="button" class="btn outline mushaf-size" data-mushaf-size aria-pressed="${large}">${large ? '📖 كما في المصحف' : '🔍 كبّر الخط'}</button>`;
}
function fitMushafLines() {
  if (!document.querySelector('[data-fixed-mushaf]')) return;
  const pages = [...new Set([...document.querySelectorAll('.fixed-line.qcf')].map(l => l.dataset.line.split(':')[0]))];
  /* Build 27 (N-B26-01): a page line is drawn with glyph codes that mean nothing without that page's font (font-display:block keeps them invisible
     while it loads). If the font fails or is missing, the line gets back each word's Arabic text and the general Uthmanic font, so the child never
     reads a code in place of a word; the enlarged line copies the line as it then is. */
  const words = mushaf && Array.isArray(mushaf.words) ? new Map(mushaf.words.map(w => [w[0], w[4]])) : new Map(),
    pageLines = p => [...document.querySelectorAll('.fixed-line.qcf')].filter(l => l.dataset.line.split(':')[0] === String(p)),
    plain = p => {
      for (const line of pageLines(p)) {
        line.querySelectorAll('[data-word]').forEach(w => {
          if (words.has(+w.dataset.word)) w.textContent = words.get(+w.dataset.word);
        });
        line.classList?.remove('qcf', 'qcf' + p, 'qcf-ready');
      }
    },
    pageFont = p =>
      document.fonts
        .load(`32px QCF2P${p}`)
        .then(faces => {
          if (!faces || !faces.length) throw Error('page font missing');
          pageLines(p).forEach(l => l.classList?.add('qcf-ready'));
        })
        .catch(() => {
          plain(p);
          throw Error('page font');
        });
  Promise.allSettled(pages.map(pageFont)).then(r => {
    if (r.some(x => x.status === 'rejected'))
      toast('تعذر تحميل خط صفحة المصحف؛ عرضنا الكلمات بالخط العثماني العام. أعد فتح التطبيق لاستعادة خط الصفحة.');
  });
  Promise.all([document.fonts.load('32px HafsOfficial'), ...pages.map(p => document.fonts.load(`32px QCF2P${p}`).catch(() => null))])
    .then(() => {
      const chosen = Math.max(28, state.readerSize || 32),
        large = mushafLarge(),
        lines = [...document.querySelectorAll('.fixed-line')];
      document.querySelectorAll('[data-fixed-mushaf]').forEach(m => m.classList.toggle('faithful', !large && chosen <= 32));
      document.querySelectorAll('[data-mushaf-size]').forEach(b => {
        b.outerHTML = mushafSizeButton();
      });
      lines.forEach(line => {
        line.style.fontSize = chosen + 'px';
        line.style.removeProperty('white-space');
      });
      if (chosen > 32) return;
      if (large) {
        /* the child asked for larger type: the lines wrap at a readable size */
        lines.forEach(l => (l.style.fontSize = Math.max(FIT_MIN + 7, Math.min(chosen, 28)) + 'px'));
        return;
      }
      const sheets = new Map();
      for (const line of lines) {
        const sheet = line.closest('.mushaf-sheet') || document.body;
        if (!sheets.has(sheet)) sheets.set(sheet, []);
        sheets.get(sheet).push(line);
      }
      for (const group of sheets.values()) {
        group.forEach(l => l.style.setProperty('white-space', 'nowrap', 'important'));
        let size = chosen;
        for (const l of group) {
          const room = l.clientWidth,
            need = l.scrollWidth;
          if (room > 0 && need > room) size = Math.min(size, Math.floor(((chosen * room) / need) * 0.98 * 10) / 10);
        }
        group.forEach(l => (l.style.fontSize = size + 'px'));
        for (let guard = 0; guard < 40 && size > 8 && group.some(l => l.scrollWidth > l.clientWidth + 1); guard++) {
          size = Math.round((size - 0.5) * 10) / 10;
          group.forEach(l => (l.style.fontSize = size + 'px'));
        }
      }
    })
    .catch(() => toast('تعذر تحميل خط المصحف. أعد فتح التطبيق قبل متابعة القراءة.'));
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function')
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-mushaf-size]');
    if (!b) return;
    setMushafLarge(!mushafLarge());
    fitMushafLines();
  });
function validateStudyPayload(payload) {
  if (payload.study) {
    if (!mushaf) throw Error('يلزم تحميل بيانات المصحف للتحقق من حزمة السطور.');
    const surah = surahs.find(s => s.name === payload.surah);
    RQMushaf.validateStudy(mushaf, payload.study, surah?.id, payload.fromAyah, payload.toAyah);
  }
}
function newToday(sid = state.activeStudentId) {
  const r = typeof reviewToday === 'function' ? reviewToday() : { remaining: 0, stalled: false };
  /* a planner that could offer nothing is not a finished review (N-A18-02) */ return {
    ...RQJourney.continueLoad(state.events, sid, localDay(), r.remaining + (r.stalled ? 1 : 0)),
    stalled: !!r.stalled
  };
}
function nextStudyMarkup() {
  if (!mushaf || childContext().assignment.reviewOf || childContext().assignment.purpose) return '';
  const load = newToday();
  if (!load.remaining)
    return load.stalled
      ? '<p class="note">أحسنت! أنجزت حفظ اليوم. في مراجعتك مقطع يحتاج مساعدة الكبار قبل أن تكمل جديدًا.</p>'
      : '<p class="note">أحسنت! أنجزت حفظ اليوم. راجع ما عليك اليوم أولًا، ثم تستطيع أن تكمل مقطعًا جديدًا إن شئت. <a href="#follow">مراجعتي اليوم ←</a></p>';
  if (lightDayActive()) return '<p class="note">خطوة جميلة. يمكنك الاكتفاء بهذا المقطع اليوم والعودة إلى المراجعة المستحقة في رحلتك.</p>';
  const s = events('submission').at(-1);
  if (!s?.payload.study) return '';
  const a = assignment(),
    sid = surahs.find(s => s.name === a.surah).id;
  if (s.payload.assignmentId !== (typeof taskId === 'function' ? taskId() : lastAssignment()?.id || '') || s.payload.surah !== a.surah)
    return typeof gateOf === 'function' && gateOf()
      ? gateMarkup()
      : typeof currentTask === 'function' && currentTask()?.auto
        ? `<button class="btn child-next" id="startNextSurah">✦ أبدأ سورة ${esc(a.surah)} ←</button>`
        : '';
  /* the app moved on to the next surah (owner decision, 2 Nov 2026) */ const n = RQMushaf.nextStart(
    mushaf,
    s.payload.study,
    sid,
    a.fromAyah || 1,
    a.toAyah || surahs.find(s => s.id === sid).count
  );
  return n
    ? `<button class="btn child-next" id="nextStudy">${load.used ? '✦ أكمل مقطعًا آخر ←' : 'أجهّز المقطع التالي ←'}</button>`
    : '<p class="note">وصلت إلى نهاية التكليف. يمكنك مراجعته أو طلب تكليف جديد.</p>';
}
function bindMushaf() {
  document.querySelectorAll('[data-quota]').forEach(
    b =>
      (b.onclick = async () => {
        if (
          recordingDrafts.has(state.activeStudentId) ||
          !newToday().remaining ||
          !RQJourney.quotaOptions(RQ.ageOf(student()), quotaOpts()).includes(b.dataset.quota)
        )
          return;
        await stopAllMedia(true);
        const q = b.dataset.quota;
        await updateSettings(s => ({ ...s, students: s.students.map(p => (p.id === s.activeStudentId ? { ...p, dailyQuota: q } : p)) }));
        completedChildContext = null;
        childSessions.clear();
        hiddenVerses = false;
        render();
        toast('حُفظ مقدارك. اختر ما يناسب قدرتك اليوم.');
      })
  );
  $('#startNextSurah')?.addEventListener('click', async () => {
    if (!newToday().remaining) return toast('راجع ما عليك اليوم أولًا، ثم أكمل الحفظ الجديد.');
    await stopAllMedia(true);
    completedChildContext = null;
    childSessions.clear();
    hiddenVerses = false;
    if (location.hash === '#lesson') render();
    else location.hash = 'lesson';
  });
  $('#nextStudy')?.addEventListener('click', async () => {
    if (!newToday().remaining) return toast('راجع ما عليك اليوم أولًا، ثم أكمل الحفظ الجديد.');
    const sub = events('submission').at(-1),
      a = assignment(),
      sid = surahs.find(s => s.name === a.surah).id;
    if (!sub?.payload.study || recordingDrafts.has(state.activeStudentId)) return;
    const word = RQMushaf.nextStart(mushaf, sub.payload.study, sid, a.fromAyah || 1, a.toAyah || surahs.find(s => s.id === sid).count);
    if (!word) return;
    const key = baseStudyKey();
    await stopAllMedia(true);
    await updateSettings(s => ({
      ...s,
      students: s.students.map(p => (p.id === s.activeStudentId ? { ...p, studyStart: { key, word } } : p))
    }));
    completedChildContext = null;
    childSessions.clear();
    if (location.hash === '#lesson') render();
    else location.hash = 'lesson';
  });
  document.querySelectorAll('.fixed-line').forEach(line => {
    const open = () => {
      void stopAllMedia(true);
      const dialog = $('#lineDialog');
      dialog.innerHTML = `<h2>السطر ${esc(line.dataset.line.split(':')[1])} · صفحة ${esc(line.dataset.line.split(':')[0])}</h2><p class="muted">هذا سطر واحد مكبّر؛ مقدار حفظك ثابت.</p><div class="enlarged-line ${line.classList.contains('qcf') ? `qcf qcf${esc(line.dataset.line.split(':')[0])}` : ''}">${line.innerHTML}</div><button class="btn" id="closeLineZoom">أعود إلى المقطع</button>`;
      dialog.showModal();
      $('#closeLineZoom').onclick = () => dialog.close();
    };
    line.onclick = open;
    line.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    };
  });
  fitMushafLines();
}
window.addEventListener('resize', fitMushafLines);
