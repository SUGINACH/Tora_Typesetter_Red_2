// node edition.test.js <APP> <R2> — השוואת מהדורות: מה זז, ואיפה זה התחיל
const fs = require('fs'), path = require('path'), assert = require('assert');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3], NAME = process.argv[4] || 'mid_long';
const { editionStamp, compareEdition, validStamp } = require(path.join(APP, 'audit/edition'));
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const text = fs.readFileSync(path.join(R2, `audits/${NAME}_test_text.txt`), 'utf8').replace(/\r\n/g, '\n');
  const typeset = (t, o) => { const r = H.typeset(t, { ...H.settings, ...o }, {}); assert(r.contentPreserved); return r.pageModel; };
  const A = typeset(text);
  const stamp = JSON.parse(JSON.stringify(editionStamp(A, '2026-12-17')));
  assert(validStamp(stamp)); assert(!validStamp(null)); assert(!validStamp({ v: 1, pages: [], heads: [] }));
  const t0 = Date.now(), same = compareEdition(stamp, A);
  console.log(`חותם ${JSON.stringify(stamp).length} תווים, ${stamp.pages.length} עמודים, ${stamp.heads.length} כותרות, השוואה ${Date.now() - t0} מ"ש`);
  assert.equal(same.same, same.before); assert.equal(same.ranges.length, 0); assert.equal(same.heads.length, 0);

  // עמוד אמת: מיקום כל עמוד ישן לפי מספר המילים שלפניו, כי כאן יודעים מה נוסף ואיפה
  const bodyWords = (m) => m.pages.filter((p) => p.pageNumber != null && !/^(toc|index|blank|shaar|custom)/.test(p.type));
  const show = (r) => r.ranges.slice(0, 6).map((x) => `${x.first}–${x.last} (${x.count}, ${Math.round(x.stay * 100)}%)`).join(' | ');

  // 1. הוספת משפט ארוך לפסקה באמצע הספר
  const lines = text.split('\n');
  let k = Math.floor(lines.length / 2); while (lines[k].length < 300 || /^כותרת|\[/.test(lines[k])) k++;
  const extra = ' ועוד יש להוסיף כאן ביאור ארוך שלא היה במהדורה הראשונה, ובו כמה וכמה מילים שנכתבו רק לצורך הבדיקה הזאת'.repeat(6) + '.';
  const B = typeset(lines.map((l, i) => (i === k ? l + extra : l)).join('\n'));
  const r = compareEdition(stamp, B);
  console.log('הוספה:', `זהים ${r.same}/${r.before}, עברו עמוד ${r.moved}, כותרות ${r.heads.length}`, show(r));
  assert(r.ranges.length >= 1 && r.same > 0);
  const marker = B.pages.find((p) => p.lines.some((l) => l.words.map((w) => w.text).join(' ').includes('רק לצורך הבדיקה')));
  console.log('התוספת בעמוד', marker.folioDisplay, '— השינוי מתחיל בעמוד', r.ranges[0].first);
  assert.equal(r.ranges[0].first, marker.folioDisplay);
  // כל מה שלפני התוספת זהה
  assert(r.pages.slice(0, r.ranges[0].from).every((p) => p.same));
  // אימות מול החותם של המהדורה החדשה: «זהה» ⇔ אותן מילים ראשונות באותו מספר עמוד, בעמוד הזה ובבא אחריו
  const nb = editionStamp(B), at = new Map(nb.pages.map((p, i) => [p[0], i]));
  const mism = r.pages.filter((p, i) => { const j = at.get(p.label); const eq = (a, b) => (a && a[2]) === (b && b[2]); return p.same !== (j != null && eq(stamp.pages[i], nb.pages[j]) && eq(stamp.pages[i + 1], nb.pages[j + 1])); });
  console.log('אי התאמות לאימות:', mism.length); assert.equal(mism.length, 0);
  assert(r.ranges[0].toEnd);
  console.log('הזזה', r.ranges[0].shiftMin, r.ranges[0].shiftMax, [...new Set(r.pages.map((p) => p.shift))].join(','));
  // כותרות: כל «עברה» מאומתת מול הרשימות
  for (const h of r.heads) assert(h.kind === 'moved' && h.from !== h.to && B.pages[h.index].folioDisplay === h.to, JSON.stringify(h));

  // 2. מחיקת חלק שלם (מכותרת עד הכותרת הבאה)
  const heads = lines.map((l, i) => (/^כותרת [123]/.test(l) ? i : -1)).filter((i) => i >= 0);
  const size = (j) => lines.slice(heads[j], heads[j + 1]).join('\n').length;
  const pick = heads.slice(0, -1).map((_, j) => j).filter((j) => j > 1 && size(j) < text.length * 0.15).pop();
  const cut = compareEdition(stamp, typeset(lines.filter((l, i) => i < heads[pick] || i >= heads[pick + 1]).join('\n')));
  console.log('חלק', pick, 'מתוך', heads.length, Math.round(size(pick) / text.length * 100) + '% מהספר; זוהו', cut.pages.filter((p) => p.known).length);
  console.log('מחיקה:', `זהים ${cut.same}/${cut.before}, עברו ${cut.moved}`, 'נמחקו', cut.heads.filter((h) => h.kind === 'gone').map((h) => h.text).slice(0, 3), show(cut));
  assert(pick > 1 && cut.heads.some((h) => h.kind === 'gone')); assert(cut.heads.every((h) => h.kind !== 'new')); assert(cut.same > 0);

  // 3. שינוי עיצוב שמזיז את כל הספר
  const big = compareEdition(stamp, typeset(text, { 'body-font-size-pt': Number(H.settings['body-font-size-pt']) + 1 }));
  console.log('גופן גדול יותר:', `זהים ${big.same}/${big.before}, עכשיו ${big.now}, לא זוהו ${big.pages.filter((p) => !p.known).length}`);
  assert(big.same < big.before / 2); assert(big.pages.every((p) => p.known));
  // 4. ספר אחר
  const other = fs.readFileSync(path.join(R2, 'audits/no_long_test_text.txt'), 'utf8').replace(/\r\n/g, '\n');
  assert(compareEdition(stamp, typeset(other)).otherBook); assert(!big.otherBook && !cut.otherBook);
  console.log('עבר');
})();
