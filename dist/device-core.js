/* Owner decision (10 Nov 2026): after the first sign-in with the account password, this device may open the account for the children without a password.
   The account data stays encrypted. Its key is kept for this device only, wrapped by a key that never leaves the device: a non-extractable WebCrypto key
   stored beside the slot, and on Android also a key of the system keystore (the wrapped bytes cannot be opened from a copy of the app's files alone).
   This is a convenience lock, not secrecy from whoever holds the unlocked phone: the adults' space keeps its own lock, and the account password is still
   asked for the things only its owner may do. Forgetting the device removes the slot; the password and the recovery code open the account as before. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQDevice = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const FORMAT = 'rafiq-device-slot',
    idOk = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
  const b64 = bytes => {
      let s = '';
      for (const b of bytes) s += String.fromCharCode(b);
      return btoa(s);
    },
    unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  function validate(slot) {
    if (
      !slot ||
      slot.format !== FORMAT ||
      slot.version !== 1 ||
      !idOk(slot.accountId) ||
      !idOk(slot.keyId) ||
      !slot.key ||
      typeof slot.iv !== 'string' ||
      typeof slot.data !== 'string' ||
      slot.data.length > 4096 ||
      typeof slot.native !== 'boolean' ||
      Object.keys(slot).some(k => !['format', 'version', 'accountId', 'keyId', 'key', 'iv', 'data', 'native', 'at'].includes(k))
    )
      throw Error('تعذر قراءة مفتاح هذا الجهاز.');
    return slot;
  }
  /* storage: {get(accountId), put(slot), delete(accountId), list()} — the browser glue keeps it in its own IndexedDB database; native: {wrap(text), unwrap(text)} or null. */
  function service(storage, provider = globalThis.crypto, native = null) {
    async function remember(accountId, keyId, raw) {
      if (!idOk(accountId) || !idOk(keyId) || !(raw instanceof Uint8Array) || raw.length !== 32) throw Error('مفتاح الحساب غير صالح.');
      const key = await provider.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
        iv = provider.getRandomValues(new Uint8Array(12)),
        aad = new TextEncoder().encode(FORMAT + ':' + accountId + ':' + keyId);
      let data = b64(new Uint8Array(await provider.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, raw))),
        wrapped = false;
      if (native) {
        const out = await native.wrap(data);
        if (typeof out !== 'string' || !out) throw Error('تعذر حفظ مفتاح الجهاز في مخزن النظام.');
        data = out;
        wrapped = true;
      }
      const slot = validate({
        format: FORMAT,
        version: 1,
        accountId,
        keyId,
        key,
        iv: b64(iv),
        data,
        native: wrapped,
        at: new Date().toISOString()
      });
      await storage.put(slot);
      return true;
    }
    /* The raw account key for this device, or null when the device does not hold it (never remembered, forgotten, another key, or the system keystore lost it). */
    async function recall(accountId, keyId) {
      let slot;
      try {
        slot = await storage.get(accountId);
        if (!slot) return null;
        validate(slot);
      } catch {
        return null;
      }
      if (slot.accountId !== accountId || slot.keyId !== keyId) return null;
      try {
        let data = slot.data;
        if (slot.native) {
          if (!native) return null;
          data = await native.unwrap(data);
          if (typeof data !== 'string' || !data) return null;
        }
        const aad = new TextEncoder().encode(FORMAT + ':' + accountId + ':' + keyId),
          raw = new Uint8Array(
            await provider.subtle.decrypt({ name: 'AES-GCM', iv: unb64(slot.iv), additionalData: aad }, slot.key, unb64(data))
          );
        return raw.length === 32 ? raw : null;
      } catch {
        return null;
      }
    }
    async function forget(accountId) {
      await storage.delete(accountId);
    }
    async function has(accountId) {
      try {
        const slot = await storage.get(accountId);
        return !!slot && validate(slot).accountId === accountId;
      } catch {
        return false;
      }
    }
    return { remember, recall, forget, has };
  }
  /* The browser's own database for the slots (a CryptoKey is stored as it is; its bytes cannot be read back by any page script). */
  function idbStorage(indexedDB, name = 'rafiq-device-v1') {
    const open = () =>
      new Promise((ok, no) => {
        const r = indexedDB.open(name, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('slots', { keyPath: 'accountId' });
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
        r.onblocked = () => no(Error('قاعدة مفتاح الجهاز مشغولة.'));
      });
    const run = async (mode, fn) => {
      const database = await open();
      try {
        return await new Promise((ok, no) => {
          const tx = database.transaction('slots', mode),
            req = fn(tx.objectStore('slots'));
          let value;
          req.onsuccess = () => {
            value = req.result;
          };
          tx.oncomplete = () => ok(value);
          tx.onerror = () => no(tx.error);
          tx.onabort = () => no(tx.error || Error('لم يُحفظ مفتاح الجهاز.'));
        });
      } finally {
        database.close();
      }
    };
    return {
      get: id => run('readonly', s => s.get(id)),
      put: slot => run('readwrite', s => s.put(slot)),
      delete: id => run('readwrite', s => s.delete(id))
    };
  }
  /* Android: the app's bridge to the system keystore (present from build 5 on); absent in a browser and on the desktop. */
  function nativeWrapper(bridge) {
    if (!bridge || typeof bridge.deviceWrap !== 'function' || typeof bridge.deviceUnwrap !== 'function') return null;
    return { wrap: async text => bridge.deviceWrap(text), unwrap: async text => bridge.deviceUnwrap(text) };
  }
  return { FORMAT, validate, service, idbStorage, nativeWrapper };
});
