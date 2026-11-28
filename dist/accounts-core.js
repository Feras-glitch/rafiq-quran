/* Local account directory. Credentials live only in each account's learning DB.
   Storage encryption is separately activated after verified recovery-file saving. */
(function (root, factory) {
  const api = factory(
    typeof module === 'object' && module.exports ? require('./core.js') : root.RQ,
    typeof module === 'object' && module.exports ? require('./storage.js') : root.RQStorage,
    typeof module === 'object' && module.exports ? require('./access-core.js') : root.RQAccess,
    typeof module === 'object' && module.exports ? require('./vault-core.js') : root.RQVault,
    typeof module === 'object' && module.exports ? require('./vault-storage.js') : root.RQVaultStorage
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQAccounts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RQ, S, A, V, VS) {
  'use strict';
  const KEY = 'local-accounts-v1',
    POLICY = 'adult-access-v1',
    RECOVERY = 'account-recovery-v1',
    CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
    MAX = 24,
    COLORS = ['green', 'blue', 'gold', 'purple'];
  const fail = () => Error('تعذر قراءة دليل الحسابات؛ لم نفتح بيانات أي حساب. لا تمسح بيانات التطبيق.');
  const normalize = name => name.normalize('NFKC').trim().toLocaleLowerCase('ar');
  // One-time recovery code (16 symbols, ~80 bits) shown at creation; it can reset the password of an account whose storage is not encrypted. Encrypted accounts keep their recovery file.
  function makeCode(provider) {
    return Array.from(provider.getRandomValues(new Uint8Array(16)), b => CODE_ALPHABET[b % 32])
      .join('')
      .match(/.{4}/g)
      .join('-');
  }
  // The recovery code also derives the vault's recovery secret, so it can rewrap the data key of an encrypted account (the same role as the recovery file).
  async function codeSecret(code, salt, provider) {
    const enc = new TextEncoder(),
      base = await provider.subtle.importKey('raw', enc.encode(normalizeCode(code)), 'PBKDF2', false, ['deriveBits']),
      bits = new Uint8Array(
        await provider.subtle.deriveBits(
          { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt + '/vault-secret'), iterations: 600000 },
          base,
          256
        )
      );
    return Array.from(bits, b => b.toString(16).padStart(2, '0')).join('');
  }
  function normalizeCode(code) {
    return String(code || '')
      .toUpperCase()
      .replace(/O/g, '0')
      .replace(/[^A-Z2-9]/g, '');
  }
  function nameCheck(name) {
    if (typeof name !== 'string' || !name.trim() || Array.from(name.trim()).length > 40 || /[\u0000-\u001f\u007f<>]/.test(name))
      throw Error('اكتب اسمًا واضحًا للحساب من حرف إلى ٤٠ حرفًا.');
    return name.trim();
  }
  function validate(value) {
    if (value === undefined) return { version: 1, accounts: [] };
    if (
      !value ||
      value.version !== 1 ||
      !Array.isArray(value.accounts) ||
      value.accounts.length > MAX ||
      Object.keys(value).some(k => !['version', 'accounts'].includes(k))
    )
      throw fail();
    const ids = new Set(),
      names = new Set(),
      databases = new Set();
    for (const a of value.accounts) {
      if (
        !a ||
        !/^[a-f0-9]{32}$/.test(a.id) ||
        nameCheck(a.name) !== a.name ||
        !['family', 'teacher'].includes(a.role) ||
        !COLORS.includes(a.color) ||
        typeof a.avatar !== 'string' ||
        a.avatar.length > 65536 ||
        (a.avatar && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(a.avatar)) ||
        (a.database !== RQ.APP && a.database !== RQ.APP + '-account-' + a.id) ||
        !Number.isSafeInteger(a.createdAt) ||
        a.createdAt < 0 ||
        (a.deleting !== undefined && (!Number.isSafeInteger(a.deleting) || a.deleting < 0)) ||
        Object.keys(a).some(k => !['id', 'name', 'role', 'color', 'avatar', 'database', 'createdAt', 'deleting'].includes(k))
      )
        throw fail();
      if (ids.has(a.id) || names.has(normalize(a.name)) || databases.has(a.database)) throw fail();
      ids.add(a.id);
      names.add(normalize(a.name));
      databases.add(a.database);
    }
    return value;
  }
  function read(database, keys) {
    return new Promise((ok, no) => {
      const tx = database.transaction('data'),
        store = tx.objectStore('data'),
        values = new Map();
      for (const key of keys) {
        const r = store.get(key);
        r.onsuccess = () => values.set(key, r.result);
      }
      tx.oncomplete = () => ok(values);
      tx.onabort = tx.onerror = () => no(tx.error || fail());
    });
  }
  function change(database, keys, mutate) {
    return new Promise((ok, no) => {
      const tx = database.transaction('data', 'readwrite'),
        store = tx.objectStore('data'),
        values = new Map();
      let pending = keys.length,
        result,
        reason;
      for (const key of keys) {
        const r = store.get(key);
        r.onsuccess = () => {
          values.set(key, r.result);
          if (--pending) return;
          try {
            result = mutate(values, store);
          } catch (error) {
            reason = error;
            tx.abort();
          }
        };
      }
      tx.oncomplete = () => ok(result);
      tx.onabort = tx.onerror = () => no(reason || tx.error || fail());
    });
  }
  function assertRole(account, role) {
    if (!account || !['family', 'teacher'].includes(account.role) || !['student', account.role].includes(role))
      throw Error('هذا الدور تابع لحساب مستقل؛ بدّل الحساب من صفحة الدخول.');
  }
  function service(central, open, provider = globalThis.crypto) {
    const random = () => Array.from(provider.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    const list = async () => validate((await read(central, [KEY])).get(KEY)).accounts;
    async function legacy() {
      const rows = await read(central, [KEY, 'state', POLICY, 'security-v1']);
      const accounts = validate(rows.get(KEY)).accounts;
      if (accounts.some(a => a.database === RQ.APP)) return false;
      const st = rows.get('state');
      return !!(
        (st && RQ.canonical(st) !== RQ.canonical(S.split(RQ.migrate()).metadata)) ||
        rows.get(POLICY) ||
        rows.get('security-v1') ||
        (await new Promise((ok, no) => {
          const tx = central.transaction('data'),
            r = tx.objectStore('data').getAllKeys();
          r.onsuccess = () => ok(r.result.some(k => typeof k === 'string' && (k.startsWith('draft:') || k.startsWith('manual-timing:'))));
          tx.onerror = () => no(tx.error);
        }))
      );
    }
    async function create({
      name,
      role,
      color = 'green',
      avatar = '',
      password,
      confirm,
      claimLegacy = false,
      legacyPassword = '',
      active = () => true
    }) {
      name = nameCheck(name);
      if (password !== confirm) throw Error('تأكيد كلمة الحماية غير مطابق.');
      A.checkPassword(password);
      if (!A.supported(provider)) throw Error('الحسابات تحتاج HTTPS أو تطبيق أندرويد المثبت.');
      const id = random(),
        account = { id, name, role, color, avatar, database: claimLegacy ? RQ.APP : RQ.APP + '-account-' + id, createdAt: Date.now() };
      validate({ version: 1, accounts: [account] });
      const current = await list();
      if (current.length >= MAX) throw Error('بلغ الجهاز حد ٢٤ حسابًا.');
      if (current.some(a => normalize(a.name) === normalize(name))) throw Error('هذا الاسم مستخدم على الجهاز؛ اختر اسمًا مميزًا.');
      let expected = null;
      if (claimLegacy) {
        if (!(await legacy())) throw Error('لا توجد بيانات قديمة غير مرتبطة بحساب.');
        if (await VS.readHeader(central)) throw Error('البيانات محمية بحساب سابق؛ لا يمكن ربطها بهوية أخرى.');
        expected = A.validate((await read(central, [POLICY])).get(POLICY));
        if (expected) {
          const delay = A.wait(expected);
          if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000).toLocaleString('ar-EG') + ' ثانية.');
          const valid = await A.verify(expected, legacyPassword, provider);
          if (!active()) throw Error('أُلغيت العملية عند مغادرة صفحة الدخول.');
          if (!valid) {
            await change(central, [POLICY], (v, store) => {
              if (RQ.canonical(v.get(POLICY)) !== RQ.canonical(expected)) throw Error('تغيّر القفل؛ أعد المحاولة.');
              store.put(A.failed(expected), POLICY);
            });
            throw Error('كلمة حماية البيانات القديمة غير صحيحة.');
          }
        }
      }
      const created = await A.create(password, provider),
        policy = { ...created, revision: (expected?.revision || 0) + 1 },
        recoveryCode = makeCode(provider),
        recoveryPolicy = await A.create(normalizeCode(recoveryCode), provider),
        vault = await V.create(id, password, provider, { role, secret: await codeSecret(recoveryCode, recoveryPolicy.salt, provider) });
      if (!active()) throw Error('أُلغيت العملية عند مغادرة صفحة الدخول.');
      if (claimLegacy) {
        await change(central, [KEY, POLICY, RECOVERY], (v, store) => {
          if (!active()) throw Error('أُلغيت العملية.');
          const directory = validate(v.get(KEY));
          if (RQ.canonical(A.validate(v.get(POLICY))) !== RQ.canonical(expected)) throw Error('تغيّر القفل القديم؛ أعد المحاولة.');
          const next = validate({ version: 1, accounts: [...directory.accounts, account] });
          store.put(next, KEY);
          store.put(policy, POLICY);
          store.put(recoveryPolicy, RECOVERY);
        });
        await VS.commitHeader(central, null, vault.header, undefined, undefined, { active });
      } else {
        const database = await open(account.database);
        try {
          await change(database, [POLICY], (v, store) => {
            if (v.get(POLICY)) throw Error('تعارض إنشاء الحساب؛ لم نستبدل بياناته.');
            if (!active()) throw Error('أُلغيت العملية.');
            const student = { id: random(), name: 'طالب جديد', age: 8, level: 'foundation' };
            store.put(S.split(RQ.migrate({ students: [student], role })).metadata, 'state');
            store.put(policy, POLICY);
            store.put(recoveryPolicy, RECOVERY);
          });
          await VS.commitHeader(database, null, vault.header, undefined, undefined, { active });
          await VS.migrate(database, vault.header, vault.key, { provider, active });
          await change(central, [KEY], (v, store) => {
            if (!active()) throw Error('أُلغيت العملية.');
            const directory = validate(v.get(KEY));
            const next = validate({ version: 1, accounts: [...directory.accounts, account] });
            store.put(next, KEY);
          });
        } finally {
          database.close();
        }
      }
      return { ...account, recoveryCode, recoveryFile: vault.recoveryFile };
    }
    async function login(id, password, { active = () => true, onProgress = () => {}, remember = null } = {}) {
      const account = (await list()).find(a => a.id === id);
      if (!account) throw Error('اختر حسابًا محفوظًا على هذا الجهاز.');
      const database = await open(account.database);
      let keep = false;
      try {
        const expected = A.validate((await read(database, [POLICY])).get(POLICY));
        if (!expected) throw Error('تعذر قراءة حماية الحساب؛ لن نفتح بياناته.');
        const delay = A.wait(expected);
        if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000).toLocaleString('ar-EG') + ' ثانية قبل المحاولة.');
        const valid = await A.verify(expected, password, provider);
        if (!active()) throw Error('أُلغيت محاولة الدخول.');
        const policy = await change(database, [POLICY], (v, store) => {
          if (!active()) throw Error('أُلغيت محاولة الدخول.');
          if (RQ.canonical(A.validate(v.get(POLICY))) !== RQ.canonical(expected)) throw Error('تغيّرت حماية الحساب؛ أعد المحاولة.');
          const next = valid ? A.cleared(expected) : A.failed(expected);
          store.put(next, POLICY);
          return next;
        });
        if (!valid)
          throw Error(
            'كلمة الحماية غير صحيحة.' +
              (A.wait(policy) ? ' انتظر ' + Math.ceil(A.wait(policy) / 1000).toLocaleString('ar-EG') + ' ثانية.' : '')
          );
        if (!active()) throw Error('أُلغيت محاولة الدخول.');
        let header = await VS.readHeader(database),
          key = null;
        if (header) {
          if (header.accountId !== account.id) throw Error('حماية البيانات تخص حسابًا آخر.');
          const keyId = header.keyId;
          key = await V.unlockPassword(header, password, provider, { onRaw: remember ? raw => remember(account.id, keyId, raw) : null });
          header = await VS.migrate(database, header, key, { provider, active, onProgress });
        }
        if (!active()) throw Error('أُلغيت محاولة الدخول.');
        const secured = VS.wrap(database, header, key, provider);
        keep = true;
        return { account: header ? { ...account, role: header.role } : account, database: secured, policy };
      } finally {
        if (!keep) database.close();
      }
    }
    /* Owner decision (10 Nov 2026): the device that the account password opened once opens the account again without it, for the children. Only an encrypted
    account, only with the key this device kept, and only if that key is the header's key. The session starts with the adults' space locked. */
    async function openDevice(id, recall, { active = () => true, onProgress = () => {} } = {}) {
      const account = (await list()).find(a => a.id === id);
      if (!account || account.deleting) throw Error('اختر حسابًا محفوظًا على هذا الجهاز.');
      const database = await open(account.database);
      let keep = false;
      try {
        const policy = A.validate((await read(database, [POLICY])).get(POLICY));
        if (!policy) throw Error('تعذر قراءة حماية الحساب؛ لن نفتح بياناته.');
        let header = await VS.readHeader(database);
        if (!header || header.accountId !== account.id || header.state !== 'ready') throw Error('هذا الحساب يُفتح بكلمته.');
        const raw = await recall(account.id, header.keyId);
        if (!raw) throw Error('هذا الجهاز لا يحفظ مفتاح الحساب؛ ادخل بكلمة الحساب.');
        const key = await V.unlockRaw(header, raw, provider);
        if (!active()) throw Error('أُلغيت محاولة الدخول.');
        header = await VS.migrate(database, header, key, { provider, active, onProgress });
        const secured = VS.wrap(database, header, key, provider);
        keep = true;
        return { account: { ...account, role: header.role }, database: secured, policy, device: true };
      } finally {
        if (!keep) database.close();
      }
    }
    async function recover(id, file, password, confirm, { active = () => true } = {}) {
      if (password !== confirm) throw Error('تأكيد كلمة الحماية غير مطابق.');
      A.checkPassword(password);
      V.validateRecovery(file);
      const account = (await list()).find(a => a.id === id);
      if (!account) throw Error('اختر حسابك المحفوظ.');
      const database = await open(account.database);
      try {
        const header = await VS.readHeader(database);
        if (!header || header.accountId !== account.id) throw Error('لم تُفعّل حماية الاستعادة لهذا الحساب.');
        const previous = A.validate((await read(database, [POLICY])).get(POLICY));
        if (!previous) throw Error('تعذر قراءة حماية الحساب.');
        const recovered = await V.rewrapRecovery(header, file, password, provider),
          created = await A.create(password, provider);
        if (!active()) throw Error('أُلغيت الاستعادة عند مغادرة الشاشة.');
        const next = { ...created, revision: previous.revision + 1 };
        await VS.commitHeader(database, header, recovered.header, previous, next, { active });
        return { ...account, role: recovered.header.role };
      } finally {
        database.close();
      }
    }
    // Reset the password with the one-time recovery code. Only for accounts whose storage is not encrypted: an encrypted account's data key is wrapped by the password and by the recovery file, not by this code.
    async function resetWithCode(id, code, password, confirm, { active = () => true } = {}) {
      if (password !== confirm) throw Error('تأكيد كلمة الحماية غير مطابق.');
      A.checkPassword(password);
      const normalized = normalizeCode(code);
      if (normalized.length !== 16) throw Error('اكتب رمز الاستعادة كاملًا: ١٦ رمزًا.');
      const account = (await list()).find(a => a.id === id);
      if (!account) throw Error('اختر حسابك المحفوظ.');
      const database = await open(account.database);
      try {
        const header = await VS.readHeader(database);
        if (header && header.accountId !== account.id) throw Error('حماية البيانات تخص حسابًا آخر.');
        const rows = await read(database, [POLICY, RECOVERY]),
          expected = A.validate(rows.get(RECOVERY)),
          previous = A.validate(rows.get(POLICY));
        if (!expected || !previous) throw Error('لا يوجد رمز استعادة لهذا الحساب؛ أُنشئ قبل إضافة الرموز.');
        const delay = A.wait(expected);
        if (delay) throw Error('انتظر ' + Math.ceil(delay / 1000).toLocaleString('ar-EG') + ' ثانية قبل المحاولة.');
        const valid = await A.verify(expected, normalized, provider);
        if (!active()) throw Error('أُلغيت الاستعادة.');
        if (!valid) {
          await change(database, [RECOVERY], (v, store) => {
            if (RQ.canonical(A.validate(v.get(RECOVERY))) !== RQ.canonical(expected)) throw Error('تغيّر الرمز؛ أعد المحاولة.');
            store.put(A.failed(expected), RECOVERY);
          });
          throw Error('رمز الاستعادة غير صحيح.');
        }
        const created = await A.create(password, provider),
          next = { ...created, revision: previous.revision + 1 };
        if (header) {
          const file = {
            format: V.RECOVERY,
            version: 1,
            accountId: account.id,
            keyId: header.keyId,
            secret: await codeSecret(normalized, expected.salt, provider)
          };
          let recovered;
          try {
            recovered = await V.rewrapRecovery(header, file, password, provider);
          } catch {
            throw Error('هذا الرمز لا يفتح حماية هذا الحساب؛ استعمل ملف الاستعادة إن كان لديك.');
          }
          if (!active()) throw Error('أُلغيت الاستعادة.');
          await VS.commitHeader(database, header, recovered.header, previous, next, { active });
          await change(database, [RECOVERY], (v, store) => {
            store.put(A.cleared(expected), RECOVERY);
          });
          return { ...account, role: recovered.header.role };
        }
        await change(database, [POLICY, RECOVERY], (v, store) => {
          if (!active()) throw Error('أُلغيت الاستعادة.');
          if (RQ.canonical(A.validate(v.get(POLICY))) !== RQ.canonical(previous)) throw Error('تغيّرت حماية الحساب؛ أعد المحاولة.');
          store.put(next, POLICY);
          store.put(A.cleared(expected), RECOVERY);
        });
        return account;
      } finally {
        database.close();
      }
    }
    async function updateCard(id, changes, password, { active = () => true } = {}) {
      if (!changes || Object.keys(changes).some(k => !['name', 'color', 'avatar'].includes(k)))
        throw Error('يمكن تعديل اسم البطاقة وصورتها ولونها فقط.');
      const previous = (await list()).find(a => a.id === id);
      if (!previous) throw Error('الحساب غير موجود.');
      const next = { ...previous, ...changes, name: nameCheck(changes.name ?? previous.name) };
      validate({ version: 1, accounts: [next] });
      const session = await login(id, password, { active });
      next.role = session.account.role;
      try {
        const account = await change(central, [KEY], (values, store) => {
          if (!active()) throw Error('أُلغي تعديل البطاقة.');
          const directory = validate(values.get(KEY)),
            current = directory.accounts.find(a => a.id === id);
          if (RQ.canonical(current) !== RQ.canonical(previous)) throw Error('تغيّرت البطاقة في نافذة أخرى؛ أعد فتح الحساب.');
          if (directory.accounts.some(a => a.id !== id && normalize(a.name) === normalize(next.name)))
            throw Error('هذا الاسم مستخدم على الجهاز؛ اختر اسمًا آخر.');
          store.put(validate({ version: 1, accounts: directory.accounts.map(a => (a.id === id ? next : a)) }), KEY);
          return { ...next, role: session.account.role };
        });
        return { account, policy: session.policy };
      } finally {
        session.database.close();
      }
    }

    // A09/N43-01 (0.44): deleting an account is a resumable, three-step operation, so a failure never leaves data without its card:
    //  1. the password is verified like a login, then the card is marked «deleting» (the account still opens);
    //  2. the encrypted database is dropped; if that fails the card stays, marked, and the family can finish later;
    //  3. only then the card is removed. A marked card whose database is already gone is finished without a password.
    // The account that holds the pre-account legacy data shares the device directory, so it is not deleted here.
    const dropDatabase = name =>
      new Promise((ok, no) => {
        const r = globalThis.indexedDB.deleteDatabase(name);
        r.onsuccess = () => ok();
        r.onerror = () => no(r.error || Error('تعذر حذف بيانات الحساب.'));
        r.onblocked = () => no(Error('التطبيق مفتوح في نافذة أخرى.'));
      });
    const removeCard = id =>
      change(central, [KEY], (v, store) => {
        const directory = validate(v.get(KEY));
        store.put(validate({ version: 1, accounts: directory.accounts.filter(a => a.id !== id) }), KEY);
      });
    async function remove(id, password, { active = () => true, drop = dropDatabase } = {}) {
      const account = (await list()).find(a => a.id === id);
      if (!account) throw Error('اختر حسابًا محفوظًا على هذا الجهاز.');
      if (account.database === RQ.APP) throw Error('هذا الحساب يحمل بيانات الإصدار السابق؛ لا يُحذف من هنا.');
      if (account.deleting) {
        const database = await open(account.database);
        let protectedData;
        try {
          protectedData = A.validate((await read(database, [POLICY])).get(POLICY));
        } finally {
          database.close?.();
        }
        if (!protectedData) {
          await drop(account.database);
          await removeCard(id);
          return account;
        }
      }
      const session = await login(id, password, { active });
      session.database.close();
      if (!active()) throw Error('أُلغي الحذف.');
      await change(central, [KEY], (v, store) => {
        const directory = validate(v.get(KEY));
        if (!directory.accounts.some(a => a.id === id)) throw Error('حُذف الحساب من نافذة أخرى.');
        store.put(
          validate({ version: 1, accounts: directory.accounts.map(a => (a.id === id ? { ...a, deleting: a.deleting || Date.now() } : a)) }),
          KEY
        );
      });
      try {
        await drop(account.database);
      } catch (error) {
        throw Error(
          'لم يكتمل حذف بيانات الحساب، فبقيت بطاقته موسومة «حذف غير مكتمل» وما زال يُفتح بكلمته. أغلق التطبيق في النوافذ الأخرى ثم أكمل الحذف. (' +
            (error?.message || error) +
            ')'
        );
      }
      await removeCard(id);
      return account;
    }
    return { list, legacy, create, login, openDevice, recover, resetWithCode, updateCard, remove };
  }
  return {
    KEY,
    RECOVERY,
    MAX,
    COLORS,
    validate,
    normalize,
    nameCheck,
    makeCode,
    normalizeCode,
    codeSecret,
    assertRole,
    read,
    change,
    service
  };
});
