/* Short packs (a teacher's review or assignment, no audio) as a QR picture: the family scans it with the phone camera instead of handling a file.
   Text form: "RQ1:" + the same JSON a .rqpack would hold, so the existing preview/import path validates it. */
const QR_PREFIX = 'RQ1:',
  QR_MAX_BYTES = 1500;
let qrScanStop = null;
// Cheap structural check before any serialization: a full backup with audio must never be stringified just to learn it is too big (review 0.37).
function qrLikely(pack) {
  if (!pack || ['backup', 'multipart'].includes(pack.kind) || pack.format === 'rafiq-learning-backup') return false;
  let budget = QR_MAX_BYTES * 3;
  const walk = v => {
    if (budget < 0) return false;
    if (typeof v === 'string') {
      budget -= v.length;
      return !v.startsWith('data:audio/') && budget >= 0;
    }
    if (v && typeof v === 'object') {
      for (const x of Array.isArray(v) ? v : Object.values(v)) if (!walk(x)) return false;
    }
    return true;
  };
  return walk(pack);
}
function qrEligible(pack, bytes) {
  return pack && !['backup', 'multipart'].includes(pack.kind) && bytes <= QR_MAX_BYTES && !JSON.stringify(pack).includes('data:audio/');
}
function offerQr(pack, target) {
  const box = $(target);
  if (!box || !qrLikely(pack)) return;
  const text = QR_PREFIX + JSON.stringify(pack),
    bytes = new TextEncoder().encode(text);
  if (!qrEligible(pack, bytes.length)) return;
  let code;
  try {
    code = RQQr.encodeBytes(bytes, 'L');
  } catch {
    return;
  }
  const wrap = document.createElement('div');
  wrap.className = 'qr-offer';
  wrap.innerHTML = `<button type="button" class="btn outline" id="showQr">▦ عرض كرمز QR (${fmt(bytes.length)} بايت)</button><div class="qr-box" id="qrBox" hidden>${RQQr.toSvg(code, { scale: 3 })}<p class="muted">يمسحه ولي الأمر من «تبادل الملفات ← مسح رمز». الرمز يحمل التقييم نفسه بلا صوت؛ من يراه يقرأه.</p><button type="button" class="btn outline" id="printQr">طباعة الرمز</button></div>`;
  box.appendChild(wrap);
  $('#showQr').onclick = () => {
    $('#qrBox').hidden = !$('#qrBox').hidden;
  };
  $('#printQr').onclick = () => (typeof printNow === 'function' ? printNow() : window.print());
}
function qrScanPanel() {
  return `<section class="card"><h2>مسح رمز من هاتف المعلم</h2><p class="muted">للتقييمات القصيرة بلا صوت. تُعرض الحزمة للمراجعة قبل الحفظ كأي ملف.</p><div class="actions"><button class="btn outline" id="scanQr">📷 مسح رمز QR</button></div><details><summary>أو الصق نص الرمز</summary><textarea id="qrText" rows="3" placeholder="RQ1:{...}"></textarea><button class="btn outline" id="qrTextImport" type="button">استيراد النص</button></details></section>`;
}
async function importQrText(text) {
  const t = String(text || '').trim();
  if (!t.startsWith(QR_PREFIX)) throw Error('هذا ليس رمز رفيق القرآن.');
  if (t.length > QR_MAX_BYTES * 2) throw Error('الرمز أكبر من المتوقع.');
  let value;
  try {
    value = JSON.parse(t.slice(QR_PREFIX.length));
  } catch {
    throw Error('تعذرت قراءة الرمز؛ امسحه مرة أخرى أو الصق النص كاملًا.');
  }
  if (value?.format === 'rafiq-encrypted') throw Error('الرموز لا تحمل حزمًا مشفرة؛ استعمل الملف.');
  requireAdult();
  await previewImport(value);
}
async function scanQr() {
  if (typeof BarcodeDetector === 'undefined') {
    toast('هذا المتصفح لا يقرأ الرموز بالكاميرا؛ الصق نص الرمز بدل ذلك.');
    return;
  }
  const d = $('#importDialog');
  d.innerHTML = `<h2>وجّه الكاميرا إلى الرمز</h2><video id="qrVideo" autoplay playsinline muted style="width:100%;border-radius:12px;background:#000"></video><p class="muted" id="qrScanStatus" role="status">جارٍ فتح الكاميرا…</p><div class="actions"><button class="btn outline" type="button" id="qrScanCancel">إلغاء</button></div>`;
  if (!d.open) d.showModal();
  let stream = null,
    active = true;
  const stop = () => {
    active = false;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    qrScanStop = null;
  };
  qrScanStop = stop;
  $('#qrScanCancel').onclick = () => {
    stop();
    d.close();
  }; // Escape or any other close also releases the camera.
  d.addEventListener('close', stop, { once: true });
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('#qrVideo');
    if (!v || !active) {
      stop();
      return;
    }
    v.srcObject = stream;
    const formats = await (
      typeof BarcodeDetector.getSupportedFormats === 'function' ? BarcodeDetector.getSupportedFormats() : Promise.resolve(['qr_code'])
    ).catch(() => []);
    if (!formats.includes('qr_code')) {
      stop();
      d.close();
      toast('قارئ الرموز غير متاح في هذا الهاتف؛ الصق نص الرمز بدلًا من ذلك.');
      return;
    }
    const det = new BarcodeDetector({ formats: ['qr_code'] });
    $('#qrScanStatus').textContent = 'جارٍ البحث عن الرمز…';
    let fails = 0;
    const until = Date.now() + 60000;
    while (active && d.open) {
      try {
        const codes = await det.detect(v);
        fails = 0;
        const hit = codes.find(c => String(c.rawValue || '').startsWith(QR_PREFIX));
        if (hit) {
          stop();
          d.close();
          await importQrText(hit.rawValue);
          return;
        }
      } catch {
        if (++fails >= 3) {
          stop();
          if (d.open) d.close();
          toast('تعذرت قراءة الرموز بالكاميرا في هذا الهاتف؛ الصق نص الرمز بدلًا من ذلك.');
          return;
        }
      }
      if (Date.now() > until) {
        stop();
        if (d.open) d.close();
        toast('لم يُعثر على رمز خلال دقيقة. قرّب الهاتف، أو الصق نص الرمز.');
        return;
      }
      await new Promise(r => setTimeout(r, 250));
    }
  } catch (e) {
    stop();
    if (d.open) d.close();
    toast(e.name === 'NotAllowedError' ? 'لم يُسمح بالكاميرا.' : e.message || 'تعذر فتح الكاميرا.');
  }
}
function bindQr() {
  if ($('#scanQr')) $('#scanQr').onclick = () => scanQr().catch(e => toast(e.message));
  if ($('#qrTextImport')) $('#qrTextImport').onclick = () => importQrText($('#qrText').value).catch(e => toast(e.message));
}
