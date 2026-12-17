# python render-samples.py <תיקיית קובצי הגופנים> — מצייר ב-samples את תמונת הייחוס של כל גופן שב-content.js
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont
here = os.path.dirname(os.path.abspath(__file__))
fonts = json.loads(subprocess.run(['node', '-e', "console.log(JSON.stringify(require('./content.js').fonts.map(f=>[f.key,f.file])))"], cwd=here, capture_output=True, text=True, encoding='utf-8', check=True).stdout)
W, M = 1600, 40
rtl = lambda s: s[::-1].translate(str.maketrans('()[]', ')(]['))
ROWS = [('אבגדהוזח', 190), ('טיכךלמםנן', 190), ('סעפףצץקרשת', 190), ('LTR1234567890', 90), ('.,:;!?\'"-–()[]*', 90), ('בראשית ברא אלקים את השמים ואת הארץ', 88),
        ('והנה אף על פי שנתבאר הדבר בדברי הראשונים (עיין שם), מכל מקום יש לומר', 44)]
for key, file in fonts:
    path, strips = os.path.join(sys.argv[1], file), []
    for text, size in ROWS:
        shown = text[3:] if text.startswith('LTR') else rtl(text)
        font = ImageFont.truetype(path, size)
        box = font.getbbox(shown)
        if box[2] - box[0] > W - 2 * M: # שורה רחבה מהתמונה מוקטנת
            font = ImageFont.truetype(path, int(size * (W - 2 * M) / (box[2] - box[0]))); box = font.getbbox(shown)
        strip = Image.new('L', (W, box[3] - box[1] + 50), 255)
        ImageDraw.Draw(strip).text((W - M - box[2], 25 - box[1]), shown, font=font, fill=0)
        strips.append(strip)
    out, y = Image.new('L', (W, sum(s.height for s in strips)), 255), 0
    for s in strips: out.paste(s, (0, y)); y += s.height
    out.quantize(16).save(os.path.join(here, 'samples', key + '.png'), optimize=True)
