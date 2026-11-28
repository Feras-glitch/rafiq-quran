// 1.0 r2: the streaming backup through the real encrypted vault facade, with rows sealed and opened outside the page (as backup-worker.js does).
const {test}=require('node:test'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),RQ=require('../dist/core.js'),M=require('../dist/manual-timing-core.js'),S=require('../dist/storage.js'),T=require('../dist/trust-core.js'),V=require('../dist/vault-core.js'),VS=require('../dist/vault-storage.js'),X=require('../dist/backup-stream-core.js'),{storage}=require('./storage-memory.cjs'),mushaf=require('../dist/data/mushaf.json');
const date='2026-10-30T12:00:00.000Z',pass='vault-backup-pass-1',teacherAudio='data:audio/webm;base64,'+Buffer.alloc(3000,5).toString('base64');
const kid={id:'kid',name:'طفل',age:8,level:'foundation'},sub={id:'sub',type:'submission',studentId:'kid',createdAt:date,payload:{surah:'الإخلاص',range:'١–٤',fromAyah:1,toAyah:4,note:'',kind:'memorization',audio:'data:audio/wav;base64,AAAA'}};
const review={id:'review',type:'review',studentId:'kid',createdAt:'2026-10-30T12:05:00.000Z',payload:{submissionId:'sub',result:'approved',note:'',nextDate:'',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',teacherAudio}};
async function vault(rows,account){const raw=storage(rows,{yieldRequests:true}),p=await V.create(account.repeat(32),'synthetic-vault-pass-2026',webcrypto);await VS.commitHeader(raw,null,p.header);const header=await VS.migrate(raw,p.header,p.key,{provider:webcrypto});return {raw,db:VS.wrap(raw,header,p.key,webcrypto),header,key:p.key};}
// What the worker does: open and seal with the account key; the page only moves stored rows.
const workerIo=v=>({readEvent:async id=>V.open(v.header,v.key,'events',id,await S.readStored(v.db,'events',id),webcrypto),readSide:async k=>V.open(v.header,v.key,'data',k,await S.readStored(v.db,'data',k),webcrypto),
  seal:(store,key,value)=>V.seal(v.header,v.key,store,key,value,webcrypto),stage:(k,value)=>S.stage(v.db,k,value)});
test('signed teacher voice, its word timing and a draft travel between two encrypted accounts; staged rows are sealed, and the restored rows open and verify',async()=>{
  const identity=await T.unlockIdentity(await T.createIdentity('معلم',pass),pass),signed=await T.signReview(review,sub,identity),d=M.describe([sub,signed],'kid','review','review',mushaf,RQ.surahs);
  d.target={...d.target,...M.fingerprint(new Uint8Array(Buffer.from(teacherAudio.split(',')[1],'base64')))};const timing={format:'rafiq-manual-timing',version:1,origin:'manual',target:d.target,durationMs:4000,segments:[[d.words[0][0],100,500]],revision:1};
  const a=await vault([{key:'state',value:RQ.migrate({students:[kid],events:[sub,signed]})},{key:M.storageKey(d.target),value:timing}],'a');
  const state=await S.readView(a.db),src=await S.backupSource(a.db),parts=[];for await(const c of X.produce({password:pass,setId:'vset',createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,io:workerIo(a)}))parts.push(c);
  const b=await vault([{key:'state',value:RQ.migrate({students:[{...kid,id:'mine'}],events:[]})}],'b'),view=await S.readView(b.db),bsrc=await S.backupSource(b.db);
  const {summary}=await X.read({readable:new Blob(parts).stream(),password:pass,state:view,io:workerIo(b),mushaf,trust:T,stageId:'rv'});
  for(const [k,v] of b.raw.saved)if(k.startsWith('stage:'))for(const row of v.rows)assert.ok(V.isSealed(row.value),'staged content is sealed: '+row.key);
  await S.commitStaged(b.db,{setId:'rv',expected:bsrc.mark,moves:summary.moves,build:X.plan(summary)});
  const full=await S.read(b.db);assert.deepEqual(full.events.map(e=>e.id).sort(),['review','sub']);assert.equal((await T.verifyReview(full.events.find(e=>e.id==='review'),full.events.find(e=>e.id==='sub'))).status,'valid');
  assert.deepEqual(await S.readSide(b.db,M.storageKey(d.target)),timing);assert.deepEqual(await S.stagedIds(b.db),[]);
  for(const [k,v] of b.raw.events)assert.ok(V.isSealed(v),'stored event sealed '+k);assert.deepEqual((await S.readView(b.db)).events.map(e=>e.id).sort(),['review','sub']);});
test('the facade stores a sealed row only in exactly the place it was sealed for',async()=>{
  const b=await vault([{key:'state',value:RQ.migrate({students:[kid],events:[]})}],'c'),seal=(s,k,v)=>V.seal(b.header,b.key,s,k,v,webcrypto);
  const put=(store,value,key)=>new Promise((ok,no)=>{const tx=b.db.transaction(['data','events'],'readwrite');let err;try{tx.objectStore(store).putStored(value,key);}catch(e){err=e;tx.abort();}tx.oncomplete=()=>err?no(err):ok();tx.onabort=tx.onerror=()=>no(err||tx.error||Error('aborted'));});
  const ev=await seal('events','x1',{...sub,id:'x1'});await assert.rejects(put('events',{...ev,id:'x2'}),/لا يطابق مكانه/);
  const dr=await seal('data','draft:kid',{a:1});await assert.rejects(put('data',dr,'draft:other'),/لا يطابق مكانه/);await assert.rejects(put('data',{plain:true},'draft:kid'),/لا يطابق مكانه/);
  await assert.rejects(put('data',{plain:true},'adult-access-v1'),/مسار التخزين المختوم/);await put('data',{format:'rafiq-staged'},'stage:s1:0');await put('data',dr,'draft:kid');assert.deepEqual(await S.readSide(b.db,'draft:kid'),{a:1});});
test('1.0 r3: a sealed row keeps its ciphertext as bytes; a row with base64 text (the form before r3, and header boxes) still opens; a wrong type is refused',async()=>{
  const p=await V.create('d'.repeat(32),'synthetic-vault-pass-2026',webcrypto),h=await V.complete(p.header,p.key,webcrypto).catch(()=>p.header);
  const row=await V.seal(h,p.key,'events','e1',{id:'e1',x:1},webcrypto);assert.ok(row.data instanceof Uint8Array);assert.deepEqual(await V.open(h,p.key,'events','e1',row,webcrypto),{id:'e1',x:1});
  const text={...row,data:Buffer.from(row.data).toString('base64')};assert.deepEqual(await V.open(h,p.key,'events','e1',text,webcrypto),{id:'e1',x:1});
  await assert.rejects(V.open(h,p.key,'events','e1',{...row,data:[1,2,3]},webcrypto));await assert.rejects(V.open(h,p.key,'events','e2',row,webcrypto));
  const bytes=await V.openBytes(h,p.key,'events','e1',row,webcrypto);assert.equal(Buffer.from(bytes).toString(),'{"id":"e1","x":1}');
  const sealed=await V.sealBytes(h,p.key,'events','e1',new TextEncoder().encode('{"id":"e1","x":2}'),webcrypto);assert.deepEqual(await V.open(h,p.key,'events','e1',sealed,webcrypto),{id:'e1',x:2});});
