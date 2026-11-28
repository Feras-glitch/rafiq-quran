#!/usr/bin/env python3
"""Run real filesystem/native export tests, including a complete 96 MiB stream."""
import argparse,pathlib,subprocess,tempfile
p=argparse.ArgumentParser();p.add_argument('--ecj',required=True);args=p.parse_args();root=pathlib.Path(__file__).resolve().parent.parent
with tempfile.TemporaryDirectory(prefix='rafiq-native-export-check-') as folder:
 subprocess.run(['java','-jar',args.ecj,'-8','-nowarn','-d',folder,str(root/'native/android/src/org/rafiq/quran/NativePackageExport.java'),str(root/'tests/java/NativePackageExportTest.java')],check=True)
 subprocess.run(['java','-cp',folder,'org.rafiq.quran.NativePackageExportTest'],check=True)
