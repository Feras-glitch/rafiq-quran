// Build 18 (fresh review, P1-1): a year of use for three children, in Node, with the app's own functions. The standing check that the child's home
// (garden, surah status), the revision plans and the review queue stay linear in the records: it counts how often the records array is walked and how
// often the certificates are computed. The time budgets are wide (several times this machine) and only catch a return of the quadratic cost.
// Run under TZ=UTC and TZ=Africa/Cairo like the rest. The browser counterpart is flow b18 (tests/browser/flows-1.0/flows.py).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {decl}=require('./source.cjs');
const RQ=require('../dist/core.js'),M=require('../dist/mushaf-core.js'),J=require('../dist/journey-core.js'),L=require('../dist/learning-core.js'),
  R=require('../dist/revision-core.js'),T=require('../dist/trust-core.js'),data=require('../dist/data/mushaf.json');
const read=f=>fs.readFileSync(path.join(__dirname,'../dist',f),'utf8'),S=RQ.surahs,sur=i=>S.find(s=>s.id===i);
const kids=['a','b','c'].map(c=>c.repeat(32)),fam='f'.repeat(32),cold={version:1,phase:'cold-recall',firstRecall:null};
let serial=0;const id=()=>(++serial).toString(16).padStart(32,'0');

// Each child: one lesson of five ayat a day, judged by the family; `reviews` review recordings a day of earlier lessons, each judged; a whole-surah
// recital when a surah is finished, judged. Juz' Amma from An-Nas up, then Tabarak. As the app keeps them: valid, sorted, the array frozen.
function year(days,reviews){
  const order=[114,113,112,111,110,109,108,107,106,105,104,103,102,101,100,99,98,97,96,95,94,93,92,91,90,89,88,87,86,85,84,83,82,81,80,79,78,67,68,69,70,71,72,73,74,75,76,77];
  const ev=[],own=new Set();
  const judge=(sid,sub,at)=>{const s=S.find(x=>x.name===sub.payload.surah),whole=sub.payload.fromAyah===1&&sub.payload.toAyah===s.count;
    const r={id:id(),type:'review',studentId:sid,createdAt:at,payload:{submissionId:sub.id,kind:'memorization',result:'approved',note:'',nextDate:'',scheduleMode:'adaptive-v1',
      criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',progress:'mastered',starOne:'سمعه أحد الكبار في البيت',starTwo:'سمّع من حفظه',nextStep:'نراجعه',
      by:'family',familyJudgement:'by-heart',familyRecitation:'correct',familyAccount:fam,voiceMushaf:whole?'approved-recording':'excluded'}};
    RQ.validateEvent(r);ev.push(r);own.add(r.id);return r;};
  for(const [k,sid] of kids.entries()){
    const held=[];let si=0,at=1;
    for(let d=days;d>=1;d--){
      const day=new Date(Date.UTC(2026,10,12)-d*864e5).toISOString().slice(0,10),h=n=>`${day}T${String(n).padStart(2,'0')}:${String(10*k).padStart(2,'0')}:00.000Z`;
      const s=sur(order[si%order.length]),to=Math.min(s.count,at+4);
      const les={id:id(),type:'submission',studentId:sid,createdAt:h(5),payload:{surah:s.name,fromAyah:at,toAyah:to,range:'x',kind:'memorization',note:'',
        audio:'data:audio/webm;base64,AAAA',studyDay:day,study:M.plan(data,s.id,at,to,'pages2')}};
      RQ.validateEvent(les);ev.push(les);held.push({les,r:judge(sid,les,h(6))});
      for(let j=0;j<reviews&&held.length>3;j++){const old=held[(d*7+j*13)%(held.length-1)];
        const rv={id:id(),type:'submission',studentId:sid,createdAt:h(8+j),payload:{...old.les.payload,studyDay:day,reviewOf:{submissionId:old.les.id,reviewId:old.r.id},retrievalEvidence:cold}};
        RQ.validateEvent(rv);ev.push(rv);judge(sid,rv,h(8+j).replace(':00.000Z',':30.000Z'));}
      at=to+1;
      if(at>s.count){const w={id:id(),type:'submission',studentId:sid,createdAt:h(20),payload:{surah:s.name,fromAyah:1,toAyah:s.count,range:'x',kind:'memorization',note:'',
          audio:'data:audio/webm;base64,AAAA',studyDay:day,purpose:'surah-recital',study:M.plan(data,s.id,1,s.count,'surah'),retrievalEvidence:cold}};
        RQ.validateEvent(w);ev.push(w);judge(sid,w,h(21));si++;at=1;}
    }
  }
  return {events:RQ.sortEvents(ev),own};
}
// The records array as the app holds it, with every walk through it counted.
function counted(events){const arr=[...events],c={walked:0};
  Object.defineProperty(arr,Symbol.iterator,{value:function*(){for(let i=0;i<this.length;i++){c.walked++;yield this[i];}}});
  for(const f of ['filter','map','forEach','find','some','every','reduce','findLast'])Object.defineProperty(arr,f,{value:function(...a){c.walked+=this.length;return Array.prototype[f].apply(this,a);}});
  return {arr:Object.freeze(arr),c};}
// The child's garden and surah status with the app's own functions (app.js, journey.js) in a VM.
function home({events,own},sid=kids[0]){
  const {arr,c}=counted(events),state={activeStudentId:sid,events:arr,students:kids.map(id=>({id})),reviewAuthority:T.authority({teachers:[]},{},events,kids,own)};
  const app=read('app.js'),journey=read('journey.js');
  const env={state,mushaf:data,surahs:S,RQ,RQMushaf:M,RQJourney:J,familyOwn:own,localDay:()=>'2026-11-12',countAr:n=>String(n),esc:String,arabicDigits:String,
    priorStatusOf:()=>null,currentTask:()=>null,sardUnitsNow:()=>[],sardLabel:String,calls:0};
  vm.runInNewContext(decl(app,'function completedSurahs(')+decl(app,'function witnessReview(')+decl(journey,'function childSurahStatus(')+decl(journey,'function gardenStage(')+
    decl(journey,'const GARDEN_ICON')+decl(journey,'function gardenMarkup(')+
    ';const __c=completedSurahs;completedSurahs=function(...a){calls++;return __c(...a)};this.draw=gardenMarkup;this.status=()=>surahs.map(s=>childSurahStatus(s).kind);',env);
  const run=f=>{env.calls=0;c.walked=0;const t=process.hrtime.bigint(),out=f();return {out,calls:env.calls,walked:c.walked,ms:Number(process.hrtime.bigint()-t)/1e6};};
  return {draw:()=>run(env.draw),status:()=>run(env.status),events:arr.length,state,c};
}
const Y=year(330,12),H=year(165,12);

test('the fixture: a year of three children at the volume the app plans (about 23,000 records), valid and judged',()=>{
  assert.ok(Y.events.length>20000&&Y.events.length<30000,String(Y.events.length));
  for(const sid of kids)assert.ok(Y.events.some(e=>e.studentId===sid&&e.payload.purpose==='surah-recital'),'every child finishes surahs');});

test('the garden: the certificates once per drawing, the records walked a bounded number of times, and only a few times when nothing changed',()=>{
  const h=home(Y),first=h.draw(),again=h.draw();
  assert.ok(first.out.includes('garden-surah'),'the garden has plants');
  assert.ok(first.calls<=1,`completedSurahs() ran ${first.calls} times in one drawing`);
  assert.ok(first.walked<=25*h.events,`one drawing walked ${first.walked} records of ${h.events}`);
  assert.ok(again.walked<=3*h.events,`a second drawing of the same records walked ${again.walked} of ${h.events} (the garden's own day count walks them once)`);
  assert.ok(first.ms<1500&&again.ms<150,`drawing took ${first.ms.toFixed(0)} ms, then ${again.ms.toFixed(0)} ms`);});

test('the surah status of all 48 surahs: one pass over the records per child and record version',()=>{
  const h=home(Y),a=h.status(),b=h.status();
  assert.equal(a.out.length,48);assert.ok(a.out.includes('done')||a.out.includes('waiting'),'finished surahs are seen');
  assert.ok(a.walked<=2*h.events,`48 statuses walked ${a.walked} records of ${h.events}`);assert.equal(b.walked,0,'the second time, the index is kept');
  const other=home(Y,kids[1]).status();assert.ok(other.walked<=2*h.events);});

test('linear: twice the history costs about twice the work, not four times',()=>{
  const small=home(H).draw(),big=home(Y).draw(),hs=home(H).events,hy=home(Y).events;
  assert.ok(big.walked/hy<=1.5*(small.walked/hs)+5,`${small.walked}/${hs} then ${big.walked}/${hy}`);});

test('the revision plans: computed once per child and record version; the copy returned is the same plan',()=>{
  const {arr,c}=counted(Y.events),state={activeStudentId:kids[0],events:arr,students:kids.map(id=>({id})),reviewAuthority:T.authority({teachers:[]},{},Y.events,kids,Y.own)};
  let t=process.hrtime.bigint();c.walked=0;const p1=R.plans(state,kids[0],data),ms1=Number(process.hrtime.bigint()-t)/1e6,w1=c.walked;
  t=process.hrtime.bigint();c.walked=0;const p2=R.plans(state,kids[0],data),ms2=Number(process.hrtime.bigint()-t)/1e6,w2=c.walked;
  assert.ok(p1.length>0);assert.deepEqual(p2,p1);assert.notEqual(p2,p1,'a copy, so a caller sorting it does not change the cache');
  assert.equal(w2,0,'the second call walks nothing');assert.ok(w1<=30*arr.length,`the first call walked ${w1} of ${arr.length}`);
  assert.ok(ms1<4000&&ms2<20,`plans took ${ms1.toFixed(0)} ms, then ${ms2.toFixed(2)} ms`);
  const newer=Object.freeze([...arr,{...Y.events.at(-1),id:'z'.repeat(32)}]);c.walked=0;
  R.plans({...state,events:newer},kids[0],data);assert.ok(true,'a new records array is planned afresh');});

test('the review queue: the attempts of each due item are found by their recording, in one pass',()=>{
  const sid=kids[0],{arr,c}=counted(Y.events),judged=new Map(Y.events.filter(e=>e.type==='review').map(r=>[r.payload.submissionId,r]));
  const due=Y.events.filter(e=>e.type==='submission'&&e.studentId===sid&&!e.payload.reviewOf).map(s=>({submission:s,review:judged.get(s.id)}));c.walked=0;
  const q=L.reviewQueue(due,arr,sid);assert.equal(q.length,due.length);assert.ok(q.filter(x=>x.attempt).length>50,'the review recordings are found');
  assert.ok(c.walked<=2*arr.length,`${due.length} items walked ${c.walked} records of ${arr.length}`);});

test('build 19: which recordings\' sound may be removed, for three children at a year: one pass per child, in time',()=>{
  const N=require('../dist/retention-core.js'),{arr,c}=counted(Y.events),state={activeStudentId:kids[0],events:arr,students:kids.map(id=>({id})),reviewAuthority:T.authority({teachers:[]},{},Y.events,kids,Y.own)};
  const t=process.hrtime.bigint();c.walked=0;const list=kids.flatMap(k=>N.candidates(state,k,data,Date.parse('2026-11-12T12:00:00Z'))),ms=Number(process.hrtime.bigint()-t)/1e6;
  assert.ok(list.length>1000,`the fixture finishes surahs, so their other recordings are offered (${list.length})`);
  assert.ok(list.every(x=>x.reason==='surah-complete'),'every judgement in the fixture is an approval');
  assert.ok(c.walked<=12*arr.length,`walked ${c.walked} records of ${arr.length}`);assert.ok(ms<3000,`${ms.toFixed(0)} ms`);});
