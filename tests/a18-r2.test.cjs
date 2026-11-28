// Review of 15d103a (ChatGPT, 1 Nov 2026): N-A18-01, N-A18-02, N-A18-03 and N-A08-R3-01. Every test here fails on 15d103a.
process.env.TZ='Africa/Cairo';/* before any Date use: the day policy is tested away from UTC */
const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../dist/cumulative-core.js'),S=require('../dist/revision-core.js'),M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),L=require('../dist/learning-core.js'),J=require('../dist/journey-core.js'),data=require('../dist/data/mushaf.json');
const sid='c'.repeat(32),fam='f'.repeat(32);let n=0;const id=()=>(++n).toString(16).padStart(32,'0');
const su=name=>RQ.surahs.find(s=>s.name===name),coverage=C.createCoverage(data),cov=p=>coverage({...p,surahId:su(p.surah).id});
const stateOf=(events,minutes=5)=>({students:[{id:sid,name:'x',age:8,level:'foundation',reviewMinutes:minutes}],events});
const plan=(st,day)=>C.organize(st,sid,day,L.reviewQueue(S.plans(st,sid,data),st.events,sid),cov,S.eventDay,S.plus,(p,ex,b)=>S.splitRange(data,p,{budget:b,exclude:ex}));
function recital(name,day='2026-10-20'){const s=su(name);return {id:id(),type:'submission',studentId:sid,createdAt:day+'T10:00:00.000Z',payload:{surah:name,kind:'memorization',fromAyah:1,toAyah:s.count,range:'السورة كاملة',note:'',origin:'prior',purpose:'surah-recital',study:M.plan(data,s.id,1,s.count,'surah'),studyDay:day,audio:'data:audio/mp4;base64,AAAA'}};}
function part(name,day,q,start=0){const s=su(name),study=M.plan(data,s.id,1,s.count,q,start),d=M.details(data,study);return {id:id(),type:'submission',studentId:sid,createdAt:day+'T10:00:00.000Z',payload:{surah:name,kind:'memorization',fromAyah:d.fromAyah,toAyah:d.toAyah,range:'x',note:'',study,studyDay:day,audio:'data:audio/mp4;base64,AAAA'}};}
const family=(sub,j,at)=>({id:id(),type:'review',studentId:sid,createdAt:at||sub.createdAt.slice(0,10)+'T18:00:00.000Z',payload:{submissionId:sub.id,kind:'memorization',result:j==='by-heart'?'approved':'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{'by-heart':{accuracy:3,fluency:3,recall:3},'little-help':{accuracy:2,fluency:2,recall:2},again:{accuracy:1,fluency:1,recall:1}}[j],recallEvidence:'observed-first',by:'family',familyJudgement:j,familyAccount:fam}});
const teacher=(sub,recall,nextDate)=>({id:id(),type:'review',studentId:sid,createdAt:sub.createdAt.slice(0,10)+'T18:00:00.000Z',payload:{submissionId:sub.id,kind:'memorization',result:recall===3?'approved':'practice',note:'',nextDate,scheduleMode:'manual',criteria:{accuracy:recall,fluency:recall,recall},recallEvidence:'observed-first'}});
const certified=(st,name)=>M.completedSurahs(data,RQ.surahs,st.events,sid,i=>RQ.latestReview(st,i)).some(c=>c.surah.name===name&&c.status==='certified');

test('N-A18-01: a teacher\'s explicit date on a «من قبل» recital judged «again» stays actionable — split into parts when long — while the surah stays not known, uncertified, and out of the automatic cycle',()=>{
  const a=recital('الملك'),r=teacher(a,1,'2026-10-21'),st=stateOf([a,r]);RQ.validateEvent(r);
  assert.equal(S.priorRecitals(st,sid).get('الملك').status,'again');assert.equal(certified(st,'الملك'),false);
  const p=plan(st,'2026-10-21'),mine=p.all.filter(x=>x.review.id===r.id);assert.ok(mine.length>0,'the appointment is in the plan');assert.ok(mine.every(x=>x.part),'33 lines over a 15-line day: parts');assert.equal(p.selected[0].review.id,r.id);
  assert.equal(S.plans(st,sid,data).filter(x=>x.automatic&&x.submission.payload.surah==='الملك').length,0,'no automatic cycle piece');
  // the family's «again» without a date still leaves nothing to plan; the recording stays
  const b=recital('النبأ'),st2=stateOf([b,family(b,'again')]);assert.equal(plan(st2,'2026-10-21').all.length,0);assert.ok(st2.events.includes(b));});

test('N-A18-02: a recent piece larger than the recent share but within the day is served on an empty day, and the next day\'s forecast shows it',()=>{
  const a=part('الملك','2026-10-20','8'),st=stateOf([a]);assert.equal(cov(a.payload).lines.size,9);const p=plan(st,'2026-10-21');
  assert.deepEqual(p.selected.map(x=>x.submission.id),[a.id]);assert.equal(p.diagnostics.deferredCount,0);assert.equal(p.stalled,false);
  assert.ok(plan(st,'2026-10-20').forecast[1].items.some(x=>x.submission.id===a.id),'forecast for the 21st');});

test('N-A18-02: the share still protects the cycle — unused minutes are lent only after the other pieces had their place',()=>{
  const old=part('النبأ','2026-09-01','6'),a=part('الملك','2026-10-20','8'),st=stateOf([old,a]);const p=plan(st,'2026-10-21');
  const oldIn=p.selected.some(x=>x.submission.id===old.id),aIn=p.selected.some(x=>x.submission.id===a.id),lines=cov(old.payload).lines.size+cov(a.payload).lines.size;
  assert.ok(oldIn,'the older surah keeps its place');assert.equal(aIn,lines<=p.lineBudget,'the recent piece joins only if both fit: '+lines+'/'+p.lineBudget);});

test('N-A18-02: with review due, extra new work waits; a stalled planner (nothing it can offer) is not a finished review',()=>{
  const a=part('الملك','2026-10-20','8'),today=part('النبأ','2026-10-21','8'),st=stateOf([a,today]),p=plan(st,'2026-10-21');
  const remaining=p.selected.filter(x=>!x.attempt).length+(p.stalled?1:0);assert.equal(remaining,1);assert.equal(J.continueLoad(st.events,sid,'2026-10-21',remaining).remaining,0);
  // stalled: the only due piece is over the day's budget (manual appointment of an ordinary long recording, nothing reviewed today)
  const long={...part('الملك','2026-09-01','15'),id:id()};const rv=teacher(long,2,'2026-10-21'),st2=stateOf([long,rv]);const q=C.organize(st2,sid,'2026-10-21',L.reviewQueue(S.plans(st2,sid,data),st2.events,sid),cov,S.eventDay,S.plus,null);
  assert.equal(q.selected.length,0);assert.ok(q.oversized.length>0);assert.equal(q.stalled,true);assert.equal(J.continueLoad([],sid,'2026-10-21',q.stalled?1:0).remaining,1,'the day\'s first portion stays open');});

test('N-A18-03: one day policy — without studyDay, a recording at 00:30 local time belongs to that local day everywhere: counted as today\'s new memorization, and first reviewed tomorrow',()=>{
  const a=part('الكوثر','2026-11-01','4');delete a.payload.studyDay;a.createdAt='2026-10-31T22:30:00.000Z';
  assert.equal(J.localDay(a.createdAt),'2026-11-01');assert.equal(S.eventDay(a),'2026-11-01');assert.equal(J.newLoad([a],sid,'2026-11-01',1).used,1);
  const st=stateOf([a]);assert.equal(plan(st,'2026-11-01').selected.length,0,'not the same day');assert.ok(plan(st,'2026-11-02').selected.length>0,'the next local day');
  // the other side of midnight: 23:30 local on the 31st is the 31st
  const b=part('الكوثر','2026-10-31','4');delete b.payload.studyDay;b.createdAt='2026-10-31T21:30:00.000Z';assert.equal(S.eventDay(b),'2026-10-31');assert.ok(plan(stateOf([b]),'2026-11-01').selected.length>0);});

test('N-A08-R3-01: an ordinary review done today comes back in the week\'s forecast when it is due, as in the real plan of that day',()=>{
  const a=part('الكوثر','2026-10-01','3'),st=stateOf([a]),today='2026-10-20',item=plan(st,today).selected[0],ctx=L.reviewContext(item,st.students[0]);
  st.events.push({id:id(),type:'submission',studentId:sid,createdAt:today+'T15:00:00.000Z',payload:{...ctx.assignment,kind:ctx.kind,studyDay:today,audio:a.payload.audio}});
  const p=plan(st,today);for(let k=1;k<7;k++){const day=S.plus(today,k),real=plan(st,day).selected.map(x=>x.key).sort(),fc=p.forecast[k].items.map(x=>x.key).sort();if(real.length)assert.ok(fc.length>0,'forecast '+day+' empty while the real plan has '+real.length);}
  assert.ok(p.forecast[1].items.length>0);});

test('N-A08-R3-01 (guard): with the fix, appointment parts still advance 1→2→3 in the forecast',()=>{
  const m=recital('الملك');delete m.payload.origin;delete m.payload.purpose;m.payload.study={...m.payload.study,quota:'surah'};const st2=stateOf([m,teacher(m,3,'2026-10-20')]);
  assert.deepEqual(plan(st2,'2026-10-20').forecast.map(d=>d.items.find(x=>x.part)?.part.index).filter(Boolean),[1,2,3]);});

// Re-check of 40c598f (ChatGPT, 2 Nov 2026): N-A18-R2-01, N-A18-R2-02, N-A18-R2-03.
test('N-A18-R2-01: a piece leaving its first week on a forecast day joins the cycle that day — one record, several surahs, and alongside appointment parts',()=>{
  const one=stateOf([part('الكوثر','2026-10-20','4')]);const p=plan(one,'2026-10-26');assert.ok(plan(one,'2026-10-27').selected.length>0);assert.ok(p.forecast[1].items.length>0,'27th in the forecast');assert.ok(p.forecast.every(d=>d.items.length>0),'no empty day: '+p.forecast.map(d=>d.items.length));
  const many=stateOf([part('الكوثر','2026-10-20','4'),part('الإخلاص','2026-10-22','4'),part('النبأ','2026-09-01','6')]);const q=plan(many,'2026-10-26');
  for(const k of [1,3]){const day=S.plus('2026-10-26',k),fc=new Set(q.forecast[k].items.map(x=>x.submission.payload.surah));assert.ok(fc.size>0,day);}
  assert.ok(q.forecast.some(d=>d.items.some(x=>x.submission.payload.surah==='الكوثر'&&x.reason==='cycle')),'Al-Kawthar reaches the cycle in the forecast');
  const m=recital('الملك','2026-10-20');delete m.payload.origin;delete m.payload.purpose;const withParts=stateOf([part('الكوثر','2026-10-20','4'),m,teacher(m,3,'2026-10-27')]),w=plan(withParts,'2026-10-26');
  assert.deepEqual(w.forecast.map(d=>d.items.find(x=>x.part)?.part.index).filter(Boolean),[1,2,3]);assert.ok(w.forecast.slice(1).some(d=>d.items.some(x=>x.submission.payload.surah==='الكوثر')));});

test('N-A18-R2-02: a piece that cannot fit even an empty day blocks extra new work however short the review done today; a day whose budget is used up does not',()=>{
  const st=stateOf([part('الملك','2026-09-01','15'),part('الكوثر','2026-09-01','4')]);st.students[0].reviewLines=30;const day='2026-10-21';let p=plan(st,day);assert.ok(p.oversized.length>0);assert.equal(p.stalled,true);
  const item=p.selected.find(x=>x.submission.payload.surah==='الكوثر'),ctx=L.reviewContext(item,st.students[0]);st.events.push({id:id(),type:'submission',studentId:sid,createdAt:day+'T16:00:00.000Z',payload:{...ctx.assignment,kind:ctx.kind,studyDay:day,audio:'data:audio/mp4;base64,AAAA'}},part('النبأ',day,'8'));
  p=plan(st,day);assert.equal(p.selected.length,0);assert.equal(p.stalled,true,'two lines reviewed do not lift the obstruction');assert.equal(J.continueLoad(st.events,sid,day,p.selected.filter(x=>!x.attempt).length+(p.stalled?1:0)).remaining,0);
  assert.equal(J.continueLoad(st.events.filter(e=>e.payload.surah!=='النبأ'),sid,day,1).remaining,1,'the day\'s first portion stays open');
  // used-up budget: a split appointment, today's part recited, the other parts wait for their days — not a stall
  const m=recital('الملك','2026-09-01');delete m.payload.origin;delete m.payload.purpose;const st2=stateOf([m,teacher(m,3,'2026-10-21')]);const first=plan(st2,day).selected[0],c2=L.reviewContext(first,st2.students[0]);
  st2.events.push({id:id(),type:'submission',studentId:sid,createdAt:day+'T16:00:00.000Z',payload:{...c2.assignment,kind:c2.kind,studyDay:day,audio:'data:audio/mp4;base64,AAAA'}});const q=plan(st2,day);assert.equal(q.selected.length,0);assert.equal(q.stalled,false);assert.ok(q.all.some(x=>x.part));});

test('N-A18-R2-03: a teacher\'s future date on a «من قبل» surah judged «again» waits for its day — short or long — and never enters the cycle or the known words; its re-test recording stays out of the cycle too',()=>{
  const a=recital('الكوثر','2026-09-01'),r=teacher(a,1,'2026-11-10'),st=stateOf([a,r]);assert.equal(S.priorRecitals(st,sid).get('الكوثر').status,'again');
  for(const day of ['2026-11-01','2026-11-09']){const p=plan(st,day);assert.equal(p.selected.length,0,day);assert.equal(p.knownWords,0);}
  const due=plan(st,'2026-11-10');assert.equal(due.selected.length,1);assert.equal(due.selected[0].reason,'teacher');assert.ok(due.forecast.every(d=>d.items.every(x=>x.reason!=='cycle')));
  const b=recital('الملك','2026-09-01'),rb=teacher(b,1,'2026-11-10'),st2=stateOf([b,rb]);assert.equal(plan(st2,'2026-11-01').selected.length,0);assert.ok(plan(st2,'2026-11-10').selected[0].part);
  // the re-test on its day: the attempt is kept, the appointment is done, the surah is still not memorized material
  const ctx=L.reviewContext(due.selected[0],st.students[0]);st.events.push({id:id(),type:'submission',studentId:sid,createdAt:'2026-11-10T16:00:00.000Z',payload:{...ctx.assignment,kind:ctx.kind,studyDay:'2026-11-10',audio:'data:audio/mp4;base64,AAAA'}});
  const after=plan(st,'2026-11-12');assert.equal(after.knownWords,0);assert.equal(S.plans(st,sid,data).filter(x=>x.automatic&&x.submission.payload.surah==='الكوثر').length,0);assert.equal(S.priorRecitals(st,sid).get('الكوثر').status,'again');});

// Re-check of c810560 (ChatGPT, 2 Nov 2026): N-A18-R3-01, N-A18-R3-02.
const retest=(st,item,day)=>{const c=L.reviewContext(item,st.students[0]),e={id:id(),type:'submission',studentId:sid,createdAt:day+'T16:00:00.000Z',payload:{...c.assignment,kind:c.kind,studyDay:day,audio:'data:audio/mp4;base64,AAAA'}};RQ.validateEvent(e);st.events.push(e);return e;};
test('N-A18-R3-01: in its first seven days a not-known appointment enters no lane but the teacher\'s, on its date — short and long surahs',()=>{
  for(const name of ['الكوثر','الملك']){const a=recital(name,'2026-11-01'),r=teacher(a,1,'2026-11-10'),st=stateOf([a,r]);
   for(let k=1;k<9;k++){const day=S.plus('2026-11-01',k),p=plan(st,day);assert.equal(p.selected.length,0,name+' '+day+': '+p.selected.map(x=>x.reason));assert.ok(p.forecast.every(d=>d.items.every(x=>!x.notKnown||(x.reason==='teacher'&&x.due<=d.day))),name+' forecast '+day);}
   const due=plan(st,'2026-11-10');assert.ok(due.selected.length>0&&due.selected.every(x=>x.reason==='teacher'));assert.equal(due.knownWords,0);}});
test('N-A18-R3-02: the re-test chain is followed through reviewOf at depth 2 and 3 — with a manual date on a dependent attempt and a changed judgement on the origin — while independent lesson recordings still enter the cycle',()=>{
  const s0=recital('الكوثر','2026-09-01'),st=stateOf([s0,teacher(s0,1,'2026-11-10')]);
  const s1=retest(st,plan(st,'2026-11-10').selected[0],'2026-11-10');st.events.push(teacher(s1,1,'2026-11-11'));
  const s2=retest(st,plan(st,'2026-11-11').selected[0],'2026-11-11');st.events.push(family(s2,'again','2026-11-11T20:00:00.000Z'));
  let x=S.priorRecitals(st,sid).get('الكوثر');assert.equal(x.status,'again');for(const s of [s0,s1,s2])assert.ok(x.excluded.has(s.id),'depth '+[s0,s1,s2].indexOf(s));
  let p=plan(st,'2026-11-12');assert.equal(p.knownWords,0);assert.equal(p.selected.length,0);
  // depth 3, through a manual date on the dependent attempt
  st.events.push({...teacher(s2,1,'2026-11-13'),createdAt:'2026-11-12T10:00:00.000Z'});/* the teacher re-judges after the family */const s3=retest(st,plan(st,'2026-11-13').selected[0],'2026-11-13');st.events.push(family(s3,'again','2026-11-13T20:00:00.000Z'));
  x=S.priorRecitals(st,sid).get('الكوثر');assert.ok(x.excluded.has(s3.id));assert.equal(plan(st,'2026-11-14').knownWords,0);
  // an independent lesson recording of the same surah is not part of the chain
  const lesson=part('الكوثر','2026-11-14','4');st.events.push(lesson);assert.ok(!S.priorRecitals(st,sid).get('الكوثر').excluded.has(lesson.id));assert.ok(plan(st,'2026-11-16').knownWords>0);
  // the origin judged known (little help): the whole chain is released; judged «again» again: excluded again
  const st2=stateOf(st.events.filter(e=>e.id!==lesson.id));st2.events.push(family(s0,'little-help','2026-11-15T10:00:00.000Z'));assert.equal(S.priorRecitals(st2,sid).get('الكوثر').excluded.size,0);
  st2.events.push(family(s0,'again','2026-11-15T11:00:00.000Z'));assert.ok(S.priorRecitals(st2,sid).get('الكوثر').excluded.has(s3.id));
  // a cycle in reviewOf (corrupt data) terminates
  const loop={...s3,id:id(),payload:{...s3.payload,reviewOf:{...s3.payload.reviewOf,submissionId:'9'.repeat(32)}}};st2.events.push(loop);assert.ok(S.priorRecitals(st2,sid).get('الكوثر'));});
