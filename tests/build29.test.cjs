'use strict';
// Build 29 (owner, 27 Nov 2026; cold review of build 28 at 7b738c0): the review time follows what was memorized, the «مطابقة المصحف» marks travel in
// the backup, the edition is named, and the family/sheikh roles are written where the adult reads them.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const RQ=require('../dist/core.js'),S=require('../dist/storage.js'),T=require('../dist/trust-core.js'),X=require('../dist/backup-stream-core.js'),C=require('../dist/cumulative-core.js'),{storage}=require('./storage-memory.cjs');
const mushaf=JSON.parse(fs.readFileSync('dist/data/mushaf.json','utf8')),squash=s=>s.replace(/\s+/g,'');
const kid=(id,name)=>({id,name,age:8,level:'foundation'}),password='عبارة-مرور-طويلة',date='2026-11-27T00:00:00.000Z';

test('b29: without an adult\'s choice, the review minutes grow with the last week\'s memorization; a chosen time stands',()=>{
  assert.equal(C.minutesFor({age:7}),10);assert.equal(C.minutesFor({age:10}),15);
  assert.equal(C.minutesFor({age:7},21),15,'about 3 lines a day');assert.equal(C.minutesFor({age:7},35),20,'about 5 lines a day');
  assert.equal(C.minutesFor({age:7},56),30,'8 lines a day: 30 minutes (the simulation of the cold review)');
  assert.equal(C.minutesFor({age:12},10),15,'never below the age\'s own minutes');
  assert.equal(C.minutesFor({age:7,reviewMinutes:10},56),10,'a time the adult chose always stands');});

const io=db=>({readEvent:id=>S.readEvent(db,id),readSide:k=>S.readSide(db,k),stage:(k,v)=>S.stage(db,k,v)});
const streamOf=bytes=>new ReadableStream({start(c){c.enqueue(new Uint8Array(bytes));c.close();}});
async function exportBytes(db,verify){const src=await S.backupSource(db),state=await S.read(db),chunks=[];for await(const c of X.produce({password,setId:'set_b29',createdAt:date,app:'1.0',state,sideKeys:src.sideKeys,verify,io:io(db)}))chunks.push(c);return Buffer.concat(chunks);}
async function readBack(bytes){const db=storage([{key:'state',value:RQ.migrate({students:[kid('other','طالب')],activeStudentId:'other',events:[]})}]),state=await S.read(db);const {summary}=await X.read({readable:streamOf(bytes),password,state,io:io(db),mushaf,trust:T,stageId:'rb29'});return summary;}
const home=()=>storage([{key:'state',value:RQ.migrate({students:[kid('kid_a','أحمد')],activeStudentId:'kid_a',events:[]})}]);

test('b29: the «مطابقة المصحف» marks travel in the backup and come back out of it',async()=>{
  const marks={591:{ok:true,by:'الشيخ',note:'',at:date},600:{ok:false,by:'الشيخ',note:'السطر ٣',at:date}};
  const summary=await readBack(await exportBytes(home(),marks));assert.deepEqual(summary.verify,marks);
  const none=await readBack(await exportBytes(home(),{}));assert.equal(none.verify,null,'no marks: the meta record is as before');
  const bad=await readBack(await exportBytes(home(),{12:{ok:true,by:'x',at:date}}));assert.equal(bad.verify,null,'a page outside 562–604 is not written');});

test('b29: a restored mark fills only the pages this device has not marked',()=>{
  const text=squash(fs.readFileSync('dist/mushaf-verify.js','utf8'));
  assert.ok(text.includes(squash('if (!pages[k] && +k >= VERIFY_FIRST && +k <= VERIFY_LAST)')));
  const stream=squash(fs.readFileSync('dist/backup-stream.js','utf8'));
  assert.ok(stream.includes(squash("if (summary.verify && typeof mergeVerifyMarks === 'function') await mergeVerifyMarks(summary.verify)")));
  assert.ok(stream.includes(squash("verify: typeof loadVerifyMarks === 'function' ? await loadVerifyMarks()")));
  assert.ok(squash(fs.readFileSync('dist/backup-worker.js','utf8')).includes('verify:m.verify'),'the worker passes the marks on');});

test('b29: the edition is named (1421 AH) and the roles are written: «مجاز» by the family, the sheikh\'s judgement through the teacher account',()=>{
  const v=fs.readFileSync('dist/mushaf-verify.js','utf8'),a=fs.readFileSync('dist/app.js','utf8');
  assert.match(v,/طبعة ١٤٢١هـ/);assert.match(v,/الصفحة ٥٩١ فيه تنتهي عند الآية ١٠ من سورة الأعلى/);
  assert.match(a,/مصحف المدينة <strong>طبعة ١٤٢١هـ<\/strong>/);assert.match(a,/صفة «مجاز» يكتبها الأهل/);assert.match(a,/من حساب المعلم بتوقيعه/);
  const p591=mushaf.lines.filter(l=>l.page===591&&l.type==='ayah').at(-1),w=mushaf.words.find(x=>x[0]===p591.last);
  assert.ok(w,'page 591 has its last word');});

test('b29: medium items: the browser\'s English network message is shown in Arabic; a named teacher is remembered one sitting; the certificate says who judged',()=>{
  const a=squash(fs.readFileSync('dist/app.js','utf8')),au=squash(fs.readFileSync('dist/audio.js','utf8'));
  assert.ok(a.includes(squash("if (typeof s === 'string' && NETWORK_ENGLISH.test(s.trim())) s = 'تعذر التنزيل")));
  assert.ok(au.includes(squash("NETWORK_ENGLISH.test(message.trim())")));
  const re=new RegExp(fs.readFileSync('dist/app.js','utf8').match(/const NETWORK_ENGLISH =\s*\/(.+)\/i;/)[1],'i');
  for(const m of ['Failed to fetch','NetworkError when attempting to fetch resource.','Load failed'])assert.ok(re.test(m),m);assert.ok(!re.test('حدث خطأ'));
  assert.ok(a.includes(squash("if (v !== 'family' && Date.now() - at > 6 * 3600000) return 'family';")));
  assert.ok(a.includes(squash("localStorage.setItem('rq-judge-source-at', String(Date.now()));")));
  assert.ok(a.includes(squash("'تستند إلى حكم أدخلته الأسرة، غير موقّع'")));});
