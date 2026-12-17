// node shaar-text-scale.test.js <APP> — גודל הטקסט בשער לפי התיבה: היחס, הלוך ושוב, שינוי ידני וגבולות
const fs = require('fs'), path = require('path'), assert = require('assert');
const APP = path.resolve(process.argv[2]), R = (p) => require(path.join(APP, p));
const { scaleOf, rescale, untouched, ROLE_SIZES } = R('ui/store/shaar-text-scale'), { getDefaultSettings, findKey } = R('engine/core/settings-registry'), { splitSubtitleSize } = R('engine/output/project-io');
const D = getDefaultSettings();
for (const role of ['main', 'sub', 'back']) {
  const items = JSON.parse(fs.readFileSync(path.join(APP, `ui/public/assets/imud/shaar_${role}.index.json`), 'utf8')), ref = (i) => `imud:shaar-${role}:${i.id}`;
  const base = items.find((i) => i.id.startsWith('ext_40_')), size = (b) => [210 - b.right - b.left, 297 - b.top - b.bottom];
  assert.strictEqual(scaleOf(items, ref(base)), 1); for (const r of ['', 'none', 'imud:x:y']) assert.strictEqual(scaleOf(items, r), 1);
  assert(items.every((i) => !/^סט \d/.test(i.name)), 'לכל סט יש שם'); assert.strictEqual(new Set(items.map((i) => i.name)).size, items.length, 'השמות שונים');
  let s = { ...D }, from = 1;
  for (const i of [...items, ...items.slice().reverse(), base]) { // מעבר בין כל הציורים וחזרה לסט 40
    const to = scaleOf(items, ref(i)), [w, h] = size(i.box), [w0, h0] = size(base.box);
    assert(Math.abs(to - Math.min(w / w0, h / h0)) < 0.001);
    s = { ...s, ...rescale(role, s, from, to, findKey) };
    for (const k of ROLE_SIZES[role]) assert(Math.abs(s[k] - D[k] * to) <= 0.051 + 1e-9, `${i.name} ${k}: ${s[k]} במקום ${D[k] * to}`);
    from = to;
  }
  assert.deepStrictEqual(s, D, 'חזרה לסט 40 מחזירה את הגדלים במדויק'); assert(untouched(role, s, findKey));
  const k = ROLE_SIZES[role][0];
  assert.strictEqual(rescale(role, { ...D, [k]: 10 }, 0.5, 1, findKey)[k], 20, 'גודל ששונה ביד נשמר ביחס');
  assert.strictEqual(rescale(role, { ...D }, 0.5, 0.8, findKey)[k], Math.round(D[k] * 8) / 10, 'גדלים שעוד לא הותאמו');
  for (const v of [0.01, 9]) for (const [key, x] of Object.entries(rescale(role, D, 1, v, findKey))) assert(x >= findKey(key).min && x <= findKey(key).max);
}
assert.strictEqual(splitSubtitleSize({ 'shaar-subtitle-size-pt': 30 })['shaar-sub-subtitle-size-pt'], 30); assert.deepStrictEqual(splitSubtitleSize({}), {});
console.log('shaar-text-scale: הכול עבר');
