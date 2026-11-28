'use strict';
const segmentManifests = new Map();
let segmentCleanup = null,
  segmentVerified = null;
async function prepareReciterSegment(entry, record, token) {
  stopWordFollow();
  drawFollowVerse(entry);
  const reciter = audioPlayingReciter,
    isAyman = reciter === 'ayman-timed';
  wordFollowStatus(
    isAyman
      ? 'أيمن سويد: توقيت كلمات آلي تجريبي لنسخة تعليمية مختلفة؛ ليس تقييمًا للتلاوة.'
      : 'العوسي: متابعة على مستوى الآية؛ توقيت الكلمات لم يُضف بعد.'
  );
  if (!segmentManifests.has(reciter))
    segmentManifests.set(
      reciter,
      (async () =>
        RQSegments.validate(
          (window.RQEmbeddedReciterSegments || {})[reciter] ||
            (await fetch('data/' + (isAyman ? 'ayman' : 'awsi') + '-ayah-segments.json').then(r => {
              if (!r.ok) throw Error('تعذر تحميل توقيت الآيات.');
              return r.json();
            })),
          surahs,
          mushaf
        ))().catch(e => {
        segmentManifests.delete(reciter);
        throw e;
      })
    );
  const manifest = await segmentManifests.get(reciter);
  if (token !== audioRun) return null;
  const row = manifest.surahs[entry.surah],
    id = A.key(entry.surah, 0, audioPlayingReciter);
  const cached = segmentVerified?.id === id;
  let blob = cached ? segmentVerified.blob : record?.blob;
  if (!blob) {
    if (!navigator.onLine) throw Error('نزّل السورة أو استورد صوتها قبل الاستماع دون اتصال.');
    audioStatus('جارٍ تجهيز السورة والتحقق من ملف الصوت…');
    const controller = new AbortController();
    wordFetchAbort = controller;
    const alarm = setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch(A.url(entry.surah, 0, audioPlayingReciter), { signal: controller.signal, credentials: 'omit' });
      if (!response.ok || Number(response.headers.get('content-length')) > A.MAX_CLIP) throw Error('تعذر تجهيز السورة.');
      blob = await response.blob();
    } finally {
      clearTimeout(alarm);
      if (wordFetchAbort === controller) wordFetchAbort = null;
    }
  }
  if (token !== audioRun) return null;
  if (!cached && (blob.size !== row.bytes || RQTiming.md5(await blob.arrayBuffer()) !== row.md5))
    throw Error('ملف القارئ لا يطابق نسخة توقيت الآيات؛ لم نشغّل مقطعًا بحدود غير مؤكدة.');
  if (token !== audioRun) return null;
  segmentVerified = { id, blob };
  let segments = row.words?.[entry.ayah];
  if (!isAyman) {
    const custom = await reciterTimingRead(entry.surah, entry.ayah).catch(() => null);
    /* A07: a damaged local timing row falls back to following the whole ayah */ if (token !== audioRun) return null;
    if (custom) {
      try {
        const clean = RQReciterTiming.validate(custom, mushaf, manifest),
          by = clean.origin === 'child-approved' ? state.students.find(p => p.id === clean.by)?.name : null;
        segments = clean.segments;
        wordFollowStatus(
          by
            ? `العوسي: تقسيم ${by} للكلمات، اعتمده الكبار. ليس تقييمًا للتلاوة.`
            : 'العوسي: توقيت كلمات يدوي محلي؛ راجعه بالاستماع. ليس تقييمًا للتلاوة.'
        );
      } catch {
        wordFollowStatus('التوقيت المحلي غير مطابق؛ تستمر متابعة الآية فقط.');
      }
    } else wordFollowStatus('العوسي: لا يوجد توقيت كلمات محلي لهذه الآية. يضبطه الكبار من ورشة الصوت.');
  }
  if (isAyman && !segments) wordFollowStatus('هذه الآية مستبعدة من تظليل الكلمات لاختلاف ربط النص؛ يستمر تشغيل الآية فقط.');
  return { blob, clip: RQSegments.range(manifest, entry.surah, entry.ayah), row: segments ? { segments } : null };
}
function clearReciterSegment() {
  segmentCleanup?.();
  segmentCleanup = null;
}
