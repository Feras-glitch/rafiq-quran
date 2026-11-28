// Owner decision (10 Nov 2026): the app proposes a first Awsi word timing from the sound and the text; the adults correct it.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {smart,decl,between,squash}=require('./source.cjs'); // review 1.0: the source is formatted; source text is compared without whitespace
const R=require('../dist/reciter-timing-core.js'),SG=require('../dist/segment-core.js'),RQ=require('../dist/core.js');
const mushaf=JSON.parse(fs.readFileSync('dist/data/mushaf.json','utf8')),manifest=SG.validate(JSON.parse(fs.readFileSync('dist/data/awsi-ayah-segments.json','utf8')),RQ.surahs,mushaf);
const rec=(s,clip,segments)=>({format:R.FORMAT,version:1,reciter:'awsi-surah',edition:mushaf.metadata.edition,surah:s,ayah:clip[0],audioMd5:manifest.surahs[s].md5,audioBytes:manifest.surahs[s].bytes,segments});
// an envelope over the clip: loud everywhere except the given [fromMs,toMs) stretches (relative to the clip start)
const envOf=(clip,quiet=[])=>{const len=Math.ceil((clip[2]-clip[1])/10),values=new Array(len).fill(1);for(const [a,b] of quiet)for(let i=Math.floor(a/10);i<Math.ceil(b/10)&&i<len;i++)values[i]=0.01;return {stepMs:10,values,offsetMs:clip[1]};};

test('estimate: a complete, ordered, valid timing for every ayah of the two juz, with and without the sound',()=>{let n=0;
  for(const s of RQ.surahs)for(const clip of manifest.surahs[s.id].verses){const words=R.wordsOf(mushaf,s.id,clip[0]);if(!words.length)continue;n++;const len=clip[2]-clip[1];
   for(const env of [null,envOf(clip),envOf(clip,[[0,100],[len-120,len],[len/2,len/2+250]]),envOf(clip,Array.from({length:40},(_,i)=>[i*len/40,i*len/40+len/80]))]){const out=R.estimate({words,clip,env});assert.ok(out.segments,s.id+':'+clip[0]);assert.doesNotThrow(()=>R.validate(rec(s.id,clip,out.segments),mushaf,manifest),s.id+':'+clip[0]);}}
  assert.equal(n,995);});
test('estimate: a pause after every word puts every word in its own breath, at the sound',()=>{
  const s=112,clip=manifest.surahs[s].verses[0],words=R.wordsOf(mushaf,s,1),step=Math.floor((clip[2]-clip[1])/4),quiet=[1,2,3].map(i=>[i*step-200,i*step]),out=R.estimate({words,clip,env:envOf(clip,quiet)});
  assert.equal(out.breaths,4);out.segments.forEach((seg,i)=>{assert.ok(Math.abs(seg[1]-(clip[1]+i*step))<=20,'start of word '+i+': '+seg[1]);if(i<3)assert.ok(Math.abs(seg[2]-(clip[1]+(i+1)*step-200))<=20,'the pause is left out of the word');});});
test('estimate: the silence before and after the recitation is not given to the first and last words',()=>{
  const s=112,clip=manifest.surahs[s].verses[0],words=R.wordsOf(mushaf,s,1),len=clip[2]-clip[1],out=R.estimate({words,clip,env:envOf(clip,[[0,300],[len-400,len]])});
  assert.ok(Math.abs(out.segments[0][1]-(clip[1]+300))<=20);assert.ok(Math.abs(out.segments.at(-1)[2]-(clip[2]-400))<=20);assert.equal(out.breaths,1);});
test('estimate: with one breath the time follows the weight of the words; a breath\'s last word is lengthened',()=>{
  const s=112,clip=manifest.surahs[s].verses[0],words=R.wordsOf(mushaf,s,1),w=words.map(x=>R.wordWeight(x[4])),out=R.estimate({words,clip,env:null}),d=out.segments.map(x=>x[2]-x[1]);
  assert.deepEqual(w,[2,2.5,5,3]);assert.ok(d[2]>d[0]&&d[2]>d[1],'«ٱللَّهُ» (a doubled letter, a long vowel) is the longest of the first three');assert.ok(Math.abs(d[1]/d[0]-w[1]/w[0])<0.05);assert.ok(Math.abs(d[3]/d[0]-w[3]*1.5/w[0])<0.05,'the last word ×1.5');
  assert.equal(R.wordWeight('وَلَا ٱلضَّآلِّينَ')>R.wordWeight('قُلۡ')*3,true,'a madd and doubled letters weigh much more');});
test('estimate: two breaths — the words are dealt so each breath\'s share of the letters follows its share of the sound',()=>{
  const s=114,clip=manifest.surahs[s].verses[0],words=R.wordsOf(mushaf,s,1),len=clip[2]-clip[1];assert.equal(words.length,4);
  let out=R.estimate({words,clip,env:envOf(clip,[[len*0.12,len*0.12+200]])});assert.equal(out.breaths,2);assert.ok(out.segments[0][2]<=clip[1]+len*0.12+10,'a short first breath (an eighth of the sound) takes the first word only (2 of 17 letters)');assert.ok(out.segments[1][1]>=clip[1]+len*0.12+190);
  out=R.estimate({words,clip,env:envOf(clip,[[len*0.75,len*0.75+200]])});assert.ok(out.segments[2][2]<=clip[1]+len*0.75+10&&out.segments[3][1]>=clip[1]+len*0.75+190,'a long first breath takes three');
  // more pauses than words: the shortest stretches are merged, never a word without time
  out=R.estimate({words,clip,env:envOf(clip,Array.from({length:9},(_,i)=>[(i+1)*len/10,(i+1)*len/10+170]))});assert.ok(out.segments&&out.breaths<=4);});
test('the workshop proposes on opening an ayah with no timing, and offers the next ayah after saving',()=>{
  const ui=fs.readFileSync('dist/reciter-timing.js','utf8');smart(ui,/RQReciterTiming\.estimate\(\{words,clip,env\}\)/);smart(ui,/if\(!fromChild&&!saved&&awsiAutoOn\(\)\)void propose\(\)/,"build 7: unless the adults switched the proposal off");smart(ui,/openAwsiTiming\(s,a\+1\)/);smart(ui,/لم يُحفظ بعد/);});
