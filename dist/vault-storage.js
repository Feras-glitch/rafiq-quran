/* Callback-compatible encrypted IndexedDB facade. Crypto callbacks are delivered
   only from active native IDB request events, preserving atomic transactions. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./vault-core.js') : root.RQVault);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQVaultStorage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (V) {
  'use strict';
  const canonical = v => (v === undefined ? 'undefined' : JSON.stringify(v)),
    copy = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  /* Review of build 5 (م11), build 7: rows of more than a megabyte (a recording) are sealed and opened in a worker (vault-worker.js), so the page does not
     freeze while a child's recording is saved, approved or played. The rule, the key and the row format are the same (RQVault.seal/open); the worker
     only does the work. Without a worker (tests, the backup worker, a failure to start one) everything runs here as before. */
  const HEAVY = 1000000;
  let offloadMake = null,
    offloadWorker = null,
    offloadNext = 0;
  const offloadWaiting = new Map();
  function useWorker(make) {
    offloadMake = typeof make === 'function' ? make : null;
  }
  function heavyValue(v) {
    if (!v || typeof v !== 'object') return false;
    for (const o of [v, v.payload])
      if (o && typeof o === 'object') for (const x of Object.values(o)) if (typeof x === 'string' && x.length > HEAVY) return true;
    return false;
  }
  const heavyRow = v => V.isSealed(v) && (v.data?.byteLength || v.data?.length || 0) > HEAVY;
  function offload(op, header, key, store, recordKey, value) {
    if (!offloadWorker) {
      try {
        offloadWorker = offloadMake?.() || null;
      } catch {
        offloadWorker = null;
      }
      if (!offloadWorker) {
        offloadMake = null;
        return null;
      }
      offloadWorker.onmessage = e => {
        const w = offloadWaiting.get(e.data?.id);
        if (!w) return;
        offloadWaiting.delete(e.data.id);
        if (e.data.ok) w.ok(e.data.value);
        else w.no(Error(e.data.message));
      };
      offloadWorker.onerror = () => {
        for (const w of offloadWaiting.values()) w.no(Error('توقف عامل التشفير؛ أعد المحاولة.'));
        offloadWaiting.clear();
        offloadWorker = null;
        offloadMake = null;
      };
    }
    return new Promise((ok, no) => {
      const id = ++offloadNext;
      offloadWaiting.set(id, { ok, no });
      offloadWorker.postMessage({ id, op, header, key, store, recordKey, value });
    });
  }
  function readHeader(raw) {
    return new Promise((ok, no) => {
      const tx = raw.transaction('data'),
        r = tx.objectStore('data').get(V.KEY);
      let value;
      r.onsuccess = () => {
        try {
          value = V.validate(r.result);
        } catch (e) {
          no(e);
        }
      };
      tx.oncomplete = () => ok(value);
      tx.onerror = tx.onabort = () => no(tx.error || Error('تعذر قراءة حماية التخزين.'));
    });
  }
  function wrap(raw, header = null, key = null, provider = globalThis.crypto) {
    header = copy(V.validate(header));
    if (header && !key) throw Error('مفتاح الحساب مغلق.');
    let current = header;
    const facade = {
      name: raw.name,
      version: raw.version,
      objectStoreNames: raw.objectStoreNames,
      close: () => raw.close(),
      get vault() {
        return { header: copy(current), key, raw };
      },
      refreshVault(next) {
        next = copy(V.validate(next));
        if (
          !current ||
          !next ||
          next.accountId !== current.accountId ||
          next.keyId !== current.keyId ||
          next.role !== current.role ||
          next.revision <= current.revision
        )
          throw Error('لا يمكن تبديل مفتاح جلسة مفتوحة.');
        current = next;
      },
      transaction(names, mode = 'readonly') {
        const list = typeof names === 'string' ? [names] : Array.from(names);
        if (list.some(n => !['data', 'events'].includes(n)) || !['readonly', 'readwrite'].includes(mode))
          throw Error('معاملة تخزين غير مدعومة.');
        const native = raw.transaction([...new Set(['data', ...list])], mode),
          data = native.objectStore('data'),
          expected = canonical(current),
          session = copy(current),
          queue = [];
        let work = 0,
          pumping = false,
          ended = false,
          reason = null,
          authChecked = !session,
          authStarted = false;
        const tx = {
          db: facade,
          mode,
          oncomplete: null,
          onabort: null,
          onerror: null,
          get error() {
            return reason || native.error;
          },
          abort() {
            ended = true;
            native.abort();
          },
          objectStore(name) {
            if (!list.includes(name)) throw Error('المخزن خارج المعاملة.');
            const store = native.objectStore(name);
            return {
              name,
              get: key => one(key),
              getAll: () => all(),
              getAllKeys: () => simple('getAllKeys', []),
              put: (value, key) => write('put', value, key),
              add: (value, key) => write('add', value, key),
              getStored: key => simple('get', [key]),
              putStored: (value, key, options) => stored(value, key, options),
              delete: key => {
                if (name === 'data' && key === V.KEY) throw Error('لا يمكن حذف حماية الحساب.');
                return simple('delete', [key]);
              },
              openCursor: () => cursor()
            };
            function decode(value, key) {
              if (!V.isPrivate(name, key) || value === undefined) return value;
              if (!session) {
                if (V.isSealed(value)) throw Error('تغيّرت حماية الحساب؛ أعد الدخول.');
                return value;
              }
              if (offloadMake && heavyRow(value)) {
                const p = offload('open', session, keyObject(), name, key, value);
                if (p) return p;
              }
              return V.open(session, keyObject(), name, key, value, provider);
            }
            function keyObject() {
              if (!key) throw Error('مفتاح الحساب مغلق.');
              return key;
            }
            function deliver(out, value) {
              if (ended) return;
              try {
                out.result = value;
                out.readyState = 'done';
                out.onsuccess?.({ target: out });
              } catch (e) {
                fail(e);
              }
            }
            function settle(out, value) {
              if (value && typeof value.then === 'function') {
                value.then(
                  v =>
                    schedule(() => {
                      deliver(out, v);
                      work--;
                    }),
                  fail
                );
              } else {
                deliver(out, value);
                work--;
              }
            }
            function make() {
              return { result: undefined, error: null, readyState: 'pending', onsuccess: null, onerror: null };
            }
            // A row whose ciphertext no longer authenticates is reported as undecodable instead of aborting the whole read, so one damaged recording cannot lock the account. Only history rows (events, their view rows) are tolerated; the header, policy and settings still fail closed.
            // Review 0.37 P0 #5: side rows (drafts, word timings, home voices) are tolerated too, so one damaged draft cannot lock the account and one damaged voice cannot drop the others; their loaders skip the placeholder.
            function tolerant(recordKey) {
              return (
                name === 'events' ||
                (name === 'data' &&
                  typeof recordKey === 'string' &&
                  ['event-view:', 'draft:', 'manual-timing:', 'voice:'].some(p => recordKey.startsWith(p)))
              );
            }
            function undecodable(recordKey, e) {
              return { format: 'rafiq-undecodable', version: 1, key: recordKey, reason: String(e?.message || e) };
            }
            function one(recordKey) {
              const out = make();
              work++;
              schedule(() => {
                const r = store.get(recordKey);
                r.onerror = () => fail(r.error);
                r.onsuccess = () => {
                  try {
                    let v = decode(r.result, recordKey);
                    if (tolerant(recordKey) && v && typeof v.then === 'function') v = v.catch(e => undecodable(recordKey, e));
                    settle(out, v);
                  } catch (e) {
                    fail(e);
                  }
                };
              });
              return out;
            }

            function simple(method, args) {
              const out = make();
              work++;
              schedule(() => {
                let r;
                try {
                  r = store[method](...args);
                } catch (e) {
                  fail(e);
                  return;
                }
                r.onerror = () => fail(r.error);
                r.onsuccess = () => {
                  deliver(out, r.result);
                  work--;
                };
              });
              return out;
            }
            // A sealed history is decoded one cursor row at a time. Retain the final
            // logical records only, instead of all ciphertext rows plus a second keys array.
            function all() {
              const out = make();
              work++;
              schedule(() => {
                if (!session) {
                  const r = store.getAll();
                  r.onerror = () => fail(r.error);
                  r.onsuccess = () => {
                    try {
                      if (r.result.some(V.isSealed)) throw Error('تغيّرت حماية الحساب؛ أعد الدخول.');
                      deliver(out, r.result);
                      work--;
                    } catch (e) {
                      fail(e);
                    }
                  };
                  return;
                }
                const decoded = [],
                  r = store.openCursor();
                r.onerror = () => fail(r.error);
                r.onsuccess = () => {
                  const c = r.result;
                  if (!c) {
                    deliver(out, decoded);
                    work--;
                    return;
                  }
                  let value;
                  try {
                    value = decode(c.value, c.key);
                  } catch (e) {
                    fail(e);
                    return;
                  }
                  const key = c.key;
                  Promise.resolve(value)
                    .catch(e => {
                      if (tolerant(key)) return undecodable(key, e);
                      throw e;
                    })
                    .then(
                      v =>
                        schedule(() => {
                          decoded.push(v);
                          c.continue();
                        }),
                      fail
                    );
                };
              });
              return out;
            }

            // 1.0 r2 (A13): a row already sealed for exactly this store and key (by the backup worker) is stored as it is, and read back as stored, so a
            // 12 MiB recording is not decrypted, copied and re-encrypted on the page's thread. A private row must be sealed for this place (its additional
            // data binds store and key, so it opens nowhere else); the only plain rows accepted are stage: containers, which hold sealed rows.
            function stored(value, given, { add = false } = {}) {
              if (mode !== 'readwrite') throw Error('المعاملة للقراءة فقط.');
              const out = make(),
                recordKey = name === 'events' ? value?.id : given;
              if (typeof recordKey !== 'string' || recordKey === V.KEY) throw Error('مفتاح صف غير صالح.');
              if (V.isPrivate(name, recordKey)) {
                if (session && (!V.isSealed(value) || value.key !== recordKey || (name === 'events' && value.id !== recordKey)))
                  throw Error('صف مختوم لا يطابق مكانه؛ لم يُحفظ.');
              } else if (!(name === 'data' && recordKey.startsWith('stage:')))
                throw Error('مسار التخزين المختوم للصفوف الخاصة ومجمّعات الاستعادة فقط.');
              work++;
              schedule(() => {
                let r;
                try {
                  r = name === 'events' ? store[add ? 'add' : 'put'](value) : store[add ? 'add' : 'put'](value, given);
                } catch (e) {
                  fail(e);
                  return;
                }
                r.onerror = () => fail(r.error);
                r.onsuccess = () => {
                  deliver(out, r.result);
                  work--;
                };
              });
              pump();
              return out;
            }
            function write(method, value, given) {
              if (mode !== 'readwrite') throw Error('المعاملة للقراءة فقط.');
              const out = make(),
                recordKey = name === 'events' ? value?.id : given;
              if (typeof recordKey !== 'string') throw Error('مفتاح صف غير صالح.');
              if (!V.isPrivate(name, recordKey) && recordKey === V.KEY) throw Error('تغيير مفتاح التخزين يحتاج مسار الحماية المخصص.');
              work++;
              const away = !!(offloadMake && session && V.isPrivate(name, recordKey) && heavyValue(value)),
                snapshot = away ? null : copy(value); /* handed to the worker, the row is copied by postMessage at this moment */
              let promise;
              try {
                promise = away ? offload('seal', session, keyObject(), name, recordKey, value) : null;
                if (!promise)
                  promise =
                    session && V.isPrivate(name, recordKey)
                      ? V.seal(session, keyObject(), name, recordKey, snapshot ?? copy(value), provider)
                      : (snapshot ?? copy(value));
              } catch (e) {
                fail(e);
                return out;
              }
              Promise.resolve(promise).then(
                boxed =>
                  schedule(() => {
                    let r;
                    try {
                      r = given === undefined ? store[method](boxed) : store[method](boxed, given);
                    } catch (e) {
                      fail(e);
                      return;
                    }
                    r.onerror = () => fail(r.error);
                    r.onsuccess = () => {
                      deliver(out, r.result);
                      work--;
                    };
                  }),
                fail
              );
              pump();
              return out;
            }
            function cursor() {
              const out = make();
              work++;
              schedule(() => {
                const r = store.openCursor();
                r.onerror = () => fail(r.error);
                r.onsuccess = () => {
                  const c = r.result;
                  if (!c) {
                    deliver(out, null);
                    work--;
                    return;
                  }
                  let value;
                  try {
                    value = decode(c.value, c.key);
                  } catch (e) {
                    fail(e);
                    return;
                  }
                  Promise.resolve(value).then(
                    decoded =>
                      schedule(() => {
                        let continued = false;
                        deliver(out, {
                          key: c.key,
                          primaryKey: c.primaryKey,
                          value: decoded,
                          continue(...args) {
                            if (continued) throw Error('استُخدم المؤشر مرتين.');
                            continued = true;
                            c.continue(...args);
                          }
                        });
                        if (!continued) work--;
                      }),
                    fail
                  );
                };
              });
              return out;
            }
          }
        };
        function fail(error) {
          if (ended) return;
          reason = error || Error('فشلت معاملة التشفير؛ لم نحفظ جزءًا منها.');
          ended = true;
          try {
            native.abort();
          } catch {}
        }
        function schedule(fn) {
          if (ended) return;
          queue.push(fn);
          pump();
        }
        function pump() {
          if (ended || pumping || (!work && !queue.length)) return;
          pumping = true;
          let r;
          try {
            r = data.get(V.KEY);
          } catch (e) {
            fail(e);
            return;
          }
          r.onerror = () => fail(r.error);
          r.onsuccess = () => {
            pumping = false;
            if (ended) return;
            try {
              if (canonical(V.validate(r.result)) !== expected) throw Error('تغيّرت حماية التخزين في نافذة أخرى؛ أعد الدخول.');
              if (!authChecked) {
                if (!authStarted) {
                  authStarted = true;
                  V.verifyHeader(session, key, provider).then(() => {
                    authChecked = true;
                    pump();
                  }, fail);
                }
                pump();
                return;
              }
              const tasks = queue.splice(0);
              for (const fn of tasks) {
                if (ended) break;
                fn();
              }
              pump();
            } catch (e) {
              fail(e);
            }
          };
        }
        native.oncomplete = () => {
          ended = true;
          tx.oncomplete?.({ target: tx });
        };
        native.onabort = () => {
          ended = true;
          tx.onabort?.({ target: tx });
        };
        native.onerror = () => {
          reason = reason || native.error;
          tx.onerror?.({ target: tx });
        };
        return tx;
      }
    };
    return facade;
  }
  // extra: rows written in the same transaction as the header (review 0.37 L3: the recovery code and the header used to commit separately).
  async function commitHeader(raw, expected, next, expectedPolicy, nextPolicy, { active = () => true, extra = [] } = {}) {
    const putExtra = store => {
      for (const row of extra) {
        if (!row || typeof row.key !== 'string' || row.key === V.KEY || row.key === 'adult-access-v1')
          throw Error('صف إضافي غير مسموح مع الحماية.');
        store.put(row.value, row.key);
      }
    };
    V.validate(next);
    return new Promise((ok, no) => {
      const tx = raw.transaction('data', 'readwrite'),
        store = tx.objectStore('data'),
        r = store.get(V.KEY);
      let why;
      r.onsuccess = () => {
        try {
          if (!active()) throw Error('أُلغيت محاولة تغيير الحماية.');
          if (canonical(V.validate(r.result)) !== canonical(expected)) throw Error('تغيّرت حماية الحساب؛ أعد المحاولة.');
          if (expectedPolicy !== undefined) {
            const p = store.get('adult-access-v1');
            p.onsuccess = () => {
              if (!active()) {
                why = Error('أُلغيت محاولة تغيير الحماية.');
                tx.abort();
                return;
              }
              if (canonical(p.result) !== canonical(expectedPolicy)) {
                why = Error('تغيّرت كلمة الحساب؛ أعد المحاولة.');
                tx.abort();
                return;
              }
              store.put(next, V.KEY);
              store.put(nextPolicy, 'adult-access-v1');
              try {
                putExtra(store);
              } catch (e) {
                why = e;
                tx.abort();
              }
            };
          } else {
            store.put(next, V.KEY);
            putExtra(store);
          }
        } catch (e) {
          why = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => ok(next);
      tx.onerror = tx.onabort = () => no(why || tx.error || Error('لم تُحفظ حماية الحساب.'));
    });
  }
  async function migrate(raw, header, key, { provider = globalThis.crypto, active = () => true, onProgress = () => {} } = {}) {
    V.validate(header);
    await V.verifyHeader(header, key, provider);
    if (header.state === 'ready') return header;
    let done = 0;
    for (const name of ['data', 'events']) {
      let after;
      while (true) {
        if (!active()) throw Error('توقف الترحيل مؤقتًا. أعد الدخول لاستكماله؛ الصفوف المحفوظة باقية.');
        const row = await new Promise((ok, no) => {
          const tx = raw.transaction(name),
            r = tx
              .objectStore(name)
              .openCursor(after !== undefined && typeof IDBKeyRange !== 'undefined' ? IDBKeyRange.lowerBound(after, true) : undefined);
          r.onsuccess = () => {
            const c = r.result;
            if (!c) {
              ok(null);
              return;
            }
            if (after !== undefined && String(c.key) <= String(after)) {
              c.continue();
              return;
            }
            if (!V.isPrivate(name, c.key)) {
              c.continue();
              return;
            }
            ok({ key: c.key, value: c.value });
          };
          tx.onerror = () => no(tx.error);
        });
        if (!row) break;
        after = row.key;
        if (V.isSealed(row.value)) {
          await V.open(header, key, name, row.key, row.value, provider);
          done++;
          onProgress(done);
          continue;
        }
        const sealed = await V.seal(header, key, name, row.key, row.value, provider),
          opened = await V.open(header, key, name, row.key, sealed, provider);
        if (canonical(opened) !== canonical(row.value)) throw Error('لم تتطابق نتيجة الترحيل؛ لم نستبدل الصف.');
        if (!active()) throw Error('توقف الترحيل قبل الحفظ؛ أعد الدخول.');
        await new Promise((ok, no) => {
          const tx = raw.transaction([...new Set(['data', name])], 'readwrite'),
            s = tx.objectStore(name),
            h = tx.objectStore('data').get(V.KEY),
            r = s.get(row.key);
          let left = 2,
            why;
          h.onsuccess = r.onsuccess = () => {
            if (--left) return;
            if (!active() || canonical(V.validate(h.result)) !== canonical(header) || canonical(r.result) !== canonical(row.value)) {
              why = Error('تغيّر سجل أثناء الترحيل؛ أعد الدخول لاستكماله.');
              tx.abort();
              return;
            }
            s.put(sealed, ...(name === 'events' ? [] : [row.key]));
          };
          tx.oncomplete = ok;
          tx.onerror = tx.onabort = () => no(why || tx.error || Error('توقف حفظ الصف المشفر.'));
        });
        done++;
        onProgress(done);
      }
    }
    if (!active()) throw Error('توقف الترحيل قبل الإكمال؛ أعد الدخول.');
    const next = await V.complete(header, key, provider);
    await commitHeader(raw, header, next, undefined, undefined, { active });
    return next;
  }
  return { readHeader, wrap, commitHeader, migrate, useWorker };
});
