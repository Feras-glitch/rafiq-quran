// Owner decisions (10 Nov 2026): the mastery gate — a surah is finished when its whole recital is judged good, and at most two surahs may wait for
// their recital before anything new opens; and the daily portion that starts from the age and follows the judged recitals.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {smart,decl,between,squash}=require('./source.cjs'); // review 1.0: the source is formatted; source text is compared without whitespace
const J=require('../dist/journey-core.js'),RQ=require('../dist/core.js'),M=require('../dist/mushaf-core.js'),Rv=require('../dist/revision-core.js'),data=require('../dist/data/mushaf.json');
const S=RQ.surahs,name=id=>S.find(s=>s.id===id).name,set=(...ids)=>id=>ids.includes(id);

test('gate: one surah waiting → the next opens; two waiting → nothing new until the oldest is recited',()=>{
  assert.equal(J.GATE_LIMIT,2);
  let t=J.currentTask({isDone:set(114),isPassed:()=>false,surahs:S});assert.equal(t.id,'auto:113');assert.equal(t.gate,undefined);assert.deepEqual(t.waiting,[114]);
  t=J.currentTask({isDone:set(114,113),isPassed:()=>false,surahs:S});assert.deepEqual(t.gate,{surah:114,pending:false});assert.equal(t.id,'auto:114');assert.equal(t.payload.surah,name(114));assert.equal(t.payload.toAyah,6);assert.deepEqual(t.waiting,[114,113]);
  t=J.currentTask({isDone:set(114,113),isPassed:set(114),surahs:S});assert.equal(t.gate,undefined);assert.equal(t.id,'auto:112','the recital judged good opens the next surah');assert.deepEqual(t.waiting,[113]);
  t=J.currentTask({isDone:set(114,113,112),isPassed:set(113),surahs:S});assert.equal(t.gate.surah,114,'the oldest in the path order');
  // without isPassed (callers and tools written before the gate) nothing changes
  t=J.currentTask({isDone:set(114,113),surahs:S});assert.equal(t.id,'auto:112');assert.equal(t.waiting,undefined);});
test('gate: a recital waiting for the adults moves the child to the next waiting surah; all recited → «we wait for the adults»',()=>{
  let t=J.currentTask({isDone:set(114,113),isPassed:()=>false,recitalPending:set(114),surahs:S});assert.deepEqual(t.gate,{surah:113,pending:false});
  t=J.currentTask({isDone:set(114,113),isPassed:()=>false,recitalPending:set(114,113),surahs:S});assert.deepEqual(t.gate,{surah:114,pending:true});});
test('gate: it holds against the child\'s own pick, and never against a teacher\'s unfinished task',()=>{
  const chosen={surah:100,fromAyah:1,at:'2026-11-10T10:00:00Z',finished:false};
  let t=J.currentTask({isDone:set(114,113),isPassed:()=>false,surahs:S,chosen});assert.equal(t.gate.surah,114,'a pick does not open a new surah while two wait');
  t=J.currentTask({isDone:set(114),isPassed:()=>false,surahs:S,chosen});assert.equal(t.id,'pick:100:1');assert.deepEqual(t.waiting,[114]);
  const last={id:'a'.repeat(32),createdAt:'2026-11-09T10:00:00Z',payload:{surah:'الملك',fromAyah:1,toAyah:30,kind:'memorization'}};
  t=J.currentTask({last,lastFinished:false,isDone:set(114,113),isPassed:()=>false,surahs:S});assert.equal(t.id,last.id);assert.equal(t.gate,undefined);assert.deepEqual(t.waiting,[114,113]);
  t=J.currentTask({last,lastFinished:true,isDone:set(114,113),isPassed:()=>false,surahs:S});assert.equal(t.gate.surah,114,'once the teacher\'s task is finished the gate applies');});
test('gate: everything recorded but some surahs waiting → they are recited one by one; all passed → the path is done',()=>{
  const all=new Set(J.AUTO_ORDER);let t=J.currentTask({isDone:id=>all.has(id),isPassed:id=>id!==77,surahs:S});assert.equal(t.gate.surah,77);assert.equal(t.allDone,undefined);
  t=J.currentTask({isDone:id=>all.has(id),isPassed:id=>all.has(id),surahs:S});assert.equal(t.allDone,true);assert.equal(t.payload.surah,name(77));});

// the app's own currentTask, run alone in a VM, with real records: the family's «سمّعها من حفظه» on a whole-surah recital is what passes a surah
const sid='c'.repeat(32);let n=0;const id=()=>(++n).toString(16).padStart(32,'0'),su=x=>S.find(s=>s.name===x);
const stateOf=events=>RQ.migrate({students:[{id:sid,name:'x',age:8,level:'foundation'}],activeStudentId:sid,events});
function whole(sname,extra={}){const s=su(sname);return {id:id(),type:'submission',studentId:sid,createdAt:'2026-11-01T10:00:00Z',payload:{surah:sname,kind:'memorization',fromAyah:1,toAyah:s.count,range:'x',note:'',study:M.plan(data,s.id,1,s.count,'surah'),studyDay:'2026-11-01',audio:'data:audio/mp4;base64,AAAA',...extra}};}
const recital=sname=>whole(sname,{purpose:'surah-recital',retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:'unaided'}});
const judge=(sub,recall,at='2026-11-02T10:00:00Z')=>({id:id(),type:'review',studentId:sid,createdAt:at,payload:{submissionId:sub.id,kind:'memorization',result:recall===3?'approved':'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:recall,fluency:recall,recall},recallEvidence:'observed-first',progress:recall===3?'mastered':'practice',by:'family',familyJudgement:recall===3?'by-heart':recall===2?'little-help':'again',starOne:'x',starTwo:'y',nextStep:'z'}});
function app(st){const text=fs.readFileSync(__dirname+'/../dist/app.js','utf8'),body=between(text,'function currentTask(','const assignment');const env={state:st,mushaf:data,RQ,RQJourney:J,RQMushaf:M,RQRevision:Rv,surahs:S,localDay:()=>env.today||'2026-11-02',lastAssignment:()=>env.state.events.filter(e=>e.type==='assignment').at(-1)};vm.runInNewContext('let taskCache=null;'+body+';this.currentTask=currentTask;',env);return env;}
const authority=st=>({...st,reviewAuthority:{familyReviewIds:st.events.filter(e=>e.type==='review').map(e=>e.id),verifiedReviewIds:[],rejectedReviewIds:[],strictStudents:[]}});
test('app: recorded surahs wait; the family\'s «سمّعها من حفظه» on the whole recital passes one; «بمساعدة قليلة» and «نعيدها» do not',()=>{
  const a=whole('الناس',{assignmentId:'auto:114'}),b=whole('الفلق',{assignmentId:'auto:113'});
  let t=app(stateOf([a])).currentTask();assert.equal(t.id,'auto:113');assert.deepEqual([...t.waiting],[114]);
  t=app(stateOf([a,b])).currentTask();assert.equal(t.gate.surah,114);assert.equal(t.gate.pending,false);
  const r=recital('الناس');t=app(stateOf([a,b,r])).currentTask();assert.equal(t.gate.surah,113,'his recital of An-Nas waits for the adults; Al-Falaq is next to recite');
  for(const weak of [2,1]){t=app(authority(stateOf([a,b,r,judge(r,weak)]))).currentTask();assert.equal(t.gate.surah,114,'judged '+weak+': not passed, recite it again');}
  t=app(authority(stateOf([a,b,r,judge(r,3)]))).currentTask();assert.equal(t.gate,undefined);assert.equal(t.id,'auto:112');assert.deepEqual([...t.waiting],[113]);
  // a family judgement this account does not accept (not in its authority) passes nothing
  t=app({...stateOf([a,b,r,judge(r,3)]),reviewAuthority:{familyReviewIds:[],verifiedReviewIds:[],rejectedReviewIds:[],strictStudents:[]}}).currentTask();assert.equal(t.gate?.surah,113,'the unaccepted judgement leaves the recital waiting');
  // a judged-good ordinary portion is not a whole recital
  t=app(authority(stateOf([a,b,judge(a,3)]))).currentTask();assert.equal(t.gate.surah,114);});
test('app: a surah known «من قبل» is passed and never waits',()=>{
  const p=whole('الناس',{purpose:'surah-recital',origin:'prior',retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:'unaided'}}),b=whole('الفلق',{assignmentId:'auto:113'}),c=whole('الإخلاص',{assignmentId:'auto:112'});
  let t=app(authority(stateOf([p,judge(p,3),b]))).currentTask();assert.equal(t.id,'auto:112');assert.deepEqual([...t.waiting],[113]);
  t=app(authority(stateOf([p,judge(p,3),b,c]))).currentTask();assert.equal(t.gate.surah,113);});

test('portion: the age to start; struggle steps it down, steady recitals step it up; never off the ladder',()=>{
  assert.deepEqual(J.LADDER,['3','4','5','6','7','8','10','15']); // build 7: 5 and 7 lines
  for(const [age,base] of [[6,'4'],[8,'8'],[11,'15']]){assert.equal(J.adaptiveMinimum(age,null).quota,base);assert.equal(J.adaptiveMinimum(age,{again:2,effort:1,easy:0}).quota,base,'fewer than four judgements: no change');}
  assert.equal(J.adaptShift({again:2,effort:0,easy:3}),-1,'0.4');assert.equal(J.adaptShift({again:1,effort:1,easy:3}),0,'0.3');assert.equal(J.adaptShift({again:3,effort:1,easy:1}),-2,'0.7');assert.equal(J.adaptShift({again:0,effort:4,easy:0}),-1,'all with a little help: 0.5');
  assert.equal(J.adaptShift({again:0,effort:0,easy:5}),0,'steady but fewer than six');assert.equal(J.adaptShift({again:0,effort:1,easy:9}),1,'0.05 over ten');assert.equal(J.adaptShift({again:0,effort:1,easy:5}),1,'0.083');assert.equal(J.adaptShift({again:1,effort:0,easy:5}),0,'0.167');
  assert.equal(J.adaptiveMinimum(8,{again:2,effort:0,easy:3}).quota,'7');assert.equal(J.adaptiveMinimum(8,{again:4,effort:0,easy:0}).quota,'6');assert.equal(J.adaptiveMinimum(8,{easy:7}).quota,'10');
  assert.equal(J.adaptiveMinimum(6,{again:4}).quota,'3','the bottom of the ladder');assert.equal(J.adaptiveMinimum(11,{easy:9}).quota,'15','the top of the ladder');});
test('portion: the child\'s larger pick counts only while he is not stepped down; the adults\' pin overrides everything; a light day stays one ayah',()=>{
  assert.equal(J.effectiveQuota('10',8,false),'10');assert.equal(J.effectiveQuota('10',8,false,{evidence:{again:2,easy:3}}),'7','stepped down: his larger pick is not used');assert.equal(J.effectiveQuota('4',8,false),'8','below the minimum is not his to pick');
  assert.equal(J.effectiveQuota('pages2',8,false,{evidence:{easy:8}}),'pages2');assert.equal(J.effectiveQuota(undefined,8,false,{evidence:{easy:8}}),'10');
  assert.equal(J.effectiveQuota('3',11,false,{fixed:true}),'3');assert.equal(J.effectiveQuota('15',6,false,{fixed:true,evidence:{again:9}}),'15','pinned: nothing adapts');assert.equal(J.effectiveQuota(undefined,8,false,{fixed:true}),'8','a pin without a portion falls back');
  assert.equal(J.effectiveQuota('10',8,true),'ayah');assert.equal(J.effectiveQuota('3',11,true,{fixed:true}),'ayah');
  assert.deepEqual(J.quotaOptions(8),['8','10','15','pages2']);assert.deepEqual(J.quotaOptions(8,{evidence:{again:2,easy:3}}),['7']);assert.deepEqual(J.quotaOptions(8,{fixed:true}),[]);assert.deepEqual(J.quotaOptions(8,{evidence:{easy:8}}),['10','15','pages2']);});
test('portion: the pin is a profile field the adults own; the evidence counts only judged memorization recitals of the last two weeks',()=>{
  const base={id:sid,name:'x',age:8,level:'foundation'};assert.doesNotThrow(()=>RQ.validateStudent({...base,quotaFixed:true,dailyQuota:'6'}));assert.throws(()=>RQ.validateStudent({...base,quotaFixed:'yes'}));
  const guard=fs.readFileSync('dist/access.js','utf8');smart(guard,/const \{dailyQuota,studyStart,chosenTask,\.\.\.protectedFields\}=profile/,'quotaFixed is not among the fields a child may change');
  const text=fs.readFileSync('dist/mushaf.js','utf8'),a=text.indexOf('function quotaEvidence('),b=text.indexOf('\nfunction quotaOpts',a);
  const mk=(at,recall,extra={})=>{const s=whole('الناس',extra),r=judge(s,recall,at);return [s,r];};
  const now=Date.parse('2026-11-10T12:00:00Z'),events=[...mk('2026-11-09T10:00:00Z',3),...mk('2026-11-08T10:00:00Z',2),...mk('2026-11-07T10:00:00Z',1),...mk('2026-10-20T10:00:00Z',1),...mk('2026-11-09T10:00:00Z',1,{kind:'reading'}),whole('الفلق')];
  const st=authority(stateOf(events)),env={state:st,RQ,RQJourney:J,RQRevision:Rv,Date:Object.assign(function(...x){return new Date(...x)},{now:()=>now,parse:Date.parse})};
  const fn=vm.runInNewContext(text.slice(a,b)+';quotaEvidence',env);assert.deepEqual({...fn(sid)},{again:1,effort:1,easy:1},'the old judgement, the reading recital and the unjudged recording are no evidence');});
test('app (build 8): the three-day grace of build 6 is gone — unjudged recitals hold the new surah however long they wait',()=>{
  const a=whole('الناس',{assignmentId:'auto:114'}),b=whole('الفلق',{assignmentId:'auto:113'}),r1=recital('الناس'),r2=recital('الفلق');
  for(const day of ['2026-11-03','2026-11-04','2026-11-20']){const env=app(stateOf([a,b,r1,r2]));env.today=day;const t=env.currentTask();assert.equal(t.gate.pending,true,day);assert.deepEqual([...t.waiting],[114,113]);}});
