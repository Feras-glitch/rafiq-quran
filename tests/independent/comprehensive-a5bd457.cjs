const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {decl}=require('../source.cjs');
const read=name=>fs.readFileSync('dist/'+name+'.js','utf8');
function renderChild(hash) {
 const box={innerHTML:'',insertAdjacentHTML(){}}, noop=()=>{};
 const ctx={ready:true,accountLeaving:false,runtimeAccount:null,adultLocked:()=>false,state:{role:'student',students:[{id:'demo'}]},isChildView:()=>true,location:{hash},COLD_SAFE_PAGES:['lesson'],page:'lesson',downloadUrl:null,whoPending:false,document:{querySelectorAll:()=>[]},$:id=>id==='#main'?box:null,clearTimeout,playbackGeneration:0,recordingManager:null,talqinWaiting:{token:1,index:0},audioRun:1,audioQueue:[{}],audioTimer:null,audioBlobUrl:null};
 const pages='home plan settings lesson reader audio library transfer follow students about activities voiceMushaf voices witness live'.split(' ');
 ctx.titles=Object.fromEntries(pages.map(k=>[k,k]));
 for(const k of 'home plan settingsPage lesson reader audioPage library transfer follow students about activitiesPage voiceMushafPage voicesPage witnessPage livePage'.split(' '))ctx[k]=()=>k;
 for(const k of 'nav bind bindTeacherDrafts bindAccess bindDeferredFiles bindDraft bindAudio bindLearning bindActivities bindVoiceMushaf bindVoices bindReminders bindMushaf bindManualTimings bindReciterTiming bindVault bindAccountProfile updateRecordingUI connection showClockBanner pauseOtherAudio talqinRemember clearReciterSegment stopWordFollow audioStatus'.split(' '))ctx[k]=noop;
 vm.runInNewContext([decl(read('audio'),'function stopRecitation('),decl(read('recording'),'function stopAllMedia('),decl(read('app'),'function render('),'render()'].join('\n'),ctx);return {page:ctx.page,wait:ctx.talqinWaiting,output:box.innerHTML};
}
test('child render routes adult links to home',()=>{for(const hash of ['#settings','#transfer','#students','#about','#plan','#audio','#live'])assert.equal(renderChild(hash).output,'home')});
test('N-B26-03 full render of same lesson and child preserves the pending turn',()=>{const result=renderChild('#lesson');assert.equal(result.page,'lesson');assert.ok(result.wait,'render → stopAllMedia → stopRecitation cleared the pending turn')});
test('leaving lesson clears pending turn',()=>assert.equal(renderChild('#home').wait,null));
