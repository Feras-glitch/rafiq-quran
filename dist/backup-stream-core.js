/* 1.0 (A13): the learning backup, written and read as a stream.
   A file is one plain header line, then one AES-GCM sealed line per record: meta, events, drafts, word timings, home voices, Awsi word timings (A11), end.
   Each line is authenticated with the backup id and its sequence number, and the end record carries the count, so a reordered,
   repeated, truncated or tampered file is refused. Records are produced and consumed one at a time; nothing collects the whole backup. */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(
    node ? require('./core.js') : root.RQ,
    node ? require('./backup-core.js') : root.RQBackup,
    node ? require('./manual-timing-core.js') : root.RQManualTiming
  );
  if (node) module.exports = api;
  else root.RQBackupStream = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RQ, B, M) {
  'use strict';
  const RT = () =>
    typeof module === 'object' && module.exports ? require('./reciter-timing-core.js') : globalThis.RQReciterTiming; /* A11 */
  const FORMAT = 'rafiq-backup',
    VERSION = 1,
    EXTENSION = '.rqbackup',
    ITERATIONS = 210000,
    MAX_LINE = 48 * 1024 * 1024,
    /* fresh review (build 18): 20,000 records were reached within a year by a busy household of three and the backup then refused for good.
       The ceiling is 100,000 records (several years at that pace); the adults are warned from WARN_EVENTS (80%), and above the ceiling the refusal says so.
       The unused MAX_RECORDS constant is gone: side records are bounded by their own keys (one draft per child, timings by the meta list, voices by slot). */
    MAX_EVENTS = 100000,
    WARN_EVENTS = 80000;
  const arNum = n => Number(n).toLocaleString('ar-EG');
  const AUDIO_FIELDS = ['audio', 'referenceAudio', 'teacherAudio'],
    /* Build 29: the «مطابقة المصحف» marks (pages 562–604), carried in the meta record when there are any. */
    verifyOk = pages =>
      !!pages &&
      typeof pages === 'object' &&
      !Array.isArray(pages) &&
      Object.entries(pages).every(
        ([k, m]) =>
          /^\d{3}$/.test(k) &&
          +k >= 562 &&
          +k <= 604 &&
          m &&
          typeof m === 'object' &&
          typeof m.ok === 'boolean' &&
          typeof m.by === 'string' &&
          m.by.length <= 80 &&
          (m.note === undefined || (typeof m.note === 'string' && m.note.length <= 300)) &&
          typeof m.at === 'string' &&
          m.at.length <= 40
      ),
    RANK = { meta: 0, event: 1, draft: 2, timing: 3, voice: 4, awsi: 5, end: 6 };
  const enc = new TextEncoder(),
    idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(s);
  const fail = message => {
    const e = Error(message);
    e.name = 'BackupFormatError';
    return e;
  };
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
  function unb64(s) {
    if (typeof s !== 'string' || !s.length || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw fail('ملف النسخة تالف.');
    if (typeof Uint8Array.fromBase64 === 'function') {
      try {
        return Uint8Array.fromBase64(s);
      } catch {
        throw fail('ملف النسخة تالف.');
      }
    }
    const bin = atob(s),
      out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const aad = (setId, n) => enc.encode('rafiq-backup-v1|' + setId + '|' + n);
  async function deriveKey(password, salt, provider = globalThis.crypto) {
    if (typeof password !== 'string' || password.length < 12) throw Error('اختر عبارة مرور من ١٢ حرفًا على الأقل.');
    const raw = await provider.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return provider.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
      raw,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }
  function header({ setId, createdAt, app, salt }) {
    if (
      !idOk(setId) ||
      !Number.isFinite(Date.parse(createdAt)) ||
      typeof app !== 'string' ||
      !(salt instanceof Uint8Array) ||
      salt.length !== 16
    )
      throw Error('ترويسة النسخة غير صالحة.');
    return JSON.stringify({
      format: FORMAT,
      version: VERSION,
      app,
      setId,
      createdAt,
      kdf: 'PBKDF2-SHA256',
      iterations: ITERATIONS,
      salt: b64(salt)
    });
  }
  function parseHeader(line) {
    let h;
    try {
      h = JSON.parse(line);
    } catch {
      throw fail('هذا الملف ليس نسخة احتياطية من رفيق القرآن.');
    }
    if (h?.format !== FORMAT) throw fail('هذا الملف ليس نسخة احتياطية من رفيق القرآن.');
    if (h.version !== VERSION) throw fail('صيغة هذه النسخة أحدث من هذا التطبيق؛ حدّث التطبيق ثم أعد المحاولة.');
    if (
      Object.keys(h).some(k => !['format', 'version', 'app', 'setId', 'createdAt', 'kdf', 'iterations', 'salt'].includes(k)) ||
      !idOk(h.setId) ||
      typeof h.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(h.createdAt)) ||
      typeof h.app !== 'string' ||
      h.app.length > 20 ||
      h.kdf !== 'PBKDF2-SHA256' ||
      h.iterations !== ITERATIONS
    )
      throw fail('ترويسة النسخة غير صالحة.');
    const salt = unb64(h.salt);
    if (salt.length !== 16) throw fail('ترويسة النسخة غير صالحة.');
    return { ...h, salt };
  }
  // The same line as seal(), built straight into bytes: prefix, the base64 of the ciphertext written by table into the output, suffix. A 12 MiB recording
  // then costs one ciphertext and one output buffer, not three more copies as strings (1.0 r2).
  function b64Into(bytes, out, o) {
    const n = bytes.length;
    let i = 0;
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
    return o;
  }
  async function sealLine(key, setId, n, record, provider = globalThis.crypto) {
    const iv = provider.getRandomValues(new Uint8Array(12)),
      data = new Uint8Array(
        await provider.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(setId, n) }, key, enc.encode(JSON.stringify(record)))
      );
    const head = enc.encode(JSON.stringify({ n, iv: b64(iv) }).slice(0, -1) + ',"c":"'),
      tail = enc.encode('"}\n'),
      out = new Uint8Array(head.length + Math.ceil(data.length / 3) * 4 + tail.length);
    out.set(head, 0);
    const o = b64Into(data, out, head.length);
    out.set(tail, o);
    return out;
  }
  // --- Byte paths (1.0 r2, A13 memory): the same format, handled as bytes where a row is large. A 12 MiB recording is otherwise copied several
  // times as strings (the line, its base64 field, the decoded JSON, the re-serialised JSON); these keep one plaintext buffer and one ciphertext buffer.
  const B64D = new Int16Array(256).fill(-1);
  for (let i = 0; i < 64; i++) B64D['ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.charCodeAt(i)] = i;
  function unb64Bytes(src, start, end) {
    const n = end - start;
    if (n <= 0 || n % 4) throw fail('ملف النسخة تالف.');
    let pad = 0;
    if (src[end - 1] === 61) {
      pad++;
      if (src[end - 2] === 61) pad++;
    }
    const out = new Uint8Array((n / 4) * 3 - pad);
    let o = 0,
      i = start;
    const stop = end - (pad ? 4 : 0);
    for (; i < stop; i += 4) {
      const a = B64D[src[i]],
        b = B64D[src[i + 1]],
        c = B64D[src[i + 2]],
        d = B64D[src[i + 3]];
      if ((a | b | c | d) < 0) throw fail('ملف النسخة تالف.');
      out[o++] = (a << 2) | (b >> 4);
      out[o++] = ((b & 15) << 4) | (c >> 2);
      out[o++] = ((c & 3) << 6) | d;
    }
    if (pad) {
      const a = B64D[src[i]],
        b = B64D[src[i + 1]],
        c = pad === 1 ? B64D[src[i + 2]] : 0;
      if ((a | b | c) < 0) throw fail('ملف النسخة تالف.');
      out[o++] = (a << 2) | (b >> 4);
      if (pad === 1) out[o++] = ((b & 15) << 4) | (c >> 2);
    }
    return out;
  }
  const CLOSE = 125,
    QUOTE = 34,
    recordPrefix = t => enc.encode('{"t":"' + t + '","v":'),
    NEWLINE = 10;
  // Lines of a byte stream as bytes (one copy per line), bounded like lines().
  async function* lineBytes(readable, { signal, maxLine = MAX_LINE, onBytes = () => {} } = {}) {
    const reader = readable.getReader();
    let parts = [],
      size = 0;
    const take = () => {
      let line;
      if (parts.length === 1) line = parts[0];
      else {
        line = new Uint8Array(size);
        let o = 0;
        for (const p of parts) {
          line.set(p, o);
          o += p.length;
        }
      }
      parts = [];
      size = 0;
      return line;
    };
    try {
      for (;;) {
        if (signal?.aborted) throw Object.assign(Error('أُلغيت العملية؛ لم يتغير شيء.'), { name: 'AbortError' });
        const { done, value } = await reader.read();
        if (done) break;
        onBytes(value.byteLength);
        let start = 0,
          at;
        while ((at = value.indexOf(NEWLINE, start)) >= 0) {
          if (at > start || parts.length) {
            parts.push(value.subarray(start, at));
            size += at - start;
            const line = take();
            if (line.length) yield line;
          }
          start = at + 1;
        }
        if (start < value.length) {
          parts.push(start ? value.slice(start) : value);
          size += value.length - start;
        }
        if (size > maxLine) throw fail('ملف النسخة تالف (سطر أطول من المسموح).');
      }
      if (size) {
        const line = take();
        if (line.length) yield line;
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {}
    }
  }
  // Opens one line given as bytes. Returns {record, body}: body is the bytes of record.v exactly as serialised when the line has the standard layout
  // (ours always does), so a recording can be re-sealed for storage without serialising it again; otherwise body is null and the text path is used.
  const MARK = enc.encode(',"c":"');
  function findBytes(hay, needle, limit = hay.length) {
    const n = needle.length;
    outer: for (let i = 0; i + n <= Math.min(hay.length, limit); i++) {
      for (let j = 0; j < n; j++) if (hay[i + j] !== needle[j]) continue outer;
      return i;
    }
    return -1;
  }
  async function openBytes(key, setId, n, line, provider = globalThis.crypto) {
    const at = findBytes(line, MARK, 80);
    if (at < 0 || line.length < at + MARK.length + 2 || line[line.length - 1] !== CLOSE || line[line.length - 2] !== QUOTE)
      return { record: await open(key, setId, n, new TextDecoder('utf-8', { fatal: true }).decode(line), provider), body: null };
    let box;
    try {
      box = JSON.parse(new TextDecoder().decode(line.subarray(0, at)) + '}');
    } catch {
      throw fail('ملف النسخة تالف عند السجل ' + n + '.');
    }
    if (!box || Object.keys(box).length !== 2 || box.n !== n || typeof box.iv !== 'string')
      throw fail('ملف النسخة تالف أو أُعيد ترتيبه عند السجل ' + n + '.');
    const iv = unb64(box.iv),
      data = unb64Bytes(line, at + MARK.length, line.length - 2);
    if (iv.length !== 12 || data.length < 16) throw fail('ملف النسخة تالف عند السجل ' + n + '.');
    let plain;
    try {
      plain = new Uint8Array(await provider.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad(setId, n) }, key, data));
    } catch {
      throw fail(n === 1 ? 'عبارة المرور غير صحيحة، أو الملف تالف.' : 'ملف النسخة تالف عند السجل ' + n + '.');
    }
    return parsePlain(plain, n);
  }
  // Record lines straight from the byte stream, with the base64 field decoded as it arrives: a 12 MiB recording costs its ciphertext (16 MiB) and
  // nothing else before decryption, instead of the 21 MiB line plus its 21 MiB text copy. Yields {text} for the header line, {head,cipher} for a
  // standard record line, and {line} (the whole line, for openBytes' text path) when a line does not have the standard layout.
  async function* recordStream(readable, { signal, maxLine = MAX_LINE, onBytes = () => {} } = {}) {
    const reader = readable.getReader();
    let first = true,
      head = [],
      headSize = 0,
      mode = 'head',
      pieces = [],
      pending = new Uint8Array(0),
      decoded = 0,
      lineSize = 0;
    const cancelled = () => Object.assign(Error('أُلغيت العملية؛ لم يتغير شيء.'), { name: 'AbortError' }),
      tooLong = () => fail('ملف النسخة تالف (سطر أطول من المسموح).');
    const concat = (list, size) => {
      if (list.length === 1) return list[0];
      const out = new Uint8Array(size);
      let o = 0;
      for (const p of list) {
        out.set(p, o);
        o += p.length;
      }
      return out;
    };
    const joinPending = seg => {
      if (!pending.length) return seg;
      const out = new Uint8Array(pending.length + seg.length);
      out.set(pending, 0);
      out.set(seg, pending.length);
      return out;
    };
    function feed(seg, last) {
      // bytes of the c field (and, at the end of the line, its closing "}); all complete quartets but the last 6 bytes are decoded now
      let buf = joinPending(seg);
      if (last) {
        if (buf.length < 2 || buf[buf.length - 1] !== CLOSE || buf[buf.length - 2] !== QUOTE) throw fail('ملف النسخة تالف.');
        buf = buf.subarray(0, buf.length - 2);
        if (buf.length) {
          pieces.push(unb64Bytes(buf, 0, buf.length));
          decoded += pieces.at(-1).length;
        }
        pending = new Uint8Array(0);
        return;
      }
      const keep = 6,
        usable = Math.max(0, Math.floor((buf.length - keep) / 4) * 4);
      if (usable) {
        if (buf[usable - 1] === 61) throw fail('ملف النسخة تالف.');
        const out = unb64Bytes(buf, 0, usable);
        pieces.push(out);
        decoded += out.length;
      }
      pending = buf.slice(usable);
    }
    function reset() {
      head = [];
      headSize = 0;
      mode = 'head';
      pieces = [];
      pending = new Uint8Array(0);
      decoded = 0;
      lineSize = 0;
    }
    function* endLine() {
      if (mode === 'head') {
        if (!headSize) return;
        const line = concat(head, headSize);
        if (first) {
          first = false;
          reset();
          let text;
          try {
            text = new TextDecoder('utf-8', { fatal: true }).decode(line);
          } catch {
            throw fail('ملف النسخة تالف (ترميز غير صالح).');
          }
          yield { text };
          return;
        }
        reset();
        yield { line };
        return;
      }
      if (mode === 'raw') {
        const line = concat(head, headSize);
        reset();
        yield { line };
        return;
      }
      feed(new Uint8Array(0), true);
      const item = { head: concat(head, headSize), cipher: concat(pieces, decoded) };
      reset();
      yield item;
    }
    function take(seg) {
      lineSize += seg.length;
      if (lineSize > maxLine) throw tooLong();
      if (mode === 'head') {
        head.push(seg);
        headSize += seg.length;
        if (first) return;
        const joined = head.length > 1 ? concat(head, headSize) : seg;
        const at = findBytes(joined, MARK, 80);
        if (at >= 0) {
          const split = at + MARK.length;
          head = [joined.subarray(0, split)];
          headSize = split;
          mode = 'c';
          if (joined.length > split) feed(joined.subarray(split), false);
        } else if (joined.length > 80) {
          head = [joined];
          mode = 'raw';
        } else {
          head = [joined];
        }
        return;
      }
      if (mode === 'raw') {
        head.push(seg);
        headSize += seg.length;
        return;
      }
      feed(seg, false);
    }
    try {
      for (;;) {
        if (signal?.aborted) throw cancelled();
        const { done, value } = await reader.read();
        if (done) break;
        onBytes(value.byteLength);
        let start = 0,
          at;
        while ((at = value.indexOf(NEWLINE, start)) >= 0) {
          if (at > start) take(value.subarray(start, at));
          yield* endLine();
          start = at + 1;
        }
        if (start < value.length) take(value.slice(start));
      }
      yield* endLine();
    } finally {
      try {
        reader.releaseLock();
      } catch {}
    }
  }
  // Opens an item from recordStream.
  async function openItem(key, setId, n, item, provider = globalThis.crypto) {
    if (item.line) return openBytes(key, setId, n, item.line, provider);
    let box;
    try {
      box = JSON.parse(new TextDecoder().decode(item.head.subarray(0, item.head.length - MARK.length)) + '}');
    } catch {
      throw fail('ملف النسخة تالف عند السجل ' + n + '.');
    }
    if (!box || Object.keys(box).length !== 2 || box.n !== n || typeof box.iv !== 'string')
      throw fail('ملف النسخة تالف أو أُعيد ترتيبه عند السجل ' + n + '.');
    const iv = unb64(box.iv),
      data = item.cipher;
    if (iv.length !== 12 || data.length < 16) throw fail('ملف النسخة تالف عند السجل ' + n + '.');
    let plain;
    try {
      plain = new Uint8Array(await provider.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad(setId, n) }, key, data));
    } catch {
      throw fail(n === 1 ? 'عبارة المرور غير صحيحة، أو الملف تالف.' : 'ملف النسخة تالف عند السجل ' + n + '.');
    }
    return parsePlain(plain, n);
  }
  // Where the JSON value that starts at `start` ends (index after it), by structure alone: strings with escapes, nesting, and bare literals. -1 if malformed.
  function valueEnd(b, start) {
    const n = b.length;
    let i = start;
    if (i >= n) return -1;
    const c = b[i];
    if (c === QUOTE) {
      for (i++; i < n; i++) {
        if (b[i] === 92) i++;
        else if (b[i] === QUOTE) return i + 1;
      }
      return -1;
    }
    if (c === 123 || c === 91) {
      let depth = 0,
        str = false;
      for (; i < n; i++) {
        const x = b[i];
        if (str) {
          if (x === 92) i++;
          else if (x === QUOTE) str = false;
          continue;
        }
        if (x === QUOTE) str = true;
        else if (x === 123 || x === 91) depth++;
        else if (x === 125 || x === 93) {
          depth--;
          if (depth === 0) return i + 1;
        }
      }
      return -1;
    }
    for (; i < n && b[i] !== 44 && b[i] !== 125 && b[i] !== 93 && b[i] !== 32 && b[i] !== 10 && b[i] !== 13 && b[i] !== 9; i++);
    return i > start ? i : -1;
  }
  // N100-R3-01: the body is used as the stored bytes only when it is exactly one JSON value that ends right before the wrapper's closing brace, so
  // it is the same value JSON.parse read as record.v. Anything else (a repeated key, an extra key, whitespace) takes the object path.
  function parsePlain(plain, n) {
    let record;
    try {
      record = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
    } catch {
      throw fail('ملف النسخة تالف عند السجل ' + n + '.');
    }
    if (!record || typeof record !== 'object' || !(record.t in RANK) || Object.keys(record).some(k => !['t', 'v'].includes(k)))
      throw fail('سجل غير معروف في النسخة.');
    const p = recordPrefix(record.t);
    let std = plain.length > p.length + 1 && plain[plain.length - 1] === CLOSE;
    for (let i = 0; std && i < p.length; i++) std = plain[i] === p[i];
    if (std) std = valueEnd(plain, p.length) === plain.length - 1;
    return { record, body: std ? plain.subarray(p.length, plain.length - 1) : null };
  }
  // Seals a record whose v is already serialised bytes: the line is built around them without a string copy, and is yielded in pieces of at most
  // PIECE bytes (the base64 of the ciphertext, slice by slice), so a 12 MiB recording never exists as one 16 MiB line buffer on top of its ciphertext.
  const PIECE = 768 * 1024;
  async function* sealLinePieces(key, setId, n, t, body, provider = globalThis.crypto) {
    const p = recordPrefix(t),
      plain = new Uint8Array(p.length + body.length + 1);
    plain.set(p, 0);
    plain.set(body, p.length);
    plain[plain.length - 1] = CLOSE;
    const iv = provider.getRandomValues(new Uint8Array(12)),
      data = new Uint8Array(await provider.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(setId, n) }, key, plain));
    yield enc.encode(JSON.stringify({ n, iv: b64(iv) }).slice(0, -1) + ',"c":"');
    for (let at = 0; at < data.length; at += PIECE) {
      const slice = data.subarray(at, Math.min(data.length, at + PIECE)),
        out = new Uint8Array(Math.ceil(slice.length / 3) * 4);
      b64Into(slice, out, 0);
      yield out;
    }
    yield enc.encode('"}\n');
  }
  async function sealLineBytes(key, setId, n, t, body, provider = globalThis.crypto) {
    const parts = [];
    let total = 0;
    for await (const x of sealLinePieces(key, setId, n, t, body, provider)) {
      parts.push(x);
      total += x.length;
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const x of parts) {
      out.set(x, o);
      o += x.length;
    }
    return out;
  }
  async function seal(key, setId, n, record, provider = globalThis.crypto) {
    const iv = provider.getRandomValues(new Uint8Array(12)),
      data = new Uint8Array(
        await provider.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(setId, n) }, key, enc.encode(JSON.stringify(record)))
      );
    return JSON.stringify({ n, iv: b64(iv), c: b64(data) });
  }
  async function open(key, setId, n, line, provider = globalThis.crypto) {
    let box;
    try {
      box = JSON.parse(line);
    } catch {
      throw fail('ملف النسخة تالف عند السجل ' + n + '.');
    }
    if (!box || Object.keys(box).length !== 3 || box.n !== n || typeof box.iv !== 'string' || typeof box.c !== 'string')
      throw fail('ملف النسخة تالف أو أُعيد ترتيبه عند السجل ' + n + '.');
    const iv = unb64(box.iv),
      data = unb64(box.c);
    if (iv.length !== 12 || data.length < 16) throw fail('ملف النسخة تالف عند السجل ' + n + '.');
    let plain;
    try {
      plain = await provider.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad(setId, n) }, key, data);
    } catch {
      throw fail(n === 1 ? 'عبارة المرور غير صحيحة، أو الملف تالف.' : 'ملف النسخة تالف عند السجل ' + n + '.');
    }
    let record;
    try {
      record = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
    } catch {
      throw fail('ملف النسخة تالف عند السجل ' + n + '.');
    }
    if (!record || typeof record !== 'object' || !(record.t in RANK) || Object.keys(record).some(k => !['t', 'v'].includes(k)))
      throw fail('سجل غير معروف في النسخة.');
    return record;
  }
  // Lines from a byte stream, bounded: a line longer than MAX_LINE (a broken or hostile file) is refused before it can exhaust memory.
  async function* lines(readable, { signal, maxLine = MAX_LINE, onBytes = () => {} } = {}) {
    const reader = readable.getReader(),
      decoder = new TextDecoder('utf-8', { fatal: true });
    let parts = [],
      size = 0;
    // The partial line is kept as a list of pieces and only the new text is searched, so a long record costs linear time (a growing string would be re-flattened on every chunk).
    const take = tail => {
      parts.push(tail);
      const line = parts.join('');
      parts = [];
      size = 0;
      return line;
    };
    try {
      for (;;) {
        if (signal?.aborted) throw Object.assign(Error('أُلغيت العملية؛ لم يتغير شيء.'), { name: 'AbortError' });
        const { done, value } = await reader.read();
        if (done) break;
        onBytes(value.byteLength);
        let text;
        try {
          text = decoder.decode(value, { stream: true });
        } catch {
          throw fail('ملف النسخة تالف (ترميز غير صالح).');
        }
        let start = 0,
          at;
        while ((at = text.indexOf('\n', start)) >= 0) {
          const line = take(text.slice(start, at));
          start = at + 1;
          if (line.length) yield line;
        }
        if (start < text.length) {
          parts.push(start ? text.slice(start) : text);
          size += text.length - start;
        }
        if (size > maxLine) throw fail('ملف النسخة تالف (سطر أطول من المسموح).');
      }
      let rest;
      try {
        rest = decoder.decode();
      } catch {
        throw fail('ملف النسخة تالف (ترميز غير صالح).');
      }
      const line = take(rest);
      if (line.length) yield line;
    } finally {
      try {
        reader.releaseLock();
      } catch {}
    }
  }
  const head = event => {
    const payload = { ...event.payload };
    for (const f of AUDIO_FIELDS)
      if (typeof payload[f] === 'string') payload[f] = { format: 'rafiq-local-audio', field: f, chars: payload[f].length };
    return { ...event, payload };
  };
  function audioBytes(dataUrl) {
    const i = dataUrl.indexOf(',');
    return unb64(dataUrl.slice(i + 1));
  }
  const timingEventOf = key => {
    const parts = key.split(':');
    return parts.length === 4 && parts[0] === 'manual-timing' ? parts[3] : null;
  };

  /* Producer: yields the bytes of the file, one line at a time. io reads one stored row at a time.
   A row that cannot travel is left out and reported (skipped), never allowed to make the whole file unrestorable: a damaged recording,
   a draft whose child is not on this device, a word timing whose recording was left out. */
  async function* produce({
    password,
    setId,
    createdAt,
    app,
    state,
    sideKeys,
    verify = null,
    io,
    provider = globalThis.crypto,
    signal,
    onProgress = () => {}
  }) {
    const check = () => {
      if (signal?.aborted) throw Object.assign(Error('أُلغي تجهيز النسخة؛ لم يُحفظ شيء.'), { name: 'AbortError' });
    };
    const salt = provider.getRandomValues(new Uint8Array(16)),
      key = await deriveKey(password, salt, provider);
    check();
    const ids = [...state.events.filter(e => e.type !== 'review'), ...state.events.filter(e => e.type === 'review')].map(e => e.id);
    if (ids.length > MAX_EVENTS)
      throw Error(
        `سجلات هذا الحساب ${arNum(ids.length)}، وحد النسخة الاحتياطية الواحدة ${arNum(MAX_EVENTS)} سجل؛ لم يُكتب شيء، وآخر نسخة سليمة عندك تبقى صالحة.`
      );
    const drafts = sideKeys.filter(k => k.startsWith('draft:')).sort(),
      timings = sideKeys.filter(k => k.startsWith('manual-timing:')).sort(),
      voices = sideKeys.filter(k => k.startsWith('voice:')).sort(),
      awsis = sideKeys
        .filter(k => k.startsWith('reciter-word-timing:awsi-surah:') || k.startsWith('awsi-child:'))
        .sort(); /* A11: Awsi word timing and children's segmentations */
    const total = 1 + ids.length + drafts.length + timings.length + voices.length + awsis.length;
    let n = 0,
      done = 0;
    const counts = { event: 0, draft: 0, timing: 0, voice: 0, awsi: 0 },
      skipped = [];
    const line = async record => {
      n++;
      const bytes = await sealLine(key, setId, n, record, provider);
      check();
      return bytes;
    };
    yield enc.encode(header({ setId, createdAt, app, salt }) + '\n');
    yield await line({
      t: 'meta',
      v: {
        packageId: setId,
        createdAt,
        students: state.students,
        imports: state.imports || [],
        timingEvents: [...new Set(timings.map(timingEventOf).filter(Boolean))],
        ...(verifyOk(verify) && Object.keys(verify).length ? { verify } : {}) /* build 29: «مطابقة المصحف» marks travel with the backup */
      }
    });
    onProgress({ done: ++done, total, phase: 'records' });
    const exported = new Set(),
      owners = new Set(state.students.map(p => p.id));
    for (const id of ids) {
      check();
      let e,
        body = null;
      if (io.readEventBytes) {
        const raw = await io.readEventBytes(id);
        if (raw instanceof Uint8Array) {
          /* the vault bound this row to its key (AAD), so its id is checked by a byte search rather than by decoding 12 MiB to a string */ if (
            raw[0] === 123 &&
            raw[raw.length - 1] === CLOSE &&
            findBytes(raw, enc.encode('"id":' + JSON.stringify(id))) >= 0
          ) {
            e = { id };
            body = raw;
          } else e = null;
        } else e = raw;
      } else e = await io.readEvent(id);
      if (!e || e.format === 'rafiq-undecodable' || e.id !== id) {
        skipped.push(id);
        onProgress({ done: ++done, total, phase: 'records' });
        continue;
      }
      if (body) {
        n++;
        for await (const piece of sealLinePieces(key, setId, n, 'event', body, provider)) {
          check();
          yield piece;
        }
      } else yield await line({ t: 'event', v: e });
      exported.add(id);
      counts.event++;
      onProgress({ done: ++done, total, phase: 'records' });
    }
    for (const [t, keys] of [
      ['draft', drafts],
      ['timing', timings],
      ['voice', voices],
      ['awsi', awsis]
    ])
      for (const k of keys) {
        check();
        const v = await io.readSide(k);
        if (
          v === undefined ||
          v?.format === 'rafiq-undecodable' ||
          (t === 'draft' && !owners.has(k.slice(6))) ||
          (t === 'timing' && !exported.has(timingEventOf(k))) ||
          (t === 'awsi' && k.startsWith('awsi-child:') && !owners.has(k.split(':')[1]))
        ) {
          skipped.push(k);
          onProgress({ done: ++done, total, phase: 'records' });
          continue;
        }
        yield await line(t === 'awsi' ? { t, v: { key: k, value: v } } : { t, v });
        counts[t]++;
        onProgress({ done: ++done, total, phase: 'records' });
      }
    check();
    if (io.unchanged) await io.unchanged();
    yield await line({ t: 'end', v: { records: n, counts } });
    onProgress({ done: total, total, phase: 'end', skipped });
  }

  /* Import session: consumes opened records in order and decides, row by row, what to stage against what is already on this device.
   It keeps only a slim index (type, child, linked recording, digest of each recording) and light heads (no audio) of the child's recordings
   and of rows that word timings point to. A signed judgement is verified when it passes, on the full row it was signed as (N100-01: its light head, with
   the teacher's audio replaced, can never verify); recordings precede judgements in the file, so the recording's digest is known by then.
   Links, and this device's signed judgements whose recording arrives now, are checked once the whole file was read, before any preview. */
  function session({ state, io, mushaf, reciter = null, validateStudy = () => {}, trust, setId, signal }) {
    // Records here all came from JSON (the file, or a stored row), so the piecewise canonical digest gives the same bytes with far fewer string copies.
    const fullDigest = trust.submissionDigestParsed || trust.submissionDigest,
      /* build 20: the digests a signature on a recording may carry (trust-core recordingDigests): [form 2, form 1] with its sound, [form 2] once it was
         removed, [] for a record whose sound was removed before build 20 (a signature on it then waits and is not counted; it does not stop the restore) */
      digestRow = v => trust.recordingDigests(v, undefined, fullDigest);
    /* what is known of a recording's sound: its own digest (form 2), and/or the digest of the whole recording with it (form 1) */
    async function soundOf(e) {
      if (e.pruned === undefined) return { audio: await trust.audioDigest(e.payload.audio), whole: () => fullDigest(e) };
      return e.pruned.version === 2 ? { audio: e.pruned.audio } : { whole: async () => e.pruned.digest };
    }
    /* build 19: the same recording, once with its sound and once without (or removed twice, at different times): equal apart from the sound and the
       marker, with the same sound. The row on this device stays as it is: a removal is not undone by an older backup, nor imposed by a newer one.
       Build 20: the sound is compared by what both sides still know of it. A record removed before build 20 against one removed after has nothing in
       common to compare: it is still the same record in every other field, and since the row on this device stays and nothing is taken from the file
       for it, it is counted as already present. */
    async function sameRecording(a, b) {
      if (a.type !== 'submission' || b.type !== 'submission' || (a.pruned === undefined && b.pruned === undefined)) return false;
      const bare = e => {
        const { pruned, ...rest } = e;
        return { ...rest, payload: { ...e.payload, audio: '' } };
      };
      if (!RQ.equal(bare(a), bare(b))) return false;
      const x = await soundOf(a),
        y = await soundOf(b);
      if (x.audio && y.audio) return x.audio === y.audio;
      if (x.whole && y.whole) return (await x.whole()) === (await y.whole());
      return true;
    }
    const existing = new Map(state.events.map(e => [e.id, e])),
      slim = new Map(),
      heads = new Map(),
      prints = new Map(),
      digests = new Map(),
      moves = [],
      reviews = [],
      seen = new Set(),
      perStudent = new Map();
    let meta = null,
      merge = null,
      last = -1,
      n = 0,
      ended = false,
      need = new Set(),
      judged = false;
    const counts = { event: 0, draft: 0, timing: 0, voice: 0, awsi: 0 },
      result = {
        fresh: 0,
        duplicate: 0,
        drafts: 0,
        timings: 0,
        voices: 0,
        voiceKept: 0,
        damagedKept: 0,
        awsi: 0,
        awsiKept: 0,
        witnessed: 0,
        pruned: 0
      };
    const check = () => {
      if (signal?.aborted) throw Object.assign(Error('أُلغيت الاستعادة؛ لم يتغير شيء.'), { name: 'AbortError' });
    };
    // Each new row is staged as a container of rows sealed for their final place (io.seal: the vault, in the backup worker; identity without one).
    const seal = io.seal || (async (store, key, value) => value),
      sealBytes = io.sealBytes || null;
    // body: the recording's JSON bytes as read from the line; sealed as they are, so the 12 MiB recording is not serialised again (worker path).
    async function stage(kind, key, value, studentId, body = null) {
      const s = 'stage:' + setId + ':' + moves.length,
        rows =
          kind === 'event'
            ? [
                {
                  store: 'events',
                  key,
                  value: body && sealBytes ? await sealBytes('events', key, body) : await seal('events', key, value)
                },
                {
                  store: 'data',
                  key: 'event-view:' + key,
                  value: await seal('data', 'event-view:' + key, { format: 'rafiq-event-view', version: 1, event: head(value) })
                }
              ]
            : [{ store: 'data', key, value: await seal('data', key, value) }];
      await io.stage(s, { format: 'rafiq-staged', version: 1, kind, key, rows });
      moves.push(kind === 'event' ? { stage: s, kind, key, studentId } : { stage: s, kind, key });
    }
    const usable = v => v !== undefined && v !== null && v.format !== 'rafiq-undecodable';
    function fieldsPrint(e) {
      const out = {};
      for (const f of AUDIO_FIELDS)
        if (typeof e.payload?.[f] === 'string' && e.payload[f].startsWith('data:audio/')) out[f] = M.fingerprint(audioBytes(e.payload[f]));
      return out;
    }
    async function printOf(id) {
      if (prints.has(id)) return prints.get(id);
      const full = await io.readEvent(id);
      if (!usable(full)) throw Error('استورد التسجيل المرتبط لهذا الطالب أولًا.');
      return fieldsPrint(full);
    }
    const placeholder = e => {
      const payload = { ...e.payload };
      for (const f of AUDIO_FIELDS) if (payload[f] !== undefined) payload[f] = 'data:audio/wav;base64,AAAA';
      return { ...e, payload };
    };
    // N100-02: a teacher's model is timed against the child's recording it answers, which may be new in this file and not itself timed,
    // so the light head (no audio, a few hundred bytes) of every recording in the file is kept, bounded by MAX_EVENTS.
    async function pick(id) {
      return heads.get(id) || existing.get(id) || null;
    }
    const digestOf = async id => {
      if (digests.has(id)) return digests.get(id);
      const full = await io.readEvent(id);
      return usable(full)
        ? digestRow(full)
        : ['-']; /* build 20: a damaged recording on this device still answers «does not match», as before */
    };
    async function verify(e) {
      const sub = link(e.payload.submissionId),
        r = await trust.verifyReviewDigest(
          e,
          sub ? { id: e.payload.submissionId, type: sub.type, studentId: sub.studentId } : null,
          sub ? () => digestOf(e.payload.submissionId) : null
        );
      if (['invalid', 'context-mismatch'].includes(r.status))
        throw Error('توقيع تقييم أو تسجيله المرتبط لا يطابق المصدر؛ أوقفنا الاستعادة.');
    }
    const link = id =>
      slim.get(id) || (existing.has(id) ? { type: existing.get(id).type, studentId: existing.get(id).studentId } : undefined);
    async function take(record, body = null) {
      check();
      n++;
      if (ended) throw fail('سجلات بعد نهاية النسخة.');
      const rank = RANK[record.t];
      if (rank < last || (n === 1) !== (record.t === 'meta')) throw fail('ترتيب سجلات النسخة غير صالح.');
      last = rank;
      const v = record.v;
      if (record.t === 'meta') {
        if (
          !v ||
          Object.keys(v).some(k => !['packageId', 'createdAt', 'students', 'imports', 'timingEvents', 'verify'].includes(k)) ||
          ('verify' in v && !verifyOk(v.verify)) ||
          !idOk(v.packageId) ||
          !Array.isArray(v.timingEvents) ||
          v.timingEvents.length > MAX_EVENTS ||
          !v.timingEvents.every(idOk)
        )
          throw fail('بيانات النسخة غير صالحة.');
        merge = RQ.previewMerge(state, {
          format: RQ.APP,
          version: 2,
          packageId: v.packageId,
          createdAt: v.createdAt,
          kind: 'backup',
          students: v.students,
          events: []
        });
        meta = v;
        need = new Set(v.timingEvents);
        return;
      }
      if (record.t === 'event') {
        if (++counts.event > MAX_EVENTS) throw fail(`سجلات النسخة أكثر من حد النسخة الواحدة (${arNum(MAX_EVENTS)} سجل).`);
        RQ.validateEvent(v);
        if (seen.has(v.id) || !meta.students.some(s => s.id === v.studentId)) throw fail('سجل مكرر أو غير مرتبط بطلاب النسخة.');
        seen.add(v.id);
        validateStudy(v.payload);
        if (v.type === 'review' && v.payload?.submissionId === v.id) throw fail('تقييم مرتبط بنفسه.');
        if (v.type === 'review') judged = true;
        else if (judged) throw fail('ترتيب سجلات النسخة غير صالح.');
        slim.set(v.id, { type: v.type, studentId: v.studentId });
        perStudent.set(v.studentId, (perStudent.get(v.studentId) || 0) + 1);
        if (v.type === 'submission') digests.set(v.id, await digestRow(v));
        if (need.has(v.id) || v.type === 'submission') heads.set(v.id, head(v));
        if (need.has(v.id)) prints.set(v.id, fieldsPrint(v));
        if (v.type === 'review') {
          reviews.push({ id: v.id, studentId: v.studentId, submissionId: v.payload.submissionId, by: v.payload.by });
          if (v.proof) await verify(v);
        }
        if (existing.has(v.id)) {
          // a row already here: compared as bytes when both sides are bytes (the same serialisation on both sides), else as objects
          if (body && io.readEventBytes) {
            const localBytes = await io.readEventBytes(v.id);
            if (localBytes instanceof Uint8Array) {
              if (localBytes.length === body.length && localBytes.every((b, i) => b === body[i])) {
                result.duplicate++;
                return;
              }
            } else if (!usable(localBytes)) {
              result.damagedKept++;
              return;
            }
          }
          const local = await io.readEvent(v.id);
          if (!usable(local)) {
            result.damagedKept++;
            return;
          }
          if (!RQ.equal(local, v) && !(await sameRecording(local, v))) throw Error('تعارض في سجل محفوظ؛ أوقفنا الاستعادة لحماية البيانات.');
          result.duplicate++;
          return;
        }
        await stage('event', v.id, v, v.studentId, body);
        result.fresh++;
        if (v.pruned !== undefined) result.pruned++; /* build 19: the preview says how many arrive without their sound */
        /* review of build 14 (N-A62-R14-01): the preview says how many new recordings claim a direct recital */
        if (v.type === 'submission' && v.payload?.witnessed === true) result.witnessed++;
        return;
      }
      if (record.t === 'draft') {
        counts.draft++;
        const d = B.draft(v, merge.next.students, validateStudy),
          key = 'draft:' + d.context.studentId;
        if (seen.has(key)) throw fail('مسودة مكررة في النسخة.');
        seen.add(key);
        const old = await io.readSide(key);
        if (old !== undefined) {
          if (usable(old) && !RQ.equal(B.draft(old, merge.next.students, validateStudy), d))
            throw Error('توجد مسودة مختلفة لهذا الطالب على الجهاز؛ احتفظ بها قبل استعادة النسخة.');
          return;
        }
        await stage('side', key, d);
        result.drafts++;
        return;
      }
      if (record.t === 'timing') {
        counts.timing++;
        const t = v?.target;
        if (!t || !need.has(t.eventId)) throw fail('توقيت كلمات غير مرتبط بسجل في النسخة.');
        const ev = await pick(t.eventId);
        if (!ev) throw Error('استورد التسجيل المرتبط لهذا الطالب أولًا.');
        /* build 19: a word timing timed a sound; for a recording whose sound was removed (in the file or on this device) it is left out */
        if (ev.pruned !== undefined || existing.get(t.eventId)?.pruned !== undefined) return;
        const list = [placeholder(ev)];
        if (ev.type === 'review') {
          const sub =
            (await pick(ev.payload.submissionId)) ||
            (await (async () => {
              const full = await io.readEvent(ev.payload.submissionId);
              return usable(full) ? full : null;
            })());
          if (sub) list.push(placeholder(sub));
        }
        const d = M.describe(list, t.studentId, t.kind, t.eventId, mushaf, RQ.surahs),
          field = t.kind === 'submission' ? 'audio' : t.kind === 'assignment' ? 'referenceAudio' : 'teacherAudio',
          fp = (await printOf(t.eventId))[field];
        if (!fp || !fp.audioBytes || fp.audioBytes > RQ.AUDIO_LIMIT) throw Error('صوت التوقيت غير صالح.');
        d.target = { ...d.target, ...fp };
        const clean = M.validate(v, d),
          key = M.storageKey(clean.target);
        if (seen.has(key)) throw fail('توقيت مكرر في النسخة.');
        seen.add(key);
        const old = await io.readSide(key);
        if (old !== undefined) {
          if (usable(old) && !RQ.equal(M.validate(old, d), clean))
            throw Error('يوجد توقيت كلمات مختلف على الجهاز؛ لم تُستبدل النسخة المحلية.');
          return;
        }
        await stage('side', key, { ...clean, revision: 1 });
        result.timings++;
        return;
      }
      if (record.t === 'voice') {
        counts.voice++;
        const clean = B.voice(v),
          key = 'voice:' + clean.slot;
        if (seen.has(key)) throw fail('صوت مكرر في النسخة.');
        seen.add(key);
        if ((await io.readSide(key)) !== undefined) {
          result.voiceKept++;
          return;
        }
        await stage('side', key, clean);
        result.voices++;
        return;
      }
      /* A11: an Awsi word timing (shared) or a child's own segmentation, checked against its key, the mushaf and the Awsi audio manifest. A row already on this
     device stays as it is when it differs (the device's own work is never overwritten by a file); a child's row needs its child in the merged profiles. */
      if (record.t === 'awsi') {
        counts.awsi++;
        if (!v || typeof v.key !== 'string' || Object.keys(v).some(k => !['key', 'value'].includes(k)))
          throw fail('توقيت العوسي في النسخة غير صالح.');
        if (!reciter) throw Error('يلزم تحميل توقيت آيات العوسي للتحقق من توقيت الكلمات.');
        const T = RT();
        const clean = T.checkRow(v.key, v.value, mushaf, reciter),
          p = T.parseKey(v.key);
        if (seen.has(v.key)) throw fail('توقيت عوسي مكرر في النسخة.');
        seen.add(v.key);
        if (p.kind === 'child' && !merge.next.students.some(s => s.id === p.studentId)) throw fail('تقسيم مرتبط بطالب ليس في النسخة.');
        if (clean.origin === 'child-approved' && !merge.next.students.some(s => s.id === clean.by)) {
          /* the approving child is not here: the timing is kept, and no name is shown for it */
        }
        const old = await io.readSide(v.key);
        if (old !== undefined) {
          if (usable(old) && RQ.equal(old, clean)) {
            result.duplicate++;
            return;
          }
          result.awsiKept++;
          return;
        }
        await stage('side', v.key, clean);
        result.awsi++;
        return;
      }
      if (record.t === 'end') {
        if (
          !v ||
          v.records !== n - 1 ||
          ['event', 'draft', 'timing', 'voice', 'awsi'].some(
            k => (k === 'awsi' && v.counts && !('awsi' in v.counts) ? 0 : v.counts?.[k]) !== counts[k]
          ) /* a file without Awsi rows may omit their count */
        )
          throw fail('النسخة ناقصة أو تالفة؛ عدد السجلات لا يطابق نهايتها.');
        ended = true;
      }
    }
    async function finish() {
      check();
      if (!ended) throw fail('النسخة ناقصة: انتهى الملف قبل نهايتها.');
      for (const r of reviews) {
        const sub = link(r.submissionId);
        if (sub && (sub.type !== 'submission' || sub.studentId !== r.studentId)) throw Error('تقييم مرتبط بطالب آخر أو بسجل غير صوتي.');
      }
      for (const e of state.events) {
        if (e.type !== 'review') continue;
        const sub = slim.get(e.payload.submissionId);
        if (sub && (sub.type !== 'submission' || sub.studentId !== e.studentId)) throw Error('سجل صوتي يتعارض مع تقييم محفوظ.');
      }
      // Signed judgements: those in the file against their recording (from the file or this device), and this device's judgements whose recording arrives now.
      // This device's signed judgements whose recording arrives now: verified on the full stored row, not the light view row.
      for (const e of state.events)
        if (e.type === 'review' && e.proof && slim.has(e.payload.submissionId) && !existing.has(e.payload.submissionId)) {
          check();
          const full = await io.readEvent(e.id);
          if (usable(full)) await verify(full);
        }
      const best = [...perStudent].sort((x, y) => y[1] - x[1])[0]?.[0] || null;
      return {
        setId,
        packageId: meta.packageId,
        students: meta.students,
        profiles: merge.profiles,
        profileChanges: merge.profileChanges,
        duplicate: merge.duplicate,
        counts: result,
        moves,
        best,
        familyReviewIds: reviews.filter(r => r.by === 'family').map(r => r.id),
        verify: meta.verify || null
      };
    }
    return {
      take,
      finish,
      get records() {
        return n;
      },
      get staged() {
        return moves.length;
      }
    };
  }
  /* Reads a whole backup file: header, key, then every record through one session. stageId names this attempt's staged rows (unique per attempt, so two
   windows restoring the same file never share rows); the caller removes them on any failure with RQStorage.cleanupStaged. */
  async function read({
    readable,
    password,
    state,
    io,
    mushaf,
    reciter = null,
    validateStudy,
    trust,
    stageId,
    signal,
    provider = globalThis.crypto,
    onProgress = () => {}
  }) {
    let bytes = 0;
    const it = recordStream(readable, {
      signal,
      onBytes: b => {
        bytes += b;
      }
    });
    const first = await it.next();
    if (first.done || !first.value.text) throw fail('الملف فارغ أو ليس نسخة احتياطية.');
    const h = parseHeader(first.value.text),
      key = await deriveKey(password, h.salt, provider),
      s = session({ state, io, mushaf, reciter, validateStudy, trust, setId: stageId, signal });
    let n = 0;
    for await (const item of it) {
      n++;
      const { record, body } = await openItem(key, h.setId, n, item, provider);
      await s.take(record, body);
      onProgress({ bytes, records: n });
    }
    return { header: { setId: h.setId, createdAt: h.createdAt, app: h.app }, summary: await s.finish() };
  }
  /* Commit plan for RQStorage.commitStaged: re-applies the profile choices against the metadata read inside the commit transaction. */
  function plan(summary, { profileUpdates = [], role, activeStudentId, fresh = false } = {}) {
    return base => {
      const merged = RQ.previewMerge(
        { ...base, events: [] },
        {
          format: RQ.APP,
          version: 2,
          packageId: summary.packageId,
          createdAt: new Date().toISOString(),
          kind: 'backup',
          students: summary.students,
          events: []
        },
        { profileUpdates }
      );
      const next = { students: merged.next.students, imports: merged.next.imports };
      if (role) next.role = role;
      let active = activeStudentId;
      if (fresh && summary.best && next.students.some(s => s.id === summary.best)) active = summary.best;
      if (active && next.students.some(s => s.id === active)) next.activeStudentId = active;
      return next;
    };
  }
  return {
    FORMAT,
    VERSION,
    EXTENSION,
    ITERATIONS,
    MAX_LINE,
    MAX_EVENTS,
    WARN_EVENTS,
    deriveKey,
    header,
    parseHeader,
    seal,
    open,
    lines,
    produce,
    session,
    read,
    plan,
    head,
    b64,
    unb64,
    sealLine,
    lineBytes,
    openBytes,
    recordStream,
    openItem,
    sealLineBytes,
    sealLinePieces,
    unb64Bytes,
    valueEnd
  };
});
