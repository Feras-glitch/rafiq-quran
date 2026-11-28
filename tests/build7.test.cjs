// Build 7 (owner, 10 Nov 2026: «نفّذ ما لم تنفّذه»): the sign-in picture, 5 and 7 lines, «ماذا بعدها؟», the vault worker, the Awsi proposal score.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const {between,decl}=require('./source.cjs');
const RQ=require('../dist/core.js'),M=require('../dist/mushaf-core.js'),J=require('../dist/journey-core.js'),AC=require('../dist/activity-core.js'),R=require('../dist/reciter-timing-core.js'),V=require('../dist/vault-core.js'),VS=require('../dist/vault-storage.js'),S=require('../dist/storage.js'),{storage}=require('./storage-memory.cjs');
const data=require('../dist/data/mushaf.json'),read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8');
const kid=(id,x={})=>({id:id.repeat(32),name:'ط'+id,age:8,level:'foundation',...x});

test('picture: twelve pictures; a profile holds one of them or none',()=>{
  assert.equal(Object.keys(RQ.PICTURES).length,12);RQ.validateStudent(kid('a',{picture:'turtle'}));RQ.validateStudent(kid('a'));
  assert.throws(()=>RQ.validateStudent(kid('a',{picture:'dragon'})),/صورة/);assert.throws(()=>RQ.validateStudent(kid('a',{picture:'toString'})),/صورة/);});
function guard(before,after){const body=decl(read('access.js'),'function guardLocalUpdate(');const env={RQ,isChildView:()=>true,runtimeAccount:null,requireAdult:()=>{throw Error('adult');}};vm.runInNewContext(body+';this.g=guardLocalUpdate;',env);return env.g(before,after);}
test('picture: the child chooses his own picture once, alone; changing it, or a brother\'s, needs the adults',()=>{
  const base=(a,b)=>({role:'student',activeStudentId:'a'.repeat(32),students:[kid('a',a),kid('b',b)],events:[]});
  guard(base({},{}),base({picture:'moon'},{}));
  assert.throws(()=>guard(base({picture:'moon'},{}),base({picture:'star'},{})),/الكبار/,'a chosen picture is changed by the adults');
  assert.throws(()=>guard(base({},{}),base({},{picture:'star'})),/الكبار/,'not a brother\'s');
  assert.throws(()=>guard(base({},{}),base({picture:'moon',age:9},{})),/الكبار/,'nothing else with it');});
test('picture: «من أنت؟» asks for the picture, in a new order each time; three wrong ones go back to the names; the app asks again after leaving the screen',()=>{
  const L=read('learning.js');assert.match(L,/function pictureMarkup\(/);assert.match(L,/const WHO_TRIES = 3;/);assert.match(L,/whoStep\.order = shuffled\(keys\)/);assert.match(L,/if \(k === p\.picture\)/);
  assert.match(L,/students: st\.students\.map\(p => \(p\.id === sid && !p\.picture \? \{ \.\.\.p, picture: k \} : p\)\)/);
  const A=read('app.js');assert.match(A,/data-reset-picture/);assert.match(between(A,'window.RQApp = {','// In the APK'),/whoPending = true;/);});
test('ت4: 5 and 7 lines are a portion everywhere they are checked',()=>{
  assert.deepEqual(J.LADDER,['3','4','5','6','7','8','10','15']);RQ.validateStudent(kid('a',{dailyQuota:'5'}));RQ.validateStudent(kid('a',{dailyQuota:'7'}));
  for(const q of ['5','7']){const p=M.plan(data,67,1,30,q,0);assert.equal(p.quota,q);M.validateStudy(data,p,67,1,M.details(data,p).toAyah);assert.ok(M.details(data,p).lineCount>=+q-1);}
  assert.equal(J.effectiveQuota('7',6,false),'7','a six-year-old may pick 7');assert.deepEqual(J.quotaOptions(6).slice(0,4),['4','5','6','7']);});
test('ت6: «ماذا بعدها؟» — the repeated ayat of the two juz\', the right next ayah among those after the other places',()=>{
  const g=AC.repeatGroups(data);assert.deepEqual(g.map(x=>[x.surah,x.places.map(p=>p.ayah)]),[[77,[15,19,24,28,34,37,40,45,47,49]],[83,[9,20]],[83,[23,35]],[84,[2,5]],[109,[3,5]]]);
  assert.equal(AC.repeatRound(data,[1,2],0),null,'only his surahs');const r=AC.repeatRound(data,[109],1);
  assert.equal(r.ayah,5);assert.equal(r.before.ayah,4);assert.deepEqual(r.choices.map(c=>c.ayah).sort(),[4,6]);assert.equal(r.choices.find(c=>c.key==='right').ayah,6);
  for(let i=0;i<10;i++){const x=AC.repeatRound(data,[77],i);assert.equal(x.choices.filter(c=>c.key==='right').length,1);assert.ok(x.choices.length<=3);assert.equal(new Set(x.choices.map(c=>c.ayah)).size,x.choices.length);}
  assert.match(read('activities.js'),/\['repeat', 'ماذا بعدها؟'\]/);});
test('م11: a row over a megabyte is sealed and opened by the worker, in the same format; small rows stay on the page',async()=>{
  const raw=storage([{key:'state',value:RQ.migrate()}],{yieldRequests:true}),p=await V.create('a'.repeat(32),'synthetic-worker-pass-2026',webcrypto);await VS.commitHeader(raw,null,p.header);const header=await VS.migrate(raw,p.header,p.key,{provider:webcrypto});
  const calls=[];VS.useWorker(()=>{const w={postMessage:async m=>{calls.push(m.op+':'+m.recordKey);try{const value=m.op==='seal'?await V.seal(m.header,m.key,m.store,m.recordKey,m.value,webcrypto):await V.open(m.header,m.key,m.store,m.recordKey,m.value,webcrypto);w.onmessage({data:{id:m.id,ok:true,value}});}catch(e){w.onmessage({data:{id:m.id,ok:false,message:e.message}});}}};return w;});
  try{const db=VS.wrap(raw,header,p.key,webcrypto),big={audio:'data:audio/webm;base64,'+'A'.repeat(1200000),context:{studentId:'x'}},small={audio:'data:audio/webm;base64,AAAA'};
    const put=(k,v)=>new Promise((ok,no)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put(v,k);tx.oncomplete=ok;tx.onerror=tx.onabort=()=>no(tx.error);});
    const get=k=>new Promise((ok,no)=>{const tx=db.transaction('data'),r=tx.objectStore('data').get(k);let v;r.onsuccess=()=>{v=r.result;};tx.oncomplete=()=>ok(v);tx.onerror=tx.onabort=()=>no(tx.error);});
    await put('draft:big',big);await put('draft:small',small);
    assert.deepEqual(calls,['seal:draft:big']);assert.equal(V.isSealed(raw.saved.get('draft:big')),true);assert.equal(await V.open(header,p.key,'data','draft:big',raw.saved.get('draft:big'),webcrypto).then(v=>v.audio.length),big.audio.length,'the page can open what the worker sealed');
    assert.deepEqual(await get('draft:big'),big);assert.deepEqual(calls,['seal:draft:big','open:draft:big']);assert.deepEqual(await get('draft:small'),small);assert.equal(calls.length,2);
  }finally{VS.useWorker(null);}
  const w=read('vault-worker.js');assert.match(w,/importScripts\('vault-core\.js'\)/);assert.match(read('app.js'),/RQVaultStorage\.useWorker\(\(\) => new Worker\('vault-worker\.js'\)\)/);});
test('م13: the adults\' corrections to the proposal are counted, word by word, over 120 ms',()=>{
  assert.equal(R.PROPOSAL_TOLERANCE,120);assert.deepEqual(R.proposalScore([[1,0,100],[2,100,300],[3,300,500]],[[1,0,100],[2,150,300],[3,500,600]]),{words:3,moved:1});
  assert.equal(R.proposalScore([[1,0,1]],[]),null);const ui=read('reciter-timing.js');assert.match(ui,/awsiScoreAdd\(RQReciterTiming\.proposalScore\(proposal, v\.segments\)\)/);assert.match(ui,/أوقف الاقتراح الآلي/);});
test('م16: every downloaded recitation leaves as ordinary packs (one reciter, ≤100 files, ≤80 MB) and several packs come in at once',()=>{
  const a=read('audio.js');assert.match(a,/ALL_PACK_BYTES = 80 \* 1024 \* 1024/);assert.match(a,/ALL_PACK_CLIPS = 100/);assert.match(a,/id="audioPackInput" type="file"[^>]*multiple/);assert.match(a,/previewAudioImports\(files\)/);});
test('م15: changing the account password may close the open sign-in on this device',()=>{
  const a=read('access.js');assert.match(a,/name="closeDevice"/);assert.match(a,/if \(closeDevice && typeof RQAccountsUI !== 'undefined' && RQAccountsUI\.device\(\)\)/);});
