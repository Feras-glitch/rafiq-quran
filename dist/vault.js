'use strict';
let pendingVaultSetup = null,
  vaultMigrationBusy = false;
function vaultHeader() {
  return db?.vault?.header || null;
}
function vaultPanel() {
  const header = vaultHeader();
  if (header)
    return `<section class="card vault-panel"><h2>حماية بيانات الحساب</h2><p class="note">التخزين الخاص ${header.state === 'ready' ? 'مشفر' : 'قيد استكمال التشفير'}. رمز الاستعادة الذي ظهر عند إنشاء الحساب (أو ملف الاستعادة للحسابات الأقدم) يبقى خارج التطبيق ولا يُرسل مع ملفات التعلم.</p><p>الرمز أو الملف يفتح بيانات هذا الحساب عند نسيان كلمته. لا يحمل التسجيلات ولا يعوض نسختها الاحتياطية. من يمتلكه مع بيانات الحساب يستطيع فتحها.</p><p class="muted">مفتاح الملف: ${esc(header.keyId.slice(-8))}. تغيير كلمة الحساب لا يلغي الملف. هوية توقيع المعلم وكلمتها منفصلتان. أسماء وصور الدخول عامة، والتشفير لا يحمي جلسة مفتوحة أمام أدوات النظام.</p></section>`;
  const pending = pendingVaultSetup?.accountId === runtimeAccount?.id ? pendingVaultSetup : null;
  return `<section class="card vault-panel"><h2>تشفير التسجيلات وملف الاستعادة</h2><p>الحساب غير مشفر في التخزين بعد. سيُنشأ ملف استعادة خاص به، ثم يُحوّل السجل بعد التأكد من حفظ الملف. يبقى درس الطفل متاحًا داخل جلسة الحساب، وكلمة الكبار تقفل الواجهة.</p><p class="note">احتفظ بملف الاستعادة خارج الهاتف بأمان. لا ترسله إلى المعلم أو مع حزم التعلم؛ من يملكه مع بيانات الحساب يستطيع فتحها. الملف لا يعوض نسخة التعلم إذا فُقد الجهاز.</p>${pending?.code ? `<p>رمز الاستعادة لهذا الحساب. اكتبه على ورقة واحتفظ بها خارج الهاتف؛ لن يظهر مرة أخرى.</p><p class="recovery-code" dir="ltr">${esc(pending.code)}</p><label class="check"><input type="checkbox" id="recoveryUnderstood"> كتبتُ الرمز، وأفهم أنه يفتح بيانات هذا الحساب عند نسيان كلمته.</label><button class="btn" id="activateVault">تشفير بيانات هذا الحساب الآن</button> <button class="btn outline" id="cancelVaultSetup">إلغاء</button>` : pending ? `<p>ملف الاستعادة جاهز · معرفه ${esc(pending.prepared.header.keyId.slice(-8))}.</p><button class="btn" id="downloadRecovery">تجهيز ملف الاستعادة للحفظ</button><div id="recoveryDownload"></div><label class="field">اختر الملف المحفوظ للتحقق منه<input type="file" id="verifyRecoveryFile" accept=".rqrecovery,application/json"></label><p class="muted">على أندرويد يكفي أيضًا تأكيد النظام نجاح الحفظ. في المتصفح اختر النسخة التي نزلتها؛ مجرد الضغط على التنزيل لا يثبت حفظها.</p><p id="recoveryVerified" role="status">${pending.saved ? 'تأكد حفظ ملف الاستعادة. يمكنك بدء التحويل.' : 'لم يتأكد حفظ الملف بعد.'}</p><label class="check"><input type="checkbox" id="recoveryUnderstood"> سأحتفظ بالملف بأمان، وأفهم أنه منفصل عن نسخة التسجيلات الاحتياطية.</label><button class="btn" id="activateVault" ${pending.saved ? '' : 'disabled'}>تشفير بيانات هذا الحساب</button> <button class="btn outline" id="cancelVaultSetup">إلغاء الإعداد</button>` : `<form id="prepareVault"><label class="field">كلمة حماية الحساب الحالية<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label><button class="btn">إنشاء ملف الاستعادة</button></form><details class="vault-code-option" open><summary>الطريقة الأسهل: رمز استعادة من ١٦ رمزًا بدل الملف</summary><form id="prepareVaultCode"><label class="field">كلمة حماية الحساب الحالية<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label><button class="btn">إظهار رمز الاستعادة ثم التشفير</button></form></details>`}<p id="vaultMessage" role="alert"></p><p class="muted">أنهِ التسجيل وأغلق النوافذ الأخرى قبل التحويل. التحويل يتحقق من كل صف ويمكن استكماله بعد الانقطاع. تتطلب السجلات الكبيرة مساحة إضافية مؤقتة. لا يُحذف التطبيق ولا تمسح بياناته. لا يمثل التشفير محوًا مضمونًا لآثار نسخ قديمة على وسيط الجهاز.</p></section>`;
}
function vaultMessage(error) {
  const box = $('#vaultMessage');
  if (box) box.textContent = error.message || String(error);
  else toast(error.message || String(error));
}
function vaultActive(ticket) {
  try {
    checkAdultTicket(ticket);
    return !document.hidden && !accountLeaving;
  } catch {
    return false;
  }
}
function policyIdentity(policy) {
  return JSON.stringify([policy?.scheme, policy?.iterations, policy?.salt, policy?.verifier]);
}
function refreshRecoveryStatus() {
  const pending = pendingVaultSetup;
  if (!pending) return;
  if ($('#recoveryVerified'))
    $('#recoveryVerified').textContent = pending.saved ? 'تأكد حفظ ملف الاستعادة. يمكنك بدء التحويل.' : 'لم يتأكد حفظ الملف بعد.';
  if ($('#activateVault')) $('#activateVault').disabled = !pending.saved;
}
function bindVault() {
  const banner = $('#vaultStatusBanner');
  if (banner) {
    banner.hidden = isChildView() || !!vaultHeader();
    banner.innerHTML = banner.hidden
      ? ''
      : 'هذا الحساب من نسخة سابقة وبياناته غير مشفرة بعد. <a class="btn outline" href="#about">شفّر هذا الحساب الآن (رمز استعادة)</a>';
    if (!isChildView() && db && typeof RQStorage.quarantined === 'function')
      RQStorage.quarantined(db)
        .then(list => {
          if (!list.length || isChildView()) return;
          banner.hidden = false;
          banner.innerHTML =
            `<strong>${RQ.plural(list.length, 'سجل واحد محجوز', 'سجلان محجوزان', 'سجلات محجوزة', 'سجلًا محجوزًا')}</strong> لتعذر قراءتها؛ بقية السجل يعمل. <button type="button" class="btn outline" id="exportQuarantine">حفظ نسخة خام للفحص</button>` +
            (banner.hidden ? '' : '');
          $('#exportQuarantine').onclick = () => {
            const blob = new Blob(
                [
                  JSON.stringify(
                    { format: 'rafiq-quarantine-export', version: 1, exportedAt: new Date().toISOString(), rows: list },
                    null,
                    1
                  )
                ],
                { type: 'application/json' }
              ),
              a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'rafiq-quarantine-' + Date.now() + '.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
          };
        })
        .catch(() => {});
  }
  $('#prepareVault')?.addEventListener('submit', async e => {
    e.preventDefault();
    const password = e.target.elements.password.value;
    e.target.elements.password.value = '';
    const button = e.submitter;
    button.disabled = true;
    try {
      const ticket = requireAdult(),
        latest = await readAdultPolicy();
      if (!latest) throw Error('لم تُقرأ كلمة حماية الحساب.');
      const delay = RQAccess.wait(latest);
      if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000) + ' ثانية.');
      const valid = await RQAccess.verify(latest, password);
      checkAdultTicket(ticket);
      if (!valid) {
        const failed = RQAccess.failed(latest);
        await storeAdultPolicy(latest, failed);
        adultPolicy = failed;
        lockAdultAccess();
        throw Error('كلمة الحساب غير صحيحة.');
      }
      const prepared = await RQVault.create(runtimeAccount.id, password, crypto, { role: runtimeAccount.role });
      if (!vaultActive(ticket)) throw Error('أُلغيت تهيئة الملف عند مغادرة المساحة.');
      pendingVaultSetup = { accountId: runtimeAccount.id, prepared, policy: latest, saved: false };
      render();
    } catch (error) {
      vaultMessage(error);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
  $('#prepareVaultCode')?.addEventListener('submit', async e => {
    e.preventDefault();
    const password = e.target.elements.password.value;
    e.target.elements.password.value = '';
    const button = e.submitter;
    button.disabled = true;
    try {
      const ticket = requireAdult(),
        latest = await readAdultPolicy();
      if (!latest) throw Error('لم تُقرأ كلمة حماية الحساب.');
      const delay = RQAccess.wait(latest);
      if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000) + ' ثانية.');
      const valid = await RQAccess.verify(latest, password);
      checkAdultTicket(ticket);
      if (!valid) {
        const failed = RQAccess.failed(latest);
        await storeAdultPolicy(latest, failed);
        adultPolicy = failed;
        lockAdultAccess();
        throw Error('كلمة الحساب غير صحيحة.');
      }
      const code = RQAccounts.makeCode(crypto),
        recoveryPolicy = await RQAccess.create(RQAccounts.normalizeCode(code), crypto),
        prepared = await RQVault.create(runtimeAccount.id, password, crypto, {
          role: runtimeAccount.role,
          secret: await RQAccounts.codeSecret(code, recoveryPolicy.salt, crypto)
        });
      if (!vaultActive(ticket)) throw Error('أُلغيت التهيئة عند مغادرة المساحة.');
      pendingVaultSetup = { accountId: runtimeAccount.id, prepared, policy: latest, saved: true, code, recoveryPolicy };
      render();
    } catch (error) {
      vaultMessage(error);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
  $('#downloadRecovery')?.addEventListener('click', () => {
    try {
      requireAdult();
      const pending = pendingVaultSetup;
      if (!pending) throw Error('أعد إنشاء ملف الاستعادة.');
      offerDownload(
        new Blob([JSON.stringify(pending.prepared.recoveryFile)], { type: 'application/octet-stream' }),
        'rafiq-recovery-' + pending.prepared.header.keyId + '.rqrecovery',
        '#recoveryDownload',
        {
          noShare: true,
          onNativeSaved: () => {
            if (pendingVaultSetup === pending) {
              pending.saved = true;
              refreshRecoveryStatus();
            }
          }
        }
      );
    } catch (error) {
      vaultMessage(error);
    }
  });
  $('#verifyRecoveryFile')?.addEventListener('change', e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const pending = pendingVaultSetup;
    void withAdultFiles([file], 'about', async () => {
      const ticket = requireAdult();
      if (!pending || pendingVaultSetup !== pending) throw Error('تغير إعداد الاستعادة؛ أعد إنشاء الملف.');
      if (file.size > 16384) throw Error('هذا ليس ملف استعادة صغيرًا.');
      const parsed = RQVault.validateRecovery(JSON.parse(await file.text()));
      checkAdultTicket(ticket);
      if (!['accountId', 'keyId', 'secret'].every(k => parsed[k] === pending.prepared.recoveryFile[k]))
        throw Error('الملف لا يطابق مفتاح هذا الإعداد.');
      await RQVault.unlockRecovery(pending.prepared.header, parsed);
      checkAdultTicket(ticket);
      pending.saved = true;
      refreshRecoveryStatus();
      toast('تحققنا من ملف الاستعادة المحفوظ.');
    }).catch(vaultMessage);
  });
  $('#cancelVaultSetup')?.addEventListener('click', () => {
    requireAdult();
    pendingVaultSetup = null;
    render();
  });
  $('#activateVault')?.addEventListener('click', () => void activateVault().catch(vaultMessage));
}
async function activateVault() {
  const ticket = requireAdult(),
    pending = pendingVaultSetup;
  if (vaultMigrationBusy || !pending?.saved || !$('#recoveryUnderstood')?.checked)
    throw Error('احفظ ملف الاستعادة واقرأ إقرار الحفظ أولًا.');
  if (pending.accountId !== runtimeAccount.id) throw Error('إعداد الحساب غير مطابق.');
  await stopAllMedia(true);
  await writeQueue;
  const latest = await readAdultPolicy();
  if (policyIdentity(latest) !== policyIdentity(pending.policy)) throw Error('تغيرت كلمة الحساب؛ أعد إنشاء ملف الاستعادة.');
  checkAdultTicket(ticket);
  const raw = db.vault.raw;
  vaultMigrationBusy = true;
  ready = false;
  document.body.classList.add('account-entry');
  const entry = $('#accountEntry');
  entry.hidden = false;
  entry.innerHTML =
    '<div class="account-shell"><h1>نحمي بيانات حسابك</h1><p id="vaultProgress" role="status">جارٍ تجهيز التحويل…</p><p>لا تمسح بيانات التطبيق. إذا توقفت العملية يمكنك الدخول لاستكمالها.</p></div>';
  try {
    await RQVaultStorage.commitHeader(raw, null, pending.prepared.header, latest, latest, {
      active: () => vaultActive(ticket),
      extra: pending.recoveryPolicy ? [{ key: RQAccounts.RECOVERY, value: pending.recoveryPolicy }] : []
    });
    const prepared = pending.prepared;
    pendingVaultSetup = null;
    await RQVaultStorage.migrate(raw, prepared.header, prepared.key, {
      active: () => vaultActive(ticket),
      onProgress: n => {
        if ($('#vaultProgress')) $('#vaultProgress').textContent = 'تحققنا من ' + fmt(n) + ' صفوف وحفظنا حمايتها.';
      }
    });
    location.reload();
  } catch (error) {
    entry.innerHTML =
      '<div class="account-shell"><h1>توقف التحويل بأمان</h1><p>' +
      esc(error.message) +
      '</p><p>أعد الدخول لاستكمال الحماية. لا تمسح البيانات.</p><button class="btn" id="resumeVaultLogin">العودة إلى الحسابات</button></div>';
    $('#resumeVaultLogin').onclick = () => location.reload();
  } finally {
    vaultMigrationBusy = false;
  }
}
async function saveAccountPassword(expected, next, current, password, ticket) {
  const session = db?.vault;
  if (!session?.header) return storeAdultPolicy(expected, next);
  const header = await RQVault.rewrapPassword(session.header, current, password);
  if (!vaultActive(ticket)) throw Error('أُلغي تغيير كلمة الحماية.');
  await RQVaultStorage.commitHeader(session.raw, session.header, header, expected, next, { active: () => vaultActive(ticket) });
  db.refreshVault(header);
  return next;
}
