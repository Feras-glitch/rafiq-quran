// Build 9 (owner, 10 Nov 2026): the approved recording is the building block of the child's voice mushaf. The family's approvals enter it on the
// certificate's terms, each approval says who approved, a live recital is recorded and judged at once, and a recording may leave as an audio file.
// Every test here fails on build 8 (9322218).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {decl}=require('./source.cjs');
const RQ=require('../dist/core.js'),V=require('../dist/voice-mushaf-core.js');
const m=JSON.parse(fs.readFileSync(__dirname+'/../dist/data/mushaf.json')),read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8');
const fam='f'.repeat(32);
const sub=(id,from,to,at='2026-11-10T10:00:00Z')=>({id,type:'submission',studentId:'a',createdAt:at,payload:{surah:'الإخلاص',fromAyah:from,toAyah:to,range:`${from}-${to}`,kind:'memorization',note:'',audio:'data:audio/webm;base64,AAAA'}});
const famReview=(id,subId,x={},at='2026-11-10T12:00:00Z')=>({id,type:'review',studentId:'a',createdAt:at,payload:{submissionId:subId,kind:'memorization',result:'approved',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',by:'family',familyJudgement:'by-heart',familyRecitation:'correct',familyAccount:fam,voiceMushaf:'approved-recording',...x}});
const st=(events,family=[],verified=[])=>({students:[{id:'a'}],events,reviewAuthority:{strictStudents:['a'],verifiedReviewIds:verified,familyReviewIds:family}});
const chapter=s=>V.collection(s,'a',m).surahs.find(x=>x.id===112);

test('who heard: a name and a rank beside the teacher\'s judgement the family enters — and nowhere else',()=>{
  const ok=famReview('r1','s1',{familyRelay:'teacher',heardBy:{name:'الشيخ أحمد',rank:'mujaz'}});RQ.validateEvent(ok);RQ.validateEvent(famReview('r1','s1',{familyRelay:'teacher',heardBy:{name:'الأستاذة مريم',rank:'teacher'}}));
  for(const bad of [{heardBy:{name:'الشيخ أحمد',rank:'mujaz'}},{familyRelay:'teacher',heardBy:{name:'',rank:'mujaz'}},{familyRelay:'teacher',heardBy:{name:'x',rank:'ijazah'}},{familyRelay:'teacher',heardBy:{name:'<b>',rank:'teacher'}},{familyRelay:'teacher',heardBy:{name:'ا'.repeat(61),rank:'teacher'}},{familyRelay:'teacher',heardBy:{name:'x',rank:'teacher',sanad:'y'}},{familyRelay:'teacher',heardBy:'الشيخ'}])
    assert.throws(()=>RQ.validateEvent(famReview('r1','s1',bad)),/من سمع/,JSON.stringify(bad));});
test('the family\'s approval enters the voice mushaf when this account issued it — and only then',()=>{
  const events=[sub('s1',1,4),famReview('r1','s1')];
  assert.equal(chapter(st(events,['r1'])).covered,4);assert.equal(chapter(st(events,[])).covered,0,'not in this account\'s registry');
  assert.equal(chapter(st([sub('s1',1,4),famReview('r1','s1',{voiceMushaf:'excluded'})],['r1'])).covered,0);
  assert.equal(chapter(st([sub('s1',1,4),famReview('r1','s1',{result:'practice',criteria:{accuracy:0,fluency:0,recall:3},familyRecitation:'unchecked',voiceMushaf:'excluded'})],['r1'])).covered,0,'«من حفظه» alone does not enter');
  const later=[...events,famReview('r2','s1',{result:'practice',criteria:{accuracy:2,fluency:2,recall:3},familyRecitation:'mistakes',voiceMushaf:'excluded'},'2026-11-11T09:00:00Z')];
  assert.equal(chapter(st(later,['r1','r2'])).covered,0,'a later judgement takes the recording out');});
test('every recording carries who approved it; for the same ayat the higher approval is the one heard; each ayah is counted once',()=>{
  const events=[sub('s1',1,4),famReview('r1','s1'),sub('s2',1,4,'2026-11-09T10:00:00Z'),famReview('r2','s2',{familyRelay:'teacher',heardBy:{name:'الشيخ أحمد',rank:'mujaz'}},'2026-11-09T12:00:00Z'),sub('s3',1,2),famReview('r3','s3',{familyRelay:'teacher'})];
  const c=chapter(st(events,['r1','r2','r3']));
  /* build 13 (owner, 11 Nov 2026): «السورة كاملة فقط» — the half-surah recording s3 is kept aside as an approved portion, it is not of the mushaf */
  assert.equal(JSON.stringify(c.clips.map(x=>[x.submissionId,x.tier,x.by]).sort()),JSON.stringify([['s1','family',''],['s2','mujaz','الشيخ أحمد']]));
  assert.equal(JSON.stringify(c.portions.map(x=>[x.submissionId,x.tier,x.from,x.to])),JSON.stringify([['s3','teacher',1,2]]));
  assert.deepEqual(c.playlist.map(x=>x.submissionId),['s2'],'the sheikh\'s approval, though the family\'s is newer');
  assert.deepEqual(V.collection(st(events,['r1','r2','r3']),'a',m).tiers,{signed:0,mujaz:4,teacher:0,family:0});
  assert.deepEqual(V.collection(st(events.slice(0,2),['r1']),'a',m).tiers,{signed:0,mujaz:0,teacher:0,family:4});
  const signed={...famReview('r9','s1',{},'2026-11-08T12:00:00Z')};delete signed.payload.by;delete signed.payload.familyJudgement;delete signed.payload.familyRecitation;delete signed.payload.familyAccount;
  assert.equal(chapter(st([sub('s1',1,4),signed],[],['r9'])).clips[0].tier,'signed');assert.deepEqual(V.TIER,{family:1,teacher:2,mujaz:3,signed:4});});
test('«كالشهادة»: the family judgement admits the recording when recited from memory and judged correct, on whole ayat, with its audio',()=>{
  const f=decl(read('app.js'),'async function addFamilyJudgement(');
  assert.match(f,/const voice =\s*j\.accuracy === 3 &&\s*j\.fluency === 3 &&\s*sub\.payload\.audio &&/);assert.match(f,/RQVoiceMushaf\.scope\(/);assert.match(f,/voiceMushaf: voice\b/);
  assert.equal(/voiceMushaf: 'excluded'\s*\}/.test(f),false,'no family judgement is kept out by rule any more');
  assert.match(f,/\(last\.payload\.voiceMushaf \|\| 'excluded'\) === voice/,'an approval from before build 9 can be entered again');
  assert.match(f,/\.\.\.\(heardBy \? \{ heardBy \} : \{\}\)/);
  const pa=read('private-audio.js');assert.match(pa,/if \(review\.payload\.by !== 'family' \|\| review\.proof\) \{/,'a family approval has no signature to verify before playing');});
test('the wording describes who approved, never an ijazah for the recording; the family\'s entry is said to be the family\'s',()=>{
  const a=read('app.js'),v=read('voice-mushaf.js');
  assert.match(a,/الإجازة يمنحها الشيخ نفسه؛ هذا وصف لمن سمع، لا إجازة للتسجيل/);assert.match(a,/كما أدخلته الأسرة/);assert.match(v,/كما أدخلته الأسرة/);
  for(const t of [a,v,read('live-recital.js')])assert.equal(/تسجيل مجاز|سورة مجازة|مصحف مجاز/.test(t),false);
  assert.match(v,/id="voiceTeacherOnly"/);assert.match(v,/voiceMushafSurah = s\.id;/,'the buttons play the surah the page shows');});
test('an approved recording leaves as an ordinary audio file, named by surah and ayat; the phone saves audio names and nothing looser',()=>{
  const v=read('voice-mushaf.js'),env={};vm.runInNewContext(decl(v,'const VOICE_EXT =')+';'+decl(v,'function voiceFileName(')+';this.f=voiceFileName;',env);
  assert.equal(env.f(114,{from:1,to:6,recordedAt:'2026-11-10T10:00:00Z'},'audio/mp4'),'rafiq-voice-114-001-006-20261110.m4a');assert.equal(env.f(67,{from:9,to:16,recordedAt:'2026-11-10T10:00:00Z'},'audio/webm;codecs=opus'),'rafiq-voice-067-009-016-20261110.webm');
  assert.match(decl(v,'async function exportVoiceClip('),/requireAdult\(\);/);assert.match(v,/RQVoiceMushaf\.eligible\(state, sid, mushaf, clip\.submissionId\)/);
  const js=/\/\^rafiq-\[A-Za-z0-9-\]\+\\\.\(([a-z0-9|]+)\)\$\//.exec(read('native-export-core.js'))[1].split('|'),java=/rafiq-\[A-Za-z0-9-\]\+\\\\\.\(([a-z0-9|]+)\)/.exec(fs.readFileSync(__dirname+'/../native/android/src/org/rafiq/quran/NativePackageExport.java','utf8'))[1].split('|');
  for(const ext of ['m4a','webm'])for(const list of [js,java])assert.ok(list.includes(ext),ext);for(const list of [js,java])for(const no of ['exe','apk','html','js'])assert.equal(list.includes(no),false);});
test('the live recital: adults only, recorded, approved only when the adult ended it, judged with the ordinary box',()=>{
  const l=read('live-recital.js'),r=read('recording.js');
  assert.match(decl(l,'function livePage('),/if \(isChildView\(\)\) return home\(\);/);assert.match(l,/familyJudgeMarkup\(sub\)/);
  const d=decl(l,'function liveDraftReady(');assert.match(d,/if \(!live\.finish\) \{\s*live\.phase = 'idle';/);assert.match(d,/approveRecordingDraft\(true\)/);
  assert.match(l,/retrievalEvidence: \{ version: 1, phase: 'cold-recall', firstRecall: null \}/);assert.match(l,/await recordingManager\?\.stop\(false\);/);
  assert.match(r,/if \(typeof liveDraftReady === 'function' && liveDraftReady\(ctx\)\)\s*return;/);assert.match(r,/if \(quiet\) return event;/);
  assert.match(read('index.html'),/live-recital\.js/);assert.match(read('sw.js'),/'\.\/live-recital\.js'/);assert.match(read('app.js'),/live: 'تسميع مباشر'/);});
