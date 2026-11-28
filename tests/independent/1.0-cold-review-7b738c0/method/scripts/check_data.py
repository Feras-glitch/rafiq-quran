import json, sys, hashlib, re, unicodedata, collections
A='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/app/'
m=json.load(open(A+'data/mushaf.json')); q=json.load(open(A+'data/quran.json')); c=json.load(open(A+'data/qcf2-codes.json'))
words=m['words']; lines=m['lines']
STD={67:30,68:52,69:52,70:44,71:28,72:28,73:20,74:56,75:40,76:31,77:50,78:40,79:46,80:42,81:29,82:19,83:36,84:25,85:22,86:17,87:19,88:26,89:30,90:20,91:15,92:21,93:11,94:8,95:8,96:19,97:5,98:8,99:8,100:11,101:11,102:8,103:3,104:9,105:5,106:4,107:7,108:3,109:6,110:3,111:5,112:4,113:5,114:6}
print('sum std',sum(STD.values()))
# 1 pages/lines
bypage=collections.defaultdict(list)
for l in lines: bypage[l['page']].append(l)
print('pages',min(bypage),max(bypage),len(bypage))
for p,ls in sorted(bypage.items()):
    if [l['line'] for l in ls]!=list(range(1,16)): print('PAGE LINES BAD',p,[l['line'] for l in ls])
types=collections.Counter(l['type'] for l in lines); print(types)
# surah_name order
sn=[l['surah'] for l in lines if l['type']=='surah_name']; print('surah names in order ok', sn==list(range(67,115)))
# basmala follows each surah name
for i,l in enumerate(lines):
    if l['type']=='surah_name':
        nxt=lines[i+1]
        if nxt['type']!='basmallah': print('NO BASMALA after',l)
        if nxt['page']!=l['page']: print('basmala on different page than title', l['surah'], l['page'], nxt['page'])
        n2=lines[i+2]
        if n2['type']!='ayah': print('no ayah after basmala',l)
# ayah lines contiguous
ids=[]
prev=None
for l in lines:
    if l['type']=='ayah':
        if prev is not None and l['first']!=prev+1: print('GAP',l,prev)
        if l['last']<l['first']: print('EMPTY',l)
        prev=l['last']
print('first/last word id',words[0][0],words[-1][0], 'contig', all(words[i][0]==words[0][0]+i for i in range(len(words))))
# ayah counts
cnt=collections.defaultdict(set)
for w in words: cnt[w[1]].add(w[2])
for s in range(67,115):
    if len(cnt[s])!=STD[s] or max(cnt[s])!=STD[s]: print('AYAH COUNT DIFF',s,len(cnt[s]),STD[s])
print('total ayat',sum(len(v) for v in cnt.values()))
# word positions and markers
by=collections.defaultdict(list)
for w in words: by[(w[1],w[2])].append(w)
AR='٠١٢٣٤٥٦٧٨٩'
def ar(n): return ''.join(AR[int(d)] for d in str(n))
bad=0
for (s,a),ws in by.items():
    if [w[3] for w in ws]!=list(range(1,len(ws)+1)): print('POS BAD',s,a); bad+=1
    if ws[-1][4]!=ar(a): print('MARKER BAD',s,a,ws[-1][4]); bad+=1
    for w in ws[:-1]:
        if re.fullmatch('[٠-٩]+',w[4]): print('marker inside',s,a,w)
print('pos/marker problems',bad)
# special signs
for w in words:
    if '۞' in w[4] or '۩' in w[4]: print('SIGN',w)
# order: surah, ayah nondecreasing
for i in range(1,len(words)):
    a,b=words[i-1],words[i]
    if (b[1],b[2])<(a[1],a[2]): print('ORDER',a,b)
# page starts
wmap={w[0]:w for w in words}
print('--- page: first ayah .. last ayah, surah titles on page')
for p,ls in sorted(bypage.items()):
    al=[l for l in ls if l['type']=='ayah']
    f=wmap[al[0]['first']]; la=wmap[al[-1]['last']]
    mid = f[3]!=1
    print(p, f'{f[1]}:{f[2]}'+('(mid-ayah)' if mid else ''), '->', f'{la[1]}:{la[2]}', 'titles',[l['surah'] for l in ls if l['type']=='surah_name'], 'first:', ' '.join(wmap[i][4] for i in range(al[0]['first'], min(al[0]['first']+3, al[0]['last']+1))), '| last:', ' '.join(wmap[i][4] for i in range(max(al[-1]['first'],al[-1]['last']-3), al[-1]['last']+1)))
# line ends mid-ayah across pages?
for p,ls in sorted(bypage.items()):
    al=[l for l in ls if l['type']=='ayah']
    la=wmap[al[-1]['last']]
    if not re.fullmatch('[٠-٩]+',la[4]): print('PAGE ENDS MID AYAH',p,la)
# words per line stats
wl=[l['last']-l['first']+1 for l in lines if l['type']=='ayah']
print('ayah lines',len(wl),'min/max words per line',min(wl),max(wl))
print('centered ayah lines:',[(l['page'],l['line']) for l in lines if l['type']=='ayah' and l['centered']])
print('metadata basmala', m['metadata'].get('basmala'))
print('metadata keys', list(m['metadata'].keys()))
print('units status', m['units']['status'], len(m['units']['items']))
# units validity
seen=set()
for u in m['units']['items']:
    if not (67<=u['surah']<=114 and 1<=u['from']<u['to']<=STD[u['surah']]): print('UNIT BAD',u)
    for a in range(u['from'],u['to']+1):
        if (u['surah'],a) in seen: print('UNIT OVERLAP',u)
        seen.add((u['surah'],a))
print(json.dumps(m['units']['items'],ensure_ascii=False))
