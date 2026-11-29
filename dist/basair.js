/* بصائر (البناء 34، قرارات المربي 29 نوفمبر 2026): قسم في رفيق القرآن لمعاني ما يحفظه الطفل، من «تفسير العشر الأخير».
   - يعمل على جهاز مربوط بلوحة المعلمة: المقاطع هي مقاطع الطفل من اللوحة في أسبوعه، والنص يصل مشفّراً ومفتاحه من الخادم برمز الجهاز.
   - لا تُفتح سورة إلا بعد اعتماد آية أو المربي لها من اللوحة، والاعتماد يسقط إن تغيّر المحتوى.
   - الجلسة: بوابة المراجعة (3 بنود على الأكثر)، ثم الاستماع إلى التلاوة وشرح آية المسجَّل، ثم خمسة بنود، ثم «أشرح بصوتي» (30 ثانية).
   - الخطأ يحذف الخيار ويعيد تلاوة الآية، ثم محاولة ثانية؛ المحاولة الأولى وحدها تُحسب. لا قفل ولا مؤقت.
   - ما ينجزه الطفل يصل اللوحة سطراً في سجل بصائر، و«أشرح بصوتي» يمر بموافقة ولي الأمر ثم تسمعه آية.
   صوت الجهاز للتعليمات وحدها، لا للقرآن ولا للشرح. */
const BASAIR_REFRESH_MS = 10 * 60 * 1000;
let basairCache = { key: '', data: null, ayah: null },
  basairRun = null,
  basairMsg = '',
  basairLoading = false,
  basairPlayer = null,
  basairPlayToken = 0,
  basairPlaying = false,
  basairExplainUrls = new Map(),
  basairRecorder = null,
  basairRecPhase = 'idle',
  basairRecTimer = 0,
  basairDraft = null,
  basairSending = false;
const basairTempUrls = new Set();

function basairKey(sid = state.activeStudentId) {
  return 'rq-basair:' + (typeof runtimeAccount !== 'undefined' && runtimeAccount ? runtimeAccount.id + ':' : '') + sid;
}
function basairGet(sid = state.activeStudentId) {
  try {
    const v = JSON.parse(localStorage.getItem(basairKey(sid)) || 'null');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function basairPatch(sid, fn) {
  const v = basairGet(sid),
    n = fn(v) || v;
  try {
    localStorage.setItem(basairKey(sid), JSON.stringify(n));
  } catch {}
  return n;
}
const basairLinked = (sid = state.activeStudentId) => typeof companionGet === 'function' && !!companionGet(sid);
function basairChild(sid = state.activeStudentId) {
  return basairGet(sid).child || companionGet(sid)?.rows?.find(r => r.child)?.child || null;
}
const basairTrack = (sid = state.activeStudentId) => RQBasair.trackOf(basairChild(sid));
const basairImages = () => (typeof RQ_BASAIR_IMAGES !== 'undefined' && RQ_BASAIR_IMAGES) || {};
const basairHasImage = id => !!basairImages()[id]?.file;
const basairDigits = n => (typeof arabicDigits === 'function' ? arabicDigits(n) : String(n));
const basairSurahName = n => surahs.find(s => s.id === n)?.name || 'سورة ' + n;
const basairRange = u => (u.from === u.to ? `الآية ${basairDigits(u.from)}` : `الآيات ${basairDigits(u.from)}–${basairDigits(u.to)}`);

/* مقاطع الطفل في أسبوعه من صفوف اللوحة، الأقدم أولاً: المتأخر يُكمل قبل الحلقة */
function basairUnits(sid = state.activeStudentId) {
  const v = companionGet(sid);
  if (!v || typeof mushaf === 'undefined' || !mushaf) return [];
  const today = localDay(),
    from = RQBasair.plusDays(today, -6),
    out = [];
  for (const r of (v.rows || []).filter(r => r.day >= from && r.day <= today).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)))
    for (const g of RQCompanion.segments(mushaf, r.page, r.from, r.to)) {
      const id = RQBasair.unitId(g.surah, g.fromAyah, g.toAyah);
      if (!out.some(u => u.id === id)) out.push({ id, surah: g.surah, from: g.fromAyah, to: g.toAyah, day: r.day });
    }
  return out;
}

async function basairFetch(sid = state.activeStudentId, force = false) {
  const v = companionGet(sid);
  if (!v || !navigator.onLine) return false;
  if (!force && Date.now() - (basairGet(sid).fetchedAt || 0) < BASAIR_REFRESH_MS) return false;
  try {
    const r = await companionRpc(v.link, 'basair_state', {});
    if (!r || typeof r !== 'object') throw Error('ردّ غير متوقع من الخادم.');
    basairPatch(sid, x => ({
      ...x,
      child: /^c[1-3]$/.test(r.child) ? r.child : x.child,
      key: /^[0-9a-f]{64}$/.test(r.key || '') ? r.key : x.key,
      reviews: Array.isArray(r.reviews) ? r.reviews : [],
      audio: Array.isArray(r.audio) ? r.audio : [],
      fetchedAt: Date.now(),
      error: ''
    }));
    await basairFlush(sid);
    await basairExplainVerdicts(sid);
    return true;
  } catch (e) {
    basairPatch(sid, x => ({ ...x, error: e.message || 'تعذر الاتصال' }));
    return false;
  }
}
/* حالة ما أرسله الطفل من «أشرح بصوتي»: عند ولي الأمر، عند المعلمة، سمعته، مع ملاحظتها */
async function basairExplainVerdicts(sid = state.activeStudentId) {
  const v = companionGet(sid),
    ex = basairGet(sid).explains || {};
  if (!v || !Object.keys(ex).length || !navigator.onLine) return;
  try {
    const rows = await companionRpc(v.link, 'recording_verdicts', {});
    if (!Array.isArray(rows)) return;
    basairPatch(sid, x => {
      const next = { ...(x.explains || {}) };
      for (const [u, e] of Object.entries(next)) {
        const row = rows.find(r => r.client_id === e.client);
        if (row) next[u] = { ...e, status: String(row.status || ''), note: row.note ? String(row.note).slice(0, 300) : '' };
      }
      return { ...x, explains: next };
    });
  } catch {}
}
/* السجل يُرسل حين يتاح الاتصال؛ الخادم يتجاهل السطر المكرر بمعرّفه */
async function basairFlush(sid = state.activeStudentId) {
  const v = companionGet(sid),
    rows = (basairGet(sid).outbox || []).slice(0, 50);
  if (!v || !rows.length || !navigator.onLine) return;
  try {
    await companionRpc(v.link, 'basair_log_put', { p_rows: rows });
    basairPatch(sid, x => ({ ...x, outbox: (x.outbox || []).filter(r => !rows.some(y => y.id === r.id)) }));
  } catch {}
}
let basairFlushAt = 0;
function basairFlushAll(force = false) {
  if (!navigator.onLine || (!force && Date.now() - basairFlushAt < 60000)) return;
  basairFlushAt = Date.now();
  for (const st of state.students || []) if ((basairGet(st.id).outbox || []).length) void basairFlush(st.id);
}
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('online', () => basairFlushAll(true));
function basairLog(sid, row) {
  basairPatch(sid, x => ({ ...x, outbox: [...(x.outbox || []).filter(r => r.id !== row.id), row].slice(-200) }));
  void basairFlush(sid);
}
async function basairOpen(sid = state.activeStudentId) {
  const hex = basairGet(sid).key;
  if (!hex || typeof RQ_BASAIR_BLOB === 'undefined' || typeof mushaf === 'undefined' || !mushaf) return null;
  if (basairCache.key === hex && basairCache.data) return basairCache;
  const data = await RQBasair.decrypt(RQ_BASAIR_BLOB, hex);
  basairCache = { key: hex, data, ayah: RQBasair.ayahIndex(mushaf.words) };
  const hashes = Object.fromEntries(data.surahs.filter(x => x.basair).map(x => [x.s, x.basair.hash]));
  basairPatch(sid, x => ({ ...x, hashes }));
  return basairCache;
}
const basairSurah = n => basairCache.data?.surahs.find(s => s.s === n && s.basair) || null;
const basairCtx = () => ({
  ayah: basairCache.ayah,
  hasImage: basairHasImage,
  kin: id => basairImages()[id]?.group || null,
  pictures: basairCache.data?.pictures || {}
});

/* ===== الصوت: التلاوة من الجهاز إن نُزّلت وإلا من الشبكة، وشرح آية من الخادم ===== */
function basairReciter() {
  const id = typeof selectedReciter !== 'undefined' ? selectedReciter : '';
  return RQAudioCore.reciter(id)?.mode === 'ayah' ? id : 'husary-128';
}
async function basairAyahSrc(s, a) {
  const id = basairReciter();
  try {
    const rec = typeof clipGet === 'function' ? await clipGet(RQAudioCore.key(s, a, id)) : null;
    if (rec?.blob) {
      const u = URL.createObjectURL(rec.blob);
      basairTempUrls.add(u);
      return u;
    }
  } catch {}
  return navigator.onLine ? RQAudioCore.url(s, a, id) : null;
}
async function basairExplainSrc(sid, audio) {
  if (basairExplainUrls.has(audio.id)) return basairExplainUrls.get(audio.id);
  const v = companionGet(sid);
  if (!v || !navigator.onLine) return null;
  const parts = [];
  for (let i = 0; i < audio.chunks; i++) {
    const b64 = await companionRpc(v.link, 'basair_audio_get', { p_id: audio.id, p_idx: i }, 60000);
    parts.push(Uint8Array.from(atob(String(b64)), c => c.charCodeAt(0)));
  }
  const url = URL.createObjectURL(new Blob(parts, { type: audio.mime }));
  basairExplainUrls.set(audio.id, url);
  return url;
}
function basairStopAudio() {
  basairPlayToken++;
  basairPlaying = false;
  if (basairPlayer) {
    basairPlayer.pause();
    basairPlayer.removeAttribute('src');
  }
}
/* srcs: روابط أو دوال تعيد رابطاً؛ ما تعذر يُتجاوز ويُذكر */
async function basairPlay(srcs, done) {
  basairStopAudio();
  const token = basairPlayToken;
  if (typeof stopRecitation === 'function') stopRecitation();
  if (typeof machineSilence === 'function') machineSilence();
  basairPlayer ||= new Audio();
  basairPlaying = true;
  basairPaintStatus();
  let failed = 0;
  for (const s of srcs) {
    if (token !== basairPlayToken) return;
    let url = null;
    try {
      url = typeof s === 'function' ? await s() : s;
    } catch {}
    if (token !== basairPlayToken) return;
    if (!url) {
      failed++;
      continue;
    }
    const ok = await new Promise(res => {
      basairPlayer.onended = () => res(true);
      basairPlayer.onerror = () => res(false);
      basairPlayer.src = url;
      basairPlayer.play().catch(() => res(false));
    });
    if (!ok) failed++;
    if (basairTempUrls.delete(url)) URL.revokeObjectURL(url);
  }
  if (token !== basairPlayToken) return;
  basairPlaying = false;
  basairMsg = failed ? 'تعذر تشغيل بعض الصوت؛ تحقق من الاتصال أو نزّل تلاوة السورة.' : '';
  done?.(failed);
  basairPaint();
}
const basairAyat = (u, list) =>
  (list || Array.from({ length: u.to - u.from + 1 }, (_, i) => u.from + i)).map(a => () => basairAyahSrc(u.surah, a));
function basairSay(text) {
  if (typeof machineSpeak === 'function') machineSpeak(text);
}

/* ===== «أشرح بصوتي»: 30 ثانية، ثم يُرسل إلى ولي الأمر ليوافق، ثم تسمعه آية ===== */
function basairRecorderGet() {
  if (basairRecorder) return basairRecorder;
  const native = typeof nativeAudioCapture === 'function' ? nativeAudioCapture() : null;
  basairRecorder = RQRecorder.create({
    maxBytes: 2 * 1024 * 1024,
    getUserMedia: c => (native ? native.getUserMedia() : navigator.mediaDevices.getUserMedia(c)),
    makeRecorder: s => (native ? native.makeRecorder(s) : new MediaRecorder(s, { audioBitsPerSecond: 48000 })),
    cancelPending: () => (native ? native.cancelPending() : window.RQNative?.cancelMicrophoneRequest?.()),
    pausePlayback: () => basairStopAudio(),
    onState: phase => {
      basairRecPhase = phase;
      clearTimeout(basairRecTimer);
      if (phase === 'recording') basairRecTimer = setTimeout(() => void basairRecorder.stop(true), RQBasair.EXPLAIN_SECONDS * 1000);
      if (typeof keepAwake === 'function') keepAwake('basair-explain', phase !== 'idle');
      basairPaint();
    },
    onDraft: async blob => {
      try {
        basairDraft = { audio: await readAudio(new Blob([blob], { type: blob.type || 'audio/webm' })), status: 'ready' };
      } catch (e) {
        toast(e.message);
      }
      basairPaint();
    },
    onError: e => toast(typeof microphoneError === 'function' ? microphoneError(e) : e.message)
  });
  return basairRecorder;
}
function basairCanRecord() {
  return (
    (typeof RQNativeRecorder !== 'undefined' && RQNativeRecorder.supported(window.RQNative)) ||
    (!!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder)
  );
}
async function basairSendExplain(sid, unit) {
  const v = companionGet(sid),
    a = basairDraft && RQCompanion.audioParts(basairDraft.audio);
  if (!v || !a) throw Error('لا تسجيل جاهز للإرسال.');
  if (!navigator.onLine) throw Error('لا اتصال بالإنترنت الآن؛ أرسله حين يعود.');
  basairDraft.client ||= (
    'bx-ex-' +
    unit.surah +
    '-' +
    unit.from +
    '-' +
    unit.to +
    '-' +
    localDay().replace(/-/g, '') +
    '-' +
    Date.now().toString(36)
  ).slice(0, 100);
  const rows = await companionRpc(v.link, 'recording_begin', {
      p_client_id: basairDraft.client,
      p_surah: unit.surah,
      p_from: unit.from,
      p_to: unit.to,
      p_kind: 'explain',
      p_day: localDay(),
      p_mime: a.mime,
      p_bytes: a.bytes.length,
      p_chunks: a.chunks
    }),
    row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.id) throw Error('ردّ غير متوقع من الخادم.');
  const have = new Set(Array.isArray(row.have) ? row.have : []);
  let status = row.status;
  for (let i = 0; i < a.chunks && status === 'uploading'; i++)
    if (!have.has(i))
      status = await companionRpc(
        v.link,
        'recording_chunk',
        { p_id: row.id, p_idx: i, p_data: RQCompanion.chunkBase64(a.bytes, i) },
        120000
      );
  if (status === 'uploading') throw Error('لم يكتمل الإرسال؛ أعد المحاولة.');
  basairPatch(sid, x => ({ ...x, explains: { ...(x.explains || {}), [unit.id]: { day: localDay(), client: basairDraft.client } } }));
  basairDraft = { ...basairDraft, status: 'sent' };
  basairPatch(sid, x => ({ ...x, needExplain: x.needExplain?.unit?.id === unit.id ? null : x.needExplain }));
}

/* ===== الجلسة ===== */
/* المقطع التالي: المفتوح اليوم أولاً (يُستأنف)، ثم الأقدم مما لم يُجتز. ما أخفق فيه اليوم ينتظر الغد (المراجعة 3) */
function basairNextUnit(sid = state.activeStudentId) {
  const b = basairGet(sid),
    today = localDay(),
    open = b.open && b.open.day === today ? b.open.unit.id : null;
  const ok = u => {
    const s = basairSurah(u.surah),
      r = b.units?.[u.id];
    return (
      s &&
      RQBasair.approved(s, b.reviews) &&
      r?.status !== 'passed' &&
      r?.status !== 'listened' &&
      !(r?.status === 'failed' && r.last === today)
    );
  };
  const units = basairUnits(sid);
  return units.find(u => u.id === open && ok(u)) || units.find(ok);
}
/* السورة مفتوحة للطفل بما حُفظ من آخر فتح للنص (لبطاقة البيت قبل فك النص) */
function basairOpenSurah(b, n) {
  const h = b.hashes?.[n],
    r = (b.reviews || []).find(x => +x.surah === n);
  return !!h && !!r && r.status === 'approved' && r.hash === h;
}
function basairDue(sid = state.activeStudentId) {
  const b = basairGet(sid),
    track = basairTrack(sid);
  const ok = r => {
    const s = basairSurah(r.surah);
    return !!s && RQBasair.approved(s, b.reviews) && !!RQBasair.reviewItem(s, r, track, localDay(), basairCtx());
  };
  return RQBasair.due(b.units, localDay(), ok)
    .map(r => {
      const s = basairSurah(r.surah),
        unit = { id: r.id, surah: r.surah, from: r.from, to: r.to };
      return s && RQBasair.approved(s, b.reviews) ? { unit, item: RQBasair.reviewItem(s, unit, track, localDay(), basairCtx()) } : null;
    })
    .filter(x => x?.item);
}
function basairStart(sid = state.activeStudentId) {
  basairMsg = '';
  basairDraft = null;
  const need = basairGet(sid).needExplain;
  if (need) {
    basairRun = { sid, kind: 'explain', unit: need.unit, track: need.track, items: [], phase: 'explain' };
    return basairPaint();
  }
  const due = basairDue(sid);
  if (due.length) {
    basairRun = {
      sid,
      kind: 'review',
      due,
      items: due.map(d => d.item),
      i: 0,
      miss: new Set(),
      off: {},
      seq: [],
      correct: 0,
      phase: 'item',
      answered: false
    };
    return basairPaint();
  }
  basairStartUnit(sid);
}
/* الجلسة تُحفظ عند كل إجابة (المراجعة 2): المتروكة اليوم تُستأنف حيث وقفت، والمتروكة من يوم سابق تُحسب محاولةً بما أُجيب، وما لم يُجب خطأ */
function basairSaveOpen(r) {
  if (r.kind !== 'unit') return;
  basairPatch(r.sid, x => ({
    ...x,
    open: {
      day: r.day,
      unit: r.unit,
      track: r.track,
      items: r.items,
      i: r.i,
      correct: r.correct,
      miss: [...r.miss],
      off: r.off,
      seq: r.seq,
      answered: r.answered,
      heard: r.heard,
      phase: r.phase
    }
  }));
}
function basairCloseStale(sid) {
  const o = basairGet(sid).open;
  if (!o || o.day === localDay()) return;
  const total = o.items.length,
    began = o.i > 0 || o.answered || (o.miss || []).length > 0;
  /* لم يُجب شيئاً (أو مقطع استماع لم يكتمل): لا تُحسب محاولة */
  if (!total || !began) return void basairPatch(sid, x => ({ ...x, open: null }));
  basairPatch(sid, x => {
    const rec = RQBasair.afterSession(x.units?.[o.unit.id], o.unit, o.track, o.day, o.correct, total);
    return {
      ...x,
      open: null,
      units: {
        ...(x.units || {}),
        [o.unit.id]: { ...rec, asked: [...(x.units?.[o.unit.id]?.asked || []), ...o.items.map(i => i.id)].slice(-80) }
      }
    };
  });
  const kind = RQBasair.passes(o.correct, total) ? 'passed' : 'failed';
  basairLog(
    sid,
    RQBasair.logRow(
      kind,
      o.unit,
      o.track,
      o.day,
      o.correct,
      total,
      'o' + (basairGet(sid).units?.[o.unit.id]?.attempts || 0),
      basairChild(sid)
    )
  );
}
function basairStartUnit(sid = state.activeStudentId) {
  basairCloseStale(sid);
  const unit = basairNextUnit(sid);
  if (!unit) {
    basairRun = { sid, kind: 'none', phase: 'done' };
    return basairPaint();
  }
  const b = basairGet(sid),
    o = b.open && b.open.day === localDay() && b.open.unit.id === unit.id ? b.open : null;
  if (o) {
    basairRun = {
      sid,
      kind: 'unit',
      day: o.day,
      unit: o.unit,
      track: o.track,
      items: o.items,
      i: o.i,
      miss: new Set(o.miss),
      off: o.off || {},
      seq: o.seq || [],
      correct: o.correct,
      phase: o.phase === 'listen' ? 'listen' : 'item',
      heard: !!o.heard,
      answered: !!o.answered
    };
    return basairPaint();
  }
  const s = basairSurah(unit.surah),
    track = basairTrack(sid),
    rec = b.units?.[unit.id],
    items = RQBasair.session(s, unit, track, localDay() + '|' + (rec?.attempts || 0), basairCtx(), rec?.asked || rec?.lastItems || []);
  basairRun = {
    sid,
    kind: 'unit',
    day: localDay(),
    unit,
    track,
    items,
    i: 0,
    miss: new Set(),
    off: {},
    seq: [],
    correct: 0,
    phase: 'listen',
    heard: false,
    answered: false
  };
  basairSaveOpen(basairRun);
  basairPaint();
  if (track === 'explorer') basairSay('اسمع الآيات وشرحها');
}
/* الاستماع يُحسب بعد التلاوة (المراجعة 14)، ثم يُسمع شرح آية إن سُجِّل */
function basairListen() {
  const r = basairRun,
    b = basairGet(r.sid),
    ex = RQBasair.explainFor(b.audio, r.unit);
  void basairPlay(basairAyat(r.unit), failed => {
    if (basairRun !== r) return;
    r.heard = true;
    basairSaveOpen(r);
    if (ex && !failed) setTimeout(() => basairRun === r && void basairPlay([() => basairExplainSrc(r.sid, ex)]), 400);
  });
}
function basairItem() {
  const r = basairRun;
  return r && r.items ? r.items[r.i] : null;
}
function basairAnswer(k) {
  const r = basairRun,
    it = basairItem();
  if (!it || r.answered) return;
  if (it.t === 'VERSE_ORDER') {
    const want = it.answer[r.seq.length];
    if (it.ayat[k] === want) {
      r.seq.push(k);
      if (r.seq.length === it.answer.length) basairSettle(it);
      else basairPaint();
    } else {
      r.miss.add(it.id);
      r.shake = k;
      basairSaveOpen(r);
      void basairPlay(basairAyat({ surah: it.surah }, [want]));
      basairPaint();
    }
    return;
  }
  if (k === it.answer) return basairSettle(it);
  r.miss.add(it.id);
  (r.off[it.id] ||= []).push(k);
  basairSaveOpen(r);
  /* معالجة الخطأ (معتمد ب 12): يُحذف الخيار وتُعاد الآية، ثم محاولة ثانية */
  void basairPlay(basairAyat({ surah: it.surah }, [it.a]));
  basairPaint();
}
function basairSettle(it) {
  const r = basairRun;
  r.answered = true;
  if (!r.miss.has(it.id)) r.correct++;
  basairSaveOpen(r);
  if (r.track === 'explorer') basairSay(r.miss.has(it.id) ? 'هذا هو الصواب. اضغط التالي' : 'أحسنت. اضغط التالي');
  if (r.kind === 'review') {
    const d = r.due[r.i],
      ok = !r.miss.has(it.id);
    basairPatch(r.sid, x => ({
      ...x,
      units: { ...(x.units || {}), [d.unit.id]: RQBasair.afterReview(x.units?.[d.unit.id], localDay(), ok) }
    }));
    basairLog(
      r.sid,
      RQBasair.logRow(
        ok ? 'review-passed' : 'review-failed',
        d.unit,
        basairTrack(r.sid),
        localDay(),
        ok ? 1 : 0,
        1,
        it.t.slice(0, 2),
        basairChild(r.sid)
      )
    );
  }
  basairPaint();
}
function basairNext() {
  const r = basairRun;
  r.i++;
  r.answered = false;
  r.seq = [];
  r.shake = null;
  basairMsg = '';
  basairSaveOpen(r);
  if (r.i < r.items.length) return basairPaint();
  if (r.kind === 'review') return basairStartUnit(r.sid);
  basairFinishUnit();
}
function basairFinishUnit() {
  const r = basairRun,
    total = r.items.length,
    d = localDay();
  const rec = basairPatch(r.sid, x => ({
    ...x,
    units: {
      ...(x.units || {}),
      [r.unit.id]: {
        ...RQBasair.afterSession(x.units?.[r.unit.id], r.unit, r.track, r.day || d, r.correct, total),
        asked: [...(x.units?.[r.unit.id]?.asked || []), ...r.items.map(i => i.id)].slice(-80)
      }
    },
    open: null
  })).units[r.unit.id];
  const kind = !total ? 'listened' : RQBasair.passes(r.correct, total) ? 'passed' : 'failed';
  basairLog(r.sid, RQBasair.logRow(kind, r.unit, r.track, r.day || d, r.correct, total, String(rec.attempts), basairChild(r.sid)));
  r.result = kind;
  r.phase = 'result';
  /* «أشرح بصوتي» إلزامية في كل جلسة مقطع (قرار المربي 29 نوفمبر): تبقى مطلوبة حتى تُرسل، ولو ترك الطفل التطبيق */
  basairPatch(r.sid, x => ({ ...x, needExplain: { unit: r.unit, day: r.day || d, track: r.track } }));
  basairPaint();
  if (r.track === 'explorer') basairSay(kind === 'failed' ? 'نعيده في جلسة قادمة' : 'أحسنت');
}

/* ===== العرض ===== */
function basairAyahMarkup(s, a, mark = []) {
  const ws = (mushaf?.words || []).filter(w => w[1] === s && w[2] === a && !/^[٠-٩0-9]+$/.test(w[4]));
  return `<span class="bx-ayah">${ws.map(w => (mark.includes(w[3]) ? `<mark>${esc(w[4])}</mark>` : esc(w[4]))).join(' ')} <span class="bx-num">﴿${basairDigits(a)}﴾</span></span>`;
}
function basairHomeCard() {
  if (!basairLinked() || !basairTrack()) return '';
  if (navigator.onLine) basairFlushAll();
  const b = basairGet(),
    today = localDay(),
    due = RQBasair.due(b.units, today, r => basairOpenSurah(b, r.surah), Infinity).length,
    units = basairUnits(),
    left = units.filter(u => {
      const r = b.units?.[u.id];
      return basairOpenSurah(b, u.surah) && !['passed', 'listened'].includes(r?.status) && !(r?.status === 'failed' && r.last === today);
    }).length,
    line = (b.needExplain ? 'بقي شرحك بصوتك · ' : '') + (due ? `مراجعة ${basairDigits(due)} · ` : '');
  return `<a class="bx-home${typeof youngMode === 'function' && youngMode() ? ' young-go young-soft' : ''}" href="#basair"><span class="bx-mark" aria-hidden="true">✦</span><strong>بصائر</strong><small>${esc(line)}${left ? 'معنى ما حفظت' : units.length && units.every(u => ['passed', 'listened'].includes(b.units?.[u.id]?.status)) ? 'أنجزت مقاطع أسبوعك' : 'معاني ما تحفظ'}</small></a>`;
}
function basairPage() {
  return (
    heading('بصائر', 'معاني ما تحفظ، من «تفسير العشر الأخير»') +
    `<section class="card bx-card" id="basairRoot" aria-live="polite">${basairInner()}</section>`
  );
}
function basairStatusLine() {
  return basairPlaying
    ? '<p class="bx-status">♪ يُشغَّل الآن… <button type="button" class="btn outline" data-bx="stop">إيقاف</button></p>'
    : basairMsg
      ? `<p class="bx-status warn">${esc(basairMsg)}</p>`
      : '';
}
function basairInner() {
  const sid = state.activeStudentId,
    b = basairGet(sid);
  if (!basairLinked(sid)) return '<p>بصائر يعمل على جهاز مربوط بلوحة المعلمة؛ منها تأتي مقاطعك وشرح آية. يربطه أحد الكبار من «اليوم».</p>';
  if (!basairTrack(sid))
    return `<p>يحتاج الجهاز أن يتصل بخادم العائلة مرة.</p>${basairLoading ? '<p class="muted">…</p>' : '<button type="button" class="btn" data-bx="refresh">اتصل الآن</button>'}`;
  if (!b.key)
    return `<p>${basairLoading ? 'يتصل بخادم العائلة…' : 'لم يصل مفتاح النص بعد. اتصل بالإنترنت مرة.'}</p>${basairLoading ? '' : '<button type="button" class="btn" data-bx="refresh">اتصل الآن</button>'}${b.error ? `<p class="bx-status warn">${esc(b.error)}</p>` : ''}`;
  if (!basairCache.data) return `<p class="muted">${basairLoading ? 'يفتح النص…' : basairMsg ? esc(basairMsg) : 'يفتح النص…'}</p>`;
  const r = basairRun && basairRun.sid === sid ? basairRun : null;
  if (!r) return basairStartMarkup(sid);
  if (r.phase === 'done') return basairDoneMarkup(sid);
  if (r.phase === 'listen') return basairListenMarkup(r);
  if (r.phase === 'item') return basairItemMarkup(r);
  if (r.phase === 'result') return basairResultMarkup(r);
  if (r.phase === 'explain') return basairExplainMarkup(r);
  return '';
}
function basairStartMarkup(sid) {
  const b = basairGet(sid),
    need = b.needExplain,
    units = basairUnits(sid),
    due = basairDue(sid),
    next = basairNextUnit(sid),
    track = basairTrack(sid);
  const rows = units
    .map(u => {
      const s = basairSurah(u.surah),
        st = b.units?.[u.id]?.status,
        r = b.units?.[u.id],
        tag =
          st === 'passed'
            ? r.gold
              ? '🛡 متقن'
              : '✓ اجتزته'
            : st === 'listened'
              ? '♪ سمعته'
              : !s
                ? 'لا محتوى لهذه السورة بعد'
                : !RQBasair.approved(s, b.reviews)
                  ? 'ينتظر اعتماد آية أو المربي'
                  : st === 'failed'
                    ? r.last === localDay()
                      ? 'نعيده غداً بأسئلة أخرى'
                      : 'نعيده بأسئلة أخرى'
                    : 'جديد';
      return `<li><span>سورة ${esc(basairSurahName(u.surah))}، ${esc(basairRange(u))}</span><small>${esc(tag)}</small></li>`;
    })
    .join('');
  const amal = [...new Set(units.map(u => u.surah))].flatMap(n => RQBasair.amalFor(basairSurah(n), units)),
    EX = { awaiting: 'عند ولي الأمر', pending: 'عند المعلمة', heard: 'سمعته المعلمة', declined: 'لم يُرسَل', expired: 'انتهت مدته' },
    explains = Object.entries(b.explains || {})
      .filter(([, e]) => e.status && EX[e.status] && RQBasair.daysBetween(e.day, localDay()) <= 14)
      .map(([id, e]) => {
        const [sn, rg] = id.split(':'),
          [f, t] = rg.split('-').map(Number);
        return `<li>شرحك عن سورة ${esc(basairSurahName(+sn))}، ${esc(basairRange({ from: f, to: t }))}: ${esc(EX[e.status])}${e.note ? ` · «${esc(e.note)}»` : ''}</li>`;
      });
  return `${units.length ? `<ul class="bx-units">${rows}</ul>` : '<p>لا مقاطع لك من اللوحة في هذا الأسبوع بعد.</p>'}
    ${amal.length ? `<div class="bx-amal"><strong>عمل الأسبوع</strong>${amal.map(m => `<p>${esc(m.t)}</p>`).join('')}</div>` : ''}
    ${explains.length ? `<ul class="bx-explains">${explains.join('')}</ul>` : ''}
    ${need ? `<p class="bx-status warn">بقي شرحك بصوتك لسورة ${esc(basairSurahName(need.unit.surah))}، ${esc(basairRange(need.unit))}.</p><button type="button" class="btn bx-go" data-bx="start">🎙 أشرح الآن</button>` : ''}
    ${need ? '' : due.length || next ? `<button type="button" class="btn bx-go" data-bx="start">${due.length ? `ابدأ بالمراجعة (${basairDigits(due.length)})` : 'ابدأ'}</button>` : units.length && units.every(u => ['passed', 'listened'].includes(b.units?.[u.id]?.status)) ? '<p class="bx-done">أحسنت، أنجزت مقاطع أسبوعك. تأتيك المراجعة في موعدها.</p>' : ''}
    <p class="muted bx-note">${track === 'explorer' ? 'تسمع الآيات وشرحها، ثم تختار الصورة المناسبة، ثم تشرح بصوتك.' : 'تسمع الآيات وشرحها، ثم خمسة أسئلة، ثم تشرح بصوتك. تجتاز بأربعة صحيحة من أول مرة.'}</p>
    ${basairStatusLine()}${basairCredits()}`;
}
/* مصادر الصور ورخصها (شرط رخص كومنز الحرة: ذكر الصاحب والرخصة والمصدر) */
function basairCredits() {
  const list = Object.entries(basairImages()).filter(([, v]) => v.file);
  if (!list.length) return '';
  return `<details class="bx-credits"><summary>مصادر الصور</summary><ul>${list
    .map(
      ([, v]) =>
        `<li>${esc(v.title || v.file)}: ${esc(v.by)} · ${esc(v.license)}${v.licenseUrl ? ` (<span dir="ltr">${esc(v.licenseUrl)}</span>)` : ''} · قُصّت مربعة وحُوّلت إلى WebP${v.source ? ` · <span dir="ltr">${esc(v.source)}</span>` : ''}</li>`
    )
    .join('')}</ul></details>`;
}
function basairListenMarkup(r) {
  const s = basairSurah(r.unit.surah),
    ex = RQBasair.explainFor(basairGet(r.sid).audio, r.unit),
    explorer = r.track === 'explorer',
    ayat = Array.from({ length: r.unit.to - r.unit.from + 1 }, (_, i) => r.unit.from + i);
  return `<p class="bx-step">سورة ${esc(basairSurahName(r.unit.surah))}، ${esc(basairRange(r.unit))}</p>
    <button type="button" class="btn bx-big" data-bx="listen">▶ ${ex ? 'استمع إلى الآيات وشرحها' : 'استمع إلى الآيات'}</button>
    ${ex ? '' : '<p class="muted">لم تسجّل آية شرح هذا المقطع بعد.</p>'}
    <div class="bx-text${explorer ? ' bx-young' : ''}">${ayat
      .map(
        a =>
          `<div class="bx-row">${basairAyahMarkup(r.unit.surah, a)}${explorer ? '' : `<p class="bx-meaning">${esc(RQBasair.meaningOf(s, a))}</p>`}</div>`
      )
      .join('')}</div>
    ${basairStatusLine()}
    <button type="button" class="btn ${!r.heard ? 'outline' : ''}" data-bx="items"${!r.heard && !basairMsg ? ' disabled' : ''}>${r.items.length ? 'تابع إلى الأسئلة' : 'تابع'}</button>`;
}
function basairItemMarkup(r) {
  const it = basairItem(),
    off = r.off[it.id] || [],
    head = `<p class="bx-step">${r.kind === 'review' ? 'مراجعة' : 'سؤال'} ${basairDigits(r.i + 1)} من ${basairDigits(r.items.length)}</p>`,
    after = r.answered
      ? `<p class="bx-ok">${r.miss.has(it.id) ? 'هذا هو الصواب.' : 'أحسنت!'}</p><button type="button" class="btn bx-go" data-bx="next">${r.i + 1 < r.items.length ? 'التالي' : r.kind === 'review' ? 'تابع' : 'انتهيت'}</button>`
      : '';
  const opt = (k, html, cls = '') =>
    `<button type="button" class="bx-opt ${cls}${off.includes(k) ? ' off' : ''}${r.answered && k === it.answer ? ' right' : ''}" data-bx="opt" data-k="${k}"${off.includes(k) || r.answered ? ' disabled' : ''}>${html}</button>`;
  if (it.t === 'WORD_MEANING')
    return `${head}<div class="bx-text">${basairAyahMarkup(it.surah, it.a, it.w)}</div><p class="bx-ask">${esc(it.ask)} <strong class="bx-word">${esc(it.word)}</strong></p>
      <div class="bx-opts">${it.options.map((o, k) => opt(k, esc(o))).join('')}</div>${basairStatusLine()}${after}`;
  if (it.t === 'MEANING_WORD')
    return `${head}<p class="bx-ask">${esc(it.ask)}</p><blockquote class="bx-meaning">${esc(it.meaning)}</blockquote>
      <div class="bx-opts">${it.options.map((o, k) => opt(k, esc(o), 'quran')).join('')}</div>${basairStatusLine()}${after}`;
  if (it.t === 'VERSE_MEANING')
    return `${head}<div class="bx-text">${basairAyahMarkup(it.surah, it.a)}</div><p class="bx-ask">${esc(it.ask)}</p>
      <div class="bx-opts">${it.options.map((o, k) => opt(k, esc(o))).join('')}</div>${basairStatusLine()}${after}`;
  if (it.t === 'WHICH_VERSE')
    return `${head}<p class="bx-ask">${esc(it.ask)}</p><blockquote class="bx-meaning">${esc(it.meaning)}</blockquote>
      <div class="bx-opts">${it.options.map((o, k) => opt(k, `${esc(o)} <span class="bx-num">﴿${basairDigits(it.ayat[k])}﴾</span>`, 'quran')).join('')}</div>${basairStatusLine()}${after}`;
  if (it.t === 'VERSE_ORDER') {
    const done = r.seq.map(k => it.ayat[k]);
    return `${head}<p class="bx-ask">${esc(it.ask)}: اضغط الآية التي تأتي أولاً، ثم التي بعدها.</p>
      <ol class="bx-seq">${done.map(a => `<li>${basairAyahMarkup(it.surah, a)}</li>`).join('')}</ol>
      <div class="bx-opts">${it.ayat
        .map((a, k) =>
          r.seq.includes(k)
            ? ''
            : `<button type="button" class="bx-opt quran${r.shake === k ? ' shake' : ''}" data-bx="opt" data-k="${k}"${r.answered ? ' disabled' : ''}>${esc(it.options[k])}</button>`
        )
        .join('')}</div>${basairStatusLine()}${after}`;
  }
  if (it.t === 'PICK_IMAGE') {
    const img = basairImages();
    return `${head}<button type="button" class="btn bx-big" data-bx="hear" data-a="${it.a}">▶ اسمع الآية</button><p class="bx-ask">${esc(it.ask)}</p>
      <div class="bx-opts bx-pics">${it.options.map((p, k) => opt(k, `<img src="basair-img/${esc(img[p].file)}" alt="${esc(basairCache.data.pictures?.[p]?.desc || '')}">`, 'pic')).join('')}</div>${basairStatusLine()}${after}`;
  }
  return '';
}
function basairResultMarkup(r) {
  const n = r.items.length,
    text =
      r.result === 'listened'
        ? 'سمعت المقطع وشرحه.'
        : r.result === 'passed'
          ? `أحسنت! ${basairDigits(r.correct)} من ${basairDigits(n)} من أول مرة. تأتيك مراجعته غداً.`
          : `${basairDigits(r.correct)} من ${basairDigits(n)} من أول مرة. نعيده في جلسة قادمة ببنود أخرى.`;
  return `<p class="bx-result ${r.result}">${esc(text)}</p><button type="button" class="btn bx-go" data-bx="explain">🎙 أشرح بصوتي</button>`;
}
function basairExplainMarkup(r) {
  const sent = basairDraft?.status === 'sent';
  return `<p class="bx-step">اشرح بكلماتك ما فهمت من ${esc(basairRange(r.unit))}، في ${basairDigits(RQBasair.EXPLAIN_SECONDS)} ثانية.</p>
    ${sent ? '' : `<button type="button" class="btn bx-big" data-bx="rec">${basairRecPhase === 'recording' ? '■ أوقف' : basairRecPhase === 'requesting' ? '…' : basairDraft ? '● سجّل من جديد' : '● ابدأ التسجيل'}</button>`}
    ${basairDraft ? `<audio controls src="${esc(basairDraft.audio)}"></audio>` : ''}
    ${basairDraft && !sent ? `<button type="button" class="btn" data-bx="send"${basairSending ? ' disabled' : ''}>${basairSending ? 'يُرسل…' : 'أرسل شرحي'}</button>` : ''}
    ${sent ? '<p class="bx-ok">أُرسل شرحك. يصل آية بعد موافقة ولي الأمر.</p>' : '<p class="muted">يصل شرحك آية بعد موافقة ولي الأمر.</p>'}
    ${basairStatusLine()}${
      sent
        ? '<button type="button" class="btn bx-go" data-bx="end">إنهاء</button>'
        : !basairCanRecord()
          ? '<p class="bx-status warn">التسجيل لا يعمل على هذا الجهاز. يتخطاه أحد الكبار من مساحة الكبار.</p>'
          : ''
    }${!sent && !isChildView() ? '<button type="button" class="btn outline" data-bx="skip">تخطٍّ (للكبار)</button>' : ''}`;
}
function basairDoneMarkup(sid) {
  const left = basairNextUnit(sid);
  return `<p class="bx-done">${left ? 'بقي مقطع آخر من أسبوعك.' : 'أحسنت! انتهت جلسة بصائر اليوم.'}</p>${left ? '<button type="button" class="btn bx-go" data-bx="start">تابع</button>' : ''}<a class="btn outline" href="#home">→ اليوم</a>`;
}
function basairPaint() {
  const root = document.getElementById('basairRoot');
  if (root) root.innerHTML = basairInner();
}
function basairPaintStatus() {
  basairPaint();
}
async function basairClick(e) {
  const t = e.target.closest('[data-bx]');
  if (!t || t.disabled) return;
  const a = t.dataset.bx,
    r = basairRun,
    sid = state.activeStudentId;
  if (a === 'refresh') return void basairLoad(true);
  if (a === 'stop') return (basairStopAudio(), basairPaint());
  if (a === 'start') return basairStart(sid);
  if (a === 'listen') return basairListen();
  if (a === 'items') {
    basairStopAudio();
    if (!r.items.length) return basairFinishUnit();
    r.phase = 'item';
    if (r.track === 'explorer') basairSay('اسمع الآية، واختر الصورة');
    return basairPaint();
  }
  if (a === 'hear') return void basairPlay(basairAyat({ surah: basairItem().surah }, [+t.dataset.a]));
  if (a === 'opt') return basairAnswer(+t.dataset.k);
  if (a === 'next') return (basairStopAudio(), basairNext());
  if (a === 'explain') {
    r.phase = 'explain';
    basairDraft = null;
    if (r.track === 'explorer') basairSay('اشرح بصوتك ما فهمت');
    return basairPaint();
  }
  if (a === 'skip') {
    if (isChildView()) return;
    basairPatch(sid, x => ({ ...x, needExplain: null }));
    basairRun = { sid, kind: 'none', phase: 'done' };
    basairDraft = null;
    return basairPaint();
  }
  if (a === 'rec') {
    const m = basairRecorderGet();
    if (m.active) return void m.stop(true);
    if (!basairCanRecord()) return toast('التسجيل يحتاج متصفحاً داعماً أو التطبيق المثبت.');
    basairDraft = null;
    return void m.start({ basair: r.unit.id });
  }
  if (a === 'send') {
    basairSending = true;
    basairPaint();
    try {
      await basairSendExplain(sid, r.unit);
    } catch (err) {
      basairMsg = err.message || 'تعذر الإرسال';
    }
    basairSending = false;
    return basairPaint();
  }
  if (a === 'end') {
    if (basairGet(sid).needExplain && basairDraft?.status !== 'sent') return basairPaint();
    basairStopAudio();
    if (basairRecorder?.active) await basairRecorder.stop(false);
    basairRun = { sid, kind: 'none', phase: 'done' };
    basairDraft = null;
    return basairPaint();
  }
}
async function basairLoad(force = false) {
  const sid = state.activeStudentId;
  if (basairLoading) return;
  basairLoading = true;
  basairPaint();
  try {
    await basairFetch(sid, force);
    await basairOpen(sid);
  } catch (e) {
    basairMsg = e.message || 'تعذر فتح النص';
  } finally {
    basairLoading = false;
    basairPaint();
  }
}
function bindBasair() {
  const root = document.getElementById('basairRoot');
  if (!root) {
    if (basairRun?.phase === 'done') basairRun = null;
    if (basairPlaying) basairStopAudio();
    if (basairRecorder?.active) void basairRecorder.stop(false);
    return;
  }
  root.onclick = e => void basairClick(e);
  if (basairRun && basairRun.sid !== state.activeStudentId) basairRun = null;
  if (!basairLoading && (!basairCache.data || Date.now() - (basairGet().fetchedAt || 0) > BASAIR_REFRESH_MS)) void basairLoad(false);
}
