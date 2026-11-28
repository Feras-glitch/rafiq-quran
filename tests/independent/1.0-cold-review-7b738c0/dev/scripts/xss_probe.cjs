// Inject HTML into every free-text field that a restored/imported file can carry (the data layer does not forbid < >), then draw every page as adult and as child
// and look for a live element created from that text. CSP (script-src 'self') is also observed.
const {chromium}=require('/opt/npm-tools/node_modules/playwright');const fs=require('fs');
const W='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/report-dev/work/sp/';
(async()=>{
  fs.rmSync(W+'probe-xss',{recursive:true,force:true});fs.cpSync(W+'flows/base',W+'probe-xss',{recursive:true});
  const ctx=await chromium.launchPersistentContext(W+'probe-xss',{viewport:{width:390,height:844},locale:'ar-EG'});const page=ctx.pages()[0]||await ctx.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(String(e).slice(0,160)));
  await page.goto('http://127.0.0.1:8820/index.html');await page.waitForTimeout(1500);
  await page.getByText('أسرة اختبار').first().click();await page.locator('input[name=password]').first().fill('test-pass-1234');
  const t0=Date.now();await page.getByText('دخول',{exact:true}).first().click();
  for(let i=0;i<600;i++){if(await page.evaluate("typeof ready!=='undefined'&&ready===true"))break;await page.waitForTimeout(50);}
  console.log('login ms (PBKDF2 600k x2 + open):',Date.now()-t0);
  await page.evaluate("window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective))");
  // open adults' space
  if(await page.evaluate('isChildView()')){await page.locator('#adultSpace').click();await page.waitForTimeout(600);const pw=page.locator('input[type=password]:visible');if(await pw.count()){await pw.first().fill('test-pass-1234');await page.keyboard.press('Enter');await page.waitForTimeout(2500);}}
  const P='<img src=x id=xssprobe onerror="window.__xss=1"><b id=xssb>B</b>';
  const res=await page.evaluate(async P=>{
    const out={};const kid=state.activeStudentId,id=()=>crypto.randomUUID().replace(/-/g,'');
    try{await RQStorage.change(db,st=>({next:{...st,students:st.students.map(s=>s.id===kid?{...s,name:P.slice(0,60)}:s)}}),{view:true});out.nameAccepted=true;}catch(e){out.nameAccepted=String(e.message)}
    const s=surahs.find(x=>x.id===112);
    const a={id:id(),type:'assignment',studentId:kid,createdAt:new Date().toISOString(),payload:{surah:s.name,range:P,fromAyah:1,toAyah:4,kind:'memorization',note:P}};
    try{RQ.validateEvent(a);await RQStorage.change(db,st=>({next:{...st,events:RQ.sortEvents([...st.events,a])}}),{view:true});out.assignmentAccepted=true;}catch(e){out.assignmentAccepted=String(e.message)}
    state={...(await RQStorage.readView(db)),role:state.role};return out;
  },P);
  console.log(JSON.stringify(res));
  console.log('adult view open:',await page.evaluate('!isChildView()'));const visited=[];const pages=['home','plan','settings','lesson','reader','audio','library','transfer','follow','students','about','verify','activities','voiceMushaf','voices','witness','live'];
  const hits=[];
  for(const mode of ['adult','child']){
    if(mode==='child'){await page.evaluate("(()=>{const s=document.querySelector('#role');s.value='student';s.dispatchEvent(new Event('change',{bubbles:true}));})()");await page.waitForTimeout(800);}
    for(const p of pages){await page.evaluate(h=>{location.hash=h},p);await page.waitForTimeout(350);
      const r=await page.evaluate(()=>({probe:!!document.querySelector('#xssprobe,#xssb'),xss:window.__xss||0,page:typeof page==='string'?page:'',text:document.querySelector('#main').innerText.includes('<img src=x')}));
      visited.push(mode+':'+r.page+(r.text?'*':''));if(r.probe||r.xss)hits.push({mode,p,...r});}
  }
  console.log('visited (*=payload shown as text):',visited.join(' '));console.log('live injected elements found on pages:',JSON.stringify(hits));
  console.log('header select / title probe:',await page.evaluate(()=>({sel:!!document.querySelector('header #xssprobe'),opt:document.querySelector('#activeStudent')?.innerHTML.slice(0,120)})));
  console.log('csp violations:',await page.evaluate('window.__csp'),'page errors:',errors.slice(0,5));
  await ctx.close();
})();
