// book-endnotes.test.js <תיקיית התוכנה> <שכפול R2> — «הערת סיום ספר», ושם הפרק ברשימה שבסוף הספר
// 1. בהערות בסוף כל פרק: «הערת סיום ספר - …» נדפסת בעמודי ההערות שבסוף הספר, ו«הערת סיום - …» בסוף הפרק.
// 2. כשההערות בסוף הספר: שני הסוגים נדפסים שם, כמו קודם.
// 3. מספור לפי פרק עם הערות בסוף הספר: מעל ההערות של כל פרק מודפס שם הפרק, ממורכז.
// 4. בלי מספור לפי פרק אין שמות פרקים ברשימה. התוכן נשמר בכל המקרים.
'use strict';
const [APP, R2] = process.argv.slice(2);
(async () => {
  const H = await require('./engine-harness')(APP, R2);
  const body = (k) => 'פסקה ראשונה בפרק עם הערה [הערה ' + k + ' בתוך הפסקה] ועוד מילים רבות בגוף הפסקה. '.repeat(3);
  const text = 'כותרת 2 - סימן ראשון\n' + body('א') + '\nהערת סיום - הערה גלויה של הפרק הראשון\nהערת סיום ספר - הערה גלויה לסוף הספר\n'
    + 'כותרת 2 - סימן שני\n' + body('ב') + '\n';
  const S = { ...H.settings, 'note-placement-mode': 'endnotes' };
  const wordsOf = (r, pred) => r.pageModel.pages.filter(pred).flatMap((p) => (p.lines || []).map((l) => (l.words || []).map((w) => w.text).join(' '))).join(' | ');
  const isEn = (p) => p.type === 'endnotes';
  let bad = 0;
  const ok = (c, m) => { console.log((c ? 'עבר  ' : 'נכשל ') + m); if (!c) bad++; };

  const a = H.typeset(text, { ...S, 'endnote-scope': 'chapter' }, {});
  const aEn = wordsOf(a, isEn), aBody = wordsOf(a, (p) => !isEn(p));
  ok(aEn.includes('לסוף הספר') && !aBody.includes('לסוף הספר'), 'בסוף כל פרק: «הערת סיום ספר» בעמודי ההערות שבסוף הספר');
  ok(aBody.includes('של הפרק הראשון') && !aEn.includes('של הפרק הראשון'), 'בסוף כל פרק: «הערת סיום» נשארת בסוף הפרק');
  ok(a.contentPreserved, 'בסוף כל פרק: התוכן נשמר');

  const b = H.typeset(text, { ...S, 'endnote-scope': 'book' }, {});
  const bEn = wordsOf(b, isEn);
  ok(bEn.includes('לסוף הספר') && bEn.includes('של הפרק הראשון') && b.contentPreserved, 'בסוף הספר: שני הסוגים שם, והתוכן נשמר');
  ok(!bEn.includes('סימן ראשון'), 'בלי מספור לפי פרק אין שמות פרקים ברשימה');

  const c = H.typeset(text, { ...S, 'endnote-scope': 'book', 'footnote-reset-policy': 'chapter' }, {});
  const enPages = c.pageModel.pages.filter(isEn);
  const lines = enPages.flatMap((p) => p.lines || []);
  const head1 = lines.find((l) => (l.words || []).map((w) => w.text).join(' ') === 'סימן ראשון');
  const head2 = lines.find((l) => (l.words || []).map((w) => w.text).join(' ') === 'סימן שני');
  ok(!!head1 && !!head2, 'מספור לפי פרק: שם כל פרק מעל ההערות שלו');
  if (head1) {
    const lo = Math.min(...head1.words.map((w) => w.x)), hi = Math.max(...head1.words.map((w) => w.x + w.w));
    const pg = enPages.find((p) => (p.lines || []).includes(head1)), cols = pg.geometry.columns || [];
    const centred = cols.some((cl) => Math.abs((lo + hi) / 2 - (cl.x + cl.w / 2)) < 2) || Math.abs((lo + hi) / 2 - (cols[0].x + (cols[cols.length - 1].x + cols[cols.length - 1].w - cols[0].x) / 2)) < 2;
    ok(centred, 'שם הפרק ממורכז בטור');
  }
  const order = lines.map((l) => (l.words || []).map((w) => w.text).join(' '));
  const i1 = order.indexOf('סימן ראשון'), i2 = order.indexOf('סימן שני');
  const n2 = order.findIndex((t) => t.includes('הערה ב'));
  ok(i1 >= 0 && i2 > i1 && n2 > i2, 'הסדר: פרק ראשון, ההערות שלו, ואז הפרק השני וההערות שלו');
  ok(c.contentPreserved, 'מספור לפי פרק: התוכן נשמר');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
