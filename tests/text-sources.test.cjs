// Second review (build 5, ح2): the two Quran texts the app ships must say the same words. The mushaf view draws QPC Hafs words (KFGQPC layout); the
// fallback view and the search use Tanzil's Uthmani text. They encode the marks differently, so the comparison is on the letters: every diacritic,
// Quranic annotation sign and tatweel is dropped, hamza seats and alef forms are folded, and the basmala that Tanzil keeps in the first ayah is set aside.
// A missing, added or changed letter or word in either file fails here. The marks themselves still need the specialist's word-by-word review (ح2).
const {test}=require('node:test'),assert=require('node:assert/strict');
const m=require('../dist/data/mushaf.json'),q=require('../dist/data/quran.json'),M=require('../dist/mushaf-core.js'),RQ=require('../dist/core.js');
const letters=t=>t.normalize('NFC').replace(/ي[ٕٔ]/g,'ئ').replace(/[ً-ٰٟۖ-ۭـࣰ-ࣿ]/g,'')
  .replace(/[ٱآأإ]/g,'ا').replace(/[ىی]/g,'ي').replace(/\s+/g,'');
const BASMALA=letters('بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ');
test('ح2: every ayah of the two juz\' has the same letters in the mushaf words and in the Tanzil text',()=>{
  const by=new Map();for(const w of m.words){if(M.isMarker(w))continue;const k=w[1]+':'+w[2];by.set(k,(by.get(k)||'')+w[4]);}
  const total=RQ.surahs.reduce((a,s)=>a+s.count,0);assert.equal(q.verses.length,total);assert.equal(by.size,total,'the mushaf has a word for every ayah');
  const bad=[];for(const v of q.verses){let t=letters(v.text);if(v.ayah===1&&t.startsWith(BASMALA)&&t.length>BASMALA.length)t=t.slice(BASMALA.length);
    if(letters(by.get(v.surah+':'+v.ayah)||'')!==t)bad.push(v.surah+':'+v.ayah);}
  assert.deepEqual(bad,[],'ayat whose letters differ between the two sources');});
test('ح2: the comparison is not blind — one changed letter, one dropped word, one swapped ayah are caught',()=>{
  const words=m.words.filter(w=>w[1]===112&&w[2]===1&&!M.isMarker(w)).map(w=>w[4]),tanzil=letters(q.verses.find(v=>v.surah===112&&v.ayah===1).text).slice(BASMALA.length);
  assert.equal(letters(words.join('')),tanzil);assert.ok(words.join('').includes('\u062D'));assert.notEqual(letters(words.join('').replace('\u062D','\u062E')),tanzil);
  assert.notEqual(letters(words.slice(1).join('')),tanzil);assert.notEqual(letters(m.words.filter(w=>w[1]===112&&w[2]===2&&!M.isMarker(w)).map(w=>w[4]).join('')),tanzil);});
