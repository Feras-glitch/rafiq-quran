/* Independent recheck of 1d0f015. No production edits. Synthetic data. */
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

const root=path.resolve(process.env.RAFIQ_REVIEW_ROOT||path.join(__dirname,'../..'));
const mkdb=events=>storage([{key:'state',value:RQ.migrate({students,activeStudentId:sid,events})}]);
const io=db=>({readEvent:i=>S.readEvent(db,i),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
async function backup(db){const s=await S.read(db),b=await S.backupSource(db),chunks=[];for await(const c of X.produce({password,setId:id(),createdAt:at(0),app:'1.0',state:s,sideKeys:b.sideKeys,io:io(db)}))chunks.push(c);return new Blob(chunks);}
async function restore(db,blob){const s=await S.read(db),b=await S.backupSource(db),stageId=id(),{summary}=await X.read({readable:blob.stream(),password,state:s,io:io(db),mushaf:data,trust:T,stageId,validateStudy:p=>{if(p.study)M.validateStudy(data,p.study,RQ.surahs.find(x=>x.name===p.surah).id,p.fromAyah,p.toAyah);}});await S.commitStaged(db,{setId:stageId,expected:b.mark,moves:summary.moves,build:X.plan(summary,{fresh:false,activeStudentId:s.activeStudentId})});return summary;}
const rm2=async e=>removed(e,await T.audioDigest(e.payload.audio));
async function ctx(events){events.forEach(RQ.validateEvent);for(const e of events)if(e.payload.study)M.validateStudy(data,e.payload.study,RQ.surahs.find(s=>s.name===e.payload.surah).id,e.payload.fromAyah,e.payload.toAyah);return certified(events);}

// Schedule a real write from another window, using the production loadSecurity for the broadcast refresh case.
async function race({point,change,refresh=false}){
 const a=lesson(113,1,5,30),refusal=family(a,20,'again'),who=await identity(),modern=await T.signReview(teacherReview(a,19,true),a,who),old=await signFormOne(teacherReview(a,18,false),a,who),db=mkdb([a,refusal,modern]),own=new Set([refusal.id]);
 const linked={revision:1,identity:null,teachers:[{studentId:sid,card:who.card}],strictStudents:[sid]},toasts=[];let env,injected=false;
 const reconcile=async st=>{const full=await Promise.all(st.events.map(e=>S.resolveEvent(db,e)));return {...st,reviewAuthority:T.authority(env?.securityConfig||{revision:0,teachers:[]},await T.inspect(full),st.events,[sid],own)};};
 async function inject(){if(injected)return;injected=true;
  if(change==='signature')await S.change(db,s=>({next:{...s,events:[...s.events,old]}}));
  else {await new Promise((ok,no)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put(linked,'security-v1');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});if(refresh)await env.loadSecurity();}
 }
 const wrappedTrust={...T,verifyReview:async(...args)=>{if(point==='verification')await inject();return T.verifyReview(...args);}},wrappedStorage={...S,prune:async(...args)=>{if(point==='transaction')await inject();return S.prune(...args);}};
 env={state:await reconcile(await S.readView(db)),db,RQ,RQStorage:wrappedStorage,RQTrust:wrappedTrust,RQRetention:N,mushaf:data,
 requireAdult:()=>({}),checkAdultTicket:()=>{},$:()=>null,fmt:String,countAr:String,size:String,toast:s=>toasts.push(s),render:()=>{},writeQueue:Promise.resolve(),securityConfig:{revision:0,identity:null,teachers:[],strictStudents:[sid]},runtimeAccount:{id:fam,role:'family'},familyOwn:own,FAMILY_OWN_KEY:'family-own-v1',reconcileAuthority:reconcile,adultLocked:()=>false,adultView:true};
 const retention=fs.readFileSync(path.join(root,'dist/retention.js'),'utf8'),trust=fs.readFileSync(path.join(root,'dist/trust.js'),'utf8');
 vm.runInNewContext(decl(trust,'async function loadSecurity(')+decl(retention,'let pruneBusy')+decl(retention,'async function refreshFamilyOwn(')+decl(retention,'async function pruneNow(')+';this.go=pruneNow;',env);
 const list=N.candidates(env.state,sid,data,Date.now());assert.equal(list.length,1,'the family refusal controls while the approved teacher is unpaired');
 await env.go(list);assert.equal(injected,true,'the write actually occurred at the requested point');
 const row=await S.readEvent(db,a.id),fresh=await reconcile(await S.readView(db));
 return {row,toasts,modern,a,security:env.securityConfig.revision,offered:N.candidates(fresh,sid,data,Date.now())};
}
test('C21-01: signature arriving after the final snapshot but before prune transaction aborts the whole prune',async()=>{
 const f=await race({point:'transaction',change:'signature'});assert.equal(f.row.pruned,undefined);assert.match(f.toasts.join(' '),/تغيّر السجل منذ التجهيز/);
});
test('C21-02: signature arriving during cryptographic checking aborts the whole prune',async()=>{
 const f=await race({point:'verification',change:'signature'});assert.equal(f.row.pruned,undefined);assert.match(f.toasts.join(' '),/تغيّر السجل منذ التجهيز/);
});
test('C21-03: stored security revision changed during checking, without refreshing this window, aborts',async()=>{
 const f=await race({point:'verification',change:'security'});assert.equal(f.row.pruned,undefined);assert.match(f.toasts.join(' '),/تغيّرت إعدادات التوثيق/);
});
test('F21-01: broadcast reload of changed security during checking must not substitute a newer revision for the old eligibility snapshot',async()=>{
 const f=await race({point:'verification',change:'security',refresh:true});assert.equal(f.security,1,'production loadSecurity read the new pairing');assert.equal(f.offered.length,0,'the paired teacher approval prohibits pruning');
 assert.equal(f.row.pruned,undefined,'eligibility used revision 0, but prune accepts global revision 1 after broadcast and deletes an approved recording');
});
test('C21-04: security change plus reload at the transaction boundary is detected when expected was already captured',async()=>{
 const f=await race({point:'transaction',change:'security',refresh:true});assert.equal(f.row.pruned,undefined);assert.match(f.toasts.join(' '),/تغيّرت إعدادات التوثيق/);
});
