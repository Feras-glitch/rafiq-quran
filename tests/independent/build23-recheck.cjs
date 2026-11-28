/* Independent recheck of 9021da5. Synthetic data, actual app functions in a VM.
 * Run from repo root: TZ=Africa/Cairo node --test tests/independent/build23-recheck.cjs
 * Also run TZ=UTC, America/Los_Angeles, Asia/Kolkata, Pacific/Kiritimati.
 * This is NOT a real browser, microphone, reciter recording or child usability test.
 * Does not modify any earlier independent tool. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const RQ=require('../../dist/core.js'),M=require('../../dist/mushaf-core.js'),J=require('../../dist/journey-core.js'),N=require('../../dist/retention-core.js'),Q=require('../../dist/talqin-core.js'),data=require('../../dist/data/mushaf.json'),{decl}=require('../source.cjs');
const src=f=>fs.readFileSync(path.join(__dirname,'../../dist',f),'utf8'),sid='independent23',audio='data:audio/webm;base64,'+'QUJD'.repeat(50);let serial=0;
function sub(at,x={}) {const e={id:'b23audit_'+(++serial),type:'submission',studentId:sid,createdAt:at,payload:{surah:RQ.surahs.find(s=>s.id===112).name,fromAyah:1,toAyah:2,range:'x',kind:'memorization',note:'',audio,study:M.plan(data,112,1,2,'pages2'),...x}};RQ.validateEvent(e);return e;}
function review(s,accuracy,fluency,recall) {const e={id:'b23audit_'+(++serial),type:'review',studentId:sid,createdAt:s.createdAt,payload:{submissionId:s.id,kind:'memorization',result:accuracy===3&&fluency===3&&recall===3?'approved':'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy,fluency,recall},recallEvidence:recall?'observed-first':'not-assessed'}};RQ.validateEvent(e);return e;}
function state(events) {return {activeStudentId:sid,students:[{id:sid,name:'synthetic',age:6,level:'foundation'}],events:RQ.sortEvents(events),reviewAuthority:{strictStudents:[sid],verifiedReviewIds:events.filter(e=>e.type==='review').map(e=>e.id),familyReviewIds:[],rejectedReviewIds:[]}};}
test('C23-01: all 64 valid mixed teacher mark triples: only an explicit 1 or 2 is refusal',()=>{
 for(let a=0;a<=3;a++)for(let f=0;f<=3;f++)for(let r=0;r<=3;r++) {
  const s=sub('2026-09-01T12:00:00Z'),v=review(s,a,f,r),st=state([s,v]);
  const offered=N.candidates(st,sid,data,Date.parse('2026-11-14T12:00:00Z')).some(x=>x.id===s.id);
  assert.equal(offered,[a,f,r].some(x=>x===1||x===2),`${a}/${f}/${r}`);
  // Reconciliation projects a new immutable event array in the app; do not mutate a cached state in place.
  const rejected=state([s,v]);rejected.reviewAuthority.rejectedReviewIds=[v.id];rejected.reviewAuthority.verifiedReviewIds=[];
  assert.equal(N.candidates(rejected,sid,data,Date.parse('2026-11-14T12:00:00Z')).some(x=>x.id===s.id),false,'rejected authority cannot create refusal');
 }
});
test('C23-02: local midnight and end-of-day at 6/7/29/30 days, with and without mushaf',()=>{
 for(const [month,date] of [[8,1],[9,20],[2,1]])for(const hour of [0,23])for(const days of [6,7,29,30])for(const withData of [true,false]) {
  // Includes March and October/November daylight-saving transitions in the applicable test zones.
  const first=new Date(2026,month,date,hour,30).toISOString(),later=new Date(2026,month,date+days,hour,30).toISOString();
  const a=sub(first),b=sub(later,{retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}}),r=review(b,3,3,3),env={state:state([a,b,r]),RQ,RQJourney:J,surahs:RQ.surahs,mushaf:withData?data:null};
  vm.runInNewContext(decl(src('journey.js'),'function retentionOf(')+';this.go=retentionOf;',env);
  const got=env.go();assert.equal(got.week.total,days>=7&&days<30?1:0,`${hour}/${days}/${withData}`);assert.equal(got.month.total,days>=30?1:0);
 }
});
const tick=()=>new Promise(r=>setImmediate(r));
function harness({cue=false}={}) {
 const s=src('audio.js'),els=new Map(),store=new Map(),timers=[],listeners={},played=[],errors=[];let releaseCue;
 const make=id=>({id,disabled:false,html:'',isConnected:true,classList:{remove(){},add(){},toggle(){}},set innerHTML(v){this.html=v;if(id==='#talqinPhase')els.delete('#talqinDone');},get innerHTML(){return this.html;},insertAdjacentHTML(_,v){this.html+=v;if(v.includes('id="talqinDone"'))els.set('#talqinDone',make('#talqinDone'));},querySelectorAll:()=>[],pause(){},removeAttribute(){},load(){},play:async()=>{played.push('audio');}});
 els.set('#talqinPhase',make('#talqinPhase'));els.set('#ayahPlayer',make('#ayahPlayer'));store.set('rafiq-talqin-slow:'+sid,'1');
 const env={A:{RECITER:'husary-64',reciter:id=>({id})},RQ,RQTalqin:{...Q},state:{activeStudentId:sid},readerSurah:112,readerFrom:1,readerTo:4,audioPlayingReciter:'husary-64',surahBridge:()=>null,
  $:id=>els.get(id)||null,document:{querySelectorAll:()=>[],dispatchEvent(){}},window:{addEventListener:(t,f)=>listeners[t]=f},CustomEvent:class{},
  localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},URL:{revokeObjectURL(){}},
  setTimeout:(f,ms)=>{const t={f,ms,dead:false};timers.push(t);return t;},clearTimeout:t=>{if(t)t.dead=true;},
  hasVoice:()=>cue,isChildView:()=>true,voiceButton:()=>'',playVoice:async()=>{},playVoiceAndWait:()=>new Promise(r=>releaseCue=r),
  esc:String,fmt:String,audioStatus(){},clearReciterSegment(){},stopWordFollow(){},keepAwake(){},bindWordFollow(){},refreshReciterControls(){},refreshAudioStats:async()=>{},
  toast:m=>errors.push(m),talqinFailed:m=>errors.push(m),pauseOtherAudio(){},playbackGeneration:0,recordingManager:null,lockSigning(){},
  updateSettings:async change=>env.state=change(env.state),loadRecordingDrafts:async()=>{},student:()=>({age:6}),render(){},requireAdult:()=>{throw Error('unexpected');}};
 const names=['let audioDbPromise','let audioLastEntry','let talqinWaiting','function talqinSlow(','function talqinCueSlot(','function talqinStatus(','function talqinResumeKey(','function talqinSaved(','function talqinRemember(','function talqinWaitFor(','function talqinContinue(','function stopRecitation(','async function playNextAyah(','async function playTalqin(','function bindAudio('];
 vm.runInNewContext(names.map(n=>decl(s,n)).join('\n')+'\n'+decl(src('recording.js'),'function stopAllMedia(')+'\n'+decl(src('recording.js'),'async function prepareMediaPlayback(')+'\n'+decl(src('app.js'),'async function switchStudent(')+'\n'+s.slice(s.lastIndexOf("if (typeof window !== 'undefined')"))+`
 ;this.go={start:async(q,i=0)=>{audioQueue=q;audioIndex=i;audioRun++;await playNextAyah(audioRun);},resume:()=>playTalqin('husary-64',true),index:()=>audioIndex,wait:()=>talqinWaiting,stop:stopRecitation,bind:bindAudio,switchChild:switchStudent,saved:talqinSaved,queue:()=>audioQueue};`,env);
 const turn=(ayah=2,round=1)=>({play:false,phase:'repeat',surah:112,ayah,round,of:3,label:'synthetic child turn'});
 const queue=()=>[turn(1),turn(2),{self:true,src:'synthetic:test',ayah:3,phase:'listen',label:'synthetic sound'},turn(3)];
 return {env,els,store,timers,listeners,played,errors,turn,queue,go:env.go,done:()=>els.get('#talqinDone'),release:()=>releaseCue?.(),redraw:()=>{els.delete('#talqinDone');els.set('#talqinPhase',make('#talqinPhase'));env.go.bind();}};
}
test('C23-03: repeated and detached buttons cannot skip a turn after redraw',async()=>{
 const t=harness();await t.go.start(t.queue());const old=t.done();t.redraw();const fresh=t.done();assert.ok(fresh);assert.notEqual(fresh,old);
 old.onclick();fresh.onclick();old.onclick();await tick();assert.equal(t.go.index(),1);assert.equal(t.played.length,0);assert.equal(t.timers.length,0);assert.equal(t.errors.length,0);
 t.done().onclick();t.done()?.onclick();await tick();assert.equal(t.go.index(),2);assert.equal(t.played.length,1);
});
test('C23-04: stop, hash navigation, and real switchStudent each invalidate delayed clicks',async()=>{
 for(const action of ['stop','hash','switch']) {const t=harness();await t.go.start(t.queue());const old=t.done();
  if(action==='stop')t.go.stop();else if(action==='hash')t.listeners.hashchange();else await t.go.switchChild('other_child');
  old.onclick();old.onclick();await tick();assert.equal(t.go.wait(),null,action);assert.equal(t.played.length,0,action);assert.equal(t.errors.length,0,action);
  if(action==='switch')assert.equal(t.env.state.activeStudentId,'other_child');
 }
});
test('C23-05: cancellation while the spoken cue is pending never creates a wait or playback later',async()=>{
 for(const action of ['stop','switch']) {const t=harness({cue:true}),p=t.go.start(t.queue());
  if(action==='switch')await t.go.switchChild('other_child');else t.go.stop();t.release();await p;await tick();assert.equal(t.go.wait(),null);assert.equal(t.played.length,0);assert.equal(t.done(),undefined);}
});
test('C23-06: stopping saves ayah start for the original child; restart does not revive the old button',async()=>{
 const t=harness(),q=Q.sequence(112,1,4,{pauseFactor:2}),i=q.findIndex(e=>e.ayah===3&&e.play===false);assert.ok(i>0);
 // Saved-place policy uses the unmodified production queue. Only audio acquisition of the resumed model is replaced by a synthetic self source below.
 await t.go.start(q,i);const old=t.done();t.go.stop();const saved=t.go.saved();assert.ok(saved);assert.equal(q[saved.index].ayah,3);
 t.env.RQTalqin.sequence=(...args)=>Q.sequence(...args).map(e=>e.play===false?e:{...e,self:true,src:'synthetic:resume'});
 await t.go.resume();old.onclick();await tick();assert.equal(t.go.index(),saved.index);assert.equal(t.played.length,1);assert.equal(t.errors.length,0);
 t.env.state.activeStudentId='other_child';assert.equal(t.go.saved(),null,'resume is scoped to the child');
});
test('C23-07: redraw without the talqin phase cancels; no stale click resumes',async()=>{
 const t=harness();await t.go.start(t.queue());const old=t.done();t.els.delete('#talqinPhase');t.go.bind();old.onclick();await tick();assert.equal(t.go.wait(),null);assert.equal(t.played.length,0);
});
test('C23-08: normal mode remains timed and cue completion is token guarded',async()=>{
 const t=harness();t.store.set('rafiq-talqin-slow:'+sid,'0');await t.go.start(t.queue());assert.equal(t.go.wait(),null);assert.equal(t.timers.length,1);
 t.go.stop();t.timers[0].f();await tick();assert.equal(t.played.length,0);assert.equal(t.go.wait(),null);
});
