// Build 16: the second recheck (ChatGPT, 11 Nov 2026, on 0a7528c). His tool is tests/independent/build15-recheck.cjs (5 checks, 3 failing on 0a7528c).
// These go beside it. Every test here fails on build 15.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {decl}=require('./source.cjs');
const M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),J=require('../dist/journey-core.js'),data=require('../dist/data/mushaf.json');
const read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8'),sid='c'.repeat(32),fam='f'.repeat(32),S=RQ.surahs,name=i=>S.find(s=>s.id===i).name;
let n=90000;const id=()=>(++n).toString(16).padStart(32,'0'),ses=c=>c.repeat(32),same=(a,b,m)=>assert.equal(JSON.stringify(a),JSON.stringify(b),m);
const lesson=(surah,from,to,at,x={})=>({id:id(),type:'submission',studentId:sid,createdAt:at,payload:{surah:name(surah),fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',...x}});
const heard=(sub,recall=3)=>({id:id(),type:'review',studentId:sid,createdAt:sub.createdAt.slice(0,10)+'T20:00:00.000Z',payload:{submissionId:sub.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyAccount:fam}});
const cold={retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}};
const part=(unit,session,i,of,g,at,x={})=>{const s=S.find(z=>z.id===g.surah),whole=g.from===1&&g.to===s.count,e=lesson(g.surah,g.from,g.to,at,{purpose:whole?'surah-recital':'sard',study:M.plan(data,s.id,g.from,g.to,whole?'surah':'pages2'),witnessed:true,...cold,sard:{unit,session,part:i,of},...x});M.validateStudy(data,e.payload.study,g.surah,g.from,g.to);return e;};
const show=(segs,session,at)=>{const u='week:'+at.slice(0,10).replace(/-/g,''),tk=segs.map((g,i)=>part(u,session,i,segs.length,g,new Date(Date.parse(at)+i*60000).toISOString()));return [...tk,...tk.map(e=>heard(e))];};
const look=ev=>i=>ev.filter(e=>e.type==='review'&&e.payload.submissionId===i).at(-1)||null;
function week(events,today='2026-11-11'){events.forEach(RQ.validateEvent);const l=read('live-recital.js'),Real=Date;class Fixed extends Real{constructor(...x){super(...(x.length?x:[today+'T12:00:00.000Z']));}static now(){return +new Fixed();}}
  const env={Date:Fixed,state:{events,activeStudentId:sid,reviewAuthority:{verifiedReviewIds:[]}},mushaf:data,RQMushaf:M,surahs:S,localDay:(d=new Fixed())=>d.toISOString().slice(0,10)};env.witnessReview=i=>look(events)(i);
  vm.runInNewContext(decl(l,'const WEEK_DAYS')+decl(l,'let weekMemo')+decl(l,'function sardChunks(')+decl(l,'function weekShow(')+';this.week=weekShow;',env);return env.week();}
const segs=w=>w.unit?w.unit.segments.map(g=>[g.surah,g.from,g.to]):null;

// build 29 (owner, 27 Nov 2026; cold review of build 28, ع4): a sitting closes every due lesson it held whole, with the ayah before it when an earlier
// lesson holds that ayah (the joint), instead of all or nothing. Lessons it left out stay.
test('N-A69-B15-02 as decided in build 29: a sitting closes each due lesson it held whole; a lesson it left out stays due alone',()=>{
  const a=lesson(67,1,5,'2026-11-05T10:00:00.000Z'),b=lesson(67,6,10,'2026-11-06T10:00:00.000Z'),c=lesson(112,1,4,'2026-11-07T10:00:00.000Z');
  const A={surah:67,from:1,to:5},B={surah:67,from:6,to:10},AB={surah:67,from:1,to:10},C={surah:112,from:1,to:4};
  // each lesson in a sitting of its own; two of three; all three
  // build 29, the joint: B in a sitting of its own did not recite the passage from A into it (F03 of the build 15 recheck); B stays, with A's last ayah
  {const apart=[a,b,...show([A],ses('a'),'2026-11-08T11:00:00.000Z'),...show([B],ses('b'),'2026-11-09T11:00:00.000Z')];same(segs(week(apart)),[[67,5,10]],'the joint 5→6 was not recited in one sitting');
   assert.equal(week([...apart,...show([{surah:67,from:5,to:10}],ses('k'),'2026-11-10T11:00:00.000Z')]).unit,null,'a show from the joint closes it');}
  same(segs(week([a,b,c,...show([AB],ses('c'),'2026-11-08T11:00:00.000Z')])),[[112,1,4]],'it left Al-Ikhlas out: Al-Ikhlas alone stays');
  assert.equal(week([a,b,c,...show([AB,C],ses('d'),'2026-11-08T11:00:00.000Z')]).unit,null);
  // a show that was whole in its time stays; what was recorded after it is due alone, and a show of that alone closes it
  const first=show([AB],ses('e'),'2026-11-06T18:00:00.000Z');same(segs(week([a,b,...first,c])),[[112,1,4]]);assert.equal(week([a,b,...first,c,...show([C],ses('f'),'2026-11-08T11:00:00.000Z')]).unit,null);
  // a failed sitting first, then a whole one: the whole one closes
  assert.equal(week([a,b,c,...show([AB],ses('g'),'2026-11-08T11:00:00.000Z'),...show([AB,C],ses('h'),'2026-11-09T11:00:00.000Z')]).unit,null);
  // a lesson recorded while the sitting was going on was not due when it began
  {const tk=show([A,B],ses('i'),'2026-11-08T11:00:00.000Z'),mid=lesson(112,1,4,'2026-11-08T11:00:30.000Z');same(segs(week([a,b,mid,...tk])),[[112,1,4]]);}
  // a direct recital of a whole surah, a sard of a quarter: sittings, by the same rule
  {const d=lesson(112,1,4,'2026-11-08T10:00:00.000Z',{witnessed:true,purpose:'surah-recital',study:M.plan(data,112,1,4,'surah'),...cold});assert.equal(week([c,d,heard(d)]).unit,null);same(segs(week([a,c,d,heard(d)])),[[67,1,5]],'Al-Mulk was due too, and stays');}
  // a lesson that arrives later but was recorded before the show: the show did not hold all that was due
  same(segs(week([a,b,...show([AB],ses('j'),'2026-11-08T11:00:00.000Z'),lesson(112,1,4,'2026-11-07T10:00:00.000Z')])),[[112,1,4]]);});

test('N-A69-B15-01: a part of a sitting, and a whole surah, is every word of its ayat — the numbers of the first and last ayah are not enough',()=>{
  const l=lesson(112,1,4,'2026-11-07T10:00:00.000Z',{study:M.plan(data,112,1,4,'surah')}),whole=M.plan(data,112,1,4,'surah');
  const direct=study=>lesson(112,1,4,'2026-11-10T10:00:00.000Z',{witnessed:true,study,...cold});
  for(const [study,ok,why] of [[{...whole,quota:'pages2',fromWord:whole.fromWord+1},false,'begins at the second word'],[{...whole,quota:'pages2',toWord:M.bounds(data,112,3,3).at(-1)[0]},null,'ends an ayah early'],[whole,true,'whole'],[M.plan(data,112,1,4,'8'),true,'whole, by lines']]){
    const d=direct(study);if(ok===null){d.payload.toAyah=3;}const ev=[l,d,heard(d)];M.validateStudy(data,d.payload.study,112,1,d.payload.toAyah);assert.equal(week(ev).unit===null,ok===true,why);}
  // a record that names no words holds the words of its ayat
  {const d=lesson(112,1,4,'2026-11-10T10:00:00.000Z',{witnessed:true,...cold});assert.equal(week([l,d,heard(d)]).unit,null);}
  // a sard: a part that names fewer words than its segment is not that part
  const u=M.sardUnits(S).find(x=>x.id==='rub:236'),mk=cut=>{const tk=u.segments.map((g,i)=>part(u.id,ses('k'),i,u.segments.length,g,`2026-11-10T11:0${i}:00.000Z`));if(cut)tk[0].payload.study={...tk[0].payload.study,fromWord:tk[0].payload.study.fromWord+1};return [...tk,...tk.map(e=>heard(e))];};
  {const ev=mk(false);assert.ok(M.sardStatus([u],S,ev,sid,look(ev),data)[0].established);}
  {const ev=mk(true);assert.equal(M.sardStatus([u],S,ev,sid,look(ev),data)[0].established,null);same(M.witnessedCover(S,ev,sid,look(ev),data),[]);}
  const l2=read('live-recital.js');assert.equal((l2.match(/witnessReview\(id\), mushaf\)/g)||[]).length,3,'the app gives the mushaf to every such question');});

test('N-A53-B15-01: a recital that names no words, with no mushaf at hand, is as young as the latest part of its ayat',()=>{
  const run=(ev,withMushaf)=>{const st={activeStudentId:sid,events:ev,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:ev.filter(e=>e.type==='review').map(e=>e.id)}},env={state:st,RQ,RQJourney:J};if(withMushaf){env.mushaf=data;env.surahs=S;}
    vm.runInNewContext(decl(read('journey.js'),'function retentionOf(')+';this.run=retentionOf;',env);const r=env.run();return [r.week.total,r.month.total];};
  const head=M.plan(data,73,20,20,'3'),tail=M.plan(data,73,20,20,'pages2',head.toWord+1),at=d=>d+'T10:00:00.000Z';
  const a=lesson(73,20,20,at('2026-10-01'),{study:head}),b=lesson(73,20,20,at('2026-11-10'),{study:tail}),s=()=>lesson(73,20,20,at('2026-11-11'),cold);
  for(const m of [true,false]){const x=s();same(run([a,b,x,heard(x)],m),[0,0],'the tail is a day old');}
  // a week old tail: a week, not a month
  {const b7=lesson(73,20,20,at('2026-11-03'),{study:tail});for(const m of [true,false]){const x=s();same(run([a,b7,x,heard(x)],m),[1,0]);}}
  // a later record of the same old words brings nothing new: without the mushaf the ayah stays as old as it is known to be
  {const again=lesson(73,20,20,at('2026-11-10'),{study:head}),x=s();same(run([a,again,x,heard(x)],false),[0,1]);}
  // a record dated after the recital says nothing about it
  {const x=s(),late=lesson(73,20,20,at('2026-11-12'),{study:tail});same(run([a,x,heard(x),late],false),[0,1]);}});
