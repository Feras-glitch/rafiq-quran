/* Independent review of 1.0 with fresh eyes, on b8a42a3 (the app of d12751a, build 17). Claude Opus 5.5, 13 Nov 2026.
 * Each F-check fails on b8a42a3 and proves one finding of the report (tests/independent/1.0-fresh-review/review.md).
 * Each C-check is a guard: it passes now, and must still pass after the fix.
 * Run: node --test tests/independent/1.0-fresh-review.cjs   (also under TZ=Africa/Cairo)
 * No writes, no network. The timings in the report come from the browser scripts beside the report, not from this file. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'../..');
const {decl}=require(path.join(root,'tests/source.cjs'));
const RQ=require(path.join(root,'dist/core.js')),M=require(path.join(root,'dist/mushaf-core.js')),J=require(path.join(root,'dist/journey-core.js')),
  L=require(path.join(root,'dist/learning-core.js')),BS=require(path.join(root,'dist/backup-stream-core.js')),T=require(path.join(root,'dist/trust-core.js')),
  data=require(path.join(root,'dist/data/mushaf.json'));
const read=f=>fs.readFileSync(path.join(root,'dist',f),'utf8'),S=RQ.surahs,sur=i=>S.find(s=>s.id===i);
const sid='a'.repeat(32),fam='f'.repeat(32);let serial=0;const id=()=>(++serial).toString(16).padStart(32,'0');
const cold={version:1,phase:'cold-recall',firstRecall:null};

/* A child's months of use as the app records them: one lesson a day of five ayat, judged by the family «سمّعها من حفظه» and «صحيحة بلا أخطاء»;
   `reviews` review recordings a day of earlier lessons, each judged; a whole-surah recital when a surah is finished, judged. Juz' Amma from An-Nas up. */
function months(days,reviews=2){
  const order=[114,113,112,111,110,109,108,107,106,105,104,103,102,101,100,99,98,97,96,95,94,93,92,91,90,89,88,87,86,85,84,83,82,81,80,79,78];
  const ev=[],own=new Set(),held=[];let si=0,at=1;
  const judge=(sub,day,h)=>{const s=sur(S.find(x=>x.name===sub.payload.surah).id),whole=sub.payload.fromAyah===1&&sub.payload.toAyah===s.count;
    const r={id:id(),type:'review',studentId:sid,createdAt:`${day}T${h}:00:00.000Z`,payload:{submissionId:sub.id,kind:'memorization',result:'approved',note:'',nextDate:'',scheduleMode:'adaptive-v1',
      criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',progress:'mastered',starOne:'سمعه أحد الكبار في البيت',starTwo:'سمّع من حفظه وتلاوته صحيحة',nextStep:'نراجعه في دورة السور',
      by:'family',familyJudgement:'by-heart',familyRecitation:'correct',familyAccount:fam,voiceMushaf:whole?'approved-recording':'excluded'}};
    RQ.validateEvent(r);ev.push(r);own.add(r.id);return r;};
  for(let d=days;d>=1;d--){
    const day=new Date(Date.UTC(2026,10,12)-d*864e5).toISOString().slice(0,10),s=sur(order[si%order.length]),to=Math.min(s.count,at+4);
    const les={id:id(),type:'submission',studentId:sid,createdAt:`${day}T05:00:00.000Z`,payload:{surah:s.name,fromAyah:at,toAyah:to,range:'x',kind:'memorization',note:'',
      audio:'data:audio/webm;base64,AAAA',studyDay:day,study:M.plan(data,s.id,at,to,'pages2')}};
    RQ.validateEvent(les);ev.push(les);held.push({les,r:judge(les,day,'06')});
    for(let j=0;j<reviews&&held.length>3;j++){const old=held[(d*7+j*13)%(held.length-1)];
      const rv={id:id(),type:'submission',studentId:sid,createdAt:`${day}T${String(10+(j%10)).padStart(2,'0')}:00:00.000Z`,payload:{...old.les.payload,studyDay:day,
        reviewOf:{submissionId:old.les.id,reviewId:old.r.id},retrievalEvidence:cold}};
      RQ.validateEvent(rv);ev.push(rv);judge(rv,day,String(10+(j%10)).padStart(2,'0'));}
    at=to+1;
    if(at>s.count){const w={id:id(),type:'submission',studentId:sid,createdAt:`${day}T20:00:00.000Z`,payload:{surah:s.name,fromAyah:1,toAyah:s.count,range:'x',kind:'memorization',
        note:'',audio:'data:audio/webm;base64,AAAA',studyDay:day,purpose:'surah-recital',study:M.plan(data,s.id,1,s.count,'surah'),retrievalEvidence:cold}};
      RQ.validateEvent(w);ev.push(w);judge(w,day,'21');si++;at=1;}
  }
  return {events:ev,own};
}

/* The garden as the child's home draws it, with the app's own completedSurahs and witnessReview; counts how often the certificates are computed and how
   many events witnessReview walks through. The events array is frozen, as the app's storage freezes it, so RQ.latestReview takes its indexed path. */
function garden({events,own}){
  const app=read('app.js'),journey=read('journey.js'),arr=[...events];let walked=0;
  Object.defineProperty(arr,Symbol.iterator,{value:function*(){for(let i=0;i<this.length;i++){walked++;yield this[i];}}});Object.freeze(arr);
  const state={activeStudentId:sid,events:arr,students:[{id:sid}],reviewAuthority:T.authority({teachers:[]},{},events,[sid],own)};
  const env={state,mushaf:data,surahs:S,RQ,RQMushaf:M,RQJourney:J,familyOwn:own,localDay:()=>'2026-11-12',countAr:n=>String(n),esc:String,
    childSurahStatus:()=>({kind:'progress'}),sardUnitsNow:()=>[],sardLabel:String,calls:0};
  vm.runInNewContext(decl(app,'function completedSurahs(')+decl(app,'function witnessReview(')+decl(journey,'function gardenStage(')+decl(journey,'const GARDEN_ICON')+
    decl(journey,'function gardenMarkup(')+';const __c=completedSurahs;completedSurahs=function(...a){calls++;return __c(...a)};this.draw=gardenMarkup;this.once=()=>__c();',env);
  return {draw:()=>{env.calls=0;walked=0;const html=env.draw();return {html,calls:env.calls,walked};},once:env.once,events:arr.length};
}

test('F01 (P1, child home slows down quadratically): one drawing of «حديقة سوري» computes the surah certificates once, not once per surah',()=>{
  const g=garden(months(30)),r=g.draw();
  assert.ok(r.html.includes('garden-surah'),'the fixture has plants');
  assert.ok(r.calls<=1,`completedSurahs() ran ${r.calls} times for one drawing of the garden (once per surah of the two juz')`);});

test('F02 (P1, same cause): the work of one drawing of the garden grows with the records, not with their square',()=>{
  const small=garden(months(30)),big=garden(months(60)),a=small.draw(),b=big.draw();
  // linear work: walked/events about constant when the history doubles. Quadratic: it doubles too.
  assert.ok(b.walked/big.events<=2*(a.walked/small.events)+50,`walked ${a.walked} of ${small.events} events, then ${b.walked} of ${big.events}`);
  assert.ok(b.walked<=20*big.events,`witnessReview() walked ${b.walked} events for one garden of a history of ${big.events} events`);});

test('C01 (guard): the garden keeps its stages — one plant per surah begun, as many «حفظتها» and «حفظتها وتلاوتي صحيحة» as the certificates say',()=>{
  const g=garden(months(30)),r=g.draw(),list=g.once(),stage=k=>(r.html.match(new RegExp('garden-surah is-'+k,'g'))||[]).length;
  assert.equal(stage('certified'),list.filter(c=>c.status==='certified').length);
  assert.equal(stage('memorized'),list.filter(c=>c.status==='memorized'||c.status==='provisional').length);
  assert.ok(stage('certified')+stage('memorized')>=3,'the fixture finishes surahs');});

test('F03 (P1, backups stop for good): an account of more than 20,000 records can still be backed up',async()=>{
  const profile={id:sid,name:'اختبار',age:8,level:'foundation'},state=n=>RQ.migrate({activeStudentId:sid,students:[profile],
    events:Array.from({length:n},(_,i)=>({id:'e'+String(i).padStart(8,'0'),type:'practice',studentId:sid,createdAt:'2026-11-01T10:00:00.000Z',payload:{surah:'الإخلاص'}}))});
  const first=async n=>{const s=state(n);let k=0;for await(const ch of BS.produce({password:'a-long-backup-password',setId:id(),createdAt:'2026-11-12T10:00:00Z',app:'1.0',state:s,sideKeys:[],
      io:{readEvent:async x=>s.events.find(e=>e.id===x)}})){if(++k>=3)break;}return k;};
  assert.equal(await first(20000),3,'(fixture) 20,000 records start a backup');
  await assert.doesNotReject(first(20001),'the backup refuses the 20,001st record: «سجلات هذا الحساب أكثر مما تحمله النسخة الواحدة.»');});

test('F04 (P3, attribution): a judgement by the family is not shown to the child as «رسالة معلمي»',()=>{
  const env={RQLearning:L,esc:String,mushaf:null,state:{events:[]},privateAudioAttrs:()=>''};
  vm.runInNewContext(decl(read('learning.js'),'function feedbackMarkup(')+';this.f=feedbackMarkup;',env);
  const family={starOne:'سمعه أحد الكبار في البيت',starTwo:'سمّع من حفظه',nextStep:'نراجعه في دورة السور',criteria:{accuracy:3,fluency:3,recall:3},result:'approved',by:'family'};
  assert.doesNotMatch(env.f(family,'memorization'),/رسالة معلمي/,'the family\'s judgement is titled as the teacher\'s message (the child\'s home also heads it «وصلتك رسالة من معلمك»)');});

test('C02 (guard): a teacher\'s judgement is still the teacher\'s message',()=>{
  const env={RQLearning:L,esc:String,mushaf:null,state:{events:[]},privateAudioAttrs:()=>''};
  vm.runInNewContext(decl(read('learning.js'),'function feedbackMarkup(')+';this.f=feedbackMarkup;',env);
  assert.match(env.f({starOne:'أحسنت',starTwo:'',nextStep:'',criteria:{accuracy:3,fluency:3,recall:3},result:'approved',by:'teacher'},'memorization'),/رسالة معلمي/);});

test('F05 (P3, a wrong number on the child\'s page): the two juz\' hold 48 surahs, and «مصحفي بصوتي» says 47',()=>{
  assert.equal(S.length,48);assert.equal(S.filter(s=>s.id>=67&&s.id<=77).length+S.filter(s=>s.id>=78).length,48);
  assert.doesNotMatch(read('voice-mushaf.js'),/السبع والأربعين/,'voice-mushaf.js: «من سور جزأي تبارك وعمّ السبع والأربعين»; app.js says «٤٨ سورة»');});
