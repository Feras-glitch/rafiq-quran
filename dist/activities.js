'use strict';
let activityContext = null,
  activityGame = null,
  activityKey = '',
  activityMode = 'curtain' /* build 8: «رتّب الآيات» is gone (recognition of a text in view, not recall); the default is the curtain */,
  activityPicked = false;
function activityTarget() {
  if (activityContext?.studentId === state.activeStudentId) return activityContext;
  activityContext = JSON.parse(JSON.stringify(childContext()));
  return activityContext;
}
function openActivity() {
  activityContext = JSON.parse(JSON.stringify(childContext()));
  activityGame = null;
  activityKey = '';
  location.hash = 'activities';
}
function activityVerse(v, number = false) {
  return v.words
    .filter(w => number || !/^[٠-٩]+$/.test(w[4]))
    .map(w => esc(w[4]))
    .join(' ');
}
function activityModes() {
  return `<details class="activity-picker"><summary>أختار نشاطًا آخر</summary><div class="actions activity-modes" aria-label="اختر نشاطك">${[
    ['next', 'ما الآية التالية؟'],
    ['continue', 'أكمل من هنا'],
    ['curtain', 'ستارة الكلمات'],
    ['peer', 'سمّع لأخيك'],
    ['hard', 'مواضعي الصعبة'],
    ['bridge', 'جسر الآيات'],
    ['starts', 'بدايات متنوعة'],
    ['echo', 'اسمع وتذكّر'],
    ['similar', 'أين تختلف؟'],
    ['repeat', 'ماذا بعدها؟']
  ]
    .map(
      ([key, title]) => `<button class="btn outline" data-activity-mode="${key}" aria-pressed="${activityMode === key}">${title}</button>`
    )
    .join('')}</div></details>${
    /* build 26: «يسمعني أحد الكبار» lives behind the child's «استراحة» door now */
    typeof isChildView === 'function' && isChildView()
      ? '<a class="btn child-primary witness-door" href="#witness">♡ يسمعني أحد الكبار</a>'
      : ''
  }`;
}

/* Build 8 (owner decision after the panel of 10 Nov 2026): «قل ثم اكشف». The three activities that showed the answer among choices («ما الآية
   التالية؟», «أين تختلف؟», «ماذا بعدها؟») now ask the child to say the answer aloud first; then the text is shown and he says whether he had it. What he
   missed comes back once at the end of the round. No score, and nothing here moves his plan or his judgement: it is practice in recalling. */
let sayGame = null;
function similarAllowed() {
  return surahs.filter(s => ['done', 'waiting', 'known'].includes(childSurahStatus(s).kind)).map(s => s.id);
}
const SAY_TITLES = {
  next: ['ما الآية التالية؟', 'اقرأ الآية، ثم قل التي بعدها من حفظك.'],
  continue: ['أكمل من هنا', 'آية من أي موضع مما حفظت. اقرأها، ثم أكمل بعدها من حفظك، بصوتك.'],
  similar: ['أين تختلف؟', 'آيتان تبدآن بالكلمات نفسها ثم تفترقان. قل تكملة هذه من حفظك.'],
  repeat: ['ماذا بعدها؟', 'آية تتكرر في السورة نفسها، وبعد كل مرة آية مختلفة. قل ما بعدها هنا.'],
  hard: ['مواضعي الصعبة', 'كلمات علّمها لك من سمعك. قل الآية كاملة من حفظك، ثم انظر إلى الكلمة.']
};
function sayItems(mode) {
  const name = id => surahs.find(s => s.id === id).name,
    text = words => words.map(esc).join(' '),
    items = [];
  if (!mushaf) return items;
  if (mode === 'next') {
    const c = activityTarget(),
      s = surahs.find(x => x.name === c.assignment.surah),
      g = s ? RQActivity.nextRound(mushaf, s.id, c.assignment) : null;
    for (const q of g?.questions || [])
      items.push({
        prompt: `<p class="muted">سورة ${esc(s.name)} · الآية ${fmt(q.prompt)}</p><p class="quran similar-text">${activityVerse(g.verses.find(v => v.ayah === q.prompt))}</p>`,
        answer: `<p class="quran similar-text similar-diff">${activityVerse(
          g.verses.find(v => v.ayah === q.answer),
          true
        )}</p>`
      });
  } else if (mode === 'continue') {
    /* What he recorded as memorization — lessons, reviews, whole recitals — is what he may be asked from. Review of build 13 (N-A68-B13-01): a surah
       recited by «أحفظها من قبل» is his only once the adults said so; while it waits for them, or they said «نعيدها», neither that recital nor the
       reviews that follow from it supply anything. A lesson of the same surah recorded on its own stays. */
    const held = [],
      prior = typeof RQRevision !== 'undefined' ? RQRevision.priorRecitals(state, state.activeStudentId) : null,
      byId = new Map(state.events.map(e => [e.id, e])),
      /* to the root of the chain, however long (review of build 14, N-A68-R14-01); a record seen twice ends a loop */
      fromPrior = e => {
        const seen = new Set();
        for (let x = e; x && !seen.has(x.id); x = x.payload?.reviewOf ? byId.get(x.payload.reviewOf.submissionId) : null) {
          if (x.payload?.origin === 'prior') return true;
          seen.add(x.id);
        }
        return false;
      };
    for (const e of state.events) {
      if (e.type !== 'submission' || e.studentId !== state.activeStudentId || e.payload.kind === 'reading') continue;
      if (fromPrior(e) && prior?.get(e.payload.surah)?.status !== 'known') continue;
      const s = surahs.find(x => x.name === e.payload.surah);
      if (s && Number.isInteger(e.payload.fromAyah) && Number.isInteger(e.payload.toAyah))
        held.push({ surah: s.id, from: e.payload.fromAyah, to: e.payload.toAyah });
    }
    for (const q of RQActivity.continueRound(mushaf, held, Math.floor(Math.random() * 2147483646) + 1))
      items.push({
        prompt: `<p class="quran similar-text">${text(q.words)} <small>…</small></p>`,
        answer: `<p class="muted">سورة ${esc(name(q.surah))}، بعد الآية ${fmt(q.ayah)}:</p>${q.next.map(v => `<p class="quran similar-text similar-diff"><small>(${fmt(v.ayah)})</small> ${text(v.words)}</p>`).join('')}`
      });
  } else if (mode === 'similar') {
    const allowed = similarAllowed(),
      first = RQActivity.similarRound(mushaf, allowed, 0);
    for (let i = 0; first && i < first.total; i++) {
      const g = RQActivity.similarRound(mushaf, allowed, i),
        asked = g[g.ask],
        other = g[g.ask === 'a' ? 'b' : 'a'],
        full = x =>
          `<article class="similar-ayah"><h3>سورة ${esc(name(x.surah))} · الآية ${fmt(x.ayah)}</h3><p class="quran similar-text"><span class="similar-same">${text(x.words.slice(0, g.prefix))}</span> <strong class="similar-diff">${text(x.words.slice(g.prefix))}</strong></p></article>`;
      items.push({
        prompt: `<h2>في سورة ${esc(name(asked.surah))}، الآية ${fmt(asked.ayah)}</h2><p class="quran similar-text">${text(asked.words.slice(0, g.prefix))} …</p>`,
        answer: `<p class="muted">هكذا هي هنا، وهكذا شبيهتها:</p>${full(asked)}${full(other)}`
      });
    }
  } else if (mode === 'repeat') {
    const allowed = similarAllowed(),
      first = RQActivity.repeatRound(mushaf, allowed, 0);
    for (let i = 0; first && i < first.total; i++) {
      const g = RQActivity.repeatRound(mushaf, allowed, i),
        right = g.choices.find(c => c.key === 'right'),
        line = (ayah, words, cls = '') => `<p class="quran similar-text ${cls}"><small>(${fmt(ayah)})</small> ${text(words)}</p>`;
      items.push({
        prompt: `<p class="muted">سورة ${esc(name(g.surah))} · تتكرر ${g.times === 2 ? 'مرتين' : fmt(g.times) + (g.times <= 10 ? ' مرات' : ' مرة')}</p>${line(g.before.ayah, g.before.words, 'similar-same')}${line(g.ayah, g.repeated)}`,
        answer: line(right.ayah, right.words, 'similar-diff')
      });
    }
  } else if (mode === 'hard') {
    for (const h of typeof hardSpots === 'function' ? hardSpots() : []) {
      const words = mushaf.words.filter(w => w[1] === h.surah && w[2] === h.ayah && !/^[٠-٩]+$/.test(w[4]));
      items.push({
        prompt: `<p class="muted">سورة ${esc(name(h.surah))} · الآية ${fmt(h.ayah)}</p><p class="quran similar-text">${words.map(w => (h.words.includes(w[0]) ? '<span class="recall-mask" aria-hidden="true">•••</span>' : esc(w[4]))).join(' ')}</p>`,
        answer: `<p class="quran similar-text">${words.map(w => (h.words.includes(w[0]) ? `<strong class="similar-diff">${esc(w[4])}</strong>` : `<span class="similar-same">${esc(w[4])}</span>`)).join(' ')}</p>`
      });
    }
  }
  return items;
}
function sayPage(mode) {
  const key = mode + ':' + state.activeStudentId + ':' + (mode === 'next' ? activityTarget().assignment.range : '');
  /* an empty round is not kept: what was missing a minute ago (a judgement, a recording) may be there now */
  if (!sayGame || sayGame.key !== key || !sayGame.items.length) {
    const items = sayItems(mode).slice(0, 12);
    sayGame = { key, mode, queue: items.map((_, i) => i), items, at: 0, phase: 'ask', again: new Set(), missed: 0 };
  }
  const g = sayGame,
    [title, intro] = SAY_TITLES[mode],
    head = `<section class="child-welcome activity-intro"><span class="quiet-symbol" aria-hidden="true">✧</span><h1>${title}</h1><p>${intro}</p>${activityModes()}</section>`;
  if (!g.items.length)
    return (
      head +
      `<div class="empty">${mode === 'hard' ? 'لا كلمات معلَّمة الآن. حين يعلّم لك من يسمعك كلمة تعثرت فيها، تتدرّب عليها هنا.' : mode === 'next' ? 'هذا المقطع أقصر من أن يُسأل عنه؛ جرّب «ستارة الكلمات».' : mode === 'continue' ? 'حين تسجّل ما حفظت، تُسأل هنا من أي موضع منه. والسورة التي سمّعتها «من قبل» تدخل هنا بعد أن يقول من يسمعك إنك سمّعتها من حفظك.' : 'تظهر هنا مواضع السور التي أتممتَ تسجيلها. أكمل سورًا أكثر ثم عُد.'}</div><a class="btn outline" href="#home">أعود إلى رحلتي</a>`
    );
  if (g.at >= g.queue.length)
    return (
      head +
      `<section class="card similar" id="sayGame"><div class="quiet-success">✧ أكملت الجولة</div><p>${g.missed ? `عدتَ إلى ${countAr(g.missed, 'place')} حتى ثبتت. هكذا يكون الحفظ.` : 'قلتها كلها من حفظك.'}</p><div class="actions"><button type="button" class="btn outline" id="sayRestart">جولة أخرى</button><a class="btn child-next" href="#home">أعود إلى رحلتي</a></div></section>`
    );
  const item = g.items[g.queue[g.at]];
  return (
    head +
    `<section class="card similar" id="sayGame" data-say-mode="${mode}"><p class="muted">${fmt(g.at + 1)} من ${fmt(g.queue.length)}</p>${item.prompt}${
      g.phase === 'ask'
        ? `<p class="child-instruction">قلها بصوتك، ثم اكشف.</p><button type="button" class="btn child-primary" id="sayReveal">قلتها، أرني ←</button>`
        : `<div class="say-answer">${item.answer}</div><p class="child-instruction">هل قلتها هكذا؟</p><div class="actions"><button type="button" class="btn child-primary" data-say="right">✓ نعم، كما هي</button><button type="button" class="btn outline" data-say="wrong">↻ لا، أعيدها</button></div>`
    }</section>`
  );
}
function bindSay() {
  $('#sayReveal')?.addEventListener('click', () => {
    sayGame.phase = 'reveal';
    render();
  });
  document.querySelectorAll('[data-say]').forEach(
    b =>
      (b.onclick = () => {
        const g = sayGame,
          i = g.queue[g.at];
        if (b.dataset.say === 'wrong' && !g.again.has(i)) {
          g.again.add(i);
          g.missed++;
          g.queue.push(i); /* what he missed comes back once, at the end of the round */
        }
        g.at++;
        g.phase = 'ask';
        render();
      })
  );
  $('#sayRestart')?.addEventListener('click', () => {
    sayGame = null;
    render();
  });
}
const ACTIVITY_ROUNDS = { curtain: 'recallRound', bridge: 'bridgeRound', starts: 'startRound', echo: 'startRound' };
function activitiesPage() {
  /* Build 8: «رتّب الآيات» and «أنا المعلم الصغير» are gone, with their pages; the three choice activities are «قل ثم اكشف». */
  if (['next', 'continue', 'similar', 'repeat', 'hard'].includes(activityMode)) return sayPage(activityMode);
  if (activityMode === 'peer') return typeof peerPage === 'function' ? peerPage() : '';
  if (!ACTIVITY_ROUNDS[activityMode]) activityMode = 'curtain';
  const c = activityTarget(),
    a = c.assignment,
    s = surahs.find(s => s.name === a.surah),
    key = JSON.stringify([c.studentId, c.assignmentId, a, activityMode]);
  if (key !== activityKey) {
    activityGame = s && mushaf ? RQActivity[ACTIVITY_ROUNDS[activityMode]](mushaf, s.id, a) : null;
    activityKey = key;
  }
  return activityMode === 'curtain' ? recallActivityPage(c) : enrichmentPage(c);
}
function bindActivities() {
  bindSay();
  if (typeof bindPeer === 'function') bindPeer();
  bindEnrichment();
  bindRecallActivities();
  document.querySelectorAll('[data-activity-mode]').forEach(
    b =>
      (b.onclick = () => {
        activityPicked = true;
        activityMode = b.dataset.activityMode;
        activityKey = '';
        sayGame = null; /* choosing an activity begins a new round, from what he holds now */
        render();
      })
  );
  document.querySelectorAll('[data-open-activity]').forEach(b => (b.onclick = openActivity));
  $('#restartActivity')?.addEventListener('click', () => {
    activityKey = '';
    render();
  });
}
function recallActivityWords(g, verse = g.verses) {
  return verse
    .map(
      v =>
        `<p class="recall-verse" dir="rtl">${v.words.map(w => (RQActivity.hiddenWord(g, w[0]) ? `<button class="recall-mask" data-reveal-word="${w[0]}" aria-label="أظهر الكلمة ${fmt(w[3])} من الآية ${fmt(v.ayah)}">•••</button>` : `<span>${esc(w[4])}</span>`)).join(' ')}</p>`
    )
    .join('');
}
function recallActivityPage(c) {
  const g = activityGame,
    bottom =
      '<div class="actions"><a class="btn child-next" href="#lesson">أعود إلى درسي ←</a><a class="child-back" href="#home">أعود إلى رحلتي</a></div>';
  let body = '';
  if (!g)
    body =
      '<div class="empty"><p>لا توجد آية كاملة داخل هذا المقطع للنشاط.</p><p>تدرّب من المصحف، أو جرّب النشاط مع مقطع مناسب. لن نضيف كلمات من خارج درسك.</p></div>';
  else
    body = `<p class="child-instruction">${['اقرأ المقطع أولًا، ثم اختر ما يناسبك من الإخفاء.', 'بعض الكلمات مخفي. حاول تذكّرها، واضغط عليها للمساعدة.', 'كلمات أكثر مخفية. يمكنك تخفيف الإخفاء متى شئت.', 'جرّب التذكّر. اضغط أي موضع مخفي إذا احتجت كلمة.'][g.stage]}</p><div class="curtain-stages" aria-label="مقدار إخفاء الكلمات">${['أرى المقطع', 'إخفاء قليل', 'إخفاء أكثر', 'أجرّب من ذاكرتي'].map((name, i) => `<button class="btn outline" data-curtain-stage="${i}" aria-pressed="${g.stage === i}">${name}</button>`).join('')}</div>${recallActivityWords(g)}<p id="activityMessage" role="status" tabindex="-1">${g.revealed.length ? 'ظهرت الكلمات التي طلبتها. المساعدة جزء من التعلم.' : 'اختر الإخفاء بنفسك؛ لا يوجد مؤقت أو درجات.'}</p><button class="btn outline" data-curtain-stage="0">أُظهر المقطع كاملًا</button>`;
  return `<section class="child-lesson activity-page"><div class="child-lesson-head"><span class="badge">تدريب اختياري · على مهلك</span><h1>ستارة الكلمات</h1>${activityModes()}<p>سورة ${esc(c.assignment.surah)}</p></div><section class="card child-stage">${body}<p class="muted">نستخدم حتى ثلاث آيات كاملة من مقطعك. التدريب والمساعدة لا يمنحان اعتماد حفظ أو يغيران موعد المراجعة.</p>${bottom}</section></section>`;
}
function bindRecallActivities() {
  document.querySelectorAll('[data-curtain-stage]').forEach(
    b =>
      (b.onclick = () => {
        activityGame = RQActivity.curtainMove(activityGame, +b.dataset.curtainStage);
        render();
        $('#activityMessage')?.focus();
      })
  );
  document.querySelectorAll('[data-reveal-word]').forEach(
    b =>
      (b.onclick = () => {
        activityGame = RQActivity.revealWord(activityGame, +b.dataset.revealWord);
        render();
        $('#activityMessage')?.focus();
      })
  );
}

function enrichmentPage(c) {
  const g = activityGame,
    bridge = activityMode === 'bridge',
    echo = activityMode === 'echo',
    title = bridge ? 'جسر الآيات' : echo ? 'اسمع وتذكّر' : 'بدايات متنوعة';
  let body = '<p>يحتاج النشاط آيات كاملة داخل درسك. اختر نشاطًا آخر أو تابع المصحف.</p>';
  if (g) {
    if (g.done)
      body =
        '<div class="quiet-success" role="status">✧ أنهيت تدريبك</div><p>أخبر المشرف بموضع واحد تريد تحسينه. إكمال النشاط لا يثبت صحة التسميع.</p><button class="btn outline" id="restartActivity">أجرب مرة أخرى</button>';
    else {
      const pair = g.pairs?.[g.index],
        verses = bridge ? pair.map(n => g.verses.find(v => v.ayah === n)) : [g.verses[g.index]],
        show = g.phase !== 'recall' || g.help,
        prompt =
          g.phase === 'prepare'
            ? bridge
              ? 'اقرأ الآيتين، وانتبه للانتقال بينهما.'
              : echo
                ? 'استمع إلى الآية، ثم أخفها وحاول تذكّرها.'
                : 'هذه بداية من موضع مختلف في درسك. اقرأ الآية أولًا.'
            : g.phase === 'recall'
              ? bridge
                ? 'حاول وصل نهاية الآية بالأخرى من ذاكرتك.'
                : 'حاول قراءة الآية من ذاكرتك. يمكنك طلب مساعدة.'
              : 'قارن بالمصحف، ثم حدّد مع المشرف موضع التحسين.';
      body = `<p class="muted">جولة ${fmt(g.index + 1)} من ${fmt(g.pairs?.length || g.verses.length)} · الآية ${verses.map(v => fmt(v.ayah)).join('، ')}</p><p class="child-instruction">${prompt}</p>${show ? verses.map(v => `<p class="activity-verse">${activityVerse(v, true)}</p>`).join('') : bridge ? `<p class="activity-verse">${activityVerse(verses[0], true)}</p><p class="recall-mask" aria-label="الآية التالية مخفية للتذكر">✧ ✧ ✧</p>` : '<p class="recall-mask" aria-label="الآيات مخفية للتذكر">✧ ✧ ✧</p>'}${echo && g.phase === 'prepare' ? (typeof simpleChildAudio === 'function' ? simpleChildAudio() : audioControls()) : ''}<p id="activityMessage" role="status" tabindex="-1">${g.help ? 'استخدمت المساعدة؛ يمكنك المحاولة مجددًا بعد التحقق.' : 'خذ وقتك. لا مؤقت ولا خصم نقاط.'}</p>${g.phase === 'recall' ? '<button class="btn outline" data-enrichment="help">أظهر النص للمساعدة</button>' : ''}<button class="btn" data-enrichment="${g.phase === 'prepare' ? 'recall' : g.phase === 'recall' ? 'check' : 'next'}">${g.phase === 'prepare' ? 'أخفي النص وأحاول' : g.phase === 'recall' ? 'حاولت، أتحقق' : 'أكمل التدريب'}</button>`;
    }
  }
  return `<section class="child-lesson activity-page"><div class="child-lesson-head"><span class="badge">تدريب اختياري مع المشرف</span><h1>${title}</h1>${activityModes()}<p>سورة ${esc(c.assignment.surah)}</p></div><section class="card child-stage">${body}<p class="muted">تدرّب داخل آيات درسك فقط. اطلب من المشرف الاستماع إلى محاولة مستقلة قبل المساعدة إن أردتما تقييم الاسترجاع الحقيقي. النشاط لا يمنح إتقانًا أو موعد مراجعة.</p><div class="actions"><a class="btn" href="#lesson">أعود إلى درسي</a><a href="#home">رحلتي</a></div></section></section>`;
}
function bindEnrichment() {
  document.querySelectorAll('[data-enrichment]').forEach(
    b =>
      (b.onclick = () => {
        activityGame = RQActivity.practiceMove(activityGame, b.dataset.enrichment);
        render();
        $('#activityMessage')?.focus();
      })
  );
  if (activityMode === 'echo' && activityGame && !activityGame.done && activityGame.phase === 'prepare') {
    const v = activityGame.verses[activityGame.index];
    readerSurah = activityGame.surah;
    readerFrom = v.ayah;
    readerTo = v.ayah;
    refreshReciterControls();
  }
}
