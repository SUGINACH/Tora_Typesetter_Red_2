// node ornament-font.test.js <APP> <R2> <OUT> — עיטורים כגופן: אותו מקום ומראה, בלי תווים זרים בהעתקה, וכל עיטור ממופה
const fs = require('fs'), path = require('path'), assert = require('assert');
const [, , APP, R2, OUT] = process.argv;
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const { registerAssets } = H.R('decoration/asset-registry'), { registerFont } = H.R('typography/measure-api'), { exportPdfFromModel } = H.R('output/export-api');
  const { FAMILY, glyphInk } = H.R('decoration/ornament-font'), { ATOMIC_SPACE, PAREN_MARK, MARK_TAG } = H.R('core/pua-text'), { GLYPHS } = H.R('decoration/ornament-glyphs');
  const A = path.join(APP, 'ui/public/assets/imud'), load = (f) => JSON.parse(fs.readFileSync(path.join(A, f), 'utf8'));
  const cols = { 'orn-ud': 'ornaments_up_down.json', 'orn-lr': 'ornaments_left_right.json', divider: 'section_dividers.json', 'hdr-orn': 'header_ornaments.json' };
  let n = 0;
  for (const [c, f] of Object.entries(cols)) { const items = load(f); registerAssets(c, items); for (const it of items) { assert(GLYPHS[`imud:${c}:${it.id}`], `אין תו ל-${c}:${it.id}`); n++; } }
  for (const [cp] of Object.values(GLYPHS)) assert(cp >= 0xE200 && cp < 0xF900 && ![ATOMIC_SPACE, PAREN_MARK, MARK_TAG].includes(String.fromCharCode(cp)), 'תו שמור');
  assert(!glyphInk('constructor', { x: 0, y: 0, w: 1, h: 1 }) && !glyphInk('imud:shaar-main:x', { x: 0, y: 0, w: 1, h: 1 }));
  const reg = registerFont(FAMILY, new Uint8Array(fs.readFileSync(path.join(A, 'ornaments.ttf'))));
  assert(reg.ok, reg.error);
  const { glyphIdOf } = H.R('typography/font-metrics');
  for (const [k, [cp]] of Object.entries(GLYPHS)) assert(glyphIdOf(reg.profile, String.fromCharCode(cp)) > 0, `התו של ${k} חסר בגופן`);
  const text = fs.readFileSync(path.join(R2, 'audits/mid_long_test_text.txt'), 'utf8').replace(/\r\n/g, '\n');
  const orn = { 'h2-orn-bottom': 'pyramid', 'h2-orn-top': 'image', 'imud-orn-top': 'imud:orn-ud:orn_ud_022', 'h3-side-orn': 'scroll', 'h2-orn-side': 'image', 'imud-orn-side': 'imud:orn-lr:orn_lr_5', 'chapter-end-ornament': 'image', 'imud-chapter-end': 'imud:divider:ext_22_svg', 'siman-enabled': true, 'siman-orn-kind': 'lance' };
  const cat = new Map([...load('fonts-extended.json'), ...load('imud-fonts.json')].map((e) => [e.family, e.file])), bf = H.settings['body-font'];
  const font = new Uint8Array(fs.readFileSync(path.join(R2, 'red-build/ui/assets/imud/fonts', cat.get(bf))));
  const out = {};
  for (const on of [false, true]) {
    const r = H.typeset(text, { ...H.settings, ...orn, 'ornaments-as-font': on }, {}), e = exportPdfFromModel(r.pageModel, r.settings, font, bf);
    assert(e.ok, e.error);
    out[on] = { r, size: e.bytes.length, glyphs: r.pageModel.pages.reduce((a, p) => a + (p.decorations || []).filter((d) => d.glyph).length, 0) };
    fs.writeFileSync(path.join(OUT, `orn_${on ? 'font' : 'svg'}.pdf`), e.bytes);
  }
  const used = new Set(out.true.r.pageModel.pages.flatMap((p) => (p.decorations || []).filter((d) => d.glyph).map((d) => d.kind)));
  console.log([...used].join(' '));
  assert(out.true.glyphs > 20 && out.false.glyphs === 0);
  assert.strictEqual(out.true.r.layoutHash, out.false.r.layoutHash, 'העימוד השתנה');
  console.log(n, 'עיטורי ספרייה ממופים;', out.true.glyphs, 'עיטורים נכתבו כתו; PDF', out.false.size, '→', out.true.size);
})().catch((e) => { console.error(e); process.exit(1); });
