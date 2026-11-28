// A13 memory probe: page heap, backup-worker heap and renderer RSS, sampled together through raw CDP, across repeated export/restore in one session.
// usage: node memprobe.cjs <records> <mibPerRecord> <teacherReviews 0|1> <label>
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),os=require('os');
const SP='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/',FL=SP+'flows/',OUT=SP+'a13/mem/';fs.mkdirSync(OUT,{recursive:true});
const [N='6',MIB='16',REV='0',LABEL='run']=process.argv.slice(2),PASS='عبارة-نسخة-طويلة-1';
const ACC={base:['أسرة اختبار','test-pass-1234'],base2:['أسرة ثانية','test-pass-5678']};
const SEED=fs.readFileSync(SP+'a13/bench.py','utf8').match(/SEED="""([\s\S]*?)"""/)[1];
function copyProfile(name,acc){const prof=OUT+'profile-'+name;fs.rmSync(prof,{recursive:true,force:true});fs.cpSync(FL+acc,prof,{recursive:true});for(const c of ['Default/Cache','Default/Code Cache','Default/GPUCache'])fs.rmSync(path.join(prof,c),{recursive:true,force:true});return prof;}
class CDP{constructor(url){this.ws=new WebSocket(url);this.id=0;this.pending=new Map();this.handlers=[];this.ready=new Promise(r=>this.ws.onopen=r);this.ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&this.pending.has(m.id)){const p=this.pending.get(m.id);this.pending.delete(m.id);m.error?p.no(Error(m.error.message)):p.ok(m.result);}else for(const h of this.handlers)h(m);};}
 send(method,params={},sessionId){return new Promise((ok,no)=>{const id=++this.id;this.pending.set(id,{ok,no});this.ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
 on(fn){this.handlers.push(fn);}}
const rss=pid=>{try{const l=fs.readFileSync(`/proc/${pid}/status`,'utf8').match(/VmRSS:\s+(\d+)/);return l?+l[1]*1024:0;}catch{return 0;}};
async function main(){const results={label:LABEL,records:+N,mibPerRecord:+MIB,teacherReviews:REV==='1',phases:[]};
 const port=9300+Math.floor(Math.random()*500);
 async function session(name,acc){const prof=copyProfile(name,acc);const ctx=await chromium.launchPersistentContext(prof,{viewport:{width:390,height:844},locale:'ar-EG',acceptDownloads:true,args:[`--remote-debugging-port=${port}`]});const page=ctx.pages()[0]||await ctx.newPage();
  const ver=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(),cdp=new CDP(ver.webSocketDebuggerUrl);await cdp.ready;
  const sessions={page:null,workers:new Map()};
  cdp.on(m=>{if(m.method==='Target.attachedToTarget'&&m.params.targetInfo.type==='worker'&&/backup-worker/.test(m.params.targetInfo.url))sessions.workers.set(m.params.targetInfo.targetId,m.params.sessionId);
   if(m.method==='Target.detachedFromTarget')for(const [k,v] of sessions.workers)if(v===m.params.sessionId)sessions.workers.delete(k);});
  const targets=(await cdp.send('Target.getTargets')).targetInfos.filter(t=>t.type==='page');const {sessionId}=await cdp.send('Target.attachToTarget',{targetId:targets[0].targetId,flatten:true});sessions.page=sessionId;
  await cdp.send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},sessionId);
  async function rendererPid(){const info=await cdp.send('SystemInfo.getProcessInfo');const r=info.processInfo.filter(p=>p.type==='renderer');return r.map(p=>p.id);}
  async function sample(){const out={t:Date.now()};try{out.page=(await cdp.send('Runtime.getHeapUsage',{},sessions.page)).usedSize;}catch{out.page=null;}
   let w=0;for(const sid of sessions.workers.values()){try{w+=(await cdp.send('Runtime.getHeapUsage',{},sid)).usedSize;}catch{}}out.worker=sessions.workers.size?w:null;
   const pids=await rendererPid();out.rss=Math.max(0,...pids.map(rss));return out;}
  async function login(){const [name,pw]=ACC[acc];await page.goto('http://127.0.0.1:8820/index.html');await page.waitForTimeout(800);await page.evaluate("navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.map(r=>r.unregister()))).then(()=>caches.keys()).then(ks=>Promise.all(ks.map(k=>caches.delete(k))))");await page.reload();await page.waitForTimeout(1500);await page.getByText(name).first().click();await page.locator('input[name=password]').first().fill(pw);await page.getByText('دخول',{exact:true}).first().click();await page.waitForFunction("typeof ready!=='undefined'&&ready===true",null,{timeout:60000});}
  return {ctx,page,cdp,sample,login,close:()=>ctx.close()};}
 async function measure(s,name,act){const samples=[];let stop=false;const loop=(async()=>{while(!stop){samples.push(await s.sample());await new Promise(r=>setTimeout(r,40));}})();const t0=Date.now();let detail;try{detail=await act();}finally{stop=true;await loop;}
  const after=[];for(let i=0;i<6;i++){await new Promise(r=>setTimeout(r,500));after.push(await s.sample());}
  const mx=k=>Math.max(0,...samples.map(x=>x[k]||0)),mib=v=>+(v/1048576).toFixed(1);
  const ph={phase:name,seconds:+((Date.now()-t0)/1000).toFixed(1),peakPageHeapMiB:mib(mx('page')),peakWorkerHeapMiB:mib(mx('worker')),peakRssMiB:mib(mx('rss')),rssBeforeMiB:mib(samples[0]?.rss||0),afterIdle3s:{pageHeapMiB:mib(after.at(-1).page),rssMiB:mib(after.at(-1).rss)},workerSamples:samples.filter(x=>x.worker!==null).length,detail,series:samples.filter((x,i)=>i%5===0).map(x=>[x.t-t0,x.page&&mib(x.page),x.worker&&mib(x.worker),mib(x.rss)])};
  results.phases.push(ph);console.log(JSON.stringify({...ph,series:undefined}));return ph;}
 // A: seed, then export twice in the same session
 const A=await session('A','base');await A.login();const seeded=await A.page.evaluate('('+SEED+')('+JSON.stringify([+N,+MIB,+REV])+')');console.log('seeded',seeded);await A.login();await A.page.waitForTimeout(2000);
 results.baselineA=await A.sample();
 const file=OUT+`file-${LABEL}.rqbackup`;
 for(const round of [1,2]){await measure(A,'export-'+round,async()=>{await A.page.evaluate("location.hash='#transfer'");await A.page.waitForTimeout(800);await A.page.selectOption('#exportKind','backup');await A.page.locator('#exportPassword').fill(PASS);await A.page.locator('#export').click();await A.page.waitForSelector('#downloadReady a[download]',{timeout:600000});
   if(round===2){const [d]=await Promise.all([A.page.waitForEvent('download'),A.page.locator('#downloadReady a[download]').click()]);await d.saveAs(file);}return {fileBytes:round===2?fs.statSync(file).size:null};});}
 await A.close();
 const B=await session('B','base2');await B.login();await B.page.waitForTimeout(2000);results.baselineB=await B.sample();
 for(const round of [1,2]){await measure(B,'restore-read-'+round,async()=>{await B.page.evaluate("location.hash='#transfer'");await B.page.waitForTimeout(800);await B.page.locator('#importFile').setInputFiles(file);await B.page.waitForSelector('#restorePassword',{timeout:60000});await B.page.locator('#restorePassword').fill(PASS);await B.page.locator('#readBackup').click();await B.page.waitForFunction("document.querySelector('#confirmLearningRestore')||document.querySelector('#backupRestoreError')?.textContent",null,{timeout:600000});return {error:await B.page.evaluate("document.querySelector('#backupRestoreError')?.textContent||''")};});
  await measure(B,'restore-commit-'+round,async()=>{await B.page.locator('#confirmLearningRestore').click();await B.page.waitForFunction("!document.querySelector('#importDialog').open||document.querySelector('#backupRestoreError')?.textContent",null,{timeout:600000});return {restored:await B.page.evaluate("state.events.filter(e=>e.id.startsWith('bench')).length"),error:await B.page.evaluate("document.querySelector('#backupRestoreError')?.textContent||''")};});}
 await B.close();
 fs.writeFileSync(OUT+`mem-${LABEL}.json`,JSON.stringify(results,null,1));console.log('baselineA',JSON.stringify(results.baselineA),'baselineB',JSON.stringify(results.baselineB));}
main().catch(e=>{console.error(e);process.exit(1);});
