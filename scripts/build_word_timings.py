#!/usr/bin/env python3
"""Build the conservative timing subset from the pinned upstream archive and checksum listing.
Usage: python3 scripts/build_word_timings.py INPUT_DIRECTORY
INPUT_DIRECTORY holds the three original files named below; see data/timing-audit.json.
"""
from pathlib import Path
import sys
import json,re,hashlib,zipfile,collections
root=Path(__file__).resolve().parent.parent; src=Path(sys.argv[1]).resolve()
assert hashlib.sha256((src/'husary-64-original.json').read_bytes()).hexdigest()=='4ccb674446203398531a5cc034ac2ca35e3c4632a2b881c16562fa7b185e7d2a', 'Unexpected upstream timing file'
assert hashlib.sha256((src/'husary64-checksum.md5').read_bytes()).hexdigest()=='1537f32e701c09964b13d31576fd5ea4e114f31c27ac0d32daa154feb5ef25bb', 'Unexpected source audio checksum listing'
d=json.loads((src/'husary-64-original.json').read_text());q=json.loads((root/'dist/data/quran.json').read_text());m=json.loads((root/'dist/data/mushaf.json').read_text());qm={(v['surah'],v['ayah']):v['text'] for v in q['verses']};words=collections.defaultdict(list)
for w in m['words']:
 if not re.fullmatch('[٠-٩]+',w[4]):words[w[1],w[2]].append(w)
checks={}
for line in (src/'husary64-checksum.md5').read_text().splitlines():
 match=re.match(r'([a-f0-9]{32})\s+\*?Husary_64kbps/(\d{3})(\d{3})\.mp3',line)
 if match:checks[int(match[2]),int(match[3])]=match[1]
def norm(t):
 t=t.replace('ٱ','ا').replace('ى','ي').replace('أ','ا').replace('إ','ا').replace('آ','ا')
 return ''.join(c for c in t if '\u0621'<=c<='\u063a' or '\u0641'<=c<='\u064a')
rows={};excluded=collections.Counter()
for r in d:
 s,a=r['surah'],r['ayah']
 if not 67<=s<=114:continue
 ws=words[s,a];text=qm[s,a]
 if a==1 and text.startswith(q['basmala']+' '):text=text[len(q['basmala'])+1:]
 ts=[t for t in text.split() if norm(t)]
 if len(ts)!=len(ws) or any(norm(t)!=norm(w[4]) for t,w in zip(ts,ws)):excluded['text-map']+=1;continue
 if any(r['stats'].values()):excluded['alignment-flags']+=1;continue
 segs=r['segments'];last=-1;seen=[];out=[];bad=False
 for fr,to,start,end in segs:
  if to!=fr+1 or fr<0 or to>len(ws) or start<last or start>=end or fr in seen:bad=True;break
  out.append([ws[fr][0],start,end]);seen.append(fr);last=end
 if bad or sorted(seen)!=list(range(len(ws))):excluded['incomplete-or-grouped']+=1;continue
 if (s,a) not in checks:excluded['no-audio-checksum']+=1;continue
 rows[f'{s}:{a}']={'md5':checks[s,a],'segments':out}
out={'format':'rafiq-word-timings','version':1,'reciter':'husary-64','edition':m['metadata']['edition'],'source':'cpfair/quran-align release-2016-11-24','license':'CC-BY-4.0','verses':rows}
(root/'dist/data/husary-word-timings.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')
with zipfile.ZipFile(src/'quran-align-data-2016-11-24.zip') as z:(root/'dist/data/TIMING-LICENSE.txt').write_bytes(z.read('LICENSE'))
audit={'sourceUrl':'https://github.com/cpfair/quran-align/releases/tag/release-2016-11-24','archiveSha256':hashlib.sha256((src/'quran-align-data-2016-11-24.zip').read_bytes()).hexdigest(),'originalTimingSha256':hashlib.sha256((src/'husary-64-original.json').read_bytes()).hexdigest(),'checksumUrl':'https://everyayah.com/data/Husary_64kbps/000_checksum.md5','checksumSha256':hashlib.sha256((src/'husary64-checksum.md5').read_bytes()).hexdigest(),'derivedSha256':hashlib.sha256((root/'dist/data/husary-word-timings.json').read_bytes()).hexdigest(),'includedVerses':len(rows),'excludedVerses':995-len(rows),'excludedReasons':dict(excluded),'limitations':'Machine-generated 2016 alignment; structural and current-file checksum checks only, no full human listening review. MD5 is used for source-file compatibility, not authentication. No child/teacher audio alignment.'}
(root/'dist/data/timing-audit.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2)+'\n')
print(audit);print('112',rows.get('112:1'))
