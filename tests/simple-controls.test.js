// node simple-controls.test.js <APP> <R2> — כל פקד בממשק הפשוט משנה את הספר בפועל, וכל ערך שהוא מציע חוקי
'use strict';
const path = require('path'), fs = require('fs'), crypto = require('crypto'), assert = require('assert');
const APP = path.resolve(process.argv[2]), R2 = path.resolve(process.argv[3]);
const { SECTIONS } = require(path.join(APP, 'ui/simple/controls'));
const { findKey } = require(path.join(APP, 'engine/core/settings-registry'));
const { isLegal } = require(path.join(APP, 'ui/store/settings-store'));
const { BINDINGS } = require(path.join(APP, 'ui/precise/bindings.generated'));
const P = 'ומבואר מדברי הראשונים דיש לחלק בין הדבקים, דהיכא דאיכא תרתי לטיבותא אזלינן לקולא (עיין שם באריכות גדולה), ובזה יש ליישב את דברי הרמב"ם והשולחן ערוך בדוחק. ';
// מסמך קטן שיש בו כל מה שהפקדים נוגעים בו: שני חלקים, סימנים, כותרות משנה, הערות, מקורות, סוגריים ומפתח
const DOC = ['כותרת 0 - הקדמה', P.repeat(3), ...['ראשון', 'שני'].flatMap((part) => [`כותרת 1 - חלק ${part}`,
  ...[1, 2, 3].flatMap((i) => [`כותרת 2 - דיני מחיצה ${part} ${i}`, `${P.repeat(4)}[הערה ${i} ${P.repeat(3)}]`, `כותרת 3 - בגדר שחיטה ${i}`, `כותרת 7 - ביאור הדברים ${i}`,
    `${P.repeat(5)}[מקור: שבת לא ע"א] ${P}[עוד הערה ${P.repeat(5)}]`, P.repeat(6), `${P.repeat(5)}ועיין שם`])])].join('\n');

(async () => {
  const base = await require('./engine-harness')(APP, R2, { 'imud-book-title': 'שם הספר' });
  const { exportPdfFromModel } = base.R('output/export-api');
  const font = new Uint8Array(fs.readFileSync(path.join(R2, 'red-build/ui/assets/imud/fonts/FrankReal-Bold.ttf')));
  const hash = (b) => crypto.createHash('sha1').update(b).digest('hex');
  /** הספר בהגדרות האלה: חתימת המודל, והקובץ שיוצא ממנו כשהמודל לבדו אינו מספיק להכריע */
  const book = (s) => {
    const settings = { ...base.settings, ...s }, r = base.typeset(DOC, settings); let pdf;
    assert(r.contentPreserved, `התוכן נשמר: ${JSON.stringify(s)}`);
    return { model: hash(JSON.stringify(r.pageModel)), pdf: () => pdf || (pdf = hash((() => { const p = exportPdfFromModel(r.pageModel, r.settings || settings, font, 'T'); assert(p.ok, p.error); return p.bytes; })())) };
  };
  // ההגדרות שגודל הדף, המסגרת וגודל השער משנים נראות רק בציור, ולכן מודל זהה נבדק שוב בקובץ ה-PDF
  const same = (a, b) => a.model === b.model && a.pdf() === b.pdf();
  // המצב שבו פקד תלוי מוצג: מה שהוא תלוי בו פעיל
  const ON = { 'header-enabled': true, 'siman-enabled': true, 'shaar-main-enabled': true, 'toc-general-enabled': true, 'toc-detail-enabled': true, 'index-sources-enabled': true, 'index-subjects-enabled': true, 'first-word-mode': 'drop', 'page-num-position': 'bottom-center', 'index-subjects-headings': 'h2' };
  const seen = new Set(), dead = []; let controls = 0, values = 0;
  for (const sec of SECTIONS) for (const c of sec.controls) {
    controls++;
    const keys = c.keys || [c.key], def = findKey(keys[0]), name = keys[0];
    for (const k of keys) { assert(findKey(k), `${k} רשומה`); assert(!seen.has(k), `${k} מופיעה פעם אחת`); seen.add(k); }
    assert(BINDINGS.some((b) => b.id === name), `${name} מוכרת לפקדים`);
    if (c.hintValue) assert(findKey(c.hintValue), c.hintValue);
    const ctx = c.when ? ON : {};
    if (c.when) { assert(c.when({ ...base.settings, ...ctx }), `${name} מוצג במצב הזה`); assert(!c.when(Object.fromEntries(Object.keys(base.settings).map((k) => [k, k === 'page-num-position' ? 'none' : false]))), `${name} מוסתר כשאין לו השפעה`); }
    const now = { ...base.settings, ...ctx }[name], list = c.options ? Object.keys(c.options) : def.enum;
    const tries = list ? list.map((v) => (def.type === 'number' ? Number(v) : v))
      : def.type === 'bool' ? [true, false]
        : def.type === 'number' ? (now ? [now * 0.8, now * 1.2] : [-2, 2]).map((v) => Math.min(def.max, Math.max(def.min, v)))
          : def.type === 'font' ? ['Livorna', 'FrankReal'] : ['טקסט לבדיקה'];
    for (const v of tries) assert(isLegal(def, v), `${name}=${v} חוקי`);
    // בספר הבדיקה הקצר ההערות הרציפות נכנסות תמיד בעמוד של הסמן, ולכן המקום נבדק כשכל הערה בשורה משלה
    // לשון נקייה ניכרת רק במספר 270 ומעלה, וכותרת עליונה מתקצרת רק כשהיא ארוכה מדי
    const extra = name === 'index-subjects-enabled' ? { 'index-subjects-headings': 'h2' } : name === 'fn-placement-mode' ? { 'footnote-run-on': false, 'footnote-rule-gap-px': 0 }
      : name === 'page-num-clean-language' ? { 'page-num-initial-value': 270 } : name === 'header-long-title' ? { 'header-recto-center-size-pt': 28, 'header-verso-center-size-pt': 28, 'imud-book-title': 'שם הספר הארוך מאוד - ובו ביאורים רבים' } : {};
    const at = (v) => book({ ...ctx, ...extra, ...Object.fromEntries(keys.map((k) => [k, v])) });
    const shown = tries.map(at);
    values += tries.length;
    if (list || def.type === 'bool') { // כל שתי אפשרויות נותנות ספר שונה
      for (let i = 0; i < tries.length; i++) for (let j = i + 1; j < tries.length; j++) if (same(shown[i], shown[j])) dead.push(`${name}: ${tries[i]} = ${tries[j]}`);
    } else { // מספר, גופן וטקסט: כל ערך חדש ניכר
      const before = book({ ...ctx, ...extra });
      tries.forEach((v, i) => { if (v !== now && same(shown[i], before)) dead.push(`${name}: ${v} בלי השפעה`); });
    }
  }
  assert.deepStrictEqual(dead, [], 'פקדים בלי השפעה');
  console.log(`${controls}/${controls} פקדים עברו, ${values} ערכים`);
})().catch((e) => { console.error(e.message); process.exit(1); });
