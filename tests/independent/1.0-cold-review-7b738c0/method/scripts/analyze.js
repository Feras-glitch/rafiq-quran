const A='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/app/';
const fs=require('fs');
const T=require(A+'talqin-core.js');
const awsi=JSON.parse(fs.readFileSync(A+'data/awsi-ayah-segments.json','utf8'));
const ayman=JSON.parse(fs.readFileSync(A+'data/ayman-ayah-segments.json','utf8'));
const dur={},durA={};
for(const [s,v] of Object.entries(awsi.surahs)) for(const [a,st,en] of v.verses) dur[s+':'+a]=(en-st)/1000;
for(const [s,v] of Object.entries(ayman.surahs)) for(const [a,st,en] of v.verses) durA[s+':'+a]=(en-st)/1000;
const D=(s,a,slow)=> slow && s!=75 && durA[s+':'+a] ? durA[s+':'+a] : dur[s+':'+a];
const counts={}; for(const s of require(A+'core.js').surahs) counts[s.id]=s.count;
function talqinSec(surah,from,to,age,slow,bridge){
  const small=age<=8;
  const chainFrom = from>1 && to<=20 ? 1 : from;
  const q=T.sequence(surah,from,to,{...(small?{}:{listen:2,repeat:2}),chainFrom, bridge: bridge||null});
  let t=0,last=0,chain=0;
  for(const e of q){
    if(e.play){ const d=e.basmala?5:D(e.surah,e.ayah,slow); t+=d+(e.pause||0); last=d; chain=['chain','bridge','link'].includes(e.phase)?chain+d:0; }
    else { t+=T.pauseFor(e, e.total?chain:last); }
  }
  return t;
}
exports.talqinSec=talqinSec;
const LINE=12; // seconds to recite one mushaf line at murattal pace (Awsi: 11–12 s per line in these two juz')
function dayMinutes(row, age){
  let talqin=0, talqinSlow=0, lesson=0;
  for(const p of row.newPortions){ const b = p.to===counts[p.surah] && p.surah<114 ? {prevSurah:p.surah,prevFrom:Math.max(1,counts[p.surah]-1),prevTo:counts[p.surah],nextSurah:p.surah+1,nextTo:Math.min(2,counts[p.surah+1])}:null;
    talqin+=talqinSec(p.surah,p.from,p.to,age,false,b); talqinSlow+=talqinSec(p.surah,p.from,p.to,age,true,b); lesson+= 3*p.lines*LINE+60; }
  const revApp=row.reviewUnique*20; // the app's own estimate: 20 s per line
  const revMine=row.reviews.reduce((n,v)=>n+v.lines*LINE*2+45,0); // recite + check with the sheikh + 45 s handling per recording
  const rec=row.recitals.reduce((n,v)=>n+v.lines*LINE+60,0);
  const second=row.secondLines? row.secondLines*LINE+30:0;
  const week=row.week? row.week.lines*LINE+row.week.parts*30:0;
  return {talqin:talqin/60, talqinSlow:talqinSlow/60, lesson:lesson/60, revApp:revApp/60, revMine:revMine/60, rec:rec/60, second:second/60, week:week/60, total:(talqin+lesson+revMine+rec+second+week)/60, totalSlow:(talqinSlow+lesson+revMine+rec+second+week)/60};
}
exports.dayMinutes=dayMinutes;
if(require.main===module){
  const R=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  const keys=process.argv[3]?process.argv[3].split(','):Object.keys(R);
  for(const k of keys){ const r=R[k]; if(!r) continue; const age=r.cfg.age;
    console.log('\n=====',k,'age',age,'days',r.log.length,'events',r.evCount,'finished',r.finishedDay,'juz30day',r.juz30Day,'retention',JSON.stringify(r.retention),'stages',JSON.stringify(r.stages),'thirsty',r.thirsty,'sard',r.sard.join(','));
    console.log('wk | act | newL/d | newTot | quota | revUniq/d | pieces/d(max) | recitals | passed | blockedDays | newAgain | gateDays | maxGap | homeLines | deferred(max) | min talqin | min lesson | min review(app/mine) | min total/d (max)');
    let cum=0;
    for(let w=0;w<Math.ceil(r.log.length/7);w++){
      const rows=r.log.slice(w*7,w*7+7), act=rows.filter(x=>!x.missed);
      const sum=f=>act.reduce((n,x)=>n+f(x),0), avg=f=>act.length?(sum(f)/act.length):0;
      const mins=act.map(x=>dayMinutes(x,age));
      const am=f=>mins.length?(mins.reduce((n,x)=>n+f(x),0)/mins.length):0;
      cum+=sum(x=>x.newLines);
      console.log([w+1, act.length, avg(x=>x.newLines).toFixed(1), cum, [...new Set(rows.map(x=>x.quota))].join('/'), avg(x=>x.reviewUnique||0).toFixed(1), avg(x=>x.reviewPieces||0).toFixed(1)+'('+Math.max(0,...act.map(x=>x.reviewPieces||0))+')', sum(x=>x.recitals.length), rows.at(-1).passed, act.filter(x=>x.blocked&&x.stuck).length, act.filter(x=>x.newAgain).length, act.filter(x=>x.gate||x.gateEnd).length, Math.max(...rows.map(x=>x.plan?.maxGap||0)), rows.at(-1).plan?.homeLines, Math.max(...rows.map(x=>x.plan?.deferred||0)), am(x=>x.talqin).toFixed(0)+'-'+am(x=>x.talqinSlow).toFixed(0), am(x=>x.lesson).toFixed(0), am(x=>x.revApp).toFixed(0)+'/'+am(x=>x.revMine).toFixed(0), am(x=>x.total).toFixed(0)+'-'+am(x=>x.totalSlow).toFixed(0)+' ('+Math.max(0,...mins.map(x=>x.totalSlow)).toFixed(0)+')'].join(' | '));
    }
    const all=r.log.filter(x=>!x.missed);
    const js={}; for(const x of all) for(const v of x.reviews) js[v.j]=(js[v.j]||0)+1; console.log('review outcomes',JSON.stringify(js));
    const rj={}; for(const x of all) for(const v of x.recitals) rj[v.j]=(rj[v.j]||0)+1; console.log('recital outcomes',JSON.stringify(rj), 'second',JSON.stringify(all.reduce((m,x)=>((m[x.second]=(m[x.second]||0)+1),m),{})), 'weeks shown',all.filter(x=>x.week).length, 'weekDue days',all.filter(x=>x.weekDue).length);
    console.log('last surah',r.log.at(-1).surah,'statuses',JSON.stringify(r.statuses.reduce((m,[id,s])=>((m[s]=(m[s]||0)+1),m),{})), 'blocked total days', all.filter(x=>x.blocked&&x.stuck).length, 'worked', all.reduce((n,x)=>n+(x.worked||0),0), 'stuck days', all.filter(x=>x.stuck).length);
  }
}
