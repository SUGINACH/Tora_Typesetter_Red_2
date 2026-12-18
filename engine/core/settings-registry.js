// src/engine/core/settings-registry.js — Three-layer settings contract (REQ-GOV-04, D-07)
// מקור־האמת היחיד: פקד ↔ מפתח ↔ מנגנון ↔ בדיקה. נבו from this file: default_settings.json + HTML bindings + docs.
'use strict';

const P = {
  THEMES: 'ערכות נושא, שערים ורקעים',
  // **S6.2 (בקשת משתמש — "למה אני לא רואה אפשרות לבחור בהם?"):** שם
  // הפאנל נותן עכשיו תשובה מפורשת — זו ספריית העיצובים של הפרויקט המקורי
  // (שערים/עיטורים/מפרידים + ברירות המחדל). בעבר נקרא "בונה ערכות נושא
  // (SVG Builder)" — שם שהסתיר את תוכן הפאנל והמשתמש לא מצא את הבוררים.
  BUILDER: 'ספריית העיצובים של המקור — שערים, עיטורים, מפרידים וגופנים',
  IMPORTS: 'ייבוא תוספים',
  NOTES: 'הערות שוליים וסיום',
  QUALITY: 'איכות עימוד',
  TYPO: 'טיפוגרפיה וגוף הטקסט',
  HEADINGS: 'כותרות 0–7',
  ORNAMENTS: 'עיטורים וגרפיקה',
  HEADERS: 'כותרות עליונות',
  TOC: 'תוכן העניינים',
  GRID: 'רשת העמוד ומספור',
  EXPORT: 'ייצוא (HTML/PDF/ZIP) ומדידה',
  ADVANCED: 'מתקדם/מנוע'
};

// T = types; C = consumers (mechanism ids); X = effect-test id
const K = (id, type, dflt, panel, control, consumers, testId, extra = {}) =>
  ({ id, type, default: dflt, panel, control, consumers, effect_test: testId, ...extra });

// **S9 (D-61):** מקורות כותרת עליונה — כולל book-name-rest (החלק שאחרי המקף) ופורט
// fillHeaderFirstLastWords המאוחד (first-last-words). משותף ל‑6 סלוטים + 3 סלוטי פתיחה.
// **S65 (SRS §12.2):** book-name-split — חצי שם הספר לפי הצד הפיזי: ראשון ב‑Recto, שני ב‑Verso.
const HDR_SOURCES = ['none', 'book-name', 'book-name-rest', 'book-name-split', 'book-name-first-half', 'book-name-second-half', 'h1', 'h2', 'page-num', 'first-word', 'last-word', 'first-last-words', 'place-range', 'dibur-range', 'custom'];

const registry = [
  // ---- רשת העמוד ומספור (GRID) ----
  // **D-06 / D-151:** '17x24' = הקטנה אחידה של עמוד A4 כולו (כולל הגופן) אל 170×240 מ״מ
  // בייצוא — העימוד זהה ל-A4. (A5 / 16x16 / custom — ללא השפעה בפרופיל IMUD; E-05.)
  K('page-size', 'enum', 'A4', P.GRID, 'sel-page-size', ['layout/page-templates', 'output/export-api'], 'fx:page-size', { enum: ['A4', 'A5', '16x16', 'custom', '17x24'], note: 'D-06 / D-151: 17x24 = עמוד A4 מוקטן באופן אחיד (כולל הגופן) לעמוד 170×240 מ״מ; TrimBox = 170×240. A5 / 16x16 / custom אינם משפיעים בפרופיל IMUD (ממצא קודם, E-05)' }),
  K('grid-col-width-pct', 'number', 40, P.GRID, 'rng-col-width', ['layout/column-flow'], 'fx:col-width', { min: 20, max: 60 }),
  K('grid-margin-side-pct', 'number', 7.5, P.GRID, 'rng-margin-side', ['layout/page-templates'], 'fx:margin-side', { min: 2, max: 20 }),
  K('grid-gutter-pct', 'number', 2, P.GRID, 'rng-gutter', ['layout/column-flow'], 'fx:gutter', { min: 0.5, max: 8 }),
  K('grid-block-gap-pct', 'number', 2, P.GRID, 'rng-block-gap', ['layout/candidate-generator'], 'fx:block-gap', { min: 0, max: 8 }),
  K('margin-top-px', 'number', 20, P.GRID, 'rng-margin-top', ['layout/page-templates'], 'fx:margin-top'),
  K('margin-bottom-px', 'number', 20, P.GRID, 'rng-margin-bottom', ['layout/page-templates'], 'fx:margin-bottom'),
  K('binding-offset-px', 'number', 0, P.GRID, 'rng-binding-offset', ['layout/page-templates'], 'fx:binding', { note: 'שולי תפירה א־סימטריים recto/verso' }),
  K('h2-top-offset', 'number', 229, P.GRID, 'rng-h2-top-offset', ['layout/page-templates'], 'fx:h2-top-offset', { note: 'PT-05: מרחק עליון נפרד H2' }),
  K('column-divider-style', 'enum', 'none', P.GRID, 'sel-col-divider', ['decoration/dividers'], 'fx:col-divider', { enum: ['none', 'thin', 'dashed', 'double'], note: 'מראש האותיות של השורה הראשונה עד קו הבסיס של האחרונה; נעצר בכותרת רחבה וממשיך מתחתיה' }),
  K('page-num-format', 'enum', 'hebrew', P.GRID, 'sel-page-num-format', ['decoration/folio'], 'fx:folio-format', { enum: ['hebrew', 'decimal', 'daf-hebrew', 'gematria'], note: 'F-J2 (30.11, T4.2): גימטריא נוספה ל-enum — ערך קנוני עובד של ערכות IMUD שפעל עד כה דרך ענף ברירת המחדל ב-folio.js (D-108); כעת מוצהר ומאומת בייבוא/ברישום' }),
  // **D-118 (30.11 — הכרעת משתמש #1: "מיספור עמודים\הערות עם\ללא גרשיים, אלו
  // 2 אפשרויות לבחירה בלוח ההגדרות. ברירת מחדל = ללא גרשיים"):** גרש במספור
  // הגימטריה — הן בגיליון ובתוויות ה-TOC (folio.formatPageNumber) והן בסמני
  // ההערות (markers.markerForSettings) — הגדרה אחת לשתי המערכות. 'none'
  // (ברירת מחדל) = D-108 בדיוק (גימטריה חשופה; אפס שינוי); 'geresh' = מוסכמת
  // הגרש/גרשיים הקנונית (D-37: א׳, כ״א, ה׳תש״ב).
  K('gematria-geresh', 'enum', 'none', P.GRID, 'sel-gematria-geresh', ['decoration/folio', 'notes/markers'], 'fx:gematria-geresh', { enum: ['none', 'geresh'], note: 'D-118: גרשיים במספור גימטריה — גיליון וסמני הערות כאחד; none = גימטריה חשופה (D-108, ברירת המחדל), geresh = א׳/כ״א/ה׳תש״ב' }),
  // **S9 (D-61):** square/circle = מסגרות CSS (badge); parenthesis/squares = סוגריים טקסטואליים —
  // הפרדה נאמנה ל־V1 (page-num-frame-box/circle CSS) ול־Mapping פנייה 2 (parens/squares טקסט).
  K('page-num-clean-language', 'bool', true, P.GRID, 'chk-page-num-clean-language', ['decoration/folio'], 'fx:page-num-clean-language', { note: 'לשון נקייה במספרי העמודים (גיליון, תוכן העניינים, מפתחות והפניות): 270=ער, 272=ערב, 275=ערה, 298=רחצ, 304=דש, 344=שדמ, 698=תרחצ, 744=תשדמ. דלוקה כברירת מחדל (מוטי, 17.12.2026); ספר שנשמר לפניה נפתח כבוי (BEFORE_ADDED). CLEAN_LANGUAGE ב-decoration/folio.js' }),
  K('page-num-frame', 'enum', 'none', P.GRID, 'sel-page-num-frame', ['decoration/folio'], 'fx:folio-frame', { enum: ['none', 'circle', 'square', 'parenthesis', 'squares', 'floral', 'diamond'] }),
  K('page-num-position', 'enum', 'bottom-center', P.GRID, 'sel-page-num-position', ['decoration/folio'], 'fx:folio-pos', { enum: ['bottom-center', 'outer-left', 'outer-right', 'outer', 'top', 'in-header', 'none'] }),
  K('page-num-initial-value', 'number', 1, P.GRID, 'inp-page-num-initial', ['decoration/folio'], 'fx:folio-initial', { note: 'שוחזר מ‑V1 (REQ-HDR-03)' }),
  // **S73 (בקשת משתמש — "הוסף בחירת גופן וגודל למספר העמוד"):** גופן/גודל/צבע
  // לגיליון. ברירת המחדל משמרת את ההתנהגות הקודמת: גופן ריק = ירושת גוף
  // הטקסט, גודל 10pt, שחור. התצוגה (dom-renderer) והמקרנים קוראים אותם כאחד.
  K('page-num-font', 'font', 'ליבורנה מודגש', P.GRID, 'sel-page-num-font', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:page-num-font', { note: "S75 (בקשה 2, 12.11): ברירת המחדל גופן הייחוס — Livorna-Bold 11pt (נמדד בייחוס עמ' ט-יא: הגיליון ב'ליבורנה מודגש'); ריק = גוף הטקסט. עד S74 היתה ברירת המחדל ריקה (גוף הטקסט) 10pt" }),
  K('page-num-size-pt', 'number', 11, P.GRID, 'rng-page-num-size', ['layout/furniture-geometry', 'output/dom-renderer'], 'fx:page-num-size', { min: 6, max: 20, note: "S75 (בקשה 2, 12.11): 11pt כמדידת הייחוס (עמ' ט-יא); עד S74 היה 10" }),
  K('page-num-color', 'color', '#000000', P.GRID, 'inp-page-num-color', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:page-num-color', { note: 'S73: צבע הגיליון — ברירת מחדל שחורה (כמו כל הגופנים)' }),
  // **S9 (D-61):** page-num-start-idx — שחזור V1 מלא (REQ-HDR-03): מספור מוצג רק מסוד ה‑counted
  // הזה ואילך; הערך האפקטיבי = סוד − start‑idx + initial‑value (נוסחת V1 formatPageNumberDisplay).
  K('page-num-start-idx', 'number', 1, P.GRID, 'inp-page-num-start-idx', ['decoration/folio'], 'fx:folio-start-idx', { min: 1, max: 999, note: 'שוחזר מ‑V1 (REQ-HDR-03): סוד העמוד הנספר שממנו מתחיל התצוגה' }),
  // **D-125 (Q-11, הכרעת משתמש 01.12) — מספור נשלט מהלוח, בחירה כפולה:**
  // (1) אילו עמודים נספרים במספור; (2) אילו עמודים (הנספרים) מציגים את המספר.
  // ברירות המחדל (מכוון — לא נפילה): שער ראשי/אחורי ותוכן-עניינים — לא נספרים;
  // שער-משנה ועמודים ריקים — נספרים אך אינם מציגים גיליון.
  K('count-shaar-pages', 'bool', false, P.GRID, 'chk-count-shaar', ['decoration/folio'], 'fx:count-shaar', { note: 'D-125 בחירה (1): שער ראשי — האם נספר במספור העמודים' }),
  K('count-shaar-back-pages', 'bool', false, P.GRID, 'chk-count-shaar-back', ['decoration/folio'], 'fx:count-shaar-back', { note: 'D-125 (הרחבה לשער אחורי): בקרת מנייה נפרדת — עד כאן מוזגה עם count-shaar-pages (EXT-18)' }),
  K('count-shaar-sub-pages', 'bool', true, P.GRID, 'chk-count-shaar-sub', ['decoration/folio'], 'fx:count-shaar-sub', { note: 'D-125 בחירה (1): שער-משנה נספר כברירת מחדל (כמו המקור: sub-shaar-count-numbering=true) — ברירת המחדל ברישום הועלתה מ-false ל-true בהכרעה מכוונת; הצגת הגיליון נשלטת ב-show-folio-shaar-sub' }),
  K('count-toc-pages', 'bool', false, P.GRID, 'chk-count-toc', ['decoration/folio'], 'fx:count-toc', { note: 'D-125 בחירה (1): תוכן-עניינים אינו נספר כברירת מחדל — שינוי מכוון (בפרופיל המקור נספר; ייבוא הדגל הופסק — legacy-settings-map)' }),
  K('count-blank-pages', 'bool', true, P.GRID, 'chk-count-blank', ['decoration/folio'], 'fx:count-blank', { note: 'D-125 (הרחבה לעמודים ריקים): עמודי PG-06 (החדרות אי-זוגיות) נספרים כברירת מחדל; הצגת הגיליון ב-show-folio-blank' }),
  K('show-folio-shaar-main', 'bool', false, P.GRID, 'chk-show-folio-shaar-main', ['decoration/folio'], 'fx:show-folio-shaar-main', { note: 'D-125 בחירה (2): הצגת מספר העמוד בשער ראשי — חלה רק כשהשער נספר (count-shaar-pages)' }),
  K('show-folio-shaar-back', 'bool', false, P.GRID, 'chk-show-folio-shaar-back', ['decoration/folio'], 'fx:show-folio-shaar-back', { note: 'D-125 בחירה (2): הצגת מספר העמוד בשער אחורי — חלה רק כשנספר (count-shaar-back-pages)' }),
  K('show-folio-shaar-sub', 'bool', false, P.GRID, 'chk-show-folio-shaar-sub', ['decoration/folio'], 'fx:show-folio-shaar-sub', { note: 'D-125 בחירה (2): הצגת מספר העמוד בשער-משנה — ברירת המחדל אינה מציגה (שינוי מכוון; בפרופיל IMUD הוצג עד כאן)' }),
  K('show-folio-blank', 'bool', false, P.GRID, 'chk-show-folio-blank', ['decoration/folio'], 'fx:show-folio-blank', { note: 'D-125 בחירה (2): הצגת מספר העמוד בעמודים ריקים — ברירת המחדל אינה מציגה (בייחוס הוצג עד כאן)' }),
  // **D-01 (H-6, D-124ד):** «התחלה בעמוד אי-זוגי» לכל פריט פותח. המנגנון (עמוד ריק
  // לפני פתיחה שנוחתת בעמוד זוגי) קיים ב-insertTocPages; עד כאן נשלט מ-_imudRaw בלבד
  // (odd-h0/odd-h1), ו-H2 ותוכן העניינים לא חוברו. ברירות המחדל = המקור ⇒ זהה-פלט.
  // העמוד הריק נספר ומוצג לפי D-125 (count-blank-pages / show-folio-blank).
  K('odd-start-h0', 'bool', true, P.GRID, 'chk-odd-h0', ['decoration/toc-builder'], 'fx:odd-h0', { note: 'D-01: פתיחת הקדמה (H0) בעמוד אי-זוגי — odd-h0 של המקור' }),
  K('odd-start-h1', 'bool', true, P.GRID, 'chk-odd-h1', ['decoration/toc-builder'], 'fx:odd-h1', { note: 'D-01: פתיחת חלק (H1) בעמוד אי-זוגי — שער המשנה כשמוצג, אחרת עמוד הפתיחה (odd-h1 של המקור)' }),
  K('odd-start-h2', 'bool', false, P.GRID, 'chk-odd-h2', ['decoration/toc-builder'], 'fx:odd-h2', { note: 'D-01: פתיחת H2 (עמוד פתיחת-סימן) בעמוד אי-זוגי — כבוי במקור (odd-h2)' }),
  K('odd-start-toc', 'bool', false, P.GRID, 'chk-odd-toc', ['decoration/toc-builder'], 'fx:odd-toc', { note: 'D-01: פתיחת תוכן עניינים (כללי ומפורט) בעמוד אי-זוגי — כבוי, כמו היום' }),
  K('count-endnote-pages', 'bool', false, P.GRID, 'chk-count-endnotes', ['decoration/folio', 'core/pipeline'], 'fx:count-endnotes', { note: 'S7.1.1: אם true — עמודי הערות נספרים במספור ומקבלים גיליון' }),

  // ---- טיפוגרפיה (TYPO) ----
  K('body-font', 'font', 'Guttman Rashi', P.TYPO, 'sel-body-font', ['typography/measure-api'], 'fx:body-font', { note: 'font-picker preserve-missing-value (IMUD port)' }),
  // **S73 (בקשת משתמש — "לכל גופן הניתן לבחירה יש להוסיף גם בחירת צבע"):**
  // צבע פר-גופן; ברירת המחדל של כולם — ללא יוצא מן הכלל — שחורה (#000000).
  // נצרכים במקרנים (מילים מצוירות ב-PDF) וב-dom-renderer (תצוגה חיה).
  K('body-color', 'color', '#000000', P.TYPO, 'inp-body-color', ['core/materialize', 'output/pagemodel-dom-renderer', 'output/dom-renderer'], 'fx:body-color', { note: 'S73: צבע גוף הטקסט — שחור כברירת מחדל' }),
  K('body-font-size-pt', 'number', 12, P.TYPO, 'rng-body-size', ['typography/measure-api'], 'fx:body-size', { min: 9, max: 24 }),
  K('body-line-height', 'number', 1.34, P.TYPO, 'rng-body-lh', ['typography/kp-linebreak'], 'fx:body-lh', { min: 1.2, max: 1.6, note: 'פלפול 1.25 / קריאה 1.45' }),
  // D-42 (P1-2): קדם־פאס סוגריים לפני מדידה — REQ-PAR-ST-02. סקאלה 1.0 = כבוי (ברירת מחדל, לא משנה hash).
  K('paren-style-scale', 'number', 5 / 6, P.TYPO, 'rng-paren-scale', ['core/pipeline', 'output/dom-renderer'], 'fx:paren-scale', { min: 0.8, max: 1, step: 0.01, note: 'מילים בתוך (...) נמדדות בסקאלה זו לפני שבירת שורות ומרונדרות במחלקת w--paren; 1.0 = כבוי' }),
  // **D-08 (F-4, R-01):** משפחת גופן לטקסט בסוגריים — ריק = גופן הגוף (כמו היום). נפתרת
  // לפני המדידה (D-119) ומפוצלת לריצות (withParenFamily); רציפה בין שורות ועמודים.
  K('paren-font', 'font', '', P.TYPO, 'sel-paren-font', ['line/pipeline-bridge', 'core/pipeline'], 'fx:paren-font', { note: 'D-08 (F-4): ריק = גופן הגוף, כמו היום; מילה שנוגעת בסוגריים (כמו סקאלת הסוגריים) נמדדת ומצוירת במשפחה זו; סימון גופן בתוך הטקסט גובר' }),
  K('first-word-mode', 'enum', 'drop', P.TYPO, 'sel-first-word-mode', ['typography/dropword'], 'fx:fw-mode', { enum: ['drop', 'inline', 'bold', 'indent', 'none'] }),
  K('first-line-indent-em', 'number', 1, P.TYPO, 'rng-first-line-indent', ['core/pipeline'], 'fx:first-line-indent', { min: 0.5, max: 6, step: 0.25, note: 'עומק הכניסה של השורה הראשונה (first-word-mode=indent), ביחס לגודל גוף הטקסט' }),
  K('first-word-length', 'number', 1, P.TYPO, 'sel-first-word-len', ['typography/dropword'], 'fx:fw-len', { enum: [1, 2] }),
  K('first-word-threshold-lines', 'number', 4, P.TYPO, 'rng-fw-threshold', ['typography/dropword', 'core/pipeline'], 'fx:fw-threshold', { min: 2, max: 8, step: 1, note: 'D-160: חלון מילה ראשונה רק לפסקה של לפחות מספר זה של שורות (נספר בלי החלון); ברירת מחדל 4 — פסקאות של 2–3 שורות בלי חלון' }),
  K('first-word-align-cap-top', 'bool', true, P.TYPO, 'chk-fw-cap-align', ['typography/dropword'], 'fx:fw-cap', { note: 'REQ-LB-05: קצה עליון לקו בסיס גוף — לא baseline' }),
  K('first-word-size-em', 'number', 1.5, P.TYPO, 'rng-fw-size-em', ['typography/dropword'], 'fx:fw-size-em', { min: 1, max: 4, step: 0.1, note: 'S4.5: גודל המילה הראשונה ב-em (המקור: size-first-word=1.5; בעבר היה כפול 2 מוקשה)' }),
  K('first-word-font', 'font', 'FrankReal', P.TYPO, 'sel-fw-font', ['typography/dropword'], 'fx:fw-font', { note: 'S4.5: גופן נפרד למילה הראשונה (המקור: font-first-word=FrankReal); ריק = גופן הגוף' }),
  K('first-word-color', 'color', '#000000', P.TYPO, 'inp-fw-color', ['core/materialize'], 'fx:fw-color', { note: 'S73: צבע המילה הראשונה/מילת-החלון — שחור כברירת מחדל' }),
  K('dh-auto-detect', 'bool', false, P.TYPO, 'chk-dh-detect', ['parser/block-tokenizer'], 'fx:dh-detect', { note: 'דיבור המתחיל עד נקודה/מקף' }),
  K('dh-font', 'font', 'David HB', P.TYPO, 'sel-dh-font', ['typography/measure-api'], 'fx:dh-font'),
  K('dh-color', 'color', '#000000', P.TYPO, 'inp-dh-color', ['core/pipeline'], 'fx:dh-color', { note: 'S73: צבע דיבור-המתחיל — שחור כברירת מחדל (מוצמד למודל כמו dh-font)' }),
  // דיבור המתחיל בסימון של הכותב: הסימנים עצמם אינם מודפסים.
  K('dh-marks', 'bool', false, P.TYPO, 'chk-dh-marks', ['core/pipeline'], 'fx:dh-marks', { note: 'דיבור המתחיל לפי סימון בטקסט, למשל {מאימתי קורין}; הסימנים אינם מודפסים. גובר על הזיהוי האוטומטי בפסקה שיש בה סימון' }),
  K('dh-mark-open', 'string', '{', P.TYPO, 'inp-dh-mark-open', ['core/pipeline'], 'fx:dh-mark-open', { note: 'סימן הפתיחה של דיבור המתחיל' }),
  K('dh-mark-close', 'string', '}', P.TYPO, 'inp-dh-mark-close', ['core/pipeline'], 'fx:dh-mark-close', { note: 'סימן הסגירה של דיבור המתחיל' }),
  K('dh-bold', 'bool', false, P.TYPO, 'chk-dh-bold', ['core/materialize'], 'fx:dh-bold', { note: 'דיבור המתחיל מודגש' }),
  K('dh-gap-em', 'number', 0, P.TYPO, 'rng-dh-gap', ['core/materialize'], 'fx:dh-gap', { min: 0, max: 2, step: 0.1, note: 'רווח נוסף אחרי דיבור המתחיל, ביחס לגודל האות; נלקח מהרווחים שבאותה שורה, ולכן אינו משנה את שבירת השורות' }),
  K('dh-header-words', 'number', 3, P.TYPO, 'rng-dh-header-words', ['decoration/header-ranges'], 'fx:dh-header-words', { min: 1, max: 6, step: 1, note: 'כמה מילים מכל דיבור מופיעות בטווח הדיבורים שבכותרת העליונה' }),
  // **S6.3 (חיבור הגדרות):** גוף ההקדמה (f-h0-body במקור — Frank Ruhl
  // Libre 11.5pt) וכותרת עמודי ההערות (f-note-title — David Libre).
  K('heading-0-body-font', 'font', 'Frank Ruhl Libre', P.TYPO, 'sel-h0-body-font', ['core/legacy-settings-map'], 'fx:h0-body-font', { note: 'S6.3: גוף ההקדמה — מדידה (prefaceApi) ורינדור באותו גופן' }),
  K('heading-0-body-size-pt', 'number', 11.5, P.TYPO, 'rng-h0-body-size', ['core/pipeline', 'core/legacy-settings-map'], 'fx:h0-body-size', { min: 6, max: 40, step: 0.5, note: 'RC-2a (i004): גודל גוף ההקדמה — המקור s-h0-body=11.5; הפיץ׳ 11.5×1.34×4/3 = H0_LINE_H. עד כאן לא מופוה ייבוא ⇒ ההקדמה זרמה ב-12pt' }),
  K('endnote-title-font', 'font', 'David Libre', P.NOTES, 'sel-endnote-title-font', ['layout/structural-stamps', 'core/legacy-settings-map'], 'fx:endnote-title-font', { note: 'S6.3: גופן כותרת עמודי הערות' }),
  K('part-intro-align', 'enum', 'justify', P.TYPO, 'sel-part-intro-align', ['core/materialize'], 'fx:part-intro-align', { enum: ['justify', 'center', 'right'], note: 'יישור הטקסט שאחרי כותרת 1 ולפני כותרת 2 הראשונה (עמוד פתיחת החלק). justify = כמו עד היום, יישור לשני הצדדים' }),
  K('body-last-line-align', 'enum', 'center', P.TYPO, 'sel-last-line-align', ['core/materialize', 'core/page-model', 'output/pagemodel-dom-renderer', 'output/export-api'], 'fx:last-line-align', { enum: ['center', 'right', 'stretch', 'fill'], note: 'Unified: נקבע ב-LineModel.align ומוקרן מה-PageModel; שינוי מחייב עימוד מחדש. fill = יישור לשני הצדדים עם איזון הרווחים בכל הפסקה (typography/last-line-fill.js)' }),
  // מילוי השורה האחרונה (body-last-line-align = fill): הגבולות שבהם מותר לרווחים להשתנות, באחוזים מהרווח הרגיל.
  K('last-line-fill-max-gap', 'number', 250, P.TYPO, 'rng-last-fill-max', ['typography/last-line-fill'], 'fx:last-fill-max', { min: 150, max: 400, step: 10, note: 'הרווח הגדול ביותר בין מילים בפסקה שהשורה האחרונה שלה מולאה. פסקה שאינה אפשרית בגבול הזה נשארת כפי שהיא' }),
  K('last-line-fill-min-gap', 'number', 80, P.TYPO, 'rng-last-fill-min', ['typography/last-line-fill'], 'fx:last-fill-min', { min: 60, max: 100, step: 5, note: 'הרווח הקטן ביותר, כששורה אחרונה קצרה נבלעת בשורות שלפניה. 100 = בלי לצמצם רווחים' }),
  K('last-line-fill-fallback', 'enum', 'center', P.TYPO, 'sel-last-fill-fallback', ['core/materialize'], 'fx:last-fill-fallback', { enum: ['center', 'right'], note: 'היישור של שורה אחרונה שלא היה אפשר למלא' }),
  K('keep-gershayim', 'bool', false, P.TYPO, 'chk-keep-gershayim', ['parser/block-tokenizer'], 'fx:keep-gershayim', { note: 'גרשיים (״) נדפסים כמו שנכתבו. כבוי = RED מחליף אותם בגרש (׳). הכרעת מוטי 18.12.2026: להדליק אחרי שיראה דוגמה' }),
  K('no-break-phrases', 'bool', false, P.TYPO, 'chk-no-break-phrases', ['line/line-items', 'layout/dp-planner', 'layout/notes-model', 'layout/note-lane-fill'], 'fx:no-break-phrases', { note: 'ביטוי אינו נשבר בין שורות: תואר ושם («רבי עקיבא»), מראה מקום ומספרו («סימן לז», «ס״ק ה»), דף ועמוד («כ״ב ע״א»). הכללים: noBreakAfter ב-line/breaks.js. חל על הגוף, הכותרות וההערות' }),

  // ---- כותרות 0–7 (HEADINGS) ----
  // **03.11(ד):** ברירות המחדל של המצבים נאמנות למקור: h3=span_1col ⇒ full-width
  // (פס חוצה־טורים), h4–h6=inline_2col ⇒ regular (בתוך הטור — שם נשתלים עיטורי
  // הצד והמפרידים), h7=side_note ⇒ side-note. בעבר כולן full-width — ואז כותרת
  // שנמדדה ב-674px הוצבה בטור 270px (גלישה/חפיפה — דיווח משתמש 3).
  ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap(h => [
    K(`heading-${h}-mode`, 'enum', h === 7 ? 'side-note' : h >= 4 ? 'regular' : h === 3 ? 'full-width' : 'new-page', P.HEADINGS, `sel-h${h}-mode`, ['layout/headings-escort'], `fx:h${h}-mode`, { enum: ['full-width', 'regular', 'side-note', 'new-page', 'sub-shaar'], note: h === 7 ? 'D-181 (E-07-H7-INLINE): ברירת המחדל side-note (הערת-צד); בחירה ב-regular מציבה את H7 ככותרת בתוך הטור' : 'D-07 (X-14): sub-shaar = «שער משנה נפרד» — עמוד שער לפני הכותרת, והכותרת עצמה אינה זורמת לגוף (כמו שער החלק של H1)' }),
    K(`heading-${h}-font`, 'font', ['AlphaBlack', 'Lia Sgula', 'AlphaBlack', 'Alpha', 'Alpha', 'AlphaLight', 'Noto Serif Hebrew', 'Hadassah Friedlaender'][h], P.HEADINGS, `sel-h${h}-font`, ['typography/measure-api', 'layout/notes-model'], `fx:h${h}-font`),
    // **S73 (צבע פר-גופן) + D-173:** H1 הוא שער-חלק בלבד (אין שורת כותרת H1 בגוף) ⇒ control=null.
    K(`heading-${h}-color`, 'color', '#000000', P.HEADINGS, h === 1 ? null : `inp-h${h}-color`, ['core/materialize', 'output/dom-renderer'], h === 1 ? null : `fx:h${h}-color`, h === 1 ? { internal: true, note: 'D-173: מוסתר בלוח — H1 מוצג כשער-חלק בלבד (ללא שורת כותרת בגוף); המפתח נשמר לתאימות ייבוא' } : {}),
    K(`heading-${h}-size-pt`, 'number', [26, 50, 17, 13.5, 12.5, 11.5, 10.5, 6][h], P.HEADINGS, `rng-h${h}-size`, ['typography/measure-api', 'layout/notes-model'], `fx:h${h}-size`, { min: 5, max: 72 }),
  ]),
  // **D-09 (H-2, G-5):** «סימן» — הפעלה, איפוס, גופן וגודל נפרדים. עד כאן נקראו
  // מ-_imudRaw בלבד (h2-auto-siman, h2-reset-siman, f-siman, s-siman); ברירות המחדל
  // = ערכי המקור ⇒ זהה-פלט. צרכן יחיד: stampSimanBands (layout/structural-stamps).
  K('siman-enabled', 'bool', false, P.HEADINGS, 'chk-siman-enabled', ['layout/structural-stamps'], 'fx:siman-enabled', { note: 'ברירת המחדל כבויה מ-d55 (בקשת מוטי 18.12.2026); ספר שמור נושא את הערך שלו. D-09 / H-2: «סימן» אוטומטי בגימטריה מעל כל H2; כבוי = בלי פס סימן (h2-auto-siman של המקור)' }),
  K('siman-reset-on-part', 'bool', true, P.HEADINGS, 'chk-siman-reset', ['layout/structural-stamps'], 'fx:siman-reset', { note: 'D-09 / H-2: מונה הסימנים מתאפס בכל שער משנה של חלק (h2-reset-siman של המקור)' }),
  K('siman-font', 'font', 'AlphaBlack', P.HEADINGS, 'sel-siman-font', ['layout/structural-stamps'], 'fx:siman-font', { note: "D-09 / H-2: גופן נפרד ל«סימן» — f-siman של המקור ('AlphaBlack', 'David Libre', serif)" }),
  // **D-152:** עיטור נפרד ל«סימן» — סוג (ברירת מחדל: ללא) ומיקום. «מעל ומתחת» מוריד את
  // כותרת ה-H2 ואת ראש הטורים בעמודי הפתיחה (רק כשנבחר). מקור המידות: simanOrnamentSpec.
  K('siman-orn-kind', 'enum', 'none', P.ORNAMENTS, 'sel-siman-orn', ['layout/structural-stamps'], 'fx:siman-orn', { enum: ['none', 'pyramid', 'lance', 'shoshanta', 'scroll'], note: 'D-09 / D-152: עיטור נפרד ל«סימן»; ברירת מחדל ללא עיטור' }),
  K('siman-orn-position', 'enum', 'above', P.ORNAMENTS, 'sel-siman-orn-pos', ['layout/structural-stamps', 'layout/dp-planner', 'layout/page-templates'], 'fx:siman-orn-pos', { enum: ['above', 'sides', 'above-below'], note: 'D-152: מעל השורה / משני צדיה / מעל ומתחת (מתחת מוריד את הכותרת ואת ראש הטורים בגובה העיטור)' }),
  K('siman-size-pt', 'number', 20, P.HEADINGS, 'rng-siman-size', ['layout/structural-stamps'], 'fx:siman-size', { min: 8, max: 40, note: 'D-09 / H-2: גודל «סימן» (pt) — s-siman של המקור; הפס בגובה קבוע 36px' }),
  // D-45→D-54: h2-orn-scope חזר בסעיף העיטורים להלן עם מנגנום חי (S8).
  K('hdr-h1-title-mode', 'enum', 'main', P.HEADERS, null, ['decoration/headers-builder'], null, { internal: true, enum: ['main', 'full'], note: 'D-173: מוסתר בלוח — H1 מוצג כשער-חלק בלבד (ctx.h1 ריק בכותרת העליונה); המפתח נשמר לתאימות ייבוא' }),

  // ---- כותרות עליונות (HEADERS) ----
  // **S9 (D-61):** עצמאות מלאה 3×2 (REQ-HDR-01) — לכל סלוט: מקור/יישור/גופן/גודל/רוחב%/טקסט־מותאם.
  // תיקון bc7892f (IMUD) נעול: לסלוט המרכזי בו־ורסו יש גופן/גודל/טקסט משלו — לא יורש מה־recto.
  K('header-enabled', 'bool', true, P.HEADERS, 'chk-header-enabled', ['decoration/headers-builder'], 'fx:header-on'),
  K('header-recto-right-source', 'enum', 'book-name-first-half', P.HEADERS, 'sel-hr-right', ['decoration/headers-builder'], 'fx:hr-right', { enum: HDR_SOURCES }),
  K('header-recto-center-source', 'enum', 'h2', P.HEADERS, 'sel-hr-center', ['decoration/headers-builder'], 'fx:hr-center', { enum: HDR_SOURCES }),
  K('header-recto-left-source', 'enum', 'book-name-second-half', P.HEADERS, 'sel-hr-left', ['decoration/headers-builder'], 'fx:hr-left', { enum: HDR_SOURCES }),
  K('header-verso-right-source', 'enum', 'book-name-first-half', P.HEADERS, 'sel-hv-right', ['decoration/headers-builder'], 'fx:hv-right', { enum: HDR_SOURCES }),
  K('header-verso-center-source', 'enum', 'h2', P.HEADERS, 'sel-hv-center', ['decoration/headers-builder'], 'fx:hv-center', { enum: HDR_SOURCES }),
  K('header-verso-left-source', 'enum', 'book-name-second-half', P.HEADERS, 'sel-hv-left', ['decoration/headers-builder'], 'fx:hv-left', { enum: HDR_SOURCES }),
  K('header-verso-same-as-recto', 'bool', false, P.HEADERS, 'chk-hv-same', ['decoration/headers-builder'], 'fx:hv-same', { note: 'same_as_even + גידוע מעגליות (Orange c49b79e) — resolveSameAs עם seen-set' }),
  // **D-10 / X-09 (V2 סתירה):** תבנית כותרות עליונות — ברירת המחדל split-title
  // = ההתנהגות של היום (חצי שם הספר בצדדים, H2 במרכז). two-headings = H1 בימין,
  // H2 בשמאל, מרכז ריק. custom = מקורות הסלוטים header-{side}-{pos}-source כפי שהוגדרו.
  K('header-preset', 'enum', 'split-title', P.HEADERS, 'sel-header-preset', ['decoration/headers-builder', 'ui/app-shell'], 'fx:header-preset', { enum: ['two-headings', 'split-title', 'custom'], note: 'D-10 / X-09: תבנית מקורות הכותרת העליונה. split-title (ברירת המחדל) = כמו היום — חצי שם הספר בצדדים ו-H2 במרכז; two-headings = H1 בימין, H2 בשמאל והמרכז ריק (בשני הצדדים); custom = מקורות הסלוטים הפרטניים. התבנית גוברת על מקורות הסלוטים כשאינה custom; טקסט מותאם פר-סלוט נשאר' }),
  // **S65 (SRS-12-2):** פיצול שם הספר בין העמודים — החצי הראשון בעמוד ימין (Recto),
  // השני בעמוד שמאל (Verso). כשהמתג פעיל הוא דורס אפשרויות כותרת דינמיות סותרות:
  // סלוטים שמקורם book-name/book-name-rest מציגים את החצי לפי הצד הפיזי בלבד,
  // וירושת verso-same-as-recto אינה חלה עליהם (הפיצול נשמר גם בעמודי verso).
  K('split-book-title', 'bool', false, P.HEADERS, 'chk-split-title', ['decoration/headers-builder'], 'fx:split-title', { note: 'SRS §12.2: חציו הראשון של שם הספר ב-Recto, שניו ב-Verso; דורס מקורות שם-ספר סותרים' }),
  K('header-long-title', 'enum', 'full', P.HEADERS, 'sel-header-long-title', ['layout/structural-stamps'], 'fx:header-long-title', { enum: ['full', 'dots', 'vechu'], note: 'כותרת (H1/H2) בכותרת העליונה שנוגעת בחלק אחר או יוצאת משטח הטקסט מתקצרת מילה אחר מילה, עם «...» או «וכו׳». full = כמו שהיא (כמו קודם). shortenLongHeaderTitles ב-layout/structural-stamps.js' }),
  K('header-separator-line', 'enum', 'gray', P.HEADERS, 'sel-header-sep', ['decoration/headers-builder'], 'fx:header-sep', { enum: ['none', 'gray', 'black'] }),
  // **S9 (REQ-HDR-02):** כותרת ייעודית לעמודים הפותחים בכותרת H2/H3 — סלוטי מקור נפרדים
  // (יישור/רוחב/גופן/גודל יורשים מהצד הפיזי של העמוד — D-61).
  K('header-opening-dedicated', 'bool', false, P.HEADERS, 'chk-hdr-opening', ['decoration/headers-builder'], 'fx:hdr-opening', { note: 'REQ-HDR-02: עמוד הנפתח בכותרת H2/H3 מקבל את שלושת סלוטי הפתיחה שלהלן' }),
  K('header-opening-right-source', 'enum', 'none', P.HEADERS, 'sel-ho-right', ['decoration/headers-builder'], 'fx:ho-right', { enum: HDR_SOURCES }),
  K('header-opening-center-source', 'enum', 'book-name', P.HEADERS, 'sel-ho-center', ['decoration/headers-builder'], 'fx:ho-center', { enum: HDR_SOURCES }),
  K('header-opening-left-source', 'enum', 'none', P.HEADERS, 'sel-ho-left', ['decoration/headers-builder'], 'fx:ho-left', { enum: HDR_SOURCES }),
  ...['recto', 'verso'].flatMap(side => ['right', 'center', 'left'].flatMap(pos => [
    // **D-120 (30.11 — הכרעת משתמש #3: "4 מצבי יישור בלוח ההגדרות ובמנוע
    // העמוד: 1. ימין 2. שמאל 3. מרכז (ברירת מחדל) 4. כותרות בצד ימין =
    // ישור לשמאל, כותרות בצד שמאל = יישור לימין"):** עד כאן היישור היה
    // נטען אך ללא השפעה (x נגזר מהמיקום בלבד; הספאן ברוחב הטקסט). כעת
    // לכל סלוט 4 מצבים אמיתיים בתוך תיבת הסלוט (עוגן הסלוט ± רוחב
    // header-{side}-{pos}-width-pct): 'right'/'left'/'center'/'mirror'.
    // 'mirror' = יישור לפי הצד: סלוט ימין⇒שמאל, סלוט שמאל⇒ימין, מרכז⇒מרכז.
    // ברירת המחדל 'center' שקולה זהה-ביטים למצב שקדם להגדרה (הטקסט ממורכז
    // על עוגן הסלוט — RC-F1/גיאומטריית הייחוס בפרופיל IMUD, והנוסחאות
    // הקיימות בפרופיל DP).
    K(`header-${side}-${pos}-align`, 'enum', 'center', P.HEADERS, `sel-h${side[0]}${pos}-align`, ['decoration/headers-builder', 'layout/structural-stamps', 'core/materialize', 'output/pagemodel-dom-renderer'], `fx:${side}-${pos}-align`, { enum: ['right', 'center', 'left', 'mirror'], note: 'D-120: יישור הטקסט בתוך תיבת הסלוט; mirror = ימין⇒שמאל, שמאל⇒ימין (לפי צד הסלוט); ברירת מחדל center' }),
    K(`header-${side}-${pos}-width-pct`, 'number', 33, P.HEADERS, `rng-h${side[0]}${pos}-width`, ['decoration/headers-builder'], `fx:${side}-${pos}-width`, { min: 5, max: 90 }),
    // **S9 (D-61):** גופן/גודל/טקסט מותאם לכל סלוט — עצמאות מלאה (bc7892f locked forever)
    K(`header-${side}-${pos}-font`, 'font', 'Livorna', P.HEADERS, `sel-h${side[0]}${pos}-font`, ['decoration/headers-builder'], `fx:${side}-${pos}-font`),
    // **S73 (צבע פר-סלוט):** ברירת מחדל שחורה — בקשת משתמש מפורשת
    K(`header-${side}-${pos}-color`, 'color', '#000000', P.HEADERS, `inp-h${side[0]}${pos}-color`, ['decoration/headers-builder', 'output/dom-renderer'], `fx:${side}-${pos}-color`),
    K(`header-${side}-${pos}-size-pt`, 'number', pos === 'center' ? 11 : 15, P.HEADERS, `rng-h${side[0]}${pos}-size`, ['decoration/headers-builder'], `fx:${side}-${pos}-size`, { min: 6, max: 28 }),
    K(`header-${side}-${pos}-custom-text`, 'string', '', P.HEADERS, `inp-h${side[0]}${pos}-custom`, ['decoration/headers-builder'], `fx:${side}-${pos}-custom`),
  ])),

  // ---- הערות (NOTES) ----
  K('note-placement-mode', 'enum', 'footnotes', P.NOTES, 'sel-note-mode', ['core/pipeline', 'layout/dp-planner', 'layout/endnote-pages'], 'fx:note-mode', { enum: ['footnotes', 'endnotes', 'inline'] }),
  K('footnotes-enabled', 'bool', true, P.NOTES, 'chk-fn-enabled', ['layout/footnote-budget', 'core/pipeline'], 'fx:fn-on', { note: 'D-39: קלט משתמש מפורש גובר על נגזרות; mode=footnotes + false ⇒ ההערות בגוף כplaceholder' }),
  K('footnote-marker-style', 'enum', 'hebrew', P.NOTES, 'sel-fn-marker', ['notes/markers'], 'fx:fn-marker', { enum: ['hebrew', 'hebrew-geresh', 'parenthesis', 'asterisk', 'decimal'], note: "Iteration-003: 'hebrew' = גימטריה+מפריד (כמו המקור — markerWord); 'hebrew-geresh' = מוסכמת הגיליון (בחירה מפורשת)" }),
  // **D-02 (N-6, D-124ד):** סמן ההערה — כתב עילי, וגודל נפרד לסמן בגוף ולסמן ברשימת
  // ההערות. מקור יחיד: typography/note-marker-style. ברירות המחדל = הפלט הקיים.
  K('footnote-marker-superscript', 'bool', true, P.NOTES, 'chk-fn-marker-sup', ['core/materialize', 'output/pagemodel-dom-renderer'], 'fx:fn-marker-sup', { note: 'D-02 / N-6: סמן ההערה בגוף בכתב עילי — מוגבה ב-0.35em של גודל הגוף, בתצוגה וב-PDF; כבוי = על קו הבסיס' }),
  K('footnote-marker-body-size-pt', 'number', 8, P.NOTES, 'rng-fn-marker-body-size', ['line/line-items', 'core/materialize'], 'fx:fn-marker-body-size', { min: 5, max: 16, step: 0.5, note: 'D-02 / N-6: גודל הסמן בגוף הטקסט (pt) — note-marker-size של המקור (8); נמדד לפני השבירה. עד D-02 — f-note-body-size-pt שלא היה ברישום (נפילה ל-8)' }),
  K('footnote-marker-list-size-pt', 'number', 0, P.NOTES, 'rng-fn-marker-list-size', ['layout/notes-model', 'core/materialize'], 'fx:fn-marker-list-size', { min: 0, max: 16, step: 0.5, note: 'D-02 / N-6: גודל הסמן ברשימת ההערות (pt); 0 = כמו גוף ההערה, כמו היום. הסמן וגוף ההערה באותה שורה' }),
  K('footnote-reset-policy', 'enum', 'section', P.NOTES, 'sel-fn-reset', ['notes/markers'], 'fx:fn-reset', { enum: ['continuous', 'page', 'section', 'part', 'chapter'], note: 'S4.26 (דיווח משתמש 05.11): ברירת המחדל איפוס פר-פרק (section/siman) — לא פר-עמוד. בפועל section ו-part מאפסים בכל חלק (כותרת 1); chapter מאפס בכל פרק (כותרת ברמה 0–2)' }),
  K('footnote-columns', 'number', 1, P.NOTES, 'sel-fn-cols', ['layout/footnote-budget'], 'fx:fn-cols', { enum: [1, 2] }),
  K('footnote-body-size-pt', 'number', 9, P.NOTES, 'rng-fn-body-size', ['core/materialize', 'layout/dp-planner'], 'fx:fn-body-size', { min: 6, max: 14, note: 'C-09/D-131: גודל גוף הערת השוליים (s-note-body של המקור = 9). עד כאן נקרא מ-_imudRaw בלבד; עכשיו ברישום — שכבת ברירת מחדל אחת' }),
  K('footnote-separator-rule', 'enum', 'none', P.NOTES, 'sel-fn-rule', ['core/materialize', 'core/page-model', 'output/pagemodel-dom-renderer', 'output/export-api'], 'fx:fn-rule', { enum: ['none', 'regular', 'circles', 'sparkle', 'star', 'diamond', 'symbols-circles', 'symbols-diamonds'], note: 'Unified: יוצר fn-rule decoration ו-pdfOps בתוך PageModel; שינוי מחייב עימוד מחדש. D-12 (N-3): regular=קו, circles=קו נקודות, sparkle=קו מקווקו אפור, star=קו כפול, diamond=קו מקוצר; symbols-circles=◦◦◦, symbols-diamonds=❖❖❖ (וקטוריים)' }),
  // **D-12 (N-5): קישורים הלוך-חזור ב-PDF בין הסמן בגוף להערה ברשימה.**
  // מחושב בייצוא מה-PageModel בלבד — המודל והחתימות (V-3) אינם משתנים; רק ה-PDF.
  K('pdf-note-links', 'bool', true, P.NOTES, 'chk-pdf-note-links', ['output/export-api'], 'fx:pdf-note-links', { note: 'D-12 / N-5: קישורים לחיצים הלוך-חזור ב-PDF בין סמן ההערה בגוף לסמן ההערה ברשימה (בעמודי הערות-שוליים); מחושב בייצוא מה-PageModel — העימוד והחתימות אינם משתנים' }),
  K('fn-layout-mode', 'enum', 'continuous', P.NOTES, 'sel-fn-layout', ['layout/dp-planner', 'output/dom-renderer'], 'fx:fn-layout', { enum: ['block', 'continuous'], note: 'D-34 / D-156(4) — תיקון תווית מטעילה: continuous (ברירת המחדל) = המרזב זורם כסרגל אחד עד קיבולת העמוד — תקרת fn-bar-max-height-px אינה נאכפת; block = התקרה נאכפת על גובה ההערות. אין כאן חיבור שורות בין הערות — לכך נועד footnote-run-on' }),
  // **D-12ג (N-3) / D-156(4): הערות רציפות (run-on) — ההערה הבאה נפתחת בשורה
  // שבה הסתיימה קודמתה, בהיסק מרוחב שורתה האחרונה הטבעי + רווח כפול (2×spaceW).
  // מקור אמת אחד — repackNoteLane (notes-model) — לתקציב הגובה ולהקרנה כאחד.
  // ברירת המחדל false שומרת את ההיום: כל הערה פותחת שורה משלה.
  K('footnote-run-on', 'bool', true, P.NOTES, 'chk-fn-run-on', ['layout/notes-model', 'layout/footnote-budget', 'layout/dp-planner', 'core/materialize'], 'fx:fn-run-on', { note: 'D-12ג / N-3 / D-156(4): הערות רציפות — ההערה הבאה נפתחת בשורה שבה הסתיימה קודמתה (היסק = רוחב השורה האחרונה הטבעי + רווח כפול); המשכי פיצול פותחים שורה משלהם; חיבור לא חוצה עמוד. כבוי = כל הערה פותחת שורה משלה' }),
  K('footnote-last-line', 'enum', 'fill', P.NOTES, 'sel-fn-last-line', ['core/materialize', 'layout/note-lane-fill'], 'fx:fn-last-line', { enum: ['fill', 'right'], note: 'הערות רציפות: השורה האחרונה של כל ההערות שבעמוד. fill = מיושרת לשני הצדדים כשאפשר, בגבולות של מילוי השורה האחרונה בגוף' }),
  K('footnote-rule-gap-px', 'number', 8, P.NOTES, 'rng-fn-rule-gap', ['layout/footnote-budget', 'core/materialize'], 'fx:fn-rule-gap', { min: 0, max: 30, note: 'הרווח שמעל ההערות: מהקו המפריד, וכשאין קו — מסוף הטקסט. הוא נלקח מהמקום של הטקסט, והעמוד מוותר עליו רק כשבגללו ההערה הייתה נחתכת, שורת הסמן הייתה עוברת לעמוד הבא או שורה הייתה נשארת לבדה בראש טור' }),
  // מערכת הערות שנייה בתחתית אותו עמוד: הערה שנפתחת במילת הפתיחה («[מקור: …]») — engine/notes/series.js
  K('fn2-enabled', 'bool', false, P.NOTES, 'chk-fn2', ['notes/series', 'core/pipeline', 'layout/footnote-budget', 'layout/dp-planner', 'core/materialize'], 'fx:fn2', { note: 'שתי מערכות הערות בתחתית העמוד: «מקורות» בנפרד מההערות, עם מספור, גופן וקו משלהן. פועל כשההערות בתחתית העמוד' }),
  K('fn2-prefix', 'string', 'מקור:', P.NOTES, 'inp-fn2-prefix', ['notes/series'], 'fx:fn2-prefix', { note: 'הערה שנפתחת במילה זו שייכת למערכת השנייה. המילה אינה מודפסת' }),
  K('fn2-marker-style', 'enum', 'decimal', P.NOTES, 'sel-fn2-marker', ['notes/series'], 'fx:fn2-marker', { enum: ['hebrew', 'hebrew-geresh', 'parenthesis', 'asterisk', 'decimal'], note: 'סימון המערכת השנייה; כדאי שיהיה שונה מהסימון של ההערות' }),
  K('fn2-position', 'enum', 'below-notes', P.NOTES, 'sel-fn2-position', ['notes/series'], 'fx:fn2-position', { enum: ['below-notes', 'above-notes'], note: 'המערכת השנייה מתחת להערות או מעליהן' }),
  K('fn2-run-on', 'bool', true, P.NOTES, 'chk-fn2-run-on', ['notes/series'], 'fx:fn2-run-on', { note: 'המערכת השנייה ברצף: כל מקור בהמשך לקודמו' }),
  K('fn2-separator-rule', 'enum', 'regular', P.NOTES, 'sel-fn2-rule', ['core/materialize'], 'fx:fn2-rule', { enum: ['none', 'regular', 'circles', 'sparkle', 'star', 'diamond', 'symbols-circles', 'symbols-diamonds'], note: 'הקו שמעל המערכת השנייה' }),
  K('fn2-font', 'font', '', P.NOTES, 'sel-fn2-font', ['layout/notes-model', 'core/materialize', 'output/export-api'], 'fx:fn2-font', { note: 'גופן המערכת השנייה; ריק = כמו ההערות' }),
  // **S75 (בקשה 1 — 12.11, הכרעת משתמש) · פורט המנוע המאוחד הושלם (29.11):**
  // body-first (ברירת המחדל, כהכרעת S75) — הגוף ממלא את אזור
  // הטקסט תמיד (פסקה נושאת-הערות אינה נדחקת לעמוד הבא
  // בגלל גודל ההערות); המרזב נכנס בחלל שמתחת לגוף
  // עד תקרה יחסית 50% (או fn-bar-max-height-px חיובי); רצפת התחלות
  // בעמוד הסמן; המשכים זורמים במקביל למילוי הגוף.
  // legacy — שער תקציב-הערות של S74 (נתיב קפוא, ללא שינוי).
  K('fn-placement-mode', 'enum', 'same-page', P.NOTES, 'sel-fn-placement', ['core/pipeline', 'layout/dp-planner'], 'fx:fn-placement', { enum: ['same-page', 'body-first', 'legacy'], note: 'same-page (ברירת המחדל, הכרעת משתמש 17.12.2026) — כמו body-first, וכל הערה נפתחת בעמוד של הסמן שלה. body-first (ברירת המחדל של RED; S75, 29.11) — הגוף ממלא את אזור הטקסט תמיד, המרזב בחלל שמתחת עד תקרה יחסית 50% (fn-bar-max-height-px חיובי גובר), רצפת התחלות בעמוד הסמן, המשכים זורמים במקביל למילוי הגוף. legacy — שער תקציב-הערות של S74 (נתיב קפוא). pipeline מתעד את המנגנון הפעיל באירוע מפורש בכל ריצה.' }),
  // **D-127 (T73-F1, הכרעת משתמש 01.12): הסרת השורה לגמרי** — הפקד chk-endnotes
  // נמחק מקטלוג הפקדים והקישורים (control=null ⇒ אין שורה בלוח, אין רישום ב-bindings);
  // ההגדרה היא **ערך פנימי של המנוע בלבד** — נגזרת תמיד מ-note-placement-mode
  // (derivePlacementFlags, D-39), כפי שקרה בפועל ממילא. אין שינוי עימוד.
  K('endnotes-enabled', 'bool', false, P.NOTES, null, ['layout/endnote-pages'], null, { internal: true, note: 'D-127 (T73-F1): ערך פנימי של המנוע בלבד — אין פקד UI. נגזר תמיד מ‑note-placement-mode (endnotes⇒true; אחרת⇒false — derivePlacementFlags, D-39); קלט ישן true ממופה ל‑mode=endnotes בהגירה (project-io)' }),
  K('endnote-title-text', 'string', '', P.NOTES, 'inp-endnote-title', ['layout/endnote-pages'], 'fx:endnote-title'),
  K('endnote-columns', 'number', 1, P.NOTES, 'sel-en-cols', ['layout/endnote-pages'], 'fx:en-cols', { enum: [1, 2], note: 'S7.1.1: טור אחד או שניים בעמודי הערות' }),
  K('endnote-scope', 'enum', 'chapter', P.NOTES, 'sel-endnote-scope', ['core/pipeline'], 'fx:endnote-scope', { enum: ['book', 'chapter'], note: 'היכן נדפסות הערות הסיום. ברירת המחדל chapter (הכרעת מוטי, 18.12.2026). book: עמודי הערות בסוף הספר, כמו תמיד. chapter: ההערות של כל פרק נדפסות בגוף, מיד אחרי הטקסט שלו ולפני הכותרת הבאה ברמה 0–2. פועל רק כש-note-placement-mode = endnotes' }),
  K('f-note-body-font', 'font', 'אסיסטנט חצי מודגש', P.NOTES, 'sel-fnote-body-font', ['layout/footnote-budget', 'layout/dp-planner', 'layout/notes-model', 'line/line-items', 'output/export-api'], 'fx:fnote-body-font', { note: 'עובי דומה לגוף הספר, לבקשת המשתמש. ב-RED היה «אסיסטנט קל מאוד» (Assistant ExtraLight, S74), שנדפס דק ואפור; הוא נשאר בייבוא הגדרות המקור (legacy-settings-map)' }),
  K('s-note-body-font', 'font', 'Frank Ruhl Libre', P.NOTES, 'sel-snote-body-font', ['layout/side-notes'], 'fx:snote-body-font'),
  // **P1 (29.11 — יישור כותרות-הצד לפי הטור; דרישת משתמש היסטורית, פריסת-על §7.2):**
  // center = ברירת המחדל (G4/RC-4d — זהה-ביטים למצב שקדם להגדרה); column =
  // הערה בשוליים הימניים (עוגן בטור הימני) תיושר שמאלה — לכיוון הטור; בשמאליים —
  // ימינה. ההכרעה במנוע (materialize — מיקומי מילים אבסולוטיים) ומוקרנת ללא
  // חישוב חדש; אין לבלבל עם D-120 (כותרות עליונות).
  K('side-note-align', 'enum', 'center', P.NOTES, 'sel-snote-align', ['core/materialize'], 'fx:snote-align', { enum: ['center', 'column'] }),
  // הגובה של כותרת הצד מול הפסקה שלה. line-box = המיקום של RED המקורי, מעט מעל הפסקה (השער הרשמי מעביר אותו).
  K('side-note-anchor', 'enum', 'top', P.NOTES, 'sel-snote-anchor', ['layout/side-notes'], 'fx:snote-anchor', { enum: ['top', 'middle', 'bottom', 'line-box'], note: 'ראש מול ראש, מרכז מול מרכז או תחתית מול תחתית, לפי האותיות שרואים' }),
  K('side-note-offset-mm', 'number', 0, P.NOTES, 'rng-snote-offset', ['layout/side-notes'], 'fx:snote-offset', { min: -30, max: 30, step: 0.5, note: 'הזזה מנקודת העיגון: מספר חיובי = למטה, שלילי = למעלה' }),
  // **S73 (צבע פר-גופן — הערות):** ברירת מחדל שחורה (בקשת משתמש מפורשת:
  // "ברירת המחדל של כל הגופנים ללא יוצא מן הכלל = שחור"). האפור הקבוע
  // (#404040) של הערות-הצד הוחלף בהגדרה.
  K('f-note-body-color', 'color', '#000000', P.NOTES, 'inp-fnote-body-color', ['core/materialize'], 'fx:fnote-body-color'),
  K('s-note-body-color', 'color', '#000000', P.NOTES, 'inp-snote-body-color', ['output/geometry-projector', 'output/dom-renderer'], 'fx:snote-body-color'),
  K('fn-bar-max-height-px', 'number', 0, P.NOTES, 'rng-fn-bar-max', ['layout/dp-planner'], 'fx:fn-bar-max', { min: 0, max: 1000, note: 'S4.26 (דיווח משתמש 05.11): 0=קיבולת העמוד המלאה (ברירת המחדל — הערה ארוכה ממלאת את העמוד לפני חיתוך); ערך חיובי נחתם לקיבולת' }),
  K('long-footnote-policy', 'enum', 'split', P.NOTES, 'sel-long-fn', ['layout/dp-planner'], 'fx:long-fn', { enum: ['split', 'move-whole', 'reject-to-body'], note: 'REQ-FN-02; split=המשך במרזב העמוד הבא עם סימון המשך; reject-to-body=השבה מלאה לגוף (BRZ-15)' }),

  // ---- איכות עימוד (QUALITY) ----
  K('prevent-widows-top', 'bool', true, P.QUALITY, 'chk-widow-top', ['layout/protections-matrix'], 'fx:widow-top', { note: 'טוגל נפרד לתחילת עמוד (Mapping #4)' }),
  K('prevent-widows-bottom', 'bool', true, P.QUALITY, 'chk-widow-bottom', ['layout/protections-matrix'], 'fx:widow-bottom'),
  K('prevent-orphans-top', 'bool', true, P.QUALITY, 'chk-orphan-top', ['layout/protections-matrix'], 'fx:orphan-top'),
  K('prevent-orphans-bottom', 'bool', true, P.QUALITY, 'chk-orphan-bottom', ['layout/protections-matrix'], 'fx:orphan-bottom'),
  K('widow-strictness', 'enum', 'normal', P.QUALITY, 'sel-widow-strict', ['layout/protections-matrix'], 'fx:widow-strict', { enum: ['relaxed', 'normal', 'strict'] }),
  K('runt-min-width-pct', 'number', 20, P.QUALITY, 'rng-runt-min', ['typography/protectors'], 'fx:runt-min', { min: 20, max: 80 }),
  K('balance-chapter-end', 'enum', 'balance', P.QUALITY, 'sel-balance-chapter', ['layout/balancing', 'core/pipeline'], 'fx:balance-chapter', { enum: ['balance', 'stretch', 'natural'], note: 'REQUIRE: מנגנון מלא (שוחזר מ‑Green, REQ-BAL-03); נצרך בפועל ב‑pipeline בסוף כל חלק' }),
  K('allow-terminal-residual-fallback', 'bool', true, P.QUALITY, 'chk-terminal-residual', ['layout/dp-planner'], 'fx:terminal-residual', { note: 'שוחזר מ‑Green (REQ-BAL-04)' }),
  // הטורים שמעל כותרת רחבה באמצע העמוד (כותרת 3) נגמרים באותו גובה
  K('image-text-gap-px', 'number', 10, P.TYPO, 'rng-image-text-gap', ['line/line-model'], 'fx:image-text-gap', { min: 0, max: 40, note: 'הרווח בין תמונה לבין הטקסט שלצידה, בצד הפסקה ובאמצע הטור' }),
  K('band-balance', 'bool', true, P.QUALITY, 'chk-band-balance', ['layout/dp-planner'], 'fx:band-balance', { note: 'פסקה בטור הקצר נפתחת לעוד שורה ברווחי מילים, או שהשורות מתרווחות ומצטופפות בגבולות המותרים; גובה העמוד אינו משתנה' }),
  K('imbalance-max-delta-px', 'number', 5, P.QUALITY, 'rng-imbalance-max', ['layout/balancing'], 'fx:imbalance-max'),
  // **M2 (13.12 — איזון שאריות, D-196):** סולם אחד לשארית סוף פרק ולשארית מעל פס
  // טור אחד: זיהוי → הידוק → הרחבה → איזון במקום → אבחון מוצהר. ברירת המחדל
  // 'off' בקומיט הראשון (V-3 זהה); ההעברה ל-'tighten-then-loosen' בקומיט השני
  // לאחר V-7 ואישור המשתמש.
  K('residual-balance-mode', 'enum', 'tighten-then-loosen', P.QUALITY, 'sel-residual-mode', ['layout/dp-planner'], 'fx:residual-mode', { enum: ['tighten-then-loosen', 'loosen-only', 'tighten-only', 'balance-only', 'off'], note: 'D-196 (13.12): סולם איזון שאריות — tighten-then-loosen (ברירת המחדל, אושרה 13.12), loosen-only, tighten-only, balance-only, off (כמו היום).' }),
  K('residual-min-lines', 'number', 4, P.QUALITY, 'rng-residual-min-lines', ['layout/dp-planner'], 'fx:residual-min-lines', { min: 2, max: 8, note: 'D-196: שארית = פחות מ-this שורות בשני הטורים יחד, או טור ריק.' }),
  K('residual-max-tighten', 'number', 0.95, P.QUALITY, 'rng-residual-max-tighten', ['layout/dp-planner'], 'fx:residual-tighten', { min: 0.9, max: 1, note: 'D-196: הידוק אנכי מקסימלי (aqStretch) בעמוד הקודם.' }),
  K('residual-max-stretch', 'number', 1.05, P.QUALITY, 'rng-residual-max-stretch', ['layout/dp-planner'], 'fx:residual-stretch', { min: 1, max: 1.08, note: 'D-196: מתיחה מקסימלית (aqStretch) בעמוד הקודם בדחיפה קדימה.' }),
  K('residual-scope-chapter-end', 'bool', true, P.QUALITY, 'chk-residual-scope-chapter-end', ['layout/dp-planner'], 'fx:residual-scope-chapter', { note: 'D-196: הפעלת הסולם בסוף פרק (לפני H0/H2).' }),
  K('residual-scope-before-band', 'bool', true, P.QUALITY, 'chk-residual-scope-before-band', ['layout/dp-planner'], 'fx:residual-scope-band', { note: 'D-196: הפעלת הסולם מעל פס טור אחד (H3 באמצע עמוד).' }),
  K('aq-enabled', 'bool', true, P.QUALITY, 'chk-aq', ['layout/balancing', 'core/pipeline'], 'fx:aq-on', { note: 'AutoQuality מ‑Gold — שלוש שכבות יחד (REQ-BAL-06); נקרא בפועל מהpipeline (תיקון P1-1)' }),
  // **D-10 / X-07 (V2 סתירה):** פרופיל איזון — ברירת המחדל current = מפתחות aq-*
  // כפי שהם (הטווחים השמרניים של היום: מילים 95–105, אותיות 97–103).
  // spec-85-120 = טווחי המפרט (R-04/R-05). נצרך ב-stageBounds (balancing) — מקור גבולות אחד.
  K('balance-profile', 'enum', 'current', P.QUALITY, 'sel-balance-profile', ['layout/balancing', 'ui/app-shell'], 'fx:balance-profile', { enum: ['current', 'spec-85-120', 'custom'], note: 'D-10 / X-07: פרופיל טווחי האיזון. current = מפתחות aq-* כמו היום (95–105/97–103); spec-85-120 = טווחי המפרט — מילים 85–120%, אותיות 98–102%, כותרות 80–150% (חירום 125% ממומש בהכלה הקיימת: clamp+כיווץ); custom = מפתחות aq-* כפי שהוגדרו ידנית' }),
  K('aq-word-spacing-min', 'number', 0.95, P.QUALITY, 'rng-aq-ws-min', ['layout/balancing'], 'fx:aq-ws-min', { min: 0.8, max: 1 }),
  K('aq-word-spacing-max', 'number', 1.05, P.QUALITY, 'rng-aq-ws-max', ['layout/balancing'], 'fx:aq-ws-max', { min: 1, max: 1.2 }),
  K('aq-letter-spacing-min', 'number', 0.97, P.QUALITY, null, ['layout/balancing'], null, { internal: true, note: 'D-173: מוסתר בלוח — מסלול AQ הרב-שכבתי אינו פעיל בפרופיל IMUD המאוחד (balancing.js:389); נשמר לתאימות ייבוא' }),
  K('aq-letter-spacing-max', 'number', 1.03, P.QUALITY, null, ['layout/balancing'], null, { internal: true, note: 'D-173: מוסתר בלוח — מסלול AQ הרב-שכבתי אינו פעיל בפרופיל IMUD המאוחד; נשמר לתאימות ייבוא' }),
  K('aq-heading-spacing-min', 'number', 0.95, P.QUALITY, null, ['layout/balancing'], null, { internal: true, note: 'D-173: מוסתר בלוח — מסלול AQ הרב-שכבתי אינו פעיל בפרופיל IMUD המאוחד; נשמר לתאימות ייבוא' }),
  K('aq-heading-spacing-max', 'number', 1.05, P.QUALITY, null, ['layout/balancing'], null, { internal: true, note: 'D-173: מוסתר בלוח — מסלול AQ הרב-שכבתי אינו פעיל בפרופיל IMUD המאוחד; נשמר לתאימות ייבוא' }),
  K('aq-shared-load', 'bool', true, P.QUALITY, null, ['layout/balancing'], null, { internal: true, note: 'D-173: מוסתר בלוח — מסלול AQ הרב-שכבתי אינו פעיל בפרופיל IMUD המאוחד; נשמר לתאימות ייבוא' }),
  K('aq-stretch-to-bottom', 'bool', true, P.QUALITY, 'chk-aq-stretch', ['layout/balancing'], 'fx:aq-stretch', { note: 'מתיחת זנב הטור עד תחתית העמוד (REQ-BAL-07)' }),
  K('aq-overshoot-clamp-px', 'number', 20, P.QUALITY, null, ['layout/balancing'], null, { internal: true, min: 0, max: 60, note: 'D-173: מוסתר בלוח — מסלול AQ הרב-שכבתי אינו פעיל בפרופיל IMUD המאוחד; נשמר לתאימות ייבוא' }),
  K('aq-compress-first', 'bool', true, P.QUALITY, 'chk-aq-compress', ['layout/balancing'], 'fx:aq-compress', { note: 'כיווץ בטיחות כשטור חורג מהקיבולת (balancing.js:438)' }),

  // ---- עיטורים (ORNAMENTS) ---- **S8 (D-54): מפתחות העיטורים חוזרים עם מנגנון חי + בדיקת אפקט**
  // (D-45 הסיר אותם עד שיהיה מנגנום; כעת כל אחד נצרך בפועל בפאס העיטורים L5).
  K('ornaments-as-font', 'bool', false, P.ORNAMENTS, 'chk-ornaments-as-font', ['decoration/ornament-font', 'core/materialize', 'output/export-api'], 'fx:orn-font', { note: 'העיטורים נכתבים כתווים בגופן אחד (ornaments.ttf) במקום SVG; שערים עם גוונים ומעברי צבע נשארים SVG' }),
  K('h2-orn-scope', 'enum', 'both', P.ORNAMENTS, 'sel-h2-orn-scope', ['decoration/ornament-fit'], 'fx:h2-orn-scope', { enum: ['none', 'sign', 'title', 'both'], note: 'REQ-ORN-02: סימן בלבד / כותרת בלבד / שניהם / כלום. **S4.6 (ביקורת 3):** none נוסף — במקור IMUD h2-title-orn-mode=none היה מומר ל-both (היפוך הגדרת המשתמש); ornament-fit כבר תומך (scope-off)' }),
  K('h2-orn-top', 'enum', 'none', P.ORNAMENTS, 'sel-h2-orn-top', ['decoration/ornament-fit'], 'fx:h2-orn-top', { enum: ['none', 'pyramid', 'lance', 'shoshanta', 'scroll', 'image'], note: 'עיטור עליון לסימן (V4: מצבים עצמאיים). עיטורים מעוצבים מהמקור (302 עיצובים) — בפאנל "ספריית העיצובים של המקור"' }),
  K('h2-orn-bottom', 'enum', 'none', P.ORNAMENTS, 'sel-h2-orn-bottom', ['decoration/ornament-fit'], 'fx:h2-orn-bottom', { enum: ['none', 'pyramid', 'lance', 'shoshanta', 'scroll', 'image'], note: 'עיטור תחתון לסימן. עיטורים מעוצבים מהמקור — בפאנל "ספריית העיצובים של המקור"' }),
  K('h2-orn-side', 'enum', 'none', P.ORNAMENTS, 'sel-h2-orn-side', ['decoration/ornament-fit'], 'fx:h2-orn-side', { enum: ['none', 'pyramid', 'lance', 'shoshanta', 'scroll', 'image'], note: 'עיטור צדדי לכותרת (V4)' }),
  K('h2-orn-fit-to-text', 'bool', false, P.ORNAMENTS, 'chk-h2-orn-fit', ['decoration/ornament-fit'], 'fx:h2-orn-fit', { note: 'REQ-ORN-01: התאמת רוחב לטקסט במדידת JS — CSS fit-content נכשל (V3/V4); המידות נקבעות בהזמנת הפריסה (F-08)' }),
  K('h3-side-orn', 'enum', 'none', P.ORNAMENTS, 'sel-h3-side-orn', ['decoration/ornament-plan'], 'fx:h3-side-orn', { enum: ['none', 'pyramid', 'lance', 'shoshanta', 'scroll'], note: 'REQ-ORN-01: עיטורי צד H3 — התאמת גובה לשורה' }),
  K('h3-side-orn-height-em', 'number', 1, P.ORNAMENTS, 'rng-h3-side-orn-h', ['decoration/ornament-plan'], 'fx:h3-side-orn-h', { min: 0.5, max: 2, step: 0.1, note: 'גובה ב־em; מקור שליטה יחיד — אין !important מול inline (F-09)' }),
  K('chapter-end-ornament', 'enum', 'none', P.ORNAMENTS, 'sel-chapter-end-orn', ['decoration/ornament-plan'], 'fx:chapter-end-orn', { enum: ['none', 'pyramid', 'lance', 'shoshanta', 'scroll', 'image'], note: 'REQ-ORN-03: פירמידת וילנא/רומח/שושנתא/סלסול/תמונה — צמוד לסוף הטקסט ובמרכז העמוד; אין מקום בסוף העמוד — בלי עיטור. עיטורי סיום מעוצבים מהמקור — בפאנל "ספריית העיצובים של המקור"' }),
  K('chapter-end-ornament-w-em', 'number', 4, P.ORNAMENTS, 'rng-chapter-end-w', ['decoration/ornament-plan'], 'fx:chapter-end-w', { min: 1, max: 12 }),
  K('chapter-end-ornament-h-em', 'number', 1.2, P.ORNAMENTS, 'rng-chapter-end-h', ['decoration/ornament-plan'], 'fx:chapter-end-h', { min: 0.3, max: 4 }),
  K('heading-dividers-h3-h6', 'bool', false, P.ORNAMENTS, 'chk-hdr-dividers', ['decoration/dividers', 'decoration/ornament-plan'], 'fx:hdr-dividers', { note: 'REQ-ORN-04: fits() נמדד בכל אתרי ההוספה; בלי עיטור בראש טור/עמוד ריק; rollback-aware (Orange)' }),
  K('shaar-main-divider', 'enum', 'none', P.ORNAMENTS, 'sel-shaar-main-div', ['decoration/dividers'], 'fx:shaar-main-div', { enum: ['none', 'thin', 'dashed', 'double'], note: 'REQ-ORN-04: קו מפריד בשער ראשי (PT-01)' }),
  K('shaar-sub-divider', 'enum', 'none', P.ORNAMENTS, 'sel-shaar-sub-div', ['decoration/dividers'], 'fx:shaar-sub-div', { enum: ['none', 'thin', 'dashed', 'double'], note: 'REQ-ORN-04: קו מפריד בשער משנה (PT-02)' }),

  // ---- TOC ----
  // **S9 (D-62):** מיומנות מספור TOC מלאה (Orange eb21383 — 4 מפתחות; הרביעי כבר קיים):
  // count = מספור שורות תוכן־העניינים עצמן; show = האם עמודי התוכן מציגים גיליון משלהם (כשנספרים).
  K('toc-general-enabled', 'bool', true, P.TOC, 'chk-toc-general', ['decoration/toc-builder'], 'fx:toc-gen'),
  // **D-107 (9b.2):** תוכן כללי ומפורט פעילים בברירת המחדל; כללי = רמות 1–6,
  // מפורט = 2–6, רמה 7 מוסתרת בשניהם; inline grouping כבוי בכל הרמות.
  K('toc-general-style', 'enum', 'classic', P.TOC, 'sel-toc-general-style', ['decoration/toc-styles'], 'fx:toc-gen-style', { enum: ['classic', 'dotted', 'columns', 'numbers'], note: 'classic = הסגנון המקורי; בשאר הסגנונות כל כותרת היא שורה' }),
  K('toc-detail-style', 'enum', 'classic', P.TOC, 'sel-toc-detail-style', ['decoration/toc-styles'], 'fx:toc-det-style', { enum: ['classic', 'dotted', 'columns', 'numbers'] }),
  K('toc-extended-enabled', 'bool', false, P.TOC, 'chk-toc-extended', ['decoration/toc-styles'], 'fx:toc-ext', { note: 'תוכן נוסף, אחרי הכללי: כל סימן עם תקציר מתחתיו' }),
  K('toc-summary-size-pt', 'number', 10, P.TOC, 'rng-toc-summary-size', ['decoration/toc-styles'], 'fx:toc-summary-size', { min: 7, max: 16, step: 0.5 }),
  K('toc-detail-enabled', 'bool', true, P.TOC, 'chk-toc-detail', ['decoration/toc-builder'], 'fx:toc-det'),
  K('general-toc-count-numbering', 'bool', true, P.TOC, 'chk-toc-count', ['decoration/toc-builder'], 'fx:toc-count', { note: 'שוחזר מ‑V1/V2 (REQ-HDR-03/HDR-05)' }),
  K('detailed-toc-count-numbering', 'bool', true, P.TOC, 'chk-dtoc-count', ['decoration/toc-builder'], 'fx:dtoc-count', { note: 'S9: מספור שורות בתוכן־עניינים המפורט (Orange eb21383 — הושלם)' }),
  K('general-toc-show-numbering', 'bool', true, P.TOC, 'chk-gtoc-show', ['decoration/toc-builder'], 'fx:gtoc-show', { note: 'S9: עמודי תוכן־עניינים כלליים מציגים גיליון כשהם נספרים (count-toc-pages=true)' }),
  K('toc-count-row-numbers', 'bool', false, P.TOC, 'chk-toc-row-nums', ['decoration/toc-builder'], 'fx:toc-row-nums', { note: 'Iteration-003: מספור סידורי לשורות התוכן — כבוי כמו המקור (המקור מציג תווית גימטריה בלבד; count-numbering של המקור = מניית עמודים)' }),
  K('detailed-toc-show-numbering', 'bool', true, P.TOC, 'chk-dtoc-show', ['decoration/toc-builder'], 'fx:dtoc-show', { note: 'S9: עמודי תוכן־עניינים מפורטים מציגים גיליון כשהם נספרים' }),
  // **D-117 (29.11, הוראת משתמש מפורשת — תצוגת ה-TOC כמו "דוגמא לתוכן עניינים.pdf"):**
  // רמות 3–6 זורמות אינליין מתחת לכותרת ההורה («כותרת – עמוד» מופרדות במקצוע)
  // — כמו הייחוס. רמות 1–2 (חלק/פרק) שומרות שורה משלהן. רמה 7 מוסתרת.
  ...[1, 2, 3, 4, 5, 6, 7].flatMap(lvl => [
    K(`toc-level-${lvl}-show`, 'bool', lvl <= 6, P.TOC, lvl === 7 ? null : `chk-toc-l${lvl}`, ['decoration/toc-builder'], lvl === 7 ? null : `fx:toc-l${lvl}`, lvl === 7 ? { internal: true, note: 'D-173: מוסתר בלוח — תוכן-עניינים כללי 1–6 ומפורט 2–6 (רמה 7 מסוננת תמידית); נשמר לתאימות ייבוא' } : {}),
    K(`toc-level-${lvl}-inline`, 'bool', lvl >= 3 && lvl <= 6, P.TOC, lvl === 7 ? null : `chk-toc-l${lvl}-inline`, ['decoration/toc-builder'], lvl === 7 ? null : `fx:toc-l${lvl}-inline`, lvl === 7 ? { internal: true, note: 'D-173: מוסתר בלוח — רמה 7 מסוננת תמידית מתוכן העניינים; נשמר לתאימות ייבוא' } : {}),
    // **C-09 / D-131:** גודל שורת התוכן לפי רמה (s-gtoc-N / s-dtoc-N של המקור) — עד כאן מ-_imudRaw בלבד
    K(`toc-general-level-${lvl}-size-pt`, 'number', [12, 11, 10.5, 10.5, 10.5, 10.5, 8.8][lvl - 1], P.TOC, lvl === 7 ? null : `rng-gtoc-l${lvl}-size`, ['decoration/toc-builder', 'layout/dp-planner'], lvl === 7 ? null : `fx:gtoc-l${lvl}-size`, { min: 6, max: 24, ...(lvl === 7 ? { internal: true, note: 'D-173: מוסתר בלוח — תוכן כללי כולל רמות 1–6 בלבד; נשמר לתאימות ייבוא' } : {}) }),
    K(`toc-detail-level-${lvl}-size-pt`, 'number', [12, 11, 10.5, 10.5, 10.5, 10.5, 8.8][lvl - 1], P.TOC, (lvl === 1 || lvl === 7) ? null : `rng-dtoc-l${lvl}-size`, ['decoration/toc-builder', 'layout/dp-planner'], (lvl === 1 || lvl === 7) ? null : `fx:dtoc-l${lvl}-size`, { min: 6, max: 24, ...((lvl === 1 || lvl === 7) ? { internal: true, note: `D-173: מוסתר בלוח — תוכן מפורט כולל רמות 2–6 בלבד (רמה ${lvl} מסוננת); נשמר לתאימות ייבוא` } : {}) }),
    // **D-11 (T-5):** גופן שורת התוכן לכל רמה — הגדרה נפרדת מגופן הכותרת. ריק = ירושה
    // מכוונת (D-119) מ-heading-N-font, כמו היום ⇒ ברירת המחדל זהה-פלט. נצרך דרך
    // tocLevelFamily (decoration/toc-builder) — מקור יחיד לבונה ולמחתים.
    K(`toc-general-level-${lvl}-font`, 'font', '', P.TOC, lvl === 7 ? null : `sel-gtoc-l${lvl}-font`, ['decoration/toc-builder'], lvl === 7 ? null : `fx:gtoc-l${lvl}-font`, { ...(lvl === 7 ? { internal: true } : {}), note: lvl === 7 ? 'D-173: מוסתר בלוח — תוכן כללי כולל רמות 1–6 בלבד; נשמר לתאימות ייבוא' : `D-11 / T-5: ריק = גופן הכותרת ברמה ${lvl} (heading-${lvl}-font), כמו היום` }),
    K(`toc-detail-level-${lvl}-font`, 'font', '', P.TOC, (lvl === 1 || lvl === 7) ? null : `sel-dtoc-l${lvl}-font`, ['decoration/toc-builder'], (lvl === 1 || lvl === 7) ? null : `fx:dtoc-l${lvl}-font`, { ...((lvl === 1 || lvl === 7) ? { internal: true } : {}), note: (lvl === 1 || lvl === 7) ? `D-173: מוסתר בלוח — תוכן מפורט כולל רמות 2–6 בלבד (רמה ${lvl} מסוננת); נשמר לתאימות ייבוא` : `D-11 / T-5: ריק = גופן הכותרת ברמה ${lvl} (heading-${lvl}-font), כמו היום` }),
  ]),
  // ---- מפתחות בסוף הספר ---- כבויים כברירת מחדל; נבנים אחרי כל העמודים ואינם מזיזים דבר
  K('index-sources-enabled', 'bool', false, P.TOC, 'chk-index-sources', ['index/book-index'], 'fx:index-sources', { note: 'מפתח מקורות בסוף הספר: תנ״ך, משנה, ש״ס, רמב״ם ושולחן ערוך, בסדר הספרים. דף בלי שם מסכת אינו נרשם' }),
  K('index-subjects-enabled', 'bool', false, P.TOC, 'chk-index-subjects', ['index/book-index'], 'fx:index-subjects', { note: 'מפתח עניינים בסוף הספר לפי א״ב: כותרות הספר והערכים שנרשמו' }),
  K('index-subjects-headings', 'enum', 'h2', P.TOC, 'sel-index-headings', ['index/book-index'], 'fx:index-headings', { enum: ['none', 'h2', 'h3', 'h2-h3'], note: 'אילו כותרות נכנסות למפתח העניינים' }),
  K('index-subjects-terms', 'string', '', P.TOC, 'inp-index-terms', ['index/book-index'], 'fx:index-terms', { multiline: true, note: 'ערך בכל שורה. צורות נוספות אחרי סימן שווה, למשל: מוקצה = מוקצות, המוקצים' }),
  K('index-columns', 'number', 2, P.TOC, 'rng-index-columns', ['index/book-index'], 'fx:index-columns', { min: 1, max: 3, step: 1 }),
  K('index-size-pt', 'number', 10.5, P.TOC, 'rng-index-size', ['index/book-index'], 'fx:index-size', { min: 6, max: 18 }),
  K('index-font', 'font', '', P.TOC, 'sel-index-font', ['index/book-index'], 'fx:index-font', { note: 'ריק = הגופן של רמה 3 בתוכן העניינים' }),

  // **D-11 (T-5) + D-154:** סגנון כותרת עמודי התוכן («תוכן עניינים כללי/מפורט») — «כמו H2»
  // כברירת מחדל: גופן ריק = גופן ה-H2, ‏17pt.
  // aligned = כל השורות בין שני גבולות וחלק ארוך נמשך לעמוד הבא; stair = הפריסה של RED המקורי
  K('toc-layout', 'enum', 'aligned', P.TOC, 'sel-toc-layout', ['decoration/toc-flow', 'decoration/toc-builder', 'layout/structural-stamps'], 'fx:toc-layout', { enum: ['aligned', 'stair'], note: 'פריסת הסגנון המקורי (classic) של תוכן העניינים' }),
  K('toc-number-font', 'font', '', P.TOC, 'sel-toc-number-font', ['decoration/toc-flow'], 'fx:toc-number-font', { note: 'הגופן של מספרי העמודים בתוכן העניינים; ריק = כמו השורה' }),
  K('toc-number-color', 'color', '#707070', P.TOC, 'inp-toc-number-color', ['decoration/toc-flow'], 'fx:toc-number-color', { note: 'הצבע של מספרי העמודים בתוכן העניינים; ריק = כמו הטקסט' }),
  K('toc-title-font', 'font', '', P.TOC, 'sel-toc-title-font', ['decoration/toc-builder'], 'fx:toc-title-font', { note: 'D-11 / D-154: ריק = כמו H2 (heading-2-font). עד D-154 — גופן הגוף' }),
  K('toc-title-size-pt', 'number', 17, P.TOC, 'rng-toc-title-size', ['decoration/toc-builder'], 'fx:toc-title-size', { min: 8, max: 48, note: 'D-11 / D-154: גודל כותרת עמודי התוכן (pt); 17 = גודל ה-H2' }),

  // ---- שערים/נושאים (THEMES) ---- **S8 (D-54): ערכות נושא חיות — הפעלה מלאה (F-10 נעול)**
  K('background-color', 'color', '#ffffff', P.THEMES, 'inp-bg-color', ['output/dom-renderer'], 'fx:bg-color'),
  K('background-opacity', 'number', 1, P.THEMES, 'rng-bg-opacity', ['output/dom-renderer'], 'fx:bg-opacity', { min: 0, max: 1, step: 0.05, note: 'נצרך בפועל: rgba() על background-color (תיקון P0-5 — בעבר נכתב לתכונת CSS בלתי קיימת)' }),
  K('theme-set-id', 'string', 'default', P.THEMES, 'sel-theme-set', ['decoration/page-decorations', 'decoration/shaar-pages'], 'fx:theme-set', { note: 'REQ-ORN-06: הפעלת ערכה מפעילה את שלושת השערים (F-10) דרך theme-sets.activateThemeSet' }),
  K('imud-theme-set', 'number', 40, P.THEMES, 'rng-imud-theme-set', ['ui/browser-entry'], 'fx:imud-theme-set', { min: 0, max: 99, note: 'C-09/D-131: מספר ערכת השערים שנטענת בעלייה (active-theme-select של המקור = json_theme_40). 0 = בלי ערכה. עד כאן נקרא מ-_imudRaw בייבוא שבכל עלייה' }),
  K('show-shaar-sub', 'bool', true, P.THEMES, null, ['decoration/shaar-pages', 'decoration/theme-sets'], null, { internal: true, note: 'D-173: מוסתר בלוח — כפיל של shaar-sub-enabled (קצר-מעגל ב-shaar-pages.js:45); נשמר לתאימות ייבוא' }),
  K('shaar-main-image', 'string', '', P.THEMES, 'inp-shaar-main-img', ['decoration/page-decorations', 'decoration/shaar-pages'], 'fx:shaar-main-img'),
  K('shaar-sub-image', 'string', '', P.THEMES, 'inp-shaar-sub-img', ['decoration/page-decorations'], 'fx:shaar-sub-img'),
  K('shaar-back-enabled', 'bool', true, P.THEMES, 'chk-shaar-back', ['decoration/page-decorations', 'decoration/shaar-pages'], 'fx:shaar-back', { note: 'PT-03: 4 מקטעים עצמאיים; כיבוי ראשי מבטל את כולם' }),
  // REQ-ORN-08: פאנל רקעים מוזג לתוך נושאים — 3 סוגי עמודים + color/texture/image + insets מ"מ
  K('background-page-type', 'enum', 'regular', P.THEMES, 'sel-bg-page-type', ['decoration/page-decorations', 'layout/structural-stamps'], 'fx:bg-page-type', { enum: ['regular', 'preface-open', 'sign-open'], note: 'REQ-ORN-08: מחלקת העמוד שעליה חל הרקע. W-8 (29.11): מחובר למנוע המאוחד דרך stampPageBackgrounds → PageModel → DOM/HTML/PDF' }),
  K('background-image', 'string', '', P.THEMES, 'inp-bg-image', ['decoration/page-decorations', 'layout/structural-stamps'], 'fx:bg-image', { note: 'REQ-ORN-08: תמונת רקע (data-URI / הפנית imud: / URL). W-8 (29.11): עיטור page-background ב-PageModel — מוצג ב-DOM וב-HTML ומוטמע ל-PDF כרסטר JPEG (svg-raster)' }),
  K('background-texture', 'string', '', P.THEMES, 'inp-bg-texture', ['decoration/page-decorations', 'layout/structural-stamps'], 'fx:bg-texture', { note: 'REQ-ORN-08: טקסטורת רקע מעל תמונת הרקע. W-8 (29.11): עיטור page-texture ב-PageModel — אותם שלושה יעדים' }),
  K('background-inset-mm', 'number', 0, P.THEMES, 'rng-bg-inset', ['decoration/page-decorations', 'layout/structural-stamps'], 'fx:bg-inset', { min: 0, max: 30, note: 'REQ-ORN-08: שקיעת הרקע מכל שולי העמוד (מ״מ→px בתכנון). W-8 (29.11): נכנס לגיאומטריית עיטור הרקע ב-PageModel' }),
  // **D-13 (G-4 / R-33 / פניות V20): רקע לפי 6 תפקידי עמוד × 4 מצבים (ללא/צבע/מרקם/תמונה
  // עם שקיפות).** ברירת המחדל none בכולם = הפלט של היום. מקור השמות: cbg-<role>-* של
  // המקור (regular/h0Open/h2Open — ממופה בייבוא); תפקידי תוכן-העניינים חדשים (V20).
  // צרכן יחיד: stampPageBackgrounds (structural-stamps) — החלטת התפקיד ב-page-decorations.
  K('page-bg-regular-mode', 'enum', 'none', P.THEMES, 'sel-pbg-regular-mode', ['layout/structural-stamps'], 'fx:pbg-regular-mode', { enum: ['none', 'color', 'texture', 'image'], note: 'D-13: רקע «טקסט רגיל» — מצב (ללא/צבע/מרקם/תמונה)' }),
  K('page-bg-regular-color', 'color', '#f4f1e8', P.THEMES, 'inp-pbg-regular-color', ['layout/structural-stamps'], 'fx:pbg-regular-color', { note: 'D-13: רקע «טקסט רגיל» — צבע (במצב color)' }),
  K('page-bg-regular-image', 'string', '', P.THEMES, 'inp-pbg-regular-image', ['layout/structural-stamps'], 'fx:pbg-regular-image', { note: 'D-13: רקע «טקסט רגיל» — נכס תמונה/מרקם (data-URI / imud: / URL)' }),
  K('page-bg-regular-opacity', 'number', 15, P.THEMES, 'rng-pbg-regular-opacity', ['layout/structural-stamps'], 'fx:pbg-regular-opacity', { min: 0, max: 100, note: 'D-13: רקע «טקסט רגיל» — אטימות באחוזים (100=אטום; כמקור cbg)' }),
  K('page-bg-toc-first-mode', 'enum', 'none', P.THEMES, 'sel-pbg-toc-first-mode', ['layout/structural-stamps'], 'fx:pbg-toc-first-mode', { enum: ['none', 'color', 'texture', 'image'], note: 'D-13: רקע «תוכן עניינים — עמוד ראשון» — מצב (ללא/צבע/מרקם/תמונה)' }),
  K('page-bg-toc-first-color', 'color', '#f4f1e8', P.THEMES, 'inp-pbg-toc-first-color', ['layout/structural-stamps'], 'fx:pbg-toc-first-color', { note: 'D-13: רקע «תוכן עניינים — עמוד ראשון» — צבע (במצב color)' }),
  K('page-bg-toc-first-image', 'string', '', P.THEMES, 'inp-pbg-toc-first-image', ['layout/structural-stamps'], 'fx:pbg-toc-first-image', { note: 'D-13: רקע «תוכן עניינים — עמוד ראשון» — נכס תמונה/מרקם (data-URI / imud: / URL)' }),
  K('page-bg-toc-first-opacity', 'number', 15, P.THEMES, 'rng-pbg-toc-first-opacity', ['layout/structural-stamps'], 'fx:pbg-toc-first-opacity', { min: 0, max: 100, note: 'D-13: רקע «תוכן עניינים — עמוד ראשון» — אטימות באחוזים (100=אטום; כמקור cbg)' }),
  K('page-bg-toc-last-mode', 'enum', 'none', P.THEMES, 'sel-pbg-toc-last-mode', ['layout/structural-stamps'], 'fx:pbg-toc-last-mode', { enum: ['none', 'color', 'texture', 'image'], note: 'D-13: רקע «תוכן עניינים — עמוד אחרון» — מצב (ללא/צבע/מרקם/תמונה)' }),
  K('page-bg-toc-last-color', 'color', '#f4f1e8', P.THEMES, 'inp-pbg-toc-last-color', ['layout/structural-stamps'], 'fx:pbg-toc-last-color', { note: 'D-13: רקע «תוכן עניינים — עמוד אחרון» — צבע (במצב color)' }),
  K('page-bg-toc-last-image', 'string', '', P.THEMES, 'inp-pbg-toc-last-image', ['layout/structural-stamps'], 'fx:pbg-toc-last-image', { note: 'D-13: רקע «תוכן עניינים — עמוד אחרון» — נכס תמונה/מרקם (data-URI / imud: / URL)' }),
  K('page-bg-toc-last-opacity', 'number', 15, P.THEMES, 'rng-pbg-toc-last-opacity', ['layout/structural-stamps'], 'fx:pbg-toc-last-opacity', { min: 0, max: 100, note: 'D-13: רקע «תוכן עניינים — עמוד אחרון» — אטימות באחוזים (100=אטום; כמקור cbg)' }),
  K('page-bg-toc-regular-mode', 'enum', 'none', P.THEMES, 'sel-pbg-toc-regular-mode', ['layout/structural-stamps'], 'fx:pbg-toc-regular-mode', { enum: ['none', 'color', 'texture', 'image'], note: 'D-13: רקע «תוכן עניינים — עמוד רגיל» — מצב (ללא/צבע/מרקם/תמונה)' }),
  K('page-bg-toc-regular-color', 'color', '#f4f1e8', P.THEMES, 'inp-pbg-toc-regular-color', ['layout/structural-stamps'], 'fx:pbg-toc-regular-color', { note: 'D-13: רקע «תוכן עניינים — עמוד רגיל» — צבע (במצב color)' }),
  K('page-bg-toc-regular-image', 'string', '', P.THEMES, 'inp-pbg-toc-regular-image', ['layout/structural-stamps'], 'fx:pbg-toc-regular-image', { note: 'D-13: רקע «תוכן עניינים — עמוד רגיל» — נכס תמונה/מרקם (data-URI / imud: / URL)' }),
  K('page-bg-toc-regular-opacity', 'number', 15, P.THEMES, 'rng-pbg-toc-regular-opacity', ['layout/structural-stamps'], 'fx:pbg-toc-regular-opacity', { min: 0, max: 100, note: 'D-13: רקע «תוכן עניינים — עמוד רגיל» — אטימות באחוזים (100=אטום; כמקור cbg)' }),
  K('page-bg-h0-open-mode', 'enum', 'none', P.THEMES, 'sel-pbg-h0-open-mode', ['layout/structural-stamps'], 'fx:pbg-h0-open-mode', { enum: ['none', 'color', 'texture', 'image'], note: 'D-13: רקע «פתיחת H0 (הקדמה)» — מצב (ללא/צבע/מרקם/תמונה)' }),
  K('page-bg-h0-open-color', 'color', '#f4f1e8', P.THEMES, 'inp-pbg-h0-open-color', ['layout/structural-stamps'], 'fx:pbg-h0-open-color', { note: 'D-13: רקע «פתיחת H0 (הקדמה)» — צבע (במצב color)' }),
  K('page-bg-h0-open-image', 'string', '', P.THEMES, 'inp-pbg-h0-open-image', ['layout/structural-stamps'], 'fx:pbg-h0-open-image', { note: 'D-13: רקע «פתיחת H0 (הקדמה)» — נכס תמונה/מרקם (data-URI / imud: / URL)' }),
  K('page-bg-h0-open-opacity', 'number', 15, P.THEMES, 'rng-pbg-h0-open-opacity', ['layout/structural-stamps'], 'fx:pbg-h0-open-opacity', { min: 0, max: 100, note: 'D-13: רקע «פתיחת H0 (הקדמה)» — אטימות באחוזים (100=אטום; כמקור cbg)' }),
  K('page-bg-h2-open-mode', 'enum', 'none', P.THEMES, 'sel-pbg-h2-open-mode', ['layout/structural-stamps'], 'fx:pbg-h2-open-mode', { enum: ['none', 'color', 'texture', 'image'], note: 'D-13: רקע «פתיחת H2 (סימן)» — מצב (ללא/צבע/מרקם/תמונה)' }),
  K('page-bg-h2-open-color', 'color', '#f4f1e8', P.THEMES, 'inp-pbg-h2-open-color', ['layout/structural-stamps'], 'fx:pbg-h2-open-color', { note: 'D-13: רקע «פתיחת H2 (סימן)» — צבע (במצב color)' }),
  K('page-bg-h2-open-image', 'string', '', P.THEMES, 'inp-pbg-h2-open-image', ['layout/structural-stamps'], 'fx:pbg-h2-open-image', { note: 'D-13: רקע «פתיחת H2 (סימן)» — נכס תמונה/מרקם (data-URI / imud: / URL)' }),
  K('page-bg-h2-open-opacity', 'number', 15, P.THEMES, 'rng-pbg-h2-open-opacity', ['layout/structural-stamps'], 'fx:pbg-h2-open-opacity', { min: 0, max: 100, note: 'D-13: רקע «פתיחת H2 (סימן)» — אטימות באחוזים (100=אטום; כמקור cbg)' }),

  // ---- נכסי הפרויקט המקורי IMUD_TORANI (03.11, EXT-14 — הטמעה) ----
  // הערכים הם הפניות 'imud:<collection>:<id>' — נפתרות בזמן רינדור דרך asset-registry.
  // הפיקרים (בחירת עיצוב מהספרייה) חיים ב-UI (imud-decorations.js); המפתחות כאן
  // משמרים את הבחירה בתבניות/חבילות פרויקט ומזרימים אותה למנוע.
  K('imud-shaar-main', 'string', '', P.THEMES, 'inp-imud-shaar-main', ['decoration/page-decorations'], 'fx:imud-shaar-main', { note: 'עיצוב שער ראשי מספריית IMUD (הפניה imud:shaar-main:<id>) — מפעיל את עמודי השער' }),
  K('imud-shaar-sub', 'string', '', P.THEMES, 'inp-imud-shaar-sub', ['decoration/page-decorations'], 'fx:imud-shaar-sub', { note: 'עיצוב שער משנה מספריית IMUD (imud:shaar-sub:<id>)' }),
  K('imud-shaar-back', 'string', '', P.THEMES, 'inp-imud-shaar-back', ['decoration/page-decorations'], 'fx:imud-shaar-back', { note: 'עיצוב שער אחורי מספריית IMUD (imud:shaar-back:<id>)' }),
  K('imud-orn-top', 'string', '', P.ORNAMENTS, 'inp-imud-orn-top', ['decoration/ornament-plan'], 'fx:imud-orn-top', { note: 'עיטור עליון לסימן H2 — עיצוב IMUD; דורש h2-orn-top=image' }),
  K('imud-orn-bottom', 'string', '', P.ORNAMENTS, 'inp-imud-orn-bottom', ['decoration/ornament-plan'], 'fx:imud-orn-bottom', { note: 'עיטור תחתון לסימן H2 — עיצוב IMUD; דורש h2-orn-bottom=image' }),
  K('imud-orn-side', 'string', '', P.ORNAMENTS, 'inp-imud-orn-side', ['decoration/ornament-plan'], 'fx:imud-orn-side', { note: 'עיטור צדדי (H2/H3) — עיצורי IMUD; דורש h2-orn-side/h3-side-orn=image' }),
  K('imud-chapter-end', 'string', '', P.ORNAMENTS, 'inp-imud-chapter-end', ['decoration/ornament-plan'], 'fx:imud-chapter-end', { note: 'עיטור סיום־פרק — עיצוב IMUD; דורש chapter-end-ornament=image' }),
  K('imud-divider', 'string', 'spear', P.ORNAMENTS, null, ['decoration/ornament-plan'], null, { internal: true, note: 'D-173: מוסתר בלוח — מפרידי כותרות/שער נוצרים תמיד כקו וקטורי (ornament-plan.js:344/382); נשמר לתאימות ייבוא' }),
  K('imud-book-title', 'string', '', P.THEMES, 'inp-imud-book-title', ['output/dom-renderer'], 'fx:imud-book-title', { note: 'כותרת הספר בשער (עקיפת מטא-נתוני המסמך אם הוגדר)' }),
  K('imud-book-subtitle', 'string', '', P.THEMES, 'inp-imud-book-subtitle', ['output/dom-renderer'], 'fx:imud-book-subtitle', { note: 'כותרת־משנה בשער' }),
  // **9b.5 (D-107 + F-9a-8):** ארבעת מקטעי השער האחורי — שדות בעלי משמעות עם
  // שמות הניתנים להתאמה. מקור: שדה הפאנל (ייבוא inp-book-back-*) גובר; נפילה
  // למטא המסמך. בלי ערך — אין מקטע (אין המצאת ערכים; כמו במקור שהופורט).
  K('imud-book-back-copyright', 'string', '', P.THEMES, 'inp-book-back-copyright', ['output/shaar-content'], 'fx:imud-book-back-copyright', { note: 'זכויות יוצרים בשער האחורי (D-107; עקיפת מטא-נתוני המסמך אם הוגדר)' }),
  K('imud-book-back-publishing', 'string', '', P.THEMES, 'inp-book-back-publishing', ['output/shaar-content'], 'fx:imud-book-back-publishing', { note: 'פרטי הוצאה לאור בשער האחורי (D-107)' }),
  K('imud-book-back-contact', 'string', '', P.THEMES, 'inp-book-back-contact', ['output/shaar-content'], 'fx:imud-book-back-contact', { note: 'פרטי קשר בשער האחורי (D-107)' }),
  K('imud-book-back-extra', 'string', '', P.THEMES, 'inp-book-back-extra', ['output/shaar-content'], 'fx:imud-book-back-extra', { note: 'פרטים נוספים בשער האחורי (D-107)' }),
  // **03.11(ד) — דיווח משתמש 3 ("אין עמודי שער, אין כותרות עליונות, שום דבר מהגדרות
  // ברירת המחדל אינו קיים"): המקור (IMUD_TORANI default_settings.json) מחזיק
  // show-main-shaar=true / show-sub-shaar=true / show-back-shaar=true כברירת מחדל —
  // השערים חלק ממבנה הספר, לא אופציה. מפתחות המתגים המפורשים משחזרים זאת.
  K('shaar-main-enabled', 'bool', true, P.THEMES, 'chk-shaar-main', ['decoration/shaar-pages'], 'fx:shaar-main', { note: '03.11(ד): שער ראשי כברירת מחדל — כמקור (show-main-shaar=true). מתג שער-העיצוב/ערכת-הנושא מוסיף רקע מעוצב, לא מחליף את המתג' }),
  K('shaar-sub-enabled', 'bool', true, P.THEMES, 'chk-shaar-sub', ['decoration/shaar-pages'], 'fx:shaar-sub', { note: '03.11(ד): שער־משנה לכל פתיחת חלק — כמקור (show-sub-shaar=true); show-shaar-sub הישן נשמר כמתג נוסף (או)' }),
  // **D-03 (G-3 / D-124ד / Q-N9): עורך תיבות השער בתצוגה.** המתג מקור ה-IMUD
  // (enable-shaar-box-editor=true) — מוחזר כפי שהוכרע; אין לו צרכן מנוע (ממשק
  // בלבד — עורך הגרירה בתצוגה), ולכן הפלט (מודל/PDF) אינו מושפע בשני מצביו.
  K('enable-shaar-box-editor', 'bool', true, P.THEMES, 'chk-shaar-box-editor', ['ui/shaar-box-editor'], 'fx:shaar-box-editor', { note: 'D-03: עורך תיבות השער בתצוגה — 8 ידיות וגרירה על תיבת הטקסט של כל שער (ראשי/משנה/אחורי). כמקור (enable-shaar-box-editor=true). ממשק בלבד — אינו משנה את הפלט' }),
  // **D-03:** מפת מיקומי התיבות שנערכו בגרירה — מזהה שער פרטני ⇒ {main|sub|back:{מזהה:{top,bottom,right,left}}}
  // (פיקסלים שלמים, כגיאומטריית המודל). ריק = ברירות המחדל של היום. נשמר בהגדרות ⇒ עמיד
  // לרענון (localStorage) ונכנס לפרויקט ZIP (F-02). מנוהל על ידי העורך בתצוגה.
  K('shaar-box-positions', 'string', '', P.THEMES, 'inp-shaar-box-positions', ['output/shaar-content'], 'fx:shaar-box-positions', { note: 'D-03: מיקומי תיבות שער שנערכו בגרירה (JSON לפי מזהה שער; ריק = ברירת מחדל). ניתן לאפס פר-תיבה בכפתור ↺ בתצוגה או לרוקן כאן לאיפוס כולל' }),
  // **03.11(ד): תוכן מובנה של עמודי השער (פורט renderMainShaar/renderSubShaar/renderBackShaar
  // של המקור): גופנים/גדלים לכל רכיב. ברירות המחדל = ערכי המקור אחרי הסרת המשפחות
  // (F-J4: Lia Sgula כבר כן בספרייה; Livorna/Alpha* אינן — המקור נפל ל-Bellefair/
  // David Libre/Frank Ruhl Libre דרך ה-fallbacks, ואלה מוטמעים כעת בנכסים).
  K('shaar-title-font', 'font', 'Lia Sgula', P.THEMES, 'sel-shaar-title-font', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-title-font', { note: "מקור: f-sh-title=\"'Lia Sgula', 'Bellefair', serif\" — **F-J4 (W-5, 27.11): Lia Sgula מוטמעת כעת בספרייה (Sgula-Regular.ttf; imud-fonts.json)** — resolveStack בוחר אותה כשהקטלוג נטען; ברירת המחדל נשארת Bellefair מטעמי מדידה-עקבית" }),
  K('shaar-title-color', 'color', '#000000', P.THEMES, 'inp-shaar-title-color', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:shaar-title-color', { note: 'S73: צבע כותרת הספר בשער — שחור כברירת מחדל' }),
  K('shaar-title-size-pt', 'number', 46, P.THEMES, 'rng-shaar-title-size', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-title-size', { min: 8, max: 90, step: 0.1, note: 'מקור: s-sh-title=46' }),
  K('shaar-subtitle-font', 'font', 'Livorna', P.THEMES, 'sel-shaar-subtitle-font', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-subtitle-font', { note: "מקור: f-sh-sub=\"'Livorna', 'David Libre', serif\"" }),
  K('shaar-subtitle-color', 'color', '#000000', P.THEMES, 'inp-shaar-subtitle-color', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:shaar-subtitle-color', { note: 'S73: צבע כותרת-המשנה בשער — שחור כברירת מחדל' }),
  K('shaar-subtitle-size-pt', 'number', 21, P.THEMES, 'rng-shaar-subtitle-size', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-subtitle-size', { min: 4, max: 40, step: 0.1, note: 'מקור: s-sh-sub=21' }),
  K('shaar-dash-keep', 'bool', true, P.THEMES, 'chk-shaar-dash-keep', ['layout/structural-stamps'], 'fx:shaar-dash-keep', { note: 'מקף שעומד לבדו בשער אינו פותח שורה: עובר לשורה הבאה עם המילה שלפניו (d53, הכרעת מוטי 18.12.2026). כבוי = השבירה של RED. השער (gate.sh) מעביר false' }),
  K('shaar-sub-subtitle-size-pt', 'number', 21, P.THEMES, 'rng-shaar-sub-subtitle-size', ['output/shaar-content'], 'fx:shaar-sub-subtitle-size', { min: 4, max: 40, step: 0.1, note: 'שורת ההמשך בשער המשנה. עד 17.12.2026 נקראה מ-shaar-subtitle-size-pt' }),
  K('shaar-desc-font', 'font', 'Livorna', P.THEMES, 'sel-shaar-desc-font', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-desc-font', { note: "מקור: f-sh-desc=\"'Livorna', 'Frank Ruhl Libre', serif\"" }),
  K('shaar-desc-color', 'color', '#000000', P.THEMES, 'inp-shaar-desc-color', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:shaar-desc-color', { note: 'S73: צבע התיאור בשער — שחור כברירת מחדל' }),
  K('shaar-desc-size-pt', 'number', 12, P.THEMES, 'rng-shaar-desc-size', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-desc-size', { min: 4, max: 20, step: 0.1, note: 'מקור: s-sh-desc=12' }),
  K('shaar-sections-font', 'font', 'David Libre', P.THEMES, 'sel-shaar-sections-font', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-sections-font', { note: "מקור: f-sh-sec=\"'David Libre', serif\"" }),
  K('shaar-sections-color', 'color', '#000000', P.THEMES, 'inp-shaar-sections-color', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:shaar-sections-color', { note: 'S73: צבע פרטי המהדורה בשער — שחור כברירת מחדל' }),
  K('shaar-sections-size-pt', 'number', 11.5, P.THEMES, 'rng-shaar-sections-size', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-sections-size', { min: 4, max: 20, step: 0.1, note: 'מקור: s-sh-sec=11.5' }),
  K('shaar-author-font', 'font', 'David Libre', P.THEMES, 'sel-shaar-author-font', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-author-font', { note: "מקור: f-sh-author=\"'David Libre', serif\"" }),
  K('shaar-author-color', 'color', '#000000', P.THEMES, 'inp-shaar-author-color', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:shaar-author-color', { note: 'S73: צבע שם המחבר בשער — שחור כברירת מחדל' }),
  K('shaar-author-size-pt', 'number', 15, P.THEMES, 'rng-shaar-author-size', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-author-size', { min: 4, max: 24, step: 0.1, note: 'מקור: s-sh-author=15' }),
  K('shaar-year-font', 'font', 'David Libre', P.THEMES, 'sel-shaar-year-font', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-year-font', { note: "מקור: f-sh-year=\"'David Libre', serif\"" }),
  K('shaar-year-color', 'color', '#000000', P.THEMES, 'inp-shaar-year-color', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:shaar-year-color', { note: 'S73: צבע בס״ד/מקום-ושנה בשער — שחור כברירת מחדל' }),
  K('shaar-year-size-pt', 'number', 12, P.THEMES, 'rng-shaar-year-size', ['output/shaar-content', 'output/dom-renderer'], 'fx:shaar-year-size', { min: 4, max: 20, step: 0.1, note: 'מקור: s-sh-year=12' }),
  // גדלי השער האחורי היו קבועים במנוע; ברירות המחדל הן אותם ערכים
  K('shaar-back-header-size-pt', 'number', 13.5, P.THEMES, 'rng-shaar-back-header-size', ['output/shaar-content'], 'fx:shaar-back-header-size', { min: 4, max: 30, step: 0.1, note: 'שורת «כל הזכויות שמורות»' }),
  K('shaar-back-copyright-size-pt', 'number', 10, P.THEMES, 'rng-shaar-back-copyright-size', ['output/shaar-content'], 'fx:shaar-back-copyright-size', { min: 4, max: 30, step: 0.1, note: 'פרטי הזכויות' }),
  K('shaar-back-publishing-size-pt', 'number', 11, P.THEMES, 'rng-shaar-back-publishing-size', ['output/shaar-content'], 'fx:shaar-back-publishing-size', { min: 4, max: 30, step: 0.1, note: 'פרטי ההוצאה לאור' }),
  K('shaar-back-contact-size-pt', 'number', 10, P.THEMES, 'rng-shaar-back-contact-size', ['output/shaar-content'], 'fx:shaar-back-contact-size', { min: 4, max: 30, step: 0.1, note: 'פרטי הקשר' }),
  K('shaar-back-extra-size-pt', 'number', 9.5, P.THEMES, 'rng-shaar-back-extra-size', ['output/shaar-content'], 'fx:shaar-back-extra-size', { min: 4, max: 30, step: 0.1, note: 'פרטים נוספים' }),
  K('shaar-back-text-font', 'font', 'אסיסטנט חצי מודגש', P.THEMES, 'sel-shaar-back-text-font', ['output/shaar-content'], 'fx:shaar-back-text-font', { note: 'כהה יותר לבקשת המשתמש. ב-RED היה «אסיסטנט קל מאוד» (Assistant ExtraLight, S74; הגדלים 13.5/10/11/10/9.5 נמדדו בייחוס עמ׳ 2)' }),
  K('shaar-back-text-color', 'color', '#000000', P.THEMES, 'inp-shaar-back-text-color', ['layout/structural-stamps', 'core/materialize', 'output/dom-renderer'], 'fx:shaar-back-text-color', { note: 'S73: צבע טקסט השער האחורי — שחור כברירת מחדל' }),
  // נתוני הספר לשערים — ממופים מ-inp-book-* של המקור; בלי ערך — נופלים למטא-נתוני המסמך
  K('imud-book-desc', 'string', '', P.THEMES, 'inp-imud-book-desc', ['output/dom-renderer'], 'fx:imud-book-desc', { note: 'תיאור בשער הראשי (מקור: inp-book-desc ← «נושא מפורט»)' }),
  K('imud-book-sections', 'string', '', P.THEMES, 'inp-imud-book-sections', ['output/dom-renderer'], 'fx:imud-book-sections', { note: 'פרטי מהדורא בשער הראשי (מקור: inp-book-sections ← «פרטי מהדורא»)' }),
  K('imud-book-author', 'string', '', P.THEMES, 'inp-imud-book-author', ['output/dom-renderer'], 'fx:imud-book-author', { note: 'שם המחבר בשערים (מקור: inp-book-author ← «שם המחבר»)' }),
  K('imud-book-year', 'string', '', P.THEMES, 'inp-imud-book-year', ['output/dom-renderer'], 'fx:imud-book-year', { note: 'מקום ושנת הוצאה בשערים (מקור: inp-book-year ← «מקום ושנת הוצאה»)' }),
  K('shaar-back-text', 'string', '', P.THEMES, 'inp-shaar-back-text', ['output/dom-renderer'], 'fx:shaar-back-text', { note: 'טקסט השער האחורי (מקור: inp-back-shaar-text; ברירת מחדל בזמן ריצה: «שמירת זכויות» מהמטא או ״כל הזכויות שמורות למחבר.״)' }),

  // ---- מזהי טקסט מוגדרים (S4.5 — chat-v20.3 היסטורי; ברירות מחדל = המקור) ----
  K('en-line-prefix', 'string', 'הערת סיום -', P.NOTES, 'inp-en-line-prefix', ['parser/dfa-lexer', 'parser/block-tokenizer'], 'fx:en-prefix', { note: 'שורה המתחילה בקידומת ⇒ הערת סיום (הקידומת אינה מופיעה בפלט). ריק = ביטול הזיהוי. הוראת כותרת עמודי ההערות — רק בצורת הרבים «הערות סיום - כותרת»' }),
  K('fn-delim-open', 'string', '[', P.NOTES, 'inp-fn-delim-open', ['parser/bracket-scanner', 'parser/block-tokenizer'], 'fx:fn-open', { note: 'תוחם פתיחת הערת שוליים; ריק = ביטול' }),
  K('fn-delim-close', 'string', ']', P.NOTES, 'inp-fn-delim-close', ['parser/bracket-scanner', 'parser/block-tokenizer'], 'fx:fn-close', { note: 'תוחם סגירת הערת שוליים (בברירת המחדל נתמכת גם הצורה ]ם); ריק = ביטול' }),

  // ---- מתקדם/מנוע (ADVANCED) ----
  K('trace-verbosity', 'enum', 'standard', P.ADVANCED, 'sel-trace-verb', ['core/events', 'core/pipeline'], 'fx:trace-verb', { enum: ['off', 'minimal', 'standard', 'full'] }),
  // D-43 (P1-4): diagnostics-enabled אינו רשאי לדכא רישום ממצאים ("לא להשבית אבחון").
  // הוא שולט ברמת הפירוט בדוח בלבד (buildReport compact) — לעולם לא ברישום עצמו.
  K('diagnostics-enabled', 'bool', true, P.ADVANCED, 'chk-diag', ['audit/report-schema'], 'fx:diag-on'),
  // **S1-ח (gap-Gold-V21, תוכנית האב §2.2/§2.5):** צילומי-מצב של מודל הפריסה
  // ב-4 נקודות הביקורת + delta ביניהן + הקשר-עמוד לממצאים (§2.4) + מיפוי
  // סיבתי מלא מול Gold V21 (§2.3). אופט-אין: כבוי בברירת מחדל — אפס תקורה
  // בריצה רגילה; טהור (קריאה בלבד) — לא משנה hash פריסה (מוכח בבדיקה).
  K('audit-stage-snapshots', 'bool', false, P.ADVANCED, 'chk-audit-stage-snapshots', ['audit/stage-snapshots'], 'fx:stage-snapshots', { note: 'אבחון: צילומי-מצב בנקודות הביקורת (cp3-dp→cp5-final) + delta + הקשר-עמוד לממצאים — שקוף לפריסה; מיועד לריצות אודיט' }),
  K('offline-guard', 'bool', true, P.ADVANCED, 'chk-offline-guard', ['output/html-export'], 'fx:offline-guard', { note: 'exit 7 על בקשה חיצונית (Orange ✓)' }),
  // **S10 — סגירת הבטחת D-44:** debounce-light-change-ms חוזר עם צרכן אמיתי —
  // ui/retypeset-policy קורא אותו בפועל (רענון קל מרוכז; בדיקת אפקט fx:debounce ב־s10).
  K('debounce-light-change-ms', 'number', 350, P.ADVANCED, 'rng-debounce-ms', ['ui/retypeset-policy'], 'fx:debounce', { min: 50, max: 2000, step: 50, note: 'REQ-UI-02: ריכוז שינויים קלים (רקע/נושא/שער) לפני רינדור מחדש — 350–400ms לפי Spec §5.3' }),
  // **D-10 — הגדרות סתירות V2 שהופכות להגדרה (X-06, X-18, X-19, X-20):**
  // הכלל (STAGE_D_PROMPT §4 / D-10): ברירת המחדל של כל מפתח = ההתנהגות של היום.
  K('underfill-threshold', 'number', 40, P.QUALITY, 'rng-underfill-threshold', ['layout/protections-matrix'], 'fx:underfill', { min: 0, max: 100, step: 1, note: 'D-10 / X-06: אחוז המילוי המינימלי שמתחתיו נרשם ממצא page-underfill (אבחון בלבד — אינו משנה עימוד); 0 = כבוי. ברירת המחדל 40% כמו הקוד עד כאן (cap×0.4). V2 הציע 24/12/כבוי — הסתירה תועדה והוגשה למשתמש' }),
  K('apply-mode', 'enum', 'manual', P.ADVANCED, 'sel-apply-mode', ['ui/app-shell'], 'fx:apply-mode', { enum: ['manual', 'live-light', 'live-all'], note: 'D-10 / X-18: manual (ברירת המחדל — כמו היום, D-64/F-06): שינוי כבד דורש ⚡, שינוי קל מרונדר אוטומטית; live-light — שערים/רקעים/עיטורים מתעמדים חי (מרוכז); live-all — כל שינוי מתעמד חי (מרוכז). V2 תיאר את היום כ-live-light — הוכח בקוד שהיום manual' }),
  K('ui-panels-default', 'enum', 'collapsed', P.ADVANCED, 'sel-panels-default', ['ui/settings-panel'], 'fx:panels-default', { enum: ['collapsed', 'open'], note: 'D-10 / X-19: מצב הפאנלים בעלייה; collapsed = כמו היום (ברירת המחדל). V2 הציע open — הסתירה תועדה והוגשה למשתמש' }),
  K('editor-startup', 'enum', 'sample', P.ADVANCED, 'sel-editor-startup', ['ui/browser-entry'], 'fx:editor-startup', { enum: ['empty', 'sample'], note: 'ברירת המחדל למוצר: sample — מסמך ההדגמה למשתמש נטען ומתעמד בעלייה; empty — העורך נפתח ריק.' }),

  // ---- ייצוא ומדידה (EXPORT — S12; REQ-EXP-01..04, REQ-LB-01 impl B, D-18) ----
  // **D-124א (Q-2, הכרעת משתמש 01.12): shaped הופך לברירת המחדל.** כל שערי T-04
  // הוכחו (סוללת T3.3 + אימות חוזר 01.12: contentPreserved, ‏0 ‏חסר ‏(V-5),
  // דטרמיניזם ×2, ‏שקילות שבירות בקורפוס ברירת-המחדל — hash ‏זהה; ‏שונה בגופנים
  // אחרים — מתועד). **מתחם פתוח עם Q-3:** shaped ‏איטי ב-~×3 (very_long: ‏66–69
  // שנ׳ מול 18–20 בנתיב הקודם; ‏זיכרון שיא ‏3GB ‏ב-Node) — ‏יעד Q-3 (658≤20 שנ׳)
  // אינו עומד בנתיב ברירת המחדל החדש עד לעבודת הביצועים (T6.1); ‏נרשם ב-ISSUE_REGISTRY.
  // החזרה להתנהגות הקודמת: הגדרת measure-impl=table.
  K('measure-impl', 'enum', 'shaped', P.ADVANCED, 'sel-measure-impl', ['typography/measure-api', 'core/pipeline'], 'fx:measure-impl', { enum: ['table', 'font-metrics', 'shaped'], note: 'D-124א (Q-2, 01.12): shaped = ברירת המחדל — shaping מלא (HarfBuzz/Unicode 18) לפני שבירת השורות; דורש אתחול runtime (ב-Worker החי — אוטומטי; ב-Node — טעינה מראש דרך run.js המעודכן). table = טבלאות מכוילות (הברירה הקודמת); font-metrics = טבלאות אמת מגופן רשום. עלות: shaped איטי ב-~×3 (Q-3 במתחן — ראה ISSUE_REGISTRY)' }),
  K('pdf-crop-marks', 'bool', false, P.ADVANCED, 'chk-crop-marks', ['output/pdf-writer'], 'fx:crop-marks', { note: 'REQ-EXP-03: סימני חיתוך מחוץ לתבנית החיתוך (TrimBox) בייצוא PDF' }),
  K('export-bleed-mm', 'number', 3, P.ADVANCED, 'rng-bleed-mm', ['output/pdf-writer'], 'fx:bleed-mm', { min: 0, max: 6, note: 'REQ-EXP-03: דם הדפסה (BleedBox) במ״מ סביב החיתוך' }),
  K('export-html-page-rules', 'bool', true, P.EXPORT, 'chk-html-page-rules', ['output/html-export'], 'fx:html-page-rules', { note: 'REQ-EXP-02: כללי @page (גודל עמוד מהרישום) בייצוא HTML עצמאי — מדפיס מדויק' }),
];

// ---- אימות פנימי: אין כפילויות id/control ----
(function validateSelf() {
  const ids = new Set(), controls = new Set();
  for (const r of registry) {
    if (ids.has(r.id)) throw new Error(`duplicate key ${r.id}`);
    ids.add(r.id);
    if (r.control != null) {
      if (controls.has(r.control)) throw new Error(`duplicate control ${r.control}`);
      controls.add(r.control);
    }
  }
})();

function getSettingDefs() { return registry.slice(); }
function getDefaultSettings() {
  const o = {};
  for (const r of registry) o[r.id] = r.default;
  return derivePlacementFlags({ settings_version: 2, ...o });
}
function findKey(id) { return registry.find(r => r.id === id) || null; }

/**
 * D-39 (תיקון P0-4): מקור־האמת הוא note-placement-mode; **קלט משתמש מפורש גובר
 * על נגזרות**. בעבר הענף הדיפולטי דרס בשקט footnotes-enabled=false — הפקד היה
 * קיים, המפתח קיים, המנגנון קיים, והגזירה ביטלה את רצון המשתמש (מחלת S4).
 * מצב סותר אמיתי (mode=endnotes + footnotes-enabled=true) נפתר לטובת המצב
 * (המצב הוא שכבת האמת) ומדווח ע"י mergeWithDefaults — לא בשקט מוחלט.
 * - 'footnotes' ⇒ מרזב לפי footnotes-enabled (true=מרזב; false=ההערות בגוף כplaceholder).
 * - 'endnotes'  ⇒ אין מרזב; ההערות זורמות לעמודי 'הערות'; endnotes-enabled=true לצרכנים ישירים.
 * - 'inline'    ⇒ ההערות בגוף כplaceholder מלא.
 */
function derivePlacementFlags(s) {
  if (!s) return s;
  if (s['note-placement-mode'] === 'endnotes') {
    s['endnotes-enabled'] = true;   // לצרכנים ישירים (endnote-pages builder)
    s['footnotes-enabled'] = false; // אין מרזב במצב endnotes — המצב גובר (מדווח בגירה)
  } else {
    s['endnotes-enabled'] = false;
    // footnotes-enabled: **ערך המשתמש עומד** — אין דריסה. mode=footnotes + false
    // ⇒ ההערות מוצגות בגוף כplaceholder מלא (BRZ-15) — לא מצב סותר.
  }
  return s;
}

module.exports = { getSettingDefs, getDefaultSettings, findKey, derivePlacementFlags, PANELS: P, registry };
