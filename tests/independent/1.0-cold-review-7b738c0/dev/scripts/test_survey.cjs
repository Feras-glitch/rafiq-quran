// Classify assertions in tests/*.test.cjs: source-text patterns vs behaviour.
const fs=require('fs'),path=require('path');
const dir=process.argv[2];
const files=fs.readdirSync(dir).filter(f=>f.endsWith('.test.cjs'));
let tot={files:0,tests:0,asserts:0,srcAsserts:0,srcOnlyTests:0,mixedTests:0,behTests:0,vmTests:0,declUse:0};
const rows=[];
for(const f of files){
  const src=fs.readFileSync(path.join(dir,f),'utf8');
  // names of variables holding source text: X=read('dist/..') / fs.readFileSync('dist/…') / read('…js')
  const srcVars=new Set();
  for(const m of src.matchAll(/(?:const|let|var|,)\s*([A-Za-z_$][\w$]*)\s*=\s*(?:read|fs\.readFileSync|readFileSync|S\.read|src|source)\(\s*[^)]*?\.(?:js|html|css|java|xml|py|cjs|yml|md)['"`]/g))srcVars.add(m[1]);
  // split into test blocks
  const idx=[...src.matchAll(/(^|[^\w.])test\(\s*['"`]/g)].map(m=>m.index);
  let t=0,a=0,sa=0,so=0,mx=0,bh=0,vm=0;
  for(let i=0;i<idx.length;i++){
    const body=src.slice(idx[i],idx[i+1]??src.length);t++;
    const asserts=(body.match(/assert\.[a-zA-Z]+\(|\b(matches|lacks|smart)\(/g)||[]).length;
    // source assertions: helper calls; assert.match/ok/doesNotMatch whose first arg is a source var or a read(...) call or decl()/between()
    let s=(body.match(/\b(matches|lacks|smart)\(/g)||[]).length;
    const re=/assert\.(match|doesNotMatch|ok|equal)\(\s*([^,;]{0,160})/g;let m;
    while((m=re.exec(body))){const arg=m[2];
      if(/^(read|fs\.readFileSync|readFileSync|decl|between|squash|has)\(/.test(arg)||/\b(read|decl|between|has)\(['"`A-Za-z]/.test(arg.slice(0,60))&&/\.(js|html|css|java|xml)|decl\(|between\(|has\(/.test(arg)) s++;
      else{const id=arg.match(/^!?\s*\/.*\/[a-z]*\.test\(\s*([A-Za-z_$][\w$]*)/)||arg.match(/^!?([A-Za-z_$][\w$]*)(\.includes\(|\.indexOf\(|\.match\(|\s*$|\))/);if(id&&srcVars.has(id[1]))s++;}
    }
    a+=asserts;sa+=Math.min(s,asserts);
    const usesVm=/vm\.(runInNewContext|runInContext|createContext)|decl\(/.test(body);if(usesVm)vm++;
    if(asserts&&s>=asserts)so++;else if(s>0)mx++;else bh++;
  }
  rows.push({f,tests:t,asserts:a,srcAsserts:sa,srcOnly:so,mixed:mx,beh:bh,srcVars:srcVars.size,decl:(src.match(/\bdecl\(|\bbetween\(/g)||[]).length,vmRun:(src.match(/vm\.run/g)||[]).length,require_dist:(src.match(/require\(['"]\.\.\/dist\//g)||[]).length});
  tot.files++;tot.tests+=t;tot.asserts+=a;tot.srcAsserts+=sa;tot.srcOnlyTests+=so;tot.mixedTests+=mx;tot.behTests+=bh;tot.declUse+=(src.match(/\bdecl\(|\bbetween\(/g)||[]).length;
}
rows.sort((x,y)=>y.srcAsserts-x.srcAsserts);
console.table(rows.slice(0,45));
console.log(tot);
console.log('files with no require of dist modules and no vm:',rows.filter(r=>!r.require_dist&&!r.vmRun).map(r=>r.f).join(', '));
