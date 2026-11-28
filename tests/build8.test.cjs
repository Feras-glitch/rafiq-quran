// Build 8 (owner, 10 Nov 2026): what the deliberation removed, changed and added. Every test here fails on build 7 (a5191a1).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {between,decl}=require('./source.cjs');
const RQ=require('../dist/core.js'),J=require('../dist/journey-core.js'),T=require('../dist/timing-core.js'),REV=require('../dist/revision-core.js');
const read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8');
const sid='s'.repeat(32),bro='b'.repeat(32),fam='f'.repeat(32);
const ev=(id,type,payload,at='2026-11-10T10:00:00.000Z',student=sid)=>({id,type,studentId:student,createdAt:at,payload});

test('removed: «رتّب الآيات» and «أنا المعلم الصغير» have no page, no entry and no handler; the three choice activities are say-then-reveal',()=>{
  const a=read('activities.js');
  for(const gone of ['<h1>رتّب الآيات','المعلم الصغير\'','data-activity-choice','data-next-choice','data-teacher-action','activityFellBack','nextActivityPage'])assert.equal(a.includes(gone),false,gone);
  const modes=between(a,'function activityModes() {','let sayGame');
  assert.deepEqual([...modes.matchAll(/\['(\w+)', '/g)].map(m=>m[1]),['next','continue','curtain','peer','hard','bridge','starts','echo','similar','repeat']/* build 13 added «أكمل من هنا» */);
  assert.match(a,/if \(\['next', 'continue', 'similar', 'repeat', 'hard'\]\.includes\(activityMode\)\) return sayPage\(activityMode\);/);
  const page=decl(a,'function sayPage(');assert.match(page,/id="sayReveal"/);assert.match(page,/data-say="right"/);assert.match(page,/data-say="wrong"/);
  assert.equal(/data-similar=|data-repeat=/.test(a),false,'no choice buttons to recognise the answer from');});
test('removed: the five-readings counter, the three-day grace at the gate, and intervals past thirty days',()=>{
  const l=read('learning.js'),app=read('app.js');
  for(const gone of ['REPEAT_GOAL','repeatOnce','repeatMarkup'])assert.equal(l.includes(gone),false,gone);
  for(const gone of ['GATE_GRACE_DAYS','gateLimit('])assert.equal(app.includes(gone),false,gone);
  assert.match(app,/remindWaitingRecitals\(\)/);
  assert.equal(REV.INTERVALS.at(-1),30);assert.equal(REV.INTERVALS.some(d=>d>30),false);});
test('changed: the child answers one of two things about himself — never «بسهولة»',()=>{
  const l=read('learning.js');
  assert.deepEqual([...new Set([...l.matchAll(/data-first-recall="(\w+)"/g)].map(m=>m[1]))],['again','effort']);
  assert.equal(/data-first-recall="easy"|data-retrieval-rating="easy"/.test(l),false);});
const famReview=(x={})=>ev('r1','review',{submissionId:'x1',kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall:3},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyAccount:fam,...x});
test('the teacher is the reference: a judgement the family enters for her is marked so, and only so',()=>{
  RQ.validateEvent(famReview({familyRelay:'teacher',marks:[83596]}));RQ.validateEvent(famReview());
  assert.throws(()=>RQ.validateEvent(famReview({familyRelay:'sheikh'})),/مصدر/);
  assert.throws(()=>RQ.validateEvent(ev('r2','review',{submissionId:'x1',result:'practice',criteria:{accuracy:2,fluency:2},note:'',nextDate:'',familyRelay:'teacher'})),/مصدر/,'not on a review that is not the family\'s');
  const f=decl(read('app.js'),'async function addFamilyJudgement(');
  assert.match(f,/if \(last\?\.payload\.by === 'family' && last\.payload\.familyRelay === 'teacher' && !relay\)\s*throw Error\('حكمت عليه المعلمة، وحكمها هو المرجع/);
  assert.match(f,/\.\.\.\(relay \? \{ familyRelay: relay \} : \{\}\)/);assert.match(f,/\.\.\.\(marks \? \{ marks \} : \{\}\)/);
  assert.match(read('app.js'),/data-judge-source/);});
test('practice records of build 8: a brother\'s hearing, the second recital, the finger-follow score — each in its own shape',()=>{
  const base={surah:'الملك',fromAyah:1,toAyah:5};
  RQ.validateEvent(ev('p1','practice',{...base,source:'peer',listener:bro,stumbles:[77705,77709]}));
  assert.throws(()=>RQ.validateEvent(ev('p1','practice',{...base,source:'peer',listener:sid,stumbles:[]})),/الأخ/,'not himself');
  assert.throws(()=>RQ.validateEvent(ev('p1','practice',{...base,source:'peer',listener:bro,stumbles:[5,5]})),/الأخ/);
  assert.throws(()=>RQ.validateEvent(ev('p1','submission',{...base,source:'peer',listener:bro,stumbles:[]})),/./,'a hearing by a brother is practice, never a submission');
  RQ.validateEvent(ev('p2','practice',{...base,source:'second',outcome:'alone'}));assert.throws(()=>RQ.validateEvent(ev('p2','practice',{...base,source:'second',outcome:'easy'})),/ثانٍ/);
  RQ.validateEvent(ev('p3','practice',{...base,source:'finger',words:40,hit:31}));assert.throws(()=>RQ.validateEvent(ev('p3','practice',{...base,source:'finger',words:40,hit:41})),/متابعة/);
  assert.equal(/(?<![.\w])add\(/.test(read('activities.js')),false,'the activities file still writes nothing');});
test('«أتابع بإصبعي»: a word counts when the finger reached it within half a second of the sheikh\'s word',()=>{
  const row={segments:[[1,0,400],[2,400,900],[3,900,1500],[4,1500,2100]]};
  assert.equal(T.FINGER_SLACK,500);
  assert.deepEqual(T.fingerScore(row,new Map([[1,100],[2,1300],[3,1450],[4,900]])),{words:4,hit:3},'word 4 touched 600 ms before it began does not count');
  assert.deepEqual(T.fingerScore(row,{1:0,2:1401}),{words:4,hit:1},'a finger that arrived after the word ended by more than the slack');
  assert.deepEqual(T.fingerScore(row,new Map()),{words:4,hit:0});assert.deepEqual(T.fingerScore(null,new Map()),{words:0,hit:0});
  const ui=read('finger-follow.js');assert.match(ui,/source: 'finger'/);assert.match(ui,/RQTiming\.fingerScore\(/);assert.match(read('index.html'),/finger-follow\.js/);
  assert.match(read('reciter-timing.js')+read('learning.js'),/childAwsiMarkup/,'«قسّم آية مع العوسي» stays, optional, beside it');});
test('the garden is the surahs he holds: seedling, recorded, memorized, certified; a held surah left ten days is thirsty and never dies',()=>{
  const surahs=[{id:112,name:'الإخلاص'},{id:113,name:'الفلق'},{id:114,name:'الناس'},{id:67,name:'الملك'}],stage={112:'certified',113:'memorized',114:'progress'};
  const sub=(id,surah,day,x={})=>ev(id,'submission',{surah,kind:'memorization',studyDay:day,...x},day+'T09:00:00.000Z');
  const events=[sub('a','الإخلاص','2026-10-20'),sub('b','الإخلاص','2026-10-25'),sub('c','الفلق','2026-11-05'),sub('d','الناس','2026-10-01'),sub('e','الفلق','2026-11-09',{kind:'reading'}),{...sub('f','الإخلاص','2026-11-09'),studentId:bro}];
  const g=J.surahGarden({surahs,events,studentId:sid,today:'2026-11-10',stageOf:id=>stage[id]||null});
  assert.equal(JSON.stringify(g.map(p=>[p.name,p.stage,p.last,p.days,p.thirsty])),JSON.stringify([['الإخلاص','certified','2026-10-25',16,true],['الفلق','memorized','2026-11-05',5,false],['الناس','progress','2026-10-01',40,false]]));
  assert.equal(J.THIRST_DAYS,10);assert.throws(()=>J.surahGarden({surahs,events,studentId:sid,today:'2026-13-01'}),/تاريخ/);
  const ui=read('journey.js');assert.match(ui,/RQJourney\.surahGarden\(/);assert.match(ui,/النبتة لا تموت/);});
test('the retention number: of the judged cold recitals, how many were recited alone after a week and after a month',()=>{
  const r=J.retention([{days:2,recall:3},{days:7,recall:3},{days:12,recall:2},{days:29,recall:3},{days:30,recall:1},{days:90,recall:3}]);
  assert.equal(JSON.stringify(r),JSON.stringify({week:{total:3,held:2},month:{total:2,held:1}}));
  assert.equal(JSON.stringify(J.retention([])),JSON.stringify({week:{total:0,held:0},month:{total:0,held:0}}));
  const ui=read('journey.js');assert.match(ui,/function retentionOf\(/);assert.match(ui,/retrievalEvidence\?\.phase !== 'cold-recall'/);assert.match(ui,/id="teacherReport"/);assert.match(ui,/function teacherReport\(\) \{\s*requireAdult\(\);/);
  assert.match(read('app.js'),/numbersMarkup\(\)/);});
test('«جلسة اليوم»: what he held before today comes first, then the new, then the cycle, then a second recital of today\'s portion',()=>{
  const l=read('learning.js'),s=decl(l,'function sessionSteps(');
  const order=['prev','recital','new','cycle','second'].map(k=>s.indexOf("key: '"+k+"'"));
  assert.ok(order.every(i=>i>0));assert.deepEqual([...order].sort((a,b)=>a-b),order);
  assert.match(l,/const FIRST_REASONS = \['teacher', 'recent', 'weak'\];/);assert.match(l,/source: 'second'/);assert.match(l,/id="sessionCard"/);});
