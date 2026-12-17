// node cross-refs.test.js <APP> <R2> — הפניות בתוך הספר: מספרים, כיוון, עוגן, התייצבות, קישורים, פרק יחיד
const path = require('path'), assert = require('assert'), fs = require('fs');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3];
const X = require(path.join(APP, 'engine/core/cross-refs'));
assert.equal(X.hasMarks('טקסט {{משהו}} ו-{{סגנון: א}}'), false);
assert.deepEqual(X.parseMarks('א\nב {{לקמן סימן: שבת}} {{עוגן: כאן}}').map((m) => [m.kind, m.line, m.name]), [['ref', 1, 'שבת'], ['anchor', 1, 'כאן']]);
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const src = fs.readFileSync(path.join(R2, 'audits/no_long_test_text.txt'), 'utf8').replace(/\r\n/g, '\n');
  const lines = src.split('\n');
  const h2 = lines.map((l, i) => [l, i]).filter(([l]) => /^כותרת 2 -/.test(l)).map(([l, i]) => [l.replace(/^כותרת 2 - /, '').trim(), i]);
  console.log('כותרות 2:', h2.length, '|', h2.map((x) => x[0]).slice(0, 4).join(' | '));
  const para = (from) => { let i = from + 1; while (!lines[i].trim() || /^כותרת|^הערת/.test(lines[i]) || lines[i].length < 300 || /\[/.test(lines[i])) i++; return i; };
  const out = lines.slice();
  const pA = para(h2[0][1]), pB = para(h2[2][1]), last = h2[h2.length - 1];
  const sp = out[pB].indexOf(' ', 200);
  out[pA] += ` ועיין {{לקמן סימן: ${last[0]}}} וכן ב{{להלן עמוד: אמצע}} [ועיין {{לקמן עמוד: ${h2[2][0]}}} שם] ועיין {{כותרת: ${h2[1][0]}}} וגם {{לקמן סימן: אין כזה}}.`;
  out[pB] = out[pB].slice(0, sp) + ' {{עוגן: אמצע}}' + out[pB].slice(sp) + ` וכמו שכתבנו {{לקמן סימן עמוד: ${h2[0][0]}}}.`;
  const text = out.join('\n');
  const t0 = Date.now(), r = H.typeset(text, { ...H.settings }, {});
  console.log('סבבים', r.crossRefs.rounds, 'זמן', Date.now() - t0, 'הפניות', r.crossRefs.count, 'בעיות', JSON.stringify(r.crossRefs.problems.map((p) => [p.name, p.problem])), 'לא יציב', r.crossRefs.unsettled.length);
  assert(r.contentPreserved); assert.equal(r.crossRefs.unsettled.length, 0); assert.equal(r.crossRefs.problems.length, 1);
  const tok = (s) => r.tokens.find((t) => (t.raw || '').includes(s));
  const a = r.tokens.find((t) => (t.raw || '').includes('ועיין לקמן סימן')), b = r.tokens.find((t) => (t.raw || '').includes('וכמו שכתבנו'));
  console.log(a.raw.slice(-190)); console.log(b.raw.slice(-60));
  assert(!r.tokens.some((t) => /\{\{|\}\}/.test(t.raw || '')), 'סימון נשאר');
  const pages = r.pageModel.pages, links = r.pageModel.document.tocLinks.filter((l) => !/^toc/.test(pages[l.page].type));
  console.log('קישורים', JSON.stringify(links));
  const pageOf = (title) => pages.find((p) => p.lines.some((l) => l.kind === 'heading' && l.level === 2 && title.startsWith(l.words.map((w) => w.text).join(' ')))).index;
  // כל מספר שהודפס מול העמוד בפועל
  const label = (i) => pages[i].pageNumber;
  const { formatPageNumber } = H.R('decoration/folio');
  const lab = (i) => formatPageNumber(label(i), r.settings);
  assert(a.raw.includes(`לקמן עמוד ${lab(pageOf(h2[2][0]))} שם`), 'עמוד בהערה');
  assert(b.raw.includes(`לעיל סימן א עמוד ${lab(pageOf(h2[0][0]))}`), 'כיוון ועמוד');
  assert.equal(links.length >= 5, true, 'קישורים');
  for (const l of links) { assert(l.w > 5 && l.h > 5); }
  assert.equal(links.filter((l) => l.targetPage === pageOf(last[0])).length >= 1, true);
  // בלי סימונים — אותו דבר בדיוק
  const plain = H.typeset(src, { ...H.settings }, {}); assert.equal(plain.crossRefs, undefined);
  // זריעה מהעימוד הקודם — סבב אחד
  const again = H.typeset(text, { ...H.settings }, { refSeed: r.chapterStates[0].refs });
  assert.equal(again.crossRefs.rounds, 1); assert.equal(again.layoutHash, r.layoutHash);
  // פרק יחיד
  const { splitChapters } = require(path.join(APP, 'ui/precise/chapter-map'));
  const { typesetChapter } = H.R('core/chapter-typeset');
  const { chapterPageRange } = H.R('core/chapter-pages');
  const ch = splitChapters(text, r.chapterStates); assert(ch.chapters, 'פרקים');
  const i = ch.chapters.findIndex((c) => c.text.includes('{{לקמן סימן:')), c = ch.chapters[i];
  const rg = chapterPageRange(pages, c.state.page, ch.chapters[i + 1].state.page);
  const one = typesetChapter({ meta: ch.meta, text: c.text, tail: ch.chapters[i + 1].text.split('\n')[0], settings: H.settings, state: c.state, firstPage: rg.first, gatePage: rg.gate }, {});
  const w = (ps) => ps.map((p) => p.lines.map((l) => l.words.map((x) => x.text).join(' ')).join('\n')).join('\n\n');
  assert.equal(w(one.pages), w(pages.slice(rg.first, rg.last + 1)), 'פרק יחיד זהה לספר');
  console.log(JSON.stringify(X.checkRefs(text, H.settings).map((p) => [p.name, p.problem])));
  console.log('עבר');
})().catch((e) => { console.error(e); process.exit(1); });
