'use strict';
/* Build 28 (owner, 19 Nov 2026; cold review of build 27, ٥-٢): «مطابقة المصحف». The text of the 43 pages was checked by machine against the King Fahd
   Complex data (QPC v2: lines and words) — no difference. What a machine cannot say is that each page, as drawn on this device, matches the printed
   Madina mushaf. Here an adult who knows the Quran (the teacher or the sheikh) compares each page with his printed copy and marks it; the marks stay on
   this device, with his name and the date, and the settings page shows how many of the 43 are confirmed. */
const VERIFY_KEY = 'mushaf-verify-v1',
  VERIFY_FIRST = 562,
  VERIFY_LAST = 604;
let verifyMarks = null,
  verifyPage = VERIFY_FIRST;
async function loadVerifyMarks() {
  if (!db) return (verifyMarks = {});
  verifyMarks = await new Promise(ok => {
    try {
      const r = db.transaction('data').objectStore('data').get(VERIFY_KEY);
      r.onsuccess = () => ok(r.result && typeof r.result === 'object' && r.result.pages ? r.result.pages : {});
      r.onerror = () => ok({});
    } catch {
      ok({});
    }
  });
  return verifyMarks;
}
async function saveVerifyMark(page, mark) {
  requireAdult();
  const pages = { ...(verifyMarks || (await loadVerifyMarks())) };
  if (mark) pages[page] = mark;
  else delete pages[page];
  await new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite');
    tx.objectStore('data').put({ format: 'rafiq-mushaf-verify', version: 1, pages }, VERIFY_KEY);
    tx.oncomplete = ok;
    tx.onerror = tx.onabort = () => no(tx.error || Error('لم تُحفظ العلامة.'));
  });
  verifyMarks = pages;
}
// Build 29: marks from a restored backup fill the pages this device has not marked; a mark made here stays.
async function mergeVerifyMarks(incoming) {
  const pages = { ...(verifyMarks || (await loadVerifyMarks())) };
  let added = 0;
  for (const [k, mark] of Object.entries(incoming || {}))
    if (!pages[k] && +k >= VERIFY_FIRST && +k <= VERIFY_LAST) {
      pages[k] = {
        ok: !!mark.ok,
        by: String(mark.by).slice(0, 80),
        note: String(mark.note || '').slice(0, 300),
        at: String(mark.at).slice(0, 40)
      };
      added++;
    }
  if (!added) return 0;
  await new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite');
    tx.objectStore('data').put({ format: 'rafiq-mushaf-verify', version: 1, pages }, VERIFY_KEY);
    tx.oncomplete = ok;
    tx.onerror = tx.onabort = () => no(tx.error || Error('لم تُحفظ العلامات.'));
  });
  verifyMarks = pages;
  return added;
}
function verifyCounts() {
  const marks = verifyMarks || {},
    all = Object.values(marks);
  return { ok: all.filter(m => m.ok).length, differ: all.filter(m => !m.ok).length, total: VERIFY_LAST - VERIFY_FIRST + 1 };
}
function verifyAnchor(page) {
  const line = mushaf?.lines.find(l => l.page === page && l.type === 'ayah');
  const w = line && mushaf.words.find(x => x[0] === line.first);
  return w ? { surah: w[1], ayah: w[2] } : null;
}
function verifyStatusLine() {
  if (!verifyMarks) return '<span class="muted">…</span>';
  const c = verifyCounts();
  return c.ok === c.total
    ? `✓ راجع مختص الصفحات الـ${fmt(c.total)} كلها وأكّد مطابقتها.`
    : `أكّد مختص ${fmt(c.ok)} من ${fmt(c.total)} صفحة${c.differ ? ` · ${fmt(c.differ)} فيها اختلاف مُبلّغ عنه` : ''}.`;
}
function mushafVerifyPage() {
  requireAdult();
  if (!verifyMarks) {
    loadVerifyMarks().then(() => render());
    return heading('مطابقة المصحف', '') + '<p class="muted">…</p>';
  }
  const a = verifyAnchor(verifyPage),
    mark = verifyMarks[verifyPage],
    c = verifyCounts();
  return (
    heading('مطابقة المصحف', 'صفحة صفحة، بمصحف المدينة طبعة ١٤٢١هـ') +
    `<section class="card verify-intro"><p>طابق التطبيقُ نص الصفحات ٥٦٢–٦٠٤ آليًا مع بيانات مجمع الملك فهد (QPC) كلمةً كلمة وسطرًا سطرًا، فلم يجد اختلافًا. وتبقى مراجعة إنسان يعرف القرآن: افتح مصحف المدينة المطبوع، <strong>طبعة ١٤٢١هـ وما بعدها</strong> (الصفحة ٥٩١ فيه تنتهي عند الآية ١٠ من سورة الأعلى)، على الصفحة نفسها، وقارن الأسطر وأوائلها وأواخرها وأرقام الآيات، ثم ضع علامتك. تُحفظ العلامة على هذا الجهاز باسمك وتاريخها.</p><p><strong>${verifyStatusLine()}</strong></p><progress max="${c.total}" value="${c.ok}"></progress></section>` +
    `<section class="card"><div class="actions verify-nav"><button type="button" class="btn outline" id="verifyPrev" ${verifyPage <= VERIFY_FIRST ? 'disabled' : ''}>→ السابقة</button><label class="field">الصفحة<select id="verifyPick">${Array.from(
      { length: c.total },
      (_, i) => VERIFY_FIRST + i
    )
      .map(
        p =>
          `<option value="${p}" ${p === verifyPage ? 'selected' : ''}>${fmt(p)}${verifyMarks[p] ? (verifyMarks[p].ok ? ' ✓' : ' ✗') : ''}</option>`
      )
      .join(
        ''
      )}</select></label><button type="button" class="btn outline" id="verifyNext" ${verifyPage >= VERIFY_LAST ? 'disabled' : ''}>التالية ←</button></div>${
      a ? mushafRangeMarkup(a.surah, a.ayah, a.ayah, null, { page: verifyPage }) || '' : '<p class="empty">الصفحة غير متاحة.</p>'
    }${
      mark
        ? `<p class="note">${mark.ok ? '✓ مطابقة' : '✗ فيها اختلاف'} · ${esc(mark.by)} · ${esc(new Date(mark.at).toLocaleDateString('ar-EG-u-nu-arab', { day: 'numeric', month: 'long', year: 'numeric' }))}${mark.note ? ' · ' + esc(mark.note) : ''}</p>`
        : ''
    }<form id="verifyForm" class="verify-form"><label class="field">اسم المراجع<input name="by" maxlength="60" required value="${esc(mark?.by || verifyLastName())}"></label><label class="field">ملاحظة (إن وُجد اختلاف: السطر والكلمة)<input name="note" maxlength="300" value="${esc(mark?.note || '')}"></label><div class="actions"><button class="btn" name="ok" value="1">✓ مطابقة لمصحفي المطبوع</button><button class="btn outline" name="ok" value="0">✗ فيها اختلاف</button>${mark ? '<button type="button" class="btn outline" id="verifyClear">امسح العلامة</button>' : ''}</div></form></section>`
  );
}
function verifyLastName() {
  try {
    return localStorage.getItem('rafiq-verify-by') || '';
  } catch {
    return '';
  }
}
function bindMushafVerify() {
  if (!$('#verifyForm')) return;
  const go = p => {
    verifyPage = Math.min(VERIFY_LAST, Math.max(VERIFY_FIRST, p));
    render();
  };
  $('#verifyPrev').onclick = () => go(verifyPage - 1);
  $('#verifyNext').onclick = () => go(verifyPage + 1);
  $('#verifyPick').onchange = e => go(+e.target.value);
  $('#verifyClear')?.addEventListener('click', async () => {
    try {
      await saveVerifyMark(verifyPage, null);
      render();
    } catch (e) {
      toast(e.message);
    }
  });
  $('#verifyForm').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target),
      by = String(f.get('by') || '').trim(),
      ok = e.submitter?.value === '1',
      note = String(f.get('note') || '').trim();
    try {
      if (!by || /[<>]/.test(by)) throw Error('اكتب اسم المراجع.');
      if (!ok && !note) throw Error('اكتب موضع الاختلاف: السطر والكلمة.');
      await saveVerifyMark(verifyPage, { ok, by, note: note.slice(0, 300), at: new Date().toISOString() });
      try {
        localStorage.setItem('rafiq-verify-by', by);
      } catch {}
      toast(ok ? 'حُفظت: الصفحة مطابقة.' : 'حُفظ الاختلاف. أرسله إلى من يعدّ التطبيق ليُصحَّح.');
      if (ok && verifyPage < VERIFY_LAST) verifyPage++;
      render();
    } catch (err) {
      toast(err.message);
    }
  };
}
