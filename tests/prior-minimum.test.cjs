// Owner decisions (1 Nov 2026): «أحفظها من قبل», a daily minimum of new memorization by age, and no maximum after the day's review.
const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../dist/cumulative-core.js'),S=require('../dist/revision-core.js'),M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),L=require('../dist/learning-core.js'),B=require('../dist/backup-core.js'),J=require('../dist/journey-core.js'),data=require('../dist/data/mushaf.json');
const sid='c'.repeat(32),fam='f'.repeat(32);let n=0;const id=()=>(++n).toString(16).padStart(32,'0');
const coverage=C.createCoverage(data),withSurah=p=>coverage({...p,surahId:RQ.surahs.find(s=>s.name===p.surah)?.id});
const surah=name=>RQ.surahs.find(s=>s.name===name),wordsOf=name=>data.words.filter(w=>w[1]===surah(name).id);
// The recital exactly as the app records it (learning.js activeRecitalContext + recording.js approveRecordingDraft).
function recital(name,day='2026-10-20',prior=true){const su=surah(name);return {id:id(),type:'submission',studentId:sid,createdAt:day+'T10:00:00.000Z',payload:{surah:name,fromAyah:1,toAyah:su.count,kind:'memorization',range:'السورة كاملة',note:prior?'أحفظها من قبل: أسمّع السورة كاملة من حفظي':'تسميع السورة كاملة للشهادة',purpose:'surah-recital',...(prior?{origin:'prior'}:{}),study:M.plan(data,su.id,1,su.count,'surah'),studyDay:day,assignmentId:'',audio:'data:audio/mp4;base64,AAAA'}};}
// The family judgement exactly as app.js FAMILY_JUDGEMENTS / addFamilyJudgement writes it.
const FJ={'by-heart':{result:'approved',recall:3,accuracy:3,fluency:3,progress:'mastered'},'little-help':{result:'practice',recall:2,accuracy:2,fluency:2,progress:'improving'},again:{result:'practice',recall:1,accuracy:1,fluency:1,progress:'practice'}};
function judge(sub,j,at=sub.createdAt.slice(0,10)+'T18:00:00.000Z'){const v=FJ[j];return {id:id(),type:'review',studentId:sid,createdAt:at,payload:{submissionId:sub.id,kind:'memorization',result:v.result,note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:v.accuracy,fluency:v.fluency,recall:v.recall},recallEvidence:'observed-first',progress:v.progress,starOne:'سمعه أحد الكبار في البيت',starTwo:'x',nextStep:'x',by:'family',familyJudgement:j,familyAccount:fam,voiceMushaf:'excluded'}};}
const stateOf=(events,age=8)=>({students:[{id:sid,name:'x',age,level:'foundation',reviewMinutes:10}],events});
const plan=(st,day)=>C.organize(st,sid,day,L.reviewQueue(S.plans(st,sid,data),st.events,sid),withSurah,S.eventDay,S.plus,(p,ex,b)=>S.splitRange(data,p,{budget:b,exclude:ex}));
const ledgerWords=(st,name)=>new Set(S.plans(st,sid,data).filter(p=>p.submission.payload.surah===name).flatMap(p=>[...withSurah(p.submission.payload).words]));
/* build 11 (owner, 10 Nov 2026): a recording made alone holds the surah provisionally; the direct recital (witnessed) establishes it */const held=(st,name)=>M.completedSurahs(data,RQ.surahs,st.events,sid,i=>RQ.latestReview(st,i)).find(c=>c.surah.name===name)?.status,live=r=>({...r,id:id(),payload:{...r.payload,witnessed:true}});
const certified=(st,name)=>M.completedSurahs(data,RQ.surahs,st.events,sid,i=>RQ.latestReview(st,i)).some(c=>c.surah.name===name&&c.status==='certified');

test('every recorded and judged event passes the app\'s own validation; origin «prior» is accepted only on a whole-surah recital',()=>{
  const r=recital('النبأ');RQ.validateEvent(r);for(const j of Object.keys(FJ))RQ.validateEvent(judge(r,j));
  assert.throws(()=>RQ.validateEvent({...r,payload:{...r.payload,origin:'other'}}),/أحفظها من قبل/);
  const {purpose,...plain}=r.payload;assert.throws(()=>RQ.validateEvent({...r,payload:{...plain,study:M.plan(data,surah('النبأ').id,1,5,'3'),toAyah:5}}));
  M.validateStudy(data,r.payload.study,surah('النبأ').id,1,surah('النبأ').count);});

test('unjudged: no effect yet — not in the review cycle, the new lesson is not skipped, and it does not use the day\'s new memorization',()=>{
  const r=recital('النبأ'),st=stateOf([r]);const x=S.priorRecitals(st,sid).get('النبأ');assert.equal(x.status,'pending');assert.equal(x.pending,true);
  assert.equal(ledgerWords(st,'النبأ').size,0);assert.equal(plan(st,'2026-10-21').knownWords,0);assert.equal(J.newLoad(st.events,sid,'2026-10-20',1).used,0);
  assert.equal(certified(st,'النبأ'),false);});

test('«سمّعها من حفظه»: held now (the certificate by a direct recital), the whole surah enters the review cycle, and the new lesson skips it',()=>{
  const r=recital('النبأ'),st=stateOf([r,judge(r,'by-heart')]);const x=S.priorRecitals(st,sid).get('النبأ');assert.equal(x.status,'known');
  assert.equal(certified(st,'النبأ'),false);assert.equal(held(st,'النبأ'),'provisional');const lv=live(r);assert.equal(certified(stateOf([lv,judge(lv,'by-heart')]),'النبأ'),true,'recited before a person and judged, it is certified');const all=withSurah(r.payload).words.size;assert.equal(ledgerWords(st,'النبأ').size,all);
  const p=plan(st,'2026-10-21');assert.equal(p.knownWords,all);let offered=false;for(let k=0;k<30&&!offered;k++)offered=plan(st,S.plus('2026-10-21',k)).selected.some(y=>y.submission.payload.surah==='النبأ');assert.ok(offered,'it comes up in review');});

test('«بمساعدة قليلة»: known (no new lesson) and back in review within days, but no certificate until a later recital is approved',()=>{
  const r=recital('النبأ'),st=stateOf([r,judge(r,'little-help')]);assert.equal(S.priorRecitals(st,sid).get('النبأ').status,'known');assert.equal(certified(st,'النبأ'),false);
  const pl=S.plans(st,sid,data).filter(p=>p.submission.payload.surah==='النبأ');assert.ok(pl.length>0);assert.ok(pl.every(p=>p.due<=S.plus('2026-10-20',3)),'review within three days: '+pl.map(p=>p.due));
  const again=live(recital('النبأ','2026-10-25'));st.events.push(again,judge(again,'by-heart'));assert.equal(certified(st,'النبأ'),true,'a later direct recital, approved, certifies');});

test('«نعيدها غدًا»: not known — out of the review cycle, the new lesson keeps the surah, and the recording stays in the record',()=>{
  const r=recital('النبأ'),st=stateOf([r,judge(r,'again')]);const x=S.priorRecitals(st,sid).get('النبأ');assert.equal(x.status,'again');assert.ok(x.excluded.has(r.id));
  assert.equal(ledgerWords(st,'النبأ').size,0);assert.equal(plan(st,'2026-10-21').knownWords,0);assert.ok(st.events.some(e=>e.id===r.id),'recording kept');
  // portions memorized afterwards enter the cycle as usual, the failed recital still does not
  const part={id:id(),type:'submission',studentId:sid,createdAt:'2026-10-22T10:00:00.000Z',payload:{surah:'النبأ',fromAyah:1,toAyah:5,kind:'memorization',range:'١–٥',note:'',study:M.plan(data,surah('النبأ').id,1,surah('النبأ').count,'4'),audio:'data:audio/mp4;base64,AAAA'}};
  const d=M.details(data,part.payload.study);part.payload.toAyah=d.toAyah;st.events.push(part);assert.ok(ledgerWords(st,'النبأ').size>0);assert.ok([...ledgerWords(st,'النبأ')].every(w=>w>=part.payload.study.fromWord&&w<=part.payload.study.toWord));});

test('a later «نعيدها غدًا» on a surah already known is an ordinary observation, not a revocation; a changed judgement on the same recording is followed',()=>{
  const a=recital('النبأ','2026-10-20'),b=recital('النبأ','2026-10-27'),st=stateOf([a,judge(a,'by-heart'),b,judge(b,'again')]);const x=S.priorRecitals(st,sid).get('النبأ');
  assert.equal(x.status,'known');assert.equal(x.excluded.size,0);assert.ok(ledgerWords(st,'النبأ').size>0);
  const c=recital('الملك'),st2=stateOf([c,judge(c,'by-heart','2026-10-20T18:00:00.000Z'),judge(c,'again','2026-10-20T19:00:00.000Z')]);assert.equal(S.priorRecitals(st2,sid).get('الملك').status,'again','the family\'s updated judgement wins');assert.equal(ledgerWords(st2,'الملك').size,0);});

test('an ordinary whole-surah recital (portions done, no origin) keeps its old behaviour',()=>{
  const r=recital('النبأ','2026-10-20',false),st=stateOf([r]);assert.equal(S.priorRecitals(st,sid).size,0);assert.ok(ledgerWords(st,'النبأ').size>0,'as before: the recording is in the ledger');});

test('the status travels in a backup: the other install derives the same known / certified surahs',()=>{
  const a=recital('النبأ'),b=recital('عبس'),st=RQ.migrate(stateOf([a,judge(a,'by-heart'),b,judge(b,'again')]));const pack=B.build(st,[{key:'state',value:st}],'p1','2026-10-21T00:00:00Z',data);
  const other=RQ.migrate({students:st.students,events:pack.records.events});const x=S.priorRecitals(other,sid);assert.equal(x.get('النبأ').status,'known');assert.equal(x.get('عبس').status,'again');assert.equal(held(other,'النبأ'),'provisional');});

test('daily minimum by age: 6–7 → 4 lines, 8–10 → 8 lines, 11 and over → a page of 15 lines; the child may choose more, never less; the light day stays at one ayah',()=>{
  const expect={6:'4',7:'4',8:'8',9:'8',10:'8',11:'15',12:'15'};for(const [a,q] of Object.entries(expect)){assert.equal(J.minimumQuota(+a),q);assert.ok(J.quotaOptions(+a).every(o=>J.NOMINAL[o]>=J.NOMINAL[q]));assert.equal(J.quotaOptions(+a)[0],q);}
  assert.equal(J.effectiveQuota('3',8,false),'8','a stored choice below the minimum is raised');assert.equal(J.effectiveQuota('10',8,false),'10');assert.equal(J.effectiveQuota('page',12,false),'15','"to the end of the page" can be shorter than 15 lines');
  assert.equal(J.effectiveQuota(undefined,7,false),'4');for(const a of [6,9,12])assert.equal(J.effectiveQuota('pages2',a,true),'ayah');});

test('the new quotas 4, 8 and 15 plan valid portions everywhere: each passes validateStudy and holds the line count (plus the snapped end)',()=>{
  const ix=M.index(data);let cases=0;for(const su of RQ.surahs)for(const q of ['4','8','15']){let start=0;for(let guard=0;guard<40;guard++){const st=M.plan(data,su.id,1,su.count,q,start),d=M.details(data,st);M.validateStudy(data,st,su.id,d.fromAyah,d.toAyah);cases++;
   const lines=new Set();for(let w=st.fromWord;w<=st.toWord;w++)lines.add(ix.lineByWord.get(w));assert.ok(lines.size<=+q+1||M.validEnd(data,ix,st.toWord),su.name+' '+q);const next=M.nextStart(data,st,su.id,1,su.count);if(!next)break;start=next;}}
  assert.ok(cases>200,String(cases));});

test('no maximum: the first portion is the minimum; more follow once the day\'s review is done; a recital does not count as new memorization',()=>{
  const day='2026-10-20',su=surah('الملك'),p1={id:id(),type:'submission',studentId:sid,createdAt:day+'T09:00:00.000Z',payload:{surah:'الملك',fromAyah:1,toAyah:3,kind:'memorization',range:'x',note:'',study:M.plan(data,su.id,1,su.count,'8'),studyDay:day,audio:'data:audio/mp4;base64,AAAA'}};
  assert.equal(J.continueLoad([],sid,day,5).remaining,1,'the day\'s first portion is always open');
  let l=J.continueLoad([p1],sid,day,2);assert.equal(l.remaining,0);assert.equal(l.blockedByReview,true);
  l=J.continueLoad([p1],sid,day,0);assert.equal(l.remaining,Infinity);assert.equal(l.blockedByReview,false);
  const many=[p1,...[2,3,4,5,6].map(k=>({...p1,id:id(),payload:{...p1.payload,study:{...p1.payload.study,fromWord:p1.payload.study.fromWord+k}}}))];assert.equal(J.continueLoad(many,sid,day,0).remaining,Infinity,'no ceiling');
  assert.equal(J.continueLoad([recital('النبأ',day)],sid,day,3).used,0);});

test('a portion memorized today is not asked for review the same day (first review tomorrow), so «review before new» does not make every extra portion wait for its own review',()=>{
  const day='2026-10-20',su=surah('الملك'),st=stateOf([]);const p1={id:id(),type:'submission',studentId:sid,createdAt:day+'T09:00:00.000Z',payload:{surah:'الملك',fromAyah:1,toAyah:1,kind:'memorization',range:'x',note:'',study:M.plan(data,su.id,1,su.count,'8'),studyDay:day,audio:'data:audio/mp4;base64,AAAA'}};
  p1.payload.toAyah=M.details(data,p1.payload.study).toAyah;st.events.push(p1);let p=plan(st,day);assert.equal(p.selected.length,0,'nothing to review today');
  assert.equal(J.continueLoad(st.events,sid,day,p.selected.filter(x=>!x.attempt).length).remaining,Infinity);
  p=plan(st,S.plus(day,1));assert.ok(p.selected.some(x=>x.submission.payload.surah==='الملك'),'reviewed the next day');
  // a teacher's own date on today's recording is kept
  const r={id:id(),type:'review',studentId:sid,createdAt:day+'T12:00:00.000Z',payload:{submissionId:p1.id,result:'approved',note:'',nextDate:day,criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first'}};st.events.push(r);
  assert.ok(plan(st,day).selected.some(x=>x.review.id===r.id),'the teacher\'s same-day appointment stays');});
