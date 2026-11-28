// Cold-load probe of dist served on :8773 (desktop Chromium, optional 4x CPU throttle to imitate a mid phone).
const {chromium}=require('/opt/npm-tools/node_modules/playwright');
(async()=>{
  const browser=await chromium.launch();
  for(const throttle of [1,4]){
    const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'ar-EG'});const page=await ctx.newPage();
    const cdp=await ctx.newCDPSession(page);await cdp.send('Performance.enable');if(throttle>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate:throttle});
    const reqs=[];const errors=[];const csp=[];
    page.on('response',async r=>{try{const b=await r.body();reqs.push({url:r.url().replace('http://localhost:8773/',''),status:r.status(),bytes:b.length});}catch{}});
    page.on('pageerror',e=>errors.push(String(e).slice(0,200)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200));});
    const t0=Date.now();
    await page.goto('http://localhost:8773/',{waitUntil:'load'});
    const tLoad=Date.now()-t0;
    // wait for the account entry screen to be ready (a button appears)
    let entry=null;for(let i=0;i<200;i++){entry=await page.evaluate(()=>{const e=document.querySelector('#accountEntry');return e&&e.querySelector('button,input')?e.innerText.slice(0,120):null;});if(entry)break;await page.waitForTimeout(50);}
    const tEntry=Date.now()-t0;
    const nav=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return {dcl:Math.round(n.domContentLoadedEventEnd),load:Math.round(n.loadEventEnd)};});
    const m=(await cdp.send('Performance.getMetrics')).metrics.reduce((o,x)=>(o[x.name]=x.value,o),{});
    const globals=await page.evaluate(()=>Object.keys(window).filter(k=>/^RQ/.test(k)).length);
    const sw=await page.evaluate(async()=>{try{const r=await navigator.serviceWorker.ready;const ks=await caches.keys();let n=0;for(const k of ks)n+=(await (await caches.open(k)).keys()).length;return {scope:r.scope,caches:ks,entries:n};}catch(e){return String(e)}});
    console.log(JSON.stringify({throttle,tLoad,tEntry,nav,requests:reqs.length,bytes:reqs.reduce((a,r)=>a+r.bytes,0),jsBytes:reqs.filter(r=>r.url.endsWith('.js')).reduce((a,r)=>a+r.bytes,0),jsFiles:reqs.filter(r=>r.url.endsWith('.js')).length,heapMB:+(m.JSHeapUsedSize/1048576).toFixed(1),scriptDurationS:+m.ScriptDuration.toFixed(2),rqGlobals:globals,errors,entry,sw,biggest:reqs.sort((a,b)=>b.bytes-a.bytes).slice(0,5)}));
    await ctx.close();
  }
  await browser.close();
})();
