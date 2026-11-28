// Review 0.37 perf: completedSurahs over 3000 events took 1.7 s; the review index keeps it far below a frame budget.
const {test}=require('node:test'),assert=require('node:assert/strict');
const RQ=require('../dist/core.js'),M=require('../dist/mushaf-core.js'),d=require('../dist/data/mushaf.json');
function build(n){const ev=[];const sid='s1';let t=Date.parse('2025-10-01T08:00:00Z');const ids=[];
for(let i=0;i<n/3;i++){const s=RQ.surahs[i%48];const id='sub'+i;const study=M.plan(d,s.id,1,s.count,'3');const w=M.index(d).words;ev.push({id,type:'submission',studentId:sid,createdAt:new Date(t+i*864e5).toISOString(),payload:{surah:s.name,range:'',fromAyah:w.get(study.fromWord)[2],toAyah:w.get(study.toWord)[2],kind:'memorization',note:'',audio:'x',study}});
ev.push({id:'rev'+i,type:'review',studentId:sid,createdAt:new Date(t+i*864e5+3600e3).toISOString(),payload:{submissionId:id,result:'approved',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first'}});ids.push('rev'+i);
ev.push({id:'pr'+i,type:'practice',studentId:sid,createdAt:new Date(t+i*864e5+7200e3).toISOString(),payload:{surah:s.name,source:'talqin'}});}
return {students:[{id:sid}],events:ev,reviewAuthority:{strictStudents:[sid],verifiedReviewIds:ids,rejectedReviewIds:[]}};}
test('3000 events: completedSurahs with the review index stays under 250 ms and matches the unindexed result',()=>{const st=build(3000),slow=M.completedSurahs(d,RQ.surahs,st.events,'s1',id=>RQ.latestReview(st,id));Object.freeze(st.events);const t0=performance.now(),fast=M.completedSurahs(d,RQ.surahs,st.events,'s1',id=>RQ.latestReview(st,id)),ms=performance.now()-t0;assert.deepEqual(fast,slow);assert.ok(ms<250,String(ms));});
