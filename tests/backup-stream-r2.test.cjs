// 1.0 r2: the independent re-check of 1.0 (N100-01, N100-02, N100-03). Real WebCrypto and a real ECDSA teacher identity; files made by 1.0 itself.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),RQ=require('../dist/core.js'),M=require('../dist/manual-timing-core.js'),S=require('../dist/storage.js'),T=require('../dist/trust-core.js'),X=require('../dist/backup-stream-core.js'),{storage}=require('./storage-memory.cjs'),mushaf=require('../dist/data/mushaf.json');
const date='2026-10-30T12:00:00.000Z',pass='r2-backup-pass-123',childAudio='data:audio/wav;base64,AAAA',teacherAudio='data:audio/webm;base64,'+Buffer.alloc(3000,7).toString('base64');
const kid={id:'kid',name:'طفل',age:8,level:'foundation'};
const sub=(a=childAudio)=>({id:'sub',type:'submission',studentId:'kid',createdAt:date,payload:{surah:'الإخلاص',range:'١–٤',fromAyah:1,toAyah:4,note:'',kind:'memorization',audio:a}});
const review=(extra={})=>({id:'review',type:'review',studentId:'kid',createdAt:'2026-10-30T12:05:00.000Z',payload:{submissionId:'sub',result:'approved',note:'',nextDate:'',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',...extra}});
const io=db=>({readEvent:id=>S.readEvent(db,id),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
const db=(events,rows=[],students=[kid])=>storage([{key:'state',value:RQ.migrate({students,activeStudentId:students[0].id,events})},...rows]);
const clean=()=>db([],[],[{...kid,id:'local'}]);
async function exportFile(d){const state=await S.read(d),src=await S.backupSource(d),chunks=[];for await(const c of X.produce({password:pass,setId:'r2set',createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,io:io(d)}))chunks.push(c);return Buffer.concat(chunks);}
async function restore(d,file){const state=await S.readView(d)/* as the app: the light view, audio fields replaced */,src=await S.backupSource(d);try{const {summary}=await X.read({readable:new Blob([file]).stream(),password:pass,state,io:io(d),mushaf,trust:T,stageId:'r2'});await S.commitStaged(d,{setId:'r2',expected:src.mark,moves:summary.moves,build:X.plan(summary)});return summary;}catch(e){await S.cleanupStaged(d,'r2');throw e;}}
let identity;const teacher=async()=>identity||(identity=await T.unlockIdentity(await T.createIdentity('معلم اختبار',pass),pass));
function timingFor(events,kind,eventId,bytes=new Uint8Array([0,0,0])){const d=M.describe(events,'kid',kind,eventId,mushaf,RQ.surahs);d.target={...d.target,...M.fingerprint(bytes)};return {key:M.storageKey(d.target),value:{format:'rafiq-manual-timing',version:1,origin:'manual',target:d.target,durationMs:4000,segments:[[d.words[0][0],100,500]],revision:1}};}
const audioBytes=a=>new Uint8Array(Buffer.from(a.split(',')[1],'base64'));

test('N100-01: a signed judgement with the teacher\'s voice restores to a clean install and still verifies as valid',async()=>{
  const r=await T.signReview(review({teacherAudio}),sub(),await teacher());assert.equal((await T.verifyReview(r,sub())).status,'valid');
  const target=clean();await restore(target,await exportFile(db([sub(),r])));
  const back=await S.readEvent(target,'review');assert.equal((await T.verifyReview(back,await S.readEvent(target,'sub'))).status,'valid');assert.equal(back.payload.teacherAudio,teacherAudio);});

test('N100-01: a changed teacher voice, judgement or child recording is still refused, and nothing is restored',async()=>{
  const r=await T.signReview(review({teacherAudio}),sub(),await teacher());
  const cases=[[sub(),{...r,payload:{...r.payload,teacherAudio:'data:audio/webm;base64,'+Buffer.alloc(3000,8).toString('base64')}}],[sub(),{...r,payload:{...r.payload,note:'تغيير'}}],[sub('data:audio/wav;base64,AQAA'),r]];
  for(const events of cases){const target=clean();await assert.rejects(restore(target,await exportFile(db(events))),/توقيع تقييم أو تسجيله المرتبط لا يطابق المصدر/);assert.deepEqual((await S.read(target)).events,[]);assert.deepEqual(await S.stagedIds(target),[]);}});

test('N100-01: a signed judgement already on this device is verified on its full row when its recording arrives from the backup',async()=>{
  const r=await T.signReview(review({teacherAudio}),sub(),await teacher());
  const target=db([r]);await restore(target,await exportFile(db([sub()])));assert.equal((await S.read(target)).events.length,2);
  const bad=db([r]);await assert.rejects(restore(bad,await exportFile(db([sub('data:audio/wav;base64,AQAA')]))),/لا يطابق المصدر/);assert.deepEqual((await S.read(bad)).events.map(e=>e.id),['review']);});

test('N100-01: a judgement may not come before a recording in the file (its signature is checked as it passes)',async()=>{
  const key=await X.deriveKey(pass,new Uint8Array(16)),lines=[X.header({setId:'ord',createdAt:date,app:'1.0',salt:new Uint8Array(16)})];const add=async(n,r)=>lines.push(await X.seal(key,'ord',n,r));
  const r=await T.signReview(review(),sub(),await teacher());
  await add(1,{t:'meta',v:{packageId:'p_ord',createdAt:date,students:[kid],imports:[],timingEvents:[]}});await add(2,{t:'event',v:r});await add(3,{t:'event',v:sub('data:audio/wav;base64,AQAA')});await add(4,{t:'end',v:{records:3,counts:{event:2,draft:0,timing:0,voice:0}}});
  const target=clean();await assert.rejects(restore(target,Buffer.from(lines.join('\n'))),/ترتيب سجلات النسخة غير صالح/);assert.deepEqual((await S.read(target)).events,[]);});

test('N100-02: a word timing for the teacher\'s model alone restores to a clean install; its child recording is new in the same file',async()=>{
  const r=review({teacherAudio}),t=timingFor([sub(),r],'review','review',audioBytes(teacherAudio));
  const target=clean(),summary=await restore(target,await exportFile(db([sub(),r],[t])));assert.equal(summary.counts.timings,1);assert.ok(target.saved.has(t.key));});

test('N100-02: the same when the child recording is already on this device, and for a teacher\'s reference recording in an assignment',async()=>{
  const r=review({teacherAudio}),t=timingFor([sub(),r],'review','review',audioBytes(teacherAudio));
  const target=db([sub()]);const summary=await restore(target,await exportFile(db([sub(),r],[t])));assert.equal(summary.counts.timings,1);assert.equal(summary.counts.duplicate,1);
  const asg={id:'asg',type:'assignment',studentId:'kid',createdAt:date,payload:{surah:'الإخلاص',range:'١–٤',fromAyah:1,toAyah:4,note:'',kind:'memorization',referenceAudio:teacherAudio}},ta=timingFor([asg],'assignment','asg',audioBytes(teacherAudio));
  const t2=clean();assert.equal((await restore(t2,await exportFile(db([asg],[ta])))).counts.timings,1);});

test('N100-02: a teacher-model timing whose audio fingerprint, child or range does not match is refused',async()=>{
  const r=review({teacherAudio}),good=timingFor([sub(),r],'review','review',audioBytes(teacherAudio));
  const wrongPrint=timingFor([sub(),r],'review','review',new Uint8Array([1,2,3]));
  const wrongWord={...good,value:{...good.value,segments:[[1,100,500]]}};
  for(const t of [wrongPrint,wrongWord]){const target=clean();await assert.rejects(restore(target,await exportFile(db([sub(),r],[t]))));assert.deepEqual((await S.read(target)).events,[]);}});

// N100-03: the browser sink, run from the app file itself with a fake file system.
function sink(storageApi){let src=fs.readFileSync(__dirname+'/../dist/backup-stream.js','utf8');src=src.slice(src.indexOf('async function backupToFile('),src.indexOf('function isBackupFile('));
  const q={navigator:{storage:storageApi},BACKUP_EXPORT_FILE:'x.rqbackup',fmt:String,File:class{constructor(parts,name){this.parts=parts;this.name=name;this.size=parts.reduce((n,p)=>n+(p.byteLength??p.size),0);}}};vm.runInNewContext(src+';this.save=backupToFile;',q);return q.save;}
async function* pieces(n,size=1024*1024,state={}){for(let i=0;i<n;i++){state.produced=(state.produced||0)+1;yield new Uint8Array(size);}}
function opfs({failWriteAt=-1}={}){const st={written:0,removed:0,closed:false};const handle={createWritable:async()=>({write:async p=>{if(st.written++===failWriteAt)throw Object.assign(Error('disk'),{name:'QuotaExceededError'});},close:async()=>{st.closed=true;},abort:async()=>{}}),getFile:async()=>({size:st.written})};return {st,api:{getDirectory:async()=>({getFileHandle:async()=>handle,removeEntry:async()=>{st.removed++;}})}};}
test('N100-03: with the private file system, pieces go to disk one by one and nothing is held',async()=>{const o=opfs(),f=await sink(o.api)(pieces(10),'b.rqbackup');assert.equal(o.st.written,10);assert.ok(o.st.closed);assert.equal(f.parts.length,1,'the offered file wraps the disk file');});
test('N100-03: a full disk at open or during writing is reported, never moved to memory, and the partial file is removed',async()=>{
  await assert.rejects(sink({getDirectory:async()=>{throw Object.assign(Error('full'),{name:'QuotaExceededError'});}})(pieces(3),'b.rqbackup'),{name:'QuotaExceededError'});
  const o=opfs({failWriteAt:4});const state={};await assert.rejects(sink(o.api)(pieces(10,1024*1024,state),'b.rqbackup'),{name:'QuotaExceededError'});assert.equal(o.st.removed,1);assert.ok(state.produced<10,'the producer stops');});
test('N100-03: without a private file system, a small backup is offered from memory and a large one stops as soon as it passes the limit',async()=>{
  const small=await sink(undefined)(pieces(5),'b.rqbackup');assert.equal(small.parts.length,5);
  const state={};await assert.rejects(sink({})(pieces(200,1024*1024,state),'b.rqbackup'),e=>e.name==='BackupTooLargeForMemory'&&/لا يكتب الملفات الكبيرة/.test(e.message));assert.equal(state.produced,49,'stopped at the 49th MiB, not after reading all 200');
  const noWritable={getDirectory:async()=>({getFileHandle:async()=>({}),removeEntry:async()=>{}})};await assert.rejects(sink(noWritable)(pieces(60),'b.rqbackup'),{name:'BackupTooLargeForMemory'});});
test('N100-03: cancelling while writing to disk removes the partial file and offers nothing',async()=>{const o=opfs();async function* src(){yield new Uint8Array(10);throw Object.assign(Error('أُلغي'),{name:'AbortError'});}await assert.rejects(sink(o.api)(src(),'b.rqbackup'),{name:'AbortError'});assert.equal(o.st.removed,1);});
test('a backup line built straight into bytes opens exactly like the string form, for every ciphertext length',async()=>{const k=await X.deriveKey(pass,new Uint8Array(16));
  for(const len of [0,1,2,3,4,5,64,1000,65537]){const r={t:'event',v:'ك'.repeat(len)},line=new TextDecoder().decode(await X.sealLine(k,'bset',7,r));assert.ok(line.endsWith('}\n'));assert.deepEqual(await X.open(k,'bset',7,line.slice(0,-1)),r);await assert.rejects(X.open(k,'bset',8,line.slice(0,-1)));}});

test('the streaming line reader gives the same records for any chunking, and refuses a bad base64 byte, a missing closing quote or trailing bytes',async()=>{
  const key=await X.deriveKey(pass,new Uint8Array(16)),setId='rs1',lines=[X.header({setId,createdAt:date,app:'1.0',salt:new Uint8Array(16)})];
  const recs=[{t:'meta',v:{packageId:'p',createdAt:date,students:[kid],imports:[],timingEvents:[]}},{t:'event',v:sub('data:audio/wav;base64,'+Buffer.alloc(70000,3).toString('base64'))},{t:'event',v:{...sub(),id:'two'}},{t:'end',v:{records:3,counts:{event:2,draft:0,timing:0,voice:0}}}];
  for(let i=0;i<recs.length;i++)lines.push(await X.seal(key,setId,i+1,recs[i]));const file=Buffer.from(lines.join('\n')+'\n');
  const readAll=async(bytes,size)=>{const out=[];const stream=new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=size)c.enqueue(new Uint8Array(bytes.subarray(i,i+size)));c.close();}});let n=0;for await(const item of X.recordStream(stream)){if(item.text){out.push(item.text);continue;}n++;const {record,body}=await X.openItem(key,setId,n,item);out.push(record,body?Buffer.from(body).toString():null);}return out;};
  const ref=await readAll(file,file.length);assert.equal(ref[0],lines[0]);assert.deepEqual(ref[1],recs[0]);assert.equal(ref[4],JSON.stringify(recs[1].v));
  for(const size of [1,2,3,5,7,64,4093,65536])assert.deepEqual(await readAll(file,size),ref,'chunk '+size);
  const L=file.toString('latin1').split('\n'),at=L[2].indexOf('"c":"')+40,mk=(...ls)=>Buffer.from(ls.join('\n')+'\n','latin1');
  for(const bad of [mk(L[0],L[1],L[2].slice(0,at)+'*'+L[2].slice(at+1),L[3],L[4]),mk(L[0],L[1],L[2].slice(0,-2)+'}',L[3],L[4]),mk(L[0],L[1],L[2]+'x',L[3],L[4])]){await assert.rejects(readAll(bad,4093),e=>e.name==='BackupFormatError');}});

// N100-R3-01: the body bytes are stored only when they are exactly the one value JSON.parse read; every accepted row must open to record.v.
test('N100-R3-01: unusual wrappers (repeated v, repeated t, whitespace, braces and escapes inside strings) never store bytes that differ from the validated record',async()=>{
  const key=await X.deriveKey(pass,new Uint8Array(16)),setId='env',te=new TextEncoder(),mk=async plain=>{const iv=new Uint8Array(12).fill(1),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode('rafiq-backup-v1|'+setId+'|2')},key,te.encode(plain)));return JSON.stringify({n:2,iv:Buffer.from(iv).toString('base64'),c:Buffer.from(c).toString('base64')});};
  const s1=sub(),s2={...sub(),payload:{...sub().payload,note:'}"\\"{ ,"v":x'}},J=JSON.stringify;
  const cases=[['plain',J({t:'event',v:s1}),s1,true],['dup-v',`{"t":"event","v":${J(s2)},"v":${J(s1)}}`,s1,false],['dup-t',`{"t":"draft","v":${J(s1)},"t":"event"}`,s1,false],['space',`{"t":"event", "v":${J(s1)}}`,s1,false],['braces-in-strings',J({t:'event',v:s2}),s2,true],['extra-key',`{"t":"event","v":${J(s1)},"x":1}`,null,false]];
  for(const [name,plain,want,bodyExpected] of cases){const item={head:te.encode(`{"n":2,"iv":"${Buffer.alloc(12,1).toString('base64')}","c":"`),cipher:null};const line=await mk(plain);const {cipher}=(()=>{const box=JSON.parse(line);return {cipher:new Uint8Array(Buffer.from(box.c,'base64'))};})();item.cipher=cipher;
    if(!want){await assert.rejects(X.openItem(key,setId,2,item),/غير معروف/,name);continue;}
    const {record,body}=await X.openItem(key,setId,2,item);assert.deepEqual(record,{t:'event',v:want},name);assert.equal(!!body,bodyExpected,name+' body');if(body)assert.deepEqual(JSON.parse(Buffer.from(body).toString()),want,name+' body value');}
  for(const [s,e] of [['"a\\"}b"',7],['{"a":[1,{"b":"}"}]}',19],['[1,2]',5],['true',4],['12.5,',4],['{"a"',-1],['"abc',-1]])assert.equal(X.valueEnd(te.encode(s),0),e,s);
  // through the whole restore, with sealed bytes: the dup-v file is accepted on the object path and the stored row opens to the recording
  const target=clean();const lines=[X.header({setId,createdAt:date,app:'1.0',salt:new Uint8Array(16)}),await X.seal(key,setId,1,{t:'meta',v:{packageId:'penv',createdAt:date,students:[kid],imports:[],timingEvents:[]}}),await mk(`{"t":"event","v":${J(s2)},"v":${J(s1)}}`),await X.seal(key,setId,3,{t:'end',v:{records:2,counts:{event:1,draft:0,timing:0,voice:0}}})];
  const state=await S.readView(target),src=await S.backupSource(target),stored=new Map();const {summary}=await X.read({readable:new Blob([lines.join('\n')+'\n']).stream(),password:pass,state,io:{...io(target),sealBytes:async(store,k,bytes)=>{stored.set(k,Buffer.from(bytes).toString());return {sealed:k};},seal:async(store,k,v)=>v},mushaf,trust:T,stageId:'renv'});
  assert.equal(stored.size,0,'no byte path for the odd wrapper');await S.commitStaged(target,{setId:'renv',expected:src.mark,moves:summary.moves,build:X.plan(summary)});assert.deepEqual(await S.readEvent(target,'sub'),s1);});
