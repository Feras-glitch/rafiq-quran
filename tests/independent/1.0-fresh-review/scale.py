# Timing script of the fresh review (13 Nov 2026). Assumes the flows harness: a copy of tests/browser/flows-1.0/flows.py at /tmp/claude-0/work/flows47.py, its local server on :8820, and gen.js beside it.
import sys,asyncio,time,json
sys.argv=['x','none']
exec(open('/tmp/claude-0/work/flows47.py').read().replace('asyncio.run(run())',''))
GEN=open('/tmp/claude-0/work/review/gen.js').read()
async def one(p,days,kids,reviews=2):
    a,pg,logs=await open_ctx(p,f'SCALE{days}{kids}','base',advanced=True); await login(pg,'base'); await to_adult(pg,'base')
    await pg.evaluate(SET_KID,{'age':10,'name':'سلمى'})
    for n in ['زيد','ماجد'][:kids-1]: await add_student(pg,n)
    g=await pg.evaluate(GEN,{'days':days,'end':'2026-10-20T00:00:00Z','reviews':reviews})
    await relogin(pg,'base'); await to_child(pg); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(2000)
    cdp=await a.new_cdp_session(pg); r={'days':days,'kids':kids,'reviews_per_day':reviews,'events':g['made'],'bad':g['bad']}
    for rate in (1,4):
        await cdp.send('Emulation.setCPUThrottlingRate',{'rate':rate})
        r['child_home_x'+str(rate)]=await pg.evaluate("(()=>{const ts=[];for(let i=0;i<3;i++){const t=performance.now();render();ts.push(performance.now()-t);}ts.sort((a,b)=>a-b);return Math.round(ts[1])})()")
        r['garden_x'+str(rate)]=await pg.evaluate("(()=>{const t=performance.now();gardenMarkup();return Math.round(performance.now()-t)})()")
    await a.close(); return r
async def main():
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        for days,kids,rv in ((30,3,12),(60,3,12)):
            print('SCALE',json.dumps(await one(p,days,kids,rv)),flush=True)
asyncio.run(main())
