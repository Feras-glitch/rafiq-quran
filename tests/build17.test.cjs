// Build 17: the third recheck (ChatGPT, 11 Nov 2026, on 47c8623) — one finding, opened by the fix of build 16. His tool is tests/independent/build16-recheck.cjs
// (4 checks, 1 failing on 47c8623). These go beside it. Every test here fails on build 16.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {decl}=require('./source.cjs');
const M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),J=require('../dist/journey-core.js'),data=require('../dist/data/mushaf.json');
const sid='c'.repeat(32),fam='f'.repeat(32),S=RQ.surahs,name=i=>S.find(s=>s.id===i).name;let n=130000;const id=()=>(++n).toString(16).padStart(32,'0');
const cold={retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}},at=d=>d+'T10:00:00.000Z';
const rec=(surah,from,to,day,x={})=>({id:id(),type:'submission',studentId:sid,createdAt:at(day),payload:{surah:name(surah),fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',...x}});
const heard=s=>({id:id(),type:'review',studentId:sid,createdAt:s.createdAt.slice(0,10)+'T20:00:00.000Z',payload:{submissionId:s.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall:3},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyAccount:fam}});
const run=(ev,withMushaf)=>{ev.forEach(RQ.validateEvent);const st={activeStudentId:sid,events:ev,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:ev.filter(e=>e.type==='review').map(e=>e.id)}},env={state:st,RQ,RQJourney:J};if(withMushaf){env.mushaf=data;env.surahs=S;}
  vm.runInNewContext(decl(fs.readFileSync(__dirname+'/../dist/journey.js','utf8'),'function retentionOf(')+';this.run=retentionOf;',env);return JSON.stringify(env.run());};
const head=M.plan(data,73,20,20,'3'),tail=M.plan(data,73,20,20,'pages2',head.toWord+1),both=M.plan(data,73,19,20,'pages2');

test('N-A53-B16-01: a recital is judged from the records up to its own day; nothing recorded after it changes its age, with the mushaf or without it',()=>{
  const a=rec(73,20,20,'2026-09-01',{study:head}),b=rec(73,20,20,'2026-10-10',{study:tail}),s=rec(73,20,20,'2026-10-11',cold),r=heard(s),base=[a,b,s,r];
  const later=[rec(73,19,20,'2026-10-12',{study:both}),rec(73,20,20,'2026-10-13',{study:tail}),rec(73,19,20,'2026-11-20'),rec(73,19,20,'2026-12-01',{study:both})];
  for(const m of [false,true]){const before=run(base,m);assert.equal(JSON.parse(before).month.total,0);assert.equal(JSON.parse(before).week.total,0,'a day old');
    for(let k=1;k<=later.length;k++)assert.equal(run([...base,...later.slice(0,k)],m),before,'after '+k+' later records');
    assert.equal(run([...later,r,s,b,a],m),before,'the order the records are held in changes nothing');}});

test('each recital has its own age: the same ayah recited twice, before and after its last part was learned',()=>{
  const a=rec(73,20,20,'2026-09-01',{study:head}),s1=rec(73,20,20,'2026-10-05',{study:head,...cold}),b=rec(73,20,20,'2026-10-10',{study:tail}),s2=rec(73,20,20,'2026-10-18',cold),s3=rec(73,20,20,'2026-11-12',cold);
  const late=()=>rec(73,19,20,'2026-12-01',{study:both});/* a lesson long after them all: it must change none of them */
  for(const m of [false,true]){
    // the first three lines after thirty-four days: a month. The whole ayah eight days after its tail: a week. Thirty-three days after its tail: a month.
    assert.equal(run([a,s1,heard(s1),late()],m),JSON.stringify(J.retention([{days:34,recall:3}])));
    assert.equal(run([a,s1,heard(s1),b,s2,heard(s2),late()],m),JSON.stringify(J.retention([{days:34,recall:3},{days:8,recall:3}])));
    assert.equal(run([a,s1,heard(s1),b,s2,heard(s2),s3,heard(s3),late()],m),JSON.stringify(J.retention([{days:34,recall:3},{days:8,recall:3},{days:33,recall:3}])));}
  // without the mushaf, a part that comes between two recitals makes the later one young and leaves the earlier one as it was
  const whole1=rec(73,20,20,'2026-10-05',cold);assert.equal(run([a,whole1,heard(whole1),b],false),JSON.stringify(J.retention([{days:34,recall:3}])),'judged before the tail existed in the records');});

test('a record of the same day as the recital is before it; a record of the day after is not',()=>{
  const a=rec(73,20,20,'2026-09-01',{study:head}),s=rec(73,20,20,'2026-10-11',cold),same=rec(73,20,20,'2026-10-11',{study:tail}),next=rec(73,20,20,'2026-10-12',{study:tail});
  assert.equal(run([a,s,heard(s),same,rec(73,19,20,'2026-12-01',{study:both})],false),JSON.stringify(J.retention([{days:0,recall:3}])));assert.equal(run([a,s,heard(s),next],false),JSON.stringify(J.retention([{days:40,recall:3}])));});
