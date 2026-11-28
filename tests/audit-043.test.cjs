// 0.43: regression tests for the external adversarial audit of 0.42 (27–28 Oct 2026), items A01–A07.
// Each test reproduces the audit's case and asserts the corrected behaviour.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const {smart,decl,between,squash}=require('./source.cjs'); // review 1.0: the source is formatted; source text is compared without whitespace
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),L=require('../dist/learning-core.js'),C=require('../dist/cumulative-core.js'),S=require('../dist/revision-core.js'),data=require('../dist/data/mushaf.json');
const sid='c'.repeat(32);
const sub=(id,surah,from,to,quota,extra={})=>({id,type:'submission',studentId:sid,createdAt:'2026-10-01T00:00:00Z',payload:{surah:RQ.surahs.find(s=>s.id===surah).name,range:'1',note:'',fromAyah:from,toAyah:to,kind:'memorization',audio:'data:audio/wav;base64,AAAA',study:M.plan(data,surah,from,to,quota),...extra}});
const rev=(id,subId,payload={},extra={})=>({id,type:'review',studentId:sid,createdAt:'2026-10-02T00:00:00Z',payload:{submissionId:subId,result:'approved',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',note:'',nextDate:'',...payload},...extra});
const look=evs=>{const m=new Map(evs.filter(e=>e.type==='review').map(r=>[r.payload.submissionId,r]));return id=>m.get(id);};
const cert=evs=>M.completedSurahs(data,RQ.surahs,evs,sid,look(evs)).map(c=>c.status);

test('A01: an approved but contradictory judgement does not certify the surah (corrected-practice, recall 1, not-assessed)',()=>{
  const w=sub('w',112,1,4,'surah',{purpose:'surah-recital',retrievalEvidence:{version:1,phase:'corrected-practice',firstRecall:null}});
  const bad=[w,rev('r','w',{criteria:{accuracy:1,fluency:1,recall:1},recallEvidence:'not-assessed'},{proof:{sig:'valid'}})];
  assert.deepEqual(cert(bad),[],'audit case: was «certified»');
  // cold-recording evidence must match a recording that was really cold
  const claimCold=[w,rev('r','w',{recallEvidence:'cold-recording'})];assert.deepEqual(cert(claimCold),[]);
  const reallyCold=[{...w,payload:{...w.payload,retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}}},rev('r','w',{recallEvidence:'cold-recording'})];assert.deepEqual(cert(reallyCold),['provisional'],'build 11: a cold recording made alone holds the surah provisionally');const sard={...w,payload:{...w.payload,witnessed:true}};assert.deepEqual(cert([sard,rev('r','w')]),['certified'],'the direct recital, judged by whoever heard it, establishes it');assert.deepEqual(cert([sard,rev('r','w',{recallEvidence:'cold-recording'})]),[],'a cold-recording claim still cannot be made of a corrected-practice recording');
  // a judgement filed for another child never counts
  assert.deepEqual(cert([w,rev('r','w',{},{studentId:'d'.repeat(32)})]),[]);
  // the correct teacher judgement and the family «by-heart» judgement still certify
  // (build 11: of a direct recital; of a recording made alone they hold the surah provisionally)
  assert.deepEqual(cert([sard,rev('r','w')]),['certified']);assert.deepEqual(cert([w,rev('r','w')]),['provisional']);
  assert.deepEqual(cert([sard,rev('r','w',{by:'family',familyJudgement:'by-heart',familyAccount:'f'.repeat(32)})]),['certified']);
  // a newer lower judgement withdraws it
  const later=[w,rev('r','w'),{...rev('r2','w',{result:'practice',criteria:{accuracy:2,fluency:2,recall:2}}),createdAt:'2026-10-03T00:00:00Z'}];
  const latest=id=>later.filter(e=>e.type==='review'&&e.payload.submissionId===id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).at(-1);
  assert.deepEqual(M.completedSurahs(data,RQ.surahs,later,sid,latest).map(c=>c.status),[]);
  // portions follow the same rule for «ready»
  const portion=sub('p',112,1,4,'pages2');assert.deepEqual(cert([portion,rev('rp','p',{criteria:{accuracy:3,fluency:3,recall:2}})]),[]);
  assert.deepEqual(cert([portion,rev('rp','p')]),['ready']);
  // badges and certificate buttons use the same rule
  const app=read('dist/app.js');smart(app,/function certifiesSub\(s,r\)/);smart(app,/\$\{certifiesSub\(s,r\)\?`<button class="btn outline" data-cert=/);
});

test('A02: a far manual date keeps the piece in the review cycle and the panel shows the real gap',()=>{
  const p=M.plan(data,112,1,4,'surah'),d=M.details(data,p);
  const s={id:'a'.repeat(32),type:'submission',studentId:sid,createdAt:'2026-08-01T10:00:00Z',payload:{surah:'الإخلاص',range:'x',note:'',fromAyah:d.fromAyah,toAyah:d.toAyah,kind:'memorization',audio:'data:audio/wav;base64,AAAA',study:p}};
  const r={id:'b'.repeat(32),type:'review',studentId:sid,createdAt:'2026-08-02T10:00:00Z',payload:{submissionId:s.id,result:'approved',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',note:'',nextDate:'2026-10-30',scheduleMode:'manual'}};
  const st={students:[{id:sid,name:'x',age:10,level:'foundation'}],events:[s,r]};
  const coverage=C.createCoverage(data),withSurah=x=>coverage({...x,surahId:RQ.surahs.find(q=>q.name===x.surah)?.id});
  const plans=S.plans(st,sid,data);assert.equal(plans[0].automatic,false);assert.equal(plans[0].due,'2026-10-30');
  const out=C.organize(st,sid,'2026-10-01',plans,withSurah,S.eventDay,S.plus);
  assert.deepEqual(out.selected.map(x=>x.reason),['cycle'],'was: nothing selected');
  assert.ok(out.diagnostics.maxGap>=60,'was 0: the gap was hidden');assert.equal(out.diagnostics.cycleTooLong,true);
  // on the teacher's day it is the teacher lane, recited once
  const onDay=C.organize(st,sid,'2026-10-30',plans,withSurah,S.eventDay,S.plus);assert.deepEqual(onDay.selected.map(x=>x.reason),['teacher']);
});

test('A03: opening the activities during a cold task makes the next recording corrected practice',()=>{
  const app=read('dist/app.js');smart(app,/isChildView\(\)&&page&&!COLD_SAFE_PAGES\.includes\(page\)&&typeof coldTask==='function'/,'deny by default');
  const safe=JSON.parse(squash(app).match(/constCOLD_SAFE_PAGES=Object\.freeze\((\[[^\]]*\])\)/)[1].replace(/'/g,'"'));assert.deepEqual(safe,['home','lesson']);
  for(const p of ['witness','reader','audio','voiceMushaf','library','activities','follow'])assert.ok(!safe.includes(p),p+' counts as help');
});

test('A05: a historic reading review without «kind» shows mastery, while memorization without recall evidence still does not',()=>{
  const reading={result:'approved',criteria:{accuracy:3,fluency:3},recallEvidence:'not-assessed'};
  assert.equal(L.feedback(reading,'reading').label,'أتقنت هذا المقطع');
  assert.equal(L.feedback({...reading,criteria:{accuracy:3,fluency:3,recall:3}},'memorization').label,'تقييم يحتاج مراجعة المعلم');
  assert.equal(L.feedback({...reading,kind:'memorization'},'reading').label,'تقييم يحتاج مراجعة المعلم','an explicit kind on the review wins');
  const app=read('dist/app.js'),lrn=read('dist/learning.js');smart(app,/feedbackMarkup\(r,s\.payload\.kind\)/);assert.doesNotMatch(lrn,/feedbackMarkup\((r|p|latest\.review\.payload)\)/);
});

test('A06: a later attempt that covers a word and does not mark it settles the old mark; a new mark reopens it',()=>{
  const src=read('dist/learning.js'),fn=src.slice(src.indexOf('function activeMarks('),src.indexOf('function teacherMarksFor('));
  const ctx={};vm.runInNewContext(fn+';this.activeMarks=activeMarks;',ctx);
  const s=(id,at,from,to)=>({id,createdAt:at,payload:{study:{fromWord:from,toWord:to}}});
  const reviews={old:{marks:[123],result:'practice'},newer:{marks:[],result:'approved'},weak:{marks:[],result:'practice',criteria:{accuracy:2}}};
  assert.deepEqual([...ctx.activeMarks([s('old','2026-10-01',100,150),s('newer','2026-10-05',100,150)],id=>reviews[id])],[],'audit case: was [123]');
  assert.deepEqual([...ctx.activeMarks([s('old','2026-10-01',100,150),s('newer','2026-10-05',140,150)],id=>reviews[id])],[123],'a later attempt that did not cover the word keeps it');
  assert.deepEqual([...ctx.activeMarks([s('old','2026-10-01',100,150),s('newer','2026-10-05',100,150),s('again','2026-10-07',100,150)],id=>({...reviews,again:{marks:[123],result:'practice'}})[id])],[123],'a new failure reopens it');
  assert.deepEqual([...ctx.activeMarks([s('old','2026-10-01',100,150),s('unjudged','2026-10-05',100,150)],id=>reviews[id])],[123],'an attempt not yet judged settles nothing');
  assert.deepEqual([...ctx.activeMarks([s('old','2026-10-01',100,150),s('weak','2026-10-05',100,150)],id=>reviews[id])],[123],'a later practice judgement without marks does not prove the correction');
});

test('A07: reading a word timing settles when the transaction aborts (no promise left pending)',async()=>{
  const src=read('dist/reciter-timing.js'),body=decl(src,'function awsiRowRead(')+'\n'+decl(src,'function reciterTimingRead(')/* 1.0: the read is shared by the shared timing and the children's rows */;
  let tx;const db={transaction(){tx={objectStore:()=>({get:()=>(tx.req={})})};return tx;}};
  const ctx={db,RQReciterTiming:{key:(s,a)=>s+':'+a},Error};vm.runInNewContext(body+';this.read=reciterTimingRead;',ctx);
  const p=ctx.read(75,40);tx.error=new Error('decrypt');tx.onabort();
  await assert.rejects(Promise.race([p,new Promise((_,j)=>setTimeout(()=>j(Error('still pending')),200))]),/decrypt/);
  const q=ctx.read(75,41);tx.req.result={ok:1};tx.req.onsuccess();tx.onabort?.();assert.deepEqual(await q,{ok:1},'settles once');
  smart(read('dist/reciter-segments.js'),/reciterTimingRead\(entry\.surah,entry\.ayah\)\.catch\(\(\)=>null\)/,'playback falls back to the whole ayah');
});

test('A16: repeated rounds cover every verse of a long portion, not only the first ones; windows stay inside the task',()=>{
  const A=require('../dist/activity-core.js'),task={fromAyah:1,toAyah:30,surah:67};
  for(const [make,size] of [[r=>A.recallRound(data,67,task,r),3],[r=>A.teacherRound(data,67,task,r),3],[r=>A.round(data,67,task,r),6]]){
    const seen=new Set(),firsts=new Set();for(let k=0;k<40;k++){const v=(k+0.5)/40,g=make(()=>v);assert.ok(g.verses.length<=size);for(const x of g.verses){assert.ok(x.ayah>=1&&x.ayah<=30);seen.add(x.ayah);}firsts.add(g.verses[0].ayah);const a=g.verses.map(x=>x.ayah);assert.deepEqual(a,[...a].sort((p,q)=>p-q));}
    assert.equal(seen.size,30,'every verse is reachable');assert.ok(firsts.size>3,'not always the first verses');}
  // short portions are unchanged
  assert.deepEqual(A.recallRound(data,112,{fromAyah:1,toAyah:3},()=>0.99).verses.map(v=>v.ayah),[1,2,3]);
});
