// node proof-pdf.test.js <APP> <txt> <font.ttf> <out.pdf> — ה-PDF להדפסה זהה עם ובלי המודול; ה-PDF למגיה נוסף עליו בלבד
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [, , APP, TXT, FONT, OUT] = process.argv;
const { typeset } = require(path.resolve(APP, 'engine/core/pipeline'));
const { exportPdfFromModel } = require(path.resolve(APP, 'engine/output/export-api'));
const { proofMarks } = require(path.resolve(APP, 'audit/proof-pdf'));
const { bookTension } = require(path.resolve(APP, 'audit/proof-runner'));
const s = { 'measure-impl': 'table' };
const r = typeset(fs.readFileSync(TXT, 'utf8'), s, {});
const font = fs.readFileSync(FONT), sha = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);
const a = exportPdfFromModel(r.pageModel, s, font, 'T'), marks = proofMarks(r.pageModel, bookTension(r));
const b = exportPdfFromModel(r.pageModel, s, font, 'T', { proof: marks }), c = exportPdfFromModel(r.pageModel, s, font, 'T');
fs.writeFileSync(OUT, b.bytes);
console.log('להדפסה לפני/אחרי', sha(a.bytes), sha(c.bytes), a.bytes.length, 'למגיה', sha(b.bytes), b.bytes.length);
console.log('עמודים', marks.length, 'מספרים', marks.reduce((n, m) => n + m.texts.length, 0), 'סימונים', marks.reduce((n, m) => n + m.bars.length, 0), 'עמודים עם קו', marks.map((m, i) => (m.bars.some((x) => x.w < 2) ? i : null)).filter((x) => x != null).join(','));
const bad = marks.flatMap((m, i) => m.texts.filter((t) => t.x < 2 || t.x + 12 > r.pageModel.pages[i].geometry.width).map(() => i));
if (sha(a.bytes) !== sha(c.bytes) || sha(a.bytes) === sha(b.bytes) || bad.length) { console.error('נכשל', bad); process.exit(1); }
