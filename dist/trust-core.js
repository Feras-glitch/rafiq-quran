/* Offline signatures attest a key, not a person's qualifications. No trust is imported. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? () => require('./crypto.js') : () => root.RQCrypto);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQTrust = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (cipher) {
  'use strict';
  const canonical = v =>
    v === null || typeof v !== 'object'
      ? JSON.stringify(v)
      : Array.isArray(v)
        ? '[' + v.map(canonical).join(',') + ']'
        : '{' +
          Object.keys(v)
            .sort()
            .map(k => JSON.stringify(k) + ':' + canonical(v[k]))
            .join(',') +
          '}';
  const encode = x => new TextEncoder().encode(canonical(JSON.parse(JSON.stringify(x))));
  const snapshot = events => events.map(e => e.id).join('|');
  const body = e => Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'proof'));
  const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
  function needCrypto() {
    if (!globalThis.crypto?.subtle) throw Error('توثيق المعلم يحتاج التطبيق المثبت أو متصفحًا يدعم التشفير على اتصال آمن.');
  }
  const hash = async x => {
    needCrypto();
    return hex(await crypto.subtle.digest('SHA-256', encode(x)));
  };
  // 1.0 r2 (A13 memory): the same canonical bytes, written piece by piece into one buffer, for a value that came from JSON.parse (where the
  // JSON round trip in encode() changes nothing). A 12 MiB recording is otherwise serialised three more times as strings. Output is byte-identical to encode().
  const canonicalInto = (v, sink) => {
    if (typeof v === 'string' && v.length > 65536 && /^[\x20\x21\x23-\x5b\x5d-\x7e]*$/.test(v)) {
      sink.push('"', v, '"');
      return;
    } /* a long plain-ASCII string (a recording) is written as it is, between quotes: JSON.stringify would copy it once more */
    if (v === null || typeof v !== 'object') {
      sink.push(JSON.stringify(v));
      return;
    }
    if (Array.isArray(v)) {
      sink.push('[');
      v.forEach((x, i) => {
        if (i) sink.push(',');
        canonicalInto(x, sink);
      });
      sink.push(']');
      return;
    }
    sink.push('{');
    Object.keys(v)
      .sort()
      .forEach((k, i) => {
        if (i) sink.push(',');
        sink.push(JSON.stringify(k) + ':');
        canonicalInto(v[k], sink);
      });
    sink.push('}');
  };
  function encodeParsed(x) {
    const pieces = [];
    canonicalInto(x, pieces);
    const te = new TextEncoder();
    let total = 0;
    const sizes = pieces.map(p => {
      let n = 0;
      for (let i = 0; i < p.length; i++) {
        const c = p.charCodeAt(i);
        n += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c < 0xdc00 ? 4 : c >= 0xdc00 && c < 0xe000 ? 0 : 3;
      }
      total += n;
      return n;
    });
    const out = new Uint8Array(total);
    let o = 0;
    pieces.forEach((p, i) => {
      o += te.encodeInto(p, out.subarray(o, o + sizes[i])).written;
    });
    if (o !== total) throw Error('canonical encoding size');
    return out;
  }
  const hashParsed = async x => {
    needCrypto();
    return hex(await crypto.subtle.digest('SHA-256', encodeParsed(x)));
  };
  /* Build 20 (review of build 19, N-R19-01): what a teacher signs about a recording.
     Form 2: the digest of the whole record with its sound replaced by the sound's own digest ('sha256:<hex>'). When an adult later removes the sound, the
     sound's digest stays in the record, so the signature still covers every field that remains: a record whose content was changed no longer matches.
     Form 1 (before build 20): the digest of the record with its sound in it. It can only be checked while the sound is there. */
  const AUDIO_DIGEST = /^sha256:[0-9a-f]{64}$/;
  const audioDigest = async audio => {
    needCrypto();
    if (typeof audio !== 'string') throw Error('صوت التسجيل غير متاح.');
    return 'sha256:' + hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(audio)));
  };
  const withoutMarker = submission => Object.fromEntries(Object.entries(submission).filter(([k]) => k !== 'pruned'));
  /* form 2 of a recording; null when it cannot be known (a record whose sound was removed before build 20 kept only the form-1 digest) */
  async function formTwo(submission) {
    const p = submission.pruned,
      audio =
        p === undefined ? await audioDigest(submission.payload.audio) : p.version === 2 && AUDIO_DIGEST.test(p.audio) ? p.audio : null;
    if (!audio) return null;
    const rest = withoutMarker(submission);
    return hash({ ...rest, payload: { ...rest.payload, audio } });
  }
  /* The digests a signature on this recording may carry, form 2 first: [form 2, form 1] while the sound is there, [form 2] once it was removed, [] for a
     record whose sound was removed before build 20 (nothing left to bind a signature to; such a signature waits and is not counted). `want`, when given,
     stops at form 2 if it already matches. `full` computes form 1 (the backup reader passes the parsed-value variant). */
  async function recordingDigests(submission, want, full = hash) {
    const two = await formTwo(submission);
    if (submission.pruned !== undefined) return two ? [two] : [];
    if (want !== undefined && two === want) return [two];
    return [two, await full(submission)];
  }
  function publicKey(jwk) {
    if (
      !jwk ||
      jwk.kty !== 'EC' ||
      jwk.crv !== 'P-256' ||
      typeof jwk.x !== 'string' ||
      !/^[-_A-Za-z0-9]{43}$/.test(jwk.x) ||
      typeof jwk.y !== 'string' ||
      !/^[-_A-Za-z0-9]{43}$/.test(jwk.y) ||
      Object.hasOwn(jwk, 'd')
    )
      throw Error('مفتاح المعلم العام غير صالح.');
    return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
  }
  async function fingerprint(jwk) {
    return hash(publicKey(jwk));
  }
  const fingerprintOk = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
  function validateProof(e) {
    const p = e.proof;
    if (p === undefined) return;
    if (
      e.type !== 'review' ||
      !p ||
      p.version !== 1 ||
      p.algorithm !== 'ECDSA-P256-SHA256' ||
      !fingerprintOk(p.fingerprint) ||
      !fingerprintOk(p.submissionDigest) ||
      typeof p.signature !== 'string' ||
      !/^[A-Za-z0-9+/]{86}==$/.test(p.signature)
    )
      throw Error('توقيع تقييم غير صالح.');
    publicKey(p.publicKey);
  }
  async function validateCard(card) {
    if (
      !card ||
      card.format !== 'rafiq-teacher-card' ||
      card.version !== 1 ||
      typeof card.name !== 'string' ||
      !card.name.trim() ||
      card.name.length > 60
    )
      throw Error('بطاقة معلم غير صالحة.');
    const key = publicKey(card.publicKey),
      fp = await fingerprint(key);
    if (card.fingerprint !== fp) throw Error('بصمة بطاقة المعلم لا تطابق مفتاحها.');
    await crypto.subtle.importKey('jwk', key, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return { format: 'rafiq-teacher-card', version: 1, name: card.name, publicKey: key, fingerprint: fp };
  }
  async function createIdentity(name, password) {
    needCrypto();
    if (typeof name !== 'string' || !name.trim() || name.length > 60) throw Error('اكتب اسمًا تعريفيًا من ١ إلى ٦٠ حرفًا.');
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = publicKey(await crypto.subtle.exportKey('jwk', pair.publicKey));
    const card = { format: 'rafiq-teacher-card', version: 1, name: name.trim(), publicKey: pub, fingerprint: await fingerprint(pub) };
    const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const vault = await cipher().encrypt({ format: 'rafiq-private-identity', version: 1, card, privateJwk }, password);
    return { format: 'rafiq-identity-backup', version: 1, card, vault };
  }
  async function unlockIdentity(identity, password) {
    needCrypto();
    if (identity?.format !== 'rafiq-identity-backup' || identity.version !== 1) throw Error('نسخة هوية غير صالحة.');
    const card = await validateCard(identity.card),
      inside = await cipher().decrypt(identity.vault, password);
    if (inside.format !== 'rafiq-private-identity' || inside.version !== 1 || canonical(inside.card) !== canonical(card))
      throw Error('محتوى الهوية المشفرة لا يطابق بطاقتها.');
    const key = await crypto.subtle.importKey('jwk', inside.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    // Verify a challenge before trusting a restored private/public pair.
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, challenge),
      pub = await crypto.subtle.importKey('jwk', card.publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, signature, challenge)))
      throw Error('مفتاح التوقيع لا يطابق البطاقة.');
    return { card, key };
  }
  async function signReview(event, submission, identity) {
    if (
      event.type !== 'review' ||
      !submission ||
      submission.type !== 'submission' ||
      event.studentId !== submission.studentId ||
      event.payload.submissionId !== submission.id
    )
      throw Error('التقييم لا يطابق تسجيل الطالب.');
    if (event.proof !== undefined) throw Error('لا يعاد توقيع السجل نفسه؛ أعد إصدار تقييم جديد.');
    if (submission.pruned !== undefined) throw Error('حُذف صوت هذا التسجيل؛ لا يُقيَّم.');
    const digest = await formTwo(submission) /* build 20: form 2, so the signature survives the removal of the sound */,
      message = { domain: 'rafiq-review-signature-v1', event: body(event), submissionDigest: digest };
    const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, identity.key, encode(message)));
    let raw = '';
    for (const n of signature) raw += String.fromCharCode(n);
    return {
      ...event,
      proof: {
        version: 1,
        algorithm: 'ECDSA-P256-SHA256',
        publicKey: identity.card.publicKey,
        fingerprint: identity.card.fingerprint,
        submissionDigest: digest,
        signature: btoa(raw)
      }
    };
  }
  // 1.0 (A13): a streamed backup verifies a signed judgement against the digest of its recording, computed once when the recording passed,
  // so recordings never have to be held in memory together. verifyReview keeps its behaviour by computing the digest itself.
  async function verifyReview(event, submission) {
    return verifyReviewDigest(
      event,
      submission ? { id: submission.id, type: submission.type, studentId: submission.studentId } : null,
      submission ? want => recordingDigests(submission, want) : null
    );
  }
  async function verifyReviewDigest(event, submission, digest) {
    if (!event.proof) return { status: 'unsigned' };
    try {
      validateProof(event);
      const p = event.proof,
        fp = await fingerprint(p.publicKey);
      if (fp !== p.fingerprint) return { status: 'invalid' };
      const pub = await crypto.subtle.importKey('jwk', publicKey(p.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      const bytes = Uint8Array.from(atob(p.signature), c => c.charCodeAt(0));
      const valid = await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        pub,
        bytes,
        encode({ domain: 'rafiq-review-signature-v1', event: body(event), submissionDigest: p.submissionDigest })
      );
      if (!valid) return { status: 'invalid' };
      if (!submission) return { status: 'waiting-context', fingerprint: fp };
      if (submission.type !== 'submission' || submission.studentId !== event.studentId || submission.id !== event.payload.submissionId)
        return { status: 'context-mismatch', fingerprint: fp };
      /* build 20: the recording answers with the digests it can still give, form 2 first (recordingDigests); a single value is read as one candidate */
      const got = await (typeof digest === 'function' ? digest(p.submissionDigest) : digest),
        list = Array.isArray(got) ? got : got == null ? [] : [got];
      if (!list.length) return { status: 'waiting-context', fingerprint: fp };
      const at = list.indexOf(p.submissionDigest);
      if (at < 0) return { status: 'context-mismatch', fingerprint: fp };
      return { status: 'valid', fingerprint: fp, form: Array.isArray(got) && at === 0 ? 2 : 1 };
    } catch {
      return { status: 'invalid' };
    }
  }
  async function inspect(events) {
    const index = new Map(events.map(e => [e.id, e])),
      checks = Object.create(null);
    for (const e of events) if (e.type === 'review') checks[e.id] = await verifyReview(e, index.get(e.payload.submissionId));
    return checks;
  }
  function inspector() {
    const cache = new WeakMap();
    function immutable(value, seen = new WeakSet()) {
      if (!value || typeof value !== 'object') return true;
      if (!Object.isFrozen(value)) return false;
      if (seen.has(value)) return true;
      seen.add(value);
      return Object.values(value).every(v => immutable(v, seen));
    }
    return async (events, resolve = async event => event) => {
      const index = new Map(events.map(e => [e.id, e])),
        checks = Object.create(null);
      for (const e of events)
        if (e.type === 'review') {
          const submission = index.get(e.payload.submissionId),
            saved = cache.get(e);
          if (saved && saved.submission === submission) {
            checks[e.id] = saved.check;
            continue;
          }
          const check = Object.freeze(
            e.proof ? await verifyReview(await resolve(e), submission ? await resolve(submission) : undefined) : { status: 'unsigned' }
          );
          checks[e.id] = check;
          if (immutable(e) && immutable(submission)) cache.set(e, { submission, check });
        }
      return checks;
    };
  }
  async function verifyImport(existing, incoming) {
    const all = new Map(existing.map(e => [e.id, e]));
    for (const e of incoming) all.set(e.id, e);
    const checks = await inspect([...all.values()]);
    for (const [id, check] of Object.entries(checks))
      if (['invalid', 'context-mismatch'].includes(check.status) && all.get(id).proof)
        throw Error('توقيع تقييم أو تسجيله المرتبط لا يطابق المصدر؛ أوقفنا الاستيراد.');
    return checks;
  }
  // familyOwn: ids of the father-teacher judgements this family account issued itself (or adopted on restore), kept in its encrypted local registry.
  // Only those count (owner decision 0.39; 0.41 review: the account id alone was forgeable by anyone who saw one file). A verified teacher review of the same recording wins.
  function authority(config, checks, events, studentIds = [], familyOwn = null) {
    const strictStudents = [...new Set([...(config.strictStudents || []), ...studentIds, ...events.map(e => e.studentId)])],
      verifiedReviewIds = [];
    const legacyReviewIds = [];
    for (const e of events.filter(e => e.type === 'review')) {
      const c = checks[e.id];
      if (c?.status === 'valid' && (config.teachers || []).some(t => t.studentId === e.studentId && t.card.fingerprint === c.fingerprint)) {
        verifiedReviewIds.push(e.id);
        if (c.form === 1)
          legacyReviewIds.push(e.id); /* build 20: signed in form 1; removing its recording's sound would leave it unprovable */
      }
    }
    const teacherJudged = new Set(events.filter(e => verifiedReviewIds.includes(e.id)).map(e => e.payload.submissionId)),
      own = familyOwn instanceof Set ? familyOwn : new Set(Array.isArray(familyOwn) ? familyOwn : []),
      familyReviewIds = own.size
        ? events
            .filter(
              e =>
                e.type === 'review' && !e.proof && e.payload?.by === 'family' && own.has(e.id) && !teacherJudged.has(e.payload.submissionId)
            )
            .map(e => e.id)
        : [];
    return {
      strictStudents,
      verifiedReviewIds,
      legacyReviewIds,
      familyReviewIds,
      rejectedReviewIds: Object.entries(checks)
        .filter(([id, c]) => ['invalid', 'context-mismatch', 'waiting-context'].includes(c.status))
        .map(([id]) => id)
    };
  }
  return {
    canonical,
    snapshot,
    publicKey,
    fingerprint,
    validateProof,
    validateCard,
    createIdentity,
    unlockIdentity,
    signReview,
    verifyReview,
    verifyReviewDigest,
    submissionDigest: hash,
    submissionDigestParsed: hashParsed,
    audioDigest,
    recordingDigests,
    encode,
    encodeParsed,
    inspect,
    inspector,
    verifyImport,
    authority
  };
});
