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
    if (JSON.stringify(rows) !== before && sid === state.activeStudentId && typeof render === 'function') render();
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
}
window.addEventListener('online', () => void companionFetch(state.activeStudentId, true));
