# tools/build-ornament-font.py — בונה מעיטורי ה-SVG קובץ גופן אחד, ואת הטבלה שממפה כל עיטור לתו
#
# הרצה (רק כשספריית העיטורים משתנה):  python tools/build-ornament-font.py
# נדרש: fonttools, shapely. התוצרים נשמרים בריפו:
#   ui/public/assets/imud/ornaments.ttf          הגופן (אפשר גם להתקין אותו ולהשתמש ב-Word)
#   engine/decoration/ornament-glyphs.js         עיטור → תו, מידות התיבה, וגובה הגליף ב-em
import json, subprocess, sys
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely.geometry import Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
UPM, FIRST, MAX_UNITS = 2048, 0xE200, 30000        # E000, E101, E102 תפוסים (engine/core/pua-text.js)
FAMILY, FAMILY_HE = 'Tora Ornaments', 'עיטורי תורה'
TALL = {'shaar-frame-chain': 8}                    # עיטור גבוה מאוד נשמר בכמה em, שלא יאבד דיוק

# הצורות מגיעות מאותו פענוח שמצייר את ה-PDF, כך שהגופן וה-SVG אינם יכולים להיפרד
EXTRACT = r'''
const fs = require('fs'), path = require('path');
const { parseSvgPaint, BUILTIN_SVGS } = require('./engine/decoration/ornament-ink');
const { sanitizeSvg } = require('./engine/decoration/svg-sanitize');
const F = { 'orn-ud': 'ornaments_up_down', 'orn-lr': 'ornaments_left_right', 'hdr-orn': 'header_ornaments', divider: 'section_dividers' };
const out = [];
for (const [k, svg] of Object.entries(BUILTIN_SVGS)) {
  // קו היקף (stroke) של עיגול נכתב כטבעת: עיגול מלא ומעליו עיגול לבן
  const s = svg.replace(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="none" stroke="(#\w+)" stroke-width="([\d.]+)"\/>/g,
    (_, x, y, r, c, w) => `<circle cx="${x}" cy="${y}" r="${+r + w / 2}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${+r - w / 2}" fill="#fff"/>`);
  if (/stroke="#/.test(s)) throw new Error('stroke: ' + k);
  out.push({ key: k, flat: true, ...parseSvgPaint(s) });
}
for (const [col, f] of Object.entries(F)) for (const it of JSON.parse(fs.readFileSync(path.join('ui/public/assets/imud', f + '.json'), 'utf8')))
  out.push({ key: `imud:${col}:${it.id}`, flat: false, ...parseSvgPaint(sanitizeSvg(it.svg).svg) });
process.stdout.write(JSON.stringify(out));
'''


def draw(shapes, pen, sx, height):
    """קווי המתאר כמו שהם: מילוי nonzero זהה ב-SVG ובגופן, וגם החורים."""
    X, Y = (lambda v: v * sx), (lambda v: height - v * sx)
    for sh in shapes:
        for sub in sh['subpaths']:
            started = False
            for seg in sub:
                p = seg['pts']
                if not started:
                    pen.moveTo((X(p[0]), Y(p[1]))); started = True
                    if seg['op'] == 'M': continue
                if seg['op'] == 'L': pen.lineTo((X(p[2]), Y(p[3])))
                elif seg['op'] == 'C': pen.curveTo((X(p[2]), Y(p[3])), (X(p[4]), Y(p[5])), (X(p[6]), Y(p[7])))
            if started: pen.closePath()


def flatten(sub, steps=24):
    pts = []
    for seg in sub:
        p = seg['pts']
        if not pts: pts.append((p[0], p[1]))
        if seg['op'] == 'L': pts.append((p[2], p[3]))
        elif seg['op'] == 'C':
            for i in range(1, steps + 1):
                t = i / steps; u = 1 - t
                pts.append(tuple(u**3 * p[k] + 3 * u * u * t * p[2 + k] + 3 * u * t * t * p[4 + k] + t**3 * p[6 + k] for k in (0, 1)))
    return pts


def draw_flat(shapes, pen, sx, height):
    """צורות מונחות זו על זו (גם לבן על שחור) → מתאר אחד: לבן נגרע, כהה מתווסף."""
    ink = Polygon()
    for sh in shapes:
        body = unary_union([Polygon(q).buffer(0) for q in map(flatten, sh['subpaths']) if len(q) > 2])
        ink = ink.difference(body) if sum(sh['fill']) > 2.9 else ink.union(body)
    for poly in getattr(ink, 'geoms', [ink]):
        for ring, ccw in [(poly.exterior, False)] + [(r, True) for r in poly.interiors]:
            c = list(ring.simplify(0.01).coords)[:-1]
            if ring.is_ccw != ccw: c.reverse()
            pen.moveTo((c[0][0] * sx, height - c[0][1] * sx))
            for x, y in c[1:]: pen.lineTo((x * sx, height - y * sx))
            pen.closePath()


def main():
    items = json.loads(subprocess.run(['node', '-e', EXTRACT], cwd=ROOT, capture_output=True, check=True, encoding='utf8').stdout)
    glyphs, metrics, cmap, names, seen, table = {}, {}, {}, ['.notdef', 'space'], {}, {}
    empty = TTGlyphPen(None).glyph()
    glyphs['.notdef'] = glyphs['space'] = empty
    metrics['.notdef'] = metrics['space'] = (UPM // 4, 0)
    cmap[0x20] = 'space'
    cp = FIRST
    for it in items:
        w, h = it['vbW'], it['vbH']
        fp = json.dumps([w, h, it['shapes']])
        if fp not in seen:                          # אותו ציור באוסף אחר — אותו תו
            sx = min(UPM * TALL.get(it['key'], 1) / h, MAX_UNITS / w)
            tt = TTGlyphPen(None)
            if it['flat']: draw_flat(it['shapes'], tt, sx, h * sx)
            else: draw(it['shapes'], Cu2QuPen(tt, max_err=0.6, reverse_direction=False), sx, h * sx)
            name = f'orn{cp:04X}'
            glyphs[name] = tt.glyph(); cmap[cp] = name; names.append(name)
            metrics[name] = (round(w * sx), 0)
            seen[fp] = (cp, round(h * sx / UPM, 5)); cp += 1
        c, em = seen[fp]
        table[it['key']] = [c, w, h] + ([em] if em != 1 else [])
    assert cp < 0xF8FF
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(names); fb.setupCharacterMap(cmap); fb.setupGlyf(glyphs)
    gl = fb.font['glyf']
    fb.setupHorizontalMetrics({n: (metrics[n][0], getattr(gl[n], 'xMin', 0) or 0) for n in names})
    fb.setupHorizontalHeader(ascent=UPM, descent=0)
    fb.setupNameTable({'familyName': {'en': FAMILY, 'he': FAMILY_HE}, 'styleName': 'Regular', 'uniqueFontIdentifier': f'{FAMILY} 1.0', 'fullName': FAMILY, 'psName': FAMILY.replace(' ', ''), 'version': 'Version 1.0'})
    fb.setupOS2(sTypoAscender=UPM, sTypoDescender=0, sTypoLineGap=0, usWinAscent=UPM, usWinDescent=0, achVendID='TORA')
    fb.setupPost(keepGlyphNames=False)
    fb.font['head'].created = fb.font['head'].modified = 3850000000   # קבוע, כדי שבנייה חוזרת תיתן אותו קובץ
    fb.font.recalcTimestamp = False
    out = ROOT / 'ui/public/assets/imud/ornaments.ttf'
    fb.save(out)
    rows = ',\n'.join(f"  {json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in table.items())
    (ROOT / 'engine/decoration/ornament-glyphs.js').write_text(
        "// engine/decoration/ornament-glyphs.js — נוצר ב-tools/build-ornament-font.py, אין לערוך ביד\n'use strict';\n\n"
        "/** עיטור → [תו, רוחב התיבה, גובה התיבה, גובה הגליף ב-em (1 כשחסר)] */\nconst GLYPHS = {\n" + rows + "\n};\n\n"
        f"module.exports = {{ FAMILY: '{FAMILY}', GLYPHS }};\n", encoding='utf8', newline='\n')
    print(f'{len(table)} עיטורים, {cp - FIRST} תווים, {out.stat().st_size // 1024} KB')


if __name__ == '__main__': sys.exit(main())
