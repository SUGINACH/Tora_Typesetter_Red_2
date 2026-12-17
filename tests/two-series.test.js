// node two-series.test.js <APP> <R2> [קורפוס] [קובץ לשמירת הטקסט המסומן] — שתי מערכות הערות באותו עמוד: סדר, מקום, מספור, פיצול ותוכן
const fs = require('fs'), path = require('path'), assert = require('assert');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3], NAME = process.argv[4] || 'mid_long';
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const { markerFor } = H.R('notes/markers');
  const raw = fs.readFileSync(path.join(R2, `audits/${NAME}_test_text.txt`), 'utf8').replace(/\r\n/g, '\n');
  // כל הערה שלישית היא מקור, ולכל פסקה רביעית נוספים שני מקורות קצרים
  let k = 0, par = 0, depth = 0;
  const outside = (l) => { const before = depth; for (const c of l) depth += c === '[' ? 1 : c === ']' ? -1 : 0; return before === 0 && depth === 0 && !/^(?:\S+ ){0,7}\S*\[/.test(l); }; // לא בתוך הערה
  const text = raw.replace(/\[/g, () => (k++ % 3 === 2 ? '[מקור: ' : '['))
    .split('\n').map((l) => (outside(l) && l.length > 200 && !/^כותרת/.test(l) && par++ % 4 === 1 ? l.replace(/^((?:\S+ ){6}\S+)/, '$1 [מקור: שבת לא ע"א.]').replace(/\s*$/, ' [מקור: עי\' רמב"ם הלכות שחיטה פ"א ה"ה.]') : l)).join('\n');
  if (process.argv[5]) fs.writeFileSync(process.argv[5], text);
  const fams = [...new Set([...H.R('typography/measure-api').registeredFonts.keys()])];
  const px = (n) => Math.round(n * 10) / 10;

  function run(title, over, t = text) {
    const settings = { ...H.settings, 'fn2-enabled': true, ...over };
    const t0 = Date.now(), r = H.typeset(t, settings, {}), m = r.pageModel;
    assert(r.contentPreserved, title + ': התוכן לא נשמר');
    const apart = [];
    let both = 0, split = 0, joined = 0; const seen = { 1: [], 2: [] }, above = settings['fn2-position'] === 'above-notes';
    for (const p of m.pages) {
      const fn = p.footnotes || []; if (!fn.length) continue;
      assert(!fn.some((n) => n.stampMissing || !n.words.length), `${title} עמ' ${p.folioDisplay}: הערה בלי מילים`);
      const g = { 1: fn.filter((n) => n.series !== 2), 2: fn.filter((n) => n.series === 2) };
      const ys = (l) => l.flatMap((n) => n.words.map((w) => w.baselineY));
      const bottom = p.geometry.contentBox.bottom;
      for (const n of fn) assert(Math.max(...ys([n])) <= bottom + 0.6, `${title} עמ' ${p.folioDisplay}: הערה יוצאת מתחתית העמוד ${px(Math.max(...ys([n])))} > ${px(bottom)}`);
      const body = p.lines.filter((l) => l.words.length && l.kind !== 'side-note').map((l) => l.baselineY);
      if (body.length) assert(Math.max(...body) < Math.min(...ys(fn)), `${title} עמ' ${p.folioDisplay}: הגוף חופף להערות`);
      // שורות בסיס שונות לא מתקרבות יותר משורה (אין חפיפה), בכל נתיב בנפרד
      for (const x of new Set(fn.map((n) => n.x))) {
        const u = [...new Set(ys(fn.filter((n) => n.x === x)).map(px))].sort((a, b) => a - b);
        for (let i = 1; i < u.length; i++) assert(u[i] - u[i - 1] > 8, `${title} עמ' ${p.folioDisplay}: חפיפה ${u[i - 1]} ${u[i]}`);
      }
      const rules = p.decorations.filter((d) => d.kind === 'fn-rule').length;
      if (g[1].length && g[2].length) {
        both++;
        const [top, low] = above ? [g[2], g[1]] : [g[1], g[2]];
        assert(Math.max(...ys(top)) < Math.min(...ys(low)) - 12, `${title} עמ' ${p.folioDisplay}: המערכות מעורבות`);
        assert.strictEqual(rules, ['footnote-separator-rule', 'fn2-separator-rule'].filter((k) => settings[k] !== 'none').length, `${title} עמ' ${p.folioDisplay}: ${rules} קווים`);
      }
      const fresh = (n) => !n.continuationOf;
      split += fn.filter((n) => n.continuationOf).length; joined += fn.length - new Set(fn.map((n) => n.x + '|' + px(n.words[0].baselineY))).size;
      // הסמנים בגוף = הסמנים של ההערות שנפתחות בעמוד
      const inBody = p.lines.flatMap((l) => l.words.filter((w) => w.mk)).map((w) => String(w.text)).sort(), opened = fn.filter(fresh).map((n) => String(n.marker)).sort();
      if (String(inBody) !== String(opened)) apart.push(`${p.folioDisplay}: ${inBody} | ${opened}`);
      for (const s of [1, 2]) {
        const marks = g[s].filter(fresh).map((n) => String(n.marker));
        seen[s].push(...(settings['footnote-reset-policy'] === 'page' ? [marks] : marks));
      }
      if (settings['fn2-font'] && fams.includes(settings['fn2-font'])) for (const n of g[2]) assert(n.words.every((w) => w.fontKey === settings['fn2-font']), `${title}: גופן ${n.words[0].fontKey}`);
    }
    const count = seen[2].flat().length;
    assert.strictEqual(count, (t.match(/\[מקור:/g) || []).length, `${title}: נמצאו ${count} מקורות`);
    assert(!JSON.stringify(m.pages.map((p) => p.footnotes.map((n) => n.text))).includes('מקור: '), title + ': מילת הפתיחה נדפסה');
    const style = { 1: settings['footnote-marker-style'], 2: settings['fn2-marker-style'] };
    if (settings['footnote-reset-policy'] === 'page' && !over._collision) {
      for (const s of [1, 2]) for (const marks of seen[s]) marks.forEach((x, i) => assert.strictEqual(x, markerFor(i + 1, style[s]), `${title}: איפוס לפי עמוד ${marks}`));
    } else if (settings['footnote-reset-policy'] === 'continuous') for (const s of [1, 2]) assert.deepStrictEqual([...seen[s]].sort(), seen[s].map((_, i) => markerFor(i + 1, style[s])).sort(), `${title}: המספור של מערכת ${s}`);
    console.log(`${title}: ${m.pages.length} עמודים, ${both} עם שתי המערכות, ${split} הערות מפוצלות, ${joined} מחוברות, ${count} מקורות, סמן בעמוד אחר: ${apart.length} ${apart.slice(0, 2).join(' ; ')}, ${Date.now() - t0} מ"ש`);
    assert(both > 0); return r;
  }
  run('מתחת', { 'footnote-reset-policy': 'continuous' });
  run('מעל', { 'fn2-position': 'above-notes', 'footnote-reset-policy': 'continuous' });
  run('כל מקור בשורה', { 'fn2-run-on': false, 'footnote-reset-policy': 'continuous' });
  run('הערות ברצף, מקורות בשורות', { 'footnote-run-on': true, 'fn2-run-on': false, 'footnote-reset-policy': 'continuous' });
  run('רציפות', { 'footnote-run-on': true, 'footnote-reset-policy': 'continuous' });
  run('שני טורים', { 'footnote-columns': 2, 'footnote-reset-policy': 'continuous' });
  run('שני טורים רציפות', { 'footnote-columns': 2, 'footnote-run-on': true });
  run('מנגנון ישן', { 'fn-placement-mode': 'legacy', 'footnote-reset-policy': 'continuous' });
  run('לפי עמוד', { 'footnote-reset-policy': 'page' });
  const other = fams.find((f) => f !== H.settings['f-note-body-font'] && /Frank|David|Hadas/.test(f));
  run('גופן ' + other, { 'fn2-font': other, 'footnote-reset-policy': 'continuous' });
  // כבוי: «מקור:» הוא טקסט רגיל בהערה; דלוק בלי אף מקור: אותו עימוד
  const off = H.typeset(raw, H.settings, {}), on = H.typeset(raw, { ...H.settings, 'fn2-enabled': true }, {});
  assert.strictEqual(on.pageModel.layoutHash || on.layoutHash, off.pageModel.layoutHash || off.layoutHash); assert(off.layoutHash || off.pageModel.layoutHash);
  // איפוס לפי עמוד במערכת אחת: כמה הערות באותה פסקה מקבלות מספרים שונים, והגוף זהה למרזב
  const pg = H.typeset(raw, { ...H.settings, 'footnote-reset-policy': 'page' }, {});
  assert(pg.contentPreserved);
  for (const p of pg.pageModel.pages) { const marks = p.footnotes.filter((n) => !n.continuationOf).map((n) => String(n.marker)); marks.forEach((x, i) => assert.strictEqual(x, markerFor(i + 1, H.settings['footnote-marker-style']), `עמ' ${p.folioDisplay}: ${marks}`)); }
  console.log('עבר');
})();
