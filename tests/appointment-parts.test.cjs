// A08 / RQ-06 (1.0): a teacher's appointment larger than the day's budget is recited in consecutive parts, derived from evidence.
const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../dist/cumulative-core.js'),S=require('../dist/revision-core.js'),M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),L=require('../dist/learning-core.js'),B=require('../dist/backup-core.js'),data=require('../dist/data/mushaf.json');
const sid='c'.repeat(32);let n=0;const id=()=>(++n).toString(16).padStart(32,'0'),date=(d,h='10')=>d+'T'+h+':00:00Z';
const coverage=C.createCoverage(data),withSurah=p=>coverage({...p,surahId:RQ.surahs.find(s=>s.name===p.surah)?.id});
const split=(payload,exclude,budget)=>S.splitRange(data,payload,{budget,exclude});
const mulk=RQ.surahs.find(s=>s.name==='الملك'),mulkWords=data.words.filter(w=>w[1]===mulk.id);
function withAppointment({minutes=10,day='2026-10-20'}={}){const sub={id:id(),type:'submission',studentId:sid,createdAt:date('2026-09-01'),payload:{surah:'الملك',range:'الآيات ١–٣٠',note:'',fromAyah:1,toAyah:mulk.count,kind:'memorization',audio:'data:audio/wav;base64,AAAA',study:{edition:data.metadata.edition,quota:'surah',fromWord:mulkWords[0][0],toWord:mulkWords.at(-1)[0]}}};
 const review={id:id(),type:'review',studentId:sid,createdAt:date('2026-09-02'),payload:{submissionId:sub.id,result:'approved',note:'',nextDate:day,criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',nextStep:'سمّع السورة على مهل'}};
 return {state:{students:[{id:sid,name:'x',age:7,level:'foundation',reviewMinutes:minutes}],events:[sub,review]},sub,review};}
const plan=(st,day)=>C.organize(st,sid,day,L.reviewQueue(S.plans(st,sid,data),st.events,sid),withSurah,S.eventDay,S.plus,split);
const parts=p=>p.all.filter(x=>x.part);
const attempt=(st,item,day)=>({id:id(),type:'submission',studentId:sid,createdAt:date(day,'15'),payload:{...item.submission.payload,reviewOf:{submissionId:item.submission.id,reviewId:item.review.id},studyDay:day}});

test('1. the appointment is split into parts that cover every word once, cut at ayah ends, in order; the first part is today\'s teacher piece',()=>{
  const {state}=withAppointment(),p=plan(state,'2026-10-20'),ps=parts(p);assert.ok(ps.length>1);assert.equal(p.oversized.length,0);assert.equal(p.diagnostics.blocked.length,0);
  const ids=ps.flatMap(x=>[...x.coverage.words]).sort((a,b)=>a-b);assert.deepEqual(ids,mulkWords.map(w=>w[0]),'every word exactly once');
  for(let i=1;i<ps.length;i++)assert.equal(ps[i].submission.payload.fromAyah,ps[i-1].submission.payload.toAyah+1,'no ayah shared between parts');
  assert.equal(p.selected[0].key,ps[0].key);assert.equal(p.selected[0].reason,'teacher');assert.deepEqual(ps.map(x=>x.part.index),ps.map((_,i)=>i+1));assert.ok(ps.every(x=>x.part.total===ps.length&&x.coverage.lines.size<=p.lineBudget));
  assert.deepEqual(ps.map(x=>x.due),ps.map((_,i)=>S.plus('2026-10-20',i)),'parts follow day by day');
  assert.equal(p.diagnostics.appointments.length,1);assert.equal(p.diagnostics.appointments[0].parts,ps.length);});

test('2. progress is derived from the child\'s attempts: after part one, part two is today\'s piece, and the appointment survives a backup round trip',()=>{
  const {state}=withAppointment();let p=plan(state,'2026-10-20');const first=p.selected[0];state.events.push(attempt(state,first,'2026-10-20'));
  p=plan(state,'2026-10-20');assert.equal(p.selected.filter(x=>x.part).length,0,'today is done for the appointment');let ps=parts(p);assert.equal(ps[0].part.index,2);assert.equal(ps[0].part.done,1);
  p=plan(state,'2026-10-21');assert.equal(p.selected[0].part.index,2);assert.notDeepEqual([...p.selected[0].coverage.words],[...first.coverage.words]);
  // the attempt and the appointment travel in a backup as ordinary records (nothing synthetic is stored), so the same plan comes out on the other device
  const pack=B.build(RQ.migrate(state),[{key:'state',value:RQ.migrate(state)}],'p1','2026-10-21T00:00:00Z',data);const other=RQ.migrate({students:state.students,events:pack.records.events});
  assert.equal(plan(other,'2026-10-21').selected[0].part.index,2);});

test('3. finishing every part completes the appointment for the planner, but certifies nothing: no surah-recital, and the automatic cycle takes over',()=>{
  const {state}=withAppointment();let day='2026-10-20',guard=0;while(guard++<20){const p=plan(state,day);const item=p.selected.find(x=>x.part);if(!item)break;state.events.push(attempt(state,item,day));day=S.plus(day,1);}
  const p=plan(state,day);assert.equal(parts(p).length,0);assert.equal(p.diagnostics.appointments[0].complete,true);
  assert.equal(M.completedSurahs(data,RQ.surahs,state.events,sid,()=>undefined).filter(c=>c.status==='certified').length,0,'parts never certify the surah');
  assert.ok(state.events.every(e=>e.payload.purpose===undefined));});

test('4. a changed daily budget re-splits only what remains: the words already recited stay done, and nothing is lost or repeated',()=>{
  const {state}=withAppointment({minutes:5});let p=plan(state,'2026-10-20');const before=parts(p).length;assert.equal(before,3);const first=p.selected[0];state.events.push(attempt(state,first,'2026-10-20'));
  state.students[0].reviewMinutes=20;p=plan(state,'2026-10-21');const ps=parts(p);const rest=ps.flatMap(x=>[...x.coverage.words]).sort((a,b)=>a-b);
  const expected=mulkWords.map(w=>w[0]).filter(w=>!first.coverage.words.has(w));assert.deepEqual(rest,expected,'exactly the remaining words');assert.ok(ps.length<before-1,'fewer, larger parts');assert.equal(ps[0].part.done,1);assert.equal(ps[0].part.total,2);
  state.students[0].reviewMinutes=5;const small=parts(plan(state,'2026-10-21'));assert.deepEqual(small.flatMap(x=>[...x.coverage.words]).sort((a,b)=>a-b),expected);assert.equal(small.length,2);});

test('5. an ayah longer than the day\'s budget is a part of its own, flagged (the planner side is R4, with one shared budget)',()=>{
  const {state,sub}=withAppointment({minutes:5});const long=S.splitRange(data,sub.payload,{budget:1});assert.ok(long.some(x=>x.overBudget));for(const x of long.filter(x=>x.overBudget)){const u=M.unitOf(data,mulk.id,x.fromAyah);assert.ok(x.fromAyah===x.toAyah||(u&&x.toAyah<=u.to),'a long part is one ayah, a waqf piece of it, or one unit');}
  assert.ok(plan(state,'2026-10-20').lineBudget>=6);});

test('the child\'s review context for a part carries the part\'s range and the real review id, and an attempt for it is matched to the part only',()=>{
  const {state}=withAppointment(),p=plan(state,'2026-10-20'),item=p.selected[0],ctx=L.reviewContext(item,state.students[0]);
  assert.deepEqual(ctx.assignment.study,item.submission.payload.study);assert.equal(ctx.assignment.reviewOf.reviewId,item.review.id);assert.equal(ctx.assignment.reviewOf.submissionId,item.submission.id);
  state.events.push(attempt(state,item,'2026-10-20'));const whole=L.reviewQueue(S.plans(state,sid,data),state.events,sid).find(x=>x.review.id===item.review.id);assert.equal(whole.attempt,undefined,'the whole appointment is not marked attempted by one part');});

test('an appointment that fits the day is untouched, and an automatic ledger piece is never treated as an appointment',()=>{
  const {state,sub,review}=withAppointment({minutes:60});const p=plan(state,'2026-10-20');assert.equal(parts(p).length,0);assert.equal(p.diagnostics.appointments.length,0);assert.ok(p.selected.some(x=>x.review.id===review.id&&x.submission.id===sub.id));});

test('every part is a valid recording target on its own: its stored quota admits it, so the child\'s recording for the part passes the same validation as any recording',()=>{
  for(const name of ['الملك','القلم','النبأ','عبس','الإخلاص']){const su=RQ.surahs.find(s=>s.name===name),ws=data.words.filter(w=>w[1]===su.id);const pay={surah:name,fromAyah:1,toAyah:su.count,kind:'memorization',study:{edition:data.metadata.edition,quota:'surah',fromWord:ws[0][0],toWord:ws.at(-1)[0]}};
   for(const budget of [1,2,3,5,8,12,20,30,60]){const ps=S.splitRange(data,pay,{budget});for(const p of ps)M.validateStudy(data,p.study,su.id,p.fromAyah,p.toAyah);
    if(ps.length>1)assert.ok(ps.every(p=>p.study.quota!=='surah'),'a part is never a whole-surah recital');}}});

// Reviewer's round (b7e130b): three defects and a test gap. These tests fail on b7e130b.
const surahPayload=name=>{const su=RQ.surahs.find(s=>s.name===name),ws=data.words.filter(w=>w[1]===su.id);return {surah:name,range:'الآيات ١–'+su.count,note:'',fromAyah:1,toAyah:su.count,kind:'memorization',audio:'data:audio/wav;base64,AAAA',study:{edition:data.metadata.edition,quota:'surah',fromWord:ws[0][0],toWord:ws.at(-1)[0]}};};
const appoint=(state,name,day)=>{const sub={id:id(),type:'submission',studentId:sid,createdAt:date('2026-09-01'),payload:surahPayload(name)};const review={id:id(),type:'review',studentId:sid,createdAt:date('2026-09-02'),payload:{submissionId:sub.id,result:'approved',note:'',nextDate:day,criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first'}};state.events.push(sub,review);return {sub,review};};
const planAt=(st,day,lineBudget)=>C.organize(st,sid,day,L.reviewQueue(S.plans(st,sid,data),st.events,sid),withSurah,S.eventDay,S.plus,(payload,exclude,budget)=>S.splitRange(data,payload,{budget,exclude}),{lineBudget});

test('R1. a long-ayah part books its day alone even when an ordinary appointment is due the same day: the ordinary one is deferred, not lost, and recited later',()=>{
  // one shared budget (1 line) for the splitter and the planner: most Al-Mulk ayahs exceed it with no waqf to cut at; the ordinary appointment is one ayah of Al-Ikhlas (1 line)
  const {state}=withAppointment({day:'2026-10-20'});const ik=RQ.surahs.find(s=>s.name==='الإخلاص'),iw=data.words.filter(w=>w[1]===ik.id&&w[2]===1);
  const sub={id:id(),type:'submission',studentId:sid,createdAt:date('2026-09-01'),payload:{surah:'الإخلاص',range:'الآية ١',note:'',fromAyah:1,toAyah:1,kind:'memorization',audio:'data:audio/wav;base64,AAAA',study:{edition:data.metadata.edition,quota:'ayah',fromWord:iw[0][0],toWord:iw.at(-1)[0]}}};
  const short={id:id(),type:'review',studentId:sid,createdAt:date('2026-09-02'),payload:{submissionId:sub.id,result:'approved',note:'',nextDate:'2026-10-20',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first'}};state.events.push(sub,short);
  let p=planAt(state,'2026-10-20',1);assert.ok(p.all.filter(x=>x.part?.overBudget).length>0,'the budget makes long-ayah parts');
  let day='2026-10-20',shortDay=null,longDays=0,guard=0;while(guard++<60){p=planAt(state,day,1);const over=p.selected.filter(x=>x.part?.overBudget);
   if(over.length){longDays++;assert.equal(p.selected.length,1,'the long ayah is recited alone on '+day);}
   assert.equal(p.oversized.filter(x=>x.part).length,0,'no part is hidden as oversized on '+day);const s=p.selected.find(x=>x.review.id===short.id);if(s&&!shortDay)shortDay=day;
   const item=p.selected.find(x=>x.part)||s;if(!item)break;state.events.push(attempt(state,item,day));day=S.plus(day,1);}
  assert.ok(longDays>0);assert.ok(shortDay,'the ordinary appointment was recited');assert.equal(planAt(state,day,1).diagnostics.appointments[0].complete,true);
  // day one: the first part (ayah 1, one line) fits, so the ordinary appointment waits (budget), and the parts never came out of order through another lane
  });

test('R1b. parts are offered only in order on their days: no part reaches the plan through the cycle, recent or weak lanes',()=>{
  const {state}=withAppointment({minutes:5});for(const day of ['2026-10-20','2026-10-21','2026-10-22']){const p=plan(state,day);for(const x of p.selected)if(x.part)assert.equal(x.reason,'teacher');
   const ps=parts(p);assert.equal(p.selected.filter(x=>x.part).length?p.selected.find(x=>x.part).part.index:ps[0]?.part.index,ps[0]?.part.index,'the first open part is the one offered');
   const item=p.selected.find(x=>x.part);if(item)state.events.push(attempt(state,item,day));}});

test('R2. recited words never create a boundary inside an ayah: a recited word mid-ayah, or two non-adjacent recited stretches, leave every part ending at an ayah or unit end, and no word in two parts',()=>{
  const pay=surahPayload('الملك'),ix=M.index(data),ws=mulkWords.map(w=>w[0]);
  const cases=[new Set([ws[1]]),new Set([ws[0],ws[1],ws[2],ws[3]]),new Set([...ws.slice(5,9),...ws.slice(40,47)]),new Set([...ws.slice(0,12),...ws.slice(30,33),...ws.slice(60,61)])];
  for(const exclude of cases)for(const budget of [1,3,5,15]){const ps=S.splitRange(data,pay,{budget,exclude});const seen=new Set();
   for(const p of ps){assert.ok(M.anyEnd(data,ix,p.study.toWord),'part ends at an ayah/unit end or a permitted waqf: '+p.range);assert.ok(p.study.fromWord===ws[0]||M.anyEnd(data,ix,p.study.fromWord-1),'part begins after an ayah/unit end or a permitted waqf: '+p.range);
    for(let k=p.study.fromWord;k<=p.study.toWord;k++){assert.ok(!seen.has(k),'word in two parts');seen.add(k);}M.validateStudy(data,p.study,mulk.id,p.fromAyah,p.toAyah);}
   // every word that is not recited is in some part; a recited word that sits inside an unfinished ayah is recited again with its ayah
   for(const w of ws)if(!exclude.has(w))assert.ok(seen.has(w),'word dropped: '+w);}});

test('R3. a part recorded twice (a repeat, or two devices) counts as one finished part; both attempts stay in the record',()=>{
  const {state}=withAppointment();let p=plan(state,'2026-10-20');const first=p.selected[0];state.events.push(attempt(state,first,'2026-10-20'));state.events.push(attempt(state,first,'2026-10-20'));
  p=plan(state,'2026-10-21');const ps=parts(p);assert.equal(ps[0].part.done,1);assert.equal(ps[0].part.index,2);assert.equal(ps[0].part.total,2);assert.equal(p.diagnostics.appointments[0].done,1);
  assert.equal(state.events.filter(e=>e.payload.reviewOf?.reviewId===first.review.id).length,2);});

test('R4. the long-ayah case through the planner itself, one budget for splitting and choosing: the planner selects the over-budget part on its day and never hides it',()=>{
  const {state}=withAppointment({minutes:5});let p=planAt(state,'2026-10-20',1);assert.ok(p.all.filter(x=>x.part?.overBudget).length>0);assert.ok(p.diagnostics.longAyahs>0);
  let day='2026-10-20',guard=0,seenOver=false;while(guard++<40){p=planAt(state,day,1);const item=p.selected.find(x=>x.part);if(!item)break;if(item.part.overBudget){seenOver=true;assert.equal(p.selected.length,1);}assert.equal(p.oversized.length,0,'nothing hidden on '+day);state.events.push(attempt(state,item,day));day=S.plus(day,1);}
  assert.ok(seenOver,'an over-budget part was recited on its day');assert.equal(p.diagnostics.appointments[0].complete,true);
  // with this edition the real minimum budget (5 minutes = 15 lines) exceeds the longest ayah (7 lines): the case is unreachable in use, so it is tested through the override only
  const lines=new Map();for(const l of data.lines)if(l.type==='ayah')for(let n=l.first;n<=l.last;n++){const w=data.words.find(x=>x[0]===n);if(!w)continue;const k=w[1]+':'+w[2];(lines.get(k)||lines.set(k,new Set()).get(k)).add(l.page+':'+l.line);}
  assert.ok(Math.max(...[...lines.values()].map(s=>s.size))<=7);assert.equal(plan(state,'2026-10-20').lineBudget,15);});

// Reviewer's second round (33c2d5f): N-A08-R2-01 and N-A08-R2-02. Both fail on 33c2d5f.
test('N-A08-R2-01. after the parts complete the appointment, the surah returns to the automatic cycle with the part recordings as its history; it is never lost from review',()=>{
  const {state}=withAppointment({minutes:5});let day='2026-10-20',guard=0;while(guard++<20){const p=plan(state,day);const item=p.selected.find(x=>x.part);if(!item)break;state.events.push(attempt(state,item,day));day=S.plus(day,1);}
  const p=plan(state,day);assert.equal(p.diagnostics.appointments[0].complete,true);
  const auto=p.all.filter(x=>x.automatic&&x.submission.payload.surah==='الملك');assert.ok(auto.length>0,'automatic pieces of the surah exist');
  assert.equal(p.knownWords,mulkWords.length,'every word of the surah is known to the cycle');
  const covered=new Set(auto.flatMap(x=>[...x.coverage.words]));assert.equal(covered.size,mulkWords.length,'the whole surah is covered by the cycle');
  // and it is actually offered again within three months
  let offered=false;for(let n=0;n<90&&!offered;n++){const q=plan(state,S.plus(day,n));offered=q.selected.some(x=>x.submission.payload.surah==='الملك');}assert.ok(offered,'the surah comes back into a day\'s review within three months');
  // a half-done appointment still reserves its range: no automatic piece competes with the remaining parts
  const {state:half}=withAppointment({minutes:5});const first=plan(half,'2026-10-20').selected[0];half.events.push(attempt(half,first,'2026-10-20'));const h=plan(half,'2026-10-21');assert.equal(h.all.filter(x=>x.automatic&&x.submission.payload.surah==='الملك').length,0);assert.ok(parts(h).length>0);});

test('N-A08-R2-02. the week\'s forecast walks the parts in order (1, 2, 3 on consecutive days), assuming each day\'s part is recited',()=>{
  const {state}=withAppointment({minutes:5});const p=plan(state,'2026-10-20');const seq=p.forecast.map(d=>d.items.find(x=>x.part)?.part.index).filter(Boolean);
  assert.deepEqual(seq,[1,2,3]);assert.equal(p.forecast[0].items.find(x=>x.part).part.index,1);
  const daysWith=p.forecast.filter(d=>d.items.some(x=>x.part)).map(d=>d.day);assert.deepEqual(daysWith,['2026-10-20','2026-10-21','2026-10-22']);});

test('N-A08-R2-01b. the return to the cycle holds beside another memorized surah, after a backup round trip, and with every record untouched (no purpose, no certification)',()=>{
  const {state}=withAppointment({minutes:5});appoint(state,'الكوثر','');/* a second memorized surah with a plain judgement (no appointment): it lives in the cycle */
  const before=JSON.stringify(state.events);let day='2026-10-20',guard=0;while(guard++<20){const p=plan(state,day);const item=p.selected.find(x=>x.part);if(!item)break;state.events.push(attempt(state,item,day));day=S.plus(day,1);}
  const p=plan(state,day);const kawthar=RQ.surahs.find(s=>s.name==='الكوثر'),kw=data.words.filter(w=>w[1]===kawthar.id).length;
  assert.equal(p.knownWords,mulkWords.length+kw,'both surahs are known to the cycle');assert.ok(p.all.some(x=>x.automatic&&x.submission.payload.surah==='الكوثر'));
  assert.ok(state.events.slice(0,4).every((e,i)=>JSON.stringify(e)===JSON.parse(before).map(x=>JSON.stringify(x))[i]),'the original records are untouched');assert.ok(state.events.every(e=>e.payload.purpose===undefined));
  assert.equal(M.completedSurahs(data,RQ.surahs,state.events,sid,()=>undefined).filter(c=>c.status==='certified').length,0);
  const pack=B.build(RQ.migrate(state),[{key:'state',value:RQ.migrate(state)}],'p1',day+'T00:00:00Z',data);const other=RQ.migrate({students:state.students,events:pack.records.events});
  const q=plan(other,day);assert.equal(q.knownWords,mulkWords.length+kw);assert.equal(q.diagnostics.appointments[0].complete,true);});

test('N-A08-R2-02b. the forecast walks two appointments and a changed budget, and building it changes nothing in the state',()=>{
  const {state}=withAppointment({minutes:5});appoint(state,'الكوثر','2026-10-20');const snap=JSON.stringify(state);
  let p=plan(state,'2026-10-20');assert.equal(JSON.stringify(state),snap,'the forecast does not write');
  const seq=p.forecast.map(d=>d.items.find(x=>x.part)?.part.index).filter(Boolean);assert.deepEqual(seq,[1,2,3]);
  assert.ok(p.forecast.some(d=>d.items.some(x=>x.review.payload.submissionId!==p.forecast[0].items[0].review.payload.submissionId&&x.submission.payload.surah==='الكوثر')),'the second appointment appears in the week too');
  state.students[0].reviewMinutes=10;p=plan(state,'2026-10-20');const seq2=p.forecast.map(d=>d.items.find(x=>x.part)?.part.index).filter(Boolean);assert.deepEqual(seq2,[1,2]);});
