// infobox-window.test.js <APP> <R2> — תיבה בשוליים שהמילה הראשונה שלה נפלה לחלון הפתיחה: המילה נשארת בתיבה (d56)
'use strict';
const path = require('path');
const [APP, R2] = process.argv.slice(2);
(async () => {
  const S = await require(path.join(__dirname, '..', 'tools', 'user-guide', 'render.js')).setup(APP, R2);
  let fail = 0;
  for (const p of [{}, { 'body-font-size-pt': 18 }, { 'body-font': 'David Libre' }]) {
    const r = S.typeset(p);
    const box = r.pageModel.pages.flatMap((pg) => pg.sideNotes || []).find((n) => n.itemKind === 'info-box');
    const good = r.contentPreserved === true && box && box.text.startsWith('תיבת מידע:');
    console.log((good ? 'PASS ' : 'FAIL ') + JSON.stringify(p) + ' התיבה מתחילה ב«תיבת מידע:» ואין טקסט חסר');
    if (!good) fail++;
  }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
