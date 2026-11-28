// Build 11 (owner, 10 Nov 2026): «الشيخ يعتمد صحة اللفظ والكلمات والتجويد، وليس فقط الحفظ. الحفظ أساسه السرد المباشر وليس التسجيل؛ التسجيل
// تمرين، مع إثبات الحفظ بشكل مؤقت». Two stamps: the recitation, approved on a recording; the memorization, provisional of a recording made alone and
// established by a direct recital before a person. Every test here fails on build 10 (d9b0955).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {decl}=require('./source.cjs');
const M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),V=require('../dist/voice-mushaf-core.js'),data=require('../dist/data/mushaf.json');
const read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8'),sid='c'.repeat(32),fam='f'.repeat(32);
const recital=(id,x={})=>({id,type:'submission',studentId:sid,createdAt:'2026-11-01T10:00:00Z',payload:{surah:'الإخلاص',range:'السورة كاملة',note:'',fromAyah:1,toAyah:4,kind:'memorization',audio:'data:audio/webm;base64,AAAA',purpose:'surah-recital',study:M.plan(data,112,1,4,'surah'),retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},...x}});
const review=(id,subId,at,criteria,x={})=>({id,type:'review',studentId:sid,createdAt:at,payload:{submissionId:subId,kind:'memorization',result:criteria.accuracy===3&&criteria.fluency===3&&criteria.recall===3?'approved':'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria,recallEvidence:criteria.recall?'observed-first':'not-assessed',...x}});
const family=(id,subId,at,criteria)=>review(id,subId,at,criteria,{by:'family',familyJudgement:'by-heart',familyRecitation:criteria.accuracy===3?'correct':'unchecked',familyAccount:fam});
const latestOf=evs=>id=>evs.filter(e=>e.type==='review'&&e.payload.submissionId===id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).at(-1);
const done=(evs,witness)=>M.completedSurahs(data,RQ.surahs,evs,sid,latestOf(evs),witness)[0];

test('memorization: judged from memory on a recording made alone is provisional; a direct recital before a person establishes it',()=>{
  const solo=recital('s'),live=recital('l',{witnessed:true}),heart={accuracy:0,fluency:0,recall:3};
  let d=done([solo,family('r','s','2026-11-02T10:00:00Z',heart)]);assert.equal(d.status,'provisional');assert.equal(d.memory.level,'provisional');assert.equal(d.recitation,null);
  d=done([solo,family('r','s','2026-11-02T10:00:00Z',{accuracy:3,fluency:3,recall:3})]);assert.equal(d.status,'provisional','even with the recitation approved: the certificate waits for the direct recital');assert.equal(d.recitation.recitalId,'s');
  d=done([live,family('r','l','2026-11-02T10:00:00Z',heart)]);assert.equal(d.status,'memorized');assert.equal(d.memory.level,'established');
  d=done([live,family('r','l','2026-11-02T10:00:00Z',{accuracy:3,fluency:3,recall:3})]);assert.equal(d.status,'certified');
  d=done([live,review('r','l','2026-11-02T10:00:00Z',{accuracy:3,fluency:3,recall:3},{recallEvidence:'cold-recording'})]);assert.equal(d.status,'provisional','a judgement of the recording, not of the recital heard, does not establish it');
  assert.equal(done([live,family('r','l','2026-11-02T10:00:00Z',{accuracy:3,fluency:3,recall:2})]),undefined,'with help: not memorized');});
test('the two stamps may come from different recordings and different people: the family heard the recital, the sheikh approved the recitation of another recording',()=>{
  const solo=recital('s'),live=recital('l',{witnessed:true},),sheikh={...review('rs','s','2026-11-03T10:00:00Z',{accuracy:3,fluency:3,recall:0}),proof:{fingerprint:'f1'}};
  const d=done([solo,sheikh,live,family('rl','l','2026-11-05T10:00:00Z',{accuracy:0,fluency:0,recall:3})]);
  assert.equal(d.status,'certified');assert.equal(JSON.stringify([d.memory.recitalId,d.memory.by,d.memory.level,d.recitation.recitalId,d.recitation.signed,d.recitation.by,d.signed,d.approvedAt]),JSON.stringify(['l','family','established','s',true,'teacher',true,'2026-11-05T10:00:00Z']));
  assert.equal(done([solo,sheikh]),undefined,'the recitation alone is not memorization: nothing is held yet');});
test('a signed judgement of the recitation alone becomes the latest, and does not erase what the one who heard the recital said of the memorization',()=>{
  const live=recital('l',{witnessed:true}),heard=family('rf','l','2026-11-02T10:00:00Z',{accuracy:0,fluency:0,recall:3}),sheikh={...review('rs','l','2026-11-04T10:00:00Z',{accuracy:3,fluency:3,recall:0}),proof:{fingerprint:'f1'}},evs=[live,heard,sheikh];
  assert.equal(latestOf(evs)('l').id,'rs');assert.equal(done(evs),undefined,'by the latest judgement alone the memorization would be lost');
  const witness=id=>evs.filter(e=>e.type==='review'&&e.payload.submissionId===id&&e.payload.criteria.recall>=1).at(-1);
  const d=done(evs,witness);assert.equal(d.status,'certified');assert.equal(d.memory.reviewId,'rf');assert.equal(d.recitation.reviewId,'rs');
  const w=decl(read('app.js'),'function witnessReview(');assert.match(w,/!\(e\.payload\.criteria\?\.recall >= 1\)\) continue;/);assert.match(w,/familyOwn\.has\(e\.id\)/);assert.match(w,/verifiedReviewIds/);
  assert.match(read('app.js'),/completedSurahs\(mushaf, surahs, state\.events, sid, id => RQ\.latestReview\(state, id\), witnessReview\)/);});
test('the voice mushaf attests the recitation: approved words and tajweed admit the recording, from memory or not; the record says which',()=>{
  const e=recital('s'),ok=review('r','s','2026-11-02T10:00:00Z',{accuracy:3,fluency:3,recall:0},{voiceMushaf:'approved-recording'});
  RQ.validateEvent({...ok,id:'d'.repeat(32)});assert.equal(ok.payload.result,'practice');
  assert.throws(()=>RQ.validateEvent({...review('r','s','2026-11-02T10:00:00Z',{accuracy:3,fluency:2,recall:3},{voiceMushaf:'approved-recording'}),id:'d'.repeat(32)}));
  const st=evs=>({students:[{id:sid}],events:evs,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:['r'],familyReviewIds:[]}}),ch=evs=>V.collection(st(evs),sid,data).surahs.find(x=>x.id===112);
  assert.equal(ch([e,ok]).covered,4);assert.equal(ch([e,ok]).clips[0].memory,false);
  assert.equal(ch([e,review('r','s','2026-11-02T10:00:00Z',{accuracy:3,fluency:3,recall:3},{voiceMushaf:'approved-recording',recallEvidence:'cold-recording'})]).clips[0].memory,true);
  assert.equal(ch([e,review('r','s','2026-11-02T10:00:00Z',{accuracy:2,fluency:3,recall:3},{voiceMushaf:'excluded'})]).covered,0);
  assert.match(decl(read('app.js'),'async function addFamilyJudgement('),/const voice =\s*j\.accuracy === 3 &&/);});
test('the mark of a direct recital is set by the live page only, and validated; the provisional surah is offered there as «سرد مباشر»; it passes the gate',()=>{
  RQ.validateEvent({...recital('s',{witnessed:true}),id:'d'.repeat(32)});assert.throws(()=>RQ.validateEvent({...recital('s',{witnessed:1}),id:'d'.repeat(32)}),/السرد المباشر/);
  assert.throws(()=>RQ.validateEvent({...review('r','s','2026-11-02T10:00:00Z',{accuracy:3,fluency:3,recall:3},{witnessed:true}),id:'d'.repeat(32)}),/السرد المباشر/,'only a recording carries it');
  const l=read('live-recital.js');assert.match(decl(l,'function liveCold('),/witnessed: true/);assert.match(l,/key: 'sard:' \+ c\.surah\.id/);assert.match(l,/c\.status === 'provisional'/);
  for(const f of ['recording.js','learning.js','activities.js'])assert.equal(/witnessed: true/.test(read(f)),false,f+': a child alone never marks his recording witnessed');
  assert.match(read('app.js'),/c\.status === 'certified' \|\| c\.status === 'memorized' \|\| c\.status === 'provisional'/);});
test('the family: a «من حفظه» of a recording made alone says it is provisional; of a direct recital the teacher judged for its recitation, the family still says the memorization',()=>{
  const m=decl(read('app.js'),'function familyJudgeMarkup(');
  assert.match(m,/s\.payload\.witnessed === true && s\.payload\.kind !== 'reading' && !\(r\.payload\.criteria\?\.recall >= 1\)/);assert.match(m,/const w = witnessReview\(s\.id\);/);
  assert.match(m,/provisional-note/);assert.match(m,/هذا حفظ مؤقت/);
  const c=decl(read('app.js'),'function certificateStamps(');assert.match(c,/الحفظ: سرد مباشر أمام/);assert.match(c,/التلاوة: /);
  assert.match(read('app.js'),/حفظ مؤقت، ينتظر السرد المباشر/);});
test('the teacher\'s box: the recitation always, in three answers; the memorization only of a direct recital or a cold recording, and said for what it is',()=>{
  const r=read('remote-teacher.js'),m=decl(r,'function teacherJudgeMarkup(');
  assert.match(r,/const TEACHER_RECITATION = \[\s*\['correct', '[^']+'\],\s*\['mistakes', '[^']+'\],\s*\['redo', '[^']+'\]\s*\];/);
  assert.match(m,/memory = !reading && \(live \|\| cold\)/);assert.match(m,/data-tmemory/);assert.match(m,/حكمك هنا حفظ مؤقت، ويثبت بالسرد المباشر/);assert.match(m,/حكمك يثبته/);
  assert.equal(/TEACHER_VERDICTS/.test(r),false);});
