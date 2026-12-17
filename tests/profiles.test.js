// node profiles.test.js <APP> <R2> — כל פרופיל שבא עם התוכנה נותן ספר תקין: תוכן שלם, כותרת עליונה בלי חפיפה, ומספר עמוד פעם אחת
'use strict';
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.resolve(process.argv[2]), R2 = path.resolve(process.argv[3]);
(async () => {
  const { DEMO_DOCUMENT } = require(path.join(APP, 'ui/precise/demo-document'));
  const books = { 'מסמך ההדגמה': DEMO_DOCUMENT, no_long: fs.readFileSync(path.join(R2, 'audits/no_long_test_text.txt'), 'utf8') };
  let n = 0; const bad = [];
  for (const p of require(path.join(APP, 'profiles'))) {
    const H = await require('./engine-harness')(APP, R2, p.settings);
    for (const [name, text] of Object.entries(books)) {
      const r = H.typeset(text, H.settings), at = (pg) => `${p.name}, ${name}, עמוד ${pg.index + 1}`; let heads = 0, numbers = 0;
      assert(r.contentPreserved, `${p.name}, ${name}: התוכן נשמר`);
      for (const pg of r.pageModel.pages) {
        const slots = (pg.header ? Object.values(pg.header.slots) : []).filter((s) => s && s.text).sort((a, b) => a.x - b.x);
        if (slots.length) heads++;
        slots.forEach((s, i) => { if (i && s.x < slots[i - 1].x + slots[i - 1].w + 4) bad.push(`${at(pg)}: «${slots[i - 1].text}» על «${s.text}»`); if (s.x < 0 || s.x + s.w > pg.geometry.width) bad.push(`${at(pg)}: כותרת מחוץ לדף`); });
        // מספר העמוד: בתחתית או בכותרת העליונה, לא בשניהם
        const top = p.settings['header-recto-left-source'] === 'page-num' && slots.some((s) => s.text.length <= 4), below = !!(pg.folio && pg.folio.text);
        if (top && below) bad.push(`${at(pg)}: מספר העמוד מודפס פעמיים`); if (top || below) numbers++;
      }
      assert(heads > 5 && numbers > 5, `${p.name}, ${name}: יש כותרות ומספרים (${heads}, ${numbers})`); n++;
    }
  }
  assert.deepStrictEqual(bad, []);
  console.log(`${n} ספרים עברו`);
})().catch((e) => { console.error(e.message); process.exit(1); });
