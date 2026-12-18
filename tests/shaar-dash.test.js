// shaar-dash.test.js <תיקיית התוכנה> <שכפול R2> — שורה בשער אינה נפתחת במקף
// תת-כותרת ארוכה עם « - » באמצע: בכל אורך שנבדק, אף שורה של השער אינה מתחילה במקף
// שעומד לבדו, והמילים כולן נשארות (אותו טקסט באותו סדר).
'use strict';
const [APP, R2] = process.argv.slice(2);
(async () => {
  const H = await require('./engine-harness')(APP, R2, { 'measure-impl': 'shaped' }); // ב-d52 נשבר כך רק במדידה של HarfBuzz
  const DASH = /^[-\u2013\u2014\u05BE]$/;
  let bad = 0, tried = 0, dashLines = 0;
  // המקרים שנשברו ב-d52 לפני המקף (גודל תת-הכותרת, מספר מילים, אורך המילה שלפני המקף), ועוד שכנים
  for (const [size, k, j] of [[30, 9, 3], [40, 6, 5], [30, 9, 2], [40, 6, 4], [null, 9, 3]]) for (const title of [null, 'ספר משנת חכמים על הלכות שבת - חלק ראשון']) {
    const sub = 'מילה '.repeat(k) + 'ב'.repeat(j) + ' - חידושים והערות על סדר נזיקין';
    const o = { ...H.settings, 'imud-book-subtitle': sub };
    if (size) o['shaar-subtitle-size-pt'] = size;
    if (title) o['imud-book-title'] = title;
    const r = H.typeset('כותרת 1 - חלק א - הלכות שבת וסדר יום טוב ומועדים\nפסקה קצרה.\n', o, H.env);
    const p = r.pageModel.pages.find((pg) => pg.type === 'shaar-main');
    if (!p) continue;
    tried++;
    const lines = (p.lines || []).filter((l) => l.kind === 'shaar-content').map((l) => (l.words || []).map((w) => w.text));
    if (lines.some((ws) => ws.length && DASH.test(ws[0]))) { dashLines++; bad++; console.log(`נכשל k=${k} j=${j}: שורה נפתחת במקף`); }
    if (!lines.map((ws) => ws.join(' ')).join(' ').includes(sub)) { bad++; console.log(`נכשל k=${k} j=${j}: הטקסט אינו שלם`); }
  }
  console.log(`${tried} שערים נבדקו, ${dashLines} עם שורה שנפתחת במקף`);
  process.exit(tried && !bad ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
