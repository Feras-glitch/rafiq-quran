/* Independent review of 653bc20. Run from repository root:
 * node --test tests/independent/build13-adversarial.cjs
 * No production files or remote state are changed. */
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm');
const {decl}=require('../source.cjs');
const RQ=require('../../dist/core.js'),M=require('../../dist/mushaf-core.js'),T=require('../../dist/trust-core.js');
const data=require('../../dist/data/mushaf.json'),S=RQ.surahs,sid='c'.repeat(32),fam='f'.repeat(32);
let serial=0;const id=()=> (++serial).toString(16).padStart(32,'0');
const read=f=>fs.readFileSync(require('node:path').join(__dirname,'../../dist',f),'utf8');
function take(u,session,i,at='2026-11-10T10:00:00.000Z'){
 const g=u.segments[i],s=S.find(z=>z.id===g.surah),whole=g.from===1&&g.to===s.count;
 return {id:id(),type:'submission',studentId:sid,createdAt:at,payload:{surah:s.name,fromAyah:g.from,toAyah:g.to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',purpose:whole?'surah-recital':'sard',study:M.plan(data,s.id,g.from,g.to,whole?'surah':'pages2'),witnessed:true,retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},sard:{unit:u.id,session,part:i,of:u.segments.length}}};
}
const heard=(s,at='2026-11-11T12:00:00.000Z')=>({id:id(),type:'review',studentId:sid,createdAt:at,payload:{submissionId:s.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall:3},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyAccount:fam}});
const look=ev=>i=>ev.filter(e=>e.type==='review'&&e.payload.submissionId===i).at(-1)||null;
function sessionStatus(subs,u){const ev=[...subs,...subs.map(s=>heard(s))];ev.forEach(RQ.validateEvent);return M.sardStatus([u],S,ev,sid,look(ev))[0];}
const unit=()=>M.sardUnits(S).find(u=>u.id==='rub:236');
test('C01: honest, ordered complete session establishes the quarter',()=>{
 const u=unit(),subs=u.segments.map((_,i)=>take(u,'a'.repeat(32),i,`2026-11-10T10:0${i}:00.000Z`));
 assert.ok(sessionStatus(subs,u).established);
});
test('F01: child write guard must reject an asserted adult witness on a solo recording',()=>{
 const u={id:'week:20261110',segments:[{surah:112,from:1,to:4}]},s=take(u,'a'.repeat(32),0);
 delete s.payload.sard; // an ordinary whole-surah recording with the extra witness flag
 RQ.validateEvent(s);
 const before=RQ.migrate({students:[{id:sid,name:'طفل',age:8,level:'foundation'}],activeStudentId:sid,role:'student'});
 const env={RQ,isChildView:()=>true};vm.runInNewContext(decl(read('access.js'),'function guardLocalUpdate(')+';this.guard=guardLocalUpdate;',env);
 assert.throws(()=>env.guard(before,{...before,events:[s]}),'a child must not assert that an adult witnessed him');
});
test('F02: reverse recording chronology is not a consecutive sard',()=>{
 const u=unit(),subs=u.segments.map((_,i)=>take(u,'a'.repeat(32),i,`2026-11-10T10:0${u.segments.length-i}:00.000Z`));
 assert.equal(sessionStatus(subs,u).established,null);
});
test('F03: recordings on separate dates with the same claimed session are not one sitting',()=>{
 const u=unit(),subs=u.segments.map((_,i)=>take(u,'a'.repeat(32),i,`2026-11-${String(8+i).padStart(2,'0')}T10:00:00.000Z`));
 assert.equal(sessionStatus(subs,u).established,null);
});
function lesson(s,from,to,at){return {id:id(),type:'submission',studentId:sid,createdAt:at,payload:{surah:S.find(x=>x.id===s).name,fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA'}};}
function weekApp(events,today='2026-11-11'){
 const live=read('live-recital.js'),src=decl(live,'const WEEK_DAYS')+decl(live,'let weekMemo')+decl(live,'function sardChunks(')+decl(live,'function weekShow(');
 const RealDate=Date;class FixedDate extends RealDate {constructor(...x){super(...(x.length?x:[today+'T12:00:00.000Z']));}static now(){return +new FixedDate();}}
 const env={Date:FixedDate,state:{events,activeStudentId:sid,reviewAuthority:{verifiedReviewIds:[]}},mushaf:data,RQMushaf:M,surahs:S,localDay:(d=new FixedDate())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
 env.witnessReview=i=>look(env.state.events)(i);
 vm.runInNewContext(src+';this.week=weekShow;',env);return env;
}
test('F04: a new lesson AFTER a completed show on the same day must remain to be shown',()=>{
 const u={id:'week:20261111',segments:[{surah:67,from:1,to:5}]},s=take(u,'a'.repeat(32),0,'2026-11-11T08:00:00.000Z'),r=heard(s,'2026-11-11T08:20:00.000Z');
 const late=lesson(67,6,10,'2026-11-11T15:00:00.000Z');[s,r,late].forEach(RQ.validateEvent);
 const x=weekApp([lesson(67,1,5,'2026-11-10T10:00:00.000Z'),s,r,late]).week();
 assert.ok(x.unit,'the later lesson must not disappear');assert.equal(x.unit.segments[0].from,6);
});
test('F05: new memorization never shown does not silently expire after seven days',()=>{
 const x=weekApp([lesson(67,1,5,'2026-11-03T10:00:00.000Z')]).week();
 assert.ok(x.unit,'all new memorization since the last show remains due');
});
test('F06: a claimed week session that omitted prior new lessons must not close those lessons',()=>{
 const u={id:'week:20261110',segments:[{surah:112,from:1,to:4}]},s=take(u,'a'.repeat(32),0,'2026-11-10T11:00:00.000Z'),r=heard(s);
 const x=weekApp([lesson(67,1,10,'2026-11-09T10:00:00.000Z'),lesson(112,1,4,'2026-11-10T09:00:00.000Z'),s,r]).week();
 assert.ok(x.unit,'the show did not include Al-Mulk');assert.ok(x.unit.segments.some(g=>g.surah===67));
});
test('C02: imported unsigned family/mujaz statements confer no local authority by themselves',()=>{
 const u={id:'week:20261110',segments:[{surah:112,from:1,to:4}]},s=take(u,'a'.repeat(32),0),r=heard(s);
 r.payload.familyRelay='teacher';r.payload.heardBy={name:'اسم مصنوع',rank:'mujaz'};RQ.validateEvent(r);
 const a=T.authority({teachers:[],strictStudents:[]},{[r.id]:{status:'unsigned'}},[s,r],[sid],new Set());
 assert.deepEqual(a.familyReviewIds,[]);assert.deepEqual(a.verifiedReviewIds,[]);
});
test('F07: retention age is the age of the tested material, not the first unrelated verse of its surah',()=>{
 const old=lesson(67,1,5,'2026-10-01T10:00:00.000Z'),fresh=lesson(67,6,10,'2026-11-10T10:00:00.000Z');
 // A real weekly-show partial is cold, witnessed and has no reviewOf.
 const cold=take({id:'week:20261111',segments:[{surah:67,from:6,to:10}]},'a'.repeat(32),0,'2026-11-11T10:00:00.000Z');
 const r=heard(cold);[old,fresh,cold,r].forEach(RQ.validateEvent);
 const st={activeStudentId:sid,events:[old,fresh,cold,r],reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:[r.id]}};
 const env={state:st,RQ,RQJourney:require('../../dist/journey-core.js')};vm.runInNewContext(decl(read('journey.js'),'function retentionOf(')+';this.run=retentionOf;',env);
 assert.equal(env.run().month.total,0,'one day old material must not count as held after a month');
});
test('F08: a failed prior recital must not supply unknown verses to «continue from here»',()=>{
 const u={id:'week:20261110',segments:[{surah:67,from:1,to:30}]},s=take(u,'a'.repeat(32),0);delete s.payload.sard;delete s.payload.witnessed;s.payload.origin='prior';
 const r=heard(s);r.payload.criteria.recall=1;r.payload.familyJudgement='again';[s,r].forEach(RQ.validateEvent);
 const st={activeStudentId:sid,events:[s,r],reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:[r.id]}};
 assert.equal(require('../../dist/revision-core.js').priorRecitals(st,sid).get('الملك').status,'again');
 const env={state:st,mushaf:data,surahs:S,RQActivity:require('../../dist/activity-core.js'),esc:x=>String(x),fmt:x=>String(x)};
 vm.runInNewContext(decl(read('activities.js'),'function sayItems(')+';this.run=sayItems;',env);
 assert.equal(env.run('continue').length,0,'he has not memorized these verses');
});
test('C03: a signed reply is bound to the complete recording and student; replay adds no event',async()=>{
 if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
 const pass='reviewer-synthetic-secret-2026',vault=await T.createIdentity('معلم اختبار',pass),identity=await T.unlockIdentity(vault,pass);
 const u={id:'week:20261110',segments:[{surah:112,from:1,to:4}]},s=take(u,'a'.repeat(32),0),r=heard(s);
 for(const k of ['by','familyJudgement','familyAccount'])delete r.payload[k];
 const signed=await T.signReview(r,s,identity);assert.equal((await T.verifyReview(signed,s)).status,'valid');
 assert.equal((await T.verifyReview(signed,{...s,studentId:'d'.repeat(32)})).status,'context-mismatch');
 assert.equal((await T.verifyReview(signed,{...s,payload:{...s.payload,witnessed:undefined}})).status,'context-mismatch');
 const profile={id:sid,name:'طفل',age:8,level:'foundation'},st=RQ.migrate({students:[profile],activeStudentId:sid,events:[s,signed]}),pack=RQ.buildPack(st,'backup',null,id(),'2026-11-11T12:00:00.000Z');
 assert.equal(RQ.previewMerge(st,pack).fresh.length,0);
});
test('C04: owner two-stamp rule: solo is provisional; a direct recital establishes memory, little help never certifies',()=>{
 const u={id:'week:20261110',segments:[{surah:112,from:1,to:4}]},s=take(u,'a'.repeat(32),0);delete s.payload.sard;delete s.payload.witnessed;
 const r=heard(s);r.payload.criteria.accuracy=3;r.payload.criteria.fluency=3;r.payload.result='approved';r.payload.familyRecitation='correct';RQ.validateEvent(r);
 const done=()=>M.completedSurahs(data,S,[s,r],sid,look([s,r]))[0];assert.equal(done().status,'provisional');
 s.payload.witnessed=true;assert.equal(done().status,'certified');r.payload.criteria.recall=2;r.payload.familyJudgement='little-help';delete r.payload.familyRecitation;r.payload.result='practice';
 assert.equal(done(),undefined);
});
test('F09: replacing the trusted teacher must invalidate the weekly-show cache even with one verified review before and after',async()=>{
 if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
 const pass='reviewer-synthetic-secret-2026',make=async name=>T.unlockIdentity(await T.createIdentity(name,pass),pass),a=await make('معلم أ'),b=await make('معلم ب');
 const u={id:'week:20261110',segments:[{surah:112,from:1,to:4}]},s=take(u,'a'.repeat(32),0),other=lesson(67,1,5,'2026-11-10T10:00:00.000Z');
 const sign=async(sub,key)=>{const r=heard(sub);for(const k of ['by','familyJudgement','familyAccount'])delete r.payload[k];return T.signReview(r,sub,key);};
 const ra=await sign(s,a),rb=await sign(other,b),events=[s,other,ra,rb],checks=await T.inspect(events);
 const auth=card=>T.authority({teachers:[{studentId:sid,card}],strictStudents:[sid]},checks,events,[sid],new Set());
 assert.equal(auth(a.card).verifiedReviewIds.length,1);assert.equal(auth(b.card).verifiedReviewIds.length,1);
 const env=weekApp(events);env.state.reviewAuthority=auth(a.card);env.familyOwn=new Set();
 vm.runInNewContext(decl(read('app.js'),'function witnessReview(')+';this.witnessReview=witnessReview;',env);
 assert.equal(env.week().last,'2026-11-10');
 env.state.reviewAuthority=auth(b.card);
 assert.equal(env.witnessReview(s.id),null,'the actual witness function no longer accepts A');
 assert.equal(env.week().last,null,'the week must reopen immediately');
});
test('C05: filtering an unknown prior recital must preserve a separate ordinary lesson of the same surah',()=>{
 const u={id:'week:20261110',segments:[{surah:67,from:1,to:30}]},s=take(u,'a'.repeat(32),0);delete s.payload.sard;delete s.payload.witnessed;s.payload.origin='prior';
 const r=heard(s);r.payload.criteria.recall=1;r.payload.familyJudgement='again';const l=lesson(67,6,10,'2026-11-11T10:00:00.000Z');[s,r,l].forEach(RQ.validateEvent);
 const st={activeStudentId:sid,events:[s,r,l],reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:[r.id]}};
 let passed=[];const A=require('../../dist/activity-core.js'),env={state:st,mushaf:data,surahs:S,esc:String,fmt:String,RQActivity:{...A,continueRound:(d,held,...rest)=>{passed=held;return A.continueRound(d,held,...rest);}}};
 vm.runInNewContext(decl(read('activities.js'),'function sayItems(')+';this.run=sayItems;',env);env.run('continue');
 assert.ok(passed.some(x=>x.surah===67&&x.from===6&&x.to===10));
});
test('C06: an honestly interrupted session missing its last part does not establish a quarter',()=>{
 const u=unit(),subs=u.segments.slice(0,-1).map((_,i)=>take(u,'a'.repeat(32),i));assert.equal(sessionStatus(subs,u).established,null);
});
