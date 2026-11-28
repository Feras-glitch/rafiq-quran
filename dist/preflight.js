/* Review of build 5 (م6): the app needs a system WebView or browser from 2021 or later (Chrome 93: Array.prototype.at, Object.hasOwn, WebCrypto,
   IndexedDB). An older one used to show an empty page with no word. This file runs first, in old syntax, and says what to update. */
(function () {
  var ok = true;
  try {
    ok =
      typeof [].at === 'function' &&
      typeof Object.hasOwn === 'function' &&
      !!window.crypto &&
      !!window.crypto.subtle &&
      !!window.indexedDB &&
      typeof Promise === 'function' &&
      typeof TextEncoder === 'function';
  } catch (e) {
    ok = false;
  }
  window.RQPreflightOk = ok;
  if (ok) return;
  var android = /Android/i.test(navigator.userAgent || '');
  document.addEventListener('DOMContentLoaded', function () {
    var box = document.createElement('section');
    box.setAttribute('role', 'alert');
    box.style.cssText = 'max-width:560px;margin:48px auto;padding:24px;font:20px/1.8 sans-serif;direction:rtl;text-align:right';
    box.innerHTML =
      '<h1 style="font-size:24px">يحتاج هذا الجهاز تحديثًا قبل رفيق القرآن</h1><p>' +
      (android
        ? 'افتح متجر Google Play وحدّث «Android System WebView» و«Google Chrome»، ثم أغلق رفيق القرآن وافتحه من جديد.'
        : 'حدّث المتصفح إلى إصدار حديث، ثم افتح الصفحة من جديد.') +
      '</p><p style="color:#555;font-size:16px">بياناتك المحفوظة على الجهاز لم تُمس.</p>';
    document.body.innerHTML = '';
    document.body.appendChild(box);
  });
})();
