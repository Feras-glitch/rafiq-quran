#!/usr/bin/env python3
"""Build pinned experimental reciter metadata from locally fetched source files.
Usage: build_reciter_segments.py RESEARCH_DIRECTORY. Never modifies Quran text.
"""
import pathlib,json,subprocess,unicodedata,collections,hashlib,sys
root=pathlib.Path(__file__).resolve().parent.parent;p=pathlib.Path(sys.argv[1]);m=json.loads((root/'dist/data/mushaf.json').read_text());ws=collections.defaultdict(list)
def norm(s):return ''.join(c for c in unicodedata.normalize('NFD',s.replace('ٱ','ا')) if '\u0621'<=c<='\u063a' or '\u0641'<=c<='\u064a')
for w in m['words']:
 if not all('٠'<=c<='٩' for c in w[4]):ws[f'{w[1]}:{w[2]}'].append(w)
results={};bad=[];audit={}
for sn in range(67,115):
 raw=(p/'ayman'/f'{sn}.json').read_bytes();d=json.loads(raw);b=(p/'ayman'/f'{sn}.opus').read_bytes();duration=round(float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',str(p/'ayman'/f'{sn}.opus')]))*1000);verses=[];words={};prev=0;rawEnd=0
 for vi,v in enumerate(d['verses']):
  ss=v['words'];exp=ws[v['key']]
  if not ss or any(w['wordIndex']!=i+1 or w['startTime']<0 or w['endTime']<=w['startTime'] or w['endTime']>duration or (i and w['startTime']<ss[i-1]['endTime']) for i,w in enumerate(ss)) or ss[0]['startTime']<rawEnd:bad.append([v['key'],'invalid-timing-or-duration']);continue
  first=ss[0]['startTime'];last=ss[-1]['endTime'];nextStart=d['verses'][vi+1]['words'][0]['startTime'] if vi+1<len(d['verses']) else duration;start=max(first-100,(rawEnd+first)//2,0);end=min(last+100,(last+nextStart)//2,duration);prev=end;rawEnd=last;verses.append([v['verseId'],start,end])
  if len(ss)!=len(exp) or any(norm(w['text'])!=norm(e[4]) for w,e in zip(ss,exp)):bad.append([v['key'],'word-text-or-count']);continue
  words[str(v['verseId'])]=[[e[0],w['startTime'],w['endTime']] for w,e in zip(ss,exp)]
 results[str(sn)]={'md5':hashlib.md5(b).hexdigest(),'bytes':len(b),'durationMs':duration,'verses':verses,'words':words}
 audit[str(sn)]={'metadataSha256':hashlib.sha256(raw).hexdigest(),'audioSha256':hashlib.sha256(b).hexdigest()}
out={'format':'rafiq-ayah-segments','version':1,'reciter':'ayman-timed','edition':m['metadata']['edition'],'revision':(p/'ayman-revision.txt').read_text().strip(),'surahs':results,'excluded':bad}
(root/'dist/data/ayman-ayah-segments.json').write_text(json.dumps(out,separators=(',',':')))
(root/'dist/data/reciter-segment-audit.json').write_text(json.dumps({'aymanRevision':out['revision'],'aymanSource':'https://huggingface.co/datasets/zaibihassan/Quranic-Recitation-Data','aymanMachinePipeline':'asr_v15.0','aymanWordVerses':995-len(bad),'aymanExcludedWordVerses':bad,'aymanFiles':audit,'awsiSource':'https://www.mp3quran.net/api/v3/ayat_timing?read=225','awsiManifestSha256':hashlib.sha256((root/'dist/data/awsi-ayah-segments.json').read_bytes()).hexdigest(),'humanReviewed':False},indent=2))
print('Ayman word-timed verses',995-len(bad),'excluded',len(bad))
