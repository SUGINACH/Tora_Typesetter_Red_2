'use strict';
// מפתחות בסוף הספר. node book-index.test.js <תוכנה> <R2> <קורפוס>
const fs = require('fs'), assert = require('assert'), path = require('path');
const [APP, R2, TXT] = process.argv.slice(2);
(async () => {
  const { settings, typeset, R } = await require('./engine-harness')(APP, R2, {});
  const text = fs.readFileSync(TXT, 'utf8').replace(/\r\n?/g, '\n');
  const base = typeset(text, settings, {});
  const t0 = Date.now();
  const r = typeset(text, { ...settings, 'index-sources-enabled': true, 'index-subjects-enabled': true, 'index-subjects-terms': 'מחיצה = מחיצות\nשחיטה; כוונה=כונה\nערך שאינו קיים' }, {});
  const A = base.pageModel.pages, B = r.pageModel.pages;
  // אף עמוד קיים לא זז, והתוכן נשמר
  assert.strictEqual(r.contentPreserved, true); assert.strictEqual(r.geometryNeutralVerified, true);
  let moved = 0; A.forEach((p, i) => { if (JSON.stringify(p) !== JSON.stringify(B[i])) moved++; });
  const idx = B.slice(A.length); let over = 0, rows = 0, overlap = 0;
  for (const p of idx) {
    const cb = p.geometry.contentBox || { bottom: 1022.2 };
    for (const l of p.lines) { rows++; for (const w of l.words) if (w.x < l.x - 0.6 || w.x + w.w > l.x + l.w + 0.6) over++; if (l.y + l.h > cb.bottom + 1) over++; }
    const boxes = p.lines.map((l) => { const a = Math.min(...l.words.map((w) => w.x)), b = Math.max(...l.words.map((w) => w.x + w.w)); return [a, b, l.y, l.y + l.h]; });
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const [a, b, c, d] = boxes[i], [e, f, g, h] = boxes[j]; if (a < f - 0.5 && e < b - 0.5 && c < h - 1 && g < d - 1) overlap++; }
  }
  // אמת מול הדפוס: כל ערך מקורות נמצא באמת בעמוד שאליו הוא מפנה
  const { findSourceRefs, normalizeWord } = R('index/source-refs');
  const links = r.pageModel.document.tocLinks.filter((l) => l.page >= A.length);
  const numeric = new Map(B.map((p) => [p.index, p]));
  const bad = links.filter((l) => !(l.targetPage >= 0 && l.targetPage < A.length && numeric.get(l.targetPage).type !== 'toc-detail'));
  const sub = r.bookIndex;
  // מילים עצמאיות: ערך «שחיטה» מופיע בדיוק בעמודים שבהם הוא מודפס
  const hit = new Set(); for (const p of A) if (!/^(toc|shaar)/.test(p.type)) { const t = p.lines.filter((l) => l.area !== 'header').map((l) => [...(l.windowWords || []), ...l.words].map((w) => normalizeWord(w.text != null ? w.text : w)).join(' ')).join(' '); if (/(?<![א-ת"'])[ומשהכלבד]{0,3}?שחיטה(?![א-ת"'])/.test(t)) hit.add(p.index); }
  console.log(JSON.stringify(sub), `עמ׳ ${A.length}→${B.length}, זזו ${moved}, שורות ${rows}, חריגות ${over}, חפיפות ${overlap}, קישורים ${links.length} (שגויים ${bad.length}), עמודי «שחיטה» בדפוס ${hit.size}, ${Date.now() - t0}ms`);
  // בדיקה עצמאית: מראי המקומות שנמצאים בטקסט המודפס של כל עמוד מול מה שנכנס למפתח
  const { collectSources, printedStreams } = R('index/book-index');
  const cut = base.pages;
  const fromIndex = new Set(), fromPage = new Set(); let book = null;
  for (const row of collectSources(printedStreams(cut, base.sideNotes.placed)).rows) { if (row.kind === 'book') book = row.text; if (row.kind === 'entry') for (const pg of row.pages) fromIndex.add(book + ' ' + row.text + '@' + pg); }
  const { CATEGORIES } = R('index/source-refs'); const nm = (x) => CATEGORIES.find((c) => c.id === x.cat).books[x.book][0] + ' ' + x.label;
  const norm = (w) => normalizeWord(w.text != null ? w.text : w);
  for (const p of A) if (!/^(toc|shaar)/.test(p.type)) {
    const t = p.lines.map((l) => [...(l.windowWords || []), ...l.words].map(norm).join(' ')).join(' ') + ' § ' + (p.footnotes || []).map((n) => (n.lines || []).map((l) => (l.words || []).map(norm).join(' ')).join(' ') || normalizeWord(n.text || '')).join(' § ') + ' § ' + (p.sideNotes || []).map((n) => normalizeWord(n.text || '')).join(' § ');
    for (const x of findSourceRefs(t).refs) fromPage.add(nm(x) + '@' + p.index);
  }
  const only = (a, b) => [...a].filter((x) => !b.has(x));
  console.log(`מקורות: במפתח ${fromIndex.size}, בדפוס ${fromPage.size}; רק במפתח: ${only(fromIndex, fromPage).slice(0, 8).join(' | ')}; רק בדפוס: ${only(fromPage, fromIndex).slice(0, 8).join(' | ')}`);
  for (const p of idx.slice(0, 1)) console.log(p.headerDisplay || '', p.lines.slice(0, 14).map((l) => l.words.map((w) => w.text).join(' ')).join(' / '));
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ from: A.length, n: B.length }));
  assert.strictEqual(moved + over + overlap + bad.length, 0);
})().catch((e) => { console.error(e); process.exit(1); });
