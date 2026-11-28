import json, collections
A='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/app/data/'
m=json.load(open(A+'mushaf.json'))
by=collections.defaultdict(list)
for w in m['words']: by[(w[1],w[2])].append(w)
for f in ['husary-word-timings.json','awsi-ayah-segments.json','ayman-ayah-segments.json','reciter-segment-audit.json']:
    d=json.load(open(A+f))
    print('=====',f, type(d), list(d.keys())[:20] if isinstance(d,dict) else len(d))
    for k,v in d.items():
        s=json.dumps(v,ensure_ascii=False)
        print('  ',k, s[:400])
h=json.load(open(A+'husary-word-timings.json'))
