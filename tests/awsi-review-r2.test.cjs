// Review of 69432b3 (10 Nov 2026), owner decisions: N-A20-01 — the approval belongs to the child's segmentation it was made from (by content: the same
// segmentation saved again keeps it, a different one waits for the adults); N-A11-01 — a backup with an Awsi key the app does not write is refused.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {smart,decl,between,squash}=require('./source.cjs'); // review 1.0: the source is formatted; source text is compared without whitespace
const R=require('../dist/reciter-timing-core.js'),SG=require('../dist/segment-core.js'),RQ=require('../dist/core.js'),S=require('../dist/storage.js'),T=require('../dist/trust-core.js'),X=require('../dist/backup-stream-core.js'),{storage}=require('./storage-memory.cjs');
const mushaf=JSON.parse(fs.readFileSync('dist/data/mushaf.json','utf8')),manifest=SG.validate(JSON.parse(fs.readFileSync('dist/data/awsi-ayah-segments.json','utf8')),RQ.surahs,mushaf);
const s=112,a=1,r=manifest.surahs[s],clip=r.verses.find(v=>v[0]===a),words=R.wordsOf(mushaf,s,a);
const base=segments=>({format:R.FORMAT,version:1,reciter:'awsi-surah',edition:mushaf.metadata.edition,surah:s,ayah:a,audioMd5:r.md5,audioBytes:r.bytes,segments});
const even=()=>{const step=Math.floor((clip[2]-clip[1])/words.length);return words.map((w,i)=>[w[0],clip[1]+i*step,i+1===words.length?clip[2]:clip[1]+(i+1)*step]);};
const kid=(id,name)=>({id,name,age:8,level:'foundation'}),password='عبارة-مرور-طويلة',date='2026-11-10T00:00:00.000Z';
const draft=(segments,createdAt=date)=>R.validateChild({...base(segments),origin:'child',studentId:'kid_a',createdAt},mushaf,manifest);
const approve=(src,segments=src)=>R.validate({...base(segments),origin:'child-approved',by:'kid_a',approvedAt:date,corrected:JSON.stringify(segments)!==JSON.stringify(src),source:src},mushaf,manifest);

test('N-A20-01: the approval names the child\'s segmentation it was made from; a different one saved later is not approved',()=>{
  const S1=even(),S2=R.nudge(S1,1,80,clip),shared=approve(S1);
  assert.deepEqual(shared.source,S1);assert.equal(R.approvalOf(shared,draft(S1)),'approved');
  assert.equal(R.approvalOf(shared,draft(S2,'2026-11-11T00:00:00.000Z')),'earlier','his earlier segmentation is the approved one; this one waits');
  assert.equal(R.approvalOf(shared,draft(S1,'2026-11-12T00:00:00.000Z')),'approved','the same segmentation saved again keeps the approval (owner: by content)');
  assert.equal(R.approvalOf(shared,{...draft(S1),studentId:'kid_b'}),null);assert.equal(R.approvalOf(R.validate({...base(S1),origin:'adult-manual'},mushaf,manifest),draft(S1)),null);});
test('N-A20-01: an adult\'s correction stays apart from the child\'s segmentation, and the child\'s draft stays approved',()=>{
  const S1=even(),fixed=R.nudge(S1,2,-50,clip),shared=approve(S1,fixed);
  assert.equal(shared.corrected,true);assert.deepEqual(shared.segments,fixed);assert.deepEqual(shared.source,S1);assert.equal(R.approvalOf(shared,draft(S1)),'approved');
  assert.equal(R.approvalOf(shared,draft(fixed)),'earlier','matching the corrected timing is not the segmentation that was approved');});
test('N-A20-01: a malformed source, or one that disagrees with «corrected», is refused; a row approved before (no source) approves no draft',()=>{
  const S1=even(),ok={...base(S1),origin:'child-approved',by:'kid_a',approvedAt:date,corrected:false,source:S1};
  assert.throws(()=>R.validate({...ok,corrected:true},mushaf,manifest),/اعتماد/);assert.throws(()=>R.validate({...ok,source:S1.slice(1)},mushaf,manifest),/اعتماد/);
  assert.throws(()=>R.validate({...ok,source:S1.map(x=>[x[0],x[1],x[1]])},mushaf,manifest),/اعتماد/);assert.throws(()=>R.validate({...ok,source:'x'},mushaf,manifest),/اعتماد/);
  const legacy=R.validate({...ok,source:undefined},mushaf,manifest);assert.equal('source' in legacy,false);assert.equal(R.approvalOf(legacy,draft(S1)),'earlier');});

function extract(name,ctx){const text=fs.readFileSync('dist/reciter-timing.js','utf8'),i=text.indexOf('async function '+name+'('),j=text.indexOf('\nasync function ',i+1);return vm.runInNewContext(text.slice(i,j)+'\n;'+name,ctx);}
test('N-A20-01: the child\'s list and the adults\' list show the three states from the real list functions',async()=>{
  const S1=even(),S2=R.nudge(S1,1,80,clip),shared=approve(S1),students=[kid('kid_a','أحمد')];
  const child=async rows=>{const box={isConnected:true,classList:{remove(){}},querySelectorAll:()=>[],innerHTML:''};await extract('childAwsiList',{RQReciterTiming:R,state:{activeStudentId:'kid_a'},$:()=>box,awsiManifest:async()=>manifest,awsiChildRows:async()=>rows,awsiSharedOf:async()=>shared,esc:String,arabicDigits:String,surahs:RQ.surahs})();return box.innerHTML;};
  smart(await child([draft(S1)]),/✓ اعتمدها الكبار/);const later=await child([draft(S2)]);assert.ok(!later.includes('✓ اعتمدها الكبار'));smart(later,/نسختك السابقة معتمدة؛ الجديدة تنتظر الكبار/);
  const text=fs.readFileSync('dist/reciter-timing.js','utf8');smart(text,/mine=RQReciterTiming\.approvalOf\(sh,v\)/,'the adults\' list asks the same question');smart(text,/source:fromChild\.segments/,'the approval keeps the child\'s segmentation');});

const io=db=>({readEvent:id=>S.readEvent(db,id),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
async function exportBytes(db){const src=await S.backupSource(db),state=await S.read(db),chunks=[];for await(const c of X.produce({password,setId:'set_r2',createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,io:io(db)}))chunks.push(c);return Buffer.concat(chunks);}
const streamOf=bytes=>new ReadableStream({start(c){c.enqueue(new Uint8Array(bytes));c.close();}});
async function restore(db,bytes){const state=await S.read(db),src=await S.backupSource(db);const {summary}=await X.read({readable:streamOf(bytes),password,state,io:io(db),mushaf,trust:T,stageId:'rb',reciter:manifest});await S.commitStaged(db,{setId:'rb',expected:src.mark,moves:summary.moves,build:X.plan(summary,{profileUpdates:[],fresh:true,activeStudentId:state.activeStudentId})});return summary;}
const fresh=()=>storage([{key:'state',value:RQ.migrate({students:[kid('auto','طالب')],activeStudentId:'auto',events:[]})}]);
test('N-A20-01: the approval\'s source travels in the backup and still approves the same draft after restore',async()=>{
  const S1=even(),shared=approve(S1,R.nudge(S1,2,-50,clip)),mine=draft(S1);
  const db=storage([{key:'state',value:RQ.migrate({students:[kid('kid_a','أحمد')],activeStudentId:'kid_a',events:[]})},{key:R.key(s,a),value:shared},{key:R.childKey('kid_a',s,a),value:mine}]);
  const target=fresh();await restore(target,await exportBytes(db));const got=target.saved.get(R.key(s,a));assert.deepEqual(got.source,S1);assert.equal(got.corrected,true);assert.equal(R.approvalOf(got,target.saved.get(R.childKey('kid_a',s,a))),'approved');});

test('N-A11-01: only the keys the app writes are read: leading zeros and other spellings of the same row are refused',()=>{
  const v=R.validate(base(even()),mushaf,manifest),c=draft(even());
  for(const k of ['reciter-word-timing:awsi-surah:112:01','reciter-word-timing:awsi-surah:0112:1','reciter-word-timing:awsi-surah:112:0','reciter-word-timing:awsi-surah:112:1 ','reciter-word-timing:awsi-surah:+112:1'])
   {assert.equal(R.parseKey(k),null,k);assert.throws(()=>R.checkRow(k,v,mushaf,manifest),/مفتاح/,k);}
  for(const k of ['awsi-child:kid_a:112:01','awsi-child:kid_a:0112:1'])assert.throws(()=>R.checkRow(k,c,mushaf,manifest),/مفتاح/,k);
  assert.deepEqual(R.parseKey(R.key(112,1)),{kind:'shared',surah:112,ayah:1});assert.equal(R.checkRow(R.childKey('kid_a',112,1),c,mushaf,manifest).studentId,'kid_a');});
async function sessionWith(rows){const st=RQ.migrate({students:[kid('kid_a','x')],events:[]}),writes=new Map(),session=X.session({state:st,io:{readSide:async()=>undefined,stage:async(k,v)=>writes.set(k,v)},mushaf,reciter:manifest,trust:T,setId:'alias_r2'});
  await session.take({t:'meta',v:{packageId:'alias_r2',createdAt:date,students:st.students,imports:[],timingEvents:[]}});for(const row of rows)await session.take({t:'awsi',v:row});await session.take({t:'end',v:{records:rows.length+1,counts:{event:0,draft:0,timing:0,voice:0,awsi:rows.length}}});await session.finish();return writes;}
test('N-A11-01: the restore refuses a file whose Awsi row sits under another spelling of a key — alone, beside the real key, or a child\'s draft',async()=>{
  const v=R.validate(base(even()),mushaf,manifest),c=draft(even());
  await assert.rejects(sessionWith([{key:'reciter-word-timing:awsi-surah:112:01',value:v}]),/مفتاح/);
  await assert.rejects(sessionWith([{key:R.key(112,1),value:v},{key:'reciter-word-timing:awsi-surah:112:01',value:v}]),/مفتاح/);
  await assert.rejects(sessionWith([{key:'awsi-child:kid_a:112:01',value:c}]),/مفتاح/);
  const ok=await sessionWith([{key:R.key(112,1),value:v},{key:R.childKey('kid_a',112,1),value:c}]);assert.deepEqual([...ok.values()].map(x=>x.key).sort(),[R.childKey('kid_a',112,1),R.key(112,1)].sort());});
