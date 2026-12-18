// engine/typography/missing-marks.js — טעם או ניקוד שהגופן של המילה אינו מכיל
'use strict';

/**
 * גופן בלי טעמים (למשל FrankReal, David Libre, Frank Ruhl Libre, הדסה) מדפיס את המילה
 * בלי הסימן, או בסימן מגופן אחר שאינו יושב על האות. המנוע אינו מחליף גופן; הוא רק מדווח,
 * כדי שהמשתמש יבחר גופן שמכיל את הסימנים (הכרעת מוטי, 18.12.2026: אזהרה בלבד).
 *
 * קריאה בלבד של מודל העמוד: אינה משנה את העימוד, את ה-PDF או את ה-hash.
 * משפחה שאינה רשומה (אין קובץ גופן) אינה נבדקת, כי אין במה לבדוק.
 */

const { registeredFonts } = require('./measure-api');
const { glyphIdOf } = require('./font-metrics');
const { familyOfFontKey } = require('./font-keys');

const MARK_RE = /[\u0591-\u05C7]/;
const isTaam = (ch) => ch >= '\u0591' && ch <= '\u05AF';

/** המשפחה שבה מודפסת מילה לפי מפתח הגופן שלה. */
function familyFor(key, settings) {
  if (!key || key === 'body') return settings['body-font'] || null;
  if (key === 'fnbody') return settings['f-note-body-font'] || 'Frank Ruhl Libre';
  return familyOfFontKey(key);
}

/**
 * @param {object} pageModel — pagemodel-v1
 * @param {object} settings — ההגדרות המלאות של העימוד
 * @returns {Array<{family:string, taamim:boolean, chars:string[], words:number, sample:string, firstPage:number}>}
 *   רשומה לכל משפחה שחסר בה סימן אחד לפחות; ריק כשהכול תקין.
 */
function findMissingMarks(pageModel, settings) {
  if (!pageModel || !Array.isArray(pageModel.pages)) return [];
  const st = settings || {};
  const byFamily = new Map();
  const cache = new Map(); // family|ch → חסר?
  const check = (text, key, page) => {
    const s = String(text || '');
    if (!MARK_RE.test(s)) return;
    const family = familyFor(key, st);
    const prof = family ? registeredFonts.get(family) : null;
    if (!prof) return;
    let missing = null;
    for (const ch of s) {
      if (!MARK_RE.test(ch)) continue;
      const ck = family + '|' + ch;
      let miss = cache.get(ck);
      if (miss === undefined) { miss = glyphIdOf(prof, ch) === 0; cache.set(ck, miss); }
      if (miss) (missing || (missing = new Set())).add(ch);
    }
    if (!missing) return;
    let rec = byFamily.get(family);
    if (!rec) { rec = { family, chars: new Set(), words: 0, sample: s, firstPage: page }; byFamily.set(family, rec); }
    for (const ch of missing) rec.chars.add(ch);
    rec.words++;
  };
  const scanWords = (words, lineKey, page) => {
    for (const w of (words || [])) {
      if (!w) continue;
      if (Array.isArray(w.parts) && w.parts.length) {
        for (const pt of w.parts) if (pt) check(pt.text, pt.fontKey != null ? pt.fontKey : (w.fontKey != null ? w.fontKey : lineKey), page);
        continue;
      }
      check(w.text, w.fontKey != null ? w.fontKey : lineKey, page);
    }
  };
  for (const pg of pageModel.pages) {
    const page = pg.index != null ? pg.index : null;
    for (const ln of (pg.lines || [])) scanWords(ln.words, ln.fontKey, page);
    for (const fn of (pg.footnotes || [])) scanWords(fn.words, 'fnbody', page);
    for (const sn of (pg.sideNotes || [])) for (const ln of (sn.lines || [])) scanWords(ln.words, ln.fontKey != null ? ln.fontKey : sn.fontKey, page);
  }
  return [...byFamily.values()].map((r) => {
    const chars = [...r.chars].sort();
    return { family: r.family, taamim: chars.some(isTaam), chars, words: r.words, sample: r.sample, firstPage: r.firstPage };
  });
}

module.exports = { findMissingMarks };
