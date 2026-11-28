const fs=require('fs'),path=require('path');
const acorn=require('/opt/npm-tools/node_modules/acorn');
const walk=require('/opt/npm-tools/node_modules/acorn-walk');
const dir=process.argv[2];
const fns=[];
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.js'))){
  const src=fs.readFileSync(path.join(dir,f),'utf8');
  const ast=acorn.parse(src,{ecmaVersion:'latest',locations:true});
  walk.ancestor(ast,{Function(n,anc){
    const p=anc[anc.length-2];let name=n.id?.name;
    if(!name&&p){if(p.type==='VariableDeclarator')name=p.id.name;else if(p.type==='Property')name=p.key.name||p.key.value;else if(p.type==='AssignmentExpression')name=src.slice(p.left.start,p.left.end);else if(p.type==='CallExpression'&&p.callee===n)name='(IIFE)';else if(p.type==='CallExpression')name='(cb of '+src.slice(p.callee.start,Math.min(p.callee.end,p.callee.start+30))+')';}
    // cyclomatic-ish: count branches
    let br=0;walk.simple(n.body,{IfStatement(){br++},ConditionalExpression(){br++},LogicalExpression(){br++},ForStatement(){br++},ForOfStatement(){br++},WhileStatement(){br++},SwitchCase(){br++},CatchClause(){br++}});
    fns.push({f,name:name||'(anon)',line:n.loc.start.line,lines:n.loc.end.line-n.loc.start.line+1,chars:n.end-n.start,branches:br});
  }});
}
const real=fns.filter(x=>x.name!=='(IIFE)'&&!(x.name==='(anon)'&&x.line<20));
real.sort((a,b)=>b.chars-a.chars);console.table(real.slice(0,40));
real.sort((a,b)=>b.branches-a.branches);console.log('MOST BRANCHES');console.table(real.slice(0,20));
console.log('functions >100 lines:',real.filter(x=>x.lines>100).length,' >3000 chars:',real.filter(x=>x.chars>3000).length,' total:',real.length);
