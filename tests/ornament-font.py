# python ornament-font.py <תיקיית הפלט של ornament-font.test.js> — השוואת פיקסלים של שני קובצי ה-PDF והטקסט המועתק
import sys, pymupdf as fitz, numpy as np
D = sys.argv[1]; a, b = fitz.open(f'{D}/orn_svg.pdf'), fitz.open(f'{D}/orn_font.pdf')
assert len(a) == len(b); worst = (0, 0); pua = 0; diff_text = 0
for i in range(len(a)):
    x, y = (np.frombuffer(p.get_pixmap(dpi=100, colorspace=fitz.csGRAY).samples, dtype=np.uint8).astype(int) for p in (a[i], b[i]))
    d = np.abs(x - y); worst = max(worst, (float((d > 90).mean()) * 1e6, i))
    ta, tb = a[i].get_text(), b[i].get_text(); pua += sum(0xE000 <= ord(c) <= 0xF8FF or c == '\ufffd' for c in tb); diff_text += ta.split() != tb.split()
print('עמודים', len(a), 'פיקסלים שונים (למיליון) בעמוד הגרוע', worst, 'תווים זרים', pua, 'עמודים עם טקסט שונה', diff_text)
sys.exit(1 if pua or diff_text or worst[0] > 60 else 0)
