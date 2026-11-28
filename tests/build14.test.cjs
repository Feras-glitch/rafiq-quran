// Build 14: the seven findings of the adversarial review of build 13 (ChatGPT, 11 Nov 2026, on 653bc20). His own tool is tests/independent/build13-adversarial.cjs
// (15 checks, 9 of them failing on 653bc20). These tests go beside it, at the edges his do not reach. Every test here fails on build 13.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {decl}=require('./source.cjs');
const M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),A=require('../dist/activity-core.js'),R=require('../dist/revision-core.js'),J=require('../dist/journey-core.js'),data=require('../dist/data/mushaf.json');
const read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8'),sid='c'.repeat(32),fam='f'.repeat(32),S=RQ.surahs,name=i=>S.find(s=>s.id===i).name;
let n=0;const id=()=>(++n).toString(16).padStart(32,'0');
const lesson=(surah,from,to,at,x={})=>({id:id(),type:'submission',studentId:sid,createdAt:at,payload:{surah:name(surah),fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',...x}});
const heard=(sub,recall=3,at='2026-11-11T12:00:00.000Z')=>({id:id(),type:'review',studentId:sid,createdAt:at,payload:{submissionId:sub.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall},recallEvidence:'observed-first',by:'family',familyJudgement:recall===3?'by-heart':recall===2?'little-help':'again',familyAccount:fam}});
const take=(unit,session,i,at,x={})=>{const seg=unit.segments[i],s=S.find(z=>z.id===seg.surah),whole=seg.from===1&&seg.to===s.count;return {id:id(),type:'submission',studentId:sid,createdAt:at,payload:{surah:s.name,fromAyah:seg.from,toAyah:seg.to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',purpose:whole?'surah-recital':'sard',study:M.plan(data,s.id,seg.from,seg.to,whole?'surah':'pages2'),witnessed:true,retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},sard:{unit:unit.id,session,part:i,of:unit.segments.length},...x}};};
const look=ev=>i=>ev.filter(e=>e.type==='review'&&e.payload.submissionId===i).at(-1)||null,ses=c=>c.repeat(32),t=(h,m)=>`2026-11-10T${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:00.000Z`;
const same=(a,b,m)=>assert.equal(JSON.stringify(a),JSON.stringify(b),m);/* values from another realm */
const rub=()=>M.sardUnits(S).find(u=>u.id==='rub:236');
function weekEnv(events,today='2026-11-11',extra={}){const l=read('live-recital.js'),src=decl(l,'const WEEK_DAYS')+decl(l,'let weekMemo')+decl(l,'function sardChunks(')+decl(l,'function weekShow(');
  const Real=Date;class Fixed extends Real{constructor(...x){super(...(x.length?x:[today+'T12:00:00.000Z']));}static now(){return +new Fixed();}}
  const env={Date:Fixed,state:{events,activeStudentId:sid,reviewAuthority:{verifiedReviewIds:[]}},mushaf:data,RQMushaf:M,surahs:S,localDay:(d=new Fixed())=>d.toISOString().slice(0,10),...extra};
  env.witnessReview=extra.witnessReview||(i=>look(env.state.events)(i));vm.runInNewContext(src+';this.week=weekShow;',env);return env;}

test('N-A62: nothing the child saves by himself carries «سمّع أمام شخص» — neither a direct recital nor a part of a sard; his ordinary recording is saved, and the adults\' path is not touched',()=>{
  const before=RQ.migrate({students:[{id:sid,name:'طفل',age:8,level:'foundation'}],activeStudentId:sid,role:'student'}),u={id:'week:20261110',segments:[{surah:112,from:1,to:4}]};
  const guard=child=>{let asked=0;const env={RQ,isChildView:()=>child,requireAdult:()=>{asked++;}};vm.runInNewContext(decl(read('access.js'),'function guardLocalUpdate(')+';this.guard=guardLocalUpdate;',env);return ev=>{env.guard(before,{...before,events:[ev]});return asked;};};
  const plain=lesson(112,1,4,t(9,0)),witnessed={...plain,id:id(),payload:{...plain.payload,witnessed:true}},part=take(u,ses('a'),0,t(9,0)),sardOnly={...part,id:id(),payload:{...part.payload,witnessed:undefined}};delete sardOnly.payload.witnessed;
  assert.equal(guard(true)(plain),0);assert.throws(()=>guard(true)(witnessed),/مساحة الكبار/);assert.throws(()=>guard(true)(part),/مساحة الكبار/);assert.throws(()=>guard(true)(sardOnly),/مساحة الكبار/,'a session mark without the claim is the same claim');
  assert.equal(guard(false)(part),1,'with the adults\' space open the guard asks for the adult and nothing else');
  assert.match(read('app.js'),/id="importWitnessed"/,'a file that brings such a claim says so before the adults accept it');});

test('N-A66: one sitting is every part once, in order, each within the hour of the one before; anything else is shown as irregular, not counted',()=>{
  const u=rub(),k=u.segments.length;assert.ok(k>=2);assert.equal(M.SARD_GAP_MINUTES,60);
  const status=subs=>{const ev=[...subs,...subs.map(s=>heard(s))];ev.forEach(RQ.validateEvent);return M.sardStatus([u],S,ev,sid,look(ev))[0];};
  const at=mins=>u.segments.map((_,i)=>take(u,ses('a'),i,t(10+Math.floor(mins[i]/60),mins[i]%60)));
  const ok=status(at(u.segments.map((_,i)=>i*5)));assert.ok(ok.established);assert.equal(ok.irregular,false);
  assert.ok(status(at(u.segments.map(()=>0))).established,'parts saved in the same minute are in order');
  assert.ok(status(at(u.segments.map((_,i)=>i*60))).established,'exactly an hour apart is still the sitting');
  const late=status(at(u.segments.map((_,i)=>i*61)));assert.equal(late.established,null);assert.equal(late.irregular,true);
  const twice=u.segments.map((_,i)=>take(u,ses('b'),i,t(10,i)));twice.push(take(u,ses('b'),0,t(10,k+1)));const d=status(twice);assert.equal(d.established,null,'a part recorded twice');assert.equal(d.irregular,true);
  const cut=status(u.segments.slice(0,-1).map((_,i)=>take(u,ses('c'),i,t(10,i))));assert.deepEqual([cut.established,cut.irregular,cut.waiting],[null,false,false],'a sitting that stopped is not irregular, it is not a sard');
  // an irregular session beside an honest one of the same unit: the honest one counts
  const both=[...u.segments.map((_,i)=>take(u,ses('d'),i,t(10,k-i))),...u.segments.map((_,i)=>take(u,ses('e'),i,t(12,i)))],st=status(both);assert.equal(st.established.session,ses('e'));assert.equal(st.irregular,false);
  assert.match(read('journey.js'),/u\.irregular/);});

test('N-A69-01: a lesson is shown when every ayah of it was recited in an established sitting recorded after it — a show, a sard, a direct recital — and by nothing else',()=>{
  const w=(u,s)=>u.segments.map((_,i)=>take(u,s,i,'2026-11-10T11:0'+i+':00.000Z')),l1=lesson(67,1,10,'2026-11-09T10:00:00.000Z');
  // half shown: the lesson stays whole (build 15, N-A69-R14-01: a lesson is shown by one sitting that held all of it; this line asserted that its other half alone stayed)
  {const u={id:'week:20261110',segments:[{surah:67,from:1,to:5}]},tk=w(u,ses('a')),x=weekEnv([l1,...tk,...tk.map(e=>heard(e))]).week();same(x.unit.segments,[{surah:67,from:1,to:10}]);assert.equal(x.last,'2026-11-10');assert.equal(x.days,1);}
  // the show was recorded before the lesson: it shows nothing of it
  {const u={id:'week:20261108',segments:[{surah:67,from:1,to:10}]},tk=u.segments.map((_,i)=>take(u,ses('b'),i,'2026-11-08T11:00:00.000Z')),x=weekEnv([...tk,...tk.map(e=>heard(e)),l1]).week();same(x.unit.segments,[{surah:67,from:1,to:10}]);}
  // a direct recital of the whole surah, and a sard of a quarter, show what they hold
  {const s=take({id:'x',segments:[{surah:67,from:1,to:30}]},ses('c'),0,'2026-11-10T11:00:00.000Z');delete s.payload.sard;const ev=[l1,s,heard(s)];ev.forEach(RQ.validateEvent);assert.equal(weekEnv(ev).week().unit,null);
   assert.ok(weekEnv([l1,s,heard(s,2)]).week().unit,'helped: not shown');assert.ok(weekEnv([l1,s]).week().unit,'unjudged: not shown');const alone={...s,id:id(),payload:{...s.payload,witnessed:undefined}};delete alone.payload.witnessed;assert.ok(weekEnv([l1,alone,heard(alone)]).week().unit,'recorded alone: not shown');}
  {const u=rub(),g=u.segments[0],l=lesson(g.surah,g.from,g.to,'2026-11-09T10:00:00.000Z'),tk=u.segments.map((_,i)=>take(u,ses('d'),i,t(11,i))),ev=[l,...tk,...tk.map(e=>heard(e))];assert.equal(weekEnv(ev).week().unit,null,'the sard of its quarter');
   const rev=u.segments.map((_,i)=>take(u,ses('e'),i,t(11,u.segments.length-i)));assert.ok(weekEnv([l,...rev,...rev.map(e=>heard(e))]).week().unit,'an irregular session shows nothing');}
  const c=M.witnessedCover(S,[l1],sid,()=>null);assert.deepEqual(c,[]);});

test('N-A69-02 and 03: what was never shown stays due however old; the answer follows the authority itself, not the number of its judgements',()=>{
  const old=weekEnv([lesson(67,1,5,'2026-10-01T10:00:00.000Z')]).week();assert.deepEqual([old.days,old.due,old.overdue],[1,true,true]);same(old.unit.segments,[{surah:67,from:1,to:5}]);
  const fresh=weekEnv([lesson(67,1,5,'2026-11-10T10:00:00.000Z')]).week();assert.deepEqual([fresh.days,fresh.due,fresh.overdue],[1,false,false]);
  const four=weekEnv([1,2,3,4].map(k=>lesson(68,k*5-4,k*5,`2026-11-${String(6+k).padStart(2,'0')}T10:00:00.000Z`))).week();assert.deepEqual([four.days,four.due,four.overdue],[4,true,false]);
  const l=read('live-recital.js');assert.match(l,/week\.unit && \(week\.days >= 2 \|\| week\.due\)/,'an overdue lesson is offered though it is one day of lessons');
  // the memo: same records, same counts, another authority / another registry of the family's own judgements
  const u={id:'week:20261110',segments:[{surah:112,from:1,to:4}]},s=take(u,ses('a'),0,'2026-11-10T11:00:00.000Z'),r=heard(s),own=new Set([r.id]);
  const env=weekEnv([lesson(112,1,4,'2026-11-10T09:00:00.000Z'),s,r],'2026-11-11',{familyOwn:own,witnessReview:null});env.witnessReview=i=>{const x=look(env.state.events)(i);return x&&env.familyOwn.has(x.id)?x:null;};
  assert.equal(env.week().last,'2026-11-10');assert.equal(env.week().unit,null);
  env.familyOwn=new Set();assert.equal(env.week().last,null,'another registry');assert.ok(env.week().unit);
  env.familyOwn.add(r.id);assert.equal(env.week().last,'2026-11-10','the same registry, grown');});

test('N-A53: the age of a recital is the age of its youngest ayah — for a review of an old recording as for a recital with no reference',()=>{
  const run=ev=>{const st={activeStudentId:sid,events:ev,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:ev.filter(e=>e.type==='review').map(e=>e.id)}},env={state:st,RQ,RQJourney:J};vm.runInNewContext(decl(read('journey.js'),'function retentionOf(')+';this.run=retentionOf;',env);return env.run();};
  const cold=(from,to,at,x={})=>lesson(67,from,to,at,{retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},...x});
  const old=lesson(67,1,5,'2026-10-01T10:00:00.000Z'),fresh=lesson(67,6,10,'2026-11-09T10:00:00.000Z');
  // the old five ayat after forty days: a month. All ten: two days, neither band. The fresh five after eight days: a week.
  {const c=cold(1,5,'2026-11-10T10:00:00.000Z'),r=run([old,fresh,c,heard(c)]);assert.deepEqual([r.month.total,r.month.held,r.week.total],[1,1,0]);}
  {const c=cold(1,10,'2026-11-11T10:00:00.000Z'),r=run([old,fresh,c,heard(c)]);assert.deepEqual([r.month.total,r.week.total],[0,0]);}
  {const c=cold(6,10,'2026-11-17T10:00:00.000Z'),r=run([old,fresh,c,heard(c,2)]);assert.deepEqual([r.month.total,r.week.total,r.week.held],[0,1,0]);}
  // a review that points at an old recording of ayat 1–5 but recites 1–10 is as young as ayat 6–10
  {const c=cold(1,10,'2026-11-11T10:00:00.000Z',{reviewOf:{submissionId:old.id}}),r=run([old,fresh,c,heard(c)]);assert.equal(r.month.total,0);}});

test('N-A68: «أكمل من هنا» asks from a surah recited by «أحفظها من قبل» only once the adults said it is his; and from its reviews likewise',()=>{
  const prior=(at='2026-11-09T10:00:00.000Z')=>lesson(67,1,30,at,{origin:'prior',purpose:'surah-recital',study:M.plan(data,67,1,30,'surah'),retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}});
  const held=(ev,rev=R)=>{const st={activeStudentId:sid,events:ev,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:ev.filter(e=>e.type==='review').map(e=>e.id)}};let passed=null;
    const env={state:st,mushaf:data,surahs:S,esc:String,fmt:String,RQActivity:{...A,continueRound:(d,h,...rest)=>{passed=h;return A.continueRound(d,h,...rest);}}};if(rev)env.RQRevision=rev;
    vm.runInNewContext(decl(read('activities.js'),'function sayItems(')+';this.run=sayItems;',env);env.run('continue');return passed.map(x=>[x.surah,x.from,x.to]);};
  const p=prior(),again=heard(p,1),known=heard(p,3);[p,again,known].forEach(RQ.validateEvent);
  assert.equal(R.priorRecitals({events:[p],reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:[]}},sid).get('الملك').status,'pending');
  same(held([p]),[],'waiting for the adults');same(held([p,again]),[],'«نعيدها»');same(held([p,known]),[[67,1,30]],'«سمّعها من حفظه»');
  const rv=lesson(67,1,30,'2026-11-10T10:00:00.000Z',{reviewOf:{submissionId:p.id}}),own=lesson(67,6,10,'2026-11-10T11:00:00.000Z');
  same(held([p,again,rv,own]),[[67,6,10]],'its review falls with it; a lesson of his own stays');same(held([p,known,rv]),[[67,1,30],[67,1,30]]);
  same(held([p,known],null),[],'without the revision module nothing of a prior recital is assumed');});
