// engine/decoration/header-ranges.js — טווח המקום וטווח הדיבורים של כל עמוד, לכותרת העליונה
'use strict';

const { trimEdgePunctuation } = require('./headers-builder');
const { toBareGematria } = require('./folio');
const { numeralOf } = require('../index/source-refs');

const SOURCES = ['place-range', 'dibur-range'];
const NUM = '([א-ת]{1,4}(?:["״][א-ת])?[\'׳]?)';
const END = '(?![א-ת"״])';
const DAF = new RegExp(`^דף\\s+${NUM}(?:\\s*([.:])|\\s*,?\\s*(?:ע["״]([אב])|עמוד\\s+([אב])['׳]?)${END})?`);
// רמה עליונה ⇐ הרמות שבתוכה, עם צורת הרבים לטווח
const MAIN = { סימן: 'סימנים', פרק: 'פרקים', שער: 'שערים' };
const SUB = { סעיף: 'סעיפים', הלכה: 'הלכות', משנה: 'משניות', פסוק: 'פסוקים', אות: 'אותיות' };
const unitRx = (names) => new RegExp(`^(${names.join('|')})\\s+${NUM}${END}`);
const MAIN_RX = unitRx(Object.keys(MAIN)), SUB_RX = unitRx(Object.keys(SUB));

/** האם אחת משבצות הכותרת משתמשת באחד המקורות שלנו. */
function usesRanges(settings) {
  if (!settings['header-enabled']) return false;
  return ['recto', 'verso', 'opening'].some((s) => ['right', 'center', 'left'].some((p) => SOURCES.includes(settings[`header-${s}-${p}-source`])));
}

/** מקום שהשורה או הפסקה נפתחת בו: {daf, amud} | {main:[שם,מספר]} | {sub:[שם,מספר]} | null */
function placeOf(text) {
  const t = String(text || '').replace(/[\u0591-\u05C7]/g, '').replace(/^[\s([]+/, '');
  let m = DAF.exec(t);
  if (m && numeralOf(m[1])) return { daf: m[1], amud: m[2] ? (m[2] === '.' ? 'א' : 'ב') : m[3] || m[4] || '' };
  if ((m = MAIN_RX.exec(t)) && numeralOf(m[2])) return { main: [m[1], m[2]] };
  if ((m = SUB_RX.exec(t)) && numeralOf(m[2])) return { sub: [m[1], m[2]] };
  return null;
}

/** המקום החדש על רקע הקודם: סעיף נשאר בתוך הסימן שלו. */
function merge(prev, p) {
  if (p.daf) return p;
  if (p.main) return { main: p.main, sub: null };
  return { main: (prev && prev.main) || null, sub: p.sub };
}

const unit = (u) => `${u[0]} ${u[1]}`;
const full = (p) => (p.daf ? `דף ${p.daf}${p.amud ? ` ע"${p.amud}` : ''}` : [p.main, p.sub].filter(Boolean).map(unit).join(', '));
const same = (a, b) => (!a && !b) || (a && b && a[0] === b[0] && a[1] === b[1]);

function placeRangeText(a, b) {
  if (!a || !b) return a || b ? full(a || b) : '';
  const A = full(a), B = full(b);
  if (A === B) return A;
  if (a.daf && b.daf && a.daf === b.daf && a.amud && b.amud) return `${A} – ע"${b.amud}`;
  if (a.daf || b.daf) return `${A} – ${B}`;
  if (same(a.main, b.main) && a.sub && b.sub && a.sub[0] === b.sub[0]) {
    return `${a.main ? unit(a.main) + ', ' : ''}${SUB[a.sub[0]]} ${a.sub[1]} – ${b.sub[1]}`;
  }
  if (same(a.main, b.main) && !a.sub && b.sub) return B; // הסימן נפתח בעמוד הזה
  if (a.main && b.main && !a.sub && !b.sub && a.main[0] === b.main[0]) return `${MAIN[a.main[0]]} ${a.main[1]} – ${b.main[1]}`;
  return `${A} – ${B}`;
}

/** דיבור ארוך מתקצר לכמה מילים ראשונות. */
function shortDibur(text, maxWords) {
  const w = String(text || '').split(/[\s\uE000]+/).map(trimEdgePunctuation).filter(Boolean);
  while (w.length > 1 && /^ו?כו['׳]?$|^ו?גו['׳]?$/.test(w[w.length - 1])) w.pop();
  return w.slice(0, maxWords).join(' ');
}

function diburRangeText(a, b, maxWords) {
  const A = shortDibur(a, maxWords), B = shortDibur(b, maxWords);
  return A && B && A !== B ? `${A} – ${B}` : A || B;
}

/**
 * עובר על העמודים לפי הסדר ומחזיק את המקום והדיבור הנמשכים מעמוד לעמוד.
 * @param {object} settings
 * @param {{place?:object, dibur?:string, byDaf?:boolean}} start — מצב הפתיחה (בעימוד פרק יחיד)
 * @param {boolean} byDaf — הספר מסודר לפי דפים, ולכן מספר הסימן האוטומטי אינו מקום
 */
function createHeaderRanges(settings, start, byDaf) {
  byDaf = byDaf || !!(start && start.byDaf);
  const maxWords = Math.max(1, Number(settings['dh-header-words']) || 3);
  let place = (start && start.place) || null, dibur = (start && start.dibur) || '';
  const seen = new Set(), seenDh = new Set();
  return {
    state: () => ({ place, dibur, byDaf }),
    /** lines = שורות העמוד לפי סדר הקריאה; siman = מספר הסימן האוטומטי שנפתח בעמוד, או 0. */
    page(lines, siman) {
      const at0 = place;
      let first = null, d0 = null, d1 = null, body = 0;
      const tokOf = (ln) => (ln.tokenId != null ? ln.tokenId : ln.meta && ln.meta.tokenId);
      const opened = new Map(); // כותרת שנשברה לכמה שורות — הטקסט המלא
      for (const ln of lines) { const k = tokOf(ln); if (k != null && !seen.has(k)) opened.set(k, (opened.has(k) ? opened.get(k) + ' ' : '') + (ln.words || []).join(' ')); }
      const done = new Set();
      for (const ln of lines) {
        const k = tokOf(ln);
        if (k != null && opened.has(k) && !done.has(k)) {
          done.add(k); seen.add(k);
          if (ln.kind === 'heading' && ln.level <= 1) { place = null; dibur = ''; if (!body) first = null; }
          const p = placeOf(opened.get(k)) || (siman && !byDaf && ln.kind === 'heading' && ln.level === 2 ? { main: ['סימן', toBareGematria(siman)] } : null);
          if (p) { place = merge(place, p); if (!first && !body) first = place; }
          if (ln.kind === 'heading' && ln.level <= 2) dibur = '';
        }
        for (const sp of ln.inlineStyleSpans || []) {
          if (!sp.dh || seenDh.has(sp.dh)) continue;
          seenDh.add(sp.dh);
          dibur = sp.dh.text;
          if (d0 == null) d0 = dibur;
          d1 = dibur;
        }
        if (ln.kind === 'paragraph') body++;
      }
      return {
        placeRange: placeRangeText(first || at0 || place, place),
        diburRange: diburRangeText(d0 != null ? d0 : dibur, d1 != null ? d1 : dibur, maxWords)
      };
    }
  };
}

module.exports = { usesRanges, createHeaderRanges, placeOf, placeRangeText, diburRangeText, shortDibur };
