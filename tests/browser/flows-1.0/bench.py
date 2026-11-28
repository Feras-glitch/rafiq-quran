# A13 benchmark: the app's own transfer page, end to end, 0.46 (old JSON backup) vs 1.0 (streamed .rqbackup), same method and machine.
# Dataset: N submissions in the encrypted account, each with 1 MiB of audio as base64 characters (1,048,576 chars = 786,432 audio bytes).
# "96 MiB" therefore means 96 such records: 96 MiB of base64 audio payload in records, as in the 0.43 storage benchmark.
# Phases: export (click to file offered), read+preview on a second clean install, commit (confirm to dialog closed).
# Metrics per phase: longest long task and longest rAF gap on the page (freeze), peak JS heap (CDP Performance.getMetrics, JSHeapUsedSize,
# sampled every 100 ms), peak resident memory of the page's renderer process (/proc VmRSS, sampled every 50 ms, a separate OS-level number).
import asyncio, sys, json, shutil, os, time, threading, datetime
from playwright.async_api import async_playwright
SP='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/'
FL=SP+'flows/'; OUT=SP+'a13/bench/'; os.makedirs(OUT,exist_ok=True)
ACC={'base':('أسرة اختبار','test-pass-1234'),'base2':('أسرة ثانية','test-pass-5678')}
PASS='عبارة-نسخة-طويلة-1'
PERF="""(()=>{if(window.__perf)return;window.__perf={long:0,gap:0,timer:0};try{new PerformanceObserver(l=>{for(const e of l.getEntries())__perf.long=Math.max(__perf.long,e.duration)}).observe({type:'longtask'});}catch{}
let last=performance.now();const f=t=>{__perf.gap=Math.max(__perf.gap,t-last);last=t;requestAnimationFrame(f)};requestAnimationFrame(f);
let lt=performance.now();setInterval(()=>{const n=performance.now();__perf.timer=Math.max(__perf.timer,n-lt-25);lt=n},25);window.__perfReset=()=>{__perf.long=0;__perf.gap=0;__perf.timer=0;last=performance.now();lt=performance.now();};})()"""
def tree(prof):
    procs={}
    for pid in os.listdir('/proc'):
        if not pid.isdigit(): continue
        try:
            cmd=open(f'/proc/{pid}/cmdline','rb').read().replace(b'\0',b' ').decode('utf8','replace'); st=open(f'/proc/{pid}/stat').read(); ppid=int(st.rsplit(')',1)[1].split()[1])
            procs[int(pid)]=(ppid,cmd)
        except Exception: pass
    roots=[p for p,(pp,c) in procs.items() if ('--user-data-dir='+prof) in c and '--type=' not in c]
    out=set(roots); grew=True
    while grew:
        grew=False
        for p,(pp,c) in procs.items():
            if pp in out and p not in out: out.add(p); grew=True
    return {p:procs[p][1] for p in out}
def rss(pid):
    try:
        for l in open(f'/proc/{pid}/status'):
            if l.startswith('VmRSS:'): return int(l.split()[1])*1024
    except Exception: return 0
    return 0
class Sampler:
    def __init__(s,prof): s.prof=prof; s.stop=False; s.peak=0; s.peak_total=0; s.base=None
    def run(s):
        while not s.stop:
            t=tree(s.prof); rend=[p for p,c in t.items() if '--type=renderer' in c]
            r=max([rss(p) for p in rend] or [0]); tot=sum(rss(p) for p in t)
            if s.base is None: s.base=r
            s.peak=max(s.peak,r); s.peak_total=max(s.peak_total,tot); time.sleep(0.05)
async def phase(pg,cdp,prof,name,coro):
    await pg.evaluate("__perfReset()"); smp=Sampler(prof); th=threading.Thread(target=smp.run,daemon=True); th.start()
    heap=[0]; done=False
    async def poll():
        while not done:
            try:
                m=await cdp.send('Performance.getMetrics'); v={x['name']:x['value'] for x in m['metrics']}; heap[0]=max(heap[0],v.get('JSHeapUsedSize',0))
            except Exception: pass
            await asyncio.sleep(0.1)
    task=asyncio.create_task(poll()); t0=time.time()
    try: detail=await coro
    finally:
        done=True; await task; smp.stop=True; th.join()
    perf=await pg.evaluate("({...__perf})")
    return {'phase':name,'seconds':round(time.time()-t0,2),'longestLongTaskMs':round(perf['long']),'longestFrameGapMs':round(perf['gap']),'timerExcessMs':round(perf['timer']),
            'peakJsHeapMiB':round(heap[0]/2**20,1),'rendererRssBaseMiB':round((smp.base or 0)/2**20,1),'peakRendererRssMiB':round(smp.peak/2**20,1),'peakBrowserTreeRssMiB':round(smp.peak_total/2**20,1),'detail':detail}
async def launch(p,name,acc):
    prof=OUT+'profile-'+name; shutil.rmtree(prof,ignore_errors=True); shutil.copytree(FL+acc,prof)
    for c in ('Default/Cache','Default/Code Cache','Default/GPUCache'): shutil.rmtree(os.path.join(prof,c),ignore_errors=True)
    ctx=await p.chromium.launch_persistent_context(prof,viewport={'width':390,'height':844},locale='ar-EG',accept_downloads=True)
    pg=ctx.pages[0] if ctx.pages else await ctx.new_page(); return ctx,pg,prof
async def login(pg,acc,base):
    name,pw=ACC[acc]
    await pg.goto(f'http://127.0.0.1:8820{base}index.html'); await pg.wait_for_timeout(800)
    await pg.evaluate("navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.map(r=>r.unregister()))).then(()=>caches.keys()).then(ks=>Promise.all(ks.map(k=>caches.delete(k))))")
    await pg.reload(); await pg.wait_for_timeout(1500)
    await pg.get_by_text(name).first.click(); await pg.locator('input[name=password]').first.fill(pw)
    await pg.get_by_text('دخول',exact=True).first.click(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=60000)
    await pg.evaluate(PERF)
SEED="""async ([n,mib,reviews])=>{const kid=state.activeStudentId,bytes=Math.floor(mib*786432),audio=()=>{const out=new Uint8Array(bytes);for(let k=0;k<bytes;k+=65536)crypto.getRandomValues(out.subarray(k,Math.min(bytes,k+65536)));let bin='';for(let j=0;j<out.length;j+=8192)bin+=String.fromCharCode(...out.subarray(j,j+8192));return {raw:out,b64:btoa(bin)};};
 const per=reviews?1:Math.max(1,Math.floor(4/Math.max(1,mib)));for(let b=0;b<n;b+=per){const evs=[],writes=[];for(let i=b;i<Math.min(n,b+per);i++){const id='bench_'+String(i).padStart(4,'0'),sub={id,studentId:kid,type:'submission',createdAt:new Date(Date.UTC(2026,9,1,8,0,i)).toISOString(),payload:{surah:'الإخلاص',range:'١–٤',note:'',fromAyah:1,toAyah:4,kind:'memorization',audio:'data:audio/wav;base64,'+audio().b64}};evs.push(sub);
  if(reviews){const t=audio(),rv={id:'benchr_'+String(i).padStart(4,'0'),studentId:kid,type:'review',createdAt:new Date(Date.UTC(2026,9,1,9,0,i)).toISOString(),payload:{submissionId:id,result:'approved',note:'',nextDate:'',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',teacherAudio:'data:audio/webm;base64,'+t.b64}};evs.push(rv);
   const d=RQManualTiming.describe([sub,rv],kid,'review',rv.id,mushaf,RQ.surahs);d.target={...d.target,...RQManualTiming.fingerprint(t.raw)};writes.push({key:RQManualTiming.storageKey(d.target),value:{format:'rafiq-manual-timing',version:1,origin:'manual',target:d.target,durationMs:4000,segments:[[d.words[0][0],100,500]],revision:1}});}}
 await RQStorage.change(db,st=>({next:{...st,events:[...st.events,...evs]},writes}),{view:true});}return (await RQStorage.readView(db)).events.length;}"""
async def one(p,version,n,run,mib=1,reviews=0):
    base='/old/' if version=='0.46' else '/'; tag=f'{version}-{n}-{run}-{mib}-{reviews}'; res={'version':version,'records':n,'run':run,'mibPerRecord':mib,'teacherReviews':bool(reviews)}
    a,pa,profa=await launch(p,'A'+tag,'base'); await login(pa,'base',base)
    res['seeded']=await pa.evaluate(SEED,[n,mib,reviews]); await login(pa,'base',base)  # fresh page before measuring
    audio=await pa.evaluate("state.events.filter(e=>e.id.startsWith('bench')).reduce((s,e)=>s+(e.payload.audio?.chars||0)+(e.payload.teacherAudio?.chars||0),0)"); res['audioBase64Chars']=audio
    cdp=await a.new_cdp_session(pa); await cdp.send('Performance.enable')
    path=OUT+f'file-{tag}'
    async def export():
        await pa.evaluate("location.hash='#transfer'"); await pa.wait_for_timeout(800)
        await pa.select_option('#exportKind','backup'); await pa.wait_for_timeout(200)
        if version=='0.46' and not await pa.locator('#encrypt').is_checked(): await pa.locator('#encrypt').check()
        await pa.locator('#exportPassword').fill(PASS); await pa.locator('#export').click()
        await pa.wait_for_function("document.querySelector('#downloadReady a[download]')||[...document.querySelectorAll('.toast,#toast')].some(t=>/تتجاوز|تعذر/.test(t.innerText))",timeout=600000)
        if not await pa.locator('#downloadReady a[download]').count(): return {'error':await pa.evaluate("document.querySelector('#toast')?.innerText||''")}
        async with pa.expect_download() as d: await pa.locator('#downloadReady a[download]').click()
        await (await d.value).save_as(path); return {'fileBytes':os.path.getsize(path)}
    res['phases']=[await phase(pa,cdp,profa,'export',export())]; await a.close()
    if 'error' in res['phases'][0]['detail']: return res
    b,pb,profb=await launch(p,'B'+tag,'base2'); await login(pb,'base2',base); cdp=await b.new_cdp_session(pb); await cdp.send('Performance.enable')
    async def preview():
        await pb.evaluate("location.hash='#transfer'"); await pb.wait_for_timeout(800)
        await pb.locator('#importFile').set_input_files(path)
        if version=='0.46':
            await pb.wait_for_selector('#importPassword',timeout=120000); await pb.locator('#importPassword').fill(PASS); await pb.locator('#decryptForm button.btn').first.click()
        else:
            await pb.wait_for_selector('#restorePassword',timeout=60000); await pb.locator('#restorePassword').fill(PASS); await pb.locator('#readBackup').click()
        await pb.wait_for_function("document.querySelector('#confirmLearningRestore')||document.querySelector('#backupRestoreError')?.textContent||document.querySelector('#decryptError')?.textContent",timeout=600000)
        return {'error':await pb.evaluate("document.querySelector('#backupRestoreError')?.textContent||document.querySelector('#decryptError')?.textContent||''")}
    res['phases'].append(await phase(pb,cdp,profb,'read-preview',preview()))
    async def commit():
        await pb.locator('#confirmLearningRestore').click()
        await pb.wait_for_function("!document.querySelector('#importDialog').open||document.querySelector('#backupRestoreError')?.textContent",timeout=600000)
        return {'restored':await pb.evaluate("state.events.filter(e=>e.id.startsWith('bench')).length"),'timings':await pb.evaluate("(RQStorage.backupSource?RQStorage.backupSource(db).then(s=>s.sideKeys.filter(k=>k.startsWith('manual-timing:')).length):null)"),'error':await pb.evaluate("document.querySelector('#backupRestoreError')?.textContent||''")}
    if not res['phases'][-1]['detail']['error']: res['phases'].append(await phase(pb,cdp,profb,'commit',commit()))
    await b.close()
    for x in ['A','B']: shutil.rmtree(OUT+'profile-'+x+tag,ignore_errors=True)
    try: os.remove(path)
    except Exception: pass
    return res
async def main():
    plan=[(x[0],int(x[1]),int(x[2]),float(x[3]) if len(x)>3 else 1,int(x[4]) if len(x)>4 else 0) for x in (y.split(':') for y in sys.argv[1:])]
    out=[]
    async with async_playwright() as p:
        for v,n,runs,mib,rv in plan:
            for r in range(1,runs+1):
                res=await one(p,v,n,r,mib,rv); out.append(res); print(json.dumps({k:res[k] for k in ('version','records','run','mibPerRecord','teacherReviews')}),[(ph['phase'],ph['seconds'],ph['longestLongTaskMs'],ph['longestFrameGapMs'],ph['peakJsHeapMiB'],ph['rendererRssBaseMiB'],ph['peakRendererRssMiB'],ph['detail']) for ph in res.get('phases',[])],flush=True)
                json.dump(out,open(OUT+'results-'+'_'.join(sys.argv[1:]).replace(':','-')+'.json','w'),ensure_ascii=False,indent=1)
asyncio.run(main())
