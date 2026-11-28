import json, re, unicodedata, collections, hashlib, glob, os
A='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/app/'
m=json.load(open(A+'data/mushaf.json')); q=json.load(open(A+'data/quran.json')); c=json.load(open(A+'data/qcf2-codes.json'))
words=m['words']
by=collections.defaultdict(list)
for w in words: by[(w[1],w[2])].append(w)
print('quran.json verses',len(q['verses']), 'first',q['verses'][0]['surah'],q['verses'][0]['ayah'],'last',q['verses'][-1]['surah'],q['verses'][-1]['ayah'])
bas=q['basmala']
def skel(s):
    # strip marks; keep letters; unify
    out=[]
    for ch in s:
        cat=unicodedata.category(ch)
        if cat in ('Mn','Cf','Me'): continue
        if ch in 'ـ': continue
        if ch in '۞۩': continue
        if 'ۖ'<=ch<='ۭ': continue
        if ch in '٠١٢٣٤٥٦٧٨٩': continue
        out.append(ch)
    s=''.join(out)
    s=s.replace('ٱ','ا').replace('ى','ي').replace('ی','ي').replace('ے','ي').replace('ۥ','').replace('ۦ','')
    s=s.replace('ـ','')
    return s
diff=0; wc=0
tv={(v['surah'],v['ayah']):v['text'] for v in q['verses']}
print('keys equal', set(tv)==set(by))
for k in sorted(by):
    t=tv[k]
    if k[1]==1 and t.startswith(bas): t=t[len(bas):].strip()
    tw=[x for x in t.split(' ') if x and not re.fullmatch('[ۖ-ۭ۞۩]+',x)]
    mw=[w[4] for w in by[k][:-1]]
    a=''.join(skel(x) for x in tw); b=''.join(skel(x) for x in mw)
    # hamza forms normalisation
    na=re.sub('[ءأإؤئٔ]','',a); nb=re.sub('[ءأإؤئٔ]','',b)
    if len(tw)!=len(mw): wc+=1; 
    if na!=nb:
        diff+=1
        if diff<=40: print('DIFF',k,'\n  T:',a,'\n  M:',b)
print('ayat with skeleton diff',diff,'ayat with different word count',wc)
# chars used in mushaf words
chars=collections.Counter(ch for w in words for ch in w[4])
print('distinct chars',len(chars))
print(' '.join(f'U+{ord(ch):04X}' for ch in sorted(chars)))
from fontTools.ttLib import TTFont
f=TTFont(A+'assets/uthmanic_hafs.ttf'); cmap=f.getBestCmap()
print('uthmanic_hafs name', f['name'].getDebugName(1), f['name'].getDebugName(5))
miss=[ch for ch in chars if ord(ch) not in cmap and ch!=' ']
print('missing in uthmanic_hafs:', [f'U+{ord(ch):04X}' for ch in miss])
print('sha256 font', hashlib.sha256(open(A+'assets/uthmanic_hafs.ttf','rb').read()).hexdigest(), m['metadata']['fontSha256'])
f2=TTFont(A+'assets/ScheherazadeNew-Regular.ttf'); cm2=f2.getBestCmap()
qchars=collections.Counter(ch for v in q['verses'] for ch in v['text'])
print('missing in Scheherazade for quran.json:', [f'U+{ord(ch):04X}' for ch in qchars if ord(ch) not in cm2 and ch!=' '])
print('missing in Scheherazade for mushaf.json:', [f'U+{ord(ch):04X}' for ch in chars if ord(ch) not in cm2 and ch!=' '])
print('missing in uthmanic_hafs for quran.json:', [f'U+{ord(ch):04X}' for ch in qchars if ord(ch) not in cmap and ch!=' '])
# qcf2
wm={w[0]:w for w in words}
pageof={}
for l in m['lines']:
    if l['type']=='ayah':
        for i in range(l['first'],l['last']+1): pageof[i]=l['page']
print('codes count',len(c['words']), 'all ids', set(map(int,c['words']))==set(wm))
fonts={}
badhash=0
for p in range(562,605):
    path=A+f'fonts/qcf2/QCF2{p}.ttf'
    h=hashlib.sha256(open(path,'rb').read()).hexdigest()
    if h!=c['fonts'][str(p)]: badhash+=1; print('FONT HASH DIFF',p)
    fonts[p]=TTFont(path).getBestCmap()
print('font hash mismatches',badhash)
missing=0; dup=collections.defaultdict(list); multi=0
for wid,code in c['words'].items():
    wid=int(wid); p=pageof[wid]
    if len(code)>1: multi+=1
    for ch in code:
        if ord(ch) not in fonts[p]: missing+=1; print('GLYPH MISSING',wid,p,hex(ord(ch)))
    dup[(p,code)].append(wid)
print('glyph missing',missing,'multi-char codes',multi)
d=[(k,v) for k,v in dup.items() if len(v)>1]
print('duplicate codes on same page',len(d), d[:5])
# code sequence monotonic within page?
for p in range(562,605):
    ids=sorted(i for i in pageof if pageof[i]==p)
    seq=[ord(c['words'][str(i)][0]) for i in ids]
    if seq!=sorted(seq): print('code order not monotonic on page',p)
    used=set(ord(ch) for i in ids for ch in c['words'][str(i)])
    extra=[cp for cp in fonts[p] if cp not in used and cp>0xff]
    if extra: print('page',p,'font glyphs unused by words:',len(extra),[hex(x) for x in extra[:12]])
print('multi examples',[(k,[hex(ord(x)) for x in v], wm[int(k)]) for k,v in c['words'].items() if len(v)>1][:8])
