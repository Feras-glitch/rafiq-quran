/* Local adult-interface gate. This is not account authentication or file encryption. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQAccess = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const ITERATIONS = 600000,
    SESSION_MS = 5 * 60 * 1000,
    DOMAIN = 'rafiq-adult-access-v1:';
  function validate(record) {
    if (record === null || record === undefined) return null;
    if (
      record.version !== 1 ||
      !Number.isSafeInteger(record.revision) ||
      record.revision < 1 ||
      record.scheme !== 'PBKDF2-SHA256' ||
      record.iterations !== ITERATIONS ||
      !/^[a-f0-9]{32}$/.test(record.salt) ||
      !/^[a-f0-9]{64}$/.test(record.verifier) ||
      !Number.isInteger(record.attempts) ||
      record.attempts < 0 ||
      record.attempts > 100 ||
      !Number.isSafeInteger(record.blockedUntil) ||
      record.blockedUntil < 0 ||
      Object.keys(record).some(
        k => !['version', 'revision', 'scheme', 'iterations', 'salt', 'verifier', 'attempts', 'blockedUntil'].includes(k)
      )
    )
      throw Error('تعذر قراءة قفل مساحة الكبار؛ لن نتجاوزه تلقائيًا.');
    return record;
  }
  function checkPassword(password) {
    if (typeof password !== 'string' || Array.from(password).length < 12 || Array.from(password).length > 128 || !password.trim())
      throw Error('اختر عبارة حماية من ١٢ إلى ١٢٨ حرفًا، وتجنب عبارة سهلة التخمين.');
  }
  function supported(provider = globalThis.crypto) {
    return !!provider?.subtle && typeof provider.getRandomValues === 'function';
  }
  const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  async function derive(password, salt, provider) {
    if (!supported(provider)) throw Error('قفل مساحة الكبار يحتاج اتصال HTTPS أو تطبيق أندرويد المثبت.');
    const material = await provider.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']),
      prefix = new TextEncoder().encode(DOMAIN),
      raw = Uint8Array.from(salt.match(/../g), b => parseInt(b, 16)),
      bytes = new Uint8Array(prefix.length + raw.length);
    bytes.set(prefix);
    bytes.set(raw, prefix.length);
    return hex(
      new Uint8Array(
        await provider.subtle.deriveBits({ name: 'PBKDF2', salt: bytes, iterations: ITERATIONS, hash: 'SHA-256' }, material, 256)
      )
    );
  }
  async function create(password, provider = globalThis.crypto) {
    checkPassword(password);
    if (!supported(provider)) throw Error('قفل مساحة الكبار يحتاج اتصال HTTPS أو تطبيق أندرويد المثبت.');
    const salt = hex(provider.getRandomValues(new Uint8Array(16)));
    return {
      version: 1,
      revision: 1,
      scheme: 'PBKDF2-SHA256',
      iterations: ITERATIONS,
      salt,
      verifier: await derive(password, salt, provider),
      attempts: 0,
      blockedUntil: 0
    };
  }
  async function verify(record, password, provider = globalThis.crypto) {
    validate(record);
    if (!record) throw Error('لم يُضبط قفل مساحة الكبار.');
    if (typeof password !== 'string' || Array.from(password).length > 128) return false;
    const actual = await derive(password, record.salt, provider);
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ record.verifier.charCodeAt(i);
    return diff === 0;
  }
  /* Owner decision (10 Nov 2026): the adults' space opens with a short number (4 to 6 digits) the adults choose, instead of the long account password each
   time. It is a lock against the children, not secrecy: the same record shape and the same growing delay after wrong tries. The account password still opens
   the space, and it alone sets or removes the number. Arabic-Indic digits are read as digits. */
  const PIN_KEY = 'adult-pin-v1';
  function normalizePin(pin) {
    return typeof pin === 'string'
      ? pin
          .trim()
          .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
          .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      : '';
  }
  function checkPin(pin) {
    const p = normalizePin(pin);
    if (!/^[0-9]{4,6}$/.test(p)) throw Error('اختر رقمًا من ٤ إلى ٦ أرقام.');
    if (/^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p))
      throw Error('اختر رقمًا لا يخمّنه الأطفال: لا أرقامًا متكررة ولا متتالية.');
    return p;
  }
  async function createPin(pin, provider = globalThis.crypto) {
    const p = checkPin(pin);
    if (!supported(provider)) throw Error('قفل مساحة الكبار يحتاج اتصال HTTPS أو تطبيق أندرويد المثبت.');
    const salt = hex(provider.getRandomValues(new Uint8Array(16)));
    return {
      version: 1,
      revision: 1,
      scheme: 'PBKDF2-SHA256',
      iterations: ITERATIONS,
      salt,
      verifier: await derive('pin:' + p, salt, provider),
      attempts: 0,
      blockedUntil: 0
    };
  }
  async function verifyPin(record, pin, provider = globalThis.crypto) {
    validate(record);
    if (!record) return false;
    const p = normalizePin(pin);
    if (!/^[0-9]{4,6}$/.test(p)) return false;
    return verify(record, 'pin:' + p, provider);
  }
  function wait(record, now = Date.now()) {
    validate(record);
    return record ? Math.max(0, record.blockedUntil - now) : 0;
  }
  function failed(record, now = Date.now()) {
    validate(record);
    const attempts = Math.min(100, record.attempts + 1),
      delay = attempts < 5 ? 0 : Math.min(300000, 30000 * 2 ** Math.min(4, attempts - 5));
    return { ...record, revision: record.revision + 1, attempts, blockedUntil: now + delay };
  }
  function cleared(record) {
    validate(record);
    return { ...record, revision: record.revision + 1, attempts: 0, blockedUntil: 0 };
  }
  function session() {
    let epoch = 0,
      revision = null,
      until = 0;
    return {
      lock() {
        epoch++;
        revision = null;
        until = 0;
      },
      stamp() {
        return epoch;
      },
      grant(record, stamp, now = Date.now()) {
        validate(record);
        if (stamp !== epoch) throw Error('توقفت محاولة الفتح عند مغادرة المساحة؛ أعد المحاولة.');
        revision = record.revision;
        until = now + SESSION_MS;
      },
      /* build 28 (cold review of build 27): five minutes without a touch, not five minutes in all — an adult judging recordings is not sent back to
         the child's screen in the middle of his work */
      touch(now = Date.now()) {
        if (revision !== null && now < until) until = now + SESSION_MS;
        return revision !== null && now < until;
      },
      allowed(record, now = Date.now()) {
        return !record || (record.revision === revision && now < until);
      },
      ticket(record, now = Date.now()) {
        if (!this.allowed(record, now)) throw Error('افتح مساحة الكبار بكلمة الحماية أولًا.');
        return epoch;
      },
      assert(record, ticket, now = Date.now()) {
        if (ticket !== epoch || !this.allowed(record, now)) throw Error('أُقفلت مساحة الكبار؛ أعد فتحها قبل إكمال العملية.');
      }
    };
  }
  return {
    ITERATIONS,
    SESSION_MS,
    PIN_KEY,
    validate,
    checkPassword,
    checkPin,
    normalizePin,
    supported,
    create,
    createPin,
    verify,
    verifyPin,
    wait,
    failed,
    cleared,
    session
  };
});
