#!/usr/bin/env python3
"""Package checksum-verified official Electron runtimes without changing app data."""
import argparse,pathlib,json,hashlib,zipfile,shutil,os,tarfile
p=argparse.ArgumentParser();p.add_argument('--app-version',default='0.35');p.add_argument('--runtime-dir',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();assert __import__('re').fullmatch(r'[0-9]+\.[0-9]+',a.app_version), 'Invalid app version';root=pathlib.Path(__file__).resolve().parent.parent;a.output.mkdir(parents=True,exist_ok=True)
r=json.loads((a.runtime_dir/'release.json').read_text());version=r['tag_name'];checks={row.split()[1].lstrip('*'):row.split()[0] for row in (a.runtime_dir/'SHASUMS256.txt').read_text().splitlines()};evidence={'electron':version,'appVersion':a.app_version+'-test','platforms':{}}
for platform in ['linux-x64','win32-x64']:
 name=f'electron-{version}-{platform}.zip';src=a.runtime_dir/name;digest=hashlib.sha256(src.read_bytes()).hexdigest();assert digest==checks[name], 'Unexpected runtime checksum'
 dest=a.output/('Rafiq-Quran-'+a.app_version+'-'+platform);dest.mkdir(exist_ok=True)
 with zipfile.ZipFile(src) as z:
  for info in z.infolist():
   assert not info.filename.startswith('/') and '..' not in pathlib.PurePosixPath(info.filename).parts
   z.extract(info,dest)
   if platform=='linux-x64':os.chmod(dest/info.filename,(info.external_attr>>16)&0o777 or 0o644)
 app=dest/'resources/app';app.mkdir(exist_ok=True);shutil.copytree(root/'dist',app/'dist',dirs_exist_ok=True)
 for f in ['main.cjs','policy.cjs','package.json']:shutil.copyfile(root/'native/desktop'/f,app/f)
 (dest/'README_AR.txt').write_text('رفيق القرآن '+a.app_version+'-test — نسخة سطح مكتب تجريبية\nشغّل Rafiq-Quran.exe على ويندوز، أو rafiq-quran على لينكس. لا تنقل ملف التشغيل وحده؛ انقل المجلد كاملًا.\nالحسابات منفصلة عن المتصفح وAndroid. انقل بياناتك بملفات التبادل بعد التحقق من النسخة الاحتياطية.\nاحتفظ ببيانات التطبيق عند التحديث. لا يوجد تحديث تلقائي أو مزامنة سحابية. يحتاج الصوت إلى تنزيل سابق.\nنسخة ويندوز غير موقعة برمجيًا. لم تُختبر هذه الحزمة على جهاز ويندوز أو لينكس فعلي.\n')
 if platform=='linux-x64':
  (dest/'electron').rename(dest/'rafiq-quran');os.chmod(dest/'rafiq-quran',0o755)
  (dest/'rafiq-quran.desktop').write_text('[Desktop Entry]\nName=Rafiq Quran\nExec=rafiq-quran\nType=Application\nCategories=Education;\n')
  output=a.output/(dest.name+'.tar.gz')
  with tarfile.open(output,'w:gz') as t:t.add(dest,arcname=dest.name)
 else:
  (dest/'electron.exe').rename(dest/'Rafiq-Quran.exe');output=a.output/(dest.name+'.zip')
  with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
   for f in sorted(dest.rglob('*')):
    if f.is_file() and not any(part.startswith('.') for part in f.relative_to(dest).parts):z.write(f,f.relative_to(a.output))
 evidence['platforms'][platform]={'runtimeSha256':digest,'artifact':output.name,'bytes':output.stat().st_size,'sha256':hashlib.sha256(output.read_bytes()).hexdigest()}
 print(output,flush=True)
(a.output/'desktop-build.json').write_text(json.dumps(evidence,indent=2)+'\n')
