// Owner decisions (10 Nov 2026): the device the account password opened once opens the account for the children without it («من أنا؟»);
// the adults' space opens with a short number; a child says who he is with no adult. The data stays encrypted.
const {test}=require('node:test'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {smart,decl,between,squash}=require('./source.cjs'); // review 1.0: the source is formatted; source text is compared without whitespace
const D=require('../dist/device-core.js'),V=require('../dist/vault-core.js'),C=require('../dist/accounts-core.js'),A=require('../dist/access-core.js'),RQ=require('../dist/core.js'),S=require('../dist/storage.js'),{storage}=require('./storage-memory.cjs');
const pass='synthetic-account-only-2026';
const mem=()=>{const m=new Map();return {m,get:async id=>m.get(id),put:async s=>void m.set(s.accountId,s),delete:async id=>void m.delete(id)};};
function setup(){const options={yieldRequests:true},central=storage([{key:'state',value:RQ.migrate()}],options),databases=new Map([[RQ.APP,central]]);function open(name){if(!databases.has(name))databases.set(name,storage([{key:'state',value:RQ.migrate()}],options));const db=databases.get(name);db.close=()=>{};return Promise.resolve(db);}central.close=()=>{};return {central,databases,manager:C.service(central,open,webcrypto)};}

test('device slot: the key comes back only for the same account and key; the slot holds no readable key; forgetting removes it',async()=>{
  const st=mem(),d=D.service(st,webcrypto),raw=webcrypto.getRandomValues(new Uint8Array(32)),copy=Buffer.from(raw).toString('hex');
  await d.remember('acc_1','key_1',raw);assert.equal(await d.has('acc_1'),true);
  assert.equal(Buffer.from(await d.recall('acc_1','key_1')).toString('hex'),copy);
  assert.equal(await d.recall('acc_1','key_2'),null,'another key id');assert.equal(await d.recall('acc_2','key_1'),null,'another account');
  const slot=st.m.get('acc_1');assert.equal(slot.key.extractable,false,'the wrapping key cannot be exported');
  assert.ok(!JSON.stringify({...slot,key:null}).includes(copy)&&!Buffer.from(slot.data,'base64').toString('hex').includes(copy),'no clear key in the slot');
  st.m.set('acc_1',{...slot,data:Buffer.from('x'.repeat(48)).toString('base64')});assert.equal(await d.recall('acc_1','key_1'),null,'tampered data');
  st.m.set('acc_1',{...slot,keyId:'key_9'});assert.equal(await d.recall('acc_1','key_9'),null,'the slot is bound to its key id');
  st.m.set('acc_1',{...slot,extra:1});assert.equal(await d.has('acc_1'),false,'malformed slot');
  st.m.set('acc_1',slot);await d.forget('acc_1');assert.equal(await d.has('acc_1'),false);assert.equal(await d.recall('acc_1','key_1'),null);
  await assert.rejects(d.remember('acc_1','key_1',new Uint8Array(31)));});
test('device slot on Android: wrapped again by the system keystore; without the keystore the slot does not open',async()=>{
  const st=mem(),calls=[],native={wrap:async t=>{calls.push('w');return 'N:'+Buffer.from(t).toString('hex');},unwrap:async t=>{calls.push('u');return Buffer.from(t.slice(2),'hex').toString();}};
  const d=D.service(st,webcrypto,native),raw=webcrypto.getRandomValues(new Uint8Array(32));await d.remember('acc_1','key_1',raw);
  assert.equal(st.m.get('acc_1').native,true);assert.ok(st.m.get('acc_1').data.startsWith('N:'));assert.deepEqual(await d.recall('acc_1','key_1'),raw);assert.deepEqual(calls,['w','u']);
  assert.equal(await D.service(st,webcrypto,null).recall('acc_1','key_1'),null,'no keystore: not opened');
  assert.equal(await D.service(st,webcrypto,{wrap:native.wrap,unwrap:async()=>''}).recall('acc_1','key_1'),null,'the keystore lost its key');
  await assert.rejects(D.service(mem(),webcrypto,{wrap:async()=>'',unwrap:native.unwrap}).remember('acc_1','key_1',raw),/مخزن النظام/);
  assert.equal(D.nativeWrapper({}),null);assert.ok(D.nativeWrapper({deviceWrap(){},deviceUnwrap(){}}));});
test('vault: the kept key opens the account only if it is this header\'s key; the bytes handed over are wiped',async()=>{
  const {header}=await V.create('a'.repeat(32),pass,webcrypto);let kept=null,seen=null;
  const key=await V.unlockPassword(header,pass,webcrypto,{onRaw:async raw=>{seen=raw;kept=raw.slice();}});assert.ok(key&&kept.length===32);assert.ok(seen.every(b=>b===0),'the copy handed to the caller is wiped after use');
  const sealed=await V.seal(header,key,'data','k',{a:1}),mine=kept.slice(),k2=await V.unlockRaw(header,mine,webcrypto);assert.deepEqual(await V.open(header,k2,'data','k',sealed),{a:1});assert.ok(mine.every(b=>b===0));
  await assert.rejects(V.unlockRaw(header,webcrypto.getRandomValues(new Uint8Array(32)),webcrypto),/مفتاح هذا الجهاز/);await assert.rejects(V.unlockRaw(header,new Uint8Array(16),webcrypto));
  const other=(await V.create('b'.repeat(32),pass,webcrypto)).header;await assert.rejects(V.unlockRaw(other,kept.slice(),webcrypto),/مفتاح هذا الجهاز/);
  await assert.doesNotReject(V.unlockPassword(header,pass,webcrypto,{onRaw:async()=>{throw Error('disk full');}}),'keeping the key may fail; the sign-in does not');});
test('accounts: a sign-in with «remember» lets this device open the account, its data readable, the adults\' space not granted',async()=>{
  const f=setup(),st=mem(),d=D.service(st,webcrypto),acc=await f.manager.create({name:'أسرة',role:'family',password:pass,confirm:pass});
  await assert.rejects(f.manager.openDevice(acc.id,(id,k)=>d.recall(id,k)),/كلمة الحساب/,'never remembered');
  const one=await f.manager.login(acc.id,pass,{remember:(id,k,raw)=>d.remember(id,k,raw)});await S.change(one.database,s=>({next:{...s,students:s.students.map(p=>({...p,name:'سلمى'}))}}));
  const two=await f.manager.openDevice(acc.id,(id,k)=>d.recall(id,k));assert.equal(two.device,true);assert.equal(two.account.role,'family');assert.equal((await S.read(two.database)).students[0].name,'سلمى');
  assert.deepEqual(two.policy,A.validate(f.databases.get(acc.database).saved.get('adult-access-v1')),'the policy is handed back unchanged: no try counted, nothing granted');
  // a sign-in without «remember» does not create a slot; forgetting closes the door; the password still opens
  const st2=mem(),d2=D.service(st2,webcrypto);await f.manager.login(acc.id,pass);assert.equal(st2.m.size,0);
  await d.forget(acc.id);await assert.rejects(f.manager.openDevice(acc.id,(id,k)=>d.recall(id,k)),/كلمة الحساب/);await assert.doesNotReject(f.manager.login(acc.id,pass));
  // another account's slot never opens this one
  const b=await f.manager.create({name:'معلم',role:'teacher',password:pass,confirm:pass});await f.manager.login(b.id,pass,{remember:(id,k,raw)=>d.remember(id,k,raw)});
  await assert.rejects(f.manager.openDevice(acc.id,async()=>d.recall(b.id,st.m.get(b.id).keyId)),/مفتاح هذا الجهاز/);});
test('adults\' number: 4 to 6 digits, not trivial, Arabic digits accepted; wrong tries are delayed like the password; it is not the account password',async()=>{
  for(const bad of ['123','1234567','1111','1234','9876','12a4','',null])assert.throws(()=>A.checkPin(bad),bad+'');
  const r=await A.createPin('٢٥٨٠',webcrypto);assert.equal(A.validate(r),r);assert.equal(await A.verifyPin(r,'2580',webcrypto),true);assert.equal(await A.verifyPin(r,'۲۵۸۰',webcrypto),true);
  assert.equal(await A.verifyPin(r,'2581',webcrypto),false);assert.equal(await A.verifyPin(r,'',webcrypto),false);assert.equal(await A.verify(r,'2580',webcrypto),false,'a number is never accepted where the password is asked');
  assert.equal(await A.verifyPin(await A.create('2580-long-password',webcrypto),'2580',webcrypto),false);
  let x=r;for(let i=0;i<5;i++)x=A.failed(x,1000);assert.ok(A.wait(x,1000)>=30000);assert.equal(A.PIN_KEY,'adult-pin-v1');assert.ok(V.isPrivate('data',A.PIN_KEY),'kept in the encrypted account data');});

const record={version:1,revision:1,scheme:'PBKDF2-SHA256',iterations:600000,salt:'01'.repeat(16),verifier:'02'.repeat(32),attempts:0,blockedUntil:0};
function ui(){const q={RQAccess:A,RQ,Promise,Error,Map,Set,Date,Math,console,BroadcastChannel:undefined,db:storage([{key:'state',value:RQ.migrate()},{key:'adult-access-v1',value:record}]),state:RQ.migrate({role:'student'}),adultView:false,ready:false,setTimeout(){return 7},clearTimeout(){},lockSigning(){},stopAllMedia(){return Promise.resolve()},render(){},toast(){},document:{hidden:false,querySelectorAll(){return []},addEventListener(){}},window:{addEventListener(){}},$(){return null}};q.isChildView=()=>q.adultLocked()||q.state.role==='student'&&!q.adultView;vm.createContext(q);vm.runInContext(fs.readFileSync('dist/access.js','utf8')+'\nthis.setPolicy=p=>{adultPolicy=p;accessLoaded=true};this.sessionAllowed=()=>adultSession.allowed(adultPolicy);this.setPolicy('+JSON.stringify(record)+');',q);return q;}
test('«من أنا؟»: in the child\'s space the active child may change to another child of the account, and nothing else may ride along',()=>{
  const q=ui(),base=RQ.migrate(),a=base.activeStudentId,b='b'.repeat(32),before={...base,students:[...base.students,{id:b,name:'زيد',age:8,level:'foundation'}],events:[{id:'e1',studentId:a,type:'submission'}]};
  assert.doesNotThrow(()=>q.guardLocalUpdate(before,{...before,activeStudentId:b}));
  for(const after of [{...before,activeStudentId:'c'.repeat(32)},{...before,activeStudentId:b,role:'family'},{...before,activeStudentId:b,students:before.students.map(s=>s.id===b?{...s,age:12}:s)},{...before,activeStudentId:b,students:before.students.filter(s=>s.id!==a)},
    {...before,activeStudentId:b,events:[...before.events,{id:'e2',studentId:b,type:'practice'}]},{...before,activeStudentId:b,events:[]},{...before,activeStudentId:b,events:[{id:'zz',studentId:a,type:'submission'}]}])assert.throws(()=>q.guardLocalUpdate(before,after),/مساحة الكبار/,JSON.stringify(Object.keys(after)));
  assert.throws(()=>q.guardLocalUpdate(before,{...before,students:before.students.map(s=>s.id===b?{...s,name:'x'}:s)}),/مساحة الكبار/,'another child\'s profile stays the adults\'');});
test('a device session starts in the child\'s space with the adults\' space locked; a changed policy refuses it',()=>{
  const q=ui();q.startDeviceSession({account:{role:'family'},policy:record,device:true});assert.equal(q.state.role,'student');assert.equal(q.adultView,false);assert.equal(q.sessionAllowed(),false);assert.throws(()=>q.requireAdult());
  assert.throws(()=>q.startDeviceSession({account:{role:'family'},policy:{...record,revision:2}}),/تغيّرت حماية الحساب/);});
test('the pieces are wired: the entry screen opens by the device, the login offers «remember», the page loads device-core before the accounts',()=>{
  const ui=fs.readFileSync('dist/accounts.js','utf8'),html=fs.readFileSync('dist/index.html','utf8'),app=fs.readFileSync('dist/app.js','utf8'),java=fs.readFileSync('native/android/src/org/rafiq/quran/MainActivity.java','utf8');
  smart(ui,/manager\.openDevice\(account\.id,\(id,keyId\)=>device\.recall\(id,keyId\)/);smart(ui,/remember:keep\?\(id,keyId,raw\)=>device\.remember\(id,keyId,raw\):null/);smart(ui,/if\(!keep\)await device\.forget\(account\.id\)/);smart(ui,/manager\.remove\([^;]+;await device\.forget\(account\.id\)/);
  assert.ok(html.indexOf('device-core.js')>0&&html.indexOf('device-core.js')<html.indexOf('accounts.js'));smart(app,/authenticatedStartup:!accountSession\.device/);smart(app,/ticket=isChildView\(\)\?undefined:requireAdult\(\)/);
  smart(java,/AndroidKeyStore/);smart(java,/@JavascriptInterface public String deviceWrap/);smart(java,/@JavascriptInterface public String deviceUnwrap/);});
