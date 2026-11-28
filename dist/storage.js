/* IndexedDB v2: immutable event rows, small state metadata, atomic sidecars. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./core.js') : root.RQ);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQStorage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RQ) {
  'use strict';
  const VERSION = 2,
    DATABASE_VERSION = 3,
    EVENTS = 'events',
    snapshots = new WeakMap(),
    viewSnapshots = new WeakSet(),
    viewRecords = new WeakMap(),
    VIEW = 'event-view:',
    QUARANTINE = 'quarantine:',
    AUDIO_FIELDS = ['audio', 'referenceAudio', 'teacherAudio'];
  // Side rows that travel with a full backup: drafts, manual word timings and home voices (review 0.37 P0 #3: voice: was missing here).
  const SIDE_PREFIXES = Object.freeze([
      'draft:',
      'manual-timing:',
      'voice:',
      'reciter-word-timing:',
      'awsi-child:'
    ]) /* Awsi word timing and children's segmentations travel in the backup (A11) */,
    sideKey = k => typeof k === 'string' && SIDE_PREFIXES.some(p => k.startsWith(p));
  const failure = () => Error('تعذر قراءة السجل المحلي كاملًا؛ لم نغيّر بياناتك. أعد فتح التطبيق، ولا تمسح بياناته.');
  function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  // These references are local view data only; exchange validation still requires audio bytes.
  function head(event) {
    const payload = { ...event.payload };
    for (const field of AUDIO_FIELDS)
      if (typeof payload[field] === 'string') payload[field] = { format: 'rafiq-local-audio', field, chars: payload[field].length };
    return { ...event, payload };
  }
  function register(owner, event) {
    const probe = { ...event, payload: { ...event.payload } };
    for (const field of AUDIO_FIELDS)
      if (probe.payload[field] !== undefined) {
        const ref = probe.payload[field];
        if (
          !ref ||
          ref.format !== 'rafiq-local-audio' ||
          ref.field !== field ||
          Object.keys(ref).length !== 3 ||
          !Number.isSafeInteger(ref.chars) ||
          ref.chars < 1 ||
          ref.chars > Math.ceil((RQ.AUDIO_LIMIT * 4) / 3) + 200
        )
          throw failure();
        /* build 19: a recording whose sound was removed keeps its stand-in, which the rules require beside the marker */
        probe.payload[field] = field === 'audio' && probe.pruned !== undefined ? RQ.PRUNED_AUDIO : 'data:audio/wav;base64,AAAA';
      }
    RQ.validateEvent(probe);
    freeze(event);
    viewRecords.set(event, owner);
    return event;
  }
  function projectState(database, state) {
    const events = state.events.map(e => (viewRecords.get(e) === database ? e : register(database, head(e)))),
      result = { ...state, events };
    freeze(result);
    snapshots.set(events, database);
    viewSnapshots.add(events);
    return result;
  }
  function project(database, state) {
    if (snapshots.get(state.events) !== database) throw Error('لقطة السجل غير مرتبطة بهذه الجلسة.');
    return projectState(database, state);
  }

  async function resolveEvent(database, event) {
    if (!event) return event;
    if (!viewRecords.has(event)) {
      RQ.validateEvent(event);
      return event;
    }
    if (viewRecords.get(event) !== database) throw Error('مرجع التسجيل يخص جلسة حساب أخرى.');
    return new Promise((ok, no) => {
      const tx = database.transaction(EVENTS),
        r = tx.objectStore(EVENTS).get(event.id);
      let value, reason;
      r.onsuccess = () => {
        try {
          value = r.result;
          if (value?.format === 'rafiq-undecodable')
            throw Error('تلف تشفير هذا التسجيل على الجهاز فلا يمكن تشغيله؛ بقي محفوظًا كما هو ولم يُحذف.');
          RQ.validateEvent(value);
          if (!RQ.equal(head(value), event)) throw Error('تغيّر التسجيل؛ أعد فتح الحساب قبل الاستماع أو التصدير.');
        } catch (e) {
          reason = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => ok(freeze(value));
      tx.onabort = tx.onerror = () => no(reason || tx.error || failure());
    });
  }

  function eventSize(event) {
    let n = JSON.stringify(event).length;
    if (viewRecords.has(event))
      for (const field of AUDIO_FIELDS) {
        const ref = event.payload[field];
        if (ref?.format === 'rafiq-local-audio') n += ref.chars + 2 - JSON.stringify(ref).length;
      }
    return n;
  }

  function split(next, previous = [], removable = null) {
    const state = RQ.migrate(next),
      old = new Map(previous.map(e => [e.id, e])),
      seen = new Set(),
      fresh = [];
    if (old.size !== previous.length) throw failure();
    for (const event of state.events) {
      if (seen.has(event.id)) throw failure();
      seen.add(event.id);
      const saved = old.get(event.id);
      if (saved) {
        if (saved !== event && !RQ.equal(saved, event)) throw Error('لا يمكن تعديل تسجيل أو تقييم محفوظ؛ أضف سجلًا جديدًا.');
      } else {
        RQ.validateEvent(event);
        fresh.push(event);
      }
    }
    if ([...old.keys()].some(id => !seen.has(id) && !removable?.has(id))) throw Error('لا يمكن حذف سجل محفوظ أثناء تحديث الإعدادات.');
    const { events, ...metadata } = state;
    return { metadata: { ...metadata, storageVersion: VERSION, eventIds: events.map(e => e.id) }, fresh, state };
  }
  function hydrate(metadata, events) {
    if (!metadata || metadata.storageVersion !== VERSION || !Array.isArray(metadata.eventIds) || Object.hasOwn(metadata, 'events'))
      throw failure();
    const ids = new Set(metadata.eventIds),
      actual = new Set(events.map(e => e.id));
    if (
      ids.size !== metadata.eventIds.length ||
      actual.size !== events.length ||
      ids.size !== actual.size ||
      [...ids].some(id => !actual.has(id))
    )
      throw failure();
    return RQ.migrate({ ...metadata, events });
  }
  function open(indexedDB, name = RQ.APP, { blocked = () => {}, changed = () => {} } = {}) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name, DATABASE_VERSION);
      let reason;
      request.onblocked = () => blocked();
      request.onupgradeneeded = () => {
        const database = request.result,
          tx = request.transaction;
        try {
          const data = database.objectStoreNames.contains('data') ? tx.objectStore('data') : database.createObjectStore('data');
          if (database.objectStoreNames.contains(EVENTS)) return;
          const events = database.createObjectStore(EVENTS, { keyPath: 'id' }),
            read = data.get('state');
          read.onsuccess = () => {
            try {
              const result = split(read.result);
              for (const event of result.fresh) events.add(event);
              data.put(result.metadata, 'state');
            } catch (error) {
              reason = error;
              tx.abort();
            }
          };
        } catch (error) {
          reason = error;
          tx.abort();
        }
      };
      request.onerror = () => reject(reason || request.error || failure());
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          changed();
        };
        resolve(database);
      };
    });
  }
  function collect(tx, options, done, fail) {
    const guard = fn => () => {
      try {
        fn();
      } catch (error) {
        fail(error);
      }
    };
    const data = tx.objectStore('data'),
      eventStore = tx.objectStore(EVENTS),
      extras = new Map(),
      rows = [],
      skipped = [];
    rows.skippedEvents = skipped;
    let metadata,
      events,
      keys,
      orphans = [],
      pending = 2 + (options.keys || []).length;
    // Kept ciphertext of a quarantined row lives outside the index; a full (non-view) read leaves it out, and any other undecodable row still fails closed.
    // A backup or restore (rows mode) is not blocked by one recording whose ciphertext no longer opens: it is left out, moved to quarantine with its ciphertext kept when the transaction can write, and reported as rows.skippedEvents.
    function skipKept(list) {
      const ids = new Set(metadata?.eventIds || []),
        out = [],
        bad = [];
      for (const v of list) {
        if (v?.format === 'rafiq-undecodable') {
          if (ids.has(v.key)) bad.push(v);
          continue;
        }
        out.push(v);
      }
      if (bad.length) {
        if (!options.rows) throw Error(bad[0].reason || failure().message);
        const drop = new Set(bad.map(v => v.key));
        metadata = { ...metadata, eventIds: metadata.eventIds.filter(id => !drop.has(id)) };
        skipped.push(...drop);
        if (options.writable) {
          for (const v of bad) {
            data.put(
              {
                format: 'rafiq-quarantine',
                version: 1,
                id: v.key,
                reason: String(v.reason || 'تعذر فك التشفير.'),
                quarantinedAt: new Date().toISOString(),
                kept: true,
                row: null
              },
              QUARANTINE + v.key
            );
            data.delete(VIEW + v.key);
          }
          data.put(metadata, 'state');
        }
      }
      return out;
    }
    function finish(reused = false) {
      if (!options.view && !reused && !options.cache) events = skipKept(events);
      const state = hydrate(metadata, events);
      if (reused) state.events = events;
      freeze(state);
      if (options.rows) {
        const row = rows.find(r => r.key === 'state');
        if (row) row.value = state;
        else throw failure();
      }
      done(state, extras, rows, reused);
    }
    // A damaged history row (undecodable, missing or failing validation) is moved to a quarantine row and dropped from the index instead of locking the account; the rest of the record stays readable and exportable. Quarantined rows are listed by quarantined().
    function readEvents() {
      if (!options.view) {
        const r = eventStore.getAll();
        r.onsuccess = guard(() => {
          events = skipKept(r.result);
          finish();
        });
        return;
      }
      events = [];
      const quarantined = [];
      let index = 0;
      function viewOk(row, id) {
        return row && row.format === 'rafiq-event-view' && row.version === 1 && row.event?.id === id && Object.keys(row).length === 3;
      } // An undecodable (still encrypted) row keeps its ciphertext in the events store, outside the index, and is retried on every later open (review 0.37 P0 #4); a row that decodes but fails validation is copied whole into the quarantine row.
      function quarantine(id, row, reason) {
        if (!options.writable) throw failure();
        const keep = row?.format === 'rafiq-undecodable';
        data.put(
          {
            format: 'rafiq-quarantine',
            version: 1,
            id,
            reason: String(reason?.message || reason),
            quarantinedAt: new Date().toISOString(),
            kept: keep,
            row: row === undefined || keep ? null : row
          },
          QUARANTINE + id
        );
        if (!keep) eventStore.delete(id);
        data.delete(VIEW + id);
        quarantined.push(id);
      }
      const adopted = [];
      function done() {
        const pendingOrphans = orphans.filter(id => !quarantined.includes(id));
        function step() {
          if (!pendingOrphans.length) {
            finalize();
            return;
          }
          const id = pendingOrphans.shift(),
            o = eventStore.get(id);
          o.onsuccess = guard(() => {
            const v = o.result;
            if (v?.format === 'rafiq-undecodable') {
              if (!options.writable) throw failure();
              const q = data.get(QUARANTINE + id);
              q.onsuccess = guard(() => {
                if (!q.result)
                  data.put(
                    {
                      format: 'rafiq-quarantine',
                      version: 1,
                      id,
                      reason: String(v.reason || 'تعذر فك التشفير.'),
                      quarantinedAt: new Date().toISOString(),
                      kept: true,
                      row: null
                    },
                    QUARANTINE + id
                  );
                step();
              });
              return;
            }
            let event = null;
            try {
              RQ.validateEvent(v);
              if (v.id !== id) throw failure();
              event = register(options.owner, head(v));
            } catch {
              event = null;
            }
            if (event && (metadata.deletedStudents || []).includes(event.studentId)) {
              if (!options.writable) throw failure();
              eventStore.delete(id);
              data.delete(QUARANTINE + id);
              data.delete(VIEW + id);
              quarantined.push(id);
              step();
              return;
            }
            if (event && !(metadata.students || []).some(s => s.id === event.studentId)) {
              quarantine(id, v, 'سجل لطفل ليس على هذا الجهاز.');
              step();
              return;
            }
            /* N44-02: even when an old tombstone fell out of the list, a recovered row without its child never re-enters the index */ if (
              event
            ) {
              if (!options.writable) throw failure();
              data.put({ format: 'rafiq-event-view', version: 1, event }, VIEW + id);
              data.delete(QUARANTINE + id);
              events.push(event);
              adopted.push(id);
            } else quarantine(id, v, 'سجل خارج الفهرس.');
            step();
          });
        }
        step();
      }
      function finalize() {
        if (quarantined.length || orphans.length) {
          const bad = new Set(quarantined);
          metadata = { ...metadata, eventIds: [...metadata.eventIds.filter(id => !bad.has(id)), ...adopted] };
          data.put(metadata, 'state');
        }
        finish();
      } // N45-01 (0.46): an indexed record whose child is not on this device (0.44 could save one for a deleted child with a long id) is moved to quarantine on the next writable open,
      // whole and recoverable, and leaves the index in the same transaction. Same owner rule as new records and recovered rows; nothing is reassigned or silently erased.
      const ownedHere = e => (metadata.students || []).some(s => s.id === e.studentId),
        notHere = 'سجل لطفل ليس على هذا الجهاز.';
      function orphaned(id, original) {
        if (original !== undefined) {
          quarantine(id, original, notHere);
          next();
          return;
        }
        const o = eventStore.get(id);
        o.onsuccess = guard(() => {
          quarantine(id, o.result, notHere);
          next();
        });
      }
      /* Build 18 (fresh review of 1.0): the view rows are asked for up to AHEAD at a time. A year of three children is about 23,000 rows; read one
         after another they took 7.5 s to open the account on a desktop, about four times that on a phone. Each row is still handled in the order of
         the index, exactly as before (adopted, quarantined, rebuilt from its original); only the reading runs ahead of the handling. */
      const AHEAD = 48,
        ahead = new Map();
      let asked = 0,
        waiting = -1;
      function prefetch() {
        while (asked < metadata.eventIds.length && asked - index < AHEAD) {
          const pos = asked++,
            slot = { done: false, row: undefined },
            r = data.get(VIEW + metadata.eventIds[pos]);
          ahead.set(pos, slot);
          r.onsuccess = guard(() => {
            slot.done = true;
            slot.row = r.result;
            if (waiting === pos) {
              waiting = -1;
              handle();
            }
          });
        }
      }
      function next() {
        if (index === metadata.eventIds.length) {
          done();
          return;
        }
        prefetch();
        if (ahead.get(index).done) handle();
        else waiting = index;
      }
      function handle() {
        const id = metadata.eventIds[index],
          row = ahead.get(index).row;
        ahead.delete(index++);
        if (row !== undefined && viewOk(row, id)) {
          let event;
          try {
            event = register(options.owner, row.event);
          } catch {
            event = null;
          }
          if (event && !ownedHere(event)) {
            orphaned(id);
            return;
          }
          if (event) {
            events.push(event);
            next();
            return;
          }
        }
        const original = eventStore.get(id);
        original.onsuccess = guard(() => {
          let event;
          try {
            if (original.result === undefined || original.result?.format === 'rafiq-undecodable')
              throw Error(original.result?.reason || 'السجل مفقود.');
            RQ.validateEvent(original.result);
            if (original.result.id !== id) throw failure();
            event = register(options.owner, head(original.result));
          } catch (e) {
            quarantine(id, original.result, e);
            next();
            return;
          }
          if (!ownedHere(event)) {
            orphaned(id, original.result);
            return;
          }
          data.put({ format: 'rafiq-event-view', version: 1, event }, VIEW + id);
          events.push(event);
          next();
        });
      }
      next();
    }
    function ready() {
      if (--pending !== 0) return;
      if (options.cache || options.view) {
        if (!metadata || metadata.storageVersion !== VERSION || !Array.isArray(metadata.eventIds) || Object.hasOwn(metadata, 'events'))
          throw failure();
        const expected = new Set(metadata.eventIds),
          actual = new Set(keys),
          consistent =
            expected.size === metadata.eventIds.length &&
            actual.size === keys.length &&
            expected.size === actual.size &&
            [...expected].every(id => actual.has(id));
        if (!consistent && !(options.view && !options.cache && options.writable)) throw failure();
        if (!consistent) {
          orphans = keys.filter(id => !expected.has(id));
        }
        if (
          options.cache &&
          snapshots.get(options.cache) === options.owner &&
          viewSnapshots.has(options.cache) === !!options.view &&
          options.cache.length === metadata.eventIds.length &&
          options.cache.every((e, i) => e.id === metadata.eventIds[i])
        ) {
          events = options.cache;
          finish(true);
        } else readEvents();
      } else finish();
    }
    const er = options.cache || options.view ? eventStore.getAllKeys() : eventStore.getAll();
    er.onsuccess = guard(() => {
      if (options.cache || options.view) keys = er.result;
      else events = er.result;
      ready();
    });
    if (options.rows) {
      const r = data.getAllKeys();
      r.onsuccess = guard(() => {
        const selected = r.result.filter(key => key === 'state' || sideKey(key));
        let left = selected.length;
        if (!left) {
          ready();
          return;
        }
        for (const key of selected) {
          const row = data.get(key);
          row.onsuccess = guard(() => {
            if (key === 'state') metadata = row.result;
            if (row.result?.format !== 'rafiq-undecodable') rows.push({ key, value: row.result });
            if (!--left) ready();
          });
        }
      });
    } else {
      const r = data.get('state');
      r.onsuccess = guard(() => {
        metadata = r.result;
        ready();
      });
    }
    for (const key of options.keys || []) {
      const r = data.get(key);
      r.onsuccess = guard(() => {
        extras.set(key, r.result);
        ready();
      });
    }
  }

  function transaction(database, mode, options, mutate) {
    options = { ...options, view: !options.rows && (!!options.view || viewSnapshots.has(options.cache)) };
    return new Promise((resolve, reject) => {
      let tx, result, reason;
      const cancelled = () => Object.assign(Error('أُلغيت العملية قبل اكتمال الحفظ.'), { name: 'AbortError' });
      if (options.signal?.aborted) {
        reject(cancelled());
        return;
      }
      try {
        tx = database.transaction(['data', EVENTS], mode);
      } catch (error) {
        reject(error);
        return;
      }
      const fail = error => {
        reason = reason || error;
        try {
          tx.abort();
        } catch {}
      };
      const onCancel = () => fail(cancelled()),
        cleanup = () => options.signal?.removeEventListener('abort', onCancel);
      options.signal?.addEventListener('abort', onCancel, { once: true });
      tx.oncomplete = () => {
        cleanup();
        const current =
          mode === 'readonly' && options.rows ? result?.find(row => row.key === 'state')?.value : options.settings ? result?.state : result;
        if (current?.events) {
          freeze(current);
          snapshots.set(current.events, tx.db || database);
          if (options.view) viewSnapshots.add(current.events);
        }
        resolve(result);
      };
      tx.onerror = () => {
        cleanup();
        reject(reason || tx.error || failure());
      };
      tx.onabort = () => {
        cleanup();
        reject(reason || tx.error || failure());
      };
      // All reads and writes stay in the same active IDB transaction.
      try {
        collect(
          tx,
          { ...options, owner: tx.db || database, writable: mode === 'readwrite' },
          (current, extras, rows, reused) => {
            if (!mutate) {
              result = options.rows ? rows : current;
              return;
            }
            let plan = mutate(current, extras, rows);
            if (!plan || typeof plan.then === 'function') throw Error('يجب إتمام الحفظ في معاملة واحدة.');
            if (options.settings) {
              if (
                !Array.isArray(plan.next.events) ||
                plan.next.events.length !== current.events.length ||
                plan.next.events.some((e, i) => e !== current.events[i]) ||
                plan.writes?.length ||
                plan.deletes?.length
              )
                throw Error('مسار الإعدادات لا يعدّل السجلات أو المسودات.');
              for (const student of plan.next.students) RQ.validateStudent(student);
            }
            // A09 (0.43): the only path that removes saved records is an explicit purge of one child, chosen by an adult; every removed record must belong to that child.
            let removable = null;
            if (options.purge !== undefined) {
              if (typeof options.purge !== 'string' || !options.purge || !Array.isArray(plan.removed)) throw failure();
              const byId = new Map(current.events.map(e => [e.id, e]));
              for (const id of plan.removed) if (byId.get(id)?.studentId !== options.purge) throw Error('الحذف يخص ملف طفل واحد فقط.');
              removable = new Set(plan.removed);
              plan = {
                ...plan,
                next: { ...plan.next, deletedStudents: [...new Set([...(plan.next.deletedStudents || []), options.purge])] }
              };
              if (plan.next.students.some(s => s.id === options.purge) || plan.next.events.some(e => e.studentId === options.purge))
                throw Error('بقي من ملف الطفل شيء؛ أُلغي الحذف.');
            } else if (plan.removed?.length) throw failure();
            const next = split(plan.next, current.events, removable),
              data = tx.objectStore('data'),
              events = tx.objectStore(EVENTS);
            for (const id of removable || []) {
              events.delete(id);
              data.delete(VIEW + id);
              data.delete(QUARANTINE + id);
            }
            // N43-02 (0.44): the child's word timings are keyed by its id; they go with it in the same transaction, or a later backup would refer to deleted recordings.
            if (options.purge !== undefined) {
              const prefix = 'manual-timing:' + options.purge + ':',
                childPrefix = 'awsi-child:' + options.purge + ':' /* the deleted child's own Awsi segmentations */,
                keys = data.getAllKeys();
              keys.onsuccess = () => {
                for (const k of keys.result || []) {
                  if (typeof k !== 'string') continue;
                  if (k.startsWith(prefix) || k.startsWith(childPrefix)) data.delete(k);
                  else if (k.startsWith(QUARANTINE)) {
                    const q = data.get(k);
                    q.onsuccess = () => {
                      if (q.result?.row?.studentId === options.purge) {
                        data.delete(k);
                        events.delete(k.slice(QUARANTINE.length));
                      }
                    };
                  }
                }
              };
            }
            // N43-04/N44-01/N44-02 (0.45): a new record is accepted only when its child is in the final, normalized state of this same transaction.
            // A late save for a deleted child is refused whatever its id length; a deliberate restore that brings the child back with its records is accepted.
            {
              const owners = new Set(next.state.students.map(s => s.id));
              for (const e of next.fresh)
                if (!owners.has(e.studentId)) throw Error('حُذف ملف هذا الطفل أو لم يعد على هذا الجهاز؛ لم يُحفظ السجل.');
            }
            for (const event of next.fresh) {
              events.add(event);
              data.put({ format: 'rafiq-event-view', version: 1, event: head(event) }, VIEW + event.id);
            }
            data.put(next.metadata, 'state');
            for (const row of plan.writes || []) {
              if (!sideKey(row.key)) throw failure();
              data.add(row.value, row.key);
            }
            for (const key of plan.deletes || []) {
              /* build 6 (م3): a child's kept partial recording («partial:») goes with its draft */
              if (typeof key !== 'string' || !(key.startsWith('draft:') || key.startsWith('partial:'))) throw failure();
              if (options.purge !== undefined && key !== 'draft:' + options.purge && key !== 'partial:' + options.purge) throw failure();
              data.delete(key);
            }
            const resultState = options.view ? projectState(tx.db || database, next.state) : next.state;
            result = options.settings ? { state: { ...resultState, events: current.events }, reusedEvents: reused } : resultState;
          },
          fail
        );
      } catch (error) {
        fail(error);
      }
    });
  }
  const read = database => transaction(database, 'readonly', {}, null);
  function quarantined(database) {
    return new Promise((ok, no) => {
      const tx = database.transaction('data'),
        data = tx.objectStore('data'),
        out = [];
      let reason;
      const r = data.getAllKeys();
      r.onsuccess = () => {
        try {
          const keys = r.result.filter(k => typeof k === 'string' && k.startsWith(QUARANTINE));
          let left = keys.length;
          if (!left) return;
          for (const key of keys) {
            const g = data.get(key);
            g.onsuccess = () => {
              try {
                const v = g.result;
                out.push({
                  id: key.slice(QUARANTINE.length),
                  reason: v?.reason || '',
                  quarantinedAt: v?.quarantinedAt || '',
                  row: v?.row ?? null
                });
              } catch (e) {
                reason = e;
              }
            };
          }
        } catch (e) {
          reason = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => (reason ? no(reason) : ok(out));
      tx.onerror = tx.onabort = () => no(reason || tx.error || failure());
    });
  }
  const readView = database => transaction(database, 'readwrite', { view: true }, null);
  const rows = database => transaction(database, 'readonly', { rows: true }, null);
  const change = (database, mutate, options = {}) => transaction(database, 'readwrite', options, mutate);
  const settings = (database, cache, mutate, options = {}) =>
    transaction(database, 'readwrite', { ...options, cache, settings: true }, mutate);
  const purge = (database, studentId, mutate, options = {}) => transaction(database, 'readwrite', { ...options, purge: studentId }, mutate);
  // 1.0 (A13): the streaming backup reads and writes one row at a time in short transactions, so neither export nor restore holds the whole history.
  // A restore stages each new row (encrypted by the vault like any private row) under stage:<setId>:, then commitStaged moves them all in ONE transaction:
  // it fails as a whole, and leaves the staged rows for cleanupStaged, if anything changed since the preview or any row does not validate.
  const STAGE = 'stage:',
    idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(s);
  function small(database, mode, stores, run, signal) {
    return new Promise((ok, no) => {
      let tx, out, reason;
      if (signal?.aborted) {
        no(Object.assign(Error('أُلغيت العملية؛ لم يتغير شيء.'), { name: 'AbortError' }));
        return;
      }
      try {
        tx = database.transaction(stores, mode);
      } catch (e) {
        no(e);
        return;
      }
      const fail = e => {
          reason = reason || e;
          try {
            tx.abort();
          } catch {}
        },
        onCancel = () => fail(Object.assign(Error('أُلغيت العملية قبل اكتمال الحفظ؛ لم يتغير شيء.'), { name: 'AbortError' }));
      signal?.addEventListener('abort', onCancel, { once: true });
      const end = () => signal?.removeEventListener('abort', onCancel);
      tx.oncomplete = () => {
        end();
        reason ? no(reason) : ok(out);
      };
      tx.onerror = tx.onabort = () => {
        end();
        no(reason || tx.error || failure());
      };
      try {
        run(
          tx,
          v => {
            out = v;
          },
          fail
        );
      } catch (e) {
        fail(e);
      }
    });
  }
  const guarded =
    (fail, fn) =>
    (...a) => {
      try {
        fn(...a);
      } catch (e) {
        fail(e);
      }
    };
  function checkMeta(m) {
    if (!m || m.storageVersion !== VERSION || !Array.isArray(m.eventIds) || Object.hasOwn(m, 'events')) throw failure();
    return m;
  }
  // What must not change between a restore preview and its commit: another window adding a record, a child or an import is never overwritten from a stale preview.
  function mark(m) {
    return RQ.canonical({
      eventIds: [...m.eventIds].sort(),
      students: m.students || [],
      imports: m.imports || [],
      deletedStudents: m.deletedStudents || []
    });
  }
  /* Build 19 (owner, 13 Nov 2026): an adult removes the sound of old recordings, after confirming. Each item names a recording, the digest of its sound
     ('sha256:<hex>') and the length of the sound, taken by the caller from the row (hashing cannot run inside an IndexedDB transaction). In ONE transaction
     each row is read again: if it is still that unpruned recording, its sound is replaced by the stand-in with the marker (version 2: the sound's digest,
     which a teacher's form-2 signature covers with every other field), its view row follows, and its word timing goes (it timed that sound). A row already
     pruned (another window) is left as it is. Anything else unexpected cancels the whole removal.
     Build 20 (review of build 19, N-R19-03): `expected` names the record and the trust settings the caller judged eligibility on, read from this storage:
     the same transaction checks that no record was added or removed and the trust settings' revision is the same, or nothing is removed. A judgement saved
     in another window between the check and the removal is therefore seen. */
  function prune(database, items, { at = new Date().toISOString(), expected } = {}) {
    if (!Array.isArray(items) || !items.length || items.length > 20000) return Promise.reject(failure());
    if (!expected || !Array.isArray(expected.ids) || !Number.isSafeInteger(expected.security)) return Promise.reject(failure());
    const seen = new Set();
    for (const it of items) {
      if (
        !it ||
        !idOk(it.id) ||
        seen.has(it.id) ||
        typeof it.audio !== 'string' ||
        !/^sha256:[0-9a-f]{64}$/.test(it.audio) ||
        !Number.isSafeInteger(it.chars) ||
        it.chars < 1 ||
        !['refused', 'surah-complete'].includes(it.reason)
      )
        return Promise.reject(failure());
      seen.add(it.id);
    }
    const want = new Set(expected.ids);
    return small(database, 'readwrite', ['data', EVENTS], (tx, set, fail) => {
      const data = tx.objectStore('data'),
        events = tx.objectStore(EVENTS),
        done = [];
      set(done);
      const s = data.get('state'),
        sec = data.get('security-v1');
      sec.onsuccess = guarded(fail, () => {
        if ((sec.result?.revision || 0) !== expected.security)
          throw Error('تغيّرت إعدادات التوثيق منذ التجهيز؛ لم يُحذف شيء. أعد المحاولة.');
      });
      s.onsuccess = guarded(fail, () => {
        const ids = checkMeta(s.result).eventIds;
        if (ids.length !== want.size || ids.some(id => !want.has(id)))
          throw Error('تغيّر السجل منذ التجهيز، في هذه النافذة أو غيرها؛ لم يُحذف شيء. أعد المحاولة.');
        const own = new Set(ids);
        for (const it of items) {
          if (!own.has(it.id)) throw Error('لم يعد أحد التسجيلات في هذا الحساب؛ لم يُحذف شيء.');
          const r = events.get(it.id);
          r.onsuccess = guarded(fail, () => {
            const row = r.result;
            if (row?.pruned !== undefined) return;
            if (
              !row ||
              row.format === 'rafiq-undecodable' ||
              row.type !== 'submission' ||
              typeof row.payload?.audio !== 'string' ||
              row.payload.audio.length !== it.chars
            )
              throw Error('تغيّر أحد التسجيلات منذ عُرض؛ لم يُحذف شيء. أعد المحاولة.');
            const next = {
              ...row,
              payload: { ...row.payload, audio: RQ.PRUNED_AUDIO },
              pruned: { version: 2, at, audio: it.audio, chars: it.chars, reason: it.reason }
            };
            RQ.validateEvent(next);
            events.put(next);
            data.put({ format: 'rafiq-event-view', version: 1, event: head(next) }, VIEW + it.id);
            data.delete('manual-timing:' + row.studentId + ':submission:' + it.id);
            done.push(it.id);
          });
        }
      });
    });
  }
  function backupSource(database, { keys = [] } = {}) {
    return small(database, 'readonly', ['data'], (tx, set, fail) => {
      const data = tx.objectStore('data'),
        out = { extras: new Map() };
      const s = data.get('state');
      s.onsuccess = guarded(fail, () => {
        out.metadata = checkMeta(s.result);
        out.mark = mark(s.result);
      });
      const k = data.getAllKeys();
      k.onsuccess = guarded(fail, () => {
        out.sideKeys = k.result.filter(sideKey);
        out.staged = k.result.filter(x => typeof x === 'string' && x.startsWith(STAGE)).length;
      });
      for (const key of keys) {
        const r = data.get(key);
        r.onsuccess = () => out.extras.set(key, r.result);
      }
      set(out);
    });
  }
  function readEvent(database, id) {
    if (!idOk(id)) return Promise.reject(failure());
    return small(database, 'readonly', ['events'], (tx, set, fail) => {
      const r = tx.objectStore(EVENTS).get(id);
      r.onsuccess = guarded(fail, () => set(r.result));
    });
  }
  function readSide(database, key) {
    if (!sideKey(key)) return Promise.reject(failure());
    return small(database, 'readonly', ['data'], (tx, set, fail) => {
      const r = tx.objectStore('data').get(key);
      r.onsuccess = guarded(fail, () => set(r.result));
    });
  }
  function stage(database, key, value, signal) {
    if (typeof key !== 'string' || !key.startsWith(STAGE) || key.length > 260) return Promise.reject(failure());
    return small(
      database,
      'readwrite',
      ['data'],
      tx => {
        const d = tx.objectStore('data');
        d.putStored ? d.putStored(value, key) : d.put(value, key);
      },
      signal
    );
  }
  // The stored (still sealed) form of one row, for the backup worker to open off the page's thread.
  function readStored(database, store, key) {
    if (!['events', 'data'].includes(store) || (store === 'events' ? !idOk(key) : !sideKey(key))) return Promise.reject(failure());
    return small(database, 'readonly', [store], (tx, set, fail) => {
      const o = tx.objectStore(store),
        r = o.getStored ? o.getStored(key) : o.get(key);
      r.onsuccess = guarded(fail, () => set(r.result));
    });
  }
  // Leftovers of a cancelled, failed or interrupted restore (a closed app included) are removed here; with no setId, all of them (run when the account opens).
  function cleanupStaged(database, setId) {
    const prefix = STAGE + (setId ? setId + ':' : '');
    return small(database, 'readwrite', ['data'], (tx, set, fail) => {
      const data = tx.objectStore('data'),
        k = data.getAllKeys();
      k.onsuccess = guarded(fail, () => {
        const list = k.result.filter(x => typeof x === 'string' && x.startsWith(prefix));
        for (const key of list) data.delete(key);
        set(list.length);
      });
    });
  }
  function stagedIds(database) {
    return small(database, 'readonly', ['data'], (tx, set, fail) => {
      const k = tx.objectStore('data').getAllKeys();
      k.onsuccess = guarded(fail, () =>
        set([...new Set(k.result.filter(x => typeof x === 'string' && x.startsWith(STAGE)).map(x => x.slice(STAGE.length).split(':')[0]))])
      );
    });
  }
  // A staged row is a container {format:'rafiq-staged',version:1,kind,key,rows:[{store,key,value}]} whose values are already sealed for their final
  // place (the vault binds each to its store and key). The commit moves them as stored; it never decrypts or re-encrypts a recording here.
  function commitStaged(database, { setId, expected, moves, build, keys = [], guard = () => {}, signal, onProgress = () => {} }) {
    if (!idOk(setId) || typeof expected !== 'string' || !Array.isArray(moves) || typeof build !== 'function')
      return Promise.reject(failure());
    const prefix = STAGE + setId + ':';
    return small(
      database,
      'readwrite',
      ['data', EVENTS],
      (tx, set, fail) => {
        const data = tx.objectStore('data'),
          events = tx.objectStore(EVENTS),
          extras = new Map();
        let metadata,
          pending = 1 + keys.length;
        const put = (store, value, key, add) =>
          store.putStored
            ? store.putStored(value, store === events ? undefined : key, { add })
            : add
              ? store === events
                ? store.add(value)
                : store.add(value, key)
              : store === events
                ? store.put(value)
                : store.put(value, key);
        const ready = guarded(fail, () => {
          if (--pending) return;
          guard(extras);
          checkMeta(metadata);
          if (mark(metadata) !== expected) throw Error('تغيّرت بيانات الجهاز بعد المعاينة؛ أعد فتح النسخة قبل الاستعادة. لم يتغير شيء.');
          const { events: _, ...base } = RQ.migrate({ ...metadata, events: [] }),
            plan = build(base);
          const next = RQ.migrate({ ...base, ...plan, events: [] }),
            owners = new Set(next.students.map(s => s.id)),
            known = new Set(metadata.eventIds),
            fresh = [],
            sides = new Set();
          let i = 0;
          const step = guarded(fail, () => {
            if (i === moves.length) {
              finish();
              return;
            }
            const move = moves[i++];
            if (!move || typeof move.stage !== 'string' || !move.stage.startsWith(prefix)) throw failure();
            const r = data.getStored ? data.getStored(move.stage) : data.get(move.stage);
            r.onsuccess = guarded(fail, () => {
              const box = r.result;
              if (box === undefined) throw Error('انقطعت تهيئة النسخة؛ أعد فتح الملف. لم يتغير شيء.');
              if (
                !box ||
                box.format !== 'rafiq-staged' ||
                box.version !== 1 ||
                box.kind !== move.kind ||
                box.key !== move.key ||
                !Array.isArray(box.rows)
              )
                throw failure();
              if (move.kind === 'event') {
                const id = move.key,
                  [row, view] = box.rows;
                if (
                  box.rows.length !== 2 ||
                  row?.store !== 'events' ||
                  row.key !== id ||
                  view?.store !== 'data' ||
                  view.key !== VIEW + id ||
                  !idOk(id) ||
                  known.has(id)
                )
                  throw failure();
                if (!owners.has(move.studentId)) throw Error('سجل في النسخة لطفل لن يكون على هذا الجهاز؛ لم يُحفظ شيء.');
                known.add(id);
                fresh.push(id);
                put(events, row.value, id, true);
                put(data, view.value, VIEW + id, false);
              } else if (move.kind === 'side') {
                const [row] = box.rows;
                if (box.rows.length !== 1 || row?.store !== 'data' || row.key !== move.key || !sideKey(move.key) || sides.has(move.key))
                  throw failure();
                sides.add(move.key);
                put(data, row.value, move.key, true);
              } else throw failure();
              data.delete(move.stage);
              onProgress(i, moves.length);
              step();
            });
          });
          function finish() {
            const { events: __, ...meta } = next;
            data.put({ ...meta, storageVersion: VERSION, eventIds: [...metadata.eventIds, ...fresh] }, 'state');
            set({ fresh: fresh.length, sides: sides.size });
          }
          step();
        });
        const s = data.get('state');
        s.onsuccess = guarded(fail, () => {
          metadata = s.result;
          ready();
        });
        for (const key of keys) {
          const r = data.get(key);
          r.onsuccess = guarded(fail, () => {
            extras.set(key, r.result);
            ready();
          });
        }
      },
      signal
    );
  }
  return {
    SIDE_PREFIXES,
    sideKey,
    VERSION,
    DATABASE_VERSION,
    split,
    hydrate,
    open,
    read,
    readView,
    prune,
    project,
    resolveEvent,
    eventSize,
    rows,
    change,
    settings,
    purge,
    quarantined,
    STAGE,
    mark,
    backupSource,
    readEvent,
    readSide,
    readStored,
    stage,
    stagedIds,
    cleanupStaged,
    commitStaged
  };
});
