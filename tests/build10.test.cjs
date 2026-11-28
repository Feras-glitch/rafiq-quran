// Build 10 (owner, 10 Nov 2026): the teacher or sheikh is usually far away, the child records in his own time, and every approval is of a recording.
// The signed exchange that existed behind «متقدم» in three buttons on each side. Every test here fails on build 9 (7fbb72d).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),{squash}=require('./source.cjs');
const {decl,between}=require('./source.cjs');
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const RQ=require('../dist/core.js'),L=require('../dist/learning-core.js'),T=require('../dist/trust-core.js'),C=require('../dist/crypto.js');
const read=f=>fs.readFileSync(__dirname+'/../dist/'+f,'utf8'),R=read('remote-teacher.js');

test('the trust settings keep what the family said of the teacher and the exchange word, and refuse a malformed one',()=>{
  const t=read('trust.js'),load=decl(t,'async function loadSecurity(');
  assert.match(load,/t\.rank === 'mujaz' \|\| t\.rank === 'teacher'\s*\? \{ rank: t\.rank \}\s*: \{\}/);
  assert.match(load,/typeof word !== 'string' \|\| word\.length < 12 \|\| word\.length > 200/);assert.match(load,/strictStudents: \[\.\.\.new Set\(raw\.strictStudents\)\],\s*exchange\s*\};/);});
test('the files between the two devices are sealed with the exchange word: the same envelope, nothing readable, a wrong word refused',async()=>{
  const C2=typeof C.encrypt==='function'?C:globalThis.RQCrypto,pack={format:'rafiq-quran',version:2,packageId:'p1',createdAt:'2026-11-10T10:00:00Z',kind:'submission',students:[{id:'a',name:'زيد',age:8,level:'foundation'}],events:[]};
  const env=await C2.encrypt(pack,'كلمة-التبادل-2026'),raw=JSON.stringify(env);
  assert.equal(env.format,'rafiq-encrypted');assert.equal(raw.includes('زيد'),false);assert.deepEqual(await C2.decrypt(env,'كلمة-التبادل-2026'),pack);
  await assert.rejects(()=>C2.decrypt(env,'كلمة-أخرى-خاطئة-1'));await assert.rejects(()=>C2.encrypt(pack,'قصيرة'),/١٢/);
  const sealed=decl(R,'async function rtSealed(');assert.match(sealed,/RQCrypto\.encrypt\(pack, word\)/);assert.match(sealed,/RQStorage\.resolveEvent\(db, e\)/);
  const open=decl(R,'async function rtOpenFile(');assert.match(open,/for \(const word of new Set\(Object\.values\(securityConfig\.exchange \|\| \{\}\)\)\)/);assert.match(open,/rtWordDialog\(value\)/);});
test('linking a teacher: his card is validated, the fingerprint is compared, «مجاز» is the default, one teacher for a child',()=>{
  assert.match(decl(R,'async function rtOpenCard('),/RQTrust\.validateCard\(value\)/);
  const d=decl(R,'function rtLinkDialog(');assert.match(d,/name="compared" type="checkbox" required/);assert.match(d,/if \(!f\.get\('compared'\)\) throw Error/);assert.match(d,/rank = f\.get\('rank'\) === 'teacher' \? 'teacher' : 'mujaz'/);
  assert.match(d,/securityConfig\.teachers\.filter\(t => !ids\.includes\(t\.studentId\)\)/);assert.match(d,/if \(word\.length < 12\) throw Error/);});
function judge(sub,recitation,memory,extra){
  const src=decl(R,'const TEACHER_SCORE =')+';'+decl(R,'async function addTeacherJudgement('),out=[];
  const env={runtimeAccount:{role:'teacher'},requireAdult:()=>({}),state:{events:[sub]},rtEnsureSigner:async()=>{},mushaf:{},RQVoiceMushaf:{scope:()=>({from:1,to:4})},surahs:[{name:'الإخلاص',id:112}],rtComment:null,add:async(type,payload)=>{out.push(payload);},render(){},toast(){}};
  vm.runInNewContext(src+';this.f=addTeacherJudgement;',env);return env.f(sub.id,recitation,memory,extra).then(()=>JSON.parse(JSON.stringify(out[0])));}
const sub=(x={})=>({id:'s1',type:'submission',studentId:'a',createdAt:'2026-11-10T10:00:00Z',payload:{surah:'الإخلاص',fromAyah:1,toAyah:4,kind:'memorization',audio:'data:audio/webm;base64,AAAA',...x}});
/* build 11 (owner, 10 Nov 2026) replaced the four verdicts of build 10: the teacher answers the recitation always, and the memorization apart */
test('the teacher judges the recitation of any recording; memorization apart — provisional of a recording made alone, established of a direct recital he heard',async()=>{
  const cold=sub({retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},purpose:'surah-recital'}),lesson=sub({retrievalEvidence:{version:1,phase:'corrected-practice',firstRecall:null}}),live=sub({witnessed:true,retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},purpose:'surah-recital'});
  const a=await judge(cold,'correct','by-heart');assert.equal(a.result,'approved');assert.equal(a.recallEvidence,'cold-recording');assert.equal(a.voiceMushaf,'approved-recording');assert.equal(L.mastered(a,'memorization'),true);L.validateAssessment(a,'memorization');
  const b=await judge(lesson,'correct','by-heart',{marks:[5,3,5],note:'  انتبه للمدّ  '});assert.equal(b.result,'practice','a lesson after practice is never approved as memorized');assert.equal(b.criteria.recall,0);assert.equal(b.recallEvidence,'not-assessed');assert.equal(b.voiceMushaf,'approved-recording','but its recitation, approved, enters the voice mushaf');assert.deepEqual(b.marks,[3,5]);assert.equal(b.nextStep,'انتبه للمدّ');assert.notEqual(b.progress,'mastered');
  const c=await judge(cold,'mistakes','by-heart');assert.equal(c.result,'practice');assert.equal(c.voiceMushaf,'excluded');assert.equal(c.criteria.recall,3);
  const d=await judge(cold,'redo','again');assert.equal(d.result,'practice');assert.equal(d.criteria.recall,1);assert.equal(d.criteria.accuracy,1);
  const e=await judge(cold,'correct','');assert.equal(e.result,'practice');assert.equal(e.criteria.recall,0);assert.equal(e.voiceMushaf,'approved-recording','the recitation alone, with no word on the memorization');
  const f=await judge(live,'correct','by-heart');assert.equal(f.result,'approved');assert.equal(f.recallEvidence,'observed-first','he heard the direct recital himself');
  for(const p of [a,b,c,d,e,f]){assert.equal(p.by,undefined,'a teacher\'s judgement is not the family\'s');RQ.validateEvent({id:'r1',type:'review',studentId:'a',createdAt:'2026-11-10T12:00:00Z',payload:p});}
  await assert.rejects(()=>judge(cold,undefined,'by-heart'),/صالحين/);await assert.rejects(()=>judge(cold,'correct','perfect'),/صالحين/);});
test('nothing is approved without a recording and a signature: the judgement goes through add(\'review\'), which signs with the open identity',()=>{
  const f=decl(R,'async function addTeacherJudgement(');assert.match(f,/await rtEnsureSigner\(\);/);assert.match(f,/await add\(\s*'review',/);assert.match(f,/if \(runtimeAccount\?\.role !== 'teacher'\) throw Error/);
  assert.match(read('app.js'),/if \(!signingIdentity\) throw Error\('افتح هوية التوقيع/);
  assert.match(squash(R),/e\.payload\.audio&&e\.pruned===undefined(\/\*[^*]*\*\/)?&&e\.payload\.kind!=='revision'&&!rtSigned\(e\.id\)/,'only recordings with their sound are sent (build 19: not one whose sound was removed)');
  assert.match(decl(R,'function rtSigned('),/verifiedReviewIds/);});
test('the signed approval names the linked teacher and what the family said he is; three buttons on each side, on the home page',()=>{
  const env={securityConfig:{teachers:[{studentId:'a',card:{name:'الشيخ أحمد',fingerprint:'f1'},rank:'mujaz'},{studentId:'b',card:{name:'الأستاذ علي',fingerprint:'f2'},rank:'teacher'}],identity:{card:{name:'أنا',fingerprint:'f9'}}},state:{activeStudentId:'a'},esc:x=>x};
  vm.runInNewContext(decl(R,'const rtRank =')+';'+decl(R,'function teacherByFingerprint(')+';'+decl(R,'function signedApprovalLine(')+';this.f=signedApprovalLine;',env);
  assert.equal(env.f('f1','a'),'اعتمده: الشيخ أحمد (مجاز) بتوقيعه');assert.equal(env.f('f2','b'),'اعتمده: الأستاذ علي (غير مجاز) بتوقيعه');assert.equal(env.f('f9','a'),'اعتمده: أنا بتوقيعه');assert.equal(env.f('zz','a'),'اعتمده معلم بتوقيعه');
  for(const id of ['rtLink','rtSend','rtOpen','rtReply','rtMyCard'])assert.match(R,new RegExp('id="'+id+'"'));
  const a=read('app.js');assert.match(a,/teacherDeskMarkup\(\)/);assert.match(a,/remoteTeacherMarkup\(\)/);assert.match(read('voice-mushaf.js'),/signedApprovalLine\(r\.fingerprint\)/);
  assert.match(read('recording.js'),/rtCommentRecorder\.stop\(keep\)/,'leaving the app closes the teacher\'s comment microphone too');
  assert.match(read('index.html'),/remote-teacher\.js/);assert.match(read('sw.js'),/'\.\/remote-teacher\.js'/);});
