/* Rafiq exchange and state rules. No DOM dependencies. */
(function (root, factory) {
  const api = factory(
    typeof module === 'object' && module.exports ? require('./revision-core.js') : root.RQRevision,
    typeof module === 'object' && module.exports ? require('./trust-core.js') : root.RQTrust
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQ = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Revision, Trust) {
  'use strict';
  // Arabic agreement for counted nouns: plural(3,'سطر','سطران','سطور','سطرًا') → '٣ سطور'.
  function plural(n, one, two, few, many) {
    const d = String(n).replace(/[0-9]/g, c => '٠١٢٣٤٥٦٧٨٩'[+c]);
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return d + ' ' + few;
    return d + ' ' + many;
  }
  const APP = 'rafiq-quran',
    LIMIT = 96 * 1024 * 1024,
    AUDIO_LIMIT = 12 * 1024 * 1024,
    /* Build 19 (owner, 13 Nov 2026): a recording whose sound an adult removed keeps its record, its judgements and its digest; this stands for the sound */
    PRUNED_AUDIO = 'data:audio/x-rafiq-removed;base64,AAAA',
    PRUNE_REASONS = ['refused', 'surah-complete'];
  const names30 = [
    'النبأ',
    'النازعات',
    'عبس',
    'التكوير',
    'الانفطار',
    'المطففين',
    'الانشقاق',
    'البروج',
    'الطارق',
    'الأعلى',
    'الغاشية',
    'الفجر',
    'البلد',
    'الشمس',
    'الليل',
    'الضحى',
    'الشرح',
    'التين',
    'العلق',
    'القدر',
    'البينة',
    'الزلزلة',
    'العاديات',
    'القارعة',
    'التكاثر',
    'العصر',
    'الهمزة',
    'الفيل',
    'قريش',
    'الماعون',
    'الكوثر',
    'الكافرون',
    'النصر',
    'المسد',
    'الإخلاص',
    'الفلق',
    'الناس'
  ];
  const names29 = ['الملك', 'القلم', 'الحاقة', 'المعارج', 'نوح', 'الجن', 'المزمل', 'المدثر', 'القيامة', 'الإنسان', 'المرسلات'];
  const counts = [
    30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11,
    8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6
  ];
  const surahs = [...names29, ...names30].map((name, i) => ({ name, id: i + 67, count: counts[i], juz: i < 11 ? 29 : 30 }));
  // Ids that collide with object internals are refused (0.41 review: '__proto__' slipped past signature rejection).
  const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype', 'hasOwnProperty', 'toString', 'valueOf']),
    idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(s) && !RESERVED_IDS.has(s);
  const textOk = (s, n = 2000) => typeof s === 'string' && s.length <= n;
  const dateOk = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(s) && Number.isFinite(Date.parse(s));
  const dayOk = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
  const canonical = v =>
    v === null || typeof v !== 'object'
      ? JSON.stringify(v)
      : Array.isArray(v)
        ? '[' + v.map(canonical).join(',') + ']'
        : '{' +
          Object.keys(v)
            .sort()
            .map(k => JSON.stringify(k) + ':' + canonical(v[k]))
            .join(',') +
          '}';
  // Equality for JSON learning records without serializing their audio strings.
  function equal(a, b) {
    const pending = [[a, b]],
      seen = new WeakMap();
    while (pending.length) {
      const [x, y] = pending.pop();
      if (x === y) continue;
      if (x === null || y === null || typeof x !== 'object' || typeof y !== 'object' || Array.isArray(x) !== Array.isArray(y)) return false;
      let pairs = seen.get(x);
      if (pairs?.has(y)) continue;
      if (!pairs) {
        pairs = new WeakSet();
        seen.set(x, pairs);
      }
      pairs.add(y);
      if (Array.isArray(x)) {
        if (x.length !== y.length) return false;
        for (let i = 0; i < x.length; i++) pending.push([x[i], y[i]]);
      } else {
        const keys = Object.keys(x);
        if (keys.length !== Object.keys(y).length) return false;
        for (const key of keys) {
          if (!Object.hasOwn(y, key)) return false;
          pending.push([x[key], y[key]]);
        }
      }
    }
    return true;
  }

  const sortEvents = ev => ev.slice().sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
  function migrate(s) {
    s = s || {};
    const students = s.students?.length ? s.students : [{ id: 'demo-student-001', name: 'طالب تجريبي', age: 8, level: 'foundation' }];
    return {
      version: 2,
      students,
      activeStudentId: students.some(p => p.id === s.activeStudentId) ? s.activeStudentId : students[0].id,
      events: sortEvents(s.events || []),
      imports: s.imports || [],
      role: ['student', 'teacher', 'family'].includes(s.role) ? s.role : 'student',
      readerSize: s.readerSize || 32,
      ...deletedOf(s, students)
    };
  }
  // N43-02/N43-04 (0.44): ids of children an adult deleted on this device. Late writes and recovered rows for them are refused; restoring the child removes its id.
  function deletedOf(s, students) {
    const ids = Array.isArray(s.deletedStudents)
      ? [
          ...new Set(
            s.deletedStudents.filter(
              id => idOk(id) && !students.some(p => p.id === id)
            ) /* N44-02: same id rule as every student and record (1–100) */
          )
        ].slice(-200)
      : [];
    return ids.length ? { deletedStudents: ids } : {};
  }
  const audioOk = s =>
    typeof s === 'string' &&
    s.length <= Math.ceil((AUDIO_LIMIT * 4) / 3) + 200 &&
    /^data:audio\/[A-Za-z0-9.+-]+(?:;codecs=[A-Za-z0-9.,_-]+)?;base64,[A-Za-z0-9+/]+={0,2}$/.test(s);
  /* Review of build 5 (م5): the age was a number fixed at entry, between 6 and 12 — a child stayed eight for ever, and a child of five or thirteen could
     not be added. Now the age grows: from the birth month when the adults give it («born», YYYY-MM), otherwise from the month the age was entered
     («ageAt»); a profile from before keeps its number. The stored «age» stays the age at entry, for older readers. */
  /* Owner decision (10 Nov 2026, build 7): the children's sign-in stays open, and each child enters by picking his own picture among these twelve.
     The picture is chosen by the child the first time; the adults see it and may let him choose again. */
  const PICTURES = Object.freeze({
    camel: '🐪',
    lion: '🦁',
    turtle: '🐢',
    bee: '🐝',
    butterfly: '🦋',
    moon: '🌙',
    star: '⭐',
    tree: '🌳',
    flower: '🌸',
    apple: '🍎',
    ball: '⚽',
    rocket: '🚀'
  });
  const MONTH = /^(20\d\d)-(0[1-9]|1[0-2])$/,
    AGE_MIN = 4,
    AGE_MAX = 17;
  const monthsBetween = (ym, now) => {
    const m = MONTH.exec(ym || '');
    return m ? (now.getFullYear() - +m[1]) * 12 + (now.getMonth() + 1 - +m[2]) : null;
  };
  function ageOf(p, now = new Date()) {
    if (!p) return null;
    const born = monthsBetween(p.born, now);
    if (born !== null) return Math.max(0, Math.floor(born / 12));
    const since = monthsBetween(p.ageAt, now);
    return Number.isInteger(p.age) ? p.age + (since !== null && since > 0 ? Math.floor(since / 12) : 0) : null;
  }
  function validateStudent(s) {
    if (
      !s ||
      !idOk(s.id) ||
      !textOk(s.name, 60) ||
      !s.name.trim() ||
      !Number.isInteger(s.age) ||
      s.age < AGE_MIN ||
      s.age > AGE_MAX ||
      !['foundation', 'building', 'mastery'].includes(s.level)
    )
      throw Error('ملف الطالب غير صالح؛ العمر من ٤ إلى ١٧ عامًا.');
    if (s.picture !== undefined && !Object.hasOwn(PICTURES, s.picture)) throw Error('صورة الدخول غير صالحة.');
    /* build 28 (cold review, خ5): «بنت» or «ولد», so the adults read about a girl in the feminine */
    if (s.gender !== undefined && !['boy', 'girl'].includes(s.gender)) throw Error('اختيار ولد أو بنت غير صالح.');
    if (s.simple !== undefined && typeof s.simple !== 'boolean') throw Error('اختيار واجهة الصغير غير صالح.');
    /* build 28 (cold review, ٥): the surahs the adults say the child already knows (the start of the path, from An-Nas upward) */
    if (
      s.declared !== undefined &&
      (!Array.isArray(s.declared) ||
        s.declared.length > 48 ||
        new Set(s.declared).size !== s.declared.length ||
        s.declared.some(id => !Number.isInteger(id) || id < 67 || id > 114))
    )
      throw Error('قائمة السور المحفوظة من قبل غير صالحة.');
    if (s.born !== undefined && (!MONTH.test(s.born) || monthsBetween(s.born, new Date()) < 0)) throw Error('شهر الميلاد غير صالح.');
    if (s.ageAt !== undefined && !MONTH.test(s.ageAt)) throw Error('تاريخ إدخال العمر غير صالح.');
    if (s.quotaFixed !== undefined && typeof s.quotaFixed !== 'boolean') throw Error('تثبيت المقدار غير صالح.');
    /* owner decision 10 Nov 2026: the adults may pin the daily portion; otherwise it adapts */ if (
      s.newLimit !== undefined &&
      (!Number.isInteger(s.newLimit) || s.newLimit < 1 || s.newLimit > 3)
    )
      throw Error('حد الجديد اليومي غير صالح.');
    if (s.reviewLines !== undefined && ![6, 10, 15, 30].includes(s.reviewLines)) throw Error('ميزانية سطور المراجعة غير صالحة.');
    if (s.reviewMinutes !== undefined && ![5, 10, 15, 20, 30].includes(s.reviewMinutes)) throw Error('مدة المراجعة اليومية غير صالحة.');
    if (s.reviewLimit !== undefined && (!Number.isInteger(s.reviewLimit) || s.reviewLimit < 1 || s.reviewLimit > 3))
      throw Error('حد المراجعة اليومي غير صالح.');
    if (s.dailyQuota !== undefined && !['3', '4', '5', '6', '7', '8', '10', '15', 'page', 'pages2'].includes(s.dailyQuota))
      throw Error('مقدار يومي غير صالح.');
    if (
      s.chosenTask !== undefined &&
      s.chosenTask !== null &&
      (typeof s.chosenTask !== 'object' ||
        Object.keys(s.chosenTask).some(k => !['surah', 'fromAyah', 'at'].includes(k)) ||
        !Number.isInteger(s.chosenTask.surah) ||
        s.chosenTask.surah < 67 ||
        s.chosenTask.surah > 114 ||
        !Number.isInteger(s.chosenTask.fromAyah) ||
        s.chosenTask.fromAyah < 1 ||
        s.chosenTask.fromAyah > (surahs.find(x => x.id === s.chosenTask.surah)?.count || 0) ||
        !textOk(s.chosenTask.at, 40) ||
        !Number.isFinite(Date.parse(s.chosenTask.at)))
    )
      throw Error('اختيار السورة غير صالح.'); /* owner decision (9 Nov 2026): the child picks the surah and ayah he studies */
    if (
      s.studyStart &&
      (!textOk(s.studyStart.key, 300) || !Number.isInteger(s.studyStart.word) || s.studyStart.word < 77705 || s.studyStart.word > 83668)
    )
      throw Error('موضع متابعة غير صالح.');
    if (s.bookmark) {
      const b = s.bookmark,
        chapter = surahs.find(x => x.id === b.surah);
      if (!chapter || !Number.isInteger(b.from) || !Number.isInteger(b.to) || b.from < 1 || b.to < b.from || b.to > chapter.count)
        throw Error('موضع قراءة غير صالح في بطاقة الطالب.');
    }
  }
  function validateEvent(e) {
    if (
      !e ||
      !idOk(e.id) ||
      !idOk(e.studentId) ||
      !dateOk(e.createdAt) ||
      !['assignment', 'submission', 'review', 'practice'].includes(e.type) ||
      !e.payload ||
      typeof e.payload !== 'object' ||
      Array.isArray(e.payload)
    )
      throw Error('سجل غير صالح داخل الحزمة.');
    Trust.validateProof(e);
    const v = e.payload;
    /* build 19: the removed sound. Only a submission; the marker and the stand-in travel together.
       Version 2 (build 20, review of build 19 N-R19-01) keeps the sound's own digest, which a teacher's form-2 signature covers with every other field.
       Version 1 (build 19) kept the digest of the whole recording; it is still read, but nothing signed can be bound to it any more (trust-core). */
    if (e.pruned !== undefined) {
      const q = e.pruned,
        v2 = q?.version === 2;
      if (
        e.type !== 'submission' ||
        !q ||
        typeof q !== 'object' ||
        Array.isArray(q) ||
        Object.keys(q).some(k => !['version', 'at', v2 ? 'audio' : 'digest', 'chars', 'reason'].includes(k)) ||
        ![1, 2].includes(q.version) ||
        !dateOk(q.at) ||
        (v2
          ? typeof q.audio !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(q.audio)
          : typeof q.digest !== 'string' || !/^[0-9a-f]{64}$/.test(q.digest)) ||
        !Number.isSafeInteger(q.chars) ||
        q.chars < 1 ||
        q.chars > Math.ceil((AUDIO_LIMIT * 4) / 3) + 200 ||
        !PRUNE_REASONS.includes(q.reason) ||
        v.audio !== PRUNED_AUDIO
      )
        throw Error('تسجيل محذوف الصوت غير صالح.');
    } else if (v.audio === PRUNED_AUDIO) throw Error('تسجيل محذوف الصوت غير صالح.');
    /* build 11: a recording made in the live page, while the child recited before a person (سرد مباشر) */
    if (v.witnessed !== undefined && (e.type !== 'submission' || v.witnessed !== true)) throw Error('علامة السرد المباشر غير صالحة.');
    if (
      v.voiceMushaf !== undefined &&
      (e.type !== 'review' ||
        !['approved-recording', 'excluded'].includes(v.voiceMushaf) ||
        /* build 11 (owner): the voice mushaf attests the recitation — words and tajweed judged correct — whether or not it was from memory */
        (v.voiceMushaf === 'approved-recording' && (v.criteria?.accuracy !== 3 || v.criteria?.fluency !== 3)))
    )
      throw Error('اعتماد الملف الصوتي للمصحف يحتاج تقييم تلاوة متقنًا وموافقة المعلم.');
    if (
      v.recallEvidence !== undefined &&
      (e.type !== 'review' || !['not-assessed', 'corrected-recording', 'observed-first', 'cold-recording'].includes(v.recallEvidence))
    )
      throw Error('نوع دليل الاسترجاع غير صالح.');
    if (v.retrievalEvidence !== undefined) {
      const r = v.retrievalEvidence,
        f = r?.firstRecall;
      if (
        !['submission', 'assignment'].includes(e.type) ||
        !r ||
        r.version !== 1 ||
        !['corrected-practice', 'cold-recall'].includes(r.phase) ||
        (r.phase === 'cold-recall' && f !== null) ||
        Object.keys(r).some(k => !['version', 'phase', 'firstRecall'].includes(k)) ||
        (f !== null &&
          (!f ||
            !['again', 'effort', 'easy'].includes(f.rating) ||
            !dayOk(f.day) ||
            f.source !== 'child-before-help' ||
            Object.keys(f).some(k => !['rating', 'day', 'source'].includes(k))))
      )
        throw Error('مرجع المحاولة الأولى غير صالح.');
    }
    if (v.studyDay !== undefined && !dayOk(v.studyDay)) throw Error('تاريخ جلسة غير صالح.');
    if (v.scheduleMode !== undefined && (e.type !== 'review' || !['manual', 'adaptive-v1'].includes(v.scheduleMode)))
      throw Error('نظام مراجعة غير صالح.');
    if (
      v.retrieval !== undefined &&
      (e.type !== 'practice' ||
        !v.retrieval ||
        !idOk(v.retrieval.submissionId) ||
        !['again', 'effort', 'easy'].includes(v.retrieval.rating))
    )
      throw Error('وصف استرجاع غير صالح.');
    if (
      v.reviewOf !== undefined &&
      (e.type !== 'submission' ||
        !v.reviewOf ||
        typeof v.reviewOf !== 'object' ||
        !idOk(v.reviewOf.submissionId) ||
        !(idOk(v.reviewOf.reviewId) || /^auto_[A-Za-z0-9_-]{1,100}$/.test(v.reviewOf.reviewId)))
    )
      throw Error('مرجع المراجعة غير صالح.');
    if (v.study) {
      const st = v.study;
      if (
        st.edition !== 'qpc-v2-1421h' ||
        !['ayah', '1', '2', '3', '4', '5', '6', '7', '8', '10', '15', 'page', 'pages2', 'surah'].includes(st.quota) ||
        !Number.isInteger(st.fromWord) ||
        !Number.isInteger(st.toWord) ||
        st.fromWord < 77705 ||
        st.toWord > 83668 ||
        st.fromWord > st.toWord ||
        !Number.isInteger(v.fromAyah) ||
        !Number.isInteger(v.toAyah)
      )
        throw Error('مرجع السطور غير صالح.');
    } // 0.39 owner decisions: a whole-surah recital for the certificate, and a family (father-teacher) judgement without signature.
    /* build 12: a part of a sard (ربع، حزب، جزء) recited in one session in the live page. A whole surah in it is a surah recital; a part of a surah
       (where a quarter begins or ends inside one) has the purpose 'sard'. */
    if (
      v.sard !== undefined &&
      (e.type !== 'submission' ||
        v.witnessed !== true ||
        v.kind !== 'memorization' ||
        !['surah-recital', 'sard'].includes(v.purpose) ||
        !v.sard ||
        typeof v.sard !== 'object' ||
        Array.isArray(v.sard) ||
        !/^((rub|hizb|juz):\d{1,3}|week:\d{8})$/.test(v.sard.unit) /* build 13: «عرض الأسبوع», the week's new portions in one sitting */ ||
        !idOk(v.sard.session) ||
        !Number.isInteger(v.sard.part) ||
        !Number.isInteger(v.sard.of) ||
        v.sard.of < 1 ||
        v.sard.of > 40 ||
        v.sard.part < 0 ||
        v.sard.part >= v.sard.of ||
        Object.keys(v.sard).some(k => !['unit', 'session', 'part', 'of'].includes(k)))
    )
      throw Error('بيانات السرد غير صالحة.');
    if (v.purpose === 'sard') {
      if (
        e.type !== 'submission' ||
        v.kind !== 'memorization' ||
        v.sard === undefined ||
        v.reviewOf !== undefined ||
        !Number.isInteger(v.fromAyah) ||
        !v.study
      )
        throw Error('مقطع السرد غير صالح.');
    } else if (v.purpose !== undefined) {
      const s = surahs.find(s => s.name === v.surah);
      if (
        v.purpose !== 'surah-recital' ||
        e.type !== 'submission' ||
        v.kind !== 'memorization' ||
        v.study?.quota !== 'surah' ||
        !s ||
        v.fromAyah !== 1 ||
        v.toAyah !== s.count ||
        v.reviewOf !== undefined
      )
        throw Error('تسميع السورة كاملة غير صالح.');
    }
    if (v.origin !== undefined && (v.origin !== 'prior' || v.purpose !== 'surah-recital')) throw Error('تسميع «أحفظها من قبل» غير صالح.');
    if (
      v.by !== undefined &&
      (e.type !== 'review' ||
        v.by !== 'family' ||
        e.proof !== undefined ||
        !['by-heart', 'little-help', 'again'].includes(v.familyJudgement) ||
        !idOk(v.familyAccount))
    )
      throw Error('حكم الأسرة غير صالح.');
    if (v.familyJudgement !== undefined && v.by !== 'family') throw Error('حكم الأسرة غير صالح.');
    /* build 8 (owner decision): the teacher or sheikh who heard the child is the reference; the family enters her judgement and it is marked so */
    if (v.familyRelay !== undefined && (v.by !== 'family' || v.familyRelay !== 'teacher')) throw Error('مصدر حكم الأسرة غير صالح.');
    /* build 9 (owner, 10 Nov 2026): who heard the child, by name, and whether he holds an ijazah — as the family entered it; the app verifies neither */
    if (
      v.heardBy !== undefined &&
      (v.familyRelay !== 'teacher' ||
        !v.heardBy ||
        typeof v.heardBy !== 'object' ||
        Array.isArray(v.heardBy) ||
        typeof v.heardBy.name !== 'string' ||
        !v.heardBy.name.trim() ||
        v.heardBy.name.length > 60 ||
        /[<>]/.test(v.heardBy.name) ||
        !['teacher', 'mujaz'].includes(v.heardBy.rank) ||
        Object.keys(v.heardBy).some(k => !['name', 'rank'].includes(k)))
    )
      throw Error('اسم من سمع الطفل أو صفته غير صالح.');
    /* build 8: the second recital of the day's portion after a gap (self-checked), and the finger-follow score */
    if (v.source === 'second' && (e.type !== 'practice' || !['alone', 'help'].includes(v.outcome))) throw Error('تسميع ثانٍ غير صالح.');
    if (
      v.source === 'finger' &&
      (e.type !== 'practice' ||
        !Number.isInteger(v.words) ||
        !Number.isInteger(v.hit) ||
        v.words < 1 ||
        v.words > 2000 ||
        v.hit < 0 ||
        v.hit > v.words)
    )
      throw Error('نتيجة متابعة غير صالحة.');
    /* build 8: a brother or sister listened («سمّع لأخيك»): practice only, with the words he stumbled on */
    if (
      v.source === 'peer' &&
      (e.type !== 'practice' ||
        !idOk(v.listener) ||
        v.listener === e.studentId ||
        !Array.isArray(v.stumbles) ||
        v.stumbles.length > 300 ||
        v.stumbles.some(m => !Number.isInteger(m) || m < 1) ||
        new Set(v.stumbles).size !== v.stumbles.length)
    )
      throw Error('سماع الأخ غير صالح.');
    /* build 6 (ح1): the family's answer about the recitation, only beside «سمّعها من حفظه», and it must agree with the marks it records */
    if (
      v.familyRecitation !== undefined &&
      (v.familyJudgement !== 'by-heart' ||
        !['correct', 'mistakes', 'unchecked'].includes(v.familyRecitation) ||
        (v.familyRecitation === 'correct') !== (v.result === 'approved'))
    )
      throw Error('حكم الأسرة على التلاوة غير صالح.');
    if (v.referenceAudio !== undefined && !audioOk(v.referenceAudio)) throw Error('نموذج صوتي مرفق غير صالح.');
    for (const k of ['surah', 'range', 'note', 'submissionId', 'assignmentId'])
      if (v[k] !== undefined && !textOk(v[k])) throw Error('قيمة نصية غير صالحة.');
    if (['assignment', 'submission', 'practice'].includes(e.type) && !surahs.some(s => s.name === v.surah))
      throw Error('سورة غير مدعومة في هذا المنهج.');
    if (['assignment', 'submission'].includes(e.type) && (!textOk(v.range, 100) || !textOk(v.note)))
      throw Error('المقطع أو التعليمات ناقصة.');
    if (v.fromAyah !== undefined || v.toAyah !== undefined) {
      const s = surahs.find(s => s.name === v.surah);
      if (
        !s ||
        !Number.isInteger(v.fromAyah) ||
        !Number.isInteger(v.toAyah) ||
        v.fromAyah < 1 ||
        v.toAyah < v.fromAyah ||
        v.toAyah > s.count
      )
        throw Error('نطاق الآيات غير صالح.');
    }
    if (
      e.type === 'submission' &&
      (!['reading', 'memorization', 'revision'].includes(v.kind) ||
        typeof v.audio !== 'string' ||
        v.audio.length > Math.ceil((AUDIO_LIMIT * 4) / 3) + 200 ||
        !/^data:audio\/[A-Za-z0-9.+-]+(?:;codecs=[A-Za-z0-9.,_-]+)?;base64,[A-Za-z0-9+/]+={0,2}$/.test(v.audio))
    )
      throw Error('تسجيل صوتي غير صالح أو يتجاوز ١٢ ميغابايت.');
    if (v.kind !== undefined && !['reading', 'memorization', 'revision'].includes(v.kind)) throw Error('نوع مهمة غير صالح.');
    if (e.type === 'review') {
      for (const k of ['starOne', 'starTwo', 'nextStep'])
        if (v[k] !== undefined && !textOk(v[k], 300)) throw Error('رسالة التقييم طويلة أو غير صالحة.');
      if (v.teacherAudio !== undefined && !audioOk(v.teacherAudio)) throw Error('رسالة المعلم الصوتية غير صالحة.');
      if (v.progress !== undefined && !['practice', 'improving', 'mastered'].includes(v.progress)) throw Error('وصف تقدم غير صالح.');
      if (!['approved', 'practice'].includes(v.result) || !idOk(v.submissionId) || !textOk(v.note) || (v.nextDate && !dayOk(v.nextDate)))
        throw Error('تقييم أو تاريخ مراجعة غير صالح.');
      if (v.criteria)
        for (const x of Object.values(v.criteria)) if (!Number.isInteger(x) || x < 0 || x > 3) throw Error('درجة تقييم غير صالحة.');
    }
    if (
      v.marks !== undefined &&
      (e.type !== 'review' ||
        !Array.isArray(v.marks) ||
        v.marks.length > 300 ||
        v.marks.some(m => !Number.isInteger(m) || m < 1) ||
        new Set(v.marks).size !== v.marks.length)
    )
      throw Error('علامات الكلمات غير صالحة.');
  }
  function validatePack(p) {
    if (!p || p.format !== APP || ![1, 2].includes(p.version) || !idOk(p.packageId) || !Array.isArray(p.events) || p.events.length > 4000)
      throw Error('هذا الملف ليس حزمة رفيق القرآن مدعومة.');
    /* build 19: a file for a teacher carries sound; a recording whose sound was removed travels only in the family's own backup */
    if (p.events.some(e => e && e.pruned !== undefined)) throw Error('في الحزمة تسجيل حُذف صوته؛ يُنقل في النسخة الاحتياطية وحدها.');
    if (p.version === 1) {
      if (!idOk(p.studentId)) throw Error('معرّف الطالب مفقود.');
    } else {
      if (!Array.isArray(p.students) || !p.students.length || p.students.length > 200) throw Error('ملفات الطلاب مفقودة.');
      const ids = new Set();
      for (const s of p.students) {
        validateStudent(s);
        if (ids.has(s.id)) throw Error('معرّف طالب مكرر.');
        ids.add(s.id);
      }
    }
    const studentIds = new Set(p.version === 1 ? [p.studentId] : p.students.map(s => s.id)),
      ids = new Set();
    for (const e of p.events) {
      validateEvent(e);
      if (ids.has(e.id) || !studentIds.has(e.studentId)) throw Error('سجل مكرر أو غير مرتبط بطلاب الحزمة.');
      ids.add(e.id);
    }
    return p;
  }
  const PROFILE_FIELDS = ['dailyQuota', 'reviewLines', 'reviewLimit', 'newLimit', 'reviewMinutes', 'chosenTask', 'quotaFixed'];
  function previewMerge(state, pack, options = {}) {
    validatePack(pack);
    const incoming =
      pack.version === 1
        ? [{ id: pack.studentId, name: pack.studentId === 'demo-student-001' ? 'طالب تجريبي' : 'طالب مستورد', age: 8, level: 'foundation' }]
        : pack.students;
    const existing = new Map(state.events.map(e => [e.id, e]));
    for (const e of pack.events) {
      if (existing.has(e.id) && !equal(existing.get(e.id), e)) throw Error('تعارض في سجل محفوظ؛ أوقفنا الاستيراد لحماية البيانات.');
    }
    const fresh = pack.events.filter(e => !existing.has(e.id));
    const combined = new Map([...state.events, ...fresh].map(e => [e.id, e]));
    for (const e of fresh.filter(e => e.type === 'review')) {
      const sub = combined.get(e.payload.submissionId);
      if (sub && (sub.type !== 'submission' || sub.studentId !== e.studentId)) throw Error('تقييم مرتبط بطالب آخر أو بسجل غير صوتي.');
    }
    for (const e of state.events.filter(e => e.type === 'review')) {
      const sub = combined.get(e.payload.submissionId);
      if (sub && (sub.type !== 'submission' || sub.studentId !== e.studentId)) throw Error('سجل صوتي يتعارض مع تقييم محفوظ.');
    }
    const profiles = incoming.filter(s => !state.students.some(x => x.id === s.id));
    const profileChanges = [];
    for (const s of incoming) {
      const local = state.students.find(x => x.id === s.id);
      if (!local) continue;
      for (const field of PROFILE_FIELDS)
        if (s[field] !== undefined && canonical(s[field]) !== canonical(local[field]))
          profileChanges.push({ studentId: s.id, name: local.name, field, current: local[field], incoming: s[field] });
    }
    const students = state.students.map(s => ({ ...s }));
    for (const choice of options.profileUpdates || []) {
      const change = profileChanges.find(c => c.studentId === choice.studentId && c.field === choice.field);
      if (!change || canonical(change.current) !== canonical(choice.expected) || canonical(change.incoming) !== canonical(choice.value))
        throw Error('تغيّرت إعدادات الطالب منذ المعاينة. أعد فتح الحزمة لمراجعة القيم الحالية.');
      students.find(s => s.id === change.studentId)[change.field] = change.incoming;
    }
    return {
      fresh,
      profiles,
      profileChanges,
      duplicate: state.imports.includes(pack.packageId),
      next: {
        ...state,
        students: [...students, ...profiles],
        events: sortEvents([...state.events, ...fresh]),
        imports: [...new Set([...state.imports, pack.packageId])]
      }
    };
  }
  // One index per events array and authority: submissions by id and allowed reviews by submission, already sorted (review 0.37 perf: 1.7 s at 3000 events).
  const reviewIndexes = new WeakMap();
  function reviewIndex(state) {
    const ev = state.events;
    let byAuth = reviewIndexes.get(ev);
    if (!byAuth) {
      byAuth = new Map();
      reviewIndexes.set(ev, byAuth);
    }
    const auth = state.reviewAuthority || null;
    let ix = byAuth.get(auth);
    if (ix) return ix;
    const subs = new Map(),
      reviews = new Map();
    for (const e of ev) if (e.type === 'submission') subs.set(e.id, e);
    for (const e of sortEvents(ev.filter(e => e.type === 'review' && Revision.reviewAllowed(state, e)))) {
      const id = e.payload.submissionId,
        s = subs.get(id);
      if (s && e.studentId !== s.studentId) continue;
      if (!reviews.has(id)) reviews.set(id, []);
      reviews.get(id).push(e);
    }
    ix = { subs, reviews };
    byAuth.set(auth, ix);
    return ix;
  }
  function latestReview(state, submissionId) {
    if (!Array.isArray(state?.events)) return undefined;
    if (!Object.isFrozen(state.events)) {
      const s = state.events.find(e => e.id === submissionId && e.type === 'submission');
      return sortEvents(
        state.events.filter(
          e =>
            e.type === 'review' &&
            Revision.reviewAllowed(state, e) &&
            e.payload.submissionId === submissionId &&
            (!s || e.studentId === s.studentId)
        )
      ).at(-1);
    }
    return reviewIndex(state).reviews.get(submissionId)?.at(-1);
  }
  function reviewsDue(state, id, day, data) {
    return Revision.due(state, id, day, data);
  }
  function buildPack(state, kind, ids, packageId, createdAt) {
    let list = state.events.filter(e => e.studentId === state.activeStudentId);
    let students = state.students.filter(s => s.id === state.activeStudentId);
    if (kind === 'backup') {
      list = state.events;
      students = state.students;
    } else if (kind === 'profile') list = [];
    else if (kind === 'submission') list = list.filter(e => ['submission', 'practice'].includes(e.type) && !e.pruned);
    else list = list.filter(e => e.type === kind && !e.pruned);
    if (ids) list = list.filter(e => ids.includes(e.id));
    return { format: APP, version: 2, packageId, createdAt, kind, students, events: list };
  }
  return {
    plural,
    APP,
    LIMIT,
    AUDIO_LIMIT,
    PRUNED_AUDIO,
    surahs,
    names29,
    names30,
    migrate,
    validatePack,
    validateStudent,
    ageOf,
    PICTURES,
    validateEvent,
    previewMerge,
    latestReview,
    reviewsDue,
    buildPack,
    sortEvents,
    canonical,
    equal,
    dayOk
  };
});
