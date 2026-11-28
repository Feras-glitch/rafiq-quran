/* Chunked Android export: a prepared file is not a confirmed saved file. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQNativeExport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MAX_BYTES = 96 * 1024 * 1024,
    CHUNK_BYTES = 128 * 1024;
  function supported(bridge) {
    try {
      return !!bridge && Number(bridge.packageExportVersion()) >= 2;
    } catch {
      return false;
    }
  }
  const B64C = new Uint8Array(64).map((_, i) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.charCodeAt(i)),
    ASCII = new TextDecoder();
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
  // 1.0 (A13): version 3 also takes a streamed .rqbackup whose size is unknown when it starts.
  function streams(bridge) {
    try {
      return !!bridge && Number(bridge.packageExportVersion()) >= 3;
    } catch {
      return false;
    }
  }
  async function encodeChunk(bytes, provider = globalThis.crypto) {
    const digest = new Uint8Array(await provider.subtle.digest('SHA-256', bytes));
    let hex = '';
    for (const b of digest) hex += b.toString(16).padStart(2, '0');
    return { base64: b64(bytes), sha256: hex };
  }
  function create(bridge, { readChunk, onProgress = () => {}, now = Date.now } = {}) {
    let active = null,
      sequence = 0;
    function report(task, phase, bytes = task.sent, message = '') {
      try {
        onProgress({ id: task.id, name: task.name, total: task.size, bytes, phase, message });
      } catch {}
    }
    function ack(raw, task, bytes) {
      const reply = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!reply?.ok || reply.id !== task.id || (bytes !== undefined && reply.bytes !== bytes))
        throw Error(reply?.message || 'لم يؤكد الهاتف استلام جزء الملف.');
    }
    function settle(task, error) {
      if (active !== task) return;
      active = null;
      task.canceled = true;
      if (error) {
        report(task, error.name === 'AbortError' ? 'canceled' : 'error', task.sent, error.message);
        task.reject(error);
      } else {
        report(task, 'saved', task.size, 'حُفظ الملف في المكان الذي اخترته.');
        task.resolve({ id: task.id, name: task.name, bytes: task.size });
      }
    }
    function cancel() {
      const task = active;
      if (!task || task.phase === 'waiting') return false;
      try {
        bridge.cancelPackageExport(task.id);
      } catch {}
      const e = Error('أُلغي تجهيز الملف؛ بيانات التطبيق باقية.');
      e.name = 'AbortError';
      settle(task, e);
      return true;
    }
    async function pump(task, blob) {
      try {
        ack(bridge.beginPackageExport(task.id, task.name, task.size), task, 0);
        if (active !== task) return;
        report(task, 'preparing', 0);
        for (let offset = 0, index = 0; offset < task.size; offset += CHUNK_BYTES, index++) {
          const chunk = await readChunk(blob.slice(offset, offset + CHUNK_BYTES));
          if (active !== task) return;
          const end = Math.min(offset + CHUNK_BYTES, task.size);
          ack(bridge.appendPackageChunk(task.id, index, chunk.base64, chunk.sha256), task, end);
          task.sent = end;
          report(task, 'preparing');
        }
        if (active !== task) return;
        task.phase = 'waiting';
        report(task, 'waiting', task.size);
        ack(bridge.finishPackageExport(task.id), task, task.size);
        task.finishAck = true;
        if (task.pendingSaved) onEvent(task.pendingSaved);
      } catch (error) {
        settle(task, error);
        try {
          bridge.cancelPackageExport(task.id);
        } catch {}
      }
    }
    function save(blob, name) {
      if (active) return Promise.reject(Error('يوجد حفظ جارٍ؛ أكمله أو ألغِه أولًا.'));
      if (!supported(bridge) || typeof readChunk !== 'function') return Promise.reject(Error('حدّث تطبيق أندرويد لتفعيل الحفظ المتدرج.'));
      if (
        !blob ||
        !Number.isSafeInteger(blob.size) ||
        blob.size < 1 ||
        blob.size > MAX_BYTES ||
        !/^rafiq-[A-Za-z0-9-]+\.(rqpack|rqaudio|rqteacher|rqidentity|rqtiming|rqrecitertiming|rqrecovery|m4a|webm|ogg|wav|mp3)$/.test(
          name
        ) /* build 9: a recording of the voice mushaf, as audio */ ||
        name.length > 180
      )
        return Promise.reject(Error('اسم الملف أو حجمه غير صالح؛ الحد ٩٦ ميغابايت.'));
      return new Promise((resolve, reject) => {
        const task = { id: `export_${now()}_${++sequence}`, name, size: blob.size, sent: 0, phase: 'preparing', resolve, reject };
        active = task;
        void pump(task, blob);
      });
    }
    function onEvent(event) {
      const task = active;
      if (!task || event?.id !== task.id || !['saved', 'canceled', 'error'].includes(event.type)) return false;
      if (event.type === 'saved') {
        if (task.phase !== 'waiting' || event.bytes !== task.size) return false;
        if (!task.finishAck) {
          task.pendingSaved = event;
          return true;
        }
        settle(task);
        return true;
      }
      const e = Error(event.message || (event.type === 'canceled' ? 'أُلغي حفظ الملف.' : 'تعذر حفظ الملف.'));
      if (event.type === 'canceled') e.name = 'AbortError';
      settle(task, e);
      return true;
    }
    // Streamed save: chunks arrive from an async iterable as the backup is produced; each slice is at most CHUNK_BYTES and checksummed. Nothing is collected in memory.
    async function pumpStream(task, source) {
      try {
        ack(bridge.beginPackageExport(task.id, task.name, 0), task, 0);
        report(task, 'preparing', 0);
        let index = 0;
        for await (const piece of source) {
          if (active !== task) return;
          for (let at = 0; at < piece.length; at += CHUNK_BYTES) {
            const slice = piece.subarray(at, Math.min(piece.length, at + CHUNK_BYTES)),
              chunk = await encodeChunk(slice);
            if (active !== task) return;
            const end = task.sent + slice.length;
            ack(bridge.appendPackageChunk(task.id, index++, chunk.base64, chunk.sha256), task, end);
            task.sent = end;
            report(task, 'preparing');
          }
        }
        if (active !== task) return;
        if (!task.sent) throw Error('النسخة فارغة؛ لم يُحفظ شيء.');
        task.size = task.sent;
        task.phase = 'waiting';
        report(task, 'waiting', task.size);
        ack(bridge.finishPackageExport(task.id), task, task.size);
        task.finishAck = true;
        if (task.pendingSaved) onEvent(task.pendingSaved);
      } catch (error) {
        settle(task, error);
        try {
          bridge.cancelPackageExport(task.id);
        } catch {}
      }
    }
    function stream(name, source) {
      if (active) return Promise.reject(Error('يوجد حفظ جارٍ؛ أكمله أو ألغِه أولًا.'));
      if (!streams(bridge)) return Promise.reject(Error('حدّث تطبيق أندرويد لحفظ النسخة الاحتياطية.'));
      if (!/^rafiq-[A-Za-z0-9-]+\.rqbackup$/.test(name) || name.length > 180) return Promise.reject(Error('اسم ملف النسخة غير صالح.'));
      return new Promise((resolve, reject) => {
        const task = { id: `export_${now()}_${++sequence}`, name, size: 0, sent: 0, phase: 'preparing', resolve, reject };
        active = task;
        void pumpStream(task, source);
      });
    }
    return {
      save,
      stream,
      cancel,
      onEvent,
      get busy() {
        return !!active;
      }
    };
  }
  return { MAX_BYTES, CHUNK_BYTES, supported, streams, encodeChunk, create };
});
