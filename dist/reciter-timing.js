'use strict';
/* Awsi word timing (owner decisions, 9 Nov 2026): the words are timed by tapping each word as it is heard, ayah by ayah, at a chosen speed.
   Adults keep the shared timing (with nudges and a precise start/end fallback); a child segments ayat himself in his own activity, watches the
   lights on his own taps and saves his draft; an adult reviews it and approves it, and it becomes the shared timing with the child's name. */
async function awsiManifest() {
  return RQSegments.validate(
    window.RQEmbeddedReciterSegments?.['awsi-surah'] || (await fetch('data/awsi-ayah-segments.json').then(r => r.json())),
    surahs,
    mushaf
  );
}
// A07 (0.43): the encrypted store reports an undecodable row by aborting the transaction, not the request; settle once on either.
function awsiRowRead(k) {
  return new Promise((ok, no) => {
    let done = false;
    const settle = (f, v) => {
      if (!done) {
        done = true;
        f(v);
      }
    };
    try {
      const tx = db.transaction('data'),
        r = tx.objectStore('data').get(k);
      r.onsuccess = () => settle(ok, r.result);
      r.onerror = () => settle(no, r.error || Error('تعذر قراءة توقيت الكلمات.'));
      tx.onabort = () => settle(no, tx.error || Error('تعذر قراءة توقيت الكلمات؛ تُتابَع الآية كاملة.'));
      tx.onerror = () => settle(no, tx.error || Error('تعذر قراءة توقيت الكلمات.'));
    } catch (error) {
      settle(no, error);
    }
  });
}
function reciterTimingRead(s, a) {
  return awsiRowRead(RQReciterTiming.key(s, a));
}
function awsiRowPut(k, value) {
  return new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite');
    tx.objectStore('data').put(value, k);
    tx.oncomplete = ok;
    tx.onabort = () => no(tx.error || Error('تعذر الحفظ.'));
    tx.onerror = () => {};
  });
}
function awsiKeys(prefix) {
  return new Promise((ok, no) => {
    try {
      const r = db.transaction('data').objectStore('data').getAllKeys();
      r.onsuccess = () => ok((r.result || []).filter(k => typeof k === 'string' && k.startsWith(prefix)));
      r.onerror = () => no(r.error);
    } catch (e) {
      no(e);
    }
  });
}
async function reciterTimingSave(value, manifest, ticket) {
  const clean = RQReciterTiming.validate(value, mushaf, manifest);
  checkAdultTicket(ticket);
  await awsiRowPut(RQReciterTiming.key(clean.surah, clean.ayah), clean);
  return clean;
}
/* Children's segmentations, checked against their keys; damaged rows are left out of the lists. */
async function awsiChildRows(sid = null) {
  const manifest = await awsiManifest(),
    out = [];
  for (const k of await awsiKeys(sid ? `awsi-child:${sid}:` : 'awsi-child:')) {
    try {
      const v = RQReciterTiming.checkRow(k, await awsiRowRead(k), mushaf, manifest);
      if (state.students.some(p => p.id === v.studentId)) out.push(v);
    } catch {}
  }
  return out.sort((x, y) => x.surah - y.surah || x.ayah - y.ayah);
}
async function awsiSharedOf(s, a, manifest) {
  try {
    const v = await reciterTimingRead(s, a);
    return v ? RQReciterTiming.validate(v, mushaf, manifest) : null;
  } catch {
    return null;
  }
}
async function awsiPrepare(s, a) {
  const manifest = await awsiManifest(),
    r = manifest.surahs[s],
    clip = r?.verses.find(v => v[0] === a);
  if (!clip) throw Error('اختر آية صحيحة.');
  const record = await clipGet(A.key(s, 0, 'awsi-surah'));
  if (!record?.blob)
    throw Error(
      isChildView()
        ? 'صوت الشيخ العوسي لهذه السورة غير موجود على الجهاز؛ اطلب من الكبار تنزيله.'
        : 'اختر العوسي ونزّل السورة أو استورد ملفها المطابق أولًا.'
    );
  if (record.blob.size !== r.bytes || RQTiming.md5(await record.blob.arrayBuffer()) !== r.md5)
    throw Error('الصوت لا يطابق نسخة توقيت العوسي.');
  return { s, a, manifest, r, clip, words: RQReciterTiming.wordsOf(mushaf, s, a), blob: record.blob };
}
/* Loudness of the ayah, for moving each tap to the nearest pause; without it the taps (less the reaction time) are used as they are. */
let awsiDecoded = null;
async function awsiEnvelope(ctx) {
  try {
    if (awsiDecoded?.key !== ctx.r.md5) {
      const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!AC) return null;
      awsiDecoded = { key: ctx.r.md5, buffer: await new AC(1, 1, 44100).decodeAudioData(await ctx.blob.arrayBuffer()) };
    }
    const b = awsiDecoded.buffer,
      sr = b.sampleRate,
      from = Math.max(0, Math.floor((ctx.clip[1] / 1000) * sr)),
      to = Math.min(b.length, Math.ceil((ctx.clip[2] / 1000) * sr));
    if (to - from < sr / 10) return null;
    return { ...RQReciterTiming.envelope(b.getChannelData(0).subarray(from, to), sr, 10), offsetMs: ctx.clip[1] };
  } catch {
    return null;
  }
}
/* The tap panel shared by the adults' workshop and the child's activity. */
function awsiTapPanel(host, ctx, { child = false, initial = null, onChange = () => {} } = {}) {
  const { clip, words } = ctx,
    url = URL.createObjectURL(ctx.blob);
  let taps = [],
    segments = initial ? initial.map(x => x.slice()) : null,
    mode = 'idle',
    tapRate = 1,
    env = null,
    stopAt = clip[2];
  awsiEnvelope(ctx).then(e => (env = e));
  host.innerHTML = `<audio data-awsi-player src="${url}" preload="auto"></audio><p class="muted">${child ? 'اضغط على كل كلمة حين تسمع الشيخ يبدأ بها. كل ضغطة تبدأ كلمتها وتُنهي الكلمة التي قبلها.' : 'اضغط الكلمة نفسها لحظة بدء الشيخ بها؛ كل ضغطة تبدأ كلمتها وتُنهي السابقة. يُطرح زمن ردّ الفعل ويُقرَّب الحد إلى أقرب سكتة قريبة.'}</p><label class="field">السرعة<select data-awsi-speed><option value="1">عادية</option><option value="0.75" selected>أبطأ قليلًا</option><option value="0.5">بطيئة</option></select></label><div class="awsi-words">${words.map(w => `<button type="button" class="awsi-word" data-awsi-tap="${w[0]}">${esc(w[4])}</button>`).join(' ')}</div><div class="actions"><button type="button" class="btn" data-awsi-listen>▶ ${child ? 'أستمع وأضغط' : 'استمع واضغط الكلمات'}</button><button type="button" class="btn outline" data-awsi-watch${segments ? '' : ' disabled'}>✧ ${child ? 'أشاهد الأضواء' : 'شاهد الأضواء'}</button><button type="button" class="btn outline" data-awsi-stop>■ إيقاف</button></div><p role="status" class="awsi-status"></p>`;
  const q = x => host.querySelector(x),
    player = q('[data-awsi-player]'),
    status = q('.awsi-status'),
    btns = [...host.querySelectorAll('[data-awsi-tap]')],
    watchBtn = q('[data-awsi-watch]');
  const light = id => btns.forEach(b => b.classList.toggle('awsi-lit', +b.dataset.awsiTap === id));
  const stop = () => {
    player.pause();
    mode = 'idle';
    light(null);
  };
  const finish = () => {
    const res = RQReciterTiming.fromTaps({ words, taps, clip, rate: tapRate, env });
    btns.forEach(b => b.classList.remove('awsi-missed'));
    if (!res.segments) {
      for (const id of [...res.missing, ...res.disorder]) btns.find(b => +b.dataset.awsiTap === id)?.classList.add('awsi-missed');
      status.textContent = res.missing.length
        ? child
          ? `فاتتك ${arabicDigits(res.missing.length)} من الكلمات (الملوّنة). لا بأس، أعد الاستماع والضغط.`
          : `لم تُضغط ${fmt(res.missing.length)} من الكلمات؛ أعد المحاولة.`
        : child
          ? 'بعض الضغطات جاءت قبل الكلمة التي قبلها. أعد المحاولة على مهلك.'
          : 'ضغطات خارج ترتيب القراءة؛ أعد المحاولة.';
      return;
    }
    segments = res.segments;
    watchBtn.disabled = false;
    status.textContent = child ? '✧ أحسنت! شاهد الأضواء على تقسيمك.' : 'جُهّز التقسيم؛ شاهد الأضواء وراجعه.';
    onChange(segments);
  };
  const tick = () => {
    if (mode === 'idle') return;
    const ms = player.currentTime * 1000;
    if (mode === 'watch' && segments) {
      const seg = segments.find(x => ms >= x[1] && ms < x[2]);
      light(seg ? seg[0] : null);
    }
    if (ms >= stopAt || player.ended) {
      const was = mode;
      stop();
      if (was === 'tap') finish();
      return;
    }
    requestAnimationFrame(tick);
  };
  const play = (m, from = clip[1], to = clip[2]) => {
    stop();
    mode = m;
    stopAt = to;
    player.playbackRate = m === 'tap' ? (tapRate = +q('[data-awsi-speed]').value) : +q('[data-awsi-speed]').value;
    player.currentTime = from / 1000;
    player.play().then(
      () => requestAnimationFrame(tick),
      () => {
        mode = 'idle';
        status.textContent = 'تعذر تشغيل الصوت.';
      }
    );
  };
  const tap = id => {
    if (mode !== 'tap') return;
    taps.push([id, player.currentTime * 1000]);
    const b = btns.find(x => +x.dataset.awsiTap === id);
    b.classList.add('awsi-tapped');
    b.classList.remove('awsi-missed');
  };
  btns.forEach(b => {
    const id = +b.dataset.awsiTap;
    b.onpointerdown = e => {
      if (mode === 'tap') {
        e.preventDefault();
        tap(id);
      }
    };
    b.onclick = e => {
      if (mode === 'tap') {
        if (e.detail === 0) tap(id);
        return;
      }
      const seg = segments?.find(x => x[0] === id);
      if (seg) play('watch', seg[1], seg[2]);
    };
  });
  q('[data-awsi-listen]').onclick = () => {
    taps = [];
    btns.forEach(b => b.classList.remove('awsi-tapped', 'awsi-missed'));
    status.textContent = child ? 'استمع… واضغط كل كلمة حين يبدأ بها الشيخ.' : 'جارٍ الاستماع؛ اضغط كل كلمة عند بدايتها.';
    play('tap');
  };
  watchBtn.onclick = () => {
    if (segments) play('watch');
  };
  q('[data-awsi-stop]').onclick = () => {
    const was = mode;
    stop();
    if (was === 'tap' && taps.length) finish();
  };
  return {
    get segments() {
      return segments;
    },
    set(next) {
      segments = next.map(x => x.slice());
      watchBtn.disabled = false;
    },
    play,
    stop,
    get position() {
      return Math.round(player.currentTime * 1000);
    },
    destroy() {
      stop();
      URL.revokeObjectURL(url);
    }
  };
}
const awsiValue = (ctx, segments, extra) => ({
  format: 'rafiq-reciter-word-timing',
  version: 1,
  reciter: 'awsi-surah',
  edition: mushaf.metadata.edition,
  surah: ctx.s,
  ayah: ctx.a,
  audioMd5: ctx.r.md5,
  audioBytes: ctx.r.bytes,
  segments,
  ...extra
});
function bindReciterTiming() {
  if (isChildView()) {
    if (page === 'home') bindChildAwsi();
    return;
  }
  if (page !== 'audio') return;
  $('#main').insertAdjacentHTML(
    'beforeend',
    `<section class="card"><h2>ورشة توقيت كلمات العوسي</h2><p>للكبار: اضغط كل كلمة من الآية لحظة سماعها من ملف العوسي المنزّل المطابق، ثم شاهد الأضواء وصحّح ما يلزم. لا نوزع زمن الآية بالتساوي ولا نعدّه توقيتًا صحيحًا قبل مراجعته.</p><label class="field">الآية<input id="awsiTimingAyah" type="number" min="1" max="${surahs.find(s => s.id === readerSurah).count}" value="${readerFrom}"></label><button class="btn" id="openAwsiTiming">فتح ورشة الآية</button><label class="field">استيراد توقيت آية<input id="awsiTimingImport" type="file" accept=".rqrecitertiming,application/json"></label><p class="muted">هذه التوقيتات محفوظة في الحساب وتنتقل مع النسخة الاحتياطية. لا يثبت الملف هوية القارئ أو مراجعة المختص.</p><p role="status" id="awsiWorkshopStatus"></p></section><section class="card"><h2>تقسيمات الأطفال للعوسي</h2><p class="muted">يقسّم الطفل الآية بنفسه في نشاطه. راجع تقسيمه وصحّحه ثم اعتمده؛ يصبح توقيت العوسي المشترك مع اسمه.</p><div id="awsiChildList">جارٍ القراءة…</div></section>`
  );
  $('#openAwsiTiming').onclick = () => openAwsiTiming(readerSurah, +$('#awsiTimingAyah').value).catch(e => toast(e.message));
  $('#awsiTimingImport').onchange = async e => {
    try {
      const ticket = requireAdult(),
        f = e.target.files[0];
      e.target.value = '';
      if (!f || f.size > 128 * 1024) throw Error('اختر ملف توقيت صغيرًا لا يتجاوز ١٢٨ كيلوبايت.');
      const manifest = await awsiManifest(),
        v = RQReciterTiming.validate(JSON.parse(await f.text()), mushaf, manifest);
      const dialog = $('#manualTimingDialog');
      dialog.innerHTML = `<h2>استيراد توقيت العوسي</h2><p>سورة ${esc(surahs.find(s => s.id === v.surah).name)}، آية ${fmt(v.ayah)}. سيُحفظ بدل توقيت هذه الآية المحلي إن وجد. الملف لا يتضمن الصوت ولا يثبت دقة التوقيت؛ راجعه بالاستماع.</p><button class="btn" id="confirmReciterTiming">تأكيد الاستيراد</button><button class="btn outline" id="cancelReciterTiming">إلغاء</button>`;
      dialog.showModal();
      $('#cancelReciterTiming').onclick = () => dialog.close();
      $('#confirmReciterTiming').onclick = async () => {
        try {
          await reciterTimingSave(v, manifest, ticket);
          dialog.close();
          toast('حُفظ توقيت الآية؛ راجعه بالاستماع.');
        } catch (err) {
          toast(err.message);
        }
      };
    } catch (err) {
      toast(err.message);
    }
  };
  const token = ++awsiListToken;
  (async () => {
    const manifest = await awsiManifest(),
      rows = await awsiChildRows(),
      box = $('#awsiChildList');
    if (token !== awsiListToken || !box) return;
    const shared = new Map();
    for (const v of rows) shared.set(v.surah + ':' + v.ayah, await awsiSharedOf(v.surah, v.ayah, manifest));
    if (token !== awsiListToken) return;
    box.innerHTML = rows.length
      ? `<ul class="awsi-child-rows">${rows
          .map(v => {
            const sh = shared.get(v.surah + ':' + v.ayah),
              mine = RQReciterTiming.approvalOf(sh, v),
              name = state.students.find(p => p.id === v.studentId).name;
            return `<li><strong>${esc(name)}</strong> · سورة ${esc(surahs.find(s => s.id === v.surah).name)} · آية ${fmt(v.ayah)} · ${mine === 'approved' ? '✓ معتمد' : mine === 'earlier' ? 'تقسيمه السابق هو المعتمد؛ هذا ينتظر المراجعة' : sh ? 'لهذه الآية توقيت مشترك آخر' : 'ينتظر المراجعة'} <button class="btn outline" data-awsi-review="${esc(v.studentId)}:${v.surah}:${v.ayah}">راجع واعتمد</button></li>`;
          })
          .join('')}</ul>`
      : '<p class="muted">لم يقسّم الأطفال آيات بعد.</p>';
    box.querySelectorAll('[data-awsi-review]').forEach(
      b =>
        (b.onclick = () => {
          const [sid, s, a] = b.dataset.awsiReview.split(':'),
            row = rows.find(v => v.studentId === sid && v.surah === +s && v.ayah === +a);
          openAwsiTiming(+s, +a, { fromChild: row }).catch(e => toast(e.message));
        })
    );
  })().catch(() => {
    const box = $('#awsiChildList');
    if (box) box.textContent = 'تعذرت قراءة تقسيمات الأطفال.';
  });
}
let awsiListToken = 0;
/* Review of build 5 (م13), build 7: the automatic timing was tried on synthetic sound only. Each time the adults correct a proposal and save it, the app
   counts the words whose start they moved by more than PROPOSAL_TOLERANCE ms; the workshop shows the running total, and a verdict once ten ayat are
   in: under a fifth of the words moved, the proposal saves time; over half, it costs time, and the adults may switch it off (kept on this device). */
const AWSI_SCORE = 'rq-awsi-proposal-score',
  AWSI_AUTO = 'rq-awsi-auto';
function awsiScore() {
  try {
    const v = JSON.parse(localStorage.getItem(AWSI_SCORE) || 'null');
    return v && Number.isInteger(v.ayat) && Number.isInteger(v.words) && Number.isInteger(v.moved) ? v : { ayat: 0, words: 0, moved: 0 };
  } catch {
    return { ayat: 0, words: 0, moved: 0 };
  }
}
function awsiScoreAdd(r) {
  if (!r) return;
  const v = awsiScore();
  try {
    localStorage.setItem(AWSI_SCORE, JSON.stringify({ ayat: v.ayat + 1, words: v.words + r.words, moved: v.moved + r.moved }));
  } catch {}
}
function awsiAutoOn() {
  try {
    return localStorage.getItem(AWSI_AUTO) !== '0';
  } catch {
    return true;
  }
}
function awsiScoreMarkup() {
  const v = awsiScore(),
    on = awsiAutoOn();
  if (!v.ayat)
    return `<p class="muted">يُحسب هنا كم كلمة تصحّح من الاقتراح الآلي، ليُعرف هل يوفّر وقتًا.${on ? '' : ' <button type="button" class="btn outline" id="awsiAutoToggle">أعد الاقتراح الآلي</button>'}</p>`;
  const share = v.moved / Math.max(1, v.words),
    pct = Math.round(share * 100),
    verdict =
      v.ayat < 10
        ? `يظهر الحكم بعد ${fmt(10)} آيات.`
        : share < 0.2
          ? 'الاقتراح يوفّر وقتًا.'
          : share > 0.5
            ? 'الاقتراح يكلّف أكثر مما يوفّر.'
            : 'الاقتراح يوفّر بعض الوقت.';
  return `<p class="muted">دقة الاقتراح الآلي حتى الآن: صحّحت ${fmt(v.moved)} من ${fmt(v.words)} كلمة (${fmt(pct)}٪) في ${fmt(v.ayat)} آية. ${verdict} <button type="button" class="btn outline" id="awsiAutoToggle">${on ? 'أوقف الاقتراح الآلي' : 'أعد الاقتراح الآلي'}</button></p>`;
}
document.addEventListener('click', e => {
  if (e.target?.id !== 'awsiAutoToggle') return;
  try {
    localStorage.setItem(AWSI_AUTO, awsiAutoOn() ? '0' : '1');
  } catch {}
  const box = document.getElementById('awsiAutoScore');
  if (box) box.innerHTML = awsiScoreMarkup();
});
async function openAwsiTiming(s, a, { fromChild = null } = {}) {
  const ticket = requireAdult();
  await stopAllMedia(true);
  const ctx = await awsiPrepare(s, a),
    { manifest, clip, words } = ctx,
    saved = await awsiSharedOf(s, a, manifest);
  checkAdultTicket(ticket);
  const childName = fromChild ? state.students.find(p => p.id === fromChild.studentId)?.name : null;
  if (fromChild && !childName) throw Error('لم يعد هذا الطفل في الحساب.');
  const dialog = $('#manualTimingDialog');
  dialog.innerHTML = `<h2>ورشة العوسي · سورة ${esc(surahs.find(x => x.id === s).name)} · آية ${fmt(a)}</h2>${fromChild ? `<p class="note">تقسيم ${esc(childName)}. شاهد الأضواء وصحّح ما يلزم ثم اعتمده؛ يصبح توقيت هذه الآية المشترك مع اسمه${saved ? '، بدل التوقيت المحفوظ لها' : ''}.</p>` : saved ? `<p class="muted">${saved.origin === 'child-approved' ? `التوقيت المحفوظ تقسيم ${esc(state.students.find(p => p.id === saved.by)?.name || 'طفل')} المعتمد.` : 'للآية توقيت محفوظ؛ يظهر أدناه.'}</p>` : ''}<div id="awsiPanel"></div><div class="actions"><button class="btn${fromChild || saved ? ' outline' : ''}" id="awsiAuto" type="button">✧ اقترح توقيتًا آليًا</button></div><p class="muted" id="awsiAutoNote">الاقتراح تقدير من الصوت وعدد الحروف، لا تعرّف على الكلمات: شاهد الأضواء، وصحّح بالأزرار أو أعد الضغط، ثم أكّد.</p><div id="awsiAutoScore" class="awsi-score"></div><h3>الكلمات</h3><ol id="awsiRows" class="awsi-rows"></ol><details><summary>ضبط دقيق ببداية ونهاية</summary><label class="field">الكلمة<select id="awsiPreciseWord">${words.map(w => `<option value="${w[0]}">${esc(w[4])}</option>`).join('')}</select></label><div class="form-grid"><label class="field">البداية بالثواني<input id="awsiStart" type="number" step="0.01"><button class="btn outline" id="awsiMarkStart">التقط البداية</button></label><label class="field">النهاية بالثواني<input id="awsiEnd" type="number" step="0.01"><button class="btn outline" id="awsiMarkEnd">التقط النهاية</button></label></div><button class="btn outline" id="awsiSet">ضع الحدّين للكلمة</button></details><label class="check"><input type="checkbox" id="awsiChecked"> راجعت حدود الكلمات بالاستماع لهذا الملف.</label><p id="awsiResult" role="status"></p><div class="actions"><button class="btn" id="awsiSave">${fromChild ? 'اعتمد تقسيم ' + esc(childName) : 'حفظ توقيت الآية'}</button><button class="btn outline" id="awsiExport">تجهيز ملف التوقيت</button><button class="btn outline" id="awsiClose">إغلاق</button></div><div id="awsiDownload"></div>`;
  dialog.showModal();
  const rows = () => {
    const segs = panel.segments;
    $('#awsiChecked').checked = false;
    $('#awsiRows').innerHTML = segs
      ? segs
          .map(
            (row, i) =>
              `<li>${esc(words[i][4])} · ${(row[1] / 1000).toFixed(2)}–${(row[2] / 1000).toFixed(2)} <button class="btn outline" data-awsi-nudge="${i}:-50" aria-label="قدّم البداية">−٠٫٠٥</button><button class="btn outline" data-awsi-nudge="${i}:50" aria-label="أخّر البداية">+٠٫٠٥</button><button class="btn outline" data-awsi-hear="${i}">استمع</button></li>`
          )
          .join('')
      : '<li class="muted">اضغط «استمع واضغط الكلمات» لتقسيم الآية.</li>';
    document.querySelectorAll('[data-awsi-nudge]').forEach(
      b =>
        (b.onclick = () => {
          const [i, d] = b.dataset.awsiNudge.split(':').map(Number);
          panel.set(RQReciterTiming.nudge(panel.segments, i, d, clip));
          rows();
          const r = panel.segments[i];
          panel.play('watch', r[1], r[2]);
        })
    );
    document.querySelectorAll('[data-awsi-hear]').forEach(
      b =>
        (b.onclick = () => {
          const r = panel.segments[+b.dataset.awsiHear];
          panel.play('watch', r[1], r[2]);
        })
    );
  };
  const panel = awsiTapPanel($('#awsiPanel'), ctx, { initial: fromChild?.segments || saved?.segments || null, onChange: rows });
  /* Owner decision (10 Nov 2026): the app proposes a first timing (RQReciterTiming.estimate) and the adults correct it. An ayah with no timing opens with the proposal. */
  let proposal = null;
  const propose = async () => {
    const env = await awsiEnvelope(ctx).catch(() => null),
      out = RQReciterTiming.estimate({ words, clip, env });
    if (!out.segments) return toast('تعذر اقتراح توقيت لهذه الآية؛ قسّمها بالضغط.');
    panel.stop();
    panel.set(out.segments);
    proposal = out.segments.map(x => x.slice());
    rows();
    $('#awsiAutoNote').textContent =
      `اقتراح آلي (${out.breaths > 1 ? fmt(out.breaths) + ' أنفاس' : 'نفَس واحد'}): شاهد الأضواء، وصحّح بالأزرار أو أعد الضغط، ثم أكّد. لم يُحفظ بعد.`;
  };
  $('#awsiAuto').onclick = () => void propose();
  if (!fromChild && !saved && awsiAutoOn()) void propose();
  $('#awsiAutoScore').innerHTML = awsiScoreMarkup();
  $('#awsiMarkStart').onclick = () => ($('#awsiStart').value = (panel.position / 1000).toFixed(2));
  $('#awsiMarkEnd').onclick = () => ($('#awsiEnd').value = (panel.position / 1000).toFixed(2));
  $('#awsiSet').onclick = () => {
    const i = words.findIndex(w => w[0] === +$('#awsiPreciseWord').value),
      start = Math.round(Number($('#awsiStart').value) * 1000),
      end = Math.round(Number($('#awsiEnd').value) * 1000);
    if (!panel.segments) return toast('قسّم الآية بالضغط أولًا، ثم اضبط الكلمة بدقة.');
    if (
      !$('#awsiStart').value ||
      !$('#awsiEnd').value ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < clip[1] ||
      end > clip[2] ||
      start >= end
    )
      return toast('حدد بداية ونهاية صحيحتين داخل الآية.');
    const segs = panel.segments.map(x => x.slice());
    segs[i][1] = start;
    segs[i][2] = end;
    if (i > 0 && segs[i - 1][2] > start) segs[i - 1][2] = start;
    if (i + 1 < segs.length && segs[i + 1][1] < end) segs[i + 1][1] = end;
    panel.set(segs);
    rows();
  };
  const value = () => {
    if (!panel.segments) throw Error('قسّم الآية أولًا.');
    if (!$('#awsiChecked').checked) throw Error('راجع حدود الكلمات بالاستماع ثم أكد المراجعة.');
    return RQReciterTiming.validate(
      awsiValue(
        ctx,
        panel.segments,
        fromChild
          ? {
              origin: 'child-approved',
              by: fromChild.studentId,
              approvedAt: new Date().toISOString(),
              corrected: JSON.stringify(panel.segments) !== JSON.stringify(fromChild.segments),
              source: fromChild.segments.map(x => x.slice()) /* N-A20-01: the child's segmentation this approval is for */
            }
          : { origin: 'adult-manual' }
      ),
      mushaf,
      manifest
    );
  };
  $('#awsiSave').onclick = async () => {
    try {
      const v = value();
      await reciterTimingSave(v, manifest, ticket);
      if (proposal && !fromChild) awsiScoreAdd(RQReciterTiming.proposalScore(proposal, v.segments));
      proposal = null;
      $('#awsiAutoScore').innerHTML = awsiScoreMarkup();
      $('#awsiResult').textContent = fromChild
        ? `اعتُمد تقسيم ${childName}؛ صار توقيت هذه الآية لكل الأطفال.`
        : 'حُفظ التوقيت؛ فعّل متابعة الكلمات عند تشغيل الآية.';
      const count = surahs.find(x => x.id === s).count;
      if (a < count && !$('#awsiNext')) {
        const next = document.createElement('button');
        next.type = 'button';
        next.className = 'btn';
        next.id = 'awsiNext';
        next.textContent = `الآية ${fmt(a + 1)} ←`;
        next.onclick = () => {
          dialog.close();
          openAwsiTiming(s, a + 1).catch(e => toast(e.message));
        };
        $('#awsiSave').after(' ', next);
      }
      if (page === 'audio') render();
    } catch (e) {
      toast(e.message);
    }
  };
  $('#awsiExport').onclick = () => {
    try {
      offerDownload(
        new Blob([JSON.stringify(value())], { type: 'application/json' }),
        `rafiq-awsi-${s}-${a}.rqrecitertiming`,
        '#awsiDownload'
      );
    } catch (e) {
      toast(e.message);
    }
  };
  $('#awsiClose').onclick = () => dialog.close();
  dialog.onclose = () => {
    panel.destroy();
    dialog.innerHTML = '';
  };
  rows();
}
/* The child's activity «قسّم آية مع العوسي» on his own page. */
function childAwsiMarkup() {
  if (!isChildView() || !mushaf) return '';
  const a = assignment(),
    cur = surahs.find(x => x.name === a.surah) || surahs.find(x => x.id === 114);
  return `<section class="card child-awsi"><h2>✧ قسّم آية مع العوسي</h2><p>استمع للشيخ العوسي، واضغط كل كلمة حين يبدأ بها، ثم شاهد الأضواء تمشي على تقسيمك. نشاط استماع اختياري؛ يراه الكبار، وقد يعتمدون تقسيمك.</p><div class="form-grid"><label class="field">السورة<select id="childAwsiSurah">${RQJourney.AUTO_ORDER.map(
    id => surahs.find(x => x.id === id)
  )
    .filter(Boolean)
    .map(s => `<option value="${s.id}"${s.id === cur.id ? ' selected' : ''}>${esc(s.name)}</option>`)
    .join(
      ''
    )}</select></label><label class="field">الآية<select id="childAwsiAyah"></select></label></div><button class="btn" id="childAwsiOpen">أبدأ التقسيم</button><h3>آيات قسّمتُها</h3><div id="childAwsiList" class="muted">…</div></section>`;
}
function bindChildAwsi() {
  const sel = $('#childAwsiSurah');
  if (!sel) return;
  const fill = () => {
    const s = surahs.find(x => x.id === +sel.value);
    $('#childAwsiAyah').innerHTML = Array.from(
      { length: s.count },
      (_, i) => `<option value="${i + 1}">${arabicDigits(i + 1)}</option>`
    ).join('');
  };
  sel.onchange = fill;
  fill();
  $('#childAwsiOpen').onclick = () => openChildAwsi(+sel.value, +$('#childAwsiAyah').value).catch(e => toast(e.message));
  childAwsiList();
}
async function childAwsiList() {
  const sid = state.activeStudentId,
    box = $('#childAwsiList');
  if (!box) return;
  try {
    const manifest = await awsiManifest(),
      rows = await awsiChildRows(sid),
      marks = [];
    for (const v of rows) {
      const sh = await awsiSharedOf(v.surah, v.ayah, manifest);
      marks.push(RQReciterTiming.approvalOf(sh, v));
    }
    if (sid !== state.activeStudentId || !box.isConnected) return;
    box.classList.remove('muted');
    box.innerHTML = rows.length
      ? `<ul class="awsi-mine">${rows.map((v, i) => `<li><button class="btn outline" data-child-awsi="${v.surah}:${v.ayah}">سورة ${esc(surahs.find(s => s.id === v.surah).name)} · آية ${arabicDigits(v.ayah)}</button> ${marks[i] === 'approved' ? '<span class="badge">✓ اعتمدها الكبار</span>' : marks[i] === 'earlier' ? '<span class="muted">نسختك السابقة معتمدة؛ الجديدة تنتظر الكبار</span>' : '<span class="muted">تنتظر الكبار</span>'}</li>`).join('')}</ul>`
      : 'لم تقسّم آيات بعد. ابدأ بآية قصيرة!';
    box.querySelectorAll('[data-child-awsi]').forEach(
      b =>
        (b.onclick = () => {
          const [s, a] = b.dataset.childAwsi.split(':').map(Number);
          openChildAwsi(s, a).catch(e => toast(e.message));
        })
    );
  } catch {
    box.textContent = 'تعذرت قراءة تقسيماتك.';
  }
}
async function openChildAwsi(s, a) {
  const sid = state.activeStudentId;
  await stopAllMedia(true);
  const ctx = await awsiPrepare(s, a),
    { manifest } = ctx;
  let mine = null;
  try {
    const k = RQReciterTiming.childKey(sid, s, a),
      v = await awsiRowRead(k);
    mine = v ? RQReciterTiming.checkRow(k, v, mushaf, manifest) : null;
  } catch {}
  const shared = await awsiSharedOf(s, a, manifest);
  const dialog = $('#manualTimingDialog');
  dialog.innerHTML = `<h2>قسّم الآية ${arabicDigits(a)} من سورة ${esc(surahs.find(x => x.id === s).name)}</h2>${mine ? '<p class="muted">هذا تقسيمك المحفوظ. تستطيع أن تعيده متى شئت.</p>' : ''}<div id="childAwsiPanel"></div><p id="childAwsiResult" role="status"></p><div class="actions"><button class="btn" id="childAwsiSave" ${mine ? '' : 'disabled'}>✓ أحفظ تقسيمي</button><button class="btn outline" id="childAwsiClose">إغلاق</button></div>`;
  dialog.showModal();
  const panel = awsiTapPanel($('#childAwsiPanel'), ctx, {
    child: true,
    initial: mine?.segments || null,
    onChange: () => {
      $('#childAwsiSave').disabled = false;
      $('#childAwsiResult').textContent = '';
    }
  });
  $('#childAwsiSave').onclick = async e => {
    e.currentTarget.disabled = true;
    try {
      if (state.activeStudentId !== sid) throw Error('تغيّر الطالب؛ أعد فتح النشاط.');
      const clean = RQReciterTiming.validateChild(
        awsiValue(ctx, panel.segments, { origin: 'child', studentId: sid, createdAt: new Date().toISOString() }),
        mushaf,
        manifest
      );
      await awsiRowPut(RQReciterTiming.childKey(sid, s, a), clean);
      const near = shared ? RQReciterTiming.compare(clean.segments, shared.segments) : null;
      $('#childAwsiResult').textContent =
        '✧ حُفظ تقسيمك! ' +
        (RQReciterTiming.approvalOf(shared, clean) === 'approved' ? 'هذا هو التقسيم الذي اعتمده الكبار.' : 'سيراجعه الكبار.') +
        (near ? ` اقتربتَ من التوقيت المشترك في ${arabicDigits(near.close)} من ${arabicDigits(near.total)} كلمات.` : '');
      childAwsiList();
    } catch (err) {
      toast(err.message);
      e.currentTarget.disabled = false;
    }
  };
  $('#childAwsiClose').onclick = () => dialog.close();
  dialog.onclose = () => {
    panel.destroy();
    dialog.innerHTML = '';
  };
}
