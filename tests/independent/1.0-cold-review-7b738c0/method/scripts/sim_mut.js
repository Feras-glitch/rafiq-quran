const A='/tmp/claude-0/-home-claude/c88df8e6-3634-5850-9e02-3531f8473356/scratchpad/cold28/app/';
const fs=require('fs');
const m=JSON.parse(fs.readFileSync(A+'data/mushaf.json','utf8'));
const AC=require(A+'activity-core.js');
const p=AC.similarPairs(m);
console.log('similar pairs',p.length, 'cross-surah', p.filter(x=>x.a.surah!==x.b.surah).length);
const by={}; for(const x of p){by[x.prefix]=(by[x.prefix]||0)+1}; console.log('by prefix',by);
for(const x of p.slice(0,12)) console.log(x.prefix, x.a.surah+':'+x.a.ayah, x.a.words.join(' '), '|', x.b.surah+':'+x.b.ayah, x.b.words.join(' '));
const g=AC.repeatGroups(m); console.log('repeat groups',g.length); for(const x of g) console.log(x.surah, x.words.join(' '), x.places.map(p=>p.ayah).join(','));
// known mutashabihat not caught: e.g. 81:6 / 82:3 ; 78:... check a few
const find=(s,a,s2,a2)=>p.some(x=>(x.a.surah==s&&x.a.ayah==a&&x.b.surah==s2&&x.b.ayah==a2));
console.log('81:6 vs 82:3 (وإذا البحار سجرت/فجرت)',find(81,6,82,3));
console.log('69:19 vs 84:7 (فأما من أوتي كتابه بيمينه)',find(69,19,84,7));
console.log('70:22-35 vs 23 (not in scope)');
console.log('79:34 vs 80:33 (فإذا جاءت الطامة/الصاخة)',find(79,34,80,33));
console.log('88:17.. 75:1 vs 90:1 (لا أقسم بيوم القيامة/بهذا البلد)',find(75,1,90,1));
console.log('77:15 refrain etc');
console.log('68:15 vs 83:13 (إذا تتلى عليه آياتنا قال أساطير الأولين) identical ayat:', p.some(x=>x.a.surah==68&&x.a.ayah==15));
