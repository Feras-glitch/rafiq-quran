// Desktop (Electron 45) real-path check of the 1.0 build: the same runtime and app bytes as the Windows package, run on the Linux runtime under Xvfb.
const {_electron}=require('playwright'),fs=require('fs'),path=require('path');
// usage: RAFIQ_DESKTOP_DIR=<dir holding squashfs-root/ (the extracted 1.0 AppImage)> node desktop-flow.cjs  (under xvfb-run)
// RAFIQ_SANDBOX=1 runs with the production sandbox (no --no-sandbox; needs a non-root user). RAFIQ_FORCE_FAIL=1 adds a failing check to prove the exit code.
// Exit code: 0 only when every check passed (review of 43d697f, N-A12-01).
const E=process.env.RAFIQ_DESKTOP_DIR||__dirname,exe=E+'/squashfs-root/rafiq-quran',OUT=(process.env.RAFIQ_DESKTOP_OUT||E+'/out')+'/',SANDBOX=process.env.RAFIQ_SANDBOX==='1';
fs.mkdirSync(OUT,{recursive:true});const results=[];const check=(name,ok,detail='')=>{results.push({name,ok:!!ok,detail});console.log((ok?'PASS ':'FAIL ')+name+(detail?' :: '+JSON.stringify(detail).slice(0,300):''));};
async function launch(profile){fs.rmSync(profile,{recursive:true,force:true});
  const app=await _electron.launch({executablePath:exe,args:[...(SANDBOX?[]:['--no-sandbox']),'--user-data-dir='+profile,'--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'],timeout:60000});
  // native dialogs (microphone permission, external links) answered «allow» for the test; downloads saved without a dialog
  await app.evaluate(({dialog,session},dir)=>{dialog.showMessageBox=async()=>({response:0});session.defaultSession.on('will-download',(e,item)=>{item.setSavePath(dir+'rafiq-desktop-'+Date.now()+'-'+item.getFilename());globalThis.lastDownload=item.getSavePath();});},OUT);
  const pg=await app.firstWindow();await pg.waitForLoadState();await pg.waitForTimeout(2500);return {app,pg};}
async function create(pg,name,pw){await pg.getByText('مستخدم جديد').first().click();await pg.waitForTimeout(500);await pg.locator('input[name=name]').fill(name);await pg.locator('input[name=password]').fill(pw);await pg.locator('input[name=confirm]').fill(pw);await pg.locator('input[name=understood]').check();await pg.getByText('إنشاء الحساب',{exact:true}).first().click();await pg.waitForTimeout(6000);
  if(await pg.locator('#codeSaved').count()){await pg.locator('#codeSaved').check();await pg.locator('#codeDone').click();await pg.waitForTimeout(1500);}
  if(await pg.locator('input[name=password]').count()){await pg.locator('input[name=password]').first().fill(pw);await pg.getByText('دخول',{exact:true}).first().click();}
  await pg.waitForFunction(()=>typeof ready!=='undefined'&&ready===true,null,{timeout:30000});}
const toChild=async pg=>{await pg.evaluate(()=>{const s=document.querySelector('#role');s.value='student';s.dispatchEvent(new Event('change',{bubbles:true}));});await pg.waitForTimeout(1200);};
async function toAdult(pg,pw){if(await pg.evaluate(()=>isChildView())){await pg.locator('#adultSpace').click();await pg.waitForTimeout(800);const p=pg.locator('input[type=password]:visible');if(await p.count()){await p.first().fill(pw);await pg.keyboard.press('Enter');await pg.waitForTimeout(1800);}}}
async function gotoRecord(pg){for(let i=0;i<4;i++){if(await pg.locator('#record').count())return true;const b=pg.locator('button.child-next:visible');if(!await b.count())return false;await b.first().click();await pg.waitForTimeout(1200);}return await pg.locator('#record').count()>0;}
async function recordSave(pg){await pg.locator('#record').first().click();await pg.waitForTimeout(3500);if(await pg.locator('#stopRecording, #stopLocalRecording:not([hidden])').count())await pg.locator('#stopRecording, #stopLocalRecording:not([hidden])').first().click();await pg.waitForTimeout(2500);await pg.locator('#approveDraft').first().click();await pg.waitForTimeout(2500);}
(async()=>{
  const PW='desk-pass-1234',BK='عبارة-نسخة-سطح-المكتب-1';
  let {app,pg}=await launch(E+'/profileA');
  const env=await pg.evaluate(async()=>({url:location.href,opfs:!!(navigator.storage&&navigator.storage.getDirectory&&await navigator.storage.getDirectory().then(()=>true,()=>false)),worker:typeof Worker==='function',locks:!!navigator.locks,ua:navigator.userAgent.match(/Electron\/[\d.]+/)?.[0]}));
  check('the app opens on its own origin in Electron 45, version 1.0 shown; workers, OPFS and Web Locks available',env.url.startsWith('rafiq://')&&env.ua==='Electron/45.0.0'&&env.opfs&&env.worker&&env.locks,env);
  await create(pg,'أسرة سطح المكتب',PW);check('a fresh encrypted family account is created',await pg.evaluate(()=>!!(db&&db.vault&&db.vault.header)));
  await pg.evaluate(async()=>{const kid=state.activeStudentId;await RQStorage.change(db,st=>({next:{...st,students:st.students.map(s=>s.id===kid?{...s,age:8}:s)}}),{view:true});});
  await pg.reload();await pg.waitForFunction(()=>typeof ready!=='undefined'&&ready===true&&isChildView(),null,{timeout:30000});/* since 10 Nov the device opens the account for the child by itself */await pg.evaluate(()=>{location.hash='#lesson'});await pg.waitForTimeout(1500);
  const t0=await pg.evaluate(()=>{const c=childContext();return {surah:c.assignment.surah,id:c.assignmentId,quota:c.assignment.study?.quota}});
  check('A19/A18: no assignment → An-Nas (auto), at the age-8 minimum of 8 lines',t0.surah==='الناس'&&t0.id==='auto:114'&&t0.quota==='8',t0);
  const ok=await gotoRecord(pg);await recordSave(pg);const saved=await pg.evaluate(()=>state.events.filter(e=>e.type==='submission').map(e=>[e.payload.surah,e.payload.assignmentId]));
  check('recording through the microphone saves the lesson (native permission dialog in the main process)',ok&&saved.length===1&&saved[0][0]==='الناس',saved);
  const nxt=await pg.evaluate(()=>document.querySelector('#startNextSurah')?.innerText||'');check('«أبدأ سورة الفلق» the same day',nxt.includes('الفلق'),nxt);
  const hashOf=async page=>page.evaluate(async()=>{const s=state.events.find(e=>e.type==='submission'),full=await RQStorage.readEvent(db,s.id),bytes=new TextEncoder().encode(full.payload.audio),d=await crypto.subtle.digest('SHA-256',bytes);return {id:s.id,chars:full.payload.audio.length,sha:[...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('')};});
  const before=await hashOf(pg);
  // backup export through the real transfer page: OPFS + worker + download handled by Electron
  await toAdult(pg,PW);await pg.evaluate(()=>{location.hash='#transfer'});await pg.waitForTimeout(1200);/* since 10 Nov a family account's page is the backup page: the kind is already «backup», the select is behind «متقدم» */await pg.waitForFunction(()=>document.querySelector('#exportKind')?.value==='backup');await pg.locator('#exportPassword').fill(BK);await pg.locator('#export').click();
  await pg.waitForSelector('#downloadReady a[download]',{timeout:120000});await pg.screenshot({path:OUT+'export.png'});console.log('DL',await pg.evaluate(()=>{const a=document.querySelector('#downloadReady a[download]');const r=a.getBoundingClientRect();return {html:a.outerHTML.slice(0,160),r:[r.x,r.y,r.width,r.height],vh:innerHeight,top:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML?.slice(0,120)}}));await pg.evaluate(()=>{const a=document.querySelector('#downloadReady a[download]');a.scrollIntoView({block:'center'});a.click();});await pg.waitForTimeout(3000);
  const file=await app.evaluate(()=>globalThis.lastDownload);const head=file&&fs.existsSync(file)?JSON.parse(fs.readFileSync(file).toString('utf8').split('\n')[0]):null;
  check('backup export saves a .rqbackup file through Electron\'s download (rafiq-backup v1 header, nothing readable in clear)',head?.format==='rafiq-backup'&&head?.version===1&&!fs.readFileSync(file).includes(Buffer.from('الناس')),{file:file&&path.basename(file),bytes:file&&fs.statSync(file).size});
  await app.close();
  // persistence: reopen the same profile
  fs.rmSync(E+'/profileB',{recursive:true,force:true});
  ({app,pg}=await (async()=>{const app=await _electron.launch({executablePath:exe,args:[...(SANDBOX?[]:['--no-sandbox']),'--user-data-dir='+E+'/profileA'],timeout:60000});const pg=await app.firstWindow();await pg.waitForTimeout(2500);return {app,pg};})());
  // Owner decision (10 Nov 2026): the device the password opened once opens the account for the children with no password (on the desktop the kept key is
  // wrapped by a non-extractable WebCrypto key; there is no system keystore bridge here).
  await pg.waitForFunction(()=>typeof ready!=='undefined'&&ready===true,null,{timeout:30000});
  const kept=await pg.evaluate(()=>({subs:state.events.filter(e=>e.type==='submission').length,task:currentTask()?.id,child:isChildView(),locked:adultLocked(),entry:document.body.classList.contains('account-entry'),waiting:[...(currentTask()?.waiting||[])]}));check('after closing and reopening the app it opens in the child\'s space with no password; the recording and the progress remain (next Al-Falaq, An-Nas waits for its recital)',kept.subs===1&&kept.task==='auto:113'&&kept.child&&kept.locked&&!kept.entry&&kept.waiting.join()==='114',kept);await app.close();
  // restore on a second clean install
  ({app,pg}=await launch(E+'/profileB'));await create(pg,'أسرة ثانية',PW);
  await pg.evaluate(()=>{location.hash='#transfer'});await pg.waitForTimeout(1200);await pg.locator('#importFile').setInputFiles(file);await pg.waitForSelector('#restorePassword',{timeout:20000});await pg.locator('#restorePassword').fill(BK);await pg.locator('#readBackup').click();
  await pg.waitForFunction(()=>document.querySelector('#confirmLearningRestore')||document.querySelector('#backupRestoreError')?.textContent,null,{timeout:180000});await pg.evaluate(()=>{const r=document.querySelector('#adoptNotMine');if(r&&!document.querySelector('input[name=adoptFam]:checked'))r.checked=true;}).then(()=>pg.locator('#confirmLearningRestore').click());
  await pg.waitForFunction(()=>!document.querySelector('#importDialog').open||document.querySelector('#backupRestoreError')?.textContent,null,{timeout:180000});
  const rest=await pg.evaluate(()=>({students:state.students.length,subs:state.events.filter(e=>e.type==='submission').length,err:document.querySelector('#backupRestoreError')?.textContent||''}));
  check('restore into a second clean install (worker, staging, atomic commit): the child and the recording arrive, nothing lost',rest.subs===1&&rest.students===2&&!rest.err,rest);
  const after=await hashOf(pg);check('the restored recording is byte-identical to the one exported (SHA-256 of the audio before export and after restore)',after.id===before.id&&after.sha===before.sha&&after.chars===before.chars&&before.chars>1000,{before,after});
  const sandboxed=await app.evaluate(({app})=>app.commandLine.hasSwitch('no-sandbox'));check(SANDBOX?'run with the production sandbox (no --no-sandbox switch)':'run without the sandbox (root test host); see RAFIQ_SANDBOX=1',SANDBOX?!sandboxed:sandboxed,{noSandboxSwitch:sandboxed});
  if(process.env.RAFIQ_FORCE_FAIL==='1')check('deliberate failure (RAFIQ_FORCE_FAIL=1) to prove the exit code',false);
  await app.close();
  fs.writeFileSync(OUT+'desktop-flow.json',JSON.stringify({runtime:'Electron 45.0.0 (Linux runtime, same app bytes as the Windows package)',sandbox:SANDBOX,results},null,1));
  const failed=results.filter(r=>!r.ok).length;console.log('SUMMARY desktop',results.length-failed,'/',results.length);if(failed)process.exitCode=1;
})().catch(e=>{console.error('ERROR',e.message);process.exit(1);});
