const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(){
 const calls=[],messages=[],nodes={recordError:{hidden:true,textContent:''},recordStatus:{textContent:''},microphoneSettings:{hidden:true}};
 const bridge={audioCaptureVersion:()=>1,startAudioCapture:id=>calls.push(['start',id]),stopAudioCapture:id=>calls.push(['stop',id]),cancelAudioCapture:id=>calls.push(['cancel',id]),openMicrophoneSettings:()=>calls.push(['settings'])};
 const context={window:{RQNative:bridge,addEventListener(){}},document:{addEventListener(){},querySelectorAll:()=>[],getElementById:id=>nodes[id]},navigator:{},recordContext:null,RQNativeRecorder:require('../dist/native-recorder.js'),RQRecorder:require('../dist/recorder-core.js'),AUDIO_LIMIT:100,Map,Date,Promise,clearInterval,setInterval,stopRecitation(){},$:s=>nodes[s.slice(1)],localDay:()=> '2026-10-21',toast:message=>messages.push(message)};
 vm.createContext(context);vm.runInContext(fs.readFileSync('dist/recording.js','utf8'),context);
 return {calls,messages,nodes,context,run:code=>vm.runInContext(code,context)};
}
test('APK can request native capture even when browser getUserMedia and MediaRecorder are absent',async()=>{
 const q=setup(),pending=q.run("startRecording({studentId:'child'})");assert.equal(q.calls[0][0],'start');
 q.context.window.RQNativeAudioEvent({id:q.calls[0][1],type:'error',name:'NotAllowedError'});await pending;
 assert.equal(q.nodes.recordError.hidden,false);assert.match(q.nodes.recordError.textContent,/الأذونات/);assert.equal(q.nodes.microphoneSettings.hidden,false);
 q.nodes.microphoneSettings.onclick();assert.equal(q.calls.at(-1)[0],'settings');
});
test('audio-source error becomes a lasting Arabic message and clears on an intentional retry',async()=>{
 const q=setup(),pending=q.run("startRecording({studentId:'child'})");
 q.context.window.RQNativeAudioEvent({id:q.calls[0][1],type:'error',name:'NotReadableError',message:'Could not start audio source'});await pending;
 assert.match(q.nodes.recordError.textContent,/تعذر فتح الميكروفون/);assert.doesNotMatch(q.nodes.recordError.textContent,/Could not/);
 const retry=q.run("startRecording({studentId:'child'})");assert.equal(q.nodes.recordError.hidden,true);
 await q.run('stopAllMedia()');await retry;
});
