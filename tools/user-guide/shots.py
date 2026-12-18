# shots.py <settingsDir> <outImgDir> — לכל הגדרה: העמוד הראשון שנראה אחרת מהמקור, לפני ואחרי, חתוך סביב השינוי.
# כותב את התוצאה בחזרה ל-index.json (result: changed/same, page, img).
import sys, os, json
import pymupdf
from PIL import Image, ImageChops

SD, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
DPI = 96
idx = json.load(open(os.path.join(SD, 'index.json'), encoding='utf-8'))
base = pymupdf.open(os.path.join(SD, '_base.pdf'))
cache = {}

def img(doc, i):
    p = doc[i].get_pixmap(dpi=DPI)
    return Image.frombytes('RGB', (p.width, p.height), p.samples)

def base_img(i):
    if i not in cache: cache[i] = img(base, i)
    return cache[i]

for key, rec in idx.items():
    f = os.path.join(SD, key + '.pdf')
    if rec.get('result') not in ('pdf', 'changed') or not os.path.exists(f):
        continue
    d = pymupdf.open(f)
    found = None; best = -1
    # העמוד שבו השינוי הגדול ביותר (גוף הטקסט ולא רק מספרי העמודים בתוכן)
    for i in range(min(len(d), len(base))):
        a, b = base_img(i), img(d, i)
        if a.size != b.size:
            if not found: found = (i, None)
            continue
        m = ImageChops.difference(a, b).convert('L').point(lambda v: 255 if v > 24 else 0)
        bb = m.getbbox()
        if bb:
            n = sum(m.histogram()[255:])
            if n > best: best, found = n, (i, bb)
    if not found and len(d) != len(base):
        found = (min(len(d), len(base)) - 1, None)
    if not found:
        rec['result'] = 'same'; continue
    i, bb = found
    a = base_img(min(i, len(base) - 1)); b = img(d, min(i, len(d) - 1))
    if a.size != b.size:
        b = b.resize(a.size)
        bb = None
    W, H = a.size
    if bb:
        pad = 40
        x0, y0, x1, y1 = max(0, bb[0] - pad), max(0, bb[1] - pad), min(W, bb[2] + pad), min(H, bb[3] + pad)
        # לא פחות משליש עמוד, כדי שיהיה הקשר
        if x1 - x0 < W * 0.45: c = (x0 + x1) / 2; x0, x1 = max(0, int(c - W * 0.225)), min(W, int(c + W * 0.225))
        if y1 - y0 < H * 0.25: c = (y0 + y1) / 2; y0, y1 = max(0, int(c - H * 0.125)), min(H, int(c + H * 0.125))
        a, b = a.crop((x0, y0, x1, y1)), b.crop((x0, y0, x1, y1))
    gap = 16
    out = Image.new('RGB', (a.width * 2 + gap, a.height), (255, 255, 255))
    # מימין: ברירת המחדל. משמאל: הערך האחר
    out.paste(a, (a.width + gap, 0)); out.paste(b, (0, 0))
    for x in (a.width + gap // 2 - 1, a.width + gap // 2):
        for y in range(a.height): out.putpixel((x, y), (190, 190, 190))
    name = key + '.jpg'
    out.save(os.path.join(OUT, name), quality=72, optimize=True)
    rec.update(result='changed', page=i + 1, img=name, crop=bool(bb))

json.dump(idx, open(os.path.join(SD, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
cnt = {}
for r in idx.values(): cnt[r.get('result')] = cnt.get(r.get('result'), 0) + 1
print(cnt)
