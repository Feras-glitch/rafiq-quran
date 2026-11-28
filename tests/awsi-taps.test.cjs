// 1.0 (9 Nov 2026 owner decisions): Awsi word timing by tapping each word, the child's own segmentation and its approval, A11 (Awsi rows in the backup),
// and the child's own choice of surah with the teacher task kept as a notice.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const R=require('../dist/reciter-timing-core.js'),SG=require('../dist/segment-core.js'),RQ=require('../dist/core.js'),J=require('../dist/journey-core.js'),S=require('../dist/storage.js'),T=require('../dist/trust-core.js'),X=require('../dist/backup-stream-core.js'),{storage}=require('./storage-memory.cjs');
const mushaf=JSON.parse(fs.readFileSync('dist/data/mushaf.json','utf8')),manifest=SG.validate(JSON.parse(fs.readFileSync('dist/data/awsi-ayah-segments.json','utf8')),RQ.surahs,mushaf);
const s=112,a=1,r=manifest.surahs[s],clip=r.verses.find(v=>v[0]===a),words=R.wordsOf(mushaf,s,a);
const base=segments=>({format:R.FORMAT,version:1,reciter:'awsi-surah',edition:mushaf.metadata.edition,surah:s,ayah:a,audioMd5:r.md5,audioBytes:r.bytes,segments});
const even=()=>{const step=Math.floor((clip[2]-clip[1])/words.length);return words.map((w,i)=>[w[0],clip[1]+i*step,i+1===words.length?clip[2]:clip[1]+(i+1)*step]);};
const tapsAt=(lag=0,rate=1)=>even().map(x=>[x[0],x[1]+Math.round(R.LATENCY_MS*rate)+lag]);

test('taps: each tap starts its word and ends the one before; the reaction time (× speed) is taken off',()=>{
  for(const rate of [1,0.75,0.5]){const out=R.fromTaps({words,taps:tapsAt(0,rate),clip,rate});assert.deepEqual(out.missing,[]);assert.deepEqual(out.segments,even().map((x,i,all)=>[x[0],Math.max(clip[1],x[1]),i+1<all.length?all[i+1][1]:clip[2]]));}
  const v=R.validate(base(R.fromTaps({words,taps:tapsAt(),clip}).segments),mushaf,manifest);assert.equal(v.origin,'adult-manual');});
test('taps: a missed word or a tap out of reading order gives no timing, and names the words; the latest tap of a word counts',()=>{
  const t=tapsAt();let out=R.fromTaps({words,taps:t.slice(0,-1),clip});assert.equal(out.segments,null);assert.deepEqual(out.missing,[words.at(-1)[0]]);
  out=R.fromTaps({words,taps:[...t,[words[1][0],clip[1]+1]],clip});assert.equal(out.segments,null);assert.deepEqual(out.disorder,[words[1][0]]);
  out=R.fromTaps({words,taps:[[words[1][0],clip[1]+1],...t],clip});assert.ok(out.segments,'a stray early tap is replaced by the later one');});
test('taps: with the loudness of the ayah, a boundary moves to the quiet stretch nearby and the stretch becomes the gap',()=>{
  const stepMs=10,len=Math.ceil((clip[2]-clip[1])/stepMs),values=new Array(len).fill(1),seg=even(),gapAt=seg[1][1]-clip[1]+60;for(let i=gapAt/stepMs;i<gapAt/stepMs+6;i++)values[Math.floor(i)]=0.01;
  const out=R.fromTaps({words,taps:tapsAt(),clip,env:{stepMs,values,offsetMs:clip[1]}});const b=out.segments;assert.ok(b[0][2]>=clip[1]+gapAt-10&&b[0][2]<=clip[1]+gapAt+10,JSON.stringify(b[0]));assert.ok(b[1][1]>b[0][2],'the pause is left between the words');
  const without=R.fromTaps({words,taps:tapsAt(),clip,env:{stepMs,values}});assert.notDeepEqual(without.segments[0],b[0],'the envelope offset is used');});
test('nudge moves a start and the end before it, never below the minimum word length or outside the clip',()=>{
  const seg=even(),n=R.nudge(seg,1,50,clip);assert.equal(n[1][1],seg[1][1]+50);assert.equal(n[0][2],seg[1][1]+50);
  const far=R.nudge(seg,1,-1e6,clip);assert.equal(far[1][1],seg[0][1]+R.MIN_WORD_MS);assert.equal(R.nudge(seg,0,-1e6,clip)[0][1],clip[1]);assert.deepEqual(seg,even(),'the input is not changed');});
test('a child segmentation is his draft under his key; approval makes it shared with his id; rows are checked against their keys',()=>{
  const child={...base(even()),origin:'child',studentId:'kid_a',createdAt:'2026-11-09T10:00:00.000Z'};
  assert.equal(R.checkRow(R.childKey('kid_a',s,a),child,mushaf,manifest).studentId,'kid_a');
  assert.throws(()=>R.checkRow(R.childKey('kid_b',s,a),child,mushaf,manifest),/مفتاحه/);assert.throws(()=>R.checkRow(R.childKey('kid_a',s,2),child,mushaf,manifest),/مفتاحه/);
  assert.throws(()=>R.checkRow(R.key(s,a),child,mushaf,manifest),'a child draft is never the shared timing');
  assert.throws(()=>R.validateChild({...child,origin:'adult-manual'},mushaf,manifest));
  const approved={...base(even()),origin:'child-approved',by:'kid_a',approvedAt:'2026-11-09T11:00:00.000Z',corrected:false};assert.equal(R.checkRow(R.key(s,a),approved,mushaf,manifest).by,'kid_a');
  assert.throws(()=>R.validate({...approved,by:'bad id!'},mushaf,manifest));assert.throws(()=>R.validate({...approved,corrected:'no'},mushaf,manifest));assert.throws(()=>R.validate({...base(even()),origin:'other'},mushaf,manifest));
  assert.deepEqual(R.compare(even(),even()),{close:words.length,total:words.length});});

const kid=(id,name)=>({id,name,age:8,level:'foundation'}),password='عبارة-مرور-طويلة',date='2026-11-09T00:00:00.000Z';
const io=db=>({readEvent:id=>S.readEvent(db,id),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
async function exportBytes(db){const src=await S.backupSource(db),state=await S.read(db),chunks=[];for await(const c of X.produce({password,setId:'set_awsi',createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,io:io(db)}))chunks.push(c);return Buffer.concat(chunks);}
const streamOf=bytes=>new ReadableStream({start(c){c.enqueue(new Uint8Array(bytes));c.close();}});
async function restore(db,bytes,reciter=manifest){const state=await S.read(db),src=await S.backupSource(db);const {summary}=await X.read({readable:streamOf(bytes),password,state,io:io(db),mushaf,trust:T,stageId:'ra',reciter});await S.commitStaged(db,{setId:'ra',expected:src.mark,moves:summary.moves,build:X.plan(summary,{profileUpdates:[],fresh:true,activeStudentId:state.activeStudentId})});return summary;}
test('A11: the shared Awsi timing and the children\'s segmentations travel in the backup and arrive checked',async()=>{
  const shared={key:R.key(s,a),value:{...base(even()),origin:'child-approved',by:'kid_a',approvedAt:date,corrected:true}},mine={key:R.childKey('kid_a',s,a),value:{...base(even()),origin:'child',studentId:'kid_a',createdAt:date}};
  const db=storage([{key:'state',value:RQ.migrate({students:[kid('kid_a','أحمد')],activeStudentId:'kid_a',events:[]})},shared,mine]);
  const bytes=await exportBytes(db);assert.ok(!bytes.toString('utf8').includes('kid_a'),'encrypted');
  const target=storage([{key:'state',value:RQ.migrate({students:[kid('auto','طالب')],activeStudentId:'auto',events:[]})}]);const summary=await restore(target,bytes);
  assert.equal(summary.counts.awsi,2);assert.deepEqual(target.saved.get(shared.key),R.validate(shared.value,mushaf,manifest));assert.deepEqual(target.saved.get(mine.key),R.validateChild(mine.value,mushaf,manifest));
  // a second restore finds them identical; a different local timing is kept
  const again=storage([{key:'state',value:RQ.migrate({students:[kid('auto','طالب')],activeStudentId:'auto',events:[]})},{key:R.key(s,a),value:R.validate(base(R.nudge(even(),1,40,clip)),mushaf,manifest)}]);const s2=await restore(again,bytes);assert.equal(s2.counts.awsiKept,1);assert.equal(again.saved.get(R.key(s,a)).origin,'adult-manual','the device\'s own timing is not replaced');
  await assert.rejects(restore(storage([{key:'state',value:RQ.migrate({students:[kid('auto','طالب')],activeStudentId:'auto',events:[]})}]),bytes,null),/العوسي/,'without the Awsi manifest the rows cannot be checked');});
test('A11: a tampered Awsi row (wrong key, wrong audio) is refused; children\'s segmentations are side rows of the account',async()=>{
  const bad={key:R.childKey('kid_a',s,2),value:{...base(even()),origin:'child',studentId:'kid_a',createdAt:date}};
  const db=storage([{key:'state',value:RQ.migrate({students:[kid('kid_a','أحمد')],activeStudentId:'kid_a',events:[]})},bad]);const bytes=await exportBytes(db);
  await assert.rejects(restore(storage([{key:'state',value:RQ.migrate({students:[kid('auto','طالب')],activeStudentId:'auto',events:[]})}]),bytes),/مفتاحه/);
  assert.ok(S.SIDE_PREFIXES.includes('awsi-child:'));});

const surahs=RQ.surahs,ts=(d)=>`2026-11-0${d}T10:00:00.000Z`;
test('the child\'s pick: it leads while unfinished; a newer teacher task wins; an unfinished older teacher task stays as a notice',()=>{
  const teacher={id:'t1',createdAt:ts(1),payload:{surah:'الملك',fromAyah:1,toAyah:30,kind:'memorization',range:'السورة كاملة'}},chosen={surah:112,fromAyah:3,at:ts(2),finished:false};
  let t=J.currentTask({last:teacher,lastFinished:false,isDone:()=>false,surahs,chosen});assert.equal(t.payload.surah,'الإخلاص');assert.equal(t.payload.fromAyah,3);assert.equal(t.id,'pick:112:3');assert.equal(t.chosen,true);assert.equal(t.teacherPending.id,'t1');
  t=J.currentTask({last:{...teacher,createdAt:ts(3)},lastFinished:false,isDone:()=>false,surahs,chosen});assert.equal(t.id,'t1','the teacher\'s newer task comes first');
  t=J.currentTask({last:teacher,lastFinished:true,isDone:id=>id===114,surahs,chosen});assert.equal(t.teacherPending,null);assert.equal(t.payload.surah,'الإخلاص');
  t=J.currentTask({last:null,lastFinished:true,isDone:id=>id===114,surahs,chosen:{...chosen,finished:true}});assert.equal(t.id,'auto:113','a finished pick returns to the path');
  assert.throws(()=>RQ.validateStudent({...kid('kid_a','أحمد'),chosenTask:{surah:2,fromAyah:1,at:ts(2)}}));assert.throws(()=>RQ.validateStudent({...kid('kid_a','أحمد'),chosenTask:{surah:112,fromAyah:9,at:ts(2)}}));RQ.validateStudent({...kid('kid_a','أحمد'),chosenTask:{surah:112,fromAyah:4,at:ts(2)}});});
