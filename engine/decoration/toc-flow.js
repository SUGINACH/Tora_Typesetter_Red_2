// engine/decoration/toc-flow.js — תוכן העניינים המקורי: מידות הפריסה, זרם תת-הכותרות ומספרי העמודים
'use strict';
const { GEO, TOC_STREAM_X1, TOC_STREAM_BLOCK_MARGIN, TOC_STREAM_ROW_H } = require('../core/imud-geometry');
const { hexColorToRgb } = require('../output/line-font');

/**
 * המידות לפי toc-layout, לבונה העמודים (toc-builder) ולמציב (structural-stamps) כאחד.
 *   aligned — כל השורות בין שני גבולות קבועים, רווחים קטנים, וחלק ארוך נמשך לעמוד הבא.
 *   stair   — הפריסה של RED המקורי: כל רמה נסוגה, וחלק עובר בשלמותו (השער הרשמי מעביר ערך זה).
 */
function tocGeometry(settings) {
  return (settings || {})['toc-layout'] === 'stair'
    ? { aligned: false, stair: GEO.TOC_STAIR, streamX1: TOC_STREAM_X1, rowH: TOC_STREAM_ROW_H, blockMargin: TOC_STREAM_BLOCK_MARGIN }
    : { aligned: true, stair: 0, streamX1: GEO.TOC_TITLE_X1, rowH: { 1: 50, 2: 36 }, blockMargin: 28 };
}

const MIN_SPLIT_LINES = 2; // שורות שנשארות ליד הכותרת, ושורות שעוברות לעמוד הבא

/** הרמה שהגופן שלה משמש בזרם: תת-הכותרות נכתבות בגופן אחד, אלא אם לרמה נבחר גופן משלה. */
function streamLevel(settings, prefix, level) {
  const own = String((settings || {})[`toc-${prefix === 'dtoc' ? 'detail' : 'general'}-level-${level}-font`] || '').trim();
  return own || level <= 3 ? level : 3;
}

/**
 * חלוקת הזרם לשורות. המילה האחרונה של כותרת, המקף, מספר העמוד והקו שאחריו נשארים באותה שורה.
 * @param {Array<object>} items
 * @param {number} width
 * @param {(it:object)=>{words:Array<object>, label:object|null, dash:object, pipe:object, space:number}} partsOf
 * @returns {Array<{words:Array, spaceW:number, w:number, sizePt:number|null, items:Array<{it:object, words:Array}>, lastDone:number}>}
 */
function flowStream(items, width, partsOf) {
  const lines = [];
  let cur = null, done = -1;
  const open = (space) => { cur = { words: [], spaceW: space, w: 0, sizePt: null, items: [], lastDone: done }; lines.push(cur); };
  items.forEach((it, i) => {
    const p = partsOf(it), units = p.words.map((w) => [w]);
    const tail = units.length ? units[units.length - 1] : (units.push([]), units[0]);
    if (p.label) tail.push(p.dash, p.label);
    const own = new Set(units.flat());
    if (i < items.length - 1) tail.push(p.pipe);
    if (!cur) open(p.space);
    for (const u of units) {
      if (!u.length) continue;
      const uw = u.reduce((s, w) => s + w.w, 0) + (u.length - 1) * cur.spaceW;
      if (cur.words.length && cur.w + cur.spaceW + uw > width) open(p.space);
      if (cur.sizePt == null) cur.sizePt = p.sizePt;
      let box = cur.items.length ? cur.items[cur.items.length - 1] : null;
      if (!box || box.it !== it) cur.items.push(box = { it, words: [] });
      cur.w += (cur.words.length ? cur.spaceW : 0) + uw;
      cur.words.push(...u);
      box.words.push(...u.filter((w) => own.has(w)));
    }
    done = i;
    cur.lastDone = i;
  });
  return lines;
}

/** שורה שאינה האחרונה נמתחת עד הגבול השמאלי, אם הרווחים נשארים סבירים. */
function justifyLine(line, width) {
  const gaps = line.words.length - 1;
  if (gaps < 1) return;
  const g = line.spaceW + (width - line.w) / gaps;
  if (g > line.spaceW * 3.5) return;
  line.spaceW = g;
  line.w = width;
}

/** הגופן והצבע של מספרי העמודים בתוכן; null = כמו השורה. */
function tocNumberStyle(settings) {
  const s = settings || {}, first = (v) => String(v || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  return { family: first(s['toc-number-font']) || null, color: s['toc-number-color'] ? hexColorToRgb(s['toc-number-color']) : null };
}

module.exports = { tocGeometry, streamLevel, flowStream, justifyLine, tocNumberStyle, MIN_SPLIT_LINES };
