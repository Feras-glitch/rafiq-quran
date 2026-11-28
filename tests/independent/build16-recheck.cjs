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
test('F01: later new material must not retroactively promote an earlier recital into month retention',()=>{
 const f=fixture(),before=run(f.before),after=run([...f.before,f.later]);
 assert.deepEqual(after,before,'the later lesson must not alter the age of the already-judged recital');
});
test('C01: without layout, the original mixed-word example is young before adding the later lesson',()=>{
 const f=fixture();assert.equal(run(f.before).month.total,0);
});
test('C02: with mushaf, the same historical score remains young and stable',()=>{
 const f=fixture(),a=run(f.before,true),b=run([...f.before,f.later],true);assert.equal(a.month.total,0);assert.deepEqual(b,a);
});
test('C03: an exactly named old word range still legitimately belongs in the month band',()=>{
 const f=fixture(),s=sub(20,20,'2026-10-11',f.head);s.payload.retrievalEvidence=cold;const ev=[...f.before.slice(0,2),s,review(s),f.later];
 assert.equal(run(ev).month.total,1);assert.equal(run(ev,true).month.total,1);
});
