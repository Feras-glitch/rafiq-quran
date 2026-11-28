// Preload (NODE_OPTIONS=--require): counts, per test file, how many assertions/regex checks have the app's own SOURCE TEXT as their subject.
const fs=require('fs'),path=require('path');
const ROOT=process.env.RQ_ROOT, OUT=process.env.RQ_PROBE_OUT;
const main=process.argv[1]||'';
if(ROOT&&OUT&&/\.test\.cjs$/.test(main)){
  const exts=/\.(js|html|css|java|xml|py|cjs|yml|sh)$/;
  const files=[];
  (function walk(d){for(const n of fs.readdirSync(d)){const p=path.join(d,n);const st=fs.statSync(p);if(st.isDirectory()){if(!/tests|node_modules|data|fonts|releases|sources|out$/.test(n))walk(p);}else if(exts.test(n))files.push(p);}})(ROOT);
  const raw=files.map(f=>fs.readFileSync(f,'utf8')).join('\n\u0000\n');
  const squashed=raw.replace(/\s+/g,'');
  const cache=new Map();
  const isSource=s=>{if(typeof s!=='string'||s.length<120)return false;const k=s.length+':'+s.slice(0,40)+s.slice(-40);let v=cache.get(k);if(v===undefined){v=raw.includes(s)||squashed.includes(s.replace(/\s+/g,''));cache.set(k,v);}return v;};
  const c={file:path.basename(main),assertCalls:0,assertMatchOnSource:0,regexTestOnSource:0,includesOnSource:0,matchOnSource:0};
  const assert=require('node:assert/strict'),loose=require('node:assert');
  for(const a of [assert,loose])for(const k of Object.keys(a)){const f=a[k];if(typeof f!=='function'||k==='AssertionError'||k==='strict'||k==='CallTracker')continue;
    const w=function(...args){c.assertCalls++;if((k==='match'||k==='doesNotMatch')&&isSource(args[0]))c.assertMatchOnSource++;return f.apply(this,args);};Object.assign(w,f);try{a[k]=w;}catch{}}
  let busy=false;
  const rt=RegExp.prototype.test;RegExp.prototype.test=function(s){if(!busy&&typeof s==='string'&&s.length>=120){busy=true;try{if(isSource(s))c.regexTestOnSource++;}finally{busy=false;}}return rt.call(this,s);};
  const inc=String.prototype.includes;String.prototype.includes=function(...a){if(!busy&&this.length>=120){busy=true;try{if(isSource(String(this)))c.includesOnSource++;}finally{busy=false;}}return inc.apply(this,a);};
  const sm=String.prototype.match;String.prototype.match=function(...a){if(!busy&&this.length>=120){busy=true;try{if(isSource(String(this)))c.matchOnSource++;}finally{busy=false;}}return sm.apply(this,a);};
  process.on('exit',()=>{try{fs.appendFileSync(OUT,JSON.stringify(c)+'\n');}catch{}});
}
