// Owner decision (2 Nov 2026): the app moves on by itself to the next surah — Juz ʿAmma upward from An-Nas, then Juz Tabarak in mushaf order.
const {test}=require('node:test'),assert=require('node:assert/strict');const J=require('../dist/journey-core.js'),RQ=require('../dist/core.js');
const {smart,decl,between,squash}=require('./source.cjs'); // review 1.0: the source is formatted; source text is compared without whitespace
const S=RQ.surahs,name=id=>S.find(s=>s.id===id).name;
test('the order: An-Nas → … → An-Naba, then Al-Mulk → … → Al-Mursalat; every surah once',()=>{
  assert.deepEqual(J.AUTO_ORDER.slice(0,3),[114,113,112]);assert.equal(J.AUTO_ORDER[36],78);assert.deepEqual(J.AUTO_ORDER.slice(37,39),[67,68]);assert.equal(J.AUTO_ORDER.at(-1),77);
  assert.equal(new Set(J.AUTO_ORDER).size,48);assert.deepEqual([...J.AUTO_ORDER].sort((a,b)=>a-b),S.map(s=>s.id).sort((a,b)=>a-b));});
test('the teacher\'s unfinished task comes first; a finished or missing one gives the next surah not done; a reading task is never replaced; all done keeps the last',()=>{
  const last={id:'a'.repeat(32),payload:{surah:'الملك',fromAyah:1,toAyah:30,kind:'memorization'}};
  assert.equal(J.currentTask({last,lastFinished:false,surahs:S}).id,last.id);
  let t=J.currentTask({last,lastFinished:true,isDone:id=>id>=112,surahs:S});assert.equal(t.auto,true);assert.equal(t.payload.surah,name(111));assert.equal(t.id,'auto:111');assert.equal(t.payload.toAyah,S.find(s=>s.id===111).count);
  t=J.currentTask({surahs:S});assert.equal(t.payload.surah,'الناس');
  const done=new Set(J.AUTO_ORDER.slice(0,37));t=J.currentTask({isDone:id=>done.has(id),surahs:S});assert.equal(t.payload.surah,'الملك','after ʿAmma, Al-Mulk');
  const reading={...last,payload:{...last.payload,kind:'reading'}};assert.equal(J.currentTask({last:reading,lastFinished:true,surahs:S}).id,last.id);
  t=J.currentTask({last,lastFinished:true,isDone:()=>true,surahs:S});assert.equal(t.id,last.id);assert.equal(t.allDone,true);const end=J.currentTask({isDone:()=>true,surahs:S});assert.equal(end.payload.surah,'المرسلات');assert.equal(end.allDone,true,'the whole path done, no teacher task: finished, never the introductory task (N-A19-02)');});

// The app's own currentTask (app.js), run alone in a VM as the reviewer does (review of 17756d0: N-A19-01/02/03).
const fs=require('node:fs'),vm=require('node:vm'),M=require('../dist/mushaf-core.js'),Rv=require('../dist/revision-core.js'),data=require('../dist/data/mushaf.json');
const sid='c'.repeat(32),fam='f'.repeat(32);let n=0;const id=()=>(++n).toString(16).padStart(32,'0'),su=x=>S.find(s=>s.name===x);
const stateOf=events=>RQ.migrate({students:[{id:sid,name:'x',age:8,level:'foundation'}],activeStudentId:sid,events});
function whole(name,extra={}){const s=su(name);return {id:id(),type:'submission',studentId:sid,createdAt:'2026-10-20T10:00:00Z',payload:{surah:name,kind:'memorization',fromAyah:1,toAyah:s.count,range:'x',note:'',study:M.plan(data,s.id,1,s.count,'surah'),studyDay:'2026-10-20',audio:'data:audio/mp4;base64,AAAA',...extra}};}
function app(st){const text=fs.readFileSync(__dirname+'/../dist/app.js','utf8'),body=between(text,'function currentTask(','const assignment');const env={state:st,mushaf:data,RQ,RQJourney:J,RQMushaf:M,RQRevision:Rv,surahs:S,localDay:()=>'2026-11-02',lastAssignment:()=>env.state.events.filter(e=>e.type==='assignment').at(-1)};vm.runInNewContext('let taskCache=null;'+body+';this.currentTask=currentTask;',env);return env;}
test('N-A19-01: a revision task is finished by revision recordings that cover it',()=>{const a={id:id(),type:'assignment',studentId:sid,createdAt:'2026-10-01T10:00:00Z',payload:{surah:'الكوثر',kind:'revision',fromAyah:1,toAyah:3,range:'x',note:''}};
  const st=stateOf([a]);assert.equal(app(st).currentTask().id,a.id);const r=whole('الكوثر',{kind:'revision',assignmentId:a.id});assert.equal(app(stateOf([a,r])).currentTask().auto,true);
  const mem=whole('الكوثر',{assignmentId:a.id});assert.equal(app(stateOf([a,mem])).currentTask().id,a.id,'a memorization recording does not finish a revision task');});
test('N-A19-02: the whole path done without any teacher task stays finished, never the introductory task',()=>{const st=stateOf(S.map(s=>whole(s.name,{assignmentId:'auto:'+s.id})));const t=app(st).currentTask();assert.ok(t);assert.notEqual(t.payload.surah,'الإخلاص');
  // Owner decision (10 Nov 2026), the mastery gate: recorded to the end is not finished. With every surah recorded and none recited whole, the path is not
  // «all done»: the oldest surah waits for its recital (tests/mastery-gate.test.cjs covers the gate and the finished path).
  assert.equal(t.allDone,undefined);assert.equal(t.gate.surah,114);assert.equal(t.waiting.length,S.length);});
test('N-A19-03: a judgement whose authority changes is followed at once (the cache keys on reviewAuthority)',()=>{const r=whole('الناس',{origin:'prior',purpose:'surah-recital'}),j={id:id(),type:'review',studentId:sid,createdAt:'2026-10-20T15:00:00Z',payload:{submissionId:r.id,kind:'memorization',result:'approved',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyAccount:fam}};
  const st=stateOf([r,j]);st.reviewAuthority={familyReviewIds:[j.id]};const env=app(st);assert.equal(env.currentTask().payload.surah,'الفلق');env.state={...st,reviewAuthority:{rejectedReviewIds:[j.id],familyReviewIds:[]}};assert.equal(env.currentTask().payload.surah,'الناس');});
