// 0.42: a system rebuild of the Android activity (CONFIG_ASSETS_PATHS, seen on the CI emulator) must not log the
// family out or stop a recording. The shell keeps one WebView and marks the rebuild; the page ignores that hiding.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const {smart,decl,between,squash}=require('./source.cjs'); // review 1.0: the source is formatted; source text is compared without whitespace
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const java=read('native/android/src/org/rafiq/quran/MainActivity.java');

test('the WebView and native state outlive one activity instance',()=>{
  smart(java,/private static WebView web;/);
  smart(java,/private static NativeAudioCapture nativeAudio;/);
  smart(java,/new WebView\(new android\.content\.MutableContextWrapper\(this\)\)/);
  smart(java,/public static final class NativeBridge/,'the bridge must not hold the destroyed activity');
  assert.doesNotMatch(java.slice(java.indexOf('class NativeBridge'),java.indexOf('private String exportReply')),/MainActivity\.this/);
});

test('a rebuild skips leaving-the-app work and keeps the WebView',()=>{
  const stop=java.slice(java.indexOf('protected void onStop()'),java.indexOf('public void onBackPressed'));
  assert.ok(stop.indexOf('isChangingConfigurations()')<stop.indexOf('RQApp.onBackground'),'onStop must return before onBackground');
  const destroy=java.slice(java.indexOf('protected void onDestroy()'));
  assert.ok(destroy.indexOf('isChangingConfigurations()')<destroy.indexOf('web.destroy()'),'onDestroy must keep the WebView on a rebuild');
  smart(java,/onPause\(\)\{if\(isChangingConfigurations\(\)&&web!=null\)web\.evaluateJavascript\("window\.RQRebuilding=Date\.now\(\)\+15000"/);
});

test('the page honours the rebuild mark only while it is fresh',()=>{
  for(const f of ['dist/access.js','dist/recording.js','dist/trust.js'])smart(read(f),/window\.RQRebuilding>Date\.now\(\)/,f);
  // a stale or missing mark never suppresses the lock
  const fresh=v=>v>Date.now();
  assert.equal(fresh(undefined),false);assert.equal(fresh(0),false);assert.equal(fresh(Date.now()-1),false);assert.equal(fresh(Date.now()+15000),true);
});

test('switching the child locks signing (W15), by every path (A04)',()=>{
  const app=read('dist/app.js'),fn=decl(app,'async function switchStudent(');
  assert.ok(fn.indexOf('lockSigning()')>0&&fn.indexOf('lockSigning()')<fn.indexOf('updateSettings('),'lock before switching');
  smart(app,/\$\('#activeStudent'\)\.onchange=e=>void switchStudent\(/);
  smart(app,/\[data-student\]'\)\.forEach\(b=>\(?b\.onclick=\(\)=>void switchStudent\(/);
  smart(app,/await switchStudent\(s\.id,\{change:/,'a new child also switches through it');
  assert.doesNotMatch(squash(app.replace(fn,'')),/updateSettings\([^)]*activeStudentId:(?!state\.activeStudentId)/,'no other path changes the active child');
});
