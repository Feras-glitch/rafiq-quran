// 1.0 (A13): the streaming backup between two clean installs, merge with existing data, tampering, cancellation, concurrency and commit failure.
const {test}=require('node:test'),assert=require('node:assert/strict'),RQ=require('../dist/core.js'),M=require('../dist/manual-timing-core.js'),S=require('../dist/storage.js'),T=require('../dist/trust-core.js'),X=require('../dist/backup-stream-core.js'),{storage}=require('./storage-memory.cjs'),mushaf=require('../dist/data/mushaf.json');
const date='2026-10-30T00:00:00.000Z',audio='data:audio/wav;base64,AAAA',password='عبارة-مرور-طويلة';
const kid=(id,name)=>({id,name,age:8,level:'foundation'});
const sub=(id,sid,a=audio)=>({id,studentId:sid,type:'submission',createdAt:date,payload:{surah:'الإخلاص',range:'١–٤',note:'',fromAyah:1,toAyah:4,kind:'memorization',audio:a}});
function timingFor(ev){const d=M.describe([ev],ev.studentId,'submission',ev.id,mushaf,RQ.surahs);d.target={...d.target,...M.fingerprint(new Uint8Array([0,0,0]))};return {key:M.storageKey(d.target),value:{format:'rafiq-manual-timing',version:1,origin:'manual',target:d.target,durationMs:4000,segments:[[d.words[0][0],100,500]],revision:1}};}
const draftFor=(sid,ev)=>({key:'draft:'+sid,value:{id:'d'+sid,audio,context:{studentId:sid,studentName:'أحمد',assignment:(({audio,...rest})=>rest)(ev.payload),assignmentId:'',kind:'memorization',studyDay:'2026-10-21'},createdAt:date}});
const voice={key:'voice:praise-1',value:{format:'rafiq-voice-prompt',version:1,slot:'praise-1',audio:'data:audio/webm;base64,AAAA'}};
function source(){const a='kid_a',ea=sub('sa',a),eb=sub('sb',a),ta=timingFor(ea);const db=storage([{key:'state',value:RQ.migrate({students:[kid(a,'أحمد')],activeStudentId:a,events:[ea,eb]})},ta,draftFor(a,ea),voice]);return {db,a,ta};}
const clean=()=>storage([{key:'state',value:RQ.migrate({students:[kid('auto','طالب')],activeStudentId:'auto',events:[]})}]);
const io=db=>({readEvent:id=>S.readEvent(db,id),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
async function exportBytes(db,{pass=password,io:custom}={}){const src=await S.backupSource(db),state=await S.read(db),chunks=[];
  for await(const c of X.produce({password:pass,setId:'set_'+Math.random().toString(36).slice(2),createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,io:{...io(db),unchanged:async()=>{if((await S.backupSource(db)).mark!==src.mark)throw Error('changed');},...custom}}))chunks.push(c);
  return Buffer.concat(chunks);}
const streamOf=(bytes,size=4093)=>new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=size)c.enqueue(new Uint8Array(bytes.subarray(i,i+size)));c.close();}});
async function restore(db,bytes,{pass=password,profileUpdates=[],before=()=>{},stageId='r1',fresh=false}={}){const state=await S.read(db),src=await S.backupSource(db);
  try{const {summary}=await X.read({readable:streamOf(bytes),password:pass,state,io:io(db),mushaf,trust:T,stageId});await before();
    const out=await S.commitStaged(db,{setId:stageId,expected:src.mark,moves:summary.moves,build:X.plan(summary,{profileUpdates,fresh,activeStudentId:state.activeStudentId})});return {summary,out};}
  catch(e){await S.cleanupStaged(db,stageId);throw e;}}
const keys=db=>[...db.saved.keys()].filter(k=>k!=='state').sort();
const staged=db=>[...db.saved.keys()].filter(k=>k.startsWith('stage:'));

test('round trip between two clean installs: records, draft, timing and voice arrive; nothing is staged afterwards',async()=>{
  const {db,a,ta}=source(),bytes=await exportBytes(db),text=bytes.toString('utf8');
  assert.ok(!text.includes('الإخلاص')&&!text.includes(a),'records are encrypted');assert.equal(JSON.parse(text.split('\n')[0]).format,'rafiq-backup');
  const target=clean(),{summary}=await restore(target,bytes,{fresh:true});
  assert.deepEqual(summary.counts,{fresh:2,duplicate:0,drafts:1,timings:1,voices:1,voiceKept:0,damagedKept:0,awsi:0,awsiKept:0,witnessed:0/* build 15: a new count beside the others, nothing else changed */,pruned:0/* build 19: likewise */});
  const st=await S.read(target);assert.deepEqual(st.events.map(e=>e.id).sort(),['sa','sb']);assert.equal(st.activeStudentId,a,'switches to the restored child');assert.ok(st.students.some(s=>s.id==='auto'));
  assert.ok(target.saved.has(ta.key)&&target.saved.has('draft:'+a)&&target.saved.has('voice:praise-1'));assert.deepEqual(staged(target),[]);
  assert.ok(target.saved.has('event-view:sa'));assert.deepEqual((await S.readView(target)).events.map(e=>e.id).sort(),['sa','sb']);
  const again=await restore(target,bytes);assert.equal(again.summary.counts.fresh,0);assert.equal(again.summary.counts.duplicate,2);assert.equal(again.summary.counts.voiceKept,1);});

test('merge keeps what the second install already has; a different local draft stops the restore before anything changes',async()=>{
  const {db,a}=source(),bytes=await exportBytes(db),target=clean();
  await S.change(target,st=>({next:{...st,students:[...st.students,kid('mine','ليلى')],events:[...st.events,sub('local1','mine')]}}));
  await restore(target,bytes);const st=await S.read(target);assert.deepEqual(st.events.map(e=>e.id).sort(),['local1','sa','sb']);assert.ok(st.students.some(s=>s.id==='mine'));
  const other=clean();const odd={...draftFor(a,sub('sa',a)).value,id:'other'};other.saved.set('draft:'+a,odd);
  const before=JSON.stringify([...other.saved]);await assert.rejects(restore(other,bytes),/مسودة مختلفة/);assert.equal(JSON.stringify([...other.saved]),before,'nothing written, staging removed');});

test('wrong password, tampering, reorder, truncation, extra lines and an oversized line are refused; the device is unchanged',async()=>{
  const {db}=source(),bytes=await exportBytes(db),lines=bytes.toString('utf8').trimEnd().split('\n'),join=l=>Buffer.from(l.join('\n')+'\n');
  const cases=[[bytes,/عبارة المرور غير صحيحة/,'x'.repeat(16)],
    [join(lines.map((l,i)=>i===3?l.replace(/"c":"(.)/,(m,c)=>'"c":"'+(c==='A'?'B':'A')):l)),/تالف/],
    [join([lines[0],lines[1],lines[3],lines[2],...lines.slice(4)]),/تالف أو أُعيد ترتيبه/],
    [join(lines.slice(0,-1)),/ناقصة/],[join(lines.slice(0,-2).concat(lines.at(-1))),/أُعيد ترتيبه|تالف/],
    [join([...lines,lines.at(-1)]),/أُعيد ترتيبه|بعد نهاية/],[Buffer.from(lines[0]+'\n'+'x'.repeat(X.MAX_LINE+10)),/أطول من المسموح/],
    [Buffer.from('{"format":"rafiq-backup","version":2}\n'),/أحدث من هذا التطبيق/],[Buffer.from('PK\u0003\u0004'),/ليس نسخة احتياطية/]];
  for(const [file,error,pass] of cases){const target=clean(),before=JSON.stringify([...target.saved]);await assert.rejects(restore(target,file,{pass}),error);assert.equal(JSON.stringify([...target.saved]),before);}});

test('a record from another backup cannot be spliced in (bound to its set id and position)',async()=>{
  const {db}=source(),one=(await exportBytes(db)).toString('utf8').split('\n'),two=(await exportBytes(db)).toString('utf8').split('\n');
  const mixed=Buffer.from([one[0],one[1],two[2],...one.slice(3)].join('\n'));await assert.rejects(restore(clean(),mixed),/تالف/);});

test('concurrency: a record saved in another window after the preview stops the commit; nothing is overwritten and staging is cleaned',async()=>{
  const {db}=source(),bytes=await exportBytes(db),target=clean();
  await assert.rejects(restore(target,bytes,{before:()=>S.change(target,st=>({next:{...st,events:[...st.events,sub('late','auto')]}}))}),/تغيّرت بيانات الجهاز بعد المعاينة/);
  assert.deepEqual((await S.read(target)).events.map(e=>e.id),['late']);assert.deepEqual(staged(target),[]);
  const changed=clean();await assert.rejects(restore(changed,bytes,{before:()=>S.change(changed,st=>({next:{...st,students:[...st.students,kid('new','ب')]}}))}),/بعد المعاينة/);});

test('failure during the commit leaves the original data intact (one transaction); leftovers are removed by the next cleanup',async()=>{
  const {db}=source(),bytes=await exportBytes(db),target=clean(),before=JSON.stringify([...target.saved]),state=await S.read(target),src=await S.backupSource(target);
  const {summary}=await X.read({readable:streamOf(bytes),password,state,io:io(target),mushaf,trust:T,stageId:'r9'});assert.equal(staged(target).length,summary.moves.length);
  const moves=[...summary.moves];moves.splice(2,0,{stage:'stage:r9:missing',kind:'side',key:'voice:x'});
  await assert.rejects(S.commitStaged(target,{setId:'r9',expected:src.mark,moves,build:X.plan(summary)}),/انقطعت/);
  assert.deepEqual((await S.read(target)).events,[]);assert.equal(staged(target).length,summary.moves.length,'nothing moved');
  const wrapped=target.transaction;let calls=0;target.transaction=(...a)=>{const tx=wrapped(...a);const os=tx.objectStore;tx.objectStore=n=>{const st=os.call(tx,n);if(n==='events'){const add=st.add;st.add=v=>{if(++calls===2){const r={};queueMicrotask(()=>tx.abort());return r;}return add(v);};}return st;};return tx;};
  await assert.rejects(S.commitStaged(target,{setId:'r9',expected:src.mark,moves:summary.moves,build:X.plan(summary)}));target.transaction=wrapped;
  assert.deepEqual((await S.read(target)).events,[],'the first event did not commit alone');
  assert.equal(await S.cleanupStaged(target),summary.moves.length);assert.equal(JSON.stringify([...target.saved]),before);});

test('cancel while reading stops at the next record, before any commit',async()=>{
  const {db}=source(),bytes=await exportBytes(db),target=clean(),before=JSON.stringify([...target.saved]),controller=new AbortController(),state=await S.read(target);let n=0;
  await assert.rejects(X.read({readable:streamOf(bytes),password,state,io:{...io(target),stage:async(k,v)=>{if(++n===1)controller.abort();return S.stage(target,k,v);}},mushaf,trust:T,stageId:'rc',signal:controller.signal}),e=>e.name==='AbortError');
  await S.cleanupStaged(target,'rc');assert.equal(JSON.stringify([...target.saved]),before);});

test('export: a changed account during export aborts; a damaged row is left out and reported, and the file still restores',async()=>{
  const {db}=source();await assert.rejects(exportBytes(db,{io:{unchanged:async()=>{throw Error('تغيّرت')}}}),/تغيّرت/);
  const chunks=[];let report;const src=await S.backupSource(db),state=await S.read(db);
  for await(const c of X.produce({password,setId:'set_d',createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,io:{...io(db),readEvent:async id=>id==='sb'?{format:'rafiq-undecodable'}:S.readEvent(db,id)},onProgress:p=>{if(p.skipped)report=p.skipped;}}))chunks.push(c);
  assert.deepEqual(report,['sb']);const target=clean();await restore(target,Buffer.concat(chunks));assert.deepEqual((await S.read(target)).events.map(e=>e.id),['sa']);});

test('export is a stream: the producer yields one line at a time and never the whole file',async()=>{
  const big='data:audio/wav;base64,'+'A'.repeat(1024*1024),ids=[...Array(12)].map((_,i)=>'big'+i),db=storage([{key:'state',value:RQ.migrate({students:[kid('k','ب')],activeStudentId:'k',events:ids.map(id=>sub(id,'k',big))})}]);
  const src=await S.backupSource(db),state=await S.read(db);let max=0,count=0,total=0;
  for await(const c of X.produce({password,setId:'set_b',createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,io:io(db)})){max=Math.max(max,c.length);total+=c.length;count++;}
  assert.equal(count,1+1+12+1);assert.ok(max<1.5*1024*1024,'one record per chunk');assert.ok(total>12*1024*1024);});

test('a record for a child the backup does not list, or a timing that points nowhere, is refused',async()=>{
  const key=await X.deriveKey(password,new Uint8Array(16)),lines=[X.header({setId:'set_x',createdAt:date,app:'1.0',salt:new Uint8Array(16)})];
  const add=async(n,r)=>lines.push(await X.seal(key,'set_x',n,r));await add(1,{t:'meta',v:{packageId:'p1',createdAt:date,students:[kid('k','ب')],imports:[],timingEvents:[]}});await add(2,{t:'event',v:sub('e1','stranger')});await add(3,{t:'end',v:{records:2,counts:{event:1,draft:0,timing:0,voice:0}}});
  await assert.rejects(restore(clean(),Buffer.from(lines.join('\n'))),/غير مرتبط بطلاب النسخة/);});

test('the table base64 used for sealed rows, backup lines and native chunks matches the standard encoding at every length',()=>{const V=require('../dist/vault-core.js'),N=require('../dist/native-export-core.js'),crypto=require('node:crypto');
  for(const n of [0,1,2,3,4,5,6,7,8,9,10,11,12,13,31,32,33,65535,65536,65537,100003]){const bytes=new Uint8Array(crypto.randomBytes(n)),want=Buffer.from(bytes).toString('base64');assert.equal(X.b64(bytes),want,'stream '+n);if(n){assert.deepEqual(Buffer.from(X.unb64(want)),Buffer.from(bytes));}}
  return N.encodeChunk(new Uint8Array([1,2,3,250,251]),require('node:crypto').webcrypto).then(c=>assert.equal(c.base64,'AQID+vs='));});

test('concurrency on side rows: a draft or voice saved in another window after the preview makes the whole commit fail; nothing of the backup lands',async()=>{
  const {db,a}=source(),bytes=await exportBytes(db),target=clean(),state=await S.read(target),src=await S.backupSource(target);
  const {summary}=await X.read({readable:streamOf(bytes),password,state,io:io(target),mushaf,trust:T,stageId:'rs'});
  target.saved.set('voice:home',{...voice.value,slot:'home'});target.saved.set('voice:praise-1',{...voice.value,audio:'data:audio/webm;base64,BBBB'});
  await assert.rejects(S.commitStaged(target,{setId:'rs',expected:src.mark,moves:summary.moves,build:X.plan(summary)}),e=>e.name==='ConstraintError');
  assert.deepEqual((await S.read(target)).events,[]);assert.equal(target.saved.get('voice:praise-1').audio,'data:audio/webm;base64,BBBB','the other window\'s voice is kept');assert.ok(!target.saved.has('draft:'+a));});

test('export leaves out (and reports) a timing whose recording could not be read and a draft without its child, so the file still restores',async()=>{
  const {db,a,ta}=source();db.saved.set('draft:gone_child',{...draftFor(a,sub('sa',a)).value,context:{...draftFor(a,sub('sa',a)).value.context,studentId:'gone_child'}});
  const src=await S.backupSource(db),state=await S.read(db),chunks=[];let report;
  for await(const c of X.produce({password,setId:'set_t',createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,io:{...io(db),readEvent:async id=>id==='sa'?{format:'rafiq-undecodable'}:S.readEvent(db,id)},onProgress:p=>{if(p.skipped)report=p.skipped;}}))chunks.push(c);
  assert.deepEqual(report.sort(),['draft:gone_child','sa',ta.key].sort());const target=clean();const {summary}=await restore(target,Buffer.concat(chunks));
  assert.equal(summary.counts.timings,0);assert.deepEqual((await S.read(target)).events.map(e=>e.id),['sb']);});
