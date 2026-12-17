// src/ui/preview-tab.js — לשונית התצוגה (REQ-UI-05/06: גלילה, זום, קפיצה, סנכרון, ⏬ דיבאג)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * קנבס כהה מאחורי העמודים (S10.1-8 — ריהוט מקצועי). העמודים עצמם נבנים
 * ע"י המקרין הטהור מה-PageModel — מקור יחיד; ה־UI רק עוטף (כפתור ⏬ לכל
 * עמוד — בקשת V21; highlightIssue — כלל 2 Working_rules).
 * **W-2 (השלמת כריתת 9c.4, 27.11):** ענף renderPage של המורשת הוסר —
 * המנוע המאוחד הוא היחיד מאז 2ae45b9/6cc5f76; אין פרופיל legacy ואין רנדרר
 * שני. חסר-מודל = שגיאת פרופיל מפורשת (ב-setResult) — לא נפילה שקטה.
 */

const { renderModelPage } = require('../../engine/output/pagemodel-dom-renderer');
const { createUiIcon } = require('./appearance-manager');

/** פענוח מספר עברי (גימטריה) — עבור "קפיצה לפי מספר עברי". */
const GEMATRIA = { 'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9,
  'י': 10, 'כ': 20, 'ך': 20, 'ל': 30, 'מ': 40, 'ם': 40, 'נ': 50, 'ן': 50, 'ס': 60,
  'ע': 70, 'פ': 80, 'ף': 80, 'צ': 90, 'ץ': 90, 'ק': 100, 'ר': 200, 'ש': 300, 'ת': 400 };
function parseHebrewNumber(s) {
  const t = String(s || '').replace(/[׳״'"’]/g, '').trim();
  if (!t) return null;
  let total = 0, sum = 0; // אלפים (ה׳) נפרדים מהשארית — כלל D-31
  for (const ch of t) {
    if (ch === 'ה' && total === 0 && sum === 0 && t.length > 1 && t[0] === 'ה') { total = 5000; continue; }
    const v = GEMATRIA[ch];
    if (v == null) return null;
    sum += v;
  }
  const n = (total || 0) + sum;
  return n >= 1 ? n : null;
}

/** **S5.2 (12):** חילוץ מספר הגיליון מתצוגתו (page.folioDisplay) — תומך בפורמטים
 * hebrew ("כ״ב"), daf-hebrew ("דף כ״ב"), decimal ("22"/"[22]") ובמסגרות
 * (סוגריים/מרובעים/פרחוני/מעוין — כללי ה-frame של folio.js). null = אין גיליון. */
function folioNumberOf(display) {
  let s = String(display == null ? '' : display).trim();
  if (!s) return null;
  s = s.replace(/^\s*דף\s*/, '');            // daf-hebrew: "דף כ״ב"
  const dec = s.match(/[0-9]+/);               // decimal: "22" / "[22]"
  if (dec) { const d = Number(dec[0]); return d >= 1 ? d : null; }
  const letters = s.replace(/[^\u05D0-\u05EA]/g, ''); // הסרת מסגרות/גרשיים — אותיות בלבד
  return parseHebrewNumber(letters);
}

function buildPreviewTab(doc, opts) {
  const root = doc.createElement('section');
  root.className = 'tab-panel';
  root.setAttribute('role', 'tabpanel');
  root.dataset.tab = 'preview';

  // ---- סרגל כלים (מחולק ל-3 קבוצות: תצוגה וזום | ניווט | ייצוא) ----
  const bar = doc.createElement('div');
  bar.className = 'preview-bar';

  // **D-186:** הכיתוב ירד מהכפתורים — הסמל בלבד + טוליפ (title) בריחוף.
  // setBtnContent(btn, icon, '') — אייקון בלבד; text שאינו ריק עדיין נתמך.
  function setBtnContent(btn, iconName, text) {
    btn.textContent = '';
    if (iconName) btn.appendChild(createUiIcon(doc, iconName, 14));
    if (text) {
      const span = doc.createElement('span');
      span.className = 'btn-label';
      span.textContent = text;
      btn.appendChild(span);
    }
  }

  // **D-04 (U-11/D-124ד/D-158): תצוגת כפולה לפי כיוון כריכה עברי.**
  // כמו ספר עברי כרוך (כריכה מימין): עמודים אי-זוגיים בצד **שמאל**, זוגיים
  // בצד ימין. השורה הראשונה — עמוד 1 לבדו משמאל (הגב של הכריכה מימין);
  // אחריה הצמדים הפיזיים הפונים זה לזה: [3|2], [5|4]… — כמו בספר פתוח.
  // עמודים ריקים (כולל ריקים מכוונים לאי-זוגי) נכנסים למקומם בכפולה.
  // מצב ממשק בלבד (כמו גלילה אנכית/אופקית) — אינו נוגע למנוע/לייצוא.
  let spread = false;
  const spreadBtn = doc.createElement('button');
  spreadBtn.type = 'button'; spreadBtn.className = 'btn btn--toggle btn--icon';
  setBtnContent(spreadBtn, 'spread', '');
  spreadBtn.setAttribute('aria-label', i18n.t('תצוגת כפולה — ספר פתוח, אי-זוגיים משמאל'));
  spreadBtn.setAttribute('aria-pressed', 'false');
  spreadBtn.title = i18n.t('תצוגת כפולה — ספר פתוח (לחץ לעמודים בודדים)');
  spreadBtn.addEventListener('click', () => {
    spread = !spread;
    canvas.classList.toggle('canvas--spread', spread);
    spreadBtn.classList.toggle('active', spread);
    spreadBtn.setAttribute('aria-pressed', spread ? 'true' : 'false');
    setBtnContent(spreadBtn, spread ? 'singlePage' : 'spread', '');
    spreadBtn.title = spread ? 'עמודים בודדים (לחץ לתצוגת כפולה)' : 'תצוגת כפולה — ספר פתוח (לחץ לעמודים בודדים)';
    if (spread && horizontal) { // המצבים מוכרים הדדית — הכפולה היא אנכית
      horizontal = false;
      canvas.classList.remove('canvas--horizontal');
      scrollMode.classList.remove('active');
      scrollMode.setAttribute('aria-pressed', 'false');
      setBtnContent(scrollMode, 'scrollV', '');
      scrollMode.title = i18n.t('גלילה אנכית (לחץ לגלילה אופקית)');
    }
    onVirtualScroll(); // חישוב טווח הרינדור מחדש לפריסה החדשה
  });

  const scrollMode = doc.createElement('button');
  scrollMode.type = 'button'; scrollMode.className = 'btn btn--toggle btn--icon';
  setBtnContent(scrollMode, 'scrollV', '');
  scrollMode.setAttribute('aria-label', i18n.t('החלף מצב גלילה (אנכית/אופקית)'));
  scrollMode.setAttribute('aria-pressed', 'false');
  scrollMode.title = i18n.t('גלילה אנכית (לחץ לגלילה אופקית)');
  let horizontal = false;
  scrollMode.addEventListener('click', () => {
    horizontal = !horizontal;
    canvas.classList.toggle('canvas--horizontal', horizontal);
    scrollMode.classList.toggle('active', horizontal);
    scrollMode.setAttribute('aria-pressed', horizontal ? 'true' : 'false');
    setBtnContent(scrollMode, horizontal ? 'scrollH' : 'scrollV', '');
    scrollMode.title = horizontal ? 'גלילה אופקית (לחץ לגלילה אנכית)' : 'גלילה אנכית (לחץ לגלילה אופקית)';
    if (horizontal && spread) { // אופקי מכבה כפולה — המצבים מוכרים הדדית
      spread = false;
      canvas.classList.remove('canvas--spread');
      spreadBtn.classList.remove('active');
      spreadBtn.setAttribute('aria-pressed', 'false');
      setBtnContent(spreadBtn, 'spread', '');
      spreadBtn.title = i18n.t('תצוגת כפולה — ספר פתוח (לחץ לעמודים בודדים)');
    }
  });

  const zoomOut = doc.createElement('button');
  zoomOut.type = 'button'; zoomOut.className = 'btn btn--icon';
  setBtnContent(zoomOut, 'zoomOut', '');
  zoomOut.setAttribute('aria-label', i18n.t('הקטן תצוגה'));
  const zoomPct = doc.createElement('span');
  zoomPct.className = 'zoom-pct'; zoomPct.textContent = '100%';
  const zoomIn = doc.createElement('button');
  zoomIn.type = 'button'; zoomIn.className = 'btn btn--icon';
  setBtnContent(zoomIn, 'zoomIn', '');
  zoomIn.setAttribute('aria-label', i18n.t('הגדל תצוגה'));
  const zoomFit = doc.createElement('button');
  zoomFit.type = 'button'; zoomFit.className = 'btn btn--icon';
  setBtnContent(zoomFit, 'fitWidth', '');
  zoomFit.setAttribute('aria-label', i18n.t('התאם תצוגה לרוחב החלון'));
  zoomFit.title = i18n.t('התאם לרוחב');

  const jumpInput = doc.createElement('input');
  jumpInput.setAttribute('type', 'text');
  jumpInput.setAttribute('placeholder', i18n.t('דף… (א, כ״ב)'));
  jumpInput.setAttribute('aria-label', i18n.t('קפיצה לעמוד לפי מספר עברי'));
  jumpInput.className = 'jump-input';
  const jumpBtn = doc.createElement('button');
  jumpBtn.type = 'button'; jumpBtn.className = 'btn btn--icon';
  setBtnContent(jumpBtn, 'jump', '');
  jumpBtn.setAttribute('aria-label', i18n.t('עבור לעמוד'));
  jumpBtn.title = i18n.t('עבור לעמוד (לפי מספר עברי או רגיל)');

  const pageIndicator = doc.createElement('span');
  pageIndicator.className = 'page-indicator';
  pageIndicator.setAttribute('aria-live', 'polite');
  pageIndicator.textContent = i18n.t('אין עמודים');

  // **S12 (REQ-EXP-01..04):** סרגל ייצוא — HTML עצמאי / PDF / חבילת ZIP.
  // הפעולות מועברות ל־app-shell (מקור יחיד לטקסט/הגדרות/הרחבות); אין עימוד
  // אוטומטי מהייצוא (F-06) — קריאה בלבד.
  const exportBar = doc.createElement('div');
  exportBar.className = 'export-bar';
  exportBar.setAttribute('role', 'group');
  exportBar.setAttribute('aria-label', i18n.t('ייצוא מסמך'));
  const mkExport = (id, iconName, label, aria) => {
    // **D-186:** אייקון בלבד — הכיתוב (label) עבר לטוליפ לצד ההסבר המלא (aria).
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = (id === 'pdf' ? 'btn btn--export-primary' : 'btn btn--ghost') + ' btn--icon';
    b.dataset.exportKind = id;
    setBtnContent(b, iconName, '');
    b.setAttribute('aria-label', aria);
    b.title = `${label} — ${aria}`;
    b.addEventListener('click', () => opts.onExport && opts.onExport(id));
    exportBtns.push(b);
    return b;
  };
  // **S5.2 (3):** נעילת כפתורי הייצוא בזמן ייצוג מרוחק (PDF/ZIP ב-Worker) — מנע
  // לחיצה כפולה ⇒ שני קבצים. app-shell מפעיל/משחרר דרך setExportBusy.
  const exportBtns = [];
  function setExportBusy(busy) {
    for (const b of exportBtns) b.disabled = !!busy;
  }
  exportBar.appendChild(mkExport('html', 'html', 'HTML עצמאי', 'ייצוא HTML עצמאי חד־קובץ'));
  exportBar.appendChild(mkExport('pdf', 'pdf', 'PDF', 'ייצוא PDF עם טקסט נבחר, סימניות וקישורי תוכן'));
  exportBar.appendChild(mkExport('zip', 'zip', 'חבילת פרויקט', 'ייצוא חבילת פרויקט ZIP (מסמך+הגדרות+הרחבות)'));

  // **D-186 (פירוק השורה העליונה):** כפתור ⚡ «עדקן ועמד מחדש» עבר מהבר
  // העליון לקצה הימני של השורה המרחפת — הקבוצה הראשונה ב-RTL.
  const groupBolt = doc.createElement('div');
  groupBolt.className = 'preview-bar-group preview-bar-group--bolt';
  if (opts.retypesetButton) {
    opts.retypesetButton.classList.add('preview-bolt');
    groupBolt.appendChild(opts.retypesetButton);
  }

  const groupView = doc.createElement('div');
  groupView.className = 'preview-bar-group preview-bar-group--view';
  groupView.setAttribute('role', 'group');
  groupView.setAttribute('aria-label', i18n.t('תצוגה וזום'));
  const sepZoom = doc.createElement('span');
  sepZoom.className = 'preview-bar-sep';
  sepZoom.setAttribute('aria-hidden', 'true');
  groupView.appendChild(scrollMode); groupView.appendChild(spreadBtn); groupView.appendChild(sepZoom);
  groupView.appendChild(zoomOut); groupView.appendChild(zoomPct); groupView.appendChild(zoomIn); groupView.appendChild(zoomFit);

  const groupNav = doc.createElement('div');
  groupNav.className = 'preview-bar-group preview-bar-group--nav';
  groupNav.setAttribute('role', 'group');
  groupNav.setAttribute('aria-label', i18n.t('ניווט עמודים'));
  groupNav.appendChild(jumpInput); groupNav.appendChild(jumpBtn); groupNav.appendChild(pageIndicator);

  const groupExport = doc.createElement('div');
  groupExport.className = 'preview-bar-group preview-bar-group--export';
  groupExport.appendChild(exportBar);

  bar.appendChild(groupBolt); // **D-186:** ⚡ בקצה הימני של השורה המרחפת
  bar.appendChild(groupView);
  bar.appendChild(groupNav);
  bar.appendChild(groupExport);
  root.appendChild(bar);

  // ---- קנבס העמודים (רקע כהה) ----
  const canvas = doc.createElement('div');
  canvas.className = 'preview-canvas';
  canvas.setAttribute('role', 'region');
  canvas.setAttribute('aria-label', i18n.t('תצוגה מקדימה של העמודים'));
  root.appendChild(canvas);

  let zoom = 100;
  let pageEls = new Map(); // pageIndex → element (במצב וירטואלי: רק החלון החי)
  // **9c.3 + W-2:** אין עוד lastResult — מקור העמודים הקנוני הוא virtual.pages
  // (עמודי ה-PageModel בלבד — אין עוד פרופילים). כל הניווט/המחוונים/מפת
  // הגיליונות נגזרים ממנו — אין תלות סמויה ב-result.pages.
  let lastScrollTarget = null;

  // ---- D-84: רינדור מחלונות (virtualization) לספרים ארוכים ----
  // ספר אמת של 1,200+ עמודים = מיליוני צמתי DOM אם מרנדרים הכול — הלשונית
  // קופאת. עד VIRTUAL_THRESHOLD עמודים ההתנהגות הקודמת נשמרת במלואה
  // (רינדור מלא, כל הבדיקות הקיימות עוברות על מסמכים קטנים); מעליו —
  // placeholders בגובה האמיתי ורינדור עצל של חלון סביב הגלילה/היעד.
  const VIRTUAL_THRESHOLD = 60;
  const VIRTUAL_WINDOW = 4; // ריפוד משני צידי הטווח הנראה
  const virtual = { on: false, pages: [], settings: null, rendered: new Set(), phW: 794, phH: 1123, tocLinks: [] };
  // **פרוסה 3 (§2.3) + W-2 (השלמת 9c.4):** המקרין הטהור מה-PageModel הוא
  // הנתיב היחיד — היעדר מודל הוא **שגיאה מפורשת** — לא נפילה שקטה (§2.3).
  let profileError = null;
  let scrollRaf = null;

  /** **D-04:** מקום העמוד בכפולה — משתני CSS שחלים רק תחת ‎.canvas--spread
   * (עמוד p אי-זוגי ⇒ שורה (p+1)/2 בעמודה השמאלית; זוגי ⇒ שורה p/2+1 בעמודה
   * הימנית; עמוד 1 לבדו בשורה הראשונה). נקבע בבניית האלמנט — החלפת המצב
   * אינה דורשת רינדור מחדש. */
  function applySpreadSlot(el, index) {
    const p = index + 1;
    const row = (p % 2 === 1) ? (p + 1) / 2 : (p / 2) + 1;
    const col = (p % 2 === 1) ? 1 : 2;
    el.style.setProperty('--spread-row', String(row));
    el.style.setProperty('--spread-col', String(col));
  }

  /** בניית אלמנט עמוד אחד (מקור יחיד לרינדור מלא ולווירטואלי) — כולל ⏬ ולחיצה.
   * העמוד הוא עמוד PageModel והרינדור טהור מהמודל (§2.2).
   * **9c.3:** מלבני קישורי ה-TOC מועברים למקרין (§4.3 — TOC click).
   * **W-2 (השלמת 9c.4):** ענף ה-renderPage של המורשת הוסר — המקרין מה-
   * PageModel הוא הנתיב היחיד; result.pages אינו נצרך עוד בתצוגה. */
  function buildPageEl(page) {
    const el = renderModelPage(page, virtual.settings, doc, {
      tocLinks: virtual.tocLinks,
      // **D-121 (הכרעה #4 — תמונות מסמך):** פותר resourcePath → data:URI
      // ממאגר הנכסים של האפליקציה — אותם בתים שהועברו לעימוד/ייצוא.
      resolveDocumentAsset: typeof opts.resolveDocumentAsset === 'function' ? opts.resolveDocumentAsset : null,
      // **שלב G (TYP-SHAPING-01):** ספק גופנים מעוצבים — מילים עם רשומות sg
      // מצוירות ממתארי הגליף שבמודל; בלי ספק/גופן המקרין מדווח אבחון גלוי.
      shapedGlyphs: opts.shapedGlyphs || null,
      onDiagnostic: (d) => { if (opts.onModelDiagnostic) opts.onModelDiagnostic(page.index, d); }
    });
    el.classList.add('preview-page');
    // כפתור דיבאג פר־עמוד (V21): גיאומטריה + פרוסת ledger — בלי לגעת ברינדור
    const dbg = doc.createElement('button');
    dbg.type = 'button'; dbg.className = 'page-debug-btn';
    // **D-191:** ⏬ → debug (סוגריים מסולסלים { } עם נקודה).
    dbg.appendChild(createUiIcon(doc, 'debug', 12));
    dbg.title = i18n.t('הורד פרטי עמוד (JSON)');
    dbg.setAttribute('aria-label', i18n.tF('הורד פרטי עמוד {page}', { page: page.index + 1 }));
    dbg.addEventListener('click', (ev) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      opts.onDebugDownload && opts.onDebugDownload(page.index);
    });
    el.appendChild(dbg);
    // לחיצה על עמוד = גלילה אליו + סנכרון סמן (REQ-UI-05)
    el.addEventListener('click', () => {
      lastScrollTarget = page.index;
      pageIndicator.textContent = i18n.tF('עמוד {page} מתוך {total}', { page: page.index + 1, total: virtual.pages.length || 0 });
      opts.onActivatePage && opts.onActivatePage(page.index);
    });
    // **D-03:** עורך תיבות השער — שכבת-על על תיבת השער של עמוד זה (אם הוא שער
    // והעורך פעיל). נקרא בכל רינדור — מלא ווירטואלי כאחד; כשל בעורך אינו חוסם רינדור.
    if (typeof opts.onPageElement === 'function') {
      try { opts.onPageElement(el, page.index); } catch (e) { /* עורך אינו חוסם */ }
    }
    applySpreadSlot(el, page.index); // **D-04:** מקום בכפולה (בתוקף רק כשהמצב דלוק)
    return el;
  }

  /** placeholder קל בגובה/רוחב האמיתי של העמוד (מהתבנית — מקור יחיד). */
  function makePlaceholder(i) {
    const ph = doc.createElement('div');
    ph.className = 'preview-page preview-page--placeholder';
    ph.setAttribute('data-page-index', String(i));
    ph.setAttribute('aria-hidden', 'true');
    applySpreadSlot(ph, i); // **D-04:** מקום בכפולה גם ל-placeholder (וירטואלי)
    const page = virtual.pages[i];
    // **פרוסה 3 (§2.5) + W-2:** מידות ה-placeholder מה-PageModel — כל עמודי
    // המודל נושאים geometry; נפילה לגודל ברירת-המחדל רק אם הוא חסר.
    const g = page && page.geometry;
    const w = (g && g.width) || virtual.phW;
    const h = (g && g.height) || virtual.phH;
    if (ph.style) { ph.style.width = `${w}px`; ph.style.height = `${h}px`; }
    return ph;
  }

  // עזרי DOM עמידים גם ל-shim של הבדיקות (אין insertBefore/removeChild שם —
  // children הוא מערך פשוט; בדפדפן נעשה שימוש ב-API האמיתי).
  function domInsertBefore(parent, ref, el) {
    if (typeof parent.insertBefore === 'function') { parent.insertBefore(el, ref); return; }
    if (Array.isArray(parent.children)) {
      const i = parent.children.indexOf(ref);
      if (i >= 0) { parent.children.splice(i, 0, el); el.parentNode = parent; return; }
    }
    parent.appendChild(el);
  }
  function domRemove(parent, el) {
    if (typeof parent.removeChild === 'function') { parent.removeChild(el); return; }
    if (Array.isArray(parent.children)) {
      const i = parent.children.indexOf(el);
      if (i >= 0) parent.children.splice(i, 1);
    }
  }

  /** רינדור עצל של עמוד i (החלפת placeholder באלמנט החי). */
  function ensureRendered(i) {
    if (pageEls.has(i)) return;
    const el = buildPageEl(virtual.pages[i]);
    const cur = canvas.children[i] || null; // ה-placeholder באותו מקום בסדר
    if (cur && cur.classList && cur.classList.contains && cur.classList.contains('preview-page--placeholder') && cur.parentNode) {
      domInsertBefore(cur.parentNode, cur, el);
      domRemove(cur.parentNode, cur);
    } else if (cur) {
      domInsertBefore(canvas, cur, el);
    } else {
      canvas.appendChild(el);
    }
    pageEls.set(i, el);
    virtual.rendered.add(i);
  }

  /** שחרור עמוד רחוק חזרה ל-placeholder (שמירה על DOM קטן וקבוע). */
  function unrenderPage(i) {
    const el = pageEls.get(i);
    if (!el) return;
    const ph = makePlaceholder(i);
    if (el.parentNode) {
      domInsertBefore(el.parentNode, el, ph);
      domRemove(el.parentNode, el);
    } else {
      canvas.appendChild(ph);
    }
    pageEls.delete(i);
    virtual.rendered.delete(i);
  }

  /** רינדור טווח [lo,hi] ושחרור המרוחקים ממנו (בתוספת ריפוד). */
  function renderWindow(lo, hi) {
    if (!virtual.on) return;
    const n = virtual.pages.length;
    const a = Math.max(0, lo), b = Math.min(n - 1, hi);
    for (let i = a; i <= b; i++) ensureRendered(i);
    for (const i of [...virtual.rendered]) {
      if (i < a - VIRTUAL_WINDOW || i > b + VIRTUAL_WINDOW) unrenderPage(i);
    }
  }

  /** אומדן הטווח הנראה מהגלילה — יחסי (עמיד לזום/מרווחים): scrollTop/scrollHeight × n.
   *  הגולל האמיתי הוא root (.tab-panel עם overflow:auto) — לא ה-canvas.
   * **S5.2 (6):** במצב אופקי הגולל האמיתי הוא ה-canvas (overflow-x) — המיפוי
   *  האנכי נשאר תמיד על ~0 (אין גלילה אנכית) ⇒ בספרים >60 עמודים העמודים
   *  שמעבר ~51% לעולם לא רונדרו (תיבות ריקות). במצב אופקי — טווח לפי גאומטריה
   *  אופקית; המצב האנכי נשאר בדיוק כפי שהיה. */
  function visibleRange() {
    const n = virtual.pages.length;
    if (!n) return [0, 0];
    if (horizontal) {
      const hr = horizontalVisibleRange();
      if (hr) return hr;
    }
    const scroller = (root.scrollHeight || root.clientHeight) ? root : canvas;
    const sh = scroller.scrollHeight, st = scroller.scrollTop, ch = scroller.clientHeight;
    if (!n || !sh || !isFinite(sh) || !isFinite(st) || !isFinite(ch)) return [0, 0];
    const first = Math.max(0, Math.floor((st / sh) * n) - 1);
    const last = Math.min(n - 1, Math.ceil(((st + ch) / sh) * n));
    return [first, last];
  }

  /** **S5.2 (6):** הריווח בין עמודים במצב אופקי — תואם ל-gap של .preview-canvas
   *  ב-styles.css (24px). נצרך למודל המצטבר בסביבות בלי מנוע פריסה. */
  const H_GAP = 24;

  /** מיקומי עמודים לאורך ציר הזרימה (0=תחילת הזרימה): [x0,x1] לכל עמוד —
   *  רוחבי התבניות בפועל + ריווח. משמש את הטווח הנראה במצב אופקי. */
  function horizontalPageExtents() {
    const out = [];
    let x = 0;
    for (let i = 0; i < virtual.pages.length; i++) {
      const pg = virtual.pages[i];
      // **W-2 (השלמת 9c.4):** עמודי המודל בלבד — geometry (אין עוד template).
      const w = (pg && pg.geometry && Number(pg.geometry.width) > 0) ? Number(pg.geometry.width) : virtual.phW;
      out.push([x, x + w]);
      x += w + H_GAP;
    }
    return out;
  }

  /** **S5.2 (6):** הטווח הנראה במצב אופקי. 1) דפדפן: מלבן הקנבס (הגולל) מול
   *  מלבני העמודים — פיזי, עמיד ל-RTL (dir=rtl: הזרימה מתחילה מימין), לזום
   *  (transform נכלל ב-getBoundingClientRect) ולסדר placeholders/חיים.
   *  2) נפילה (shim/בדיקות, בלי מנוע פריסה): מודל מצטבר + חלון לפי
   *  scrollLeft/clientWidth/scrollWidth (RTL מודרני: שלילי מהקצה הימני=התחלה).
   *  null = אין גאומטריה — הקורא ייפול למסלול האנכי המקורי. */
  function horizontalVisibleRange() {
    const n = virtual.pages.length;
    if (!n) return null;
    if (typeof canvas.getBoundingClientRect === 'function'
      && canvas.children.length === n
      && canvas.children[0] && typeof canvas.children[0].getBoundingClientRect === 'function') {
      try {
        const cr = canvas.getBoundingClientRect();
        if (cr && Number.isFinite(cr.width) && cr.width > 0) {
          let first = -1, last = -1;
          for (let i = 0; i < n; i++) {
            const el = canvas.children[i];
            if (!el || typeof el.getBoundingClientRect !== 'function') continue;
            const r = el.getBoundingClientRect();
            if (!r || !Number.isFinite(r.width) || r.width <= 0) continue;
            if (r.right > cr.left + 1 && r.left < cr.right - 1) {
              if (first < 0) first = i;
              last = i;
            }
          }
          if (first >= 0) return [first, last];
        }
      } catch (e) { /* נפילה למודל החשבוני */ }
    }
    const st = canvas.scrollLeft, cw = canvas.clientWidth, sw = canvas.scrollWidth;
    if (typeof st !== 'number' || typeof cw !== 'number' || typeof sw !== 'number') return null;
    if (!isFinite(st) || !isFinite(cw) || !isFinite(sw) || cw <= 0 || sw <= 0) return null;
    const ext = horizontalPageExtents();
    // RTL: מודרני — scrollLeft ≤ 0 (0=התחלה, שלילי=התקדמות); מורשת — חיובי הפוך
    const S = st <= 0 ? -st : Math.max(0, (sw - cw) - st);
    const viewEnd = S + cw;
    let first = -1, last = -1;
    for (let i = 0; i < n; i++) {
      const [x0, x1] = ext[i];
      if (x1 > S && x0 < viewEnd) {
        if (first < 0) first = i;
        last = i;
      }
    }
    return first >= 0 ? [first, last] : null;
  }

  function onVirtualScroll() {
    scrollRaf = null;
    if (!virtual.on) return;
    const [a, b] = visibleRange();
    renderWindow(a, b);
  }
  // D-84: מאזין גלילה על הגורר האמיתי (.tab-panel = root); ה-canvas עצמו אינו גולל.
  // (במצב אופקי ה-canvas גולל אופקית — מאזין כפול, passive, נטול השפעה כשאין גלילה.)
  const onScrollMaybe = () => {
    if (!virtual.on || scrollRaf) return;
    scrollRaf = (typeof requestAnimationFrame === 'function')
      ? requestAnimationFrame(onVirtualScroll)
      : setTimeout(onVirtualScroll, 16);
  };
  root.addEventListener('scroll', onScrollMaybe, { passive: true });
  canvas.addEventListener('scroll', onScrollMaybe, { passive: true });

  // קישורי TOC (#page-N) — סנכרון לחיצה (REQ-UI-05: "TOC click sync").
  // רישום חד־פעמי מחוץ ל־setResult — אין הצטברות מאזינים.
  canvas.addEventListener('click', (ev) => {
    let n = ev && ev.target;
    while (n && n !== canvas) {
      const href = n.getAttribute && n.getAttribute('href');
      if (href && href.startsWith('#page-')) {
        if (ev.preventDefault) ev.preventDefault();
        const idx = Number(href.slice(6));
        if (Number.isFinite(idx)) { lastScrollTarget = idx; opts.onActivatePage && opts.onActivatePage(idx); }
        return;
      }
      n = n.parentNode;
    }
  });

  function setZoom(pct) {
    zoom = Math.max(25, Math.min(400, Math.round(pct)));
    zoomPct.textContent = `${zoom}%`;
    canvas.dataset.zoom = String(zoom);
    // **03.11(ג):** הזום בפועל — משתנה CSS שנצרך ע"י .preview-canvas[data-zoom]
    // .preview-page{transform:scale(var(--zoom,1))}. בעבר הוגדר רק המאפיין
    // data-zoom בלי אף כלל שמכפיל — הזום לא עשה דבר בתצוגה.
    if (canvas.style && typeof canvas.style.setProperty === 'function') {
      canvas.style.setProperty('--zoom', String(zoom / 100));
    }
    if (canvas.dataset) canvas.dataset.fit = '';
  }
  zoomOut.addEventListener('click', () => setZoom(zoom - 10));
  zoomIn.addEventListener('click', () => setZoom(zoom + 10));
  zoomFit.addEventListener('click', () => setZoomFit());
  function setZoomFit() {
    canvas.dataset.fit = 'width';
    // **03.11(ג):** התאמה לרוחב בפועל — חישוב מרוחב הגורר (בדפדפן) ומרחב
    // העמוד; בסביבת בדיקות/ה-shim אין מידות — נשאר התווית בלבד (כמו קודם).
    try {
      const avail = (typeof root.clientWidth === 'number' ? root.clientWidth : 0) - 48;
      const pw = virtual.phW || 794;
      if (avail > 0 && pw > 0) {
        setZoom(Math.round((avail / pw) * 100));
        zoomPct.textContent = i18n.t('רוחב');
      } else {
        zoomPct.textContent = i18n.t('רוחב');
      }
    } catch (e) { zoomPct.textContent = i18n.t('רוחב'); }
  }
  // Ctrl+wheel = זום (REQ-UI-05)
  canvas.addEventListener('wheel', (ev) => {
    if (ev && ev.ctrlKey) {
      if (ev.preventDefault) ev.preventDefault();
      setZoom(zoom + (ev.deltaY < 0 ? 10 : -10));
    }
  });

  // ---- ניהול עמודים ----
  // **S5.2 (12):** מפת גיליון→אינדקס לקפיצה לפי מספר עברי — אל העמוד שמציג
  // את הגיליון המבוקש, לא אל האינדקס הפיזי (פער מלא כשעמודי שער/תוכן אינם
  // נספרים). עמוד ללא גיליון נכנס תחת אינדקס+1 (ההתנהגות הקודמת).
  // **9c.3:** המקור הוא virtual.pages — עמודי ה-PageModel בפרופיל המאוחד
  // (folioDisplay קיים בכל עמוד מודל) או result.pages במורשת. נבנית אחרי
  // קביעת מקור העמודים ב-setResult.
  let folioIndex = new Map();
  function rebuildFolioIndex() {
    folioIndex = new Map();
    const pages = virtual.pages || [];
    // **D-108:** הגיליון חשוף (בלי גרש/גרשיים ובלי מפריד אלפים) — פענוח מספרי
    // מהטקסט עמום באלפים ('אקפ' = 1180 אך גם 181 בסכימה פשוטה). לכן, לעמודים
    // שמציגים גיליון, מקור המפתחה המספרי הוא page.pageNumber (קיים בשני
    // הפרופילים) במקום פענוח הטקסט. סמנטיקת S5.2 (12) נשמרת בדיוק: רק עמוד
    // שמציג גיליון תופס את מספרו; עמוד ללא גיליון (שער/תוכן/פתיחה מדוכאת)
    // נכנס תחת אינדקס+1 במעבר השני.
    for (let i = 0; i < pages.length; i++) { // מעבר ראשון: גיליון מוצג — מספר קנוני
      const pg = pages[i] || {};
      if (!pg.folioDisplay) continue;
      const n = (typeof pg.pageNumber === 'number' && pg.pageNumber >= 1)
        ? pg.pageNumber
        : folioNumberOf(pg.folioDisplay);
      if (n != null && !folioIndex.has(n)) folioIndex.set(n, i);
    }
    for (let i = 0; i < pages.length; i++) { // מעבר שני: בלי גיליון — מספר פיזי (אם פנוי)
      if (folioNumberOf(pages[i] && pages[i].folioDisplay) != null) continue;
      const phys = i + 1;
      if (!folioIndex.has(phys)) folioIndex.set(phys, i);
    }
  }

  /** **S5.2 (7):** עוגן הגלילה הנוכחי — היעד האחרון שהמשתמש קיפץ/לחץ אליו,
   *  ואם אין — העמוד העליון הנראה (וירטואלי/רגיל). לשחזור אחרי רינדור־קל. */
  function currentScrollAnchor() {
    if (lastScrollTarget != null) return lastScrollTarget;
    const [a] = visibleRange();
    return a || 0;
  }

  function setResult(serializedResult, settings, options) {
    // **S5.2 (7):** keepView — רינדור־קל (רקע/קישוט) שומר זום ויעד גלילה;
    // מסמך חדש באמת (בלי options) ממשיך לאפס תצוגה כמקודם.
    const keepView = !!(options && options.keepView);
    const prevZoom = keepView ? zoom : null;
    const anchor = keepView ? currentScrollAnchor() : null;
    canvas.textContent = '';
    pageEls = new Map();
    // **פרוסה 3 (§2.3) + W-2 (השלמת 9c.4):** אין עוד פרופילים — המקרין מה-
    // PageModel הוא הנתיב היחיד. חסר-מודל = שגיאה מפורשת וגלויה — שום
    // נפילה שקטה לרנדרר הישן (§2.3). options.profile נשמר לתאימות קריאה
    // בלבד (app-shell מעביר 'unified') ואינו משנה התנהגות.
    const modelPages = (options && options.pageModel && Array.isArray(options.pageModel.pages)) ? options.pageModel.pages : null;
    profileError = null;
    if (!modelPages) {
      profileError = 'פרופיל מאוחד ללא PageModel — שגיאה מפורשת (אין נפילה שקטה לרנדרר הישן)';
      if (opts.onProfileError) opts.onProfileError(profileError);
      const errEl = doc.createElement('div');
      errEl.className = 'preview-profile-error';
      errEl.setAttribute('role', 'alert');
      errEl.textContent = profileError;
      canvas.appendChild(errEl);
      virtual.on = false; virtual.pages = []; virtual.rendered = new Set();
      folioIndex = new Map(); // **9c.3:** אין עמודים — אין מפת גיליונות
      pageIndicator.textContent = i18n.t('שגיאת פרופיל — אין מודל עמוד');
      return;
    }
    // **9c.3 + W-2:** מקור העמודים הקנוני — עמודי ה-PageModel בלבד (ענף
    // result.pages של המורשת הוסר בהשלמת 9c.4 — הפרמטר serializedResult
    // נשמר לתאימות חתימה ואינו נקרא). מכאן ואילך הכל נגזר מ-virtual.pages.
    const pageSource = modelPages;
    // **9c.3 (§4.3):** מלבני קישורי ה-TOC מהמודל — מועברים למקרין (קליק מסונכרן).
    virtual.tocLinks = (options && options.pageModel && options.pageModel.document && Array.isArray(options.pageModel.document.tocLinks))
      ? options.pageModel.document.tocLinks : [];
    virtual.on = Array.isArray(pageSource) && pageSource.length > VIRTUAL_THRESHOLD;
    virtual.settings = settings;
    virtual.pages = pageSource;
    virtual.rendered = new Set();
    rebuildFolioIndex(); // **S5.2 (12) + 9c.3:** מהמקור הקנוני (virtual.pages)
    if (!virtual.on) {
      // מסמך קטן — רינדור מלא (ההתנהגות המקורית, ללא שינוי)
      for (const page of virtual.pages) {
        const el = buildPageEl(page);
        canvas.appendChild(el);
        pageEls.set(page.index, el);
      }
    } else {
      // ספר ארוך — placeholders לכולם + חלון חי ראשוני (D-84)
      // **פרוסה 3 (§2.5) + W-2:** המידות מ-geometry של המודל (אין עוד תבניות מורשת).
      const p0 = virtual.pages[0] || {};
      virtual.phW = (p0.geometry && p0.geometry.width) || 794;
      virtual.phH = (p0.geometry && p0.geometry.height) || 1123;
      for (let i = 0; i < virtual.pages.length; i++) {
        const ph = makePlaceholder(i);
        canvas.appendChild(ph);
      }
      renderWindow(0, Math.min(2 * VIRTUAL_WINDOW, virtual.pages.length - 1));
    }
    pageIndicator.textContent = virtual.pages.length
      ? i18n.tF('עמוד 1 מתוך {total}', { total: virtual.pages.length }) + (virtual.on ? i18n.t(' (תצוגת חלון)') : '') : i18n.t('אין עמודים');
    if (keepView) {
      // **S5.2 (7) + D-184:** שחזור הזום והיעד שנשמרו לפני פינוי הקנבס (scrollToPage
      // מעדכן גם את מחוון העמוד; קיטום לטווח העמודים החדש אם המסמך התקצר);
      // רק מסמך חדש באמת מאפס ל-100% ולראש.
      setZoom(prevZoom != null ? prevZoom : 100);
      if (anchor != null && virtual.pages.length > 0) scrollToPage(Math.min(anchor, virtual.pages.length - 1));
    } else {
      lastScrollTarget = null;
      setZoom(100);
    }
  }

  /** **עריכה מיידית:** החלפת עמודי פרק בלבד. כשמספר העמודים לא השתנה מוחלפים רק
   *  העמודים החיים של הפרק; אחרת התצוגה נבנית מחדש ומיקום הגלילה נשמר. */
  function updatePages(model, changed, countChanged) {
    if (countChanged || !virtual.pages.length) {
      const top = root.scrollTop, left = canvas.scrollLeft;
      setResult(null, virtual.settings, { keepView: true, pageModel: model });
      root.scrollTop = top; canvas.scrollLeft = left;
      if (virtual.on) onVirtualScroll();
      return;
    }
    virtual.pages = model.pages;
    virtual.tocLinks = (model.document && model.document.tocLinks) || [];
    rebuildFolioIndex();
    for (const i of changed) {
      const old = pageEls.get(i);
      if (!old) continue;
      const el = buildPageEl(model.pages[i]);
      domInsertBefore(old.parentNode, old, el);
      domRemove(old.parentNode, old);
      pageEls.set(i, el);
    }
  }

  /** העמוד נראה (גם חלקית) בחלון התצוגה? */
  function isPageVisible(i) {
    const el = pageEls.get(i);
    if (!el || !el.getBoundingClientRect) return false;
    const a = el.getBoundingClientRect(), b = root.getBoundingClientRect();
    return a.bottom > b.top + 40 && a.top < b.bottom - 40 && a.right > b.left && a.left < b.right;
  }

  function scrollToPage(pageIndex) {
    lastScrollTarget = pageIndex;
    if (virtual.on) renderWindow(pageIndex - VIRTUAL_WINDOW, pageIndex + VIRTUAL_WINDOW); // D-84: רינדור לפני גלילה
    const el = pageEls.get(pageIndex);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
    // **9c.3:** המחוון מ-virtual.pages — מקור הקנוני (לא result.pages)
    pageIndicator.textContent = i18n.tF('עמוד {page} מתוך {total}', { page: pageIndex + 1, total: virtual.pages.length });
  }

  // קפיצה לפי מספר עברי — שקוף לפורמט המספור שנבחר (hebrew/daf-hebrew)
  function jumpByHebrew(text) {
    let n = parseHebrewNumber(text);
    if (n == null) {
      // **S5.2 (12):** קלט עשרוני נקלט גם — פורמט decimal מציג ספרות בגיליון
      const dec = String(text == null ? '' : text).trim();
      if (/^[0-9]+$/.test(dec)) n = Number(dec);
    }
    if (n == null) { pageIndicator.textContent = i18n.t('מספר עברי לא תקין'); return null; }
    // **S5.2 (12):** גיליון אמיתי (folioDisplay) גובר על האינדקס הפיזי; עמודים
    // ללא גיליון נכנסו למפה תחת אינדקס+1 — מספר שאינו במפה ⇒ "אין עמוד".
    // **9c.3:** הבדיקה היא על virtual.pages (המקור הקנוני), לא על result.
    const idx = folioIndex.has(n) ? folioIndex.get(n) : null;
    if (idx == null || !virtual.pages.length) {
      pageIndicator.textContent = i18n.tF('אין עמוד {n}', { n: n }); return null;
    }
    scrollToPage(idx);
    return idx;
  }
  jumpBtn.addEventListener('click', () => jumpByHebrew(jumpInput.value));

  // ---- highlightIssue (כלל 2 — Working_rules) ----
  let highlighted = [];
  function clearHighlights() {
    for (const { el } of highlighted) {
      el.classList.remove('issue-flash');
      el.removeAttribute('data-issue-id');
      if (el.style) { el.style.outline = ''; el.style.outlineOffset = ''; }
    }
    highlighted = [];
  }
  /**
   * הדגשת ממצא: העמוד מסומן באופן נראה (מחלקה + קו מיתאר inline — הוכחת
   * נראות גם בלי CSS חיצוני); אם ב־target מזהה טוקן (t\d+) — גם שורותיו מסומנות.
   */
  function highlightIssue(finding) {
    clearHighlights();
    if (!finding) return;
    const idx = finding.page != null ? Number(finding.page) : null;
    if (virtual.on && idx != null && Number.isFinite(idx)) renderWindow(idx - VIRTUAL_WINDOW, idx + VIRTUAL_WINDOW); // D-84
    const el = (idx != null && Number.isFinite(idx)) ? pageEls.get(idx) : null;
    if (el) {
      el.classList.add('issue-flash');
      el.setAttribute('data-issue-id', finding.id || '');
      if (el.style) { el.style.outline = '3px solid #e03131'; el.style.outlineOffset = '-3px'; }
      highlighted.push({ el });
    }
    // שורות הטוקן המעורב (אם יסומן במטרה) — סימון פנימי נראה
    const tm = String(finding.target || '').match(/t\d+/);
    if (tm && el) {
      const lines = el.querySelectorAll ? el.querySelectorAll('.line') : [];
      for (const ln of lines) {
        if (ln.dataset && ln.dataset.tokenId === tm[0]) {
          ln.classList.add('issue-flash');
          if (ln.style) ln.style.backgroundColor = 'rgba(224,49,49,.15)';
          highlighted.push({ el: ln });
        }
      }
    }
    if (idx != null && Number.isFinite(idx)) scrollToPage(idx);
  }

  /** סימון יעד סמן (כיוון א׳ של הסנכרון) — הבזק עדין */
  function setCaretHighlight(pageIndex) {
    for (const [, el] of pageEls) el.classList.remove('caret-target');
    if (virtual.on) renderWindow(pageIndex - VIRTUAL_WINDOW, pageIndex + VIRTUAL_WINDOW); // D-84
    const el = pageEls.get(pageIndex);
    if (el) el.classList.add('caret-target');
  }

  return {
    root, setResult, updatePages, isPageVisible, scrollToPage, jumpByHebrew, highlightIssue, clearHighlights, setCaretHighlight,
    setExportBusy, // **S5.2 (3):** נעילת כפתורי הייצוא בזמן ייצוא מרוחק (מנע לחיצה כפולה)
    getZoom: () => zoom, _lastScrollTarget: () => lastScrollTarget,
    // D-84: חשיפה לבדיקות/אבחון של מצב הווירטואליזציה
    isVirtual: () => virtual.on,
    getRenderedCount: () => pageEls.size,
    getPageCount: () => virtual.pages.length
  };
}

module.exports = { buildPreviewTab, parseHebrewNumber };
