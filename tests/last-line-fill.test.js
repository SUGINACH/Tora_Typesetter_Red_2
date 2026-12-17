// node last-line-fill.test.js <APP> <R2> — מילוי השורה האחרונה: אין רווח מוגזם, התוכן נשמר, והמנגנון אינו נוגע במה שלא ביקשו
const fs = require('fs'), path = require('path'), assert = require('assert');
const [, , APP, R2] = process.argv;
const isFmt = /^[\u200e\u200f\u2066-\u2069\u202a-\u202e\u00ad]+$/;
/** הרווחים החיים בשורה, ביחס לרווח הרגיל */
const gapsOf = (ln) => {
  const ws = ln.words.filter((w) => w.fontKey !== 'window' && !isFmt.test(w.text)).sort((a, b) => b.x - a.x), out = [];
  for (let k = 1; k < ws.length; k++) { const g = ws[k - 1].x - (ws[k].x + ws[k].w); if (!((ws[k].mk || ws[k - 1].mk) && g < 0.01)) out.push(g / (0.26 * ln.sizePt * 96 / 72)); }
  return { gaps: out, ink: ws.length ? ws[0].x + ws[0].w - ws[ws.length - 1].x : 0 };
};
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const run = (text, s) => H.typeset(text, { ...H.settings, ...s }, {});
  const FILL = { 'body-last-line-align': 'fill' };
  const bodyOf = (r) => r.pageModel.pages.flatMap((p) => p.lines.map((l) => ({ ...l, page: p.index }))).filter((l) => l.kind === 'paragraph' && l.area === 'column');
  for (const name of ['no_long', 'mid_long']) {
    const text = fs.readFileSync(path.join(R2, 'audits', `${name}_test_text.txt`), 'utf8').replace(/\r\n?/g, '\n');
    const off = run(text, {}), on = run(text, FILL);
    assert(on.contentPreserved, name + ': התוכן נשמר');
    // הגבולות והגדרת החלופה אינם משפיעים כשהמילוי כבוי
    assert.strictEqual(JSON.stringify(run(text, { 'last-line-fill-max-gap': 400, 'last-line-fill-fallback': 'right' }).pageModel), JSON.stringify(off.pageModel));
    const words = (r) => { const m = new Map(); for (const l of bodyOf(r)) m.set(l.sourceTokenId, (m.get(l.sourceTokenId) || '') + ' ' + [...l.words].sort((x, y) => y.x - x.x).map((w) => w.text).join(' ')); return m; };
    const a = words(off), b = words(on);
    for (const [t, s] of a) assert.strictEqual(b.get(t), s, 'מילים זזו בפסקה ' + t);
    let filled = 0, centered = 0, tight = 0; const bad = [];
    for (const l of bodyOf(on)) {
      const { gaps, ink } = gapsOf(l);
      if (l.words.length && ink > l.w + 1.2 && !l.windowWords) bad.push('גלישה: ' + l.words.map((w) => w.text).join(' '));
      if (gaps.length && Math.min(...gaps) < 0.79) bad.push('רווח קטן מדי ' + Math.min(...gaps));
      if (gaps.some((g) => g < 0.97)) tight++;
      if (!l.isLast) continue;
      if (l.align === 'justify') { filled++; if (Math.abs(ink - l.w) > 1.2) bad.push('לא מלאה'); if (gaps.length && Math.max(...gaps) > 2.51) bad.push('רווח גדול מדי ' + Math.max(...gaps)); } else centered++;
    }
    assert.deepStrictEqual(bad, []);
    const worst = (r) => { const g = bodyOf(r).filter((l) => !l.isLast).map((l) => Math.max(0, ...gapsOf(l).gaps)); return g.filter((x) => x > 2.51).length / g.length; };
    assert(worst(on) <= worst(off) + 0.005, `${name}: שורות דלילות ${worst(on)} מול ${worst(off)}`);
    assert(filled > 0.4 * (filled + centered), `${name}: מולאו רק ${filled} מ-${filled + centered}`);
    assert.strictEqual(JSON.stringify(run(text, FILL).pageModel), JSON.stringify(on.pageModel), 'אותו קלט, אותו פלט');
    console.log(`${name}: מולאו ${filled}, ממורכזות ${centered}, שורות צפופות ${tight}, עמודים ${off.pageModel.pages.length}→${on.pageModel.pages.length}, דלילות ${(worst(off) * 100).toFixed(1)}%→${(worst(on) * 100).toFixed(1)}%`);
  }
  const one = run('כותרת 2 - א\nדבר קצר מאוד.', FILL);
  assert(bodyOf(one).every((l) => l.align === 'center'), 'פסקה של שורה קצרה נשארת ממורכזת');
  assert(bodyOf(run('כותרת 2 - א\nדבר קצר מאוד.', { ...FILL, 'last-line-fill-fallback': 'right' })).every((l) => l.align === 'right'));
  // הכותב מפריד מילים גם כשהרווח צפוף
  const text = fs.readFileSync(path.join(R2, 'audits/no_long_test_text.txt'), 'utf8').replace(/\r\n?/g, '\n'), r = run(text, FILL);
  const e = H.R('output/export-api').exportPdfFromModel(r.pageModel, r.settings, new Uint8Array(fs.readFileSync(path.join(R2, 'red-build/ui/assets/imud/fonts/FrankReal-Bold.ttf'))), 'T');
  assert(e.ok, e.error);
  if (process.argv[4]) fs.writeFileSync(process.argv[4], e.bytes);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
