"""بصائر: مرشّحات صور المستكشف من ويكيميديا كومنز (رخص حرة)، لكل معرّف ستة على الأكثر، مع لوحة معاينة.
يعمل في GitHub Actions وحده (بيئة التطوير لا تصل إلى كومنز). الاختيار النهائي يكون بالنظر في كل صورة."""
# الجولة السابعة: الخيل والتين والزيتون والعنب والنخل والقمح. كانت السادسة: الشمس في الضحى والقمر (سورة الشمس، الآيتان 1 و2).
import json, re, io, os, html, time, urllib.request, urllib.parse
from PIL import Image, ImageDraw

UA = 'RafiqQuranBasair/1.0 (https://github.com/Feras-glitch/rafiq-quran; family learning app)'
Q = {
    'horses-running': ['horses galloping in field', 'wild horses running', 'Arabian horses running free', 'herd of horses galloping', 'horses running dust'],
    'figs-olives': ['figs and olives', 'fresh figs and olives', 'fig and olive still life', 'figs olives table'],
    'grapes': ['grapes on the vine', 'bunch of grapes vineyard', 'green grapes vine', 'red grapes on vine'],
    'date-palms': ['date palms with dates', 'date palm tree fruit', 'date palm oasis', 'palm trees dates bunches'],
    'wheat': ['wheat field ripe', 'wheat ears close up', 'golden wheat field', 'grain field wheat'],
}
LIC_OK = re.compile(r'^(CC0|Public domain|PD|CC BY(-SA)?( [0-9.]+)?)\b', re.I)
BAD = re.compile(r'\b(people|person|persons|man|woman|men|women|child|children|kid|boy|girl|tourist|tourists|portrait|selfie|face|crowd|family|wedding|statue|logo|map|diagram|drawing|painting|illustration|rider|riders|hiker|hikers|camper|cyclist|farmer|nude|text|sign|horse|horses|cow|cows|cattle|sheep|goat|goats|dog|building|buildings|city|skyscraper|tower|road|highway|car|truck|telescope|observatory|antenna)\b', re.I)
OUT = 'basair-candidates7'


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    for k in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as e:
            if k == 3: raise
            time.sleep(3 * (k + 1))


def api(params):
    return json.loads(get('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(params)))


def strip(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s or ''))).strip()


def square(im, n):
    w, h = im.size; m = min(w, h)
    return im.crop(((w - m) // 2, (h - m) // 2, (w - m) // 2 + m, (h - m) // 2 + m)).resize((n, n), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
summary = {}
for pid, qs in Q.items():
    cands, seen = [], set()
    for q in qs:
        r = api({'action': 'query', 'format': 'json', 'generator': 'search', 'gsrnamespace': 6, 'gsrsearch': q + ' filetype:bitmap', 'gsrlimit': 40,
                 'prop': 'imageinfo', 'iiprop': 'url|extmetadata|size|mime', 'iiurlwidth': 900})
        for p in sorted(r.get('query', {}).get('pages', {}).values(), key=lambda p: p.get('index', 0)):
            ii = (p.get('imageinfo') or [{}])[0]; md = ii.get('extmetadata', {})
            lic = strip(md.get('LicenseShortName', {}).get('value', ''))
            desc = strip(md.get('ImageDescription', {}).get('value', ''))[:400]
            cats = strip(md.get('Categories', {}).get('value', ''))
            if p['title'] in seen or ii.get('mime') not in ('image/jpeg', 'image/png'): continue
            if ii.get('width', 0) < 1000 or ii.get('height', 0) < 750 or not LIC_OK.match(lic): continue
            if BAD.search(p['title'] + ' ' + desc + ' ' + cats) and not (pid == 'camels' and not re.search(r'rider|people|person|man|woman|tourist', p['title'] + ' ' + desc + ' ' + cats, re.I)): continue
            seen.add(p['title'])
            cands.append({'title': p['title'], 'page': ii.get('descriptionurl'), 'thumb': ii.get('thumburl'), 'license': lic,
                          'licenseUrl': strip(md.get('LicenseUrl', {}).get('value', '')), 'artist': strip(md.get('Artist', {}).get('value', ''))[:200],
                          'credit': strip(md.get('Credit', {}).get('value', ''))[:200], 'desc': desc, 'query': q})
            if len(cands) >= 6 or sum(1 for c in cands if c['query'] == q) >= 2: break
        if len(cands) >= 6: break
    os.makedirs(f'{OUT}/{pid}', exist_ok=True)
    tiles = []
    for i, c in enumerate(cands, 1):
        try:
            im = Image.open(io.BytesIO(get(c['thumb']))).convert('RGB')
        except Exception as e:
            c['error'] = str(e); continue
        im.save(f'{OUT}/{pid}/{i}.jpg', quality=88)
        c['file'] = f'{i}.jpg'
        t = square(im, 300); d = ImageDraw.Draw(t); d.rectangle((0, 0, 34, 30), fill=(0, 0, 0)); d.text((10, 8), str(i), fill=(255, 255, 0))
        tiles.append(t)
    for part, chunk in ((1, tiles[:6]), (2, tiles[6:12])):
        if not chunk: continue
        sheet = Image.new('RGB', (900, 600), (40, 40, 40))
        for k, t in enumerate(chunk): sheet.paste(t, ((k % 3) * 300, (k // 3) * 300))
        sheet.save(f'{OUT}/{pid}-sheet{"" if part == 1 else 2}.jpg', quality=80)
    json.dump(cands, open(f'{OUT}/{pid}/meta.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    summary[pid] = len([c for c in cands if 'file' in c])
    print(pid, summary[pid])
json.dump(summary, open(f'{OUT}/summary.json', 'w'), indent=1)
