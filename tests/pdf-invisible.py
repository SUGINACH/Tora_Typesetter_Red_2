# python pdf-invisible.py <לפני.pdf> <אחרי.pdf> — תווי כיוון בלתי נראים אינם נכתבים ל-PDF, ושאר האותיות במקומן
import sys, pymupdf as fitz
HIDDEN = set('\u200b\u200c\u200d\u200e\u200f\u202a\u202b\u202c\u202d\u202e\ufeff')
chars = lambda p: [(c['c'], round(c['origin'][0], 1), round(c['origin'][1], 1)) for b in p.get_text('rawdict')['blocks'] for l in b.get('lines', []) for s in l['spans'] for c in s['chars']]
a, b = fitz.open(sys.argv[1]), fitz.open(sys.argv[2]); assert len(a) == len(b); before = after = moved = 0
for x, y in zip(a, b):
    A, B = chars(x), chars(y); before += sum(c[0] in HIDDEN for c in A); after += sum(c[0] in HIDDEN for c in B)
    moved += len({c for c in A if c[0] not in HIDDEN and c[0] != ' '} ^ {c for c in B if c[0] not in HIDDEN and c[0] != ' '})
print('תווים נסתרים לפני', before, 'אחרי', after, 'אותיות שזזו', moved); sys.exit(1 if after or moved else 0)
