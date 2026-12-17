// node side-note-anchor.test.js <APP> <R2> [תיקיית PDF] — כותרת הצד מול ראש, אמצע וסוף הפסקה, לפי האותיות
const fs = require('fs'), path = require('path'), assert = require('assert');
const [, , APP, R2, OUT] = process.argv;
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const { registeredFonts } = H.R('typography/measure-api'), { hebrewHeightEmOf } = H.R('typography/font-metrics');
  const em = (f) => (registeredFonts.get(f) && hebrewHeightEmOf(registeredFonts.get(f))) || 0.55;
  const text = fs.readFileSync(path.join(R2, 'audits/no_long_test_text.txt'), 'utf8').replace(/\r\n?/g, '\n');
  const run = (s) => H.typeset(text, { ...H.settings, ...s }, {});
  const body = (r) => JSON.stringify(r.pageModel.pages.map((p) => p.lines.filter((l) => l.kind !== 'side-note')));
  const items = (r) => r.pageModel.pages.flatMap((p) => (p.sideNotes || []).map((s) => {
    const own = p.lines.filter((l) => l.area === 'column' && String(l.sourceTokenId) === String(s.anchorId)), half = (l) => l.x + l.w / 2 > 397; // אמצע הדף
    const col = own.filter((l) => half(l) === half(own[0])), rows = p.lines.filter((l) => l.kind === 'side-note' && Math.abs(l.x - s.x) < 1 && l.y > s.yTop - 1 && l.y < s.yTop + s.heightPx - 1);
    const win = own.length && own[0].words.find((w) => w.fontKey === 'window'), px = (pt) => pt * 96 / 72;
    const top = own.length && Math.min(own[0].baselineY - em(H.settings['body-font']) * px(own[0].sizePt), win ? win.baselineY - em(H.settings['first-word-font']) * px(win.sizePt) : Infinity);
    return { page: p.index, side: s.x, id: s.noteId, yTop: s.yTop, h: s.heightPx, own: own.length, top, bottom: own.length && col[col.length - 1].baselineY,
      nTop: rows[0].baselineY - em(s.stampCtx && s.stampCtx.fontName || 'Hadassah Friedlaender') * px(rows[0].sizePt), nBottom: rows[rows.length - 1].baselineY };
  }));
  const old = run({ 'side-note-anchor': 'line-box' }), base = run({}), n = items(old).length;
  assert(n > 100);
  const d = { top: (i) => i.nTop - i.top, middle: (i) => (i.nTop + i.nBottom - i.top - i.bottom) / 2, bottom: (i) => i.nBottom - i.bottom };
  for (const [mode, off] of [['top', 0], ['middle', 0], ['bottom', 0], ['top', 3], ['top', -2]]) {
    const r = run({ 'side-note-anchor': mode, 'side-note-offset-mm': off }), it = items(r), want = off * 96 / 25.4;
    assert.strictEqual(it.length, n, 'אף כותרת לא נעלמה'); assert(r.contentPreserved);
    assert.strictEqual(body(r), body(old), 'הטקסט עצמו לא זז');
    assert(it.every((i) => i.own), mode + ': כל כותרת בעמוד של הפסקה שלה');
    const by = new Map(); for (const i of it) { const k = i.page + '|' + i.side; by.set(k, [...(by.get(k) || []), i]); }
    for (const l of by.values()) { l.sort((a, b) => a.yTop - b.yTop); l.forEach((i, k) => k && assert(i.yTop >= l[k - 1].yTop + l[k - 1].h + 7.9, 'חפיפה בעמוד ' + i.page)); }
    const exact = it.filter((i) => Math.abs(d[mode](i) - want) < 0.6).length;
    // מי שאינו בדיוק במקום: נדחק על ידי שכן, או נעצר בגבול העמוד
    const free = it.filter((i) => Math.abs(d[mode](i) - want) >= 0.6 && by.get(i.page + '|' + i.side).length === 1 && i.yTop > 140 && i.yTop + i.h < 900);
    assert.deepStrictEqual(free, [], `${mode} ${off}`);
    console.log(`${mode} ${off}: ${exact} מתוך ${n} בדיוק במקום, השאר נדחקו על ידי שכן או גבול העמוד`);
    if (OUT && !off) { const e = H.R('output/export-api').exportPdfFromModel(r.pageModel, r.settings, new Uint8Array(fs.readFileSync(path.join(R2, 'red-build/ui/assets/imud/fonts/FrankReal-Bold.ttf'))), 'T'); fs.writeFileSync(path.join(OUT, `side-${mode}.pdf`), e.bytes); }
  }
  assert.strictEqual(JSON.stringify(items(base)), JSON.stringify(items(run({ 'side-note-anchor': 'top' }))), 'ברירת המחדל: ראש');
})().catch((e) => { console.error(e.message || e); process.exit(1); });
