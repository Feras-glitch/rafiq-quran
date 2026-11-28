# 1.0 (A13) real-path browser flows: the app's own transfer page, real IndexedDB, encrypted vault, two separate browser profiles as two clean installs.
import asyncio, sys, json, shutil, os, datetime
from playwright.async_api import async_playwright, Page as _Page, Frame as _Frame, TimeoutError as _PWTimeout
# Build 18: the served page carries a content policy without 'unsafe-eval'. Playwright's wait_for_function compiles its predicate inside the page, which
# that policy refuses; evaluate goes through the DevTools protocol, which the policy does not govern. The flows keep their predicates; they are polled here.
async def _poll_function(self,expression,arg=None,timeout=None,polling=None):
    loop=asyncio.get_running_loop(); end=None if timeout==0 else loop.time()+(30000 if timeout is None else timeout)/1000
    while True:
        try:
            v=await (self.evaluate(expression) if arg is None else self.evaluate(expression,arg))
            if v: return v
        except Exception as e:
            if not any(k in str(e) for k in ('Execution context was destroyed','navigat','Cannot find context','Target closed')): raise
        if end is not None and loop.time()>end: raise _PWTimeout('wait_for_function timed out: '+expression[:120])
        await asyncio.sleep((polling if isinstance(polling,(int,float)) else 100)/1000)
_Page.wait_for_function=_poll_function; _Frame.wait_for_function=_poll_function
SP='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/'
OUT=SP+'flows/'; A13=SP+'a13/'
CLIP=open(SP+'ux3/clip.mp3','rb').read()
flow=sys.argv[1]
results=[]
PASS='عبارة-نسخة-طويلة-1'
ACC={'base':('أسرة اختبار','test-pass-1234'),'base2':('أسرة ثانية','test-pass-5678')}
def check(name,ok,detail=''):
    results.append({'check':name,'ok':bool(ok),'detail':detail}); print(('PASS ' if ok else 'FAIL ')+name+(' :: '+str(detail)[:400] if detail else ''))
async def login(pg,acc,remember=False):
    name,pw=ACC[acc]
    await pg.goto('http://127.0.0.1:8820/index.html'); await pg.wait_for_timeout(800)
    await pg.evaluate("navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.map(r=>r.unregister()))).then(()=>caches.keys()).then(ks=>Promise.all(ks.map(k=>caches.delete(k))))")
    await pg.reload(); await pg.wait_for_timeout(1500)
    await pg.get_by_text(name).first.click(); await pg.locator('input[name=password]').first.fill(pw); await keep_open(pg,remember)
    await pg.get_by_text('دخول',exact=True).first.click(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000)
# The flows written before the open sign-in (10 Nov 2026) sign in the old way: with the password each time, nothing kept on the device.
# Since 10 Nov the exchange with a teacher and the signing are behind «متقدم» for a family account; the older flows use them, so they switch it on.
# Build 26: the adults' «اليوم» opens one notice and folds the others; a flow that works on a folded one opens them first.
OPEN_NOTICES="document.querySelectorAll('.more-notices').forEach(d=>d.open=true)"
ADVANCED="try{localStorage.setItem('rq-advanced','1')}catch(e){}"
async def keep_open(pg,remember):
    box=pg.locator('input[name=remember]')
    if await box.count() and not remember: await box.uncheck()
async def relogin(pg,acc,remember=False):
    name,pw=ACC[acc]
    await pg.reload(); await pg.wait_for_timeout(1200)
    await pg.get_by_text(name).first.click(); await pg.locator('input[name=password]').first.fill(pw); await keep_open(pg,remember); await pg.get_by_text('دخول',exact=True).first.click(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000)
async def to_child(pg):
    await pg.evaluate("(()=>{const s=document.querySelector('#role');s.value='student';s.dispatchEvent(new Event('change',{bubbles:true}));})()"); await pg.wait_for_timeout(1200)
async def to_adult(pg,acc):
    if await pg.evaluate("isChildView()"):
        await pg.locator('#adultSpace').click(); await pg.wait_for_timeout(800)
        pw=pg.locator('input[type=password]:visible')
        if await pw.count(): await pw.first.fill(ACC[acc][1]); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(1800)
async def goto_record(pg):
    for _ in range(4):
        if await pg.locator('#record').count(): return True
        b=pg.locator('button.child-next:visible')
        if not await b.count(): return False
        await b.first.click(); await pg.wait_for_timeout(1200)
    return await pg.locator('#record').count()>0
async def record_and_save(pg):
    await pg.locator('#record').first.click(); await pg.wait_for_timeout(3000)
    if await pg.locator('#stopRecording, #stopLocalRecording:not([hidden])').count(): await pg.locator('#stopRecording, #stopLocalRecording:not([hidden])').first.click()
    await pg.wait_for_timeout(2500); await pg.locator('#approveDraft').first.click(); await pg.wait_for_timeout(2500)
async def record_lesson(pg,acc):
    await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1000)
    ok=await goto_record(pg); await record_and_save(pg); await to_adult(pg,acc); return ok
async def add_student(pg,name):
    await pg.evaluate("location.hash='#students'"); await pg.wait_for_timeout(1200)
    await pg.locator('#newStudent input[name=name]').fill(name); await pg.locator('#newStudent button.btn').click(); await pg.wait_for_timeout(1500)
async def record_voice(pg,slot):
    await pg.evaluate("location.hash='#voices'"); await pg.wait_for_timeout(1200)
    await pg.locator(f'[data-voice-record="{slot}"]').first.click(); await pg.wait_for_timeout(1800)
    await pg.locator(f'[data-voice-record="{slot}"]').first.click(); await pg.wait_for_timeout(1800)
    return await pg.evaluate(f"hasVoice('{slot}')")
async def ui_export(pg,path,password=PASS):
    await pg.evaluate("location.hash='#transfer'"); await pg.wait_for_timeout(1200)
    await pg.select_option('#exportKind','backup'); await pg.wait_for_timeout(300)
    await pg.locator('#exportPassword').fill(password); await pg.locator('#export').click()
    await pg.wait_for_selector('#downloadReady a[download]',timeout=120000)
    async with pg.expect_download() as d: await pg.locator('#downloadReady a[download]').click()
    await (await d.value).save_as(path); return path
async def ui_open_restore(pg,path,password=PASS):
    await pg.evaluate("location.hash='#transfer'"); await pg.wait_for_timeout(1000)
    await pg.locator('#importFile').set_input_files(path); await pg.wait_for_selector('#restorePassword',timeout=20000)
    await pg.locator('#restorePassword').fill(password); await pg.locator('#readBackup').click()
async def wait_preview(pg,timeout=180000):
    await pg.wait_for_function("document.querySelector('#confirmLearningRestore')||document.querySelector('#backupRestoreError')?.textContent",timeout=timeout)
    return await pg.evaluate("document.querySelector('#backupRestoreError')?.textContent||''")
PICK_NOT_MINE="(()=>{const r=document.querySelector('#adoptNotMine');if(r&&!document.querySelector('input[name=adoptFam]:checked'))r.checked=true;})()" # build 29 (ع7)
async def ui_restore(pg,path,password=PASS,adopt=False):
    await ui_open_restore(pg,path,password); err=await wait_preview(pg)
    if err: return err
    if adopt: await pg.locator('#adoptFamilyJudgements').check()
    elif await pg.locator('#adoptNotMine').count(): await pg.locator('#adoptNotMine').check() # build 29 (ع7): whose backup it is is asked
    prev=await pg.evaluate("document.querySelector('#importDialog').innerText")
    await pg.locator('#confirmLearningRestore').click()
    await pg.wait_for_function("!document.querySelector('#importDialog').open||document.querySelector('#backupRestoreError')?.textContent",timeout=180000)
    return await pg.evaluate("document.querySelector('#backupRestoreError')?.textContent||''") or ('OK::'+prev)
STAGED="(async()=>(await RQStorage.stagedIds(db)).length)()"
SNAP="(async()=>{const s=await RQStorage.backupSource(db);return JSON.stringify({mark:s.mark,side:s.sideKeys.sort()});})()"
async def open_ctx(p,name,acc,advanced=True):
    prof=OUT+'profile47-'+name; shutil.rmtree(prof,ignore_errors=True); shutil.copytree(OUT+acc,prof)
    for c in ('Default/Cache','Default/Code Cache','Default/GPUCache'): shutil.rmtree(os.path.join(prof,c),ignore_errors=True)
    ctx=await p.chromium.launch_persistent_context(prof,viewport={'width':390,'height':844},locale='ar-EG',has_touch=True,is_mobile=True,accept_downloads=True,
        args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+SP+'voice.wav','--autoplay-policy=no-user-gesture-required'])
    async def audio_route(route): await route.fulfill(status=200,body=CLIP,headers={'content-type':'audio/mpeg','access-control-allow-origin':'*'})
    for host in ['https://everyayah.com/**','https://cdn.mp3quran.net/**','https://huggingface.co/**']: await ctx.route(host,audio_route)
    if advanced: await ctx.add_init_script(ADVANCED)
    pg=ctx.pages[0] if ctx.pages else await ctx.new_page(); logs=[]
    pg.on('pageerror',lambda e:logs.append('PAGEERROR: '+str(e))); pg.on('console',lambda m:logs.append(m.type+': '+m.text) if m.type=='error' else None)
    await pg.clock.install(time=datetime.datetime(2026,10,20,9,0,0)); await login(pg,acc); return ctx,pg,logs

async def f_two_installs(p):
    a,pa,la=await open_ctx(p,'A','base')
    ok=await record_lesson(pa,'base'); await add_student(pa,'مريم'); v=await record_voice(pa,'home')
    src=await pa.evaluate("({students:state.students.map(s=>s.name).sort(),events:state.events.map(e=>e.id).sort()})")
    check('setup A: a recorded lesson, a second child and a home voice',ok and len(src['events'])>=1 and v,src)
    f=await ui_export(pa,A13+'two.rqbackup'); raw=open(f,'rb').read(); head=json.loads(raw.split(b'\n')[0])
    check('export: one header line (format rafiq-backup v1) then sealed records; no names or audio in clear',head['format']=='rafiq-backup' and head['version']==1 and 'مريم'.encode() not in raw and b'data:audio' not in raw,{'bytes':len(raw),'lines':raw.count(b'\n')})
    await a.close()
    b,pb,lb=await open_ctx(p,'B','base2')
    ok2=await record_lesson(pb,'base2'); await add_student(pb,'ليلى')
    mine=await pb.evaluate("({students:state.students.map(s=>s.name).sort(),events:state.events.map(e=>e.id).sort()})")
    r=await ui_restore(pb,f)
    after=await pb.evaluate("({students:state.students.map(s=>s.name).sort(),events:state.events.map(e=>e.id).sort(),voice:hasVoice('home')})")
    check('restore on the second install through the transfer page',r.startswith('OK::'),r[:300])
    check('B keeps all its own records and children (merge, nothing replaced)',set(mine['events'])<=set(after['events']) and set(mine['students'])<=set(after['students']),{'mine':mine,'after':after})
    check('B gains every record, child and the home voice of A',set(src['events'])<=set(after['events']) and 'مريم' in after['students'] and after['voice'],after)
    check('no staged rows remain after the commit',await pb.evaluate(STAGED)==0)
    await relogin(pb,'base2'); again=await pb.evaluate("state.events.map(e=>e.id).sort()")
    check('the restored data survives reopening the account',again==after['events'],len(again))
    r2=await ui_restore(pb,f); same=await pb.evaluate("state.events.map(e=>e.id).sort()")
    check('restoring the same file again adds nothing',r2.startswith('OK::') and same==after['events'] and 'سجلات جديدة: ٠' in r2,r2[:200])
    if la or lb: print('LOGS',la[:6],lb[:6])
    await b.close()

async def f_restore_failures(p):
    if not os.path.exists(A13+'two.rqbackup'): raise SystemExit('run two_installs first')
    good=open(A13+'two.rqbackup','rb').read(); lines=good.split(b'\n')
    bad=bytearray(good); mid=len(lines[0])+1+len(lines[1])+1+40; bad[mid]=ord('A') if bad[mid]!=ord('A') else ord('B'); open(A13+'corrupt.rqbackup','wb').write(bad)
    open(A13+'truncated.rqbackup','wb').write(b'\n'.join(lines[:-2])+b'\n')
    b,pb,lb=await open_ctx(p,'F','base2'); await record_lesson(pb,'base2'); before=await pb.evaluate(SNAP)
    for label,path,pw,want in [('wrong password',A13+'two.rqbackup','كلمة-خاطئة-طويلة','عبارة المرور غير صحيحة'),('a corrupted byte',A13+'corrupt.rqbackup',PASS,'تالف'),('a truncated file',A13+'truncated.rqbackup',PASS,'ناقصة')]:
        await ui_open_restore(pb,path,pw); err=await wait_preview(pb)
        check(f'{label}: refused with a clear message, the device unchanged, nothing staged',want in err and await pb.evaluate(SNAP)==before and await pb.evaluate(STAGED)==0,err)
        await pb.evaluate("document.querySelector('#importDialog').close()")
    # cancel at the preview: the staged rows are removed and nothing changes
    await ui_open_restore(pb,A13+'two.rqbackup'); await wait_preview(pb); staged=await pb.evaluate(STAGED)
    await pb.locator('#cancelLearningRestore').click(); await pb.wait_for_timeout(1500)
    check('cancel at the preview: rows were staged, then removed; the device unchanged',staged>0 and await pb.evaluate(STAGED)==0 and await pb.evaluate(SNAP)==before,staged)
    # another window saves a record after the preview: the commit is refused, nothing is overwritten
    await ui_open_restore(pb,A13+'two.rqbackup'); await wait_preview(pb)
    await pb.evaluate("(async()=>{await RQStorage.change(db,st=>({next:{...st,students:[...st.students,{id:'other_window',name:'نافذة أخرى',age:7,level:'foundation'}]}}));})()")
    mid_snap=await pb.evaluate(SNAP); await pb.evaluate(PICK_NOT_MINE); await pb.locator('#confirmLearningRestore').click(); await pb.wait_for_timeout(2500)
    err=await pb.evaluate("document.querySelector('#backupRestoreError')?.textContent||''")
    check('concurrency: a change from another window after the preview stops the commit; that change is kept',('بعد المعاينة' in err) and await pb.evaluate(SNAP)==mid_snap and await pb.evaluate(STAGED)==0,err)
    await pb.evaluate("document.querySelector('#importDialog').close()")
    # the adults' lock policy changes after the preview (another window re-locked it): the commit, now inside the worker, refuses and nothing changes
    await ui_open_restore(pb,A13+'two.rqbackup'); await wait_preview(pb)
    bumped=await pb.evaluate("""(async()=>{const get=()=>new Promise(ok=>{const tx=db.transaction('data'),r=tx.objectStore('data').get('adult-access-v1');r.onsuccess=()=>ok(r.result);});const raw=await get();if(!raw)return 'no-policy';await new Promise(ok=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put({...raw,revision:raw.revision+1},'adult-access-v1');tx.oncomplete=ok;});return 'bumped';})()""")
    snapP=await pb.evaluate(SNAP); await pb.evaluate(PICK_NOT_MINE); await pb.locator('#confirmLearningRestore').click(); await pb.wait_for_timeout(3000)
    st=await pb.evaluate("({err:document.querySelector('#backupRestoreError')?.textContent||'',open:document.querySelector('#importDialog').open,toast:document.querySelector('#toast')?.innerText||'',locked:!adultSession.allowed(adultPolicy)})")
    # the page relocks the adults' space when the policy changed elsewhere, which closes the dialog and cancels the restore
    check('lock policy changed after the preview: the commit is refused, the adults space relocks, the device unchanged, nothing staged',bumped=='bumped' and not st['open'] and st['locked'] and await pb.evaluate(SNAP)==snapP and await pb.evaluate(STAGED)==0,(bumped,st))
    await pb.evaluate("document.querySelector('#importDialog').close()"); await relogin(pb,'base2')
    # the app is closed while staging: the next opening removes the leftovers
    big=A13+'big8.rqbackup'
    if not os.path.exists(big): os.system(f"node {A13}gen.cjs {big} 8 1 '{PASS}' >/dev/null")
    snap2=await pb.evaluate(SNAP); await ui_open_restore(pb,big)
    await pb.wait_for_function("RQStorage.stagedIds(db).then(x=>window.__st=x.length)&&window.__st>0",timeout=60000,polling=50)
    await pb.reload(); await pb.wait_for_timeout(1500)
    left=await pb.evaluate("(async()=>{let n=0;for(const d of await indexedDB.databases()){const db=await new Promise((ok,no)=>{const r=indexedDB.open(d.name);r.onsuccess=()=>ok(r.result);r.onerror=no;});if(db.objectStoreNames.contains('data')){const keys=await new Promise(ok=>{const r=db.transaction('data').objectStore('data').getAllKeys();r.onsuccess=()=>ok(r.result);});n+=keys.filter(k=>typeof k==='string'&&k.startsWith('stage:')).length;}db.close();}return n;})()")
    print('staged rows left by the reload, before opening the account:',left)
    await relogin(pb,'base2'); await pb.wait_for_timeout(1500)
    check('reload in the middle of staging: leftovers are removed on the next opening; the device unchanged',left>0 and await pb.evaluate(STAGED)==0 and await pb.evaluate(SNAP)==snap2,{'left_before_opening':left})
    # full storage: Chromium does not enforce an overridden quota for IndexedDB (checked: usage passed the override), so the browser's own QuotaExceededError
    # is raised from the native IndexedDB put, once while staging and once inside the final commit transaction.
    # full storage: Chromium does not enforce an overridden quota for IndexedDB (checked: usage passed the override), so the browser's own QuotaExceededError
    # is raised from the native IndexedDB put/add: while staging, inside the backup worker (a test-only shim wraps the real worker), and inside the final commit on the page.
    snap3=await pb.evaluate(SNAP)
    await pb.evaluate("(()=>{const W=window.Worker;window.__W=W;window.Worker=class extends W{constructor(u,o){super(u==='backup-worker.js'?'/__test__/quota-worker.js?after=3':u,o);}};return true;})()")
    await ui_open_restore(pb,big); err=await wait_preview(pb)
    await pb.evaluate("(()=>{window.Worker=window.__W;return true;})()")
    check('full storage while staging (in the worker): a clear message, the device unchanged, nothing left staged',('مساحة' in err) and await pb.evaluate(SNAP)==snap3 and await pb.evaluate(STAGED)==0,err)
    await pb.evaluate("document.querySelector('#importDialog').close()")
    await pb.evaluate("(()=>{const W=window.__W;window.Worker=class extends W{constructor(u,o){super(u==='backup-worker.js'?'/__test__/quota-worker.js?after=3&mode=commit':u,o);}};return true;})()")
    await ui_open_restore(pb,big); err=await wait_preview(pb)
    if not err:
        await pb.locator('#confirmLearningRestore').click(); await pb.wait_for_function("document.querySelector('#backupRestoreError')?.textContent||!document.querySelector('#importDialog').open",timeout=60000)
        err=await pb.evaluate("document.querySelector('#backupRestoreError')?.textContent||''")
    await pb.evaluate("(()=>{window.Worker=window.__W;return true;})()")
    check('full storage inside the final commit (in the worker, 1.0 r3): a clear message, the device unchanged, nothing left staged',('مساحة' in err) and await pb.evaluate(SNAP)==snap3 and await pb.evaluate(STAGED)==0,err)
    await pb.evaluate("document.querySelector('#importDialog').close()")
    r=await ui_restore(pb,big); n=await pb.evaluate("state.events.filter(e=>e.id.startsWith('bench_')).length")
    check('after all of that, the same file restores normally',r.startswith('OK::') and n==8,(r[:120],n))
    if lb: print('LOGS',lb[:8])
    await b.close()

# A backup produced in the page and opened again record by record: what the file holds, without trusting the app's own preview.
PEEK="""async()=>{const view=await RQStorage.readView(db),src=await RQStorage.backupSource(db),parts=[];for await(const c of RQBackupStream.produce({password:'peek-pass-123456',setId:'peek_'+Date.now(),createdAt:new Date().toISOString(),app:'1.0',state:view,sideKeys:src.sideKeys,io:{readEvent:id=>RQStorage.readEvent(db,id),readSide:k=>RQStorage.readSide(db,k)}}))parts.push(c);
 const text=await new Blob(parts).text(),lines=text.trimEnd().split('\\n'),h=RQBackupStream.parseHeader(lines[0]),key=await RQBackupStream.deriveKey('peek-pass-123456',h.salt),out={students:[],events:[],studentsOfEvents:[],drafts:0,timings:0,voices:0};
 for(let i=1;i<lines.length;i++){const r=await RQBackupStream.open(key,h.setId,i,lines[i]);if(r.t==='meta')out.students=r.v.students.map(s=>s.id);if(r.t==='event'){out.events.push(r.v.id);out.studentsOfEvents.push(r.v.studentId);}if(r.t==='draft')out.drafts++;if(r.t==='timing')out.timings++;if(r.t==='voice')out.voices++;}return out;}"""
async def f_backup_voices(p):
    a,pg,logs=await open_ctx(p,'V','base'); await to_adult(pg,'base')
    check('recorded a home voice',await record_voice(pg,'home'))
    f=await ui_export(pg,A13+'voices.rqbackup'); peek=await pg.evaluate(PEEK)
    check('the full backup carries the home voice',peek['voices']==1,peek)
    await pg.evaluate("deleteVoice('home')"); await pg.wait_for_timeout(500); check('voice deleted locally',not await pg.evaluate("hasVoice('home')"))
    r=await ui_restore(pg,f); check('restore preview counts the voice as new','أصوات البيت: ١ جديدة' in r,r[:300])
    check('the voice is back after the restore, without reloading',await pg.evaluate("hasVoice('home')"))
    await a.close()
async def f_delete_restore(p):
    a,pg,logs=await open_ctx(p,'D','base')
    await record_lesson(pg,'base'); first=await pg.evaluate("({id:state.activeStudentId,name:state.students.find(s=>s.id===state.activeStudentId).name})")
    await add_student(pg,'مريم'); other0=await pg.evaluate("JSON.stringify(state.students.find(s=>s.name==='مريم'))")
    f=await ui_export(pg,A13+'before-delete.rqbackup')
    await pg.evaluate("location.hash='#students'"); await pg.wait_for_timeout(1200)
    await pg.locator(f'[data-delete-student="{first["id"]}"]').click(); await pg.wait_for_timeout(800); await pg.locator('#deleteConfirmName').fill(first['name']); await pg.locator('#confirmDeleteStudent').click(); await pg.wait_for_timeout(2500)
    peek=await pg.evaluate(PEEK)
    check('N43-02: a backup after deleting a child holds nothing of it',first['id'] not in peek['students'] and first['id'] not in peek['studentsOfEvents'],peek)
    r=await ui_restore(pg,f)
    st=await pg.evaluate(f"({{back:state.students.some(s=>s.id==='{first['id']}'),records:state.events.filter(e=>e.studentId==='{first['id']}').length,other:JSON.stringify(state.students.find(s=>s.name==='مريم')),deleted:state.deletedStudents||[]}})")
    check('N44-01: restoring the earlier backup through the restore screen brings the deleted child back with its records',r.startswith('OK::') and st['back'] and st['records']>=1,st)
    check('the other child is unchanged through delete and restore',st['other']==other0,[other0,st['other']])
    check('the tombstone is lifted by the deliberate restore',first['id'] not in st['deleted'],st['deleted'])
    peek2=await pg.evaluate(PEEK); check('a backup builds after the restore and holds the child again',first['id'] in peek2['students'],len(peek2['events']))
    await relogin(pg,'base'); again=await pg.evaluate(f"state.events.filter(e=>e.studentId==='{first['id']}').length")
    check('the restored child survives reopening',again>=1,again)
    await a.close()
async def f_upgrade_orphan(p):
    a,pg,logs=await open_ctx(p,'U','base')
    await record_lesson(pg,'base'); await add_student(pg,'مريم'); sid=await pg.evaluate("state.students.find(s=>s.name!=='مريم').id")
    await pg.evaluate(f"(async()=>{{await RQStorage.change(db,st=>({{next:{{...st,students:st.students.filter(s=>s.id!=='{sid}'),activeStudentId:st.students.find(s=>s.id!=='{sid}').id}}}}),{{keys:[]}});}})()")
    await relogin(pg,'base')
    after=await pg.evaluate(f"(async()=>({{left:state.events.filter(e=>e.studentId==='{sid}').length,q:(await RQStorage.quarantined(db)).length}}))()")
    peek=await pg.evaluate(PEEK)
    check('N45-01: reopening moves orphan records to quarantine, and the streamed backup builds without them',after['left']==0 and after['q']>=1 and sid not in peek['studentsOfEvents'],{**after,'events':len(peek['events'])})
    await a.close()
async def f_export_cancel(p):
    a,pg,logs=await open_ctx(p,'X','base')
    await pg.evaluate(SEED_JS,80); await relogin(pg,'base'); before=await pg.evaluate(SNAP)
    await pg.evaluate("location.hash='#transfer'"); await pg.wait_for_timeout(1000); await pg.select_option('#exportKind','backup'); await pg.locator('#exportPassword').fill(PASS); await pg.locator('#export').click()
    await pg.wait_for_selector('[data-backup-cancel]',timeout=60000); await pg.locator('[data-backup-cancel]').click(); await pg.wait_for_timeout(2500)
    st=await pg.evaluate("({link:!!document.querySelector('#downloadReady a[download]'),toast:document.querySelector('#toast')?.innerText||''})")
    check('export cancel: no file is offered, a clear message, the account unchanged',not st['link'] and 'أُلغي' in st['toast'] and await pg.evaluate(SNAP)==before,st)
    # the restore is cancelled while it reads the file
    big=A13+'big40.rqbackup'
    await ui_open_restore(pg,big)
    try: await pg.wait_for_function("(RQStorage.stagedIds(db).then(x=>window.__st=x.length),window.__st>0)",timeout=120000,polling=100)
    except Exception as e: print('DEBUG',await pg.evaluate("({err:document.querySelector('#backupRestoreError')?.textContent,dlg:document.querySelector('#importDialog')?.innerText?.slice(0,200),st:window.__st})")); raise
    await pg.locator('#cancelLearningRestore').click(); await pg.wait_for_timeout(3000)
    check('restore cancel while reading: the dialog closes, staged rows are removed, the account unchanged',not await pg.evaluate("document.querySelector('#importDialog').open") and await pg.evaluate(STAGED)==0 and await pg.evaluate(SNAP)==before)
    await a.close()
SEED_JS="""async n=>{const kid=state.activeStudentId,chunk=new Uint8Array(65536);for(let b=0;b<n;b+=4){const evs=[];for(let i=b;i<Math.min(n,b+4);i++){let bin='';for(let k=0;k<12;k++){crypto.getRandomValues(chunk);for(let j=0;j<chunk.length;j+=8192)bin+=String.fromCharCode(...chunk.subarray(j,j+8192));}
 evs.push({id:'seed_'+i,studentId:kid,type:'submission',createdAt:new Date(Date.UTC(2026,9,1,8,0,i)).toISOString(),payload:{surah:'الإخلاص',range:'١–٤',note:'',fromAyah:1,toAyah:4,kind:'memorization',audio:'data:audio/wav;base64,'+btoa(bin)}});}
 await RQStorage.change(db,st=>({next:{...st,events:[...st.events,...evs]}}),{view:true});}return true;}"""

TEACHER_SEED="""async()=>{const kid=state.activeStudentId,bytes=n=>{const b=new Uint8Array(n);for(let i=0;i<n;i+=65536)crypto.getRandomValues(b.subarray(i,Math.min(n,i+65536)));return b;},b64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
 const sub={id:'t_sub',studentId:kid,type:'submission',createdAt:'2026-10-20T08:00:00.000Z',payload:{surah:'الإخلاص',range:'١–٤',note:'',fromAyah:1,toAyah:4,kind:'memorization',audio:'data:audio/wav;base64,'+b64(bytes(200000))}};
 const ta=bytes(300000),id=await RQTrust.unlockIdentity(await RQTrust.createIdentity('معلم اختبار','teacher-pass-1234'),'teacher-pass-1234');
 const rv=await RQTrust.signReview({id:'t_rev',studentId:kid,type:'review',createdAt:'2026-10-20T09:00:00.000Z',payload:{submissionId:'t_sub',result:'approved',note:'',nextDate:'',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',teacherAudio:'data:audio/webm;base64,'+b64(ta)}},sub,id);
 const d=RQManualTiming.describe([sub,rv],kid,'review','t_rev',mushaf,RQ.surahs);d.target={...d.target,...RQManualTiming.fingerprint(ta)};
 await RQStorage.change(db,st=>({next:{...st,events:[...st.events,sub,rv]},writes:[{key:RQManualTiming.storageKey(d.target),value:{format:'rafiq-manual-timing',version:1,origin:'manual',target:d.target,durationMs:4000,segments:[[d.words[0][0],100,500]],revision:1}}]}),{view:true});
 return {valid:(await RQTrust.verifyReview(rv,sub)).status,key:RQManualTiming.storageKey(d.target)};}"""
async def f_teacher_signed(p):
    a,pa,la=await open_ctx(p,'TA','base'); await to_adult(pa,'base'); seeded=await pa.evaluate(TEACHER_SEED)
    check('setup: a signed judgement with the teacher voice (valid) and a word timing for that voice only',seeded['valid']=='valid',seeded)
    f=await ui_export(pa,A13+'teacher.rqbackup'); await a.close()
    b,pb,lb=await open_ctx(p,'TB','base2'); r=await ui_restore(pb,f)
    check('N100-01/N100-02: the file restores on a clean second install through the transfer page',r.startswith('OK::'),r[:200])
    st=await pb.evaluate("""(async()=>{const r=await RQStorage.readEvent(db,'t_rev'),s=await RQStorage.readEvent(db,'t_sub');return {status:r&&s?(await RQTrust.verifyReview(r,s)).status:null,timing:(await RQStorage.backupSource(db)).sideKeys.filter(k=>k.startsWith('manual-timing:')&&k.includes('t_rev')).length};})()""")
    check('the restored judgement still verifies as valid, and the teacher-voice timing arrived',st['status']=='valid' and st['timing']==1,st)
    if la or lb: print('LOGS',la[:5],lb[:5])
    await b.close()
async def f_no_opfs(p):
    a,pg,logs=await open_ctx(p,'NO','base'); await to_adult(pg,'base')
    await pg.evaluate("(()=>{Object.defineProperty(StorageManager.prototype,'getDirectory',{value:undefined,configurable:true});return true;})()")
    f=await ui_export(pg,A13+'noopfs-small.rqbackup'); ok=os.path.getsize(f)>0
    check('N100-03: without the private file system a small backup is still offered (from memory, under the limit)',ok,os.path.getsize(f))
    await pg.evaluate(SEED_JS,52); await relogin(pg,'base'); await to_adult(pg,'base')
    await pg.evaluate("(()=>{Object.defineProperty(StorageManager.prototype,'getDirectory',{value:undefined,configurable:true});return true;})()")
    await pg.evaluate("location.hash='#transfer'"); await pg.wait_for_timeout(1000); await pg.select_option('#exportKind','backup'); await pg.locator('#exportPassword').fill(PASS); await pg.locator('#export').click()
    await pg.wait_for_function("/لا يكتب الملفات الكبيرة/.test(document.querySelector('#toast')?.innerText||'')||document.querySelector('#downloadReady a[download]')",timeout=180000)
    st=await pg.evaluate("({link:!!document.querySelector('#downloadReady a[download]'),toast:document.querySelector('#toast')?.innerText||''})")
    check('N100-03: without it, a backup over 48 MiB stops with a clear message and no file is offered',not st['link'] and 'لا يكتب الملفات الكبيرة' in st['toast'],st)
    await a.close()

# A08: a teacher appointment on the whole of Al-Mulk, with a 5-minute daily review: recited in parts through the child's own board.
SEED_APPT="""async()=>{const kid=state.activeStudentId,mulk=RQ.surahs.find(s=>s.name==='الملك'),ws=mushaf.words.filter(w=>w[1]===mulk.id),id=()=>crypto.randomUUID().replace(/-/g,'');
 const sub={id:id(),type:'submission',studentId:kid,createdAt:'2026-09-01T10:00:00.000Z',payload:{surah:'الملك',range:'الآيات ١–٣٠',note:'',fromAyah:1,toAyah:mulk.count,kind:'memorization',audio:'data:audio/wav;base64,AAAA',study:{edition:mushaf.metadata.edition,quota:'surah',fromWord:ws[0][0],toWord:ws.at(-1)[0]}}};
 const rv={id:id(),type:'review',studentId:kid,createdAt:'2026-09-02T10:00:00.000Z',payload:{submissionId:sub.id,result:'approved',note:'',nextDate:'2026-10-20',criteria:{accuracy:3,fluency:3,recall:3},recallEvidence:'observed-first',nextStep:'سمّع السورة على مهل',by:'family',familyJudgement:'by-heart',familyAccount:runtimeAccount.id}};
 await RQStorage.change(db,st=>({next:{...st,students:st.students.map(s=>s.id===kid?{...s,reviewMinutes:5}:s),events:[...st.events,sub,rv]}}),{view:true});await addFamilyOwn([rv.id]);return {sub:sub.id,rv:rv.id};}"""
async def f_appointment_parts(p):
    a,pg,logs=await open_ctx(p,'AP','base'); await to_adult(pg,'base'); ids=await pg.evaluate(SEED_APPT); await relogin(pg,'base')
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1000)
    # build 18: «دورة السور ومدة اليوم» starts closed; the adult opens it to read the explanation
    await pg.evaluate("[...document.querySelectorAll('#main details')].filter(d=>d.querySelector('summary')?.textContent.includes('دورة السور ومدة اليوم')).forEach(d=>d.open=true)")
    adult=await pg.evaluate("document.querySelector('#main').innerText")
    check('adult panel explains the split appointment and its progress','أطول من مقدار اليوم' in adult and 'أجزاء متتابعة' in adult,adult[adult.find('موعد المعلم'):adult.find('موعد المعلم')+120] if 'موعد المعلم' in adult else adult[:200])
    await to_child(pg); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200)
    board=await pg.evaluate("document.querySelector('.child-review-board')?.innerText||''")
    check('child board offers part 1 of N of the teacher appointment, and says parts are not a full recital','هذا الجزء ١ من' in board and 'ليس تسميعًا للسورة كاملة' in board and 'موعد حدده معلمك' in board,board[:300])
    total=int(''.join({'٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9'}[c] for c in board.split('هذا الجزء ١ من ')[1].split('.')[0].strip()))
    fc=await pg.evaluate("cumulativePlan().forecast.map(d=>d.items.find(x=>x.part)?.part.index??null)")
    check('N-A08-R2-02: the week forecast walks the parts in order, one per day',[x for x in fc if x]==list(range(1,total+1)),fc)
    await pg.locator('[data-begin-review]').first.click(); await pg.wait_for_timeout(1500)
    ctx=await pg.evaluate("(()=>{const c=childContext().assignment;return {from:c.fromAyah,to:c.toAyah,rev:!!c.reviewOf,words:c.study.toWord-c.study.fromWord+1}})()")
    check('the lesson opens on the first part only (not the whole surah)',ctx['rev'] and ctx['from']==1 and ctx['to']<30,ctx)
    # reviewer (b7e130b) point 5: reload while the child is inside the part, before recording: the same part comes back, not the board or the whole surah
    await relogin(pg,'base'); await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1500)
    ctx2=await pg.evaluate("(()=>{const c=childContext().assignment;return {from:c.fromAyah,to:c.toAyah,rev:!!c.reviewOf,words:c.study.toWord-c.study.fromWord+1,text:document.querySelector('#main').innerText.slice(0,400)}})()")
    check('after a reload inside the part (before recording) the same part is restored',ctx2['rev'] and ctx2['from']==ctx['from'] and ctx2['to']==ctx['to'] and ctx2['words']==ctx['words'],{k:v for k,v in ctx2.items() if k!='text'})
    ok=await goto_record(pg); await record_and_save(pg)
    saved=await pg.evaluate(f"(()=>{{const s=state.events.filter(e=>e.type==='submission'&&e.payload.reviewOf?.reviewId==='{ids['rv']}');return s.map(e=>[e.payload.fromAyah,e.payload.toAyah])}})()")
    check('the attempt is stored as an ordinary submission for the part, pointing at the real review',ok and saved==[[ctx['from'],ctx['to']]],saved)
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200); board2=await pg.evaluate("document.querySelector('.child-review-board')?.innerText||''")
    check('after part 1 the board does not offer the appointment again today','هذا الجزء' not in board2 or 'الجزء ٢' in board2,board2[:200])
    await pg.clock.set_system_time(datetime.datetime(2026,10,21,9,0,0)); await relogin(pg,'base'); await to_child(pg); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200)
    board3=await pg.evaluate("document.querySelector('.child-review-board')?.innerText||''")
    check('next day: part 2 of N is offered, from where part 1 ended','هذا الجزء ٢ من' in board3,board3[:200])
    nxt=await pg.evaluate("(cumulativePlan().selected[0].submission.payload.fromAyah)")
    check('part 2 starts right after part 1',nxt==ctx['to']+1,{'part1To':ctx['to'],'part2From':nxt})
    # reviewer point 3: a second recording of the same part (a repeat, or the same part arriving from another device) does not advance the counter
    await to_adult(pg,'base'); await pg.evaluate(f"(async()=>{{const h=state.events.find(e=>e.type==='submission'&&e.payload.reviewOf?.reviewId==='{ids['rv']}');const a=await RQStorage.readEvent(db,h.id);const dup={{...a,id:crypto.randomUUID().replace(/-/g,''),createdAt:new Date(Date.parse(a.createdAt)+60000).toISOString()}};await RQStorage.change(db,st=>({{next:{{...st,events:[...st.events,dup]}}}}),{{view:true}});}})()"); await relogin(pg,'base'); await to_child(pg); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200)
    dup=await pg.evaluate(f"(()=>{{const p=cumulativePlan();const a=p.diagnostics.appointments.find(x=>x.reviewId==='{ids['rv']}');const s=p.selected.find(x=>x.part);return {{attempts:state.events.filter(e=>e.payload.reviewOf?.reviewId==='{ids['rv']}').length,done:a.done,parts:a.parts,index:s?.part.index,total:s?.part.total}}}})()")
    check('two recordings of part 1 still count as one finished part (both kept in the record)',dup['attempts']==2 and dup['done']==1 and dup['index']==2 and dup['total']==total,dup)
    # a longer daily review re-plans the remainder without losing part 1
    await to_adult(pg,'base'); await pg.evaluate("(async()=>{await RQStorage.change(db,st=>({next:{...st,students:st.students.map(s=>s.id===state.activeStudentId?{...s,reviewMinutes:20}:s)}}),{view:true});})()"); await relogin(pg,'base'); await to_child(pg); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200)
    re=await pg.evaluate("(()=>{const p=cumulativePlan();const ps=p.all.filter(x=>x.part);return {parts:ps.length,done:ps[0]?.part.done,from:ps[0]?.submission.payload.fromAyah}})()")
    check('a longer budget re-splits only the remainder: fewer parts, part 1 still counted done',re['parts']<total-1 and re['done']==1 and re['from']==ctx['to']+1,re)
    # condition 2: the progress travels in a backup — the second clean install plans the same part 2 with part 1 done
    await to_adult(pg,'base'); f=await ui_export(pg,A13+'appt.rqbackup'); await a.close()
    b,pb,lb=await open_ctx(p,'AP2','base2'); await to_adult(pb,'base2'); r=await ui_restore(pb,f,adopt=True)
    await pb.evaluate(f"(()=>{{const s=state.students.find(x=>x.events?.length||true);const sub=state.events.find(e=>e.id==='{ids['sub']}');state.activeStudentId=sub.studentId;}})()")
    await pb.clock.set_system_time(datetime.datetime(2026,10,21,9,0,0)); await relogin(pb,'base2'); await pb.evaluate(f"(async()=>{{const sub=state.events.find(e=>e.id==='{ids['sub']}');await RQStorage.change(db,st=>({{next:{{...st,activeStudentId:sub.studentId}}}}),{{view:true}});}})()"); await relogin(pb,'base2'); await to_child(pb); await pb.evaluate("location.hash='#follow'"); await pb.wait_for_timeout(1200)
    re2=await pb.evaluate(f"(()=>{{const p=cumulativePlan();const ps=p.all.filter(x=>x.part);const a=p.diagnostics.appointments.find(x=>x.reviewId==='{ids['rv']}');return {{restored:r=>r,ok:true,parts:ps.length,done:ps[0]?.part.done,index:ps[0]?.part.index,from:ps[0]?.submission.payload.fromAyah,appt:!!a}}}})()")
    check('after export and restore on a clean second install, the appointment resumes at part 2 with part 1 done',r.startswith('OK::') and re2['appt'] and re2['done']==1 and re2['index']==2 and re2['from']==ctx['to']+1,{'restore':r[:60],**{k:v for k,v in re2.items() if k!='restored'}})
    # N-A08-R2-01: recite the last part on the second install; the appointment completes and the surah returns to the automatic cycle
    await pb.locator('.child-review-board [data-begin-review]').first.click(); await pb.wait_for_timeout(1500); ok2=await goto_record(pb); await record_and_save(pb)
    await pb.evaluate("location.hash='#follow'"); await pb.wait_for_timeout(1200)
    cyc=await pb.evaluate(f"(()=>{{const p=cumulativePlan();const a=p.diagnostics.appointments.find(x=>x.reviewId==='{ids['rv']}');const auto=p.all.filter(x=>x.automatic&&x.submission.payload.surah==='الملك');return {{complete:a?.complete,auto:auto.length,words:new Set(auto.flatMap(x=>[...x.coverage.words])).size,known:p.knownWords,parts:p.all.filter(x=>x.part).length,attempts:state.events.filter(e=>e.payload.reviewOf?.reviewId==='{ids['rv']}').length}}}})()")
    check('N-A08-R2-01: after the last part the appointment is complete and the whole surah is back in the automatic cycle (363 words known, no parts left)',ok2 and cyc['complete'] and cyc['auto']>0 and cyc['words']==363 and cyc['known']==363 and cyc['parts']==0,cyc)
    if logs: print('LOGS',logs[:5])
    await b.close()

# Owner decisions (1 Nov 2026): «أحفظها من قبل», daily minimum by age, no maximum after the day's review.
SET_KID="""async(o)=>{const kid=state.activeStudentId;await RQStorage.change(db,st=>({next:{...st,students:st.students.map(s=>s.id===kid?{...s,...o}:s)}}),{view:true});return kid;}"""
SEED_ASSIGN="""async(a)=>{const kid=state.activeStudentId,e={id:crypto.randomUUID().replace(/-/g,''),type:'assignment',studentId:kid,createdAt:new Date().toISOString(),payload:{note:'',kind:'memorization',...a}};RQ.validateEvent(e);await RQStorage.change(db,st=>({next:{...st,events:RQ.sortEvents([...st.events,e])}}),{view:true});return e.id;}"""
async def child_home(pg,more=True):
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1200)
    # since the review of 10 Nov the chooser, the earlier surahs and the Awsi activity are under «المزيد»; the older flows open it
    if more: await pg.evaluate("(()=>{const d=document.querySelector('#childMore');if(d&&!d.open){d.open=true;}})()"); await pg.wait_for_timeout(200)
async def prior_recite(pg,surah_id):
    await child_home(pg); await pg.evaluate("document.querySelector('details.prior-surahs')&&(document.querySelector('details.prior-surahs').open=true)")
    await pg.evaluate("document.querySelectorAll('details.young-more,details.prior-surahs').forEach(d=>d.open=true)") # build 28: the young child's page keeps the rest under «المزيد»
    await pg.locator(f'[data-recite-prior="{surah_id}"]').first.click(); await pg.wait_for_timeout(1500)
    ctx=await pg.evaluate("(()=>{const a=childContext().assignment;return {origin:a.origin||null,purpose:a.purpose||null,surah:a.surah,quota:a.study?.quota}})()")
    ok=await goto_record(pg); await record_and_save(pg); return ctx,ok
# build 28 (خ4): a recording is judged after it is heard; the flows mark it heard as playing it would (the real play is checked in b28)
async def heard(pg,sid):
    await pg.evaluate("id=>heardRecordings.add(id)",sid)
async def family_judge(pg,acc,sub_id,judgement):
    await to_adult(pg,acc); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1400)
    await heard(pg,sub_id); b=pg.locator(f'[data-family-judge="{sub_id}"][data-judgement="{judgement}"]')
    await b.first.scroll_into_view_if_needed(); await b.first.click(); await pg.wait_for_timeout(1800)
async def f_prior_recital(p):
    a,pg,logs=await open_ctx(p,'PR','base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8}); await pg.evaluate(SEED_ASSIGN,{'surah':'النبأ','fromAyah':1,'toAyah':40,'range':'الآيات ١–٤٠'}); await relogin(pg,'base')
    await to_child(pg); await child_home(pg)
    home=await pg.evaluate("document.querySelector('#main').innerText")
    check('child home offers «سور أحفظها من قبل», with both juz',('سور أحفظها من قبل' in home) and await pg.locator('[data-recite-prior="78"]').count()==1 and await pg.locator('[data-recite-prior="67"]').count()==1,home[home.find('أحفظها'):home.find('أحفظها')+80] if 'أحفظها' in home else home[:200])
    ctx,ok=await prior_recite(pg,78)
    check('the button opens a whole-surah recital from memory marked «prior»',ctx=={'origin':'prior','purpose':'surah-recital','surah':'النبأ','quota':'surah'},ctx)
    st=await pg.evaluate("(()=>{const s=state.events.filter(e=>e.type==='submission'&&e.payload.origin==='prior');return {n:s.length,id:s[0]?.id,surah:s[0]?.payload.surah,used:newToday().used}})()")
    check('the recital is saved as an ordinary recording with origin prior, and does not use the day\'s new memorization',ok and st['n']==1 and st['surah']=='النبأ' and st['used']==0,st)
    await child_home(pg); pend=await pg.evaluate("({pending:!!document.querySelector('[data-prior-pending=\"78\"]'),lesson:childContext().assignment.complete||false,known:priorStatusOf('النبأ')?.status})")
    check('before a judgement: shown as waiting, and today\'s new lesson in An-Naba is unchanged',pend['pending'] and not pend['lesson'] and pend['known']=='pending',pend)
    await family_judge(pg,'base',st['id'],'by-heart')
    held=await pg.evaluate("completedSurahs().map(c=>c.status)")  # build 6 (ح1): memorized; the certificate asks how the recitation was
    await heard(pg,st["id"]); await pg.locator(f'[data-family-judge="{st["id"]}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1500)
    adult=await pg.evaluate("document.querySelector('#main').innerText")
    check('adult page: An-Naba known, and (owner decision 2 Nov) the lesson has moved on automatically',('انتقل إليها التطبيق تلقائيًا' in adult) and ('سورة النبأ · يحفظها' in adult),adult[adult.find('«أحفظها من قبل»'):adult.find('«أحفظها من قبل»')+300] if '«أحفظها من قبل»' in adult else adult[:300])
    await to_child(pg); await child_home(pg)
    after=await pg.evaluate("(()=>{const p=cumulativePlan();return {lesson:childContext().assignment.surah,auto:!!currentTask()?.auto,cert:[...document.querySelectorAll('[data-surah-cert]')].map(b=>b.dataset.surahCert),cycle:p.all.filter(x=>x.submission.payload.surah==='النبأ').length,priorBtn:!!document.querySelector('[data-recite-prior=\"78\"]')}})()")
    held=await pg.evaluate("completedSurahs().filter(c=>c.surah.id===78).map(c=>[c.status,!!c.recitation])")
    check('«سمّعها من حفظه», then «صحيحة بلا أخطاء», of a recording she made alone: held provisionally with its recitation approved (build 11: the certificate waits for the direct recital), the surah in the review cycle, the new lesson skips it (moves on to the next surah)',after['lesson']!='النبأ' and after['auto'] and after['cert']==[] and held==[['provisional',True]] and after['cycle']>0 and not after['priorBtn'],{**after,'held':held})
    ctx2,ok2=await prior_recite(pg,80); s2=await pg.evaluate("state.events.filter(e=>e.payload.origin==='prior'&&e.payload.surah==='عبس').at(-1).id"); await family_judge(pg,'base',s2,'again')
    ctx3,ok3=await prior_recite(pg,81) if False else (None,None)
    await to_child(pg); await child_home(pg)
    ag=await pg.evaluate("(()=>{const p=cumulativePlan();return {status:priorStatusOf('عبس')?.status,cycle:p.all.filter(x=>x.submission.payload.surah==='عبس').length,retry:!!document.querySelector('[data-recite-prior=\"80\"]'),kept:state.events.some(e=>e.payload.origin==='prior'&&e.payload.surah==='عبس')}})()")
    check('«نعيدها غدًا»: not in the review cycle, the recording kept, the child may try again later',ok2 and ag=={'status':'again','cycle':0,'retry':True,'kept':True},ag)
    ctx4,ok4=await prior_recite(pg,81); s4=await pg.evaluate("state.events.filter(e=>e.payload.origin==='prior'&&e.payload.surah==='التكوير').at(-1).id"); await family_judge(pg,'base',s4,'little-help')
    await to_child(pg); await child_home(pg)
    lh=await pg.evaluate("(()=>{const p=cumulativePlan(),items=p.all.filter(x=>x.submission.payload.surah==='التكوير');return {status:priorStatusOf('التكوير')?.status,cycle:items.length,soon:items.every(x=>x.due<=RQRevision.plus(localDay(),3)),cert:[...document.querySelectorAll('[data-surah-cert]')].map(b=>b.dataset.surahCert).includes('81'),label:document.querySelector('[data-recite-prior=\"81\"]')?.textContent||''}})()")
    check('«بمساعدة قليلة»: known, in review within three days, no certificate yet, offered again for the certificate',ok4 and lh['status']=='known' and lh['cycle']>0 and lh['soon'] and not lh['cert'] and 'لتنال شهادتها' in lh['label'],lh)
    if logs: print('LOGS',logs[:5])
    await a.close()
async def f_minimum_extra(p):
    a,pg,logs=await open_ctx(p,'MX','base'); await to_adult(pg,'base')
    quotas={}
    for age in (6,8,11):
        await pg.evaluate(SET_KID,{'age':age,'dailyQuota':'3'}); await relogin(pg,'base'); await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
        quotas[age]=await pg.evaluate("({study:childContext().assignment.study?.quota,options:[...document.querySelectorAll('[data-quota]')].map(b=>b.dataset.quota)})")
        await to_adult(pg,'base')
    check('the minimum by age replaces a smaller stored choice; the picker offers only the minimum and above',quotas[6]['study']=='4' and quotas[8]['study']=='8' and quotas[11]['study']=='15' and quotas[8]['options'][0]=='8' and '4' not in quotas[8]['options'] and quotas[11]['options']==['15','pages2'],quotas)
    await pg.evaluate(SET_KID,{'age':8,'dailyQuota':'8'}); await pg.evaluate(SEED_ASSIGN,{'surah':'الملك','fromAyah':1,'toAyah':30,'range':'الآيات ١–٣٠'}); await relogin(pg,'base')
    await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    await child_home(pg); light=await pg.evaluate("({toggle:!!document.querySelector('#toggleLightDay'),text:document.querySelector('#main').innerText.includes('اطلبه من الكبار')})"); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    first=await pg.evaluate("childContext().assignment.study"); ok=await goto_record(pg); await record_and_save(pg); await pg.wait_for_timeout(800)
    btn=await pg.evaluate("({btn:document.querySelector('#nextStudy')?.innerText||'',review:reviewToday().remaining})")
    check('after the first portion, with no review due, «أكمل مقطعًا آخر» is offered',ok and 'أكمل مقطعًا آخر' in btn['btn'] and btn['review']==0,btn)
    await pg.locator('#nextStudy').click(); await pg.wait_for_timeout(1500); second=await pg.evaluate("childContext().assignment.study")
    ok2=await goto_record(pg); await record_and_save(pg); await pg.wait_for_timeout(800); btn2=await pg.evaluate("document.querySelector('#nextStudy')?.innerText||''")
    check('the next portion starts after the first, and after it another is still offered (no ceiling)',ok2 and second['fromWord']>first['toWord'] and 'أكمل مقطعًا آخر' in btn2,{'first':[first['fromWord'],first['toWord']],'second':[second['fromWord'],second['toWord']],'btn':btn2})
    check('light day: the child cannot pick it (asks the adults); the adult page has the toggle',(not light['toggle']) and light['text'],light)
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1400)
    has=await pg.locator('#toggleLightDay').count(); minline=await pg.evaluate("(()=>{const x=document.querySelector('.quota-adult')?.innerText||'';return x.includes('مقدار الحفظ الجديد في اليوم')&&x.includes('يستطيع أن يكمل مقطعًا آخر');})()")  # since 10 Nov the portion starts from the age and adapts; still no maximum
    await pg.evaluate("document.querySelector('.light-day-picker')&&(document.querySelector('.light-day-picker').open=true)"); await pg.locator('#toggleLightDay').click(); await pg.wait_for_timeout(1200)
    await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    lq=await pg.evaluate("({next:RQJourney.effectiveQuota(student().dailyQuota,RQ.ageOf(student()),lightDayActive(),quotaOpts()),kept:!!childContext().assignment.doneToday,study:childContext().assignment.study?.quota})")
    # build 6 (م4): the portion he already recorded today stays today's; the light day sets the size of a portion not yet started
    check('the adult turns on a light day: one ayah for a new portion today, the one already recorded stays; the adult page states the daily portion and that he may go on',has==1 and minline and lq['next']=='ayah' and lq['kept'] and lq['study']=='8',{'toggle':has,'minline':minline,**lq})
    # a review due today blocks continuing until it is done
    b,pb,lb=await open_ctx(p,'MX2','base'); await to_adult(pb,'base'); await pb.evaluate(SET_KID,{'age':8})
    await pb.evaluate("""async()=>{const kid=state.activeStudentId,mulk=RQ.surahs.find(s=>s.name==='الإخلاص'),study=RQMushaf.plan(mushaf,mulk.id,1,4,'surah'),old={id:crypto.randomUUID().replace(/-/g,''),type:'submission',studentId:kid,createdAt:new Date(Date.now()-3*86400000).toISOString(),payload:{surah:'الإخلاص',fromAyah:1,toAyah:4,kind:'memorization',range:'السورة',note:'',study:{...study,quota:'ayah'},audio:'data:audio/mp4;base64,AAAA'}};old.payload.study=RQMushaf.plan(mushaf,mulk.id,1,4,'8');const d=RQMushaf.details(mushaf,old.payload.study);old.payload.toAyah=d.toAyah;RQ.validateEvent(old);await RQStorage.change(db,st=>({next:{...st,events:RQ.sortEvents([...st.events,old])}}),{view:true});}""")
    await pb.evaluate(SEED_ASSIGN,{'surah':'الملك','fromAyah':1,'toAyah':30,'range':'الآيات ١–٣٠'}); await relogin(pb,'base'); await to_child(pb); await pb.evaluate("location.hash='#lesson'"); await pb.wait_for_timeout(1200)
    due=await pb.evaluate("reviewToday().remaining"); ok3=await goto_record(pb); await record_and_save(pb); await pb.wait_for_timeout(800)
    blk=await pb.evaluate("({btn:!!document.querySelector('#nextStudy'),text:document.querySelector('#main').innerText.includes('راجع ما عليك اليوم أولًا')})")
    check('with a review due today, the second portion waits for the review (review before new)',due>0 and ok3 and not blk['btn'] and blk['text'],{'due':due,**blk})
    if logs or lb: print('LOGS',(logs+lb)[:5])
    await a.close(); await b.close()

# Owner decision (2 Nov 2026): the app moves on by itself to the next surah.
async def lesson_surah(pg):
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    return await pg.evaluate("(()=>{const c=childContext();return {surah:c.assignment.surah,id:c.assignmentId,auto:!!currentTask()?.auto}})()")
async def f_auto_next(p):
    a,pg,logs=await open_ctx(p,'AN','base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8}); await relogin(pg,'base'); await to_child(pg)
    t0=await lesson_surah(pg)
    check('with no assignment the lesson starts at An-Nas (auto)',t0=={'surah':'الناس','id':'auto:114','auto':True},t0)
    ok=await goto_record(pg); await record_and_save(pg); await pg.wait_for_timeout(800)
    btn=await pg.evaluate("document.querySelector('#startNextSurah')?.innerText||''")
    check('after An-Nas is recorded whole, «أبدأ سورة الفلق» is offered the same day',ok and 'الفلق' in btn,btn)
    await pg.locator('#startNextSurah').click(); await pg.wait_for_timeout(1500); t1=await pg.evaluate("(()=>{const c=childContext();return {surah:c.assignment.surah,id:c.assignmentId,from:c.assignment.fromAyah}})()")
    check('the next lesson is Al-Falaq from its first ayah',t1=={'surah':'الفلق','id':'auto:113','from':1},t1)
    ctx,okp=await prior_recite(pg,113); sp=await pg.evaluate("state.events.filter(e=>e.payload.origin==='prior'&&e.payload.surah==='الفلق').at(-1).id"); await family_judge(pg,'base',sp,'by-heart')
    adult=await pg.evaluate("document.querySelector('#main').innerText")
    await to_child(pg); t2=await lesson_surah(pg)
    check('Al-Falaq judged «سمّعها من حفظه» → the lesson moves on to Al-Ikhlas',okp and t2['surah']=='الإخلاص' and t2['auto'],t2)
    check('the adult page names the automatic task and that their own assignment comes first','انتقل إليها التطبيق تلقائيًا' in adult,adult[adult.find('التكليف الحالي'):adult.find('التكليف الحالي')+120] if 'التكليف الحالي' in adult else adult[:200])
    await to_adult(pg,'base'); await pg.evaluate(SEED_ASSIGN,{'surah':'الملك','fromAyah':1,'toAyah':30,'range':'الآيات ١–٣٠'}); await relogin(pg,'base'); await to_child(pg); t3=await lesson_surah(pg)
    check('a teacher assignment takes precedence over the automatic task',t3['surah']=='الملك' and not t3['auto'] and not t3['id'].startswith('auto:'),t3)
    if logs: print('LOGS',logs[:5])
    await a.close()

AW=SP+'awsi/'
INJECT="""async(o)=>{const d=await fetch('data/awsi-ayah-segments.json').then(r=>r.json());d.surahs[112]=o.s;window.RQEmbeddedReciterSegments={...(window.RQEmbeddedReciterSegments||{}),'awsi-surah':d};if(o.b64){const bin=Uint8Array.from(atob(o.b64),c=>c.charCodeAt(0));const k=A.key(112,0,'awsi-surah');if(!(await clipGet(k)))await clipSave([{id:k,blob:new Blob([bin],{type:'audio/mpeg'}),surah:112,ayah:0,reciter:'awsi-surah'}]);}return true;}"""
async def awsi_inject(pg,audio=True):
    import base64
    await pg.evaluate(INJECT,{'s':json.load(open(AW+'s112.json')),'b64':base64.b64encode(open(AW+'tones.mp3','rb').read()).decode() if audio else None})
TAPS="""async(lag)=>{const d=document.querySelector('#manualTimingDialog'),p=d.querySelector('[data-awsi-player]'),btns=[...d.querySelectorAll('[data-awsi-tap]')],clip=[1,4683,7539],step=(clip[2]-clip[1])/btns.length,rate=+d.querySelector('[data-awsi-speed]').value;d.querySelector('[data-awsi-listen]').click();const sleep=ms=>new Promise(r=>setTimeout(r,ms));for(let i=0;i<btns.length;i++){const target=clip[1]+i*step+lag*rate;let n=0;while(p.currentTime*1000<target&&n++<4000)await sleep(5);btns[i].dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));}let n=0;while(!btns.some(b=>b.classList.contains('awsi-missed'))&&d.querySelector('[data-awsi-watch]').disabled&&n++<300)await sleep(50);await sleep(300);return {status:d.querySelector('.awsi-status').textContent,rate};}"""
async def f_awsi(p):
    a,pg,logs=await open_ctx(p,'AW','base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8}); await relogin(pg,'base'); await awsi_inject(pg); await to_child(pg); await child_home(pg)
    home=await pg.evaluate("({chooser:!!document.querySelector('#pickSurah'),activity:!!document.querySelector('#childAwsiOpen'),list:document.querySelector('#childAwsiList')?.innerText})")
    check('child home: «أختار السورة التي أحفظها» and «قسّم آية مع العوسي» are there, with an empty list of his ayat',home['chooser'] and home['activity'],home)
    # without the audio: a clear message
    await pg.select_option('#childAwsiSurah','113'); await pg.locator('#childAwsiOpen').click(); await pg.wait_for_timeout(1200)
    t=await pg.evaluate("document.querySelector('#toast').textContent"); check('a surah whose Awsi audio is not on the device: the child is told to ask the adults',('اطلب من الكبار' in t),t)
    await pg.select_option('#childAwsiSurah','112'); await pg.wait_for_timeout(200); await pg.select_option('#childAwsiAyah','1'); await pg.locator('#childAwsiOpen').click(); await pg.wait_for_timeout(1500)
    # a first try with a missed word
    miss=await pg.evaluate("""async()=>{const d=document.querySelector('#manualTimingDialog'),p=d.querySelector('[data-awsi-player]'),btns=[...d.querySelectorAll('[data-awsi-tap]')];d.querySelector('[data-awsi-listen]').click();const sleep=ms=>new Promise(r=>setTimeout(r,ms));let n=0;while(p.currentTime<4.9&&n++<2000)await sleep(5);btns[0].dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));n=0;while(!btns.some(b=>b.classList.contains('awsi-missed'))&&n++<200)await sleep(50);return {status:d.querySelector('.awsi-status').textContent,missed:btns.filter(b=>b.classList.contains('awsi-missed')).length,save:d.querySelector('#childAwsiSave').disabled};}""")
    check('a try with missed words: the missed words are marked, «لا بأس، أعد», nothing to save yet',miss['missed']==3 and 'فاتتك' in miss['status'] and miss['save'],miss)
    r=await pg.evaluate(TAPS,180)
    segs=await pg.evaluate("""async()=>{const d=document.querySelector('#manualTimingDialog');return {save:d.querySelector('#childAwsiSave').disabled}}""")
    check('tapping each word as it is heard (at ¾ speed): «أحسنت! شاهد الأضواء», save enabled',('أحسنت' in r['status']) and r['rate']==0.75 and not segs['save'],r)
    lit=await pg.evaluate("""async()=>{const d=document.querySelector('#manualTimingDialog'),seen=[];d.querySelector('[data-awsi-watch]').click();const t0=performance.now();while(performance.now()-t0<4500){const b=d.querySelector('.awsi-lit');if(b&&seen.at(-1)!==b.dataset.awsiTap)seen.push(b.dataset.awsiTap);await new Promise(r=>setTimeout(r,20));}return seen;}""")
    words=await pg.evaluate("RQReciterTiming.wordsOf(mushaf,112,1).map(w=>String(w[0]))")
    check('«أشاهد الأضواء»: the lights walk over the words in order on his own segmentation',lit==words,{'lit':lit,'words':words})
    await pg.locator('#childAwsiSave').click(); await pg.wait_for_timeout(1200)
    row=await pg.evaluate("""async()=>{const k=RQReciterTiming.childKey(state.activeStudentId,112,1),v=await awsiRowRead(k);return v&&{origin:v.origin,sid:v.studentId===state.activeStudentId,segs:v.segments,result:document.querySelector('#childAwsiResult').textContent};}""")
    starts=[x[1] for x in row['segs']] if row else []
    exp=[4683+i*714 for i in range(4)]
    check('«أحفظ تقسيمي»: his draft is saved under his key; boundaries land at the pauses (within 60 ms of each word start)',row and row['origin']=='child' and row['sid'] and all(abs(a-b)<=60 for a,b in zip(starts[1:],exp[1:])),{'starts':starts,'expected':exp,'result':row and row['result']})
    await pg.locator('#childAwsiClose').click(); await child_home(pg)
    lst=await pg.evaluate("document.querySelector('#childAwsiList').innerText"); check('«آيات قسّمتُها» lists the ayah, waiting for the adults','الإخلاص' in lst and 'تنتظر' in lst,lst)
    # the adults review, correct and approve
    await to_adult(pg,'base'); await awsi_inject(pg,False); await pg.evaluate("location.hash='#audio'"); await pg.wait_for_timeout(2000)
    al=await pg.evaluate("document.querySelector('#awsiChildList')?.innerText||''"); check('adults: «تقسيمات الأطفال للعوسي» lists the child\'s ayah, waiting for review','ينتظر المراجعة' in al,al)
    await pg.locator('[data-awsi-review]').first.click(); await pg.wait_for_timeout(1800)
    dlg=await pg.evaluate("({rows:document.querySelectorAll('#awsiRows [data-awsi-nudge]').length,save:document.querySelector('#awsiSave').innerText,note:document.querySelector('#manualTimingDialog .note')?.innerText||''})")
    check('the review opens with the child\'s segmentation, nudges per word, and «اعتمد تقسيم <name>»',dlg['rows']==8 and 'اعتمد تقسيم' in dlg['save'],dlg)
    await pg.locator('[data-awsi-nudge="2:50"]').click(); await pg.wait_for_timeout(300)
    await pg.locator('#awsiSave').click(); await pg.wait_for_timeout(500); t=await pg.evaluate("document.querySelector('#toast').textContent"); check('approval needs the listening confirmation','راجع حدود' in t,t)
    await pg.locator('#awsiChecked').check(); await pg.locator('#awsiSave').click(); await pg.wait_for_timeout(1500)
    sh=await pg.evaluate("""async()=>{const v=await reciterTimingRead(112,1);return v&&{origin:v.origin,by:v.by===state.activeStudentId,corrected:v.corrected,s2:v.segments[2][1]}}""")
    check('approved: the shared Awsi timing of this ayah, origin child-approved with the child\'s id, marked corrected',sh and sh['origin']=='child-approved' and sh['by'] and sh['corrected']==True and abs(sh['s2']-(starts[2]+50))<=1,sh)
    await pg.evaluate("document.querySelector('#manualTimingDialog').close()")
    name=await pg.evaluate("student().name")
    st=await pg.evaluate("""async()=>{const m=await awsiManifest(),clean=RQReciterTiming.validate(await reciterTimingRead(112,1),mushaf,m);return state.students.find(p=>p.id===clean.by)?.name}""")
    src=open('/home/claude/rafiq/rafiq-quran-0.35-complete/work/development/dist/reciter-segments.js',encoding='utf-8').read()
    check('word following names the child for an approved timing',st==name and 'اعتمده الكبار' in src,{'name':st})
    await to_child(pg); await child_home(pg); await pg.wait_for_timeout(800)
    lst=await pg.evaluate("document.querySelector('#childAwsiList').innerText"); check('the child sees «✓ اعتمدها الكبار» on his ayah','اعتمدها الكبار' in lst,lst)
    # review of 69432b3 (N-A20-01): the child saves a different segmentation of the same ayah; the approval stays with the one approved
    before=await pg.evaluate("async()=>JSON.stringify(await reciterTimingRead(112,1))")
    await pg.select_option('#childAwsiSurah','112'); await pg.wait_for_timeout(200); await pg.select_option('#childAwsiAyah','1'); await pg.locator('#childAwsiOpen').click(); await pg.wait_for_timeout(1500)
    await pg.evaluate(TAPS,480); await pg.wait_for_function("document.querySelector('#manualTimingDialog .awsi-status')?.textContent.includes('أحسنت')",timeout=15000)  # the earlier segmentation keeps «watch» enabled, so wait for the end of the clip
    await pg.locator('#childAwsiSave').click(); await pg.wait_for_timeout(1200)
    res=await pg.evaluate("document.querySelector('#childAwsiResult').textContent"); await pg.locator('#childAwsiClose').click(); await child_home(pg); await pg.wait_for_timeout(800)
    lst=await pg.evaluate("document.querySelector('#childAwsiList').innerText"); after=await pg.evaluate("async()=>JSON.stringify(await reciterTimingRead(112,1))")
    check('N-A20-01: a different segmentation saved later: «نسختك السابقة معتمدة؛ الجديدة تنتظر الكبار», no ✓, the shared timing unchanged','نسختك السابقة معتمدة' in lst and '✓' not in lst and 'سيراجعه الكبار' in res and before==after,{'list':lst,'result':res,'same_shared':before==after})
    await to_adult(pg,'base'); await awsi_inject(pg,False); await pg.evaluate("location.hash='#audio'"); await pg.wait_for_timeout(2000)
    al=await pg.evaluate("document.querySelector('#awsiChildList')?.innerText||''"); check('N-A20-01: the adults see «تقسيمه السابق هو المعتمد؛ هذا ينتظر المراجعة»','تقسيمه السابق هو المعتمد' in al and '✓ معتمد' not in al,al)
    await to_child(pg); await child_home(pg)
    # the backup carries both rows
    await to_adult(pg,'base'); f=await ui_export(pg,A13+'awsi.rqbackup'); await a.close()
    b,pb,lb=await open_ctx(p,'AW2','base2'); await awsi_inject(pb,False); r=await ui_restore(pb,f)
    got=await pb.evaluate("""async()=>{const keys=await awsiKeys('');return {shared:!!(await reciterTimingRead(112,1)),child:keys.filter(k=>k.startsWith('awsi-child:')).length,err:document.querySelector('#backupRestoreError')?.textContent||''}}""")
    check('A11: restoring the backup on a second install brings the shared timing and the child\'s segmentation',got['shared'] and got['child']==1 and not got['err'],{'restore':str(r)[:200],**got})
    if logs or lb: print('LOGS',(logs+lb)[:6])
    await b.close()
async def f_chooser(p):
    a,pg,logs=await open_ctx(p,'CH','base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8}); await relogin(pg,'base'); await to_child(pg); await child_home(pg)
    opts=await pg.evaluate("[...document.querySelectorAll('#pickSurah option')].slice(0,4).map(o=>o.textContent)")
    check('the chooser lists the surahs in the path order with their status',opts[0].startswith('الناس') and 'لم تبدأها' in opts[0],opts)
    await pg.locator('.child-chooser summary').click(); await pg.select_option('#pickSurah','112'); await pg.wait_for_timeout(200); await pg.select_option('#pickAyah','2'); await pg.locator('#pickGo').click(); await pg.wait_for_timeout(1500)
    t=await lesson_surah(pg); fr=await pg.evaluate("childContext().assignment.fromAyah")
    check('the child picks Al-Ikhlas from ayah 2 himself: his lesson is Al-Ikhlas from 2',t['surah']=='الإخلاص' and t['id']=='pick:112:2' and fr==2,{**t,'from':fr})
    await to_adult(pg,'base'); home=await pg.evaluate("location.hash='#plan';new Promise(r=>setTimeout(()=>r(document.querySelector('#main').innerText),900))"); check('build 26: the adults\' plan says the child chose the lesson','اختارها الطفل' in home,home[home.find('خطتك'):home.find('خطتك')+120] if 'خطتك' in home else home[:120])
    await to_child(pg); await lesson_surah(pg); ok=await goto_record(pg); await record_and_save(pg); await child_home(pg)
    o=await pg.evaluate("document.querySelector('#pickSurah option[value=\"112\"]').textContent"); t=await lesson_surah(pg)
    check('recorded from ayah 2 to the end: the pick is finished, the path resumes, and Al-Ikhlas shows what is left («بقيت الآية ١»)',ok and 'بقيت الآية ١' in o and t['id']=='auto:114',{'option':o,**t})
    await to_adult(pg,'base')
    await pg.evaluate(SEED_ASSIGN,{'surah':'الملك','fromAyah':1,'toAyah':30,'range':'الآيات ١–٣٠'}); await relogin(pg,'base'); await to_child(pg); t=await lesson_surah(pg)
    check('a newer teacher task comes first',t['surah']=='الملك',t)
    await child_home(pg); await pg.locator('.child-chooser summary').click(); await pg.select_option('#pickSurah','111'); await pg.wait_for_timeout(200); await pg.locator('#pickGo').click(); await pg.wait_for_timeout(1500)
    t=await lesson_surah(pg); await child_home(pg); n=await pg.evaluate("document.querySelector('.child-teacher-task')?.innerText||''")
    check('the child moves to Al-Masad; the unfinished teacher task stays as a notice «تكليف معلمك ينتظرك»',t['surah']=='المسد' and 'الملك' in n,{**t,'notice':n})
    await pg.locator('#backToTeacher').click(); await pg.wait_for_timeout(1500); t=await lesson_surah(pg)
    check('«أعود إليه» returns to the teacher task',t['surah']=='الملك',t)
    if logs: print('LOGS',logs[:5])
    await a.close()

# Review 1.0 (10 Nov 2026), batch 1: first-run children setup, the one-screen child home, mushaf lines on one row, the ordering dead end,
# the adults' «من ينتظر أن أسمعه؟», and the developer content removed.
async def f_batch1(p):
    a,pg,logs=await open_ctx(p,'B1','base'); await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000)
    s=await pg.evaluate("({setup:!!document.querySelector('#setupForm'),rows:document.querySelectorAll('.setup-row').length,students:state.students.map(x=>x.name)})")
    check('first run of a family account: «من سيحفظ معنا؟» asks for the children instead of «طالب جديد»',s['setup'] and s['rows']==3 and s['students']==['طالب جديد'],s)
    first=await pg.evaluate("state.students[0].id")
    names=pg.locator('[name=childName]'); ages=pg.locator('[name=childAge]')
    for i,(n,g) in enumerate([('سلمى','10'),('زيد','8'),('ماجد','6')]): await names.nth(i).fill(n); await ages.nth(i).fill(g)
    await pg.locator('#setupForm button.btn:not(.outline)').click(); await pg.wait_for_timeout(1500)
    s=await pg.evaluate("({setup:!!document.querySelector('#setupForm'),students:state.students.map(x=>[x.name,x.age]),active:state.activeStudentId,header:document.querySelector('#headerTitle').textContent,main:document.querySelector('#main').innerText})")
    check('three children saved with their ages; the first keeps the first profile; the setup card is gone',not s['setup'] and s['students']==[['سلمى',10],['زيد',8],['ماجد',6]] and s['active']==first,s['students'])
    check('no developer content: no level in the header, no pseudonym warning, «عن التطبيق وحسابي» instead of «خطة المشروع»',s['header']=='سلمى' and 'أسماء مستعارة' not in s['main'] and await pg.evaluate("!document.querySelector('#nav').innerText.includes('خطة المشروع')&&document.querySelector('#nav').innerText.includes('الإعدادات')&&settingsPage().includes('عن التطبيق')"),s['header'])
    st=await pg.evaluate("location.hash='#students';new Promise(r=>setTimeout(()=>r(document.querySelector('#main').innerText),900))")
    check('the students page shows names and ages, no level and no hexadecimal id',('تأسيس' not in st) and (first not in st) and 'سلمى' in st,st[:200])
    w=await pg.evaluate("location.hash='#home';new Promise(r=>setTimeout(()=>r(document.querySelector('#waiting').innerText),900))")
    check('adults home: «تسجيلات تحتاج حكمي», nothing waiting yet (build 27, U4)','تسجيلات تحتاج حكمي' in w and 'لا تسجيلات تنتظر' in w,w)
    # the child's side
    await to_child(pg); await child_home(pg,more=False)
    h=await pg.evaluate("({h:document.documentElement.scrollHeight,more:!!document.querySelector('#childMore'),open:document.querySelector('#childMore')?.open,chooserVisible:!!document.querySelector('#pickSurah')?.checkVisibility({contentVisibilityAuto:true,visibilityProperty:true}),start:!!document.querySelector('#sessionNext.child-primary')?.offsetParent,vh:innerHeight})")
    check('the child home is about two screens (it was 3.3): the lesson first, the rest under «المزيد» (closed)',h['more'] and not h['open'] and not h['chooserVisible'] and h['start'] and h['h']<=2.1*h['vh'],h)
    await pg.locator('#childMore > summary').click(); await pg.wait_for_timeout(400)
    check('«المزيد» opens the chooser, the earlier surahs and the Awsi activity',await pg.evaluate("!!document.querySelector('#pickSurah')?.closest('details.child-chooser')&&!!document.querySelector('#childAwsiOpen')?.checkVisibility()"))
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    for _ in range(3):
        if await pg.locator('.fixed-line').count(): break
        await pg.locator('button.child-next:visible').first.click(); await pg.wait_for_timeout(1300)
    await pg.wait_for_timeout(800)
    ln=await pg.evaluate("""[...document.querySelectorAll('.fixed-line')].map(l=>{const ws=[...l.querySelectorAll('.fixed-word')],tops=new Set(ws.map(w=>Math.round(w.getBoundingClientRect().top)));return {rows:tops.size,font:parseFloat(getComputedStyle(l).fontSize),over:l.scrollWidth>l.clientWidth+1}})""")
    check('every mushaf line of the portion is on one row at phone width, all in one type size not below 17px, nothing cut off',len(ln)>0 and all(x['rows']<=1 and x['font']>=17 and not x['over'] for x in ln) and len(set(x['font'] for x in ln))==1,ln)
    await pg.screenshot(path=OUT+'batch1-lines.png',full_page=True)
    await pg.evaluate("location.hash='#activities'"); await pg.wait_for_timeout(1500)
    act=await pg.evaluate("document.querySelector('#main').innerText")
    check('activities on An-Nas (too joined to order): opens a working activity, not «أقصر من أن يُرتَّب»','أقصر من أن يُرتَّب' not in act and len(act)>40,act[:160])
    # a recording, then the adults hear and judge it from their first screen
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1000); ok=await goto_record(pg); await record_and_save(pg)
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1200)
    w=await pg.evaluate("({text:document.querySelector('#waiting').innerText,items:document.querySelectorAll('.waiting-item').length,judge:document.querySelectorAll('.waiting-item [data-family-judge]').length,play:document.querySelectorAll('.waiting-item [data-play-private]').length})")
    check('after the child records: his recording waits on the adults home with listen and the three family buttons',ok and w['items']==1 and w['judge']==3 and w['play']==1 and 'تسجيل واحد ينتظر' in w['text'] and 'ضبط توقيت' not in w['text'],w)
    await pg.locator('.waiting-item [data-play-private]').click(); await pg.wait_for_timeout(1500)
    pl=await pg.evaluate("(()=>{const p=document.querySelector('.waiting-item audio');return {src:!!p.getAttribute('src'),hidden:p.hidden}})()")
    check('«أستمع إلى التسجيل» loads the recording in place',pl['src'] and not pl['hidden'],pl)
    await pg.locator('.waiting-item [data-judgement="by-heart"]').click(); await pg.wait_for_timeout(1800)
    w=await pg.evaluate("({items:document.querySelectorAll('.waiting-item').length,text:document.querySelector('#waiting').innerText,rev:state.events.filter(e=>e.type==='review').map(e=>[e.payload.by,e.payload.familyJudgement])})")
    check('one tap judges it («سمّعها من حفظه»): nothing waits any more',w['items']==0 and w['rev']==[['family','by-heart']],w)
    # another child: one tap from the waiting list
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200)
    f=await pg.evaluate("document.querySelector('.cumulative-table')?.innerText||''")
    check('plan days are written in Arabic, not as ISO dates',('202' not in f) or not f,f[:120])
    if logs: print('LOGS',logs[:5])
    await a.close()

# Owner decisions (10 Nov 2026): the device opens the account for the children («من أنا؟»), a short number for the adults' space.
# Build 7 (owner decision): on «من أنت؟» the child taps his name, then his picture (chosen and confirmed the first time).
async def who_enter(pg,index,pic):
    await pg.locator('[data-who]').nth(index).click(); await pg.wait_for_timeout(600)
    if await pg.locator('#whoPicture').count():
        await pg.locator(f'[data-picture="{pic}"]').click(); await pg.wait_for_timeout(500)
        if await pg.locator('#pictureYes').count(): await pg.locator('#pictureYes').click()
    await pg.wait_for_timeout(1600)
async def f_open_device(p):
    a,pg,logs=await open_ctx(p,'OD','base'); await login(pg,'base',remember=True); await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(900)
    names=pg.locator('[name=childName]'); ages=pg.locator('[name=childAge]')
    for i,(n,g) in enumerate([('سلمى','10'),('زيد','8'),('ماجد','6')]): await names.nth(i).fill(n); await ages.nth(i).fill(g)
    await pg.locator('#setupForm button.btn:not(.outline)').click(); await pg.wait_for_timeout(1500)
    await pg.evaluate(OPEN_NOTICES); hint=await pg.evaluate("!!document.querySelector('#pinHint')")
    check('signed in with the password and «ابقَ مفتوحًا للأطفال»: the adults home offers to set a short number',hint)
    await pg.locator('#pinHint').click(); await pg.wait_for_timeout(500)
    await pg.locator('#saveAdultPin [name=current]').fill(ACC['base'][1]); await pg.locator('#saveAdultPin [name=pin]').fill('1234'); await pg.locator('#saveAdultPin [name=confirm]').fill('1234'); await pg.locator('#saveAdultPin button[type=submit]').click(); await pg.wait_for_timeout(2500)
    e=await pg.evaluate("document.querySelector('#accessError')?.textContent||''"); check('a number the children would guess (1234) is refused','لا يخمّنه' in e,e)
    await pg.locator('#saveAdultPin [name=current]').fill('wrong-password-xx'); await pg.locator('#saveAdultPin [name=pin]').fill('2580'); await pg.locator('#saveAdultPin [name=confirm]').fill('2580'); await pg.locator('#saveAdultPin button[type=submit]').click(); await pg.wait_for_timeout(3000)
    st=await pg.evaluate("({child:isChildView(),pin:!!adultPin})"); check('setting the number asks for the account password: a wrong one sets nothing and locks the space',st['child'] and not st['pin'],st)
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#about'"); await pg.wait_for_timeout(900); await pg.locator('#configureAdultPin').click(); await pg.wait_for_timeout(400)
    await pg.locator('#saveAdultPin [name=current]').fill(ACC['base'][1]); await pg.locator('#saveAdultPin [name=pin]').fill('2580'); await pg.locator('#saveAdultPin [name=confirm]').fill('2580'); await pg.locator('#saveAdultPin button[type=submit]').click(); await pg.wait_for_timeout(3500)
    st=await pg.evaluate("({pin:!!adultPin,dev:deviceOpen,panel:document.querySelector('#devicePanel')?.innerText||''})"); check('the number is saved; «فتح التطبيق للأطفال» says this device is open for them',st['pin'] and st['dev'] and 'دون كلمة' in st['panel'],st)
    # cold start: no password, «من أنا؟»
    await pg.reload(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000); await pg.wait_for_timeout(1200)
    w=await pg.evaluate("({entry:document.body.classList.contains('account-entry'),who:[...document.querySelectorAll('[data-who]')].map(b=>b.innerText.trim().split('\\n').pop()),child:isChildView(),locked:adultLocked(),pw:document.querySelectorAll('input[type=password]:not([hidden])').length})")
    check('reopening the app: no password; «من أنت؟» with the three children; the adults space locked',not w['entry'] and w['who']==['سلمى','زيد','ماجد'] and w['child'] and w['locked'],w)
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(900); still=await pg.evaluate("!!document.querySelector('#whoAmI')"); check('no child page opens before he says who he is',still)
    await who_enter(pg,1,'star')
    s=await pg.evaluate("({name:student().name,title:document.querySelector('#headerTitle').textContent,who:!!document.querySelector('#whoAmI'),home:document.querySelector('#main').innerText.slice(0,120)})")
    check('Ziyad taps her name: her own home and lesson, with no adult',s['name']=='زيد' and s['title']=='زيد' and not s['who'] and 'يا زيد' in s['home'],s)
    q=await pg.evaluate("(()=>{const c=childContext();return {quota:c.assignment.study?.quota,sid:c.studentId===state.activeStudentId}})()"); check('her portion follows her age (8 → 8 lines)',q['quota']=='8' and q['sid'],q)
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(900); await pg.locator('#notMe').click(); await pg.wait_for_timeout(600); await who_enter(pg,2,'turtle')
    s=await pg.evaluate("(()=>{const c=childContext();return {name:student().name,quota:c.assignment.study?.quota}})()"); check('«لستُ زيد» → Majid: his home, his portion (6 → 4 lines)',s['name']=='ماجد' and s['quota']=='4',s)
    bad=await pg.evaluate("switchStudent('0'.repeat(32)).then(()=>'changed',e=>e.message)"); check('a child cannot switch to a profile that is not in the account',bad!='changed' and await pg.evaluate("student().name")=='ماجد',bad)
    # the adults: the short number
    await pg.locator('#adultSpace').click(); await pg.wait_for_timeout(700)
    d=await pg.evaluate("({pin:!!document.querySelector('#unlockAdultPin'),mode:document.querySelector('#unlockAdultPin [name=pin]')?.inputMode})"); check('«مساحة الكبار» asks for the number, on a numeric keypad',d['pin'] and d['mode']=='numeric',d)
    await pg.locator('#unlockAdultPin [name=pin]').fill('1111'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
    e=await pg.evaluate("({err:document.querySelector('#accessError')?.textContent||'',child:isChildView()})"); check('a wrong number does not open it','غير صحيح' in e['err'] and e['child'],e)
    await pg.locator('#unlockAdultPin [name=pin]').fill('٢٥٨٠'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
    s=await pg.evaluate("({child:isChildView(),role:state.role,waiting:!!document.querySelector('#waiting')})"); check('the right number (typed in Arabic digits) opens the adults space on «من ينتظر أن أسمعه؟»',not s['child'] and s['role']=='family' and s['waiting'],s)
    await pg.evaluate("lockAdultAccess()"); await pg.wait_for_timeout(600); await pg.locator('#adultSpace').click(); await pg.wait_for_timeout(600); await pg.locator('.access-password summary').click(); await pg.locator('#unlockAdultAccess [name=password]').fill(ACC['base'][1]); await pg.locator('#unlockAdultAccess button[type=submit]').click(); await pg.wait_for_timeout(2500)
    check('«نسيت الرقم؟»: the account password still opens the adults space',not await pg.evaluate("isChildView()"))
    # the data on disk is still encrypted, and the number is not in a backup
    raw=await pg.evaluate("""new Promise(ok=>{const r=indexedDB.databases().then(async list=>{let out={sealed:0,clear:0,pinSealed:null};for(const d of list){if(!d.name.startsWith('rafiq')||d.name==='rafiq-device-v1')continue;await new Promise(done=>{const o=indexedDB.open(d.name);o.onsuccess=()=>{const db2=o.result;if(![...db2.objectStoreNames].includes('data')){db2.close();return done();}const tx=db2.transaction('data'),rows=[],c=tx.objectStore('data').openCursor();c.onsuccess=()=>{const cur=c.result;if(!cur){if(rows.some(r=>r[0]==='vault-key-v1'))for(const [k,v] of rows){const sealed=!!v&&v.format==='rafiq-private-row';if(k==='adult-pin-v1')out.pinSealed=sealed;if(String(k).startsWith('state')||k==='adult-pin-v1'){sealed?out.sealed++:out.clear++;}}return;}rows.push([cur.key,cur.value]);cur.continue();};tx.oncomplete=()=>{db2.close();done();};};});}ok(out);});})""")
    slot=await pg.evaluate("""new Promise(ok=>{const o=indexedDB.open('rafiq-device-v1');o.onsuccess=()=>{const r=o.result.transaction('slots').objectStore('slots').getAll();r.onsuccess=()=>ok(r.result.map(s=>({ex:s.key.extractable,type:s.key.type,native:s.native,len:s.data.length})));};})""")
    check('on disk the account rows and the number stay sealed; the device slot holds a non-extractable key',raw['pinSealed']==True and raw['clear']==0 and len(slot)==1 and slot[0]['ex']==False,{'rows':raw,'slot':slot})
    # forget the device
    await pg.evaluate("location.hash='#about'"); await pg.wait_for_timeout(900); await pg.locator('#forgetDevice').click(); await pg.wait_for_timeout(900)
    await pg.reload(); await pg.wait_for_timeout(2500)
    f=await pg.evaluate("({entry:document.body.classList.contains('account-entry'),text:document.querySelector('#accountEntry').innerText})"); check('«اطلب كلمة الحساب عند كل فتح»: the next opening shows the accounts and asks for the password','مفتوح للأطفال' not in f['text'] and f['entry'],f['text'][:120])
    await pg.get_by_text(ACC['base'][0]).first.click(); await pg.wait_for_timeout(500); need=await pg.evaluate("!!document.querySelector('#accountLogin input[name=password]')"); check('the account card opens the password form again',need)
    await pg.locator('input[name=password]').first.fill(ACC['base'][1]); await pg.get_by_text('دخول',exact=True).first.click(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000); await pg.wait_for_timeout(800)
    # leaving to the accounts on purpose does not bounce back in
    await pg.locator('#switchAccount').click(); await pg.wait_for_timeout(500); await pg.locator('#confirmAccountSwitch').click(); await pg.wait_for_timeout(3500)
    f=await pg.evaluate("({entry:document.body.classList.contains('account-entry'),text:document.querySelector('#accountEntry').innerText})"); check('«تبديل الحساب» stays on the accounts screen (the card says «مفتوح للأطفال»); one tap opens the children space','مفتوح للأطفال' in f['text'] and f['entry'],f['text'][:160])
    await pg.get_by_text(ACC['base'][0]).first.click(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000); await pg.wait_for_timeout(1000)
    check('tapping the open account goes straight to «من أنت؟»',await pg.evaluate("!!document.querySelector('#whoAmI')&&isChildView()"))
    if logs: print('LOGS',logs[:6])
    await a.close()

# Owner decisions (10 Nov 2026): the mastery gate and the daily portion that follows the judged recitals.
async def f_gate(p):
    a,pg,logs=await open_ctx(p,'GT','base'); await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8,'name':'زيد'}); await relogin(pg,'base'); await to_child(pg)
    async def rec():
        await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); ok=await goto_record(pg); await record_and_save(pg); return ok
    async def home():
        await child_home(pg); return await pg.evaluate("({text:document.querySelector('.child-welcome')?.innerText||'',gate:!!document.querySelector('.child-passage.gate'),recite:document.querySelector('.child-task [data-recite-surah]')?.dataset.reciteSurah||null,task:currentTask()?.id,waiting:[...(currentTask()?.waiting||[])]})")
    await rec(); h=await home()
    check('An-Nas recorded to its end: Al-Falaq opens, and An-Nas «تنتظر أن تسمّعها كاملة» with a button',h['task']=='auto:113' and h['waiting']==[114] and not h['gate'] and h['recite']=='114' and 'تنتظر أن تسمّعها كاملة' in h['text'],h)
    await rec(); nxt=await pg.evaluate("document.querySelector('#main').innerText")
    h=await home()
    check('Al-Falaq recorded too: two surahs wait, nothing new opens; the home asks for the recital of An-Nas',h['gate'] and h['recite']=='114' and h['waiting']==[114,113] and 'قبل سورة جديدة' in h['text'] and 'أبدأ سورة' not in nxt,{**h,'after':nxt[-200:]})
    await pg.evaluate("document.querySelector('#childMore').open=true"); ch=await pg.evaluate("({go:document.querySelector('#pickGo').disabled,note:document.querySelector('.child-chooser').textContent,opt:[...document.querySelectorAll('#pickSurah option')].slice(0,3).map(o=>o.textContent)})")
    check('the chooser shows «تنتظر تسميعها كاملة» for both and does not open a new surah',ch['go'] and all('تنتظر تسميعها' in o for o in ch['opt'][:2]) and 'تُفتح سورة جديدة بعد' in ch['note'],ch['opt'])
    forced=await pg.evaluate("(async()=>{await updateSettings(s=>({...s,students:s.students.map(p=>p.id===s.activeStudentId?{...p,chosenTask:{surah:100,fromAyah:1,at:new Date().toISOString()}}:p)}));return currentTask().id})()")
    check('even a pick saved another way does not get round the gate',forced=='auto:114',forced)
    await pg.evaluate("updateSettings(s=>({...s,students:s.students.map(p=>p.id===s.activeStudentId?{...p,chosenTask:null}:p)}))")
    await child_home(pg); await pg.locator('.child-task [data-recite-surah]').click(); await pg.wait_for_timeout(1500)
    c=await pg.evaluate("(()=>{const c=childContext();return {purpose:c.assignment.purpose,surah:c.assignment.surah}})()"); ok=await goto_record(pg); await record_and_save(pg)
    h=await home()
    check('he recites An-Nas whole: while the adults have not judged, the gate asks for Al-Falaq next',c['purpose']=='surah-recital' and c['surah']=='الناس' and ok and h['gate'] and h['recite']=='113',{**c,**h})
    # the adults judge the recital from their first screen
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1200)
    w=await pg.evaluate("[...document.querySelectorAll('.waiting-item')].map(x=>x.innerText.split('\\n')[0])"); check('adults: three recordings wait, the whole recital marked «السورة كاملة»',len(w)==3 and any('السورة كاملة' in x for x in w),w)
    g=await pg.evaluate("location.hash='#follow';new Promise(r=>setTimeout(()=>r(document.querySelector('#main').innerText),1200))"); check('adults: «سور تنتظر التسميع كاملة: الناس، الفلق» and why nothing new opens','سور تنتظر التسميع كاملة' in g and 'الناس، الفلق' in g and 'لن تُفتح له سورة جديدة' in g,g[g.find('سور تنتظر'):][:200])
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000)
    item=pg.locator('.waiting-item',has_text='السورة كاملة'); await heard(pg,await item.locator('[data-family-judge]').first.get_attribute('data-family-judge')); await item.locator('[data-judgement="little-help"]').click(); await pg.wait_for_timeout(1800)
    t=await pg.evaluate("({id:currentTask().id,gate:currentTask().gate||null})"); check('«بمساعدة قليلة» on the recital does not pass the surah: recite it again',t['gate'] and t['gate']['surah']==114,t)
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200)
    rid=await pg.evaluate("state.events.find(e=>e.type==='submission'&&e.payload.purpose==='surah-recital').id"); await pg.evaluate("id=>addFamilyJudgement(id,'by-heart')",rid); await pg.wait_for_timeout(1500)
    t=await pg.evaluate("({id:currentTask().id,gate:currentTask().gate||null,waiting:[...currentTask().waiting]})"); check('«سمّعها من حفظه»: An-Nas is finished, Al-Ikhlas opens, Al-Falaq still waits',t['id']=='auto:112' and not t['gate'] and t['waiting']==[113],t)
    await to_child(pg); h=await home(); opt=await pg.evaluate("[...document.querySelectorAll('#pickSurah option')].slice(0,2).map(o=>o.textContent)")
    check('the child: An-Nas «أتممتها ✓», his lesson is Al-Ikhlas',('أتممتها ✓' in opt[0]) and h['task']=='auto:112' and not h['gate'],opt)
    # the daily portion
    q=await pg.evaluate("(()=>{location.hash='#lesson';return new Promise(r=>setTimeout(()=>r({quota:childContext().assignment.study?.quota,picker:document.querySelector('.quota-picker')?.textContent||''}),1200))})()")
    check('portion at age 8 with too few judgements: 8 lines, and he may pick more',q['quota']=='8' and 'أقل حفظ لي' in q['picker'],q)
    await to_adult(pg,'base'); ids=await pg.evaluate("state.events.filter(e=>e.type==='submission'&&!e.payload.purpose).map(e=>e.id)")
    for i in ids: await pg.evaluate("id=>addFamilyJudgement(id,'again')",i); await pg.wait_for_timeout(700)
    ev=await pg.evaluate("quotaEvidence()"); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200); txt=await pg.evaluate("document.querySelector('.quota-adult').innerText")
    check('two «نعيدها» with one good recital: three judgements are too few, the portion stays at the age',ev=={'again':2,'effort':0,'easy':1} and 'يبدأ بمقدار العمر' in txt,{'ev':ev,'text':txt[:160]})
    await to_child(pg); await rec(); await to_adult(pg,'base'); last=await pg.evaluate("state.events.filter(e=>e.type==='submission').at(-1).id"); await pg.evaluate("id=>addFamilyJudgement(id,'again')",last); await pg.wait_for_timeout(900)
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200); txt=await pg.evaluate("document.querySelector('.quota-adult').innerText")
    check('a fourth judgement, three of four «نعيدها»: the portion steps down two (8 → 6 lines since build 7) and the adults are told why','٦ سطور' in txt and 'نقص عن مقدار العمر' in txt,txt[:200])
    await to_child(pg); q=await pg.evaluate("(()=>{location.hash='#lesson';return new Promise(r=>setTimeout(()=>r({picker:document.querySelector('.quota-picker')?.textContent||'',opts:[...document.querySelectorAll('[data-quota]')].map(b=>b.dataset.quota),eff:RQJourney.effectiveQuota(student().dailyQuota,student().age,false,quotaOpts())}),1200))})()")
    check('the child is told gently, and cannot pick more while stepped down',q['eff']=='6' and q['opts']==['6'] and 'حتى يثبت حفظي' in q['picker'],q)
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200); await pg.select_option('#quotaMode','6'); await pg.wait_for_timeout(1500)
    s=await pg.evaluate("({fixed:student().quotaFixed,q:student().dailyQuota,text:document.querySelector('.quota-adult').innerText})"); check('the adults pin it at 6 lines: «ثبّتَّه أنت»',s['fixed']==True and s['q']=='6' and 'ثبّتَّه أنت' in s['text'],s['text'][:120])
    await to_child(pg); q=await pg.evaluate("(()=>{location.hash='#lesson';return new Promise(r=>setTimeout(()=>r({note:document.querySelector('.quota-fixed')?.innerText||'',opts:document.querySelectorAll('[data-quota]').length,eff:RQJourney.effectiveQuota(student().dailyQuota,student().age,false,quotaOpts())}),1200))})()")
    check('the child sees «اختاره لك الكبار» and no picker',q['eff']=='6' and q['opts']==0 and 'اختاره لك الكبار' in q['note'],q)
    blocked=await pg.evaluate("updateSettings(s=>({...s,students:s.students.map(p=>p.id===s.activeStudentId?{...p,quotaFixed:false}:p)})).then(()=>'changed',e=>e.message)"); check('a child cannot remove the pin','مساحة الكبار' in blocked,blocked)
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200); await pg.select_option('#quotaMode','auto'); await pg.wait_for_timeout(1500)
    s=await pg.evaluate("({fixed:student().quotaFixed,eff:RQJourney.effectiveQuota(student().dailyQuota,student().age,false,quotaOpts())})"); check('back to «يتكيّف»: the pin is gone and the adaptive portion returns',s['fixed'] is None and s['eff']=='6',s)
    if logs: print('LOGS',logs[:6])
    await a.close()

# Owner decision (10 Nov 2026): the workshop proposes a first timing by itself; the adults correct and confirm it, ayah after ayah.
async def f_awsi_auto(p):
    a,pg,logs=await open_ctx(p,'AA','base'); await login(pg,'base'); await to_adult(pg,'base'); await awsi_inject(pg); await pg.evaluate("location.hash='#audio'"); await pg.wait_for_timeout(1500)
    await pg.evaluate("openAwsiTiming(112,2)"); await pg.wait_for_timeout(2500)
    d=await pg.evaluate("""(async()=>{const m=await awsiManifest();return {note:document.querySelector('#awsiAutoNote').textContent,rows:[...document.querySelectorAll('#awsiRows li')].map(l=>l.innerText.split(' · ').slice(0,2).join('|')),clip:m.surahs[112].verses[1],saved:!!(await reciterTimingRead(112,2)),watch:document.querySelector('[data-awsi-watch]').disabled}})()""")
    starts=[round(float(r.split('|')[1].split('–')[0])*1000) for r in d['rows']]; c=d['clip']; exp=[c[1]+i*(c[2]-c[1])/len(starts) for i in range(len(starts))]
    check('an ayah with no timing opens with a proposal: every word has its bounds, nothing saved yet, «لم يُحفظ بعد»',len(starts)==2 and not d['saved'] and 'لم يُحفظ بعد' in d['note'] and not d['watch'],d['rows'])
    check('on the test audio the proposed starts fall at the sound (within 80 ms)',all(abs(a-b)<=80 for a,b in zip(starts,exp)),{'starts':starts,'expected':[round(x) for x in exp]})
    lit=await pg.evaluate("""async()=>{const d=document.querySelector('#manualTimingDialog'),seen=[];d.querySelector('[data-awsi-watch]').click();const t0=performance.now();while(performance.now()-t0<4500){const b=d.querySelector('.awsi-lit');if(b&&seen.at(-1)!==b.dataset.awsiTap)seen.push(b.dataset.awsiTap);await new Promise(r=>setTimeout(r,20));}return seen.length}""")
    check('«شاهد الأضواء» plays the proposal over the words',lit==2,lit)
    await pg.locator('#awsiSave').click(); await pg.wait_for_timeout(500); t=await pg.evaluate("document.querySelector('#toast').textContent"); check('the proposal is not saved without the listening confirmation','راجع حدود' in t,t)
    await pg.locator('[data-awsi-nudge="1:50"]').click(); await pg.wait_for_timeout(400); await pg.locator('#awsiChecked').check(); await pg.locator('#awsiSave').click(); await pg.wait_for_timeout(1500)
    s=await pg.evaluate("""(async()=>{const v=await reciterTimingRead(112,2);return {origin:v?.origin,s1:v?.segments[1][1],next:document.querySelector('#awsiNext')?.textContent||''}})()""")
    check('corrected (+50 ms) and confirmed: saved as the adults timing; «الآية ٣ ←» is offered',s['origin']=='adult-manual' and abs(s['s1']-(starts[1]+50))<=10 and '٣' in s['next'],s)
    await pg.locator('#awsiNext').click(); await pg.wait_for_timeout(2800)
    n=await pg.evaluate("({title:document.querySelector('#manualTimingDialog h2')?.textContent||'',rows:document.querySelectorAll('#awsiRows li').length,note:document.querySelector('#awsiAutoNote')?.textContent||''})")
    check('the next ayah opens with its own proposal',('آية ٣' in n['title']) and n['rows']==4 and 'اقتراح آلي' in n['note'],n)
    await pg.evaluate("document.querySelector('#manualTimingDialog').close()"); await pg.evaluate("openAwsiTiming(112,2)"); await pg.wait_for_timeout(2200)
    k=await pg.evaluate("({note:document.querySelector('#awsiAutoNote').textContent,first:document.querySelector('#awsiRows li').innerText})"); check('a saved ayah opens with its saved timing, not a new proposal','اقتراح آلي (' not in k['note'],k['note'][:80])
    if logs: print('LOGS',logs[:6])
    await a.close()

# Review 1.0, the rest (10 Nov 2026): the exchange behind «متقدم», the backup reminder and the room used, the twelve instruction phrases, «أين تختلف؟».
async def f_rest(p):
    a,pg,logs=await open_ctx(p,'RS','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8,'name':'زيد'}); await relogin(pg,'base'); await to_adult(pg,'base')
    await pg.evaluate("location.hash='#transfer'"); await pg.wait_for_timeout(1300)
    s=await pg.evaluate("({title:document.querySelector('#main h1')?.textContent||'',kindVisible:document.querySelector('#exportKind').closest('label').hidden===false,kind:document.querySelector('#exportKind').value,trust:!!document.querySelector('#trustPanel,[id^=trust]'),qr:/QR|رمز/.test(document.querySelector('#main').innerText),steps:document.querySelectorAll('#main .step').length,btn:document.querySelector('#export').textContent,toggle:document.querySelector('#advancedToggle').textContent,use:document.querySelector('#storageUse')?.textContent||'',nav:document.querySelector('#nav').innerText})")
    check('a family account: the page is «النسخ الاحتياطي» — a backup and a restore, no package kinds, no teacher steps, no signing',s['title'].startswith('النسخ الاحتياطي') and not s['kindVisible'] and s['kind']=='backup' and s['steps']==0 and 'النسخة الاحتياطية' in s['btn'] and 'الإعدادات' in s['nav'],s)
    check('the page says how much room the app takes on this device','يأخذ التطبيق' in s['use'],s['use'])
    await pg.locator('#advancedToggle').click(); await pg.wait_for_timeout(900)
    s2=await pg.evaluate("({kindVisible:document.querySelector('#exportKind').closest('label').hidden===false,steps:document.querySelectorAll('#main .step').length,opts:document.querySelectorAll('#exportKind option').length,toggle:document.querySelector('#advancedToggle').textContent})")
    check('«متقدم» brings the exchange back whole (five kinds, the teacher steps), and can hide it again',s2['kindVisible'] and s2['steps']==4 and s2['opts']==5 and 'إخفاء' in s2['toggle'],s2)
    await pg.locator('#advancedToggle').click(); await pg.wait_for_timeout(700)
    # the reminders on the adults' home
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000)
    await pg.evaluate(OPEN_NOTICES); h=await pg.evaluate("({backup:!!document.querySelector('#backupReminder'),voice:document.querySelector('#voiceReminder')?.innerText||''})")
    check('adults home before any recording: no backup reminder yet; the reminder to record the twelve phrases is there',not h['backup'] and '١٢ جملة' in h['voice'],h)
    await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); await goto_record(pg); await record_and_save(pg)
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); await goto_record(pg); await record_and_save(pg)
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000)
    b=await pg.evaluate("document.querySelector('#backupReminder')?.innerText||''"); check('after the child records: «لم تُحفظ نسخة احتياطية بعد» with «انسخ الآن»','لم تُحفظ نسخة احتياطية بعد' in b and 'انسخ الآن' in b,b)
    await pg.locator('#backupReminder a').click(); await pg.wait_for_timeout(1200); await pg.locator('#exportPassword').fill('عبارة-نسخة-الأسرة-1'); await pg.locator('#export').click(); await pg.wait_for_selector('#downloadReady a[download]',timeout=120000)
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000)
    check('after a backup is prepared the reminder goes',not await pg.evaluate("!!document.querySelector('#backupReminder')"))
    # the twelve phrases, one after another
    await pg.evaluate(OPEN_NOTICES); await pg.locator('#voiceReminder a').click(); await pg.wait_for_timeout(1200)
    w=await pg.evaluate("({text:document.querySelector('.voice-wizard-text')?.textContent||'',count:document.querySelector('#voiceWizard .muted').textContent,small:[...document.querySelectorAll('#main button')].filter(b=>b.offsetParent&&b.getBoundingClientRect().height<44).length})")
    check('«أصوات البيت» opens on the first phrase to record; every button is at least 44px high','السلام عليكم' in w['text'] and '٠ من ١٢' in w['count'] and w['small']==0,w)
    for i in range(2):
        await pg.locator('#voiceWizard [data-voice-record]').click(); await pg.wait_for_timeout(2500); await pg.locator('#voiceWizard [data-voice-record]').click(); await pg.wait_for_timeout(2500)
    w=await pg.evaluate("({text:document.querySelector('.voice-wizard-text')?.textContent||'',count:document.querySelector('#voiceWizard .muted').textContent,has:[hasVoice('home'),hasVoice('step-listen'),hasVoice('turn-repeat')]})")
    check('record, stop, and the next phrase appears: two recorded, the third is asked',w['has']==[True,True,False] and '٢ من ١٢' in w['count'] and 'دورك' in w['text'],w)
    await to_child(pg); await child_home(pg,more=False); v=await pg.evaluate("!!document.querySelector('.child-welcome [data-voice=\"home\"]')"); check('the child home now has the 🔊 button with the recorded greeting',v)
    # «أين تختلف؟»: An-Nas and Al-Falaq are recorded
    await pg.evaluate("location.hash='#activities'"); await pg.wait_for_timeout(1300); await pg.evaluate("document.querySelector('.activity-picker').open=true"); await pg.locator('[data-activity-mode=similar]').click(); await pg.wait_for_timeout(900)
    g=await pg.evaluate("({q:document.querySelector('#sayGame h2')?.textContent||'',start:document.querySelector('#sayGame .similar-text')?.textContent||'',choices:document.querySelectorAll('[data-similar],.activity-choice').length,reveal:!!document.querySelector('#sayReveal'),pos:document.querySelector('#sayGame .muted').textContent,answer:!!document.querySelector('.say-answer')})")
    ends=await pg.evaluate("(()=>{const r=RQActivity.similarRound(mushaf,[113,114],0);return {ends:[r.a.words[3],r.b.words[3]].sort(),start:r.a.words.slice(0,3).join(' ')}})()")  # the words as the mushaf data spells them
    check('«أين تختلف؟» (build 8, say then reveal): the shared start «قل أعوذ برب …» of one of his two surahs, no endings to pick from, the answer hidden until he says it',g['choices']==0 and g['reveal'] and not g['answer'] and ends['start'] in g['start'] and '١ من ١' in g['pos'],g)
    await pg.locator('#sayReveal').click(); await pg.wait_for_timeout(600)
    r=await pg.evaluate("({cards:[...document.querySelectorAll('.say-answer .similar-ayah h3')].map(x=>x.textContent),diff:[...document.querySelectorAll('.say-answer .similar-diff')].map(x=>x.textContent),btns:[...document.querySelectorAll('[data-say]')].map(b=>b.dataset.say)})")
    check('revealing shows the two ayat side by side, the shared words muted and the difference marked; he says whether he had it; no score',len(r['cards'])==2 and sorted(r['diff'])==ends['ends'] and r['btns']==['right','wrong'] and await pg.evaluate("!/نقاط|نقطة|درجة/.test(document.querySelector('#sayGame').innerText)"),r)
    await pg.locator('[data-say=wrong]').click(); await pg.wait_for_timeout(500); back=await pg.evaluate("({pos:document.querySelector('#sayGame .muted')?.textContent||'',reveal:!!document.querySelector('#sayReveal')})")
    await pg.locator('#sayReveal').click(); await pg.wait_for_timeout(400); await pg.locator('[data-say=right]').click(); await pg.wait_for_timeout(500)
    check('what he missed comes back once at the end of the round, then the round closes','٢ من ٢' in back['pos'] and back['reveal'] and 'عدتَ إلى' in await pg.evaluate("document.querySelector('#sayGame').innerText"),back)
    if logs: print('LOGS',logs[:6])
    await a.close()

# Second review of build 5 (10 Nov 2026), fixed in build 6: the day keeps its portion and says it is done, the clock guard, counted repetition,
# a recording cut off by a reload comes back, the device error log.
async def f_b6_day(p):
    a,pg,logs=await open_ctx(p,'B6D','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8,'name':'زيد'})
    await pg.evaluate(SEED_ASSIGN,{'surah':'الملك','fromAyah':1,'toAyah':30,'range':'الآيات ١–٣٠'}); await relogin(pg,'base'); await to_child(pg)
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); await pg.locator('button.child-next:visible').first.click(); await pg.wait_for_timeout(1200)
    r=await pg.evaluate("({box:!!document.querySelector('.repeat-box'),btn:!!document.querySelector('#repeatOnce'),finger:!!document.querySelector('#fingerFollow')})")
    check('build 8: the five-readings counter is gone from the practice step (a tap proved nothing)',not r['box'] and not r['btn'],r)
    portion=await pg.evaluate("childContext().assignment.range"); ok=await goto_record(pg); await record_and_save(pg)
    await child_home(pg,more=False)
    h=await pg.evaluate("({badge:document.querySelector('.child-task .badge').textContent,done:document.querySelector('.child-done')?.innerText||'',btn:document.querySelector('.child-task a[href=\"#lesson\"]').textContent,range:childContext().assignment.range})")
    check('after recording, the home says today is done, with the same portion (م1)',ok and 'أتممتَ درس اليوم' in h['badge'] and 'سجّلت درس اليوم' in h['done'] and 'أعيد درس اليوم' in h['btn'] and h['range']==portion,{**h,'portion':portion})
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1200); await pg.select_option('#quotaMode','3'); await pg.wait_for_timeout(1400)
    await to_child(pg); await child_home(pg,more=False); r=await pg.evaluate("({range:childContext().assignment.range,done:!!childContext().assignment.doneToday})")
    check('the adults change the amount the same day: today\'s recorded portion is not cut again (م4)',r['range']==portion and r['done'],r)
    await pg.clock.set_system_time(datetime.datetime(2026,10,21,9,0,0)); await child_home(pg,more=False)
    d2=await pg.evaluate("({range:childContext().assignment.range,done:!!childContext().assignment.doneToday,from:childContext().assignment.fromAyah})")
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); hint=await pg.evaluate("(async()=>{document.querySelector('button.child-next')?.click();await new Promise(r=>setTimeout(r,1200));return document.querySelector('.link-hint')?.innerText||''})()")
    ok=await goto_record(pg); await record_and_save(pg); await child_home(pg,more=False); d3=await pg.evaluate("({range:childContext().assignment.range,done:!!childContext().assignment.doneToday})")
    check('the next day plans the next portion; the linking hint names yesterday\'s last ayah (م12)',not d2['done'] and d2['range']!=portion and d2['from']>1 and 'الربط' in hint,{**d2,'hint':hint})
    check('recorded on day two: the home keeps day two\'s portion (it fell back to the start of the surah before build 6)',d3['range']==d2['range'] and d3['done'],d3)
    # the clock set back 40 days, with an attempt recorded and not yet approved
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); await pg.evaluate("(()=>{const j=childSession();j.step=3;j.done=false;refreshChildLesson();})()"); await pg.wait_for_timeout(600); await pg.locator('#record').first.click(); await pg.wait_for_timeout(3000)
    if await pg.locator('#stopRecording, #stopLocalRecording:not([hidden])').count(): await pg.locator('#stopRecording, #stopLocalRecording:not([hidden])').first.click()
    await pg.wait_for_timeout(2500); n0=await pg.evaluate("state.events.filter(e=>e.type==='submission').length")
    await pg.clock.set_system_time(datetime.datetime(2026,9,11,9,0,0)); await pg.locator('#approveDraft').first.click(); await pg.wait_for_timeout(1500)
    t=await pg.evaluate("({toast:document.querySelector('#toast').textContent,n:state.events.filter(e=>e.type==='submission').length,draft:recordingDrafts.has(state.activeStudentId)})")
    check('approving with the clock 40 days behind saves nothing and keeps the draft (م2)',t['n']==n0 and t['draft'] and 'متأخر' in t['toast'],t)
    await child_home(pg,more=False); await pg.evaluate("render()"); await pg.wait_for_timeout(400)
    b=await pg.evaluate("({hidden:document.querySelector('#clockBanner').hidden,text:document.querySelector('#clockBanner').innerText})")
    check('the child sees «تاريخ الجهاز غير مضبوط»',not b['hidden'] and 'غير مضبوط' in b['text'],b)
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000)
    b=await pg.evaluate("document.querySelector('#clockBanner').innerText"); await pg.locator('#clockAccept').click(); await pg.wait_for_timeout(900)
    check('the adults see how far behind it is and may confirm the date; the banner goes',('٤٠' in b or '٤١' in b) and await pg.evaluate("document.querySelector('#clockBanner').hidden"),b)
    await pg.clock.set_system_time(datetime.datetime(2026,10,21,10,0,0))
    # a recording cut off by a reload
    await to_child(pg); await pg.evaluate("(async()=>{const d=recordingDrafts.get(state.activeStudentId);if(d){await new Promise((ok,no)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').delete('draft:'+state.activeStudentId);tx.oncomplete=ok;tx.onerror=no;});recordingDrafts.clear();}render();})()")
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); await pg.evaluate("(()=>{const j=childSession();j.step=3;j.done=false;refreshChildLesson();})()"); await pg.wait_for_timeout(600); await pg.locator('#record').first.click(); await pg.wait_for_timeout(18500)
    part=await pg.evaluate("(async()=>!!(await new Promise(ok=>{const r=db.transaction('data').objectStore('data').get('partial:'+state.activeStudentId);r.onsuccess=()=>ok(r.result);r.onerror=()=>ok(null);})))()")
    await relogin(pg,'base'); await pg.wait_for_timeout(800)
    rec=await pg.evaluate("({draft:recordingDrafts.has(state.activeStudentId),audio:(recordingDrafts.get(state.activeStudentId)?.audio||'').length,toast:document.querySelector('#toast').textContent})")
    check('a recording cut off by a reload after 18 seconds comes back as the child\'s unapproved attempt (م3)',part and rec['draft'] and rec['audio']>1000 and 'انقطع' in rec['toast'],{'partial':part,**rec})
    left=await pg.evaluate("(async()=>!!(await new Promise(ok=>{const r=db.transaction('data').objectStore('data').get('partial:'+state.activeStudentId);r.onsuccess=()=>ok(r.result);r.onerror=()=>ok(null);})))()")
    check('the partial row is removed once it became the draft',not left)
    # the error log
    await to_adult(pg,'base'); await pg.evaluate("(()=>{const b=document.createElement('button');b.id='boom';b.textContent='x';b.onclick=()=>{throw new Error('اختبار سجل الأخطاء')};document.body.appendChild(b);})()"); await pg.locator('#boom').click(); await pg.wait_for_timeout(600); await pg.evaluate("location.hash='#about'"); await pg.wait_for_timeout(1200)
    e=await pg.evaluate("({text:document.querySelector('.error-log').textContent,toast:document.querySelector('#toast').textContent})")
    check('an uncaught error is told and kept in «سجل الأخطاء» on the about page (م7)','اختبار سجل الأخطاء' in e['text'] and 'اختبار سجل الأخطاء' in e['toast'] and '10029' in e['text'],e)
    if logs: print('LOGS',[l for l in logs if 'اختبار سجل' not in l][:6])
    await a.close()

# Build 6: the family's second answer on the recitation and the certificate; verifying a backup and scanning the recordings; the growing age;
# the narrow phone; an old WebView.
async def f_b6_judge(p):
    a,pg,logs=await open_ctx(p,'B6J','base'); await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8,'name':'زيد'}); await relogin(pg,'base'); await to_child(pg)
    ctx,ok=await prior_recite(pg,114); sid=await pg.evaluate("state.events.filter(e=>e.type==='submission').at(-1).id")
    await family_judge(pg,'base',sid,'by-heart')
    q=await pg.evaluate("(()=>{const b=[...document.querySelectorAll('.family-recitation [data-recitation]')];return {n:b.length,on:b.filter(x=>x.getAttribute('aria-pressed')==='true').map(x=>x.dataset.recitation),text:document.querySelector('.family-recitation')?.innerText||'',crit:reviewFor(state.events.filter(e=>e.type==='submission').at(-1).id).criteria}})()")
    check('«سمّعها من حفظه» asks «وكيف كانت تلاوته؟» with three answers; nothing is said about tajweed yet (ح1)',q['n']==3 and q['on']==['unchecked'] and 'وكيف كانت تلاوته' in q['text'] and q['crit']=={'accuracy':0,'fluency':0,'recall':3},q)
    c=await pg.evaluate("(()=>{const all=completedSurahs();return {st:all.map(c=>[c.surah.id,c.status]),page:document.querySelector('.surah-certs')?.innerText||''}})()")
    check('An-Nas, recorded by the child alone, is held provisionally: «حفظ مؤقت، ينتظر السرد المباشر» (build 11)',c['st']==[[114,'provisional']] and 'حفظ مؤقت، ينتظر السرد المباشر' in c['page'] and 'شهادات السور المكتملة' not in c['page'],c)
    await heard(pg,sid); await pg.locator(f'[data-family-judge="{sid}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1600)
    c=await pg.evaluate("({st:completedSurahs().map(c=>[c.surah.id,c.status]),badge:[...document.querySelectorAll('.review .badge')].map(b=>b.textContent).find(t=>t.includes('الأسرة'))||''})")
    check('«صحيحة بلا أخطاء»: the recitation is approved and the badge says both; the certificate still waits for the direct recital (build 11)',c['st']==[[114,'provisional']] and 'صحيحة بلا أخطاء' in c['badge'] and await pg.evaluate("completedSurahs()[0].recitation.recitalId===completedSurahs()[0].recitalId&&document.querySelector('.surah-certs').innerText.includes('تلاوتها معتمدة')"),c)
    # verify a backup, scan the recordings
    path=OUT+'b6-backup.rqbackup'; await ui_export(pg,path); await pg.evaluate("location.hash='#transfer'"); await pg.wait_for_timeout(1000)
    async with pg.expect_file_chooser() as fc: await pg.locator('#verifyBackup').click()
    await (await fc.value).set_files(path); await pg.wait_for_selector('#restorePassword',timeout=20000); await pg.locator('#restorePassword').fill(PASS); await pg.locator('#readBackup').click()
    await pg.wait_for_function("document.querySelector('#closeVerify')||document.querySelector('#backupRestoreError')?.textContent",timeout=120000)
    v=await pg.evaluate("({text:document.querySelector('#importDialog').innerText})"); staged=await pg.evaluate(STAGED); await pg.locator('#closeVerify').click()
    check('«تحقق من نسخة» reads the whole backup and changes nothing (م14)','النسخة سليمة' in v['text'] and 'زيد' in v['text'] and staged==0,{'text':v['text'][:200],'staged':staged})
    async with pg.expect_file_chooser() as fc: await pg.locator('#verifyBackup').click()
    await (await fc.value).set_files(path); await pg.wait_for_selector('#restorePassword',timeout=20000); await pg.locator('#restorePassword').fill('عبارة-خاطئة-تمامًا-1'); await pg.locator('#readBackup').click()
    await pg.wait_for_function("document.querySelector('#backupRestoreError')?.textContent",timeout=60000); bad=await pg.evaluate("document.querySelector('#backupRestoreError').textContent"); await pg.evaluate("document.querySelector('#importDialog').close()")
    check('a wrong passphrase is told plainly',len(bad)>5,bad)
    await pg.locator('#scanRecordings').click(); await pg.wait_for_timeout(2500); t=await pg.evaluate("document.querySelector('#toast').textContent")
    check('«افحص تسجيلات هذا الجهاز»: all sound (ت9)','سليمة' in t,t)
    # the age
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#students'"); await pg.wait_for_timeout(1100); await pg.locator('[data-rename-student]').first.click(); await pg.wait_for_timeout(300)
    await pg.locator('input[aria-label="شهر الميلاد (اختياري)"]').fill('2016-05'); await pg.get_by_role('button',name='حفظ',exact=True).click(force=True); await pg.wait_for_timeout(1300)
    g=await pg.evaluate("({born:student().born,age:RQ.ageOf(student()),text:[...document.querySelectorAll('.task small')].map(x=>x.textContent).join(' | ')})")
    check('the birth month is saved and the age follows it (م5)',g['born']=='2016-05' and g['age']==10 and '١٠' in g['text'],g)
    await pg.locator('[data-rename-student]').first.click(); await pg.wait_for_timeout(300); await pg.locator('input[aria-label="اسم الطالب"]').fill('<b>زيد'); await pg.get_by_role('button',name='حفظ',exact=True).click(force=True); await pg.wait_for_timeout(700)
    check('a name with «<» is refused (ت2)','حروفًا' in await pg.evaluate("document.querySelector('#toast').textContent") and await pg.evaluate("student().name")=='زيد')
    # the narrow phone
    await pg.set_viewport_size({'width':320,'height':700}); await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); await pg.locator('button.child-next:visible').first.click(); await pg.wait_for_timeout(2500)
    w=await pg.evaluate("(()=>{const ls=[...document.querySelectorAll('.fixed-line')].filter(l=>l.offsetParent);return ls.map(l=>{const cs=getComputedStyle(l),lh=parseFloat(cs.lineHeight)||parseFloat(cs.fontSize)*1.9;return [parseFloat(cs.fontSize),Math.round(l.getBoundingClientRect().height/lh)]})})()")
    check('build 24 (owner, option b): at 320 px every mushaf line is one row, as on the page, at the size that fits (م8)',len(w)>0 and all(r==1 for _,r in w) and all(f>=11 for f,_ in w),w[:6])
    await pg.locator('[data-mushaf-size]').first.click(); await pg.wait_for_timeout(1500)
    w2=await pg.evaluate("(()=>{const ls=[...document.querySelectorAll('.fixed-line')].filter(l=>l.offsetParent);return ls.map(l=>{const cs=getComputedStyle(l),lh=parseFloat(cs.lineHeight)||parseFloat(cs.fontSize)*1.9;return [parseFloat(cs.fontSize),Math.round(l.getBoundingClientRect().height/lh)]})})()")
    check('«كبّر الخط»: the lines wrap at a readable size (24 px or more) and the choice is kept for the child',len(w2)>0 and all(f>=24 for f,_ in w2) and any(r>1 for _,r in w2) and await pg.evaluate("mushafLarge()"),w2[:6])
    await pg.locator('[data-mushaf-size]').first.click(); await pg.wait_for_timeout(800)
    await pg.set_viewport_size({'width':390,'height':844})
    if logs: print('LOGS',logs[:6])
    await a.close()
    # an old WebView (no Object.hasOwn): a sentence, not an empty page
    b=await p.chromium.launch(); c=await b.new_context(viewport={'width':390,'height':844}); await c.add_init_script("delete Object.hasOwn"); g=await c.new_page()
    await g.goto('http://127.0.0.1:8820/index.html'); await g.wait_for_timeout(2500); txt=await g.evaluate("document.body.innerText")
    check('a WebView without Object.hasOwn says what to update (م6)','يحتاج هذا الجهاز تحديثًا' in txt and 'رفيق القرآن' in txt,txt[:160]); await b.close()

# Build 7 (owner, 10 Nov 2026): the child's sign-in picture; «ماذا بعدها؟»; 5 and 7 lines; long recordings sealed off the page; the Awsi proposal
# score; packs of every downloaded recitation; closing the open sign-in with a new password.
async def f_b7(p):
    a,pg,logs=await open_ctx(p,'B7','base'); await login(pg,'base',remember=True); await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(900)
    names=pg.locator('[name=childName]'); ages=pg.locator('[name=childAge]')
    for i,(n,g) in enumerate([('سلمى','10'),('زيد','8'),('ماجد','6')]): await names.nth(i).fill(n); await ages.nth(i).fill(g)
    await pg.locator('#setupForm button.btn:not(.outline)').click(); await pg.wait_for_timeout(1500)
    await pg.reload(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000); await pg.wait_for_timeout(1200)
    await pg.locator('[data-who]').nth(1).click(); await pg.wait_for_timeout(600)
    g=await pg.evaluate("({title:document.querySelector('#whoPicture h1')?.textContent||'',n:document.querySelectorAll('[data-picture]').length,child:isChildView(),name:student().name})")
    check('«من أنت؟» → زيد: the first time she is asked to choose a picture among twelve; nothing opens yet',g['n']==12 and 'اختر صورة لك يا زيد' in g['title'],g)
    await pg.locator('[data-picture="moon"]').click(); await pg.wait_for_timeout(400); await pg.locator('#pictureOther').click(); await pg.wait_for_timeout(300)
    await pg.locator('[data-picture="star"]').click(); await pg.wait_for_timeout(400); c=await pg.evaluate("document.querySelector('#whoPicture').innerText"); await pg.locator('#pictureYes').click(); await pg.wait_for_timeout(1800)
    s=await pg.evaluate("({name:student().name,pic:student().picture,who:!!document.querySelector('#whoPicture,#whoAmI')})")
    check('she may choose again before confirming; confirmed, the picture is hers and her home opens',('⭐' in c) and s['name']=='زيد' and s['pic']=='star' and not s['who'],{**s,'confirm':c[:60]})
    await pg.reload(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000); await pg.wait_for_timeout(1200)
    await pg.locator('[data-who]').nth(1).click(); await pg.wait_for_timeout(500); o1=await pg.evaluate("[...document.querySelectorAll('[data-picture]')].map(b=>b.dataset.picture).join()")
    await pg.locator('[data-picture="moon"]').click(); await pg.wait_for_timeout(400); w=await pg.evaluate("({note:document.querySelector('#whoPicture .note')?.textContent||'',o2:[...document.querySelectorAll('[data-picture]')].map(b=>b.dataset.picture).join(),who:!!document.querySelector('#whoPicture')})")
    check('next time: «اختر صورتك»; a wrong picture says «ليست صورتك» and the order changes',w['who'] and 'ليست صورتك' in w['note'] and w['o2']!=o1,w)
    for k in ('apple','ball'): await pg.locator(f'[data-picture="{k}"]').click(); await pg.wait_for_timeout(400)
    b=await pg.evaluate("({names:document.querySelectorAll('[data-who]').length,note:document.querySelector('#whoAmI .note')?.textContent||''})")
    check('three wrong pictures: back to the names, «اطلب من الكبار أن يذكّروك بصورتك»',b['names']==3 and 'يذكّروك بصورتك' in b['note'],b)
    await who_enter(pg,1,'star'); s=await pg.evaluate("({name:student().name,who:!!document.querySelector('#whoPicture,#whoAmI')})")
    check('her own picture opens her home',s['name']=='زيد' and not s['who'],s)
    sel=await pg.evaluate("[...document.querySelectorAll('#activeStudent option')].map(o=>o.textContent)"); check('the header offers no other child to a child',sel==['زيد'],sel)
    blocked=await pg.evaluate("updateSettings(s=>({...s,students:s.students.map(p=>p.id===s.activeStudentId?{...p,picture:'moon'}:p)})).then(()=>'changed',e=>e.message)")
    check('a child cannot change a chosen picture','الكبار' in blocked,blocked)
    # the adults see the pictures and may let a child choose again
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#students'"); await pg.wait_for_timeout(1100)
    t=await pg.evaluate("[...document.querySelectorAll('.task small')].map(x=>x.textContent)")
    check('the students page: زيد «صورة دخوله ⭐», the others «يختار صورته عند أول دخول»',any('⭐' in x for x in t) and sum('عند أول دخول' in x for x in t)==2,t)
    await pg.locator('[data-reset-picture]').click(); await pg.wait_for_timeout(1300); r=await pg.evaluate("state.students.find(p=>p.name==='زيد').picture||null")
    check('«يختار صورة جديدة» clears it',r is None,r)
    # 5 and 7 lines for the six-year-old
    await pg.evaluate("switchStudent(state.students.find(p=>p.name==='ماجد').id)"); await pg.wait_for_timeout(900); await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    q=await pg.evaluate("[...document.querySelectorAll('[data-quota]')].map(b=>b.dataset.quota)"); check('the portion picker for a six-year-old offers 4, 5, 6, 7 lines and up (ت4)',q[:4]==['4','5','6','7'],q)
    # a long recording saved without freezing the page (م11)
    st=await pg.evaluate("""async()=>{const n=8e6,bytes=new Uint8Array(n);for(let i=0;i<n;i+=65536)crypto.getRandomValues(bytes.subarray(i,Math.min(n,i+65536)));const longs=[];const po=new PerformanceObserver(l=>l.getEntries().forEach(e=>longs.push(Math.round(e.duration))));po.observe({type:'longtask'});await stageDraft(new Blob([bytes],{type:'audio/webm'}),captureContext());await loadRecordingDrafts();await new Promise(r=>setTimeout(r,400));po.disconnect();return {longs,chars:recordingDrafts.get(state.activeStudentId)?.audio.length||0};}""")
    check('an 8 MB recording is saved and read back with no main-thread task over 150 ms (the worker seals and opens it)',st['chars']>10000000 and all(x<150 for x in st['longs']),st)
    await pg.evaluate("(async()=>{await new Promise((ok,no)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').delete('draft:'+state.activeStudentId);tx.oncomplete=ok;tx.onerror=no;});recordingDrafts.clear();render();})()")
    # «ماذا بعدها؟» on Al-Kafirun, known «من قبل»
    ctx,ok=await prior_recite(pg,109); sid=await pg.evaluate("state.events.filter(e=>e.type==='submission').at(-1).id"); await family_judge(pg,'base',sid,'by-heart')
    await to_child(pg); await pg.evaluate("location.hash='#activities'"); await pg.wait_for_timeout(1200); await pg.evaluate("document.querySelector('.activity-picker').open=true"); await pg.locator('[data-activity-mode=repeat]').click(); await pg.wait_for_timeout(900)
    r=await pg.evaluate("({h:document.querySelector('#sayGame')?.innerText||'',n:document.querySelectorAll('[data-repeat]').length,reveal:!!document.querySelector('#sayReveal')})")
    await pg.locator('#sayReveal').click(); await pg.wait_for_timeout(500); r2=await pg.evaluate("({a:document.querySelector('.say-answer')?.innerText||'',right:RQActivity.repeatRound(mushaf,[109],0).choices.find(c=>c.key==='right').words.join(' ')})")
    check('«ماذا بعدها؟» (ت6; build 8, say then reveal): a repeated ayah of Al-Kafirun, nothing to pick from; revealing shows the ayah that follows here',r['n']==0 and r['reveal'] and 'الكافرون' in r['h'] and r2['right'] and r2['right'] in r2['a'],{'q':r['h'][:160],**r2})
    # the Awsi proposal score (م13)
    await to_adult(pg,'base'); await awsi_inject(pg); await pg.evaluate("location.hash='#audio'"); await pg.wait_for_timeout(1500); await pg.evaluate("openAwsiTiming(112,2)"); await pg.wait_for_timeout(2500)
    await pg.locator('[data-awsi-nudge="1:50"]').click(); await pg.wait_for_timeout(300); await pg.locator('[data-awsi-nudge="1:50"]').click(); await pg.wait_for_timeout(300); await pg.locator('[data-awsi-nudge="1:50"]').click(); await pg.wait_for_timeout(300)
    await pg.locator('#awsiChecked').check(); await pg.locator('#awsiSave').click(); await pg.wait_for_timeout(1500)
    sc=await pg.evaluate("document.querySelector('#awsiAutoScore').innerText"); check('after saving a corrected proposal the workshop counts it: «صحّحت ١ من ٢ كلمة» (م13)','صحّحت ١ من ٢' in sc and 'أوقف الاقتراح الآلي' in sc,sc)
    await pg.locator('#awsiAutoToggle').click(); await pg.wait_for_timeout(300); off=await pg.evaluate("localStorage.getItem('rq-awsi-auto')")
    await pg.evaluate("document.querySelector('#manualTimingDialog').close()"); await pg.evaluate("openAwsiTiming(112,3)"); await pg.wait_for_timeout(2200); none=await pg.evaluate("document.querySelectorAll('#awsiRows li button').length")
    check('switched off: an ayah with no timing opens without a proposal',off=='0' and none==0,{'off':off,'rows':none}); await pg.evaluate("document.querySelector('#manualTimingDialog').close()")
    # packs of every downloaded recitation (م16)
    await pg.evaluate("location.hash='#audio'"); await pg.wait_for_timeout(1200); await pg.locator('#exportAllAudio').click(); await pg.wait_for_selector('#audioDownloadReady a[download]',timeout=60000)
    st=await pg.evaluate("document.querySelector('#allAudioStatus').innerText"); path=OUT+'b7-all.rqaudio'
    async with pg.expect_download() as d: await pg.locator('#audioDownloadReady a[download]').click()
    await (await d.value).save_as(path)
    await pg.locator('#audioPackInput').set_input_files([path,path]); await pg.wait_for_timeout(2500); im=await pg.evaluate("document.querySelector('#audioImportSummary').innerText")
    check('«حزم كل التلاوات المنزّلة» makes ordinary packs; two packs come in at once and nothing already there is saved twice (م16)','الحزمة ١ من' in st and '٠ جديد' in im and 'حزمتان' in im,{'status':st,'import':im[:120]})
    # a new password may close the open sign-in (م15)
    await pg.evaluate("location.hash='#about'"); await pg.wait_for_timeout(1000); await pg.locator('#configureAdultAccess').click(); await pg.wait_for_timeout(400)
    has=await pg.locator('#saveAdultAccess [name=closeDevice]').count()
    f=pg.locator('#saveAdultAccess'); await f.locator('[name=current]').fill(ACC['base'][1]); await f.locator('[name=password]').fill('new-test-pass-9876'); await f.locator('[name=confirm]').fill('new-test-pass-9876'); await f.locator('[name=understood]').check(); await f.locator('[name=closeDevice]').check()
    await f.locator('button[type=submit]').click(); await pg.wait_for_timeout(5000); dv=await pg.evaluate("deviceOpen")
    check('the password change offers «اطلب كلمة الحساب عند كل فتح»; chosen, this device no longer opens without it',has==1 and dv is False,{'box':has,'deviceOpen':dv})
    if logs: print('LOGS',logs[:6])
    await a.close()

# Build 8 (10 Nov 2026): «جلسة اليوم» with the second recital, «أتابع بإصبعي» scored against the sheikh's word timings, the teacher's judgement as the
# reference with the family's word marks, «مواضعي الصعبة», «سمّع لأخيك», the surah garden, the retention number and the weekly report.
async def f_b8(p):
    a,pg,logs=await open_ctx(p,'B8','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); kid=await pg.evaluate(SET_KID,{'age':8,'name':'زيد'})
    await pg.evaluate(SEED_ASSIGN,{'surah':'الملك','fromAyah':1,'toAyah':30,'range':'الآيات ١–٣٠'}); await relogin(pg,'base'); await to_child(pg); await child_home(pg,more=False)
    SESSION="({steps:[...document.querySelectorAll('#sessionCard .session-steps li')].map(l=>[l.className,l.innerText.trim()]),next:document.querySelector('#sessionNext')?.dataset.session||null,review:document.querySelector('#sessionNext')?.dataset.sessionReview||null,text:document.querySelector('#sessionCard')?.innerText||''})"
    h=await pg.evaluate(SESSION); g=await pg.evaluate("({plants:document.querySelectorAll('.garden-surah').length,text:document.querySelector('.surah-garden')?.innerText||'',awsi:!!document.querySelector('#childMore .child-awsi')})")
    check('first morning: «جلسة اليوم» has one step, the new lesson of Al-Mulk, and one green button',len(h['steps'])==1 and h['steps'][0][0]=='current' and 'درسي الجديد: سورة الملك' in h['steps'][0][1] and h['next']=='new',h)
    check('«حديقة سوري» is empty before the first surah and says so; «قسّم آية مع العوسي» is still there under «المزيد»',g['plants']==0 and 'كل سورة تبدأ حفظها تصير نبتة' in g['text'] and g['awsi'],g)
    # «أتابع بإصبعي» on the listening step: the sheikh's clip is the test clip, so the timings of the portion are replaced with ones that fit it
    await pg.locator('#sessionNext').click(); await pg.wait_for_timeout(1300)
    f=await pg.evaluate("(async()=>{RQTiming.compatible=()=>true;const t=await loadWordTimings(),a=childContext().assignment;let rows=0;for(let n=a.fromAyah;n<=a.toAyah;n++){const r=t.verses['67:'+n];if(r){r.segments=r.segments.map(x=>[x[0],0,600000]);rows+=r.segments.length;}}return {rows,box:!!document.querySelector('#fingerFollow'),from:a.fromAyah,to:a.toAyah}})()")
    await pg.evaluate("document.querySelector('#fingerFollow').open=true"); await pg.locator('#fingerStart').click()
    for _ in range(40):
        if await pg.locator('#fingerVerses').count(): break
        await pg.wait_for_timeout(250)
    t=await pg.evaluate("(()=>{const area=document.querySelector('#fingerVerses'),words=[...area.querySelectorAll('.fixed-word[data-word]')],ids=new Set(window.__t=[]);let n=0;const first=words.filter(w=>mushaf.words.find(x=>x[0]===+w.dataset.word)?.[2]===childContext().assignment.fromAyah&&!/^[٠-٩]+$/.test(w.textContent.trim()));for(const w of first.slice(0,3)){w.scrollIntoView({block:'center'});const r=w.getBoundingClientRect();w.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,pointerType:'touch'}));n++;}return {n,touched:area.querySelectorAll('.finger-touched').length,status:document.querySelector('#fingerStatus').textContent,stop:!document.querySelector('#fingerStop').hidden}})()")
    for _ in range(120):
        if 'تابعتَ' in await pg.evaluate("document.querySelector('#fingerStatus')?.textContent||''"): break
        await pg.wait_for_timeout(500)
    r=await pg.evaluate("({status:document.querySelector('#fingerStatus')?.textContent||'',rec:state.events.filter(e=>e.type==='practice'&&e.payload.source==='finger').map(e=>[e.payload.words,e.payload.hit,e.payload.surah])})")
    check('«أتابع بإصبعي» is on the listening step; the sheikh starts, the mushaf lines appear and the touched words light up',f['box'] and f['rows']>0 and t['touched']==3 and t['stop'] and 'مرّ بإصبعك' in t['status'],{**f,**t})
    check('at the end: «تابعتَ ٣ من N كلمة في وقتها», saved as a practice record with the count — not a grade',r['rec']==[[f['rows'],3,'الملك']] and 'تابعتَ ٣ من' in r['status'],r)
    # the lesson, then the second recital of the same portion
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); ok=await goto_record(pg); await record_and_save(pg); await child_home(pg,more=False)
    h=await pg.evaluate(SESSION); g=await pg.evaluate("[...document.querySelectorAll('.garden-surah')].map(x=>[x.className,x.innerText.replace(/\\s+/g,' ').trim(),x.querySelector('b').getBoundingClientRect().height])")
    rest=await pg.evaluate("document.querySelector('#sessionRest')?.parentElement.innerText||''"); await pg.evaluate("secondOpen=true;render()"); await pg.wait_for_timeout(500); early=await pg.locator('#secondRecital').count(); await pg.evaluate("secondOpen=false;render()")
    check('build 13 — after recording: the lesson is ticked and the second recital is closed for three hours: «استرح الآن. عُد بعد الساعة ١٢»; its page does not open before then',ok and [x[0] for x in h['steps']]==['done',''] and h['next'] is None and 'بعد الساعة ١٢' in h['steps'][1][1] and 'استرح الآن' in rest and 'عُد بعد الساعة ١٢' in rest and early==0,{**h,'rest':rest,'early':early})
    await pg.clock.set_system_time(datetime.datetime(2026,10,20,12,20,0)); await child_home(pg,more=False); await pg.evaluate("render()"); await pg.wait_for_timeout(700); h=await pg.evaluate(SESSION)
    check('three hours later: «أسمّع درس اليوم مرة ثانية» is the next step',[x[0] for x in h['steps']]==['done','current'] and h['next']=='second' and 'مرة ثانية' in h['steps'][1][1] and 'بعد الساعة' not in h['steps'][1][1],h)
    check('the garden has its first plant: Al-Mulk, a seedling (still being memorized), and it can be seen',len(g)==1 and g[0][2]>20 and 'is-progress' in g[0][0] and '🌱' in g[0][1] and 'الملك' in g[0][1] and 'thirsty' not in g[0][0],g)
    await pg.locator('#sessionNext').click(); await pg.wait_for_timeout(900)
    s2=await pg.evaluate("({page:!!document.querySelector('#secondRecital'),hidden:document.querySelector('#secondText')?.hidden,head:document.querySelector('#secondRecital')?.innerText||''})")
    await pg.locator('#secondReveal').click(); await pg.wait_for_timeout(500); s3=await pg.evaluate("({hidden:document.querySelector('#secondText').hidden,words:document.querySelectorAll('#secondText .fixed-word').length})")
    await pg.locator('[data-second=alone]').click(); await pg.wait_for_timeout(1500); h=await pg.evaluate(SESSION)
    rec=await pg.evaluate("state.events.filter(e=>e.type==='practice'&&e.payload.source==='second').map(e=>[e.payload.outcome,e.payload.surah,e.payload.fromAyah])")
    check('the second recital: the ayat stay hidden until he has recited, then he checks himself',s2['page'] and s2['hidden'] and 'دون أن تنظر' in s2['head'] and not s3['hidden'] and s3['words']>5,{**s2,**s3})
    check('«سمّعته وحدي» is saved as practice, and the session closes: «انتهت جلسة اليوم»',rec==[['alone','الملك',f['from']]] and h['next'] is None and 'انتهت جلسة اليوم' in h['text'] and 'قبل النوم' in h['text'],{'rec':rec,**h})
    # the adults: the teacher heard him — her judgement is entered, marked as hers, and the family's own cannot replace it
    sub=await pg.evaluate("state.events.find(e=>e.type==='submission').id"); await to_adult(pg,'base'); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1400)
    await heard(pg,sub); box=pg.locator(f'[data-judge-box="{sub}"]'); await box.locator('[data-judge-source]').select_option('teacher'); await box.locator('[data-judgement="little-help"]').click(); await pg.wait_for_timeout(1800)
    j=await pg.evaluate(f"({{p:RQ.latestReview(state,'{sub}').payload,text:document.querySelector('[data-judge-box=\"{sub}\"] .muted').innerText,src:document.querySelector('[data-judge-box=\"{sub}\"] [data-judge-source]').value}})")
    check('«من سمعه؟ المعلمة»: the judgement is saved as «حكم المعلمة (أدخله الأهل)»',j['p'].get('familyRelay')=='teacher' and j['p']['familyJudgement']=='little-help' and 'حكم المعلمة (أدخله الأهل)' in j['text'] and j['src']=='teacher',{'relay':j['p'].get('familyRelay'),'text':j['text']})
    box=pg.locator(f'[data-judge-box="{sub}"]'); await box.locator('[data-judge-source]').select_option('family'); await box.locator('[data-judgement="by-heart"]').click(); await pg.wait_for_timeout(1500)
    j2=await pg.evaluate(f"({{j:RQ.latestReview(state,'{sub}').payload.familyJudgement,relay:RQ.latestReview(state,'{sub}').payload.familyRelay,toast:document.querySelector('#toast').textContent}})")
    check('the family\'s own judgement does not replace the teacher\'s: «حكمها هو المرجع»',j2['j']=='little-help' and j2['relay']=='teacher' and 'حكمها هو المرجع' in j2['toast'],j2)
    await pg.evaluate("render()"); await pg.wait_for_timeout(600); box=pg.locator(f'[data-judge-box="{sub}"]'); await box.locator('details.family-marks summary').click(); await pg.wait_for_timeout(600)
    await box.locator('.mark-word').nth(1).click(); await box.locator('.mark-word').nth(2).click(); await box.locator('[data-save-marks]').click(); await pg.wait_for_timeout(1800)
    m=await pg.evaluate(f"({{marks:RQ.latestReview(state,'{sub}').payload.marks||[],relay:RQ.latestReview(state,'{sub}').payload.familyRelay,j:RQ.latestReview(state,'{sub}').payload.familyJudgement}})")
    check('the family marks the two words he stumbled on, kept with the teacher\'s judgement',len(m['marks'])==2 and m['relay']=='teacher' and m['j']=='little-help',m)
    n=await pg.evaluate("document.querySelector('#numbersCard')?.innerText||''")
    check('«هل يثبت الحفظ؟» before any judged cold recital: no number is invented; the finger-follow trend is shown','بعد أسبوع: لا تسميع محكوم بعد' in n and 'بعد شهر: لا تسميع محكوم بعد' in n and 'المتابعة بالإصبع' in n and '٪' in n,n)
    await pg.locator('#teacherReport').click(); await pg.wait_for_timeout(900); rp=await pg.evaluate("document.querySelector('#teacherReportPage')?.innerText||''")
    check('«تقرير الأسبوع»: one page with the new portion, the teacher\'s judgement, the stumbling words and the retention line','الجديد (١)' in rp and 'سورة الملك' in rp and 'حكم المعلمة' in rp and 'مواضع التعثر الآن (١)' in rp and 'الثبات' in rp and await pg.evaluate("!!document.querySelector('#printCert')"),rp[:400])
    await pg.locator('#backCert').click(); await pg.wait_for_timeout(600)
    # the child: «مواضعي الصعبة» is the marked words, said then revealed
    await to_child(pg); await child_home(pg,more=False); hb=await pg.evaluate("document.querySelector('[data-open-hard]')?.innerText||''"); await pg.locator('[data-open-hard]').click(); await pg.wait_for_timeout(1200)
    hd=await pg.evaluate("({mode:document.querySelector('#sayGame')?.dataset.sayMode,masks:document.querySelectorAll('#sayGame .recall-mask').length,answer:!!document.querySelector('.say-answer')})"); await pg.locator('#sayReveal').click(); await pg.wait_for_timeout(500)
    hd2=await pg.evaluate(f"({{shown:[...document.querySelectorAll('.say-answer .similar-diff')].map(x=>x.textContent),want:{json.dumps(m['marks'])}.map(id=>mushaf.words.find(w=>w[0]===id)[4])}})")
    check('«مواضعي الصعبة (١)» on his home: the ayah with the two words hidden; he says it, then sees them marked','١' in hb and hd['mode']=='hard' and hd['masks']==2 and not hd['answer'] and hd2['shown']==hd2['want'],{'btn':hb,**hd,**hd2})
    # «سمّع لأخيك»: a second child listens and taps the word
    async def as_farah():
        await to_child(pg)
        if await pg.locator('[data-who]').count():
            names=await pg.evaluate("[...document.querySelectorAll('[data-who]')].map(b=>b.innerText.trim())"); await who_enter(pg,[i for i,x in enumerate(names) if 'زيد' in x][0],'moon')
        if await pg.evaluate("student().name")!='زيد': await pg.evaluate(f"switchStudent('{kid}')"); await pg.wait_for_timeout(1200)
    await to_adult(pg,'base'); await add_student(pg,'ماجد'); await as_farah()
    await pg.evaluate("location.hash='#activities'"); await pg.wait_for_timeout(1300); await pg.evaluate("document.querySelector('.activity-picker').open=true"); modes=await pg.evaluate("[...document.querySelectorAll('[data-activity-mode]')].map(b=>b.dataset.activityMode)")
    await pg.locator('[data-activity-mode=peer]').click(); await pg.wait_for_timeout(900); who=await pg.evaluate("[...document.querySelectorAll('[data-peer-listener]')].map(b=>b.innerText.trim())")
    await pg.locator('[data-peer-listener]').first.click(); await pg.wait_for_timeout(700); nw=await pg.locator('[data-peer-word]').count(); await pg.locator('[data-peer-word]').nth(nw-1).click(); await pg.locator('#peerDone').click(); await pg.wait_for_timeout(1600)
    pr=await pg.evaluate("({rec:state.events.filter(e=>e.type==='practice'&&e.payload.source==='peer').map(e=>[e.studentId===state.activeStudentId,e.payload.listener!==e.studentId,e.payload.stumbles.length]),text:document.querySelector('#peerGame')?.innerText||'',hard:hardSpots().length,subs:state.events.filter(e=>e.type==='submission').length,reviews:state.events.filter(e=>e.type==='review').length})")
    check('the activity list has no «رتّب الآيات» and no «أنا المعلم الصغير»',modes==['next','continue','curtain','peer','hard','bridge','starts','echo','similar','repeat'],modes)
    check('«سمّع لأخيك»: ماجد listens and taps one word; it is practice under زيد\'s name, no recording and no judgement, and it joins «مواضعي الصعبة»',who==['ماجد'] and pr['rec']==[[True,True,1]] and 'مواضعي الصعبة' in pr['text'] and pr['hard']==2 and pr['subs']==1 and pr['reviews']==2,{**pr,'who':who})
    # a surah he knew before: recited whole and judged correct, it flowers; left eleven days it is thirsty; reciting it waters it
    ctx,ok=await prior_recite(pg,114); rid=await pg.evaluate("state.events.filter(e=>e.type==='submission').at(-1).id"); await family_judge(pg,'base',rid,'by-heart')
    await heard(pg,rid); await pg.locator(f'[data-family-judge="{rid}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1800); await as_farah()
    await child_home(pg,more=False); GARDEN="[...document.querySelectorAll('.garden-surah')].map(x=>[x.className.replace('garden-surah ','').replace('is-',''),x.innerText.replace(/\\s+/g,' ').trim()])"
    g=await pg.evaluate(GARDEN); who_is=await pg.evaluate("student().name")
    check('An-Nas, recited whole in a recording of her own and judged from memory, has leaves (🌿) beside the Al-Mulk seedling; the flower waits for the direct recital (build 11)',ok and who_is=='زيد' and sorted(x[0] for x in g)==['memorized','progress'] and any('🌿' in x[1] and 'الناس' in x[1] for x in g),g)
    await pg.clock.set_system_time(datetime.datetime(2026,10,21,9,0,0)); await child_home(pg,more=False); await pg.evaluate("render()"); await pg.wait_for_timeout(700); h=await pg.evaluate(SESSION)
    check('next morning: what he held before today comes first («أسمّع ما حفظته قبل اليوم»), then the new lesson',h['steps'][0][0]=='current' and 'قبل اليوم' in h['steps'][0][1] and h['next']=='prev' and h['review'] and any('درسي الجديد' in x[1] for x in h['steps'][1:]),h)
    await pg.clock.set_system_time(datetime.datetime(2026,10,31,9,0,0)); await child_home(pg,more=False); await pg.evaluate("render()"); await pg.wait_for_timeout(700); g=await pg.evaluate(GARDEN); gt=await pg.evaluate("document.querySelector('.garden-thirst')?.innerText||''")
    check('eleven days on: An-Nas is thirsty (💧) and the garden says to recite it; the seedling is not blamed, nothing died',any(x[0]=='memorized thirsty' and '💧' in x[1] for x in g) and any(x[0]=='progress' for x in g) and len(g)==2 and 'الناس عطشى' in gt,{'g':g,'t':gt})
    # the cold recital of An-Nas after eleven days, judged by the teacher: the retention number is born
    await child_home(pg); await pg.evaluate("document.querySelector('details.prior-surahs')&&(document.querySelector('details.prior-surahs').open=true)")
    rv=await pg.evaluate("(()=>{const x=(cumulativePlan()?.selected||[]).find(x=>!x.attempt&&x.submission.payload.surah==='الناس');return x?x.review.id:null})()")
    await pg.evaluate(f"beginChildReview('{rv}')"); await pg.wait_for_timeout(1500); ok=await goto_record(pg); await record_and_save(pg)
    last=await pg.evaluate("(()=>{const e=state.events.filter(e=>e.type==='submission').at(-1);return {id:e.id,surah:e.payload.surah,phase:e.payload.retrievalEvidence?.phase}})()")
    await family_judge(pg,'base',last['id'],'by-heart'); n=await pg.evaluate("document.querySelector('#numbersCard')?.innerText||''"); r=await pg.evaluate("retentionOf()")
    check('the cycle brings the thirsty surah; recited cold eleven days after it was first recorded and judged «سمّعها من حفظه»: «بعد أسبوع: ١ من ١»',rv and ok and last['surah']=='الناس' and last['phase']=='cold-recall' and r=={'week':{'total':1,'held':1},'month':{'total':0,'held':0}} and 'بعد أسبوع: ١ من ١' in n and 'بعد شهر: لا تسميع محكوم بعد' in n,{**last,'r':r,'n':n[:120],'inCycle':bool(rv)})
    await as_farah(); await child_home(pg,more=False); g=await pg.evaluate(GARDEN)
    check('reciting it watered it: An-Nas is no longer thirsty',any(x[0]=='memorized' and 'الناس' in x[1] for x in g),g)
    if logs: print('LOGS',logs[:6])
    await a.close()
# Build 9 (10 Nov 2026): the family's approvals enter the voice mushaf on the certificate's terms; each approval names who heard and his rank;
# a live recital before an adult is recorded and judged at once; an approved recording leaves as an ordinary audio file.
async def f_b9(p):
    a,pg,logs=await open_ctx(p,'B9','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); kid=await pg.evaluate(SET_KID,{'age':8,'name':'زيد'}); await relogin(pg,'base')
    VOICE="(()=>{const c=RQVoiceMushaf.collection(state,state.activeStudentId,mushaf),s=id=>c.surahs.find(x=>x.id===id);return {covered:c.covered,clips:c.clips,tiers:c.tiers,nas:s(114).playlist.map(x=>[x.from,x.to,x.tier,x.by]),falaq:s(113).playlist.map(x=>[x.from,x.to,x.tier,x.by])}})()"
    # the old way: the child records alone, the family judges on the follow page
    ok=await record_lesson(pg,'base'); s1=await pg.evaluate("state.events.find(e=>e.type==='submission').id"); await family_judge(pg,'base',s1,'by-heart'); v0=await pg.evaluate(VOICE)
    await heard(pg,s1); await pg.locator(f'[data-family-judge="{s1}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1800); v1=await pg.evaluate(VOICE); r1=await pg.evaluate(f"RQ.latestReview(state,'{s1}').payload")
    check('«سمّعها من حفظه» alone keeps the recording out of the voice mushaf; with «صحيحة بلا أخطاء» it enters, marked «الأهل» (it never entered in a family account before build 9)',ok and v0['clips']==0 and r1['voiceMushaf']=='approved-recording' and v1['nas']==[[1,6,'family','']] and v1['tiers']['family']==6,{'before':v0['clips'],'after':v1['nas'],'tiers':v1['tiers']})
    # the live recital: An-Nas whole, before the sheikh
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000); await pg.locator('#liveOpen').click(); await pg.wait_for_timeout(1200)
    o=await pg.evaluate("({phase:document.querySelector('#liveCard')?.dataset.livePhase,opts:[...document.querySelectorAll('#liveWhat option')].map(x=>x.value),first:document.querySelector('#liveWhat option')?.textContent||''})")
    check('adults home → «أسمعه الآن»: the list offers the whole-surah recital that waits, today\'s lesson, and the surahs he may know from before',o['phase']=='idle' and o['opts'][0]=='recital:114' and 'lesson' in o['opts'] and 'prior:112' in o['opts'] and 'الناس كاملة' in o['first'],{'phase':o['phase'],'opts':o['opts'][:4]})
    n0=await pg.evaluate("state.events.filter(e=>e.type==='submission').length"); await pg.locator('#liveStart').click(); await pg.wait_for_timeout(3000)
    rec=await pg.evaluate("({phase:document.querySelector('#liveCard')?.dataset.livePhase,active:!!recordingManager?.active,words:document.querySelectorAll('#liveCard .fixed-word').length,banner:!document.querySelector('#recordBanner').hidden})")
    await pg.locator('#liveDone').click(); await pg.wait_for_timeout(3500)
    j=await pg.evaluate("(()=>{const e=state.events.filter(e=>e.type==='submission').at(-1);return {phase:document.querySelector('#liveCard')?.dataset.livePhase,n:state.events.filter(e=>e.type==='submission').length,purpose:e.payload.purpose,ev:e.payload.retrievalEvidence?.phase,audio:!!e.payload.audio,box:!!document.querySelector('[data-judge-box=\"'+e.id+'\"]'),draft:recordingDrafts.has(state.activeStudentId),id:e.id}})()")
    check('«أبدأ التسجيل»: the microphone records while the adult sees the text; «انتهى التسميع» saves it as his cold whole-surah recital and opens the judgement at once',rec['phase']=='recording' and rec['active'] and rec['words']>10 and j['phase']=='judge' and j['n']==n0+1 and j['purpose']=='surah-recital' and j['ev']=='cold-recall' and j['audio'] and j['box'] and not j['draft'],{**rec,**{k:j[k] for k in ('phase','n','purpose','ev','box')}})
    s2=j['id']; box=pg.locator(f'[data-judge-box="{s2}"]'); await box.locator('[data-judge-source]').select_option('new'); await pg.wait_for_timeout(300); shown=await pg.evaluate("!document.querySelector('[data-judge-new]').hidden")
    await box.locator('[data-judgement="by-heart"]').first.click(); await pg.wait_for_timeout(900); noname=await pg.evaluate(f"({{toast:document.querySelector('#toast').textContent,r:!!RQ.latestReview(state,'{s2}')}})")
    await box.locator('[data-hearer-name]').fill('الشيخ أحمد'); await box.locator('[data-hearer-rank]').select_option('mujaz'); await box.locator('[data-judgement="by-heart"]').first.click(); await pg.wait_for_timeout(1800)
    await heard(pg,s2); await pg.locator(f'[data-family-judge="{s2}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1800)
    r2=await pg.evaluate(f"({{p:RQ.latestReview(state,'{s2}').payload,voice:document.querySelector('.live-voice')?.innerText||'',who:document.querySelector('[data-judge-box=\"{s2}\"] .muted').innerText,sel:document.querySelector('[data-judge-box=\"{s2}\"] [data-judge-source]').selectedOptions[0].textContent}})"); v2=await pg.evaluate(VOICE)
    check('«ملف معلم أو شيخ جديد» asks for the name (no judgement without it) and the rank',shown and not noname['r'] and 'اكتب اسم من سمعه' in noname['toast'],noname)
    check('the judgement names who heard: «حكم الشيخ أحمد (مجاز) (أدخله الأهل)»; next time he is in the list',r2['p'].get('heardBy')=={'name':'الشيخ أحمد','rank':'mujaz'} and r2['p']['familyRelay']=='teacher' and 'حكم الشيخ أحمد (مجاز) (أدخله الأهل)' in r2['who'] and r2['sel']=='الشيخ أحمد (مجاز)',{'heardBy':r2['p'].get('heardBy'),'who':r2['who'],'sel':r2['sel']})
    check('recited from memory and judged correct: «دخل هذا التسجيل مصحف زيد بصوته», and the sheikh\'s approval is the one heard for the same ayat',r2['p']['voiceMushaf']=='approved-recording' and 'دخل هذا التسجيل مصحف زيد بصوته' in r2['voice'] and 'الشيخ أحمد (مجاز)' in r2['voice'] and v2['nas']==[[1,6,'mujaz','الشيخ أحمد']] and v2['tiers']['mujaz']==6 and v2['tiers']['family']==0 and v2['clips']==2,{'voice':r2['voice'],'nas':v2['nas'],'tiers':v2['tiers']})
    # the voice mushaf page: who approved, playing, and the audio file
    await pg.evaluate("location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1300)
    m=await pg.evaluate("({tiers:document.querySelector('.voice-tiers')?.innerText||'',track:document.querySelector('.voice-mushaf-tracks .voice-approval')?.innerText||'',cls:document.querySelector('.voice-mushaf-tracks .voice-approval')?.className||'',surah:document.querySelector('#voiceMushafSurah').selectedOptions[0].textContent,others:[...document.querySelectorAll('[data-voice-version]')].length})")
    await pg.locator('[data-voice-track="0"]').click(); await pg.wait_for_timeout(2500); pl=await pg.evaluate("({status:document.querySelector('#voiceMushafStatus').textContent,src:(document.querySelector('#voiceMushafPlayer').getAttribute('src')||'').slice(0,11)})")
    check('«مصحفي بصوتي»: «سورة واحدة اعتمدها شيخ أو معلم مجاز» (build 13: the mushaf is of surahs), and the recording says «اعتمده: الشيخ أحمد (مجاز) · كما أدخلته الأسرة»','سورة واحدة اعتمدها شيخ أو معلم مجاز' in m['tiers'] and 'الأهل' not in m['tiers'] and 'اعتمده: الشيخ أحمد (مجاز) · كما أدخلته الأسرة' in m['track'] and 'tier-mujaz' in m['cls'] and 'الناس' in m['surah'] and m['others']==2,m)
    check('the family-approved recording plays (it stopped at «لم تتطابق بصمة التسجيل مع اعتماد المعلم» before)','تستمع إلى تسجيلك المعتمد' in pl['status'] and pl['src']=='data:audio/',pl)
    await pg.evaluate("stopAllMedia(true)"); await pg.locator('[data-voice-export="0"]').click(); await pg.wait_for_timeout(1500)
    # build 18: the page's content policy does not let a page script fetch a blob: link, so the file is taken the way a person takes it: the download
    import re as _re, base64 as _b64
    ex=None
    if await pg.locator('#voiceExportBox a[download]').count():
        async with pg.expect_download() as _dl: await pg.locator('#voiceExportBox a[download]').click()
        _d=await _dl.value; _data=open(await _d.path(),'rb').read()
        _w=await pg.evaluate("(async()=>{const e=state.events.filter(e=>e.type==='submission').at(-1),a=(await RQStorage.resolveEvent(db,e)).payload.audio;return {type:a.slice(5,a.indexOf(';')),b64:a.split(',')[1]}})()")
        _want=_b64.b64decode(_w['b64']); ex={'name':_d.suggested_filename,'size':len(_data),'type':_w['type'],'want':len(_want),'same':_data==_want}
    check('«احفظه ملفًا صوتيًا»: an ordinary audio file of the recording, byte for byte, named by surah and ayat',ex and _re.fullmatch(r'rafiq-voice-114-001-006-\d{8}\.(webm|m4a|ogg)',ex['name']) and ex['same'] and ex['size']==ex['want'] and ex['size']>500 and ex['type'].startswith('audio/'),ex)
    # an interrupted take stays an unapproved attempt; the adult may judge it
    await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1200); await pg.locator('#liveAgain').click() if await pg.locator('#liveAgain').count() else None; await pg.wait_for_timeout(500)
    await pg.select_option('#liveWhat','prior:113'); await pg.wait_for_timeout(500); n1=await pg.evaluate("state.events.filter(e=>e.type==='submission').length"); await pg.locator('#liveStart').click(); await pg.wait_for_timeout(3000)
    await pg.evaluate("stopAllMedia(true)"); await pg.wait_for_timeout(3000)
    d=await pg.evaluate("({phase:document.querySelector('#liveCard')?.dataset.livePhase,n:state.events.filter(e=>e.type==='submission').length,draft:recordingDrafts.has(state.activeStudentId),note:document.querySelector('#liveDraft')?.innerText||''})")
    check('a take stopped any other way (the screen, another sound) is not saved as a recital: it stays «محاولة مسجّلة لم تُعتمد»',d['phase']=='idle' and d['n']==n1 and d['draft'] and 'الفلق' in d['note'],d)
    await pg.locator('#liveJudgeDraft').click(); await pg.wait_for_timeout(2500); s3=await pg.evaluate("state.events.filter(e=>e.type==='submission').at(-1).id")
    box=pg.locator(f'[data-judge-box="{s3}"]'); pre=await pg.evaluate(f"document.querySelector('[data-judge-box=\"{s3}\"] [data-judge-source]').selectedOptions[0].textContent"); await box.locator('[data-judge-source]').select_option('family'); await box.locator('[data-judgement="by-heart"]').first.click(); await pg.wait_for_timeout(1800)
    await heard(pg,s3); await pg.locator(f'[data-family-judge="{s3}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1800); v3=await pg.evaluate(VOICE)
    check('«أحكم على المحاولة المسجّلة» → judged by the family itself: Al-Falaq enters marked «الأهل»; the sheikh was offered first, since he judged last',pre=='الشيخ أحمد (مجاز)' and v3['falaq']==[[1,5,'family','']] and v3['tiers']=={'signed':0,'mujaz':6,'teacher':0,'family':5},{'pre':pre,'falaq':v3['falaq'],'tiers':v3['tiers']})
    await pg.evaluate("location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1200); await pg.select_option('#voiceMushafSurah','113'); await pg.wait_for_timeout(900); await pg.locator('#voiceTeacherOnly').check(); await pg.wait_for_timeout(900)
    f=await pg.evaluate("({tracks:document.querySelectorAll('[data-voice-track]').length,text:document.querySelector('.voice-mushaf-page').innerText,tiers:document.querySelector('.voice-tiers').innerText})"); await pg.select_option('#voiceMushafSurah','114'); await pg.wait_for_timeout(900); f2=await pg.evaluate("document.querySelectorAll('[data-voice-track]').length")
    check('«المعتمد من معلم أو شيخ مجاز فقط»: Al-Falaq has nothing yet and says so; An-Nas keeps the sheikh\'s recording; the count names both ranks',f['tracks']==0 and 'لا تسجيل كامل لهذه السورة اعتمده معلم أو شيخ مجاز بعد' in f['text'] and f2==1 and 'اعتمدها شيخ أو معلم مجاز' in f['tiers'] and 'سورة واحدة اعتمدها الأهل' in f['tiers'],{'tracks':f['tracks'],'nas':f2,'tiers':f['tiers']})
    await pg.locator('#voiceTeacherOnly').uncheck(); await pg.wait_for_timeout(500)
    # cancelling
    await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1200); await pg.locator('#liveAgain').click() if await pg.locator('#liveAgain').count() else None; await pg.wait_for_timeout(500)
    await pg.select_option('#liveWhat','prior:112'); await pg.wait_for_timeout(400); n2=await pg.evaluate("state.events.filter(e=>e.type==='submission').length"); await pg.locator('#liveStart').click(); await pg.wait_for_timeout(2500); await pg.locator('#liveCancel').click(); await pg.wait_for_timeout(2500)
    c=await pg.evaluate("({phase:document.querySelector('#liveCard')?.dataset.livePhase,n:state.events.filter(e=>e.type==='submission').length,draft:recordingDrafts.has(state.activeStudentId),active:!!recordingManager?.active,toast:document.querySelector('#toast').textContent})")
    check('«ألغِ هذا التسجيل»: nothing is kept, the microphone is closed',c['phase']=='idle' and c['n']==n2 and not c['draft'] and not c['active'] and 'أُلغي' in c['toast'],c)
    # the certificate and the child's side
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1300); cert=pg.locator('[data-surah-cert="114"]')
    ct=''
    if await cert.count(): await cert.first.click(); await pg.wait_for_timeout(900); ct=await pg.evaluate("document.querySelector('.surah-certificate')?.innerText||''")
    check('the certificate of An-Nas carries the two stamps: «الحفظ: سرد مباشر أمام الشيخ أحمد (مجاز)» and «التلاوة: اعتمده: الشيخ أحمد (مجاز) · كما أدخلته الأسرة» (build 11)','الحفظ: سرد مباشر أمام الشيخ أحمد (مجاز)' in ct and 'التلاوة: اعتمده: الشيخ أحمد (مجاز) · كما أدخلته الأسرة' in ct and 'ليست إجازة قرآنية' in ct,ct[-300:])
    await to_child(pg); await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1000); ch=await pg.evaluate("({live:!!document.querySelector('#liveCard'),nav:[...document.querySelectorAll('#nav a')].map(a=>a.getAttribute('href'))})")
    await pg.evaluate("location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1200); await pg.select_option('#voiceMushafSurah','114'); await pg.wait_for_timeout(900)
    cv=await pg.evaluate("({approval:document.querySelector('.voice-mushaf-tracks .voice-approval')?.innerText||'',exp:document.querySelectorAll('[data-voice-export]').length,tracks:document.querySelectorAll('[data-voice-track]').length})")
    check('the child cannot open the live page; in his voice mushaf he sees «اعتمده: الشيخ أحمد (مجاز)» and no export',not ch['live'] and '#live' not in ch['nav'] and cv['tracks']==1 and cv['approval']=='اعتمده: الشيخ أحمد (مجاز)' and cv['exp']==0,{**ch,**cv})
    if logs: print('LOGS',logs[:6])
    await a.close()
# Build 10 (10 Nov 2026): the remote teacher. A family account and a teacher account on the same origin exchange sealed files: the family links the
# teacher's card once, sends the recordings, the teacher judges them in his account with his signature, and his reply enters the child's records.
async def f_b10(p):
    a,pg,logs=await open_ctx(p,'B10','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); kid=await pg.evaluate(SET_KID,{'age':8,'name':'زيد'}); await relogin(pg,'base')
    D=SP+'b10/'; shutil.rmtree(D,ignore_errors=True); os.makedirs(D); TN='الشيخ أحمد'; TP='teacher-pass-2026'; IP='identity-pass-2026'; WORD='كلمة-التبادل-2026'
    async def pick(sel,path):
        async with pg.expect_file_chooser() as fc: await pg.locator(sel).first.click()
        await (await fc.value).set_files(path); await pg.wait_for_timeout(1800)
    async def save(path):
        await pg.wait_for_selector('#rtReady a[download]',timeout=90000)
        async with pg.expect_download() as d: await pg.locator('#rtReady a[download]').click()
        await (await d.value).save_as(path); return path
    async def enter(name,pw):
        await pg.evaluate("history.replaceState(null,'','#home')"); await pg.reload(); await pg.wait_for_timeout(1300); await pg.get_by_text(name).first.click(); await pg.locator('input[name=password]').first.fill(pw); await keep_open(pg,False)
        await pg.get_by_text('دخول',exact=True).first.click(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000); await pg.wait_for_timeout(800)
    # the family: a lesson recorded by the child alone, and the whole surah recited cold (recorded by the adult during a call, say)
    ok=await record_lesson(pg,'base'); await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1200); await pg.select_option('#liveWhat','recital:114'); await pg.locator('#liveStart').click(); await pg.wait_for_timeout(3000); await pg.locator('#liveDone').click(); await pg.wait_for_timeout(3500)
    subs=await pg.evaluate("state.events.filter(e=>e.type==='submission').map(e=>({id:e.id,purpose:e.payload.purpose||null}))"); lesson=[x['id'] for x in subs if not x['purpose']][0]; recital=[x['id'] for x in subs if x['purpose']][0]
    await pg.evaluate("location.hash='#settings'"); await pg.wait_for_timeout(1000); c0=await pg.evaluate("document.querySelector('#remoteTeacher')?.innerText||''")
    check('build 26: the family\'s settings have «معلمي عن بُعد»; before any teacher it asks to link one, with no send button',ok and len(subs)==2 and 'اربط معلمًا لـفرح' in c0 and not await pg.locator('#rtSend').count(),c0[:160])
    # the teacher: a new account of his own, his identity, his card
    await pg.evaluate("history.replaceState(null,'','#home')"); await pg.reload(); await pg.wait_for_timeout(1300); await pg.locator('#newAccount').click(); await pg.wait_for_timeout(600)
    f=pg.locator('#accountCreate'); await f.locator('[name=name]').fill(TN); await f.locator('[name=role]').select_option('teacher'); await f.locator('[name=password]').fill(TP); await f.locator('[name=confirm]').fill(TP); await f.locator('[name=understood]').check(); await f.locator('button.btn:not(.outline)').last.click()
    await pg.wait_for_selector('#codeSaved',timeout=40000); await pg.locator('#codeSaved').check(); await pg.locator('#codeDone').click(); await pg.wait_for_timeout(800)
    await pg.locator('input[name=password]').first.fill(TP); await keep_open(pg,False); await pg.get_by_text('دخول',exact=True).first.click(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=30000); await pg.wait_for_timeout(1000)
    t0=await pg.evaluate("({role:runtimeAccount.role,view:isChildView(),desk:document.querySelector('#teacherDesk')?.innerText||'',remote:!!document.querySelector('#remoteTeacher')})")
    check('a teacher account opens on «مكتب المعلم»: it asks for his identity first; it has no «معلمي عن بُعد»',t0['role']=='teacher' and 'أنشئ هويتك أولًا' in t0['desk'] and not t0['remote'],{**t0,'desk':t0['desk'][:120]})
    g=pg.locator('#createSigner'); await g.locator('[name=name]').fill(TN); await g.locator('[name=password]').fill(IP); await g.locator('[name=confirm]').fill(IP); await g.locator('button.btn').first.click(); await pg.wait_for_timeout(2500)
    await pg.locator('#rtMyCard').click(); card=await save(D+'card.rqteacher'); fp=await pg.evaluate("securityConfig.identity.card.fingerprint"); cj=json.load(open(card))
    check('«أرسل بطاقتي إلى أسرة»: a small public card — his name, his public key and its fingerprint; nothing private',cj.get('format')=='rafiq-teacher-card' and cj['name']==TN and cj['fingerprint']==fp and 'privateJwk' not in json.dumps(cj) and set(cj.keys())=={'format','version','name','publicKey','fingerprint'},list(cj.keys()))
    # the family links him and sends
    await enter(ACC['base'][0],ACC['base'][1]); await to_adult(pg,'base'); await pg.evaluate("location.hash='#settings';render()"); await pg.wait_for_timeout(900); await pick('#rtLink',card)
    dl=await pg.evaluate("({text:document.querySelector('#importDialog').innerText.replace(/\\s+/g,''),rank:document.querySelector('#rtLinkForm [name=rank]').value})")
    await pg.locator('#rtLinkForm [name=word]').fill('قصيرة'); await pg.locator('#rtLinkForm [name=compared]').check(); await pg.locator('#rtLinkForm button.btn').first.click(); await pg.wait_for_timeout(500); short=await pg.evaluate("securityConfig.teachers.length")
    await pg.locator('#rtLinkForm [name=word]').fill(WORD); await pg.locator('#rtLinkForm button.btn').first.click(); await pg.wait_for_timeout(1800)
    c1=await pg.evaluate("({card:document.querySelector('#remoteTeacher').innerText,t:securityConfig.teachers.map(t=>[t.card.name,t.rank,t.studentId===state.activeStudentId]),word:securityConfig.exchange[state.activeStudentId],send:document.querySelector('#rtSend').innerText})")
    mc=(await pg.evaluate("f=>matchCode(f)",fp)).replace(' ','')
    # build 28 (owner decision 2): a six-digit match number read by phone; the full fingerprint is one tap away
    check('«اربط معلمًا»: the dialog shows the six-digit match number to compare by phone, «مجاز» by default, and asks for the exchange code (12 at least)',mc in dl['text'] and dl['rank']=='mujaz' and short==0,{'rank':dl['rank'],'short':short,'mc':mc})
    check('linked: «الشيخ أحمد (مجاز) · معلم زيد», two recordings not sent yet',c1['t']==[[TN,'mujaz',True]] and c1['word']==WORD and TN+' (مجاز)' in c1['card'] and '(٢)' in c1['send'] and 'سجلان لم يُرسل بعد' in c1['card'],{'card':c1['card'][:140],'send':c1['send']})
    await pg.locator('#rtSend').click(); out=await save(D+'to-teacher.rqpack'); raw=open(out,encoding='utf8').read(); env=json.loads(raw); c2=await pg.evaluate("document.querySelector('#remoteTeacher').innerText"); await pg.evaluate("render()"); await pg.wait_for_timeout(500); c3=await pg.evaluate("({card:document.querySelector('#rtCounts').innerText,dis:document.querySelector('#rtSend').disabled})")
    check('«أرسل إلى المعلم»: one sealed file — no name, no audio and no surah readable in it',env.get('format')=='rafiq-encrypted' and 'زيد' not in raw and 'data:audio' not in raw and 'الناس' not in raw and len(raw)>3000 and 'سجلان' in c2,{'format':env.get('format'),'bytes':len(raw)})
    check('after sending: nothing new to send; «سجلان عند المعلم ينتظر ردّه»',c3['dis'] and 'لا تسجيلات جديدة للإرسال' in c3['card'] and 'عند المعلم ينتظر ردّه' in c3['card'],c3)
    # the teacher opens it, judges and replies
    await enter(TN,TP); await pick('#rtOpen',out); w0=await pg.evaluate("!!document.querySelector('#rtWordForm')")
    await pg.locator('#rtWordForm [name=word]').fill('كلمة-أخرى-خاطئة-1'); await pg.locator('#rtWordForm button.btn').first.click(); await pg.wait_for_timeout(2500); werr=await pg.evaluate("document.querySelector('#rtWordError')?.innerText||''")
    await pg.locator('#rtWordForm [name=word]').fill(WORD); await pg.locator('#rtWordForm button.btn').first.click(); await pg.wait_for_selector('#confirmImport',timeout=60000); prev=await pg.evaluate("document.querySelector('#importDialog').innerText")
    await pg.locator('#confirmImport').click(); await pg.wait_for_function("!document.querySelector('#importDialog').open",timeout=60000); await pg.wait_for_timeout(1200)
    check('the teacher opens the family\'s file: an unknown exchange word is asked once (a wrong one is refused), then the ordinary preview',w0 and 'يفتح هذا الملف' in werr and 'زيد' in prev and '٢' in prev,{'err':werr,'prev':prev[:120]})
    await pg.evaluate("location.hash='#home';render()"); await pg.wait_for_timeout(900); chips=await pg.evaluate("[...document.querySelectorAll('[data-rt-student]')].map(b=>b.innerText)"); await pg.locator('[data-rt-student]',has_text='زيد').first.click(); await pg.wait_for_timeout(1500)
    d1=await pg.evaluate("({name:student().name,items:[...document.querySelectorAll('.rt-item')].map(x=>x.dataset.rtItem),notes:[...document.querySelectorAll('.rt-item .teacher-judge>.muted')].map(x=>x.innerText.slice(0,40)),word:securityConfig.exchange[state.activeStudentId]})")
    check('«مكتب المعلم»: «زيد · ٢ ينتظر»; her two recordings, each said for what it is (a lesson after practice, a direct recital); the word is kept',any('زيد' in c and '٢ ينتظر' in c for c in chips) and d1['name']=='زيد' and sorted(d1['items'])==sorted([lesson,recital]) and any('تسجيل الدرس بعد التدريب' in n for n in d1['notes']) and any('سرد مباشر' in n for n in d1['notes']) and d1['word']==WORD,{'chips':chips,**d1})
    it=pg.locator(f'[data-rt-item="{recital}"]'); await it.locator('[data-play-private]').click(); await pg.wait_for_timeout(1500); played=await pg.evaluate(f"(document.querySelector('[data-rt-item=\"{recital}\"] audio').getAttribute('src')||'').slice(0,11)"); await pg.evaluate("stopAllMedia(true)")
    mem=await pg.evaluate(f"({{sel:!!document.querySelector('[data-rt-item=\"{recital}\"] [data-tmemory]'),lesson:!!document.querySelector('[data-rt-item=\"{lesson}\"] [data-tmemory]'),btns:[...document.querySelectorAll('[data-rt-item=\"{recital}\"] [data-teacher-judge]')].map(b=>b.dataset.recitation)}})")
    await it.locator('[data-tmemory]').select_option('by-heart'); await it.locator('[data-recitation="correct"]').click(); await pg.wait_for_selector('#rtSignForm',timeout=10000); await pg.locator('#rtSignForm [name=password]').fill(IP); await pg.locator('#rtSignForm button.btn').first.click(); await pg.wait_for_timeout(3000)
    r1=await pg.evaluate(f"(async()=>{{const r=RQ.latestReview(state,'{recital}'),s=state.events.find(e=>e.id==='{recital}');return {{result:r?.payload.result,voice:r?.payload.voiceMushaf,ev:r?.payload.recallEvidence,proof:!!r?.proof,status:r?(await RQTrust.verifyReview(await RQStorage.resolveEvent(db,r),await RQStorage.resolveEvent(db,s))).status:null,toast:document.querySelector('#toast').textContent}}}})()")
    check('build 11: the recitation in three answers, the memorization apart and only where it can be judged (not of the lesson); he heard this direct recital by call: «سمّع من حفظه» + «تلاوته صحيحة», signed once',played=='data:audio/' and mem=={'sel':True,'lesson':False,'btns':['correct','mistakes','redo']} and r1['result']=='approved' and r1['voice']=='approved-recording' and r1['ev']=='observed-first' and r1['proof'] and r1['status']=='valid' and 'بتوقيعك' in r1['toast'],r1)
    it=pg.locator(f'[data-rt-item="{lesson}"]'); await it.locator('details.family-marks summary').click(); await pg.wait_for_timeout(500); await it.locator('.mark-word').nth(2).click(); await it.locator('[data-tnote]').fill('انتبه لمدّ الكلمة المعلَّمة')
    await it.locator('[data-tvoice]').click(); await pg.wait_for_timeout(2500); await it.locator('[data-tvoice]').click(); await pg.wait_for_timeout(2000); vs=await pg.evaluate(f"document.querySelector('[data-tvoice-state=\"{lesson}\"]').innerText")
    await heard(pg,lesson); await it.locator('[data-recitation="correct"]').click(); await pg.wait_for_timeout(3000)
    r2=await pg.evaluate(f"(()=>{{const r=RQ.latestReview(state,'{lesson}');return {{result:r?.payload.result,voice:r?.payload.voiceMushaf,recall:r?.payload.criteria.recall,marks:(r?.payload.marks||[]).length,next:r?.payload.nextStep,audio:!!r?.payload.teacherAudio,proof:!!r?.proof,left:document.querySelectorAll('.rt-item').length,reply:document.querySelector('#rtReply')?.innerText||''}}}})()")
    check('the lesson recorded after practice: «تلاوته صحيحة» approves its recitation for the voice mushaf and says nothing of memorization; his marked word, written note and voice comment are signed with it',r2['result']=='practice' and r2['voice']=='approved-recording' and r2['recall']==0 and r2['marks']==1 and r2['next']=='انتبه لمدّ الكلمة المعلَّمة' and r2['audio'] and r2['proof'] and 'جاهز' in vs and r2['left']==0 and '(٢)' in r2['reply'],{**r2,'voiceState':vs})
    await pg.locator('#rtReply').click(); rep=await save(D+'reply.rqpack'); rraw=open(rep,encoding='utf8').read()
    check('«أرسل الرد»: one sealed file of his two signed judgements',json.loads(rraw).get('format')=='rafiq-encrypted' and 'زيد' not in rraw and 'data:audio' not in rraw,len(rraw))
    # the family opens the reply
    await enter(ACC['base'][0],ACC['base'][1]); await to_adult(pg,'base'); await pg.evaluate("location.hash='#settings';render()"); await pg.wait_for_timeout(900); await pick('#rtOpen',rep); asked=await pg.evaluate("!!document.querySelector('#rtWordForm')")
    await pg.wait_for_selector('#confirmImport',timeout=60000); await pg.locator('#confirmImport').click(); await pg.wait_for_function("!document.querySelector('#importDialog').open",timeout=60000); await pg.wait_for_timeout(1500)
    fam=await pg.evaluate(f"(()=>{{const v=new Set(state.reviewAuthority.verifiedReviewIds),r=RQ.latestReview(state,'{recital}'),l=RQ.latestReview(state,'{lesson}'),c=RQVoiceMushaf.collection(state,state.activeStudentId,mushaf);return {{rec:[r?.payload.result,v.has(r?.id)],les:[l?.payload.result,v.has(l?.id)],nas:c.surahs.find(x=>x.id===114).playlist.map(x=>[x.from,x.to,x.tier]),tiers:c.tiers,hard:hardSpots().length,cert:completedSurahs().filter(x=>x.surah.id===114).map(x=>x.status)}}}})()")
    check('«افتح رد المعلم»: opened with the kept word, no question; both judgements verify against his linked key',not asked and fam['rec']==['approved',True] and fam['les']==['practice',True],{'asked':asked,**{k:fam[k] for k in ('rec','les')}})
    check('the approved recital is in her voice mushaf under the highest approval, and An-Nas is certified',fam['nas']==[[1,6,'signed']] and fam['tiers']['signed']==6 and fam['cert']==['certified'],{k:fam[k] for k in ('nas','tiers','cert')})
    await pg.evaluate("location.hash='#settings';render()"); await pg.wait_for_timeout(900); c4=await pg.evaluate("document.querySelector('#rtCounts').innerText")
    await pg.evaluate("location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1300); va=await pg.evaluate("document.querySelector('.voice-mushaf-tracks .voice-approval')?.innerText||''")
    await pg.locator('[data-voice-track="0"]').click(); await pg.wait_for_timeout(2500); vp=await pg.evaluate("document.querySelector('#voiceMushafStatus').textContent"); await pg.evaluate("stopAllMedia(true)")
    check('the recording says «اعتمده: الشيخ أحمد (مجاز) بتوقيعه» and plays after its signature is verified; nothing waits at the teacher any more',va=='اعتمده: الشيخ أحمد (مجاز) بتوقيعه' and 'تستمع إلى تسجيلك المعتمد' in vp and 'عند المعلم' not in c4,{'approval':va,'play':vp,'counts':c4})
    await to_child(pg); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1300); ch=await pg.evaluate("({text:document.querySelector('#main').innerText,listen:document.querySelectorAll('[data-teacher-listen]').length,marked:document.querySelectorAll('.marked-words').length})")
    check('the child sees his teacher\'s note, the word he marked, and «أسمع رسالة معلمي»','انتبه لمدّ الكلمة المعلَّمة' in ch['text'] and ch['listen']>=1 and ch['marked']>=1,{'listen':ch['listen'],'marked':ch['marked']})
    if logs: print('LOGS',logs[:6])
    await a.close()
# Build 11 (10 Nov 2026): two stamps. A surah recited in a recording the child made alone is held provisionally; the direct recital before a person
# establishes it; the recitation is approved apart, and the certificate carries both — here from two different recordings.
async def f_b11(p):
    a,pg,logs=await open_ctx(p,'B11','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); kid=await pg.evaluate(SET_KID,{'age':8,'name':'زيد'}); await relogin(pg,'base')
    ST="(()=>{const c=completedSurahs().find(c=>c.surah.id===114);return c?{status:c.status,level:c.memory?.level||null,mem:c.memory?.recitalId||null,rec:c.recitation?.recitalId||null}:null})()"
    ok=await record_lesson(pg,'base'); await to_child(pg); await child_home(pg); await pg.locator('.child-task [data-recite-surah]').click(); await pg.wait_for_timeout(1500); ok2=await goto_record(pg); await record_and_save(pg)
    solo=await pg.evaluate("(()=>{const e=state.events.filter(e=>e.type==='submission').at(-1);return {id:e.id,purpose:e.payload.purpose,witnessed:e.payload.witnessed===true,phase:e.payload.retrievalEvidence?.phase}})()")
    await family_judge(pg,'base',solo['id'],'by-heart'); st1=await pg.evaluate(ST)
    u1=await pg.evaluate("({note:document.querySelector('.provisional-note')?.innerText||'',certs:document.querySelector('.surah-certs')?.innerText||'',task:currentTask()?.gate?.surah||null,next:plannedChildContext().assignment.surah})")
    check('the child recites An-Nas whole in a recording of her own; the family says «سمّعها من حفظه»: the surah is held provisionally, and the box says why',ok and ok2 and solo['purpose']=='surah-recital' and not solo['witnessed'] and st1=={'status':'provisional','level':'provisional','mem':solo['id'],'rec':None} and 'هذا حفظ مؤقت' in u1['note'] and 'تسميع مباشر' in u1['note'],{'solo':solo,'st':st1,'note':u1['note']})
    check('provisional memorization opens what comes next (Al-Falaq) and gives no certificate: «حفظ مؤقت، ينتظر السرد المباشر»',u1['next']=='الفلق' and 'حفظ مؤقت، ينتظر السرد المباشر' in u1['certs'] and 'شهادات السور المكتملة' not in u1['certs'] and not await pg.locator('[data-surah-cert]').count(),{'next':u1['next'],'certs':u1['certs'][:120]})
    await heard(pg,solo["id"]); await pg.locator(f'[data-family-judge="{solo["id"]}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1800); st2=await pg.evaluate(ST)
    v=await pg.evaluate("(()=>{const c=RQVoiceMushaf.collection(state,state.activeStudentId,mushaf).surahs.find(x=>x.id===114);return c.clips.map(x=>[x.from,x.to,x.tier,x.memory])})()")
    check('«صحيحة بلا أخطاء»: the recitation stamp is given and the recording enters her voice mushaf; the certificate still waits for the direct recital',st2=={'status':'provisional','level':'provisional','mem':solo['id'],'rec':solo['id']} and v==[[1,6,'family',True]] and not await pg.locator('[data-surah-cert]').count(),{'st':st2,'voice':v})
    # the direct recital, from «تسميع مباشر»
    await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1200); opts=await pg.evaluate("[...document.querySelectorAll('#liveWhat option')].map(o=>[o.value,o.textContent])"); sard=[o for o in opts if o[0]=='sard:114']
    await pg.select_option('#liveWhat','sard:114'); await pg.locator('#liveStart').click(); await pg.wait_for_timeout(3000); await pg.locator('#liveDone').click(); await pg.wait_for_timeout(3500)
    live=await pg.evaluate("(()=>{const e=state.events.filter(e=>e.type==='submission').at(-1);return {id:e.id,witnessed:e.payload.witnessed===true,purpose:e.payload.purpose,note:!!document.querySelector('.provisional-note')}})()")
    check('«تسميع مباشر» offers «سرد مباشر: سورة الناس كاملة (حفظها مؤقت)»; what is recorded there is marked a direct recital',len(sard)==1 and 'سرد مباشر: سورة الناس كاملة (حفظها مؤقت)' in sard[0][1] and live['witnessed'] and live['purpose']=='surah-recital' and live['id']!=solo['id'],{'opt':sard,'live':live})
    box=pg.locator(f'[data-judge-box="{live["id"]}"]'); await box.locator('[data-judge-source]').select_option('family'); await box.locator('[data-judgement="by-heart"]').first.click(); await pg.wait_for_timeout(1800); st3=await pg.evaluate(ST); pn=await pg.evaluate("!!document.querySelector('.provisional-note')")
    check('whoever heard it says «سمّعها من حفظه»: the memorization is established, with no provisional note — and the certificate is complete, its two stamps from two recordings',st3=={'status':'certified','level':'established','mem':live['id'],'rec':solo['id']} and not pn,{'st':st3,'note':pn})
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1300); await pg.locator('[data-surah-cert="114"]').first.click(); await pg.wait_for_timeout(900); ct=await pg.evaluate("document.querySelector('.surah-certificate')?.innerText||''")
    check('the certificate: «الحفظ: سرد مباشر أمام أحد الأهل» and «التلاوة: اعتمده الأهل», each with its day','الحفظ: سرد مباشر أمام أحد الأهل' in ct and 'التلاوة: اعتمده الأهل' in ct and 'سردها كاملة من حفظه' in ct and 'ليست إجازة قرآنية' in ct,ct[-240:])
    await pg.locator('#backCert').click(); await pg.wait_for_timeout(500); await to_child(pg); await child_home(pg,more=False); g=await pg.evaluate("[...document.querySelectorAll('.garden-surah')].map(x=>[x.className.replace('garden-surah ','').replace('is-',''),x.innerText.replace(/\\s+/g,' ').trim()])")
    cc=await pg.evaluate("document.querySelector('.surah-certs')?.innerText||''")
    check('the child: An-Nas flowers (🌸) in her garden, and is among «سور أتممتها»',any(x[0]=='certified' and '🌸' in x[1] and 'الناس' in x[1] for x in g),{'g':g,'certs':cc[:80]})
    if logs: print('LOGS',logs[:6])
    await a.close()
# Build 12 (10 Nov 2026): the larger sard — a quarter recited in one sitting, its fifteen parts recorded one after the other, one judgement on them all;
# a sitting that stops is not a sard; help in the sitting does not establish it.
async def f_b12(p):
    a,pg,logs=await open_ctx(p,'B12','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); kid=await pg.evaluate(SET_KID,{'age':10,'name':'سلمى'}); await relogin(pg,'base'); await to_adult(pg,'base')
    U="(id=>{const u=sardUnitsNow().find(u=>u.id===id);return {est:!!u.established,waiting:u.waiting,n:u.segments.length}})"
    LIVE="({phase:document.querySelector('#liveCard')?.dataset.livePhase,now:document.querySelector('#liveNow')?.innerText||'',done:document.querySelector('#liveDone')?.innerText||'',active:!!recordingManager?.active,subs:state.events.filter(e=>e.type==='submission').length,box:!!document.querySelector('[data-judge-box]')})"
    await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1300); opts=await pg.evaluate("[...document.querySelectorAll('#liveWhat option')].filter(o=>o.value.startsWith('unit:')).map(o=>[o.value,o.textContent])"); o240=[o for o in opts if o[0]=='unit:rub:240']
    check('«تسميع مباشر» lists the sard units: two juz\', four hizbs, sixteen quarters, each with its bounds and the number of its parts',len(opts)==22 and len(o240)==1 and 'سرد الربع ٤ من الحزب ٦٠ (سورة العاديات من الآية ٩ إلى سورة الناس) · ١٥ مقاطع متتالية' in o240[0][1] and any('جزء عمّ' in o[1] and '٣٧' in o[1] for o in opts) and any('الحزب ٥٧' in o[1] for o in opts),{'n':len(opts),'rub240':o240})
    await pg.select_option('#liveWhat','unit:rub:240'); await pg.wait_for_timeout(600); parts=await pg.evaluate("[...document.querySelectorAll('.sard-parts li')].map(l=>l.textContent)")
    await pg.locator('#liveStart').click(); await pg.wait_for_timeout(2500); first=await pg.evaluate(LIVE); steps=[]
    for i in range(15):
        await pg.locator('#liveDone').click(force=True); await pg.wait_for_timeout(3200); steps.append(await pg.evaluate(LIVE))
    mid=steps[:14]; last=steps[14]
    check('choosing the quarter lists its fifteen parts in order before the sitting starts',len(parts)==15 and parts[0]=='سورة العاديات · الآيات ٩–١١' and parts[1]=='سورة القارعة' and parts[14]=='سورة الناس',parts[:3])
    check('the sitting starts with the part of Al-Adiyat where the quarter begins, and says what comes next',first['phase']=='recording' and first['active'] and 'المقطع ١ من ١٥: سورة العاديات · الآيات ٩–١١' in first['now'] and 'التالي: سورة القارعة' in first['done'],first)
    check('each «انتهى هذا المقطع» saves a recording and starts the next at once — no judgement between the parts of one sitting',[x['subs'] for x in mid]==list(range(1,15)) and all(x['phase']=='recording' and x['active'] and not x['box'] for x in mid) and 'المقطع ١٥ من ١٥: سورة الناس' in mid[13]['now'] and 'انتهى السرد، أحكم الآن' in mid[13]['done'],{'subs':[x['subs'] for x in mid],'last':mid[13]['now']})
    t=await pg.evaluate("(()=>{const s=state.events.filter(e=>e.type==='submission');return {n:s.length,sessions:[...new Set(s.map(e=>e.payload.sard?.session))].length,parts:s.map(e=>e.payload.sard?.part),witnessed:s.every(e=>e.payload.witnessed===true),purposes:[...new Set(s.slice(1).map(e=>e.payload.purpose))],first:[s[0].payload.purpose,s[0].payload.surah,s[0].payload.fromAyah,s[0].payload.toAyah],audio:s.every(e=>!!e.payload.audio)}})()"); w0=await pg.evaluate(U+"('rub:240')")
    check('after the last part: fifteen recordings of one session, each a direct recital with its place in the sard; one judgement box; the sard waits for the judgement',last['phase']=='sard-judge' and last['box'] and t['n']==15 and t['sessions']==1 and t['parts']==list(range(15)) and t['witnessed'] and t['audio'] and t['purposes']==['surah-recital'] and t['first']==['sard','العاديات',9,11] and w0=={'est':False,'waiting':True,'n':15},{**t,'unit':w0,'phase':last['phase']})
    box=pg.locator('[data-judge-box]').first; await box.locator('[data-judge-source]').select_option('family'); await box.locator('[data-judgement="by-heart"]').first.click(); await pg.wait_for_timeout(9000)
    j=await pg.evaluate("(()=>{const s=state.events.filter(e=>e.type==='submission'),r=s.map(e=>witnessReview(e.id));return {reviews:r.filter(x=>x&&x.payload.familyJudgement==='by-heart'&&x.payload.criteria.recall===3).length,done:document.querySelector('#sardDone')?.innerText||'',held:completedSurahs().map(c=>[c.surah.id,c.status,c.memory.level])}})()"); w1=await pg.evaluate(U+"('rub:240')"); h60=await pg.evaluate(U+"('hizb:60')")
    check('one «سمّعها من حفظه» is written on all fifteen: «ثبت سرد الربع ٤ من الحزب ٦٠»; the hizb is not recited by its quarter',j['reviews']==15 and 'ثبت سرد الربع ٤ من الحزب ٦٠' in j['done'] and w1['est'] and not h60['est'],{'reviews':j['reviews'],'done':j['done'],'unit':w1,'hizb':h60})
    check('the fourteen whole surahs of the sitting are established by it (Al-Adiyat, recited in part, is not)',[x[0] for x in j['held']]==list(range(101,115)) and all(x[1]=='memorized' and x[2]=='established' for x in j['held']),j['held'][:3])
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1500); c=await pg.evaluate("({text:document.querySelector('#sardCard')?.innerText||'',done:[...document.querySelectorAll('#sardCard li.done')].map(l=>l.dataset.sard),rows:document.querySelectorAll('#sardCard li').length})")
    check('the adults see «السرد»: «جزء عمّ: سُرد منه ربع واحد من ثمانية», the quarter ticked with its day; the juz\' is not counted memorized',c['done']==['rub:240'] and c['rows']==22 and 'جزء عمّ: سُرد منه ربع واحد من ثمانية' in c['text'] and 'جزء تبارك: لم يُسرد منه شيء بعد' in c['text'] and 'يُعدّ الجزء محفوظًا حين يُسرد كاملًا' in c['text'],{'done':c['done'],'rows':c['rows'],'text':c['text'][:160]})
    # a sitting that stops
    await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1200); await pg.locator('#liveAgain').click() if await pg.locator('#liveAgain').count() else None; await pg.wait_for_timeout(500)
    await pg.select_option('#liveWhat','unit:rub:239'); await pg.locator('#liveStart').click(); await pg.wait_for_timeout(2500)
    for i in range(2):
        await pg.locator('#liveDone').click(force=True); await pg.wait_for_timeout(3200)
    await pg.locator('#liveCancel').click(); await pg.wait_for_timeout(2500); s=await pg.evaluate("({phase:document.querySelector('#liveCard')?.dataset.livePhase,toast:document.querySelector('#toast').textContent,subs:state.events.filter(e=>e.type==='submission').length,active:!!recordingManager?.active,draft:recordingDrafts.has(state.activeStudentId)})"); w2=await pg.evaluate(U+"('rub:239')")
    check('«أوقف السرد» after two of seven parts: the two recordings stay as recordings; there is no sard, and nothing waits as one',s['phase']=='idle' and s['subs']==17 and not s['active'] and not s['draft'] and 'ولا يُحسب سردًا' in s['toast'] and w2=={'est':False,'waiting':False,'n':7},{**s,'unit':w2})
    # help in the sitting
    await pg.select_option('#liveWhat','unit:rub:226'); await pg.locator('#liveStart').click(); await pg.wait_for_timeout(2500); one=await pg.evaluate(LIVE); await pg.locator('#liveDone').click(force=True); await pg.wait_for_timeout(3500)
    box=pg.locator('[data-judge-box]').first; await box.locator('[data-judgement="little-help"]').first.click(); await pg.wait_for_timeout(2500); w3=await pg.evaluate(U+"('rub:226')"); nn=await pg.evaluate("document.querySelector('#sardNot')?.innerText||''")
    check('a quarter that is one surah (Al-Qalam) is a sitting of one part; «بمساعدة قليلة» does not establish it, and the page says so',one['done'].startswith('■ انتهى السرد') and 'المقطع ١ من ١: سورة القلم' in one['now'] and w3=={'est':False,'waiting':False,'n':1} and 'لم يثبت السرد' in nn,{'now':one['now'],'unit':w3,'note':nn})
    await to_child(pg); await child_home(pg,more=False); g=await pg.evaluate("document.querySelector('.garden-sard')?.innerText||''")
    check('the child reads in her garden: «سردتَ في جلسة واحدة: الربع ٤ من الحزب ٦٠»','سردتَ في جلسة واحدة: الربع ٤ من الحزب ٦٠' in g,g)
    if logs: print('LOGS',logs[:6])
    await a.close()
# Build 13 (11 Nov 2026): «أكمل من هنا»; «عرض الأسبوع» — the week's lessons joined in one sitting; and the owner's decision «السورة كاملة فقط» for the
# voice mushaf, with the approved portions kept aside. (The gap before the second recital is in the flow of build 8.)
SEED_LESSON="""async(o)=>{const kid=state.activeStudentId,s=surahs.find(x=>x.id===o.surah),e={id:crypto.randomUUID().replace(/-/g,''),type:'submission',studentId:kid,createdAt:o.at||o.day+'T08:00:00.000Z',payload:{surah:s.name,fromAyah:o.from,toAyah:o.to,range:'الآيات '+fmt(o.from)+'–'+fmt(o.to),kind:'memorization',note:'',audio:'data:audio/webm;base64,AAAA',studyDay:o.day,study:RQMushaf.plan(mushaf,s.id,o.from,o.to,'pages2')}};RQ.validateEvent(e);await RQStorage.change(db,st=>({next:{...st,events:RQ.sortEvents([...st.events,e])}}),{view:true});return e.id;}"""
async def f_b13(p):
    a,pg,logs=await open_ctx(p,'B13','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); kid=await pg.evaluate(SET_KID,{'age':9,'name':'سلمان'})
    await pg.evaluate(SEED_ASSIGN,{'surah':'الملك','fromAyah':1,'toAyah':30,'range':'الآيات ١–٣٠'}); await relogin(pg,'base')
    ok=await record_lesson(pg,'base'); les=await pg.evaluate("(()=>{const e=state.events.find(e=>e.type==='submission');return {id:e.id,from:e.payload.fromAyah,to:e.payload.toAyah}})()")
    W="(()=>{const w=weekShow();return {days:w.days,due:w.due,last:w.last,id:w.unit?.id||null,segs:(w.unit?.segments||[]).map(g=>[g.surah,g.from,g.to])}})()"
    # the voice mushaf is of surahs: an approved portion waits aside
    await family_judge(pg,'base',les['id'],'by-heart'); await heard(pg,les["id"]); await pg.locator(f'[data-family-judge="{les["id"]}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1800)
    v=await pg.evaluate(f"(()=>{{const c=RQVoiceMushaf.collection(state,state.activeStudentId,mushaf),m=c.surahs.find(x=>x.id===67);return {{voice:RQ.latestReview(state,'{les['id']}').payload.voiceMushaf,whole:c.whole,waiting:c.waiting,clips:m.clips.length,portions:m.portions.map(x=>[x.from,x.to,x.tier])}}}})()")
    await pg.evaluate("location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1300)
    m=await pg.evaluate("({sel:document.querySelector('#voiceMushafSurah').selectedOptions[0].textContent,state:document.querySelector('#voiceSurahState').innerText,count:document.querySelector('#voiceCount').innerText,tracks:document.querySelectorAll('[data-voice-track]').length,open:document.querySelector('#voicePortions')?.open,sum:document.querySelector('#voicePortions summary')?.innerText||'',n:document.querySelectorAll('#voicePortions [data-voice-version]').length})")
    await pg.locator('#voicePortions [data-voice-version]').first.click(); await pg.wait_for_timeout(2500); pl=await pg.evaluate("({status:document.querySelector('#voiceMushafStatus').textContent,src:(document.querySelector('#voiceMushafPlayer').getAttribute('src')||'').slice(0,5)})"); await pg.evaluate("stopAllMedia(true)")
    check('«السورة كاملة فقط»: the lesson of Al-Mulk judged «صحيحة بلا أخطاء» is approved and kept, and is not of the mushaf: no surah in it, one portion waiting',ok and v['voice']=='approved-recording' and v['whole']==0 and v['waiting']==1 and v['clips']==0 and v['portions']==[[les['from'],les['to'],'family']],v)
    check('«مصحفي بصوتي» opens on Al-Mulk: «لم تدخل مصحفك بعد… حين تسجّلها كاملة»; «مقاطع معتمدة تنتظر تسجيل السورة كاملة (١)» is open and the portion plays','الملك' in m['sel'] and 'مقاطع تنتظر' in m['sel'] and 'لم تدخل مصحفك بعد' in m['state'] and 'كاملة في تسجيل واحد' in m['state'] and 'يبدأ مصحفك بأول سورة كاملة' in m['count'] and m['tracks']==0 and m['open'] and 'تنتظر تسجيل السورة كاملة (١)' in m['sum'] and m['n']==1 and 'تستمع' in pl['status'] and pl['src'] in ('blob:','data:'),{**m,**pl})
    # a whole surah, recited and judged correct, enters
    await to_child(pg); ctx,okp=await prior_recite(pg,114); rid=await pg.evaluate("state.events.filter(e=>e.type==='submission').at(-1).id"); await family_judge(pg,'base',rid,'by-heart'); await heard(pg,rid); await pg.locator(f'[data-family-judge="{rid}"][data-recitation="correct"]').first.click(); await pg.wait_for_timeout(1800)
    await pg.evaluate("voiceMushafSurah=null;location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1300)
    m2=await pg.evaluate("({sel:document.querySelector('#voiceMushafSurah').selectedOptions[0].textContent,state:document.querySelector('#voiceSurahState').innerText,count:document.querySelector('#voiceCount').innerText,tiers:document.querySelector('.voice-tiers')?.innerText||'',track:document.querySelector('[data-voice-track]')?.innerText||'',mulk:[...document.querySelectorAll('#voiceMushafSurah option')].find(o=>o.value==='67').textContent,whole:RQVoiceMushaf.collection(state,state.activeStudentId,mushaf).whole})")
    check('An-Nas recited whole and judged correct enters: «الناس ✓», «في مصحفك سورة واحدة», «سورة واحدة اعتمدها الأهل»; Al-Mulk still waits',okp and m2['whole']==1 and m2['sel']=='الناس ✓' and 'هذه السورة في مصحفك بصوتك' in m2['state'] and 'في مصحفك سورة واحدة' in m2['count'] and 'سورة واحدة اعتمدها الأهل' in m2['tiers'] and 'سورة الناس كاملة' in m2['track'] and 'مقاطع تنتظر' in m2['mulk'],m2)
    await to_child(pg); await child_home(pg); sm=await pg.evaluate("document.querySelector('.voice-mushaf-intro')?.textContent||''"); check('the child reads on his home: «في مصحفك بصوتك سورة واحدة»','في مصحفك بصوتك سورة واحدة' in sm,sm)
    # «أكمل من هنا»
    await pg.evaluate("location.hash='#activities'"); await pg.wait_for_timeout(1300); await pg.evaluate("document.querySelector('.activity-picker').open=true"); await pg.locator('[data-activity-mode=continue]').click(); await pg.wait_for_timeout(900)
    q=await pg.evaluate("({title:document.querySelector('.activity-intro h1').innerText,mode:document.querySelector('#sayGame')?.dataset.sayMode,count:document.querySelector('#sayGame .muted')?.innerText||'',prompt:document.querySelector('#sayGame .similar-text')?.innerText||'',answer:!!document.querySelector('.say-answer'),n:sayGame.items.length})")
    await pg.locator('#sayReveal').click(); await pg.wait_for_timeout(500); an=await pg.evaluate("({head:document.querySelector('.say-answer .muted')?.innerText||'',next:[...document.querySelectorAll('.say-answer .similar-diff')].map(x=>x.innerText).length})"); subs0=await pg.evaluate("state.events.length")
    for i in range(q['n']):
        if await pg.locator('#sayReveal').count(): await pg.locator('#sayReveal').click(); await pg.wait_for_timeout(300)
        await pg.locator('[data-say=right]').click(); await pg.wait_for_timeout(400)
    end=await pg.evaluate("({text:document.querySelector('#sayGame')?.innerText||'',events:state.events.length})")
    check('«أكمل من هنا»: an ayah from what he recorded, without the name of its surah; he says what follows, then the answer names the surah and shows the next ayat',q['title']=='أكمل من هنا' and q['mode']=='continue' and q['n']>=1 and len(q['prompt'])>8 and 'سورة' not in q['prompt'] and not q['answer'] and ('سورة الملك، بعد الآية' in an['head'] or 'سورة الناس، بعد الآية' in an['head']) and 1<=an['next']<=3,{**q,**an})
    check('the round ends «قلتها كلها من حفظك»; it is practice of the tongue: nothing is recorded or judged','قلتها كلها من حفظك' in end['text'] and end['events']==subs0,end)
    # «عرض الأسبوع»: three earlier days of Al-Qalam and today's lesson of Al-Mulk
    await to_adult(pg,'base'); w0=await pg.evaluate(W)
    for day,fr,to in (('2026-10-17',1,9),('2026-10-18',10,20),('2026-10-19',21,33)): await pg.evaluate(SEED_LESSON,{'surah':68,'from':fr,'to':to,'day':day})
    await relogin(pg,'base'); await to_adult(pg,'base'); w1=await pg.evaluate(W); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1300); await pg.evaluate("render()"); await pg.wait_for_timeout(600); due=await pg.evaluate("document.querySelector('#weekDue')?.innerText||''")
    check('one day of lessons: no show is due; four days: «حان عرض الأسبوع», Al-Mulk then Al-Qalam in the order of the mushaf, each part within one recording',w0['days']==1 and not w0['due'] and w1['days']==4 and w1['due'] and w1['id']=='week:20261020' and w1['segs'][0]==[67,les['from'],les['to']] and w1['segs'][1][:2]==[68,1] and w1['segs'][-1][2]==33 and 'حان عرض الأسبوع لـسلمان' in due and '٤ أيام' in due,{'before':w0,'after':w1,'due':due})
    await to_child(pg); await child_home(pg,more=False); cw=await pg.evaluate("document.querySelector('#sessionWeek')?.innerText||''"); await to_adult(pg,'base')
    await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1300); opt=await pg.evaluate("[...document.querySelectorAll('#liveWhat option')].filter(o=>o.value.startsWith('unit:week:')).map(o=>[o.value,o.textContent])")
    await pg.select_option('#liveWhat','unit:week:20261020'); await pg.wait_for_timeout(600); parts=await pg.evaluate("[...document.querySelectorAll('.sard-parts li')].map(l=>l.textContent)"); n=len(w1['segs']); n0=await pg.evaluate("state.events.filter(e=>e.type==='submission').length")
    await pg.locator('#liveStart').click(); await pg.wait_for_timeout(2500); now=await pg.evaluate("document.querySelector('#liveNow')?.innerText||''")
    for i in range(n):
        await pg.locator('#liveDone').click(force=True); await pg.wait_for_timeout(3200)
    t=await pg.evaluate(f"(()=>{{const s=state.events.filter(e=>e.type==='submission'&&e.payload.sard);return {{phase:document.querySelector('#liveCard')?.dataset.livePhase,n:s.length,units:[...new Set(s.map(e=>e.payload.sard.unit))],sessions:[...new Set(s.map(e=>e.payload.sard.session))].length,witnessed:s.every(e=>e.payload.witnessed===true),ranges:s.map(e=>[e.payload.surah,e.payload.fromAyah,e.payload.toAyah]),head:document.querySelector('#liveCard .quiet-success')?.innerText||''}}}})()")
    check('the child reads «حان عرض الأسبوع» on his session card; «تسميع مباشر» offers «عرض الأسبوع… دروس ٤ أيام» and lists its parts','حان عرض الأسبوع' in cw and len(opt)==1 and 'عرض الأسبوع: جديده الذي لم يُعرض، متصلًا في جلسة واحدة · دروس ٤ أيام' in opt[0][1] and len(parts)==n and 'سورة الملك' in parts[0] and 'سورة القلم' in parts[1],{'child':cw,'opt':opt,'parts':parts})
    check('the show is one sitting: its parts recorded one after another, each a direct recital marked with the week',('عرض جديد الأسبوع' in now and 'المقطع ١ من' in now) and t['phase']=='sard-judge' and t['n']==n and t['units']==['week:20261020'] and t['sessions']==1 and t['witnessed'] and [x[0] for x in t['ranges']]==['الملك']+['القلم']*(n-1) and 'سُجّل عرض جديد الأسبوع' in t['head'],{'now':now,**t})
    box=pg.locator('[data-judge-box]').first; await box.locator('[data-judge-source]').select_option('family'); await box.locator('[data-judgement="by-heart"]').first.click(); await pg.wait_for_timeout(2500+900*n)
    d=await pg.evaluate("document.querySelector('#sardDone')?.innerText||''"); w2=await pg.evaluate(W); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1300); due2=await pg.locator('#weekDue').count()
    check('one «سمّعها من حفظه» on the whole show: «ثبت عرض جديد الأسبوع»; the week is closed — nothing is due and nothing is asked again','ثبت عرض جديد الأسبوع' in d and w2['id'] is None and not w2['due'] and w2['last']=='2026-10-20' and due2==0,{'done':d,'week':w2})
    await to_child(pg); await child_home(pg,more=False); cw2=await pg.locator('#sessionWeek').count(); check('the child\'s card no longer asks for the show',cw2==0,cw2)
    if logs: print('LOGS',logs[:6])
    await a.close()
# Build 14 (11 Nov 2026): the findings of the adversarial review of build 13, in the app itself: the child's saves cannot claim a witness; «أكمل من هنا»
# waits for the adults' word on a prior recital; «عرض الأسبوع» closes by what was shown, not by the day; a file that claims a witness says so at import.
async def f_b14(p):
    a,pg,logs=await open_ctx(p,'B14','base',advanced=False); await login(pg,'base'); await to_adult(pg,'base'); kid=await pg.evaluate(SET_KID,{'age':9,'name':'سلمان'}); await relogin(pg,'base'); await to_child(pg)
    ctx,okp=await prior_recite(pg,114); rid=await pg.evaluate("state.events.filter(e=>e.type==='submission').at(-1).id")
    CONT="(async()=>{location.hash='#activities';await new Promise(r=>setTimeout(r,1200));document.querySelector('.activity-picker').open=true;document.querySelector('[data-activity-mode=continue]').click();await new Promise(r=>setTimeout(r,800));return {n:(typeof sayGame!=='undefined'&&sayGame?sayGame.items.length:0),empty:document.querySelector('.empty')?.innerText||'',nas:(typeof sayGame!=='undefined'&&sayGame?sayGame.items:[]).some(i=>i.answer.includes('سورة الناس'))}})()"
    c0=await pg.evaluate(CONT)
    check('N-A68: An-Nas recited by «أحفظها من قبل» and not yet judged supplies nothing to «أكمل من هنا»',okp and ctx['origin']=='prior' and c0['n']==0 and 'بعد أن يقول من يسمعك' in c0['empty'],c0)
    g=await pg.evaluate("""async()=>{const kid=state.activeStudentId,u={unit:'week:20261020',session:'a'.repeat(32),part:0,of:1},mk=x=>({id:crypto.randomUUID().replace(/-/g,''),type:'submission',studentId:kid,createdAt:new Date().toISOString(),payload:{surah:'الإخلاص',fromAyah:1,toAyah:4,range:'الآيات ١–٤',kind:'memorization',note:'',audio:'data:audio/webm;base64,AAAA',studyDay:localDay(),study:RQMushaf.plan(mushaf,112,1,4,'pages2'),...x}}),out={child:isChildView()};
      for(const [k,x] of [['witnessed',{witnessed:true}],['sard',{witnessed:true,purpose:'surah-recital',study:RQMushaf.plan(mushaf,112,1,4,'surah'),retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},sard:u}],['plain',{}]]){const e=mk(x);try{RQ.validateEvent(e);await update(st=>({...st,events:RQ.sortEvents([...st.events,e])}));out[k]='saved'}catch(err){out[k]=err.message}}
      return {...out,claims:state.events.filter(e=>e.payload?.witnessed||e.payload?.sard).length,ikhlas:state.events.filter(e=>e.type==='submission'&&e.payload.surah==='الإخلاص').length}}""")
    check('N-A62: in the child\'s space a save that claims «سمّع أمام شخص», alone or as a part of a sard, is refused — «يُسجَّل من مساحة الكبار» — and his ordinary lesson is saved',g['child'] and 'مساحة الكبار' in g['witnessed'] and 'مساحة الكبار' in g['sard'] and g['plain']=='saved' and g['claims']==0 and g['ikhlas']==1,g)
    await family_judge(pg,'base',rid,'by-heart'); await to_child(pg); await child_home(pg); c1=await pg.evaluate(CONT)
    check('once the family says «سمّعها من حفظه», An-Nas is asked from',c1['n']>=1 and c1['nas'],c1)
    # «عرض الأسبوع» by coverage
    W="(()=>{const w=weekShow();return {days:w.days,due:w.due,overdue:w.overdue,last:w.last,id:w.unit?.id||null,segs:(w.unit?.segments||[]).map(g=>[g.surah,g.from,g.to])}})()"
    await to_adult(pg,'base')
    for su,day,fr,to in ((67,'2026-10-05',1,5),(68,'2026-10-18',1,9),(68,'2026-10-19',10,20)): await pg.evaluate(SEED_LESSON,{'surah':su,'from':fr,'to':to,'day':day})
    await relogin(pg,'base'); await to_adult(pg,'base'); w1=await pg.evaluate(W)
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1300); await pg.evaluate("render()"); await pg.wait_for_timeout(600); due=await pg.evaluate("document.querySelector('#weekDue')?.innerText||''")
    await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1300); opt=await pg.evaluate("[...document.querySelectorAll('#liveWhat option')].filter(o=>o.value.startsWith('unit:week:')).map(o=>o.textContent)")
    check('N-A69-B13-02: a lesson fifteen days old that was never shown is still due — «ومنها ما مضى عليه أسبوع» — with the newer ones, in the order of the mushaf',w1['segs']==[[67,1,5],[68,1,20],[112,1,4]] and w1['days']==4 and w1['due'] and w1['overdue'] and 'حان عرض الأسبوع' in due and 'دروس ٤ أيام' in due and 'ومنها ما مضى عليه أسبوع' in due and len(opt)==1 and 'جديده الذي لم يُعرض' in opt[0] and 'دروس ٤ أيام' in opt[0],{'week':w1,'due':due,'opt':opt})
    await pg.select_option('#liveWhat','unit:week:20261020'); await pg.wait_for_timeout(600); n=len(w1['segs']); await pg.locator('#liveStart').click(); await pg.wait_for_timeout(2500)
    for i in range(n):
        await pg.locator('#liveDone').click(force=True); await pg.wait_for_timeout(3200)
    box=pg.locator('[data-judge-box]').first; await box.locator('[data-judge-source]').select_option('family'); await box.locator('[data-judgement="by-heart"]').first.click(); await pg.wait_for_timeout(2500+900*n)
    d=await pg.evaluate("document.querySelector('#sardDone')?.innerText||''"); w2=await pg.evaluate(W)
    check('build 16: all that was due — Al-Mulk, Al-Qalam, Al-Ikhlas — shown in one sitting of three parts and judged «من حفظه»: nothing is left',n==3 and 'ثبت عرض' in d and w2['id'] is None and not w2['due'] and w2['last']=='2026-10-20',{'done':d,'after':w2})
    await pg.evaluate(SEED_LESSON,{'surah':68,'from':21,'to':33,'day':'2026-10-20','at':'2026-10-20T15:00:00.000Z'}); await relogin(pg,'base'); await to_adult(pg,'base'); w3=await pg.evaluate(W)
    check('N-A69-B13-01: a lesson recorded later the same day, after the show, stays to be shown — the day closes nothing, and the show stands for what it held',w3['segs']==[[68,21,33]] and w3['days']==1 and not w3['due'] and w3['last']=='2026-10-20',w3)
    await pg.evaluate(SEED_LESSON,{'surah':78,'from':1,'to':5,'day':'2026-10-19','at':'2026-10-19T07:00:00.000Z'}); await relogin(pg,'base'); await to_adult(pg,'base'); w4=await pg.evaluate(W)
    check('N-A69-B15-02: a lesson that arrives afterwards but was recorded before the show (another device): the show did not hold all that was due, so all of it is due again, joined',w4['segs']==[[67,1,5],[68,1,33],[78,1,5],[112,1,4]] and w4['days']==4 and w4['due'],w4)
    # a file that brings a claim of a witness says so before the adults accept it
    im=await pg.evaluate("""async()=>{const kid=state.activeStudentId,e={id:crypto.randomUUID().replace(/-/g,''),type:'submission',studentId:kid,createdAt:'2026-10-19T10:00:00.000Z',payload:{surah:'الفلق',fromAyah:1,toAyah:5,range:'الآيات ١–٥',kind:'memorization',note:'',audio:'data:audio/webm;base64,AAAA',purpose:'surah-recital',study:RQMushaf.plan(mushaf,113,1,5,'surah'),retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null},witnessed:true}};RQ.validateEvent(e);
      const pack=RQ.buildPack({...state,events:[e]},'backup',null,crypto.randomUUID().replace(/-/g,''),new Date().toISOString());try{await previewImport(pack)}catch(err){return {err:err.message}}
      const d=document.querySelector('#importDialog'),out={open:d.open,note:d.querySelector('#importWitnessed')?.innerText||'',text:d.innerText.slice(0,200)};document.querySelector('#cancelImport').click();return out}""")
    check('N-A62 at import: the preview of a file with a new recording that claims a direct recital says «يقول إنه تسميع مباشر أمام شخص… لا يُتحقق منه هنا»',im.get('open') and 'تسميع مباشر أمام شخص' in im.get('note','') and 'لا يُتحقق منه هنا' in im.get('note',''),im)
    if logs: print('LOGS',logs[:6])
    await a.close()
# Build 15 (11 Nov 2026): the recheck of build 14. In the app itself: a backup that brings a recording claiming a direct recital says so in the preview of
# the restore, before the adults accept anything; a backup without one says nothing of it.
async def f_b15(p):
    a,pg,logs=await open_ctx(p,'B15a','base'); await login(pg,'base'); await to_adult(pg,'base'); kid=await pg.evaluate(SET_KID,{'age':8,'name':'زيد'}); await relogin(pg,'base'); await to_adult(pg,'base')
    await pg.evaluate("location.hash='#live'"); await pg.wait_for_timeout(1300); first=await pg.evaluate("document.querySelector('#liveWhat option')?.value||''")
    await pg.locator('#liveStart').click(); await pg.wait_for_timeout(3000); await pg.locator('#liveDone').click(); await pg.wait_for_timeout(3500)
    box=pg.locator('[data-judge-box]').first; await box.locator('[data-judge-source]').select_option('family'); await box.locator('[data-judgement="by-heart"]').first.click(); await pg.wait_for_timeout(2200)
    src=await pg.evaluate("({claims:state.events.filter(e=>e.type==='submission'&&e.payload.witnessed===true).map(e=>[e.payload.surah,e.payload.fromAyah,e.payload.toAyah]),reviews:state.events.filter(e=>e.type==='review').length})")
    f=await ui_export(pg,A13+'b15.rqbackup'); await a.close()
    b,pb,lb=await open_ctx(p,'B15b','base2'); await ui_open_restore(pb,f); err=await wait_preview(pb)
    v=await pb.evaluate("({note:document.querySelector('#restoreWitnessed')?.innerText||'',adopt:!!document.querySelector('#adoptFamilyJudgements'),text:document.querySelector('#importDialog').innerText.slice(0,160)})")
    check('a direct recital recorded from «تسميع مباشر» on one install, judged «من حفظه», and carried in a backup',len(src['claims'])==1 and src['reviews']==1 and first.startswith(('recital:','lesson','prior:')),{**src,'first':first})
    check('N-A62-R14-01: the preview of the restore on another install says «في النسخة ١ من التسجيلات الجديدة يقول إنه تسميع مباشر أمام شخص… لا يُتحقق منه هنا», beside the choice to adopt the family\'s judgements',not err and 'في النسخة ١ من التسجيلات الجديدة يقول إنه تسميع مباشر أمام شخص' in v['note'] and 'لا يُتحقق منه هنا' in v['note'] and v['adopt'],{'err':err,**v})
    await pb.locator('#cancelLearningRestore').click(); await pb.wait_for_timeout(800); kept=await pb.evaluate("state.events.filter(e=>e.payload?.witnessed===true).length")
    check('cancelled: nothing of it entered',kept==0,kept)
    await b.close()
    c,pc,lc=await open_ctx(p,'B15c','base'); ok=await record_lesson(pc,'base'); f2=await ui_export(pc,A13+'b15plain.rqbackup'); await c.close()
    d,pd,ld=await open_ctx(p,'B15d','base2'); await ui_open_restore(pd,f2); err2=await wait_preview(pd); n=await pd.locator('#restoreWitnessed').count(); await pd.locator('#cancelLearningRestore').click()
    check('a backup of an ordinary lesson says nothing of a direct recital',ok and not err2 and n==0,{'err':err2,'note':n})
    if logs or lb: print('LOGS',(logs+lb)[:6])
    await d.close()
# Build 18 (fresh review): a year of use for three children read back through a real sign-in. Time budgets at normal CPU on the test machine (about
# 2.5 times what build 18 measured; build 17 took 7.5–8 s to sign in and up to 3 s to draw the child's home on the same data), the child's single start
# action, the compact follow log, a family judgement shown as the family's, the 48 surahs, the backup ceiling warning, and no content-policy violation.
REPO=os.environ.get('RQ_REPO','/home/claude/rafiq/rafiq-quran-0.35-complete/work/development')
YEAR_GEN=open(REPO+'/tests/independent/1.0-fresh-review/gen.js').read()
RENDER_COLD="(h=>{location.hash=h;const t=performance.now();render();return Math.round(performance.now()-t)})"
async def f_b18(p):
    a,pg,logs=await open_ctx(p,'B18','base'); await login(pg,'base'); await to_adult(pg,'base')
    await pg.evaluate(SET_KID,{'age':10,'name':'أ'}); await add_student(pg,'ب'); await add_student(pg,'ج')
    g=await pg.evaluate(YEAR_GEN,{'days':330,'end':'2026-10-20T00:00:00Z','reviews':12})
    name,pw=ACC['base']; await pg.reload(); await pg.get_by_text(name).first.wait_for(timeout=60000)
    await pg.get_by_text(name).first.click(); await pg.locator('input[name=password]').first.fill(pw); await keep_open(pg,False)
    t=datetime.datetime.now(); await pg.get_by_text('دخول',exact=True).first.click(); await pg.wait_for_function("typeof ready!=='undefined'&&ready===true",timeout=120000)
    login_ms=int((datetime.datetime.now()-t).total_seconds()*1000)
    await pg.evaluate("window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI))")
    n=await pg.evaluate("state.events.length")
    check('a year of three children: the generator wrote every record, and they all came back after signing in',g['bad']==0 and g['made']>=20000 and n==g['made'],{**{k:g[k] for k in ('made','bad','kids','insertMs')},'loaded':n})
    check('signing in on a year of records takes under 5 s (build 17: 7.5–8 s)',login_ms<5000,login_ms)
    await to_adult(pg,'base'); home=await pg.evaluate(RENDER_COLD,'#home'); await pg.wait_for_timeout(1200); home2=await pg.evaluate(RENDER_COLD,'#home')
    fol=await pg.evaluate(RENDER_COLD,'#follow'); await pg.wait_for_timeout(1500); fol2=await pg.evaluate(RENDER_COLD,'#follow'); await pg.wait_for_timeout(600)
    f=await pg.evaluate("({h:document.querySelector('#main').scrollHeight,rows:document.querySelectorAll('details.review-row').length,open:document.querySelectorAll('details.review-row[open]').length,waiting:document.querySelectorAll('article.review.unreviewed').length,cycle:[...document.querySelectorAll('#main details')].filter(d=>d.querySelector('summary')?.textContent.includes('دورة السور ومدة اليوم')).map(d=>d.open),more:!!document.querySelector('#followMore')})")
    check('the adults\' home and the follow page draw in time: home under 300 ms, follow under 1.5 s on the first visit and 600 ms after',home<300 and home2<300 and fol<1500 and fol2<600,{'home':[home,home2],'follow':[fol,fol2]})
    check('the follow log is compact: thirty judged recordings as closed rows, older ones on a tap; «دورة السور ومدة اليوم» closed; the page under 9,000 px on a phone (was about 37,000 px after six weeks)',f['rows']==30 and f['open']==0 and f['more'] and f['cycle']==[False] and f['h']<9000,f)
    await pg.evaluate("document.querySelector('details.review-row summary').click()"); await pg.wait_for_timeout(400); await pg.evaluate("render()"); await pg.wait_for_timeout(400)
    kept=await pg.evaluate("document.querySelectorAll('details.review-row[open]').length")
    check('a row the adult opened stays open when the page is drawn again',kept==1,kept)
    await pg.evaluate("RQBackupStream.WARN_EVENTS=Math.min(RQBackupStream.WARN_EVENTS,state.events.length)"); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1200)
    warn=await pg.evaluate("document.querySelector('#backupCeiling')?.innerText||''")
    await pg.evaluate("location.hash='#transfer'"); await pg.wait_for_timeout(1500); await pg.select_option('#exportKind','backup'); await pg.wait_for_timeout(500); warn2=await pg.evaluate("document.querySelector('#exportSelection #backupCeiling')?.innerText||''")
    await pg.evaluate("RQBackupStream.WARN_EVENTS=80000"); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000); none=await pg.evaluate("!document.querySelector('#backupCeiling')")
    check('the backup ceiling: from 80% the adults\' home and the backup card say so with the numbers (shown here by lowering the threshold); below it nothing',('تقترب' in warn and '١٠٠٬٠٠٠' in warn and 'احفظ نسخة الآن' in warn) and 'تقترب' in warn2 and none,{'home':warn[:160],'card':warn2[:80],'none':none})
    await to_child(pg); ch=await pg.evaluate(RENDER_COLD,'#home'); await pg.wait_for_timeout(1500); ch2=await pg.evaluate(RENDER_COLD,'#home'); await pg.wait_for_timeout(800)
    check('the child\'s home draws in time: under 1 s on the first visit and 600 ms after (build 17: 1.1–3 s)',ch<1000 and ch2<600,[ch,ch2])
    s=await pg.evaluate("(()=>{const n=sessionSteps().next;return {next:n&&n.key,primary:document.querySelectorAll('#sessionNext').length,lessonLink:document.querySelectorAll('.child-task a[href=\"#lesson\"]').length,via:document.querySelector('#lessonViaSession')?.innerText||'',h2:document.querySelector('.child-latest h2')?.innerText||'',h3:document.querySelector('.child-latest .gentle-feedback h3')?.innerText||'',teacher:document.querySelector('.child-latest')?.innerText.includes('رسالة معلمي')}})()")
    check('one start action: the session leads with a review, so the lesson card offers no second way in and says where the lesson starts',s['next'] in ('prev','cycle','recital','second') and s['primary']==1 and s['lessonLink']==0 and 'جلسة اليوم' in s['via'],s)
    check('a judgement the family entered is shown to the child as the family\'s: «وصلتك رسالة من أهلك» and «رسالة أهلي», never «رسالة معلمي»',s['h2']=='وصلتك رسالة من أهلك' and s['h3']=='رسالة أهلي' and not s['teacher'],s)
    await pg.evaluate("location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1500); vm=await pg.evaluate("document.querySelector('#voiceCount')?.innerText||''")
    check('«مصحفي بصوتي» counts the 48 surahs of the two juz\'',('الثماني والأربعين' in vm) and ('السبع' not in vm),vm)
    await to_adult(pg,'base'); await add_student(pg,'د'); await pg.evaluate("switchStudent(state.students.find(p=>p.name==='د').id)"); await pg.wait_for_timeout(900)
    await to_child(pg); await child_home(pg,more=False)
    s2=await pg.evaluate("(()=>{const n=sessionSteps().next;return {next:n&&n.key,link:document.querySelector('.child-task a[href=\"#lesson\"]')?.innerText||'',via:!!document.querySelector('#lessonViaSession'),start:document.querySelector('#sessionNext')?.innerText||''}})()")
    # build 27 (review of build 26, U1): one way in — «أبدأ درسي» in «جلسة اليوم»; the lesson card no longer repeats it
    check('a child whose session starts with the new lesson has one way in: «أبدأ درسي» in «جلسة اليوم», no second start on the lesson card',s2['next']=='new' and 'أبدأ درسي' in s2['start'] and s2['link']=='' and not s2['via'],s2)
    csp=await pg.evaluate("window.__csp"); meta=await pg.evaluate("document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]')?.content||''")
    check('the served page carries the content policy (script-src \'self\') and nothing in these pages broke it',"script-src 'self';" in meta and csp==[] and not any('Content Security Policy' in str(l) for l in logs),{'violations':csp[:5],'logs':[l for l in logs if 'Security' in str(l)][:3]})
    if logs: print('LOGS',logs[:6])
    await a.close()
# Build 19 (owner, 13 Nov 2026): the sound of old recordings, removed on the adults' confirmation. Seeded with past dates through the app's own storage:
# Al-Ikhlas, two approved lessons (in the voice mushaf as portions) and the whole surah approved into the mushaf 11 days ago; Al-Falaq, a lesson refused
# «نعيدها غدًا» 10 days ago, one with a teacher's signed refusal and a family «بمساعدة قليلة» 13 days ago, one refused «فيها أخطاء» 4 days ago, one unjudged.
SEED19="""async(o)=>{const kid=state.activeStudentId,acc=runtimeAccount.id,id=()=>crypto.randomUUID().replace(/-/g,''),day=864e5,now=Date.now(),at=d=>new Date(now-d*day).toISOString(),sur=n=>surahs.find(s=>s.id===n);
 const sub=(n,f0,t0,d,x={})=>{const {from,to}=RQMushaf.unitRange(mushaf,n,f0,t0);return {id:id(),type:'submission',studentId:kid,createdAt:at(d),payload:{surah:sur(n).name,fromAyah:from,toAyah:to,range:'الآيات '+from+'–'+to,kind:'memorization',note:'',audio:o.clip,studyDay:at(d).slice(0,10),study:RQMushaf.plan(mushaf,n,from,to,x.purpose==='surah-recital'?'surah':'pages2'),...x}};};
 const J={correct:[3,3,3,'approved'],mistakes:[2,2,3,'practice'],again:[1,1,1,'practice'],help:[2,2,2,'practice']};
 const fam=(s,d,k,voice)=>{const [a,f,r,res]=J[k];return {id:id(),type:'review',studentId:kid,createdAt:at(d),payload:{submissionId:s.id,kind:'memorization',result:res,note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:a,fluency:f,recall:r},recallEvidence:'observed-first',progress:res==='approved'?'mastered':'improving',starOne:'سمعه أحد الكبار في البيت',starTwo:'',nextStep:'',by:'family',familyJudgement:k==='again'?'again':k==='help'?'little-help':'by-heart',...(k==='correct'||k==='mistakes'?{familyRecitation:k}:{}),familyAccount:acc,voiceMushaf:voice?'approved-recording':'excluded'}};};
 const L1=sub(112,1,2,20),L2=sub(112,3,4,19),W=sub(112,1,4,12,{purpose:'surah-recital',retrievalEvidence:{version:1,phase:'cold-recall',firstRecall:null}});
 const R1=sub(113,1,3,12),R2=sub(113,4,5,5),U=sub(113,1,3,2),S=sub(113,1,5,15);
 const pass='teacher-pass-1919',ident=await RQTrust.unlockIdentity(await RQTrust.createIdentity('معلم اختبار',pass),pass);
 const signed=await RQTrust.signReview({id:id(),type:'review',studentId:kid,createdAt:at(14),payload:{submissionId:S.id,kind:'memorization',result:'practice',note:'أعده',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:1,fluency:1,recall:1},recallEvidence:'observed-first'}},S,ident);
 const reviews=[fam(L1,19,'correct',true),fam(L2,18,'correct',true),fam(W,11,'correct',true),fam(R1,10,'again'),fam(R2,4,'mistakes'),fam(S,13,'help'),signed];
 const all=[L1,L2,W,R1,R2,U,S,...reviews];for(const e of all)RQ.validateEvent(e);
 await RQStorage.change(db,st=>({next:{...st,events:RQ.sortEvents([...st.events,...all])}}),{view:true});await addFamilyOwn(reviews.filter(r=>r.payload.by==='family').map(r=>r.id));
 return {kid,L1:L1.id,L2:L2.id,W:W.id,R1:R1.id,R2:R2.id,U:U.id,S:S.id,signed:signed.id,chars:o.clip.length};}"""
CSP_WATCH="window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI))"
SEED19_MORE="""async(o)=>{const kid=state.activeStudentId,id=()=>crypto.randomUUID().replace(/-/g,''),at=d=>new Date(Date.now()-d*864e5).toISOString(),s=surahs.find(x=>x.id===114);
 const u=RQMushaf.unitRange(mushaf,114,1,3),e={id:id(),type:'submission',studentId:kid,createdAt:at(12),payload:{surah:s.name,fromAyah:u.from,toAyah:u.to,range:'الآيات '+u.from+'–'+u.to,kind:'memorization',note:'',audio:o.clip,studyDay:at(12).slice(0,10),study:RQMushaf.plan(mushaf,114,u.from,u.to,'pages2')}};
 const r={id:id(),type:'review',studentId:kid,createdAt:at(10),payload:{submissionId:e.id,kind:'memorization',result:'practice',note:'',nextDate:'',scheduleMode:'adaptive-v1',criteria:{accuracy:1,fluency:1,recall:1},recallEvidence:'observed-first',progress:'improving',by:'family',familyJudgement:'again',familyAccount:runtimeAccount.id,voiceMushaf:'excluded'}};
 RQ.validateEvent(e);RQ.validateEvent(r);await RQStorage.change(db,st=>({next:{...st,events:RQ.sortEvents([...st.events,e,r])}}),{view:true});await addFamilyOwn([r.id]);return e.id;}"""
async def f_b19(p):
    import base64 as _b64
    clip='data:audio/mpeg;base64,'+_b64.b64encode(CLIP).decode()
    a,pg,logs=await open_ctx(p,'B19','base'); await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':8})
    ids=await pg.evaluate(SEED19,{'clip':clip}); await relogin(pg,'base'); await to_adult(pg,'base')
    csp=[]; await pg.evaluate(CSP_WATCH)
    VM="(k=>{const c=RQVoiceMushaf.collection(state,k,mushaf).surahs.find(s=>s.id===112);return {clips:c.clips.map(x=>x.submissionId),portions:c.portions.map(x=>x.submissionId)}})"
    v0=await pg.evaluate(VM,ids['kid'])
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1500); await pg.evaluate(OPEN_NOTICES); n0=await pg.evaluate("document.querySelector('#pruneNotice')?.innerText||''")
    check('the adults\' home says four recordings\' sound may be removed: two refused a week ago or more, two of a surah whole in the voice mushaf; and how much',
        '٤ تسجيلات' in n0 and 'مرفوضة مضى على الحكم عليها أسبوع: ٢' in n0 and 'من سور دخلت «مصحفي بصوتي» كاملة: ٢' in n0 and 'كيلوبايت' in n0 and v0['clips']==[ids['W']] and sorted(v0['portions'])==sorted([ids['L1'],ids['L2']]),{'notice':n0[:220],'mushaf':v0})
    await pg.locator('#pruneReview').click(); await pg.wait_for_timeout(800); d=await pg.evaluate("document.querySelector('#pruneDialog').open?document.querySelector('#pruneDialog').innerText:''")
    check('«راجعها»: per child, what goes and why (build 20: the approved lessons of a surah whole in the mushaf said as such), that the sound alone goes, and one button to confirm',
        'من سورة الإخلاص: تسجيلان، منها معتمدة: ٢' in d and 'مرفوضة: تسجيلان' in d and 'يُحذف الصوت وحده' in d and 'إلا تسجيلات سورة دخل تسجيلها الكامل' in d and 'وتبقى التسجيلات المعتمدة الأخرى مرجعًا' not in d and 'احذف صوت ٤ تسجيلات' in d,d[:500])
    await pg.locator('#pruneConfirm').click(); await pg.wait_for_function("!document.querySelector('#pruneDialog').open",timeout=60000); await pg.wait_for_timeout(800)
    toast=await pg.evaluate("document.querySelector('#toast').textContent")
    st=await pg.evaluate("(o=>({pruned:state.events.filter(e=>e.pruned).map(e=>e.id).sort(),notice:!!document.querySelector('#pruneNotice')}))",ids)
    want=sorted([ids['L1'],ids['L2'],ids['R1'],ids['S']])
    check('confirmed: exactly those four lose their sound; the whole surah, the recent refusal and the unjudged recording keep theirs; the notice goes',st['pruned']==want and not st['notice'] and 'حُذف صوت ٤ تسجيلات' in toast,{**st,'toast':toast})
    rows=await pg.evaluate("""(async o=>{const out={};for(const k of ['L1','L2','R1','S','W','R2','U']){const r=await RQStorage.readEvent(db,o[k]);out[k]={removed:r.payload.audio===RQ.PRUNED_AUDIO,digest:r.pruned?.version===2&&/^sha256:[0-9a-f]{64}$/.test(r.pruned.audio||''),reason:r.pruned?.reason||'',chars:r.pruned?.chars||r.payload.audio.length};}
      const sig=await RQStorage.readEvent(db,o.signed),sub=await RQStorage.readEvent(db,o.S),v=await RQTrust.verifyReview(sig,sub);out.signed=v.status+(v.form?':'+v.form:'');out.reviews=state.events.filter(e=>e.type==='review').length;return out;})""",ids)
    check('on the device: the stored rows of the four hold the stand-in, the marker and the digest; the others their sound; the teacher\'s signed refusal still verifies; no judgement removed',
        all(rows[k]['removed'] and rows[k]['digest'] for k in ('L1','L2','R1','S')) and not any(rows[k]['removed'] for k in ('W','R2','U')) and rows['S']['reason']=='refused' and rows['L1']['reason']=='surah-complete' and rows['L1']['chars']==ids['chars'] and rows['signed']=='valid:2' and rows['reviews']==7,rows)
    csp+=await pg.evaluate("window.__csp||[]"); await relogin(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(CSP_WATCH); st2=await pg.evaluate("state.events.filter(e=>e.pruned).length"); v1=await pg.evaluate(VM,ids['kid'])
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1200); n1=await pg.evaluate("!!document.querySelector('#pruneNotice')")
    check('after signing in again: still four without sound, no notice; the voice mushaf keeps the whole surah and its portions are gone',st2==4 and not n1 and v1['clips']==[ids['W']] and v1['portions']==[],{'pruned':st2,'notice':n1,'mushaf':v1})
    await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1500)
    f=await pg.evaluate("""(o=>{const art=id=>document.querySelector('article[data-submission="'+id+'"]');const a=art(o.R1);if(a)a.querySelector('details.review-row').open=true;
      return {notes:document.querySelectorAll('.review-log .pruned-note').length,play:a?a.querySelectorAll('[data-play-private]').length:-1,text:a?a.innerText.slice(0,260):'',judge:a?a.querySelectorAll('[data-family-judge]').length:-1,keepPlay:art(o.U)?.querySelectorAll('[data-play-private]').length}})""",ids)
    check('the follow log: each of the four says its sound was removed, with no player and no new judgement; a recording with sound keeps its player',f['notes']==4 and f['play']==0 and 'حُذف صوت هذا التسجيل' in f['text'] and f['judge']==0 and f['keepPlay']==1,f)
    await pg.evaluate("location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1500); await pg.locator('[data-voice-track="0"]').click(); await pg.wait_for_timeout(2500)
    pl=await pg.evaluate("({status:document.querySelector('#voiceMushafStatus').textContent,src:(document.querySelector('#voiceMushafPlayer').getAttribute('src')||'').slice(0,15)})"); await pg.evaluate("stopAllMedia(true)")
    check('«مصحفي بصوتي» still plays the whole surah',('تستمع إلى تسجيلك المعتمد' in pl['status']) and pl['src']=='data:audio/mpeg',pl)
    sent=await pg.evaluate("(o=>rtRecordings(o.kid).map(e=>e.id))",ids)
    check('the send list for a teacher leaves out the four; a file for a teacher cannot carry them',not set(sent)&set(want) and ids['U'] in sent,sent)
    await to_child(pg); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1500)
    c=await pg.evaluate("({notes:[...document.querySelectorAll('.child-history .pruned-note')].map(n=>n.innerText),title:document.querySelector('.child-history h1')?.innerText||''})")
    check('the child\'s own page: the four say «هذه المحاولة بلا صوت الآن» instead of a player',len(c['notes'])==4 and all('بلا صوت الآن' in t for t in c['notes']) and c['title']=='محاولاتي والرسائل عنها',c)
    await to_adult(pg,'base'); f2=await ui_export(pg,A13+'b19.rqbackup')
    await pg.evaluate(SEED19_MORE,{'clip':clip}); csp+=await pg.evaluate("window.__csp||[]"); await relogin(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(CSP_WATCH); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1200)
    n2=await pg.evaluate("document.querySelector('#pruneNotice')?.innerText||''"); await pg.locator('#pruneLater').click(); await pg.wait_for_timeout(800)
    n3=await pg.evaluate("!!document.querySelector('#pruneNotice')"); await pg.evaluate("render()"); await pg.wait_for_timeout(500); n4=await pg.evaluate("!!document.querySelector('#pruneNotice')")
    later=await pg.evaluate("(()=>{try{return Number(localStorage.getItem('rq-prune-later:'+runtimeAccount.id))-Date.now()}catch(e){return 0}})()")
    check('a new refused recording brings the notice back; «لاحقًا» hides it on this device for a week',('تسجيل واحد' in n2) and not n3 and not n4 and 6*864e5<later<=7*864e5,{'notice':n2[:120],'after':[n3,n4],'later_ms':later})
    csp+=await pg.evaluate("window.__csp||[]")
    if logs: print('LOGS',logs[:6])
    await a.close()
    b,pb,lb=await open_ctx(p,'B19b','base2'); await ui_open_restore(pb,f2); err=await wait_preview(pb); pv=await pb.evaluate("document.querySelector('#restorePruned')?.innerText||''")
    if not err: await pb.locator('#confirmLearningRestore').click(); await pb.wait_for_function("!document.querySelector('#importDialog').open",timeout=120000); await pb.wait_for_timeout(800)
    r=await pb.evaluate("(async o=>{const out=[];for(const k of ['L1','L2','R1','S','W']){const e=await RQStorage.readEvent(db,o[k]);out.push([k,e?.payload.audio===RQ.PRUNED_AUDIO,!!e?.pruned])}return out})",ids)
    check('the backup restores on a second install: the preview says four arrive without their sound, and they arrive so; the whole surah with its sound',not err and 'منها ٤ حُذف صوتها' in pv and r==[['L1',True,True],['L2',True,True],['R1',True,True],['S',True,True],['W',False,False]],{'err':err,'preview':pv,'rows':r})
    check('no content-policy violation on these pages',csp==[] and not any('Content Security Policy' in str(l) for l in logs+lb),{'csp':csp[:3]})
    await b.close()
async def run():
    async with async_playwright() as p:
        await FLOWS[flow](p)
    json.dump({'flow':flow,'results':results},open(OUT+'a13_'+flow+'.json','w'),ensure_ascii=False,indent=1)
    print('SUMMARY',flow,sum(r['ok'] for r in results),'/',len(results))

# Build 23 (owner, 14 Nov 2026; review N-FRESH-04): «أحتاج وقتًا أطول» in a real page. The child's turns of a portion are played through the app's own
# playNextAyah (a queue of silent turns, so no reciter file is needed): the turn waits past the old 20-second ceiling, one tap moves one step, and
# leaving the page ends the wait with nothing played afterwards.
async def f_b23(p):
    a,pg,logs=await open_ctx(p,'B23','base'); await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':6}); await relogin(pg,'base')
    await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    for _ in range(4):
        if await pg.evaluate("!!document.querySelector('#talqinSlow')"): break
        b=pg.locator('button.child-next:visible')
        if await b.count(): await b.first.click(); await pg.wait_for_timeout(1500)
    has=await pg.evaluate("!!document.querySelector('#talqinSlow')&&!!document.querySelector('#talqinPhase')")
    check('the child\'s lesson shows the talqin box with «أحتاج وقتًا أطول لأردّد»',has)
    if not has: await a.close(); return
    if await pg.evaluate("!talqinSlow()"): await pg.locator('#talqinSlow').click(); await pg.wait_for_timeout(300)
    await pg.evaluate("()=>{audioQueue=RQTalqin.sequence(readerSurah,readerFrom,readerTo,{pauseFactor:2}).filter(e=>e.label).map(e=>({...e,play:false}));audioIndex=0;audioRun++;window.__run=audioRun;playNextAyah(audioRun);}")
    await pg.wait_for_timeout(800)
    s0=await pg.evaluate("({i:audioIndex,btn:document.querySelector('#talqinDone')?.innerText||'',w:!!talqinWaiting,h:document.querySelector('#talqinDone')?.getBoundingClientRect().height||0})")
    await pg.screenshot(path=OUT+'b23-wait.png')
    check('slow mode: the child\'s turn shows «✓ انتهيت، نكمل», a large button',s0['btn'].strip()=='✓ انتهيت، نكمل' and s0['w'] and s0['h']>=48,s0)
    await pg.wait_for_timeout(22000); s1=await pg.evaluate("({i:audioIndex,w:!!talqinWaiting})")
    check('22 seconds later (the old ceiling was 20) the turn still waits; nothing moved on by itself',s1['i']==s0['i'] and s1['w'],s1)
    await pg.evaluate("()=>{const b=document.querySelector('#talqinDone');b.click();b.click();b.click();}"); await pg.wait_for_timeout(600)
    s2=await pg.evaluate("({i:audioIndex,btn:!!document.querySelector('#talqinDone:not([disabled])')})")
    check('three quick taps move exactly one step, to the next turn, which waits again',s2['i']==s0['i']+1 and s2['btn'],{'before':s0['i'],**s2})
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1500)
    s3=await pg.evaluate("({w:talqinWaiting,run:audioRun,start:window.__run,i:audioIndex,q:audioQueue.length})")
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(5000)
    s4=await pg.evaluate("({btn:!!document.querySelector('#talqinDone'),q:audioQueue.length,playing:!document.querySelector('#ayahPlayer')?.paused&&!!document.querySelector('#ayahPlayer')?.src})")
    check('leaving the page ends the wait; back on the lesson nothing resumes or plays',s3['w'] is None and s3['run']!=s3['start'] and s3['q']==0 and not s4['btn'] and s4['q']==0 and not s4['playing'],{**s3,**s4})
    if logs: print('LOGS',logs[:6])
    await a.close()

# Build 24 (owner, 14 Nov 2026): the child's tabs on a narrow phone, and the mushaf as printed (option b). Every line of the 43 pages of the two juz', in
# portrait and in landscape: one row, nothing cut; the sheet's type the largest that fits. «كبّر الخط» wraps at a readable size.
MEASURE24="""async()=>{const out=[];const main=document.querySelector('main');const ids=[...new Set(mushaf.lines.filter(l=>l.surah).map(l=>l.surah))];
 for(const sid of ids){const s=surahs.find(x=>x.id===sid);main.innerHTML='<div class="verses planned-verses">'+mushafRangeMarkup(sid,1,s.count)+'</div>';fitMushafLines();await document.fonts.ready;await new Promise(r=>setTimeout(r,200));
  for(const l of main.querySelectorAll('.fixed-line')){const ws=[...l.querySelectorAll('.fixed-word')],tops=new Set(ws.map(w=>Math.round(w.getBoundingClientRect().top/4)));
   out.push({page:l.dataset.line,font:parseFloat(getComputedStyle(l).fontSize),rows:tops.size,over:l.scrollWidth>l.clientWidth+1,boxed:ws.some(w=>w.classList.contains('chosen')&&getComputedStyle(w).backgroundColor!=='rgba(0, 0, 0, 0)'),qcf:l.classList.contains('qcf')&&getComputedStyle(l).fontFamily.includes('QCF2P'+l.dataset.line.split(':')[0])&&document.fonts.check('16px QCF2P'+l.dataset.line.split(':')[0])});}}
 return out;}"""
async def f_b24(p):
    a,pg,logs=await open_ctx(p,'B24','base'); await login(pg,'base'); await to_adult(pg,'base')
    for w in (320,360,412):
        await pg.set_viewport_size({'width':w,'height':780}); await to_child(pg); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1200)
        r=await pg.evaluate("[...document.querySelectorAll('#nav a')].map(a=>{const b=a.getBoundingClientRect();return [a.querySelector('span').innerText.trim(),Math.round(b.left),Math.round(b.right),Math.round(b.bottom)]})")
        check(f'build 26: at {w} px in portrait the child has four doors at the bottom of the screen, all on it: اليوم، مصحفي بصوتي، محاولاتي، استراحة',[x[0] for x in r]==['اليوم','مصحفي بصوتي','محاولاتي','استراحة'] and all(l>=0 and rr<=w and b<=780 and b>=700 for _,l,rr,b in r),r)
        await to_adult(pg,'base')
    for name,(w,h) in {'portrait 360':(360,780),'landscape 780':(780,360)}.items():
        await pg.set_viewport_size({'width':w,'height':h}); await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
        await pg.evaluate("setMushafLarge(false)"); m=await pg.evaluate(MEASURE24)
        fonts=[x['font'] for x in m]
        check(f'{name}: all 549 lines of the 43 pages are one row each in the font of their page (build 25), none cut, no word boxed (smallest type {min(fonts) if fonts else 0} px)',len(m)==549 and all(x['rows']==1 and not x['over'] and not x['boxed'] and x['qcf'] for x in m),[x for x in m if x['rows']>1 or x['over'] or x['boxed']][:4])
        await to_adult(pg,'base')
    await pg.set_viewport_size({'width':360,'height':780}); await to_child(pg); await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    await pg.evaluate("()=>{const main=document.querySelector('main');main.innerHTML='<div class=\"verses planned-verses\">'+mushafRangeMarkup(78,1,40)+'</div>';bindMushaf();}"); await pg.wait_for_timeout(1200)
    await pg.screenshot(path=OUT+'b24-faithful-360.png')
    await pg.locator('.fixed-line').nth(3).click(); await pg.wait_for_timeout(800)
    z=await pg.evaluate("(()=>{const e=document.querySelector('#lineDialog .enlarged-line');return {cls:e?.className||'',font:e?getComputedStyle(e).fontFamily:'',open:document.querySelector('#lineDialog').open}})()")
    check('build 25: a tapped line opens enlarged in the font of its page',z['open'] and 'qcf582' in z['cls'] and 'QCF2P582' in z['font'],z)
    await pg.evaluate("document.querySelector('#lineDialog').close()")
    await pg.locator('[data-mushaf-size]').first.click(); await pg.wait_for_timeout(1500)
    big=await pg.evaluate("({large:mushafLarge(),label:document.querySelector('[data-mushaf-size]').innerText,fonts:[...new Set([...document.querySelectorAll('.fixed-line')].map(l=>parseFloat(getComputedStyle(l).fontSize)))]})")
    check('«🔍 كبّر الخط» makes the type 24 px or more for this child, and the button now offers «📖 كما في المصحف»',big['large'] and all(f>=24 for f in big['fonts']) and 'كما في المصحف' in big['label'],big)
    await pg.locator('[data-mushaf-size]').first.click(); await pg.wait_for_timeout(1200)
    check('back to the page as printed',not await pg.evaluate("mushafLarge()"))
    if logs: print('LOGS',logs[:6])
    await a.close()

# Build 26 (owner, 14 Nov 2026): the approved reorganization. The family's four doors and what each holds; one notice on «اليوم»; the child's
# session opened from it; the child's four doors, his lesson without them and with «→ اليوم», «يسمعني أحد الكبار» behind «استراحة», the
# garden in «مصحفي». Nothing removed: every old page still opens.
async def f_b26(p):
    a,pg,logs=await open_ctx(p,'B26','base'); await pg.set_viewport_size({'width':390,'height':844})
    await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':7,'name':'يوسف'}); await relogin(pg,'base'); await to_adult(pg,'base')
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1300)
    d=await pg.evaluate("({doors:[...document.querySelectorAll('#nav a span')].map(x=>x.innerText),bottom:Math.round(document.querySelector('#nav').getBoundingClientRect().bottom),notices:document.querySelectorAll('#main > .note:not([hidden]), #main > div.note:not([hidden])').length,more:!!document.querySelector('.more-notices'),waiting:!!document.querySelector('#waiting'),today:!!document.querySelector('.children-today'),stats:!!document.querySelector('#main .stats')})")
    await pg.screenshot(path=OUT+'b26-family-today.png',full_page=True)
    check('the family: four doors at the bottom (اليوم، الخطة، الأطفال، الإعدادات); «اليوم» has who waits and where each child is, not the plan',d['doors']==['اليوم','الخطة','الأطفال','الإعدادات'] and d['bottom']<=844 and d['waiting'] and d['today'] and not d['stats'],d)
    check('one notice at most stands open on «اليوم»; the others are folded under it',d['notices']<=1,d)
    await pg.evaluate("location.hash='#plan'"); await pg.wait_for_timeout(1200)
    pl=await pg.evaluate("({doors:[...document.querySelectorAll('.plan-doors a')].map(x=>x.getAttribute('href')),stats:!!document.querySelector('#main .stats'),task:document.querySelector('#main .task')?.innerText||'',active:document.querySelector('#nav a.active span')?.innerText})")
    await pg.screenshot(path=OUT+'b26-family-plan.png',full_page=True)
    check('«الخطة»: today\'s task, the counts and the week, with doors to the learning room, the teaching mushaf, the map and the log',pl['doors']==['#lesson','#reader','#library','#follow'] and pl['stats'] and 'سورة' in pl['task'] and pl['active']=='الخطة',pl)
    await pg.evaluate("location.hash='#settings'"); await pg.wait_for_timeout(1200)
    st=await pg.evaluate("({rows:[...document.querySelectorAll('.settings-row')].map(x=>x.getAttribute('href')),active:document.querySelector('#nav a.active span')?.innerText})")
    await pg.screenshot(path=OUT+'b26-family-settings.png',full_page=True)
    check('«الإعدادات»: backup, home voices, sound, the mushaf check (build 28), account and about, each the page it was',st['rows']==['#transfer','#voices','#audio','#verify','#about'] and st['active']=='الإعدادات',st)
    old={}
    for h in ['transfer','voices','audio','about','follow','library','reader','lesson','students','live']:
        await pg.evaluate(f"location.hash='#{h}'"); await pg.wait_for_timeout(700); old[h]=await pg.evaluate("location.hash.slice(1)+'|'+(document.querySelector('#nav a.active span')?.innerText||'')")
    check('every old page still opens, and lights the door it belongs to',all(v.split('|')[0]==k and v.split('|')[1] for k,v in old.items()) and old['transfer'].endswith('الإعدادات') and old['follow'].endswith('الأطفال') and old['reader'].endswith('الخطة') and old['live'].endswith('اليوم'),old)
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000); await pg.locator('#openChildSession').click(); await pg.wait_for_timeout(1500)
    c=await pg.evaluate("({child:isChildView(),doors:[...document.querySelectorAll('#nav a span')].map(x=>x.innerText)})")
    check('«افتح جلسة الطفل» opens the child\'s session; he has four doors: اليوم، مصحفي بصوتي، محاولاتي، استراحة',c['child'] and c['doors']==['اليوم','مصحفي بصوتي','محاولاتي','استراحة'],c)
    await pg.screenshot(path=OUT+'b26-child-today.png')
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1300)
    l=await pg.evaluate("({nav:getComputedStyle(document.querySelector('#nav')).display,exit:document.querySelector('.lesson-exit')?.getAttribute('href')})")
    await pg.screenshot(path=OUT+'b26-child-lesson.png')
    check('in the lesson the doors step aside and «→ اليوم» stays at the top',l['nav']=='none' and l['exit']=='#home',l)
    await pg.evaluate("location.hash='#activities'"); await pg.wait_for_timeout(1200)
    w=await pg.evaluate("document.querySelector('.witness-door')?.getAttribute('href')||''")
    await pg.evaluate("location.hash='#voiceMushaf'"); await pg.wait_for_timeout(1200)
    g=await pg.evaluate("!!document.querySelector('.surah-garden')")
    await pg.screenshot(path=OUT+'b26-child-mushaf.png',full_page=True)
    check('«يسمعني أحد الكبار» is behind «استراحة», and the garden is in «مصحفي»',w=='#witness' and g,{'witness':w,'garden':g})
    if logs: print('LOGS',logs[:6])
    await a.close()

# Build 27 (owner, 18 Nov 2026): the review of build 26. N-B26-01 in a real page: a page font that fails gives every line of that page its Arabic words.
# N-B26-03: a redraw of the lesson keeps the child's «انتهيت، نكمل» turn. U1–U6: one way into the lesson, «أسمع الآية مرة أخرى», a line per child
# on the adults' «اليوم» that opens his plan, the plan in the parent's words with the daily amount, what waits for a judgement first, the date of the
# last backup, and the door «مصحفي بصوتي».
async def f_b27(p):
    a,pg,logs=await open_ctx(p,'B27','base'); await pg.set_viewport_size({'width':390,'height':844})
    await login(pg,'base'); await to_adult(pg,'base'); await pg.evaluate(SET_KID,{'age':6,'name':'ماجد'}); await relogin(pg,'base'); await to_adult(pg,'base')
    await add_student(pg,'سلمى'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1300)
    h=await pg.evaluate("({rows:[...document.querySelectorAll('.child-today-row')].map(r=>({t:r.innerText,plan:r.querySelector('[data-plan-of]')?.innerText||''})),wait:document.querySelector('#waiting h2')?.innerText||'',live:!!document.querySelector('#waiting + .live-door #liveOpen')})")
    await pg.screenshot(path=OUT+'b27-family-today.png',full_page=True)
    check('«اليوم» of the adults: one line per child with his surah and what is on him now, and «خطة فلان ←»',len(h['rows'])==2 and all('سورة' in r['t'] for r in h['rows']) and any('ماجد' in r['plan'] for r in h['rows']) and any('سلمى' in r['plan'] for r in h['rows']),h)
    check('what waits for a judgement comes first («تسجيلات تحتاج حكمي»); the live recital is its own card after it',h['wait'].startswith('تسجيلات تحتاج حكمي') and h['live'],h)
    await pg.locator('[data-plan-of]').nth(1).click(); await pg.wait_for_timeout(1600)
    pl=await pg.evaluate("({hash:location.hash,who:student().name,title:document.querySelector('#main')?.innerText||'',quota:!!document.querySelector('#planQuota #quotaMode'),old:[...document.querySelectorAll('#main .task a')].map(a=>a.innerText.trim())})")
    await pg.screenshot(path=OUT+'b27-family-plan.png',full_page=True)
    check('«خطة سلمى ←» chooses her and opens her plan, in the parent\'s words, with her daily amount',pl['hash']=='#plan' and pl['who']=='سلمى' and 'ما على سلمى اليوم' in pl['title'] and pl['quota'] and not any(x in ('تدرّب','سجّل','راجع') for x in pl['old']),pl)
    await pg.evaluate("location.hash='#settings'"); await pg.wait_for_timeout(1000)
    b=await pg.evaluate("document.querySelector('.settings-row[href=\"#transfer\"]')?.innerText||''")
    check('the backup row tells when the last backup was (or that none was saved here)',('آخر نسخة' in b) or ('لم تُحفظ نسخة' in b),b)
    # N-B26-01 in a real page: the page font of 562 refuses to load
    await pg.evaluate("()=>{const real=document.fonts.load.bind(document.fonts);document.fonts.load=f=>/QCF2P562\\b/.test(f)?Promise.reject(Error('blocked')):real(f);readerSurah=67;readerFrom=1;readerTo=5;location.hash='#reader';}")
    await pg.wait_for_timeout(2500)
    f=await pg.evaluate("(()=>{const ls=[...document.querySelectorAll('.fixed-line')].filter(l=>l.dataset.line.startsWith('562:'));return {n:ls.length,qcf:ls.filter(l=>l.classList.contains('qcf')).length,first:ls.map(l=>l.innerText).join(' ')}})()")
    txt=f['first']
    check('a page font that fails: the lines of that page show the Arabic words (تَبَٰرَكَ), not glyph codes, and no longer use the page font',f['n']>0 and f['qcf']==0 and 'تَبَٰرَكَ' in txt,{'n':f['n'],'qcf':f['qcf'],'text':txt[:80]})
    await pg.evaluate("location.reload()"); await pg.wait_for_timeout(500); await relogin(pg,'base')
    # the child: one way in, the door «مصحفي بصوتي»
    await pg.evaluate("switchStudent(state.students.find(s=>s.name==='ماجد').id)"); await pg.wait_for_timeout(900)
    await to_child(pg); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1300)
    c=await pg.evaluate("({doors:[...document.querySelectorAll('#nav a span')].map(x=>x.innerText),starts:[...document.querySelectorAll('#sessionNext, .child-task a[href=\"#lesson\"]')].map(x=>x.innerText.trim())})")
    await pg.screenshot(path=OUT+'b27-child-today.png')
    check('the child: «مصحفي بصوتي» among his doors, and one way into the lesson («أبدأ درسي»)',c['doors']==['اليوم','مصحفي بصوتي','محاولاتي','استراحة'] and len(c['starts'])==1 and 'أبدأ درسي' in c['starts'][0],c)
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200)
    for _ in range(4):
        if await pg.evaluate("!!document.querySelector('#talqinSlow')"): break
        bt=pg.locator('button.child-next:visible')
        if await bt.count(): await bt.first.click(); await pg.wait_for_timeout(1500)
    if not await pg.evaluate("!!document.querySelector('#talqinPhase')"):
        check('the talqin box is there',False); await a.close(); return
    if await pg.evaluate("!talqinSlow()"): await pg.locator('#talqinSlow').click(); await pg.wait_for_timeout(300)
    await pg.evaluate("()=>{audioQueue=[{surah:readerSurah,ayah:readerFrom,play:true,phase:'repeat',label:'الشيخ يقرأ',round:1,of:1},{surah:readerSurah,ayah:readerFrom,play:false,phase:'repeat',label:'دورك: ردّد الآية',round:1,of:1}];audioIndex=1;audioRun++;window.__run=audioRun;talqinWaitFor(audioRun,audioQueue[1]);}")
    await pg.wait_for_timeout(500)
    r0=await pg.evaluate("({again:document.querySelector('#talqinAgain')?.innerText.trim()||'',h:document.querySelector('#talqinAgain')?.getBoundingClientRect().height||0,done:!!document.querySelector('#talqinDone')})")
    await pg.screenshot(path=OUT+'b27-talqin-again.png')
    check('beside «انتهيت، نكمل» the child has «🔁 أسمع الآية مرة أخرى», a large button',r0['done'] and r0['again']=='🔁 أسمع الآية مرة أخرى' and r0['h']>=48,r0)
    await pg.evaluate("render()"); await pg.wait_for_timeout(900)
    r1=await pg.evaluate("({w:!!talqinWaiting,run:audioRun===window.__run,done:!!document.querySelector('#talqinDone:not([disabled])'),i:audioIndex})")
    check('N-B26-03: a redraw of the same lesson keeps his turn, its run and the button',r1['w'] and r1['run'] and r1['done'] and r1['i']==1,r1)
    await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000)
    check('leaving the lesson still ends the turn',await pg.evaluate("talqinWaiting===null"))
    if logs: print('LOGS',logs[:6])
    await a.close()

# Build 28 (owner, 19 Nov 2026): the cold review of build 27. خ1 no empty «طالب جديد» before the children are added; خ5 a girl in the feminine;
# خ4 a recording is judged after it is played; خ7 one stop button while recording; خ2 the child reads what the judgement said; خ9 44 px lists.
async def f_b28(p):
    a,pg,logs=await open_ctx(p,'B28','base'); await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1000)
    h=await pg.evaluate("({opt:document.querySelector('#activeStudent').innerText,title:document.querySelector('#headerTitle').textContent,main:document.querySelector('#main').innerText})")
    check('before the children are added the header says «لم يُضف طفل بعد», not «طالب جديد»','لم يُضف طفل بعد' in h['opt'] and 'طالب جديد' not in h['title'] and 'طالب جديد' not in h['main'],{**h,'main':h['main'][h['main'].find('طالب جديد')-80:h['main'].find('طالب جديد')+40] if 'طالب جديد' in h['main'] else ''})
    w=await pg.evaluate("(()=>{const d=document.createElement('div');d.innerHTML=whoMarkup();return d.innerText})()")
    check('the child picker («من أنت؟») offers no «طالب جديد»; it asks for an adult to add the names','طالب جديد' not in w and 'لم تُضف أسماء الأطفال بعد' in w,w[:160])
    await pg.evaluate("location.reload()"); await pg.wait_for_timeout(600); await relogin(pg,'base'); await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1200)
    names=pg.locator('[name=childName]'); ages=pg.locator('[name=childAge]'); gs=pg.locator('[name=childGender]')
    for i,(n,g,s) in enumerate([('سلمى','10','girl'),('زيد','8','boy'),('ماجد','6','boy')]): await names.nth(i).fill(n); await ages.nth(i).fill(g); await gs.nth(i).select_option(s)
    await pg.locator('#setupForm button.btn:not(.outline)').click(); await pg.wait_for_timeout(1500)
    st=await pg.evaluate("state.students.map(s=>[s.name,s.gender])")
    check('setup asks «ولد أم بنت؟» and keeps it',st==[['سلمى','girl'],['زيد','boy'],['ماجد','boy']],st)
    sel=await pg.evaluate("Math.min(...[...document.querySelectorAll('select')].filter(s=>s.offsetParent).map(s=>s.getBoundingClientRect().height))")
    check('lists are at least 44 px high',sel>=43.5,sel)
    # Salma records; one stop button while recording
    await pg.evaluate("switchStudent(state.students[0].id)"); await pg.wait_for_timeout(900); await to_child(pg)
    if await pg.locator('[data-who]').count(): await who_enter(pg,0,'moon')
    await pg.evaluate("location.hash='#lesson'"); await pg.wait_for_timeout(1200); ok=await goto_record(pg)
    await pg.locator('#record').first.click(); await pg.wait_for_timeout(2500)
    r=await pg.evaluate("({banner:document.querySelectorAll('#stopRecording').length,local:!!document.querySelector('#stopLocalRecording:not([hidden])'),start:!!document.querySelector('#record:not([hidden])')})")
    await pg.screenshot(path=OUT+'b28-recording.png')
    check('while the child records: one button «أنهي التسجيل» in her card, no second stop in the banner, «أبدأ» hidden',ok and r['banner']==0 and r['local'] and not r['start'],r)
    await pg.locator('#stopLocalRecording').click(); await pg.wait_for_timeout(2500); await pg.locator('#approveDraft').first.click(); await pg.wait_for_timeout(2500)
    sid=await pg.evaluate("state.events.filter(e=>e.type==='submission').at(-1).id")
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(2200)
    f=await pg.evaluate("({row:[...document.querySelectorAll('.child-today-row')].find(r=>r.innerText.includes('سلمى'))?.innerText||'',live:document.querySelector('#liveOpen')?.innerText||''})")
    check('the adults read about Salma in the feminine («سجّلت اليوم», «أسمعها الآن»)','سجّلت اليوم' in f['row'] and 'أسمعها الآن' in f['live'],f)
    await pg.locator(f'.waiting-item [data-family-judge="{sid}"][data-judgement="little-help"]').first.click(); await pg.wait_for_timeout(1200)
    n0=await pg.evaluate("state.events.filter(e=>e.type==='review').length")
    check('a judgement before the recording is played is not taken',n0==0,n0)
    await pg.locator('.waiting-item [data-play-private]').first.click(); await pg.wait_for_timeout(2000)
    hd=await pg.evaluate(f"heardRecordings.has('{sid}')")
    await pg.locator(f'.waiting-item [data-family-judge="{sid}"][data-judgement="little-help"]').first.click(); await pg.wait_for_timeout(1800)
    n1=await pg.evaluate("state.events.filter(e=>e.type==='review').map(e=>e.payload.criteria)")
    check('after «أستمع إلى التسجيل» plays it, the judgement is taken',hd and len(n1)==1,{'heard':hd,'reviews':n1})
    await to_child(pg); await pg.evaluate("location.hash='#follow'"); await pg.wait_for_timeout(1400)
    c=await pg.evaluate("document.querySelector('#main').innerText")
    await pg.screenshot(path=OUT+'b28-attempts.png')
    check('the child reads «حفظتها بمساعدة، نثبّتها» for «بمساعدة قليلة», never «أصبحت أفضل»','حفظتها بمساعدة' in c and 'أصبحت أفضل' not in c,c[:200])
    # decisions of 19 Nov: the young child's one button (Majid, 6), «يحفظ من قبل», the settings cards, «مطابقة المصحف»
    await to_adult(pg,'base'); karim=await pg.evaluate("state.students.find(s=>s.name==='ماجد').id"); farah=await pg.evaluate("state.students.find(s=>s.name==='زيد').id")
    await pg.evaluate(f"switchStudent('{farah}')"); await pg.wait_for_timeout(900); await pg.evaluate("location.hash='#plan'"); await pg.wait_for_timeout(1200)
    await pg.locator('#knownSelect').select_option('112'); await pg.wait_for_timeout(1500)
    k=await pg.evaluate("({declared:student().declared,surah:childContext().assignment.surah})")
    check('«ما يحفظه من قبل»: Ziyad knows An-Nas to Al-Ikhlas; his new lesson opens at Al-Masad',k['declared']==[114,113,112] and k['surah']=='المسد',k)
    await pg.evaluate(f"switchStudent('{karim}')"); await pg.wait_for_timeout(900); await to_child(pg); await pg.evaluate("location.hash='#home'"); await pg.wait_for_timeout(1300)
    y=await pg.evaluate("(()=>{const b=document.querySelector('#childYoung .young-go');return {young:!!document.querySelector('#childYoung'),label:b?.innerText||'',h:b?b.getBoundingClientRect().height:0,more:!!document.querySelector('#childYoung details.young-more')}})()")
    await pg.screenshot(path=OUT+'b28-young.png')
    check('Majid (6) sees one large button «أبدأ درسي», the rest under «المزيد»',y['young'] and 'أبدأ درسي' in y['label'] and y['h']>=150 and y['more'],y)
    await pg.locator('#childYoung .young-go').click(); await pg.wait_for_timeout(1200)
    check('the large button opens his lesson',await pg.evaluate("location.hash")=='#lesson')
    await to_adult(pg,'base'); await pg.evaluate("location.hash='#settings'"); await pg.wait_for_timeout(2000)
    s=await pg.evaluate("({all:document.querySelector('#talqinAll')?.innerText||'',verify:!!document.querySelector('a.settings-row[href$=verify]')})")
    check('settings: «صوت التلقين على الجهاز» with its count and one download button; «مطابقة المصحف»','محفوظ' in s['all'] and 'نزّل صوت التلقين كله' in s['all'] and s['verify'],s)
    await pg.evaluate("location.hash='#verify'"); await pg.wait_for_timeout(1800)
    v=await pg.evaluate("({sheet:document.querySelector('.mushaf-sheet .sheet-heading')?.innerText||'',lines:document.querySelectorAll('.mushaf-sheet .fixed-line').length})")
    await pg.locator('#verifyForm [name=by]').fill('الشيخ'); await pg.locator('#verifyForm button[value="1"]').click(); await pg.wait_for_timeout(1500)
    v2=await pg.evaluate("({page:verifyPage,marks:Object.keys(verifyMarks),status:document.querySelector('.verify-intro')?.innerText||''})")
    check('«مطابقة المصحف»: page 562 drawn whole (every line of it); marking it matched moves to 563 and counts 1 of 43','٥٦٢' in v['sheet'] and v['lines']>=13 and v2['page']==563 and v2['marks']==['562'] and '١ من ٤٣' in v2['status'],{**v,**v2})
    if logs: print('LOGS',logs[:6])
    await a.close()

FLOWS={'two_installs':f_two_installs,'restore_failures':f_restore_failures,'backup_voices':f_backup_voices,'delete_restore':f_delete_restore,'upgrade_orphan':f_upgrade_orphan,'export_cancel':f_export_cancel,'teacher_signed':f_teacher_signed,'no_opfs':f_no_opfs,'appointment_parts':f_appointment_parts,'prior_recital':f_prior_recital,'minimum_extra':f_minimum_extra,'auto_next':f_auto_next,'batch1':f_batch1,'open_device':f_open_device,'gate':f_gate,'awsi_auto':f_awsi_auto,'rest':f_rest,'awsi':f_awsi,'chooser':f_chooser,'b6_day':f_b6_day,'b6_judge':f_b6_judge,'b7':f_b7,'b8':f_b8,'b9':f_b9,'b10':f_b10,'b11':f_b11,'b12':f_b12,'b13':f_b13,'b14':f_b14,'b15':f_b15,'b18':f_b18,'b19':f_b19,'b23':f_b23,'b24':f_b24,'b26':f_b26,'b27':f_b27,'b28':f_b28}
asyncio.run(run())
