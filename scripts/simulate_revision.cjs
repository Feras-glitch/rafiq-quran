/* Deterministic engineering workload simulation; no claim about learning outcomes. */
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const S=require('../dist/revision-core.js'),C=require('../dist/cumulative-core.js'),M=require('../dist/mushaf-core.js'),L=require('../dist/learning-core.js'),RQ=require('../dist/core.js');
const data=require('../dist/data/mushaf.json'),coverage=C.createCoverage(data),words=new Map(data.words.map(w=>[w[0],w]));
function simulate(config){
 const st={...RQ.migrate(),students:[{id:'simulation',name:'طالب محاكاة',age:8,level:'foundation',reviewLines:config.lines,reviewLimit:config.items}],activeStudentId:'simulation',events:[]};
 let serial=0,cursor=77705,reviewCount=0,maxDelay=0,maxBacklog=0,maxSelectedLines=0;const known=new Set(),daily=[];
 function save(payload,day){const e={id:'sim_'+serial++,studentId:'simulation',type:'submission',createdAt:day+'T10:00:00Z',payload:{note:'',audio:'data:audio/wav;base64,AAAA',...payload,studyDay:day}};RQ.validateEvent(e);M.validateStudy(data,payload.study,words.get(payload.study.fromWord)[1],payload.fromAyah,payload.toAyah);st.events.push(e);for(let n=payload.study.fromWord;n<=payload.study.toWord;n++)known.add(n);return e;}
 for(let n=0;n<180;n++){
  const day=S.plus('2026-01-01',n),absent=n>=60&&n<74||n%7===6;
  if(absent)continue;
  if(n%config.newEvery===0&&cursor<=data.words.at(-1)[0]){
   const surah=RQ.surahs.find(s=>s.id===words.get(cursor)[1]),quota=config.changeQuota?['3','6','10'][Math.floor(n/21)%3]:config.quota;
   const study=M.plan(data,surah.id,1,surah.count,quota,cursor),a=words.get(study.fromWord),b=words.get(study.toWord);
   save({surah:surah.name,range:'تعلم اصطناعي',fromAyah:a[2],toAyah:b[2],kind:'memorization',study},day);cursor=study.toWord+1;
  }
  const plans=S.plans(st,'simulation',data),seen=new Set();
  for(const p of plans.filter(p=>p.automatic))for(let w=p.ledger.fromWord;w<=p.ledger.toWord;w++){assert.ok(!seen.has(w),'overlapping automatic words');seen.add(w);}
  assert.deepEqual([...seen].sort((a,b)=>a-b),[...known].sort((a,b)=>a-b),'lost evidence');
  const p=C.organize(st,'simulation',day,L.reviewQueue(plans,st.events,'simulation'),coverage,S.eventDay,S.plus);
  assert.ok(p.lines<=config.lines);assert.ok(p.selected.length<=config.items);
  const chosen=new Set();
  for(const item of p.selected){
   for(const w of item.coverage.words){assert.ok(!chosen.has(w));chosen.add(w);}
   const ctx=L.reviewContext(item,st.students[0]),e=save({...ctx.assignment,kind:ctx.kind},day),rating=n%11===0?1:n%5===0?2:3;
   st.events.push({id:'teacher_'+serial++,studentId:'simulation',type:'review',createdAt:day+'T12:00:00Z',payload:{submissionId:e.id,result:rating===3?'approved':'practice',note:'',criteria:{recall:rating},scheduleMode:'adaptive-v1'}});reviewCount++;
  }
  maxDelay=Math.max(maxDelay,p.diagnostics.oldestDays);maxBacklog=Math.max(maxBacklog,p.diagnostics.overdueCount);maxSelectedLines=Math.max(maxSelectedLines,p.lines);
  daily.push({day,knownWords:known.size,overdue:p.diagnostics.overdueCount,oldestDays:p.diagnostics.oldestDays,selected:p.selected.length,lines:p.lines});
 }
 return {scenario:config,days:180,activeDays:daily.length,absence:'14 consecutive days plus one weekly day',knownWordTokens:known.size,reviewAttempts:reviewCount,maxDelayDays:maxDelay,maxOverdueSegments:maxBacklog,maxSelectedLines,invariants:{noOverlappingAutomaticWords:true,noLostEvidence:true,sourceBoundsValid:true,dailyLimitsRespected:true},finalDay:daily.at(-1),note:'Synthetic recall outcomes and workload. Does not establish educational effectiveness, optimal intervals or real-device performance.'};
}
const result={version:'0.10-test',results:[simulate({name:'gradual',lines:15,items:3,quota:'3',newEvery:3}),simulate({name:'overloaded-changing-quotas',lines:6,items:1,changeQuota:true,newEvery:1})]};
const output=process.argv[2];if(output)fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
