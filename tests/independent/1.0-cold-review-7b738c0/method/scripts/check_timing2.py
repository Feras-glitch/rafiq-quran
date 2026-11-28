import json, collections, re
A='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/app/data/'
m=json.load(open(A+'mushaf.json'))
STD={}
by=collections.defaultdict(list)
for w in m['words']:
    by[(w[1],w[2])].append(w); STD[w[1]]=max(STD.get(w[1],0),w[2])
h=json.load(open(A+'husary-word-timings.json'))
print('husary verses',len(h['verses']))
bad=0; cover=0; total=0
missing=[f'{s}:{a}' for (s,a) in sorted(by) if f'{s}:{a}' not in h['verses']]
print('missing husary verses',len(missing), missing)
for k,v in h['verses'].items():
    s,a=map(int,k.split(':'))
    ws=[w[0] for w in by[(s,a)] if not re.fullmatch('[٠-٩]+',w[4])]
    seg=v['segments']
    ids=[x[0] for x in seg]
    if ids!=ws:
        bad+=1
        if bad<=5: print('WORD MISMATCH',k,ids,ws)
    prev=-1
    for i,(wid,st,en) in enumerate(seg):
        if st<prev or en<=st: print('NON MONOTONIC',k,seg[max(0,i-1):i+1]); break
        prev=en
print('husary word mismatch verses',bad)
for f in ['awsi-ayah-segments.json','ayman-ayah-segments.json']:
    d=json.load(open(A+f)); n=0; probs=0
    for s,v in d['surahs'].items():
        s=int(s); vs=v['verses']
        if [x[0] for x in vs]!=list(range(1,STD[s]+1)):
            print(f,'surah',s,'ayah list differs: has',len(vs),'expected',STD[s], 'missing',sorted(set(range(1,STD[s]+1))-set(x[0] for x in vs)))
        prev=0
        for a,st,en in vs:
            n+=1
            if en<=st or st<prev-1 or en>v['durationMs']+50: probs+=1; print(f,'PROBLEM',s,a,st,en,'prev',prev,'dur',v['durationMs'])
            prev=en
        # very short/long ayat
    print(f,'surahs',len(d['surahs']),'ayat',n,'problems',probs)
    # words per second sanity: durations per word
    rates=[]
    for s,v in d['surahs'].items():
        for a,st,en in v['verses']:
            nw=len(by[(int(s),a)])-1
            rates.append(((en-st)/1000/nw, s, a, nw, (en-st)/1000))
    rates.sort()
    print('  fastest sec/word',[(round(r[0],2),r[1],r[2],r[3],r[4]) for r in rates[:5]])
    print('  slowest sec/word',[(round(r[0],2),r[1],r[2],r[3],r[4]) for r in rates[-5:]])
    tot=sum(r[4] for r in rates); print('  total recitation seconds',round(tot),'= min',round(tot/60,1))
    if 'excluded' in d: print('  excluded',len(d['excluded']), collections.Counter(x[1] for x in d['excluded']))
# husary durations: total seconds per line
tot=0
for k,v in h['verses'].items(): tot+=v['segments'][-1][2]/1000
print('husary total sec over',len(h['verses']),'verses',round(tot), 'avg sec/verse',round(tot/len(h['verses']),1))
# lines per juz
lines=[l for l in m['lines'] if l['type']=='ayah']
wm={w[0]:w for w in m['words']}
j29=sum(1 for l in lines if wm[l['first']][1]<=77); print('ayah lines juz29',j29,'juz30',len(lines)-j29)
# lines per surah
ls=collections.Counter()
for l in lines:
    ss=set(wm[i][1] for i in range(l['first'],l['last']+1))
    for s in ss: ls[s]+=1
print('lines per surah (lines touched):',dict(sorted(ls.items())))
# awsi seconds per line by juz
d=json.load(open(A+'awsi-ayah-segments.json'))
sec={int(s):sum(en-st for a,st,en in v['verses'])/1000 for s,v in d['surahs'].items()}
print('awsi sec juz29',round(sum(v for s,v in sec.items() if s<=77)),'juz30',round(sum(v for s,v in sec.items() if s>77)))
print('awsi sec per ayah-line: juz29',round(sum(v for s,v in sec.items() if s<=77)/j29,1),'juz30',round(sum(v for s,v in sec.items() if s>77)/(len(lines)-j29),1))
d=json.load(open(A+'ayman-ayah-segments.json'))
sec={int(s):sum(en-st for a,st,en in v['verses'])/1000 for s,v in d['surahs'].items()}
print('ayman(muallim) sec per ayah-line: juz29',round(sum(v for s,v in sec.items() if s<=77)/j29,1),'juz30',round(sum(v for s,v in sec.items() if s>77)/(len(lines)-j29),1))
