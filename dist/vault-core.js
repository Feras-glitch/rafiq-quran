/* Account-bound authenticated storage encryption. No recovery secret belongs in learning packs. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./access-core.js') : root.RQAccess);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQVault = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (A) {
  'use strict';
  const KEY = 'vault-key-v1',
    HEADER = 'rafiq-account-vault',
    ROW = 'rafiq-private-row',
    RECOVERY = 'rafiq-account-recovery',
    ITERATIONS = 600000,
    PUBLIC = new Set([KEY, 'adult-access-v1', 'local-accounts-v1', 'account-recovery-v1']);
  const enc = new TextEncoder(),
    dec = new TextDecoder('utf-8', { fatal: true }),
    hex = b => Array.from(b, v => v.toString(16).padStart(2, '0')).join(''),
    unhex = s => Uint8Array.from(s.match(/../g), v => parseInt(v, 16)),
    id = s => typeof s === 'string' && /^[a-f0-9]{32}$/.test(s),
    bad = () => Error('تعذر التحقق من حماية الحساب؛ لم نفتح التسجيلات.');
  function exact(o, keys) {
    return o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));
  }
  const B64C = new Uint8Array(64).map((_, i) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.charCodeAt(i)),
    ASCII = new TextDecoder();
  // 1.0 (A13): table base64 into bytes, then one decode; String.fromCharCode spreads cost ~50 ms per MiB on the main thread.
  function b64(bytes) {
    if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
    const n = bytes.length,
      out = new Uint8Array(Math.ceil(n / 3) * 4);
    let o = 0,
      i = 0;
    for (; i + 2 < n; i += 3) {
      const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      out[o++] = B64C[v >> 18];
      out[o++] = B64C[(v >> 12) & 63];
      out[o++] = B64C[(v >> 6) & 63];
      out[o++] = B64C[v & 63];
    }
    if (i < n) {
      const v = (bytes[i] << 16) | (i + 1 < n ? bytes[i + 1] << 8 : 0);
      out[o++] = B64C[v >> 18];
      out[o++] = B64C[(v >> 12) & 63];
      out[o++] = i + 1 < n ? B64C[(v >> 6) & 63] : 61;
      out[o++] = 61;
    }
    return ASCII.decode(out);
  }
  function bytes(value, max = 64 * 1024 * 1024) {
    if (typeof value !== 'string' || !value.length || value.length > max || value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value))
      throw bad();
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(value);
    const raw = atob(value),
      out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out; /* 1.0 (A13): a plain loop; Uint8Array.from with a callback cost ~0.5 s per MiB record and froze restores */
  }
  function box(value, salted = false) {
    if (
      !exact(value, salted ? ['salt', 'iterations', 'iv', 'data'] : ['iv', 'data']) ||
      !/^[a-f0-9]{24}$/.test(value.iv) ||
      typeof value.data !== 'string' ||
      bytes(value.data, 128).length !== 48 ||
      (salted && (!/^[a-f0-9]{32}$/.test(value.salt) || value.iterations !== ITERATIONS))
    )
      throw bad();
    return value;
  }
  function validate(header) {
    if (header === undefined || header === null) return null;
    if (
      !exact(header, ['format', 'version', 'accountId', 'keyId', 'role', 'revision', 'state', 'password', 'recovery', 'auth']) ||
      header.format !== HEADER ||
      header.version !== 1 ||
      !id(header.accountId) ||
      !id(header.keyId) ||
      !['family', 'teacher'].includes(header.role) ||
      !Number.isSafeInteger(header.revision) ||
      header.revision < 1 ||
      !['migrating', 'ready'].includes(header.state)
    )
      throw bad();
    box(header.password, true);
    box(header.recovery);
    if (!exact(header.auth, ['iv', 'data']) || !/^[a-f0-9]{24}$/.test(header.auth.iv) || bytes(header.auth.data, 128).length !== 16)
      throw bad();
    return header;
  }
  function validateRecovery(file) {
    if (
      !exact(file, ['format', 'version', 'accountId', 'keyId', 'secret']) ||
      file.format !== RECOVERY ||
      file.version !== 1 ||
      !id(file.accountId) ||
      !id(file.keyId) ||
      !/^[a-f0-9]{64}$/.test(file.secret)
    )
      throw Error('اختر ملف استعادة الحساب الأصلي؛ هذا ليس ملف تعلم.');
    return file;
  }
  function supported(provider) {
    if (!A.supported(provider)) throw Error('تشفير الحساب يحتاج HTTPS أو تطبيق أندرويد المثبت.');
  }
  const aad = (header, scope, ...rest) =>
    enc.encode(JSON.stringify(['rafiq-vault-v1', header.accountId, header.keyId, header.role, scope, ...rest]));
  async function aes(raw, provider) {
    return provider.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  async function passwordKey(header, password, salt, provider) {
    A.checkPassword(password);
    supported(provider);
    const material = await provider.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return provider.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        iterations: ITERATIONS,
        salt: enc.encode('rafiq-vault-password-v1:' + header.accountId + ':' + salt)
      },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }
  // Rows (1.0 r2) keep their ciphertext as bytes: IndexedDB stores them as binary, a third smaller than base64 and without a 21 MiB string for a 12 MiB recording. Header boxes stay base64 text.
  async function encrypt(header, key, value, scope, provider, ...rest) {
    const iv = provider.getRandomValues(new Uint8Array(12)),
      data = new Uint8Array(
        await provider.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(header, scope, ...rest), tagLength: 128 }, key, value)
      );
    return { iv: hex(iv), data: scope === 'row' ? data : b64(data) };
  }
  async function decrypt(header, key, value, scope, provider, ...rest) {
    return new Uint8Array(
      await provider.subtle.decrypt(
        { name: 'AES-GCM', iv: unhex(value.iv), additionalData: aad(header, scope, ...rest), tagLength: 128 },
        key,
        value.data instanceof Uint8Array ? value.data : bytes(value.data)
      )
    );
  }
  function headerScope(header) {
    return JSON.stringify([header.revision, header.state, header.password, header.recovery]);
  }
  async function headerAuth(header, key, provider) {
    return encrypt(header, key, new Uint8Array(0), 'header', provider, headerScope(header));
  }
  async function verifyHeader(header, key, provider = globalThis.crypto) {
    validate(header);
    try {
      const raw = await decrypt(header, key, header.auth, 'header', provider, headerScope(header));
      if (raw.length) throw bad();
      return true;
    } catch {
      throw Error('لم تطابق سلامة إعدادات التشفير؛ لن نغيّر حالة البيانات.');
    }
  }
  async function complete(header, key, provider = globalThis.crypto) {
    await verifyHeader(header, key, provider);
    const next = { ...header, state: 'ready', revision: header.revision + 1 };
    next.auth = await headerAuth(next, key, provider);
    return validate(next);
  }
  async function create(accountId, password, provider = globalThis.crypto, { role = 'family', secret: given = null } = {}) {
    supported(provider);
    A.checkPassword(password);
    if (!id(accountId) || !['family', 'teacher'].includes(role)) throw bad();
    if (given !== null && !/^[a-f0-9]{64}$/.test(given)) throw bad();
    const raw = provider.getRandomValues(new Uint8Array(32)),
      secret = given ? unhex(given) : provider.getRandomValues(new Uint8Array(32)),
      header = {
        format: HEADER,
        version: 1,
        accountId,
        keyId: hex(provider.getRandomValues(new Uint8Array(16))),
        role,
        revision: 1,
        state: 'migrating'
      };
    try {
      const salt = hex(provider.getRandomValues(new Uint8Array(16))),
        passKey = await passwordKey(header, password, salt, provider);
      header.password = { salt, iterations: ITERATIONS, ...(await encrypt(header, passKey, raw, 'password', provider)) };
      header.recovery = await encrypt(header, await aes(secret, provider), raw, 'recovery', provider);
      const key = await aes(raw, provider);
      header.auth = await headerAuth(header, key, provider);
      return {
        header: validate(header),
        key,
        recoveryFile: { format: RECOVERY, version: 1, accountId, keyId: header.keyId, secret: hex(secret) }
      };
    } finally {
      raw.fill(0);
      secret.fill(0);
    }
  }
  /* onRaw (owner decision, 10 Nov 2026): after the password has opened and verified the key, the caller may keep it for this device (RQDevice.remember);
   it receives a copy that is wiped here afterwards. A failure to keep it never fails the sign-in. */
  async function unlockPassword(header, password, provider = globalThis.crypto, { onRaw = null } = {}) {
    validate(header);
    supported(provider);
    try {
      const raw = await decrypt(
        header,
        await passwordKey(header, password, header.password.salt, provider),
        header.password,
        'password',
        provider
      );
      try {
        if (raw.length !== 32) throw bad();
        const key = await aes(raw, provider);
        await verifyHeader(header, key, provider);
        if (onRaw) {
          const copy = raw.slice();
          try {
            await onRaw(copy);
          } catch {
          } finally {
            copy.fill(0);
          }
        }
        return key;
      } finally {
        raw.fill(0);
      }
    } catch {
      throw Error('لم تُفتح حماية البيانات بهذه الكلمة. استخدم ملف الاستعادة إذا نسيتها.');
    }
  }
  /* The key this device kept: accepted only if it is the key of this header (the header's own authentication is checked with it). The bytes are wiped. */
  async function unlockRaw(header, raw, provider = globalThis.crypto) {
    validate(header);
    supported(provider);
    try {
      if (!(raw instanceof Uint8Array) || raw.length !== 32) throw bad();
      const key = await aes(raw, provider);
      await verifyHeader(header, key, provider);
      return key;
    } catch {
      throw Error('مفتاح هذا الجهاز لا يفتح الحساب؛ ادخل بكلمة الحساب.');
    } finally {
      if (raw instanceof Uint8Array) raw.fill(0);
    }
  }
  async function recoveryMaterial(header, file, provider = globalThis.crypto) {
    validate(header);
    validateRecovery(file);
    supported(provider);
    if (file.accountId !== header.accountId || file.keyId !== header.keyId) throw Error('ملف الاستعادة يخص حسابًا أو مفتاحًا آخر.');
    const secret = unhex(file.secret);
    try {
      const raw = await decrypt(header, await aes(secret, provider), header.recovery, 'recovery', provider);
      try {
        if (raw.length !== 32) throw bad();
        const key = await aes(raw, provider);
        await verifyHeader(header, key, provider);
        return { key, raw };
      } catch (error) {
        raw.fill(0);
        throw error;
      }
    } catch {
      throw Error('لم يتحقق مفتاح الاستعادة؛ لم نغير كلمة الحساب.');
    } finally {
      secret.fill(0);
    }
  }
  async function unlockRecovery(header, file, provider = globalThis.crypto) {
    const opened = await recoveryMaterial(header, file, provider);
    opened.raw.fill(0);
    return opened.key;
  }
  async function rewrapRecovery(header, file, password, provider = globalThis.crypto) {
    const opened = await recoveryMaterial(header, file, provider);
    try {
      const salt = hex(provider.getRandomValues(new Uint8Array(16))),
        next = {
          ...header,
          revision: header.revision + 1,
          password: {
            salt,
            iterations: ITERATIONS,
            ...(await encrypt(header, await passwordKey(header, password, salt, provider), opened.raw, 'password', provider))
          }
        };
      next.auth = await headerAuth(next, opened.key, provider);
      return { header: validate(next), key: opened.key };
    } finally {
      opened.raw.fill(0);
    }
  }
  async function rewrapPassword(header, current, password, provider = globalThis.crypto) {
    validate(header);
    supported(provider);
    let raw;
    try {
      raw = await decrypt(
        header,
        await passwordKey(header, current, header.password.salt, provider),
        header.password,
        'password',
        provider
      );
      const key = await aes(raw, provider);
      await verifyHeader(header, key, provider);
      const salt = hex(provider.getRandomValues(new Uint8Array(16)));
      const next = {
        ...header,
        revision: header.revision + 1,
        password: {
          salt,
          iterations: ITERATIONS,
          ...(await encrypt(header, await passwordKey(header, password, salt, provider), raw, 'password', provider))
        }
      };
      next.auth = await headerAuth(next, key, provider);
      return validate(next);
    } finally {
      raw?.fill(0);
    }
  }
  // stage: rows are restore containers whose contents are rows already sealed for their final place (1.0 r2); the container itself is not sealed again.
  function isPrivate(store, key) {
    return store === 'events' || (store === 'data' && !PUBLIC.has(key) && !(typeof key === 'string' && key.startsWith('stage:')));
  }
  function isSealed(value) {
    return value?.format === ROW;
  }
  async function seal(header, key, store, recordKey, value, provider = globalThis.crypto) {
    validate(header);
    if (!isPrivate(store, recordKey) || typeof recordKey !== 'string') throw bad();
    const boxed = await encrypt(header, key, enc.encode(JSON.stringify(value)), 'row', provider, store, recordKey);
    return { format: ROW, version: 1, key: recordKey, ...boxed, ...(store === 'events' ? { id: recordKey } : {}) };
  }
  // 1.0 r2 (A13): the backup worker handles a row's JSON as bytes where it can (sealBytes/openBytes), so a 12 MiB recording is not also held as strings.
  async function sealBytes(header, key, store, recordKey, bytes, provider = globalThis.crypto) {
    validate(header);
    if (!isPrivate(store, recordKey) || typeof recordKey !== 'string' || !(bytes instanceof Uint8Array)) throw bad();
    const boxed = await encrypt(header, key, bytes, 'row', provider, store, recordKey);
    return { format: ROW, version: 1, key: recordKey, ...boxed, ...(store === 'events' ? { id: recordKey } : {}) };
  }
  function checkSealed(header, store, recordKey, value) {
    validate(header);
    if (!isSealed(value)) {
      if (header.state === 'ready' && isPrivate(store, recordKey)) throw Error('وُجد صف غير مشفر بعد اكتمال الحماية؛ أوقفنا فتحه.');
      return false;
    }
    if (
      !exact(value, store === 'events' ? ['format', 'version', 'key', 'iv', 'data', 'id'] : ['format', 'version', 'key', 'iv', 'data']) ||
      value.version !== 1 ||
      value.key !== recordKey ||
      (store === 'events' && value.id !== recordKey) ||
      !/^[a-f0-9]{24}$/.test(value.iv) ||
      !(value.data instanceof Uint8Array || typeof value.data === 'string')
    )
      throw bad();
    return true;
  }
  // The row's plaintext JSON as bytes; undefined for a missing row, and the value itself for a row stored in clear.
  async function openBytes(header, key, store, recordKey, value, provider = globalThis.crypto) {
    if (value === undefined) return value;
    if (!checkSealed(header, store, recordKey, value)) return value;
    try {
      return await decrypt(header, key, value, 'row', provider, store, recordKey);
    } catch {
      throw Error('لم تطابق سلامة صف مشفر؛ لم نتجاوز التحقق.');
    }
  }
  async function open(header, key, store, recordKey, value, provider = globalThis.crypto) {
    if (value === undefined) return value;
    if (!checkSealed(header, store, recordKey, value)) return value;
    try {
      return JSON.parse(dec.decode(await decrypt(header, key, value, 'row', provider, store, recordKey)));
    } catch {
      throw Error('لم تطابق سلامة صف مشفر؛ لم نتجاوز التحقق.');
    }
  }
  return {
    KEY,
    HEADER,
    ROW,
    RECOVERY,
    ITERATIONS,
    validate,
    validateRecovery,
    verifyHeader,
    complete,
    create,
    unlockPassword,
    unlockRaw,
    unlockRecovery,
    rewrapRecovery,
    rewrapPassword,
    isPrivate,
    isSealed,
    seal,
    sealBytes,
    open,
    openBytes
  };
});
