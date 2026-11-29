/* وضع المرافقة (build 30, owner decision 29 Nov 2026): a child's device linked to the teacher's dashboard shows the passage the teacher
   set for today instead of the app's own plan. The link is pasted once by an adult; it reads that child's passage only (read-only code, no account).
   Kept per account and per child on this device. Off the network the last passage read stays; with no passage in the last week the app's plan returns. */
const COMPANION_REFRESH_MS = 10 * 60 * 1000;
let companionBusy = false;
function companionKey(sid = state.activeStudentId) {
  return 'rq-companion:' + (typeof runtimeAccount !== 'undefined' && runtimeAccount ? runtimeAccount.id + ':' : '') + sid;
}
function companionGet(sid = state.activeStudentId) {
  try {
    const v = JSON.parse(localStorage.getItem(companionKey(sid)) || 'null');
    const l = v && v.link;
    return l &&
      typeof l.u === 'string' &&
      typeof l.k === 'string' &&
      /^[A-Z2-9]{16}$/.test(String(l.c)) &&
      /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(l.u)
      ? v
      : null;
  } catch {
    return null;
  }
}
function companionPut(sid, v) {
  try {
    if (v) localStorage.setItem(companionKey(sid), JSON.stringify(v));
    else localStorage.removeItem(companionKey(sid));
  } catch {}
  if (typeof taskCache !== 'undefined') taskCache = null;
}
/* the stamp joins currentTask's cache key: a new passage from the server is a new task */
function companionStamp(sid = state.activeStudentId) {
  const v = companionGet(sid);
  return v ? (v.link?.c || '') + '|' + (v.fetchedAt || 0) : '';
}
function companionToday(sid = state.activeStudentId) {
  const v = companionGet(sid);
  return v ? RQCompanion.pick(v.rows || [], localDay()) : null;
}
/* the task for currentTask(): the first part of today's passage not yet covered by the child's recordings; null = no link or no passage */
function companionTask(sid, covered) {
  if (typeof mushaf === 'undefined' || !mushaf) return null;
  const p = companionToday(sid);
  if (!p) return null;
  const segs = RQCompanion.segments(mushaf, p.page, p.from, p.to);
  if (!segs.length) return null;
  /* build 31: a part counts as done only by recordings of THIS passage (same day's id); a passage the teacher repeats on another day starts again */
  const g = segs.find(x => !covered(x.surah, x.fromAyah, x.toAyah, x.id + ':' + p.day)) || segs.at(-1),
    s = surahs.find(x => x.id === g.surah);
  if (!s) return null;
  const when = p.stale ? 'آخر مقطع من المعلمة' : 'مقطع اليوم من المعلمة';
  return {
    payload: {
      surah: s.name,
      fromAyah: g.fromAyah,
      toAyah: g.toAyah,
      kind: 'memorization',
      range: g.fromAyah === g.toAyah ? `الآية ${arabicDigits(g.fromAyah)}` : `الآيات ${arabicDigits(g.fromAyah)}–${arabicDigits(g.toAyah)}`,
      note: `${when}: ص ${arabicDigits(p.page)}، السطور ${arabicDigits(p.from)}–${arabicDigits(p.to)}`
    },
    id: g.id + ':' + p.day,
    auto: false,
    companion: { day: p.day, stale: p.stale, page: p.page, from: p.from, to: p.to, parts: segs.length }
  };
}
async function companionFetch(sid = state.activeStudentId, force = false) {
  const v = companionGet(sid);
  if (!v || companionBusy || !navigator.onLine) return false;
  if (!force && Date.now() - (v.fetchedAt || 0) < COMPANION_REFRESH_MS) return false;
  companionBusy = true;
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(v.link.u + '/rest/v1/rpc/passage_for_device', {
      method: 'POST',
      headers: { apikey: v.link.k, Authorization: 'Bearer ' + v.link.k, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: v.link.c }),
      credentials: 'omit',
      signal: ctl.signal
    });
    if (!r.ok) throw Error(r.status === 401 || r.status === 403 ? 'رفض الخادم الرابط' : 'تعذر الوصول إلى الخادم (' + r.status + ')');
    const rows = RQCompanion.cleanRows(await r.json()),
      cur = companionGet(sid);
    if (!cur || cur.link.c !== v.link.c) return false; // unlinked or relinked meanwhile
    const before = JSON.stringify(cur.rows || []);
    companionPut(sid, { ...cur, rows, fetchedAt: Date.now(), error: '' });
    const verdicts = await companionVerdicts(sid).catch(() => false);
    if ((JSON.stringify(rows) !== before || verdicts) && sid === state.activeStudentId && typeof render === 'function') render();
    return true;
  } catch (e) {
    const cur = companionGet(sid);
    if (cur && cur.link.c === v.link.c)
      companionPut(sid, { ...cur, error: e.name === 'AbortError' ? 'انتهت مهلة الاتصال' : e.message || 'تعذر الاتصال' });
    return false;
  } finally {
    clearTimeout(timer);
    companionBusy = false;
  }
}
function companionWhen(day) {
  try {
    return new Date(day + 'T12:00:00').toLocaleDateString('ar-EG-u-nu-arab', { weekday: 'long', day: 'numeric', month: 'long' });
  } catch {
    return day;
  }
}
/* the adults' card in the plan: paste the link once, see what the device last read, refresh or unlink */
function companionMarkup() {
  if (typeof runtimeAccount !== 'undefined' && runtimeAccount?.role === 'teacher') return '';
  const v = companionGet(),
    p = companionToday(),
    name = esc(student().name);
  if (!v)
    return `<section class="card companion-card" id="companionCard"><h2>الربط بلوحة المعلمة</h2><p class="muted">إن كانت المعلمة تتابع ${name} في لوحة المعلمة، الصق هنا رابط الربط الذي يصدره ولي الأمر من اللوحة (الإعدادات ← أجهزة الأطفال). بعدها يعرض التطبيق مقطع اليوم الذي حددته المعلمة بدل خطته هو.</p><textarea id="companionLink" rows="3" dir="ltr" placeholder="rq1.…" aria-label="رابط الربط"></textarea><div class="actions"><button type="button" class="btn" id="companionSave">ربط</button></div></section>`;
  const status = p
    ? `<p><strong>${p.stale ? 'آخر مقطع' : 'مقطع اليوم'}:</strong> ص ${arabicDigits(p.page)}، السطور ${arabicDigits(p.from)}–${arabicDigits(p.to)}${p.stale ? ` (${esc(companionWhen(p.day))})` : ''}</p>`
    : `<p class="muted">لم يصل مقطع من المعلمة في الأيام السبعة الأخيرة، فالتطبيق يعرض خطته هو حتى يصل.</p>`;
  const when = v.fetchedAt
    ? 'آخر قراءة من الخادم: ' +
      new Date(v.fetchedAt).toLocaleString('ar-EG-u-nu-arab', { weekday: 'long', hour: 'numeric', minute: '2-digit' })
    : 'لم يُقرأ الخادم بعد';
  return `<section class="card companion-card" id="companionCard"><h2>مربوط بلوحة المعلمة</h2><p class="muted">خطة ${name} من المعلمة: التطبيق يعرض المقطع الذي حددته، ولا يختار جديدًا من عنده. يبقى للطفل أن يفتح أي سورة من المصحف التعليمي.</p>${status}<p class="muted">${esc(when)}${v.error ? ' · ' + esc(v.error) : ''}</p><div class="actions"><button type="button" class="btn outline" id="companionRefresh">تحديث الآن</button><button type="button" class="btn outline danger" id="companionClear">فك الربط</button></div></section>`;
}
function bindCompanion() {
  const save = $('#companionSave');
  if (save)
    save.onclick = async () => {
      const link = RQCompanion.parseLink($('#companionLink').value);
      if (!link) return toast('هذا ليس رابط ربط صالحًا. انسخه كاملًا من لوحة المعلمة.');
      const sid = state.activeStudentId;
      companionPut(sid, { link, rows: [], fetchedAt: 0, error: '' });
      render();
      await companionFetch(sid, true);
      render();
      toast(companionGet(sid)?.error ? 'حُفظ الربط، وتعذرت القراءة الآن: ' + companionGet(sid).error : 'رُبط الجهاز بلوحة المعلمة');
    };
  const refresh = $('#companionRefresh');
  if (refresh)
    refresh.onclick = async () => {
      refresh.disabled = true;
      await companionFetch(state.activeStudentId, true);
      render();
    };
  const clear = $('#companionClear');
  if (clear)
    clear.onclick = () => {
      if (!confirm(`فك ربط ${student().name} بلوحة المعلمة؟ يعود التطبيق إلى خطته هو.`)) return;
      companionPut(state.activeStudentId, null);
      render();
    };
  if (companionGet()) void companionFetch();
  void companionApplyVerdicts();
}
window.addEventListener('online', () => void companionFetch(state.activeStudentId, true));

/* ===== Build 32 (owner decisions 29 Nov 2026): recordings to the teacher through the server =====
   The child sends an attempt with a button; the parent listens to it in the dashboard and forwards it or keeps it back; the teacher or her assistant
   judges it there; the verdict comes back here on the same ten-minute cadence. The device code uploads this child's recordings only and reads their
   verdicts only. The server keeps the sound until the verdict (14 days at most); the recording stays on this device.
   A verdict becomes a review of the family account (relayed from the teacher) only while the adults' space is open: a child's view never writes reviews. */
const companionSending = new Set();
function companionSent(sid = state.activeStudentId) {
  return companionGet(sid)?.sent || {};
}
function companionMark(sid, subId, patch) {
  const cur = companionGet(sid);
  if (!cur) return;
  const sent = { ...(cur.sent || {}) };
  sent[subId] = { ...(sent[subId] || {}), ...patch };
  const keys = Object.keys(sent);
  if (keys.length > 200)
    keys
      .sort((a, b) => (sent[a].at || 0) - (sent[b].at || 0))
      .slice(0, keys.length - 200)
      .forEach(k => delete sent[k]);
  companionPut(sid, { ...cur, sent });
}
function companionError(status, message) {
  const m = String(message || '');
  if (/daily limit/.test(m)) return 'أرسلت عشر محاولات اليوم؛ أرسل الباقي غدًا.';
  if (/pending limit/.test(m)) return 'ثلاثون محاولة تنتظر المعلمة؛ انتظر حكمها.';
  if (/storage limit/.test(m)) return 'مساحة الخادم ممتلئة الآن؛ أرسلها بعد أن تحكم المعلمة على ما ينتظر.';
  if (/bad code/.test(m) || status === 401 || status === 403) return 'رفض الخادم الرابط؛ اطلب من أهلك رابطًا جديدًا.';
  if (status === 404) return 'الخادم لم يُحدَّث بعد لاستقبال التسجيلات.';
  return 'تعذر الوصول إلى الخادم (' + status + ')';
}
async function companionRpc(link, fn, body, ms = 30000) {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(link.u + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { apikey: link.k, Authorization: 'Bearer ' + link.k, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: link.c, ...body }),
      credentials: 'omit',
      signal: ctl.signal
    });
    if (!r.ok) {
      let m = '';
      try {
        m = (await r.json())?.message;
      } catch {}
      throw Error(companionError(r.status, m));
    }
    return r.status === 204 ? null : await r.json();
  } catch (e) {
    throw e.name === 'AbortError' ? Error('انتهت مهلة الاتصال') : e;
  } finally {
    clearTimeout(timer);
  }
}
/* whether an attempt can go to the teacher from this device: linked, with its sound, and not judged here already */
function companionCanSend(s, sid = state.activeStudentId) {
  return !!(
    companionGet(sid) &&
    s?.type === 'submission' &&
    s.studentId === sid &&
    s.pruned === undefined &&
    kindNames[s.payload?.kind] &&
    surahs.some(x => x.name === s.payload.surah) &&
    Number.isInteger(s.payload.fromAyah) &&
    Number.isInteger(s.payload.toAyah)
  );
}
async function companionSend(subId, sid = state.activeStudentId) {
  const v = companionGet(sid),
    sub = state.events.find(e => e.id === subId && e.type === 'submission' && e.studentId === sid);
  if (!v) throw Error('هذا الجهاز غير مربوط بلوحة المعلمة.');
  if (!companionCanSend(sub, sid)) throw Error('هذه المحاولة لا تُرسل إلى المعلمة.');
  if (companionSending.has(subId)) return companionSent(sid)[subId];
  const was = companionSent(sid)[subId];
  if (was && !['failed', 'sending'].includes(was.status)) return was; // sent already: the server keeps one per attempt
  if (!navigator.onLine) throw Error('لا اتصال بالإنترنت الآن؛ أرسلها حين يعود.');
  companionSending.add(subId);
  companionMark(sid, subId, { status: 'sending', at: Date.now(), error: '' });
  try {
    const original = await RQStorage.resolveEvent(db, sub),
      a = RQCompanion.audioParts(original?.payload?.audio),
      p = sub.payload;
    if (!a) throw Error('تعذر تجهيز صوت المحاولة.');
    const rows = await companionRpc(v.link, 'recording_begin', {
        p_client_id: subId,
        p_surah: surahs.find(x => x.name === p.surah).id,
        p_from: p.fromAyah,
        p_to: p.toAyah,
        p_kind: p.kind,
        p_day: p.studyDay || localDay(new Date(sub.createdAt)),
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
    if (!companionGet(sid) || companionGet(sid).link.c !== v.link.c) throw Error('تغيّر ربط الجهاز أثناء الإرسال.');
    companionMark(sid, subId, { status, at: Date.now(), error: '' });
    return companionSent(sid)[subId];
  } catch (e) {
    if (companionGet(sid)) companionMark(sid, subId, { status: 'failed', error: e.message || 'تعذر الإرسال' });
    throw e;
  } finally {
    companionSending.delete(subId);
  }
}
/* the verdicts for what this device sent; true when something changed */
async function companionVerdicts(sid = state.activeStudentId) {
  const v = companionGet(sid),
    sent = v?.sent || {};
  if (!v || !navigator.onLine) return false;
  const open = Object.values(sent).some(e => !['failed', 'sending'].includes(e.status) && Date.now() - (e.at || 0) < 15 * 864e5);
  if (!open) return false;
  const rows = RQCompanion.cleanVerdicts(await companionRpc(v.link, 'recording_verdicts', {}, 15000)),
    cur = companionGet(sid);
  if (!cur || cur.link.c !== v.link.c) return false;
  const next = { ...(cur.sent || {}) };
  let changed = false;
  for (const r of rows) {
    const e = next[r.clientId];
    if (!e || ['sending'].includes(e.status)) continue; // only what this device sent
    const patch = { status: r.status, recitation: r.recitation, note: r.note, judgedBy: r.judgedBy, judgedAt: r.judgedAt, error: '' };
    if (Object.keys(patch).some(k => (e[k] ?? null) !== (patch[k] ?? null))) {
      next[r.clientId] = { ...e, ...patch };
      changed = true;
    }
  }
  if (changed) {
    companionPut(sid, { ...cur, sent: next });
    void companionApplyVerdicts();
  }
  return changed;
}
/* in the adults' space: each new verdict becomes the family account's review «اعتمده: المعلمة · كما أدخلته الأسرة» */
let companionApplying = false;
async function companionApplyVerdicts() {
  if (companionApplying || typeof runtimeAccount === 'undefined' || runtimeAccount?.role !== 'family') return 0;
  if (typeof isChildView !== 'function' || isChildView() || typeof adultLocked !== 'function' || adultLocked()) return 0;
  companionApplying = true;
  let n = 0;
  try {
    for (const st of state.students || []) {
      const sent = companionSent(st.id);
      for (const [subId, e] of Object.entries(sent)) {
        if (!RQCompanion.judged(e.status) || !e.judgedAt || e.applied === e.judgedAt) continue;
        const sub = state.events.find(x => x.id === subId && x.type === 'submission' && x.studentId === st.id),
          last = sub ? RQ.latestReview(state, subId) : null;
        let error = '';
        if (!sub) error = 'حُذفت المحاولة من الجهاز';
        else if (last && last.payload.by !== 'family') error = 'عليها تقييم موقّع من معلم';
        else
          try {
            await addFamilyJudgement(subId, e.status, e.status === 'by-heart' ? e.recitation : undefined, {
              relay: 'teacher',
              heardBy: { name: e.judgedBy === 'asst' ? 'المساعدة' : 'المعلمة', rank: 'teacher' }
            });
            n++;
          } catch (err) {
            error = err.message || 'تعذر إدخال الحكم';
          }
        companionMark(st.id, subId, { applied: e.judgedAt, applyError: error });
      }
    }
  } finally {
    companionApplying = false;
  }
  if (n) toast(`أُدخل ${n === 1 ? 'حكم واحد' : n === 2 ? 'حكمان' : arabicDigits(n) + ' أحكام'} من لوحة المعلمة في سجل التسميع.`);
  return n;
}
/* under each attempt in the child's view: the button, or where the attempt is now */
function companionSubMarkup(s, reviewed) {
  if (!companionCanSend(s)) return '';
  const e = companionSent()[s.id];
  if (!e)
    return reviewed
      ? ''
      : `<div class="companion-send"><button type="button" class="btn" data-companion-send="${esc(s.id)}">✉ أرسله للمعلمة</button></div>`;
  const text = RQCompanion.sentText(companionSending.has(s.id) ? { ...e, status: 'sending' } : e);
  return `<div class="companion-send note" role="status">${esc(text)}${e.note && RQCompanion.judged(e.status) ? `<br>ملاحظتها: «${esc(e.note)}»` : ''}${e.status === 'failed' && !companionSending.has(s.id) ? ` <button type="button" class="btn outline" data-companion-send="${esc(s.id)}">أعد الإرسال</button>` : ''}</div>`;
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest?.('[data-companion-send]');
  if (!b) return;
  b.disabled = true;
  const id = b.dataset.companionSend,
    p = companionSend(id);
  if (typeof render === 'function') render(); // shows «تُرسل الآن…»
  try {
    const e = await p;
    toast(e?.status === 'awaiting' ? 'أُرسلت محاولتك. يرسلها أهلك إلى المعلمة.' : RQCompanion.sentText(e) || 'أُرسلت.');
  } catch (err) {
    toast(err.message || 'تعذر الإرسال.');
  }
  if (typeof render === 'function') render();
});
