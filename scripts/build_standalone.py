#!/usr/bin/env python3
"""Create a self-contained HTML edition from the same verified application assets."""
import base64,json,pathlib,re,sys
root=pathlib.Path(__file__).resolve().parent.parent;dist=root/'dist';output=pathlib.Path(sys.argv[1]).resolve()
html=(dist/'index.html').read_text();css=(dist/'style.css').read_text();font=base64.b64encode((dist/'assets/ScheherazadeNew-Regular.ttf').read_bytes()).decode()
css=css.replace("url('assets/ScheherazadeNew-Regular.ttf')","url('data:font/ttf;base64,"+font+"')")
hafs=base64.b64encode((dist/'assets/uthmanic_hafs.ttf').read_bytes()).decode()
css=css.replace("url('assets/uthmanic_hafs.ttf')","url('data:font/ttf;base64,"+hafs+"')")
html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>')
html=re.sub(r'<link rel="manifest"[^>]+>','',html)
# build 18: the served page carries a CSP (script-src 'self'); this edition inlines every script, so the policy cannot apply to it.
html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',html)
icon=base64.b64encode((dist/'icon.svg').read_bytes()).decode();html=html.replace('href="icon.svg"','href="data:image/svg+xml;base64,'+icon+'"')
data=json.loads((dist/'data/quran.json').read_text());embedded=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
mushaf=json.dumps(json.loads((dist/'data/mushaf.json').read_text()),ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
html=html.replace('<script src="core.js"></script>','<script>window.RQEmbeddedMushaf='+mushaf+';</script><script src="core.js"></script>')
html=html.replace('<script src="core.js"></script>','<script>window.RQEmbedded='+embedded+';</script><script src="core.js"></script>')
timings=(dist/'data/husary-word-timings.json').read_text().replace('<','\\u003c')
html=html.replace('<script src="timing-core.js"></script>','<script>window.RQEmbeddedTimings='+timings+';</script><script src="timing-core.js"></script>')
segments=json.dumps({r:json.loads((dist/('data/'+name+'-ayah-segments.json')).read_text()) for r,name in [('awsi-surah','awsi'),('ayman-timed','ayman')]},separators=(',',':')).replace('<','\\u003c')
html=html.replace('<script src="segment-core.js"></script>','<script>window.RQEmbeddedReciterSegments='+segments+';</script><script src="segment-core.js"></script>')
for source in re.findall(r'<script src="([^"]+)"></script>',html):
 text=(dist/source).read_text().replace('</script','<\\/script')
 # License downloads use embedded data, not relative file paths.
 for relative in ['data/TANZIL-LICENSE.txt','assets/OFL.txt','data/MUSHAF-SOURCES.txt','assets/KFGQPC-LICENSE.txt','data/official-hafs-audit.json','data/TIMING-LICENSE.txt','data/RECITER-TIMING-SOURCES.txt']:
  payload=base64.b64encode((dist/relative).read_bytes()).decode()
  text=text.replace('href="'+relative+'"','download="'+pathlib.Path(relative).name+'" href="data:text/plain;base64,'+payload+'"')
 html=html.replace('<script src="'+source+'"></script>','<script>'+text+'</script>')
html=html.replace('نموذج تجريبي ٠٫٣٥','نسخة متنقلة تجريبية ٠٫٣٥')
output.write_text(html);print(output)
