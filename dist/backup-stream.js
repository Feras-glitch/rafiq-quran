'use strict';
/* 1.0 (A13): full backup and restore as a stream (.rqbackup). The file is always encrypted; records are read, sealed and written one at a time,
   and a restore stages each new row before one atomic commit. See backup-stream-core.js for the format. */
let activeImportTask = null,
  activeBackupExport = null;
const BACKUP_EXPORT_FILE = 'rafiq-backup-export.rqbackup',
  STAGE_STALE_MS = 6 * 3600 * 1000;
function cancelImportTask() {
  activeImportTask?.abort();
}
function createImportTask(dialog) {
  cancelImportTask();
  const controller = new AbortController();
  activeImportTask = controller;
  const cancel = () => controller.abort();
  dialog.addEventListener('close', cancel);
  dialog.addEventListener('cancel', cancel);
  controller.signal.addEventListener(
    'abort',
    () => {
      dialog.removeEventListener('close', cancel);
      dialog.removeEventListener('cancel', cancel);
      if (activeImportTask === controller) activeImportTask = null;
    },
    { once: true }
  );
  return {
    signal: controller.signal,
    check() {
      if (controller.signal.aborted || activeImportTask !== controller || !dialog.open)
        throw Object.assign(Error('أُلغيت معاينة الاستيراد؛ لم نكمل الحفظ.'), { name: 'AbortError' });
    }
  };
}
function backupFriendly(e) {
  if (e?.name === 'QuotaExceededError' || /quota/i.test(e?.message || ''))
    return 'امتلأت مساحة التخزين على هذا الجهاز؛ لم يتغير شيء. حرّر مساحة ثم أعد المحاولة.';
  if (e?.name === 'ConstraintError')
    return 'أُضيفت بيانات على هذا الجهاز بعد المعاينة (مسودة أو توقيت أو صوت)؛ لم يتغير شيء. أعد فتح النسخة.';
  return e?.message || 'تعذرت العملية؛ لم يتغير شيء.';
}
const vaultForWorker = () => {
  const v = db?.vault;
  return v?.header && v.key ? { header: v.header, key: v.key } : null;
};
// In-page path (no worker): rows are opened by the vault facade, and staged rows are sealed for their final place here.
const backupIo = {
  readEvent: id => RQStorage.readEvent(db, id),
  readSide: key => RQStorage.readSide(db, key),
  stage: (key, value) => RQStorage.stage(db, key, value),
  seal: (store, key, value) => {
    const v = vaultForWorker();
    return v ? RQVault.seal(v.header, v.key, store, key, value) : value;
  }
};
/* 1.0 r2 (A13): the heavy per-row work runs in backup-worker.js; the page answers its calls with stored (still sealed) rows and moves bytes.
   If a worker cannot start (an old WebView), the same code runs on the page, as in 1.0. */
function startBackupWorker() {
  return new Promise((ok, no) => {
    let w;
    try {
      w = new Worker('backup-worker.js');
    } catch (e) {
      no(e);
      return;
    }
    const t = setTimeout(() => {
      w.terminate();
      no(Error('worker timeout'));
    }, 10000);
    w.onmessage = e => {
      if (e.data?.type === 'ready') {
        clearTimeout(t);
        ok(w);
      }
    };
    w.onerror = e => {
      e.preventDefault?.();
      clearTimeout(t);
      w.terminate();
      no(Error('worker failed'));
    };
  });
}
function runBackupJob(worker, message, handlers, signal) {
  return new Promise((ok, no) => {
    const stop = () => {
      worker.terminate();
      no(Object.assign(Error('أُلغيت العملية؛ لم يتغير شيء.'), { name: 'AbortError' }));
    };
    if (signal?.aborted) {
      stop();
      return;
    }
    signal?.addEventListener('abort', stop, { once: true });
    const end = () => signal?.removeEventListener('abort', stop);
    worker.onmessage = async e => {
      const m = e.data;
      if (m?.type === 'call') {
        let reply;
        try {
          reply = { type: 'reply', id: m.id, ok: true, value: await handlers[m.name](...m.args) };
        } catch (err) {
          reply = { type: 'reply', id: m.id, ok: false, error: String(err?.message || err), name: err?.name || 'Error' };
        }
        try {
          worker.postMessage(reply);
        } catch {}
        return;
      }
      if (m?.type === 'progress') handlers.progress?.(m.value);
      else if (m?.type === 'done') {
        end();
        ok(m.value);
      } else if (m?.type === 'failed') {
        end();
        no(Object.assign(Error(m.error), { name: m.name }));
      }
    };
    worker.onerror = e => {
      e.preventDefault?.();
      end();
      no(Error('توقف عامل النسخ في الخلفية؛ لم يتغير شيء.'));
    };
    worker.postMessage(message);
  });
}
// A one-slot channel: the worker's next piece is asked for only after the sink took the previous one, so a slow disk or bridge never piles pieces up.
function backupChannel(onStop) {
  const queue = [];
  let wake = null,
    done = false,
    error = null;
  const poke = () => {
    const w = wake;
    wake = null;
    w?.();
  };
  return {
    push(value) {
      return new Promise(res => {
        queue.push({ value, res });
        poke();
      });
    },
    end() {
      done = true;
      poke();
    },
    fail(e) {
      error = e;
      poke();
    },
    async *[Symbol.asyncIterator]() {
      try {
        for (;;) {
          if (error) throw error;
          if (queue.length) {
            const { value, res } = queue.shift();
            res();
            yield value;
            continue;
          }
          if (done) return;
          await new Promise(r => (wake = r));
        }
      } finally {
        if (!done || error) onStop?.();
      }
    }
  };
}
// The light view and the stored index must describe the same records; a write from another window in between is retried, never mixed.
async function backupSource() {
  for (let i = 0; i < 3; i++) {
    await writeQueue;
    const view = await RQStorage.readView(db),
      src = await RQStorage.backupSource(db),
      ids = new Set(src.metadata.eventIds);
    if (view.events.length === ids.size && view.events.every(e => ids.has(e.id))) return { view, src };
  }
  throw Error('تتغير بيانات الحساب الآن في نافذة أخرى؛ أغلقها ثم أعد المحاولة.');
}
function stageId() {
  return 'r' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
}
// Leftovers of an interrupted restore (the app closed or crashed mid-way) are removed when the account opens; a restore still running in another window holds its lock.
async function cleanupStagedRestores() {
  try {
    const ids = await RQStorage.stagedIds(db);
    if (!ids.length) return;
    let held = new Set();
    try {
      const q = await navigator.locks?.query?.();
      held = new Set((q?.held || []).map(l => l.name));
    } catch {}
    const locks = !!navigator.locks?.query;
    for (const id of ids) {
      const started = Number(/^r(\d+)_/.exec(id)?.[1]);
      if (locks ? held.has('rafiq-restore:' + id) : Date.now() - started < STAGE_STALE_MS) continue;
      await RQStorage.cleanupStaged(db, id);
    }
  } catch {}
  try {
    await (await navigator.storage?.getDirectory?.())?.removeEntry(BACKUP_EXPORT_FILE);
  } catch {}
}
function withRestoreLock(id, run) {
  return navigator.locks?.request ? navigator.locks.request('rafiq-restore:' + id, run) : run();
}
function backupProgress(target, text, value, max, onCancel) {
  const box = $(target);
  if (!box) return;
  let bar = box.querySelector('[data-backup-progress]');
  if (!bar) {
    box.innerHTML = `<div class="note" data-backup-progress><strong data-label></strong><progress aria-label="تقدم النسخة"></progress>${onCancel ? '<button class="btn outline" type="button" data-backup-cancel>إلغاء</button>' : ''}</div>`;
    bar = box.querySelector('[data-backup-progress]');
    bar.querySelector('[data-backup-cancel]')?.addEventListener('click', onCancel);
  }
  bar.querySelector('[data-label]').textContent = text;
  const p = bar.querySelector('progress');
  if (max > 0) {
    p.max = max;
    p.value = value;
  } else p.removeAttribute('value');
}
function throttle(fn, ms = 120) {
  let last = 0;
  return (...a) => {
    const now = Date.now();
    if (now - last < ms && !a[0]?.final) return;
    last = now;
    fn(...a);
  };
}

async function exportBackup(password) {
  const ticket = requireAdult();
  if (activeBackupExport) throw Error('يجري تجهيز نسخة الآن؛ انتظر انتهاءها أو ألغِها.');
  if (typeof password !== 'string' || password.length < 12)
    throw Error('النسخة الاحتياطية مشفرة دائمًا: اختر عبارة مرور من ١٢ حرفًا على الأقل.');
  if (!crypto.subtle) throw Error('التشفير يحتاج HTTPS أو التطبيق المثبت.');
  await stopAllMedia(true);
  const controller = new AbortController();
  activeBackupExport = controller;
  const cancel = () => {
    controller.abort();
    if (typeof nativeExporter !== 'undefined' && nativeExporter?.busy) nativeExporter.cancel();
  };
  const name = `rafiq-backup-${Date.now()}.rqbackup`,
    show = throttle(p =>
      backupProgress(
        '#downloadReady',
        p.phase === 'end' ? 'اكتمل تجهيز النسخة.' : `جارٍ تجهيز النسخة: ${fmt(p.done)} من ${fmt(p.total)}`,
        p.done,
        p.total,
        cancel
      )
    );
  try {
    const { view, src } = await backupSource();
    checkAdultTicket(ticket);
    let skipped = [];
    const job = {
        password,
        setId: 'b' + Date.now() + '_' + Math.random().toString(36).slice(2, 10),
        createdAt: new Date().toISOString(),
        app: '1.0',
        state: view,
        sideKeys: src.sideKeys,
        verify: typeof loadVerifyMarks === 'function' ? await loadVerifyMarks().catch(() => null) : null
      },
      onProgress = p => {
        if (p.skipped) skipped = p.skipped;
        show({ ...p, final: p.phase === 'end' });
      };
    const unchanged = async () => {
      if ((await RQStorage.backupSource(db)).mark !== src.mark)
        throw Error('تغيّرت بيانات الحساب أثناء تجهيز النسخة؛ لم يُحفظ شيء. أعد المحاولة.');
      checkAdultTicket(ticket);
    };
    let source,
      worker = null;
    try {
      worker = await startBackupWorker();
    } catch {
      worker = null;
    }
    if (worker) {
      const channel = backupChannel(() => worker.terminate());
      runBackupJob(
        worker,
        { type: 'export', ...job, vault: vaultForWorker(), dbName: db?.name },
        {
          readStored: (store, key) => RQStorage.readStored(db, store, key),
          chunk: piece => channel.push(piece),
          unchanged,
          progress: onProgress
        },
        controller.signal
      )
        .then(
          () => channel.end(),
          e => channel.fail(e)
        )
        .finally(() => worker.terminate());
      source = channel;
    } else source = RQBackupStream.produce({ ...job, signal: controller.signal, io: { ...backupIo, unchanged }, onProgress });
    if (window.RQNative && RQNativeExport.streams(window.RQNative)) {
      if (!nativeExporter)
        nativeExporter = RQNativeExport.create(window.RQNative, { readChunk: readExportChunk, onProgress: nativeExportProgress });
      await nativeExporter.stream(name, source);
      $('#downloadReady').innerHTML = '';
    } else {
      const file = await backupToFile(source, name);
      checkAdultTicket(ticket);
      offerDownload(file, name, '#downloadReady', { noShare: file.size > 96 * 1024 * 1024 });
      if (typeof noteBackupPrepared === 'function') noteBackupPrepared();
    }
    if (skipped.length)
      toast(
        `تُرك ${fmt(skipped.length)} من عناصر الحساب خارج النسخة: سجل تلف تشفيره، أو مسودة أو توقيت كلمات مرتبط بما لم يدخل النسخة. بقيت على الجهاز كما هي ولم تُحذف.`
      );
    else toast(window.RQNative ? 'حُفظت النسخة الاحتياطية.' : 'النسخة جاهزة. اضغط تنزيل الملف.');
  } catch (e) {
    if (controller.signal.aborted || e.name === 'AbortError') {
      const box = $('#downloadReady');
      if (box) box.innerHTML = '';
      toast('أُلغي تجهيز النسخة؛ لم يُحفظ شيء.');
      return;
    }
    const box = $('#downloadReady');
    if (box) box.innerHTML = '';
    throw Error(backupFriendly(e));
  } finally {
    if (activeBackupExport === controller) activeBackupExport = null;
  }
}
// Browser: the file is written to the origin's private file system piece by piece and offered from disk.
// N100-03: without that file system (an older browser, a private window) the pieces must be held until the file is offered, so that path is capped
// while the pieces arrive: past MEMORY_BACKUP_LIMIT the export stops with a clear message and nothing is offered. A full disk, or a write that fails
// part-way, is reported as such and never falls back to memory.
async function backupToFile(source, name, { storage = navigator.storage, limit = MEMORY_BACKUP_LIMIT } = {}) {
  let dir = null,
    handle = null,
    writable = null,
    reason = null;
  try {
    if (typeof storage?.getDirectory !== 'function') throw Object.assign(Error('no OPFS'), { name: 'NotSupportedError' });
    dir = await storage.getDirectory();
    handle = await dir.getFileHandle(BACKUP_EXPORT_FILE, { create: true });
    if (typeof handle.createWritable !== 'function') throw Object.assign(Error('no writable'), { name: 'NotSupportedError' });
    writable = await handle.createWritable();
  } catch (e) {
    reason = e;
    writable = null;
    if (handle && dir) {
      try {
        await dir.removeEntry(BACKUP_EXPORT_FILE);
      } catch {}
    }
    if (!memoryOnly(e)) throw e;
  }
  if (writable) {
    try {
      for await (const piece of source) await writable.write(piece);
      await writable.close();
    } catch (e) {
      try {
        await writable.abort();
      } catch {}
      try {
        await dir.removeEntry(BACKUP_EXPORT_FILE);
      } catch {}
      throw e;
    }
    const file = await handle.getFile();
    return new File([file], name, { type: 'application/octet-stream' });
  }
  const parts = [];
  let held = 0;
  try {
    for await (const piece of source) {
      held += piece.byteLength;
      if (held > limit)
        throw Object.assign(
          Error(
            `هذا المتصفح لا يكتب الملفات الكبيرة تدريجيًا، والنسخة تتجاوز ${fmt(Math.round(limit / 1048576))} ميغابايت؛ لم يُحفظ شيء. استعمل تطبيق أندرويد، أو متصفحًا حديثًا مثل Chrome أو Edge.`
          ),
          { name: 'BackupTooLargeForMemory' }
        );
      parts.push(piece);
    }
  } catch (e) {
    parts.length = 0;
    throw e;
  }
  return new File(parts, name, { type: 'application/octet-stream' });
}

const MEMORY_BACKUP_LIMIT = 48 * 1024 * 1024;
function memoryOnly(e) {
  return !e || ['NotSupportedError', 'SecurityError', 'InvalidStateError', 'TypeError', 'NotAllowedError'].includes(e.name);
}
function isBackupFile(file) {
  return /\.rqbackup$/i.test(file?.name || '');
}
async function sniffBackup(file) {
  try {
    return (await file.slice(0, 40).text()).startsWith('{"format":"rafiq-backup"');
  } catch {
    return false;
  }
}
/* Review of build 5 (م14): the first time anyone learned a backup was damaged, or its passphrase misremembered, was the day it was needed. «تحقق»
   reads the whole file with its passphrase — every record decrypted and validated, exactly as a restore reads it — and then changes nothing. */
async function verifyBackupFile(files) {
  requireAdult();
  if (files.length !== 1) throw Error('اختر ملف نسخة واحدًا.');
  const file = files[0];
  if (!file.size || !(isBackupFile(file) || (await sniffBackup(file))))
    throw Error('هذا الملف ليس نسخة احتياطية من رفيق القرآن (.rqbackup).');
  return restoreBackupDialog(file, { verify: true });
}
function verifyResult(dialog, header, summary) {
  const c = summary.counts,
    total = (c.fresh || 0) + (c.duplicate || 0);
  try {
    localStorage.setItem('rq-backup-verified', JSON.stringify({ at: new Date().toISOString(), createdAt: header.createdAt }));
  } catch {}
  dialog.innerHTML = `<h2>✓ النسخة سليمة</h2><p>فُتحت كاملة بهذه العبارة، وتحققنا من كل سجل فيها. لم يتغير شيء على هذا الجهاز.</p><div class="note">أُنشئت في ${esc(new Date(header.createdAt).toLocaleString('ar-EG'))}<br>الأطفال: ${summary.students.map(p => esc(p.name)).join('، ')}<br>السجلات: ${fmt(total)}<br>المسودات: ${fmt(c.drafts || 0)} · أصوات البيت: ${fmt((c.voices || 0) + (c.voiceKept || 0))} · توقيت الكلمات: ${fmt((c.timings || 0) + (c.awsi || 0) + (c.awsiKept || 0))}</div><p class="muted">احفظ العبارة في مكان آمن غير هذا الجهاز؛ النسخة لا تُفتح بدونها.</p><div class="actions"><button class="btn" id="closeVerify">تم</button></div>`;
  $('#closeVerify').onclick = () => dialog.close();
}
function restoreBackupDialog(file, { verify = false } = {}) {
  const accessTicket = requireAdult();
  if (isChildView()) throw Error('افتح مساحة الكبار لاستعادة النسخة.');
  const dialog = $('#importDialog');
  dialog.innerHTML = verify
    ? `<h2>تحقق من نسخة احتياطية</h2><p>الملف: <bdi>${esc(file.name)}</bdi> · ${size(file.size)}</p><p class="muted">نقرأ النسخة كلها بعبارتها ونتحقق من كل سجل، ولا يتغير شيء على هذا الجهاز.</p><form id="restoreForm"><label class="field">عبارة مرور النسخة<input id="restorePassword" type="password" autocomplete="off" minlength="12" required></label><div id="restoreProgress"></div><p id="backupRestoreError" role="alert"></p><div class="actions"><button class="btn" id="readBackup">تحقق</button><button class="btn outline" type="button" id="cancelLearningRestore">إلغاء</button></div></form>`
    : `<h2>استعادة نسخة احتياطية</h2><p>الملف: <bdi>${esc(file.name)}</bdi> · ${size(file.size)}</p><p class="muted">تُضاف البيانات الناقصة فقط؛ لا تُحذف سجلات هذا الجهاز ولا تُستبدل مسودة أو توقيت مختلف. لا يتغير شيء قبل أن تؤكد.</p><form id="restoreForm"><label class="field">عبارة مرور النسخة<input id="restorePassword" type="password" autocomplete="off" minlength="12" required></label><div id="restoreProgress"></div><p id="backupRestoreError" role="alert"></p><div class="actions"><button class="btn" id="readBackup">قراءة النسخة ومعاينتها</button><button class="btn outline" type="button" id="cancelLearningRestore">إلغاء</button></div></form>`;
  const operation = createImportTask(dialog);
  if (!dialog.open) dialog.showModal();
  $('#cancelLearningRestore').onclick = () => {
    cancelImportTask();
    dialog.close();
  };
  $('#restoreForm').onsubmit = async e => {
    e.preventDefault();
    const button = $('#readBackup'),
      password = $('#restorePassword').value;
    $('#restorePassword').value = '';
    button.disabled = true;
    $('#backupRestoreError').textContent = '';
    const id = stageId();
    // The lock is held from reading the file until the commit or cancel, so a cleanup in another window never removes rows still in use.
    await withRestoreLock(id, async () => {
      let committed = false;
      try {
        await stopAllMedia(true);
        const { view, src } = await backupSource();
        operation.check();
        checkAdultTicket(accessTicket);
        const show = throttle(p =>
          backupProgress(
            '#restoreProgress',
            `جارٍ قراءة النسخة: ${fmt(Math.floor((p.bytes / Math.max(1, file.size)) * 100))}٪`,
            p.bytes,
            file.size
          )
        );
        // A11: the Awsi audio manifest checks the Awsi word timings in the file (bounds, words, audio identity); without it they cannot be restored.
        let reciter = null;
        try {
          reciter = typeof awsiManifest === 'function' ? await awsiManifest() : null;
        } catch {
          reciter = null;
        }
        operation.check();
        let worker = null;
        try {
          worker = await startBackupWorker();
        } catch {
          worker = null;
        }
        const { header, summary } = worker
          ? await runBackupJob(
              worker,
              { type: 'import', file, password, state: view, stageId: id, mushaf, reciter, vault: vaultForWorker(), dbName: db?.name },
              {
                readStored: (store, key) => RQStorage.readStored(db, store, key),
                stage: (key, value) => RQStorage.stage(db, key, value),
                progress: show
              },
              operation.signal
            ).finally(() => worker.terminate())
          : await RQBackupStream.read({
              readable: file.stream(),
              password,
              state: view,
              io: backupIo,
              mushaf,
              reciter,
              validateStudy: validateStudyPayload,
              trust: RQTrust,
              stageId: id,
              signal: operation.signal,
              onProgress: show
            });
        operation.check();
        checkAdultTicket(accessTicket);
        if (verify) return verifyResult(dialog, header, summary); /* nothing is committed; the staged rows are removed below */
        const answer = await restorePreview(dialog, file, header, summary, operation);
        if (!answer) return;
        operation.check();
        if (isChildView()) throw Error('افتح مساحة الكبار قبل الاستعادة.');
        await stopAllMedia(true);
        const fresh = !state.events.some(e => e.studentId === state.activeStudentId);
        const planOptions = { profileUpdates: answer.profileUpdates, activeStudentId: state.activeStudentId, fresh },
          showCommit = throttle((i, n) => backupProgress('#restoreProgress', `جارٍ الحفظ: ${fmt(i)} من ${fmt(n)}`, i, n));
        const task = writeQueue.then(async () => {
          operation.check();
          checkAdultTicket(accessTicket);
          let w = null;
          try {
            w = await startBackupWorker();
          } catch {
            w = null;
          }
          if (w) {
            try {
              return await runBackupJob(
                w,
                {
                  type: 'commit',
                  dbName: db.name,
                  setId: id,
                  expected: src.mark,
                  moves: summary.moves,
                  summary,
                  planOptions,
                  expectedAccess: RQ.canonical(adultPolicy),
                  vault: vaultForWorker()
                },
                { progress: p => showCommit(p.i, p.n) },
                operation.signal
              );
            } catch (e) {
              if (/قفل المساحة/.test(e.message || '')) {
                try {
                  adultPolicy = await readAdultPolicy();
                  lockAdultAccess();
                } catch {}
              }
              throw e;
            } finally {
              w.terminate();
            }
          }
          return RQStorage.commitStaged(db, {
            setId: id,
            expected: src.mark,
            moves: summary.moves,
            keys: ['adult-access-v1'],
            signal: operation.signal,
            guard: extras => {
              operation.check();
              checkAdultTicket(accessTicket);
              checkStoredAccess(extras.get('adult-access-v1'));
            },
            build: RQBackupStream.plan(summary, planOptions),
            onProgress: showCommit
          });
        });
        writeQueue = task.catch(() => {});
        await task;
        committed = true;
        const before = state.activeStudentId;
        state = await reconcileAuthority({ ...(await RQStorage.readView(db)) });
        if (state.activeStudentId !== before && typeof lockSigning === 'function') lockSigning();
        if (answer.adopt?.length && typeof addFamilyOwn === 'function') {
          await addFamilyOwn(answer.adopt);
          state = await reconcileAuthority(state);
        }
        if (summary.verify && typeof mergeVerifyMarks === 'function') await mergeVerifyMarks(summary.verify).catch(() => {});
        recordingDrafts.clear();
        await loadRecordingDrafts();
        manualDescriptions.clear();
        if (typeof loadVoices === 'function') await loadVoices().catch(() => {});
        dialog.close();
        render();
        toast('استُعيدت السجلات والمسودات والتوقيتات وأصوات البيت الناقصة. لم تُعتمد المسودات تلقائيًا.');
      } catch (err) {
        if (operation.signal.aborted || err.name === 'AbortError') {
          if (dialog.open) dialog.close();
          toast('أُلغيت الاستعادة؛ لم يتغير شيء.');
          return;
        }
        const box = $('#backupRestoreError');
        if (box && dialog.open) {
          box.textContent = backupFriendly(err);
          const p = $('#restoreProgress');
          if (p) p.innerHTML = '';
        } else toast(backupFriendly(err));
        if (button.isConnected) button.disabled = false;
      } finally {
        if (!committed) await RQStorage.cleanupStaged(db, id).catch(() => {});
      }
    });
  };
}
function restorePreview(dialog, file, header, summary, operation) {
  return new Promise((resolve, reject) => {
    const c = summary.counts,
      fam = summary.familyReviewIds.filter(id => !(typeof familyOwn !== 'undefined' && familyOwn.has(id)));
    dialog.innerHTML = `<h2>راجع النسخة قبل الاستعادة</h2><p>نسخة أُنشئت في ${esc(new Date(header.createdAt).toLocaleString('ar-EG'))}</p><div class="note">ملفات طلاب جديدة: ${fmt(summary.profiles.length)}<br>سجلات جديدة: ${fmt(c.fresh)}${c.duplicate ? ` · موجودة سابقًا: ${fmt(c.duplicate)}` : ''}${c.pruned ? `<span id="restorePruned"> · منها ${fmt(c.pruned)} حُذف صوتها قبل النسخ، فتصل بحكمها وتاريخها دون صوت</span>` : ''}<br>مسودات جديدة غير معتمدة: ${fmt(c.drafts)}<br>توقيتات كلمات جديدة: ${fmt(c.timings)}<br>أصوات البيت: ${fmt(c.voices)} جديدة${c.voiceKept ? ` · ${fmt(c.voiceKept)} تبقى بنسخة هذا الجهاز` : ''}<br>توقيت كلمات العوسي وتقسيمات الأطفال: ${fmt(c.awsi || 0)} جديدة${c.awsiKept ? ` · ${fmt(c.awsiKept)} تبقى بنسخة هذا الجهاز` : ''}${c.damagedKept ? `<br>سجلات تالفة على هذا الجهاز تبقى كما هي: ${fmt(c.damagedKept)}` : ''}</div>${c.witnessed ? `<p class="note" id="restoreWitnessed">في النسخة ${fmt(c.witnessed)} من التسجيلات الجديدة يقول إنه تسميع مباشر أمام شخص. هذا قول الجهاز الذي صدرت عنه النسخة، ولا يُتحقق منه هنا: لا يثبت به حفظ إلا بحكم «من حفظه» من معلم موثوق، أو بحكم الأسرة إن اخترتَ أدناه أن تعتمد أحكامها.</p>` : ''}<p>طلاب النسخة: ${summary.students.map(p => esc(p.name)).join('، ')}</p>${fam.length && runtimeAccount?.role === 'family' ? `<fieldset class="adopt-choice" id="adoptChoice"><legend>من صنع هذه النسخة؟ فيها ${fmt(fam.length)} من أحكام الأسرة</legend><label class="check"><input type="radio" name="adoptFam" id="adoptFamilyJudgements" value="mine"><span><strong>أنا، أو أسرتي</strong>: أحكامها أحكامي، تبقى كما هي.</span></label><label class="check"><input type="radio" name="adoptFam" id="adoptNotMine" value="other"><span><strong>غيري</strong>: لا تُحتسب أحكامها هنا (أحكام الأسرة غير موقّعة).</span></label></fieldset>` : fam.length ? `<p class="muted">في النسخة ${fmt(fam.length)} من أحكام الأسرة غير الموقّعة؛ لا تُحتسب في هذا الحساب.</p>` : ''}${profileChangeMarkup(summary.profileChanges)}<p class="muted">المسودات تبقى مسودات حتى يعتمدها صاحبها. بصمات المعلمين الموثوقين وهويات التوقيع وتلاوات الشيوخ المنزلة لا تُستعاد من هذه النسخة.</p><div id="restoreProgress"></div><p id="backupRestoreError" role="alert"></p><div class="actions"><button class="btn" id="confirmLearningRestore">تأكيد الاستعادة</button><button class="btn outline" id="cancelLearningRestore">إلغاء</button></div>`;
    const abort = () => resolve(null);
    operation.signal.addEventListener('abort', abort, { once: true });
    $('#cancelLearningRestore').onclick = () => {
      cancelImportTask();
      dialog.close();
    };
    $('#confirmLearningRestore').onclick = () => {
      /* build 29 (cold review of build 28, ع7): whose backup it is is asked, never assumed — the unticked box made a family's own restore drop its
         judgements on a second device */
      if (dialog.querySelector('#adoptChoice') && !dialog.querySelector('input[name=adoptFam]:checked')) {
        $('#backupRestoreError').textContent = 'اختر أولًا: هل هذه نسختك أنت أم نسخة غيرك؟';
        return;
      }
      try {
        operation.check();
      } catch (e) {
        reject(e);
        return;
      }
      $('#confirmLearningRestore').disabled = true;
      operation.signal.removeEventListener('abort', abort);
      resolve({
        profileUpdates: summary.profileChanges
          .filter((ch, i) => dialog.querySelector('[data-profile-change="' + i + '"]')?.checked)
          .map(ch => ({ studentId: ch.studentId, field: ch.field, expected: ch.current, value: ch.incoming })),
        adopt: dialog.querySelector('#adoptFamilyJudgements')?.checked ? fam : []
      });
    };
  });
}

async function importSelectedFiles(files) {
  const ticket = requireAdult();
  if (files.length !== 1) throw Error('اختر ملفًا واحدًا.');
  const file = files[0];
  if (!file.size) throw Error('الملف فارغ.');
  if (isBackupFile(file) || (await sniffBackup(file))) {
    checkAdultTicket(ticket);
    return restoreBackupDialog(file);
  }
  if (file.size > RQ.LIMIT) throw Error('ملف التبادل أكبر من ٩٦ ميغابايت. للنسخة الكاملة استعمل ملف النسخة الاحتياطية .rqbackup.');
  const value = JSON.parse(await file.text());
  checkAdultTicket(ticket);
  if (value.format === 'rafiq-encrypted') passwordDialog(value);
  else await previewImport(value);
}
