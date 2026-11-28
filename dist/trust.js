'use strict';
let securityConfig = { revision: 0, identity: null, teachers: [], strictStudents: [] },
  signingIdentity = null,
  trustChecks = {},
  signingLockTimer = null;
const inspectAuthority = RQTrust.inspector();
const trustChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rafiq-trust-v1') : null;
const fingerprintText = s => s.match(/.{1,8}/g).join(' ');
/* Build 28 (owner, 19 Nov 2026): a six-digit number read over the phone instead of the 64-character fingerprint. It is taken from the fingerprint,
   so both sides see the same number for the same card; the full fingerprint stays one tap away for whoever wants it. */
const matchCode = fp => {
  const n = String(parseInt(String(fp).slice(0, 8), 16) % 1000000).padStart(6, '0');
  return n.slice(0, 3) + ' ' + n.slice(3);
};
async function loadSecurity() {
  // Listen on the transaction as well: the encrypted facade reports a failed decrypt by aborting the transaction, never through request.onerror (review 0.37 P0 #5: startup used to hang here).
  const raw = await new Promise((ok, no) => {
    const tx = db.transaction('data'),
      r = tx.objectStore('data').get('security-v1');
    let value,
      got = false;
    r.onsuccess = () => {
      value = r.result;
      got = true;
    };
    r.onerror = () => no(r.error || Error('تعذر قراءة إعدادات التوثيق.'));
    tx.oncomplete = () => (got ? ok(value) : no(Error('تعذر قراءة إعدادات التوثيق.')));
    tx.onabort = tx.onerror = () =>
      no(Error('تعذر قراءة إعدادات التوثيق المشفرة؛ لا يمكن تجاوزها تلقائيًا. استعد نسخة احتياطية أو راجع مسؤول الحساب.'));
  });
  if (raw) {
    if (
      !Number.isInteger(raw.revision) ||
      raw.revision < 1 ||
      !Array.isArray(raw.teachers) ||
      raw.teachers.length > 1000 ||
      !Array.isArray(raw.strictStudents) ||
      raw.strictStudents.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id))
    )
      throw Error('تعذر قراءة إعدادات التوثيق؛ لا يمكن تجاوزها تلقائيًا.');
    const teachers = [];
    for (const t of raw.teachers) {
      if (!raw.strictStudents.includes(t.studentId)) throw Error('تعارض في إعدادات التوثيق.');
      teachers.push({
        studentId: t.studentId,
        card: await RQTrust.validateCard(t.card),
        ...(t.rank === 'mujaz' || t.rank === 'teacher'
          ? { rank: t.rank }
          : {}) /* build 10: what the family said of him when it linked him */
      });
    }
    /* build 10: the exchange word agreed with the teacher, by student — it seals the files that travel between the two devices */
    const exchange = {};
    if (raw.exchange !== undefined) {
      if (!raw.exchange || typeof raw.exchange !== 'object' || Array.isArray(raw.exchange) || Object.keys(raw.exchange).length > 2000)
        throw Error('تعذر قراءة إعدادات التوثيق؛ لا يمكن تجاوزها تلقائيًا.');
      for (const [id, word] of Object.entries(raw.exchange)) {
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || typeof word !== 'string' || word.length < 12 || word.length > 200)
          throw Error('تعذر قراءة إعدادات التوثيق؛ لا يمكن تجاوزها تلقائيًا.');
        exchange[id] = word;
      }
    }
    if (raw.identity) await RQTrust.validateCard(raw.identity.card);
    securityConfig = {
      revision: raw.revision,
      identity: raw.identity || null,
      teachers,
      strictStudents: [...new Set(raw.strictStudents)],
      exchange
    };
  }
  state = await reconcileAuthority(state);
}
// The family account's own judgement registry (encrypted data row, never exported).
const FAMILY_OWN_KEY = 'family-own-v1';
let familyOwn = new Set();
async function loadFamilyOwn() {
  familyOwn = new Set();
  if (typeof db === 'undefined' || !db) return;
  const v = await new Promise(ok => {
    try {
      const tx = db.transaction('data'),
        r = tx.objectStore('data').get(FAMILY_OWN_KEY);
      let value = null;
      r.onsuccess = () => {
        value = r.result;
      };
      tx.oncomplete = () => ok(value);
      tx.onerror = tx.onabort = () => ok(null);
    } catch {
      ok(null);
    }
  });
  if (v?.format === 'rafiq-family-own' && Array.isArray(v.ids))
    for (const id of v.ids) if (typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id)) familyOwn.add(id);
}
async function addFamilyOwn(ids) {
  if (runtimeAccount?.role !== 'family') throw Error('سجل أحكام الأسرة متاح في حساب الأسرة.');
  await new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite'),
      store = tx.objectStore('data'),
      r = store.get(FAMILY_OWN_KEY);
    r.onsuccess = () => {
      const old = r.result?.format === 'rafiq-family-own' && Array.isArray(r.result.ids) ? r.result.ids : [];
      store.put({ format: 'rafiq-family-own', version: 1, ids: [...new Set([...old, ...ids])] }, FAMILY_OWN_KEY);
    };
    tx.oncomplete = ok;
    tx.onerror = tx.onabort = () => no(tx.error || Error('تعذر حفظ سجل أحكام الأسرة.'));
  });
  for (const id of ids) familyOwn.add(id);
}
async function reconcileAuthority(next) {
  next = RQStorage.project(db, next);
  const checks = await inspectAuthority(next.events, event => RQStorage.resolveEvent(db, event));
  trustChecks = checks;
  return {
    ...next,
    reviewAuthority: RQTrust.authority(
      runtimeAccount?.role === 'teacher' && securityConfig.identity
        ? {
            ...securityConfig,
            teachers: [...securityConfig.teachers, ...next.students.map(s => ({ studentId: s.id, card: securityConfig.identity.card }))]
          }
        : securityConfig,
      checks,
      next.events,
      next.students.map(s => s.id),
      runtimeAccount?.role === 'family' ? familyOwn : null
    )
  };
}
async function saveSecurity(next) {
  const accessTicket = requireAdult();
  const expectedRevision = next.revision;
  await writeQueue;
  checkAdultTicket(accessTicket);
  const value = { ...next, revision: expectedRevision + 1 };
  await new Promise((ok, no) => {
    const tx = db.transaction('data', 'readwrite'),
      store = tx.objectStore('data'),
      r = store.get('security-v1');
    r.onsuccess = () => {
      if ((r.result?.revision || 0) !== expectedRevision) {
        tx.abort();
        no(Error('تغيّرت إعدادات التوثيق في نافذة أخرى؛ أعد فتح التطبيق قبل التعديل.'));
        return;
      }
      store.put(value, 'security-v1');
    };
    tx.oncomplete = ok;
    tx.onerror = () => no(tx.error);
    tx.onabort = () => no(Error('لم تُحفظ إعدادات التوثيق؛ أعد فتح التطبيق.'));
  });
  securityConfig = value;
  state = await reconcileAuthority(state);
  trustChannel?.postMessage(accountMessage({ revision: value.revision }));
}
function lockSigning() {
  document
    .querySelectorAll(
      '#createSigner input[type="password"],#unlockSigner input[type="password"],#confirmTeacher input[type="password"],#restoreIdentity input[type="password"]'
    )
    .forEach(i => (i.value = ''));
  signingIdentity = null;
  clearTimeout(signingLockTimer);
  signingLockTimer = null;
  const box = document.querySelector?.('#signingState');
  if (box) box.textContent = 'هوية التوقيع مقفلة';
}
/* Build 28 (owner, 19 Nov 2026; cold review of build 27): the signature stays open for the teacher's sitting instead of five minutes in all. It closes
   with the adults' space (five minutes without a touch, see access.js), when the account is left or the app closed, or after ten minutes in another app. */
const SIGNING_AWAY_MS = 10 * 60 * 1000;
function keepSigner(identity) {
  lockSigning();
  signingIdentity = identity;
}
function strictStudent(id = state.activeStudentId) {
  return state.reviewAuthority?.strictStudents.includes(id) || securityConfig.strictStudents.includes(id);
}
function pendingReviewPanel() {
  const pending = state.events.filter(
    e => e.studentId === state.activeStudentId && e.type === 'review' && !RQRevision.reviewAllowed(state, e)
  );
  return `<div class="note ${strictStudent() ? '' : 'notice'}">${strictStudent() ? 'اشتراط توثيق المعلم مفعّل لهذا الطالب. لا تؤثر التقييمات غير الموثوقة في الاعتماد أو مواعيد المعلم.' : 'لم يُربط معلم بعد. تبقى التقييمات غير الموثوقة محفوظة ومعلّقة، ولا تمنح اعتمادًا أو موعد معلم أو شهادة.'}</div>${pending.length ? `<details class="note"><summary>تقييمات محفوظة بانتظار توثيق المصدر: ${fmt(pending.length)}</summary><p>تبقى في السجل والتصدير، ولا تمنح اعتمادًا أو شهادة. يستطيع المعلم إعادة إصدار تقييم جديد بتوقيعه بعد مراجعة التسجيل.</p>${pending.map(e => `<p>${esc(e.createdAt.slice(0, 10))} · ${esc(trustStatus(e))}</p>`).join('')}</details>` : ''}`;
}
function trustStatus(event) {
  const c = trustChecks[event.id];
  if (!event.proof) return 'تقييم غير موقّع';
  if (c?.status === 'waiting-context') return 'توقيع ينتظر وصول تسجيله';
  if (c?.status !== 'valid') return 'توقيع أو تسجيل مرتبط غير مطابق';
  return state.reviewAuthority?.verifiedReviewIds.includes(event.id)
    ? 'توقيع مطابق لمعلم موثوق لهذا الطالب'
    : 'توقيع صحيح لمفتاح غير مربوط بهذا الطالب';
}
function trustPanel() {
  const identity = securityConfig.identity,
    teachers = securityConfig.teachers.filter(t => t.studentId === state.activeStudentId);
  return `<section class="card" style="margin-top:20px"><h2>هوية التوقيع وتوثيق المعلم</h2><p>التوقيع يثبت مصدر التقييم وسلامة التسجيل المرتبط به عند مطابقة البصمة مع المعلم عبر وسيلة أخرى. الاسم في البطاقة تعريفي؛ لا يثبت تأهيل المعلم.</p>${pendingReviewPanel()}${identity ? `<p><strong>${esc(identity.card.name)}</strong> · <span id="signingState">${signingIdentity ? 'مفتوحة للتوقيع ما دمت تحكم' : 'هوية التوقيع مقفلة'}</span></p><p><code dir="ltr" style="overflow-wrap:anywhere;white-space:normal">${fingerprintText(identity.card.fingerprint)}</code></p><form id="unlockSigner"><label class="field">كلمة حماية هوية هذا الجهاز<input name="password" type="password" autocomplete="current-password" required></label><button class="btn">فتح التوقيع</button> <button class="btn outline" id="lockSigner" type="button">قفل</button></form><div class="actions"><button class="btn outline" id="exportTeacherCard">تصدير البطاقة العامة</button><button class="btn outline" id="exportIdentity">نسخة احتياطية مشفرة للهوية</button></div>` : `<form id="createSigner"><p>أنشئ هوية لهذا الجهاز باسم المعلم أو المسؤول من الأسرة. مفتاحها الخاص محفوظ مشفرًا بكلمة الحماية؛ لن تُستعاد الكلمة إذا نسيتها. ليسهل تذكّرها، يمكنك أن تجعلها كلمة حسابك نفسها: تكتبها مرة عند أول حكم، ويبقى التوقيع مفتوحًا ما دمت تحكم.</p><label class="field">اسم تعريفي<input name="name" maxlength="60" required></label><label class="field">كلمة حماية من ١٢ حرفًا على الأقل<input name="password" type="password" minlength="12" autocomplete="new-password" required></label><label class="field">تأكيد كلمة الحماية<input name="confirm" type="password" minlength="12" autocomplete="new-password" required></label><button class="btn">إنشاء هوية محمية</button></form>`}<p class="muted">تُقفل هوية التوقيع عند إغلاق التطبيق أو تغيير الدور، وبعد خمس دقائق دون استعمال. لا تحمي هذه الهوية ملفات الطلاب من القراءة على الجهاز؛ كلمة الحساب تقفل مساحة الكبار؛ التشفير المحلي إعداد مستقل بعد حفظ ملف الاستعادة. في حساب المعلم تثق هذه المساحة بتقييماته الموقعة بهويته المحلية؛ الأسرة تربط بطاقته بعد مطابقة البصمة.</p><h3>المعلمون الموثوقون للطالب: ${esc(student().name)}</h3>${teachers.length ? teachers.map((t, i) => `<div class="note">${esc(t.card.name)}<br><code dir="ltr" style="overflow-wrap:anywhere;white-space:normal">${fingerprintText(t.card.fingerprint)}</code><br><button class="btn outline" data-revoke-teacher="${t.card.fingerprint}">سحب الثقة لهذا الطالب</button></div>`).join('') : '<p>لم يُربط معلم بعد.</p>'}<div class="actions"><button class="btn outline" id="importTrustFile">استيراد بطاقة معلم أو استعادة هوية</button></div><input id="trustFile" type="file" accept=".rqteacher,.rqidentity,.json,application/json,application/octet-stream" hidden><div class="actions" id="identityDownload"></div><p class="muted">بطاقة المعلم عامة. نسخة الهوية المشفرة خاصة بصاحبها؛ احتفظ بها بأمان ولا ترسلها للطلاب. ملفات التعلم لا تنقل الثقة أو مفتاح التوقيع؛ اربط المعلم على كل جهاز بعد مطابقة البصمة.</p></section>`;
}
function bindTrust() {
  const run = fn => async e => {
    e?.preventDefault();
    const b = e?.submitter || e?.currentTarget;
    if (b?.disabled) return;
    if (b) b.disabled = true;
    try {
      await fn(e);
    } catch (err) {
      toast(err.message);
    } finally {
      if (b) b.disabled = false;
    }
  };
  $('#createSigner')?.addEventListener(
    'submit',
    run(async e => {
      const accessTicket = requireAdult();
      if (securityConfig.identity) throw Error('توجد هوية لهذا الجهاز بالفعل.');
      const d = new FormData(e.target),
        password = d.get('password');
      if (password !== d.get('confirm')) throw Error('تأكيد كلمة الحماية غير مطابق.');
      const identity = await RQTrust.createIdentity(d.get('name'), password);
      checkAdultTicket(accessTicket);
      await saveSecurity({ ...securityConfig, identity });
      lockSigning();
      render();
      toast('حُفظت الهوية مشفرة. صدّر نسختها الاحتياطية، وافتحها عند الحاجة للتوقيع.');
    })
  );
  $('#unlockSigner')?.addEventListener(
    'submit',
    run(async e => {
      const accessTicket = requireAdult(),
        identity = await RQTrust.unlockIdentity(securityConfig.identity, new FormData(e.target).get('password'));
      checkAdultTicket(accessTicket);
      if (document.hidden) throw Error('افتح التطبيق ثم أعد فتح الهوية.');
      keepSigner(identity);
      render();
      toast('فُتحت هوية التوقيع مؤقتًا.');
    })
  );
  $('#lockSigner')?.addEventListener('click', () => {
    lockSigning();
    render();
  });
  $('#exportTeacherCard')?.addEventListener('click', () =>
    offerDownload(
      new Blob([JSON.stringify(securityConfig.identity.card)], { type: 'application/octet-stream' }),
      `rafiq-teacher-${Date.now()}.rqteacher`,
      '#identityDownload'
    )
  );
  $('#exportIdentity')?.addEventListener('click', () => {
    if (!signingIdentity) return toast('افتح هوية التوقيع أولًا.');
    offerDownload(
      new Blob([JSON.stringify(securityConfig.identity)], { type: 'application/octet-stream' }),
      `rafiq-identity-${Date.now()}.rqidentity`,
      '#identityDownload'
    );
  });
  $('#importTrustFile')?.addEventListener('click', () => $('#trustFile').click());
  $('#trustFile')?.addEventListener(
    'change',
    run(async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      await withAdultFiles([file], 'transfer', async () => {
        const ticket = requireAdult();
        if (file.size > 65536) throw Error('ملف الهوية أو البطاقة أكبر من الحد المسموح.');
        const value = JSON.parse(await file.text());
        checkAdultTicket(ticket);
        if (value.format === 'rafiq-teacher-card') {
          const card = await RQTrust.validateCard(value);
          checkAdultTicket(ticket);
          return teacherCardDialog(card);
        }
        if (value.format === 'rafiq-identity-backup') return restoreIdentityDialog(value);
        throw Error('اختر بطاقة معلم أو نسخة هوية مدعومة.');
      });
    })
  );
  document.querySelectorAll('[data-revoke-teacher]').forEach(b =>
    b.addEventListener(
      'click',
      run(async () => {
        if (!signingIdentity) throw Error('افتح هوية هذا الجهاز قبل تعديل الثقة.');
        const target = securityConfig.teachers.find(
          t => t.studentId === state.activeStudentId && t.card.fingerprint === b.dataset.revokeTeacher
        );
        if (!target) return;
        await saveSecurity({ ...securityConfig, teachers: securityConfig.teachers.filter(t => t !== target) });
        render();
        toast('سُحبت الثقة لهذا الطالب. بقيت التقييمات والتسجيلات محفوظة، ولم يتوقف اشتراط التوثيق.');
      })
    )
  );
}
function teacherCardDialog(card) {
  requireAdult();
  const d = $('#importDialog'),
    sid = state.activeStudentId;
  d.innerHTML = `<h2>ربط معلم بالطالب ${esc(student().name)}</h2><p>الاسم التعريفي من البطاقة: ${esc(card.name)}</p><p><code dir="ltr" style="overflow-wrap:anywhere;white-space:normal">${fingerprintText(card.fingerprint)}</code></p><p class="match-code" dir="ltr" aria-label="رقم المطابقة">${matchCode(card.fingerprint)}</p><p>طابق البصمة كاملة مع المعلم في اتصال أو وسيلة أخرى. مجرد وصول هذا الملف لا يثبت هوية صاحبه.</p><p class="note">بعد الربط لن تمنح التقييمات القديمة غير الموقعة أو غير الموثوقة اعتمادًا أو مواعيد معلم. ستبقى محفوظة للمراجعة. لا تنقل ملفات التعلم هذه الثقة إلى جهاز آخر.</p>${securityConfig.identity ? `<form id="confirmTeacher"><label class="check"><input name="compared" type="checkbox" required> قارنت البصمة كاملة مع المعلم</label><label class="field">كلمة حماية هوية هذا الجهاز<input name="password" type="password" required autocomplete="current-password"></label><p class="muted" id="trustError" role="alert"></p><button class="btn">اعتماد هذا المفتاح لهذا الطالب</button></form>` : '<p>أنشئ هوية حماية لهذا الجهاز من الصفحة السابقة أولًا، ثم أعد استيراد البطاقة.</p>'}<button class="btn outline" id="cancelTrust">إلغاء</button>`;
  d.showModal();
  $('#cancelTrust').onclick = () => d.close();
  $('#confirmTeacher')?.addEventListener('submit', async e => {
    e.preventDefault();
    const b = e.submitter;
    b.disabled = true;
    try {
      const accessTicket = requireAdult(),
        f = new FormData(e.target);
      if (!f.get('compared')) throw Error('طابق البصمة أولًا.');
      await RQTrust.unlockIdentity(securityConfig.identity, f.get('password'));
      checkAdultTicket(accessTicket);
      e.target.elements.password.value = '';
      const teachers = securityConfig.teachers.some(t => t.studentId === sid && t.card.fingerprint === card.fingerprint)
        ? securityConfig.teachers
        : [...securityConfig.teachers, { studentId: sid, card }];
      await saveSecurity({ ...securityConfig, teachers, strictStudents: [...new Set([...securityConfig.strictStudents, sid])] });
      d.close();
      render();
      toast('رُبط المفتاح بهذا الطالب على هذا الجهاز.');
    } catch (err) {
      const errorBox = $('#trustError');
      if (errorBox) errorBox.textContent = err.message;
      else toast(err.message);
      if (b.isConnected) b.disabled = false;
    }
  });
}
function restoreIdentityDialog(identity) {
  requireAdult();
  if (securityConfig.identity) return toast('توجد هوية على هذا الجهاز؛ لن نستبدلها أو نغيّر مفتاحها من ملف مستورد.');
  const d = $('#importDialog');
  d.innerHTML =
    '<h2>استعادة هوية مشفرة</h2><p>أدخل كلمة الحماية الأصلية. الثقة بالمعلمين وإعدادات الطلاب لا تُستورد من نسخة الهوية.</p><form id="restoreIdentity"><label class="field">كلمة حماية الهوية<input name="password" type="password" autocomplete="current-password" required></label><p id="trustError" role="alert"></p><button class="btn">استعادة الهوية</button></form><button class="btn outline" id="cancelTrust">إلغاء</button>';
  d.showModal();
  $('#cancelTrust').onclick = () => d.close();
  $('#restoreIdentity').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter;
    b.disabled = true;
    try {
      const accessTicket = requireAdult();
      await RQTrust.unlockIdentity(identity, new FormData(e.target).get('password'));
      const card = await RQTrust.validateCard(identity.card);
      checkAdultTicket(accessTicket);
      await saveSecurity({ ...securityConfig, identity: { format: 'rafiq-identity-backup', version: 1, card, vault: identity.vault } });
      lockSigning();
      d.close();
      render();
      toast('استُعيدت الهوية مشفرة، وبقيت مقفلة.');
    } catch (err) {
      const errorBox = $('#trustError');
      if (errorBox) errorBox.textContent = err.message;
      else toast(err.message);
      if (b.isConnected) b.disabled = false;
    }
  };
}
document.addEventListener('visibilitychange', () => {
  clearTimeout(signingLockTimer);
  signingLockTimer = null;
  if (document.hidden && signingIdentity && !(window.RQRebuilding > Date.now()))
    signingLockTimer = setTimeout(lockSigning, SIGNING_AWAY_MS);
});
window.addEventListener('pagehide', lockSigning);
document.addEventListener(
  'change',
  e => {
    if (e.target.id === 'role' || e.target.id === 'activeStudent') lockSigning();
  },
  true
);
document.addEventListener(
  'click',
  e => {
    if (e.target.closest?.('#adultSpace')) lockSigning();
  },
  true
);

if (trustChannel)
  trustChannel.onmessage = async e => {
    if (!isCurrentAccountMessage(e)) return;
    lockSigning();
    if (typeof db === 'undefined' || !db) return;
    try {
      await loadSecurity();
      if (ready) render();
    } catch {
      state.reviewAuthority = { strictStudents: state.students.map(s => s.id), verifiedReviewIds: [] };
      toast('تعذر تحديث إعدادات التوثيق؛ أعد فتح التطبيق.');
    }
  };
