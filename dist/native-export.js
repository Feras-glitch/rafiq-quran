'use strict';
let nativeExporter = null;
async function readExportChunk(blob) {
  const buffer = blob.arrayBuffer
      ? await blob.arrayBuffer()
      : await new Promise((ok, no) => {
          const reader = new FileReader();
          reader.onload = () => ok(reader.result);
          reader.onerror = () => no(Error('تعذر قراءة جزء الملف.'));
          reader.readAsArrayBuffer(blob);
        }),
    bytes = new Uint8Array(buffer);
  if (!crypto.subtle) throw Error('تعذر التحقق من الملف؛ حدّث Android System WebView ثم أعد المحاولة.');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { base64: btoa(binary), sha256: [...hash].map(b => b.toString(16).padStart(2, '0')).join('') };
}
function confirmedBackupMarkup() {
  if (!RQNativeExport.supported(window.RQNative)) return '';
  let saved = 0;
  try {
    saved = Number(window.RQNative.lastBackupSaved());
  } catch {}
  return `<p class="muted" id="nativeBackupSaved">${Number.isFinite(saved) && saved > 0 ? 'آخر نسخة أكد الهاتف حفظها: ' + esc(new Date(saved).toLocaleString('ar-EG')) : 'احتفظ بنسخة خارج التطبيق. سيظهر هنا وقت آخر حفظ ناجح على الهاتف.'}</p>`;
}
function nativeExportProgress(event) {
  const banner = $('#nativeExportBanner');
  if (!banner) return;
  banner.hidden = false;
  if (event.phase === 'preparing' && banner.dataset.exportId === event.id && banner.dataset.exportPhase === 'preparing') {
    const progress = banner.querySelector('progress'),
      percent = banner.querySelector('[data-export-percent]');
    if (progress && event.total > 0) progress.value = event.bytes;
    if (percent) percent.textContent = event.total > 0 ? fmt(Math.floor((event.bytes / event.total) * 100)) + '٪' : size(event.bytes);
    return;
  }
  banner.dataset.exportId = event.id;
  banner.dataset.exportPhase = event.phase;
  const preparing = event.phase === 'preparing',
    waiting = event.phase === 'waiting',
    label = preparing ? 'جارٍ تجهيز الملف للحفظ…' : waiting ? 'اختر مكان حفظ الملف في نافذة الهاتف.' : event.message;
  banner.innerHTML = `<div><strong>${esc(label)}</strong>${preparing ? `<progress ${event.total > 0 ? `value="${event.bytes}" max="${event.total}"` : ''} aria-label="تقدم تجهيز الملف" aria-live="off"></progress><span data-export-percent aria-live="off">${fmt(Math.floor((event.bytes / event.total) * 100))}٪</span>` : ''}</div>${preparing ? '<button class="btn outline" id="cancelNativeExport">إلغاء التجهيز</button>' : waiting ? '' : '<button class="btn outline" id="dismissNativeExport">إغلاق الرسالة</button>'}`;
  $('#cancelNativeExport')?.addEventListener('click', () => nativeExporter?.cancel());
  $('#dismissNativeExport')?.addEventListener('click', () => (banner.hidden = true));
  if (event.phase === 'saved' && $('#nativeBackupSaved')) $('#nativeBackupSaved').outerHTML = confirmedBackupMarkup();
}
async function saveNativePackage(blob, name) {
  if (RQNativeExport.supported(window.RQNative)) {
    if (!nativeExporter)
      nativeExporter = RQNativeExport.create(window.RQNative, { readChunk: readExportChunk, onProgress: nativeExportProgress });
    return nativeExporter.save(blob, name);
  }
  if (blob.size > 24 * 1024 * 1024) throw Error('نسخة أندرويد القديمة تحفظ حتى ٢٤ ميغابايت. حدّث التطبيق للحفظ حتى ٩٦ ميغابايت.');
  const data = await blobDataUrl(blob);
  window.RQNative.savePackage(name, data.split(',')[1]);
  toast('اختر مكان الحفظ وانتظر تأكيد الهاتف.');
}
window.RQNativeExportEvent = event => nativeExporter?.onEvent(event);
