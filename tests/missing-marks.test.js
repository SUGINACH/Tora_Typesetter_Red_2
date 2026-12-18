// missing-marks.test.js <תיקיית התוכנה> <שכפול R2> — אזהרה על טעם או ניקוד שהגופן אינו מכיל
// גופן בלי טעמים (FrankReal) מדווח עם המילים; גופן עם טעמים (Guttman Rashi) אינו מדווח;
// הערה מדווחת לפי גופן ההערות; ובלי טעמים בטקסט אין דיווח. העימוד אינו משתנה מהבדיקה.
'use strict';
const fs = require('fs'), path = require('path');
const [APP, R2] = process.argv.slice(2);
(async () => {
  const H = await require('./engine-harness')(APP, R2);
  const fr = H.R('typography/font-resolver');
  const FD = path.join(R2, 'red-build/ui/assets/imud/fonts');
  fr.registerFont('Guttman Rashi', new Uint8Array(fs.readFileSync(path.join(FD, 'Guttman-Rashi-Normal.ttf'))), { source: 'manual' });
  fr.registerFont('Frank Ruhl Libre', new Uint8Array(fs.readFileSync(path.join(FD, 'FrankRuhlLibre-VF.ttf'))), { source: 'manual' });
  const verse = 'בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים אֵ֥ת הַשָּׁמַ֖יִם וְאֵ֥ת הָאָֽרֶץ׃';
  const text = 'כותרת 1 - פרק\n' + verse + ' ועוד מילים רגילות בפסקה.\n';
  const run = (o, t) => H.typeset(t || text, { ...H.settings, 'f-note-body-font': 'Guttman Rashi', ...o }, {});
  let bad = 0;
  const ok = (cond, msg) => { console.log((cond ? 'עבר  ' : 'נכשל ') + msg); if (!cond) bad++; };

  const a = run({ 'body-font': 'FrankReal' });
  const ra = (a.missingMarks || []).find((r) => r.family === 'FrankReal');
  ok(ra && ra.taamim && ra.words >= 6, `גופן בלי טעמים מדווח (${ra ? ra.words + ' מילים, ' + ra.chars.length + ' סימנים' : 'אין דיווח'})`);

  const b = run({ 'body-font': 'Guttman Rashi' });
  ok(!(b.missingMarks || []).some((r) => r.family === 'Guttman Rashi' && r.taamim), 'גופן עם טעמים אינו מדווח');

  const c = run({ 'body-font': 'Guttman Rashi', 'f-note-body-font': 'Frank Ruhl Libre' }, 'כותרת 1 - פרק\nפסקה [הערה עם פָּסוּק֖ וְטַ֣עַם] ועוד.\n');
  ok((c.missingMarks || []).some((r) => r.family === 'Frank Ruhl Libre' && r.taamim), 'הערה נבדקת בגופן ההערות');

  const d = run({ 'body-font': 'FrankReal' }, 'כותרת 1 - פרק\nפסקה רגילה בלי טעמים.\n');
  ok(Array.isArray(d.missingMarks) && d.missingMarks.length === 0, 'בלי טעמים בטקסט אין דיווח');

  const a2 = run({ 'body-font': 'FrankReal' });
  ok(a.layoutHash === a2.layoutHash && a.modelHash === a2.modelHash, 'הבדיקה אינה משנה את העימוד');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
