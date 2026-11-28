/* Independent recheck of 3d3c4a0. No production changes or external writes.
 * TZ=UTC node --test tests/independent/build14-recheck.cjs
 * TZ=Africa/Cairo node --test tests/independent/build14-recheck.cjs */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),{decl}=require('../source.cjs');
const RQ=require('../../dist/core.js'),M=require('../../dist/mushaf-core.js'),J=require('../../dist/journey-core.js'),R=require('../../dist/revision-core.js'),A=require('../../dist/activity-core.js');
const data=require('../../dist/data/mushaf.json'),S=RQ.surahs,sid='c'.repeat(32),fam='f'.repeat(32),profile={id:sid,name:'اختبار',age:8,level:'foundation'};
let n=20000;const id=()=>(++n).toString(16).padStart(32,'0'),read=f=>fs.readFileSync(path.join(__dirname,'../../dist',f),'utf8');
const lesson=(surah,from,to,at,x={})=>({id:id(),type:'submission',studentId:sid,createdAt:at,payload:{surah:S.find(s=>s.id===surah).name,fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',...x}});
function heard(s,recall=3){return {id:id(),type:'review',studentId:sid,createdAt:s.createdAt.slice(0,10)+'T18:00:00.000Z',payload:{submissionId:s.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall},recallEvidence:'observed-first',by:'family',familyJudgement:recall===3?'by-heart':recall===2?'little-help':'again',familyAccount:fam}};}
const state=events=>({activeStudentId:sid,students:[profile],events,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:events.filter(e=>e.type==='review').map(e=>e.id)}});
const lookup=st=>i=>RQ.latestReview(st,i);
function valid(evs){for(const e of evs){RQ.validateEvent(e);if(e.type==='submission'&&e.payload.study)M.validateStudy(data,e.payload.study,S.find(s=>s.name===e.payload.surah).id,e.payload.fromAyah,e.payload.toAyah);}return evs;}
function direct(surah,from,to,at,x={}){return lesson(surah,from,to,at,{witnessed:true,study:M.plan(data,surah,from,to,'pages2'),retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},...x});}
function part(unit,sess,at){const g=unit.segments[0],s=S.find(z=>z.id===g.surah),whole=g.from===1&&g.to===s.count;return direct(g.surah,g.from,g.to,at,{purpose:whole?'surah-recital':'sard',study:M.plan(data,g.surah,g.from,g.to,whole?'surah':'pages2'),sard:{unit:unit.id,session:sess,part:0,of:unit.segments.length}});}
function week(events){
 valid(events);const Real=Date;class Fixed extends Real{constructor(...x){super(...(x.length?x:['2026-11-11T12:00:00Z']));}static now(){return +new Fixed();}}
 const env={Date:Fixed,state:state(events),familyOwn:new Set(events.filter(e=>e.type==='review').map(e=>e.id)),mushaf:data,RQMushaf:M,surahs:S,localDay:(d=new Fixed())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
 const l=read('live-recital.js'),a=read('app.js');vm.runInNewContext(decl(l,'const WEEK_DAYS')+decl(l,'let weekMemo')+decl(l,'function sardChunks(')+decl(a,'function witnessReview(')+decl(l,'function weekShow(')+';this.run=weekShow;',env);return env.run();
}
test('R01: ordinary direct reviews of separate portions do not replace one joined weekly show',()=>{
 const l1=lesson(67,1,5,'2026-11-07T10:00:00Z'),l2=lesson(67,6,10,'2026-11-08T10:00:00Z'),r1=heard(l1),r2=heard(l2);
 const a=direct(67,1,5,'2026-11-09T10:00:00Z',{reviewOf:{submissionId:l1.id,reviewId:r1.id}}),b=direct(67,6,10,'2026-11-10T10:00:00Z',{reviewOf:{submissionId:l2.id,reviewId:r2.id}});
 const result=week([l1,r1,l2,r2,a,heard(a),b,heard(b)]);
 assert.ok(result.unit,'no joined show or whole-surah recital ever happened');
});
test('R02: a malformed canonical quarter cannot count as an established sitting in witnessedCover',()=>{
 const canonical=M.sardUnits(S).find(u=>u.id==='rub:236');assert.ok(canonical.segments.length>1);
 const l=lesson(67,1,5,'2026-11-07T10:00:00Z'),claimed={id:canonical.id,segments:[{surah:67,from:1,to:5}]},s=part(claimed,'a'.repeat(32),'2026-11-10T10:00:00Z');
 // Rejecting this inconsistent claim during input validation is also a valid fix.
 try{valid([s]);}catch(e){assert.ok(e instanceof Error && !(e instanceof TypeError) && !(e instanceof ReferenceError));return;}
 const ev=valid([l,s,heard(s)]),st=state(ev);
 assert.equal(M.sardStatus([canonical],S,ev,sid,lookup(st))[0].established,null,'not a recital of the named quarter');
 assert.ok(week(ev).unit,'the same rejected sitting must not close the week');
});
test('R03: a few words of an ayah recorded last month cannot age the rest of that ayah learned yesterday',()=>{
 const first=M.plan(data,73,20,20,'3'),end=M.bounds(data,73,20,20).at(-1)[0],fresh=M.plan(data,73,20,20,'pages2',first.toWord+1);assert.ok(first.toWord<end);assert.equal(fresh.toWord,end);
 const old=lesson(73,20,20,'2026-10-01T10:00:00Z',{study:first}),recent=lesson(73,20,20,'2026-11-10T10:00:00Z',{study:fresh}),s=part({id:'week:20261111',segments:[{surah:73,from:20,to:20}]},'a'.repeat(32),'2026-11-11T10:00:00Z'),events=valid([old,recent,s,heard(s)]);
 const env={state:state(events),RQ,RQJourney:J};vm.runInNewContext(decl(read('journey.js'),'function retentionOf(')+';this.run=retentionOf;',env);
 assert.equal(env.run().month.total,0,'most of the recited ayah was first learned yesterday');
});
test('R04: an unknown prior-retest chain remains excluded after sixty links',()=>{
 const p=lesson(67,1,30,'2026-08-01T10:00:00Z',{origin:'prior',purpose:'surah-recital',study:M.plan(data,67,1,30,'surah'),retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}}),events=[p];let previous=p;
 for(let i=1;i<=62;i++){const r=heard(previous,1);events.push(r);const at=new Date(Date.UTC(2026,7,1+i,10)).toISOString(),s=lesson(67,1,30,at,{study:M.plan(data,67,1,30,'surah'),reviewOf:{submissionId:previous.id,reviewId:r.id}});events.push(s);previous=s;}
 valid(events);const st=state(events);assert.equal(R.priorRecitals(st,sid).get('الملك').status,'again');assert.ok(R.priorExcluded(st,sid).has(previous.id),'the scheduler already excludes this chain');
 let input=[];const env={state:st,mushaf:data,surahs:S,RQRevision:R,esc:String,fmt:String,RQActivity:{...A,continueRound:(d,h,...r)=>{input=h;return A.continueRound(d,h,...r);}}};
 vm.runInNewContext(decl(read('activities.js'),'function sayItems(')+';this.run=sayItems;',env);env.run('continue');assert.equal(input.length,0);
});
test('R05: the encrypted-backup preview must disclose imported witnessed claims too',async()=>{
 const BS=require('../../dist/backup-stream-core.js'),T=require('../../dist/trust-core.js'),s=direct(112,1,4,'2026-11-10T10:00:00Z',{purpose:'surah-recital',study:M.plan(data,112,1,4,'surah')}),events=valid([s,heard(s)]),source=RQ.migrate(state(events)),empty=RQ.migrate(state([])),chunks=[];
 for await(const ch of BS.produce({password:'reviewer-synthetic-pass-2026',setId:id(),createdAt:'2026-11-11T12:00:00Z',app:'1.0',state:source,sideKeys:[],io:{readEvent:async k=>events.find(e=>e.id===k)}}))chunks.push(ch);
 const out=await BS.read({readable:new Blob(chunks).stream(),password:'reviewer-synthetic-pass-2026',state:empty,io:{readEvent:async()=>undefined,readSide:async()=>undefined,stage:async()=>{}},mushaf:data,validateStudy:p=>{if(p.study)M.validateStudy(data,p.study,S.find(s=>s.name===p.surah).id,p.fromAyah,p.toAyah);},trust:T});
 assert.equal(out.summary.counts.fresh,2);const buttons={},dialog={innerHTML:'',querySelector:()=>null},env={Promise,esc:String,fmt:String,runtimeAccount:{role:'family'},familyOwn:new Set(),profileChangeMarkup:()=>'',cancelImportTask:()=>{},$:id=>buttons[id]||(buttons[id]={})};
 vm.runInNewContext(decl(read('backup-stream.js'),'function restorePreview(')+';this.preview=restorePreview;',env);env.preview(dialog,{},out.header,out.summary,{signal:{addEventListener:()=>{},removeEventListener:()=>{}},check:()=>{}});
 assert.match(dialog.innerHTML,/المشاهدة|التسميع المباشر|تسميع مباشر|تسميع.{0,20}أمام/,'the new claim warning must cover .rqbackup, not just ordinary packs');
});
test('C01: an honest later direct recital of the complete surah still covers its earlier lessons',()=>{
 const l=lesson(112,1,4,'2026-11-07T10:00:00Z'),s=direct(112,1,4,'2026-11-10T10:00:00Z',{purpose:'surah-recital',study:M.plan(data,112,1,4,'surah')});assert.equal(week([l,s,heard(s)]).unit,null);
});
