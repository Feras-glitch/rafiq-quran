/* 1.0 r2 (A13): the backup's heavy per-row work runs here, off the page's thread: opening each stored row, sealing or opening each backup line,
   validation, digests and signatures, and sealing each staged row for its final place. The page only reads and writes stored rows and moves bytes,
   so a 12 MiB recording no longer freezes it. The page answers calls (readStored, stage, chunk, unchanged); it may terminate this worker at any time. */
'use strict';
importScripts(
  'revision-core.js',
  'crypto.js',
  'trust-core.js',
  'core.js',
  'storage.js',
  'timing-core.js',
  'manual-timing-core.js',
  'backup-core.js',
  'access-core.js',
  'vault-core.js',
  'vault-storage.js',
  'mushaf-core.js',
  'reciter-timing-core.js',
  'backup-stream-core.js'
);
let next = 0;
const waiting = new Map();
function call(name, args, transfer = []) {
  return new Promise((ok, no) => {
    const id = ++next;
    waiting.set(id, { ok, no });
    postMessage({ type: 'call', id, name, args }, transfer);
  });
}
// The account database is opened here too, so stored rows go straight from IndexedDB to this thread and staged rows straight back (1.0 r2: when the page
// carried them, its heap held 12 MiB rows). Only rows already sealed for their place, or stage: containers of them, are written from here.
function openDatabase(name) {
  return new Promise((ok, no) => {
    const r = indexedDB.open(name);
    r.onsuccess = () => {
      const d = r.result;
      d.onversionchange = () => d.close();
      ok(d);
    };
    r.onerror = () => no(r.error || Error('تعذر فتح التخزين في الخلفية.'));
    r.onupgradeneeded = () => {
      r.transaction.abort();
      no(Error('قاعدة الحساب غير موجودة.'));
    };
  });
}
function request(database, store, mode, run) {
  return new Promise((ok, no) => {
    const tx = database.transaction(store, mode),
      o = tx.objectStore(store);
    let out;
    const q = run(o);
    q.onsuccess = () => {
      out = q.result;
    };
    tx.oncomplete = () => ok(out);
    tx.onerror = tx.onabort = () => no(tx.error || q.error || Error('تعذر الوصول إلى التخزين.'));
  });
}
function storedIo(database) {
  return {
    readStored: (store, key) => request(database, store, 'readonly', o => o.get(key)),
    stage: (key, value) => {
      if (typeof key !== 'string' || !key.startsWith('stage:')) throw Error('مفتاح تهيئة غير صالح.');
      return request(database, 'data', 'readwrite', o => o.put(value, key));
    }
  };
}
function vaultIo(vault, local) {
  const readStored = local ? local.readStored : (store, key) => call('readStored', [store, key]),
    stageRow = local ? local.stage : (key, value) => call('stage', [key, value]);
  const open = async (store, key, value, bytes = false) => {
    if (value === undefined) return undefined;
    if (!vault) return bytes ? new TextEncoder().encode(JSON.stringify(value)) : value;
    try {
      return await (bytes ? RQVault.openBytes : RQVault.open)(vault.header, vault.key, store, key, value);
    } catch (e) {
      return { format: 'rafiq-undecodable', version: 1, key, reason: String(e?.message || e) };
    }
  };
  // Rows travel as bytes where they are large: a recording is opened to its JSON bytes and re-sealed from the line's bytes, never re-serialised.
  return {
    readEvent: async id => open('events', id, await readStored('events', id)),
    readEventBytes: async id => open('events', id, await readStored('events', id), true),
    readSide: async key => open('data', key, await readStored('data', key)),
    seal: (store, key, value) => (vault ? RQVault.seal(vault.header, vault.key, store, key, value) : value),
    sealBytes: vault ? (store, key, bytes) => RQVault.sealBytes(vault.header, vault.key, store, key, bytes) : undefined,
    stage: stageRow
  };
}
async function local(m) {
  if (!m.dbName) return null;
  try {
    return storedIo(await openDatabase(m.dbName));
  } catch {
    return null;
  }
}
async function exportJob(m) {
  let skipped = [];
  const here = await local(m);
  for await (const piece of RQBackupStream.produce({
    password: m.password,
    setId: m.setId,
    createdAt: m.createdAt,
    app: m.app,
    state: m.state,
    sideKeys: m.sideKeys,
    verify: m.verify,
    io: { ...vaultIo(m.vault, here), unchanged: () => call('unchanged', []) },
    onProgress: p => {
      if (p.skipped) skipped = p.skipped;
      postMessage({ type: 'progress', value: p });
    }
  }))
    await call('chunk', [piece], [piece.buffer]);
  return { skipped };
}
async function importJob(m) {
  const mushaf = m.mushaf,
    validateStudy = payload => {
      if (payload?.study) {
        if (!mushaf) throw Error('يلزم تحميل بيانات المصحف للتحقق من حزمة السطور.');
        const surah = RQ.surahs.find(s => s.name === payload.surah);
        RQMushaf.validateStudy(mushaf, payload.study, surah?.id, payload.fromAyah, payload.toAyah);
      }
    };
  const here = await local(m);
  return RQBackupStream.read({
    readable: m.file.stream(),
    password: m.password,
    state: m.state,
    io: vaultIo(m.vault, here),
    mushaf,
    reciter: m.reciter || null,
    validateStudy,
    trust: RQTrust,
    stageId: m.stageId,
    onProgress: p => postMessage({ type: 'progress', value: p })
  });
}
// The commit too: one IndexedDB transaction moving rows that are already sealed for their place, through the same encrypted facade the page uses
// (so the account's metadata row is opened and re-sealed inside the transaction, and a vault header changed in another window aborts it). The lock
// policy is checked against what the page saw. The worker is terminated afterwards, which frees everything it held at once (1.0 r2: the commit on
// the page left 90–130 MiB in the page heap until a later collection).
async function commitJob(m) {
  const database = await openDatabase(m.dbName);
  try {
    const facade = RQVaultStorage.wrap(database, m.vault?.header ?? null, m.vault?.key ?? null);
    return await RQStorage.commitStaged(facade, {
      setId: m.setId,
      expected: m.expected,
      moves: m.moves,
      keys: ['adult-access-v1'],
      guard: extras => {
        if (RQ.canonical(RQAccess.validate(extras.get('adult-access-v1'))) !== m.expectedAccess)
          throw Error('تغيّر قفل المساحة؛ أعد فتحها قبل الاستعادة. لم يتغير شيء.');
      },
      build: RQBackupStream.plan(m.summary, m.planOptions),
      onProgress: (i, n) => postMessage({ type: 'progress', value: { i, n } })
    });
  } finally {
    database.close();
  }
}
onmessage = async e => {
  const m = e.data;
  if (m.type === 'reply') {
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.ok) w.ok(m.value);
    else w.no(Object.assign(Error(m.error), { name: m.name || 'Error' }));
    return;
  }
  if (!['export', 'import', 'commit'].includes(m.type)) return;
  try {
    postMessage({ type: 'done', value: await (m.type === 'export' ? exportJob : m.type === 'import' ? importJob : commitJob)(m) });
  } catch (err) {
    postMessage({ type: 'failed', error: String(err?.message || err), name: err?.name || 'Error' });
  }
};
postMessage({ type: 'ready' });
