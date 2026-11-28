// Build 25 (owner, 14 Nov 2026): the King Fahd Complex page fonts of the Madina mushaf (QCF V2). The fonts ship unchanged (their licence forbids
// modification), each word of pages 562–604 has its glyph code, the codes and the fonts are the ones recorded, the shell caches them for offline use,
// and the mushaf lines use the font of their page. Each glyph's presence in its page font was checked with fontTools when the data was made (SOURCE.txt).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const dist=f=>path.join(__dirname,'../dist',f),data=require('../dist/data/mushaf.json'),codes=JSON.parse(fs.readFileSync(dist('data/qcf2-codes.json'),'utf8')),{decl}=require('./source.cjs');
test('every word of the 43 pages has a glyph code of one to three characters',()=>{
  assert.equal(codes.format,'rafiq-qcf2-codes');assert.equal(codes.version,1);
  for(const w of data.words){const c=codes.words[w[0]];assert.ok(typeof c==='string'&&c.length>=1&&c.length<=3,String(w[0]));}
  assert.equal(Object.keys(codes.words).length,data.words.length);});
test('the 43 page fonts are the recorded files, unchanged TrueType, with their licence and source note',()=>{
  for(let p=562;p<=604;p++){const b=fs.readFileSync(dist(`fonts/qcf2/QCF2${p}.ttf`));assert.equal(crypto.createHash('sha256').update(b).digest('hex'),codes.fonts[p],String(p));
    assert.equal(b.readUInt32BE(0),0x00010000,'TrueType, not converted');}
  assert.match(fs.readFileSync(dist('fonts/qcf2/SOURCE.txt'),'utf8'),/not converted or altered/);assert.ok(fs.existsSync(dist('assets/KFGQPC-LICENSE.txt')));});
test('the shell caches the fonts and the codes for offline use, and the style sheet gives each page its font',()=>{
  const sw=fs.readFileSync(dist('sw.js'),'utf8'),css=fs.readFileSync(dist('style.css'),'utf8');
  for(let p=562;p<=604;p++){assert.ok(sw.includes(`'./fonts/qcf2/QCF2${p}.ttf'`),String(p));assert.ok(css.includes(`@font-face{font-family:QCF2P${p};src:url('fonts/qcf2/QCF2${p}.ttf')`));assert.ok(css.includes(`.fixed-line.qcf${p},.enlarged-line.qcf${p}{font-family:QCF2P${p}!important}`));}
  assert.ok(sw.includes("'./data/qcf2-codes.json'"));});
test('a mushaf line uses its page font and the glyph codes; without the codes it keeps the general font and the text',()=>{
  const src=fs.readFileSync(dist('mushaf.js'),'utf8'),RQM=require('../dist/mushaf-core.js'),surahs=require('../dist/core.js').surahs;
  const env={mushaf:data,RQMushaf:RQM,surahs,fmt:String,esc:s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))};
  vm.runInNewContext(decl(src,'let qcfCodes')+decl(src,'function loadQcfCodes(')+decl(src,'function mushafSizeButton(')+decl(src,'function mushafLarge(')+decl(src,'function mushafRangeMarkup(')+';this.load=d=>{qcfCodes=loadQcfCodes(d)};this.m=mushafRangeMarkup;',Object.assign(env,{localStorage:{getItem:()=>null},state:{activeStudentId:'k'}}));
  const first=data.words.find(w=>w[1]===114&&w[2]===1),plain=env.m(114,1,6);assert.doesNotMatch(plain,/class="fixed-line[^"]*qcf/);assert.ok(plain.includes(`>${first[4]}</span>`),'the text itself');
  env.load(codes);const html=env.m(114,1,6);assert.match(html,/class="fixed-line [^"]*qcf qcf604"/);
  assert.ok(html.includes(`data-word="${first[0]}" data-ayah="1">${codes.words[first[0]]}</span>`),'the glyph, not the text');
  assert.ok(html.includes(`aria-label="تكبير السطر 12 من الصفحة 604: ${first[4]} `),'the real words stay readable to a screen reader');
  env.load({format:'x'});assert.doesNotMatch(env.m(114,1,6),/qcf604/,'a wrong file is ignored');});
