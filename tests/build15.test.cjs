// Build 15: the recheck of build 14 (ChatGPT, 11 Nov 2026, on 3d3c4a0) — three findings not fully closed, one opened by the fix itself, one warning that
// did not reach the backup. His tool is tests/independent/build14-recheck.cjs (6 checks, 5 failing on 3d3c4a0). These go beside it. Every test here fails on build 14.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {decl}=require('./source.cjs');
const M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),A=require('../dist/activity-core.js'),R=require('../dist/revision-core.js'),J=require('../dist/journey-core.js'),data=require('../dist/data/mushaf.json');
const read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8'),sid='c'.repeat(32),fam='f'.repeat(32),S=RQ.surahs,name=i=>S.find(s=>s.id===i).name;
let n=50000;const id=()=>(++n).toString(16).padStart(32,'0'),ses=c=>c.repeat(32),same=(a,b,m)=>assert.equal(JSON.stringify(a),JSON.stringify(b),m);
const lesson=(surah,from,to,at,x={})=>({id:id(),type:'submission',studentId:sid,createdAt:at,payload:{surah:name(surah),fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',...x}});
const heard=(sub,recall=3)=>({id:id(),type:'review',studentId:sid,createdAt:sub.createdAt.slice(0,10)+'T20:00:00.000Z',payload:{submissionId:sub.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall},recallEvidence:'observed-first',by:'family',familyJudgement:recall===3?'by-heart':recall===2?'little-help':'again',familyAccount:fam}});
const cold={retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}};
const take=(unit,session,i,at,x={})=>{const g=unit.segments[i],s=S.find(z=>z.id===g.surah),whole=g.from===1&&g.to===s.count;return lesson(g.surah,g.from,g.to,at,{purpose:whole?'surah-recital':'sard',study:M.plan(data,s.id,g.from,g.to,whole?'surah':'pages2'),witnessed:true,...cold,sard:{unit:unit.id,session,part:i,of:unit.segments.length},...x});};
const look=ev=>i=>ev.filter(e=>e.type==='review'&&e.payload.submissionId===i).at(-1)||null;
function week(events,today='2026-11-11'){const l=read('live-recital.js'),Real=Date;class Fixed extends Real{constructor(...x){super(...(x.length?x:[today+'T12:00:00.000Z']));}static now(){return +new Fixed();}}
  const env={Date:Fixed,state:{events,activeStudentId:sid,reviewAuthority:{verifiedReviewIds:[]}},mushaf:data,RQMushaf:M,surahs:S,localDay:(d=new Fixed())=>d.toISOString().slice(0,10)};env.witnessReview=i=>look(events)(i);
  vm.runInNewContext(decl(l,'const WEEK_DAYS')+decl(l,'let weekMemo')+decl(l,'function sardChunks(')+decl(l,'function weekShow(')+';this.week=weekShow;',env);return env.week();}
const show=(segs,session,day,min=0)=>{const u={id:'week:'+day.replace(/-/g,''),segments:segs},tk=segs.map((_,i)=>take(u,session,i,`${day}T11:${String(min+i).padStart(2,'0')}:00.000Z`));return [...tk,...tk.map(e=>heard(e))];};

test('N-A69-R14-01: a lesson is shown by one sitting that held all of it; sittings do not add up, and a review of a portion is not a sitting',()=>{
  const l=lesson(67,1,10,'2026-11-07T10:00:00.000Z');
  // two shows, each half of the lesson: never joined
  same(week([l,...show([{surah:67,from:1,to:5}],ses('a'),'2026-11-08'),...show([{surah:67,from:6,to:10}],ses('b'),'2026-11-09')]).unit.segments,[{surah:67,from:1,to:10}]);
  // one show whose two consecutive parts hold it: joined
  assert.equal(week([l,...show([{surah:67,from:1,to:5},{surah:67,from:6,to:10}],ses('c'),'2026-11-08')]).unit,null);
  // a direct recital of a portion, with or without a reference to an earlier recording, is a review; of the whole surah it is a sitting whatever its purpose
  const direct=(from,to,x={})=>lesson(67,from,to,'2026-11-09T10:00:00.000Z',{witnessed:true,...cold,...x});
  for(const d of [direct(1,10),direct(1,10,{reviewOf:{submissionId:l.id}}),direct(1,29)])assert.ok(week([l,d,heard(d)]).unit,'a portion');
  for(const d of [direct(1,30),direct(1,30,{purpose:'surah-recital',study:M.plan(data,67,1,30,'surah')})])assert.equal(week([l,d,heard(d)]).unit,null,'the whole surah');
  // a show begun before the lesson was recorded shows nothing of it, though its last part came after
  {const u={id:'week:20261107',segments:[{surah:67,from:1,to:5},{surah:67,from:6,to:10}]},tk=[take(u,ses('d'),0,'2026-11-07T09:50:00.000Z'),take(u,ses('d'),1,'2026-11-07T10:05:00.000Z')];assert.ok(week([l,...tk,...tk.map(e=>heard(e))]).unit);}
  const c=M.witnessedCover(S,[l,...show([{surah:67,from:1,to:5},{surah:67,from:6,to:10}],ses('e'),'2026-11-08')],sid,()=>null);same(c,[],'unjudged');});

test('N-A69-R14-02: a sard counts as the mushaf defines its unit; a weekly show counts as it was recited — in order, no ayah twice; other names count for nothing',()=>{
  const canon=M.sardUnits(S).find(u=>u.id==='rub:236'),g=canon.segments[0],l=lesson(g.surah,g.from,g.to,'2026-11-07T10:00:00.000Z');assert.ok(canon.segments.length>1);
  const run=(unit,segs,sess,les=l)=>{const u={id:unit,segments:segs},tk=segs.map((_,i)=>take(u,sess,i,`2026-11-09T11:0${i}:00.000Z`)),ev=[les,...tk,...tk.map(e=>heard(e))];ev.forEach(RQ.validateEvent);return {ev,cover:M.witnessedCover(S,ev,sid,look(ev)),week:week(ev)};};
  // the quarter claimed with one part of its own choosing
  {const x=run('rub:236',[g],ses('a'));same(x.cover,[]);assert.ok(x.week.unit);assert.equal(M.sardStatus([canon],S,x.ev,sid,look(x.ev))[0].established,null);}
  // the quarter as it is
  {const x=run('rub:236',canon.segments,ses('b'));assert.equal(x.cover.length,canon.segments.length);assert.equal(new Set(x.cover.map(c=>c.sitting)).size,1);assert.equal(x.week.unit,null);}
  // a quarter that does not exist; a hizb claimed with the parts of a quarter
  same(run('rub:999',[g],ses('c')).cover,[]);same(run('hizb:59',canon.segments,ses('d')).cover.length===0||M.sardUnits(S).find(u=>u.id==='hizb:59').segments.length===canon.segments.length,true);
  // a weekly show: against the order of the mushaf, or an ayah twice, it is not a show
  /* (build 16: a part must hold every word of its ayat, so the parts here are ranges the mushaf reference accepts, as the app cuts them) */
  const lw=lesson(67,1,10,'2026-11-07T10:00:00.000Z'),two=[{surah:67,from:1,to:5},{surah:67,from:6,to:10}];for(const q of two)M.validateStudy(data,M.plan(data,67,q.from,q.to,'pages2'),67,q.from,q.to);
  assert.equal(run('week:20261109',two,ses('e'),lw).week.unit,null);assert.ok(run('week:20261109',[two[1],two[0]],ses('f'),lw).week.unit,'reversed');
  assert.ok(run('week:20261109',[{surah:67,from:1,to:10},{surah:67,from:10,to:10}],ses('h'),lw).week.unit,'an ayah twice');});

test('N-A53-R14-01: the age of a recital is the age of its youngest word — with the mushaf at hand and without it',()=>{
  const run=(ev,withMushaf)=>{const st={activeStudentId:sid,events:ev,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:ev.filter(e=>e.type==='review').map(e=>e.id)}},env={state:st,RQ,RQJourney:J};if(withMushaf){env.mushaf=data;env.surahs=S;}
    vm.runInNewContext(decl(read('journey.js'),'function retentionOf(')+';this.run=retentionOf;',env);const r=env.run();return [r.week.total,r.month.total];};
  const first=M.plan(data,73,20,20,'3'),end=M.bounds(data,73,20,20).at(-1)[0],rest=M.plan(data,73,20,20,'pages2',first.toWord+1);assert.ok(first.toWord<end);
  const old=lesson(73,20,20,'2026-10-01T10:00:00.000Z',{study:first}),recent=lesson(73,20,20,'2026-11-01T10:00:00.000Z',{study:rest});
  for(const m of [true,false]){
    const whole=lesson(73,20,20,'2026-11-11T10:00:00.000Z',{study:M.plan(data,73,20,20,'pages2'),...cold});same(run([old,recent,whole,heard(whole)],m),[1,0],'the rest of the ayah is ten days old');
    const head=lesson(73,20,20,'2026-11-11T10:00:00.000Z',{study:first,...cold});same(run([old,recent,head,heard(head)],m),[0,1],'its first three lines alone are forty-one days old');
    const tail=lesson(73,20,20,'2026-11-11T10:00:00.000Z',{study:rest,...cold});same(run([old,recent,tail,heard(tail)],m),[1,0]);}
  // records that name no words hold the words of their ayat: exact with the mushaf, by the youngest ayah without it
  const a=lesson(67,1,5,'2026-10-01T10:00:00.000Z'),b=lesson(67,6,10,'2026-11-10T10:00:00.000Z'),t=(from,to)=>lesson(67,from,to,'2026-11-11T10:00:00.000Z',{study:M.plan(data,67,from,to,'pages2'),...cold});
  for(const m of [true,false]){const x=t(1,5),y=t(1,10),z=t(6,10);same(run([a,b,x,heard(x)],m),[0,1]);same(run([a,b,y,heard(y)],m),[0,0]);same(run([a,b,z,heard(z)],m),[0,0]);}
  // a recital that names no words, among lessons that do
  {const la=lesson(67,1,5,'2026-10-01T10:00:00.000Z',{study:M.plan(data,67,1,5,'pages2')}),lb=lesson(67,6,10,'2026-11-10T10:00:00.000Z',{study:M.plan(data,67,6,10,'pages2')}),x=lesson(67,1,10,'2026-11-11T10:00:00.000Z',cold),y=lesson(67,1,5,'2026-11-11T10:00:00.000Z',cold);
   for(const m of [true,false]){same(run([la,lb,x,heard(x)],m),[0,0]);same(run([la,lb,y,heard(y)],m),[0,1]);}}});

test('N-A68-R14-01: the chain is followed to its root, however long; a chain that loops ends',()=>{
  const prior=()=>lesson(67,1,30,'2026-06-01T10:00:00.000Z',{origin:'prior',purpose:'surah-recital',study:M.plan(data,67,1,30,'surah'),...cold});
  const held=ev=>{const st={activeStudentId:sid,events:ev,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:ev.filter(e=>e.type==='review').map(e=>e.id)}};let passed=null;
    const env={state:st,mushaf:data,surahs:S,RQRevision:R,esc:String,fmt:String,RQActivity:{...A,continueRound:(d,h,...r)=>{passed=h;return A.continueRound(d,h,...r);}}};vm.runInNewContext(decl(read('activities.js'),'function sayItems(')+';this.run=sayItems;',env);env.run('continue');return passed.length;};
  const chain=(k,first)=>{const p=prior(),ev=[p,heard(p,first)];let prev=p;for(let i=1;i<=k;i++){const s=lesson(67,1,30,new Date(Date.UTC(2026,5,1+i,10)).toISOString(),{study:M.plan(data,67,1,30,'surah'),reviewOf:{submissionId:prev.id}});ev.push(s);prev=s;}return ev;};
  assert.equal(held(chain(61,1)),0);assert.equal(held(chain(200,1)),0);assert.equal(held(chain(200,3)),201,'known: the recital and all that followed from it');
  const own=lesson(67,6,10,'2026-11-10T10:00:00.000Z');assert.equal(held([...chain(120,1),own]),1,'a lesson of his own stays');
  // two records that point at each other, neither from «من قبل»: an ordinary pair, and the walk ends
  const x=lesson(67,1,5,'2026-11-01T10:00:00.000Z'),y=lesson(67,1,5,'2026-11-02T10:00:00.000Z',{reviewOf:{submissionId:x.id}});x.payload.reviewOf={submissionId:y.id};assert.equal(held([x,y]),2);
  assert.doesNotMatch(decl(read('activities.js'),'function sayItems('),/n < \d+/,'no limit that changes the answer');});

test('N-A62-R14-01: the preview of a backup says how many of its new recordings claim a direct recital, and says nothing when none does',async()=>{
  const BS=require('../dist/backup-stream-core.js'),T=require('../dist/trust-core.js'),profile={id:sid,name:'اختبار',age:8,level:'foundation'};
  const st=ev=>RQ.migrate({activeStudentId:sid,students:[profile],events:ev}),whole=x=>lesson(112,1,4,'2026-11-10T10:00:00.000Z',{purpose:'surah-recital',study:M.plan(data,112,1,4,'surah'),...cold,...x});
  const preview=async(ev,base=[])=>{const chunks=[];for await(const ch of BS.produce({password:'a-password-for-this-test',setId:id(),createdAt:'2026-11-11T12:00:00Z',app:'1.0',state:st(ev),sideKeys:[],io:{readEvent:async k=>ev.find(e=>e.id===k)}}))chunks.push(ch);
    const out=await BS.read({readable:new Blob(chunks).stream(),password:'a-password-for-this-test',state:st(base),io:{readEvent:async k=>base.find(e=>e.id===k),readSide:async()=>undefined,stage:async()=>{}},mushaf:data,validateStudy:()=>{},trust:T});
    const buttons={},dialog={innerHTML:'',querySelector:()=>null},env={Promise,esc:String,fmt:String,runtimeAccount:{role:'family'},familyOwn:new Set(),profileChangeMarkup:()=>'',cancelImportTask:()=>{},$:k=>buttons[k]||(buttons[k]={})};
    vm.runInNewContext(decl(read('backup-stream.js'),'function restorePreview(')+';this.preview=restorePreview;',env);env.preview(dialog,{},out.header,out.summary,{signal:{addEventListener:()=>{},removeEventListener:()=>{}},check:()=>{}});return {counts:out.summary.counts,html:dialog.innerHTML};};
  const a=whole({witnessed:true}),b=whole({}),c=lesson(113,1,5,'2026-11-10T11:00:00.000Z',{witnessed:true,purpose:'surah-recital',study:M.plan(data,113,1,5,'surah'),...cold});b.createdAt='2026-11-09T10:00:00.000Z';
  const two=await preview([a,b,c,heard(a)]);assert.equal(two.counts.witnessed,2);assert.equal(two.counts.fresh,4);assert.match(two.html,/id="restoreWitnessed"/);assert.match(two.html,/في النسخة 2 من التسجيلات الجديدة يقول إنه تسميع مباشر أمام شخص/);assert.match(two.html,/لا يُتحقق منه هنا/);
  const none=await preview([b]);assert.equal(none.counts.witnessed,0);assert.doesNotMatch(none.html,/restoreWitnessed/);
  const known=await preview([a,b,c],[a]);assert.equal(known.counts.witnessed,1,'a recording this device already holds is not a new claim');});
