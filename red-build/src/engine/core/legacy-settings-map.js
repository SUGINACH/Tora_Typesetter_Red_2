// src/engine/core/legacy-settings-map.js — S4.5-ד: מיפוי מלא של הגדרות IMUD_TORANI (03.11)
'use strict';

/**
 * **רקע (ביקורת 03.11, סקירה 2):** תוכנית העבודה (S4) דרשה רישום־על של כל
 * ההגדרות מכל הגרסאות והגירה ללא אובדן. בפועל נבנה רישום RED עקבי אך 264
 * מפתחות default_settings.json של המקור לא קיבלו disposition מפורש. המודול
 * הזה הוא טבלת האמת: **לכל מפתח מקור** — מיפוי למפתח RED (מלא/בטרנספורם),
 * איחוד, מצב-UI (ללא אפקט מנועתי), או הסרה מנומקת (עם הפניית מעקב).
 *
 * עקרונות:
 * - אין מפתח "לא מוכר" — הכל מקבל שורה; שער הקבלה: 100% disposition.
 * - ערכי המקור מוחלים בעת ייבוא (importImudSettings); ברירות המחדל של RED
 *   עצמן נשארות כהחלטות RED המתועדות — ההחלפה מפורשת והפיכה.
 * - טרנספורמים מתועדים (יחידות/סמנטיקה), לא רק שמות.
 */

/** חילוץ משפחת הגופן הראשונה מערך CSS: "'Guttman Rashi', 'Frank Ruhl Libre', serif" ⇒ "Guttman Rashi". */
function firstFamily(css) {
  const m = String(css || '').match(/'([^']+)'/);
  return m ? m[1] : String(css || '').split(',')[0].trim();
}

/** **03.11(ד):** פתרון מחסנית גופנים של המקור מול הספרייה הזמינה.
 * ערכי המקור הם מחסניות CSS ("'AlphaBlack', 'David Libre', serif") — המשפחה
 * הראשונה בדרך כלל אינה מותקנת והדפדפן נופל להמשך הרשימה. כאן מחליטים מראש:
 * המשפחה הראשונה שקיימת ב-availableFonts (קטלוג הספרייה שהועבר ב-ctx) היא
 * הערך; בלי קטלוג — מחזירים את הראשונה (התנהגות firstFamily הישנה). */
function resolveStack(css, ctx) {
  const raw = String(css || '').replace(/'/g, '');
  const parts = raw.split(',').map(s => s.trim()).filter(Boolean)
    .filter(p => !/^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i.test(p));
  if (!parts.length) return String(css || '');
  const avail = ctx && ctx.availableFonts;
  if (avail instanceof Set) {
    for (const p of parts) if (avail.has(p)) return p;
  }
  return parts[0];
}

/** **S4.6 (ביקורת 3):** אחוזים ⇒ פיקסלים לפי גובה תיבת התוכן **בפועל** שנמסר
 * בהקשר הייבוא (ctx.contentHeightPx). ברירת המחדל 1040px (A4 של RED) נשמרת
 * לתאימות — אך מסלול הטעינה ב-UI מעביר את הגיאומטריה האמיתית של המסמך. */
function pctToPx(v, ctxOrHeight) {
  const h = (typeof ctxOrHeight === 'number' && ctxOrHeight > 0)
    ? ctxOrHeight
    : (ctxOrHeight && Number(ctxOrHeight.contentHeightPx) > 0)
      ? Number(ctxOrHeight.contentHeightPx)
      : 1040;
  return Math.round(h * (parseFloat(v) / 100));
}

/** סגנונות פתיחה של המקור ⇒ מצבי RED (headings-escort). */
const OPEN_MODE_MAP = {
  'new_page_1col': 'new-page',
  'span_1col': 'full-width',
  'inline_2col': 'regular',
  'side_note': 'side-note',
  'sub_shaar': 'new-page' // שער-משנה מובנה: show-shaar-sub נלווה ב-merge
};

/** **S77 (בקשה 3):** סוגי סלוטי כותרת-עליונה של המקור ⇒ מקורות header-*.
 * ערך לא מוכר (למשל 'spear' — עיטור חנית של v19) ⇒ undefined — אינו דורס
 * את ברירת המחדל של RED (הייבוא מדלג עליו; הערך הגולמי נשמר ב-_imudRaw). */
function hdrSlotTypeMap(v) {
  const t = String(v == null ? '' : v).trim();
  switch (t) {
    case 'book_title_split_r': return 'book-name-first-half';
    case 'book_title_split_l': return 'book-name-second-half';
    case 'h2_without_siman': return 'h2';
    case 'h2': return 'h2';
    case 'h1': return 'h1';
    case 'book_title': return 'book-name';
    case 'custom': return 'custom';
    case 'none':
    case '': return 'none';
    default: return undefined;
  }
}

/** עמדות עיצוב-מפריד של המקור ⇒ סגנונות RED. */
const DIVIDER_MAP = { 'none': 'none', 'thin': 'thin', 'dashed': 'dashed', 'double': 'double', 'spear': 'thin' };

/** מיקומי מספור של המקור ⇒ RED. */
const NUMPOS_MAP = {
  // **S5.1:** ערכי האינום של RED בלבד — בעבר יוצרו 'bottom-outer'/'bottom-left'/
  // 'bottom-right'/'top-center'/'top-outer' שאינם ברישום והוגדרים בשקט לברירת
  // המחדל. 'outer' חדש: מיקום חיצוני מודע-זוגיות — כמו pos-outer של המקור
  // (typesetter.js:506 + style.css:1367-1369: odd=flex-end=שמאל, even=ימין).
  'bottom_center': 'bottom-center', 'bottom_outer': 'outer', 'bottom_left': 'outer-left', 'bottom_right': 'outer-right',
  'top_center': 'top', 'top_outer': 'top', 'in_header': 'in-header'
};

/**
 * טבלת ה-disposition. kind:
 *  - 'mapped'   → to (מפתח RED) + transform אופציונלי — ערך מוחל בייבוא
 *  - 'merged'   → מוזג למפתח אחר/כמה מפתחות — מתועד ב-reason
 *  - 'ui-state' → מצב פאנל של האפליקציה הישנה; נשמר כנתון, אין אפקט מנועתי
 *  - 'removed'  → לא ב-RED; סיבה מנומקת + מזהה מעקב (ISSUE_REGISTRY)
 */
const DISPOSITIONS = {
  // ============ טיפוגרפיה של הגוף ============
  'font-body': { kind: 'mapped', to: 'body-font', transform: resolveStack, reason: 'מחסנית CSS של המקור — נפתרת מול הקטלוג המוטמע כשהוא זמין (EXT-9: גוף המקור "\'Guttman Rashi\', \'Frank Ruhl Libre\'" ⇒ Frank Ruhl Libre המוטמע); בלי קטלוג — המשפחה הראשונה (התנהגות היסטורית). בלי זה המדידה נפלה לטבלה בעוד התצוגה בגופן אמיתי — סחף live↔ייצוא מסוג EXT-13' },
  'size-body': { kind: 'mapped', to: 'body-font-size-pt', transform: parseFloat, reason: 'pt (המקור 12; RED 14 — ההפרש מתועד כהחלטת RED)' },
  'line-height-body': { kind: 'mapped', to: 'body-line-height', transform: parseFloat },
  // **F09 (parity iteration-002):** גודל הסוגריים של המקור — הגדרת ספר אמיתית
  // (s-paren-mode='relative', s-paren='-2' ⇒ size-body−2 = 10pt בגוף 12). עד כאן
  // נפלה תחת כלל המשפחה /^s-/ (ui-state) בטענה "מומש במפתחות RED המקבילים" —
  // אך שום מיפוי לא הציב ערך, והמנוע המאוחד מדד והדפיס סוגריים בגודל הגוף
  // המלא (12pt מול 10pt במקור; נמדד: ‎−11 עמודים בספר ההשוואה). ההמרה למנגנון
  // האחיד הקיים — paren-style-scale (advanceFactor במדידה + סקאלת גודל ברינדור,
  // מקור אחד) — משחזרת את החוזה: גופן הגוף (f-paren ריק), גודל body+delta.
  's-paren': {
    kind: 'mapped', to: 'paren-style-scale',
    transform: (v, ctx) => {
      if (!ctx || ctx.parenMode !== 'relative') return undefined; // S77: מצב לא מוכר — אין דריסה
      const bodyPt = Number(ctx.bodyPt) > 0 ? Number(ctx.bodyPt) : 12;
      const delta = parseFloat(v);
      if (!Number.isFinite(delta)) return undefined;
      const scale = (bodyPt + delta) / bodyPt;
      return Math.max(0.8, Math.min(1, scale)); // טווח הרישום 0.8–1
    },
    reason: 'F09 (parity iter-002): סוגריים יחסיות במקור (‎-2pt על גוף 12 ⇒ 10pt) — מומר ל-scale של מנגנון RED האחיד (מדידה+רינדור יחד); בלי זה הסוגריים בגודל הגוף המלא'
  },
  's-paren-mode': { kind: 'ui-state', reason: 'נצרך על ידי מיפוי s-paren (relative=דלתא-pt מגוף הטקסט); נשמר כנתון' },
  'body-last-line-align': { kind: 'mapped', to: 'body-last-line-align' },

  // ============ מילה ראשונה ============
  'drop-word-mode': { kind: 'mapped', to: 'first-word-mode', transform: (v) => ({ 'window': 'drop', 'drop': 'drop', 'inline': 'inline', 'bold': 'bold', 'none': 'none' }[v] || 'drop'), reason: 'window ⇒ drop (אותו מנגנון חלון)' },
  'drop-word-count': { kind: 'mapped', to: 'first-word-length', transform: parseInt },
  'drop-word-min-lines': { kind: 'ui-state', reason: 'D-160: הסף נקבע בהכרעת משתמש (ברירת מחדל 4, בלוח: first-word-threshold-lines) — ערך המקור (2) אינו מיובא, כדי ששכבת ברירות המחדל תישאר אחת (D-131)' },
  'font-first-word': { kind: 'mapped', to: 'first-word-font', transform: firstFamily, reason: 'S4.5: מפתח חדש ב-RED (היה חסר)' },
  'size-first-word': { kind: 'mapped', to: 'first-word-size-em', transform: parseFloat, reason: 'S4.5: מפתח חדש ב-RED (היה כפול 2 מוקשה)' },

  // ============ דיבור המתחיל ============
  'auto-dh': { kind: 'mapped', to: 'dh-auto-detect', transform: (v) => v === true || v === 'true' },
  'font-dh': { kind: 'mapped', to: 'dh-font', transform: firstFamily },

  // ============ מצבי כותרות H0–H7 ============
  'mode-h0': { kind: 'mapped', to: 'heading-0-mode', transform: (v) => OPEN_MODE_MAP[v] || 'full-width' },
  'mode-h1': { kind: 'merged', to: 'heading-1-mode', transform: (v) => OPEN_MODE_MAP[v] || 'new-page', reason: 'sub_shaar ⇒ new-page + show-shaar-sub=true (השער המשנה מובנה ב-S8)' },
  'mode-h2': { kind: 'mapped', to: 'heading-2-mode', transform: (v) => OPEN_MODE_MAP[v] || 'full-width' },
  'mode-h3': { kind: 'mapped', to: 'heading-3-mode', transform: (v) => OPEN_MODE_MAP[v] || 'full-width' },
  'mode-h4': { kind: 'mapped', to: 'heading-4-mode', transform: (v) => OPEN_MODE_MAP[v] || 'regular' },
  'mode-h5': { kind: 'mapped', to: 'heading-5-mode', transform: (v) => OPEN_MODE_MAP[v] || 'regular' },
  'mode-h6': { kind: 'mapped', to: 'heading-6-mode', transform: (v) => OPEN_MODE_MAP[v] || 'regular' },
  'mode-h7': { kind: 'mapped', to: 'heading-7-mode', transform: (v) => OPEN_MODE_MAP[v] || 'side-note' },
  // **S4.20 (סגירת EXT-15/16):** שלושת המפתחות ממומשים עתה בפרופיל ה-legacy
  // (legacy-imud-flow): ‏ensureOddPageStart כללי (הליכה על הסדר הסופי לפני
  // עמוד פתיחת-מקטע מסומן שנוחת בגב) + המונה האוטומטי והאיפוס (autoSimanH2/
  // resetSimanOnH1) — היו קיימים ב-flow אך סומנו בטעות כ-removed.
  // **D-01 (H-6):** «התחלה בעמוד אי-זוגי» — מפתחות רשומים odd-start-* (עד כאן נקראו מה-raw).
  'odd-h0': { kind: 'mapped', to: 'odd-start-h0', transform: (v) => v !== false && v !== 'false', reason: 'D-01: פתיחת H0 בעמוד אי-זוגי — מפתח רשום (ensureOddPageStart של המקור)' },
  'odd-h1': { kind: 'mapped', to: 'odd-start-h1', transform: (v) => v !== false && v !== 'false', reason: 'D-01: פתיחת H1 בעמוד אי-זוגי — מפתח רשום' },
  'odd-h2': { kind: 'mapped', to: 'odd-start-h2', transform: (v) => v === true || v === 'true', reason: 'D-01: פתיחת H2 בעמוד אי-זוגי — מפתח רשום (כבוי במקור)' },
  // **D-09 (H-2):** «סימן» — מפתחות רשומים; עד כאן נקראו מ-_imudRaw בלבד.
  'h2-auto-siman': { kind: 'mapped', to: 'siman-enabled', transform: (v) => v !== false && v !== 'false', reason: 'D-09: «סימן» אוטומטי (א-ב-ג) — מפתח רשום' },
  'h2-reset-siman': { kind: 'mapped', to: 'siman-reset-on-part', transform: (v) => v !== false && v !== 'false', reason: 'D-09: איפוס מונה הסימנים בכל חלק — מפתח רשום' },
  'f-siman': { kind: 'mapped', to: 'siman-font', transform: resolveStack, reason: 'D-09: גופן נפרד ל«סימן» — מפתח רשום (מחסנית המקור נפתרת מול הספרייה)' },
  's-siman': { kind: 'mapped', to: 'siman-size-pt', transform: parseFloat, reason: 'D-09: גודל «סימן» — מפתח רשום' },
  'h2-top-distance': { kind: 'mapped', to: 'h2-top-offset', transform: pctToPx, reason: '22% מגובה תיבת התוכן (1040px ב-A4 של RED) ⇒ פיקסלים' },

  // ============ מזהי הערות (S4.5-ג — הוטמעו זה עתה) ============
  'en-line-prefix': { kind: 'mapped', to: 'en-line-prefix' },
  'fn-delim-open': { kind: 'mapped', to: 'fn-delim-open' },
  'fn-delim-close': { kind: 'mapped', to: 'fn-delim-close' },

  // ============ **S4.6 (ביקורת 3):** הגדרות עיצוב אמיתיות שסווגו בטעות כ-ui-state ============
  // לא לסווג משפחה שלמה לפי קידומת בלבד — לכל מפתח עם יעד RED קיים יש מיפוי מפורש.
  // ההגדרות האלה מגיעות עכשיו למנוע בפועל (heading-N-font/size, header-slot, שער).
  'f-h0': { kind: 'mapped', to: 'heading-0-font', transform: resolveStack, reason: 'S4.6: גופן כותרת H0 — קיים ברישום RED (heading-0-font)' },
  'f-h1': { kind: 'mapped', to: 'heading-1-font', transform: resolveStack, reason: 'S4.6: גופן H1' },
  'f-h2': { kind: 'mapped', to: 'heading-2-font', transform: resolveStack, reason: 'S4.6: גופן H2' },
  'f-h3': { kind: 'mapped', to: 'heading-3-font', transform: resolveStack, reason: 'S4.6: גופן H3' },
  'f-h4': { kind: 'mapped', to: 'heading-4-font', transform: resolveStack, reason: 'S4.6: גופן H4' },
  'f-h5': { kind: 'mapped', to: 'heading-5-font', transform: resolveStack, reason: 'S4.6: גופן H5' },
  'f-h6': { kind: 'mapped', to: 'heading-6-font', transform: resolveStack, reason: 'S4.6: גופן H6' },
  'f-h7': { kind: 'mapped', to: 'heading-7-font', transform: resolveStack, reason: 'S4.6: גופן H7' },
  's-h0': { kind: 'mapped', to: 'heading-0-size-pt', transform: parseFloat, reason: 'S4.6: גודל H0 (26 ⇒ 26pt; חריגת טווח מדווחת במיזוג ולא מושמטת)' },
  's-h1': { kind: 'mapped', to: 'heading-1-size-pt', transform: parseFloat, reason: 'S4.6: גודל H1 (50 במקור — נשמר נאמן למקור; חריגת טווח מדווחת)' },
  's-h2': { kind: 'mapped', to: 'heading-2-size-pt', transform: parseFloat, reason: 'S4.6: גודל H2' },
  's-h3': { kind: 'mapped', to: 'heading-3-size-pt', transform: parseFloat, reason: 'S4.6: גודל H3' },
  's-h4': { kind: 'mapped', to: 'heading-4-size-pt', transform: parseFloat, reason: 'S4.6: גודל H4' },
  's-h5': { kind: 'mapped', to: 'heading-5-size-pt', transform: parseFloat, reason: 'S4.6: גודל H5' },
  's-h6': { kind: 'mapped', to: 'heading-6-size-pt', transform: parseFloat, reason: 'S4.6: גודל H6' },
  's-h7': { kind: 'mapped', to: 'heading-7-size-pt', transform: parseFloat, reason: 'S4.6: גודל H7 (6 במקור; חריגת טווח מדווחת)' },
  'f-note-body': { kind: 'mapped', to: 'f-note-body-font', transform: (v, ctx) => {
    // **S74 (בעיה 5 — בקשת משתמש 12.11):** ברירת המחדל של המקור בהגדרות
    // ('Frank Ruhl Libre') לא חוברה לרינדור בפועל בגרסה הישנה — גוף ההערה
    // רונדר ב-Assistant ExtraLight (נמדד בייחוס עמ' 31/37: כל שורות גוף
    // ההערה Assistant-ExtraLight 8.5pt; הסמן בלבד FRL 8pt). הרינדור הוא
    // המפרט: ערך ברירת המחדל מתורגם לגופן הרינדור האמיתי; ערך שהמשתמש
    // בחר במפורש (כל ערך אחר) נשמר כמו שהוא דרך resolveStack.
    return /Frank Ruhl Libre/i.test(String(v || '')) ? 'אסיסטנט קל מאוד' : resolveStack(v, ctx);
  }, reason: 'S74: גוף ההערה — ברירת המחדל = הרינדור בפועל של המקור (Assistant ExtraLight, נמדד בייחוס)' },
  'f-hdr-r': { kind: 'mapped', to: ['header-recto-right-font'], transform: resolveStack, reason: 'S4.6: גופן סלוט ימין בכותרת עליונה (recto)' },
  'f-hdr-c': { kind: 'mapped', to: ['header-recto-center-font'], transform: resolveStack, reason: 'S4.6: גופן סלוט מרכז (recto)' },
  'f-hdr-l': { kind: 'mapped', to: ['header-recto-left-font'], transform: resolveStack, reason: 'S4.6: גופן סלוט שמאל (recto)' },
  's-hdr-r': { kind: 'mapped', to: ['header-recto-right-size-pt'], transform: parseFloat, reason: 'S4.6: גודל סלוט ימין (recto)' },
  's-hdr-c': { kind: 'mapped', to: ['header-recto-center-size-pt'], transform: parseFloat, reason: 'S4.6: גודל סלוט מרכז (recto)' },
  's-hdr-l': { kind: 'mapped', to: ['header-recto-left-size-pt'], transform: parseFloat, reason: 'S4.6: גודל סלוט שמאל (recto)' },
  'f-hdr-verso-r': { kind: 'mapped', to: ['header-verso-right-font'], transform: resolveStack, reason: 'S4.6: גופן סלוט ימין (verso)' },
  'f-hdr-verso-c': { kind: 'mapped', to: ['header-verso-center-font'], transform: resolveStack, reason: 'S4.6: גופן סלוט מרכז (verso)' },
  'f-hdr-verso-l': { kind: 'mapped', to: ['header-verso-left-font'], transform: resolveStack, reason: 'S4.6: גופן סלוט שמאל (verso)' },
  's-hdr-verso-r': { kind: 'mapped', to: ['header-verso-right-size-pt'], transform: parseFloat, reason: 'S4.6: גודל סלוט ימין (verso)' },
  's-hdr-verso-c': { kind: 'mapped', to: ['header-verso-center-size-pt'], transform: parseFloat, reason: 'S4.6: גודל סלוט מרכז (verso)' },
  's-hdr-verso-l': { kind: 'mapped', to: ['header-verso-left-size-pt'], transform: parseFloat, reason: 'S4.6: גודל סלוט שמאל (verso)' },
  // **S77 (בקשה 3 — חיבור הגדרות הכותרת העליונה לנתיב המורשת):** סוגי הסלוטים
  // של המקור (hdr-{r,c,l,verso-*}-type) ממופים למקורות header-{side}-{pos}-source.
  // book_title_split_r/l = החצאים הקבועים (לפי מילים, ללא תלות בצד — ההחלפה
  // היא hdr-alternating נפרד) ⇒ ההתנהגות המכוילת של המנוע המורשת משוחזרת
  // במדויק דרך ההגדרות החיות. ערך לא מוכר (למשל 'spear' של v19 — עיטור) אינו
  // דורס את ברירת המחדל של RED (transform מחזיר undefined ⇒ דילוג).
  'hdr-r-type': { kind: 'mapped', to: ['header-recto-right-source'], transform: hdrSlotTypeMap, reason: 'S77: סוג סלוט ימין (recto) ⇒ מקור חי בנתיב המורשת' },
  'hdr-l-type': { kind: 'mapped', to: ['header-recto-left-source'], transform: hdrSlotTypeMap, reason: 'S77: סוג סלוט שמאל (recto) ⇒ מקור חי בנתיב המורשת' },
  'hdr-c-type': { kind: 'mapped', to: ['header-recto-center-source'], transform: hdrSlotTypeMap, reason: 'S77: סוג סלוט מרכז (recto) ⇒ מקור חי בנתיב המורשת' },
  'hdr-verso-r-type': { kind: 'mapped', to: ['header-verso-right-source'], transform: hdrSlotTypeMap, reason: 'S77: סוג סלוט ימין (verso) ⇒ מקור חי בנתיב המורשת' },
  'hdr-verso-l-type': { kind: 'mapped', to: ['header-verso-left-source'], transform: hdrSlotTypeMap, reason: 'S77: סוג סלוט שמאל (verso) ⇒ מקור חי בנתיב המורשת' },
  // hdr-verso-c-type אינו ממופה בכוונה: הייחוס המכויל מציג את הפרק (h2) במרכז
  // גם בעמודי verso (הערך 'h1' בקובץ המקור אינו משתקף בפלט המכויל); שליטה
  // חיה דרך header-verso-center-source (ברירת המחדל שלו h2).
  'hdr-r-custom': { kind: 'mapped', to: ['header-recto-right-custom-text'], reason: 'S77: טקסט מותאם סלוט ימין (recto)' },
  'hdr-c-custom': { kind: 'mapped', to: ['header-recto-center-custom-text'], reason: 'S77: טקסט מותאם סלוט מרכז (recto)' },
  'hdr-l-custom': { kind: 'mapped', to: ['header-recto-left-custom-text'], reason: 'S77: טקסט מותאם סלוט שמאל (recto)' },
  'hdr-verso-r-custom': { kind: 'mapped', to: ['header-verso-right-custom-text'], reason: 'S77: טקסט מותאם סלוט ימין (verso)' },
  'hdr-verso-c-custom': { kind: 'mapped', to: ['header-verso-center-custom-text'], reason: 'S77: טקסט מותאם סלוט מרכז (verso)' },
  'hdr-verso-l-custom': { kind: 'mapped', to: ['header-verso-left-custom-text'], reason: 'S77: טקסט מותאם סלוט שמאל (verso)' },
  'inp-book-title': { kind: 'mapped', to: 'imud-book-title', reason: 'S4.6: כותרת הספר — נצרכת בשער הראשי (dom-renderer)' },
  'inp-book-subtitle': { kind: 'mapped', to: 'imud-book-subtitle', reason: 'S4.6: כותרת־משנה — נצרכת בשער הראשי' },
  // **03.11(ד) — דיווח משתמש 3 / בקשת על מה-01.11: "הטמע את כל ברירות המחדל
  // של הפרויקט המקורי".** מתגי השערים ונתוני הספר נפלו ל-ui-state לפי כלל
  // הקידומת הגס (^(show|inp)-) והושמטו מהמנוע — לכן "אין עמודי שער" גם אחרי
  // ייבוא ברירות המחדל. עתה מיפוי מפורש למפתחות RED האמיתיים.
  'show-main-shaar': { kind: 'mapped', to: 'shaar-main-enabled', transform: (v) => v !== false && v !== 'false', reason: '03.11(ד): מתג שער ראשי — ברירת המחדל במקור true (השער חלק ממבנה הספר, לא אופציה)' },
  'show-sub-shaar': { kind: 'mapped', to: 'shaar-sub-enabled', transform: (v) => v !== false && v !== 'false', reason: '03.11(ד): מתג שער־משנה — ברירת מחדל true כמקור' },
  'show-back-shaar': { kind: 'mapped', to: 'shaar-back-enabled', transform: (v) => v !== false && v !== 'false', reason: '03.11(ד): מתג שער אחורי — ברירת מחדל true כמקור' },
  // **D-03 (Q-N9/D-124ד):** מתג עורך תיבות השער של המקור — ממופה לרישום כמו שאר
  // מתגי השער; ברירת המחדל ברישום זהה למקור (true) ⇒ שני הנתיבים זהים.
  'enable-shaar-box-editor': { kind: 'mapped', to: 'enable-shaar-box-editor', transform: (v) => v !== false && v !== 'false', reason: 'D-03: עורך תיבות השער (ממשק בלבד) — ברירת מחדל true כמקור' },
  // **D-13 (G-4/R-33):** רקעי המקור לפי תפקיד — ממופים למפתחות page-bg-*. ברירות המחדל
  // ברישום זהות למקור (none/#f4f1e8/15/'') ⇒ שני הנתיבים זהים; מפתח מדויק גובר על
  // כלל המשפחה /^(cbg|data-cbg)-/ (ui-state). תפקידי תוכן-העניינים אינם במקור.
  'cbg-regular-mode': { kind: 'mapped', to: 'page-bg-regular-mode', reason: 'D-13: רקע regular — מצב (מקור: none)' },
  'cbg-regular-color': { kind: 'mapped', to: 'page-bg-regular-color', reason: 'D-13: רקע regular — צבע' },
  'data-cbg-regular-img': { kind: 'mapped', to: 'page-bg-regular-image', reason: 'D-13: רקע regular — נכס' },
  'cbg-regular-opacity': { kind: 'mapped', to: 'page-bg-regular-opacity', transform: Number, reason: 'D-13: רקע regular — אטימות %' },
  'cbg-h0Open-mode': { kind: 'mapped', to: 'page-bg-h0-open-mode', reason: 'D-13: רקע h0-open — מצב (מקור: none)' },
  'cbg-h0Open-color': { kind: 'mapped', to: 'page-bg-h0-open-color', reason: 'D-13: רקע h0-open — צבע' },
  'data-cbg-h0Open-img': { kind: 'mapped', to: 'page-bg-h0-open-image', reason: 'D-13: רקע h0-open — נכס' },
  'cbg-h0Open-opacity': { kind: 'mapped', to: 'page-bg-h0-open-opacity', transform: Number, reason: 'D-13: רקע h0-open — אטימות %' },
  'cbg-h2Open-mode': { kind: 'mapped', to: 'page-bg-h2-open-mode', reason: 'D-13: רקע h2-open — מצב (מקור: none)' },
  'cbg-h2Open-color': { kind: 'mapped', to: 'page-bg-h2-open-color', reason: 'D-13: רקע h2-open — צבע' },
  'data-cbg-h2Open-img': { kind: 'mapped', to: 'page-bg-h2-open-image', reason: 'D-13: רקע h2-open — נכס' },
  'cbg-h2Open-opacity': { kind: 'mapped', to: 'page-bg-h2-open-opacity', transform: Number, reason: 'D-13: רקע h2-open — אטימות %' },
  'f-sh-title': { kind: 'mapped', to: 'shaar-title-font', transform: resolveStack, reason: '03.11(ד): גופן כותרת השער (מקור: Lia Sgula → Bellefair המוטמע)' },
  's-sh-title': { kind: 'mapped', to: 'shaar-title-size-pt', transform: parseFloat, reason: '03.11(ד): גודל כותרת השער (מקור: 46)' },
  'f-sh-sub': { kind: 'mapped', to: 'shaar-subtitle-font', transform: resolveStack, reason: '03.11(ד): גופן כותרת־משנה בשער (מקור: Livorna → David Libre)' },
  's-sh-sub': { kind: 'mapped', to: 'shaar-subtitle-size-pt', transform: parseFloat, reason: '03.11(ד): גודל כותרת־משנה (מקור: 21)' },
  'f-sh-desc': { kind: 'mapped', to: 'shaar-desc-font', transform: resolveStack, reason: '03.11(ד): גופן התיאור (מקור: Livorna → Frank Ruhl Libre)' },
  's-sh-desc': { kind: 'mapped', to: 'shaar-desc-size-pt', transform: parseFloat, reason: '03.11(ד): גודל התיאור (מקור: 12)' },
  'f-sh-sec': { kind: 'mapped', to: 'shaar-sections-font', transform: resolveStack, reason: '03.11(ד): גופן פרטי המהדורא (מקור: David Libre)' },
  's-sh-sec': { kind: 'mapped', to: 'shaar-sections-size-pt', transform: parseFloat, reason: '03.11(ד): גודל פרטי המהדורא (מקור: 11.5)' },
  'f-sh-author': { kind: 'mapped', to: 'shaar-author-font', transform: resolveStack, reason: '03.11(ד): גופן שם המחבר (מקור: David Libre)' },
  's-sh-author': { kind: 'mapped', to: 'shaar-author-size-pt', transform: parseFloat, reason: '03.11(ד): גודל שם המחבר (מקור: 15)' },
  'f-sh-year': { kind: 'mapped', to: 'shaar-year-font', transform: resolveStack, reason: '03.11(ד): גופן השנה/בס״ד (מקור: David Libre)' },
  's-sh-year': { kind: 'mapped', to: 'shaar-year-size-pt', transform: parseFloat, reason: '03.11(ד): גודל השנה (מקור: 12)' },
  'inp-book-desc': { kind: 'mapped', to: 'imud-book-desc', reason: '03.11(ד): תיאור הספר בשער (מקור: inp-book-desc ← «נושא מפורט»)' },
  'inp-book-sections': { kind: 'mapped', to: 'imud-book-sections', reason: '03.11(ד): פרטי מהדורא בשער (מקור: inp-book-sections ← «פרטי מהדורא»)' },
  'inp-book-author': { kind: 'mapped', to: 'imud-book-author', reason: '03.11(ד): שם המחבר בשערים (מקור: inp-book-author ← «שם המחבר»)' },
  'inp-book-year': { kind: 'mapped', to: 'imud-book-year', reason: '03.11(ד): מקום ושנה בשערים (מקור: inp-book-year ← «מקום ושנת הוצאה»)' },
  'inp-back-shaar-text': { kind: 'mapped', to: 'shaar-back-text', reason: '03.11(ד): טקסט השער האחורי (שמירת זכויות)' },

  // ============ הערות שוליים ============
  // **S5.2 (S2):** מפתח RED-מקורי שנכנס בטעות לנכס ברירות-המחדל המוטמע
  // (הנכס = v21 + שתי דריסות D-91 מתועדות + מפתח זה) — רישום disposition
  // מפורש במקום 'unmapped' בייבוא החי.
  'fn-bar-max-height-px': { kind: 'removed', reason: 'מפתח RED-מקורי (תקרת מרזב ההערות) — נקרא מהמרשם עצמו; אינו מפתח מקור', issue: 'S5.2-S2' },
  'fn-columns': { kind: 'mapped', to: 'footnote-columns', transform: parseInt },
  'fn-layout-mode': { kind: 'mapped', to: 'fn-layout-mode' },
  // **S5.2 (S2):** transform חסר — 'siman' של המקור נחת כערך לא-חוקי בצד
  // RED (הenum: continuous/page/section/part) והפאנל הציג ערך שבור.
  'fn-reset-mode': { kind: 'mapped', to: 'footnote-reset-policy', transform: (v) => ({ 'siman': 'section', 'chapter': 'section', 'page': 'page', 'continuous': 'continuous', 'part': 'part' }[v] || 'page') },
  'fn-title-text': { kind: 'mapped', to: 'endnote-title-text' },
  'note-numbering-style': { kind: 'mapped', to: 'footnote-marker-style', transform: (v) => ({ 'gematria': 'hebrew', 'hebrew': 'hebrew', 'decimal': 'decimal', 'asterisk': 'asterisk', 'parenthesis': 'parenthesis' }[v] || 'hebrew') },
  // **S5.2 (S2):** note-marker-type ('super') אינו סגנון סמן — הוא העלאת
  // בסיס (עניין רינדור). בעבר מופה merged ל-footnote-marker-style בלי
  // transform והערך הגולמי 'super' דרס את הסגנון החוקי (ערך מחוץ ל-enum;
  // ניצל רק בזכות ה-default-branch של markerFor). כעת ui-state — נשמר
  // להצגה, לא מזהם את ה-enum.
  'note-marker-type': { kind: 'ui-state', reason: 'סוג הסמן (super) — עניין העלאת-בסיס ברינדור, לא סגנון מספור; הסגנון מגיע מ-note-numbering-style' },
  // **D-02 (N-6):** גודל הסמן בגוף — מפתח רשום. גודל הסמן ברשימה נשאר נתון: האתר מציג
  // אותו בגודל גוף ההערה (ברירת המחדל 0 = כמו גוף ההערה, C-09/D-131 — ערכי האתר גוברים).
  'note-marker-size': { kind: 'mapped', to: 'footnote-marker-body-size-pt', transform: parseFloat, reason: 'D-02: גודל מילת-הסמן בגוף (ברירת מחדל 8) — מפתח רשום' },
  'note-listing-num-size': { kind: 'ui-state', reason: 'D-02: גודל הסמן ברשימת ההערות — במקור 8; באתר (ברירת המחדל) כמו גוף ההערה. הבחירה בלוח: footnote-marker-list-size-pt' },
  'note-num-separator': { kind: 'ui-state', reason: 'המפריד אחרי מספר ההערה (ברירת מחדל .) — מיושם ב-markerWord — S4.20/EXT-17; Iteration-003: נצרך גם ב-markerFor(hebrew) של המאוחד' },
  // **Iteration-003 (legacy parity — נמדד בייחוס):** המנוע הישן אינו מצייר חוט
  // מפריד מעל מרזב ההערות (עמודי ההערות ב-PDF הייחוס נפתחים ישירות בסמן,
  // ללא כל קו/כוכב). ערך המקור נשמר ב-_imudRaw; הייבוא מכבה את הציור.
  'note-rule-style': { kind: 'mapped', to: 'footnote-separator-rule', transform: () => 'none', reason: 'Iteration-003: הייחוס ללא חוט מפריד — הערך הגולמי נשמר ב-_imudRaw בלבד' },
  'note-header-orn-r': { kind: 'removed', reason: 'עיטור בצד ימין של כותרת עמודי-ההערות — טרם ממומש ב-RED', issue: 'EXT-4' },
  'note-header-orn-l': { kind: 'removed', reason: 'עיטור בצד שמאל של כותרת עמודי-ההערות — טרם ממומש ב-RED', issue: 'EXT-4' },

  // ============ הגנות שורות ============
  'avoid-orphans': { kind: 'merged', to: 'prevent-orphans-top', transform: (v) => v !== false, reason: 'RED מפריד יתומים עליונים/תחתונים בנפרד' },
  'avoid-widows': { kind: 'merged', to: 'prevent-widows-top', transform: (v) => v !== false, reason: 'כנ"ל' },
  'avoid-runt-word': { kind: 'mapped', to: 'runt-min-width-pct', transform: (v) => (v === false || v === 'false') ? 0 : 20, reason: 'בוליאני המקור ⇒ סף אחוז ב-RED (כבוי=0; דלוק=20%)' },

  // ============ עיטורים ============
  'h2-ornament-set': { kind: 'merged', to: 'h2-orn-top', transform: (v) => v !== 'none' ? v : 'none', reason: 'ערכת עיטורים כללית ⇒ העיטור העליון; ערכות IMUD דרך imud-orn-*' },
  'h2-ornament-top-style': { kind: 'mapped', to: 'h2-orn-top' },
  'h2-ornament-bottom-style': { kind: 'mapped', to: 'h2-orn-bottom' },
  'h2-title-orn-mode': { kind: 'mapped', to: 'h2-orn-scope', onlyIfAbsent: true, transform: (v) => ({ 'sign': 'sign', 'title': 'title', 'both': 'both', 'none': 'none' }[v] || 'both'), reason: 'S4.6 (ביקורת 3): none נשמר כ-none — בעבר הומר ל-both (היפוך הגדרת המקור); enum RED כעת כולל none. onlyIfAbsent: כשהקובץ מכיל גם את המפתח הישיר h2-orn-scope — הישיר גובר (קדימות מפורשת, לא סדר איטרציה)' },
  'h2-title-ornament-top-style': { kind: 'merged', to: 'h2-orn-top', reason: 'עיטור כותרת-הסימן — מוזג לעיטור הסימן (RED מאחד)' },
  'h2-title-ornament-bottom-style': { kind: 'merged', to: 'h2-orn-bottom', reason: 'עיטור כותרת-הסימן התחתון — מוזג לעיטור הסימן ב-RED' },
  'h2-title-ornament-r': { kind: 'mapped', to: 'h2-orn-side' },
  'h2-title-ornament-l': { kind: 'merged', to: 'h2-orn-side', reason: 'RED מציב עיטור צד אחד לשני הצדדים' },
  'h2-orn-fit-text': { kind: 'mapped', to: 'h2-orn-fit-to-text' },
  'h3-ornament-set': { kind: 'merged', to: 'h3-side-orn', reason: 'ערכת H3 ⇒ עיטור הצד של H3' },
  'h3-ornament-r': { kind: 'mapped', to: 'h3-side-orn' },
  'h3-ornament-l': { kind: 'merged', to: 'h3-side-orn', reason: 'עיטור צד שמאל של H3 — RED מאחד לעיטור צד יחיד' },
  'section-divider-style': { kind: 'merged', to: 'imud-divider', reason: 'מפרידי סעיפים מעוצבים — דרך ספריית IMUD (image) או heading-dividers-h3-h6; spear ⇒ עיצוב ספרייה' },
  'heading-divider-h3': { kind: 'mapped', to: 'heading-dividers-h3-h6', transform: (v) => v !== 'none' },
  'h2-orn-scope': { kind: 'mapped', to: 'h2-orn-scope' },
  'col-divider-style': { kind: 'mapped', to: 'column-divider-style', transform: (v) => DIVIDER_MAP[v] || 'none' },

  // ============ מספור ============
  'page-num-position': { kind: 'mapped', to: 'page-num-position', transform: (v) => NUMPOS_MAP[v] || 'bottom-center' },
  // **F-J2 (W-5, 27.11):** 'gematria' של המקור = העברית-החשופה של RED (D-108) —
  // תרגום בשער הייבוא במקום ענף default נסתר ב-folio.js; הערך הבלתי-חוקי
  // כבר אינו מגיע למנוע (נבדק גם ב-sanitize של הייבוא).
  'page-num-format': { kind: 'mapped', to: 'page-num-format', transform: (v) => (v === 'gematria' ? 'hebrew' : v), reason: 'F-J2: gematria (ערכת המקור) ⇒ hebrew של RED — אותה גימטריה חשופה (D-108)' },
  'page-num-frame': { kind: 'mapped', to: 'page-num-frame' },
  'page-num-start-idx': { kind: 'mapped', to: 'page-num-start-idx', transform: parseInt },
  'page-num-initial-value': { kind: 'mapped', to: 'page-num-initial-value', transform: parseInt },
  'main-shaar-count-numbering': { kind: 'merged', to: 'count-shaar-pages', reason: 'RED מונה עמודי שער גלובלית (count-shaar-pages); בקרה פר-סוג טרם נפרדה', issue: 'EXT-18' },
  // **Iteration-003 (legacy parity — מניית הפוליו):** המקור מונה שערי-משנה
  // (sub=true) אך לא את הראשי/אחורי (main/back=false) — המורשת מונה את
  // השער-משנה בלבד. עד כאן המיפוי המאוחד לא מיפה כלום ⇒ הפוליו נדחק.
  // **תיקון המשך (כפילות מפתח):** עד כאן הופיעו כאן גם הערכים הישנים
  // (merged→count-shaar-pages ל-sub-count, identity ל-toc-count) בשנית —
  // במפת עצם JS האחרון מנצח, והם דרסו את המיפויים החדשים (בדוק: ייבוא
  // הניח count-toc-pages=false מול raw=true). הוסרו — מקור אחד לכל מפתח.
  'sub-shaar-count-numbering': { kind: 'mapped', to: 'count-shaar-sub-pages', transform: (v) => v !== false && v !== 'false', reason: 'מניית שער-משנה בפוליו — כמו המקור' },
  // **D-125 (Q-11, הכרעת משתמש 01.12 — בחירה (1) בלוח):** ברירת המחדל הקנונית
  // השתנתה בהכרעה מפורשת — תוכן-עניינים **אינו נספר** במספור (עד כאן יובא
  // raw=true ונספר). ייבוא הדגל הופסק; הערך הגולמי נשמר בפרופיל (D-112 —
  // נאמנות פרופיל) ובקרת המנייה בלוח ההגדרות (count-toc-pages) קובעת.
  'general-toc-count-numbering': { kind: 'ui-state', reason: 'D-125: ברירת המחדל הקנונית — תוכ״ע לא נספר; הבקרה בלוח (count-toc-pages). הערך הגולמי נשמר לתיעוד הפרופיל' },
  'detailed-toc-count-numbering': { kind: 'ui-state', reason: 'D-125: כנ"ל general-toc-count-numbering' },
  // **Iteration-003 (הפרדת סמנטיקה):** מפתחות ה-show כותבים עד כאן אל
  // count-shaar-pages (דגל מנייה!) — הצגה ומנייה הן שתי סמנטיקות שונות;
  // במנוע המאוחד השערים אינם מציגים גיליון ממילא (chapterOpening ⇒ דיכוי
  // תצוגה). הערכים נשמרים כ-ui-state (EXT-18) ואינם משחיתים את דגל המנייה.
  'main-shaar-show-number': { kind: 'ui-state', reason: 'הצגת מספר בשער ראשי — השערים אינם מציגים גיליון במנוע המאוחד (chapterOpening); Iteration-003: הוסר הכתיב אל count-shaar-pages (הפרדת show מ-count)', issue: 'EXT-18' },
  // **D-125 (הרחבה לשער אחורי):** בקרת מנייה נפרדת (עד כאן מוזגה עם
  // count-shaar-pages). ערך המקור (False) זהה לברירת המחדל החדשה — אין שינוי
  // אפקטיבי בפרופיל; ההפרדה מאפשרת בקרה עצמאית בלוח.
  'back-shaar-count-numbering': { kind: 'mapped', to: 'count-shaar-back-pages', transform: (v) => v !== false && v !== 'false', reason: 'D-125: מניית שער אחורי — בקרה נפרדת מהשער הראשי (EXT-18 נסגר)' },
  'back-shaar-show-number': { kind: 'ui-state', reason: 'הצגת מספר בשער אחורי — כנ"ל main-shaar-show-number; Iteration-003: הוסר הכתיב אל count-shaar-pages', issue: 'EXT-18' },
  'sub-shaar-show-number': { kind: 'ui-state', reason: 'הצגת מספר בשער-משנה — השער נספר (count-shaar-sub-pages) אך אינו מציג (chapterOpening); Iteration-003: הוסר הכתיב אל count-shaar-pages', issue: 'EXT-18' },
  'general-toc-show-numbering': { kind: 'mapped', to: 'general-toc-show-numbering' },
  'detailed-toc-show-numbering': { kind: 'mapped', to: 'detailed-toc-show-numbering' },
  // **S77 (בקשה 3 — הגשר החי):** מתגי הפעלת התכנים — עד כאן ui-state (לא
  // הגיעו למנוע); כעת ממופים למפתחות הרישום שהגשר קורא (ברירת המחדל
  // של המקור — שניהם true — משומרת; קובץ מקור עם כיבוי יכובד).
  'enable-general-toc': { kind: 'mapped', to: 'toc-general-enabled', transform: (v) => v !== false && v !== 'false', reason: 'S77: מתג תוכן-עניינים כללי — חי בנתיב המורשת' },
  'enable-detailed-toc': { kind: 'mapped', to: 'toc-detail-enabled', transform: (v) => v !== false && v !== 'false', reason: 'S77: מתג תוכן-עניינים מפורט — חי בנתיב המורשת' },

  // ============ שערים/ערכות נושא (בוררי האפליקציה הישנה) ============
  'style-set-select': { kind: 'ui-state', reason: 'בורר סגנון כללי בפאנל הישן; ב-RED: תבניות/ערכות נושא' },
  'active-theme-select': { kind: 'mapped', to: 'imud-theme-set', transform: (v) => { const m = String(v || '').match(/json_theme_(\d+)/); return m ? Number(m[1]) : 0; }, reason: 'C-09/D-131: ערכת השערים בעלייה — מספר הערכה (json_theme_40 ⇒ 40); ב-RED גם theme-set-id / imud-shaar-*' },

  // ============ **S6.3 (חיבור הגדרות — "וכמויות של הגדרות שלא מחוברות")** ============
  // מפתחות שהיו נופלים לכללי המשפחה (^aq-, ^inp-…) ואינם ממופים למפתח
  // רישום — עתה ממופים במפורש (aq-*) או מתועדים כנצרכים דרך ה-raw.
  'aq-enabled': { kind: 'mapped', to: 'aq-enabled', transform: (v) => v === true || v === 'true', reason: 'S6.3: מתג AutoQuality של המקור ⇒ מפתח הרישום (ברירת מחדל במקור true)' },
  'aq-word-spacing': { kind: 'mapped', to: 'aq-enabled', transform: (v) => v !== false && v !== 'false', reason: 'S6.3: שכבת מרווחי-מילים (דלוקה במקור) — משורטטת למתג הכולל של ה-AQ' },
  'aq-word-spacing-min': { kind: 'mapped', to: 'aq-word-spacing-min', transform: parseFloat, reason: 'S6.3: גבול תחתון (0.95 במקור וברישום כאחד)' },
  'aq-word-spacing-max': { kind: 'mapped', to: 'aq-word-spacing-max', transform: parseFloat, reason: 'S6.3: גבול עליון (1.05)' },
  'aq-word-spacing-threshold': { kind: 'ui-state', reason: 'S6.3: סף הפעלת מרווחי-מילים במקור — מנגנון ה-AQ של RED מופעל מתמטית (מדידת הפרש); נשמר כנתון', issue: 'S6.3-AQ' },
  'aq-word-spacing-max-diff': { kind: 'ui-state', reason: 'S6.3: הפרש מקסימלי בין שורות במקור — ב-RED ה-clamp המרכזי aq-overshoot-clamp-px; נשמר כנתון', issue: 'S6.3-AQ' },
  'aq-para-spacing': { kind: 'ui-state', reason: 'S6.3: מתיחת מרווחי-פסקה במקור — נצרכת דרך ה-raw בפרופיל המורשת כשתמומש; נשמרת כנתון', issue: 'S6.3-AQ' },
  'aq-para-spacing-max': { kind: 'ui-state', reason: 'S6.3: תקרת מרווחי-פסקה — כנ"ל', issue: 'S6.3-AQ' },
  'aq-line-height': { kind: 'ui-state', reason: 'S6.3: מתיחת גובה-שורה במקור — מנגנון EXT-20 של RED (aqStretch) פועל מההפרש הנמדד; נשמר כנתון', issue: 'S6.3-AQ' },
  'aq-line-height-max': { kind: 'ui-state', reason: 'S6.3: תקרת מתיחת שורה (3% במקור) — ב-RED נקלטת דרך aq-letter-spacing-max המרכזי; נשמר כנתון', issue: 'S6.3-AQ' },
  'aq-shared-load': { kind: 'mapped', to: 'aq-shared-load', transform: (v) => v !== false && v !== 'false', reason: 'S6.3: עומס משותף בין השכבות (true במקור וברישום)' },
  // **9b.5 (D-107 + F-9a-8):** ארבעת מקטעי השער האחורי — חיבור לנתיב המאוחד
  // (עד כאן סווגו ui-state ולא מופו; buildShaarBlocks לא ראה אותם כלל).
  // המקור גובר על המטא של המסמך (כמו inp-book-title בשער הראשי).
  'inp-book-back-copyright': { kind: 'mapped', to: 'imud-book-back-copyright', reason: '9b.5: זכויות יוצרים בשער האחורי — נצרכת ב-buildShaarBlocks (D-107: ארבעת המקטעים)' },
  'inp-book-back-publishing': { kind: 'mapped', to: 'imud-book-back-publishing', reason: '9b.5: פרטי הוצאה לאור בשער האחורי (D-107)' },
  'inp-book-back-contact': { kind: 'mapped', to: 'imud-book-back-contact', reason: '9b.5: פרטי קשר בשער האחורי (D-107)' },
  'inp-book-back-extra': { kind: 'mapped', to: 'imud-book-back-extra', reason: '9b.5: פרטים נוספים בשער האחורי (D-107)' },
  's-note-body': { kind: 'mapped', to: 'footnote-body-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל גוף ההערה (ברירת המחדל של המקור 9) — מפתח רשום; עד כאן נקרא מה-raw' },
  's-gtoc-1': { kind: 'mapped', to: 'toc-general-level-1-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן כללי רמה 1' },
  's-dtoc-1': { kind: 'mapped', to: 'toc-detail-level-1-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן מפורט רמה 1' },
  's-gtoc-2': { kind: 'mapped', to: 'toc-general-level-2-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן כללי רמה 2' },
  's-dtoc-2': { kind: 'mapped', to: 'toc-detail-level-2-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן מפורט רמה 2' },
  's-gtoc-3': { kind: 'mapped', to: 'toc-general-level-3-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן כללי רמה 3' },
  's-dtoc-3': { kind: 'mapped', to: 'toc-detail-level-3-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן מפורט רמה 3' },
  's-gtoc-4': { kind: 'mapped', to: 'toc-general-level-4-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן כללי רמה 4' },
  's-dtoc-4': { kind: 'mapped', to: 'toc-detail-level-4-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן מפורט רמה 4' },
  's-gtoc-5': { kind: 'mapped', to: 'toc-general-level-5-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן כללי רמה 5' },
  's-dtoc-5': { kind: 'mapped', to: 'toc-detail-level-5-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן מפורט רמה 5' },
  's-gtoc-6': { kind: 'mapped', to: 'toc-general-level-6-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן כללי רמה 6' },
  's-dtoc-6': { kind: 'mapped', to: 'toc-detail-level-6-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן מפורט רמה 6' },
  's-gtoc-7': { kind: 'mapped', to: 'toc-general-level-7-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן כללי רמה 7' },
  's-dtoc-7': { kind: 'mapped', to: 'toc-detail-level-7-size-pt', transform: parseFloat, reason: 'C-09/D-131: גודל שורת תוכן מפורט רמה 7' },
  // **F-J3 (W-5, 27.11):** ערכים כפולים הוסרו — הגדרה יחידה סמכותית לכל מפתח (s-h0/s-h1/s-sh-*; העתקות S6.3 היו זהות מילולית במיפוי — דריסה שקטה של אותה רשומה).
  'f-note-title': { kind: 'mapped', to: 'endnote-title-font', transform: resolveStack, reason: 'S6.3: גופן כותרת ההערות' },
  'f-h0-body': { kind: 'mapped', to: 'heading-0-body-font', transform: resolveStack, reason: 'S6.3: גופן גוף ההקדמה (Frank Ruhl Libre במקור)' },
  's-h0-body': { kind: 'mapped', to: 'heading-0-body-size-pt', transform: parseFloat, reason: 'RC-2a (i004): גודל גוף ההקדמה (s-h0-body=11.5 במקור) — עד כאן לא מופה ייבוא ⇒ ההקדמה זרמה ב-12pt במקום 11.5 (הוכח מה-PDF הישן: p43 כולו 11.5pt בפיץ׳ 15.5 בקירוב)' },

  // ============ כותרות עליונות (25 מפתחות hdr-*) ============
  'hdr-title-split': { kind: 'ui-state', reason: 'פיצול שם הספר לחצאים בכותרת העליונה — מיושם תמידית ב-legacy (hdrR/hdrL) כמו בייחוס — S4.20/EXT-19' },
  'hdr-alternating': { kind: 'ui-state', reason: 'החלפת החצאים בעמודים זוגיים-פיזיים — מיושם בהרכבת ה-legacy (S4.20/EXT-19)', issue: 'EXT-19' },
};

/** כללי משפחה — מצבי UI של האפליקציה הישנה (נשמרים כנתונים, אין אפקט מנועתי). */
const FAMILY_RULES = [
  { re: /^f-/, kind: 'ui-state', reason: 'גודל/גופן רכיב בפאנל הישן — חלק מפונקציונליות שמומשה במפתחות RED המקבילים; השאר במעקב EXT-17' },
  { re: /^s-/, kind: 'ui-state', reason: 'גודל/סגנון רכיב בפאנל הישן — מומש במפתחות RED המקבילים; השאר במעקב EXT-17' },
  { re: /^data-/, kind: 'ui-state', reason: 'נתוני בורר עיצובים/תמונות באפליקציה הישנה — ב-RED: הפניות imud: בספריית הנכסים' },
  { re: /^hdr-/, kind: 'ui-state', reason: 'קונפיגורציית כותרות עליונות בפאנל הישן — המנגנון ב-RED: header-recto/verso-*-source' },
  { re: /^builder-/, kind: 'ui-state', reason: 'מצבי בורר העיצובים (assets picker) של האפליקציה הישנה' },
  { re: /^dim-/, kind: 'ui-state', reason: 'ממדי עמוד בפאנל הישן — RED: page-size + grid-*' },
  { re: /^aq-/, kind: 'ui-state', reason: 'מצבי AutoQuality בפאנל הישן — RED: משפחת aq-*' },
  { re: /^inp-/, kind: 'ui-state', reason: 'שדות קלט בפאנל הישן (כותרות ספר וכו) — RED: imud-book-title/subtitle + מטא המסמך' },
  { re: /^(cbg|data-cbg)-/, kind: 'ui-state', reason: 'רקעי עמודים לפי מחלקה — RED: background-page-type/image/texture (REQ-ORN-08)' },
  { re: /^prop-/, kind: 'ui-state', reason: 'מאפייני עיצוב בבורר הישן' },
  { re: /^page-/, kind: 'ui-state', reason: 'הגדרות עמוד בפאנל הישן' },
  { re: /^(show|enable|select|main|back|sub|shaar|general|detailed|font|size|mode)-/, kind: 'ui-state', reason: 'מצבי UI של האפליקציה הישנה' },
  // **EXT-14 (05.11, ערכות הסגנון):** שדות העלאת-קבצים של האפליקציה הישנה — קיימים
  // ב-setting_sets (תלמוד/פרשנות/קונטרס) אך לא ב-default_settings (הועלו רק בערכות):
  // קבצי SVG של בונה השערים, תמונות רקע לפי מחלקת עמוד, תמונת מרכז-הכותרת,
  // תמונת מפריד הסעיפים ותיקיית הנכסים. ב-RED: הפניות imud: מהספרייה המוטמעת
  // (asset-registry) או נכסי משתמש — ערך הקובץ עצמו אינו מצב מנוע.
  { re: /^file-/, kind: 'ui-state', reason: 'שדה העלאת קובץ באפליקציה הישנה (builder/cbg/hdr/sec-div) — ב-RED: הפניות imud: מהספרייה' },
  { re: /^assets-folder-/, kind: 'ui-state', reason: 'תיקיית נכסים חיצונית באפליקציה הישנה — ב-RED: הספרייה המוטמעת' },
  { re: /^heading-divider-h[3-9]$/, kind: 'mapped', to: 'heading-dividers-h3-h6', transform: (v) => v !== 'none', reason: 'מפרידי כותרות H3–H6 — RED מפעיל/מכבה את המשפחה כולה' }
];

/** קבלת disposition למפתח — מפורש מהטבלה, או כלל משפחה. @returns {object|null} */
function dispositionOf(oldKey) {
  if (DISPOSITIONS[oldKey]) return DISPOSITIONS[oldKey];
  // **S5.1:** כלל משפחה מחזיר גם to/transform — בעבר הושמטו ו-heading-divider-h4/h5/h6
  // (למשל) נספרו כ"מטופלים" בלי ששום דבר הוחל (מיפוי-מת).
  for (const r of FAMILY_RULES) if (r.re.test(oldKey)) return { kind: r.kind, to: r.to, transform: r.transform, reason: r.reason };
  return null;
}

/**
 * ייבוא קובץ הגדרות IMUD (או תבנית משתמש ישנה) להגדרות RED.
 * **S4.6 (ביקורת 3) — שימור מלא:** ערכי ui-state כבר לא רק נספרים — הם נשמרים
 * כנתונים במבנה מוגדר: אובייקט uiState בפלט + settings['_legacy-ui-state']
 * (מפתח פנימי עם קידומת קו-תחתון — לא נכנס לייצוא ZIP, שורד בתבניות ה-UI).
 * @param {object} legacy — אובייקט ההגדרות הישן (key→value)
 * @param {object} [registryKeys] — Set/מערך מפתחות RED חוקיים (לסינון); אם לא — ללא סינון
 * @param {{contentHeightPx?:number}} [opts] — גיאומטריה אמיתית להמרות אחוז⇒פיקסל (ברירת מחדל 1040)
 * @returns {{settings:object, uiState:object, dispositions:object, unmapped:string[], report:{mapped:number,merged:number,uiState:number,removed:number}}}
 */
function importImudSettings(legacy, registryKeys, opts = {}) {
  const settings = {};
  const uiState = {};
  const dispositions = {};
  const unmapped = [];
  const report = { mapped: 0, merged: 0, uiState: 0, removed: 0 };
  const valid = registryKeys instanceof Set ? registryKeys : (Array.isArray(registryKeys) ? new Set(registryKeys) : null);
  // **F09 (parity iter-002):** הקשר גודל-הגוף ומצב הסוגריים לטרנספורם של s-paren —
  // מקור אחד (size-body/s-paren-mode של אותו קובץ הגדרות), לא קבוע מקומי.
  const ctx = {
    contentHeightPx: Number(opts.contentHeightPx) > 0 ? Number(opts.contentHeightPx) : 1040,
    bodyPt: parseFloat(legacy && legacy['size-body']) || 12,
    parenMode: String((legacy && legacy['s-paren-mode']) || 'relative')
  };
  // **03.11(ד):** קטלוג הגופנים הזמין (אם הועבר) — לפתרון מחסניות הגופן של המקור
  // מול מה שבאמת קיים בספרייה המוטמעת (f-h0="'AlphaBlack', 'David Libre', serif"
  // ⇒ David Libre כש-AlphaBlack אינה בספרייה — בדיוק כמו שהדפדפן היה נופל).
  if (opts.availableFonts instanceof Set) ctx.availableFonts = opts.availableFonts;
  else if (Array.isArray(opts.availableFonts)) ctx.availableFonts = new Set(opts.availableFonts);
  // **S4.6:** שני מעברים — ממירים מותנים (onlyIfAbsent, כגון h2-title-orn-mode)
  // מוחלים רק אם מפתח ישיר לא קבע כבר את היעד. קדימות מפורשת ולא תלוית-סדר.
  const deferred = [];
  const applyDisposition = (k, v, d) => {
    dispositions[k] = d;
    if ((d.kind === 'mapped' || d.kind === 'merged') && d.to) {
      const targets = Array.isArray(d.to) ? d.to : [d.to];
      const transformed = d.transform ? d.transform(v, ctx) : v;
      // **S77:** transform שמחזיר undefined מסמן "אין דריסה" (ערך מקור לא
      // מוכר שאין לו מקביל RED — למשל hdr-c-type='spear'). בלי ההגנה הזו
      // היעד היה נקבע ל-undefined ודורס את ברירת המחדל של הרישום. המפתח
      // עדיין נספר בדוח (קיבל disposition מלא; הערך הגולמי נשמר ב-_imudRaw).
      if (transformed === undefined) {
        dispositions[k] = { ...d, note: 'ערך לא מוכר — ללא דריסה (S77)' };
        report[d.kind]++;
        return;
      }
      let anyApplied = false;
      let anyBlocked = false;
      for (const t of targets) {
        if (valid && !valid.has(t)) { unmapped.push(`${k}->${t}(!)`); continue; }
        if (d.onlyIfAbsent && settings[t] !== undefined) { anyBlocked = true; continue; }
        settings[t] = transformed;
        anyApplied = true;
      }
      if (anyApplied) report[d.kind]++;
      else if (anyBlocked) report[d.kind]++; // נספר — קיבל disposition מלא (נחסם בכוונה ע"י מפתח ישיר)
    } else if (d.kind === 'ui-state') {
      // **S4.6:** הערך נשמר כנתון — לא רק מונה. החזרה נפרדת + הטמעה בהגדרות
      // (מפתח פנימי; לא מגיע למנוע, לא נמחק).
      uiState[k] = v;
      report.uiState++;
    } else if (d.kind === 'removed') {
      report.removed++;
    } else {
      report.merged++;
    }
  };
  for (const [k, v] of Object.entries(legacy || {})) {
    const d = dispositionOf(k);
    if (!d) { unmapped.push(k); continue; }
    if (d.onlyIfAbsent) { deferred.push([k, v, d]); continue; }
    applyDisposition(k, v, d);
  }
  for (const [k, v, d] of deferred) applyDisposition(k, v, d);
  // מיזוג משלים: mode-h1=sub_shaar ⇒ שער משנה דלוק (הסמנטיקה המקורית)
  if (legacy && legacy['mode-h1'] === 'sub_shaar') settings['show-shaar-sub'] = true;
  if (Object.keys(uiState).length) settings['_legacy-ui-state'] = uiState;
  // **S4.9 (פרופיל העימוד המקורי):** קלט שנראה כמו default_settings.json המלא
  // של המקור ⇒ ה-JSON הגולמי מוצמד תחת _imudRaw והפרופיל מסומן 'imud'.
  // המנוע המרכזי (typeset) מפנה אז לפורט הנאמן (legacy-imud-flow) — התנהגות
  // המקור היא המפרט (בקשת המשתמש 03.11: "בדיקה מתמטית ומוחלטת").
  if (legacy && typeof legacy === 'object'
    && legacy['fn-delim-open'] !== undefined
    && legacy['size-body'] !== undefined
    && legacy['line-height-body'] !== undefined) {
    settings['_imudRaw'] = legacy;
    settings['_layout-profile'] = 'imud';
    // **S77 (בקשה 3) + D-117 (29.11, הוראת משתמש מפורשת — תצוגת ה-TOC כמו
    // "דוגמא לתוכן עניינים.pdf"):** דגלי toc-level-N-show נגזרים מרשימות המקור
    // (gtoc-show/dtoc-show; ברירות המחדל [1..6]/[2..6]). inline — רמות 3–6
    // זורמות מתחת להורה («כותרת – עמוד» מופרדות במקצוע) כמו בייחוס; רמות 1–2
    // שומרות שורה משלהן. הפרש המשתמש השמור מוחל אחרי הייבוא — דגל שהמשתמש
    // שינה גובר על הנגזר.
    const gtocList = Array.isArray(legacy['gtoc-show']) ? legacy['gtoc-show'] : [1, 2, 3, 4, 5, 6];
    const dtocList = Array.isArray(legacy['dtoc-show']) ? legacy['dtoc-show'] : [2, 3, 4, 5, 6];
    for (let n = 1; n <= 7; n++) {
      settings[`toc-level-${n}-show`] = gtocList.includes(n) || dtocList.includes(n);
      settings[`toc-level-${n}-inline`] = n >= 3 && n <= 6;
    }
  }
  return { settings, uiState, dispositions, unmapped, report };
}

/**
 * **F-J1 (W-5, 27.11) — תרגום ערך-בודד מעידן המקור:** למפתחות הכפולים
 * (גם ברישום RED וגם באוצר-המילים של המקור) שהגיעו מתבנית/פרויקט הישן עם
 * ערך שאינו חוקי ברישום — מנסים את ה-transform של ה-disposition (כשהיעד
 * זהה למקור). מחזיר את הערך המתורגם, או undefined כשאין תרגום ישים.
 * משמש את ה-sanitize של הייבוא (project-io/app-shell) — ערך בלתי-חוקי
 * לעולם אינו מגיע למנוע בשקט.
 */
function translateLegacyValue(key, value, ctx) {
  const d = DISPOSITIONS[key];
  if (!d || d.kind !== 'mapped' || d.to !== key || typeof d.transform !== 'function') return undefined;
  try {
    const out = d.transform(value, ctx || {});
    return out === undefined ? undefined : out;
  } catch (e) { return undefined; }
}

module.exports = { DISPOSITIONS, dispositionOf, translateLegacyValue, importImudSettings, firstFamily, resolveStack, pctToPx };
