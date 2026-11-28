(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQCrypto = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const ITERATIONS = 210000,
    AAD = new TextEncoder().encode('rafiq-quran-package-v1');
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  }
  function unb64(s) {
    if (typeof s !== 'string' || !s.length || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw Error('ملف مشفر غير صالح.');
    {
      const bin = atob(s),
        out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
  }
  async function key(pass, salt, mode) {
    const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
      raw,
      { name: 'AES-GCM', length: 256 },
      false,
      [mode]
    );
  }
  async function encrypt(pack, password) {
    if (password.length < 12) throw Error('اختر عبارة مرور من ١٢ حرفًا على الأقل.');
    const salt = crypto.getRandomValues(new Uint8Array(16)),
      iv = crypto.getRandomValues(new Uint8Array(12)),
      k = await key(password, salt, 'encrypt');
    const data = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: AAD },
      k,
      new TextEncoder().encode(JSON.stringify(pack))
    );
    return {
      format: 'rafiq-encrypted',
      version: 1,
      kdf: 'PBKDF2-SHA256',
      iterations: ITERATIONS,
      salt: b64(salt),
      iv: b64(iv),
      ciphertext: b64(new Uint8Array(data))
    };
  }
  async function decrypt(env, password) {
    if (
      typeof env?.salt !== 'string' ||
      env.salt.length !== 24 ||
      typeof env.iv !== 'string' ||
      env.iv.length !== 16 ||
      env?.format !== 'rafiq-encrypted' ||
      env.version !== 1 ||
      env.kdf !== 'PBKDF2-SHA256' ||
      env.iterations !== ITERATIONS ||
      typeof env.ciphertext !== 'string' ||
      env.ciphertext.length > 96 * 1024 * 1024
    )
      throw Error('صيغة التشفير غير مدعومة.');
    const salt = unb64(env.salt),
      iv = unb64(env.iv),
      data = unb64(env.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || data.length < 16) throw Error('ملف مشفر ناقص.');
    try {
      const k = await key(password, salt, 'decrypt');
      return JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: AAD }, k, data))
      );
    } catch {
      throw Error('تعذر فتح الحزمة: عبارة المرور غير صحيحة أو الملف تالف.');
    }
  }
  return { encrypt, decrypt };
});
