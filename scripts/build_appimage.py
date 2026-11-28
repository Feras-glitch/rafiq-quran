#!/usr/bin/env python3
import argparse,pathlib,shutil,subprocess,os
p=argparse.ArgumentParser();p.add_argument('--linux-bundle',type=pathlib.Path,required=True);p.add_argument('--tool',type=pathlib.Path,required=True);p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args();a.output=a.output.resolve();app=a.output.parent/'Rafiq-Quran.AppDir';
if not app.exists():shutil.copytree(a.linux_bundle,app,ignore=shutil.ignore_patterns('.*'))
else:
 target=app/'resources/app';shutil.rmtree(target);shutil.copytree(a.linux_bundle/'resources/app',target)
for candidate in app.rglob('*'):
 if candidate.is_file() and candidate.name.startswith('.') and candidate.name!='.DirIcon':candidate.unlink()
(app/'AppRun').write_text('#!/bin/sh\nset -eu\nTASK_APP_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\nexec "$TASK_APP_DIR/rafiq-quran" "$@"\n');(app/'AppRun').chmod(0o755)
(app/'rafiq-quran.desktop').write_text('[Desktop Entry]\nName=Rafiq Quran\nExec=rafiq-quran\nIcon=rafiq-quran\nType=Application\nCategories=Education;\n')
root=pathlib.Path(__file__).resolve().parent.parent;shutil.copyfile(root/'dist/icon.svg',app/'rafiq-quran.svg')
subprocess.run([str(a.tool.resolve()),str(app),str(a.output)],env={**os.environ,'ARCH':'x86_64'},check=True)
