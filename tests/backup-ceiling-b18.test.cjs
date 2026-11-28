// Build 18 (fresh review, P1): one backup file held 20,000 records, which a busy household of three reaches within a year; after that the backup refused
// for good. The ceiling is now 100,000 records, the adults are warned from 80%, and above the ceiling both export and import refuse with a clear message.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module');
const RQ=require('../dist/core.js'),X=require('../dist/backup-stream-core.js'),T=require('../dist/trust-core.js'),mushaf=require('../dist/data/mushaf.json'),{decl}=require('./source.cjs');
const sid='kid_ceiling',profile={id:sid,name:'اختبار',age:8,level:'foundation'},password='a-long-backup-password';
const practice=i=>({id:'e'+String(i).padStart(8,'0'),type:'practice',studentId:sid,createdAt:'2026-11-01T10:00:00.000Z',payload:{surah:'الإخلاص'}});
const stateOf=n=>RQ.migrate({activeStudentId:sid,students:[profile],events:Array.from({length:n},(_,i)=>practice(i))});
const job=(B,state)=>({password,setId:'set_'+state.events.length,createdAt:'2026-11-12T10:00:00Z',app:'1.0',state,sideKeys:[],io:{readEvent:async x=>state.events[Number(x.slice(1))]}});
async function starts(B,state){let k=0;for await(const _ of B.produce(job(B,state)))if(++k>=3)break;return k;}
async function file(B,state){const chunks=[];for await(const c of B.produce(job(B,state)))chunks.push(c);return new Blob(chunks);}
async function restore(B,blob){const empty=RQ.migrate({activeStudentId:'auto',students:[{id:'auto',name:'طالب',age:8,level:'foundation'}],events:[]}),staged=new Map();
  const out=await B.read({readable:blob.stream(),password,state:empty,io:{readEvent:async()=>undefined,readSide:async()=>undefined,stage:async(k,v)=>{staged.set(k,v);}},mushaf,trust:T,stageId:'r'});
  return {summary:out.summary,staged};}
// The same module with a small ceiling, so the import refusal is checked without sealing 100,001 lines.
function withCeiling(max){const file=path.join(__dirname,'../dist/backup-stream-core.js'),src=fs.readFileSync(file,'utf8');
  assert.ok(src.includes('MAX_EVENTS = 100000,'),'the ceiling constant is where the test expects it');
  const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));m._compile(src.replace('MAX_EVENTS = 100000,','MAX_EVENTS = '+max+','),file);return m.exports;}

test('the ceiling is 100,000 records and the warning starts at 80%',()=>{
  assert.equal(X.MAX_EVENTS,100000);assert.equal(X.WARN_EVENTS,80000);});

test('20,001 records: a complete backup is written and restored (the case that refused before)',async()=>{
  const state=stateOf(20001),blob=await file(X,state),{summary,staged}=await restore(X,blob);
  assert.equal(summary.counts.fresh,20001);
  assert.equal([...staged.values()].filter(v=>v.kind==='event').length,20001,'every record is staged for the commit');});

test('100,000 records start a backup; 100,001 are refused before anything is written, with the numbers',async()=>{
  assert.equal(await starts(X,stateOf(100000)),3);
  await assert.rejects(starts(X,stateOf(100001)),e=>/١٠٠٬٠٠١/.test(e.message)&&/١٠٠٬٠٠٠/.test(e.message)&&/لم يُكتب شيء/.test(e.message));});

test('import: a file with more records than the ceiling is refused at the first record past it',async()=>{
  const small=withCeiling(50);assert.equal(small.MAX_EVENTS,50);
  const ok=await restore(small,await file(small,stateOf(50)));assert.equal(ok.summary.counts.fresh,50);
  const big=await file(withCeiling(51),stateOf(51));
  await assert.rejects(restore(small,big),/سجلات النسخة أكثر من حد النسخة الواحدة \(٥٠ سجل\)/);});

test('the adults are warned from 80%: on their home and where the backup is prepared',()=>{
  const app=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),fmt=n=>Number(n).toLocaleString('ar-EG');
  const markup=n=>{const env={window:{RQBackupStream:X},state:{events:{length:n}},fmt};vm.runInNewContext(decl(app,'function backupCeilingMarkup(')+';this.f=backupCeilingMarkup;',env);return env.f();};
  assert.equal(markup(79999),'');
  assert.match(markup(80000),/تقترب.*٨٠٬٠٠٠ من ١٠٠٬٠٠٠ سجل.*احفظ نسخة الآن/);
  assert.match(markup(100001),/تجاوزت.*لن تُجهَّز نسخة جديدة/);
  // build 26: the adults' «اليوم» shows one notice, the most pressing first; the ceiling is the first of them
  assert.match(decl(app,'function adultNotices('),/\[\s*backupCeilingMarkup\(\),\s*backupReminderMarkup\(\),/,'the adults\' home shows it, first');
  assert.match(app,/تُستعاد في رفيق القرآن ١٫٠ أو أحدث\.<\/div>\$\{backupCeilingMarkup\(\)\}/,'the backup card shows it');});
