/* Independent broad review, main 439a043 (build22 production). Synthetic data only. No production writes.
 * TZ=UTC node --test tests/independent/comprehensive-439a043.cjs
 * TZ=Africa/Cairo node --test tests/independent/comprehensive-439a043.cjs */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const RQ=require('../../dist/core.js'),T=require('../../dist/trust-core.js'),M=require('../../dist/mushaf-core.js'),N=require('../../dist/retention-core.js'),J=require('../../dist/journey-core.js'),L=require('../../dist/learning-core.js'),R=require('../../dist/revision-core.js'),V=require('../../dist/voice-mushaf-core.js'),Q=require('../../dist/talqin-core.js'),data=require('../../dist/data/mushaf.json'),{decl}=require('../source.cjs');
const sid='audit_child',fam='f'.repeat(32),audio='data:audio/webm;base64,'+'QUJD'.repeat(50),today='2026-11-14',stamp=day=>day+'T10:00:00Z';let n=0;const id=()=>`audit_${++n}`;
const name=i=>RQ.surahs.find(s=>s.id===i).name;
function sub(s,from,to,day,x={}){const e={id:id(),type:'submission',studentId:sid,createdAt:stamp(day),payload:{surah:name(s),fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio,study:M.plan(data,s,from,to,x.purpose==='surah-recital'?'surah':'pages2'),...x}};RQ.validateEvent(e);M.validateStudy(data,e.payload.study,s,from,to);return e;}
function rv(s,day,recall=3,accuracy=3){const e={id:id(),type:'review',studentId:sid,createdAt:stamp(day),payload:{submissionId:s.id,kind:'memorization',result:recall===3&&accuracy===3?'approved':'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy,fluency:accuracy,recall},recallEvidence:recall?'observed-first':'not-assessed'}};RQ.validateEvent(e);return e;}
const base=events=>({activeStudentId:sid,students:[{id:sid,name:'اختبار',age:6,level:'foundation'}],events});
let who;async function identity(){return who||=await T.unlockIdentity(await T.createIdentity('Independent synthetic teacher','synthetic-password-audit'),'synthetic-password-audit');}
async function teacherState(events){const w=await identity(),checks=await T.inspect(events);return {...base(events),reviewAuthority:T.authority({teachers:[{studentId:sid,card:w.card}]},checks,events,[sid])};}

test('F01: correct teacher-approved partial recitation with memorization unassessed must stay until a whole surah is approved',async()=>{
 const a=sub(112,1,2,'2026-10-01');let raw;
 const source=fs.readFileSync('dist/remote-teacher.js','utf8'),env={state:base([a]),runtimeAccount:{role:'teacher'},requireAdult:()=>{},rtEnsureSigner:async()=>{},mushaf:data,RQVoiceMushaf:V,surahs:RQ.surahs,rtComment:null,render:()=>{},toast:()=>{},add:async(type,payload,studentId)=>{raw={id:id(),type,studentId,createdAt:stamp('2026-10-02'),payload};}};
 vm.runInNewContext(decl(source,'const TEACHER_SCORE')+decl(source,'async function addTeacherJudgement(')+';this.go=addTeacherJudgement;',env);await env.go(a.id,'correct','');RQ.validateEvent(raw);assert.equal(raw.payload.criteria.recall,0);assert.equal(raw.payload.voiceMushaf,'approved-recording');
 const r=await T.signReview(raw,a,await identity()),st=await teacherState([a,r]);
 assert.equal((await T.verifyReview(r,a)).status,'valid');const c=V.collection(st,sid,data),s=c.surahs.find(s=>s.id===112);assert.equal(s.clips.length,0);assert.equal(s.portions.length,1,'correct recitation is an approved stored reference');
 assert.equal(N.candidates(st,sid,data,Date.parse(stamp(today))).some(x=>x.id===a.id),false,'unassessed memorization is not a refusal of a correct recitation');
});
function retention(events){const st={...base(events),reviewAuthority:{strictStudents:[sid],verifiedReviewIds:events.filter(e=>e.type==='review').map(e=>e.id),familyReviewIds:[],rejectedReviewIds:[]}},env={state:st,mushaf:data,surahs:RQ.surahs,RQ,RQJourney:J};vm.runInNewContext(decl(fs.readFileSync('dist/journey.js','utf8'),'function retentionOf(')+';this.go=retentionOf;',env);return JSON.parse(JSON.stringify(env.go()));}
test('F02: fallback date for retention must match the app local-day policy at the month threshold',{skip:process.env.TZ!=='Africa/Cairo'},()=>{
 const a=sub(112,1,2,'2026-09-01');a.createdAt='2026-08-31T21:30:00Z'; // 1 Sep 00:30 Cairo, no historical studyDay (allowed legacy row)
 const b=sub(112,1,2,'2026-09-30',{retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}}),r=rv(b,'2026-09-30');
 assert.equal(R.eventDay(a),'2026-09-01');assert.equal(R.eventDay(b),'2026-09-30');assert.equal((Date.parse(R.eventDay(b))-Date.parse(R.eventDay(a)))/864e5,29);
 assert.equal(retention([a,b,r]).month.total,0,'29 local days must not become a month because the first record uses its UTC date');
});
test('F03: unplayable pruned recording must not remain in the adult queue of recordings waiting to be heard',async()=>{
 const a=sub(112,1,2,'2026-10-01'),r=await T.signReview(rv(a,'2026-10-02',1,1),a,await identity()),p={...a,payload:{...a.payload,audio:RQ.PRUNED_AUDIO},pruned:{version:2,at:stamp('2026-10-20'),audio:await T.audioDigest(a.payload.audio),chars:audio.length,reason:'refused'}};RQ.validateEvent(p);
 const events=[p,r],st={...base(events),reviewAuthority:T.authority({teachers:[]},await T.inspect(events),events,[sid])};assert.equal(RQ.latestReview(st,a.id),undefined,'the former teacher is now unpaired');
 const env={state:st,RQ};vm.runInNewContext(decl(fs.readFileSync('dist/app.js','utf8'),'function waitingSubs(')+';this.go=waitingSubs;',env);
 assert.equal(env.go(sid).some(e=>e.id===a.id),false,'cannot be listened to or judged again, so must be shown as archived/unavailable rather than waiting');
});
test('F04: slower talqin must allow at least the model duration for an uninterrupted 60-second ayah',()=>{
 const turn=Q.sequence(73,20,20,{pauseFactor:2}).find(e=>!e.play&&e.phase==='repeat');assert.ok(turn);
 assert.ok(Q.pauseFor(turn,60,{...Q.DEFAULTS,maxPause:20})>=60,'the slow mode gives 20 seconds then automatically starts the next playback over the child');
});
test('C01: an actual teacher refusal remains eligible after a week',async()=>{
 const a=sub(112,1,2,'2026-10-01'),r=await T.signReview(rv(a,'2026-10-02',1,1),a,await identity()),st=await teacherState([a,r]);assert.equal(N.candidates(st,sid,data,Date.parse(stamp(today))).some(x=>x.id===a.id),true);
});
test('C02: explicit local studyDay prevents the retention month promotion',()=>{
 const a=sub(112,1,2,'2026-09-01',{studyDay:'2026-09-01'});a.createdAt='2026-08-31T21:30:00Z';const b=sub(112,1,2,'2026-09-30',{studyDay:'2026-09-30',retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}}),r=rv(b,'2026-09-30');assert.equal(retention([a,b,r]).month.total,0);
});
test('C03: short-ayah slow talqin still doubles the available time',()=>{const turn=Q.sequence(112,1,1,{pauseFactor:2}).find(e=>!e.play);assert.equal(Q.pauseFor(turn,4,{...Q.DEFAULTS,maxPause:20}),8);});

function luminance(hex){const c=hex.replace('#','').match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);return c[0]*0.2126+c[1]*0.7152+c[2]*0.0722;}
const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+0.05)/(Math.min(luminance(a),luminance(b))+0.05);
test('F05: normal-size explanatory text in white cards meets WCAG AA contrast 4.5:1',()=>{
 const css=fs.readFileSync('dist/style.css','utf8'),fg=/--muted:(#[0-9a-f]{6})/.exec(css)[1];assert.match(css,/\.muted\{color:var\(--muted\);font-size:12px\}/);assert.match(css,/\.card\{background:white/);
 assert.ok(contrast(fg,'#ffffff')>=4.5,`muted 12px text on white is ${contrast(fg,'#ffffff')}:1`);
});
test('C04: main dark text clears the contrast threshold',()=>{const css=fs.readFileSync('dist/style.css','utf8'),fg=/--ink:(#[0-9a-f]{6})/.exec(css)[1];assert.ok(contrast(fg,'#ffffff')>=4.5);});
