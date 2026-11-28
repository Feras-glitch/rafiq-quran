// A09 (0.43): deleting one child's file, and deleting an account, on this device only.
const {test}=require('node:test'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),C=require('../dist/accounts-core.js'),RQ=require('../dist/core.js'),S=require('../dist/storage.js'),{storage}=require('./storage-memory.cjs');
const pass='synthetic-account-only-2026';
const ev=(id,sid,type='practice')=>({id,type,studentId:sid,createdAt:'2026-10-21T00:00:00Z',payload:{surah:'الإخلاص'}});

async function twoChildren(){const db=storage([{key:'state',value:RQ.migrate()}]);db.close=()=>{};const a='a'.repeat(32),b='b'.repeat(32);
  await S.change(db,st=>({next:{...st,students:[{id:a,name:'أحمد',age:8,level:'foundation'},{id:b,name:'مريم',age:9,level:'foundation'}],activeStudentId:a,events:[ev('e1',a),ev('e2',b),ev('e3',a)]},writes:[{key:'draft:'+a,value:{x:1}},{key:'draft:'+b,value:{x:2}}]}));return {db,a,b};}

test('purge removes exactly one child: profile, its records, its draft; the other child is untouched',async()=>{const {db,a,b}=await twoChildren();
  const next=await S.purge(db,a,st=>({next:{...st,students:st.students.filter(s=>s.id!==a),activeStudentId:b,events:st.events.filter(e=>e.studentId!==a)},removed:st.events.filter(e=>e.studentId===a).map(e=>e.id),deletes:['draft:'+a]}));
  assert.deepEqual(next.students.map(s=>s.id),[b]);assert.deepEqual(next.events.map(e=>e.id),['e2']);
  const after=await S.read(db);assert.deepEqual(after.events.map(e=>e.id),['e2']);assert.equal(db.saved.has('draft:'+a),false);assert.equal(db.saved.has('draft:'+b),true);
  for(const id of ['e1','e3'])assert.equal(db.saved.has('event-view:'+id),false);});

test('purge refuses records of another child, leftovers of the child, or another child\'s draft',async()=>{const {db,a,b}=await twoChildren();
  await assert.rejects(S.purge(db,a,st=>({next:{...st,students:st.students.filter(s=>s.id!==a),events:st.events.filter(e=>e.id==='e3')},removed:['e1','e2']})),/طفل واحد/);
  await assert.rejects(S.purge(db,a,st=>({next:{...st,students:st.students.filter(s=>s.id!==a),events:st.events.filter(e=>e.id!=='e1')},removed:['e1']})),/بقي من ملف الطفل/);
  await assert.rejects(S.purge(db,a,st=>({next:{...st,students:st.students.filter(s=>s.id!==a),events:st.events.filter(e=>e.studentId!==a)},removed:['e1','e3'],deletes:['draft:'+b]})));
  assert.equal((await S.read(db)).events.length,3,'nothing changed after a refused purge');});

test('ordinary updates still cannot delete a saved record',async()=>{const {db}=await twoChildren();
  await assert.rejects(S.change(db,st=>({next:{...st,events:st.events.slice(1)}})),/لا يمكن حذف سجل/);
  await assert.rejects(S.change(db,st=>({next:{...st,events:st.events.slice(1)},removed:['e1']})));});

test('an account is deleted only with its password; its database is dropped and the directory card removed',async()=>{
  const central=storage([{key:'state',value:RQ.migrate()}]),dbs=new Map([[RQ.APP,central]]),dropped=[];central.close=()=>{};
  const open=name=>{if(!dbs.has(name))dbs.set(name,storage([{key:'state',value:RQ.migrate()}]));const d=dbs.get(name);d.close=()=>{};return Promise.resolve(d);};
  const m=C.service(central,open,webcrypto);const acc=await m.create({name:'أسرة للحذف',role:'family',password:pass,confirm:pass}),keep=await m.create({name:'أسرة باقية',role:'family',password:pass,confirm:pass});
  const drop=async name=>{dropped.push(name);};
  await assert.rejects(m.remove(acc.id,'wrong-password-123',{drop}),/غير صحيحة/);assert.equal((await m.list()).length,2);assert.deepEqual(dropped,[]);
  await m.remove(acc.id,pass,{drop});assert.deepEqual((await m.list()).map(a=>a.id),[keep.id]);assert.deepEqual(dropped,[acc.database]);
  await assert.rejects(m.login(acc.id,pass),/اختر حسابًا محفوظًا/);});

// N43-01 (0.44, independent re-check of 0.43): a failed database drop must not remove the card.
function accountsFixture(){const central=storage([{key:'state',value:RQ.migrate()}]),dbs=new Map([[RQ.APP,central]]);central.close=()=>{};
  const open=name=>{if(!dbs.has(name))dbs.set(name,storage([{key:'state',value:RQ.migrate()}]));const d=dbs.get(name);d.close=()=>{};return Promise.resolve(d);};
  return {central,dbs,m:C.service(central,open,webcrypto)};}
test('N43-01: when dropping the database fails, the card stays (marked «deleting»), the account still opens, and a retry finishes',async()=>{
  const {dbs,m}=accountsFixture(),acc=await m.create({name:'أسرة الفشل',role:'family',password:pass,confirm:pass});
  await assert.rejects(m.remove(acc.id,pass,{drop:async()=>{throw Error('blocked deletion fixture');}}),/لم يكتمل حذف بيانات الحساب/);
  const card=(await m.list()).find(a=>a.id===acc.id);assert.ok(card,'card kept');assert.ok(Number.isSafeInteger(card.deleting),'marked');
  assert.ok(dbs.has(acc.database));const s=await m.login(acc.id,pass);s.database.close();
  const dropped=[];await m.remove(acc.id,pass,{drop:async n=>{dropped.push(n);dbs.delete(n);}});assert.deepEqual(dropped,[acc.database]);assert.equal((await m.list()).length,0);});
test('N43-01: a marked card whose database is already gone (directory update failed after the drop) is finished without a password',async()=>{
  const {central,dbs,m}=accountsFixture(),acc=await m.create({name:'أسرة نصف محذوفة',role:'family',password:pass,confirm:pass});
  dbs.delete(acc.database);const d=C.validate(central.saved.get(C.KEY));central.saved.set(C.KEY,{...d,accounts:d.accounts.map(a=>({...a,deleting:1}))});
  const dropped=[];await m.remove(acc.id,'',{drop:async n=>{dropped.push(n);dbs.delete(n);}});assert.deepEqual(dropped,[acc.database]);assert.equal((await m.list()).length,0);});
test('N43-01: a marked card with its data still present still needs the password, and an unmarked wrong password changes nothing',async()=>{
  const {m}=accountsFixture(),acc=await m.create({name:'أسرة محمية',role:'family',password:pass,confirm:pass});
  await assert.rejects(m.remove(acc.id,'wrong-password-123',{drop:async()=>{}}),/غير صحيحة/);assert.equal((await m.list())[0].deleting,undefined,'a wrong password does not even mark it');
  await assert.rejects(m.remove(acc.id,pass,{drop:async()=>{throw Error('x');}}));await assert.rejects(m.remove(acc.id,'wrong-password-123',{drop:async()=>{}}),/غير صحيحة/);assert.equal((await m.list()).length,1);});
test('N43-01 (0.45 review): if marking the card «deleting» fails, nothing is dropped and the account stays as it was',async()=>{
  const {central,dbs,m}=accountsFixture(),acc=await m.create({name:'أسرة الوسم',role:'family',password:pass,confirm:pass});
  const original=central.transaction.bind(central);let fail=true;central.transaction=(...args)=>{const tx=original(...args),get=tx.objectStore.bind(tx);tx.objectStore=name=>{const st=get(name),put=st.put;st.put=(v,k)=>{if(fail&&k===C.KEY&&v.accounts.some(a=>a.deleting))throw Error('injected mark failure');return put(v,k);};return st;};return tx;};
  const dropped=[];await assert.rejects(m.remove(acc.id,pass,{drop:async n=>{dropped.push(n);}}),/injected mark failure/);
  assert.deepEqual(dropped,[]);assert.ok(dbs.has(acc.database));assert.equal((await m.list())[0].deleting,undefined);const s=await m.login(acc.id,pass);s.database.close();
  fail=false;await m.remove(acc.id,pass,{drop:async n=>{dropped.push(n);dbs.delete(n);}});assert.equal((await m.list()).length,0);});
test('build 6 (م3): the purge also removes the child\'s kept partial recording, and never another child\'s',async()=>{const {db,a,b}=await twoChildren();
  db.saved.set('partial:'+a,{x:3});db.saved.set('partial:'+b,{x:4});
  await assert.rejects(S.purge(db,a,st=>({next:{...st,students:st.students.filter(s=>s.id!==a),activeStudentId:b,events:st.events.filter(e=>e.studentId!==a)},removed:st.events.filter(e=>e.studentId===a).map(e=>e.id),deletes:['draft:'+a,'partial:'+b]})));
  assert.equal(db.saved.has('partial:'+b),true);
  await S.purge(db,a,st=>({next:{...st,students:st.students.filter(s=>s.id!==a),activeStudentId:b,events:st.events.filter(e=>e.studentId!==a)},removed:st.events.filter(e=>e.studentId===a).map(e=>e.id),deletes:['draft:'+a,'partial:'+a]}));
  assert.equal(db.saved.has('partial:'+a),false);assert.equal(db.saved.has('partial:'+b),true);
  await assert.rejects(S.change(db,st=>({next:st,deletes:['voice:home']})),'only drafts and partials may be deleted this way');});
