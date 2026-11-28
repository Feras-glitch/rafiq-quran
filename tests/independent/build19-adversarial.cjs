// Independent adversarial review on 68e5ba2. Synthetic records only. No production edits.
// Run: TZ=UTC node --test tests/independent/build19-adversarial.cjs (repeat under Africa/Cairo).
// Fixture helpers adapted from tests/retention-b19.test.cjs; every submission and study is validated.
// The sound of old recordings is removed on an adult confirmation;
// the other recordings of a surah a week after its whole recording entered the child's voice mushaf. The record, its judgements, its dates and the digest a
// teacher signed stay. Here: the record format, the signed digest, which recordings are offered and when, the storage step, and the backup round trip.
const {test}=require('node:test'),assert=require('node:assert/strict');
const RQ=require('../../dist/core.js'),T=require('../../dist/trust-core.js'),S=require('../../dist/storage.js'),X=require('../../dist/backup-stream-core.js'),
  N=require('../../dist/retention-core.js'),M=require('../../dist/mushaf-core.js'),mushaf=require('../../dist/data/mushaf.json'),{storage}=require('../storage-memory.cjs');
const sid='kid_retention',fam='f'.repeat(32),audio='data:audio/webm;base64,'+'QUJD'.repeat(400),day=864e5,now=Date.parse('2026-11-13T10:00:00Z');
const at=d=>new Date(now-d*day).toISOString(),password='a-long-backup-password-19';
let n=0;const id=()=>'r19_'+(++n).toString(36).padStart(6,'0');
const S112=RQ.surahs.find(s=>s.id===112),S113=RQ.surahs.find(s=>s.id===113);
const sub=(surah,from,to,days,x={})=>{const e=({id:id(),type:'submission',studentId:sid,createdAt:at(days),payload:{surah:surah.name,fromAyah:from,toAyah:to,range:'x',kind:'memorization',note:'',audio,
  study:M.plan(mushaf,surah.id,from,to,from===1&&to===surah.count&&x.purpose==='surah-recital'?'surah':'pages2'),...x}});RQ.validateEvent(e);M.validateStudy(mushaf,e.payload.study,surah.id,from,to);return e;};
const fj={'by-heart':{result:'practice',recall:3,accuracy:0,fluency:0},'little-help':{result:'practice',recall:2,accuracy:2,fluency:2},again:{result:'practice',recall:1,accuracy:1,fluency:1}},
  fr={correct:{result:'approved',accuracy:3,fluency:3},mistakes:{result:'practice',accuracy:2,fluency:2},unchecked:{result:'practice',accuracy:0,fluency:0}};
function family(s,days,judgement,recitation,voice=false){
  const j={...fj[judgement],...(judgement==='by-heart'&&recitation?fr[recitation]:{})};
  return {id:id(),type:'review',studentId:sid,createdAt:at(days),payload:{submissionId:s.id,kind:'memorization',result:j.result,note:'',nextDate:'',scheduleMode:'adaptive-v1',
    criteria:{accuracy:j.accuracy,fluency:j.fluency,recall:j.recall},recallEvidence:'observed-first',by:'family',familyJudgement:judgement,
    ...(judgement==='by-heart'&&recitation?{familyRecitation:recitation}:{}),familyAccount:fam,voiceMushaf:voice?'approved-recording':'excluded'}};
}
const stateOf=(events,extra={})=>{const own=events.filter(e=>e.type==='review'&&e.payload.by==='family').map(e=>e.id);
  return {activeStudentId:sid,students:[{id:sid,name:'اختبار',age:8,level:'foundation'}],events:RQ.sortEvents(events),
    reviewAuthority:{strictStudents:[sid],verifiedReviewIds:extra.verified||[],familyReviewIds:own,rejectedReviewIds:[]}};};
const pruned=(e,digest,reason='refused')=>({...e,payload:{...e.payload,audio:RQ.PRUNED_AUDIO},pruned:{version:1,at:'2026-11-13T10:00:00.000Z',digest,chars:e.payload.audio.length,reason}});


const fs=require('node:fs'),vm=require('node:vm'),{decl}=require('../source.cjs');
const mkdb=ev=>storage([{key:'state',value:RQ.migrate({students:stateOf([]).students,activeStudentId:sid,events:ev})}]);
const io=db=>({readEvent:i=>S.readEvent(db,i),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
async function backup(db){const s=await S.read(db),b=await S.backupSource(db),chunks=[];for await(const c of X.produce({password,setId:id(),createdAt:at(0),app:'1.0',state:s,sideKeys:b.sideKeys,io:io(db)}))chunks.push(c);return new Blob(chunks);}
async function restore(db,blob){const s=await S.read(db),b=await S.backupSource(db);const {summary}=await X.read({readable:blob.stream(),password,state:s,io:io(db),mushaf,trust:T,stageId:'probe19',validateStudy:p=>{if(p.study)M.validateStudy(mushaf,p.study,RQ.surahs.find(s=>s.name===p.surah).id,p.fromAyah,p.toAyah);}});await S.commitStaged(db,{setId:'probe19',expected:b.mark,moves:summary.moves,build:X.plan(summary,{fresh:false,activeStudentId:s.activeStudentId})});return summary;}
let identity;
async function teacher(){return identity||=await T.unlockIdentity(await T.createIdentity('Synthetic independent teacher','independent-password-19'),'independent-password-19');}
async function signedReview(s,accuracy=3){const r={id:id(),type:'review',studentId:sid,createdAt:at(19),payload:{submissionId:s.id,kind:'memorization',result:accuracy===3?'approved':'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy,fluency:accuracy,recall:3},recallEvidence:'observed-first'}};RQ.validateEvent(s);return T.signReview(r,s,await teacher());}
async function forgedFixture(){
 const original=sub(S112,1,2,30),r=await signedReview(original),p=pruned(original,await T.submissionDigest(original),'surah-complete');
 p.payload={...p.payload,surah:S113.name,fromAyah:1,toAyah:5,study:M.plan(mushaf,113,1,5,'surah'),purpose:'surah-recital',witnessed:true};
 RQ.validateEvent(p);M.validateStudy(mushaf,p.payload.study,113,1,5);RQ.validateEvent(r);
 return {original,r,p};
}
test('F01: copied pruning digest must not authenticate altered surah, range, and witnessed claim',async()=>{
 const {original,r,p}=await forgedFixture();assert.equal((await T.verifyReview(r,original)).status,'valid');
 assert.notEqual((await T.verifyReview(r,p)).status,'valid','the same signature must not authorize a different full witnessed surah');
});
test('F01-backup: forged pruned metadata must not create a trusted full-surah certificate after clean restore',async()=>{
 const {r,p}=await forgedFixture(),dst=mkdb([]);let blocked=false;
 try{await restore(dst,await backup(mkdb([p,r])));}catch(e){if(/توقيع|يطابق|محذوف/.test(e.message))blocked=true;else throw e;}
 if(blocked)return;
 const st=await S.read(dst),checks=await T.inspect(st.events);st.reviewAuthority=T.authority({strictStudents:[sid],teachers:[{studentId:sid,card:(await teacher()).card}]},checks,st.events,[sid]);
 const certs=M.completedSurahs(mushaf,RQ.surahs,st.events,sid,x=>RQ.latestReview(st,x));
 assert.equal(certs.some(x=>x.surah.id===113&&x.status==='certified'),false,'forged Falaq certificate from a signature over part of Ikhlas');
});
test('F02: an approved reference must not be offered as deletable merely because another whole recording exists',()=>{
 const part=sub(S112,1,2,40),r=family(part,39,'by-heart','correct',true),whole=sub(S112,1,4,30,{purpose:'surah-recital'}),rw=family(whole,10,'by-heart','correct',true);
 const st=stateOf([part,r,whole,rw]);st.events.forEach(RQ.validateEvent);
 assert.equal(N.candidates(st,sid,mushaf,now).some(x=>x.id===part.id),false,'release rule says any other approved reference never offered');
});
test('F03: adult confirmation in a stale window must not delete a recording approved in the other window',async()=>{
 const a=sub(S113,1,5,30),r=family(a,20,'again'),db=mkdb([a,r]);
 const stale=stateOf([a,r]),list=N.candidates(stale,sid,mushaf,now);assert.equal(list.length,1);
 const newer=family(a,0,'by-heart','correct');await S.change(db,s=>({next:{...s,events:[...s.events,newer]}}));
 assert.equal(N.candidates(stateOf([a,r,newer]),sid,mushaf,now).length,0);
 const env={state:stale,db,mushaf,RQRetention:N,RQStorage:S,RQTrust:T,writeQueue:Promise.resolve(),pruneBusy:false,
 requireAdult:()=>({}),checkAdultTicket:()=>{},$:()=>null,localDay:d=>d.toISOString().slice(0,10),reconcileAuthority:async s=>s,
 adultLocked:()=>false,render:()=>{},toast:()=>{},size:String,countAr:String,fmt:String};
 const src=fs.readFileSync(__dirname+'/../../dist/retention.js','utf8');vm.runInNewContext(decl(src,'function retentionList(')+'\n'+decl(src,'async function pruneNow(')+';this.go=pruneNow;',env);
 await env.go(list);assert.equal((await S.readEvent(db,a.id)).pruned,undefined,'confirmation must recheck the latest stored judgment, not the old window state');
});
test('C01: clean signed pruning remains tied to the original digest; different digest and teacher exchange are rejected',async()=>{
 const a=sub(S113,1,5,30),r=await signedReview(a,1),p=pruned(a,await T.submissionDigest(a));
 assert.equal((await T.verifyReview(r,p)).status,'valid');assert.equal((await T.verifyReview(r,{...p,pruned:{...p.pruned,digest:'0'.repeat(64)}})).status,'context-mismatch');
 assert.throws(()=>RQ.validatePack({format:RQ.APP,version:2,packageId:id(),createdAt:at(0),kind:'submission',students:stateOf([]).students,events:[p]}),/حُذف صوته/);
});
test('C02: week boundary, pending judgement, accepted newer judgement, and rejected-authority judgement stay protected',()=>{
 const a=sub(S113,1,5,30),r=family(a,20,'again'),st=stateOf([a,r]);
 assert.equal(N.candidates(st,sid,mushaf,Date.parse(r.createdAt)+7*day-1).length,0);
 assert.equal(N.candidates(st,sid,mushaf,Date.parse(r.createdAt)+7*day).length,1);
 assert.equal(N.candidates(stateOf([a]),sid,mushaf,now).length,0);
 const accepted=family(a,0,'by-heart','correct');assert.equal(N.candidates(stateOf([a,r,accepted]),sid,mushaf,now).length,0);
 assert.equal(N.candidates({...st,reviewAuthority:{...st.reviewAuthority,rejectedReviewIds:[r.id]}},sid,mushaf,now).length,0);
});
test('C03: both restore orders preserve the local audio choice, and two valid pruning timestamps merge',async()=>{
 const a=sub(S113,1,5,30),r=family(a,20,'again'),src=mkdb([a,r]),full=await backup(src),digest=await T.submissionDigest(a);
 await S.prune(src,[{id:a.id,chars:a.payload.audio.length,digest,reason:'refused'}],at(0));const gone=await backup(src);
 const d1=mkdb([]);await restore(d1,gone);const m1=await restore(d1,full);assert.equal(m1.counts.duplicate,2);assert.ok((await S.readEvent(d1,a.id)).pruned);
 const d2=mkdb([]);await restore(d2,full);const m2=await restore(d2,gone);assert.equal(m2.counts.duplicate,2);assert.equal((await S.readEvent(d2,a.id)).payload.audio,audio);
 const p=pruned(a,digest);p.pruned.at=at(1);const m3=await restore(d1,await backup(mkdb([p,r])));assert.equal(m3.counts.duplicate,2);
});
test('C04: an existing original detects the forged metadata that a clean restore accepts',async()=>{
 const {original,r,p}=await forgedFixture(),dst=mkdb([original,r]);await assert.rejects(restore(dst,await backup(mkdb([p,r]))),/تعارض في سجل محفوظ/);
 assert.equal((await S.readEvent(dst,original.id)).payload.audio,original.payload.audio);
});
test('C05: every whole-surah recording in the voice mushaf remains protected, not just the preferred one',()=>{
 const a=sub(S112,1,4,30,{purpose:'surah-recital'}),b=sub(S112,1,4,25,{purpose:'surah-recital'}),r=family(a,20,'by-heart','correct',true),q=family(b,10,'by-heart','correct',true);
 assert.deepEqual(N.candidates(stateOf([a,b,r,q]),sid,mushaf,now),[]);
});
