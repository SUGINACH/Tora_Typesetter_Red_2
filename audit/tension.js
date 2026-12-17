// audit/tension.js — מפת המתיחות של ההגהה: היכן העימוד נמתח כדי למלא את העמוד. קריאה בלבד.
//
// הגבולות הם של המנוע עצמו (layout/balancing.js): כמה מותר למתוח את סוף הטור וכמה
// מותר למתוח טור קצר. הציון הוא החלק מהגבול שנוצל: 0 = בלי מתיחה, 1 = עד הגבול.
'use strict';

const { usedHeight } = require('../engine/layout/balancing');
const { colCapacityOf } = require('../engine/layout/column-flow');

const TENSION_KINDS = {
  widow: { he: 'שורה יתומה', severity: 'severe' },
  hole: { he: 'חלל בתחתית העמוד', severity: 'severe' },
  columns: { he: 'טורים לא שווים', severity: 'medium' },
  bottom: { he: 'מתיחה לתחתית העמוד', severity: 'medium' },
  short: { he: 'שורה אחרונה קצרה', severity: 'light' },
  sparse: { he: 'שורות דלילות', severity: 'light' }
};
const HOLE_PX = 48;        // מעבר לזה המנוע אינו מותח לתחתית (balancing.js)
const SHORT_RATIO = 0.2;   // כמו protections-matrix: פחות מ-20% מרוחב הטור
const LEFT_PX = 5;         // שארית שכבר נראית לעין
const REPORT_FROM = 0.75;  // מתיחה מתונה מזו אינה מוצגת כממצא
const NOT_BODY = /^(shaar|toc|blank|custom|endnotes)/;

const tokOf = (ln) => (ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId)) || null;
const textOf = (ln) => [...(ln.windowWords || []), ...(ln.words || [])].join(' ').replace(/[\uE000-\uF8FF]/g, ' ').replace(/\s+/g, ' ').trim();

function headOf(words) {
  return words.split(' ').slice(0, 6).join(' ');
}

/**
 * @param {Array<object>} pages — עמודי המנוע (result.pages)
 * @param {{sparse?:Array}} [opts] — ממצאי sparse-lines (מהמודל הסופי)
 * @returns {{pages:Array<{page:number,score:number,items:Array}>, total:number, counts:object}}
 */
function tensionMap(pages, opts = {}) {
  const out = [];
  const counts = {};
  let total = 0;
  const paraHead = new Map(); // tokenId → תחילת הפסקה
  for (const pg of pages) for (const ln of (pg.columns || []).flat()) {
    const t = tokOf(ln);
    if (t && ln.kind === 'paragraph' && !paraHead.has(t)) paraHead.set(t, headOf(textOf(ln)));
  }
  const body = pages.map((p, i) => ({ p, i })).filter((x) => !NOT_BODY.test(x.p.type || '') && !x.p.isShaar && (x.p.columns || []).some((c) => c.length));
  const started = new Set(); // פסקאות שכבר התחילו בטור קודם
  const sparseBy = new Map();
  for (const f of (opts.sparse || [])) { if (!sparseBy.has(f.page)) sparseBy.set(f.page, []); sparseBy.get(f.page).push(f); }

  body.forEach(({ p, i }, k) => {
    const items = [];
    const next = body[k + 1];
    const chapterEnd = !next || next.p.chapterOpening === true || next.i !== i + 1;
    const add = (kind, col, score, weight, extra) => items.push({ kind, page: i, col, score: Math.round(score * 100) / 100, weight, ...extra });
    p.columns.forEach((col, c) => {
      if (!col.length) return;
      const last = tokOf(col[col.length - 1]);
      // שורה יתומה: סוף פסקה לבדו בראש טור, או תחילת פסקה לבדה בתחתיתו
      const top = col[0], bot = col[col.length - 1], lone = (ln) => ln.kind === 'paragraph' && tokOf(ln) && col.filter((x) => tokOf(x) === tokOf(ln)).length === 1;
      if (lone(top) && top.isLast && started.has(tokOf(top))) add('widow', c, 1, 1.5, { tokenId: tokOf(top), head: paraHead.get(tokOf(top)) || '', text: textOf(top), where: 'top' });
      if (col.length > 1 && lone(bot) && !bot.isLast && !started.has(tokOf(bot))) add('widow', c, 1, 1, { tokenId: tokOf(bot), head: paraHead.get(tokOf(bot)) || '', text: textOf(bot), where: 'bottom' });
      for (const ln of col) if (ln.kind === 'paragraph' && tokOf(ln)) started.add(tokOf(ln));
      const free = colCapacityOf(p, { colIndex: c }) - usedHeight(col);
      if (!chapterEnd && free > HOLE_PX) { // שני הטורים יחד הם חלל אחד
        const had = items.find((x) => x.kind === 'hole');
        if (had) { had.col = null; had.px = Math.max(had.px, Math.round(free)); had.weight += free / 100; had.tokenId = last; had.head = paraHead.get(last) || ''; }
        else add('hole', c, 1, 2 + free / 100, { px: Math.round(free), tokenId: last, head: paraHead.get(last) || '' });
      }
      const t = p.aqTail && p.aqTail[c];
      if (t && t.limit >= 0 && !(chapterEnd && t.used <= 0)) {
        const score = t.limit > 0.5 ? Math.min(1, t.used / t.limit) : 1;
        const left = Math.max(0, t.left);
        if (score >= REPORT_FROM && (t.used > 3 || left > LEFT_PX)) {
          add('bottom', c, score, score + (left > LEFT_PX ? left / HOLE_PX : 0), { px: Math.round(t.used), left: Math.round(left), tokenId: last, head: paraHead.get(last) || '' });
        }
      }
      for (const ln of col) {
        if (ln.kind === 'paragraph' && ln.isLast && ln.align !== 'justify' && !ln.windowWords && ln.measureW > 0 && ln.widthPx < SHORT_RATIO * ln.measureW) {
          add('short', c, 1, 0.3, { tokenId: tokOf(ln), head: paraHead.get(tokOf(ln)) || '', text: textOf(ln) });
        }
      }
    });
    const a = p.aqAlign;
    if (a && (a.used >= REPORT_FROM || a.left > LEFT_PX)) {
      const last = tokOf(p.columns[a.col][p.columns[a.col].length - 1]);
      add('columns', a.col, Math.min(1, a.used), Math.min(1, a.used) + a.left / HOLE_PX, { left: Math.round(a.left), tokenId: last, head: paraHead.get(last) || '' });
    }
    const sp = sparseBy.get(i);
    if (sp) add('sparse', null, Math.min(1, Math.max(...sp.map((f) => f.ratio)) / 3), 0.05 * sp.length, { n: sp.length, lines: sp.map((f) => f.lineId) });
    if (!items.length) return;
    items.sort((x, y) => y.weight - x.weight);
    for (const it of items) counts[it.kind] = (counts[it.kind] || 0) + 1;
    const weight = items.reduce((s, x) => s + x.weight, 0);
    total += weight;
    out.push({ page: i, weight: Math.round(weight * 100) / 100, score: Math.max(0, ...items.filter((x) => x.kind !== 'sparse' && x.kind !== 'short').map((x) => x.score)), items });
  });
  return { pages: out, total: Math.round(total * 100) / 100, bodyPages: body.length, counts };
}

module.exports = { tensionMap, TENSION_KINDS, SHORT_RATIO, tokOf, textOf };
