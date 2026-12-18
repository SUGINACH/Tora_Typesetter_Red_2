// src/engine/notes/markers.js — Unified note-marker module (S7.1.5/6, REQ-FN-05/06; D-30/D-41)
'use strict';

/**
 * מקור־הסמכות היחיד לסמני הערות בכל המוצר: גוף, מרזב, עמודי הערות.
 * לפני האיחוד היו שלושה ממירים שונים (pipeline `[n]` קשיח, dom-renderer markerFor,
 * endnote-pages formatMarker) — מה שגרם לאי־עקביות מספור בין גוף לעמודי הערות (P1-3).
 * כל שינוי סגנון/מדיניות נעשה כאן בלבד; כל הצרכנים קוראים מכאן (single source).
 */

const HEB_LETTERS = ['א','ב','ג','ד','ה','ו','ז','ח','ט','י','כ','ל','מ','נ','ס','ע','פ','צ','ק','ר','ש','ת'];

// **D-122/GEM-1 (30.11):** המרת מספר→אותיות עברה למקור היחיד core/gematria.js —
// גימטריה אמיתית (11=יא, 15=טו, 16=טז, 22=כב). עד כה היה כאן רצף אלפביתי
// בסיס-22 ביוטייבי (11=כ, 12=ל, 15=ס, 22=ת) — הפרת parity מול markerWord של
// DP/המורשת ומול הגיליון, ובניגוד להכרעת המשתמש. HEB_LETTERS נשמר לייצוא
// (צרכנים חיצוניים/בדיקות) — הוא אינו משמש עוד להמרה.
const { gematriaBare, gematriaWithGeresh } = require('../core/gematria');

/** **S5.2 (תיקון 10 — מוסכמת הגרשיים של הגיליון):** סיומת סמן לפי המוסכמה
 *  שמממש folio.toHebrewNumber/finish: אות בודדת ⇒ אות+גרש (א׳);
 *  שתי אותיות ומעלה ⇒ גרשיים **לפני האות האחרונה** (כ״ג — לא כג׳ הישן).
 *  יישום מקומי בעל אותה צורה (shared-shaped) — בלי ייבוא folio.js
 *  (מניעת תלות decoration↔notes; נבדק — folio.js אינו דורש את markers,
 *  כך שאין מעגל, אבל ההפרדה מונעת תלות עתידית). */
function hebrewMarkFinish(letters) {
  if (letters.length <= 1) return letters + '\u05F3';            // א׳ — גרש
  return letters.slice(0, -1) + '\u05F4' + letters.slice(-1);   // כ״ג — גרשיים לפני האחרונה
}

/** **D-122/GEM-1 (30.11 — תיקון שורש):** גימטריה אמיתית בלבד (בלי סיומת) —
 *  11=יא, 12=יב, 13=יג, 14=יד, 15=טו, 16=טז, 17=יז, 22=כב, 121=קכא
 *  (עד כה היה רצף אלפביתי בסיס-22: 11=כ, 15=ס, 22=ת). מעל 999 — חלק אלפים
 *  בגרש (כמו toGematria של המורשת — הגבול המפורש של D-108 לשדות שאינם
 *  פוליו): 1000=א׳, 1001=א׳א, 5702=ה׳תשב. מקור יחיד: core/gematria.js —
 *  זהות מלאה ל-markerWord של DP/המורשת (parity סמנים מאוחד↔מורשת). */
function hebrewBare(index1Based) {
  return gematriaBare(index1Based);
}

/** סמן בודד לפי סגנון הרישום (footnote-marker-style).
 *  **Iteration-003 (legacy parity):** סגנון 'hebrew' — גימטריה + מפריד הרישום
 *  (note-num-separator, ברירת מחדל '.') — בדיוק כמו markerWord של המורשת
 *  (toGematria(n) + sep). הגרש מהמוסכמת של הגיליון (S5.2 תיקון 10) אינו
 *  חל על סמני הערות — גבול D-108 עצמו ("אין להסיק מכלל זה דבר על ... גרש
 *  בהערות"); 'hebrew-geresh' נשמר כבחירה מפורשת בלבד. */
function markerFor(index1Based, style, opts) {
  const separator = opts && opts.separator != null ? String(opts.separator) : '.';
  // **D-118 (30.11 — הכרעת משתמש #1: "מיספור עמודים\הערות עם\ללא גרשיים,
  // ברירת מחדל = ללא גרשיים"):** ההגדרה gematria-geresh ('none'|'geresh',
  // ברירת מחדל 'none') שולטת בגרש של הסמנים כאן ושל הגיליון (folio.js) כאחד.
  // opts.geresh=true ⇒ הסגנון 'hebrew' מקבל מוסכמת גרש (hebrewMarkFinish);
  // ברירת המחדל — חשוף+מפריד, זהה-ביטים למצב שקדם להגדרה. 'hebrew-geresh'
  // נשאר בחירה מפורשת כפי שהיא (גרש מאולץ, בלי מפריד) — גבול D-108 נשמר.
  const withGeresh = !!(opts && opts.geresh);
  switch (style) {
    case 'decimal': return String(index1Based);
    case 'parenthesis': return `(${index1Based})`;
    case 'asterisk': {
      const n = ((index1Based - 1) % 3) + 1; // *,**,*** ואז חוזר — policy מקובלת
      return '*'.repeat(n) + (index1Based > 3 ? String(Math.ceil(index1Based / 3)) : '');
    }
    case 'hebrew': {
      const bare = hebrewBare(index1Based);
      // **D-118 + D-122:** geresh=true => מוסכנת הגרש/גרשיים (י״א/ט״ו/כ״ב)
      // על גימטריה אמיתית — זהה ל-folio.toHebrewNumber (עד 999; מעל זה —
      // החוזה של core/gematria); ברירת המחדל — חשוף+מפריד (יא./טו./כב.).
      return (withGeresh ? gematriaWithGeresh(index1Based) : bare) + separator;
    }
    case 'hebrew-geresh':
    default: {
      // **D-122/GEM-1:** גם כאן גימטריה אמיתית + מוסכנת הגיליון — 11=י״א,
      // 15=ט״ו, 16=ט״ז, 22=כ״ב (בעבר היה רצף אלפביתי: 11=כ׳, 15=ס׳,
      // 22=ת׳, 23=א״א). אותו מקור יחיד core/gematria.js; סימון S5.2
      // (תיקון 10) נשמר: א׳/כ״ב — לא הצורה הישנה כג׳.
      if (!(Number(index1Based) >= 1)) return 'א׳';
      return gematriaWithGeresh(index1Based);
    }
  }
}

/**
 * מספור לפי מדיניות איפוס (footnote-reset-policy):
 *  - continuous: מונה כלל־מסמך אחד.
 *  - page:       איפוס בכל עמוד (מרזב).
 *  - section/part: איפוס בכל חלק (H1) — ברירת מחדל לעמודי הערות; shaar-sub ייתמך ב‑S8.
 *  - chapter:    איפוס בכל פרק (כותרת ברמה 0–2); ההקשר נושא את מספר הפרק ב-ctx.chapter.
 * מחזיר פונקציית next() שמקבלת הקשר {page, part, chapter} ומנפיקה מספור 1‑based.
 */
function makeCounter(policy, start = 0, startKey = null) {
  let counter = start;
  let lastKey = startKey;
  const scopeKey = (ctx) => {
    switch (policy) {
      case 'page': return `p${ctx && ctx.page != null ? ctx.page : '?'}`;
      case 'section':
      case 'part': return `b${ctx && ctx.part != null ? ctx.part : '?'}`;
      case 'chapter': return `c${ctx && ctx.chapter != null ? ctx.chapter : '?'}`;
      default: return 'doc'; // continuous
    }
  };
  const next = function next(ctx = {}) {
    const key = scopeKey(ctx);
    if (policy === 'page' || policy === 'section' || policy === 'part' || policy === 'chapter') {
      if (lastKey !== null && key !== lastKey) counter = 0; // איפוס בהחלפת היקף
    }
    lastKey = key;
    counter++;
    return counter;
  };
  next.state = () => ({ counter, lastKey }); // עימוד פרק יחיד: המשך המונה מהפרק הקודם
  return next;
}

// **S5.2 (תיקון 11):** splitPlaceholder הוסר — קוד מת מלכודתי: פיצול על ':'
// היה מבתק שעות (12:30) אם אי־פעם היה נעשה בו שימוש חוזר; ה-placeholder
// האמיתי של D-30 משתמש ב-U+E000 (ראה explodePlaceholderWord ב-pipeline).

/**
 * **S67 (R2-M4 — סגירת no-op):** מחדש-מספור סמני הערות-שוליים במדיניות
 * footnote-reset-policy='page'. הרקע: הסמנים מוקצים בזמן הפענוח — בטרם
 * ידוע לאיזה עמוד כל הערה תיפול — ולכן המונה במדיניות 'page' קיבל תמיד
 * את אותו מפתח-היקף ('?') והתנהג כ-continuous (no-op). הפתרון: הקצאה
 * עקבית-מסמך בפענוח (סמנים ישנים ייחודיים), ולאחר תכנון העמודים — כשכל
 * הערה כבר קשורה לעמוד — מעבר מחדש-מספור לפי עמוד הופעתה הראשון.
 *
 * בטיחות גיאומטרית: מספר פר-עמוד תמיד ≤ המספר הרציף ⇒ הסמן רק מתקצר
 * (או נשאר) ⇒ שום שורה לא מתארכת ואין סיכון עטיפה מחדש; שברי המשך
 * ('split-rest') והצגות חוזרות יורשים את סמן ההופעה הראשונה (סמן אחיד — D-30).
 *
 * @param {Array} pages - עמודי המודל (לאחר planPages; footnotes מצורפות)
 * @param {object} opts - { markerStyle, markersByToken, customMarks, blocks, eventLog }
 *   markersByToken: Map tokenId→[{noteIndex,marker}] (הסמנים הישנים — מהפענוח)
 *   customMarks: Set של סמנים ממונה של סגנון מותאם — בהתנגשות עם סמן ישן מדלגים
 *                בבטחה (אין דריסה עיוורת של סמן מותאם).
 * @returns {{renumbered:number, skipped:string|null}} — כמה סמנים הוחלפו; אם דילוג — סיבתו.
 */
function renumberPageScopedMarkers(pages, opts) {
  const { markerStyle, secondStyle, markerSeparator, markersByToken, customFootnoteMarkers, customMarks, blocks, eventLog } = opts || {};
  const separator = markerSeparator != null ? markerSeparator : '.';
  const skip = (reason, marker) => {
    if (eventLog) eventLog.emit('notes', 'fn-renumber-page-skip', { reason, marker });
    return { renumbered: 0, skipped: reason };
  };

  // שלב א (תכנון בלבד — בלי מוטציה): מספור פר-עמוד לפי סדר ההופעה הראשונה. הזהות היא הסמן הישן,
  // שהוא ייחודי לכל הערה (הקצאה רציפה) — לא הפסקה: בפסקה אחת יכולות להיות כמה הערות.
  // לכל מערכת הערות רצף משלה.
  const oldToNew = new Map(), seriesOf = new Map();
  const own = (n) => Boolean(n.customStyle && customMarks && customMarks.has(String(n.marker))); // מונה של סגנון מותאם
  let anyChange = false;
  for (const pg of pages) {
    const seq = {};
    for (const n of (pg.footnotes || [])) {
      if (!n || n.marker == null || own(n) || n.isContinuation || n.mode === 'split-rest') continue; // המשך — הסמן של תחילת ההערה
      const series = n.series || 1, old = String(n.marker);
      if (seriesOf.has(old) && seriesOf.get(old) !== series) return skip('series-marker-collision', old);
      if (oldToNew.has(old)) continue;
      seriesOf.set(old, series);
      seq[series] = (seq[series] || 0) + 1;
      const nm = markerFor(seq[series], series === 1 ? markerStyle : secondStyle, { separator });
      oldToNew.set(old, nm);
      if (nm !== old) anyChange = true;
    }
  }
  if (!anyChange) return { renumbered: 0, skipped: null };

  // הבדיקה קודמת לכל מוטציה: התנגשות עם סמן מותאם ⇒ דילוג מלא ונקי.
  for (const [oldM, nm] of oldToNew) if (nm !== oldM && customMarks && customMarks.has(oldM)) return skip('custom-marker-collision', oldM);

  // שלב ב (החלה): מרזב — כל מופע/שבר/הצגה-חוזרת מקבל את סמן המופע הראשון
  let renumbered = 0;
  for (const pg of pages) {
    for (const n of (pg.footnotes || [])) {
      if (!n || n.marker == null || own(n)) continue;
      const nm = oldToNew.get(String(n.marker));
      if (nm != null && n.marker !== nm) { n.marker = nm; renumbered++; }
    }
  }

  // שלב ג: החלפה בגוף המסמך — שתי תבניות מילה:
  //   (1) סמן מתויג (D-53): …\uE102סמן (לפני NBSP או בסוף המילה)
  //   (2) הערה שנדחתה לגוף: סמן\uE000טקסט (בראש המילה)
  const swap = (all, lead, old, tail) => (oldToNew.has(old) ? lead + oldToNew.get(old) + tail : all);
  let touchedWords = 0;
  for (const pg of pages) {
    for (const col of (pg.columns || [])) {
      for (const ln of col) {
        if (!Array.isArray(ln.words)) continue;
        for (let wi = 0; wi < ln.words.length; wi++) {
          const w = ln.words[wi];
          if (typeof w !== 'string' || (!w.includes('\uE102') && !w.includes('\uE000'))) continue;
          const out = w.replace(/(\uE102)([^\u00A0\uE102]+)(\u00A0|$)/g, swap).replace(/^()([^\uE000]+)(\uE000)/, swap);
          if (out !== w) { ln.words[wi] = out; touchedWords++; }
        }
      }
    }
  }

  // שלב ד: עדכון הרישומים (noteAssignments/rejectedNotes של הבלוקים) — אמת-דיווח
  for (const [, assigns] of (markersByToken || new Map())) {
    for (const a of assigns) {
      const nm = oldToNew.get(a.marker);
      if (nm != null) a.marker = nm;
    }
  }
  for (const [tokenId, mark] of (customFootnoteMarkers || new Map())) if (oldToNew.has(mark)) customFootnoteMarkers.set(tokenId, oldToNew.get(mark));
  for (const b of (blocks || [])) {
    for (const n of (b.rejectedNotes || [])) {
      const nm = oldToNew.get(n.marker);
      if (nm != null) n.marker = nm;
    }
  }
  if (eventLog) eventLog.emit('notes', 'fn-renumber-page', { renumbered, touchedWords });
  return { renumbered, touchedWords, skipped: null };
}

/**
 * **שלב 5 (חילוץ שורש מ-PR #16, S78/D-107 — עוזר זיהוי סמן מתויג):**
 * חילוץ טקסט הסמן ממילת גוף — אותו פענוח של ה-pipeline (countKnown) ושל
 * המתכנן (הערות עוקבות-עוגן): מקור יחיד לתבנית D-53.
 *  - מילה עם E000 (הערה שנדחתה לגוף): הסמן הוא הפרגמנט שלפני ה-E000
 *    (עשוי להיות ממוזג לעוגן ב-NBSP — מנורמל לרווח לפני הפיצול).
 *  - מילה עם תג \uE102 (סמן מתויג): הפרגמנט שאחרי התג עד NBSP/רווח.
 * @returns {string|null} — טקסט הסמן או null אם המילה אינה נושאת סמן.
 */
function markerFragmentOf(word) {
  const sw = String(word);
  if (sw.includes('\uE000')) {
    const at = sw.indexOf('\uE000');
    const frags = sw.slice(0, at).replace(/\u00A0/g, ' ').split(' ').filter(Boolean);
    return frags.length ? frags[frags.length - 1] : null;
  }
  if (!sw.includes('\uE102')) return null;
  const at = sw.indexOf('\uE102');
  const frag = sw.slice(at + 1).split(/[\u00A0 ]/)[0];
  return frag || null;
}

/** **Iteration-003:** סמן לפי ההגדרות המלאות — סגנון + מפריד (note-num-separator
 *  מה-raw של IMUD כשקיים; ברירת מחדל '.') — מקור אחד לכל הצרכנים עם settings. */
function markerForSettings(index1Based, settings) {
  const s = settings || {};
  const style = s['footnote-marker-style'];
  const sep = s['note-num-separator'] != null ? s['note-num-separator']
    : (s._imudRaw && s._imudRaw['note-num-separator'] != null ? s._imudRaw['note-num-separator'] : '.');
  // **D-118 (הכרעה #1):** גרש בסמנים לפי אותה ההגדרה ששולטת בגיליון
  // (gematria-geresh; ברירת מחדל 'none' = אפס שינוי).
  const geresh = s['gematria-geresh'] === 'geresh'
    || (s['gematria-geresh'] == null && s._imudRaw && s._imudRaw['gematria-geresh'] === 'geresh');
  return markerFor(index1Based, style, { separator: sep, geresh });
}

module.exports = { markerFor, markerForSettings, makeCounter, hebrewMarkFinish, hebrewBare, HEB_LETTERS, renumberPageScopedMarkers, markerFragmentOf, MARK_TAG: '\uE102' };
