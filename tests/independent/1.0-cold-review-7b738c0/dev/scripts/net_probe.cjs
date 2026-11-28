// After sign-in: which hosts does the app contact without the user asking for audio? Then: does it reopen with the network cut (service worker)?
const {chromium}=require('/opt/npm-tools/node_modules/playwright');const fs=require('fs');
const W='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/report-dev/work/sp/';
(async()=>{
  fs.rmSync(W+'probe-net',{recursive:true,force:true});fs.cpSync(W+'flows/base',W+'probe-net',{recursive:true});
  const ctx=await chromium.launchPersistentContext(W+'probe-net',{viewport:{width:390,height:844},locale:'ar-EG'});const page=ctx.pages()[0]||await ctx.newPage();
  const ext=[];page.on('request',r=>{const u=new URL(r.url());if(u.host!=='127.0.0.1:8820'&&!/^(data|blob):/.test(r.url()))ext.push(r.method()+' '+u.origin+u.pathname);});
  await page.goto('http://127.0.0.1:8820/index.html');await page.waitForTimeout(2500);
  await page.getByText('أسرة اختبار').first().click();await page.locator('input[name=password]').first().fill('test-pass-1234');await page.getByText('دخول',{exact:true}).first().click();
  for(let i=0;i<600;i++){if(await page.evaluate("typeof ready!=='undefined'&&ready===true"))break;await page.waitForTimeout(50);}
  await page.waitForTimeout(2500);
  for(const h of ['home','lesson','home','follow','voiceMushaf','activities']){await page.evaluate(h=>{location.hash=h},h);await page.waitForTimeout(1200);}
  console.log('third-party requests with no audio button pressed (child view):',JSON.stringify([...new Set(ext)]));
  const sw=await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return r?{active:!!r.active,scope:r.scope}:null});console.log('service worker:',JSON.stringify(sw));
  const store=await page.evaluate(async()=>{const e=await navigator.storage.estimate();const dbs=await indexedDB.databases();return {usageMB:+(e.usage/1048576).toFixed(2),dbs:dbs.map(d=>d.name+'@'+d.version),ls:Object.keys(localStorage)}});console.log('storage:',JSON.stringify(store));
  await ctx.setOffline(true);
  let ok=false,txt='';try{await page.reload({timeout:15000});await page.waitForTimeout(2500);txt=await page.evaluate(()=>document.body.innerText.slice(0,90).replace(/\n/g,' | '));ok=true;}catch(e){txt=String(e).slice(0,120)}
  console.log('offline reload:',ok,txt);
  if(ok){try{await page.getByText('أسرة اختبار').first().click();await page.locator('input[name=password]').first().fill('test-pass-1234');await page.getByText('دخول',{exact:true}).first().click();for(let i=0;i<300;i++){if(await page.evaluate("typeof ready!=='undefined'&&ready===true"))break;await page.waitForTimeout(50);}
    console.log('offline sign-in ready:',await page.evaluate("ready===true"),'mushaf loaded:',await page.evaluate("!!(typeof mushaf!=='undefined'&&mushaf&&mushaf.words)"),'qcf codes:',await page.evaluate("!!qcfCodes"));}catch(e){console.log('offline sign-in failed',String(e).slice(0,150))}}
  await ctx.close();
})();
