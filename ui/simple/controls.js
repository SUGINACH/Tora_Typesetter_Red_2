// ui/simple/controls.js — מה מוצג בממשק הפשוט: סעיפים, ובכל סעיף פקדים על הגדרות שברישום
'use strict';

/**
 * שדות של פקד:
 *   key     ההגדרה. keys: כמה הגדרות שמשתנות יחד (הסוג והטווח לפי הראשונה)
 *   label   השם בממשק הפשוט. hint: משפט אחד, רק כשהשם אינו מספיק; {v} בו = ההגדרה hintValue
 *   options הערכים שמוצגים ושמותיהם. בלי השדה: כל הערכים שברישום, בשמות הרגילים
 *   cards   בחירה בתמונות. percent: הערך מוצג באחוזים. unit, step: יחידה וגודל הצעד
 *   when    (settings) => boolean: הפקד מוצג רק כשיש לו השפעה
 *   meta    שורות בראש הטקסט שגוברות על ההגדרה
 * more = הקבוצה בממשק המדויק שבה שאר ההגדרות של הסעיף.
 *
 * פקד חדש נכנס לכאן רק אחרי שנבדק שהוא משנה את הספר: tests/simple-controls.test.js.
 */

const HEADING_FONTS = [0, 1, 2, 3, 4, 5, 6].map((n) => `heading-${n}-font`).concat('siman-font');
const on = (key) => (s) => s[key] === true;
const opensWithWord = (s) => s['first-word-mode'] === 'drop' || s['first-word-mode'] === 'inline';
const hasIndex = (s) => s['index-sources-enabled'] === true || s['index-subjects-enabled'] === true;
const anchored = (s) => s['heading-7-mode'] === 'side-note';
const hasPageNum = (s) => s['page-num-position'] !== 'none';

const SECTIONS = [
  { title: 'טקסט', more: 'TYPO', fonts: true, controls: [
    { key: 'body-font', label: 'גופן' },
    { key: 'body-font-size-pt', label: 'גודל', unit: 'נק׳', step: 0.5 },
    { key: 'body-line-height', label: 'מרווח בין השורות', step: 0.02 },
    { key: 'grid-block-gap-pct', label: 'רווח בין הפסקאות', unit: '%', step: 0.5 },
    { key: 'body-last-line-align', label: 'השורה האחרונה בפסקה' },
    { key: 'paren-style-scale', label: 'גודל הטקסט שבסוגריים', percent: true, step: 1 }
  ] },
  { title: 'פתיחת פסקה', more: 'TYPO', controls: [
    { key: 'first-word-mode', label: 'סגנון הפתיחה', cards: true },
    { key: 'first-word-font', label: 'גופן המילה הראשונה', when: opensWithWord },
    { key: 'first-word-size-em', label: 'גודל המילה הראשונה', percent: true, step: 5, when: opensWithWord }
  ] },
  { title: 'עמוד', more: 'GRID', controls: [
    { key: 'page-size', label: 'גודל הדף', options: { A4: 'A4', '17x24': '17×24 ס״מ' }, hint: 'ב-17×24 העמוד כולו מוקטן, גם האותיות.' },
    { key: 'column-divider-style', label: 'קו בין הטורים' },
    { key: 'page-num-position', label: 'מספר העמוד בתחתית', options: { 'bottom-center': 'באמצע', none: 'בלי מספר' } },
    { key: 'page-num-format', label: 'צורת המספר', when: hasPageNum, options: { hebrew: 'אותיות', decimal: 'ספרות', 'daf-hebrew': 'המילה «דף» ואות' } },
    { key: 'page-num-clean-language', label: 'לשון נקייה (ער במקום רע)', when: hasPageNum },
    { key: 'page-num-frame', label: 'מסגרת למספר', when: hasPageNum }
  ] },
  { title: 'כותרת עליונה', more: 'HEADERS', controls: [
    { key: 'header-enabled', label: 'כותרת עליונה בכל עמוד' },
    { key: 'header-preset', label: 'מה כתוב בה', when: on('header-enabled'), options: { 'split-title': 'שם הספר בצדדים, הסימן באמצע', 'two-headings': 'החלק מימין, הסימן משמאל' } },
    { key: 'header-long-title', label: 'שם ארוך מדי', when: on('header-enabled'), options: { full: 'כמו שהוא', dots: 'מקוצר, עם שלוש נקודות', vechu: 'מקוצר, עם «וכו׳»' } },
    { key: 'header-separator-line', label: 'קו מתחתיה', when: on('header-enabled'), options: { none: 'ללא', gray: 'אפור', black: 'שחור' } }
  ] },
  { title: 'כותרות וסימנים', more: 'HEADINGS', controls: [
    { keys: HEADING_FONTS, label: 'גופן לכל הכותרות' },
    { key: 'heading-1-size-pt', label: 'גודל שם החלק', unit: 'נק׳', step: 0.5 },
    { key: 'heading-2-size-pt', label: 'גודל שם הסימן', unit: 'נק׳', step: 0.5 },
    { key: 'heading-3-size-pt', label: 'גודל כותרת המשנה', unit: 'נק׳', step: 0.5 },
    { key: 'side-note-anchor', label: 'כותרת הצד עומדת מול', when: anchored, options: { top: 'ראש הפסקה', middle: 'אמצע הפסקה', bottom: 'סוף הפסקה' } },
    { key: 'side-note-offset-mm', label: 'הזזת כותרת הצד (מינוס = למעלה)', unit: 'מ״מ', step: 0.5, when: anchored },
    { key: 'siman-enabled', label: 'המילה «סימן» ומספרו מעל הכותרת' },
    { key: 'siman-size-pt', label: 'גודל שורת הסימן', unit: 'נק׳', step: 0.5, when: on('siman-enabled') },
    { key: 'siman-reset-on-part', label: 'הסימנים מתחילים מא׳ בכל חלק', when: on('siman-enabled') },
    { key: 'chapter-end-ornament', label: 'עיטור בסוף סימן', options: { none: 'ללא', pyramid: 'פירמידה', lance: 'חנית', shoshanta: 'שושנה', scroll: 'מגילה' } }
  ] },
  { title: 'שערים', more: 'THEMES', controls: [
    { key: 'shaar-main-enabled', label: 'שער ראשי' },
    { key: 'shaar-title-size-pt', label: 'גודל שם הספר בשער', unit: 'נק׳', step: 1, when: on('shaar-main-enabled') },
    { key: 'shaar-back-enabled', label: 'עמוד נוסף אחרי השער' },
    { key: 'shaar-sub-enabled', label: 'שער לכל חלק' },
    { key: 'odd-start-h1', label: 'חלק נפתח תמיד בעמוד אי-זוגי' }
  ] },
  { title: 'פרטי הספר', more: 'THEMES', controls: [
    { key: 'imud-book-title', label: 'שם הספר', meta: ['שם הספר', 'ספר', 'title'] },
    { key: 'imud-book-subtitle', label: 'נושא', meta: ['נושא'] },
    { key: 'imud-book-author', label: 'המחבר', meta: ['שם המחבר'] }
  ] },
  { title: 'הערות', more: 'NOTES', controls: [
    { key: 'footnote-body-size-pt', label: 'גודל הכתב', unit: 'נק׳', step: 0.5 },
    { key: 'footnote-columns', label: 'טורים' },
    { key: 'footnote-marker-style', label: 'סימון ההערות', options: { hebrew: 'א. ב. ג.', 'hebrew-geresh': 'א׳ ב׳ ג׳', decimal: '1 2 3', parenthesis: '(1) (2) (3)', asterisk: 'כוכביות' } },
    { key: 'footnote-marker-superscript', label: 'הסימן בגוף הטקסט מוגבה' },
    { key: 'footnote-run-on', label: 'הערה מתחילה בשורה שבה נגמרה הקודמת' },
    { key: 'footnote-reset-policy', label: 'המספור מתחיל מחדש', options: { section: 'בכל חלק', chapter: 'בכל פרק', page: 'בכל עמוד', continuous: 'אף פעם' } },
    { key: 'footnote-separator-rule', label: 'קו מעל ההערות' },
    { key: 'fn-placement-mode', label: 'כשאין מקום להערה בעמוד', options: { 'same-page': 'היא נפתחת בעמוד של הסמן', 'body-first': 'היא עוברת לעמוד הבא' } },
    { key: 'fn2-enabled', label: 'מקורות בנפרד מההערות', hint: 'הערה שנפתחת ב«{v}» עוברת למערכת שנייה בתחתית העמוד.', hintValue: 'fn2-prefix' }
  ] },
  { title: 'תוכן ומפתחות', more: 'TOC', controls: [
    { key: 'toc-general-enabled', label: 'תוכן עניינים כללי' },
    { key: 'toc-general-style', label: 'סגנון התוכן הכללי', cards: true, when: on('toc-general-enabled') },
    { key: 'toc-detail-enabled', label: 'תוכן עניינים מפורט' },
    { key: 'toc-detail-style', label: 'סגנון התוכן המפורט', cards: true, when: on('toc-detail-enabled') },
    { key: 'index-sources-enabled', label: 'מפתח מקורות' },
    { key: 'index-subjects-enabled', label: 'מפתח נושאים' },
    { key: 'index-columns', label: 'טורים במפתחות', when: hasIndex, options: { 1: 'טור אחד', 2: 'שני טורים', 3: 'שלושה טורים' } }
  ] }
];

module.exports = { SECTIONS };
