// Build 20: the three findings of ChatGPT's review of build 19 (68e5ba2), each written so that it fails on build 19 and passes once fixed.
// N-R19-01: a record without sound, its content changed (here to a whole surah recited before the family), kept a real teacher's signature valid, and
//           with that teacher linked it certified the surah, also after a restore on a clean install.
// N-R19-02: the confirmation said approved recordings stay, while it listed approved lessons of a surah whole in the mushaf (the owner's rule includes them).
// N-R19-03: a confirmation in a window whose copy was old removed the sound of a recording another window had meanwhile approved.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const RQ=require('../dist/core.js'),T=require('../dist/trust-core.js'),S=require('../dist/storage.js'),X=require('../dist/backup-stream-core.js'),
  N=require('../dist/retention-core.js'),M=require('../dist/mushaf-core.js'),data=require('../dist/data/mushaf.json'),{storage}=require('./storage-memory.cjs'),{decl}=require('./source.cjs');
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

test('N-R19-01: a teacher\'s signature on one recording does not carry over to a record whose sound was removed and whose content was changed',async()=>{
  const who=await identity(),l=lesson(112,1,2,30),signed=await T.signReview(teacherReview(l,29),l,who),sound=await soundOf(l.payload.audio);
  const real=await certified([l,signed]);assert.ok(real.verified.includes(signed.id),'control: the real approval counts');
  const realRemoved=await certified([removed(l,sound),signed]);assert.ok(realRemoved.verified.includes(signed.id),'control: and still counts once the real record lost its sound');
  const f=forge(l,sound);RQ.validateEvent(f);M.validateStudy(data,f.payload.study,113,1,5);
  assert.equal((await T.verifyReview(signed,f)).status,'context-mismatch','build 19 said «valid»');
  const out=await certified([f,signed]);
  assert.equal(out.verified.includes(signed.id),false,'the approval does not count');
  assert.equal(out.surahs.some(c=>c.id===113),false,'no certificate for Al-Falaq');});

test('N-R19-01: the same with a signature made before build 20 (form 1), with either marker',async()=>{
  const who=await identity(),l=lesson(112,1,2,30),old=await signFormOne(teacherReview(l,29),l,who),sound=await soundOf(l.payload.audio),whole=await T.submissionDigest(l);
  assert.equal((await T.verifyReview(old,l)).status,'valid','control: valid while the sound is there');
  for(const f of [forge(l,null,1,whole),forge(l,sound)]){RQ.validateEvent(f); // version 1 first: on build 19 this is the report's case exactly
    const out=await certified([f,old]);assert.equal(out.verified.includes(old.id),false,'version '+f.pruned.version);assert.equal(out.surahs.some(c=>c.id===113),false);}});

test('N-R19-01, backup: the forged record does not pass a restore on a clean install (version 2), or arrives with its signature not counted (version 1)',async()=>{
  const who=await identity(),l=lesson(112,1,2,30),signed=await T.signReview(teacherReview(l,29),l,who),sound=await soundOf(l.payload.audio);
  const io=db=>({readEvent:i=>S.readEvent(db,i),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
  const fileOf=async events=>{const db=storage([{key:'state',value:RQ.migrate({students,activeStudentId:sid,events})}]),s=await S.read(db),b=await S.backupSource(db),chunks=[];
    for await(const c of X.produce({password,setId:'set_'+id(),createdAt:at(0),app:'1.0',state:s,sideKeys:b.sideKeys,io:io(db)}))chunks.push(c);return new Blob(chunks);};
  const clean=()=>storage([{key:'state',value:RQ.migrate({students:[{id:'auto',name:'طالب',age:8,level:'foundation'}],activeStudentId:'auto',events:[]})}]);
  const restore=async(db,blob)=>{const s=await S.read(db),b=await S.backupSource(db),{summary}=await X.read({readable:blob.stream(),password,state:s,io:io(db),mushaf:data,trust:T,stageId:'r1',
    validateStudy:p=>{if(p.study)M.validateStudy(data,p.study,RQ.surahs.find(x=>x.name===p.surah).id,p.fromAyah,p.toAyah);}});
    await S.commitStaged(db,{setId:'r1',expected:b.mark,moves:summary.moves,build:X.plan(summary,{fresh:false,activeStudentId:s.activeStudentId})});return summary;};
  const legacy=forge(l,null,1,await T.submissionDigest(l)),t=clean();await restore(t,await fileOf([legacy,signed]));
  const v=await S.read(t),events=await Promise.all(v.events.map(e=>S.readEvent(t,e.id))),out=await certified(events);
  assert.equal(out.verified.includes(signed.id),false,'build 19 counted it, and certified Al-Falaq');assert.equal(out.surahs.some(c=>c.id===113),false);
  assert.equal(out.checks[signed.id].status,'waiting-context');
  await assert.rejects(restore(clean(),await fileOf([forge(l,sound),signed])),/لا يطابق المصدر/,'version 2: the restore stops');
  const genuine=clean();await restore(genuine,await fileOf([removed(l,sound),signed]));
  const ge=await Promise.all((await S.read(genuine)).events.map(e=>S.readEvent(genuine,e.id)));assert.ok((await certified(ge)).verified.includes(signed.id),'control: a genuine record without its sound restores with its signature');});

test('N-R19-02: the confirmation says approved lessons of a surah whole in the mushaf are offered too, and no longer that approved recordings stay',()=>{
  const l=lesson(112,1,2,40),r=family(l,39,'correct',true),w=lesson(112,1,4,12,{purpose:'surah-recital'}),rw=family(w,10,'correct',true);
  const st={activeStudentId:sid,students,events:RQ.sortEvents([l,r,w,rw]),reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:[r.id,rw.id],rejectedReviewIds:[]}};
  const list=N.candidates(st,sid,data,now);assert.deepEqual(list.map(x=>[x.id,x.reason,x.approved]),[[l.id,'surah-complete',true]],'the owner\'s rule: «… إلا إذا تم اعتماد تسجيل السورة كاملة»');
  const src=fs.readFileSync(path.join(__dirname,'../dist/retention.js'),'utf8'),env={state:st,esc:String,fmt:n=>n.toLocaleString('ar-EG'),countAr:n=>n.toLocaleString('ar-EG')+' تسجيل',size:n=>n+' بايت',RQRetention:N};
  vm.runInNewContext(decl(src,'function pruneDialogMarkup(')+';this.f=pruneDialogMarkup;',env);const html=env.f(list);
  assert.match(html,/منها معتمدة: ١/);assert.match(html,/التسجيلات المعتمدة تبقى مرجعًا، إلا تسجيلات سورة دخل تسجيلها الكامل/);
  assert.doesNotMatch(html,/وتبقى التسجيلات المعتمدة الأخرى مرجعًا/,'build 19 said this while listing them');});

// N-R19-03: the app's own pruneNow, in a VM, on the in-memory store, with a window whose copy is old
async function twoWindows({registered}){
  const r=lesson(113,1,5,25),refusal=family(r,20,'again'),db=storage([{key:'state',value:RQ.migrate({students,activeStudentId:sid,events:[r,refusal]})},{key:'family-own-v1',value:{format:'rafiq-family-own',version:1,ids:[refusal.id]}}]);
  const own=new Set([refusal.id]),authority=st=>({...st,reviewAuthority:T.authority({teachers:[]},{},st.events,[sid],own)});
  const stale=authority(await S.readView(db)),list=N.candidates(stale,sid,data,Date.now());assert.deepEqual(list.map(x=>x.id),[r.id],'window one offers it');
  // window two approves it, as the app does: the record (RQStorage.change), then the family's registry
  const ok=family(r,0,'correct');ok.createdAt=new Date().toISOString();
  await S.change(db,st=>({next:{...st,events:RQ.sortEvents([...st.events,ok])}}),{view:true});
  if(registered)await new Promise(done=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put({format:'rafiq-family-own',version:1,ids:[refusal.id,ok.id]},'family-own-v1');tx.oncomplete=done;});
  const toasts=[],els={'#pruneDialog':{close(){}},'#pruneProgress':{textContent:''},'#pruneConfirm':{disabled:false,isConnected:true}};
  const env={state:stale,db,RQ,RQStorage:S,RQTrust:T,RQRetention:N,mushaf:data,requireAdult:()=>({}),checkAdultTicket:()=>{},$:k=>els[k]||null,fmt:String,countAr:String,size:String,
    toast:m=>toasts.push(m),render:()=>{},writeQueue:Promise.resolve(),loadSecurity:async()=>{},securityConfig:{revision:0},runtimeAccount:{id:fam,role:'family'},familyOwn:own,FAMILY_OWN_KEY:'family-own-v1',
    reconcileAuthority:async st=>authority(st),adultLocked:()=>false,adultView:true,releasePrivateAudio:()=>{},manualDescriptions:new Map(),
    retentionList:()=>N.candidates(env.state,sid,data,Date.now()) /* what build 19's pruneNow checked again: this window's copy */};
  const src=fs.readFileSync(path.join(__dirname,'../dist/retention.js'),'utf8');
  vm.runInNewContext(decl(src,'let pruneBusy')+(src.includes('async function refreshFamilyOwn(')?decl(src,'async function refreshFamilyOwn('):'')+decl(src,'async function pruneNow(')+';this.run=pruneNow;',env);
  await env.run(list);
  return {row:await S.readEvent(db,r.id),toasts};
}
test('N-R19-03: a confirmation in a window with an old copy does not remove the sound of a recording another window approved meanwhile',async()=>{
  const a=await twoWindows({registered:true});assert.equal(a.row.payload.audio,audio,'build 19 removed it');assert.equal(a.row.pruned,undefined);assert.match(a.toasts.join(' '),/لم يبق ما يُحذف صوته/);});
test('N-R19-03: nor while that window\'s judgement is saved but not yet in the family\'s registry',async()=>{
  const a=await twoWindows({registered:false});assert.equal(a.row.payload.audio,audio);assert.equal(a.row.pruned,undefined);});

// Build 21 (ChatGPT's review of build 20, N-R20-01): a valid form-1 signature by a teacher not linked on this device arrives from another window while the
// confirmation is being prepared. Build 20 checked the signatures on the window's old copy, so the sound went and that signature could never be proven again.
async function lateSignature({form,trusted}){
  const r=lesson(113,1,5,30),refusal=family(r,20,'again'),db=storage([{key:'state',value:RQ.migrate({students,activeStudentId:sid,events:[r,refusal]})},{key:'family-own-v1',value:{format:'rafiq-family-own',version:1,ids:[refusal.id]}}]);
  const who=await identity(),own=new Set([refusal.id]),cfg={revision:0,teachers:trusted?[{studentId:sid,card:who.card}]:[],strictStudents:[sid]};
  const signed=form===1?await signFormOne(teacherReview(r,19,false),r,who):await T.signReview(teacherReview(r,19,false),r,who);
  const reconcile=async st=>{const full=await Promise.all(st.events.map(e=>S.resolveEvent(db,e)));return {...st,reviewAuthority:T.authority(cfg,await T.inspect(full),st.events,[sid],own)};};
  const stale=await reconcile(await S.readView(db)),list=N.candidates(stale,sid,data,Date.now());assert.deepEqual(list.map(x=>x.id),[r.id]);
  const toasts=[],els={'#pruneDialog':{close(){}},'#pruneProgress':{textContent:''},'#pruneConfirm':{disabled:false,isConnected:true}};
  const env={state:stale,db,RQ,RQStorage:S,RQTrust:T,RQRetention:N,mushaf:data,requireAdult:()=>({}),checkAdultTicket:()=>{},$:k=>els[k]||null,fmt:String,countAr:String,size:String,
    toast:m=>toasts.push(m),render:()=>{},writeQueue:Promise.resolve(),securityConfig:cfg,runtimeAccount:{id:fam,role:'family'},familyOwn:own,FAMILY_OWN_KEY:'family-own-v1',
    reconcileAuthority:reconcile,adultLocked:()=>false,adultView:true,releasePrivateAudio:()=>{},manualDescriptions:new Map(),
    /* the other window's write lands after the preparation and before the record is read again */
    loadSecurity:async()=>{await S.change(db,st=>({next:{...st,events:RQ.sortEvents([...st.events,signed])}}),{view:true});}};
  const src=fs.readFileSync(path.join(__dirname,'../dist/retention.js'),'utf8');
  vm.runInNewContext(decl(src,'let pruneBusy')+decl(src,'async function refreshFamilyOwn(')+decl(src,'async function pruneNow(')+';this.run=pruneNow;',env);
  await env.run(list);
  const row=await S.readEvent(db,r.id);return {row,check:(await T.verifyReview(signed,row)).status,toasts};
}
test('N-R20-01: a form-1 signature by a teacher not linked here, arriving during the preparation, keeps the sound it needs',async()=>{
  const a=await lateSignature({form:1,trusted:false});assert.equal(a.row.pruned,undefined,'build 20 removed it');assert.equal(a.check,'valid');
  assert.match(a.toasts.join(' '),/توقيع معلم لا يثبت بدونه/);});
test('N-R20-01, controls: the same from a linked teacher keeps the sound; a form-2 signature lets it go and stays valid',async()=>{
  const b=await lateSignature({form:1,trusted:true});assert.equal(b.row.pruned,undefined);assert.equal(b.check,'valid');
  const c=await lateSignature({form:2,trusted:false});assert.equal(c.row.pruned?.version,2);assert.equal(c.check,'valid');});

// Build 22 (ChatGPT's review of build 21, N-R21-01): another window links the teacher whose approval is on the recording, and this window reloads the
// trust settings (the trust channel runs the app's own loadSecurity), at any await of the removal: while the record
// is read, while the authority is computed, or while the signatures are checked. Build 21 then removed the sound with the old eligibility and the new
// revision. The revision is now fixed before the authority is computed, and any change stops the whole removal.
async function relinked(point){
  const r=lesson(113,1,5,30),refusal=family(r,20,'again'),who=await identity(),approval=await T.signReview(teacherReview(r,19,true),r,who);
  const db=storage([{key:'state',value:RQ.migrate({students,activeStudentId:sid,events:[r,refusal,approval]})},{key:'family-own-v1',value:{format:'rafiq-family-own',version:1,ids:[refusal.id]}}]);
  const own=new Set([refusal.id]),linked={revision:1,identity:null,teachers:[{studentId:sid,card:who.card}],strictStudents:[sid]},toasts=[];let env,done=false;
  async function link(){if(done)return;done=true;await new Promise((ok,no)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put(linked,'security-v1');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});await env.loadSecurity();}
  let calls=0;/* the first armed call is loadSecurity's own (before the revision is fixed); the second computes the authority of the stored record */
  const reconcile=async st=>{if(point==='authority'&&env?.armed&&++calls===2)await link();const full=await Promise.all(st.events.map(e=>S.resolveEvent(db,e)));
    return {...st,reviewAuthority:T.authority(env?.securityConfig||{revision:0,teachers:[]},await T.inspect(full),st.events,[sid],own)};};
  const store={...S,readView:async(...a)=>{if(point==='read')await link();return S.readView(...a);}},
    trust={...T,verifyReview:async(...a)=>{if(point==='signatures')await link();return T.verifyReview(...a);}};
  env={db,RQ,RQStorage:store,RQTrust:trust,RQRetention:N,mushaf:data,requireAdult:()=>({}),checkAdultTicket:()=>{},$:()=>null,fmt:String,countAr:String,size:String,
    toast:m=>toasts.push(m),render:()=>{},writeQueue:Promise.resolve(),securityConfig:{revision:0,identity:null,teachers:[],strictStudents:[sid]},runtimeAccount:{id:fam,role:'family'},
    familyOwn:own,FAMILY_OWN_KEY:'family-own-v1',reconcileAuthority:reconcile,adultLocked:()=>false,adultView:true,releasePrivateAudio:()=>{},manualDescriptions:new Map(),armed:false};
  env.state=await reconcile(await S.readView(db));
  const list=N.candidates(env.state,sid,data,Date.now());assert.deepEqual(list.map(x=>x.id),[r.id],'the family\'s refusal rules while the teacher is not linked');
  const retention=fs.readFileSync(path.join(__dirname,'../dist/retention.js'),'utf8'),trustSrc=fs.readFileSync(path.join(__dirname,'../dist/trust.js'),'utf8');
  vm.runInNewContext(decl(trustSrc,'async function loadSecurity(')+decl(retention,'let pruneBusy')+decl(retention,'async function refreshFamilyOwn(')+decl(retention,'async function pruneNow(')+
    ';this.go=pruneNow;this.loadSecurity=loadSecurity;',env);
  env.armed=true;await env.go(list);
  assert.equal(done,true,'the other window\'s change happened at '+point);assert.equal(env.securityConfig.revision,1,'this window reloaded the settings');
  return {row:await S.readEvent(db,r.id),toasts};
}
for(const point of ['read','authority','signatures'])
  test(`N-R21-01: the trust settings change while the removal ${({read:'reads the record',authority:'computes the authority',signatures:'checks the signatures'})[point]}: nothing is removed`,async()=>{
    const a=await relinked(point);assert.equal(a.row.pruned,undefined,'build 21 removed it');assert.equal(a.row.payload.audio,audio);
    assert.match(a.toasts.join(' '),/تغيّرت إعدادات التوثيق منذ التجهيز/);});
