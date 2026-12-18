// src/engine/line/breaks.js — מקור אמת אחיד להזדמנויות שבירה (שלב 4, §4.1-4/5)
'use strict';

/**
 * **חוזה:** spec/00 §4.1-4 — "להגדיר break opportunities במפורש: רווחים, מקפים
 * מותרים, NBSP, מגיני תווים, קיצורים, צירופי אות/סמן הערה, וסוגי פריטים
 * אטומיים." ו-§4.1-5 — "סמן הערה והצירוף שהוא שייך אליו אינם נפרדים; אטומים
 * אינם נחתכים באמצע."
 *
 * מקור אחד לכל החלטת שבירה. כל הכללים הקיימים בפועל במנוע (protectors,
 * bindMarkersToNeighbors, buildItems) מנוסחים כאן פעם אחת על פריטי הקנון —
 * לא כטלאי על מחרוזות words[].
 *
 * **ייצוג:** פונקציות טהורות; שום מצב. המנוע (kp-linebreak) קורא אותן בעת
 * בניית הרצף ובעת חיפוש חיתוכים חוקיים — אין לו שיקול דעת משלו.
 */

// ─── תווים וסוגים (ריכוז במקום אחד — §4.1-9) ───────────────────────────────

const SPACE = ' ';
const NBSP = '\u00A0';
/** מקף עברי (מקף מחבר, U+05BE): מחבר את שני צדדיו — אסור לשבור אחריו. */
const HEBREW_MAQAF = '\u05BE';
/** מקף לועזי (U+002D): בספרות תורנית אין מקף סוף-שורה (REQ-LB) — לא הזדמנות. */
const LATIN_HYPHEN = '-';
/** גרשיים (U+05F4) וגרש (U+05F3): חלק בלתי-נפרד מהמילה/הסמן. */
const GERESHAYIM = '\u05F4';
const GERESH = '\u05F3';
/** טווח הניקוד והטעמים (U+0591–U+05C7) — סימנים משולבים; אינם גבול שבירה. */
function isCombiningMark(ch) {
  const c = code(ch);
  return (c >= 0x0591 && c <= 0x05C7) // ניקוד וטעמים
    || (c >= 0x0300 && c <= 0x036F)  // diacritics כלליים
    || (c >= 0xFE00 && c <= 0xFE0F)  // variation selectors
    || (c >= 0x200D && c <= 0x200D); // ZWJ
}
function code(ch) { return typeof ch === 'string' && ch ? ch.codePointAt(0) : 0; }

/** תווים שאינם יכולים לפתוח שורה (איסור תלייה בפתיחה — פיסוק צמוד). */
const NO_LINE_START = new Set(['.', ',', ':', ';', '!', '?', ')', ']', '}', '…', '%', GERESHAYIM, GERESH]);
/** תווים שאינם יכולים לסגור שורה (פתיחה של סוגריים חייבת את הבא אחריה). */
const NO_LINE_END = new Set(['(', '[', '{', '"', '«']);

// ─── הזדמנויות בתוך טקסט (בין תווים) ─────────────────────────────────────

/**
 * סיווג גבול בין שני תווים בתוך fragment טקסט.
 * @returns {{allowed:boolean, type?:string, reason?:string}}
 * - allowed=false ⇒ הגבול אינו הזדמנות שבירה (מבני — לא עונש).
 */
function charBoundary(prev, next) {
  if (prev == null || next == null) return { allowed: false, reason: 'edge' };
  // ניקוד/טעמים: סימן משולב נצמד לבסיס שלו — לעולם לא גבול.
  if (isCombiningMark(next)) return { allowed: false, type: 'combining-mark', reason: 'mark-follows-base' };
  if (isCombiningMark(prev)) return { allowed: false, type: 'combining-mark', reason: 'mark-ends-cluster' };
  // רווח רגיל: הזדמנות חופשית (בין מילים — מטופל ברמת הפריט).
  if (prev === SPACE) return { allowed: false, reason: 'space-consumed-by-glue' };
  if (next === SPACE) return { allowed: false, reason: 'space-consumed-by-glue' };
  // NBSP: צמידה — אין שבירה.
  if (prev === NBSP || next === NBSP) return { allowed: false, type: 'nbsp', reason: 'nbsp-glue' };
  // מקף עברי מחבר: אין שבירה אחריו ולא לפניו.
  if (prev === HEBREW_MAQAF || next === HEBREW_MAQAF) return { allowed: false, type: 'maqaf', reason: 'hebrew-maqaf-joins' };
  // מקף לועזי: אין מקף סוף-שורה בספרות תורנית (REQ-LB) — לא הזדמנות.
  if (prev === LATIN_HYPHEN) return { allowed: false, type: 'hyphen', reason: 'no-hyphenation' };
  // גרש/גרשיים בתוך מילה: חלק מהמילה.
  if (prev === GERESH || prev === GERESHAYIM || next === GERESHAYIM) return { allowed: false, type: 'geresh', reason: 'intra-word' };
  return { allowed: false, reason: 'intra-word' }; // ברירת מחדל: בתוך מילה — אין שבירה
}

/**
 * פיצול טקסט ריצה למילים לפי גבולות שבירה מותרים (מקור האמת לפיצול).
 * @param {string} text — טקסט הריצה (עם קיזוז sourceStart שלה)
 * @returns {Array<{text:string, start:number, end:number, sepAfter:string|null}>}
 *   sepAfter = המפריד המדויק שנמצא אחרי המילה (נשמר לשחזור מדויק של המקור).
 */
function splitWordsOfRun(text) {
  const out = [];
  let wordStart = -1;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === SPACE) {
      if (wordStart >= 0) {
        let j = i;
        while (j < n && text[j] === SPACE) j++; // רצף רווחים — מפריד אחד מדויק
        out.push({ text: text.slice(wordStart, i), start: wordStart, end: i, sepAfter: text.slice(i, j) });
        i = j; wordStart = -1; continue;
      }
      i++; continue;
    }
    if (wordStart < 0) wordStart = i;
    i++;
  }
  if (wordStart >= 0) out.push({ text: text.slice(wordStart), start: wordStart, end: n, sepAfter: null });
  return out;
}

// ─── הזדמנויות בין פריטים (בין תיבות) ─────────────────────────────────────

/**
 * החלטת שבירה בין שני תיבות LineItem סמוכות.
 * @param {{kind:string, atomic?:boolean, constraints?:object}} left
 * @param {{kind:string, atomic?:boolean, constraints?:object}} right
 * @param {{joined?:boolean}} [rel] — יחס מפורש מהמודל (צמידת סמן-עוגן, קיצור)
 * @returns {{allowed:boolean, penalty:number, type:string, reason:string}}
 */
function breakBetweenItems(left, right, rel = {}) {
  // צמידה מפורשת (סמן הערה מוצמד לעוגן / קיצור): אין שבירה — עונש אינסופי מבני.
  if (rel.joined) return { allowed: false, penalty: Number.POSITIVE_INFINITY, type: 'joined-unit', reason: 'explicit-join' };
  // תמונה/פריט אטומי: שבירה לפניהם ואחריהם מותרת; בתוכם — מבנית (אין תת-פריטים).
  if (right.kind === 'image' || right.kind === 'atomicToken' || right.kind === 'noteMarker' || right.atomic) {
    return { allowed: true, penalty: 0, type: 'before-atomic', reason: 'atomic-boundary' };
  }
  if (left.kind === 'image' || left.kind === 'atomicToken' || left.kind === 'noteMarker' || left.atomic) {
    return { allowed: true, penalty: 0, type: 'after-atomic', reason: 'atomic-boundary' };
  }
  return { allowed: true, penalty: 0, type: 'inter-word', reason: 'space-glue' };
}

/** איסור תליית פיסוק בפתיחת שורה / סגירה בסוף שורה — נבדק על שולי השורה. */
function canStartLineWith(text) {
  const first = typeof text === 'string' && text ? text[0] : null;
  return !NO_LINE_START.has(first);
}
function canEndLineWith(text) {
  const last = typeof text === 'string' && text ? text[text.length - 1] : null;
  return !NO_LINE_END.has(last);
}

// ─── קיצורים וסמניטקסט (§4.1-4: "קיצורים, צירופי אות/סמן הערה") — מקור אחד לשני הנתיבים ───

/** רשימת קיצורים להדבקה (מקור יחיד: גם protectors של נתיב המורשת קורא מכאן). */
const ABBREVIATIONS = ['ר"ת', 'רשב"א', "תוס'", 'מרדכי', 'שב"ע', 'רמב"ם', 'רש"י', 'תוספות'];

/** סמן טקסטואליטרי (Pattern גרש): אות עברית עם גרש (א׳) או זוג-אותיות עם גרשיים (אב״) —
 * מדבק למילה שאחריו (מקור יחיד גם ל-protectors). */
const NOTE_MARKER_WORD_RE = /([א-ת]׳|[א-ת]{1,2}״)$/;
const isTextNoteMarkerWord = (word) => NOTE_MARKER_WORD_RE.test(String(word || ''));
const isAbbreviationWord = (word) => ABBREVIATIONS.includes(String(word || ''));

// ─── ביטויים שאינם נשברים בין שורות (ההגדרה no-break-phrases) ───────────────

const NB_POINTS = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g; // ניקוד וטעמים
const NB_M = '["\'`\\u05F3\\u05F4\\u2018\\u2019\\u201C\\u201D]';              // גרש, גרשיים ומרכאות, בכל צורה
const NB_MARK = new RegExp(NB_M, 'g');
const NB_M2 = `(?:''|${NB_M})`;                                            // גם שני גרשים במקום גרשיים: ס''ק, ע''א
const NB_OPEN = /^[(\[{"'\u05F3\u05F4\u2018\u2019\u201C\u201D]+/;          // סוגר או מרכאות שלפני המילה
const NB_CLOSE = /[)\]}.,:;!?\u05C3]+$/;                                      // פיסוק וסוגר שאחריה
const NB_PREFIX = '[ושלכבמהד]{0,3}';                                          // «ובסימן», «שהרב», «דרבי»
const NB_TITLE = new RegExp(`^${NB_PREFIX}(?:רבי|רב|רבן|רבינו|רבנו|מרן)$`);
const NB_TITLE_SHORT = new RegExp(`^${NB_PREFIX}ר${NB_M2}$`);                  // ר׳
const NB_REF = new RegExp(`^${NB_PREFIX}(?:סימן|סעיף|דף|עמוד|פרק|אות|הלכה|משנה|פסוק|חלק|כרך|שער|כלל)$`);
const NB_REF_LOOSE = new RegExp(`^${NB_PREFIX}(?:אות|הלכה|משנה|פסוק|חלק|כרך|שער|כלל)$`); // מילים שכיחות גם שלא כמראה מקום: «בכלל לא», «חלק לו»
const NB_COMMON = new Set(['לא', 'לו', 'לה', 'מה', 'של', 'שלא', 'שלו', 'שלה']);            // מילים שכיחות שהן גם מספר
const NB_REF_SHORT = new RegExp(`^${NB_PREFIX}(?:(?:סי|סע|עמ|הל)${NB_M2}|ס${NB_M2}ק)$`); // סי׳, סע׳, עמ׳, הל׳, ס״ק
const NB_NUMERAL = /^(?:ת{1,2}[קרש]?|[קרש])?(?:ט[וז]|[יכלמנסעפצ]?[א-ט]?)$/;    // קכג, לז, טו
const NB_FINAL = /^(?:ת{1,2}[קרש]?|[קרש])[ךםןףץ]$/;                          // ק״ן, ש״ך, ת״ץ (רק עם גרשיים)
const NB_CLEAN = new Set(['ער', 'ערב', 'ערה', 'רחצ', 'דש', 'שדמ', 'שדם']);     // מספרים בלשון נקייה
const NB_AMUD = new RegExp(`^ע${NB_M2}[אבגד]$`);                               // ע״א, ע״ב

/** מספר באותיות (גם בלשון נקייה) או בספרות. טווח כמו «לז-לח» נבדק לפי תחילתו. */
function isNumeralText(bare, marked) {
  const t = bare.split(/[-\u05BE\u2013\u2014]/)[0];
  return t !== '' && (/^\d+$/.test(t) || NB_NUMERAL.test(t) || NB_CLEAN.has(t) || (marked === true && NB_FINAL.test(t)));
}

/**
 * האם שתי מילים סמוכות הן ביטוי שאינו נשבר בין שורות:
 * תואר ושם («רבי עקיבא», «מרן הב״י»), מראה מקום ומספרו («סימן לז», «ס״ק ה», «דף כ״ב»), ודף ועמוד («כ״ב ע״א»).
 * פיסוק אחרי המילה הראשונה מבטל את הקשר. הכלל צר בכוונה: צמידות רחבה מדי מקלקלת את יישור השורות.
 * @param {string} left המילה הראשונה, כפי שהיא בשורה
 * @param {string} right המילה שאחריה
 * @returns {boolean}
 */
function noBreakAfter(left, right) {
  const a = String(left == null ? '' : left).replace(NB_POINTS, '').replace(NB_OPEN, '');
  const b = String(right == null ? '' : right).replace(NB_POINTS, '').replace(NB_OPEN, '').replace(NB_CLOSE, '');
  const a0 = a.replace(NB_MARK, ''), b0 = b.replace(NB_MARK, '');
  if (!a0 || !b0) return false;
  const short = a0 !== a; // קיצור: יש בו גרש או גרשיים, ולכן הוא נבדק בצורתו המדויקת («ר׳», ולא «ושו״ר»)
  if (short ? NB_TITLE_SHORT.test(a) : NB_TITLE.test(a)) return /^[א-ת]/.test(b0);
  if (short ? NB_REF_SHORT.test(a) : NB_REF.test(a)) return isNumeralText(b0, b0 !== b) && !(b0 === b && NB_COMMON.has(b0) && NB_REF_LOOSE.test(a));
  return NB_AMUD.test(b) && isNumeralText(a0, a0 !== a);
}

module.exports = {
  SPACE, NBSP, HEBREW_MAQAF, LATIN_HYPHEN, GERESH, GERESHAYIM,
  ABBREVIATIONS, NOTE_MARKER_WORD_RE, isTextNoteMarkerWord, isAbbreviationWord,
  isCombiningMark, charBoundary, splitWordsOfRun, breakBetweenItems,
  canStartLineWith, canEndLineWith, noBreakAfter
};
