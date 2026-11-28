const fs=require('fs'),path=require('path');
const dir=process.argv[2];const g=require('./globals.json');
const all=fs.readdirSync(dir).filter(f=>f.endsWith('.js')||f.endsWith('.html')).map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n');
const tests=fs.readdirSync(path.join(dir,'../tests')).filter(f=>f.endsWith('.cjs')).map(f=>fs.readFileSync(path.join(dir,'../tests',f),'utf8')).join('\n');
const dead=[];
for(const[f,names]of Object.entries(g))for(const n of names){if(n==='{destructure}'||n.length<3)continue;const re=new RegExp('(?<![\\w$.])'+n.replace(/\$/g,'\\$')+'(?![\\w$])','g');const c=(all.match(re)||[]).length;if(c<=1)dead.push({f,n,inTests:(tests.match(re)||[]).length});}
console.table(dead);console.log(dead.length);
// exported API members never used outside their module
