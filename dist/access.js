'use strict';
let lastAdultRole = 'student',
  adultPolicy = null,
  accessLoaded = false,
  accessTimer = null,
  accessBusy = false;
const adultSession = RQAccess.session(),
  accessChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rafiq-adult-access-v1') : null;
/* Owner decision (10 Nov 2026): a short number for the adults' space. The record lives in the account's own (encrypted) data, never in a backup. */
let adultPin = null,
  deviceOpen = false;
function pinRead() {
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
        r = tx.objectStore('data').get(RQAccess.PIN_KEY);
      r.onsuccess = () => {
        try {
          settle(ok, RQAccess.validate(r.result) || null);
        } catch (error) {
          settle(no, error);
        }
      };
      r.onerror = () => settle(no, r.error || Error('تعذر قراءة رقم الكبار.'));
      tx.onabort = () => settle(no, tx.error || Error('تعذر قراءة رقم الكبار.'));
    } catch (error) {
      settle(no, error);
    }
  });
}
function pinStore(next) {
  if (next) RQAccess.validate(next);
  return new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite'),
      store = tx.objectStore('data');
    if (next) store.put(next, RQAccess.PIN_KEY);
    else store.delete(RQAccess.PIN_KEY);
    tx.oncomplete = () => ok(next);
    tx.onabort = () => no(tx.error || Error('لم يُحفظ رقم الكبار.'));
    tx.onerror = () => {};
  });
}
function adultLocked() {
  return !accessLoaded || !adultSession.allowed(adultPolicy);
}
function adultTicket() {
  if (adultLocked() || isChildView()) throw Error('افتح مساحة الكبار أولًا.');
  return adultSession.ticket(adultPolicy);
}
function checkAdultTicket(ticket) {
  adultSession.assert(adultPolicy, ticket);
  if (isChildView()) throw Error('عُدت إلى مساحة الطفل؛ أعد فتح مساحة الكبار.');
}
function requireAdult() {
  return adultTicket();
}
function readAdultPolicy() {
  return new Promise((ok, no) => {
    const tx = db.transaction('data'),
      r = tx.objectStore('data').get('adult-access-v1');
    let value;
    r.onsuccess = () => {
      try {
        value = RQAccess.validate(r.result);
      } catch (error) {
        no(error);
      }
    };
    tx.oncomplete = () => ok(value);
    tx.onerror = () => no(tx.error);
    tx.onabort = () => no(tx.error || Error('تعذر قراءة قفل مساحة الكبار.'));
  });
}
async function loadAdultAccess({ authenticatedStartup = false } = {}) {
  adultPolicy = await readAdultPolicy();
  try {
    adultPin = await pinRead();
  } catch {
    adultPin = null;
  }
  try {
    deviceOpen = typeof runtimeAccount !== 'undefined' && !!runtimeAccount && (await RQAccountsUI.device().has(runtimeAccount.id));
  } catch {
    deviceOpen = false;
  }
  accessLoaded = true;
  if (adultPolicy) {
    lastAdultRole = typeof runtimeAccount !== 'undefined' && runtimeAccount ? runtimeAccount.role : state.role;
    if (!authenticatedStartup) adultSession.lock();
    adultView = false;
    state.role = 'student';
  }
}
function storeAdultPolicy(expected, next) {
  RQAccess.validate(next);
  return new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite'),
      store = tx.objectStore('data'),
      r = store.get('adult-access-v1');
    let reason;
    r.onsuccess = () => {
      try {
        const saved = RQAccess.validate(r.result);
        if (RQ.canonical(saved) !== RQ.canonical(expected)) throw Error('تغيّر قفل المساحة في نافذة أخرى؛ أعد فتح التطبيق.');
        store.put(next, 'adult-access-v1');
      } catch (error) {
        reason = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => ok(next);
    tx.onerror = () => no(reason || tx.error);
    tx.onabort = () => no(reason || tx.error || Error('لم يُحفظ القفل؛ الإعداد السابق باقٍ.'));
  });
}
function clearAccessForms() {
  document.querySelectorAll('input[type="password"]').forEach(i => (i.value = ''));
}
/* build 28: each touch or key in the adults' space moves its five-minute lock forward (at most every twenty seconds) */
let adultTouchedAt = 0;
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function')
  for (const type of ['pointerdown', 'keydown'])
    document.addEventListener(
      type,
      () => {
        const now = Date.now();
        if (now - adultTouchedAt < 20000 || !accessTimer || !adultSession.touch(now)) return;
        adultTouchedAt = now;
        clearTimeout(accessTimer);
        accessTimer = setTimeout(() => lockAdultAccess({ notify: true }), RQAccess.SESSION_MS);
      },
      true
    );
function lockAdultAccess({ notify = false } = {}) {
  adultSession.lock();
  if (typeof cancelImportTask === 'function') cancelImportTask();
  clearTimeout(accessTimer);
  accessTimer = null;
  clearAccessForms();
  lockSigning();
  if (accessLoaded && !adultPolicy) return;
  if (['teacher', 'family'].includes(state.role)) lastAdultRole = state.role;
  adultView = false;
  state.role = 'student';
  pendingPack = null;
  for (const id of ['accessDialog', 'importDialog', 'manualTimingDialog', 'lineDialog']) {
    const dialog = $('#' + id);
    if (dialog?.open) dialog.close();
    if (id !== 'accessDialog' && dialog) dialog.innerHTML = '';
  }
  if (downloadUrl) {
    URL.revokeObjectURL(downloadUrl);
    downloadUrl = null;
  }
  nativeExporter?.cancel();
  audioAbort?.abort();
  void stopAllMedia(true);
  if (ready) {
    render();
    if (notify) toast('أُقفلت مساحة الكبار. درس الطفل ما زال متاحًا.');
  }
}
function accessNotice() {
  if (typeof vaultHeader === 'function' && vaultHeader())
    return 'بيانات التعلم مشفرة على هذا الجهاز؛ رمز الاستعادة المكتوب عند إنشاء الحساب يعيد فتحها إن نُسيت الكلمة.';
  if (typeof runtimeAccount !== 'undefined' && runtimeAccount)
    return 'حساب من نسخة سابقة لم يُشفّر بعد؛ شفّره من «عن التطبيق وحسابي ← تشفير بيانات هذا الحساب».';
  return adultPolicy
    ? 'قفل محلي لمساحة الكبار مفعّل؛ الملفات المحلية نفسها غير مشفرة بهذا القفل.'
    : 'الأدوار للتجربة وليست حسابات. يمكنك تفعيل قفل مساحة الكبار من «عن التطبيق وحسابي»؛ هذا القفل وحده لا يشفّر التسجيلات.';
}
function accessPanel() {
  if (typeof runtimeAccount !== 'undefined' && runtimeAccount)
    return `<section class="card" style="margin-top:20px"><h2>حساب ${esc(runtimeAccount.name)}</h2><p>${runtimeAccount.role === 'teacher' ? 'معلم — التكليف والتقييم' : 'أسرة — الأطفال والمتابعة'}. بيانات الحساب مستقلة عن الحسابات الأخرى على الجهاز.</p><p class="note">كلمة الحساب تفتح مساحة الكبار، ورقم الكبار القصير إن عيّنته. تُقفل عند مغادرة التطبيق أو خمس دقائق دون استعمال، ويبقى درس الطفل متاحًا داخل الحساب حتى تبديله. ${typeof vaultHeader === 'function' && vaultHeader() ? 'بيانات التعلم مشفرة على هذا الجهاز، ورمز الاستعادة يعيد الوصول إن نسيت الكلمة.' : 'هذا الحساب من نسخة سابقة ولم يُشفّر بعد؛ يمكنك تشفيره أدناه.'} احمِ الجهاز بقفل الشاشة وصدّر نسخة احتياطية.</p><button class="btn" id="configureAdultAccess">تغيير كلمة حماية الحساب</button> <button class="btn outline" id="lockAdultNow">قفل والعودة للطفل</button></section>${pinPanel()}`;
  return `<section class="card" style="margin-top:20px"><h2>قفل مساحة الكبار على هذا الجهاز</h2><p>${adultPolicy ? 'القفل مفعّل. تُطلب كلمة الحماية عند فتح مساحة الكبار بعد مغادرة التطبيق أو خمس دقائق دون استعمال.' : 'اختياري: يمنع الانتقال من واجهة الطفل إلى ملفات الطلاب والتقييم والتبادل عبر الواجهة دون كلمة حماية.'}</p><p class="note">هذا قفل للواجهة على هذا الجهاز، وليس حسابات مستخدمين أو تشفيرًا للتسجيلات. احمِ الهاتف بقفل الشاشة. لا ينتقل القفل ضمن ملفات التعلم أو نسخها الاحتياطية.</p>${RQAccess.supported() ? `<button class="btn" id="configureAdultAccess">${adultPolicy ? 'تغيير كلمة الحماية' : 'تفعيل قفل مساحة الكبار'}</button>` : '<p class="note">تفعيل القفل وفتحه يحتاجان اتصال HTTPS أو تطبيق أندرويد المثبت. لن نستخدم بديلًا ضعيفًا لكلمة الحماية.</p>'}${adultPolicy ? ' <button class="btn outline" id="lockAdultNow">قفل والعودة للطفل</button>' : ''}<p class="muted">اختر عبارة من ١٢ إلى ١٢٨ حرفًا واحتفظ بها بأمان؛ لا يمكن استرجاعها من التطبيق. لا تمسح بيانات التطبيق إذا نسيتها.</p></section>`;
}
function showAccessError(error) {
  const box = $('#accessError');
  if (box) box.textContent = error.message || String(error);
}
async function openAdultSpace() {
  if (accessBusy) return;
  await stopAllMedia(true);
  if (!adultLocked()) {
    adultView = true;
    render();
    return;
  }
  try {
    adultPin = await pinRead();
  } catch {
    adultPin = null;
  }
  const dialog = $('#accessDialog'),
    passForm =
      '<form id="unlockAdultAccess"><label class="field">كلمة حماية الحساب<input name="password" type="password" autocomplete="current-password" maxlength="256" required></label>' +
      (adultPin ? '' : '<p id="accessError" role="alert"></p>') +
      '<button class="btn' +
      (adultPin ? ' outline' : '') +
      '" type="submit">فتح المساحة بالكلمة</button></form>';
  dialog.innerHTML =
    '<h2>مساحة الكبار مقفلة</h2><p>اطلب من الكبار فتحها. يمكنك العودة إلى درسك دون أي رقم.</p>' +
    (adultPin
      ? '<form id="unlockAdultPin"><label class="field">رقم الكبار<input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" required autofocus></label><p id="accessError" role="alert"></p><button class="btn" type="submit">فتح المساحة</button></form><details class="access-password"><summary>نسيت الرقم؟ افتح بكلمة الحساب</summary>' +
        passForm +
        '</details>'
      : passForm) +
    '<button class="btn outline" id="cancelAdultAccess" type="button">العودة للطفل</button>';
  dialog.showModal();
  $('#cancelAdultAccess').onclick = () => dialog.close();
  if (adultPin)
    $('#unlockAdultPin').onsubmit = async e => {
      e.preventDefault();
      if (accessBusy) return;
      accessBusy = true;
      const button = e.submitter,
        stamp = adultSession.stamp();
      button.disabled = true;
      const pin = e.target.elements.pin.value;
      e.target.elements.pin.value = '';
      try {
        const latest = await pinRead();
        if (!latest) throw Error('أُلغي رقم الكبار؛ افتح بكلمة الحساب.');
        adultPin = latest;
        const delay = RQAccess.wait(latest);
        if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000) + ' ثانية قبل المحاولة التالية.');
        const valid = await RQAccess.verifyPin(latest, pin);
        if (adultSession.stamp() !== stamp || document.hidden || !dialog.open) throw Error('أُلغيت محاولة الفتح؛ أعد المحاولة.');
        const next = valid ? (latest.attempts ? RQAccess.cleared(latest) : latest) : RQAccess.failed(latest);
        if (next !== latest) {
          await pinStore(next);
          adultPin = next;
        }
        if (!valid)
          throw Error(
            RQAccess.wait(next) ? 'الرقم غير صحيح. انتظر ' + Math.ceil(RQAccess.wait(next) / 1000) + ' ثانية.' : 'الرقم غير صحيح.'
          );
        const policy = await readAdultPolicy();
        if (!policy) throw Error('تغيّر إعداد القفل؛ أعد فتح التطبيق.');
        adultPolicy = policy;
        if (document.hidden || !dialog.open) throw Error('أُلغيت محاولة الفتح.');
        adultSession.grant(policy, stamp);
        clearTimeout(accessTimer);
        accessTimer = setTimeout(() => lockAdultAccess({ notify: true }), RQAccess.SESSION_MS);
        state.role = lastAdultRole;
        adultView = true;
        dialog.close();
        render();
      } catch (error) {
        showAccessError(error);
      } finally {
        accessBusy = false;
        if (button.isConnected) button.disabled = false;
      }
    };

  $('#unlockAdultAccess').onsubmit = async e => {
    e.preventDefault();
    if (accessBusy) return;
    accessBusy = true;
    const button = e.submitter,
      stamp = adultSession.stamp();
    button.disabled = true;
    const password = e.target.elements.password.value;
    e.target.elements.password.value = '';
    try {
      const latest = await readAdultPolicy();
      if (!latest) throw Error('تغيّر إعداد القفل؛ أعد فتح التطبيق.');
      adultPolicy = latest;
      const delay = RQAccess.wait(latest);
      if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000) + ' ثانية قبل المحاولة التالية.');
      const valid = await RQAccess.verify(latest, password);
      if (adultSession.stamp() !== stamp || document.hidden || !dialog.open) throw Error('أُلغيت محاولة الفتح؛ أعد المحاولة.');
      const next = valid ? RQAccess.cleared(latest) : RQAccess.failed(latest);
      await storeAdultPolicy(latest, next);
      adultPolicy = next;
      accessChannel?.postMessage(
        typeof accountMessage === 'function' ? accountMessage({ revision: next.revision }) : { revision: next.revision }
      );
      if (!valid)
        throw Error(
          RQAccess.wait(next)
            ? 'كلمة الحماية غير صحيحة. انتظر ' + Math.ceil(RQAccess.wait(next) / 1000) + ' ثانية.'
            : 'كلمة الحماية غير صحيحة.'
        );
      if (document.hidden || !dialog.open) throw Error('أُلغيت محاولة الفتح.');
      adultSession.grant(next, stamp);
      clearTimeout(accessTimer);
      accessTimer = setTimeout(() => lockAdultAccess({ notify: true }), RQAccess.SESSION_MS);
      state.role = lastAdultRole;
      adultView = true;
      dialog.close();
      render();
    } catch (error) {
      showAccessError(error);
    } finally {
      accessBusy = false;
      if (button.isConnected) button.disabled = false;
    }
  };
}
function configureAdultAccess() {
  const ticket = adultTicket(),
    dialog = $('#accessDialog');
  dialog.innerHTML = `<h2>${adultPolicy ? 'تغيير كلمة حماية مساحة الكبار' : 'تفعيل قفل مساحة الكبار'}</h2><form id="saveAdultAccess">${adultPolicy ? '<label class="field">كلمة الحماية الحالية<input name="current" type="password" autocomplete="current-password" required></label>' : ''}<label class="field">كلمة الحماية الجديدة<input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label><label class="field">تأكيد كلمة الحماية<input name="confirm" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label><label class="check"><input type="checkbox" name="understood" required> سأحتفظ بها بأمان؛ استعادة البيانات المشفرة تحتاج ملف الاستعادة المستقل، وليس هذه الشاشة.</label>${typeof deviceOpen !== 'undefined' && deviceOpen && adultPolicy ? '<label class="check"><input type="checkbox" name="closeDevice"> اطلب كلمة الحساب عند كل فتح من الآن (اختر هذا إن عرف أحد الكلمة القديمة)</label>' : ''}<p id="accessError" role="alert"></p><button class="btn" type="submit">حفظ القفل</button></form><button class="btn outline" id="cancelAdultAccess" type="button">إلغاء</button>`;
  dialog.showModal();
  $('#cancelAdultAccess').onclick = () => dialog.close();
  $('#saveAdultAccess').onsubmit = async e => {
    e.preventDefault();
    if (accessBusy) return;
    accessBusy = true;
    const button = e.submitter;
    button.disabled = true;
    const form = e.target,
      password = form.elements.password.value,
      current = form.elements.current?.value,
      confirm = form.elements.confirm.value,
      understood = form.elements.understood.checked,
      closeDevice = !!form.elements.closeDevice?.checked; /* build 7 (review of build 5, م15) */
    clearAccessForms();
    try {
      checkAdultTicket(ticket);
      if (!understood) throw Error('اقرأ إقرار الحفظ قبل التفعيل.');
      if (password !== confirm) throw Error('تأكيد كلمة الحماية غير مطابق.');
      RQAccess.checkPassword(password);
      const latest = await readAdultPolicy();
      if (RQ.canonical(latest) !== RQ.canonical(adultPolicy)) throw Error('تغيّر القفل في نافذة أخرى؛ أعد فتح التطبيق.');
      if (latest) {
        const delay = RQAccess.wait(latest);
        if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000) + ' ثانية قبل المحاولة.');
        if (!(await RQAccess.verify(latest, current))) {
          checkAdultTicket(ticket);
          const failed = RQAccess.failed(latest);
          await storeAdultPolicy(latest, failed);
          adultPolicy = failed;
          accessChannel?.postMessage(
            typeof accountMessage === 'function' ? accountMessage({ revision: failed.revision }) : { revision: failed.revision }
          );
          lockAdultAccess();
          throw Error('كلمة الحماية الحالية غير صحيحة؛ أعد فتح المساحة.');
        }
      }
      const created = await RQAccess.create(password);
      checkAdultTicket(ticket);
      if (document.hidden || !dialog.open) throw Error('أُلغيت العملية عند مغادرة المساحة.');
      const next = { ...created, revision: (latest?.revision || 0) + 1 };
      await (typeof saveAccountPassword === 'function'
        ? saveAccountPassword(latest, next, current, password, ticket)
        : storeAdultPolicy(latest, next));
      adultPolicy = next;
      accessChannel?.postMessage(
        typeof accountMessage === 'function' ? accountMessage({ revision: next.revision }) : { revision: next.revision }
      );
      if (closeDevice && typeof RQAccountsUI !== 'undefined' && RQAccountsUI.device())
        try {
          await RQAccountsUI.device().forget(runtimeAccount.id);
          deviceOpen = false;
        } catch {}
      dialog.close();
      lockAdultAccess();
      toast('حُفظ القفل. افتح مساحة الكبار بكلمة الحماية عند الحاجة.');
    } catch (error) {
      if (dialog.open) showAccessError(error);
      else toast(error.message);
    } finally {
      accessBusy = false;
      if (button.isConnected) button.disabled = false;
    }
  };
}
function pinPanel() {
  return `<section class="card" style="margin-top:20px" id="pinPanel"><h2>رقم الكبار القصير</h2><p>${adultPin ? 'مساحة الكبار تُفتح برقمك القصير. كلمة الحساب تفتحها أيضًا، وهي وحدها تغيّر الرقم.' : 'عيّن رقمًا من ٤ إلى ٦ أرقام يفتح مساحة الكبار بدل كتابة كلمة الحساب في كل مرة.'}</p><p class="note">الرقم قفل أمام الأطفال، وليس حماية للبيانات: من يعرفه يدخل مساحة الكبار على هذا الجهاز. لا ينتقل في النسخ الاحتياطية.</p><button class="btn" id="configureAdultPin" type="button">${adultPin ? 'تغيير الرقم' : 'تعيين رقم الكبار'}</button>${adultPin ? ' <button class="btn outline" id="removeAdultPin" type="button">إلغاء الرقم</button>' : ''}</section><section class="card" style="margin-top:20px" id="devicePanel"><h2>فتح التطبيق للأطفال</h2><p>${deviceOpen ? 'هذا الجهاز يفتح الحساب للأطفال دون كلمة: يختار كل طفل اسمه ويبدأ درسه. مساحة الكبار تبقى مقفلة.' : 'هذا الجهاز يطلب كلمة الحساب عند كل فتح. لتفتحه للأطفال: اخرج إلى الحسابات وادخل بكلمة الحساب مع اختيار «ابقَ مفتوحًا للأطفال».'}</p><p class="note">البيانات تبقى مشفرة، ومفتاحها محفوظ في هذا الجهاز وحده. من يحمل الجهاز مفتوحًا يرى مساحة الأطفال؛ احمِ الجهاز بقفل الشاشة. كلمة الحساب ورمز الاستعادة يفتحان الحساب كما كانا.</p>${deviceOpen ? '<button class="btn outline" id="forgetDevice" type="button">اطلب كلمة الحساب عند كل فتح</button>' : ''}</section>`;
}
/* Setting, changing or removing the number asks for the account password, counted like any other try at it. */
function configureAdultPin(remove = false) {
  const ticket = adultTicket(),
    dialog = $('#accessDialog');
  dialog.innerHTML = `<h2>${remove ? 'إلغاء رقم الكبار' : adultPin ? 'تغيير رقم الكبار' : 'تعيين رقم الكبار'}</h2><form id="saveAdultPin"><label class="field">كلمة حماية الحساب<input name="current" type="password" autocomplete="current-password" maxlength="256" required></label>${remove ? '' : '<label class="field">الرقم الجديد (٤ إلى ٦ أرقام)<input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" required></label><label class="field">تأكيد الرقم<input name="confirm" type="password" inputmode="numeric" autocomplete="off" maxlength="6" required></label>'}<p id="accessError" role="alert"></p><button class="btn" type="submit">${remove ? 'إلغاء الرقم' : 'حفظ الرقم'}</button></form><button class="btn outline" id="cancelAdultAccess" type="button">رجوع</button>`;
  dialog.showModal();
  $('#cancelAdultAccess').onclick = () => dialog.close();
  $('#saveAdultPin').onsubmit = async e => {
    e.preventDefault();
    if (accessBusy) return;
    accessBusy = true;
    const button = e.submitter;
    button.disabled = true;
    const form = e.target,
      current = form.elements.current.value,
      pin = form.elements.pin?.value,
      confirm = form.elements.confirm?.value;
    clearAccessForms();
    try {
      checkAdultTicket(ticket);
      let created = null;
      if (!remove) {
        if (RQAccess.normalizePin(pin) !== RQAccess.normalizePin(confirm)) throw Error('تأكيد الرقم غير مطابق.');
        RQAccess.checkPin(pin);
      }
      const latest = await readAdultPolicy();
      if (!latest || RQ.canonical(latest) !== RQ.canonical(adultPolicy)) throw Error('تغيّر القفل في نافذة أخرى؛ أعد فتح التطبيق.');
      const delay = RQAccess.wait(latest);
      if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000) + ' ثانية قبل المحاولة.');
      if (!(await RQAccess.verify(latest, current))) {
        checkAdultTicket(ticket);
        const failed = RQAccess.failed(latest);
        await storeAdultPolicy(latest, failed);
        adultPolicy = failed;
        accessChannel?.postMessage(
          typeof accountMessage === 'function' ? accountMessage({ revision: failed.revision }) : { revision: failed.revision }
        );
        lockAdultAccess();
        throw Error('كلمة الحساب غير صحيحة؛ أعد فتح المساحة.');
      }
      if (!remove) created = await RQAccess.createPin(pin);
      checkAdultTicket(ticket);
      if (document.hidden || !dialog.open) throw Error('أُلغيت العملية عند مغادرة المساحة.');
      await pinStore(created);
      adultPin = created;
      dialog.close();
      render();
      toast(remove ? 'أُلغي رقم الكبار. مساحة الكبار تُفتح بكلمة الحساب.' : 'حُفظ رقم الكبار.');
    } catch (error) {
      showAccessError(error);
    } finally {
      accessBusy = false;
      if (button.isConnected) button.disabled = false;
    }
  };
}
function bindAccess() {
  $('#forgetDevice')?.addEventListener('click', async () => {
    try {
      const ticket = adultTicket();
      await RQAccountsUI.device().forget(runtimeAccount.id);
      checkAdultTicket(ticket);
      deviceOpen = false;
      render();
      toast('سيطلب هذا الجهاز كلمة الحساب عند الفتح القادم.');
    } catch (e) {
      toast(e.message);
    }
  });
  $('#configureAdultPin')?.addEventListener('click', () => {
    try {
      configureAdultPin();
    } catch (e) {
      toast(e.message);
    }
  });
  $('#removeAdultPin')?.addEventListener('click', () => {
    try {
      configureAdultPin(true);
    } catch (e) {
      toast(e.message);
    }
  });
  $('#pinHint')?.addEventListener('click', () => {
    try {
      configureAdultPin();
    } catch (e) {
      toast(e.message);
    }
  });
  $('#configureAdultAccess')?.addEventListener('click', configureAdultAccess);
  $('#lockAdultNow')?.addEventListener('click', () => lockAdultAccess({ notify: true }));
}
async function refreshAdultAccess() {
  if (!accessLoaded || !db) return;
  try {
    const latest = await readAdultPolicy();
    if (RQ.canonical(latest) !== RQ.canonical(adultPolicy)) {
      if (adultPolicy && !latest) throw Error('تعذر قراءة القفل الحالي.');
      adultPolicy = latest;
      lockAdultAccess();
    }
  } catch {
    accessLoaded = false;
    lockAdultAccess();
    adultView = false;
    state.role = 'student';
    if (ready) {
      render();
      toast('تعذر التحقق من قفل مساحة الكبار؛ أعد فتح التطبيق.');
    }
  }
}
if (accessChannel)
  accessChannel.onmessage = e => {
    if (typeof isCurrentAccountMessage === 'undefined' || isCurrentAccountMessage(e)) void refreshAdultAccess();
  };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (window.RQPrinting || window.RQRebuilding > Date.now()) return;
    lockAdultAccess();
  } else void refreshAdultAccess();
});
window.addEventListener('pagehide', () => lockAdultAccess());
window.addEventListener('focus', () => void refreshAdultAccess());

function guardLocalUpdate(before, after) {
  if (typeof runtimeAccount !== 'undefined' && runtimeAccount) {
    if (accountLeaving) throw Error('أُغلق الحساب.');
    RQAccounts.assertRole(runtimeAccount, after.role);
  }

  if (!isChildView()) {
    requireAdult();
    return;
  }
  /* build 7 (owner decision): the child chooses his sign-in picture himself, once; changing a chosen picture needs the adults */
  const hadPicture = !!before.students.find(p => p.id === before.activeStudentId)?.picture;
  const protectedProfiles = list =>
    list.map(profile => {
      if (profile.id !== before.activeStudentId) return profile;
      RQ.validateStudent(profile);
      const { dailyQuota, studyStart, chosenTask, ...protectedFields } = profile;
      if (!hadPicture) delete protectedFields.picture;
      /* the child picks his own surah (owner decision, 9 Nov 2026) */ return protectedFields;
    });
  /* Owner decision (10 Nov 2026): the children share the device and each says who he is («من أنا؟») without the adults: the active child may change to
    another child of this account when nothing else changes in the same save (no profile, no record). */
  if (after.activeStudentId !== before.activeStudentId) {
    if (
      after.role !== 'student' ||
      !before.students.some(s => s.id === after.activeStudentId) ||
      RQ.canonical(after.students) !== RQ.canonical(before.students) ||
      after.events.length !== before.events.length ||
      after.events.some((e, i) => e !== before.events[i] && e.id !== before.events[i].id)
    )
      throw Error('تعديل ملفات الطلاب والأدوار يحتاج فتح مساحة الكبار.');
    return;
  }
  if (after.role !== 'student' || RQ.canonical(protectedProfiles(after.students)) !== RQ.canonical(protectedProfiles(before.students)))
    throw Error('تعديل ملفات الطلاب والأدوار يحتاج فتح مساحة الكبار.');
  const known = new Set(before.events.map(e => e.id));
  for (const event of after.events) {
    if (known.has(event.id)) continue;
    if (event.studentId !== before.activeStudentId || !['practice', 'submission'].includes(event.type))
      throw Error('هذا التغيير يحتاج فتح مساحة الكبار.');
    /* Review of build 13 (N-A62-B13-01): «سمّع أمام شخص» is the adults' word. A direct recital and a sard are recorded from «تسميع مباشر» with the
       adults' space open; nothing the child saves by himself may carry that claim, whatever built it. */
    if (event.payload?.witnessed !== undefined || event.payload?.sard !== undefined)
      throw Error('التسميع أمام شخص يُسجَّل من مساحة الكبار.');
  }
}

function checkStoredAccess(raw) {
  const actual = RQAccess.validate(raw);
  if (RQ.canonical(actual) !== RQ.canonical(adultPolicy)) {
    adultPolicy = actual;
    lockAdultAccess();
    throw Error('تغيّر قفل المساحة؛ أعد فتحها قبل الحفظ.');
  }
}

// Android's document picker leaves the Activity and locks the adult session.
// Keep only the selected File handles until the adult explicitly resumes.
let deferredAdultFiles = null;
async function withAdultFiles(files, route, run) {
  if (!files?.length) return;
  if (isChildView()) {
    if (!adultPolicy) throw Error('افتح مساحة الكبار قبل استقبال الملفات.');
    deferredAdultFiles = { files: [...files], route, run };
    bindDeferredFiles();
    toast('الملفات المختارة محفوظة مؤقتًا. افتح مساحة الكبار ثم اضغط متابعة الملفات المختارة.');
    return;
  }
  requireAdult();
  await run(files);
}
function bindDeferredFiles() {
  const banner = $('#deferredFilesBanner');
  if (!banner) return;
  banner.hidden = !deferredAdultFiles || isChildView();
  if (banner.hidden) {
    banner.innerHTML = '';
    return;
  }
  banner.innerHTML =
    '<p>لديك ملفات اخترتها قبل قفل مساحة الكبار. لا تُقرأ أو تُستورد قبل المتابعة.</p><div class="actions"><button class="btn" id="resumeDeferredFiles">متابعة الملفات المختارة</button><button class="btn outline" id="discardDeferredFiles">تجاهل الاختيار</button></div>';
  $('#discardDeferredFiles').onclick = () => {
    deferredAdultFiles = null;
    bindDeferredFiles();
  };
  $('#resumeDeferredFiles').onclick = async () => {
    try {
      requireAdult();
      const task = deferredAdultFiles;
      if (!task) return;
      deferredAdultFiles = null;
      bindDeferredFiles();
      location.hash = task.route;
      render();
      await task.run(task.files);
    } catch (error) {
      toast(error.message);
    }
  };
}

function rememberAdultRole(role) {
  if (typeof runtimeAccount !== 'undefined' && runtimeAccount) {
    lastAdultRole = runtimeAccount.role;
    return;
  }
  if (['student', 'teacher', 'family'].includes(role)) lastAdultRole = role;
}

/* A session this device opened without the password starts in the child's space, with the adults' space locked. */
function startDeviceSession(session) {
  if (RQ.canonical(adultPolicy) !== RQ.canonical(session.policy)) throw Error('تغيّرت حماية الحساب؛ أعد الدخول.');
  lastAdultRole = session.account.role;
  adultSession.lock();
  state.role = 'student';
  adultView = false;
}
function startAccountSession(session) {
  if (document.hidden) throw Error('أُلغيت محاولة الدخول عند مغادرة التطبيق.');
  if (RQ.canonical(adultPolicy) !== RQ.canonical(session.policy)) throw Error('تغيّرت حماية الحساب؛ أعد الدخول.');
  lastAdultRole = session.account.role;
  adultSession.grant(adultPolicy, session.accessStamp);
  state.role = lastAdultRole;
  adultView = true;
  clearTimeout(accessTimer);
  accessTimer = setTimeout(() => lockAdultAccess({ notify: true }), RQAccess.SESSION_MS);
}
