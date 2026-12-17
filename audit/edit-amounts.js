// audit/edit-amounts.js — כמה אותיות להוסיף או למחוק בפסקה כדי שתתווסף או תרד בה שורה.
// חישוב והכנת טקסטי הניסיון בלבד; העימוד שמוכיח אותם נעשה ב-proof-runner.
'use strict';

const { SHORT_RATIO, tokOf, textOf } = require('./tension');

const OPEN = new Set(['(', '[', '{', '«', '“', '„', '<']);
const CLOSE = new Set([')', ']', '}', '»', '”', '>']);

/** גבולות מילים בפסקת המקור שמותר לערוך בהם: מחוץ לסוגריים, להערות ול-##…##. */
function editableWords(src) {
  const out = [];
  let depth = 0, hash = false, quote = false;
  const re = /\S+/g;
  for (let m; (m = re.exec(src));) {
    const w = m[0];
    const before = depth === 0 && !hash && !quote;
    for (let i = 0; i < w.length; i++) {
      const c = w[i];
      if (w.startsWith('##', i)) { hash = !hash; i++; continue; }
      if (OPEN.has(c)) depth++;
      else if (CLOSE.has(c)) depth = Math.max(0, depth - 1);
      else if (c === '"' && (i === 0 || i === w.length - 1 || /[.,:;?!)\]]/.test(w[i + 1] || ''))) quote = !quote; // גרש כפול בתוך מילה הוא ראשי תיבות
    }
    const clean = before && depth === 0 && !hash && !quote && /^[א-ת"'׳״,.:;?!-]+$/.test(w) && /[א-ת]/.test(w);
    out.push({ start: m.index, end: m.index + w.length, text: w, ok: clean });
  }
  return out;
}

/**
 * הטווח המחושב לפסקה, לפי השורה האחרונה שלה ורוחב אות ממוצע.
 * @returns {{charPx:number, add:[number,number], del:[number,number], lines:number}|null}
 */
function amountsFor(lines) {
  const last = lines[lines.length - 1];
  if (!last || !last.isLast || !(last.measureW > 0)) return null;
  let px = 0, chars = 0;
  for (const ln of lines) { const t = textOf(ln); if (t && ln.widthPx > 0 && !ln.windowWords) { px += ln.widthPx; chars += t.length + 1; } }
  if (!chars) return null;
  const charPx = px / chars, W = last.measureW, w = Math.min(W, last.widthPx);
  const n = (v) => v / charPx;
  return {
    charPx, lineChars: n(W), lines: lines.length,
    add: [Math.ceil(n(W - w) + n(W) * SHORT_RATIO), Math.floor(n(W - w) + n(W) * 0.95)],
    short: [Math.ceil(n(W) * SHORT_RATIO - n(w)) + 1, Math.floor(n(W - w) * 0.95)], // הארכת השורה האחרונה בלבד
    del: [Math.ceil(n(w)) + 1, Math.floor(n(w) + n(W) * (1 - SHORT_RATIO))]
  };
}

/** שורות כל פסקה לפי tokenId, והעמוד שבו היא נגמרת. */
function paragraphsOf(pages) {
  const map = new Map();
  pages.forEach((pg, i) => {
    for (const ln of (pg.columns || []).flat()) {
      const t = tokOf(ln);
      if (!t || ln.kind !== 'paragraph') continue;
      if (!map.has(t)) map.set(t, { tokenId: t, lines: [], from: i, to: i });
      const p = map.get(t); p.lines.push(ln); p.to = i;
    }
  });
  return map;
}

const PLACES = ['end', 'middle', 'start'];
const placeIndex = (n, place) => (place === 'start' ? Math.min(2, n - 1) : place === 'middle' ? n >> 1 : n - 1);

/** הקרוב ביותר לאינדקס i שבו מתקיים התנאי. */
function nearest(list, i, ok) {
  for (let d = 0; d < list.length; d++) {
    if (i - d >= 0 && ok(i - d)) return i - d;
    if (i + d < list.length && ok(i + d)) return i + d;
  }
  return -1;
}

/** טקסט הפסקה אחרי הוספה/מחיקה של כ-count אותיות במקום place; null אם אין היכן. amount = הכמות בפועל. */
function trialText(src, count, place) {
  const words = editableWords(src);
  if (words.length < 3) return null;
  if (count > 0) {
    const pool = words.filter((w) => w.ok).map((w) => w.text.replace(/[.,:;?!]/g, '')).filter((w) => w.length > 1);
    if (!pool.length) return null;
    // לא לפני המילה הראשונה: היא מעוצבת אחרת
    const at = nearest(words, placeIndex(words.length, place), (i) => i > 0 && words[i].ok && words[i - 1].ok);
    if (at < 0) return null;
    let add = '';
    for (let k = at; add.length < count; k++) {
      const w = pool[k % pool.length];
      const rest = count - add.length;
      add += (w.length + 1 > rest && rest > 2 ? w.slice(0, rest - 1) : w) + ' ';
      if (add.length > count + 12) break;
    }
    return { text: src.slice(0, words[at].start) + add + src.slice(words[at].start), amount: add.length };
  }
  const need = -count;
  const from = (i) => { // מחיקה של רצף מילים עריכות בלבד
    let k = i, len = 0;
    while (k < words.length && words[k].ok && len < need) { len = words[k].end - words[i].start + 1; k++; }
    return len >= need ? { a: words[i].start, b: k < words.length ? words[k].start : words[k - 1].end, amount: len } : null;
  };
  const start = place === 'end' ? words.length - 1 : placeIndex(words.length, place);
  const i = nearest(words, start, (x) => x > 0 && x < words.length && words[x].ok && from(x) != null);
  if (i < 0) return null;
  const f = from(i);
  if (f.amount > need + 14) return null;
  const text = src.slice(0, f.a) + src.slice(f.b);
  return text.trim().split(/\s+/).length < 3 ? null : { text, amount: f.amount };
}

module.exports = { editableWords, amountsFor, paragraphsOf, trialText, PLACES };
