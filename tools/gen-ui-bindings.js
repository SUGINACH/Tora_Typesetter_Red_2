#!/usr/bin/env node
// tools/gen-ui-bindings.js — מחולל מניפסט כיתובים לפאנל ההגדרות (S10.1-2, REQ-UI-07)
// פלט: red-build/src/ui/bindings.generated.js — מכיל מילולית את כל מזהי הפקדים
// (סורק dead-control דורש זאת) + תוויות עבריות לחיפוש + מטא־נתוני רינדור.
// הרצה: node tools/gen-ui-bindings.js  (מ־שורש הריפו; גם מ־red-build עם נתיב יחסי)
'use strict';

const path = require('path');
const fs = require('fs');

const RED = path.resolve(__dirname, '..');
const { registry, PANELS } = require(path.join(RED, 'engine', 'core', 'settings-registry'));

// ---------- תוויות עבריות (מקור החיפוש — REQ-UI-07: "חיפוש לפי שם עברי") ----------
const L = {
  // GRID
  'page-size': 'גודל עמוד', 'grid-col-width-pct': 'רוחב טור (%)', 'grid-margin-side-pct': 'שוליים צדדיים (%)',
  'grid-gutter-pct': 'מרווח בין טורים (%)', 'grid-block-gap-pct': 'מרווח בין בלוקים (%)',
  'margin-top-px': 'שוליים עליונים (px)', 'margin-bottom-px': 'שוליים תחתונים (px)',
  'binding-offset-px': 'שולי תפירה (px)', 'h2-top-offset': 'מרחק עליון H2 (px)',
  'column-divider-style': 'סגנון מפריד טורים', 'page-num-format': 'תבנית מספור עמודים',
  'page-num-frame': 'מסגרת מספר עמוד', 'page-num-position': 'מיקום מספר עמוד',
  'page-num-initial-value': 'ערך התחלתי של מספור', 'page-num-start-idx': 'עמוד תחילת התצוגה (סוד)',
  // **S73 (גופן/גודל/צבע גיליון + צבע פר-גופן):** תוויות ההגדרות החדשות
  'page-num-font': 'גופן מספר העמוד (ריק = גוף)', 'page-num-size-pt': 'גודל מספר העמוד (pt)',
  // **D-118 (הכרעה #1):** גרשיים במספור הגימטריה — גיליון וסמני הערות כאחד
  'gematria-geresh': 'גרשיים במספור גימטריה (גיליון וסמני הערות)',
  'page-num-clean-language': 'לשון נקייה במספרי העמודים (ער במקום רע)',
  'page-num-color': 'צבע מספר העמוד',
  'body-color': 'צבע גוף הטקסט', 'first-word-color': 'צבע מילה ראשונה', 'first-line-indent-em': 'עומק הזחת שורה ראשונה (em)',
  'dh-color': 'צבע דיבור־המתחיל', 'heading-0-body-color': 'צבע גוף ההקדמה',
  'endnote-title-color': 'צבע כותרת עמודי ההערות',
  'f-note-body-color': 'צבע גוף הערת־שוליים', 's-note-body-color': 'צבע גוף הערת־צד',
  // **D-125 (Q-11) — בחירה כפולה בלוח: (1) מי נספר; (2) מי מציג:**
  'count-shaar-pages': 'שער ראשי — נספר במספור', 'count-shaar-back-pages': 'שער אחורי — נספר במספור',
  'count-shaar-sub-pages': 'שער משנה — נספר במספור', 'count-toc-pages': 'תוכן עניינים — נספר במספור',
  'count-blank-pages': 'עמודים ריקים — נספרים במספור', 'count-endnote-pages': 'מניית עמודי הערות־סיום',
  'show-folio-shaar-main': 'שער ראשי — הצגת מספר העמוד (כשנספר)', 'show-folio-shaar-back': 'שער אחורי — הצגת מספר העמוד (כשנספר)',
  'show-folio-shaar-sub': 'שער משנה — הצגת מספר העמוד (כשנספר)', 'show-folio-blank': 'עמודים ריקים — הצגת מספר העמוד (כשנספרים)',
  // TYPO
  'body-font': 'גופן גוף הטקסט', 'body-font-size-pt': 'גודל גוף הטקסט (pt)',
  'body-line-height': 'גובה שורה (יחס)', 'paren-style-scale': 'סקאלת סוגריים', 'paren-font': 'גופן הטקסט בסוגריים (ריק = גוף)',
  // **D-02 (N-6):** סמן ההערה
  'footnote-marker-superscript': 'סמן הערה בגוף — כתב עילי', 'footnote-marker-body-size-pt': 'גודל סמן ההערה בגוף (pt)', 'footnote-marker-list-size-pt': 'גודל סמן ההערה ברשימה (pt; 0 = כמו גוף ההערה)',
  'first-word-mode': 'פתיחת פסקה: מילה ראשונה או הזחה', 'first-word-length': 'אורך מילה ראשונה (מילים)',
  'first-word-font': 'גופן מילה ראשונה',
  'first-word-threshold-lines': 'מספר שורות מזערי לפסקה עם חלון', 'first-word-size-em': 'גודל מילה ראשונה (em)', 'first-word-align-cap-top': 'יישור מילה ראשונה לקו בסיס גוף',
  'dh-marks': 'דיבור־המתחיל לפי סימון בטקסט', 'dh-mark-open': 'דיבור־המתחיל — סימן פתיחה', 'dh-mark-close': 'דיבור־המתחיל — סימן סגירה',
  'dh-bold': 'דיבור־המתחיל מודגש', 'dh-gap-em': 'רווח אחרי דיבור־המתחיל', 'dh-header-words': 'טווח דיבורים בכותרת — מילים מכל דיבור',
  'dh-auto-detect': 'זיהוי אוטומטי של דיבור־המתחיל', 'dh-font': 'גופן דיבור־המתחיל',
  'heading-0-body-font': 'גופן גוף ההקדמה (f-h0-body)',
  'endnote-title-font': 'גופן כותרת עמודי ההערות (f-note-title)',
  'body-last-line-align': 'יישור שורה אחרונה בפסקה',
  'last-line-fill-max-gap': 'מילוי שורה אחרונה: הרווח הגדול ביותר בין מילים (%)', 'last-line-fill-min-gap': 'מילוי שורה אחרונה: הרווח הקטן ביותר בין מילים (%)',
  'last-line-fill-fallback': 'מילוי שורה אחרונה: יישור שורה שאי אפשר למלא',
  'no-break-phrases': 'ביטויים שאינם נשברים בין שורות («רבי עקיבא», «סימן לז»)',
  'shaar-dash-keep': 'מקף בשער אינו פותח שורה',
  'part-intro-align': 'יישור הטקסט בעמוד פתיחת החלק',
  'keep-gershayim': 'להדפיס גרשיים (״) ולא גרש (׳)',
  // HEADINGS (משפחות מיוצרות להלן) + hdr-h1-title-mode
  'hdr-h1-title-mode': 'אופן כותרת H1 בכותרת עליונה',
  // HEADERS
  'header-enabled': 'כותרות עליונות מופעלות',
  'header-recto-right-source': 'עמוד ימני — מקור ימין', 'header-recto-center-source': 'עמוד ימני — מקור מרכז', 'header-recto-left-source': 'עמוד ימני — מקור שמאל',
  'header-verso-right-source': 'עמוד שמאלי — מקור ימין', 'header-verso-center-source': 'עמוד שמאלי — מקור מרכז', 'header-verso-left-source': 'עמוד שמאלי — מקור שמאל',
  'header-verso-same-as-recto': 'עמוד שמאלי זהה לימני', 'header-separator-line': 'קו הפרדה בכותרת עליונה',
  'header-long-title': 'כותרת ארוכה בכותרת העליונה',
  'split-book-title': 'פיצול שם הספר בין העמודים (חצי בכל צד)',
  'header-opening-dedicated': 'כותרת ייעודית לעמודי פתיחה',
  'header-opening-right-source': 'פתיחה — מקור ימין', 'header-opening-center-source': 'פתיחה — מקור מרכז', 'header-opening-left-source': 'פתיחה — מקור שמאל',
  // NOTES
  'note-placement-mode': 'אופן הצבת הערות', 'footnotes-enabled': 'הערות שוליים מופעלות',
  'footnote-marker-style': 'סגנון סמן הערה', 'footnote-reset-policy': 'מדיניות איפוס מונה הערות',
  'footnote-columns': 'מספר טורי הערות שוליים', 'footnote-separator-rule': 'קו הפרדה של סרגל הערות',
  'fn-layout-mode': 'אופן פריסת הערות (בלוק/רציף)',
  'fn-placement-mode': 'היכן נפתחת הערה',
  'endnote-title-text': 'כותרת עמודי הערות', 'endnote-columns': 'מספר טורי הערות־סיום',
  'endnote-scope': 'מקום הערות הסיום',
  'f-note-body-font': 'גופן גוף הערת־שוליים', 's-note-body-font': 'גופן גוף הערת־צד',
  // **P1 (29.11):** יישור כותרות-הצד — ממורזן (ברירת מחדל) או לפי הטור המארח.
  'side-note-align': 'יישור כותרות-הצד (ממורזן/לפי הטור)',
  'side-note-anchor': 'גובה כותרת הצד מול הפסקה', 'side-note-offset-mm': 'הזזת כותרת הצד (מ״מ; מינוס = למעלה)',
  'fn-bar-max-height-px': 'תקרת גובה סרגל הערות (px)', 'long-footnote-policy': 'מדיניות הערה ארוכה',
  // QUALITY
  'prevent-widows-top': 'מנע אלמנות בראש עמוד', 'prevent-widows-bottom': 'מנע אלמנות בסוף עמוד',
  'prevent-orphans-top': 'מנע יתומים בראש עמוד', 'prevent-orphans-bottom': 'מנע יתומים בסוף עמוד',
  'widow-strictness': 'מחמירות אלמנות/יתומים', 'runt-min-width-pct': 'רוחב מזערי לשורת־שדון (%)',
  'balance-chapter-end': 'איזון סוף פרק', 'allow-terminal-residual-fallback': 'שארית סופית מותרת כנפילה',
  // **M2 (D-196 — איזון שאריות):**
  'residual-balance-mode': 'איזון שאריות — מצב', 'residual-min-lines': 'איזון שאריות — מינימום שורות',
  'residual-max-tighten': 'איזון שאריות — הידוק מקסימלי', 'residual-max-stretch': 'איזון שאריות — מתיחה מקסימלית',
  'residual-scope-chapter-end': 'איזון שאריות — בסוף פרק', 'residual-scope-before-band': 'איזון שאריות — מעל פס טור אחד',
  'imbalance-max-delta-px': 'סף אי־איזון טורים (px)', 'aq-enabled': 'איכות אוטומטית (AQ) מופעלת',
  'aq-word-spacing-min': 'AQ — ריווח מילים מזערי', 'aq-word-spacing-max': 'AQ — ריווח מילים מקסימלי',
  'aq-letter-spacing-min': 'AQ — ריווח אותיות מזערי', 'aq-letter-spacing-max': 'AQ — ריווח אותיות מקסימלי',
  'aq-heading-spacing-min': 'AQ — ריווח כותרות מזערי', 'aq-heading-spacing-max': 'AQ — ריווח כותרות מקסימלי',
  'aq-shared-load': 'AQ — עומס משותף', 'aq-stretch-to-bottom': 'AQ — מתיחה עד תחתית',
  'aq-overshoot-clamp-px': 'AQ — תקרת חריגה (px)', 'aq-compress-first': 'AQ — כיווץ לפני מתיחה',
  // ORNAMENTS
  'h2-orn-scope': 'היקף עיטורי H2', 'h2-orn-top': 'עיטור עליון לסימן H2', 'h2-orn-bottom': 'עיטור תחתון לסימן H2',
  'h2-orn-side': 'עיטור צד לכותרת H2', 'h2-orn-fit-to-text': 'התאמת עיטור H2 לטקסט',
  'h3-side-orn': 'עיטורי צד H3', 'h3-side-orn-height-em': 'גובה עיטור צד H3 (em)',
  'chapter-end-ornament': 'עיטור סוף פרק', 'chapter-end-ornament-w-em': 'רוחב עיטור סוף פרק (em)',
  'chapter-end-ornament-h-em': 'גובה עיטור סוף פרק (em)', 'heading-dividers-h3-h6': 'מפרידי כותרות H3–H6',
  'shaar-main-divider': 'קו מפריד בשער ראשי', 'shaar-sub-divider': 'קו מפריד בשער משנה',
  // TOC
  'toc-general-enabled': 'תוכן־עניינים כללי מופעל', 'toc-detail-enabled': 'תוכן־עניינים מפורט מופעל',
  'general-toc-count-numbering': 'מספור שורות תוכן כללי', 'detailed-toc-count-numbering': 'מספור שורות תוכן מפורט',
  'general-toc-show-numbering': 'תצוגת גיליון בעמודי תוכן כלליים', 'detailed-toc-show-numbering': 'תצוגת גיליון בעמודי תוכן מפורטים',
  // THEMES
  'background-color': 'צבע רקע העמוד', 'background-opacity': 'אטימות רקע',
  'theme-set-id': 'ערכת נושא פעילה', 'show-shaar-sub': 'הצג שער משנה',
  // **03.11(ד):** שערים כברירת מחדל + תוכן שערים מובנה (דיווח משתמש 3)
  'shaar-main-enabled': 'שער ראשי מופעל (כמקור)', 'shaar-sub-enabled': 'שער־משנה לכל חלק (כמקור)',
  'shaar-title-font': 'שער — גופן כותרת הספר', 'shaar-title-size-pt': 'שער — גודל כותרת הספר (pt)',
  'shaar-title-color': 'שער — צבע כותרת הספר',
  'shaar-subtitle-font': 'שער — גופן כותרת־משנה', 'shaar-subtitle-size-pt': 'שער — גודל כותרת־משנה (pt)',
  'shaar-sub-subtitle-size-pt': 'שער משנה — גודל שורת ההמשך (pt)',
  'shaar-back-header-size-pt': 'שער אחורי — גודל «כל הזכויות שמורות» (pt)', 'shaar-back-copyright-size-pt': 'שער אחורי — גודל פרטי הזכויות (pt)',
  'shaar-back-publishing-size-pt': 'שער אחורי — גודל פרטי ההוצאה (pt)', 'shaar-back-contact-size-pt': 'שער אחורי — גודל פרטי הקשר (pt)',
  'shaar-back-extra-size-pt': 'שער אחורי — גודל פרטים נוספים (pt)',
  'shaar-subtitle-color': 'שער — צבע כותרת־משנה',
  'shaar-desc-font': 'שער — גופן התיאור', 'shaar-desc-size-pt': 'שער — גודל התיאור (pt)',
  'shaar-desc-color': 'שער — צבע התיאור',
  'shaar-sections-font': 'שער — גופן פרטי מהדורא', 'shaar-sections-size-pt': 'שער — גודל פרטי מהדורא (pt)',
  'shaar-sections-color': 'שער — צבע פרטי מהדורא',
  'shaar-author-font': 'שער — גופן שם המחבר', 'shaar-author-size-pt': 'שער — גודל שם המחבר (pt)',
  'shaar-author-color': 'שער — צבע שם המחבר',
  'shaar-year-font': 'שער — גופן מקום ושנה', 'shaar-year-size-pt': 'שער — גודל מקום ושנה (pt)',
  'shaar-year-color': 'שער — צבע מקום ושנה',
  'shaar-back-text-font': 'שער אחורי — גופן הטקסט',
  'shaar-back-text-color': 'שער אחורי — צבע הטקסט',
  'imud-book-title': 'שם הספר (שער)', 'imud-book-subtitle': 'כותרת־משנה (שער)',
  'imud-book-desc': 'תיאור (שער — נושא מפורט)', 'imud-book-sections': 'פרטי מהדורא (שער)',
  'imud-book-author': 'שם המחבר (שער)', 'imud-book-year': 'מקום ושנת הוצאה (שער)',
  'shaar-back-text': 'טקסט השער האחורי (שמירת זכויות)',
  'shaar-main-image': 'תמונת שער ראשי', 'shaar-sub-image': 'תמונת שער משנה',
  'shaar-back-enabled': 'שער אחורי מופעל', 'background-page-type': 'מחלקת עמוד לרקע',
  // **D-03:** עורך תיבות השער — מתג + מפת מיקומים (מנוהל על ידי העורך בתצוגה)
  'enable-shaar-box-editor': 'עורך תיבות שער בתצוגה (גרירה)', 'shaar-box-positions': 'מיקומי תיבות שער (JSON — עורך בתצוגה)',
  // **D-13:** רקעים לפי תפקיד עמוד — 6 תפקידים × (מצב/צבע/נכס/אטימות)
  'page-bg-regular-mode': 'רקע טקסט רגיל — מצב', 'page-bg-regular-color': 'רקע טקסט רגיל — צבע',
  'page-bg-regular-image': 'רקע טקסט רגיל — נכס (תמונה/מרקם)', 'page-bg-regular-opacity': 'רקע טקסט רגיל — אטימות %',
  'page-bg-toc-first-mode': 'רקע תוכן — ראשון — מצב', 'page-bg-toc-first-color': 'רקע תוכן — ראשון — צבע',
  'page-bg-toc-first-image': 'רקע תוכן — ראשון — נכס (תמונה/מרקם)', 'page-bg-toc-first-opacity': 'רקע תוכן — ראשון — אטימות %',
  'page-bg-toc-last-mode': 'רקע תוכן — אחרון — מצב', 'page-bg-toc-last-color': 'רקע תוכן — אחרון — צבע',
  'page-bg-toc-last-image': 'רקע תוכן — אחרון — נכס (תמונה/מרקם)', 'page-bg-toc-last-opacity': 'רקע תוכן — אחרון — אטימות %',
  'page-bg-toc-regular-mode': 'רקע תוכן — רגיל — מצב', 'page-bg-toc-regular-color': 'רקע תוכן — רגיל — צבע',
  'page-bg-toc-regular-image': 'רקע תוכן — רגיל — נכס (תמונה/מרקם)', 'page-bg-toc-regular-opacity': 'רקע תוכן — רגיל — אטימות %',
  'page-bg-h0-open-mode': 'רקע פתיחת H0 — מצב', 'page-bg-h0-open-color': 'רקע פתיחת H0 — צבע',
  'page-bg-h0-open-image': 'רקע פתיחת H0 — נכס (תמונה/מרקם)', 'page-bg-h0-open-opacity': 'רקע פתיחת H0 — אטימות %',
  'page-bg-h2-open-mode': 'רקע פתיחת H2 — מצב', 'page-bg-h2-open-color': 'רקע פתיחת H2 — צבע',
  'page-bg-h2-open-image': 'רקע פתיחת H2 — נכס (תמונה/מרקם)', 'page-bg-h2-open-opacity': 'רקע פתיחת H2 — אטימות %',
  'background-image': 'תמונת רקע', 'background-texture': 'טקסטורת רקע',
  'background-inset-mm': 'שקיעת רקע מהשוליים (מ״מ)',
  // ADVANCED
  'trace-verbosity': 'רמת תיעוד מסלול (trace)', 'diagnostics-enabled': 'אבחון מופעל',
  'audit-stage-snapshots': 'צילומי-מצב בנקודות הביקורת (אבחון סיבתי)',
  'offline-guard': 'שומר נתק־מהרשת (exit 7)', 'debounce-light-change-ms': 'השהיית שינויים קלים (ms)',
  'pdf-crop-marks': 'סימני חיתוך ב-PDF', 'export-bleed-mm': 'גלישה מעבר לקו החיתוך (מ״מ)',
  // **S4.5/EXT-14 (03.11):** נכסי IMUD + מזהי טקסט מוגדרים
  'imud-shaar-main': 'עיצוב שער ראשי (ספריית IMUD)', 'imud-shaar-sub': 'עיצוב שער משנה (ספריית IMUD)',
  'imud-shaar-back': 'עיצוב שער אחורי (ספריית IMUD)', 'imud-orn-top': 'עיטור עליון H2 (IMUD)',
  'imud-orn-bottom': 'עיטור תחתון H2 (IMUD)', 'imud-orn-side': 'עיטור צדדי (IMUD)',
  'imud-chapter-end': 'עיטור סיום פרק (IMUD)', 'imud-divider': 'מפריד מעוצב (IMUD)',
  'imud-book-title': 'כותרת הספר בשער (עקיפה)', 'imud-book-subtitle': 'כותרת־משנה בשער',
  'en-line-prefix': 'קידומת הערת סיום (ריק = ביטול)', 'fn-delim-open': 'תוחם פתיחת הערת שוליים',
  'fn-delim-close': 'תוחם סגירת הערת שוליים',
  // **C-09 / D-131:** מפתחות שנוספו מערכי raw
  'footnote-body-size-pt': 'גודל גוף הערת שוליים (pt)', 'imud-theme-set': 'ערכת שערים בעלייה (מספר; 0 = בלי)',
  // **D-11 (T-5):** סגנון כותרת עמודי התוכן
  'index-sources-enabled': 'מפתח מקורות בסוף הספר', 'index-subjects-enabled': 'מפתח עניינים בסוף הספר',
  'index-subjects-headings': 'מפתח עניינים — אילו כותרות נכנסות', 'index-subjects-terms': 'מפתח עניינים — ערכים לחיפוש בטקסט',
  'index-columns': 'מפתחות — מספר טורים', 'index-size-pt': 'מפתחות — גודל (pt)', 'index-font': 'מפתחות — גופן (ריק = כמו רמה 3 בתוכן)',
  'ornaments-as-font': 'עיטורים כגופן (במקום SVG)',
  'fn2-enabled': 'שתי מערכות הערות (מקורות בנפרד)', 'fn2-prefix': 'מערכת שנייה — מילת פתיחה',
  'fn2-marker-style': 'מערכת שנייה — סגנון סמן', 'fn2-position': 'מערכת שנייה — מקום',
  'fn2-run-on': 'מערכת שנייה — ברצף, זו בהמשך זו', 'fn2-separator-rule': 'מערכת שנייה — קו הפרדה', 'fn2-font': 'מערכת שנייה — גופן (ריק = כמו ההערות)',
  'toc-general-style': 'תוכן כללי — סגנון', 'toc-detail-style': 'תוכן מפורט — סגנון',
  'toc-extended-enabled': 'תוכן מורחב — כל סימן עם תקציר', 'toc-summary-size-pt': 'תוכן מורחב — גודל התקציר (pt)',
  'toc-title-font': 'כותרת התוכן — גופן (ריק = כמו H2)', 'toc-title-size-pt': 'כותרת התוכן — גודל (pt)',
  // **D-09 (H-2):** «סימן»
  'siman-enabled': '«סימן» אוטומטי מעל כל H2', 'siman-reset-on-part': '«סימן» — איפוס המונה בכל חלק',
  'siman-font': '«סימן» — גופן', 'siman-size-pt': '«סימן» — גודל (pt)',
  'siman-orn-kind': '«סימן» — עיטור נפרד (ללא = בלי עיטור)', 'siman-orn-position': '«סימן» — מיקום העיטור (מעל / משני הצדדים / מעל ומתחת)',
  // **D-01 (H-6):** «התחלה בעמוד אי-זוגי»
  'odd-start-h0': 'הקדמה (H0) — התחלה בעמוד אי-זוגי', 'odd-start-h1': 'חלק / שער משנה (H1) — התחלה בעמוד אי-זוגי',
  'odd-start-h2': 'H2 — התחלה בעמוד אי-זוגי', 'odd-start-toc': 'תוכן עניינים — התחלה בעמוד אי-זוגי',
  // **D-12 (N-5):** קישורי הערות הלוך-חזור ב-PDF
  'pdf-note-links': 'קישורי סמן הערה ↔ ההערה ב-PDF',
  // **D-12ג (N-3) / D-156(4):** הערות רציפות (run-on)
  'footnote-run-on': 'הערות רציפות — הערה הבאה בהמשך הקודמת (run-on)',
  'footnote-last-line': 'הערות רציפות — השורה האחרונה', 'footnote-rule-gap-px': 'רווח מעל ההערות (px)',
  'band-balance': 'איזון הטורים שמעל כותרת רחבה', 'image-text-gap-px': 'רווח בין תמונה לטקסט שלצידה (px)',
  'toc-layout': 'תוכן עניינים — פריסת הסגנון המקורי', 'toc-number-font': 'תוכן עניינים — גופן מספרי העמודים (ריק = כמו השורה)', 'toc-number-color': 'תוכן עניינים — צבע מספרי העמודים',
  // **D-10 / X-07 + X-09:** פרופיל איזון + תבנית כותרות עליונות
  'balance-profile': 'פרופיל טווחי איזון (AQ)',
  'header-preset': 'תבנית כותרות עליונות',
  // **D-10:** הגדרות סתירות V2
  'underfill-threshold': 'סף עמוד דליל (%) — 0 = כבוי',
  'apply-mode': 'אופן החלת שינויים (עימוד חי)',
  'ui-panels-default': 'פאנלים בעלייה (מקופלים / פתוחים)',
  'editor-startup': 'פתיחת העורך (ריק / מסמך לדוגמה)'
};

// משפחות שיטתיות — תוויות מיוצרות
const HEB_NUM = ['אפס', '1', '2', '3', '4', '5', '6', '7'];
function labelFor(id) {
  if (L[id]) return L[id];
  let m;
  if ((m = id.match(/^heading-(\d)-(mode|font|size-pt|color)$/))) {
    const what = { 'mode': 'אופן', 'font': 'גופן', 'size-pt': 'גודל (pt)', 'color': 'צבע' }[m[2]];
    return `כותרת ${HEB_NUM[+m[1]]} — ${what}`;
  }
  if ((m = id.match(/^header-(recto|verso)-(right|center|left)-(align|width-pct|font|size-pt|custom-text|color)$/))) {
    const side = { recto: 'עמוד ימני', verso: 'עמוד שמאלי' }[m[1]];
    const pos = { right: 'ימין', center: 'מרכז', left: 'שמאל' }[m[2]];
    const what = { 'align': 'יישור', 'width-pct': 'רוחב (%)', 'font': 'גופן', 'size-pt': 'גודל (pt)', 'custom-text': 'טקסט מותאם', 'color': 'צבע' }[m[3]];
    return `${side} — סלוט ${pos} — ${what}`;
  }
  // **C-09 / D-11:** גודל וגופן שורת התוכן לכל רמה (כללי / מפורט)
  if ((m = id.match(/^toc-(general|detail)-level-(\d)-(size-pt|font)$/))) {
    const kind = { general: 'תוכן כללי', detail: 'תוכן מפורט' }[m[1]];
    const what = { 'size-pt': 'גודל שורה (pt)', 'font': 'גופן שורה (ריק = גופן הכותרת)' }[m[3]];
    return `${kind} — רמה ${m[2]} — ${what}`;
  }
  if ((m = id.match(/^toc-level-(\d)-(show|inline)$/))) {
    const what = { 'show': 'הצגה', 'inline': 'שורה משורטטת (inline)' }[m[2]];
    return `רמת תוכן ${m[1]} — ${what}`;
  }
  return id; // נפילה לאחור: מזהה גולמי (עדיין ניתן לחיפוש)
}

// 12 הפאנלים (Z2) — כולל שני פאנלי־פעולה ללא מפתחות רישום
const PANEL_ORDER = [
  { key: 'THEMES', label: PANELS.THEMES, kind: 'settings' },
  { key: 'BUILDER', label: PANELS.BUILDER, kind: 'action' },
  { key: 'IMPORTS', label: PANELS.IMPORTS, kind: 'action' },
  { key: 'NOTES', label: PANELS.NOTES, kind: 'settings' },
  { key: 'QUALITY', label: PANELS.QUALITY, kind: 'settings' },
  { key: 'TYPO', label: PANELS.TYPO, kind: 'settings' },
  { key: 'HEADINGS', label: PANELS.HEADINGS, kind: 'settings' },
  { key: 'ORNAMENTS', label: PANELS.ORNAMENTS, kind: 'settings' },
  { key: 'HEADERS', label: PANELS.HEADERS, kind: 'settings' },
  { key: 'TOC', label: PANELS.TOC, kind: 'settings' },
  { key: 'GRID', label: PANELS.GRID, kind: 'settings' },
  { key: 'EXPORT', label: PANELS.EXPORT, kind: 'settings' },
  { key: 'ADVANCED', label: PANELS.ADVANCED, kind: 'settings' }
];

// **D-127 (T73-F1):** רשומות רישום בלי פקד (control=null — ערכים פנימיים של המנוע,
// למשל endnotes-enabled הנגזר מ-note-placement-mode) אינן נכנסות לקטלוג הפקדים
// ולקישורים — הן אינן מרונדרות בלוח ההגדרות.
const internal = registry.filter(r => !r.control).map(r => r.id);
const bindings = registry.filter(r => r.control).map(r => ({
  id: r.id,
  control: r.control,
  panel: r.panel,
  panelKey: Object.entries(PANELS).filter(([, v]) => v === r.panel).map(([k]) => k)[0] || null,
  labelHe: labelFor(r.id),
  type: r.type,
  def: r.default,
  enum: r.enum || null,
  min: r.min != null ? r.min : null,
  max: r.max != null ? r.max : null,
  step: r.step != null ? r.step : null,
  note: r.note || null,
  ...(r.multiline ? { multiline: true } : {})
}));

const out = `// src/ui/bindings.generated.js — **נוצר אוטומטית** ע"י tools/gen-ui-bindings.js (אין לערוך ידנית)
// מקור: src/engine/core/settings-registry.js. מכיל מילולית את כל מזהי הפקדים —
// דרישת סורק dead-control (REQ-GOV-04) — ותוויות עבריות לחיפוש ההגדרות (REQ-UI-07).
// רינדור: settings-panel.js בונה את 12 הפאנלים (Z2) מהמניפסט הזה בלבד.
'use strict';

const BINDINGS = ${JSON.stringify(bindings, null, 2)};

const PANELS = ${JSON.stringify(PANEL_ORDER, null, 2)};

module.exports = { BINDINGS, PANELS };
`;

const outPath = path.join(RED, 'ui', 'precise', 'bindings.generated.js');
fs.writeFileSync(outPath, out, 'utf8');
console.log(`gen-ui-bindings: ${bindings.length} bindings, ${PANEL_ORDER.length} panels → ${path.relative(process.cwd(), outPath)}`);
if (internal.length) console.log(`internal (no-control, engine-only): ${internal.join(', ')}`);
// אימות: כל מזהה פקד מופיע מילולית (סורק dead-control יעבור) — רק לרשומות שיש להן פקד
const missing = registry.filter(r => r.control && !out.includes(`"${r.control}"`));
if (missing.length) { console.error('MISSING CONTROLS:', missing.map(m => m.control)); process.exit(1); }
// אימות D-127: ערך פנימי של המנוע אינו מופיע בקטלוג הפקדים כלל
const leaked = internal.filter(id => out.includes(`"${id}"`));
if (leaked.length) { console.error('INTERNAL KEYS LEAKED INTO CATALOG:', leaked); process.exit(1); }
console.log('all control ids present literally ✓ (internal engine-only keys excluded from catalog)');
