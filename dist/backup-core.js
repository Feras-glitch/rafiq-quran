/* Extended learning backup: immutable records + unapproved drafts + manual timing.
   Trust, private identities and reciter downloads are deliberately separate. */
(function (root, factory) {
  const api = factory(
    typeof module === 'object' && module.exports ? require('./core.js') : root.RQ,
    typeof module === 'object' && module.exports ? require('./manual-timing-core.js') : root.RQManualTiming
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQBackup = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RQ, M) {
  'use strict';
  const FORMAT = 'rafiq-learning-backup';
  function clone(value, parents = new Set()) {
    if (value === null || typeof value !== 'object') return value;
    if (parents.has(value)) throw Error('مرجع دائري غير صالح في النسخة.');
    parents.add(value);
    const result = Array.isArray(value) ? [] : {};
    for (const key of Object.keys(value))
      Object.defineProperty(result, key, { value: clone(value[key], parents), enumerable: true, writable: true, configurable: true });
    parents.delete(value);
    return result;
  }
  // Capture containers, preserving immutable strings and already deeply frozen values.
  function capture(value, parents = new Set(), memo = new WeakMap()) {
    if (value === null || typeof value !== 'object') return value;
    if (parents.has(value)) throw Error('مرجع دائري غير صالح في لقطة الاستعادة.');
    if (memo.has(value)) return memo.get(value);
    parents.add(value);
    const result = Array.isArray(value) ? new Array(value.length) : {},
      keys = Object.keys(value);
    let reusable = Object.isFrozen(value);
    for (const key of keys) {
      const child = capture(value[key], parents, memo);
      if (child !== value[key]) reusable = false;
      Object.defineProperty(result, key, { value: child, enumerable: true, configurable: true, writable: true });
    }
    parents.delete(value);
    const captured = reusable ? value : Object.freeze(result);
    memo.set(value, captured);
    return captured;
  }
  const isVoiceKey = k => typeof k === 'string' && k.startsWith('voice:');
  const relevant = rows =>
    rows
      .filter(
        r =>
          r.key === 'state' ||
          (typeof r.key === 'string' && (r.key.startsWith('draft:') || r.key.startsWith('manual-timing:') || isVoiceKey(r.key)))
      )
      .map(r => ({ key: r.key, value: r.value }))
      .sort((a, b) => String(a.key).localeCompare(String(b.key)));
  function captureRows(rows) {
    return capture(relevant(rows));
  }
  function sameRows(expected, rows) {
    return RQ.equal(expected, relevant(rows));
  }
  function draft(value, students, validateStudy = () => {}) {
    const c = value?.context,
      p = students.find(p => p.id === c?.studentId);
    if (
      !p ||
      !c.assignment ||
      typeof c.assignment !== 'object' ||
      Object.keys(value).some(k => !['id', 'audio', 'context', 'createdAt'].includes(k)) ||
      Object.keys(c).some(k => !['studentId', 'studentName', 'assignment', 'assignmentId', 'kind', 'studyDay'].includes(k)) ||
      ['audio', 'referenceAudio', 'teacherAudio', 'proof'].some(k => c.assignment[k] !== undefined)
    )
      throw Error('مسودة غير صالحة أو مرتبطة بطالب غير موجود.');
    const context = {
      studentId: p.id,
      studentName: p.name,
      assignment: clone(c.assignment),
      assignmentId: c.assignmentId || '',
      kind: c.kind
    };
    if (c.studyDay !== undefined) context.studyDay = c.studyDay;
    const event = {
      id: value.id,
      studentId: p.id,
      type: 'submission',
      createdAt: value.createdAt,
      payload: {
        ...context.assignment,
        assignmentId: context.assignmentId,
        kind: context.kind,
        audio: value.audio,
        ...(context.studyDay ? { studyDay: context.studyDay } : {})
      }
    };
    RQ.validateEvent(event);
    validateStudy(event.payload);
    return { id: value.id, audio: value.audio, context, createdAt: value.createdAt };
  }
  const VOICE_AUDIO = /^data:audio\/[a-z0-9.+-]+(;[a-z0-9-]+=[A-Za-z0-9.,+-]+)*;base64,[A-Za-z0-9+/]+={0,2}$/;
  function voice(value) {
    if (
      !value ||
      typeof value !== 'object' ||
      value.format !== 'rafiq-voice-prompt' ||
      value.version !== 1 ||
      Object.keys(value).some(k => !['format', 'version', 'slot', 'audio', 'by', 'recordedAt'].includes(k)) ||
      typeof value.slot !== 'string' ||
      !/^[a-z0-9-]{1,40}$/.test(value.slot) ||
      typeof value.audio !== 'string' ||
      value.audio.length > 2900000 ||
      !VOICE_AUDIO.test(value.audio) ||
      (value.by !== undefined && (typeof value.by !== 'string' || value.by.length > 40)) ||
      (value.recordedAt !== undefined && (typeof value.recordedAt !== 'string' || Number.isNaN(Date.parse(value.recordedAt))))
    )
      throw Error('تسجيل صوت البيت في النسخة غير صالح.');
    return {
      format: 'rafiq-voice-prompt',
      version: 1,
      slot: value.slot,
      audio: value.audio,
      ...(value.by !== undefined ? { by: value.by } : {}),
      ...(value.recordedAt !== undefined ? { recordedAt: value.recordedAt } : {})
    };
  }
  function timing(value, events, mushaf) {
    const t = value?.target,
      d = M.describe(events, t?.studentId, t?.kind, t?.eventId, mushaf, RQ.surahs),
      bytes = Uint8Array.from(atob(d.audio.split(',')[1]), c => c.charCodeAt(0));
    if (!bytes.length || bytes.length > RQ.AUDIO_LIMIT) throw Error('صوت التوقيت غير صالح.');
    d.target = { ...d.target, ...M.fingerprint(bytes) };
    return M.validate(value, d);
  }
  function validate(value, mushaf, validateStudy = () => {}) {
    if (
      value?.format !== FORMAT ||
      value.version !== 1 ||
      Object.keys(value).some(k => !['format', 'version', 'records', 'drafts', 'timings', 'voices'].includes(k)) ||
      !Array.isArray(value.drafts) ||
      value.drafts.length > 200 ||
      !Array.isArray(value.timings) ||
      value.timings.length > 4000 ||
      (value.voices !== undefined && (!Array.isArray(value.voices) || value.voices.length > 80))
    )
      throw Error('نسخة التعلم الموسعة غير صالحة.');
    RQ.validatePack(value.records);
    if (value.records.version !== 2 || value.records.kind !== 'backup') throw Error('سجلات النسخة الاحتياطية غير مكتملة.');
    for (const e of value.records.events) validateStudy(e.payload);
    const drafts = value.drafts.map(d => draft(d, value.records.students, validateStudy)),
      timings = value.timings.map(t => timing(t, value.records.events, mushaf));
    const voices = (value.voices || []).map(voice);
    if (
      new Set(drafts.map(d => d.context.studentId)).size !== drafts.length ||
      new Set(timings.map(t => M.storageKey(t.target))).size !== timings.length ||
      new Set(voices.map(v => v.slot)).size !== voices.length
    )
      throw Error('مسودة أو توقيت أو صوت مكرر داخل النسخة.');
    return { format: FORMAT, version: 1, records: clone(value.records), drafts, timings, ...(voices.length ? { voices } : {}) };
  }
  function raw(state, rows, packageId, createdAt) {
    const drafts = [],
      timings = [],
      voices = [];
    for (const { key, value } of rows) {
      if (typeof key !== 'string') continue;
      if (isVoiceKey(key)) {
        if (key !== 'voice:' + value?.slot) throw Error('معرّف تخزين الصوت غير متوافق.');
        voices.push(value);
      } else if (key.startsWith('draft:')) {
        if (key !== 'draft:' + value?.context?.studentId) throw Error('معرّف تخزين المسودة غير متوافق.');
        drafts.push(value);
      } else if (key.startsWith('manual-timing:')) {
        if (key !== M.storageKey(value?.target || {})) throw Error('معرّف تخزين التوقيت غير متوافق.');
        timings.push(value);
      }
    }
    return {
      format: FORMAT,
      version: 1,
      records: RQ.buildPack(state, 'backup', null, packageId, createdAt),
      drafts,
      timings,
      ...(voices.length ? { voices } : {})
    };
  }
  function build(state, rows, packageId, createdAt, mushaf, validateStudy) {
    return validate(raw(state, rows, packageId, createdAt), mushaf, validateStudy);
  }
  function merge(current, rows, pack, mushaf, options = {}) {
    const clean = validate(pack, mushaf, options.validateStudy),
      result = RQ.previewMerge(current, clean.records, options),
      existing = new Map(rows.map(r => [r.key, r.value])),
      writes = [];
    for (const d of clean.drafts) {
      const key = 'draft:' + d.context.studentId,
        old = existing.get(key);
      if (old) {
        const normalized = draft(old, result.next.students, options.validateStudy);
        if (!RQ.equal(normalized, d)) throw Error('توجد مسودة مختلفة لهذا الطالب على الجهاز؛ احتفظ بها قبل استعادة النسخة.');
      } else writes.push({ key, value: d });
    }
    for (const t of clean.timings) {
      const key = M.storageKey(t.target),
        old = existing.get(key);
      if (old) {
        const normalized = timing(old, result.next.events, mushaf);
        if (!RQ.equal(normalized, t)) throw Error('يوجد توقيت كلمات مختلف على الجهاز؛ لم تُستبدل النسخة المحلية.');
      } else writes.push({ key, value: { ...t, revision: 1 } });
    }
    for (const v of clean.voices || []) {
      const key = 'voice:' + v.slot;
      if (!existing.has(key)) writes.push({ key, value: v });
    }
    return {
      ...result,
      writes,
      draftCount: writes.filter(w => w.key.startsWith('draft:')).length,
      timingCount: writes.filter(w => w.key.startsWith('manual-timing:')).length,
      voiceCount: writes.filter(w => isVoiceKey(w.key)).length,
      voiceKept: (clean.voices || []).length - writes.filter(w => isVoiceKey(w.key)).length
    };
  }
  function snapshot(rows) {
    return RQ.canonical(
      rows
        .filter(
          r =>
            r.key === 'state' ||
            (typeof r.key === 'string' && (r.key.startsWith('draft:') || r.key.startsWith('manual-timing:') || isVoiceKey(r.key)))
        )
        .slice()
        .sort((a, b) => String(a.key).localeCompare(String(b.key)))
    );
  }
  return { FORMAT, draft, timing, voice, validate, raw, build, merge, snapshot, captureRows, sameRows };
});
