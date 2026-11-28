const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const {decl}=require('../source.cjs'),src=fs.readFileSync('dist/mushaf.js','utf8'),codes=require('../../dist/data/qcf2-codes.json'),data=require('../../dist/data/mushaf.json');
test('N-B26-01 failed page font must replace encoded glyph with the Arabic source',async()=>{
 const word=data.words[0], glyph={textContent:codes.words[word[0]],dataset:{word:String(word[0])}},line={dataset:{line:'562:3'},querySelectorAll:()=>[glyph]};
 const document={querySelector:()=>line,querySelectorAll:()=>[line],fonts:{load:async family=>{if(family.includes('QCF'))throw Error('unavailable page font');return [{}]}}};
 const notices=[];vm.runInNewContext(decl(src,'function fitMushafLines(')+';fitMushafLines()', {document,toast:m=>notices.push(m),mushaf:data});await new Promise(setImmediate);
 assert.equal(glyph.textContent,word[4], 'text left in the visible span after the page font failed');
});
test('N-B26-02 corrupt mapping with two swapped valid page glyphs must be rejected',()=>{
 const altered=structuredClone(codes),[a,b]=data.words.slice(0,2).map(w=>w[0]);[altered.words[a],altered.words[b]]=[altered.words[b],altered.words[a]];
 const read=vm.runInNewContext(decl(src,'function loadQcfCodes(')+';loadQcfCodes');assert.equal(read(codes).get(a),codes.words[a]);assert.notEqual(read(altered)?.get(a),codes.words[b]);
});
test('page layout, each cmap and each declared font digest',()=>{
 execFileSync('python3',['-c',`import sqlite3,json,hashlib
from fontTools.ttLib import TTFont
d=json.load(open('dist/data/mushaf.json')); c=json.load(open('dist/data/qcf2-codes.json'))
db=sqlite3.connect('file:scripts/sources/qpc-v2-15-lines.db?mode=ro',uri=True)
rows=db.execute('select * from pages where page_number between 562 and 604 order by page_number,line_number').fetchall()
assert len(rows)==len(d['lines'])
seen=[]
for ref,l in zip(rows,d['lines']):
 p,n,t,center,a,b,s=ref
 assert (p,n,t,bool(center),a or None,b or None,s or None)==(l['page'],l['line'],l['type'],l['centered'],l.get('first'),l.get('last'),l.get('surah')),(p,n)
for p in range(562,605):
 f='dist/fonts/qcf2/QCF2%d.ttf'%p
 assert hashlib.sha256(open(f,'rb').read()).hexdigest()==c['fonts'][str(p)],p
 cmap=TTFont(f).getBestCmap()
 for l in d['lines']:
  if l['page']==p and l['type']=='ayah':
   for i in range(l['first'],l['last']+1):
    assert all(ord(k) in cmap for k in c['words'][str(i)]),(p,i)
    seen.append(i)
assert seen==[w[0] for w in d['words']]`]);
});
test('all retained word texts and positions match the independent word database',()=>{
 execFileSync('python3',['-c',`import sqlite3,json
db=sqlite3.connect('file:scripts/sources/qpc-hafs-word-by-word.db?mode=ro',uri=True)
assert [list(r) for r in db.execute('select id,surah,ayah,word,text from words where surah between 67 and 114 order by id')]==json.load(open('dist/data/mushaf.json'))['words']`]);
});
