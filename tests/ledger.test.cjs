const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../dist/revision-core.js'),C=require('../dist/cumulative-core.js'),L=require('../dist/learning-core.js'),M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js');
const data=require('../dist/data/mushaf.json'),words=new Map(data.words.map(w=>[w[0],w]));
function submission(id,day,a,b,extra={}){
 return {id,studentId:'child',type:'submission',createdAt:day+'T10:00:00Z',payload:{surah:'الملك',fromAyah:words.get(a)[2],toAyah:words.get(b)[2],range:'مقطع اختبار',kind:'memorization',note:'',audio:'data:audio/wav;base64,AAAA',studyDay:day,study:{edition:data.metadata.edition,quota:'3',fromWord:a,toWord:b},...extra}};
}
const self=(id,day,rating)=>({id:'self_'+id,studentId:'child',type:'practice',createdAt:day+'T11:00:00Z',payload:{surah:'الملك',retrieval:{submissionId:id,rating}}});
const teacher=(id,day,rating=3,extra={})=>({id:'teacher_'+id,studentId:'child',type:'review',createdAt:day+'T12:00:00Z',payload:{submissionId:id,result:'approved',note:'',scheduleMode:'adaptive-v1',criteria:{recall:rating},...extra}});
const state=events=>({students:[{id:'child',name:'اختبار',age:8,level:'foundation',reviewLines:6,reviewLimit:3}],activeStudentId:'child',events,imports:[]});
const plan=st=>S.plans(st,'child',data);
function checkPartition(plans,expected){
 const seen=new Set();
 for(const p of plans.filter(p=>p.automatic))for(let n=p.ledger.fromWord;n<=p.ledger.toWord;n++){assert.equal(seen.has(n),false,'duplicate word '+n);seen.add(n);}
 assert.deepEqual([...seen].sort((a,b)=>a-b),[...expected].sort((a,b)=>a-b));
}
const interval=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);

test('shrinking a target preserves older word history and only advances the recalled subset',()=>{
 const st=state([submission('wide','2026-10-01',77705,77724),submission('small','2026-10-02',77705,77714),self('small','2026-10-02','easy')]);
 const before=JSON.stringify(st),ps=plan(st);
 checkPartition(ps,interval(77705,77724));
 assert.equal(ps.find(p=>p.ledger.fromWord===77705).due,'2026-10-05');
 assert.equal(ps.find(p=>p.ledger.fromWord===77715).due,'2026-10-02');
 assert.ok(ps.every(p=>p.firstDay==='2026-10-01'));
 assert.equal(JSON.stringify(st),before);
});
test('expanding a target gives new words their own age and never borrows older evidence',()=>{
 const st=state([submission('old','2026-10-01',77705,77714),submission('wide','2026-10-02',77705,77724),self('wide','2026-10-02','easy')]);
 const ps=plan(st);checkPartition(ps,interval(77705,77724));
 assert.equal(ps.find(p=>p.ledger.fromWord===77715).firstDay,'2026-10-02');
 assert.equal(ps.find(p=>p.ledger.fromWord===77715).stage,0);
 assert.equal(ps.find(p=>p.ledger.fromWord===77705).stage,1);
});
test('partially overlapping targets preserve every tail without duplicating the intersection',()=>{
 const ps=plan(state([submission('left','2026-10-01',77705,77724),submission('right','2026-10-02',77715,77734)]));
 checkPartition(ps,interval(77705,77734));
 // build 29 (cold review of build 28, ع3): neighbouring pieces with the same schedule are one piece; pieces that differ stay apart
 const auto=ps.filter(p=>p.automatic).sort((a,b)=>a.ledger.fromWord-b.ledger.fromWord);assert.ok(auto.length>=1&&auto.length<=3);
 for(let i=1;i<auto.length;i++)if(auto[i-1].ledger.toWord+1===auto[i].ledger.fromWord)assert.notEqual(auto[i-1].due+'|'+auto[i-1].stage,auto[i].due+'|'+auto[i].stage);
});
test('gaps stay unknown and foreign students never contribute evidence',()=>{
 const other=submission('foreign','2026-09-01',77705,77734);other.studentId='other';
 const ps=plan(state([submission('a','2026-10-01',77705,77709),submission('b','2026-10-02',77720,77724),other]));
 checkPartition(ps,[...interval(77705,77709),...interval(77720,77724)]);
 assert.ok(ps.every(p=>p.firstDay>='2026-10-01'));
});
test('edition identity is never silently converted into the current word map',()=>{
 const event=submission('old-edition','2026-10-01',77705,77724);event.payload.study.edition='other-edition';
 const ps=plan(state([event]));assert.equal(ps.length,1);assert.equal(ps[0].ledger,undefined);assert.equal(ps[0].submission.payload.study.edition,'other-edition');
});
test('teacher appointments reserve their original range while the uncovered tail remains automatic',()=>{
 const st=state([submission('manual','2026-10-01',77705,77714),teacher('manual','2026-10-01',3,{scheduleMode:'manual',nextDate:'2026-10-30'}),submission('wider','2026-10-02',77705,77724)]);
 const ps=plan(st),manual=ps.find(p=>!p.automatic);
 assert.equal(manual.due,'2026-10-30');assert.equal(manual.submission.payload.study.toWord,77714);
 checkPartition(ps,interval(77715,77724));
});
test('automatic long targets fit the source-line capacity without altering their recordings',()=>{
 const bound=M.plan(data,67,1,30,'pages2');
 const original=submission('long','2026-10-01',bound.fromWord,bound.toWord,{study:bound}),st=state([original]);
 const ps=plan(st),coverage=C.createCoverage(data);
 assert.ok(ps.length>1);checkPartition(ps,interval(bound.fromWord,bound.toWord));
 for(const p of ps){assert.ok(coverage(p.submission.payload).lines.size<=6);M.validateStudy(data,p.submission.payload.study,67,p.submission.payload.fromAyah,p.submission.payload.toAyah);const ctx=L.reviewContext(p,st.students[0]);RQ.validateEvent(submission('attempt','2026-10-02',ctx.assignment.study.fromWord,ctx.assignment.study.toWord,{...ctx.assignment,kind:ctx.kind}));}
 assert.equal(original.payload.study.toWord,bound.toWord);
});
test('a partial review updates only its words, and the next projection remains open',()=>{
 const st=state([submission('wide','2026-10-01',77705,77724)]),first=plan(st)[0],ctx=L.reviewContext(first,st.students[0]);
 st.events.push(submission('reviewed','2026-10-02',77705,77714,{reviewOf:ctx.assignment.reviewOf}),self('reviewed','2026-10-02','easy'));
 const ps=plan(st);checkPartition(ps,interval(77705,77724));
 assert.equal(ps.find(p=>p.ledger.fromWord===77715).due,'2026-10-02');
 assert.equal(ps.find(p=>p.ledger.fromWord===77705).due,'2026-10-05');
 const queue=L.reviewQueue(ps,st.events,'child');assert.ok(queue.every(p=>!p.attempt));
});
test('teacher correction replaces self report across overlapping evidence without inventing successes',()=>{
 const st=state([submission('a','2026-10-01',77705,77724),submission('b','2026-10-02',77705,77714),self('b','2026-10-02','easy'),teacher('b','2026-10-03',1)]);
 const p=plan(st).find(p=>p.ledger.fromWord===77705);assert.equal(p.stage,0);assert.equal(p.due,'2026-10-03');
});
test('ledger is deterministic under import reordering and survives file exchange',()=>{
 const st=state([submission('a','2026-10-01',77705,77724),submission('b','2026-10-02',77715,77734),self('b','2026-10-02','easy')]);
 const pack=RQ.buildPack(st,'backup',null,'ledger_backup','2026-10-03T00:00:00Z');
 const restored=RQ.previewMerge(RQ.migrate(),JSON.parse(JSON.stringify(pack))).next;
 assert.deepEqual(plan(restored),plan(st));assert.deepEqual(plan({...st,events:[...st.events].reverse()}),plan(st));
 assert.equal(pack.events.some(e=>e.id.startsWith('auto_')),false);
});
test('six months of changed quotas, absence and mixed recall retain a disjoint complete ledger',()=>{
 const st=state([]),expected=new Set();let index=0;
 for(let day=0;day<180;day++){
  if(day%7===0||day>=60&&day<78)continue;
  const when=S.plus('2026-01-01',day),a=77705+(day*13)%220,b=Math.min(78050,a+[8,20,45,80][day%4]);
  const e=submission('s'+index++,when,a,b);st.events.push(e,self(e.id,when,['again','effort','easy'][day%3]));
  for(let n=a;n<=b;n++)expected.add(n);
  if(day%19===0)st.events.push(teacher(e.id,when,3));
  if(day%15===0){st.students[0].reviewLines=[6,10,15,30][day%4];checkPartition(plan(st),expected);}
 }
 const before=JSON.stringify(st),ps=plan(st);checkPartition(ps,expected);assert.equal(JSON.stringify(st),before);
 assert.ok(ps.every(p=>p.stage<=2||p.ledger.evidenceIds.some(id=>st.events.some(e=>e.type==='review'&&e.payload.submissionId===id))));
});
test('teacher word marks split the marked ayah into its own segment that returns sooner, while the rest keeps its interval',()=>{
 const a=M.plan(data,67,1,3,'3'),mark=data.words.find(w=>w[1]===67&&w[2]===2&&!M.isMarker(w))[0];
 const st=state([submission('s1','2026-10-01',a.fromWord,a.toWord),teacher('s1','2026-10-01',3),submission('s2','2026-10-02',a.fromWord,a.toWord),teacher('s2','2026-10-02',3,{marks:[mark]})]);
 const plans=plan(st).filter(p=>p.automatic);
 checkPartition(plans,interval(a.fromWord,a.toWord));
 const marked=plans.find(p=>p.ledger.fromWord<=mark&&p.ledger.toWord>=mark),others=plans.filter(p=>p!==marked);
 assert.ok(marked,'marked ayah has its own segment');assert.equal(marked.submission.payload.fromAyah,2);assert.equal(marked.submission.payload.toAyah,2);
 assert.equal(marked.due,'2026-10-03');
 assert.ok(others.length>=1);for(const o of others)assert.ok(o.due>marked.due,'unmarked segments wait longer: '+o.due);
 const clean=plan(state([submission('s1','2026-10-01',a.fromWord,a.toWord),teacher('s1','2026-10-01',3),submission('s2','2026-10-02',a.fromWord,a.toWord),teacher('s2','2026-10-02',3)])).filter(p=>p.automatic);
 assert.equal(clean.length,1);assert.equal(clean[0].due,others[0].due);
});
