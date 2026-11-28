// Opens the profile left by flow b18 (a year of records for three children, written by the app's own storage) and measures sign-in, drawing, heap and storage.
const {chromium}=require('/opt/npm-tools/node_modules/playwright');const fs=require('fs');
const W='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/report-dev/work/sp/';
(async()=>{
  const src=W+'flows/'+(process.argv[2]||'profile47-B18');if(!fs.existsSync(src)){console.log('no profile',src);return;}
  for(const rate of [1,4]){
    fs.rmSync(W+'probe-year',{recursive:true,force:true});fs.cpSync(src,W+'probe-year',{recursive:true});
    const ctx=await chromium.launchPersistentContext(W+'probe-year',{viewport:{width:390,height:844},locale:'ar-EG'});const page=ctx.pages()[0]||await ctx.newPage();
    const cdp=await ctx.newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate});
    await page.goto('http://127.0.0.1:8820/index.html');await page.waitForTimeout(2500*rate);
    const direct=await page.evaluate("typeof ready!=='undefined'&&ready===true");
    let login=null;
    if(!direct){await page.getByText('أسرة اختبار').first().click();await page.locator('input[name=password]').first().fill('test-pass-1234');const t=Date.now();await page.getByText('دخول',{exact:true}).first().click();
      for(let i=0;i<2400;i++){if(await page.evaluate("typeof ready!=='undefined'&&ready===true"))break;await page.waitForTimeout(25);}login=Date.now()-t;}
    await page.waitForTimeout(1500);
    const info=await page.evaluate(()=>({events:state.events.length,students:state.students.length,subs:state.events.filter(e=>e.type==='submission').length}));
    if(await page.evaluate('isChildView()')){await page.locator('#adultSpace').click();await page.waitForTimeout(600*rate);const pw=page.locator('input[type=password]:visible');if(await pw.count()){await pw.first().fill('test-pass-1234');await page.keyboard.press('Enter');await page.waitForTimeout(2500*rate);}}
    const draw=async h=>page.evaluate(h=>{location.hash=h;const t=performance.now();render();return Math.round(performance.now()-t)},h);
    const r={};for(const h of ['home','follow','plan','transfer']){r[h]=[await draw(h)];await page.waitForTimeout(800);r[h].push(await draw(h));}
    await page.evaluate("(()=>{const s=document.querySelector('#role');s.value='student';s.dispatchEvent(new Event('change',{bubbles:true}));})()");await page.waitForTimeout(1200*rate);
    r.childHome=[await draw('home')];await page.waitForTimeout(800);r.childHome.push(await draw('home'));r.childLesson=[await draw('lesson')];
    // one new record: how long does saving take with a year behind it?
    const add=await page.evaluate(async()=>{const kid=state.activeStudentId,id=crypto.randomUUID().replace(/-/g,''),s=surahs.find(x=>x.id===112);const e={id,type:'practice',studentId:kid,createdAt:new Date().toISOString(),payload:{surah:s.name,fromAyah:1,toAyah:4,range:'x',kind:'memorization',activity:'order'}};let ok=true,msg='';const t=performance.now();try{RQ.validateEvent(e);await update(st=>({...st,events:RQ.sortEvents([...st.events,e])}));}catch(x){ok=false;msg=String(x.message).slice(0,80)}const viaApp=Math.round(performance.now()-t);const e2={...e,id:crypto.randomUUID().replace(/-/g,''),createdAt:new Date().toISOString()};const t2=performance.now();try{await update(st=>({...st,events:RQ.sortEvents([...st.events,e2])}));}catch(x){ok=false;msg=String(x.message).slice(0,80)}const t3=performance.now();render();return {viaAppUpdateMs:viaApp,secondMs:Math.round(t3-t2),renderAfterMs:Math.round(performance.now()-t3),ok,msg,events:state.events.length}});
    await cdp.send('HeapProfiler.collectGarbage');const m=(await cdp.send('Performance.getMetrics')).metrics.reduce((o,x)=>(o[x.name]=x.value,o),{});
    const est=await page.evaluate(async()=>{const e=await navigator.storage.estimate();return +(e.usage/1048576).toFixed(1)});
    console.log(JSON.stringify({cpuThrottle:rate,openedWithoutPassword:direct,loginMs:login,...info,drawMs:r,addOneRecord:add,heapMB:+(m.JSHeapUsedSize/1048576).toFixed(1),domNodes:m.Nodes,storageMB:est}));
    await ctx.close();
  }
})();
