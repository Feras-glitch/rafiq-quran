// Code metrics for dist/*.js using acorn. Usage: node metrics.cjs <distDir>
const fs=require('fs'),path=require('path');
const acorn=require('/opt/npm-tools/node_modules/acorn');
const walk=require('/opt/npm-tools/node_modules/acorn-walk');
const dir=process.argv[2];
const files=fs.readdirSync(dir).filter(f=>f.endsWith('.js'));
const fns=[];const globals={};let totalTop=0;const perFile=[];
let commentStats={total:0,history:0,chars:0};
for(const f of files){
  const src=fs.readFileSync(path.join(dir,f),'utf8');
  const comments=[];
  let ast;
  try{ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'script',locations:true,onComment:comments});}catch(e){console.log('PARSE FAIL',f,e.message);continue;}
  const lines=src.split('\n');
  const maxLine=Math.max(...lines.map(l=>l.length));
  const long=lines.filter(l=>l.length>200).length;
  let top=[];
  for(const n of ast.body){
    if(n.type==='FunctionDeclaration')top.push(n.id.name);
    else if(n.type==='VariableDeclaration')for(const d of n.declarations){if(d.id.type==='Identifier')top.push(d.id.name);else top.push('{destructure}')}
    else if(n.type==='ClassDeclaration')top.push(n.id.name);
  }
  globals[f]=top;totalTop+=top.length;
  let fcount=0;
  walk.full(ast,n=>{
    if(n.type==='FunctionDeclaration'||n.type==='FunctionExpression'||n.type==='ArrowFunctionExpression'){
      fcount++;
      const len=n.loc.end.line-n.loc.start.line+1;
      const chars=n.end-n.start;
      fns.push({f,name:n.id?.name||'(anon)',line:n.loc.start.line,len,chars});
    }
  });
  let hist=0;
  for(const c of comments){commentStats.total++;commentStats.chars+=c.value.length;if(/\b(build|Build|Review|review|0\.\d\d|A\d\d|B\d\d|R\d|م\d|round|finding)\b/.test(c.value))hist++;}
  commentStats.history+=hist;
  perFile.push({f,lines:lines.length,bytes:src.length,maxLine,long,top:top.length,fcount,comments:comments.length,hist,innerHTML:(src.match(/innerHTML/g)||[]).length,addEvt:(src.match(/addEventListener/g)||[]).length,onclick:(src.match(/\.on(click|change|input|submit)\s*=/g)||[]).length,tryc:(src.match(/\btry\s*\{/g)||[]).length,emptyCatch:(src.match(/catch\s*(\([^)]*\))?\s*\{\s*\}/g)||[]).length,window:(src.match(/window\.RQ\w+\s*=/g)||[]).length});
}
perFile.sort((a,b)=>b.bytes-a.bytes);
console.table(perFile);
console.log('files',files.length,'total top-level bindings',totalTop,'functions',fns.length);
console.log('comments',commentStats);
fns.sort((a,b)=>b.chars-a.chars);
console.log('LARGEST FUNCTIONS by chars');
console.table(fns.slice(0,30));
fns.sort((a,b)=>b.len-a.len);
console.log('LARGEST by lines');console.table(fns.slice(0,15));
fs.writeFileSync(path.join(__dirname,'globals.json'),JSON.stringify(globals,null,1));
// shared-global collisions
const seen={};for(const[f,t]of Object.entries(globals))for(const n of t){(seen[n]=seen[n]||[]).push(f)}
console.log('duplicate top-level names across classic scripts:',Object.entries(seen).filter(([n,a])=>a.length>1&&n!=='{destructure}').map(([n,a])=>n+':'+a.join(',')));
