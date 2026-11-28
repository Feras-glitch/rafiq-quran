// Change-safety experiment. For each small change: copy the repo, apply it, run the unit suite (TZ=Africa/Cairo; the two 15 s PBKDF2 files left out), report failures.
// kind L = a real logic break in a pure module, U = a real break in a UI script, R = a refactor that does NOT change behaviour.
// usage: node mutate.cjs <repo> <workdir>
const fs=require('fs'),path=require('path'),cp=require('child_process');
const [repo,work]=process.argv.slice(2).map(p=>path.resolve(p));
const all=(s,a,b)=>s.split(a).join(b);
const M=[
 ['L1','core.js: event order reversed',{'core.js':s=>s.replace('Date.parse(a.createdAt) - Date.parse(b.createdAt)','Date.parse(b.createdAt) - Date.parse(a.createdAt)')}],
 ['L2','revision-core.js: review interval 7 → 8 days',{'revision-core.js':s=>s.replace('const INTERVALS = [1, 3, 7, 14, 30];','const INTERVALS = [1, 3, 8, 14, 30];')}],
 ['L3','access-core.js: wrong-PIN delay starts after 50 tries instead of 5',{'access-core.js':s=>s.replace('attempts < 5 ? 0','attempts < 50 ? 0')}],
 ['L4','retention-core.js: a week becomes 6 days',{'retention-core.js':s=>s.replace('const WEEK = 7 * 864e5','const WEEK = 6 * 864e5')}],
 ['L5','journey-core.js: mastery gate 2 → 3 waiting surahs',{'journey-core.js':s=>s.replace('const GATE_LIMIT = 2;','const GATE_LIMIT = 3;')}],
 ['L6','crypto.js: export pass-phrase minimum 12 → 8',{'crypto.js':s=>s.replace('password.length < 12','password.length < 8')}],
 ['L7','vault-core.js: row key no longer bound into the encryption (AAD)',{'vault-core.js':s=>s.replace("header.role, scope, ...rest]","header.role, scope]")}],
 ['U1','app.js: render() no longer binds the home-voices buttons',{'app.js':s=>s.replace('\n  bindVoices();\n','\n')}],
 ['U2','app.js: feminine/masculine wording swapped',{'app.js':s=>s.replace("s?.gender === 'girl' ? fem : masc","s?.gender === 'girl' ? masc : fem")}],
 ['U3','app.js: render() no longer refreshes the recording bar',{'app.js':s=>s.replace('\n  updateRecordingUI();\n  connection();','\n  connection();')}],
 ['U4','app.js: local day computed in UTC (time-zone bug)',{'app.js':s=>s.replace('new Date(date.getTime() - date.getTimezoneOffset() * 60000)','new Date(date.getTime())')}],
 ['U5','learning.js: one esc() dropped where a surah name is shown',{'learning.js':s=>s.replace('✧ سمّعتَ سورة ${esc(s.name)} كاملة','✧ سمّعتَ سورة ${s.name} كاملة')}],
 ['U6','app.js: toast disappears after 0.6 s instead of 6 s',{'app.js':s=>s.replace("style.display = 'none'), 6000)","style.display = 'none'), 600)")}],
 ['U7','app.js: the adults\' «students» page is dropped from the page table',{'app.js':s=>s.replace('\n    students,\n    about,','\n    about,')}],
 ['R1','rename fitMushafLines → fitLines everywhere in dist','*',s=>all(s,'fitMushafLines','fitLines')],
 ['R2','rename certifiesSub → subCertifies everywhere in dist','*',s=>all(s,'certifiesSub','subCertifies')],
 ['R3','rename COLD_SAFE_PAGES → COLD_PAGES everywhere in dist','*',s=>all(s,'COLD_SAFE_PAGES','COLD_PAGES')],
 ['R4','move function gv() from app.js to the end of learning.js',{'app.js':s=>s.replace("function gv(s, masc, fem) {\n  return s?.gender === 'girl' ? fem : masc;\n}\n",''),'learning.js':s=>s+"function gv(s, masc, fem) {\n  return s?.gender === 'girl' ? fem : masc;\n}\n"}],
 ['R5','rename the local helper `covers` → `coversAll` inside currentTask()',{'app.js':s=>all(all(s,'covers = (surahId','coversAll = (surahId'),'covers(\n','coversAll(\n')}],
 ['R6','reword one Arabic message («تعذر فتح الملف.» → «تعذر فتح هذا الملف.»)','*',s=>all(s,'تعذر فتح الملف.','تعذر فتح هذا الملف.')],
];
const only=process.argv[4]?process.argv[4].split(','):null;const out=[];
for(const [id,desc,spec,fn] of M){ if(only&&!only.includes(id))continue;
  const dir=path.join(work,'mut-'+id);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
  for(const d of ['dist','tests','scripts','native'])cp.execSync(`cp -r ${repo}/${d} ${dir}/${d}`);for(const f of ['README.md','RELEASE_1.0_AR.md','.prettierrc.json'])fs.copyFileSync(path.join(repo,f),path.join(dir,f));
  let changed=0;
  if(spec==='*'){for(const f of fs.readdirSync(dir+'/dist').filter(f=>f.endsWith('.js')&&f!=='sw.js')){const p=dir+'/dist/'+f,a=fs.readFileSync(p,'utf8'),b=fn(a);if(a!==b){fs.writeFileSync(p,b);changed++;}}}
  else for(const [f,g] of Object.entries(spec)){const p=dir+'/dist/'+f,a=fs.readFileSync(p,'utf8'),b=g(a);if(a!==b){fs.writeFileSync(p,b);changed++;}}
  if(!changed){out.push({id,desc,error:'pattern not found'});console.log(id,'PATTERN NOT FOUND');continue;}
  try{cp.execSync('python3 scripts/pin_shell.py',{cwd:dir,stdio:'ignore'});}catch{}
  let syntax='ok';for(const f of fs.readdirSync(dir+'/dist').filter(f=>f.endsWith('.js')))try{cp.execSync('node --check dist/'+f,{cwd:dir,stdio:'ignore'});}catch{syntax='SYNTAX '+f;}
  const files=fs.readdirSync(dir+'/tests').filter(f=>f.endsWith('.test.cjs')&&!['accounts.test.cjs','backup-stream-r2.test.cjs'].includes(f)).map(f=>'tests/'+f);
  const r=cp.spawnSync('node',['--test','--test-reporter=tap',...files],{cwd:dir,env:{...process.env,TZ:'Africa/Cairo'},encoding:'utf8',maxBuffer:1<<28});
  const tap=r.stdout||'';const fail=+(tap.match(/^# fail (\d+)/m)||[0,-1])[1],pass=+(tap.match(/^# pass (\d+)/m)||[0,-1])[1];
  const failed=[...tap.matchAll(/^not ok \d+ - (.*)$/gm)].map(m=>m[1]);
  // which files: run-level TAP has no file names for top-level tests; find by grepping test titles
  const byFile={};for(const t of failed){for(const f of files){if(fs.readFileSync(path.join(dir,f),'utf8').includes(t.slice(0,60))){byFile[f.replace('tests/','')]=(byFile[f.replace('tests/','')]||0)+1;break;}}}
  const row={id,desc,changedFiles:changed,syntax,pass,fail,files:byFile,sample:failed.slice(0,3).map(s=>s.slice(0,110))};out.push(row);console.log(JSON.stringify(row));
  fs.rmSync(dir,{recursive:true,force:true});
}
fs.writeFileSync(path.join(__dirname,'mutation_results.json'),JSON.stringify(out,null,1));
