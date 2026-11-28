/* Independent recheck of 0a7528c. Run under explicit TZ=UTC and TZ=Africa/Cairo. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {decl}=require('../source.cjs'),RQ=require('../../dist/core.js'),M=require('../../dist/mushaf-core.js'),J=require('../../dist/journey-core.js'),data=require('../../dist/data/mushaf.json');
const S=RQ.surahs,sid='c'.repeat(32),fam='f'.repeat(32);let serial=80000;const id=()=>(++serial).toString(16).padStart(32,'0');
const read=f=>fs.readFileSync(path.join(__dirname,'../../dist',f),'utf8');
const sub=(surah,from,to,at,x={})=>({id:id(),type:'submission',studentId:sid,createdAt:at,payload:{surah:S.find(s=>s.id===surah).name,fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',...x}});
const cold={version:1,phase:'cold-recall',firstRecall:null};
const heard=s=>({id:id(),type:'review',studentId:sid,createdAt:s.createdAt.slice(0,10)+'T20:00:00.000Z',payload:{submissionId:s.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall:3},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyAccount:fam}});
const state=events=>({activeStudentId:sid,events,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:events.filter(e=>e.type==='review').map(e=>e.id)}});
function valid(events){for(const e of events){RQ.validateEvent(e);if(e.type==='submission'&&e.payload.study)M.validateStudy(data,e.payload.study,S.find(s=>s.name===e.payload.surah).id,e.payload.fromAyah,e.payload.toAyah);}return events;}
function week(events){
 valid(events);const Real=Date;class Fixed extends Real{constructor(...a){super(...(a.length?a:['2026-11-11T12:00:00Z']));}static now(){return +new Fixed();}}
 const env={Date:Fixed,state:state(events),familyOwn:new Set(events.filter(e=>e.type==='review').map(e=>e.id)),mushaf:data,RQMushaf:M,surahs:S,localDay:(d=new Fixed())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')},l=read('live-recital.js');
 vm.runInNewContext(decl(l,'const WEEK_DAYS')+decl(l,'let weekMemo')+decl(l,'function sardChunks(')+decl(read('app.js'),'function witnessReview(')+decl(l,'function weekShow(')+';this.run=weekShow;',env);return env.run();
}
function retention(events,withMushaf){
 valid(events);const env={state:state(events),RQ,RQJourney:J};if(withMushaf){env.mushaf=data;env.surahs=S;}
 vm.runInNewContext(decl(read('journey.js'),'function retentionOf(')+';this.run=retentionOf;',env);return env.run();
}
test('F01: first/last ayah numbers do not make a partial-word direct recording a whole surah',()=>{
 const whole=M.plan(data,112,1,4,'surah'),partial={...whole,quota:'pages2',fromWord:whole.fromWord+1};
 const l=sub(112,1,4,'2026-11-07T10:00:00Z',{study:whole});
 const s=sub(112,1,4,'2026-11-10T10:00:00Z',{witnessed:true,study:partial,retrievalEvidence:cold});
 const events=valid([l,s,heard(s)]);assert.equal(s.payload.fromAyah,1);assert.equal(s.payload.toAyah,4);assert.ok(s.payload.study.fromWord>whole.fromWord,'the first word was not recited');
 assert.ok(week(events).unit,'the complete lesson has never been shown');
});
test('F02: without mushaf, a recital with no study must not inherit the age of one old fragment of its ayah',()=>{
 const head=M.plan(data,73,20,20,'3'),tail=M.plan(data,73,20,20,'pages2',head.toWord+1);assert.ok(head.toWord<tail.toWord);
 const a=sub(73,20,20,'2026-10-01T10:00:00Z',{study:head}),b=sub(73,20,20,'2026-11-10T10:00:00Z',{study:tail}),s=sub(73,20,20,'2026-11-11T10:00:00Z',{retrievalEvidence:cold}),ev=valid([a,b,s,heard(s)]);
 assert.equal(retention(ev,true).month.total,0,'with word layout the recent material is recognized');
 assert.equal(retention(ev,false).month.total,0,'absence of layout must not turn yesterday into a month');
});
test('F03: showing two adjacent lessons in two separate sittings must not certify their joined weekly show',()=>{
 const a=sub(67,1,5,'2026-11-07T10:00:00Z'),b=sub(67,6,10,'2026-11-08T10:00:00Z');
 const show=(from,to,day,session)=>sub(67,from,to,day+'T10:00:00Z',{purpose:'sard',study:M.plan(data,67,from,to,'pages2'),witnessed:true,retrievalEvidence:cold,sard:{unit:'week:'+day.replaceAll('-',''),session,part:0,of:1}});
 const x=show(1,5,'2026-11-09','a'.repeat(32)),y=show(6,10,'2026-11-10','b'.repeat(32));
 assert.ok(week([a,b,x,heard(x),y,heard(y)]).unit,'the join 5 -> 6 has never been recited in one sitting');
});
test('C01: a genuinely complete first witnessed recording may show itself after a valid judgement',()=>{
 const s=sub(112,1,4,'2026-11-10T10:00:00Z',{study:M.plan(data,112,1,4,'8'),witnessed:true,retrievalEvidence:cold});
 assert.equal(week([s,heard(s)]).unit,null);
});
test('C02: a single complete weekly sitting still closes the joined lessons',()=>{
 const a=sub(67,1,5,'2026-11-07T10:00:00Z'),b=sub(67,6,10,'2026-11-08T10:00:00Z'),s=sub(67,1,10,'2026-11-10T10:00:00Z',{purpose:'sard',study:M.plan(data,67,1,10,'pages2'),witnessed:true,retrievalEvidence:cold,sard:{unit:'week:20261110',session:'a'.repeat(32),part:0,of:1}});
 assert.equal(week([a,b,s,heard(s)]).unit,null);
});
