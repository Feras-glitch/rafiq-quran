// Build 13 (agreed 10–11 Nov 2026): three things for a memorization that holds — a gap before the second recital of the day, «أكمل من هنا» (entering the
// memorized text from the middle), «عرض الأسبوع» (the week's portions joined in one sitting) — and the owner's decision «السورة كاملة فقط» for the voice mushaf.
// Every test here fails on build 12 (11e0ab8).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {decl}=require('./source.cjs');
const M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js'),A=require('../dist/activity-core.js'),V=require('../dist/voice-mushaf-core.js'),data=require('../dist/data/mushaf.json');
const read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8'),sid='c'.repeat(32),fam='f'.repeat(32),S=RQ.surahs,name=i=>S.find(s=>s.id===i).name;
let n=0;const id=()=>(++n).toString(16).padStart(32,'0');
const lesson=(surah,from,to,day,x={})=>({id:id(),type:'submission',studentId:sid,createdAt:day+'T10:00:00.000Z',payload:{surah:name(surah),fromAyah:from,toAyah:to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',studyDay:day,...x}});
const heard=(sub,recall=3,at='2026-11-11T12:00:00.000Z')=>({id:id(),type:'review',studentId:sid,createdAt:at,payload:{submissionId:sub.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:0,fluency:0,recall},recallEvidence:'observed-first',by:'family',familyJudgement:recall===3?'by-heart':'little-help',familyAccount:fam}});
const take=(unit,session,i,day,x={})=>{const seg=unit.segments[i],s=S.find(z=>z.id===seg.surah),whole=seg.from===1&&seg.to===s.count;return {id:id(),type:'submission',studentId:sid,createdAt:day+'T11:00:00.000Z',payload:{surah:s.name,fromAyah:seg.from,toAyah:seg.to,kind:'memorization',range:'x',note:'',audio:'data:audio/webm;base64,AAAA',studyDay:day,purpose:whole?'surah-recital':'sard',study:M.plan(data,s.id,seg.from,seg.to,whole?'surah':'pages2'),witnessed:true,retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},sard:{unit:unit.id,session,part:i,of:unit.segments.length},...x}};};
// weekShow() and sardChunks() as the app has them, run over a fixture
const src=(()=>{const l=read('live-recital.js');return decl(l,'const WEEK_DAYS')+decl(l,'let weekMemo')+decl(l,'function sardChunks(')+decl(l,'function weekShow(');})();
const shift=(day,k)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+k);return d.toISOString().slice(0,10);};
function week(events,today){const state={activeStudentId:sid,events},look=i=>events.filter(e=>e.type==='review'&&e.payload.submissionId===i).at(-1)||null,
  localDay=d=>d?shift(today,-Math.round((Date.now()-d.getTime())/864e5)):today;
  return new Function('state','mushaf','RQMushaf','surahs','localDay','witnessReview',src+';return {weekShow,sardChunks,WEEK_DAYS,WEEK_DUE};')(state,data,M,S,localDay,look);}

test('the second recital of the day opens three hours after the lesson, not at once; the evening reminder asks for it',()=>{
  const l=read('learning.js');assert.match(l,/const SECOND_GAP_HOURS = 3;/);
  const opens=new Function('todayLesson','state','SECOND_GAP_HOURS',decl(l,'function secondOpensAt(')+';return secondOpensAt;');
  assert.equal(opens(()=>({createdAt:'2026-11-11T07:00:00.000Z'}),{activeStudentId:sid},3)(sid),Date.parse('2026-11-11T10:00:00.000Z'));assert.equal(opens(()=>null,{activeStudentId:sid},3)(sid),null);
  const steps=decl(l,'function sessionSteps(');
  assert.match(steps,/locked = opens !== null && Date\.now\(\) < opens && !secondDoneToday\(c\.studentId\);/);assert.match(steps,/steps\.find\(x => !x\.done && !x\.locked\)/,'a locked step is never the next step');assert.match(steps,/rest: !next && locked \? opens : null/);
  assert.match(decl(l,'function sessionMarkup('),/id="sessionRest"/);assert.match(l,/Date\.now\(\) >= secondOpensAt\(/,'the page of the second recital itself stays closed until then');
  assert.match(fs.readFileSync(__dirname+'/../native/android/src/org/rafiq/quran/ReminderReceiver.java','utf8'),/سمّع درس اليوم مرة ثانية من حفظك قبل النوم\./);assert.match(read('reminders.js'),/درس اليوم مرة ثانية من الحفظ/);});

test('«أكمل من هنا»: an ayah from the middle of what he holds, and the ayat after it; never outside it, never past the end of the surah',()=>{
  const held=[{surah:67,from:1,to:22},{surah:78,from:1,to:30},{surah:112,from:1,to:4}],r=A.continueRound(data,held,7);
  assert.equal(r.length,5);assert.deepEqual(A.continueRound(data,held,7),r,'the same seed gives the same round');assert.notDeepEqual(A.continueRound(data,held,8).map(x=>x.surah+':'+x.ayah),r.map(x=>x.surah+':'+x.ayah));
  for(const q of r){const top=held.find(h=>h.surah===q.surah).to;assert.ok(q.ayah>=1&&q.ayah<top,'there is something to continue with');assert.ok(q.next.length>=1&&q.next.length<=3);
    assert.deepEqual(q.next.map(x=>x.ayah),q.next.map((_,i)=>q.ayah+1+i));assert.ok(q.next.at(-1).ayah<=top,'not past what he holds');
    assert.deepEqual(q.words,data.words.filter(w=>w[1]===q.surah&&w[2]===q.ayah&&!/^[٠-٩]+$/.test(w[4])&&!String(w[4]).includes('۞')).map(w=>w[4]));}
  for(const a of r)for(const b of r)if(a!==b&&a.surah===b.surah)assert.ok(Math.abs(a.ayah-b.ayah)>3,'no question answers another');
  assert.deepEqual(A.continueRound(data,[],1),[]);assert.deepEqual(A.continueRound(data,[{surah:108,from:3,to:3}],1),[],'one ayah has nothing after it');
  const last=A.continueRound(data,[{surah:112,from:1,to:4}],3,5,3);assert.ok(last.every(q=>q.next.at(-1).ayah<=4));
  const a=read('activities.js');assert.match(a,/\['continue', 'أكمل من هنا'\]/);assert.match(a,/RQActivity\.continueRound\(/);assert.match(a,/\['next', 'continue', 'similar', 'repeat', 'hard'\]\.includes\(activityMode\)/);});

test('«عرض الأسبوع»: the lessons since the last show, joined; due after four days of lessons; each part within one recording\'s reference',()=>{
  const today='2026-11-11',days=[-3,-2,-1,0].map(k=>shift(today,k)),ev=[lesson(68,1,9,days[0]),lesson(68,10,20,days[1]),lesson(68,21,33,days[2]),lesson(68,34,45,days[3])];
  const w=week(ev,today),s=w.weekShow();assert.equal(w.WEEK_DAYS,7);assert.equal(w.WEEK_DUE,4);
  assert.equal(s.days,4);assert.equal(s.due,true);assert.equal(s.unit.id,'week:20261111');assert.equal(s.unit.kind,'week');assert.deepEqual([s.unit.from,s.unit.to],[[68,1],[68,45]]);
  assert.ok(s.unit.segments.length>=2,'forty-five ayat of Al-Qalam are more than one recording\'s two pages');let at=1;
  for(const g of s.unit.segments){assert.equal(g.surah,68);assert.equal(g.from,at);at=g.to+1;M.validateStudy(data,M.plan(data,68,g.from,g.to,'pages2'),68,g.from,g.to);}assert.equal(at,46,'every ayah once, in order');
  const three=week(ev.slice(1),today).weekShow();assert.equal(three.days,3);assert.equal(three.due,false);assert.ok(three.unit,'it can be shown before it is due');
  /* review of build 13 (N-A69-B13-02): this line asserted that a lesson older than the week drops out; what was never shown stays due */{const old=week([lesson(67,1,5,shift(today,-7))],today).weekShow();assert.deepEqual(old.unit.segments,[{surah:67,from:1,to:5}]);assert.equal(old.due,true);assert.equal(old.overdue,true);}assert.deepEqual(week([lesson(67,1,5,shift(today,-6))],today).weekShow().unit.segments,[{surah:67,from:1,to:5}]);
  assert.equal(week(ev.map(e=>({...e,studentId:'d'.repeat(32)})),today).weekShow().unit,null);
  assert.equal(week([lesson(67,1,5,today,{purpose:'surah-recital'}),lesson(67,1,5,today,{reviewOf:'x'}),lesson(67,1,5,today,{kind:'reading'}),lesson(67,1,5,today,{origin:'prior'})],today).weekShow().unit,null,'only new lessons');
  // a short surah learned whole, with the portions of another: the whole surah is one part, a direct recital of its own
  const mixed=week([lesson(112,1,4,days[2]),...ev.slice(0,2)],today).weekShow();assert.deepEqual(mixed.unit.segments.find(g=>g.surah===112),{surah:112,from:1,to:4});assert.equal(mixed.days,3);
  assert.deepEqual(w.sardChunks(S.find(z=>z.id===67),1,30),[{surah:67,from:1,to:30}]);});

test('a show recited from memory in one sitting closes the week: what was shown is not asked again, what came after is',()=>{
  const today='2026-11-11',d=k=>shift(today,k),ev=[lesson(67,1,5,d(-4)),lesson(67,6,11,d(-3)),lesson(67,12,18,d(-2))],unit=week(ev,d(-2)).weekShow().unit,sess='a'.repeat(32);
  assert.equal(unit.id,'week:'+d(-2).replace(/-/g,''));
  const takes=unit.segments.map((_,i)=>take(unit,sess,i,d(-2)));for(const t of takes)RQ.validateEvent(t);
  const shown=[...ev,...takes,...takes.map(t=>heard(t))];assert.equal(week(shown,today).weekShow().unit,null);assert.equal(week(shown,today).weekShow().last,d(-2));
  const after=week([...shown,lesson(67,19,24,d(-1)),lesson(67,25,30,today)],today).weekShow();assert.deepEqual([after.unit.from,after.unit.to,after.days],[[67,18],[67,30],2]); /* build 29: the next show starts at the joint, the last ayah already shown */
  // helped in one part, unjudged, a sitting that stopped, recordings made alone: the week stays open
  const helped=[...ev,...takes,...takes.map((t,i)=>heard(t,i?3:2))];assert.equal(week(helped,today).weekShow().unit.from[1],1);
  assert.equal(week([...ev,...takes],today).weekShow().last,null);assert.equal(week([...ev,...takes.slice(1),...takes.slice(1).map(t=>heard(t))],today).weekShow().last,null);
  const alone=takes.map(t=>({...t,payload:{...t.payload,witnessed:undefined}}));assert.equal(week([...ev,...alone,...alone.map(t=>heard(t))],today).weekShow().last,null);
  // the record: a week unit is a date, nothing else
  const bad=u=>()=>RQ.validateEvent(take({...unit,id:u},sess,0,d(-2)));assert.throws(bad('week:2026111'),/السرد/);assert.throws(bad('week:x'),/السرد/);assert.throws(bad('day:20261109'),/السرد/);
  const l=read('live-recital.js');assert.match(l,/key: 'unit:' \+ week\.unit\.id/);assert.match(l,/live\.sard\.unit\.kind === 'week'\s*\? RQMushaf\.sardStatus\(\[live\.sard\.unit\]/);
  assert.match(read('learning.js'),/id="sessionWeek"/);assert.match(read('app.js'),/id="weekDue"/);});

test('«السورة كاملة فقط»: a surah enters the voice mushaf by one approved recording of all of it; approved portions are kept aside and can be heard',()=>{
  const sub=(i,from,to)=>({id:'s'+i,type:'submission',studentId:'a',createdAt:'2026-11-0'+i+'T10:00:00Z',payload:{surah:'الإخلاص',fromAyah:from,toAyah:to,range:'x',kind:'memorization',note:'',audio:'data:audio/wav;base64,AAAA'}}),
    rev=(i,x={})=>({id:'r'+i,type:'review',studentId:'a',createdAt:'2026-11-0'+i+'T12:00:00Z',payload:{submissionId:'s'+i,result:'practice',note:'',nextDate:'',criteria:{accuracy:3,fluency:3,recall:0},recallEvidence:'not-assessed',voiceMushaf:'approved-recording',by:'family',...x}}),
    st=evs=>({students:[{id:'a'}],events:evs,reviewAuthority:{strictStudents:['a'],verifiedReviewIds:[],familyReviewIds:evs.filter(e=>e.type==='review').map(e=>e.id)}}),
    col=evs=>V.collection(st(evs),'a',data),ch=evs=>col(evs).surahs.find(s=>s.id===112);
  const halves=[sub(1,1,2),rev(1),sub(2,3,4),rev(2)],h=ch(halves);
  assert.deepEqual([h.clips.length,h.playlist.length,h.covered,h.wholeTake,h.continuous],[0,0,0,false,false],'two halves that cover it are not the surah');assert.deepEqual(h.portions.map(p=>[p.submissionId,p.from,p.to]),[['s1',1,2],['s2',3,4]]);
  assert.deepEqual([col(halves).whole,col(halves).waiting,col(halves).covered],[0,2,0]);assert.equal(V.eligible(st(halves),'a',data,'s1'),true);
  const whole=[...halves,sub(3,1,4),rev(3,{familyRelay:'teacher',heardBy:{name:'الشيخ أحمد',rank:'mujaz'}})],c=ch(whole),all=col(whole);
  assert.deepEqual(c.playlist.map(p=>p.submissionId),['s3']);assert.deepEqual([c.covered,c.wholeTake,c.portions.length],[4,true,2]);assert.deepEqual([all.whole,all.waiting,all.covered],[1,2,4]);
  assert.deepEqual(all.tierSurahs,{signed:0,mujaz:1,teacher:0,family:0});
  const v=read('voice-mushaf.js');assert.match(v,/id="voicePortions"/);assert.match(v,/تنتظر تسجيل السورة كاملة/);assert.match(v,/c\.tierSurahs/);
  assert.match(read('live-recital.js'),/id="livePortion"/);});
