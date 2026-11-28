// Build 19 (owner, 13 Nov 2026): the sound of old recordings is removed on an adult's confirmation. Refused recordings a week after the refusing judgement;
// the other recordings of a surah a week after its whole recording entered the child's voice mushaf. The record, its judgements, its dates and the digest a
// teacher signed stay. Here: the record format, the signed digest, which recordings are offered and when, the storage step, and the backup round trip.
const {test}=require('node:test'),assert=require('node:assert/strict');
const RQ=require('../dist/core.js'),T=require('../dist/trust-core.js'),S=require('../dist/storage.js'),X=require('../dist/backup-stream-core.js'),
  N=require('../dist/retention-core.js'),M=require('../dist/mushaf-core.js'),mushaf=require('../dist/data/mushaf.json'),{storage}=require('./storage-memory.cjs');
const sid='kid_retention',fam='f'.repeat(32),audio='data:audio/webm;base64,'+'QUJD'.repeat(400),day=864e5,now=Date.parse('2026-11-13T10:00:00Z');
const at=d=>new Date(now-d*day).toISOString(),password='a-long-backup-password-19';
let n=0;const id=()=>'r19_'+(++n).toString(36).padStart(6,'0');
const S112=RQ.surahs.find(s=>s.id===112),S113=RQ.surahs.find(s=>s.id===113);
const sub=(surah,from,to,days,x={})=>({id:id(),type:'submission',studentId:sid,createdAt:at(days),payload:{surah:surah.name,fromAyah:from,toAyah:to,range:'x',kind:'memorization',note:'',audio,
  study:M.plan(mushaf,surah.id,from,to,from===1&&to===surah.count&&x.purpose==='surah-recital'?'surah':'pages2'),...x}});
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
// build 20: the marker keeps the sound's own digest (version 2); version 1 (build 19) kept the whole recording's digest and is still read
const pruned=(e,sound,reason='refused')=>({...e,payload:{...e.payload,audio:RQ.PRUNED_AUDIO},pruned:{version:2,at:'2026-11-13T10:00:00.000Z',audio:sound,chars:e.payload.audio.length,reason}});
const prunedV1=(e,digest,reason='refused')=>({...e,payload:{...e.payload,audio:RQ.PRUNED_AUDIO},pruned:{version:1,at:'2026-11-13T10:00:00.000Z',digest,chars:e.payload.audio.length,reason}});
const expect=async db=>{const v=await S.readView(db);return {ids:v.events.map(e=>e.id),security:0};};
// a signature made the way builds before 20 made it: over the digest of the whole recording with its sound (form 1)
async function signFormOne(review,submission,identity){const digest=await T.submissionDigest(submission),message={domain:'rafiq-review-signature-v1',event:review,submissionDigest:digest};
  const raw=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},identity.key,new TextEncoder().encode(T.canonical(message))));let b='';for(const x of raw)b+=String.fromCharCode(x);
  return {...review,proof:{version:1,algorithm:'ECDSA-P256-SHA256',publicKey:identity.card.publicKey,fingerprint:identity.card.fingerprint,submissionDigest:digest,signature:btoa(b)}};}

test('the record of a removed sound: the marker and the stand-in travel together, on a recording only, and never in a file for a teacher',async()=>{
  const s=sub(S112,1,4,20),d=await T.audioDigest(s.payload.audio),p=pruned(s,d);
  RQ.validateEvent(p);RQ.validateEvent(prunedV1(s,await T.submissionDigest(s)));
  assert.throws(()=>RQ.validateEvent({...p,pruned:{...p.pruned,audio:'sha256:x'}}),/محذوف الصوت/);
  assert.throws(()=>RQ.validateEvent({...p,pruned:{...p.pruned,digest:'0'.repeat(64)}}),/محذوف الصوت/,'version 2 does not carry the old digest');
  assert.throws(()=>RQ.validateEvent({...p,pruned:{...p.pruned,version:1}}),/محذوف الصوت/,'version 1 carries the old digest, not the sound\'s');
  assert.throws(()=>RQ.validateEvent({...p,pruned:{...p.pruned,version:3}}),/محذوف الصوت/);
  assert.throws(()=>RQ.validateEvent({...s,payload:{...s.payload,audio:RQ.PRUNED_AUDIO}}),/محذوف الصوت/,'the stand-in alone');
  assert.throws(()=>RQ.validateEvent({...p,payload:{...p.payload,audio}}),/محذوف الصوت/,'the marker beside a real sound');
  assert.throws(()=>RQ.validateEvent({...p,pruned:{...p.pruned,reason:'old'}}),/محذوف الصوت/);
  assert.throws(()=>RQ.validateEvent({...p,pruned:{...p.pruned,extra:1}}),/محذوف الصوت/);
  const r=family(s,19,'again');assert.throws(()=>RQ.validateEvent({...r,pruned:p.pruned}),/محذوف الصوت/,'only a recording');
  assert.throws(()=>RQ.validatePack({format:RQ.APP,version:2,packageId:'p1',createdAt:at(0),kind:'submission',students:stateOf([]).students,events:[p]}),/حُذف صوته/);
  const pack=RQ.buildPack({...stateOf([p,s]),activeStudentId:sid},'submission',null,'p2',at(0));assert.deepEqual(pack.events.map(e=>e.id),[s.id],'a file for a teacher leaves it out');});

test('build 20: a teacher\'s signature covers every field of the recording and stays valid once its sound is removed; changed content does not pass',async()=>{
  const pass='synthetic-teacher-19',identity=await T.unlockIdentity(await T.createIdentity('معلم',pass),pass);
  const s=sub(S112,1,4,20),review={id:id(),type:'review',studentId:sid,createdAt:at(19),payload:{submissionId:s.id,kind:'memorization',result:'practice',note:'أعده',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:1,fluency:1,recall:1}}};
  const signed=await T.signReview(review,s,identity),sound=await T.audioDigest(s.payload.audio),p=pruned(s,sound);
  const v=await T.verifyReview(signed,s);assert.equal(v.status,'valid');assert.equal(v.form,2,'build 20 signs form 2');
  assert.equal((await T.verifyReview(signed,p)).status,'valid','checked against the sound\'s digest kept with the record');
  assert.equal((await T.verifyReview(signed,pruned(s,'sha256:'+'0'.repeat(64)))).status,'context-mismatch','another sound');
  assert.equal((await T.verifyReview(signed,{...p,payload:{...p.payload,toAyah:3}})).status,'context-mismatch','review of build 19 N-R19-01: the rest of the record is covered too');
  assert.equal((await T.verifyReview(signed,{...p,createdAt:at(25)})).status,'context-mismatch','and its date');
  await assert.rejects(T.signReview({...review,id:id()},p,identity),/حُذف صوت/,'nothing new is signed on it');
  // a signature made before build 20 (form 1): valid while the sound is there; once it is gone nothing can prove it, so it does not count
  const old=await signFormOne({...review,id:id()},s,identity),vo=await T.verifyReview(old,s);
  assert.equal(vo.status,'valid');assert.equal(vo.form,1);
  assert.equal((await T.verifyReview(old,p)).status,'context-mismatch');
  assert.equal((await T.verifyReview(old,prunedV1(s,await T.submissionDigest(s)))).status,'waiting-context','a record removed in build 19: the signature waits, it is not counted');
  assert.equal((await T.verifyReview(signed,prunedV1(s,await T.submissionDigest(s)))).status,'waiting-context');
  const auth=T.authority({teachers:[{studentId:sid,card:identity.card}]},{[signed.id]:v,[old.id]:vo},[s,signed,old],[sid]);
  assert.deepEqual(auth.verifiedReviewIds.sort(),[signed.id,old.id].sort());assert.deepEqual(auth.legacyReviewIds,[old.id],'form-1 signatures are named');
  const st={...stateOf([s,old]),reviewAuthority:{...auth,verifiedReviewIds:[old.id],legacyReviewIds:[old.id]}};
  assert.deepEqual(N.candidates(st,sid,mushaf,now),[],'a recording a form-1 signature vouches for keeps its sound (here: a teacher\'s refusal three weeks old)');
  assert.equal(N.candidates({...st,reviewAuthority:{...st.reviewAuthority,legacyReviewIds:[]}},sid,mushaf,now).length,1,'without that, it would be offered');});

test('refused: the owner\'s three cases, by the family or a teacher; «لم أنتبه لها» and an approval are not',()=>{
  const p=(j,r)=>family(sub(S112,1,4,1),0,j,r).payload;
  assert.equal(N.refused(p('again')),true,'«نعيدها غدًا»: recite it again');
  assert.equal(N.refused(p('little-help')),true,'«بمساعدة قليلة»: not memorized yet');
  assert.equal(N.refused(p('by-heart','mistakes')),true,'«فيها أخطاء»');
  assert.equal(N.refused(p('by-heart','unchecked')),false);assert.equal(N.refused(p('by-heart','correct')),false);
  assert.equal(N.refused({result:'practice',criteria:{accuracy:2,fluency:2,recall:3}}),true,'a teacher\'s judgement that is not an approval');
  assert.equal(N.refused({result:'approved',criteria:{accuracy:3,fluency:3,recall:3}}),false);
  assert.equal(N.refused({...p('again'),familyRelay:'teacher'}),true,'entered by the family for the teacher: read the same');});

test('which recordings are offered, and from when',()=>{
  const old=sub(S113,1,3,30),oldR=family(old,20,'again');                    // refused 20 days ago: offered
  const fresh=sub(S113,1,3,5),freshR=family(fresh,5,'by-heart','mistakes');     // refused 5 days ago: not yet
  const ok=sub(S113,4,5,30),okR=family(ok,29,'by-heart','correct');              // approved, its surah not in the mushaf: kept
  const none=sub(S113,1,5,40);                                                     // never judged: never offered
  const unchecked=sub(S113,1,3,40),uR=family(unchecked,39,'by-heart','unchecked'); // memorized, recitation not judged: kept
  const st=stateOf([old,oldR,fresh,freshR,ok,okR,none,unchecked,uR]),list=N.candidates(st,sid,mushaf,now);
  assert.deepEqual(list.map(x=>[x.id,x.reason]),[[old.id,'refused']]);
  assert.equal(list[0].from,new Date(Date.parse(oldR.createdAt)+7*day).toISOString());assert.equal(list[0].chars,audio.length);
  assert.deepEqual(N.candidates(st,sid,mushaf,Date.parse(freshR.createdAt)+7*day+1000).map(x=>x.id).sort(),[old.id,fresh.id].sort(),'a week after its refusal');
  assert.equal(N.bytesOf(list),Math.round(audio.length*0.75));});

test('a surah whose whole recording entered the voice mushaf: its other recordings a week after that approval, or after their own later judgement',()=>{
  const l1=sub(S112,1,2,40),r1=family(l1,39,'by-heart','correct'),l2=sub(S112,3,4,38),r2=family(l2,37,'by-heart','correct');
  const whole=sub(S112,1,4,30,{purpose:'surah-recital'}),rw=family(whole,10,'by-heart','correct',true);   // entered the mushaf 10 days ago
  const later=sub(S112,1,4,6,{reviewOf:{submissionId:l1.id,reviewId:r1.id}}),rl=family(later,5,'by-heart','correct'); // a review recorded after, judged 5 days ago
  const waiting=sub(S112,1,2,2);                                                                               // not judged
  const st=stateOf([l1,r1,l2,r2,whole,rw,later,rl,waiting]),list=N.candidates(st,sid,mushaf,now);
  assert.deepEqual(list.map(x=>[x.id,x.reason]).sort(),[[l1.id,'surah-complete'],[l2.id,'surah-complete']].sort(),'the lessons; not the whole recording, not the review judged 5 days ago, not the unjudged one');
  assert.ok(list.every(x=>x.approved===true),'build 20 (N-R19-02): approved lessons, by the owner\'s rule, and marked as such for the confirmation');
  assert.equal(list[0].from,new Date(Date.parse(rw.createdAt)+7*day).toISOString(),'a week after the whole surah was approved');
  const twoDaysLater=N.candidates(st,sid,mushaf,Date.parse(rl.createdAt)+7*day+1000);
  assert.deepEqual(twoDaysLater.map(x=>x.id).sort(),[l1.id,l2.id,later.id].sort(),'the later review a week after its own judgement; the whole recording never');
  assert.deepEqual(N.candidates(st,sid,null,now),[],'without the mushaf only refused recordings are offered (here none)');
  const st2=stateOf([pruned(l1,'sha256:'+'a'.repeat(64),'surah-complete'),r1,l2,r2,whole,rw,later,rl,waiting]);
  assert.deepEqual(N.candidates(st2,sid,mushaf,now).map(x=>x.id),[l2.id],'one already without its sound is not offered again');});

test('storage: the sound is replaced in one step, the record, its view and nothing else change; its word timing goes; a changed row cancels everything',async()=>{
  const a=sub(S113,1,3,30),ra=family(a,20,'again'),b=sub(S113,4,5,30),rb=family(b,20,'again');
  const timing={key:'manual-timing:'+sid+':submission:'+a.id,value:{format:'x'}},other={key:'manual-timing:'+sid+':submission:'+b.id,value:{format:'y'}};
  const db=storage([{key:'state',value:RQ.migrate({students:stateOf([]).students,activeStudentId:sid,events:[a,ra,b,rb]})},timing,other]);
  const da=await T.audioDigest(a.payload.audio),ex=await expect(db);
  await assert.rejects(S.prune(db,[{id:a.id,audio:da,chars:a.payload.audio.length+1,reason:'refused'}],{expected:ex}),/تغيّر أحد التسجيلات/,'not the row that was hashed');
  await assert.rejects(S.prune(db,[{id:a.id,audio:da,chars:a.payload.audio.length,reason:'refused'}]),/./,'build 20: never without the record it was judged on');
  await assert.rejects(S.prune(db,[{id:a.id,audio:da,chars:a.payload.audio.length,reason:'refused'}],{expected:{...ex,ids:ex.ids.slice(1)}}),/تغيّر السجل منذ التجهيز/,'build 20 (N-R19-03): a record changed since the check');
  await assert.rejects(S.prune(db,[{id:a.id,audio:da,chars:a.payload.audio.length,reason:'refused'}],{expected:{...ex,security:3}}),/تغيّرت إعدادات التوثيق/,'and the trust settings');
  assert.equal((await S.readEvent(db,a.id)).payload.audio,audio,'nothing changed');
  const done=await S.prune(db,[{id:a.id,audio:da,chars:a.payload.audio.length,reason:'refused'}],{expected:ex});
  assert.deepEqual(done,[a.id]);
  const row=await S.readEvent(db,a.id);RQ.validateEvent(row);
  assert.equal(row.payload.audio,RQ.PRUNED_AUDIO);assert.equal(row.pruned.version,2);assert.equal(row.pruned.audio,da);assert.equal(row.pruned.chars,audio.length);
  assert.ok(RQ.equal({...row,payload:{...row.payload,audio}, pruned:undefined},{...a,pruned:undefined}),'all else as it was');
  assert.equal(db.saved.has(timing.key),false,'its word timing went');assert.equal(db.saved.has(other.key),true,'not another\'s');
  const view=await S.readView(db),va=view.events.find(e=>e.id===a.id);assert.ok(va.pruned&&va.payload.audio.chars===RQ.PRUNED_AUDIO.length);
  assert.deepEqual(view.events.map(e=>e.id).sort(),[a.id,ra.id,b.id,rb.id].sort(),'no record removed');
  assert.deepEqual(await S.prune(db,[{id:a.id,audio:da,chars:audio.length,reason:'refused'}],{expected:ex}),[],'again: already done, nothing changes');
  await assert.rejects(S.prune(db,[{id:'missing_1',audio:da,chars:1,reason:'refused'}],{expected:ex}),/لم يعد/);});

test('backup: a record without its sound travels, restores, and meets its earlier self as the same recording',async()=>{
  const a=sub(S113,1,3,30),ra=family(a,20,'again'),da=await T.audioDigest(a.payload.audio);
  const src=storage([{key:'state',value:RQ.migrate({students:stateOf([]).students,activeStudentId:sid,events:[a,ra]})}]);
  const io=db=>({readEvent:i=>S.readEvent(db,i),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
  async function bytes(db){const s=await S.read(db),b=await S.backupSource(db),chunks=[];for await(const c of X.produce({password,setId:'set_'+Math.random().toString(36).slice(2),createdAt:at(0),app:'1.0',state:s,sideKeys:b.sideKeys,io:io(db)}))chunks.push(c);return new Blob(chunks);}
  async function restore(db,blob){const s=await S.read(db),b=await S.backupSource(db);const {summary}=await X.read({readable:blob.stream(),password,state:s,io:io(db),mushaf,trust:T,stageId:'r1'});
    await S.commitStaged(db,{setId:'r1',expected:b.mark,moves:summary.moves,build:X.plan(summary,{fresh:false,activeStudentId:s.activeStudentId})});return summary;}
  const before=await bytes(src);
  await S.prune(src,[{id:a.id,audio:da,chars:audio.length,reason:'refused'}],{expected:await expect(src)});
  const after=await bytes(src);
  const clean=()=>storage([{key:'state',value:RQ.migrate({students:[{id:'auto',name:'طالب',age:8,level:'foundation'}],activeStudentId:'auto',events:[]})}]);
  const t1=clean(),s1=await restore(t1,after);assert.equal(s1.counts.fresh,2);assert.equal(s1.counts.pruned,1,'the preview says one arrives without sound');
  assert.equal((await S.readEvent(t1,a.id)).pruned.audio,da);
  const s2=await restore(t1,before);assert.equal(s2.counts.duplicate,2,'an older backup with the sound: the same recording');assert.ok((await S.readEvent(t1,a.id)).pruned,'the removal is not undone');
  const t2=clean();await restore(t2,before);const s3=await restore(t2,after);assert.equal(s3.counts.duplicate,2,'a newer backup without the sound: the same recording');
  assert.equal((await S.readEvent(t2,a.id)).payload.audio,audio,'the sound on that device stays');
  // a record without sound whose other fields differ from the recording on this device is not the same recording: the restore stops
  const forged=pruned({...a,payload:{...a.payload,toAyah:4,range:'y'}},da),fsrc=storage([{key:'state',value:RQ.migrate({students:stateOf([]).students,activeStudentId:sid,events:[forged,ra]})}]);
  const t3=clean();await restore(t3,before);await assert.rejects(restore(t3,await bytes(fsrc)),/تعارض في سجل محفوظ/);
  assert.equal((await S.readEvent(t3,a.id)).payload.audio,audio,'nothing changed');});
