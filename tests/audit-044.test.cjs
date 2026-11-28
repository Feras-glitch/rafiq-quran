// 0.44: regression tests for the independent re-check of 0.43 (ChatGPT, 28 Oct 2026): N43-03 and the late draft write of N43-04.
// N43-01 and N43-02 are in delete.test.cjs and delete-ownership.test.cjs.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const V=require('../dist/voice-mushaf-core.js'),M=require('../dist/mushaf-core.js'),L=require('../dist/learning-core.js'),m=JSON.parse(fs.readFileSync('dist/data/mushaf.json'));
function whole(phase,evidence){const sub={id:'s0',type:'submission',studentId:'a',createdAt:'2026-10-20T10:00:00Z',payload:{surah:'الإخلاص',fromAyah:1,toAyah:4,range:'1-4',kind:'memorization',note:'',audio:'data:audio/wav;base64,AAAA',retrievalEvidence:{version:1,phase,firstRecall:null}}};
  const rev={id:'r0',type:'review',studentId:'a',createdAt:'2026-10-21T10:00:00Z',payload:{submissionId:'s0',result:'approved',note:'',nextDate:'',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:evidence,voiceMushaf:'approved-recording'}};
  return {sub,rev,state:{students:[{id:'a'}],events:[sub,rev],reviewAuthority:{strictStudents:['a'],verifiedReviewIds:['r0']}}};}
const clips=s=>V.collection(s,'a',m).surahs.find(c=>c.id===112).clips.length;

test('N43-03: «مصحفي بصوتي» refuses what the certificate refuses — a cold-recording judgement on a corrected-practice recording',()=>{
  const bad=whole('corrected-practice','cold-recording');assert.equal(M.certifies(bad.sub,bad.rev),false);assert.equal(clips(bad.state),1,'build 11 (owner, 10 Nov 2026): the voice mushaf attests the recitation — accuracy and fluency 3 — whether or not it was from memory; the certificate still refuses the false claim');
  const cold=whole('cold-recall','cold-recording');assert.equal(clips(cold.state),1,'a really cold recording with the voice-mushaf permission enters');
  const seen=whole('corrected-practice','observed-first');assert.equal(clips(seen.state),1,'the teacher who watched the first attempt still counts, even on a corrected recording');
  assert.equal(L.recordedAsClaimed(bad.rev.payload,bad.sub),false);assert.equal(L.recordedAsClaimed(seen.rev.payload,seen.sub),true);
  // withdrawing trust removes eligibility without touching the recording
  const revoked=whole('cold-recall','cold-recording');revoked.state.reviewAuthority.rejectedReviewIds=['r0'];assert.equal(clips(revoked.state),0);assert.equal(revoked.state.events.length,2);
});

test('N43-04: a draft whose audio finishes after its child was deleted is not written',async()=>{
  const src=fs.readFileSync('dist/recording.js','utf8'),start=src.indexOf('async function stageDraft('),body=src.slice(start,src.indexOf('}\n',src.indexOf('toast(`حُفظت محاولة',start))+1);
  let release,writes=[];const pending=new Promise(r=>release=r);let students=[{id:'kid'}];
  const db={transaction(){const tx={abort(){queueMicrotask(()=>tx.onabort?.())},objectStore(){return {get(key){const r={};queueMicrotask(()=>{r.result=key==='state'?{students}:undefined;r.onsuccess?.();});return r;},put(v,k){writes.push(k);queueMicrotask(()=>tx.oncomplete?.());}};}};return tx;}};
  const ctx={db,readAudio:()=>pending,uid:()=>'u',localDay:()=>'2026-10-28',recordingDrafts:new Map(),updateDraftUI(){},toast(){},Error,Promise,Date};vm.runInNewContext(body+';this.stageDraft=stageDraft;',ctx);
  const p=ctx.stageDraft({},{studentId:'kid',studentName:'x',assignment:{}});students=[];release('data:audio/wav;base64,AAAA');
  await assert.rejects(p,/حُذف ملف هذا الطفل/);assert.deepEqual(writes,[],'nothing written for the deleted child');assert.equal(ctx.recordingDrafts.has('kid'),false);
  students=[{id:'kid'}];await ctx.stageDraft({},{studentId:'kid',studentName:'x',assignment:{}});assert.deepEqual(writes,['draft:kid'],'the normal case still saves');
});
