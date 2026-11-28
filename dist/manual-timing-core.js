/* Local adult-authored timing sidecars; never edits a learning event or proof. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./timing-core.js') : root.RQTiming);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQManualTiming = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (T) {
  'use strict';
  const MAX_SEGMENTS = 2000;
  function describe(events, studentId, kind, eventId, mushaf, surahs) {
    if (!['submission', 'assignment', 'review'].includes(kind) || !mushaf) throw Error('مرجع التسجيل غير متاح.');
    const event = events.find(e => e.id === eventId && e.type === kind && e.studentId === studentId);
    if (!event) throw Error('استورد التسجيل المرتبط لهذا الطالب أولًا.');
    let task = event.payload,
      audio = kind === 'submission' ? task.audio : kind === 'assignment' ? task.referenceAudio : task.teacherAudio;
    if (kind === 'review') {
      const sub = events.find(e => e.type === 'submission' && e.id === task.submissionId && e.studentId === studentId);
      if (!sub) throw Error('يلزم تسجيل الطالب الأصلي لربط نموذج المعلم بالمقطع.');
      task = sub.payload;
    }
    if (typeof audio !== 'string' || !audio.startsWith('data:audio/')) throw Error('لا يوجد صوت محفوظ لهذا المرجع.');
    if (!Number.isInteger(task.fromAyah) || !Number.isInteger(task.toAyah))
      throw Error('هذا التسجيل القديم يحتاج إلى تحديد آياته قبل إعداد التوقيت.');
    const allSurahs = new Map();
    for (const w of mushaf.words) if (!allSurahs.has(w[1])) allSurahs.set(w[1], null);

    const surah = surahs?.find(s => s.name === task.surah)?.id;
    if (!Number.isInteger(surah) || !allSurahs.has(surah)) throw Error('سورة التسجيل غير معروفة.');
    const study = task.study;
    if (
      study &&
      (study.edition !== mushaf.metadata.edition ||
        !Number.isInteger(study.fromWord) ||
        !Number.isInteger(study.toWord) ||
        study.fromWord > study.toWord)
    )
      throw Error('مرجع الكلمات لا يطابق المصحف.');
    const words = mushaf.words.filter(
      w =>
        w[1] === surah &&
        w[2] >= task.fromAyah &&
        w[2] <= task.toAyah &&
        (!study || (w[0] >= study.fromWord && w[0] <= study.toWord)) &&
        !/^[٠-٩]+$/.test(w[4])
    );
    if (!words.length) throw Error('لا توجد كلمات متاحة لهذا المقطع.');
    return {
      event,
      audio,
      words,
      target: { kind, eventId, studentId, edition: mushaf.metadata.edition, surah, fromWord: words[0][0], toWord: words.at(-1)[0] }
    };
  }
  function fingerprint(bytes) {
    return { audioMd5: T.md5(bytes), audioBytes: bytes.byteLength };
  }
  function sameTarget(a, b) {
    return (
      !!a &&
      !!b &&
      ['kind', 'eventId', 'studentId', 'edition', 'surah', 'fromWord', 'toWord', 'audioMd5', 'audioBytes'].every(k => a[k] === b[k])
    );
  }
  function validate(value, description) {
    const target = description.target,
      ids = new Set(description.words.map(w => w[0]));
    if (
      !value ||
      value.format !== 'rafiq-manual-timing' ||
      value.version !== 1 ||
      value.origin !== 'manual' ||
      !sameTarget(value.target, target) ||
      !Number.isSafeInteger(value.durationMs) ||
      value.durationMs <= 0 ||
      value.durationMs > 3600000 ||
      !Array.isArray(value.segments) ||
      !value.segments.length ||
      value.segments.length > MAX_SEGMENTS
    )
      throw Error('ملف التوقيت لا يطابق التسجيل والطالب أو غير مكتمل.');
    let last = 0;
    for (const s of value.segments) {
      if (
        !Array.isArray(s) ||
        s.length !== 3 ||
        s.some(n => !Number.isSafeInteger(n)) ||
        !ids.has(s[0]) ||
        s[1] < last ||
        s[1] < 0 ||
        s[2] <= s[1] ||
        s[2] > value.durationMs
      )
        throw Error('توقيت متداخل أو كلمة خارج المقطع.');
      last = s[2];
    }
    return {
      format: 'rafiq-manual-timing',
      version: 1,
      origin: 'manual',
      target: { ...target },
      durationMs: value.durationMs,
      segments: value.segments.map(s => s.slice())
    };
  }
  function addSegment(value, segment, description) {
    return validate({ ...value, segments: [...value.segments, segment].sort((a, b) => a[1] - b[1]) }, description);
  }
  function storageKey(t) {
    return 'manual-timing:' + t.studentId + ':' + t.kind + ':' + t.eventId;
  }
  return { MAX_SEGMENTS, describe, fingerprint, sameTarget, validate, addSegment, storageKey };
});
