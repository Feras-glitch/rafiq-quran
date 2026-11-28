#!/usr/bin/env python3
"""Pin the exact shell resource bytes; run after edits and before release checks."""
import pathlib,re,json,base64,hashlib,argparse
p=argparse.ArgumentParser();p.add_argument('--check',action='store_true');args=p.parse_args()
root=pathlib.Path(__file__).resolve().parent.parent/'dist';sw=root/'sw.js';s=sw.read_text();files=json.loads(re.search(r'const FILES=(\[.*?\]);',s).group(1).replace("'",'"'))
hashes={f:'sha256-'+base64.b64encode(hashlib.sha256((root/('index.html' if f=='./' else f[2:])).read_bytes()).digest()).decode() for f in files}
line='const SHELL_INTEGRITY='+json.dumps(hashes,separators=(',',':'))+';'
pattern=r'const SHELL_INTEGRITY=.*?;\n';new=re.sub(pattern,'',s);new=new.replace('\nconst FILES=', '\n'+line+'\nconst FILES=',1)
if args.check:
 if new!=s:raise SystemExit('Shell integrity stale: run scripts/pin_shell.py')
else:sw.write_text(new)
print('Pinned shell resources:',len(hashes))
