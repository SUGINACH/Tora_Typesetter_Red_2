// engine/typography/last-line-fill.js — מילוי השורה האחרונה בפסקה (body-last-line-align = fill)
'use strict';

/*
 * הפסקה כבר נשברה לשורות. כאן נבחרות מחדש נקודות השבירה שלה, כך שגם השורה האחרונה תגיע לשני
 * הצדדים ושום רווח בין מילים לא יחרוג מהגבולות. יש שתי דרכים, והטובה מביניהן נבחרת:
 *   בליעה — שורה אחת פחות: הרווחים מתכווצים, והשורה האחרונה הקצרה נעלמת.
 *   מילוי — אותו מספר שורות: הרווחים מתרחבים, ומילים יורדות אל השורה האחרונה.
 * אם אף אחת אינה אפשרית מוחזר null: הפסקה נשארת בדיוק כפי שנשברה, והשורה האחרונה ממורכזת.
 *
 * הבחירה נעשית לפני תכנון העמודים, ולכן אלמנות, יתומות, איזון טורים וסוף פרק עובדים כבר על
 * השורות הסופיות. החישוב הוא על הרווח כפי שיצויר (materialize.projectLine): רוחב השורה פחות
 * המילים, חלקי מספר הרווחים החיים. רווח שבין מילה לסמן ההערה שלה אינו נמתח, ולכן אינו נספר.
 */

const FORMAT_ONLY = /^[\u200e\u200f\u2066-\u2069\u202a-\u202e\u00ad]+$/; // אותו כלל של projectLine
const FIT_EPS = 0.75; // שורה קרובה מזה לרוחב המלא מסומנת צפופה, והרווח בה נקבע במדויק
const OVER = 1e6;     // עלות של שורה שמעל הגבול: קודם כול מעט שורות כאלה, ורק אחר כך איזון

const DEFAULTS = { min: 0.8, max: 2.5 };

/** הגבולות מתוך הגדרות המסמך; null = המנגנון כבוי. */
function lastLineFillOf(settings) {
  if (!settings || settings['body-last-line-align'] !== 'fill') return null;
  const ratio = (key, dflt, lo, hi) => {
    const v = Number(settings[key]) / 100;
    return v > 0 ? Math.min(hi, Math.max(lo, v)) : dflt;
  };
  return {
    min: ratio('last-line-fill-min-gap', DEFAULTS.min, 0.6, 1),
    max: ratio('last-line-fill-max-gap', DEFAULTS.max, 1.2, 5)
  };
}

/** סכומים מצטברים: ink = רוחב המילים, gap = מספר הרווחים החיים; space = הרווח הרגיל. */
function measureOf(seq) {
  const N = seq.length;
  const ink = new Float64Array(N + 1), gap = new Int32Array(N + 1), g = new Int32Array(N);
  let space = 0, unitAt = -1, text = '';
  const close = () => { // מילה שכולה סימני כיוון מבטלת רווח אחד, כמו בציור
    if (unitAt >= 0 && FORMAT_ONLY.test(text)) g[unitAt] = -1;
    unitAt = -1; text = '';
  };
  for (let i = 0; i < N; i++) {
    const it = seq[i];
    let w = 0;
    if (it.role === 'box') {
      w = Number(it.measuredAdvance) || 0;
      if (unitAt < 0) unitAt = i;
      text += it.kind === 'text' ? (it.fragments || []).map((f) => String(f.text || '')).join('') : '\uFFFC';
    } else if (it.role === 'glue' && !it.internal) {
      close();
      g[i] = 1;
      if (!space) space = it.measured && it.measured.ok ? it.measured.advance : Number(it.measuredAdvance) || 0;
    }
    ink[i + 1] = ink[i] + w;
  }
  close();
  for (let i = 0; i < N; i++) gap[i + 1] = gap[i] + g[i];
  return { ink, gap, space };
}

/**
 * @param {Array<object>} seq — פריטי הפסקה, והאחרון הוא ה-penalty הסופי
 * @param {Array<{from:number,to:number}>} lines — השורות כפי שנשברו
 * @param {(k:number)=>number} widthAt — הרוחב של שורה k (חלון, הזחה ותמונה צפה מקצרים אותו)
 * @param {Array<number>} legal — מקומות השבירה המותרים, בסדר עולה
 * @param {{min:number,max:number,minLines?:number}} opts — הגבולות ביחס לרווח הרגיל;
 *   minLines = פחות מזה אסור לרדת (פסקה עם חלון, או שורות שלצד תמונה)
 * @returns {Array<{from:number,to:number,reason:string,tight?:boolean,fillLast?:boolean}>|null}
 */
function fillLastLine(seq, lines, widthAt, legal, opts) {
  const n = lines.length, N = seq.length;
  if (!n || lines[n - 1].to !== N - 1 || seq[N - 1].role !== 'penalty') return null;
  const E = N - 1;
  const { ink, gap, space } = measureOf(seq);
  if (!(space > 0)) return null;
  const startOf = (c) => { let s = c; while (s < N && seq[s].role === 'glue' && !seq[s].internal) s++; return s; };

  // הרווח בשורה k אם היא נפרשת מ-s עד b, ביחס לרווח רגיל. שורה של מילה אחת אי אפשר ליישר
  const ratioOf = (k, s, b) => {
    const live = gap[b] - gap[s];
    return live > 0 ? (widthAt(k) - (ink[b] - ink[s])) / live / space : Infinity;
  };

  // שורה שכבר היום היא מעל הגבול (מילה ארוכה) אינה פוסלת את הפסקה, אבל שורות כאלה לא יתרבו
  // ולא יחריפו. השורה האחרונה עצמה תמיד בתוך הגבול.
  let cap = opts.max, overNow = 0;
  for (let k = 0; k < n - 1; k++) {
    const r = ratioOf(k, startOf(lines[k].from), lines[k].to);
    if (r > opts.max + 1e-9) { overNow++; if (Number.isFinite(r) && r > cap) cap = r; }
  }
  const costOf = (r) => {
    const d = r >= 1 ? (r - 1) / (opts.max - 1) : (1 - r) / (1 - opts.min);
    return d * d + (r > opts.max + 1e-9 ? OVER : 0);
  };

  const nodes = [0, ...legal.filter((c) => c > 0 && c < E), E];
  const starts = nodes.map(startOf);
  const last = nodes.length - 1;

  /** הפריסה הטובה ביותר ב-m שורות: סכום ריבועי הסטיות מהרווח הרגיל מזערי. */
  const solve = (m) => {
    let layer = new Map([[0, 0]]);
    const back = [];
    for (let k = 0; k < m; k++) {
      const next = new Map(), prev = new Map(), end = k === m - 1;
      for (const [i, sofar] of layer) {
        for (let j = i + 1; j <= last; j++) {
          const r = ratioOf(k, starts[i], nodes[j]);
          if (r < opts.min - 1e-9) break;
          if (end ? (j !== last || r > opts.max + 1e-9) : (j === last || r > cap + 1e-9)) continue;
          const c = sofar + costOf(r);
          if (!next.has(j) || c < next.get(j) - 1e-12) { next.set(j, c); prev.set(j, i); }
        }
      }
      if (!next.size) return null;
      layer = next;
      back.push(prev);
    }
    const total = layer.get(last);
    if (total == null || total >= (overNow + 1) * OVER) return null;
    const cuts = new Array(m);
    for (let k = m - 1, j = last; k >= 0; k--) { cuts[k] = j; j = back[k].get(j); }
    return { cuts, mean: total / m };
  };

  const same = solve(n);
  const shorter = n - 1 >= Math.max(1, opts.minLines || 1) ? solve(n - 1) : null;
  const best = shorter && (!same || shorter.mean < same.mean) ? shorter : same;
  if (!best) return null;
  return best.cuts.map((j, k) => {
    const s = starts[k ? best.cuts[k - 1] : 0], b = nodes[j], end = k === best.cuts.length - 1;
    const tight = ink[b] - ink[s] + (gap[b] - gap[s]) * space > widthAt(k) - FIT_EPS;
    return { from: s, to: b, badness: 0, reason: end ? 'final' : 'greedy-fill', ...(tight ? { tight: true } : {}), ...(end ? { fillLast: true } : {}) };
  });
}

module.exports = { fillLastLine, lastLineFillOf, DEFAULTS };
