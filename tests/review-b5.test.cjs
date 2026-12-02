// Second adversarial review (build 5, 10 Nov 2026), fixed in build 6. Each test fails on 9082f6b.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {between,decl}=require('./source.cjs');
const RQ=require('../dist/core.js'),M=require('../dist/mushaf-core.js'),L=require('../dist/learning-core.js'),J=require('../dist/journey-core.js'),Rv=require('../dist/revision-core.js'),data=require('../dist/data/mushaf.json');
const S=RQ.surahs,APP=fs.readFileSync(__dirname+'/../dist/app.js','utf8');
const sid='c'.repeat(32),fam='f'.repeat(32);let n=0;const id=()=>(++n).toString(16).padStart(32,'0'),su=x=>S.find(s=>s.name===x);
const stateOf=events=>RQ.migrate({students:[{id:sid,name:'x',age:8,level:'foundation'}],activeStudentId:sid,events});
function whole(sname,extra={}){const s=su(sname);return {id:id(),type:'submission',studentId:sid,createdAt:'2026-11-01T10:00:00Z',payload:{surah:sname,kind:'memorization',fromAyah:1,toAyah:s.count,range:'x',note:'',study:M.plan(data,s.id,1,s.count,'surah'),studyDay:'2026-11-01',audio:'data:audio/mp4;base64,AAAA',...extra}};}
/* build 11 (owner, 10 Nov 2026): the family's judgement establishes memorization only of a direct recital (witnessed); of a recording made alone it is provisional — tests/build11.test.cjs */
const recital=sname=>whole(sname,{purpose:'surah-recital',witnessed:true,retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:'unaided'}});
const look=st=>rid=>RQ.latestReview(st,rid);
const authority=st=>({...st,reviewAuthority:{familyReviewIds:st.events.filter(e=>e.type==='review').map(e=>e.id),verifiedReviewIds:[],rejectedReviewIds:[],strictStudents:[]}});

// the app's own addFamilyJudgement, run alone in a VM against a real state
function family(st){
  const body=between(APP,'const FAMILY_JUDGEMENTS','function familyJudgeLabel(');
  const env={state:st,RQ,RQLearning:L,assertClock:()=>{},runtimeAccount:{role:'family',id:fam},requireAdult:()=>({}),uid:id,validateStudyPayload:()=>{},addFamilyOwn:async()=>{},
    update:async f=>{env.state=f(env.state);},reconcileAuthority:async s=>authority(s),render:()=>{},toast:m=>{env.toasts.push(m);},toasts:[]};
  vm.runInNewContext(body+';this.add=addFamilyJudgement;this.recOf=familyRecitationOf;',env);return env;}

test('ح1: «سمّعها من حفظه» witnesses memorization only — no tajweed marks, the gate opens, no certificate',async()=>{
  const r=recital('الناس'),env=family(stateOf([r]));await env.add(r.id,'by-heart');
  const e=env.state.events.at(-1);RQ.validateEvent(e);
  assert.equal(e.payload.result,'practice');assert.equal(JSON.stringify(e.payload.criteria),JSON.stringify({accuracy:0,fluency:0,recall:3}),'accuracy and fluency are «not assessed», not «mastered»');
  assert.equal(e.payload.familyRecitation,'unchecked');assert.equal(M.memorizes(r,{payload:e.payload,studentId:sid}),true);assert.equal(M.certifies(r,{payload:e.payload,studentId:sid}),false);
  const done=M.completedSurahs(data,S,env.state.events,sid,look(authority(env.state)));assert.deepEqual(done.map(d=>[d.surah.id,d.status]),[[114,'memorized']]);
  assert.match(env.toasts.at(-1),/وكيف كانت تلاوته/);});
test('ح1: the second answer decides the certificate — only «صحيحة بلا أخطاء» certifies; «فيها أخطاء» records the mistakes',async()=>{
  const r=recital('الناس'),env=family(stateOf([r]));await env.add(r.id,'by-heart');
  await env.add(r.id,'by-heart','mistakes');let e=env.state.events.at(-1);RQ.validateEvent(e);assert.equal(e.payload.result,'practice');assert.equal(e.payload.criteria.accuracy,2);assert.equal(e.payload.criteria.recall,3);
  assert.equal(M.completedSurahs(data,S,env.state.events,sid,look(authority(env.state)))[0].status,'memorized');
  await env.add(r.id,'by-heart','correct');e=env.state.events.at(-1);RQ.validateEvent(e);assert.equal(e.payload.result,'approved');assert.equal(JSON.stringify(e.payload.criteria),JSON.stringify({accuracy:3,fluency:3,recall:3}));
  assert.equal(M.completedSurahs(data,S,env.state.events,sid,look(authority(env.state)))[0].status,'certified');
  const count=env.state.events.length;await env.add(r.id,'by-heart','correct');assert.equal(env.state.events.length,count,'the same answer twice saves nothing');
  await env.add(r.id,'by-heart');assert.equal(env.state.events.length,count,'tapping «سمّعها من حفظه» again keeps the recitation answer');
  await env.add(r.id,'little-help');e=env.state.events.at(-1);assert.equal(e.payload.familyRecitation,undefined);assert.equal(e.payload.criteria.recall,2);});
test('ح1: the record must agree with itself; a by-heart judgement saved before build 6 keeps its meaning',()=>{
  const r=recital('الناس'),p=x=>({id:id(),type:'review',studentId:sid,createdAt:'2026-11-02T10:00:00Z',payload:{submissionId:r.id,kind:'memorization',note:'',nextDate:'',criteria:{accuracy:0,fluency:0,recall:3},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyAccount:fam,result:'practice',...x}});
  RQ.validateEvent(p({familyRecitation:'unchecked'}));
  assert.throws(()=>RQ.validateEvent(p({familyRecitation:'correct'})),/التلاوة/,'«correct» without the approval');
  assert.throws(()=>RQ.validateEvent(p({familyRecitation:'unchecked',result:'approved',criteria:{accuracy:3,fluency:3,recall:3}})),/التلاوة/);
  assert.throws(()=>RQ.validateEvent(p({familyRecitation:'maybe'})),/التلاوة/);assert.throws(()=>RQ.validateEvent(p({familyJudgement:'little-help',familyRecitation:'mistakes'})),/التلاوة/);
  const old=p({result:'approved',criteria:{accuracy:3,fluency:3,recall:3}});RQ.validateEvent(old);assert.equal(M.certifies(r,{payload:old.payload,studentId:sid}),true);
  assert.equal(family(stateOf([])).recOf(old.payload),'correct');});
test('ح1: the app\'s gate passes a memorized surah; the certificates page keeps it apart from the certified ones',()=>{
  const text=between(APP,'function currentTask(','const assignment');assert.match(text,/c\.status === 'certified' \|\| c\.status === 'memorized'/);
  const page=decl(APP,'function surahCertificatesMarkup(');assert.match(page,/c\.status === 'memorized'/);assert.match(page,/سور حفظتها/);
  const mk=decl(APP,'function familyJudgeMarkup(');assert.match(mk,/وكيف كانت تلاوته؟/);assert.match(mk,/data-recitation/);});

// م1/م4: today's recorded portion stays today's portion
const lesson=(day,study,extra={})=>({id:id(),type:'submission',studentId:sid,createdAt:day+'T10:00:00Z',payload:{surah:'الملك',kind:'memorization',assignmentId:'a',study,studyDay:day,...extra}});
test('م1/م4: after recording, the day keeps its portion — on day two it no longer falls back to the start of the surah',()=>{
  const p1=M.plan(data,67,1,30,'8',0),d1=lesson('2026-11-01',p1);
  const c2=M.dailyCursor(data,[d1],sid,'2026-11-02','a','الملك',1,30,0),p2=M.plan(data,67,1,30,'8',c2);assert.equal(M.details(data,p2).fromAyah,9);
  const d2=lesson('2026-11-02',p2),ev=[d1,d2];
  assert.equal(M.dailyCursor(data,ev,sid,'2026-11-02','a','الملك',1,30,0),0,'the cursor alone starts over (the defect build 5 showed as «1–8» again)');
  assert.equal(M.todayStudy(ev,sid,'2026-11-02','a','الملك',0),p2,'today\'s portion is the one recorded today');
  assert.equal(M.todayStudy(ev,sid,'2026-11-03','a','الملك',0),null,'the next day plans anew');
  assert.equal(M.todayStudy(ev,sid,'2026-11-02','a','الملك',p2.toWord+1),null,'«أكمل مقطعًا آخر» moves past it');
  assert.equal(M.todayStudy([...ev,lesson('2026-11-02',p2,{purpose:'surah-recital'})],sid,'2026-11-02','a','الملك',0),p2,'a whole recital is not a lesson portion');
  assert.equal(M.todayStudy(ev,sid,'2026-11-02','b','الملك',0),null,'another task');});
test('م1/م4: the app uses it — a recorded day is «done» on the home, whatever the daily amount is now',()=>{
  const MU=fs.readFileSync(__dirname+'/../dist/mushaf.js','utf8'),f=decl(MU,'function plannedChildContext(');
  assert.match(f,/RQMushaf\.todayStudy\(/);assert.match(f,/study = recorded\s*\?\s*recorded/);assert.match(f,/a\.doneToday = true/);
  const LE=fs.readFileSync(__dirname+'/../dist/learning.js','utf8'),h=decl(LE,'function childHome(');assert.match(h,/✓ أتممتَ درس اليوم/);assert.match(h,/أعيد درس اليوم للتدريب/);});

// م2: the clock guard, the app's own functions in a VM
function clock(events,stored={}){const body=between(APP,'const CLOCK_SLACK','function render()');const ls=new Map(Object.entries(stored));
  const env={state:{events},runtimeAccount:{id:'acc'},localStorage:{getItem:k=>ls.has(k)?ls.get(k):null,setItem:(k,v)=>ls.set(k,String(v))},countAr:(n)=>String(n),Date};
  vm.runInNewContext(body+';this.clockState=clockState;this.assertClock=assertClock;',env);return env;}
test('م2: a clock behind the newest record stops new records until it is set, or an adult confirms the date',()=>{
  const newest=Date.parse('2026-11-10T10:00:00Z'),ev=[{createdAt:'2026-11-01T10:00:00Z'},{createdAt:'2026-11-10T10:00:00Z'}];
  let c=clock(ev);assert.equal(c.clockState(newest+3600e3).ok,true);assert.equal(c.clockState(newest-24*3600e3).ok,true,'a day behind (time zones, a late evening) is tolerated');
  const back=c.clockState(newest-40*864e5);assert.equal(back.ok,false);assert.equal(back.days,40);
  c=clock(ev,{'rq-clock-accepted:acc':String(newest)});assert.equal(c.clockState(newest-40*864e5).ok,true,'the adults confirmed the date: the old high mark is accepted');
  c=clock([...ev,{createdAt:'2026-11-20T10:00:00Z'}],{'rq-clock-accepted:acc':String(newest)});assert.equal(c.clockState(newest-40*864e5).ok,false,'a newer record behind the clock asks again');
  assert.match(APP,/assertClock\(\);\s*let e = \{ id: uid\(\), type, studentId: sid, createdAt/);
  assert.match(fs.readFileSync(__dirname+'/../dist/recording.js','utf8'),/assertClock\(\)/,'approving a draft checks the clock; the draft stays');});

// م7: errors are kept on the device
test('م7: synchronous errors are caught and logged; the log keeps the last 50 and names the build',()=>{
  assert.match(APP,/window\.addEventListener\('error'/);
  const body=between(APP,'const APP_BUILD','window.addEventListener(\'unhandledrejection\'');const ls=new Map();
  const env={localStorage:{getItem:k=>ls.has(k)?ls.get(k):null,setItem:(k,v)=>ls.set(k,String(v)),removeItem:k=>ls.delete(k)},page:'home',JSON,Date,String,Array};
  vm.runInNewContext(body+';this.logError=logError;this.readErrorLog=readErrorLog;',env);
  for(let i=0;i<60;i++)env.logError('error',new Error('e'+i));const log=env.readErrorLog();assert.equal(log.length,50);assert.equal(log[0].message,'e10');assert.equal(log.at(-1).build,10042);
  ls.set('rq-error-log','not json');assert.equal(env.readErrorLog().length,0,'a damaged log never breaks the app');});

// م5: the age grows
test('م5: the age grows from the birth month, or from the month it was entered; 4–17 may be entered; an old profile keeps its number',()=>{
  const at=new Date('2027-11-15T12:00:00Z');
  assert.equal(RQ.ageOf({age:8,born:'2018-06'},at),9);assert.equal(RQ.ageOf({age:8,born:'2018-12'},at),8,'not yet his birthday month');
  assert.equal(RQ.ageOf({age:8,ageAt:'2026-11'},at),9);assert.equal(RQ.ageOf({age:8,ageAt:'2026-12'},at),8);assert.equal(RQ.ageOf({age:8},at),8);
  const p=x=>({id:'a'.repeat(32),name:'x',level:'foundation',...x});
  for(const age of [4,5,13,17])RQ.validateStudent(p({age}));for(const age of [3,18])assert.throws(()=>RQ.validateStudent(p({age})),/العمر/);
  assert.throws(()=>RQ.validateStudent(p({age:8,born:'2018-13'})),/الميلاد/);assert.throws(()=>RQ.validateStudent(p({age:8,born:'2999-01'})),/الميلاد/);assert.throws(()=>RQ.validateStudent(p({age:8,ageAt:'x'})),/العمر/);
  for(const f of ['mushaf.js','learning.js','audio.js'])assert.doesNotMatch(fs.readFileSync(__dirname+'/../dist/'+f,'utf8'),/\bp\.age\b|student\(\)\??\.age\b/,f+' reads the growing age');});
test('ت2: a name with «<» or «>» is refused in the forms',()=>{
  const body=decl(APP,'function cleanName(');const env={};vm.runInNewContext(body+';this.f=cleanName;',env);
  assert.equal(env.f('  زيد '),'زيد');assert.throws(()=>env.f('<img src=x>'),/حروفًا/);});

// م6, م8, م9
test('م6: an old WebView gets a sentence, not an empty page — preflight.js runs first and the app stops',()=>{
  const html=fs.readFileSync(__dirname+'/../dist/index.html','utf8'),pre=fs.readFileSync(__dirname+'/../dist/preflight.js','utf8');
  assert.ok(html.indexOf('preflight.js')>0&&html.indexOf('preflight.js')<html.indexOf('cumulative-core.js'));
  assert.doesNotMatch(pre,/=>|\?\.|\blet\b|\bconst\b|`/,'old syntax only');assert.match(pre,/Android System WebView/);
  for(const f of ['.at','Object.hasOwn','crypto.subtle','indexedDB'])assert.ok(pre.includes(f),f);
  assert.match(APP,/if \(window\.RQPreflightOk === false\) return;/);
  const ctx={window:{},navigator:{userAgent:'Android'},document:{addEventListener:(n,f)=>ctx.ready=f,createElement:()=>({style:{},setAttribute(){}}),body:{innerHTML:'x',appendChild(){}}},Object:{},Promise,TextEncoder};
  ctx.window.crypto={subtle:{}};ctx.window.indexedDB={};vm.runInNewContext(pre,ctx);assert.equal(ctx.window.RQPreflightOk,false,'no Object.hasOwn in this context');assert.equal(typeof ctx.ready,'function');});
// Superseded by the owner's decision of 14 Nov 2026 (build 24, option b): the page as printed, one row a line at any size; «كبّر الخط» wraps at a readable size.
test('م8 (build 24): a mushaf line stays one row at the size that fits; larger type is the child\'s choice and wraps',()=>{
  const f=decl(fs.readFileSync(__dirname+'/../dist/mushaf.js','utf8'),'function fitMushafLines(');
  assert.doesNotMatch(f,/wrapAt/,'no wrapping below a minimum in the faithful mode');assert.match(f,/if \(large\) \{/);assert.match(f,/Math\.max\(FIT_MIN \+ 7, Math\.min\(chosen, 28\)\)/);
  assert.match(f,/setProperty\('white-space', 'nowrap', 'important'\)/);});
test('م9: a recorded whole recital tells the adults by a notification (the three-day grace was withdrawn in build 8)',()=>{
  const body=between(APP,'function currentTask(','const assignment');assert.doesNotMatch(body,/gateLimit/);assert.doesNotMatch(APP,/GATE_GRACE_DAYS/);
  assert.match(fs.readFileSync(__dirname+'/../dist/recording.js','utf8'),/RQNative\?\.notifyWaiting\?\./);assert.match(APP,/function remindWaitingRecitals\(/);
  assert.match(fs.readFileSync(__dirname+'/../native/android/src/org/rafiq/quran/MainActivity.java','utf8'),/public void notifyWaiting\(/);});
test('م10, build 18: the adults\' log draws the newest ten unjudged recordings (ten more on a tap) and the latest thirty judged; the child\'s the latest forty',()=>{
  const body=decl(APP,'function followShown(');const env={state:{activeStudentId:'k'},reviewFor:id=>id%3===0?null:{},FOLLOW_PAGE:30,FOLLOW_WAITING:10,followOpen:new Set(['x'])};
  vm.runInNewContext('let followLimit=30,followWaiting=10,followFor="";'+body+';this.f=followShown;this.more=()=>{followWaiting+=10;};',env);
  const subs=Array.from({length:100},(_,i)=>({id:i})),shown=env.f(subs);
  assert.deepEqual(shown.filter(s=>s.id%3!==0).map(s=>s.id),subs.filter(s=>s.id>=70&&s.id%3!==0).map(s=>s.id).reverse(),'the judged ones of the latest thirty');
  assert.deepEqual(shown.filter(s=>s.id%3===0).map(s=>s.id),[99,96,93,90,87,84,81,78,75,72],'the newest ten waiting');assert.equal(env.followOpen.size,0,'another child: nothing stays open');
  env.more();assert.equal(env.f(subs).filter(s=>s.id%3===0).length,20);
  assert.match(APP,/id="followMore"/);assert.match(APP,/id="followMoreWaiting"/);assert.match(APP,/<details class="review-row" data-row=/);assert.match(fs.readFileSync(__dirname+'/../dist/learning.js','utf8'),/\.reverse\(\)\s*\.slice\(0, 40\)/);});
