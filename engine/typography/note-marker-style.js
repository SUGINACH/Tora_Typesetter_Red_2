// src/engine/typography/note-marker-style.js — סגנון סמן ההערה (D-02 / N-6, D-124ד)
'use strict';

/**
 * **D-02 (N-6):** מקור יחיד לסגנון סמן ההערה — המדידה (line-items, notes-model)
 * וההקרנה (materialize) קוראות את אותן פונקציות, כך שהמדידה זהה לדיו.
 *  - גודל הסמן בגוף הטקסט: `footnote-marker-body-size-pt` (8, ‏note-marker-size של המקור).
 *    עד D-02 נקרא מ-`f-note-body-size-pt` — מפתח שאינו ברישום (נפילה ל-8); נשמר כנפילה.
 *  - גודל הסמן ברשימת ההערות: `footnote-marker-list-size-pt`; 0 = כמו גוף ההערה (כמו היום).
 *  - כתב עילי: `footnote-marker-superscript` — הסמן בגוף מוגבה ב-0.35em של גודל הגוף.
 * כתב עילי דולק כברירת מחדל; כבוי = הסמן על קו הבסיס, כמו בגרסאות הקודמות.
 */
function fnMarkerBodySizePt(settings) {
  const s = settings || {};
  const v = Number(s['footnote-marker-body-size-pt']);
  if (Number.isFinite(v) && v > 0) return v;
  const old = Number(s['f-note-body-size-pt']);
  return Number.isFinite(old) && old > 0 ? old : 8;
}

/** גודל הסמן ברשימת ההערות; 0 / ריק ⇒ גודל גוף ההערה (noteSizePt). */
function fnMarkerListSizePt(settings, noteSizePt) {
  const v = Number((settings || {})['footnote-marker-list-size-pt']);
  return Number.isFinite(v) && v > 0 ? v : noteSizePt;
}

/** הגבהת הסמן בגוף (px) בכתב עילי; 0 כשכבוי. */
function fnMarkerRisePx(settings) {
  const s = settings || {};
  const on = s['footnote-marker-superscript'] === true || s['footnote-marker-superscript'] === 'true';
  if (!on) return 0;
  const bodyPt = Number(s['body-font-size-pt']) > 0 ? Number(s['body-font-size-pt']) : 12;
  return Math.round(0.35 * bodyPt * (96 / 72) * 100) / 100;
}

/** מה שמודפס בגוף: סמן עילי בלי הנקודה של המספור («א.» ⇒ «א»). כוכביות ונקודות אחרות אינן משתנות. */
function fnMarkerShown(text, raised) {
  return raised ? String(text).replace(/(?<=[^.*])\.$/, '') : String(text);
}

module.exports = { fnMarkerShown, fnMarkerBodySizePt, fnMarkerListSizePt, fnMarkerRisePx };
