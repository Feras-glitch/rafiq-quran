(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQRecorder = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function create(options) {
    let phase = 'idle',
      session = null,
      sequence = 0;
    const notify = value => {
      phase = value;
      options.onState?.(value, session?.context);
    };
    const release = s => {
      if (s?.stream) for (const track of s.stream.getTracks()) track.stop();
    };
    async function finish(s) {
      if (s.finished) return;
      s.finished = true;
      release(s);
      try {
        if (s.keep && !s.error) {
          const blob = new Blob(s.chunks, { type: s.recorder.mimeType || 'audio/webm' });
          if (!blob.size) throw Error('لم يتضمن التسجيل صوتًا؛ المحاولة السابقة ما زالت محفوظة.');
          notify('saving');
          await options.onDraft(blob, s.context);
        }
      } catch (e) {
        options.onError?.(e);
      } finally {
        if (s.error) options.onError?.(s.error);
        if (session === s) {
          session = null;
          notify('idle');
        }
        s.resolve?.();
      }
    }
    function stop(keep = true) {
      const s = session;
      if (!s) return Promise.resolve();
      if (phase === 'requesting') {
        ++sequence;
        session = null;
        options.cancelPending?.();
        notify('idle');
        return Promise.resolve();
      }
      if (!keep) s.keep = false;
      if (phase === 'recording') {
        notify('stopping');
        try {
          if (s.recorder.state !== 'inactive') s.recorder.stop();
          else void finish(s);
        } catch (e) {
          s.error = e;
          void finish(s);
        } finally {
          release(s);
        }
      }
      return s.done;
    }
    async function start(context) {
      if (phase !== 'idle') return false;
      const s = {
        token: ++sequence,
        context,
        chunks: [],
        bytes: 0,
        keep: true,
        error: null,
        finished: false,
        stream: null,
        recorder: null
      };
      session = s;
      options.pausePlayback();
      notify('requesting');
      try {
        const stream = await options.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        s.stream = stream;
        if (session !== s || s.token !== sequence) {
          release(s);
          return false;
        }
        options.pausePlayback();
        const recorder = options.makeRecorder(stream);
        s.recorder = recorder;
        s.done = new Promise(resolve => (s.resolve = resolve));
        recorder.ondataavailable = e => {
          if (!s.finished && e.data?.size) {
            s.chunks.push(e.data);
            s.bytes += e.data.size;
            try {
              options.onChunk?.(s.context, s.chunks, recorder.mimeType);
            } catch {} /* review of build 5 (م3): the recording so far is kept while it grows */
            if (s.bytes > options.maxBytes) {
              s.error = Error('التسجيل أكبر من الحد المسموح؛ المحاولة السابقة لم تتغير.');
              stop(false);
            }
          }
        };
        recorder.onstop = () => void finish(s);
        recorder.onerror = e => {
          s.error =
            e instanceof Error ? e : e?.error instanceof Error ? e.error : Error('توقف التسجيل بسبب خطأ؛ المحاولة السابقة لم تتغير.');
          release(s);
          if (recorder.state !== 'inactive') stop(false);
          else void finish(s);
        };
        recorder.start(500);
        notify('recording');
        return true;
      } catch (e) {
        release(s);
        if (session === s) {
          session = null;
          notify('idle');
          options.onError?.(e);
        }
        return false;
      }
    }
    return {
      start,
      stop,
      get phase() {
        return phase;
      },
      get active() {
        return phase !== 'idle';
      }
    };
  }
  return { create };
});
