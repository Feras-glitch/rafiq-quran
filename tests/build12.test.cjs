// Build 12 (owner, 10 Nov 2026): «السرد دائمًا في جلسة واحدة، لذلك اسمه سرد. سورة، ربع، حزب، جزء: كلٌّ منها يُسرد في جلسة واحدة».
// Every test here fails on build 11 (de4cf6a).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {decl}=require('./source.cjs');
const M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),data=require('../dist/data/mushaf.json');
const read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8'),sid='c'.repeat(32),fam='f'.repeat(32),S=RQ.surahs,units=M.sardUnits(S),unit=id=>units.find(u=>u.id===id);
let n=0;const id=()=>(++n).toString(16).padStart(32,'0');
const take=(u,session,i,x={})=>{const seg=u.segments[i],s=S.find(z=>z.id===seg.surah),whole=seg.from===1&&seg.to===s.count;return {id:id(),type:'submission',studentId:sid,createdAt:'2026-11-10T10:00:00.000Z',payload:{surah:s.name,fromAyah:seg.from,toAyah:seg.to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',purpose:whole?'surah-recital':'sard',study:M.plan(data,s.id,seg.from,seg.to,whole?'surah':'pages2'),witnessed:true,retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},sard:{unit:u.id,session,part:i,of:u.segments.length},...x}};};
const heard=(sub,recall=3)=>({id:id(),type:'review',studentId:sid,createdAt:'2026-11-10T12:00:00.000Z',payload:{submissionId:sub.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall},recallEvidence:'observed-first',by:'family',familyJudgement:recall===3?'by-heart':'little-help',familyAccount:fam}});
const status=(evs,uid)=>{const look=i=>evs.filter(e=>e.type==='review'&&e.payload.submissionId===i).at(-1)||null;return M.sardStatus(units,S,evs,sid,look).find(u=>u.id===uid);};
const session=(u,sess,recall=3)=>{const subs=u.segments.map((_,i)=>take(u,sess,i));return [...subs,...subs.map(s=>heard(s,recall))];};

test('the units: two juz\', four hizbs, sixteen quarters; the quarters that begin inside a surah are where the mushaf carries ۞',()=>{
  assert.deepEqual([units.filter(u=>u.kind==='juz').length,units.filter(u=>u.kind==='hizb').length,units.filter(u=>u.kind==='rub').length],[2,4,16]);
  const marks=data.words.filter(w=>String(w[4]).includes('۞')).map(w=>w[1]+':'+w[2]);assert.deepEqual(M.QUARTERS.filter(q=>q[1]>1).map(q=>q.join(':')),marks);assert.equal(marks.length,4);
  assert.deepEqual([unit('juz:29').from,unit('juz:29').to,unit('juz:30').from,unit('juz:30').to],[[67,1],[77,50],[78,1],[114,6]]);
  assert.deepEqual(units.filter(u=>u.kind==='hizb').map(u=>[u.number,u.from,u.to]),[[57,[67,1],[71,28]],[58,[72,1],[77,50]],[59,[78,1],[86,17]],[60,[87,1],[114,6]]]);
  assert.deepEqual(unit('rub:240').segments.slice(0,2),[{surah:100,from:9,to:11},{surah:101,from:1,to:11}]);assert.equal(unit('rub:240').segments.length,15);assert.deepEqual(unit('rub:239').to,[100,8]);
  // every ayah of a juz' is in exactly one quarter, one hizb
  const ayat=list=>list.flatMap(u=>u.segments.flatMap(s=>Array.from({length:s.to-s.from+1},(_,k)=>s.surah+':'+(s.from+k))));
  for(const j of [29,30]){const whole=ayat([unit('juz:'+j)]),q=ayat(units.filter(u=>u.kind==='rub'&&u.juz===j)),h=ayat(units.filter(u=>u.kind==='hizb'&&u.juz===j));assert.deepEqual(q,whole);assert.deepEqual(h,whole);assert.equal(new Set(whole).size,whole.length);}
  for(const u of units)for(const s of u.segments){const z=S.find(x=>x.id===s.surah);M.validateStudy(data,M.plan(data,s.surah,s.from,s.to,s.from===1&&s.to===z.count?'surah':'pages2'),s.surah,s.from,s.to);}});
test('a sard is one session: every part recited in it, each judged from memory by whoever heard it',()=>{
  const u=unit('rub:236');assert.equal(u.segments.length,3);
  assert.equal(status(session(u,'a'.repeat(32)),u.id).established.session,'a'.repeat(32));
  const two=[...session(u,'a'.repeat(32)).filter(e=>!(e.type==='submission'&&e.payload.sard.part===2)),...session(u,'b'.repeat(32)).filter(e=>e.type==='review'||e.payload.sard.part===2)];
  assert.equal(status(two,u.id).established,null,'two sittings that cover it between them are not a sard');
  const missing=session(u,'a'.repeat(32)).filter(e=>!(e.type==='submission'&&e.payload.sard.part===1));assert.equal(status(missing,u.id).established,null);assert.equal(status(missing,u.id).waiting,false);
  const helped=session(u,'a'.repeat(32));helped.find(e=>e.type==='review').payload.criteria.recall=2;assert.equal(status(helped,u.id).established,null,'help in one part: not a sard');
  const unjudged=session(u,'a'.repeat(32)).filter(e=>e.type==='submission');assert.equal(status(unjudged,u.id).established,null);assert.equal(status(unjudged,u.id).waiting,true);
  const alone=session(u,'a'.repeat(32));for(const e of alone)if(e.type==='submission')delete e.payload.witnessed;assert.equal(status(alone,u.id).established,null,'recordings not made before a person');
  const onRecording=session(u,'a'.repeat(32));for(const e of onRecording)if(e.type==='review')e.payload.recallEvidence='cold-recording';assert.equal(status(onRecording,u.id).established,null,'judged on the recording, not heard');
  const other=session(u,'a'.repeat(32));for(const e of other)e.studentId='d'.repeat(32);assert.equal(status(other,u.id).established,null);
  // a quarter recited does not recite its hizb, nor a hizb its juz'
  const q=session(u,'a'.repeat(32));assert.equal(status(q,'hizb:59').established,null);assert.equal(status(q,'juz:30').established,null);
  const h=unit('hizb:59'),hs=session(h,'e'.repeat(32));assert.ok(status(hs,'hizb:59').established);assert.equal(status(hs,'juz:30').established,null);assert.equal(status(hs,'rub:236').established,null);});
test('the whole surahs of a sard are direct recitals of their own: their memorization is established by it',()=>{
  const u=unit('rub:240'),evs=session(u,'a'.repeat(32)),look=i=>evs.filter(e=>e.type==='review'&&e.payload.submissionId===i).at(-1)||null;
  const done=M.completedSurahs(data,S,evs,sid,look);assert.deepEqual(done.map(d=>d.surah.id),[101,102,103,104,105,106,107,108,109,110,111,112,113,114]);assert.ok(done.every(d=>d.status==='memorized'&&d.memory.level==='established'));});
test('the record of a part: marked, bound to its session and place, valid only on a direct recital',()=>{
  const u=unit('rub:240'),ok=take(u,'a'.repeat(32),0),whole=take(u,'a'.repeat(32),1);RQ.validateEvent(ok);RQ.validateEvent(whole);assert.equal(ok.payload.purpose,'sard');assert.equal(whole.payload.purpose,'surah-recital');
  const bad=x=>()=>RQ.validateEvent(take(u,'a'.repeat(32),0,x));
  assert.throws(bad({witnessed:undefined}),/السرد/);assert.throws(bad({sard:{unit:'page:3',session:'a'.repeat(32),part:0,of:15}}),/السرد/);assert.throws(bad({sard:{unit:u.id,session:'a'.repeat(32),part:15,of:15}}),/السرد/);
  assert.throws(bad({sard:{unit:u.id,session:'a'.repeat(32),part:0,of:41}}),/السرد/);assert.throws(bad({sard:{unit:u.id,session:'<x>',part:0,of:15}}),/السرد/);assert.throws(bad({sard:undefined}),/مقطع السرد/,'the purpose «sard» needs its session');
  assert.throws(bad({sard:{unit:u.id,session:'a'.repeat(32),part:0,of:15,extra:1}}),/السرد/);assert.throws(bad({purpose:undefined}),/السرد/);
  assert.throws(()=>RQ.validateEvent({...heard(ok),payload:{...heard(ok).payload,sard:ok.payload.sard}}),/السرد/,'only a recording');});
test('the live page: the parts follow one another in the same sitting, one judgement is written on them all, a sitting that stops is not a sard',()=>{
  const l=read('live-recital.js'),d=decl(l,'function liveDraftReady(');
  assert.match(d,/live\.sard\.subs\.push\(e\.id\);/);assert.match(d,/live\.sard\.index\+\+;/);assert.match(d,/await startRecording\(live\.ctx\);/);assert.match(d,/live\.phase = 'sard-judge';/);
  assert.match(d,/if \(live\.sard\) \{\s*live\.sard = null;\s*toast\('انقطع السرد\./);
  assert.match(l,/const sard = opt\.unit \? \{ unit: opt\.unit, session: uid\(\), index: 0, subs: \[\] \} : null;/);
  assert.match(l,/for \(const id of live\.sard\.subs\)\s*await addFamilyJudgement\(id, b\.dataset\.judgement, b\.dataset\.recitation, \{ relay: x\.relay, heardBy: x\.heardBy \}\);/);
  assert.match(l,/e\.stopImmediatePropagation\(\);/);assert.match(decl(l,'function sardContext('),/sard: \{ unit: u\.id, session, part: i, of: u\.segments\.length \}/);
  assert.match(l,/sardUnitsNow\(sid\)\.filter\(u => !u\.established\)/);
  const j=read('journey.js');assert.match(j,/function sardCardMarkup\(/);assert.match(j,/محفوظ، سُرد كاملًا/);assert.match(read('app.js'),/sardCardMarkup\(\)/);});
