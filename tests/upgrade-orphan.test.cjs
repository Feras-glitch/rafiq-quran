// N45-01 (0.46): data damaged by 0.44 (an indexed record whose child was deleted) is repaired when 0.46 opens it.
const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../dist/backup-core.js'),RQ=require('../dist/core.js'),S=require('../dist/storage.js'),{storage}=require('./storage-memory.cjs'),mushaf=require('../dist/data/mushaf.json');
const date='2026-10-30T10:00:00.000Z',audio='data:audio/wav;base64,AAAA',long='a'.repeat(80),b='b'.repeat(32);
const kid=id=>({id,name:'طفل',age:8,level:'foundation'});
const sub=(id,sid)=>({id,studentId:sid,type:'submission',createdAt:date,payload:{surah:'الإخلاص',range:'1-4',note:'',fromAyah:1,toAyah:4,kind:'memorization',audio}});
const backup=async db=>{const rows=await S.rows(db);return B.build(rows.find(r=>r.key==='state').value,rows,'pack',date,mushaf);};
// The state 0.44 left behind: the child's profile is gone, but a late record for it is in the index (with or without its cached view row).
async function damaged(withView){const db=storage([{key:'state',value:RQ.migrate({students:[kid(long),kid(b)],activeStudentId:b,events:[sub('sb',b),sub('late_044',long)]})}]);db.close=()=>{};
  if(withView)await S.readView(db);
  db.saved.set('state',{...db.saved.get('state'),students:[kid(b)],activeStudentId:b});/* as 0.44 purge + accepted late save left it */
  assert.ok(db.saved.get('state').eventIds.includes('late_044'));assert.equal(db.saved.has('event-view:late_044'),withView);await assert.rejects(backup(db),/غير مرتبط بطلاب الحزمة/,'the 0.44 damage blocks the backup');return db;}

for(const withView of [true,false])test(`N45-01: opening 0.44-damaged data (${withView?'with':'without'} its cached view) quarantines the orphan whole, removes it from the index, and the backup works again`,async()=>{
  const db=await damaged(withView),before=db.events.get('late_044');
  const st=await S.readView(db);/* the app's startup read */
  assert.ok(!st.events.some(e=>e.id==='late_044'),'out of the active state');assert.ok(!db.saved.get('state').eventIds.includes('late_044'),'out of the index');
  const q=db.saved.get('quarantine:late_044');assert.equal(q.reason,'سجل لطفل ليس على هذا الجهاز.');assert.deepEqual(q.row,before,'kept whole and recoverable, not reassigned');
  assert.deepEqual(st.events.map(e=>e.id),['sb'],'the other child untouched');await backup(db);
  const again=await S.readView(db);assert.deepEqual(again.events.map(e=>e.id),['sb'],'a second open is stable');assert.ok(db.saved.has('quarantine:late_044'));});

test('N45-01: a read-only read never rewrites anything; healthy data is not touched by the check',async()=>{
  const healthy=storage([{key:'state',value:RQ.migrate({students:[kid(b)],activeStudentId:b,events:[sub('sb',b)]})}]);healthy.close=()=>{};const st=await S.readView(healthy);assert.deepEqual(st.events.map(e=>e.id),['sb']);assert.equal([...healthy.saved.keys()].some(k=>k.startsWith('quarantine:')),false);
  const db=await damaged(true),snapshot=JSON.stringify([...db.saved]);await S.read(db).catch(()=>{});assert.equal(JSON.stringify([...db.saved]),snapshot,'read-only path changes nothing');});
