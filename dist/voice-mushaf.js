'use strict';
let voiceMushafSurah = null,
  voiceMushafRun = 0,
  voiceTeacherOnly = false; /* build 9: «المعتمد من معلم أو شيخ مجاز فقط» */
/* Build 9: every recording says who approved it. One mushaf; the highest approval of a passage is the one heard. */
const VOICE_TIERS = { signed: 'معلم بتوقيعه', mujaz: 'شيخ أو معلم مجاز', teacher: 'معلم غير مجاز', family: 'الأهل' };
function voiceApproval(r) {
  return r.tier === 'signed'
    ? typeof signedApprovalLine === 'function'
      ? signedApprovalLine(r.fingerprint)
      : 'اعتمده معلم بتوقيعه'
    : r.tier === 'family'
      ? 'اعتمده الأهل'
      : (r.by ? 'اعتمده: ' + esc(r.by) + (r.tier === 'mujaz' ? ' (مجاز)' : ' (غير مجاز)') : 'اعتمده معلم لم يُكتب اسمه') +
        (isChildView() ? '' : ' · كما أدخلته الأسرة');
}
function voiceRows(s) {
  return voiceTeacherOnly
    ? RQVoiceMushaf.plan(
        s.clips.filter(c => c.tier === 'mujaz' || c.tier === 'signed'),
        s.count
      ).clips
    : s.playlist;
}
const voiceWhole = p => p.fromAyah === 1 && p.toAyah === surahs.find(x => x.name === p.surah)?.count;
function voiceTiersLine(c) {
  const parts = Object.keys(VOICE_TIERS)
    .filter(t => c.tierSurahs?.[t])
    .map(t => `${countAr(c.tierSurahs[t], 'surah')} اعتمدها ${VOICE_TIERS[t]}`);
  return parts.length ? `<p class="voice-tiers">${parts.join(' · ')}</p>` : '';
}
function voiceMushafSummary() {
  const c = RQVoiceMushaf.collection(state, state.activeStudentId, mushaf);
  return `<section class="card voice-mushaf-intro"><span class="badge">صوتي يكبر معي</span><h2>مصحفي بصوتي</h2><p>${c.whole ? 'في مصحفك بصوتك ' + countAr(c.whole, 'surah') + '.' : 'كل سورة تسمّعها كاملة في تسجيل واحد وتُعتمد تلاوتها تدخل مصحفك.'}</p><a class="btn outline" href="#voiceMushaf">أفتح مصحفي بصوتي ←</a></section>`;
}
/* Build 13 (owner, 11 Nov 2026): the mushaf is of surahs. One approved recording of the whole surah puts it in; approved portions wait beside it. */
function voiceMushafPage() {
  const c = RQVoiceMushaf.collection(state, state.activeStudentId, mushaf);
  if (!c.available)
    return '<section class="card"><h1>مصحفي بصوتي</h1><p>تعذر تحميل مرجع المصحف. أعد فتح التطبيق قبل عرض التغطية.</p></section>';
  const latestOf = x => Math.max(...[...x.clips, ...x.portions].map(k => Date.parse(k.approvedAt))),
    s =
      c.surahs.find(s => s.id === voiceMushafSurah) ||
      c.surahs.filter(x => x.clips.length).sort((a, b) => latestOf(b) - latestOf(a))[0] ||
      c.surahs.filter(x => x.portions.length).sort((a, b) => latestOf(b) - latestOf(a))[0] ||
      c.surahs.find(s => s.id === 112) ||
      c.surahs[0],
    rows = voiceRows(s),
    others = s.clips.some(c => c.tier === 'mujaz' || c.tier === 'signed'),
    adult = !isChildView(),
    player = `<audio id="voiceMushafPlayer" controls hidden preload="none" data-private-audio="1" data-voice-mushaf="1" data-timing-kind="submission"></audio><p id="voiceMushafStatus" role="status">اختر تسجيلًا للاستماع.</p>`,
    stamp = r =>
      `${esc(kindNames[r.kind])} · تاريخ التسجيل ${esc(r.recordedAt.slice(0, 10))} · اعتماد الملف ${esc(r.approvedAt.slice(0, 10))}`;
  voiceMushafSurah = s.id; /* the bindings play the surah the page shows */
  /* build 26: «مصحفي» is the child's door to what he holds: his garden, then his surahs in his voice */
  return `${isChildView() && typeof gardenMarkup === 'function' ? gardenMarkup() : ''}<section class="voice-mushaf-page"><div class="section-title"><div><span class="badge">سوري المعتمدة بصوتي</span><h1>مصحفي بصوتي</h1><p>${esc(student().name)} · سورة بعد سورة</p></div></div><section class="card"><p>مصحفك يُبنى سورةً سورة: السورة تدخله حين تسمّعها كاملة في تسجيل واحد وتُعتمد تلاوتها صحيحة، وعليها من اعتمدها.</p>${voiceTiersLine(c)}<p class="muted" id="voiceCount">${c.whole ? `في مصحفك ${countAr(c.whole, 'surah')} من سور جزأي تبارك وعمّ الثماني والأربعين.` : 'يبدأ مصحفك بأول سورة كاملة معتمدة.'} هذا وصف للتسجيلات بتاريخ اعتمادها؛ متابعة الحفظ اليوم تبقى مع المشرف.</p><label class="field">اختر السورة<select id="voiceMushafSurah">${c.surahs.map(x => `<option value="${x.id}" ${x.id === s.id ? 'selected' : ''}>${esc(x.name)}${x.clips.length ? ' ✓' : x.portions.length ? ' · مقاطع تنتظر' : ''}</option>`).join('')}</select></label><h2>سورة ${esc(s.name)}</h2><p id="voiceSurahState">${s.clips.length ? '✧ هذه السورة في مصحفك بصوتك: تسجيل واحد كامل معتمد.' : s.portions.length ? 'لم تدخل مصحفك بعد: تدخله حين تسجّلها كاملة في تسجيل واحد وتُعتمد تلاوتها. مقاطعها المعتمدة محفوظة أدناه.' : 'تدخل مصحفك حين تسجّلها كاملة في تسجيل واحد وتُعتمد تلاوتها.'}</p>${s.pending || s.partial ? `<p class="note">${s.pending ? fmt(s.pending) + ' تقييمًا يحتاج تأكيد المعلم لصلاحية الملف الصوتي للمصحف. ' : ''}${s.partial ? fmt(s.partial) + ' مقطعًا بحدود كلمات جزئية لا يُعرض هنا.' : ''}</p>` : ''}</section><section class="card"><h2>أستمع إلى صوتي</h2><p class="muted">نحافظ على كل ملف كما سجّلته. لا قص آلي ولا دمج.</p>${s.clips.length ? `<label class="field check"><input type="checkbox" id="voiceTeacherOnly"${voiceTeacherOnly ? ' checked' : ''}> المعتمد من معلم أو شيخ مجاز فقط${others ? '' : ' (لا شيء منه في هذه السورة بعد)'}</label>` : ''}${rows.length || s.portions.length || s.clips.length ? player : ''}${rows.length ? `<div class="actions"><button class="btn" id="voicePlayAll">▶ أستمع إلى السورة</button><button class="btn outline" id="voiceStop">إيقاف</button></div><ol class="voice-mushaf-tracks">${rows.map((r, i) => `<li><button class="btn outline" data-voice-track="${i}">▶ سورة ${esc(s.name)} كاملة · الآيات ${fmt(r.from)}–${fmt(r.to)}</button><p class="voice-approval tier-${r.tier}">${voiceApproval(r)}</p><p class="muted">${stamp(r)}</p>${adult ? `<button type="button" class="btn outline" data-voice-export="${i}">↓ احفظه ملفًا صوتيًا</button>${r.tier === 'signed' ? `<details><summary>مرجع اعتماد التسجيل</summary><p class="muted">بصمة مفتاح المعلم: ${esc(r.fingerprint || 'غير متاحة')}<br>مرجع التقييم: ${esc(r.reviewId)}</p></details>` : ''}` : ''}</li>`).join('')}</ol>${adult ? '<div id="voiceExportBox" class="actions"></div><p class="muted">الملف الصوتي يُفتح في أي مشغّل، خارج التطبيق وبلا تشفير: احفظه حيث تحفظ صور الأسرة. ملف لكل سورة كما سُجّلت، بلا دمج.</p>' : ''}` : voiceTeacherOnly && s.clips.length ? '<p>لا تسجيل كامل لهذه السورة اعتمده معلم أو شيخ مجاز بعد. أزل الاختيار لتسمع بقية التسجيلات.</p>' : '<p>ستظهر السورة هنا بعد اعتماد تسجيلها الكامل. محاولاتك محفوظة في سجل التعلم.</p>'}${
    s.clips.length > 1
      ? `<details><summary>تسجيلاتي الكاملة المعتمدة الأخرى لهذه السورة (${fmt(s.clips.length)})</summary><p>النسخ السابقة باقية. المسموع في المصحف هو الأعلى اعتمادًا ثم الأحدث.</p>${s.clips
          .slice(0, 100)
          .map(
            r =>
              `<p><button class="btn outline" data-voice-version="${esc(r.submissionId)}">▶ السورة كاملة · ${esc(r.recordedAt.slice(0, 10))}</button> <span class="muted">${voiceApproval(r)}</span></p>`
          )
          .join('')}</details>`
      : ''
  }${
    s.portions.length
      ? `<details id="voicePortions"${s.clips.length ? '' : ' open'}><summary>مقاطع معتمدة ${s.clips.length ? 'من هذه السورة' : 'تنتظر تسجيل السورة كاملة'} (${fmt(s.portions.length)})</summary><p class="muted">تلاوتها معتمدة وهي محفوظة، وليست من المصحف: المصحف سور كاملة.</p>${s.portions
          .slice(0, 100)
          .map(
            r =>
              `<p><button class="btn outline" data-voice-version="${esc(r.submissionId)}">▶ الآيات ${fmt(r.from)}–${fmt(r.to)} · ${esc(r.recordedAt.slice(0, 10))}</button> <span class="muted">${voiceApproval(r)}</span></p>`
          )
          .join('')}</details>`
      : ''
  }</section><section class="note"><strong>يحفظه الكبار بأمان</strong><p>مصحفك خاص بالطالب والحساب الحالي. النسخة الاحتياطية تحفظ التسجيلات وأحكامها؛ اعتماد المعلم الموقّع يلزمه بعد النقل توثيق بطاقته على الجهاز الآخر. لا مشاركة أو نشر تلقائي لصوت الطفل. الاعتماد قابل للمراجعة: حكم أحدث يخرج التسجيل من المصحف دون حذف المحاولة الأصلية.</p><a href="#follow">سجل المحاولات ورسائل المعلم ←</a></section></section>`;
}
function bindVoiceMushaf() {
  const player = $('#voiceMushafPlayer');
  $('#voiceMushafSurah')?.addEventListener('change', e => {
    voiceMushafSurah = +e.target.value;
    voiceMushafRun++;
    render();
  });
  $('#voiceTeacherOnly')?.addEventListener('change', e => {
    voiceTeacherOnly = e.target.checked;
    voiceMushafRun++;
    render();
  });
  if (!player) return;
  const sid = state.activeStudentId,
    chapter = RQVoiceMushaf.collection(state, sid, mushaf).surahs.find(s => s.id === voiceMushafSurah),
    tracks = chapter ? voiceRows(chapter) : [];
  let position = -1,
    continuous = false,
    activeRun = ++voiceMushafRun;
  const current = run => run === voiceMushafRun && sid === state.activeStudentId && player.isConnected && !accountLeaving;
  const play = async (id, index = -1, all = false) => {
    const run = ++voiceMushafRun;
    activeRun = run;
    try {
      await stopAllMedia(true);
      if (!current(run)) return;
      if (!RQVoiceMushaf.eligible(state, sid, mushaf, id)) throw Error('تغيّر اعتماد هذا التسجيل؛ أعد فتح المصحف.');
      position = index;
      continuous = all;
      player.dataset.timingId = id;
      await preparePrivateAudio(player);
      if (!current(run) || !RQVoiceMushaf.eligible(state, sid, mushaf, id)) return;
      await player.play();
      $('#voiceMushafStatus').textContent = 'تستمع إلى تسجيلك المعتمد. أوقفه متى شئت.';
    } catch (e) {
      if (current(run)) {
        continuous = false;
        $('#voiceMushafStatus').textContent = e.message || 'اضغط تشغيل في المشغّل للاستماع.';
      }
    }
  };
  player.onended = () => {
    if (!current(activeRun) || !continuous) return;
    const a = tracks[position],
      b = tracks[position + 1];
    if (!b) {
      continuous = false;
      $('#voiceMushafStatus').textContent = 'اكتملت السورة. بارك الله في جهدك.';
      return;
    }
    if (a.to + 1 !== b.from) {
      continuous = false;
      $('#voiceMushafStatus').textContent = 'هنا فراغ ينتظر تسجيلًا معتمدًا؛ اختر المقطع التالي عندما تريد.';
      return;
    }
    void play(b.submissionId, position + 1, true);
  };
  player.addEventListener('play', () => {
    if (!current(activeRun) || !RQVoiceMushaf.eligible(state, sid, mushaf, player.dataset.timingId)) {
      player.pause();
      player.removeAttribute('src');
    }
  });
  if ($('#voicePlayAll'))
    $('#voicePlayAll').onclick = () => {
      if (tracks.length) void play(tracks[0].submissionId, 0, true);
    };
  if ($('#voiceStop'))
    $('#voiceStop').onclick = () => {
      continuous = false;
      voiceMushafRun++;
      void stopAllMedia(true);
      $('#voiceMushafStatus').textContent = 'توقف الاستماع. اختر مقطعًا متى أردت.';
      activeRun = voiceMushafRun;
    };
  document.querySelectorAll('[data-voice-track]').forEach(
    b =>
      (b.onclick = () => {
        const i = +b.dataset.voiceTrack;
        void play(tracks[i].submissionId, i, false);
      })
  );
  document.querySelectorAll('[data-voice-version]').forEach(b => (b.onclick = () => void play(b.dataset.voiceVersion)));
  document.querySelectorAll('[data-voice-export]').forEach(
    b =>
      (b.onclick = async () => {
        b.disabled = true;
        try {
          await exportVoiceClip(chapter, tracks[+b.dataset.voiceExport]);
        } catch (e) {
          toast(e.message || 'تعذر تجهيز الملف الصوتي.');
        } finally {
          if (b.isConnected) b.disabled = false;
        }
      })
  );
}
/* Build 9: the voice mushaf may leave the app as ordinary audio files — one file for each approved recording, exactly as recorded (no cut, no merge),
   so the family can keep it where it keeps its photographs. Adults only; nothing is sent anywhere. */
const VOICE_EXT = {
  'audio/mp4': 'm4a',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/mpeg': 'mp3',
  'audio/aac': 'm4a'
};
function voiceFileName(surahId, clip, mime) {
  const ext = VOICE_EXT[String(mime).split(';')[0].trim().toLowerCase()] || 'webm',
    pad = (n, w) => String(n).padStart(w, '0');
  return `rafiq-voice-${pad(surahId, 3)}-${pad(clip.from, 3)}-${pad(clip.to, 3)}-${clip.recordedAt.slice(0, 10).replace(/-/g, '')}.${ext}`;
}
async function exportVoiceClip(chapter, clip) {
  requireAdult();
  const sid = state.activeStudentId;
  if (!chapter || !clip || !RQVoiceMushaf.eligible(state, sid, mushaf, clip.submissionId))
    throw Error('تغيّر اعتماد هذا التسجيل؛ أعد فتح المصحف.');
  const event = state.events.find(e => e.id === clip.submissionId && e.type === 'submission' && e.studentId === sid);
  if (!event) throw Error('التسجيل غير متاح للطالب الحالي.');
  const audio = (await RQStorage.resolveEvent(db, event)).payload.audio,
    m = typeof audio === 'string' ? /^data:(audio\/[^;,]+)[^,]*;base64,(.*)$/s.exec(audio) : null;
  if (!m) throw Error('تعذر تجهيز هذا التسجيل.');
  const bin = atob(m[2]),
    bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  offerDownload(new Blob([bytes], { type: m[1] }), voiceFileName(chapter.id, clip, m[1]), '#voiceExportBox');
  $('#voiceExportBox')?.scrollIntoView({ block: 'nearest' });
}
