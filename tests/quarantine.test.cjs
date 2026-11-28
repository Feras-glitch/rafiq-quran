const {test}=require('node:test'),assert=require('node:assert/strict'),S=require('../dist/storage.js'),RQ=require('../dist/core.js'),{storage}=require('./storage-memory.cjs');
const audio='data:audio/wav;base64,'+'AAAA'.repeat(64);
const ev=(id,i)=>({id,studentId:'demo-student-001',type:'submission',createdAt:`2026-10-2${i}T00:00:00Z`,payload:{surah:'الإخلاص',range:'١–٤',note:'',kind:'memorization',audio}});
function fixture(){return RQ.migrate({events:['a','b','c'].map((id,i)=>ev(id,i+1))});}
test('one damaged history row is quarantined; the others stay readable and the index is repaired',async()=>{
 const db=storage([{key:'state',value:fixture()}]);db.events.get('b').payload.audio='not-audio';
 const state=await S.readView(db);assert.deepEqual(state.events.map(e=>e.id),['a','c']);
 assert.deepEqual(db.saved.get('state').eventIds,['a','c']);assert.equal(db.events.has('b'),false);
 const q=await S.quarantined(db);assert.equal(q.length,1);assert.equal(q[0].id,'b');assert.ok(q[0].reason);assert.equal(q[0].row.payload.audio,'not-audio');
 const again=await S.readView(db);assert.deepEqual(again.events.map(e=>e.id),['a','c']);
});
test('a missing row is quarantined; a valid orphan row is re-adopted into the index; an invalid orphan is quarantined',async()=>{
 const db=storage([{key:'state',value:fixture()}]);db.events.delete('c');db.events.set('ghost',{...ev('ghost',4)});db.events.set('junk',{...ev('junk',5),type:'wrong'});
 const state=await S.readView(db);assert.deepEqual(state.events.map(e=>e.id),['a','b','ghost']);
 const q=await S.quarantined(db);assert.deepEqual(q.map(x=>x.id).sort(),['c','junk']);
 const rows=await S.rows(db);assert.ok(rows.find(r=>r.key==='state'));
});
test('an undecodable sealed row reported by the vault facade is quarantined too',async()=>{
 const db=storage([{key:'state',value:fixture()}]);db.events.set('a',{format:'rafiq-undecodable',version:1,key:'a',reason:'لم تطابق سلامة صف مشفر'});
 const state=await S.readView(db);assert.deepEqual(state.events.map(e=>e.id),['b','c']);
 const q=await S.quarantined(db);assert.equal(q[0].id,'a');assert.match(q[0].reason,/سلامة/);
});
test('settings saves still fail closed on an inconsistent index',async()=>{
 const db=storage([{key:'state',value:fixture()}]);const state=await S.readView(db);db.events.delete('c');
 await assert.rejects(S.settings(db,state.events,s=>({next:{...s,readerSize:30}})),/السجل/);
});
test('undecodable ciphertext is kept, stays out of backups, and is re-adopted once it decodes again (review 0.37 P0 #4)',async()=>{
 const db=storage([{key:'state',value:fixture()}]),original=structuredClone(db.events.get('a'));db.events.set('a',{format:'rafiq-undecodable',version:1,key:'a',reason:'لم تطابق سلامة صف مشفر'});
 const first=await S.readView(db);assert.deepEqual(first.events.map(e=>e.id),['b','c']);assert.equal(db.events.has('a'),true,'ciphertext row must not be deleted');
 const q=await S.quarantined(db);assert.equal(q[0].id,'a');
 const again=await S.readView(db);assert.deepEqual(again.events.map(e=>e.id),['b','c']);assert.equal(db.events.has('a'),true);
 const rows=await S.rows(db);assert.deepEqual(rows.find(r=>r.key==='state').value.events.map(e=>e.id),['b','c']);
 db.events.set('a',original);const healed=await S.readView(db);assert.deepEqual(healed.events.map(e=>e.id).sort(),['a','b','c']);assert.equal((await S.quarantined(db)).length,0);
});
test('home voices travel through the real storage rows path and restore writes (review 0.37 P0 #3)',async()=>{
 const voice={format:'rafiq-voice-prompt',version:1,slot:'home',audio:'data:audio/webm;base64,AAAA',by:'family',recordedAt:'2026-10-21T00:00:00.000Z'};
 const db=storage([{key:'state',value:fixture()},{key:'voice:home',value:voice},{key:'draft:x',value:{a:1}},{key:'other',value:1}]);
 const rows=await S.rows(db);assert.deepEqual(rows.map(r=>r.key).sort(),['draft:x','state','voice:home']);
 const db2=storage([{key:'state',value:fixture()}]);await S.change(db2,current=>({next:current,writes:[{key:'voice:home',value:voice}]}),{rows:true});assert.deepEqual(db2.saved.get('voice:home'),voice);
 await assert.rejects(S.change(db2,current=>({next:current,writes:[{key:'other',value:1}]}),{rows:true}));
});
test('a backup read is not blocked by one recording whose ciphertext no longer opens; a writable read quarantines it with the ciphertext kept',async()=>{
 const db=storage([{key:'state',value:fixture()}]);db.events.set('b',{format:'rafiq-undecodable',version:1,key:'b',reason:'لم تطابق سلامة صف مشفر'});
 const rows=await S.rows(db);assert.deepEqual(rows.find(r=>r.key==='state').value.events.map(e=>e.id),['a','c']);assert.deepEqual(rows.skippedEvents,['b']);
 assert.deepEqual(db.saved.get('state').eventIds,['a','b','c'],'a read-only backup read changes nothing');
 await S.change(db,current=>({next:current,writes:[]}),{rows:true});assert.deepEqual(db.saved.get('state').eventIds,['a','c']);assert.equal(db.events.has('b'),true);assert.equal((await S.quarantined(db))[0].id,'b');
});
