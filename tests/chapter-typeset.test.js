'use strict';
// פרק שעומד לבדו חייב לצאת זהה לאותו פרק בעימוד המלא — עמוד מול עמוד.
// node chapter-typeset.test.js <תוכנה> <R2> <קורפוס.txt> [max]
const path = require('path'), fs = require('fs');
const [APP, R2, TXT, MAX = '999', OV = '{}'] = process.argv.slice(2);
(async () => {
  const { settings, typeset, R } = await require('./engine-harness')(APP, R2, JSON.parse(OV));
  const { typesetChapter, chapterPageRange, carriesFromPrevious } = R('core/chapter-typeset');
  const { splitChapters, headLines } = require(path.resolve(APP, 'ui/precise/chapter-map'));
  const text = fs.readFileSync(TXT, 'utf8').replace(/\r\n?/g, '\n');
  const full = typeset(text, settings, {});
  const { meta, chapters } = splitChapters(text, full.chapterStates);
  if (!chapters) throw new Error('חלוקה לפרקים לא תואמת את המנוע');
  const ix = new Map(full.tokens.map((t, i) => [t.id, i]));
  const norm = (p, base, of) => JSON.stringify(p, (k, v) => (k === 'seq' ? undefined
    : typeof v === 'string' ? v.replace(/\bt(\d+)\b/g, (_, n) => 'T' + (of(n) - base)) : v));
  let same = 0; const bad = [], ms = [];
  // פרקים שהערה גולשת ביניהם עומדים יחד
  const P = full.pageModel.pages, groups = [];
  chapters.forEach((c, i) => {
    const lim = chapters[i + 1] ? chapters[i + 1].state.page : P.length;
    if (i && carriesFromPrevious(P, c.state, lim)) groups[groups.length - 1].end = c.end;
    else groups.push({ ...c, n: i });
  });
  console.log(`${chapters.length} פרקים, ${groups.length} קבוצות`);
  groups.slice(0, +MAX).forEach((c, i) => {
    const next = groups[i + 1];
    const { first, last, gate } = chapterPageRange(full.pageModel.pages, c.state.page, next ? next.state.page : full.pageModel.pages.length);
    const t0 = Date.now();
    const r = typesetChapter({ meta, text: text.slice(c.start, c.end), settings, state: c.state, firstPage: first, gatePage: gate, tail: next ? headLines(text.slice(next.start, next.end)) : '' });
    ms.push(Date.now() - t0);
    const A = [...(gate >= 0 ? [full.pageModel.pages[gate]] : []), ...full.pageModel.pages.slice(first, last + 1)].map((p) => norm(p, ix.get(c.state.tokenId), (n) => ix.get('t' + n)));
    const B = [...(r.gate ? [{ ...r.gate, pageNumber: P[gate].pageNumber }] : []), ...r.pages].map((p) => norm(p, r.tokenBase, (n) => n - 1));
    const k = A.length !== B.length ? -1 : A.findIndex((a, j) => a !== B[j]);
    if (A.length === B.length && k < 0) { same++; return; }
    const at = Math.max(0, k); let j = 0; while (B[at] && j < A[at].length && A[at][j] === B[at][j]) j++;
    bad.push(`פרק ${i}: ${A.length}/${B.length} עמ׳, עמוד ${at}, parity=${r.parityKept}\n  מלא: ${A[at].slice(Math.max(0, j - 150), j + 90)}\n  פרק: ${(B[at] || '').slice(Math.max(0, j - 150), j + 90)}`);
  });
  ms.sort((a, b) => a - b);
  console.log(`${path.basename(TXT)}: ${same}/${same + bad.length} פרקים זהים; חציון ${ms[ms.length >> 1]} מ״ש, מרבי ${ms[ms.length - 1]}`);
  console.log(bad.slice(0, 5).join('\n'));
  process.exit(bad.length ? 1 : 0);
})();
