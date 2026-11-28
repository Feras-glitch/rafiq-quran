// Test-only shim (never part of the app): the real backup worker with IndexedDB put/add raising the browser's own QuotaExceededError, because
// Chromium does not enforce an overridden quota for IndexedDB. mode=stage: after N stage: writes (while staging); mode=commit: after N adds to the events store (inside the final transaction).
const q=new URLSearchParams(location.search),after=Number(q.get('after')||3),mode=q.get('mode')||'stage';let n=0;
for(const m of ['put','add']){const orig=IDBObjectStore.prototype[m];IDBObjectStore.prototype[m]=function(v,k){const hit=mode==='stage'?typeof k==='string'&&k.startsWith('stage:'):m==='add'&&this.name==='events';if(hit&&++n>after)throw new DOMException('The quota has been exceeded.','QuotaExceededError');return orig.apply(this,arguments);};}
importScripts('backup-worker.js');
