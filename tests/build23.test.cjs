// Build 23: the five findings of ChatGPT's comprehensive review of main 439a043 (build 22), and the owner's decision on the fourth.
// N-FRESH-01: a teacher's «تلاوته صحيحة» with the memorization left unjudged was offered for removal as a refusal.
// N-FRESH-02: a record without its study day was dated by UTC in the retention number (29 local days became «after a month»).
// N-FRESH-03: a recording whose sound was removed came back to «من ينتظر أن أسمعه؟» when its teacher was unlinked.
// N-FRESH-04 (owner, 14 Nov 2026, option a): with «أحتاج وقتًا أطول» the child's turn ends only when the child taps «انتهيت، نكمل»; no timer ends it,
//   repeated taps move one step, and stopping, leaving the page or changing the child cancels the wait for good.
// N-FRESH-05: the small explanatory text was below 4.5:1.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const RQ=require('../dist/core.js'),N=require('../dist/retention-core.js'),M=require('../dist/mushaf-core.js'),Q=require('../dist/talqin-core.js'),J=require('../dist/journey-core.js'),
  data=require('../dist/data/mushaf.json'),{decl}=require('./source.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'../dist',f),'utf8'),sid='kid_b23',audio='data:audio/webm;base64,'+'QUJD'.repeat(50);
let n=0;const id=()=>'b23_'+(++n).toString(36).padStart(5,'0'),name=i=>RQ.surahs.find(s=>s.id===i).name;
function sub(s,from,to,createdAt,x={}){const e={id:id(),type:'submission',studentId:sid,createdAt,payload:{surah:name(s),fromAyah:from,toAyah:to,range:'x',kind:'memorization',note:'',audio,
  study:M.plan(data,s,from,to,'pages2'),...x}};RQ.validateEvent(e);return e;}
function teacher(s,createdAt,accuracy,recall,approved=accuracy===3&&recall===3){const e={id:id(),type:'review',studentId:sid,createdAt,payload:{submissionId:s.id,kind:'memorization',
  result:approved?'approved':'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy,fluency:accuracy,recall},recallEvidence:recall?'cold-recording':'not-assessed'}};RQ.validateEvent(e);return e;}
const stateOf=events=>({activeStudentId:sid,students:[{id:sid,name:'اختبار',age:6,level:'foundation'}],events:RQ.sortEvents(events),
  reviewAuthority:{strictStudents:[sid],verifiedReviewIds:events.filter(e=>e.type==='review').map(e=>e.id),familyReviewIds:[],rejectedReviewIds:[]}});

test('N-FRESH-01: a teacher\'s judgement is a refusal only in the owner\'s three cases; an unjudged memorization is not one',()=>{
  const now=Date.parse('2026-11-14T10:00:00Z'),old='2026-10-01T10:00:00Z',at='2026-10-02T10:00:00Z',offered=(acc,rec)=>{const a=sub(112,1,2,old),r=teacher(a,at,acc,rec);return N.candidates(stateOf([a,r]),sid,data,now).some(x=>x.id===a.id);};
  assert.equal(offered(3,0),false,'«تلاوته صحيحة», memorization not judged: an approved reference, kept');
  assert.equal(offered(3,3),false,'approved');assert.equal(offered(0,0),false,'nothing judged');
  assert.equal(offered(2,0),true,'mistakes');assert.equal(offered(1,0),true,'recite again');
  assert.equal(offered(3,2),true,'with a little help: not memorized yet');assert.equal(offered(3,1),true,'again');});

test('N-FRESH-02: a record without its study day belongs to the child\'s local day in the retention number',()=>{
  // 00:30 local on 1 September: under Africa/Cairo its UTC date is 31 August
  const first=new Date(2026,8,1,0,30).toISOString(),late=new Date(2026,8,30,12,0).toISOString();
  const a=sub(112,1,2,first),b=sub(112,1,2,late,{retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}}),r=teacher(b,late,3,3);
  const env={state:stateOf([a,b,r]),mushaf:data,surahs:RQ.surahs,RQ,RQJourney:J};vm.runInNewContext(decl(read('journey.js'),'function retentionOf(')+';this.go=retentionOf;',env);
  const out=JSON.parse(JSON.stringify(env.go()));assert.equal(out.month.total,0,'29 local days are not a month');
  assert.doesNotMatch(read('journey.js')+read('learning.js')+read('finger-follow.js')+read('mushaf-core.js'),/createdAt\.slice\(0, 10\)/,'no UTC date as a day anywhere');});

test('N-FRESH-03: a recording without its sound and without a judgement that counts does not wait to be heard; the log says why',()=>{
  const a=sub(112,1,2,'2026-10-01T10:00:00Z'),p={...a,payload:{...a.payload,audio:RQ.PRUNED_AUDIO},pruned:{version:2,at:'2026-10-20T10:00:00.000Z',audio:'sha256:'+'0'.repeat(64),chars:audio.length,reason:'refused'}};
  const kept=sub(112,3,4,'2026-10-03T10:00:00Z'),st={...stateOf([p,kept]),reviewAuthority:{strictStudents:[sid],verifiedReviewIds:[],familyReviewIds:[],rejectedReviewIds:[]}};
  const env={state:st,RQ,esc:String};vm.runInNewContext(decl(read('app.js'),'function waitingSubs(')+decl(read('retention.js'),'function prunedNote(')+';this.go=waitingSubs;this.note=prunedNote;',env);
  assert.deepEqual(env.go(sid).map(e=>e.id),[kept.id]);assert.match(env.note(p),/لا حكم نافذ عليه الآن/);});

// The app's own talqin functions in a VM: the queue of a real portion in the slow mode, a page with the talqin box, and a clock that records timers.
function talqin({child=true}={}){
  const src=read('audio.js'),timers=[],els=new Map(),statuses=[],reached=[];
  const el=(idv)=>{if(!els.has(idv))els.set(idv,{id:idv,html:'',disabled:false,onclick:null,isConnected:true,set innerHTML(v){this.html=v;},get innerHTML(){return this.html;},
    insertAdjacentHTML(_,h){this.html+=h;if(h.includes('id="talqinDone"'))els.set('#talqinDone',{id:'#talqinDone',disabled:false,onclick:null});},querySelectorAll:()=>[],
    pause(){},removeAttribute(){},load(){},classList:{toggle(){}}});return els.get(idv);};
  el('#talqinPhase');el('#ayahPlayer');
  const env={RQAudioCore:{RECITER:'husary-64',reciter:x=>({id:x})},RQTalqin:Q,localStorage:{getItem:k=>k.startsWith('rafiq-talqin-slow')?'1':null,setItem(){},removeItem(){}},
    state:{activeStudentId:sid},$:k=>els.get(k)||null,document:{querySelectorAll:()=>[],dispatchEvent(){}},CustomEvent:class{},URL:{revokeObjectURL(){}},
    setTimeout:(f,ms)=>{timers.push({f,ms});return timers.length;},clearTimeout(){},isChildView:()=>child,hasVoice:()=>false,voiceButton:()=>'',playVoice:async()=>{},
    playVoiceAndWait:async()=>{},toast(){},keepAwake(){},clearReciterSegment(){},stopWordFollow(){},talqinRemember(){},talqinFailed:m=>{throw Error(m);},esc:String,fmt:String,
    audioStatus:m=>statuses.push(m),readerSurah:112,readerFrom:1,readerTo:4,window:{addEventListener(){}}};
  vm.runInNewContext([decl(src,'let audioDbPromise'),decl(src,'let audioLastEntry'),decl(src,'function talqinSlow('),decl(src,'function talqinCueSlot('),decl(src,'let talqinWaiting'),
    decl(src,'function talqinWaitFor('),decl(src,'function talqinContinue('),decl(src,'function stopRecitation('),decl(src,'async function playNextAyah(')].join('\n')+
    ';talqinStatus=e=>reached.push(audioIndex);this.start=q=>{audioQueue=q;audioIndex=0;audioRun++;return playNextAyah(audioRun);};this.idx=()=>audioIndex;this.stop=stopRecitation;this.waiting=()=>talqinWaiting;',
    Object.assign(env,{reached}));
  const queue=Q.sequence(112,1,4,{pauseFactor:2}).map(e=>({...e,play:false})).filter(e=>e.label);
  return {env,els,timers,statuses,reached,queue,done:()=>els.get('#talqinDone')};
}
test('N-FRESH-04: in the slow mode the child\'s turn waits for «انتهيت، نكمل»; no timer ends it',async()=>{
  const t=talqin();await t.env.start(t.queue);
  assert.equal(t.env.idx(),0);assert.ok(t.done(),'the button is shown');assert.match(t.els.get('#talqinPhase').html,/انتهيت، نكمل/);
  assert.equal(t.timers.length,0,'no timer was set for the turn');await new Promise(r=>setTimeout(r,50));assert.equal(t.env.idx(),0,'still waiting');
  t.done().onclick();await new Promise(r=>setImmediate(r));assert.equal(t.env.idx(),1,'one step');assert.equal(t.timers.length,0);
  const rest=src=>read('audio.js').includes(src);assert.ok(!rest('maxPause: 20'),'the old 20-second ceiling is gone');});
test('N-FRESH-04: tapping again, or tapping an earlier button, moves no further than one step',async()=>{
  const t=talqin();await t.env.start(t.queue);const first=t.done();
  first.onclick();first.onclick();first.onclick();await new Promise(r=>setImmediate(r));assert.equal(t.env.idx(),1,'three taps on one button: one step');
  first.onclick();await new Promise(r=>setImmediate(r));assert.equal(t.env.idx(),1,'the button of the turn before does nothing');
  t.done().onclick();await new Promise(r=>setImmediate(r));assert.equal(t.env.idx(),2);});
test('N-FRESH-04: stopping cancels the wait; a tap afterwards plays nothing and moves nothing',async()=>{
  const t=talqin();await t.env.start(t.queue);const button=t.done(),seen=t.reached.length;
  t.env.stop();assert.equal(t.env.waiting(),null);
  button.onclick();await new Promise(r=>setTimeout(r,30));assert.equal(t.reached.length,seen,'no entry was reached after stopping');assert.equal(t.timers.length,0);
  const src=read('audio.js');assert.match(src,/addEventListener\('hashchange', \(\) => \{\s*if \(talqinWaiting\) stopRecitation\(\);/,'leaving the page stops it');
  assert.match(read('app.js'),/await stopAllMedia\(true\);/,'changing the child stops all media (and so the wait)');assert.match(read('recording.js'),/function stopAllMedia[\s\S]{0,200}stopRecitation\(\)/);});
test('N-FRESH-04: without the slow mode the turn is still timed as before',async()=>{
  const t=talqin();t.env.localStorage.getItem=()=>null;await t.env.start(t.queue);assert.equal(t.timers.length,1,'one timer');assert.equal(t.done(),undefined);assert.ok(t.timers[0].ms<=12000);});

test('N-FRESH-05: the small explanatory text is at least 4.5:1 on white and on the page background',()=>{
  const css=read('style.css'),vars=[...css.matchAll(/--muted:(#[0-9a-f]{6})/g)].map(m=>m[1]),cream=/--cream:(#[0-9a-f]{6})/.exec(css)[1];
  const L=h=>{const c=h.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);return c[0]*0.2126+c[1]*0.7152+c[2]*0.0722;},
    C=(a,b)=>(Math.max(L(a),L(b))+0.05)/(Math.min(L(a),L(b))+0.05);
  assert.deepEqual(vars,[vars[0]],'one declaration');for(const bg of ['#ffffff',cream])assert.ok(C(vars[0],bg)>=4.5,`${vars[0]} on ${bg}`);});
