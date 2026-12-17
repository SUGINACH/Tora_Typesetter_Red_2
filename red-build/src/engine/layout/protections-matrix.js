// src/engine/layout/protections-matrix.js — Protections matrix: re-run after EVERY mutation (REQ-BAL-08, S5.1.4)
'use strict';

/**
 * מציאת שברות widow/orphan/heading-escort/runt/marker/paren אחרי כל פעולת הזזה
 * (balanceColumns, ornament fit, note-area growth, divider insert, rollback).
 * כל הפרה נרשמת ל‑ledger עם capacity evidence (S5.1.10).
 *
 * **תיקוני S7-closure:**
 *  - readingOrder (P0-3): סדר קריאה נבדק לפי תג seq (סדר הצבה = סדר מסמך).
 *    כל הזזה אחורה של שורה בין טורים מפיקה reading-order-break.
 *  - markerLineBreak (P1-3): הגנה לכל סגנונות הסמן — לא רק א׳. הבדיקה מזהה
 *    סמן הערה בסוף שורה לפי מבנה הסמן (אות+גרש / [n] / (n) / n. / כוכבית).
 *  - pageUnderfill (P1-8): עמוד חסר־מילוי — נפק בפועל (בעבר הסוג היה רשום בלבד).
 *    עמודי פתיחה/שער (chapterOpening) ו‑terminalResidual אינם נספרים (B4).
 */

const { usedHeight, pageImbalance } = require('./balancing');
const { colCapacityOf } = require('./column-flow'); // **S5.2 (P-2):** קיבולת טור — מקור יחיד
const { MARK_TAG } = require('../notes/markers');
// **ביקורת ממוקדת PR #17 (שארית שהועברה):** ספי ה-widow/orphan/ליווי כאן
// נצרכים ממטריצת האילוצים (constraint-matrix) — אותו מקור סמכות שממנו
// dp-planner ו-candidate-generator קוראים. בעבר נותרו מילולים `2` מקומיים
// (ערך זהה, אך שני מקורות לאותה עובדה — בדיוק הכפילות שהתוכנית אוסרת).
const { WIDOW_ORPHAN_MIN, ESCORT_MIN_LINES } = require('./constraint-matrix');

/** עמודים מבניים שאינם זרימת-תוכן — כותרת בודדת בהם היא מכוונת-עיצוב,
 * לא הפרת ליווי (S4.21/EXT-11: פותחי-החלקים H1 על עמוד פתיחה ייעודי — D-36/PT-04). */
function isStructuralPage(page) {
  return Boolean(page.chapterOpening) ||
    page.type === 'shaar-main' || page.type === 'shaar-sub' || page.type === 'shaar-back' ||
    page.type === 'toc-general' || page.type === 'toc-detail';
}

/** זיהוי מילה־סמן הערה בכל סגנון (P1-3): א׳/ב׳…, [n], (n), n., כוכבית, *, **.
 *  **S5.2 (תיקון 10):** סמן עברי רב-אותיות הוא כעת במוסכמת הגרשיים של הגיליון —
 *  כ״ג (גרשיים **לפני** האות האחרונה), לא כג׳ הישן — שני האופנים מזוהים. */
function isNoteMarkerWord(w) {
  const s = String(w);
  if (!s) return false;
  // אות עברית (1-2 אותיות) + גרש/גרשיים בסוף (הצורה הישנה) — או הצורה החדשה:
  // אות+גרשיים+אות (כ״ג) / אות בודדת+גרש (א׳)
  if (/^[\u05D0-\u05EA]{1,2}[\u05F3\u05F4]$/.test(s)) return true;
  if (/^[\u05D0-\u05EA]\u05F4[\u05D0-\u05EA]+$/.test(s)) return true;
  // [n] — סוגריים מרובעים עם מספר
  if (/^\[\d{1,4}\]$/.test(s)) return true;
  // (n)
  if (/^\(\d{1,4}\)$/.test(s)) return true;
  // n. — מספר בודד (decimal)
  if (/^\d{1,4}$/.test(s)) return true;
  // *, **, *** (+מספר אפשרי)
  if (/^\*{1,3}\d*$/.test(s)) return true;
  return false;
}

/** בדיקות הגנה; כל פונקציה מחזירה רשימת הפרות {kind, target, evidence}. */
const CHECKS = {
  widowOrphan(page, settings, ledger) {
    const violations = [];
    for (let c = 0; c < page.columns.length; c++) {
      const col = page.columns[c];
      if (!col.length) continue;
      const first = col[0], last = col[col.length - 1];
      // **S70 (R3-M2 — כיול אמת, לא החלשה):** בעבר 'orphan-top' דווח על **כל**
      // 'rest' בראש הטור — גם כשרצף ההמשך בן 2+ שורות (חוקי לחלוטין; SRS §5.1.1
      // אוסר רק "פחות משתי שורות של פסקה ממשיכה"). very_long: 791 דיווחים שכולם
      // פרט ליחידים היו חיתוכים חוקיים. כעת נספר רצף השורות של אותה פסקה מראש
      // הטור, והפרה נרשמת רק ברצף בודד. שורת המשך בודדת היא בהכרח גם סוף
      // הפסקה ⇒ עדיפות ל-widow-top (אותה גיאומטריה; לא דיווח כפול).
      if (first.meta && first.meta.part === 'rest') {
        let run = 0;
        for (const l of col) { if (l.meta && l.meta.tokenId === first.meta.tokenId) run++; else break; }
        if (run < WIDOW_ORPHAN_MIN) {
          if (settings['prevent-widows-top'] && first.isLast) {
            violations.push({ kind: 'widow-top', target: `page#${page.index}c${c}`, page: page.index, evidence: { run }, ledgerRef: ledger.create('widow-top', `p${page.index}c${c}`, page.index, { run }, 'protections').issue_id });
          } else if (settings['prevent-orphans-top'] && settings['widow-strictness'] !== 'relaxed') {
            violations.push({ kind: 'orphan-top', target: `page#${page.index}c${c}`, page: page.index, evidence: { run }, ledgerRef: ledger.create('orphan-top', `p${page.index}c${c}`, page.index, { run }, 'protections').issue_id });
          }
        }
      }
      // **S70 (R3-M3 — כיול אמת, לא החלשה):** בעבר 'widow-bottom' דווח על **כל**
      // חיתוך-פסקה בתחתית הטור (part='first' גם עם 2+ שורות של אותה פסקה בטור —
      // חוקי; SRS §5.1.2 דורש שתי שורות לפחות). very_long: 1205 דיווחים, מהם 29
      // אמיתיים (שורת פתיחה בודדת). כעת: הפרה רק בשורה בודדת; orphan-bottom
      // (אותה גיאומטריה) בעדיפות כששני המתגים דלוקים — לא דיווח כפול.
      // **Iteration-001 (legacy parity — span_1col):** שורת-פתיחה בודדת מתחת
      // לפס H3 היא תבנית שהמקור מאשר במפורש — סף הכניסה של הפס
      // (max(60, גובה+22); 22px ≈ שורת גוף אחת) מתיר במכוון פס+שורה
      // בודדת בתחתית הטור, והמשך הפסקה זורם בטור הבא (נמדד בייחוס:
      // 8 פסי-H3 עם <2 שורות מקום מתחת, 4 מתוכם עם <1). הגלאי נשאר
      // מלא לכל פתיחה שאינה בעקבות פס.
      const prevRecIsBand = (li) => li > 0 && Boolean(col[li - 1] && (col[li - 1].h3Band || col[li - 1].h3BandShadow || col[li - 1].h3BandTail));
      if (last.meta && last.meta.part === 'first' && !prevRecIsBand(col.length - 1)) {
        const sameTokenInCol = col.filter(x => x.meta && x.meta.tokenId === last.meta.tokenId).length;
        if (sameTokenInCol === 1) {
          if (settings['prevent-orphans-bottom']) {
            violations.push({ kind: 'orphan-bottom', target: `page#${page.index}c${c}`, page: page.index, evidence: { sameTokenInCol }, ledgerRef: ledger.create('orphan-bottom', `p${page.index}c${c}`, page.index, { sameTokenInCol }, 'protections').issue_id });
          } else if (settings['prevent-widows-bottom']) {
            violations.push({ kind: 'widow-bottom', target: `page#${page.index}c${c}`, page: page.index, evidence: { sameTokenInCol }, ledgerRef: ledger.create('widow-bottom', `p${page.index}c${c}`, page.index, { sameTokenInCol }, 'protections').issue_id });
          }
        }
      }
    }
    return violations;
  },

  headingEscort(page, settings, ledger) {
    // **S4.21 (EXT-11):** עמודי פתיחה/שער/תוכן-עניינים מדולגים — כותרת החלק
    // עומדת לבדה בעמוד הפתיחה שלה **בתכנון** (D-36, PT-04: "כותרת 1 — עמוד
    // חדש תמיד"); דרישת 2 שורות ליווי אינה חלה שם. בזרימת התוכן הכללית
    // הכלל נותר כחוק קשה.
    if (isStructuralPage(page)) return [];
    const violations = [];
    for (let c = 0; c < page.columns.length; c++) {
      const col = page.columns[c];
      for (let i = 0; i < col.length; i++) {
        const ln = col[i];
        if (ln.kind === 'heading' && ln.level <= 6) {
          const after = col.slice(i + 1).filter(x => x.kind !== 'heading').length;
          if (after < ESCORT_MIN_LINES) {
            violations.push({ kind: 'heading-escort', target: `${ln.tokenId || lineToken(ln)}@p${page.index}c${c}`, page: page.index, evidence: { linesAfter: after }, ledgerRef: ledger.create('heading-escort', ln.tokenId || lineToken(ln), page.index, { linesAfter: after }, 'protections').issue_id });
          }
        }
      }
    }
    return violations;
  },

  runtLines(page, settings, ledger) {
    const violations = [];
    const seenRunt = new Set();
    // **S4.21 (EXT-11):** שתי האמות של בדיקת ה-runt —
    //  (א) runt הוא מושג של שורת-פסקה: כותרת קצרה ("פתח דבר", "חלק 1") היא
    //      תקינה מיסודה ואינה נמדדת כלל; בעבר 9 מתוך 10 הממצאים בקורפוס הקנוני
    //      היו כותרות.
    //  (ב) ההשוואה היא מול **המידה שבה השורה נשברה** (ln.measureW — מוטבע
    //      ב-pipeline), לא מול רוחב התבנית: פסקת הקדמה שנמדדה במידת טור-הגוף
    //      ~330px והוצבה בעמוד חד-טורי בן 674px — שורת-סיום בת 82% מהמידה
    //      סומנה בטעות כקצרה.
    const colW = page.template.columns[0].w;
    for (const col of page.columns) {
      for (const ln of col) {
        if (ln.kind === 'heading') continue;
        const base = ln.measureW || colW;
        const minPx = (base * settings['runt-min-width-pct']) / 100;
        if (ln.isLast && ln.widthPx < minPx) {
          const key = `${lineToken(ln)}|${(ln.words || []).join(' ')}`;
          if (seenRunt.has(key)) continue;
          seenRunt.add(key);
          // **S11:** textHead = **זנב הפסקה המארחת** (מתוך settings._tokenTexts) —
          // עוגן תוכן יציב לזיהוי הממצא בין הרצות: העברת מילה בין פסקאות משנה
          // את זנב הנותן/המקבל בלבד; שאר הפסקאות שומרות על זהותן. המפל לכתחילה:
          // מילות השורה (כשאין מפת טוקנים).
          const tokAnchors = settings._tokenTexts
            ? settings._tokenTexts.get(lineToken(ln)) : null;
          const textHead = (tokAnchors && tokAnchors.tail)
            || (ln.words || []).join(' ').slice(0, 40);
          violations.push({ kind: 'runt-line', target: `line@${lineToken(ln)}`, page: page.index, evidence: { widthPx: Math.round(ln.widthPx), minPx: Math.round(minPx), textHead }, ledgerRef: ledger.create('runt-line', lineToken(ln) || 'unknown', page.index, { widthPx: ln.widthPx, textHead }, 'protections').issue_id });
        }
      }
    }
    return violations;
  },

  /**
   * סמן הערה אינו יחידה האחרונה בשורה (BRZ-11) — **לכל הסגנונות** (P1-3).
   * **S4.21 (EXT-11) — זיהוי לפי תג D-53 בלבד, לא לפי ניחוש מבנה:**
   * סמן אמיתי מתויג תמיד ב-MARK_TAG (\uE102) ומודבק לעוגנו ב-NBSP
   * (`עוגן\u00A0\uE102סמן` — מקור יחיד bindMarkersToNeighbors). היוריסטיקת
   * הרג'קס הקודמת סימנה כל מספר בודד בטקסט ("…של חלק 1") כסמן — 24
   * אבחוני-שקר בקורפוס הקנוני ו-420 בספר האמת, אפס מהם סמנים אמיתיים.
   * הפרת BRZ-11 האמיתית שנותרה לזיהוי: יחידת סמן **בודדת** (תג בלי עוגן —
   * בלי NBSP) שנותרה בסוף שורה.
   */
  markerLineBreak(page, settings, ledger) {
    const violations = [];
    for (const col of page.columns) {
      for (const ln of col) {
        const words = ln.words || [];
        if (!words.length) continue;
        const last = String(words[words.length - 1]);
        if (last.includes(MARK_TAG) && !last.includes('\u00A0')) {
          violations.push({
            kind: 'note-marker-line-break', target: `line@${lineToken(ln)}`, page: page.index,
            evidence: { lastWord: last.split(MARK_TAG).join('') },
            ledgerRef: ledger.create('note-marker-line-break', lineToken(ln) || 'unknown', page.index, { lastWord: last.split(MARK_TAG).join('') }, 'protections').issue_id
          });
        }
      }
    }
    return violations;
  },

  /**
   * **P0-3 — שמירת סדר הקריאה:** כל שורה מתויגת seq (סדר הצבה). הליכה
   * בסדר קריאה (col0 מלמעלה למטה, אחר־כך col1) חייבת להיות לא־יורדת ב‑seq.
   */
  readingOrder(page, settings, ledger) {
    const violations = [];
    let prev = -1;
    const emit = (ln) => {
      if (ln.seq == null) return; // שורות שהוצבו לפני התיוג (תאימות לאחור) — לא נבדקות
      if (ln.seq < prev) {
        violations.push({
          kind: 'reading-order-break', target: `page#${page.index}@seq${ln.seq}`, page: page.index,
          evidence: { lineSeq: ln.seq, prevSeq: prev },
          ledgerRef: ledger.create('reading-order-break', `p${page.index}@seq${ln.seq}`, page.index, { lineSeq: ln.seq, prevSeq: prev }, 'protections').issue_id
        });
      }
      prev = Math.max(prev, ln.seq);
    };
    // **Iteration-001 (legacy parity — פס H3 באמצע עמוד):** פס מפצל את הטורים
    // לפלחים; סדר הקריאה האמיתי הוא לכל פלח: טור-0 מלמעלה למטה, טור-1, ואז
    // הפס (ראש הפלח הבא של טור-0) והמשך הזרימה. הליכה שטוחה של "כל טור-0 ואז
    // כל טור-1" הייתה מדווחת על כל עמוד עם פס; ההליכה כאן מודעת-פלחים.
    // רשומות-צל (h3BandShadow) הן רזרבציה בלבד — אינן תוכן ואינן נבדקות.
    const isBand = (ln) => Boolean(ln && (ln.h3Band || ln.h3BandShadow || ln.h3BandTail));
    const hasBands = (page.columns || []).some(col => col.some(isBand));
    if (!hasBands) {
      for (const col of page.columns) for (const ln of col) emit(ln);
      return violations;
    }
    // חלוקה לפלחים: רשומות הפס פותחות את הפלח הבא של הטור שלהן
    const partsOf = (col) => {
      const parts = [[]];
      for (const ln of col) {
        if (isBand(ln) && parts[parts.length - 1].length) parts.push([]);
        parts[parts.length - 1].push(ln);
      }
      return parts;
    };
    const parts = page.columns.map(partsOf);
    const nSeg = Math.max(1, ...parts.map(p => p.length));
    for (let s = 0; s < nSeg; s++) {
      for (let c = 0; c < page.columns.length; c++) {
        for (const ln of (parts[c][s] || [])) {
          if (ln.h3BandShadow) continue; // רזרבציה — לא תוכן
          emit(ln);
        }
      }
    }
    return violations;
  },

  parenConsistency(page, settings, ledger) {
    const violations = [];
    // זוג סוגריים שהופרד בין טורים/עמודים — מדווח (אינו מתוקן אוטומטית)
    for (const p of (page.parenRanges || [])) {
      if (p.startCol !== p.endCol || p.startPage !== p.endPage) {
        violations.push({ kind: 'paren-cross-boundary', target: `paren@${p.id}`, page: page.index, evidence: { start: [p.startPage, p.startCol], end: [p.endPage, p.endCol] }, ledgerRef: ledger.create('paren-cross-boundary', p.id, page.index, p, 'protections').issue_id });
      }
    }
    return violations;
  },

  imbalance(page, settings, ledger) {
    const d = pageImbalance(page);
    if (d > settings['imbalance-max-delta-px'] && !page.terminalResidual && page.type !== 'filler') {
      return [{ kind: 'column-imbalance', target: `page#${page.index}`, page: page.index, evidence: { delta: d }, ledgerRef: ledger.create('column-imbalance', `p${page.index}`, page.index, { delta: d }, 'protections').issue_id }];
    }
    return [];
  },

  containment(page, settings, ledger) {
    const out = [];
    // **S5.2 (P-2 — קיבולת מאוחדת):** קיבולת אפקטיבית פר-טור מ-colCapacityOf
    // (column-flow) — כולל הפס החוצה־טורים ותקציב ההערות של העמוד (על הטור
    // האחרון). בעבר נמדד מול contentBox.height גולמי ⇒ גלישה שקטה בעמודים
    // עם הערות/פס לא זוהתה כלל (הממצא שהביקורת כינתה "silent column overflow").
    for (let c = 0; c < page.columns.length; c++) {
      const cap = colCapacityOf(page, { colIndex: c });
      const u = usedHeight(page.columns[c]);
      if (u > cap + 0.5) out.push({ kind: 'containment', target: `page#${page.index}c${c}`, page: page.index, evidence: { used: u, cap }, ledgerRef: ledger.create('containment', `p${page.index}c${c}`, page.index, { used: u, cap }, 'protections').issue_id });
    }
    return out;
  },

  /**
   * **P1-8 — page-underfill נפק בפועל:** עמוד שטוריו מלאים פחות מ‑40% מהקיבולת
   * (ואינו פתיחת חלק/שער, אינו terminalResidual ואינו filler) ⇒ ממצא underfill.
   * בעבר הסוג היה רשום בקטלוג אך אף קוד לא ייצר אותו.
   */
  pageUnderfill(page, settings, ledger) {
    if (page.type === 'filler' || page.terminalResidual || page.chapterOpening) return [];
    if (page.type === 'shaar-main' || page.type === 'shaar-sub' || page.type === 'preface') return [];
    const cap = page.template.contentBox.height;
    const hasContent = page.columns.some(c => c.length);
    if (!hasContent) return [];
    const maxUsed = Math.max(...page.columns.map(c => usedHeight(c)));
    // **D-10 / X-06:** סף העמוד הדליל — מפתח רשום (underfill-threshold, ברירת
    // מחדל 40% = הקבוע ההיסטורי cap×0.4); 0 = כבוי. אבחון בלבד (ledger) —
    // אינו משנה עימוד, ולכן החתימות וה-PDF אינם מושפעים.
    const thrPct = Number(settings['underfill-threshold']);
    const thr = Number.isFinite(thrPct) && thrPct > 0 ? thrPct / 100 : 0;
    if (thr > 0 && maxUsed < cap * thr) {
      return [{
        kind: 'page-underfill', target: `page#${page.index}`, page: page.index,
        evidence: { used: Math.round(maxUsed), cap, pct: Math.round((maxUsed / cap) * 100) },
        ledgerRef: ledger.create('page-underfill', `p${page.index}`, page.index, { used: Math.round(maxUsed), cap }, 'protections').issue_id
      }];
    }
    return [];
  }
};

function lineToken(ln) {
  if (ln.tokenId != null) return ln.tokenId;
  if (ln.meta && ln.meta.tokenId != null) return ln.meta.tokenId;
  return '';
}

/**
 * הרצת כל ההגנות על עמוד. @returns {{violations:Array, fired:string[]}}
 */
function runProtections(page, settings, ledger) {
  const violations = [];
  const fired = [];
  for (const [name, fn] of Object.entries(CHECKS)) {
    const v = fn(page, settings, ledger);
    if (v.length) fired.push(name);
    violations.push(...v);
  }
  return { violations, fired };
}

module.exports = { runProtections, CHECKS, isNoteMarkerWord };
