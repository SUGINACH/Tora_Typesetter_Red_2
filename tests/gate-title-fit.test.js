// gate-title-fit.test.js <תיקיית התוכנה> <שכפול R2> — שם חלק ארוך או גדול אינו מאבד את שער החלק
// ב-d52 כותרת 1 ארוכה (או בגודל 80) נדחפה לעמוד רגיל: שער החלק נעלם והתוכן לא נשמר.
// עכשיו הכותרת מוקטנת עד שתיכנס: יש שער חלק, התוכן נשמר, והטקסט בשער אינו יוצא מהתיבה.
// כותרת קצרה בגודל הרגיל אינה מוקטנת כלל.
'use strict';
const [APP, R2] = process.argv.slice(2);
(async () => {
  const H = await require('./engine-harness')(APP, R2);
  const para = 'פסקה רגילה של הספר עם כמה מילים בה כדי למלא שורות. '.repeat(30);
  let bad = 0;
  for (const [n, size] of [[3, null], [12, null], [25, null], [60, null], [3, 80], [12, 80]]) {
    const h1 = 'כותרת 1 - חלק א - ' + 'הלכות שבת ומועדים '.repeat(n);
    const o = { ...H.settings };
    if (size) o['heading-1-size-pt'] = size;
    const r = H.typeset(h1 + '\nכותרת 2 - סימן א\n' + para + '\n', o, {});
    const gate = r.pages.find((p) => p.type === 'shaar-sub');
    const lay = gate && gate.shaarLayout;
    const bottom = lay ? Math.max(...lay.blocks.map((b) => b.yTop + b.h)) : Infinity;
    const inBox = lay && bottom <= lay.box.y + lay.box.h + 0.5;
    const shrunk = r.events.toTraceV2().events.some((e) => e.label === 'gate-heading-shrunk');
    const ok = !!gate && r.contentPreserved && inBox && (n === 3 && !size ? !shrunk : true);
    console.log(`${ok ? 'עבר ' : 'נכשל'} ${n * 3 + 4} מילים, גודל ${size || 'רגיל'}: שער ${gate ? 'יש' : 'אין'}, תוכן ${r.contentPreserved ? 'נשמר' : 'חסר'}, בתיבה ${inBox ? 'כן' : 'לא'}${shrunk ? ', הוקטנה' : ''}`);
    if (!ok) bad++;
  }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
