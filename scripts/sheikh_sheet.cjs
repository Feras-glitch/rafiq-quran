// Builds docs/SHEIKH_REVIEW_SHEET_AR.html: everything a certified sheikh must approve before a child uses the app.
// node scripts/sheikh_sheet.cjs > docs/SHEIKH_REVIEW_SHEET_AR.html
const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..'),M=require(path.join(root,'dist/mushaf-core.js')),RQ=require(path.join(root,'dist/core.js'));
const data=JSON.parse(fs.readFileSync(path.join(root,'dist/data/mushaf.json'),'utf8')),font=fs.readFileSync(path.join(root,'dist/assets/uthmanic_hafs.ttf')).toString('base64');
const words=data.words,byAyah=new Map();for(const w of words){const k=w[1]+':'+w[2];if(!byAyah.has(k))byAyah.set(k,[]);byAyah.get(k).push(w);}
const name=id=>RQ.surahs.find(s=>s.id===id).name,ar=n=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
const text=(s,a)=>byAyah.get(s+':'+a).filter(w=>!M.isMarker(w)).map(w=>w[4]).join(' ');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
// 1) every place a daily portion ends inside an ayah, for every quota, walking each surah as a child would (review 0.37: the 0.37 sheet claimed all cuts were on waqf; 12 were raw).
const QL={ayah:'يوم خفيف (آية)','1':'سطر','2':'سطران','3':'٣ سطور','6':'٦ سطور','10':'١٠ سطور',page:'صفحة',pages2:'صفحتان'};
const SIGN=[[/\u06D6/,'صلى (الوصل أولى)'],[/\u06D7/,'قلى (الوقف أولى)'],[/\u06D8/,'م (لازم)'],[/\u06DA/,'ج (جائز)'],[/\u06DB/,'∴ (معانقة)']];
const signOf=t=>(SIGN.find(([r])=>r.test(t))||[null,'بلا علامة'])[1];
const ix=M.index(data),cuts=[];let raw=0,total=0;
for(const q of M.QUOTAS){for(const s of RQ.surahs){let cursor=0;for(let n=0;n<400;n++){const p=M.plan(data,s.id,1,s.count,q,cursor),d=M.details(data,p);total++;if(d.endsMidVerse){const w=ix.words.get(p.toWord);if(!M.anyEnd(data,ix,p.toWord))raw++;const resume=[];for(let id=p.toWord+1;resume.length<4;id++){const x=ix.words.get(id);if(!x||x[1]!==w[1]||x[2]!==w[2])break;if(!M.isMarker(x))resume.push(x[4]);}cuts.push({quota:q,surah:s.id,ayah:w[2],word:w[4],wordNo:w[3],sign:signOf(w[4]),resume:resume.join(' ')});}const next=M.nextStart(data,p,s.id,1,s.count);if(next===null)break;cursor=next;}}}
const cutKeys=new Map();for(const c of cuts){const k=c.surah+':'+c.ayah+':'+c.wordNo;if(!cutKeys.has(k))cutKeys.set(k,{...c,quotas:[]});if(!cutKeys.get(k).quotas.includes(c.quota))cutKeys.get(k).quotas.push(c.quota);}
const row=(cells)=>'<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>';
const sig='<td class="sig"><label><input type="checkbox"> يُقبل</label> <label><input type="checkbox"> يُعدَّل</label><div class="note-line"></div></td>';
let html=`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ورقة مراجعة الشيخ المجاز — رفيق القرآن</title><style>
@font-face{font-family:Hafs;src:url(data:font/ttf;base64,${font}) format('truetype')}
body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#1c2b26;line-height:1.7}h1{font-size:22px}h2{font-size:18px;margin-top:28px;border-bottom:2px solid #184b41;padding-bottom:4px}
.q{font-family:Hafs;font-size:26px;line-height:2.2;color:#000}.hl{background:#fff2b3;border-bottom:3px solid #aa8a45}
table{border-collapse:collapse;width:100%;margin:8px 0}td,th{border:1px solid #bbb;padding:6px 8px;vertical-align:top;text-align:right}th{background:#eef3f0;font-size:13px}
.sig{width:190px;font-size:13px}.note-line{border-bottom:1px dotted #888;height:26px;margin-top:6px}.meta{font-size:13px;color:#444}.box{border:1px solid #bbb;padding:10px;margin:8px 0}
@media print{h2{break-after:avoid}tr{break-inside:avoid}}
</style></head><body>
<h1>ورقة مراجعة الشيخ المجاز — رفيق القرآن</h1>
<p class="meta">النسخة 0.39-test · حفص عن عاصم · طبعة مصحف المدينة 1421هـ · جزء تبارك وجزء عم (السور 67–114) · أُنشئت آليًا من بيانات التطبيق يوم ${new Date().toISOString().slice(0,10)}.</p>
<div class="box">فضيلة الشيخ، هذه كل المواضع التي يتخذ فيها التطبيق قرارًا يمس المعنى أو الوقف. كل سطر يحتاج علامة «يُقبل» أو «يُعدَّل» مع التعديل المقترح. ما سواها نصٌّ وترتيب من قاعدة مجمع الملك فهد دون تدخل.</div>
<h2>١. الوحدات المتصلة (لا تُقطع الحصة داخلها) — ${ar(data.units.items.length)} وحدة</h2>
<p class="meta">المقصود: آيات لا يُفهم بعضها دون بعض، فلا يُعطى الطفل بعضها في يوم وبعضها في يوم آخر. هل القائمة صحيحة؟ هل تنقصها وحدات؟</p>
<p class="meta">اعتمدها المالك مؤقتًا في 0.39 من المراجعة العلمية: الأربع عشرة الأولى بعد حكم المراجع عليها (أُبقيت أو عُدّلت)، ثم وحدات لازمة مقترحة لا يصح الابتداء بثانيتها. الحالة: غير مراجَعة.</p>
<table><tr><th>الموضع</th><th>الأصل</th><th>النص</th><th>قرار الشيخ</th></tr>`;
const ORIGIN={kept:'أصلية، أبقاها المراجع',revised:'أصلية، عدّلها المراجع',proposed:'مقترحة (لازمة)'};
for(const u of data.units.items){const t=[];for(let a=u.from;a<=u.to;a++)t.push(text(u.surah,a)+' ﴿'+ar(a)+'﴾');html+=row([`سورة ${name(u.surah)}<br>${ar(u.from)}–${ar(u.to)}`,ORIGIN[u.origin]||'',`<div class="q">${esc(t.join(' '))}</div>`]).replace('</tr>',sig+'</tr>');}
html+=`</table><h2>١ب. وحدات مفضّلة — ${ar((data.units.preferred||[]).length)} (لا يفرضها التطبيق الآن)</h2><p class="meta">لا تُقطع ما أمكن. هل يُلزم بها التطبيق، أو بعضها، وأين نقطة القطع الداخلية المقبولة إن طالت؟</p><table><tr><th>الموضع</th><th>النص</th><th>قرار الشيخ</th></tr>`;
for(const u of data.units.preferred||[]){const t=[];for(let a=u.from;a<=u.to;a++)t.push(text(u.surah,a)+' ﴿'+ar(a)+'﴾');html+=row([`سورة ${name(u.surah)}<br>${ar(u.from)}–${ar(u.to)}`,`<div class="q">${esc(t.join(' '))}</div>`]).replace('</tr>',sig+'</tr>');}
html+=`</table><div class="box">وحدات يقترحها الشيخ إضافةً: <div class="note-line"></div><div class="note-line"></div><div class="note-line"></div></div>
<h2>٢. نهاية الحصة داخل آية — ${ar(cutKeys.size)} موضعًا</h2>
<p class="meta">قاعدة 0.38: لا تنتهي حصة أبدًا في غير موضع وقف. إن لم تتسع الحصة لإكمال الآية (بسطر زائد على الأكثر) وقف التطبيق عند آخر كلمة عليها علامة وقف جائزة خارج الوحدات المتصلة، فإن لم توجد أكمل الآية ولو زادت الحصة. فُحص ذلك آليًا على مسار كل سورة بكل مقدار (${ar(total)} حصة، القطع بلا علامة: ${ar(raw)})، وفحصت الاختبارات أيضًا البدء من كل آية بكل مقدار. الكلمة المظللة آخر ما يقرؤه الطفل في اليوم، ويبدأ اليوم التالي بالكلمات في العمود الرابع. هل الوقف جائز حسن، والابتداء حسن؟</p>
<table><tr><th>الموضع والمقادير</th><th>الآية والوقف</th><th>العلامة</th><th>يبدأ اليوم التالي بـ</th><th>قرار الشيخ</th></tr>`;
for(const c of cutKeys.values()){const ws=byAyah.get(c.surah+':'+c.ayah).filter(w=>!M.isMarker(w)).map(w=>w[3]===c.wordNo?`<span class="hl">${esc(w[4])}</span>`:esc(w[4])).join(' ');html+=row([`سورة ${name(c.surah)}<br>الآية ${ar(c.ayah)}<br><span class="meta">بمقدار: ${c.quotas.map(q=>QL[q]).join('، ')}</span>`,`<div class="q">${ws} ﴿${ar(c.ayah)}﴾</div>`,esc(c.sign),`<div class="q">${esc(c.resume)}…</div>`]).replace('</tr>',sig+'</tr>');}
html+=`</table>
<h2>٢ب. علامات وقف موقوفة — لا يُقطع عليها حتى يحكم الشيخ</h2>
<p class="meta">التطبيق يعرض طبعة المدينة 1421هـ. هذه المواضع مستبعدة الآن من نقاط القطع: علامة تختلف في طبعة 1405هـ (74:31)، أو وقف منعه المراجع داخل «إذا» طويلة (89:23). إن أجازها الشيخ أُعيدت.</p>
<table><tr><th>الموضع</th><th>الكلمة</th><th>العلامة في 1421هـ</th><th>سبب الإيقاف</th><th>قرار الشيخ</th></tr>`;
for(const k of M.DISPUTED_WAQF){const [su,ay,wn]=k.split(':').map(Number),w=byAyah.get(su+':'+ay).find(x=>x[3]===wn);html+=row([`سورة ${name(su)} ${ar(ay)}`,`<div class="q">${esc(w[4])}</div>`,esc(signOf(w[4])),k==='74:31:6'?'«لا» في طبعة 1405هـ':'منعه المراجع داخل «إذا» الطويلة 89:21–23'] ).replace('</tr>',sig+'</tr>');}
html+=`</table>
<h2>٣. البسملة</h2>
<p class="meta">تُعرض البسملة في أول كل سورة من قاعدة المجمع (كلمات 1:1) وتُسمع قبل الآية الأولى بصوت القارئ المختار. النص كما يراه الطفل:</p>
<div class="q box">${esc(data.metadata.basmala.text)}</div>
<h2>٤. التلقين</h2>
<p class="meta">لكل آية: يسمع الطفل الشيخ ٣ مرات (مرتين فوق ٨ سنوات)، ثم يردّد بعده ٣ مرات في سكوت بطول الآية، ثم يقرأ معه مرة، ثم وحده مرة، ثم يربط الآية بالتي قبلها. القارئان: الشيخ محمود خليل الحصري (المصحف المعلّم) والشيخ أيمن سويد. هل التسلسل والقارئان مناسبان لطفل بين ٦ و١٢ سنة؟</p>
<table><tr><th>البند</th><th>قرار الشيخ</th></tr>${row(['تسلسل التلقين (اسمع – ردّد – معًا – وحدك – ربط)']).replace('</tr>',sig+'</tr>')}${row(['القارئ الأول: الحصري المعلّم']).replace('</tr>',sig+'</tr>')}${row(['القارئ الثاني: أيمن سويد']).replace('</tr>',sig+'</tr>')}${row(['حكايات السور وجمل التعليمات يسجلها ولي الأمر أو المعلم بصوته (لا صوت مولّد آليًا)']).replace('</tr>',sig+'</tr>')}</table>
<h2>٥. التوقيع</h2>
<div class="box">اسم الشيخ: <span class="note-line" style="display:inline-block;width:60%"></span><br>الإجازة والسند (اختياري): <span class="note-line" style="display:inline-block;width:50%"></span><br>التاريخ: <span class="note-line" style="display:inline-block;width:30%"></span> &nbsp; التوقيع: <span class="note-line" style="display:inline-block;width:30%"></span></div>
<p class="meta">بعد التوقيع يُغيَّر وضع الوحدات في بيانات التطبيق من «أولي» إلى «مُراجَع» مع اسم المراجع وتاريخه.</p>
</body></html>`;
process.stdout.write(html);
