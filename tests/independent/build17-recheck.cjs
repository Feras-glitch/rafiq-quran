/* Independent recheck of 47c8623. No writes to production or external services.
 * TZ=UTC node --test tests/independent/build16-recheck.cjs
 * Optional RAFIQ_REVIEW_ROOT selects a baseline checkout for the same probe. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.env.RAFIQ_REVIEW_ROOT||path.join(__dirname,'../..'));
const {decl}=require(path.join(root,'tests/source.cjs')),RQ=require(path.join(root,'dist/core.js')),M=require(path.join(root,'dist/mushaf-core.js')),J=require(path.join(root,'dist/journey-core.js')),data=require(path.join(root,'dist/data/mushaf.json'));
const sid='c'.repeat(32),fam='f'.repeat(32);let serial=120000;const id=()=>(++serial).toString(16).padStart(32,'0');
const cold={version:1,phase:'cold-recall',firstRecall:null};
function sub(from,to,day,study){return {id:id(),type:'submission',studentId:sid,createdAt:day+'T10:00:00Z',payload:{surah:'المزمل',fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',...(study?{study}:{retrievalEvidence:cold})}};}
function review(s){return {id:id(),type:'review',studentId:sid,createdAt:s.createdAt.slice(0,10)+'T12:00:00Z',payload:{submissionId:s.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall:3},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyAccount:fam}};}
function fixture(){
 const head=M.plan(data,73,20,20,'3'),tail=M.plan(data,73,20,20,'pages2',head.toWord+1),larger=M.plan(data,73,19,20,'pages2');
 assert.ok(head.toWord<tail.toWord);assert.ok(larger.fromWord<head.fromWord);
 const a=sub(20,20,'2026-09-01',head),b=sub(20,20,'2026-10-10',tail),s=sub(20,20,'2026-10-11'),r=review(s),later=sub(19,20,'2026-10-12',larger);
 return {before:[a,b,s,r],later,head};
}
function run(events,withMushaf=false){
 for(const e of events){RQ.validateEvent(e);if(e.type==='submission'&&e.payload.study)M.validateStudy(data,e.payload.study,73,e.payload.fromAyah,e.payload.toAyah);}
 const state={activeStudentId:sid,events,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:events.filter(e=>e.type==='review').map(e=>e.id)}},env={state,RQ,RQJourney:J};if(withMushaf){env.mushaf=data;env.surahs=RQ.surahs;}
 vm.runInNewContext(decl(fs.readFileSync(path.join(root,'dist/journey.js'),'utf8'),'function retentionOf(')+';this.run=retentionOf;',env);return JSON.parse(JSON.stringify(env.run()));
}

test('C17-01: future non-cold lessons and deterministic input permutations cannot alter historical results in either mode',()=>{
 const f=fixture();const more=[f.later,sub(20,20,'2026-11-01',f.head),sub(19,20,'2026-12-01',M.plan(data,73,19,20,'pages2'))];
 for(const m of [false,true]){const expected=run(f.before,m);let seed=17;
  for(let k=0;k<40;k++){const ev=[...f.before,...more];for(let i=ev.length-1;i>0;i--){seed=(seed*1664525+1013904223)>>>0;const j=seed%(i+1);[ev[i],ev[j]]=[ev[j],ev[i]];}assert.deepEqual(run(ev,m),expected);}}
});
test('C17-02: backdated merged full material legitimately changes age, unlike future lessons',()=>{
 const f=fixture(),early=sub(20,20,'2026-08-01',M.plan(data,73,20,20,'pages2'));
 for(const m of [false,true]){assert.equal(run(f.before,m).month.total,0);assert.equal(run([...f.before,early],m).month.total,1);}
});
test('C17-03: same-day tail is before recital by declared policy, independent of event order',()=>{
 const f=fixture(),ev=f.before.map(x=>JSON.parse(JSON.stringify(x)));ev[1].createdAt='2026-10-11T23:59:00Z';
 for(const m of [false,true]){assert.deepEqual(run(ev,m),JSON.parse(JSON.stringify(J.retention([{days:0,recall:3}]))));assert.deepEqual(run(ev.slice().reverse(),m),run(ev,m));}
});
test('C17-04: studyDay governs chronology instead of later wall-clock import timestamps',()=>{
 const f=fixture(),ev=f.before.map(x=>JSON.parse(JSON.stringify(x)));for(const e of ev.filter(x=>x.type==='submission')){e.payload.studyDay=e.createdAt.slice(0,10);e.createdAt='2026-12-20T10:00:00Z';}
 for(const m of [false,true])assert.deepEqual(run(ev,m),run(f.before,m));
});
