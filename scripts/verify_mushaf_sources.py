#!/usr/bin/env python3
"""Audit retained word/line sources, distributable data and unchanged font bytes."""
from pathlib import Path
import sqlite3,json,hashlib
root=Path(__file__).resolve().parent.parent
data=json.loads((root/'dist/data/mushaf.json').read_text())
words=sqlite3.connect(root/'scripts/sources/qpc-hafs-word-by-word.db')
lines=sqlite3.connect(root/'scripts/sources/qpc-v2-15-lines.db')
expected=[list(r) for r in words.execute('SELECT id,surah,ayah,word,text FROM words WHERE surah BETWEEN 67 AND 114 ORDER BY id')]
assert expected==data['words'],'A source word changed'
expected_lines=[]
for p,l,t,center,first,last,s in lines.execute('SELECT * FROM pages WHERE page_number BETWEEN 562 AND 604 ORDER BY page_number,line_number'):
 expected_lines.append({'page':p,'line':l,'type':t,'centered':bool(center),**({'first':first,'last':last} if t=='ayah' else {}),**({'surah':s} if s else {})})
assert expected_lines==data['lines'],'A source line changed'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(root/'dist/assets/uthmanic_hafs.ttf')==data['metadata']['fontSha256']
for i,n in enumerate(['qpc-v2-15-lines.db','qpc-hafs-word-by-word.db']):assert sha(root/'scripts/sources'/n)==data['metadata']['sources'][i]['sha256']
try:
 from fontTools.ttLib import TTFont
 cmap=TTFont(root/'dist/assets/uthmanic_hafs.ttf').getBestCmap()
 missing=set(''.join(w[4] for w in data['words']))-{chr(n) for n in cmap}
 assert not missing,missing
 print('Font covers every source character')
except ImportError:print('Font coverage check skipped: install fontTools to run it')
print('5964 words and 645 line records match retained sources; font and database hashes match')
