// Review 1.0, the rest of the recommendations (10 Nov 2026): «أين تختلف؟», the backup reminder, the exchange behind «متقدم», the recording bitrate.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {smart,decl,between,squash}=require('./source.cjs'); // review 1.0: the source is formatted; source text is compared without whitespace
const A=require('../dist/activity-core.js'),RQ=require('../dist/core.js'),mushaf=require('../dist/data/mushaf.json');
const norm=s=>s.normalize('NFD').replace(/[ً-ٰٟۖ-ۭـ࣓-ࣿ]/g,'').replace(/ٱ/g,'ا');
const ayah=(s,a)=>mushaf.words.filter(w=>w[1]===s&&w[2]===a&&!/^[٠-٩]+$/.test(w[4])).map(w=>w[4]);

test('«أين تختلف؟»: every pair is two different ayat of the mushaf text that share their first three words or more and then part',()=>{
  const pairs=A.similarPairs(mushaf);assert.equal(pairs.length,97);assert.equal(A.similarPairs(mushaf),pairs,'computed once');const seen=new Set();
  for(const p of pairs){const a=ayah(p.a.surah,p.a.ayah),b=ayah(p.b.surah,p.b.ayah);assert.deepEqual(p.a.words,a);assert.deepEqual(p.b.words,b);assert.ok(p.prefix>=A.SIMILAR_MIN);
    assert.deepEqual(a.slice(0,p.prefix).map(norm),b.slice(0,p.prefix).map(norm));assert.ok(a.length>p.prefix&&b.length>p.prefix,'each goes on');assert.notEqual(norm(a[p.prefix]),norm(b[p.prefix]),'and they part right after the shared words');
    assert.ok(p.a.surah!==p.b.surah||p.a.ayah!==p.b.ayah);const k=[p.a.surah,p.a.ayah,p.b.surah,p.b.ayah].join(':');assert.ok(!seen.has(k));seen.add(k);}
  const find=(s1,a1,s2,a2)=>pairs.some(p=>p.a.surah===s1&&p.a.ayah===a1&&p.b.surah===s2&&p.b.ayah===a2);
  assert.ok(find(113,1,114,1),'«قل أعوذ برب الفلق / الناس»');assert.ok(find(89,6,105,1),'«ألم تر كيف فعل ربك بعاد / بأصحاب الفيل»');assert.ok(find(90,4,95,4),'«لقد خلقنا الإنسان في كبد / في أحسن تقويم»');
  assert.ok(!pairs.some(p=>p.a.surah===77&&p.a.ayah===15&&p.b.surah===77&&p.b.ayah===19),'identical ayat are not a pair');});
test('«أين تختلف؟»: only pairs inside the surahs the child has memorized; the round is stable and walks through them',()=>{
  assert.equal(A.similarRound(mushaf,[112],0),null);assert.equal(A.similarRound(mushaf,[],0),null);
  const g=A.similarRound(mushaf,[114,113,112],0);assert.equal(g.total,1);assert.deepEqual([g.a.surah,g.b.surah],[113,114]);assert.equal(g.prefix,3);assert.ok(['a','b'].includes(g.ask)&&['a','b'].includes(g.firstChoice));
  assert.deepEqual(A.similarRound(mushaf,[114,113,112],5),A.similarRound(mushaf,[114,113,112],0),'one pair: it comes round again');
  const all=RQ.surahs.map(s=>s.id),asks=new Set(),firsts=new Set();for(let i=0;i<97;i++){const r=A.similarRound(mushaf,all,i);assert.equal(r.index,i);asks.add(r.ask);firsts.add(r.firstChoice);}assert.equal(asks.size,2);assert.equal(firsts.size,2,'the right answer is not always the first button');
  for(const p of [A.similarRound(mushaf,[89,105,90,95],0),A.similarRound(mushaf,[89,105,90,95],1)])assert.ok([89,105,90,95].includes(p.a.surah)&&[89,105,90,95].includes(p.b.surah));});

function fnOf(file,name,env){const text=fs.readFileSync('dist/'+file,'utf8'),a=text.indexOf('function '+name+'('),b=text.indexOf('\nfunction ',a+1);assert.ok(a>=0,name);return vm.runInNewContext(text.slice(a,b)+';'+name,env);}
test('backup reminder: none before a first recording; shown with no backup, or a week later when newer recordings exist',()=>{
  const day=864e5,now=Date.parse('2026-11-20T10:00:00Z'),sub=at=>({type:'submission',createdAt:new Date(at).toISOString()});let last=0;
  const env={state:{events:[]},runtimeAccount:{id:'a'},needsSetup:()=>false,lastBackupAt:()=>last,RQ,Math,Date},f=fnOf('app.js','backupReminderMarkup',env);
  assert.equal(f(now),'','nothing recorded: nothing to lose yet');env.state.events=[sub(now-3*day)];smart(f(now),/لم تُحفظ نسخة احتياطية بعد/);smart(f(now),/href="#transfer"/);
  last=now-2*day;assert.equal(f(now),'','a backup two days ago');last=now-8*day;smart(f(now),/مرّ ٨ أيام|مرّ 8 أيام|أيام/);env.state.events=[sub(now-9*day)];assert.equal(f(now),'','a week passed but nothing new since the backup');
  env.needsSetup=()=>true;env.state.events=[sub(now)];last=0;assert.equal(f(now),'');});
test('the exchange with a teacher and the signing are behind «متقدم»: off for a family that never imported a file, on for a teacher, and as the device was told',()=>{
  let stored=null;const env={state:{role:'family',imports:[]},runtimeAccount:{role:'family'},localStorage:{getItem:()=>stored}},f=fnOf('app.js','advancedOn',env);
  assert.equal(f(),false);env.state.imports=[{}];assert.equal(f(),true);env.state.imports=[];env.runtimeAccount={role:'teacher'};assert.equal(f(),true);stored='0';assert.equal(f(),false,'switched off on this device');env.runtimeAccount={role:'family'};stored='1';assert.equal(f(),true);
  const app=fs.readFileSync('dist/app.js','utf8');smart(app,/\(adv\?trustPanel\(\):''\)/);smart(app,/adv&&typeof qrScanPanel==='function'/);smart(app,/<option value="backup"\$\{adv\?'':' selected'\}>/);
  assert.ok(!app.includes('توقيت كلمات العوسي الذي ضبطته في الورشة لا يدخلها بعد'),'the stale warning (the Awsi timings do travel in the backup since A11) is gone');});
test('recordings: 64 kbps on the phone and in the browser',()=>{
  smart(fs.readFileSync('native/android/src/org/rafiq/quran/NativeAudioCapture.java','utf8'),/setAudioEncodingBitRate\(64000\)/);
  for(const f of ['recording.js','voices.js'])smart(fs.readFileSync('dist/'+f,'utf8'),/new MediaRecorder\(s,\{audioBitsPerSecond:64000\}\)/);});
// build 28 (owner, 19 Nov 2026): a recorded human voice first; until a phrase is recorded the device's Arabic voice says it (was: human voice only)
test('home voices: the twelve instruction phrases come first; a recorded voice before the device voice',()=>{
  const v=fs.readFileSync('dist/voices.js','utf8');smart(v,/function voiceWizardMarkup\(\)/);smart(v,/VOICE_SLOTS\.find\(s=>!hasVoice\(s\.slot\)\)/);smart(v,/if\(!v\)returnmachineSpeak\(voiceText\(slot\)\);/);});
