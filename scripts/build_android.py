#!/usr/bin/env python3
"""Build the local-content Android test APK using verified SDK tools and ECJ.
No Gradle daemon, remote build service or application secrets are required.
The signing key must remain outside the repository and be retained for updates.
"""
import argparse, os, pathlib, shutil, subprocess, zipfile
p=argparse.ArgumentParser();p.add_argument('--sdk-root',required=True);p.add_argument('--ecj',required=True);p.add_argument('--keystore',required=True);p.add_argument('--output',required=True);p.add_argument('--create-test-key',action='store_true',help='Explicitly create a new development identity; it cannot update an APK signed by a different key');p.add_argument('--alias',default='rafiq-test',help='Key alias (build 30: the permanent key made in GitHub uses rafiq)');p.add_argument('--pass-env',default='',help='Name of the environment variable holding the keystore password; default: the public test password');a=p.parse_args()
root=pathlib.Path(__file__).resolve().parent.parent
sdk=pathlib.Path(a.sdk_root);platform=sdk/'platform/android-35/android.jar';tools=sdk/'build/android-15';build=root/'native/android/build';native=root/'native/android';store=pathlib.Path(a.keystore).resolve();out=pathlib.Path(a.output).resolve()
if root in store.parents:raise SystemExit('Signing material must be outside the source checkout')
if not store.exists() and not a.create_test_key:raise SystemExit('Signing key is missing. Restore the existing key for updates, or explicitly pass --create-test-key for a separate development identity.')
def run(args,**kw):subprocess.run([str(x) for x in args],check=True,**kw)
if build.exists():shutil.rmtree(build)
for folder in ['classes','dex','assets/app']:(build/folder).mkdir(parents=True)
shutil.copytree(root/'dist',build/'assets/app',dirs_exist_ok=True)
# The Android assets are present on first launch; worker caching is browser-only.
run([tools/'aapt2','compile','--dir',native/'res','-o',build/'resources.zip'])
run([tools/'aapt2','link','-I',platform,'--manifest',native/'AndroidManifest.xml','-A',build/'assets','-R',build/'resources.zip','-o',build/'base.apk','--min-sdk-version','26','--target-sdk-version','35','--auto-add-overlay'])
java_files=sorted((native/'src').rglob('*.java'))
run(['java','-jar',pathlib.Path(a.ecj),'-8','-nowarn','-bootclasspath',str(platform)+os.pathsep+str(tools/'core-lambda-stubs.jar'),'-d',build/'classes',*java_files])
classes=sorted((build/'classes').rglob('*.class'))
run(['java','-cp',tools/'lib/d8.jar','com.android.tools.r8.D8','--release','--min-api','26','--lib',platform,'--output',build/'dex',*classes])
shutil.copy(build/'base.apk',build/'unaligned.apk')
with zipfile.ZipFile(build/'unaligned.apk','a',zipfile.ZIP_DEFLATED) as z:z.write(build/'dex/classes.dex','classes.dex')
run([tools/'zipalign','-f','-p','4',build/'unaligned.apk',build/'aligned.apk'])
# Public Android test-key password. This is a development certificate, not a production identity.
env={**os.environ,'RQ_ANDROID_TEST_PASSWORD':os.environ[a.pass_env] if a.pass_env else 'android'}
if a.pass_env and a.create_test_key:raise SystemExit('A permanent key is never created by this script')
if not store.exists():
 run(['keytool','-genkeypair','-keystore',store,'-storetype','PKCS12','-storepass:env','RQ_ANDROID_TEST_PASSWORD','-keypass:env','RQ_ANDROID_TEST_PASSWORD','-alias','rafiq-test','-keyalg','RSA','-keysize','2048','-validity','10000','-dname','CN=Rafiq Quran Development, O=Development, C=EG'],env=env)
 store.chmod(0o600)
run(['java','-jar',tools/'lib/apksigner.jar','sign','--ks',store,'--ks-key-alias',a.alias,'--ks-pass','env:RQ_ANDROID_TEST_PASSWORD','--key-pass','env:RQ_ANDROID_TEST_PASSWORD','--out',out,build/'aligned.apk'],env=env)
run(['java','-jar',tools/'lib/apksigner.jar','verify','--verbose','--print-certs',out])
run([tools/'zipalign','-c','-p','4',out])
print(out)
