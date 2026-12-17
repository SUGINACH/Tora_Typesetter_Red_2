// node toc-styles.test.js <APP> <R2> — שלושת סגנונות התוכן והתוכן המורחב: מספרים נכונים, בלי חריגה, והגוף אינו זז
const fs = require('fs'), path = require('path'), assert = require('assert');
const [, , APP, R2] = process.argv;
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const { sectionsOf, reconcile } = H.R('decoration/toc-summaries'), { formatPageNumber } = H.R('decoration/folio');
  const text = fs.readFileSync(path.join(R2, 'audits/mid_long_test_text.txt'), 'utf8').replace(/\r\n/g, '\n');
  const body = (r) => r.pageModel.pages.filter((p) => !/^toc|^blank/.test(p.type)).map((p) => p.lines.map((l) => l.words.map((w) => `${w.text}${w.x}`).join()).join()).join('|');
  const base = H.typeset(text, { ...H.settings }, {}), gold = body(base);
  const secs = sectionsOf(text), sums = {};
  assert(secs.length > 5 && new Set(secs.map((s) => s.key)).size === secs.length, 'מפתח כפול לסימן');
  secs.slice(1).forEach((s) => { sums[s.key] = { text: `תקציר של ${s.title} `.repeat(6).trim(), hash: s.hash }; });
  const run = (o) => H.typeset(text, { ...H.settings, ...o }, {});
  for (const style of ['dotted', 'columns', 'numbers', 'ext']) {
    const r = run(style === 'ext' ? { 'toc-extended-enabled': true, 'toc-general-enabled': false, 'toc-detail-enabled': false, _tocSummaries: JSON.stringify(sums) } : { 'toc-general-style': style, 'toc-detail-style': style });
    const P = r.pageModel.pages, toc = P.filter((p) => /^toc/.test(p.type)), links = r.pageModel.document.tocLinks;
    structuredClone(r.pages); structuredClone(r.pageModel); // כך התוצאה עוברת מה-Worker לממשק
    let labels = 0;
    for (const p of toc) for (const l of p.lines) {
      for (const w of l.words) assert(w.x > 30 && w.x + w.w < p.geometry.width - 30 && l.y + l.h < p.geometry.height - 60, `${style}: מילה מחוץ לעמוד ${p.index}`);
      if (l.kind !== 'toc-label') continue;
      labels++;
      const k = links.find((q) => q.page === p.index && Math.abs(q.y - l.y) < 0.5 && Math.abs(q.x - l.x) < 0.5);
      assert(k, `${style}: מספר בלי קישור`);
      assert.strictEqual(l.words[0].text, formatPageNumber(P[k.targetPage].pageNumber, r.settings), `${style}: מספר שגוי`);
      // אין שתי שורות חופפות באותו טור
      assert(!p.lines.some((m) => m !== l && m.kind !== 'toc-title' && m.y < l.y + l.h - 1 && l.y < m.y + m.h - 1 && m.x < l.x + l.w && l.x < m.x + m.w), `${style}: מספר חופף טקסט בעמוד ${p.index}`);
    }
    assert(labels && r.contentPreserved && body(r) === gold, `${style}: גוף הספר השתנה`);
    if (style === 'ext') {
      const printed = toc.map((p) => p.lines.filter((l) => l.kind === 'toc-summary').map((l) => l.words.map((w) => w.text).join(' ')).join(' ')).join(' ');
      for (const s of secs.slice(1)) assert(printed.includes(sums[s.key].text), `חסר התקציר של ${s.title}`);
    }
    console.log(style, 'עמודי תוכן', toc.length, 'מספרים', labels, 'תקינים');
  }
  // סימן ששונה שמו — התקציר עובר; סימן שטקסטו שונה — מסומן לבדיקה; סימן שנמחק — «לא נמצא»
  const t = secs[2].title, renamed = sectionsOf(text.replace(new RegExp(`(כותרת 2[^\\n]*)${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), '$1שם חדש לגמרי'));
  const a = reconcile(renamed, sums);
  assert(a.moved === 1 && a.saved[renamed[2].key] && !a.lost.length && !a.changed.length, 'שינוי שם');
  const b = reconcile(secs.map((s, i) => (i === 3 ? { ...s, hash: 'x' } : s)), sums);
  assert.deepStrictEqual(b.changed, [secs[3].key]);
  assert.deepStrictEqual(reconcile(secs.slice(0, -1), sums).lost, [secs[secs.length - 1].key]);
  console.log('שינוי שם, שינוי טקסט ומחיקה — תקין');
})().catch((e) => { console.error(e); process.exit(1); });
