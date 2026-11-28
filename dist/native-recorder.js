/* Android capture transport. Permission and microphone ownership stay in the native layer. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQNativeRecorder = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function supported(bridge) {
    try {
      return bridge?.audioCaptureVersion?.() === 1;
    } catch {
      return false;
    }
  }
  function create(bridge, { maxBytes = 12 * 1024 * 1024 } = {}) {
    let current = null,
      sequence = 0;
    const error = (name, message) => Object.assign(new Error(message || name), { name });
    function requestStop(s, cancel = false) {
      if (s.stopSent && !cancel) return;
      s.stopSent = true;
      if (cancel) bridge.cancelAudioCapture(s.id);
      else bridge.stopAudioCapture(s.id);
    }
    function fail(s, e) {
      if (current !== s) return;
      current = null;
      requestStop(s, true);
      if (s.recorder) {
        s.recorder.state = 'inactive';
        s.recorder.onerror?.(e);
      } else s.reject(e);
    }
    function getUserMedia() {
      if (current) return Promise.reject(error('InvalidStateError', 'يوجد تسجيل جارٍ.'));
      return new Promise((resolve, reject) => {
        const s = {
          id: 'mic_' + Date.now() + '_' + ++sequence,
          resolve,
          reject,
          chunks: [],
          encoded: 0,
          stopSent: false,
          recorder: null,
          ready: false
        };
        current = s;
        try {
          bridge.startAudioCapture(s.id);
        } catch {
          fail(s, error('NotReadableError', 'تعذر بدء مسجل الهاتف.'));
        }
      });
    }
    function cancelPending() {
      const s = current;
      if (!s) return;
      current = null;
      requestStop(s, true);
      s.reject(error('AbortError', 'أُلغي طلب التسجيل.'));
    }
    function makeRecorder(stream) {
      const s = current;
      if (!s || s.stream !== stream || !s.ready) throw error('InvalidStateError', 'جلسة التسجيل غير متاحة.');
      const recorder = {
        mimeType: 'audio/mp4',
        state: 'inactive',
        start() {
          if (current !== s) throw error('AbortError', 'أُلغي التسجيل.');
          this.state = 'recording';
        },
        stop() {
          if (this.state === 'inactive') return;
          this.state = 'inactive';
          requestStop(s);
        }
      };
      s.recorder = recorder;
      return recorder;
    }
    function onEvent(event) {
      const s = current;
      if (!s || event?.id !== s.id) return;
      if (event.type === 'started') {
        if (s.ready) return;
        s.ready = true;
        const track = { stop: () => requestStop(s) };
        s.stream = { getTracks: () => [track] };
        s.resolve(s.stream);
      } else if (event.type === 'error') {
        fail(s, error(event.name || 'NotReadableError', event.message || 'تعذر التسجيل من الهاتف.'));
      } else if (event.type === 'chunk') {
        if (
          !s.ready ||
          event.index !== s.chunks.length ||
          typeof event.data !== 'string' ||
          event.data.length > 65536 ||
          !/^[A-Za-z0-9+/]*={0,2}$/.test(event.data)
        )
          return fail(s, error('DataError', 'تعذر نقل التسجيل؛ المحاولة السابقة محفوظة.'));
        s.encoded += event.data.length;
        if (s.encoded > Math.ceil(maxBytes / 3) * 4) return fail(s, error('QuotaExceededError', 'التسجيل أكبر من الحد المسموح.'));
        s.chunks.push(event.data);
      } else if (event.type === 'finished') {
        if (
          !s.recorder ||
          !s.ready ||
          event.chunks !== s.chunks.length ||
          event.mime !== 'audio/mp4' ||
          !Number.isInteger(event.bytes) ||
          event.bytes < 1 ||
          event.bytes > maxBytes
        )
          return fail(s, error('DataError', 'لم يكتمل حفظ التسجيل؛ المحاولة السابقة محفوظة.'));
        try {
          const decoded = atob(s.chunks.join(''));
          if (decoded.length !== event.bytes) throw Error('incomplete');
          const blob = new Blob(
            [
              (() => {
                const out = new Uint8Array(decoded.length);
                for (let i = 0; i < decoded.length; i++) out[i] = decoded.charCodeAt(i);
                return out;
              })()
            ],
            { type: 'audio/mp4' }
          );
          current = null;
          s.recorder.state = 'inactive';
          s.recorder.ondataavailable?.({ data: blob });
          s.recorder.onstop?.();
        } catch {
          fail(s, error('DataError', 'تعذر قراءة التسجيل؛ المحاولة السابقة محفوظة.'));
        }
      }
    }
    return { getUserMedia, makeRecorder, cancelPending, onEvent };
  }
  return { supported, create };
});
