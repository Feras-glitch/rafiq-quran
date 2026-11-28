# Timing script of the fresh review (13 Nov 2026). Assumes the flows harness: a copy of tests/browser/flows-1.0/flows.py at /tmp/claude-0/work/flows47.py, its local server on :8820, and gen.js beside it.
import sys,asyncio,time,json,collections
sys.argv=['x','none']
exec(open('/tmp/claude-0/work/flows47.py').read().replace('asyncio.run(run())',''))
GEN=open('/tmp/claude-0/work/review/gen.js').read()
DAYS=int(os.environ.get('DAYS','330'))
async def main():
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        a,pg,logs=await open_ctx(p,'PROF','base',advanced=True); await login(pg,'base'); await to_adult(pg,'base')
        await pg.evaluate(SET_KID,{'age':10,'name':'سلمى'}); await add_student(pg,'زيد'); await add_student(pg,'ماجد')
        g=await pg.evaluate(GEN,{'days':DAYS,'end':'2026-10-20T00:00:00Z'}); print('GEN',g['made'],flush=True)
        await relogin(pg,'base'); await to_child(pg); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(2000)
        cdp=await a.new_cdp_session(pg); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval',{'interval':200})
        await cdp.send('Profiler.start'); ms=await pg.evaluate("(()=>{const t=performance.now();render();return Math.round(performance.now()-t)})()"); prof=(await cdp.send('Profiler.stop'))['profile']
        nodes={n['id']:n for n in prof['nodes']}; self=collections.Counter(); 
        dt=dict(zip(prof['samples'],[0]*len(prof['samples'])))
        # self time by sample counts
        cnt=collections.Counter(prof['samples']); total=sum(cnt.values())
        for nid,c in cnt.items():
            n=nodes[nid]['callFrame']; self[(n['functionName'] or '(anon)')+' '+n['url'].split('/')[-1]+':'+str(n['lineNumber']+1)]+=c
        # inclusive time: walk parents
        parent={}
        for n in prof['nodes']:
            for ch in n.get('children',[]): parent[ch]=n['id']
        incl=collections.Counter()
        for nid,c in cnt.items():
            seen=set(); x=nid
            while x is not None:
                f=nodes[x]['callFrame']; key=(f['functionName'] or '(anon)')+' '+f['url'].split('/')[-1]+':'+str(f['lineNumber']+1)
                if key not in seen: incl[key]+=c; seen.add(key)
                x=parent.get(x)
        print('RENDER_MS',ms,'samples',total)
        print('SELF',[(k,round(100*v/total)) for k,v in self.most_common(12)])
        print('INCL',[(k,round(100*v/total)) for k,v in incl.most_common(30) if '.js' in k])
        await a.close()
asyncio.run(main())
