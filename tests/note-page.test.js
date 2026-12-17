// note-page.test.js <תיקיית התוכנה> <שכפול R2> [כמה ספרים אקראיים=12] — כל הערה נפתחת בעמוד של הסמן שלה (fn-placement-mode = same-page)
'use strict';
const fs = require('fs'), path = require('path');
(async () => {
  const [APP, R2, N = '12'] = process.argv.slice(2), H = await require('./engine-harness')(APP, R2, {}); let bad = 0;
  const corpus = (c) => fs.readFileSync(path.join(R2, `audits/${c}_test_text.txt`), 'utf8').replace(/\r\n/g, '\n');
  const words = corpus('no_long').replace(/\[[^\]]*\]|כותרת[^\n]*|[^א-ת\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  let seed = 1; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const some = (n) => { const at = int(0, words.length - n - 1); return words.slice(at, at + n).join(' '); };
  /** ספר אקראי: סמן במילה הראשונה או האחרונה, כמה סמנים בשורה, והערות ממילה אחת ועד יותר מעמוד */
  function book(i) {
    seed = i * 7919 + 1; const dense = [0.15, 0.35, 0.6][i % 3], long = [60, 250, 900][Math.floor(i / 3) % 3], out = ['כותרת 1 - חלק'];
    const note = () => `[${some(rnd() < 0.7 ? int(1, 25) : int(20, long))}]`;
    for (let c = 1; c <= 3; c++) {
      out.push(`כותרת 2 - סימן ${c}`);
      for (let p = int(4, 12); p > 0; p--) {
        if (rnd() < 0.15) out.push(`כותרת ${int(3, 4)} - ${some(3)}`);
        const ws = some(int(6, 160)).split(' ');
        if (rnd() < dense) for (let k = int(1, 4); k > 0; k--) { const at = rnd() < 0.2 ? 0 : rnd() < 0.2 ? ws.length - 1 : int(0, ws.length - 1); ws[at] += ' ' + note(); }
        out.push(ws.join(' ') + '.');
      }
    }
    return out.join('\n');
  }
  function check(name, text, over, quiet) {
    let r, err = [];
    try { r = H.typeset(text, { ...H.settings, 'fn-placement-mode': 'same-page', 'footnote-reset-policy': 'continuous', ...over }, {}); } catch (e) { bad++; console.log('נכשל', name, e.message.slice(0, 200)); return; }
    const P = r.pageModel.pages, at = new Map(), open = new Map(), last = {}; let cont = 0;
    if (!r.contentPreserved) err.push('התוכן לא נשמר');
    const bare = (m) => String(m).replace(/\.$/, ''); // סמן עילי מודפס בלי הנקודה שברשימה
    const key = (s, m) => `${s}${m}`, two = !!(over && over['fn2-enabled']);
    P.forEach((p, i) => {
      const L = p.lines.filter((l) => l.words.length && l.kind !== 'side-note'), fn = p.footnotes || [], ys = fn.flatMap((n) => n.words.map((w) => w.baselineY)), bottom = p.geometry.contentBox.bottom;
      for (const l of p.lines) for (const w of l.words) if (w.mk) at.set(bare(w.text), i);
      for (const n of fn) {
        if (n.continuationOf) { cont++; continue; }
        if (!open.has(bare(n.marker))) open.set(bare(n.marker), i);
        if (!n.words.length) err.push(`עמ' ${i + 1}: הערה ריקה`);
      }
      if (ys.length && L.length && Math.max(...L.map((l) => l.baselineY)) > Math.min(...ys) - 8) err.push(`עמ' ${i + 1}: הגוף חופף להערות`);
      if (Math.max(0, ...ys, ...L.map((l) => l.baselineY)) > bottom + 0.6) err.push(`עמ' ${i + 1}: חריגה מתחתית העמוד`);
    });
    const apart = [...at].filter(([m, i]) => open.get(m) !== i), none = [...open.keys()].filter((m) => !at.has(m));
    // הערה ארוכה מעמוד שלם שממשיכה לעמוד שכולו שלה: המנוע מתעד את הפשרה
    const allowed = [...r.ledger.issues.values()].filter((x) => JSON.stringify(x).includes('fn-degenerate')).length;
    if (apart.length > allowed) err.push(`${apart.length} הערות בעמוד אחר: ${apart.slice(0, 4).map(([m, i]) => `${m} סמן ${i + 1} הערה ${open.get(m) + 1}`).join(', ')}`);
    if (none.length) err.push(`הערות בלי סמן: ${none.slice(0, 5)}`);
    if (err.length) { bad++; console.log('נכשל', name, err.slice(0, 5).join(' | ')); } else if (!quiet) console.log('עבר', name, `${P.length} עמודים, ${at.size} הערות, ${cont} המשכים${apart.length ? `, ${apart.length} פשרות מתועדות` : ''}`);
    return { pages: P.length, apart: apart.length, notes: at.size };
  }
  const forms = { 'רגיל': { 'footnote-run-on': false }, 'סמן על קו הבסיס': { 'footnote-run-on': false, 'footnote-marker-superscript': false, 'footnote-rule-gap-px': 0 }, 'ברצף': { 'footnote-run-on': true }, 'שני טורים': { 'footnote-columns': 2, 'footnote-run-on': false }, 'שני טורים ברצף': { 'footnote-columns': 2, 'footnote-run-on': true }, 'יתומות מחמירה': { 'widow-strictness': 'strict' }, 'תקרה 200': { 'fn-bar-max-height-px': 200 }, 'סימן בעמוד אי-זוגי': { 'odd-start-h2': true } };
  for (const [n, o] of Object.entries(forms)) check(`mid_long, ${n}`, corpus('mid_long'), o);
  check('no_long', corpus('no_long'));
  let sum = { books: 0, pages: 0, notes: 0, apart: 0 };
  for (let i = 0; i < +N; i++) for (const [n, o] of Object.entries(forms)) { if (i % 3 && n !== 'רגיל' && n !== 'ברצף') continue; const x = check(`ספר ${i}, ${n}`, book(i), o, true); if (x) { sum.books++; sum.pages += x.pages; sum.notes += x.notes; sum.apart += x.apart; } }
  console.log(`אקראי: ${sum.books} עימודים, ${sum.pages} עמודים, ${sum.notes} הערות, ${sum.apart} פשרות מתועדות`);
  console.log(bad ? `נכשלו ${bad}` : 'עבר'); process.exit(bad ? 1 : 0);
})();
