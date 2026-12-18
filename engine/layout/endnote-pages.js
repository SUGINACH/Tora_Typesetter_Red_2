// src/engine/layout/endnote-pages.js — Endnote pagination engine (REQ-FN-03/04, S7.1.1)
'use strict';

const { PAGE_TYPES, buildPageTemplate } = require('./page-templates');
const { markerFor } = require('../notes/markers');
const { stampNote, NOTE_KINDS, NOTE_FONT_FACTORS } = require('./notes-model'); // **פרוסה 2:** חותמת + SSOT פקטורים

/**
 * בניית עמודי "הערות" / "…(המשך)" בסוף כל חלק:
 * - איפוס מונים per-part (counter reset policy; continuous ⇒ מונה כללי);
 * - כותרת: הוראת כותרת־מחלקה (D-40) אם ניתנה, אחרת endnote-title-text;
 * - 1/2 טורים לפי endnote-columns;
 * - f-note-body-font משפיע על מדידת רוחב מילה בגוף ההערה;
 * - סמן: markerFor לפי footnote-marker-style — **אותו מקור סמכות like the body**
 *   (בעבר היו שלושה ממירים שונים — אי־עקביות מספור, P1-3).
 *
 * **S5.2 (תיקון 7 — P-3, חצי קיבולת + כותרת לא-מתקצבת):** בעבר ה-usedY טיפל
 * בעמוד כולו כטור אחד גם כשendnote-columns=2 — הטור השני לא מולא מעולם
 * (חצי קיבולת לעמוד), וגובה כותרת העמוד לא נוכה מהתקציב. כעת:
 *  - הקיבולת נגזרת מתבנית PT-07 עצמה (contentBox.height; אין כותרת עליונה
 *    בעמודי הערות — הערך שהוזרם בעבר מתבנית REGULAR היה חסר 30px של
 *    הכותרת העליונה של עמודי גוף);
 *  - גובה הכותרת מתקצב פעם אחת לעמוד — כפס עליון חוצה־טורים (שני הטורים
 *    מתחילים מתחתיו), בדיוק כמו ה-spanning band של הגוף (FWD-1);
 *  - ההערות ממלאות טור 1 ואז טור 2 (מירור של זרימת הטורים ב-DP), ורק אז
 *    נפתח עמוד המשך. הערה היא יחידה אטומית — לא נחתכת בין טורים (המקביל
 *    ל-minFirst/minLast=2 של המרזב אינו חל: אין "שורה בודדת" ברמת ההערה);
 *  - התקדמות מובטחת: הערה גבוהה מהטור נשארת לבדה בטור/עמוד משלה (כמו
 *    מילה רחבה מהטור בשבירת השורות) — אין לולאה ואין גניזה (BRZ-15).
 *
 * **S5.2 (תיקון 8 — רוחב הטור מהגיאומטריה):** _endnoteColWidthPx הוא כעת
 * רוחב טור בודד מתבנית PT-07 (ה-pipeline מזרים) ונצרך ישירות במצב שני טורים;
 * במצב טור-אחד הריווח ברוחב תיבת התוכן המלא של התבנית (רשימה חד-טורית
 * ברוחב מלא — כמו שמרונדר בפועל). בעבר חולק ערך "סכום טורים+מרזב" ב-2.
 *
 * @param {Array} endnotes - [{text, part, num?, marker?, fromInline?, noteIndex?}]
 * @param {object} settings - כולל _endnoteColWidthPx, _endnoteTitleByPart (Map part→title);
 *   _endnoteColCapPx נשמר כ-fallback בלבד (קיבולת האמת מהתבנית).
 */
function buildEndnotePages(endnotes, settings, measure, lineHeightPx, hooks = {}) {
  const eventLog = hooks.eventLog || null;
  const ledger = hooks.ledger || null;
  if (!settings['endnotes-enabled'] || !endnotes.length) return [];

  const byPart = new Map();
  const order = [];
  for (const n of endnotes) {
    const part = n.part || 1;
    if (!byPart.has(part)) { byPart.set(part, []); order.push(part); }
    byPart.get(part).push(n);
  }
  order.sort((a, b) => a - b);

  // מדיניות איפוס: continuous ⇒ מונה כללי; part/section/page ⇒ per-part (D-41)
  const continuous = settings['footnote-reset-policy'] === 'continuous';
  let globalSeq = 0;
  const perPartSeq = new Map();
  // **S69 (R2-M7 — סמנים כפולים ב-endnotes מעורבים):** קבוצת הסמנים בשימוש
  // לפי היקף (continuous ⇒ סט גלובלי אחד; אחרת סט פר-חלק). המונה האוטומטי
  // מדלג על מספרים שנתפסו ע"י הערות ממוספרות מפורש (n.num) או מסמני inline
  // שכבר הוקצו; סמן מפורש כפול (טעות מקור) מדווח ל-ledger ואינו נדרס בשקט.
  const usedMark = continuous ? new Set() : null;
  const usedMarkByPart = new Map();
  const usedSetOf = (part) => {
    if (usedMark) return usedMark;
    if (!usedMarkByPart.has(part)) usedMarkByPart.set(part, new Set());
    return usedMarkByPart.get(part);
  };

  const style = settings['footnote-marker-style'];
  const cols = settings['endnote-columns'] === 2 ? 2 : 1;

  // **S5.2 (P-3):** קיבולת ורוחב מתבנית PT-07 — מקור האמת הגיאומטרי של עמודי ההערות.
  const enTpl = buildPageTemplate(PAGE_TYPES.ENDNOTES, settings, true);
  const cap = enTpl.contentBox.height > 0
    ? enTpl.contentBox.height
    : (settings._endnoteColCapPx || Number.POSITIVE_INFINITY); // fallback הגנתי בלבד
  const fullW = enTpl.columns.length
    ? Math.max(...enTpl.columns.map(c => c.x + c.w)) - Math.min(...enTpl.columns.map(c => c.x))
    : (settings._endnoteColWidthPx || 300);
  // רוחב הטור לריווח: 2 טורים ⇒ רוחב טור התבנית; טור אחד ⇒ רוחב מלא.
  // **פרוסה 2:** הפקטור אינו מחושב כאן עוד — הוא חלק מהקשר המדידה של החותמת
  // (notes-model.measureContextFor; impl B ⇒ 1 — S70/R7-M4) ונצרך שם פעם אחת.
  const colW = cols === 2
    ? (settings._endnoteColWidthPx || enTpl.columns[0].w || 300)
    : fullW;

  /**
   * גובה כותרת העמוד (`.endnote-title`: h2 בגודל 1.2em עם שולי 8px) —
   * פס חוצה־טורים שנצרך פעם אחת בכל עמוד שמציג כותרת (כולל עמודי המשך —
   * כולם מציגים כותרת: הבסיס או "בסיס (המשך)").
   */
  const titleBandPx = estimateTitleHeight(settings, lineHeightPx);

  const pages = [];
  for (const part of order) {
    const notes = byPart.get(part);
    const titleBase = (settings._endnoteTitleByPart && settings._endnoteTitleByPart.get(part))
      || settings['endnote-title-text'] || 'הערות';
    let pageIndex = 0;
    let page = mkPage(PAGE_TYPES.ENDNOTES, part, pageIndex, title(settings, titleBase, false), cols);
    page.titleBandPx = titleBandPx; // הטורים מתחילים מתחת לפס הכותרת
    let colIdx = 0;                 // טור נוכחי (0..cols-1) — מילוי 1 ואז 2
    let usedY = titleBandPx;        // גובה תפוס בטור הנוכחי (מתחת לפס)
    // **S69 (R2-M7):** סריקה מקדימה — מספרים מפורשים (n.num) ומסמני inline של
    // החלק נרשמים כתפוסים לפני ההקצאה, כך שהמונה האוטומטי לעולם אינו
    // מתנגש איתם — גם כשהם מופיעים אחרי הערות אוטומטיות בסדר המסמך.
    const usedPart = usedSetOf(part);
    let lastChapterTitle = null; // שם הפרק האחרון שהודפס ברשימה של החלק
    const explicitSeen = new Set();
    for (const n0 of notes) {
      if (n0.num != null) usedPart.add(markerFor(n0.num, style));
      if (n0.marker) usedPart.add(n0.marker);
    }
    for (let ni = 0; ni < notes.length; ni++) {
      const n = notes[ni];
      // סמן: מהגוף (inline-refs — marker שהוקצה בpipeline) או לפי מספר המקור/מיקום
      let marker = n.marker;
      if (!marker) {
        if (n.num != null) {
          // הערה ממוספרת מפורש (הערת סיום-N): המספר של המקור; כפילות (טעות
          // מקור) מדווחת — הסמן אינו מומצא מחדש כדי לא לנתק את הגוף מההערה
          marker = markerFor(n.num, style);
          if (explicitSeen.has(n.num) && ledger) {
            ledger.create('endnote-duplicate-marker', `part${part}:num${n.num}`, null, { part, num: n.num, marker }, 'endnote-pages');
          }
          explicitSeen.add(n.num);
        } else if (continuous) {
          globalSeq++;
          while (usedPart.has(markerFor(globalSeq, style))) globalSeq++;
          marker = markerFor(globalSeq, style);
        } else {
          let s = (perPartSeq.get(part) || 0) + 1;
          while (usedPart.has(markerFor(s, style))) s++;
          perPartSeq.set(part, s);
          marker = markerFor(s, style);
        }
      }
      usedPart.add(marker);
      // **שלב 6 פרוסה 2 (§9 — הערות סיום מהמדדים המאוחדים):** המדידה היחידה של
      // ההערה בהקשר עמודי-ההערות — חותמת מלאה (שורות/רוחבי מילים/סמן בשורה 0/
      // פיץ') דרך notes-model, ברוחב הטור בפועל. התקציב (usedY), ה-DOM וה-PDF
      // יצרכו את אותה חותמת — בעבר היה כאן אומדן נפרד (estimateNoteHeight) שלא
      // כלל את רוחב הסמן בשורה הראשונה בזמן ששני הרנדרים ציירו אותו.
      stampNote(n, settings, measure, NOTE_KINDS.ENDNOTE, { widthPx: colW });
      const h = n.heightPx;
      // שם הפרק מעל ההערות שלו, כשהמספור מתחיל מחדש בכל פרק (chapterTitle מגיע רק אז).
      // הכותרת נשארת עם ההערה הראשונה: אם שתיהן אינן נכנסות, עוברים לטור או לעמוד הבא.
      let chapterHead = null;
      if (n.chapterTitle && n.chapterTitle !== lastChapterTitle) {
        chapterHead = { chapterHeading: true, text: n.chapterTitle, tokenId: null, part, lines: [] };
        stampNote(chapterHead, settings, measure, NOTE_KINDS.ENDNOTE, { widthPx: colW });
        lastChapterTitle = n.chapterTitle;
      }
      const hAll = h + (chapterHead ? chapterHead.heightPx : 0);
      // אין מקום בטור הנוכחי (והוא אינו ריק) — התקדמות לטור הבא / לעמוד הבא.
      // טור "ריק" (usedY === titleBandPx) מקבל את ההערה תמיד — התקדמות מובטחת
      // גם להערה גבוהה מהקיבולת (נותרת לבדה, לא נגנזת).
      if (usedY > page.titleBandPx && usedY + hAll > cap) {
        if (colIdx < cols - 1) {
          colIdx++;
          usedY = page.titleBandPx; // גם הטור השני מתחיל מתחת לפס הכותרת
        } else {
          pages.push(page);
          pageIndex++;
          page = mkPage(PAGE_TYPES.ENDNOTES, part, pageIndex, title(settings, titleBase, true), cols);
          page.titleBandPx = titleBandPx;
          colIdx = 0;
          usedY = titleBandPx;
        }
      }
      if (chapterHead) {
        const head = { ...chapterHead, marker: null, colIdx };
        page.columns[colIdx].push(head); // בטור בלבד: אינה הערה, ולכן אינה ב-page.notes
        usedY += chapterHead.heightPx;
      }
      const note = { ...n, marker, heightPx: h, colIdx };
      page.notes.push(note);          // רשימה שטוחה בסדר קריאה (צרכנים: רנדר/חשבונאות)
      page.columns[colIdx].push(note); // מיקום מפורש בטור — מודל DP תואם גוף
      usedY += h;
    }
    if (page.notes.length) pages.push(page);
  }

  if (eventLog) eventLog.emit('notes-budget', 'endnote-pages-built', { pages: pages.length, parts: order.length, cols });
  if (ledger && pages.length === 0 && endnotes.length) {
    const rec = ledger.create('endnote-pagination', 'endnotes', null, { notes: endnotes.length, pages: 0 }, 'notes-budget');
    ledger.transition(rec.issue_id, 'persists', 'notes-budget', 'notes exist but no pages built');
  }
  return pages;
}

function mkPage(type, part, idx, heading, cols) {
  return {
    type, part, subIndex: idx, heading, notes: [],
    columns: Array.from({ length: cols }, () => []),
    footnotes: [], sideNotes: [], headingsOnPage: [],
    balanceInfo: null, fnReservedHeightPx: 0,
    titleBandPx: 0,
    chapterOpening: false,
    isEndnotes: true
  };
}

function title(settings, base, isContinuation) {
  return isContinuation ? `${base} (המשך)` : base;
}

/** גובה כותרת עמוד ההערות — h2 1.2em + שולי אנכיים 16px (html-export .endnote-title). */
function estimateTitleHeight(settings, lineHeightPx) {
  const size = settings['body-font-size-pt'] * 1.2;
  return lineHeightPx(size) + 16;
}

/** גובה הערה בעמודי ההערות — **תאימות לאחור** (פרוסה 2): חותמת notes-model
 * בהקשר endnote ומחזיר את הגובה. הבונה עצמו כבר אינו מעריך — הוא מטביע וצורך. */
function estimateNoteHeight(text, settings, measure, lineHeightPx, colW, fontFactor = 1) {
  void lineHeightPx; void fontFactor; // נותרו בחתימה לתאימות צרכנים חיצוניים
  const probe = { text };
  stampNote(probe, settings, measure, NOTE_KINDS.ENDNOTE, { widthPx: colW });
  return probe.heightPx;
}

module.exports = { buildEndnotePages, estimateNoteHeight, estimateTitleHeight, NOTE_FONT_FACTORS };
