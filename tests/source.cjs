// Helpers for the tests that look at the app's source text (review 1.0, 10 Nov 2026: the source is formatted by Prettier, so these tests no longer depend
// on how a line is broken or spaced). squash() drops all whitespace; has()/matches() compare without whitespace; decl() cuts one top-level declaration.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const squash=s=>String(s).replace(/\s+/g,'');
const pattern=re=>new RegExp(re.source.replace(/\\s[*+?]?/g,'').replace(/\s+/g,''),re.flags);
function matches(text,re,message){assert.match(squash(text),pattern(re),message);}
function lacks(text,re,message){assert.doesNotMatch(squash(text),pattern(re),message);}
function has(text,part){return squash(text).includes(squash(part));}
// The whole top-level declaration that starts with `start` (for example 'function currentTask(' or 'const COLD_SAFE_PAGES'): up to the next line that
// begins a new top-level statement (a line starting in column 0 with anything but a closing bracket).
function decl(text,start){let a=text.indexOf('\n'+start);a=a<0?(text.startsWith(start)?0:-1):a+1;if(a<0){a=text.indexOf('\nasync '+start);a=a<0?-1:a+1;}assert.ok(a>=0,'not found in source: '+start);const rest=text.slice(a),m=/\n(?=[^\s})\]`])/.exec(rest);return m?rest.slice(0,m.index):rest;}
// From one top-level declaration up to (not including) another.
function between(text,start,end){const a=text.indexOf('\n'+start)+1||text.indexOf(start),b=text.indexOf('\n'+end,a);assert.ok(a>=0&&b>a,'not found in source: '+start+' … '+end);return text.slice(a,b);}
// For a test file written against the compact source: a whole source file is compared without whitespace, anything shorter as it is.
function smart(text,re,message){return typeof text==='string'&&text.length>1500?matches(text,re,message):assert.match(text,re,message);}
module.exports={read,squash,matches,lacks,has,decl,between,smart};
