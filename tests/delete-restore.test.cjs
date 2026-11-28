// 0.45: the full delete/restore cycle from the independent re-check of 0.44 (N44-01, N44-02).
const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../dist/backup-core.js'),RQ=require('../dist/core.js'),M=require('../dist/manual-timing-core.js'),S=require('../dist/storage.js'),{storage}=require('./storage-memory.cjs'),mushaf=require('../dist/data/mushaf.json');
const date='2026-10-21T00:00:00.000Z',audio='data:audio/wav;base64,AAAA';
const kid=(id,name)=>({id,name,age:8,level:'foundation'});
const sub=(id,sid)=>({id,studentId:sid,type:'submission',createdAt:date,payload:{surah:'الإخلاص',range:'١–٤',note:'',fromAyah:1,toAyah:4,kind:'memorization',audio}});
function timingFor(ev){const d=M.describe([ev],ev.studentId,'submission',ev.id,mushaf,RQ.surahs);d.target={...d.target,...M.fingerprint(new Uint8Array([0,0,0]))};return {key:M.storageKey(d.target),value:{format:'rafiq-manual-timing',version:1,origin:'manual',target:d.target,durationMs:4000,segments:[[d.words[0][0],100,500]],revision:1}};}
const draftFor=(sid,ev)=>({key:'draft:'+sid,value:{id:'d'+sid.length,audio,context:{studentId:sid,studentName:'أحمد',assignment:(({audio,...rest})=>rest)(ev.payload),assignmentId:'',kind:'memorization',studyDay:'2026-10-21'},createdAt:date}});
function fixture(a='a'.repeat(32)){const b='b'.repeat(32),ea=sub('sa',a),eb=sub('sb',b),ta=timingFor(ea),tb=timingFor(eb);
  const db=storage([{key:'state',value:RQ.migrate({students:[kid(a,'أحمد'),kid(b,'مريم')],activeStudentId:a,events:[ea,eb]})},ta,tb,draftFor(a,ea)]);db.close=()=>{};return {db,a,b,ta,tb};}
const purge=(db,sid)=>S.purge(db,sid,st=>({next:{...st,students:st.students.filter(s=>s.id!==sid),activeStudentId:st.students.find(s=>s.id!==sid).id,events:st.events.filter(e=>e.studentId!==sid)},removed:st.events.filter(e=>e.studentId===sid).map(e=>e.id),deletes:['draft:'+sid]}));
const backup=async db=>{const rows=await S.rows(db);return B.build(rows.find(r=>r.key==='state').value,rows,'pack',date,mushaf);};
const restore=async(db,pack)=>{const rows=await S.rows(db),current=rows.find(r=>r.key==='state').value,plan=B.merge(current,rows,pack,mushaf);return S.change(db,()=>({next:plan.next,writes:plan.writes}),{rows:true});};
const other=async(db,b)=>{const st=await S.read(db);return JSON.stringify({p:st.students.find(s=>s.id===b),e:st.events.filter(e=>e.studentId===b).map(e=>e.id)});};

test('N44-01: backup → delete → backup → restore the first → backup → reopen; the restored child comes back with its records, draft and timing; the other child never changes',async()=>{
  const {db,a,b,ta,tb}=fixture(),before=await other(db,b);const first=await backup(db);
  await purge(db,a);assert.equal(await other(db,b),before);const mid=await backup(db);assert.ok(!JSON.stringify(mid).includes(a));
  await restore(db,first);/* was: «حُذف ملف هذا الطفل؛ لم يُحفظ السجل.» */
  const st=await S.read(db);assert.ok(st.students.some(s=>s.id===a));assert.deepEqual(st.events.filter(e=>e.studentId===a).map(e=>e.id),['sa']);assert.equal(st.deletedStudents,undefined,'tombstone cleared by the deliberate restore');
  const rows=await S.rows(db);assert.ok(rows.some(r=>r.key===ta.key),'timing restored');assert.ok(rows.some(r=>r.key==='draft:'+a),'draft restored');assert.ok(rows.some(r=>r.key===tb.key));
  assert.equal(await other(db,b),before);const after=await backup(db);assert.ok(JSON.stringify(after).includes(a));
  db.close();const again=await S.read(db);assert.ok(again.students.some(s=>s.id===a)&&again.events.some(e=>e.id==='sa'),'survives reopening');});

test('N44-01: a restore that fails does not lift the tombstone, and a late record is still refused afterwards',async()=>{
  const {db,a}=fixture();const first=await backup(db);await purge(db,a);
  await assert.rejects(S.change(db,()=>{throw Error('cancelled restore');}));assert.deepEqual((await S.read(db)).deletedStudents,[a]);
  await assert.rejects(S.change(db,st=>({next:{...st,events:[...st.events,sub('late',a)]}})),/لم يُحفظ السجل/);
  const broken={...first,records:{...first.records,students:first.records.students.filter(s=>s.id!==a)}};await assert.rejects(restore(db,broken));assert.deepEqual((await S.read(db)).deletedStudents,[a]);});

for(const len of [64,65,80,100])test(`N44-02: a valid ${len}-character child id keeps its tombstone; a late record is refused; the backup still builds`,async()=>{
  const id='a'.repeat(len);RQ.validateStudent(kid(id,'أحمد'));const {db}=fixture(id);await backup(db);await purge(db,id);
  assert.deepEqual((await S.read(db)).deletedStudents,[id],'was null for 65+ characters');
  await assert.rejects(S.change(db,st=>({next:{...st,events:[...st.events,sub('late_'+len,id)]}})),/لم يُحفظ السجل/,'was accepted for 80 characters');
  await backup(db);});

test('N44-02: even without a tombstone (an old one dropped from the list), no new record and no recovered row may exist without its child',async()=>{
  const {db,a}=fixture();await purge(db,a);
  await S.change(db,st=>({next:{...st,deletedStudents:[]}}));assert.equal((await S.read(db)).deletedStudents,undefined);
  await assert.rejects(S.change(db,st=>({next:{...st,events:[...st.events,sub('late2',a)]}})),/لم يُحفظ السجل/);
  db.events.set('orphan2',sub('orphan2',a));const st=await S.change(db,s=>({next:s}),{view:true});assert.ok(!st.events.some(e=>e.id==='orphan2'));assert.ok(db.saved.has('quarantine:orphan2'),'kept in quarantine, out of the index');await backup(db);});
