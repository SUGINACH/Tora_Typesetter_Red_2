// pdf-background.test.js <תיקיית התוכנה> <שכפול R2> <גופן.ttf> <פלט.pdf> — רקע עמוד ב-PDF: הטקסט נשאר גלוי
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const [APP, R2, FONT, OUT] = process.argv.slice(2);
(async () => {
  const H = await require('./engine-harness')(APP, R2), { exportPdfFromModel } = H.R('output/export-api'), font = new Uint8Array(fs.readFileSync(FONT));
  const text = 'כותרת 1 - פרק\nכותרת 2 - סימן\n' + 'מאימתי קורין את שמע בערבין משעה שהכהנים נכנסים לאכול בתרומתן עד סוף האשמורה הראשונה. '.repeat(40);
  const on = { 'page-bg-regular-mode': 'color', 'page-bg-regular-color': '#f0d080', 'page-bg-regular-opacity': 100, 'page-bg-h1-open-mode': 'color', 'page-bg-h1-open-color': '#f0d080', 'page-bg-h1-open-opacity': 100 };
  const make = (o) => { const r = H.typeset(text, { ...H.settings, ...o }, {}), e = exportPdfFromModel(r.pageModel, r.settings, font, 'T'); return { r, pdf: Buffer.from(e.pdf || e.bytes || e) }; };
  const a = make({}), b = make(on); fs.writeFileSync(OUT, b.pdf);
  const streams = (p) => { const out = []; let i = 0; while ((i = p.indexOf('stream\n', i)) >= 0) { const s = i + 7, e = p.indexOf('endstream', s); let d = p.subarray(s, e); try { d = zlib.inflateSync(d); } catch (x) { /* לא דחוס */ } const t = d.toString('latin1'); if (/ Tf /.test(t)) out.push(t); i = e; } return out; };
  let bad = 0, pages = 0;
  for (const t of streams(b.pdf)) { const bg = t.search(/0\.94\d* 0\.82\d* 0\.5\d* rg/); if (bg < 0) continue; pages++; if (bg > t.indexOf('BT')) bad++; }
  const same = a.r.layoutHash === b.r.layoutHash;
  console.log(`${pages} עמודים עם רקע, ב-${bad} הרקע אחרי הטקסט; העימוד ${same ? 'זהה' : 'השתנה'}`);
  process.exit(pages && !bad && same ? 0 : 1);
})();
