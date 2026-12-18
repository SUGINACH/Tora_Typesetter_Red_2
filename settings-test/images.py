# images.py <outDir> — התמונות לבדיקה בעין, בתיקייה <outDir>/visual:
#   settings/<קבוצה>/<מפתח>.jpg  לפני ואחרי של כל הגדרה (מימין ברירת המחדל, משמאל הערך האחר), עם מסגרת סביב השינוי
#   combined/<n>.jpg             ריצה משולבת: לכל הגדרה בקבוצה, הרכיב שלה לפני ואחרי, באותה ריצה
#   pairs/<מפתחות>.jpg           זוג ידוע: הבסיס מול הצירוף האחרון
#   ui/, failures/, pdf/         צילומי הממשק, עותק של כל תמונות הכשלים, וה-PDF של הבסיס והריצות המשולבות
import sys, os, json, shutil, re
import pymupdf
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
V = os.path.join(OUT, 'visual')
for d in ('settings', 'combined', 'pairs', 'ui', 'failures', 'pdf'):
    os.makedirs(os.path.join(V, d), exist_ok=True)
E = json.load(open(os.path.join(OUT, 'engine.json'), encoding='utf-8'))
U = json.load(open(os.path.join(OUT, 'ui.json'), encoding='utf-8')) if os.path.exists(os.path.join(OUT, 'ui.json')) else {'settings': {}}
DPI = 90
docs, pages = {}, {}

def page(pdf, i):
    k = (pdf, i)
    if k not in pages:
        if pdf not in docs: docs[pdf] = pymupdf.open(os.path.join(OUT, pdf))
        d = docs[pdf]; i = min(i, len(d) - 1)
        p = d[i].get_pixmap(dpi=DPI)
        pages[k] = Image.frombytes('RGB', (p.width, p.height), p.samples)
        if len(pages) > 80: pages.pop(next(iter(pages)))
    return pages[k]

try:
    FONT = ImageFont.truetype('arial.ttf', 15)
except Exception:
    FONT = ImageFont.load_default()
safe = lambda s: re.sub(r'[^\w.+-]+', '_', s)

def crop_pair(basePdf, pdf, at, pad=28, label=None):
    a, b = page(basePdf, at['page']).copy(), page(pdf, at['page']).copy()
    if a.size != b.size: b = b.resize(a.size)
    W, H = a.size
    if at.get('bbox'):
        s = W / float(at.get('pageW') or 793.7)
        x0, y0, x1, y1 = [v * s for v in at['bbox']]
        for im in (a, b): ImageDraw.Draw(im).rectangle([x0 - 4, y0 - 4, x1 + 4, y1 + 4], outline=(200, 30, 30), width=2)
        x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)
        if x1 - x0 < W * 0.5: c = (x0 + x1) / 2; x0, x1 = max(0, c - W * 0.25), min(W, c + W * 0.25)
        if y1 - y0 < H * 0.18: c = (y0 + y1) / 2; y0, y1 = max(0, c - H * 0.09), min(H, c + H * 0.09)
        if y1 - y0 > H * 0.6: y1 = y0 + H * 0.6
        box = tuple(int(v) for v in (x0, y0, x1, y1))
        a, b = a.crop(box), b.crop(box)
    gap, top = 14, (22 if label else 0)
    out = Image.new('RGB', (a.width * 2 + gap, a.height + top), (255, 255, 255))
    out.paste(a, (a.width + gap, top)); out.paste(b, (0, top))
    d = ImageDraw.Draw(out)
    d.line([(a.width + gap // 2, top), (a.width + gap // 2, out.height)], fill=(170, 170, 170), width=2)
    if label: d.text((6, 3), label, fill=(20, 20, 20), font=FONT)
    return out

def stack(ims, width=1100):
    ims = [im if im.width <= width else im.resize((width, int(im.height * width / im.width))) for im in ims]
    out = Image.new('RGB', (max(i.width for i in ims), sum(i.height for i in ims) + 10 * len(ims)), (255, 255, 255))
    y = 0
    for im in ims: out.paste(im, (0, y)); y += im.height + 10
    return out

made = 0
for key, r in E['settings'].items():
    sh = r.get('shot')
    if not sh or not sh.get('kinds'): continue
    at = sh['kinds'][0]['at']
    sub = os.path.join('settings', safe(r.get('panel') or 'other'))
    os.makedirs(os.path.join(V, sub), exist_ok=True)
    rel = sub.replace('\\', '/') + '/' + safe(key) + '.jpg'
    ims = [crop_pair(sh['basePdf'], sh['pdf'], k['at']) for k in sh['kinds'][:3] if k.get('at')]
    (stack(ims) if len(ims) > 1 else ims[0]).save(os.path.join(V, rel), quality=74, optimize=True)
    r['img'] = rel; made += 1
    if r.get('result') == 'fail': shutil.copy(os.path.join(V, rel), os.path.join(V, 'failures', safe(key) + '.jpg'))

for c in E['combined']:
    if not c.get('pdf'): continue
    ims = []
    for m in c.get('marks', []):
        for k in m['kinds'][:1]:
            if k.get('at'): ims.append(crop_pair(E['base']['pdf'], c['pdf'], k['at'], label=m['key'] + '  ->  ' + k['kind']))
    if ims:
        rel = 'combined/%02d.jpg' % c['n']
        stack(ims).save(os.path.join(V, rel), quality=72, optimize=True); c['img'] = rel
        if c.get('problems'): shutil.copy(os.path.join(V, rel), os.path.join(V, 'failures', 'combined-%02d.jpg' % c['n']))
    shutil.copy(os.path.join(OUT, c['pdf']), os.path.join(V, 'pdf', 'combined-%02d.pdf' % c['n']))
shutil.copy(os.path.join(OUT, E['base']['pdf']), os.path.join(V, 'pdf', 'base.pdf'))

for p in E['pairs']:
    if p.get('pdf') and p.get('at') and p['at'].get('at'):
        rel = 'pairs/' + safe('+'.join(p['keys'])) + '.jpg'
        crop_pair(E['base']['pdf'], p['pdf'], p['at']['at'], label=' + '.join(p['keys'])).save(os.path.join(V, rel), quality=72, optimize=True); p['img'] = rel

for key, u in U['settings'].items():
    if u.get('shot') and os.path.exists(os.path.join(OUT, u['shot'])):
        im = Image.open(os.path.join(OUT, u['shot'])).convert('RGB')
        rel = 'ui/' + safe(key) + '.jpg'; im.save(os.path.join(V, rel), quality=78, optimize=True); u['img'] = rel
        if u.get('result') == 'fail': shutil.copy(os.path.join(V, rel), os.path.join(V, 'failures', 'ui-' + safe(key) + '.jpg'))

json.dump(E, open(os.path.join(OUT, 'engine.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
if U['settings']: json.dump(U, open(os.path.join(OUT, 'ui.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('images:', made, 'settings,', sum(1 for c in E['combined'] if c.get('img')), 'combined,', sum(1 for p in E['pairs'] if p.get('img')), 'pairs')
