// Writes a valid .rqbackup for restore tests, the benchmark and the phone test, with the format code of this repository.
// usage: node gen.cjs <out> [records=4] [mibPerRecord=1] [password] [kidId] [teacher=0|1]
//   teacher=1: every recording also gets a judgement signed by a synthetic teacher identity, carrying a teacher voice of the same size, and a word timing for that voice.
// Record ids carry the child's id, so files made for different children can be restored one after the other (review of 04d38c9).
const path=require('path'),D=path.join(__dirname,'..','..','..','dist')+path.sep,X=require(D+'backup-stream-core.js'),RQ=require(D+'core.js'),T=require(D+'trust-core.js'),M=require(D+'manual-timing-core.js'),fs=require('fs'),crypto=require('crypto'),mushaf=require(D+'data/mushaf.json');
const [out,n='4',mib='1',pass='bench-pass-12345',kidId='kid_bench',teacher='0']=process.argv.slice(2);
const kid={id:kidId,name:'طالب النسخة',age:8,level:'foundation'},bytes=Math.floor(+mib*1024*1024*3/4);
const audio=(prefix='data:audio/wav;base64,')=>prefix+crypto.randomBytes(bytes).toString('base64');
const subs=[...Array(+n)].map((_,i)=>({id:kidId+'_s'+i,studentId:kid.id,type:'submission',createdAt:new Date(Date.UTC(2026,9,1,8,0,i)).toISOString(),payload:{surah:'الإخلاص',range:'١–٤',note:'',fromAyah:1,toAyah:4,kind:'memorization'}}));
(async()=>{const fd=fs.openSync(out,'w');let total=0;const full=new Map(),sides=new Map();let events=[...subs];
 if(teacher==='1'){const identity=await T.unlockIdentity(await T.createIdentity('معلم اصطناعي',pass),pass);
  for(const s of subs){const fullSub={...s,payload:{...s.payload,audio:audio()}};full.set(s.id,fullSub);const ta=audio('data:audio/webm;base64,');
   const review=await T.signReview({id:kidId+'_r'+s.id.split('_s')[1],studentId:kid.id,type:'review',createdAt:new Date(Date.parse(s.createdAt)+3600000).toISOString(),payload:{submissionId:s.id,result:'approved',note:'',nextDate:'',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',teacherAudio:ta}},fullSub,identity);
   full.set(review.id,review);events.push(review);
   const d=M.describe([fullSub,review],kid.id,'review',review.id,mushaf,RQ.surahs);d.target={...d.target,...M.fingerprint(new Uint8Array(Buffer.from(ta.split(',')[1],'base64')))};
   sides.set(M.storageKey(d.target),{format:'rafiq-manual-timing',version:1,origin:'manual',target:d.target,durationMs:4000,segments:[[d.words[0][0],100,500]],revision:1});}}
 const state=RQ.migrate({students:[kid],activeStudentId:kid.id,events});
 for await(const c of X.produce({password:pass,setId:'gen_'+Date.now(),createdAt:new Date().toISOString(),app:'1.0',state,sideKeys:[...sides.keys()],io:{readEvent:async id=>full.get(id)||{...events.find(x=>x.id===id),payload:{...events.find(x=>x.id===id).payload,audio:audio()}},readSide:async k=>sides.get(k)}})){fs.writeSync(fd,c);total+=c.length;}
 fs.closeSync(fd);console.log(out,total,'events',events.length,'timings',sides.size);})();
