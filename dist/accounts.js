// N43-01 follow-up (0.44, found in the real-browser check): when another window deletes this account, or a newer app version upgrades its database,
// this window's connection is closed by the browser. Showing the old data from memory, or failing on the next save, is wrong: go back to the account screen.
function accountDatabaseChanged() {
  try {
    document.body.classList.add('account-entry');
  } catch {}
  setTimeout(() => location.reload(), 200);
}
('use strict');
let runtimeAccount = null,
  accountLeaving = false;
const RQAccountsUI = (() => {
  let manager,
    central,
    finish,
    busy = false,
    epoch = 0,
    selected = null,
    avatar = '',
    color = 'green',
    device = null;
  /* Owner decision (10 Nov 2026): the device the account password opened once opens the account again for the children (RQDevice). */
  const LAST = 'rq-last-account',
    STAY = 'rq-stay-on-accounts';
  const lastAccount = () => {
      try {
        return localStorage.getItem(LAST) || '';
      } catch {
        return '';
      }
    },
    setLast = id => {
      try {
        localStorage.setItem(LAST, id);
      } catch {}
    };
  function complete(session) {
    runtimeAccount = Object.freeze(session.account);
    setLast(session.account.id);
    accessChannel?.postMessage(accountMessage({ revision: session.policy.revision }));
    root().hidden = true;
    document.body.classList.remove('account-entry');
    central.close();
    finish({ ...session, accessStamp: adultSession.stamp() });
  }
  async function openByDevice(account) {
    const stamp = epoch,
      session = await manager.openDevice(account.id, (id, keyId) => device.recall(id, keyId), {
        active: () => epoch === stamp && !document.hidden
      });
    if (epoch !== stamp) {
      session.database.close();
      throw Error('أُلغيت محاولة الدخول.');
    }
    complete(session);
  }
  const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const root = () => document.querySelector('#accountEntry');
  const badge = a =>
    a.avatar
      ? `<img class="account-photo" alt="" src="${a.avatar}">`
      : `<span class="account-photo account-${a.color}" aria-hidden="true">${safe(Array.from(a.name)[0])}</span>`;
  function frame(body) {
    root().innerHTML = `<div class="account-shell"><a class="account-brand" href="#">۞ رفيق القرآن</a>${body}<p class="muted">حسابات محلية على هذا الجهاز · دون خادم أو مزامنة</p></div>`;
  }
  function error(e) {
    const box = root().querySelector('[role="alert"]');
    if (box) box.textContent = e.message || String(e);
  }
  // Re-enable only the buttons this call disabled: a screen drawn by the task (the recovery code) keeps its own disabled state (0.41: «متابعة» could skip the code).
  async function run(task) {
    if (busy) return;
    busy = true;
    const off = [...root().querySelectorAll('button')].filter(b => !b.disabled);
    off.forEach(b => (b.disabled = true));
    try {
      await task();
    } catch (e) {
      error(e);
    } finally {
      busy = false;
      off.forEach(b => {
        if (b.isConnected) b.disabled = false;
      });
    }
  }
  async function chooser() {
    epoch++;
    selected = null;
    avatar = '';
    const accounts = await manager.list(),
      hasLegacy = await manager.legacy();
    const open = new Set();
    for (const a of accounts) if (!a.deleting && (await device.has(a.id))) open.add(a.id);
    frame(
      `<h1>مَن سيستخدم رفيق القرآن؟</h1><p>اختر حسابك. الحساب المفتوح على هذا الجهاز يدخل مباشرة إلى مساحة الأطفال.</p><div class="account-grid">${accounts.map(a => `<button class="account-card" type="button" data-account="${a.id}">${badge(a)}<strong>${safe(a.name)}</strong><small>${a.deleting ? 'حذف غير مكتمل' : (a.role === 'teacher' ? 'معلم' : 'أسرة') + (open.has(a.id) ? ' · مفتوح للأطفال' : '')}</small></button>`).join('')}<button class="account-card account-new" id="newAccount" type="button"><span class="account-photo" aria-hidden="true">＋</span><strong>مستخدم جديد</strong><small>إنشاء مساحة مستقلة</small></button></div>${hasLegacy ? '<p class="note">توجد بيانات من الإصدار السابق. يمكنك ربطها بحساب واحد من «مستخدم جديد»؛ ستبقى محفوظة حتى تختار.</p>' : ''}${RQAccess.supported() ? '' : '<p class="note">الدخول وإنشاء الحسابات يحتاجان HTTPS أو تطبيق أندرويد المثبت.</p>'}<p role="alert"></p><p class="muted">الأسماء والصور ظاهرة لكل من يفتح صفحة الدخول. استخدم اسمًا مختصرًا ورمزًا ملوّنًا إذا فضّلت الخصوصية.</p>`
    );
    root()
      .querySelectorAll('[data-account]')
      .forEach(
        b =>
          (b.onclick = () => {
            const account = accounts.find(a => a.id === b.dataset.account);
            if (!open.has(account.id)) return loginForm(account);
            void run(async () => {
              try {
                await openByDevice(account);
              } catch (e) {
                loginForm(account);
                error(e);
              }
            });
          })
      );
    root().querySelector('#newAccount').onclick = () => createForm(hasLegacy);
  }
  function loginForm(account) {
    epoch++;
    selected = account;
    frame(
      `<div class="account-heading">${badge(account)}<h1>${safe(account.name)}</h1><p>${account.role === 'teacher' ? 'مساحة المعلم' : 'مساحة الأسرة'}</p></div><form id="accountLogin"><label class="field">كلمة حماية الحساب<input name="password" type="password" autocomplete="current-password" required maxlength="128" autofocus></label>${account.role === 'family' ? '<label class="check"><input type="checkbox" name="remember" checked> ابقَ مفتوحًا للأطفال على هذا الجهاز: يفتحون درسهم دون كلمة، ومساحة الكبار تبقى مقفلة.</label>' : ''}<p role="alert"></p><button class="btn" type="submit">دخول</button> <button class="btn outline" id="backAccounts" type="button">الحسابات</button></form><p class="muted">إذا نسيتها، لا تمسح بيانات التطبيق. رمز الاستعادة الذي كتبته عند إنشاء الحساب يعيد فتح الحساب المشفر. ملف الاستعادة يلزم فقط لحساب قديم شُفّر بملف.</p><button class="btn outline" id="recoverCode" type="button">نسيت الكلمة؟ رمز الاستعادة</button> <button class="btn outline" id="recoverAccount" type="button">استعادة باستخدام الملف</button>${account.deleting ? '<p class="note">بدأ حذف هذا الحساب ولم يكتمل؛ بياناته باقية وتُفتح بكلمته. أكمل الحذف أو ادخل إليه.</p>' : ''}${account.database === RQ.APP ? '' : ` <button class="btn outline danger" id="deleteAccount" type="button">${account.deleting ? 'إكمال الحذف' : 'حذف هذا الحساب'}</button>`}`
    );
    root()
      .querySelector('#deleteAccount')
      ?.addEventListener('click', () => deleteAccountForm(account));
    root().querySelector('#backAccounts').onclick = () => void chooser().catch(error);
    root().querySelector('#recoverAccount').onclick = () => recoveryForm(account);
    root().querySelector('#recoverCode').onclick = () => codeForm(account);
    root().querySelector('form').onsubmit = e => {
      e.preventDefault();
      const password = e.target.elements.password.value,
        keep = !!e.target.elements.remember?.checked;
      e.target.elements.password.value = '';
      const stamp = epoch;
      void run(async () => {
        const session = await manager.login(account.id, password, {
          remember: keep ? (id, keyId, raw) => device.remember(id, keyId, raw) : null,
          active: () => epoch === stamp && !document.hidden,
          onProgress: n => {
            const box = root().querySelector('[role="alert"]');
            if (box) box.textContent = 'جارٍ استكمال حماية البيانات: ' + n + ' صفوف.';
          }
        });
        if (epoch !== stamp) {
          session.database.close();
          throw Error('أُلغيت محاولة الدخول.');
        }
        if (!keep) await device.forget(account.id).catch(() => {});
        complete(session);
      });
    };
  }
  // A09 (0.43): deleting an account asks for its name and password; its encrypted database and directory card leave this device.
  function deleteAccountForm(account) {
    epoch++;
    frame(
      `<h1>حذف حساب ${safe(account.name)}</h1><p>يُحذف من هذا الجهاز نهائيًا كل ما في الحساب: الأطفال وتسجيلاتهم وتقييماتهم والمسودات وأصوات البيت. لا يمكن التراجع. ما أُرسل إلى معلم أو حُفظ في نسخة احتياطية لا يُسحب.</p><form id="accountDelete"><label class="field">اكتب اسم الحساب للتأكيد<input name="confirmName" autocomplete="off" maxlength="40" required></label><label class="field">كلمة حماية الحساب<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label><p role="alert"></p><button class="btn danger" type="submit">حذف نهائي</button> <button class="btn outline" type="button" id="cancelDelete">إلغاء</button></form>`
    );
    root().querySelector('#cancelDelete').onclick = () => loginForm(account);
    root().querySelector('form').onsubmit = e => {
      e.preventDefault();
      const form = e.target,
        password = form.elements.password.value;
      form.elements.password.value = '';
      if (form.elements.confirmName.value.trim() !== account.name.trim()) {
        error({ message: 'الاسم لا يطابق اسم الحساب.' });
        return;
      }
      const stamp = epoch;
      void run(async () => {
        await manager.remove(account.id, password, { active: () => epoch === stamp && !document.hidden });
        await device.forget(account.id).catch(() => {});
        await chooser();
        error({ message: 'حُذف الحساب «' + account.name + '» من هذا الجهاز.' });
      });
    };
  }
  function codeForm(account) {
    epoch++;
    frame(
      `<h1>استعادة حساب ${safe(account.name)}</h1><p>اكتب رمز الاستعادة الذي ظهر عند إنشاء الحساب، ثم عيّن كلمة جديدة. التسجيلات تبقى محفوظة.</p><form id="codeResetForm"><label class="field">رمز الاستعادة<input name="code" type="text" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" required placeholder="XXXX-XXXX-XXXX-XXXX"></label><label class="field">كلمة الحماية الجديدة<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label class="field">تأكيد الكلمة الجديدة<input name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><p role="alert"></p><button class="btn">تعيين الكلمة الجديدة</button> <button class="btn outline" type="button" id="cancelCode">إلغاء</button></form>`
    );
    root().querySelector('#cancelCode').onclick = () => loginForm(account);
    root().querySelector('form').onsubmit = e => {
      e.preventDefault();
      const form = e.target,
        code = form.elements.code.value,
        password = form.elements.password.value,
        confirm = form.elements.confirm.value;
      form.querySelectorAll('input[type="password"]').forEach(i => (i.value = ''));
      const stamp = epoch;
      void run(async () => {
        await manager.resetWithCode(account.id, code, password, confirm, { active: () => epoch === stamp && !document.hidden });
        loginForm(account);
        error({ message: 'حُفظت الكلمة الجديدة. أدخلها للدخول.' });
      });
    };
  }
  function recoveryForm(account) {
    epoch++;
    frame(
      `<h1>استعادة حساب ${safe(account.name)}</h1><p>اختر ملف الاستعادة الأصلي لهذا الحساب، ثم عيّن كلمة جديدة. التسجيلات تبقى محفوظة، ولا تُفتح هوية توقيع المعلم بهذه الخطوة.</p><form id="recoverAccountForm"><label class="field">ملف الاستعادة<input name="recovery" type="file" accept=".rqrecovery,application/json" required></label><p class="muted">اختر الملف أولًا ثم اكتب الكلمة؛ تُمسح الكلمات عند مغادرة التطبيق.</p><label class="field">كلمة الحماية الجديدة<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label class="field">تأكيد الكلمة الجديدة<input name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><p role="alert"></p><button class="btn">استعادة الوصول</button> <button class="btn outline" type="button" id="cancelRecovery">إلغاء</button></form><p class="muted">الملف لا يحمل تسجيلاتك ولا يستعيد جهازًا مُسحت بياناته. احتفظ بنسخة تعلم منفصلة.</p>`
    );
    root().querySelector('#cancelRecovery').onclick = () => loginForm(account);
    root().querySelector('form').onsubmit = e => {
      e.preventDefault();
      const form = e.target,
        file = form.elements.recovery.files?.[0],
        password = form.elements.password.value,
        confirm = form.elements.confirm.value;
      form.querySelectorAll('input[type="password"]').forEach(i => (i.value = ''));
      const stamp = epoch;
      void run(async () => {
        if (!file || file.size > 16384) throw Error('اختر ملف استعادة أصليًا صغيرًا.');
        const parsed = RQVault.validateRecovery(JSON.parse(await file.text()));
        const recovered = await manager.recover(account.id, parsed, password, confirm, {
          active: () => stamp === epoch && !document.hidden
        });
        if (stamp !== epoch) throw Error('أُلغيت محاولة الاستعادة.');
        loginForm(recovered);
        error({ message: 'استُعيد الوصول. أدخل كلمة الحماية الجديدة للدخول.' });
      });
    };
  }
  function createForm(hasLegacy) {
    epoch++;
    avatar = '';
    color = 'green';
    frame(
      `<h1>مستخدم جديد</h1><p>حساب مستقل للأسرة أو المعلم، ببيانات وكلمة حماية منفصلة.</p><form id="accountCreate"><label class="field">اسم الحساب<input name="name" maxlength="40" autocomplete="username" required placeholder="مثال: أسرة أحمد أو المعلم خالد"></label><label class="field">نوع الحساب<select name="role"><option value="family">أسرة — الأطفال والمتابعة</option><option value="teacher">معلم — التكليف والتقييم</option></select></label><div class="account-avatar-editor"><span id="avatarPreview" class="account-photo account-green" aria-hidden="true">ر</span><label class="field">صورة اختيارية<input id="accountPhoto" type="file" accept="image/jpeg,image/png,image/webp"></label><button class="btn outline" type="button" id="removeAccountPhoto">استخدام الرمز</button></div><label class="field">لون الرمز<select id="accountColor">${RQAccounts.COLORS.map((c, i) => `<option value="${c}">${['أخضر', 'أزرق', 'ذهبي', 'بنفسجي'][i]}</option>`).join('')}</select></label><p class="muted">الصورة تظهر في صفحة الدخول. اخترها قبل كتابة كلمة الحماية؛ كلمات الحماية تُمسح عند مغادرة التطبيق.</p>${hasLegacy ? '<label class="check"><input type="checkbox" name="claimLegacy"> ربط بيانات الإصدار السابق بهذا الحساب وحده</label><label class="field" id="legacyPasswordField" hidden>كلمة حماية مساحة الكبار القديمة إن كانت مفعّلة<input name="legacyPassword" type="password" autocomplete="off" maxlength="128"></label>' : ''}<label class="field">كلمة الحماية<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label class="field">تأكيد كلمة الحماية<input name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><p class="muted">من ١٢ إلى ١٢٨ حرفًا. احتفظ بها بأمان؛ لا يوجد بريد إلكتروني أو استرجاع تلقائي.</p><label class="check"><input name="understood" type="checkbox" required> أفهم أن بيانات الحساب ستُشفّر على هذا الجهاز، وأن رمز الاستعادة الذي سيظهر الآن هو الطريق الوحيد إن نسيت الكلمة. سأكتبه على ورقة وأحفظ نسخة احتياطية.</label><p role="alert"></p><button class="btn" type="submit">إنشاء الحساب</button> <button class="btn outline" id="backAccounts" type="button">إلغاء</button></form>`
    );
    const form = root().querySelector('form');
    root().querySelector('#backAccounts').onclick = () => void chooser().catch(error);
    form.elements.claimLegacy?.addEventListener('change', () => {
      root().querySelector('#legacyPasswordField').hidden = !form.elements.claimLegacy.checked;
      form.elements.legacyPassword.value = '';
    });
    root().querySelector('#accountColor').onchange = e => {
      color = e.target.value;
      showAvatar();
    };
    root().querySelector('#removeAccountPhoto').onclick = () => {
      avatar = '';
      root().querySelector('#accountPhoto').value = '';
      showAvatar();
    };
    root().querySelector('#accountPhoto').onchange = e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const stamp = epoch;
      void run(async () => {
        const value = await photo(file);
        if (stamp !== epoch) throw Error('أُلغيت الصورة.');
        avatar = value;
        showAvatar();
      });
    };
    form.onsubmit = e => {
      e.preventDefault();
      if (!form.elements.understood.checked) return;
      const payload = {
        name: form.elements.name.value,
        role: form.elements.role.value,
        color,
        avatar,
        password: form.elements.password.value,
        confirm: form.elements.confirm.value,
        claimLegacy: !!form.elements.claimLegacy?.checked,
        legacyPassword: form.elements.legacyPassword?.value || ''
      };
      form.querySelectorAll('input[type="password"]').forEach(i => (i.value = ''));
      const stamp = epoch;
      void run(async () => {
        const account = await manager.create({ ...payload, active: () => stamp === epoch && !document.hidden });
        recoveryCodeScreen(account);
      });
    };
  }
  function recoveryCodeScreen(account) {
    epoch++;
    const code = account.recoveryCode;
    frame(
      `<div class="account-heading">${badge(account)}<h1>${safe(account.name)}</h1><p>حُفظ حسابك</p></div><h2>رمز الاستعادة</h2><p>إذا نسيت كلمة الحماية يعيد هذا الرمز فتح الحساب. يظهر مرة واحدة فقط؛ اكتبه الآن في مكان آمن خارج الهاتف.</p><p class="recovery-code" dir="ltr" aria-label="رمز الاستعادة">${safe(code)}</p><label class="check"><input type="checkbox" id="codeSaved"> كتبتُ الرمز في مكان آمن</label><p role="alert"></p><button class="btn" id="codeDone" type="button" disabled>متابعة إلى الدخول</button><p class="muted">حسابك مشفر. هذا الرمز يعيد فتحه إن نسيت الكلمة. اكتبه على ورقة، ولا ترسله لأحد.</p>`
    );
    const box = root().querySelector('#codeSaved'),
      done = root().querySelector('#codeDone');
    box.onchange = () => {
      done.disabled = !box.checked;
    };
    done.onclick = () => {
      loginForm({ ...account, recoveryCode: undefined });
      error({ message: 'أدخل كلمة الحماية للدخول.' });
    };
  }
  function showAvatar() {
    const box = root().querySelector('#avatarPreview');
    box.className = 'account-photo account-' + color;
    box.innerHTML = avatar ? `<img class="account-photo" src="${avatar}" alt="">` : 'ر';
  }
  async function photo(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 4 * 1024 * 1024)
      throw Error('اختر صورة JPEG أو PNG أو WebP أقل من ٤ ميغابايت.');
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, no) => {
        img.onload = ok;
        img.onerror = () => no(Error('تعذر قراءة الصورة.'));
        img.src = url;
      });
      if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 24000000)
        throw Error('أبعاد الصورة كبيرة جدًا.');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f5f6ed';
      ctx.fillRect(0, 0, 128, 128);
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 128, 128);
      const value = canvas.toDataURL('image/jpeg', 0.8);
      if (value.length > 65536) throw Error('تعذر تصغير الصورة؛ استخدم الرمز الملوّن.');
      return value;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function enter() {
    document.body.classList.add('account-entry');
    root().hidden = false;
    central = await RQStorage.open(indexedDB, RQ.APP);
    manager = RQAccounts.service(central, name => RQStorage.open(indexedDB, name, { changed: accountDatabaseChanged }));
    device = RQDevice.service(RQDevice.idbStorage(indexedDB), crypto, RQDevice.nativeWrapper(window.RQNative));
    const promise = new Promise(resolve => (finish = resolve));
    let stay = false;
    try {
      stay = sessionStorage.getItem(STAY) === '1';
      sessionStorage.removeItem(STAY);
    } catch {}
    const last = stay ? null : (await manager.list()).find(a => a.id === lastAccount() && !a.deleting);
    if (last && (await device.has(last.id))) {
      try {
        frame('<p>جارٍ فتح مساحة الأطفال…</p>');
        await openByDevice(last);
        return promise;
      } catch {}
    }
    await chooser();
    return promise;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) epoch++;
  });
  window.addEventListener('pagehide', () => epoch++);
  return {
    enter,
    badge,
    photo,
    onBackground: () => epoch++,
    device: () => device,
    stayOnAccounts: () => {
      try {
        sessionStorage.setItem(STAY, '1');
      } catch {}
    }
  };
})();
function accountReviewKey(studentId) {
  return 'rq-review:' + (runtimeAccount ? runtimeAccount.id + ':' : '') + studentId;
}
function accountMessage(message) {
  return { ...message, accountId: runtimeAccount?.id || null };
}
function isCurrentAccountMessage(event) {
  return (event.data?.accountId || null) === (runtimeAccount?.id || null);
}
async function requestAccountSwitch() {
  const dialog = document.querySelector('#accessDialog');
  dialog.innerHTML =
    '<h2>تبديل الحساب</h2><p>ستعود إلى صفحة الدخول. السجلات والمسودات الصوتية المحفوظة باقية. تعديلات نماذج المعلم غير المحفوظة ستُفقد.</p><div class="actions"><button class="btn" id="confirmAccountSwitch">الخروج إلى الحسابات</button><button class="btn outline" id="cancelAccountSwitch">البقاء هنا</button></div>';
  dialog.showModal();
  document.querySelector('#cancelAccountSwitch').onclick = () => dialog.close();
  document.querySelector('#confirmAccountSwitch').onclick = async () => {
    accountLeaving = true;
    ready = false;
    document.body.classList.add('account-entry');
    const entry = document.querySelector('#accountEntry');
    entry.hidden = false;
    entry.innerHTML = '<div class="account-shell"><p>جارٍ إغلاق الحساب…</p></div>';
    lockAdultAccess();
    await stopAllMedia(true);
    await writeQueue;
    db.close();
    RQAccountsUI.stayOnAccounts();
    location.reload();
  };
}

let accountProfileDraft = null,
  accountProfileBusy = false;
function accountProfilePanel() {
  if (!runtimeAccount) return '';
  if (accountProfileDraft?.id !== runtimeAccount.id)
    accountProfileDraft = { id: runtimeAccount.id, name: runtimeAccount.name, color: runtimeAccount.color, avatar: runtimeAccount.avatar };
  const draft = accountProfileDraft;
  return `<section class="card"><h2>بطاقة حسابي</h2><p>الاسم والصورة يظهران في صفحة الدخول لكل من يستخدم الجهاز. يمكنك اختيار رمز ملوّن بدل الصورة.</p><div>${RQAccountsUI.badge(draft)}</div><form id="accountProfileForm"><label class="field">اسم البطاقة<input name="name" value="${esc(draft.name)}" maxlength="40" required></label><label class="field">لون الرمز<select name="color">${RQAccounts.COLORS.map((c, i) => `<option value="${c}" ${draft.color === c ? 'selected' : ''}>${['أخضر', 'أزرق', 'ذهبي', 'بنفسجي'][i]}</option>`).join('')}</select></label><label class="field">صورة اختيارية<input id="profilePhoto" type="file" accept="image/jpeg,image/png,image/webp"></label><button class="btn outline" id="removeProfilePhoto" type="button">استخدام الرمز بدل الصورة</button><p class="muted">اختر الصورة أولًا، ثم أدخل كلمة حسابك لحفظ البطاقة. يبقى نوع الحساب وملفات الطلاب كما هي.</p><label class="field">كلمة حماية الحساب<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label><button class="btn" type="submit" ${accountProfileBusy ? 'disabled' : ''}>حفظ البطاقة</button></form><p id="accountProfileMessage" role="alert"></p></section>`;
}
function bindAccountProfile() {
  const form = $('#accountProfileForm');
  if (!form) return;
  const draft = accountProfileDraft;
  form.elements.name.oninput = () => (draft.name = form.elements.name.value);
  form.elements.color.onchange = () => (draft.color = form.elements.color.value);
  $('#removeProfilePhoto').onclick = () => {
    requireAdult();
    draft.avatar = '';
    render();
  };
  $('#profilePhoto').onchange = e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void withAdultFiles([file], 'about', async () => {
      const ticket = requireAdult(),
        photo = await RQAccountsUI.photo(file);
      checkAdultTicket(ticket);
      if (accountProfileDraft !== draft || draft.id !== runtimeAccount.id) throw Error('تغيّر الحساب.');
      draft.avatar = photo;
      render();
    }).catch(error => toast(error.message));
  };
  form.onsubmit = async e => {
    e.preventDefault();
    if (accountProfileBusy) return;
    const password = form.elements.password.value;
    form.elements.password.value = '';
    let central;
    accountProfileBusy = true;
    e.submitter.disabled = true;
    try {
      const ticket = requireAdult(),
        active = () => {
          try {
            checkAdultTicket(ticket);
            return !document.hidden && !accountLeaving;
          } catch {
            return false;
          }
        };
      central = await RQStorage.open(indexedDB, RQ.APP);
      const manager = RQAccounts.service(central, name => RQStorage.open(indexedDB, name, { changed: accountDatabaseChanged })),
        result = await manager.updateCard(runtimeAccount.id, { name: draft.name, color: draft.color, avatar: draft.avatar }, password, {
          active
        });
      if (!active()) throw Error('توقف تعديل البطاقة عند مغادرة المساحة.');
      adultPolicy = result.policy;
      adultSession.grant(adultPolicy, ticket);
      runtimeAccount = Object.freeze(result.account);
      accountProfileDraft = null;
      accountProfileBusy = false;
      accessChannel?.postMessage(accountMessage({ revision: adultPolicy.revision }));
      render();
      toast('حُفظ اسم الحساب وصورته.');
    } catch (error) {
      await refreshAdultAccess();
      toast(error.message);
    } finally {
      central?.close();
      accountProfileBusy = false;
      if (e.submitter.isConnected) e.submitter.disabled = false;
    }
  };
}
