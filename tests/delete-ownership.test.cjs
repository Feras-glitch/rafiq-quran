// N43-02 / N43-04 (0.44, independent re-check of 0.43): deleting a child removes everything it owns, and a later backup still builds.
const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../dist/backup-core.js'),RQ=require('../dist/core.js'),M=require('../dist/manual-timing-core.js'),S=require('../dist/storage.js'),{storage}=require('./storage-memory.cjs'),mushaf=require('../dist/data/mushaf.json');
const date='2026-10-21T00:00:00.000Z',audio='data:audio/wav;base64,AAAA';
const kid=(id,name)=>({id,name,age:8,level:'foundation'});
function sub(id,sid){return {id,studentId:sid,type:'submission',createdAt:date,payload:{surah:'الإخلاص',range:'١–٤',note:'',fromAyah:1,toAyah:4,kind:'memorization',audio}};}
function timingFor(ev,sid){const d=M.describe([ev],sid,'submission',ev.id,mushaf,RQ.surahs);d.target={...d.target,...M.fingerprint(new Uint8Array([0,0,0]))};return {key:M.storageKey(d.target),value:{format:'rafiq-manual-timing',version:1,origin:'manual',target:d.target,durationMs:4000,segments:[[d.words[0][0],100,500]],revision:1}};}
async function fixture(){const a='a'.repeat(32),b='b'.repeat(32),ea=sub('sa',a),eb=sub('sb',b),ta=timingFor(ea,a),tb=timingFor(eb,b);
  const state=RQ.migrate({students:[kid(a,'أحمد'),kid(b,'مريم')],activeStudentId:a,events:[ea,eb]});
  const db=storage([{key:'state',value:state},ta,tb,{key:'draft:'+a,value:{id:'d',audio,context:{studentId:a,studentName:'أحمد',assignment:(({audio,...rest})=>rest)(ea.payload),assignmentId:'',kind:'memorization',studyDay:'2026-10-21'},createdAt:date}},
    {key:'quarantine:qa',value:{format:'rafiq-quarantine',version:1,id:'qa',reason:'x',quarantinedAt:date,kept:false,row:{...sub('qa',a)}}},
    {key:'quarantine:qb',value:{format:'rafiq-quarantine',version:1,id:'qb',reason:'x',quarantinedAt:date,kept:false,row:{...sub('qb',b)}}}]);db.close=()=>{};
  return {db,a,b,ta,tb};}
const purge=(db,sid)=>S.purge(db,sid,st=>({next:{...st,students:st.students.filter(s=>s.id!==sid),activeStudentId:st.students.find(s=>s.id!==sid).id,events:st.events.filter(e=>e.studentId!==sid)},removed:st.events.filter(e=>e.studentId===sid).map(e=>e.id),deletes:['draft:'+sid]}));
const backup=async db=>{const rows=await S.rows(db),state=rows.find(r=>r.key==='state').value;return B.build(state,rows,'pack',date,mushaf);};

test('N43-02: the backup builds before and after deleting a child; the child\'s timing, draft and attributable quarantine row go, the other child\'s stay',async()=>{
  const {db,a,b,ta,tb}=await fixture();await backup(db);
  await purge(db,a);
  assert.equal(db.saved.has(ta.key),false,'deleted child timing removed (was kept)');assert.equal(db.saved.has(tb.key),true,'other child timing kept');
  assert.equal(db.saved.has('draft:'+a),false);assert.equal(db.saved.has('quarantine:qa'),false,'attributable quarantine row removed');assert.equal(db.saved.has('quarantine:qb'),true);
  const pack=await backup(db);
  assert.ok(!JSON.stringify(pack).includes(a),'nothing of the deleted child in the backup');
  assert.deepEqual((await S.read(db)).deletedStudents,[a],'tombstone kept');});

test('N43-04: after the deletion, a late record or a recovered row for that child does not come back',async()=>{
  const {db,a}=await fixture();await purge(db,a);
  await assert.rejects(S.change(db,st=>({next:{...st,events:[...st.events,sub('late',a)]}})),/حُذف ملف هذا الطفل/);
  // an undecodable row of the child that becomes readable later: put it back outside the index as an orphan
  db.events.set('orphan',sub('orphan',a));/* recovered ciphertext, outside the index */const st=await S.change(db,st=>({next:st}),{view:true});assert.equal(db.events.has('orphan'),false,'discarded, not adopted');assert.ok(!st.events.some(e=>e.studentId===a));await backup(db);});

test('restoring the deleted child again (a deliberate restore) clears its tombstone',async()=>{
  const {db,a}=await fixture();await purge(db,a);
  const next=await S.change(db,st=>({next:{...st,students:[...st.students,kid(a,'أحمد')]}}));assert.equal(next.deletedStudents,undefined);});
