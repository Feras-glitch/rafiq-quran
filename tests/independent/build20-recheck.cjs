/* Independent recheck of a707161. No production edits. Synthetic data. */
// Build 20: the three findings of ChatGPT's review of build 19 (68e5ba2), each written so that it fails on build 19 and passes once fixed.
// N-R19-01: a record without sound, its content changed (here to a whole surah recited before the family), kept a real teacher's signature valid, and
//           with that teacher linked it certified the surah, also after a restore on a clean install.
// N-R19-02: the confirmation said approved recordings stay, while it listed approved lessons of a surah whole in the mushaf (the owner's rule includes them).
// N-R19-03: a confirmation in a window whose copy was old removed the sound of a recording another window had meanwhile approved.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const RQ=require('../../dist/core.js'),T=require('../../dist/trust-core.js'),S=require('../../dist/storage.js'),X=require('../../dist/backup-stream-core.js'),
  N=require('../../dist/retention-core.js'),M=require('../../dist/mushaf-core.js'),data=require('../../dist/data/mushaf.json'),{storage}=require('../storage-memory.cjs'),{decl}=require('../source.cjs');
const sid='kid_b20',fam='f'.repeat(32),audio='data:audio/webm;base64,'+'QUJD'.repeat(500),day=864e5,now=Date.parse('2026-11-13T21:00:00Z'),at=d=>new Date(now-d*day).toISOString();
const SUR=n=>RQ.surahs.find(s=>s.id===n),password='a-long-backup-password-20',cold={version:1,phase:'cold-recall',firstRecall:null};
let n=0;const id=()=>'b20_'+(++n).toString(36).padStart(6,'0');
const students=[{id:sid,name:'اختبار',age:8,level:'foundation'}];
function lesson(surah,from,to,days,x={}){const s=SUR(surah);return {id:id(),type:'submission',studentId:sid,createdAt:at(days),payload:{surah:s.name,fromAyah:from,toAyah:to,range:'x',kind:'memorization',note:'',audio,
  study:M.plan(data,surah,from,to,x.purpose==='surah-recital'?'surah':'pages2'),...x}};}
function teacherReview(s,days,approved=true){return {id:id(),type:'review',studentId:sid,createdAt:at(days),payload:{submissionId:s.id,kind:'memorization',result:approved?'approved':'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',
  criteria:approved?{accuracy:3,fluency:3,recall:3}:{accuracy:1,fluency:1,recall:1},recallEvidence:'observed-first',progress:approved?'mastered':'improving'}};}
function family(s,days,k,voice=false){const J={correct:[3,3,3,'approved'],again:[1,1,1,'practice']}[k];
  return {id:id(),type:'review',studentId:sid,createdAt:at(days),payload:{submissionId:s.id,kind:'memorization',result:J[3],note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:J[0],fluency:J[1],recall:J[2]},
    recallEvidence:'observed-first',by:'family',familyJudgement:k==='again'?'again':'by-heart',...(k==='correct'?{familyRecitation:'correct'}:{}),familyAccount:fam,voiceMushaf:voice?'approved-recording':'excluded'}};}
const removed=(e,sound,reason='surah-complete',version=2,digest)=>({...e,payload:{...e.payload,audio:RQ.PRUNED_AUDIO},
  pruned:version===2?{version:2,at:at(0),audio:sound,chars:e.payload.audio.length,reason}:{version:1,at:at(0),digest,chars:e.payload.audio.length,reason}});
async function signFormOne(review,submission,identity){const digest=await T.submissionDigest(submission),message={domain:'rafiq-review-signature-v1',event:review,submissionDigest:digest};
  const raw=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},identity.key,new TextEncoder().encode(T.canonical(message))));let b='';for(const x of raw)b+=String.fromCharCode(x);
  return {...review,proof:{version:1,algorithm:'ECDSA-P256-SHA256',publicKey:identity.card.publicKey,fingerprint:identity.card.fingerprint,submissionDigest:digest,signature:btoa(b)}};}
// the sound's digest as build 20 keeps it; computed here too, so these checks also run against build 19 (which has no audioDigest)
const soundOf=async a=>T.audioDigest?T.audioDigest(a):'sha256:'+require('node:crypto').createHash('sha256').update(a).digest('hex');
let teacher;async function identity(){return teacher||(teacher=await T.unlockIdentity(await T.createIdentity('معلم اختبار',password),password));}
/* the app's view of a record: the teacher linked to the child, every signature checked, then the surah certificates (mushaf-core, as app.js asks it) */
async function certified(events){const who=await identity(),config={strictStudents:[sid],teachers:[{studentId:sid,card:who.card}]},checks=await T.inspect(events);
  const st={activeStudentId:sid,students,events,reviewAuthority:T.authority(config,checks,events,[sid])};
  return {checks,verified:st.reviewAuthority.verifiedReviewIds,surahs:M.completedSurahs(data,RQ.surahs,events,sid,i=>RQ.latestReview(st,i)).map(c=>({id:c.surah.id,status:c.status,by:c.memory?.by}))};}
// the forgery of N-R19-01: the record of a two-ayah lesson of Al-Ikhlas, its sound removed and its content changed to Al-Falaq recited whole before the family
const forge=(l,sound,version=2,digest)=>removed({...l,payload:{...l.payload,surah:SUR(113).name,fromAyah:1,toAyah:5,purpose:'surah-recital',witnessed:true,retrievalEvidence:cold,
  study:M.plan(data,113,1,5,'surah')}},sound,'surah-complete',version,digest);

const root=path.join(__dirname,'../..');
const mkdb=events=>storage([{key:'state',value:RQ.migrate({students,activeStudentId:sid,events})}]);
const io=db=>({readEvent:i=>S.readEvent(db,i),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
async function backup(db){const s=await S.read(db),b=await S.backupSource(db),chunks=[];for await(const c of X.produce({password,setId:id(),createdAt:at(0),app:'1.0',state:s,sideKeys:b.sideKeys,io:io(db)}))chunks.push(c);return new Blob(chunks);}
async function restore(db,blob){const s=await S.read(db),b=await S.backupSource(db),stageId=id(),{summary}=await X.read({readable:blob.stream(),password,state:s,io:io(db),mushaf:data,trust:T,stageId,validateStudy:p=>{if(p.study)M.validateStudy(data,p.study,RQ.surahs.find(x=>x.name===p.surah).id,p.fromAyah,p.toAyah);}});await S.commitStaged(db,{setId:stageId,expected:b.mark,moves:summary.moves,build:X.plan(summary,{fresh:false,activeStudentId:s.activeStudentId})});return summary;}
const rm2=async e=>removed(e,await T.audioDigest(e.payload.audio));
async function ctx(events){events.forEach(RQ.validateEvent);for(const e of events)if(e.payload.study)M.validateStudy(data,e.payload.study,RQ.surahs.find(s=>s.name===e.payload.surah).id,e.payload.fromAyah,e.payload.toAyah);return certified(events);}

test('C20-01: form 2 is independently computed from canonical metadata and sound SHA256; every changed field loses the signature',async()=>{
 const a=lesson(112,1,2,30),r=await T.signReview(teacherReview(a,29),a,await identity()),p=await rm2(a),hash=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
 const d=hash(T.canonical({...a,payload:{...a.payload,audio:'sha256:'+hash(a.payload.audio)}}));assert.equal(r.proof.submissionDigest,d);
 assert.equal((await T.verifyReview(r,p)).status,'valid');
 const changes=[x=>x.payload.note='changed',x=>x.createdAt=at(28),x=>x.payload.witnessed=true,x=>x.payload.origin='prior',x=>x.payload.fromAyah=2,x=>x.payload.study.toWord--,x=>x.id=id(),x=>x.studentId='another-child',x=>x.pruned.audio='sha256:'+'1'.repeat(64)];
 for(const change of changes){const b=structuredClone(p);change(b);assert.notEqual((await T.verifyReview(r,b)).status,'valid');}
});
test('C20-02: real signature cannot transfer between record IDs, or certify a forged surah after clean backup restore',async()=>{
 const a=lesson(112,1,2,30),r=await T.signReview(teacherReview(a,29),a,await identity()),p=await rm2(a),f=forge(a,await soundOf(a.payload.audio));
 assert.equal((await ctx([f,r])).verified.length,0);assert.equal((await ctx([f,r])).surahs.some(c=>c.status==='certified'),false);
 await assert.rejects(restore(mkdb([]),await backup(mkdb([f,r]))),/لا يطابق المصدر/);
 const b={...p,id:id()};assert.equal((await T.verifyReview(r,b)).status,'context-mismatch');
});
test('C20-03: both backup orders and distinct form-2 pruning timestamps preserve the local sound choice',async()=>{
 const a=lesson(112,1,2,30),r=await T.signReview(teacherReview(a,29),a,await identity()),p=await rm2(a),full=await backup(mkdb([a,r])),gone=await backup(mkdb([p,r]));
 const d1=mkdb([]);await restore(d1,gone);await restore(d1,full);assert.ok((await S.readEvent(d1,a.id)).pruned);assert.ok((await ctx((await S.read(d1)).events)).verified.includes(r.id));
 const d2=mkdb([]);await restore(d2,full);await restore(d2,gone);assert.equal((await S.readEvent(d2,a.id)).payload.audio,audio);
 const p2=structuredClone(p);p2.pruned.at=at(1);await restore(d1,await backup(mkdb([p2,r])));assert.equal((await S.readEvent(d1,a.id)).pruned.at,p.pruned.at);
});
test('C20-04: late form-1 review aborts whole teacher pack on marker 2; marker 1 only waits; modern control passes',async()=>{
 const a=lesson(112,1,2,30),old=await signFormOne(teacherReview(a,29),a,await identity()),modern=await T.signReview(teacherReview(a,28),a,await identity()),p=await rm2(a);
 const b=lesson(113,1,5,25),good=await T.signReview(teacherReview(b,24),b,await identity());
 const pack=RQ.buildPack(RQ.migrate({students,events:[old,good]}),'review',null,id(),at(0));RQ.validatePack(pack);
 assert.equal((await T.verifyReview(old,p)).status,'context-mismatch');await assert.rejects(T.verifyImport([p,b],pack.events),/لا يطابق المصدر/);
 const legacy=removed(a,null,'refused',1,await T.submissionDigest(a));assert.equal((await T.verifyImport([legacy,b],pack.events))[old.id].status,'waiting-context');
 assert.equal((await T.verifyImport([p],[modern]))[modern.id].status,'valid');
});
test('C20-05: marker-1 backup does not certify via legacy or modern signature after correct authority construction',async()=>{
 const a=lesson(112,1,2,30),old=await signFormOne(teacherReview(a,29),a,await identity()),modern=await T.signReview(teacherReview(a,28),a,await identity()),f=forge(a,null,1,await T.submissionDigest(a));
 for(const r of [old,modern]){const db=mkdb([]);await restore(db,await backup(mkdb([f,r])));const result=await ctx((await S.read(db)).events);assert.equal(result.verified.length,0);assert.equal(result.surahs.some(s=>s.status==='certified'),false);}
});
// Production pruneNow and refreshFamilyOwn with actual trust checks and storage, plus controlled arrival at loadSecurity (after preparation).
async function removalRace({arrive=true,trusted=false,form=1}={}){
 const a=lesson(113,1,5,30),refusal=family(a,20,'again'),db=mkdb([a,refusal]),own=new Set([refusal.id]),who=await identity(),cfg={revision:0,teachers:trusted?[{studentId:sid,card:who.card}]:[],strictStudents:[sid]};
 const r=form===1?await signFormOne(teacherReview(a,19,false),a,who):await T.signReview(teacherReview(a,19,false),a,who);
 const reconcile=async st=>{const full=await Promise.all(st.events.map(e=>S.resolveEvent(db,e))),checks=await T.inspect(full);return {...st,reviewAuthority:T.authority(cfg,checks,st.events,[sid],own)};};
 if(!arrive)await S.change(db,s=>({next:{...s,events:[...s.events,r]}}));
 const st=await reconcile(await S.readView(db)),list=N.candidates(st,sid,data,Date.now()),toasts=[];
 const env={state:st,db,RQ,RQStorage:S,RQTrust:T,RQRetention:N,mushaf:data,requireAdult:()=>({}),checkAdultTicket:()=>{},$:()=>null,fmt:String,countAr:String,size:String,toast:s=>toasts.push(s),render:()=>{},writeQueue:Promise.resolve(),securityConfig:cfg,runtimeAccount:{id:fam,role:'family'},familyOwn:own,FAMILY_OWN_KEY:'family-own-v1',reconcileAuthority:reconcile,adultLocked:()=>false,adultView:true,
 loadSecurity:async()=>{if(arrive)await S.change(db,s=>({next:{...s,events:[...s.events,r]}}));}};
 const src=fs.readFileSync(path.join(root,'dist/retention.js'),'utf8');vm.runInNewContext(decl(src,'let pruneBusy')+decl(src,'async function refreshFamilyOwn(')+decl(src,'async function pruneNow(')+';this.go=pruneNow;',env);
 await env.go(list);return {row:await S.readEvent(db,a.id),r,a,toasts};
}
test('F20-01: valid unpaired form-1 review arriving during preparation must not lose its only verifiable recording',async()=>{
 const f=await removalRace({arrive:true,trusted:false,form:1});assert.equal((await T.verifyReview(f.r,f.a)).status,'valid');assert.equal((await T.verifyReview(f.r,f.row)).status,'valid','a newly arrived real legacy signature must stay verifiable; trust can be paired later');
});
test('C20-06: pre-existing unpaired legacy signature is preserved; newly arrived trusted legacy is preserved; modern signature survives',async()=>{
 for(const opts of [{arrive:false,trusted:false,form:1},{arrive:true,trusted:true,form:1},{arrive:true,trusted:false,form:2}]){const f=await removalRace(opts);assert.equal((await T.verifyReview(f.r,f.row)).status,'valid');if(opts.form===1)assert.equal(f.row.pruned,undefined);else assert.equal(f.row.pruned.version,2);}
});
