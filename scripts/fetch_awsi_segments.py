import sys,pathlib,urllib.request,json,hashlib,concurrent.futures,subprocess
p=pathlib.Path(sys.argv[1]);p.mkdir(exist_ok=True)
def fetch(s):
 for typ,url in [('json',f'https://www.mp3quran.net/api/v3/ayat_timing?surah={s}&read=225'),('mp3',f'https://cdn.mp3quran.net/audio/abdulrahman-oosi/r1/{s:03}.mp3')]:
  f=p/f'{s}.{typ}'
  if not f.exists():
   for attempt in range(3):
    try:f.write_bytes(urllib.request.urlopen(url,timeout=45).read());break
    except Exception:
     if attempt==2:raise
 b=(p/f'{s}.mp3').read_bytes(); duration=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',str(p/f'{s}.mp3')]))
 rows=json.loads((p/f'{s}.json').read_bytes());times=[[r['ayah'],r['start_time'],r['end_time']] for r in rows]
 return str(s),{'md5':hashlib.md5(b).hexdigest(),'bytes':len(b),'durationMs':round(duration*1000),'verses':times}
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
 results={}
 for s,data in ex.map(fetch,range(67,115)):results[s]=data;print(s,len(data['verses']),data['bytes'],flush=True)
(p/'manifest.json').write_text(json.dumps({'format':'rafiq-ayah-segments','version':1,'reciter':'awsi-surah','source':'https://www.mp3quran.net/api/v3/ayat_timing?read=225','surahs':results},separators=(',',':')))
