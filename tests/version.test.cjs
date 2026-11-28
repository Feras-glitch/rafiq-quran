// A14 (0.43): one version everywhere. The external audit of 0.42 was first run on a stale package because README still said 0.39.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const arabic=v=>v.replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]).replace('.','٫');

test('manifest, desktop package, service worker, app footer, page heading and README name the same version',()=>{
  // Review 1.0 (10 Nov 2026): every build that leaves the workshop has its own versionCode, so a phone can always install it over the one before and the
  // owner can tell builds apart: versionCode = major*10000 + minor*100 + build, the build number kept in native/android/BUILD and shown in the footer.
  const m=read('native/android/AndroidManifest.xml'),name=m.match(/android:versionName="([0-9]+\.[0-9]+)"/)[1],code=+m.match(/android:versionCode="([0-9]+)"/)[1];
  const [major,minor]=name.split('.').map(Number);const build=+read('native/android/BUILD').trim();assert.ok(major>=1&&Number.isInteger(build)&&build>=1&&build<100);assert.equal(code,major*10000+minor*100+build,'versionCode = major*10000 + minor*100 + build');assert.ok(code>100,'above every earlier build (1.0 was 100)');
  assert.ok(read('dist/index.html').includes('بناء '+String(build).replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[d])+' <span>'),'the footer shows the build');
  assert.equal(JSON.parse(read('native/desktop/package.json')).version,name+'.0');
  assert.match(read('dist/sw.js'),new RegExp(`const CACHE='rafiq-shell-v${code}'`));
  assert.match(read('dist/app.js'),new RegExp(`const APP_BUILD = ${code},`),'the error log names the build (build 6)');
  assert.ok(read('dist/index.html').includes('الإصدار '+arabic(name)),'footer');
  assert.ok(read('dist/app.js').includes('الإصدار '+arabic(name)),'page badge');
  const readme=read('README.md');assert.ok(readme.startsWith(`## الحالة الحالية: ${name}`),'README opens with the current version');
  assert.equal((readme.match(/الحالة الحالية/g)||[]).length,1,'only one «current» heading');
  assert.ok(fs.existsSync(path.join(root,`docs/RELEASE_${name}_AR.md`)),'release notes exist (build 29: the documents live in docs/)');assert.ok(fs.existsSync(path.join(root,'CHANGELOG.md')),'the short change log exists');
});
