// src/engine/output/export-api.js — Export orchestrator: HTML standalone / PDF / ZIP bundle (S12.1, REQ-EXP-01..04)
'use strict';

/**
 * מנהה הייצוא — נקודת הכניסה האחידה של שלושת הנתיבים:
 *  - exportHtml(result, settings, doc): HTML עצמאי חד־קובץ (dir=rtl, @page, offline);
 *  - exportPdf(text, settings, fontBytes): PDF עם טקסט אמיתי + סימניות + קישורי TOC
 *    + סימני חיתוך. **מסלול מדידה עקבי:** העימוד לייצוא רץ עם measure-impl=font-metrics
 *    והגופן המוטמע — שבירות השורות והרוחבים בפועל מאותו גופן (מקור גיאומטריה יחיד);
 *  - exportProjectZip / importProjectZip: חבילת פרויקט ZIP מובנית (JSON — לא תבניות מחרוזות).
 *
 * דטרמיניזם בכל הנתיבים: אין Date.now; סדר קבוע; ייצוא כפול ⇒ בתים זהים.
 */

// **D-65 הפרדת חבילות:** המודולים להלן בטוחים־דפדפן (אין fs/pipeline) ונאגדים
// גם בחבילת ה־UI. הנתיבים הכבדים (PDF/ZIP מלאים — pipeline+גופן+בינארי) נטענים
// בעצלתות עם סמן node-only באותה שורת הקריאה — הבאנדלר מדלג; הקריאות מוגנות ב־typeof Buffer.
// (03.11: הסמן הוסר מהערה זו — תגובה שהכילה אותו מילולית הטעתה את הבאנדלר לדלג
// גם על require רגיל ⇒ קריסת ייצוא בדפדפן. הזיהוי כעת קפדני: אותה שורה בלבד.)
const getDefaultSettings = require('../core/settings-registry').getDefaultSettings;
// **W-2 (שארית cutover):** dom-renderer אינו נצרך עוד כאן — renderPage שייך לנתיב exportHtml המורשתי (export-api-legacy)
const { buildStandaloneHtml, buildStandaloneShell, assertOfflineSafe } = require('./html-export');
// **פרוסה 4 (§3):** המקרין הטהור מה-PageModel — אותו מקור גיאומטריה כמו
// התצוגה החיה בפרופיל המאוחד. הייצוא הוא צילום-מצב של המודל: אין typeset
// נוסף, אין Parser/Planner, אין מדידה, אין חלוקת הערות — רק הקרנה.
const { renderModelPage } = require('./pagemodel-dom-renderer');
const { PAGE_SIZES, MM_TO_PX } = require('../layout/page-templates');
const { utf8Decode } = require('../import/zip-reader'); // פענוח UTF-8 סביבת-אגנוסטי (רשומות zip = Uint8Array)
// **S74 (תיקון שורש — הקרנת מדיניות הניקוד לכותב ה-PDF):** מקור יחיד לצד
// הייצוא — משקף את מדידת המנוע המאוחד (RC-M4: סימן משולב ב-advance 0).
// ראה pdf-mark-policy.js; שער הרגרסיה s74 נועל את ההקרנה מול רוחב המודל.
const { isRaster } = require('./document-image-raster');
const { applyCombinedMarkPolicy } = require('./pdf-mark-policy');

/** טעינה עצלה של נתיבי Node (מוגנת) — מחזירה null בסביבה בלי Buffer. */
function nodeOnly(loader) {
  if (typeof Buffer === 'undefined') return null; // דפדפן — הקריאה מלאכותית נמנעת מראש
  return loader();
}

/** **03.11(ג) תיקון קריסת ייצוא HTML בדפדפן:** ב-DOM האמיתי outerHTML מאפיין
 * (מחרוזת), ב-shim הבדיקות — פונקציה. הפונקציה הזו מטפלת בשניהם + נפילה
 * לסריאליזציה ידנית בסיסית (אף סביבה לא נותרת בלי פלט). */
function elementOuterHtml(el) {
  if (!el) return '';
  if (typeof el.outerHTML === 'function') return el.outerHTML(); // shim הבדיקות
  if (typeof el.outerHTML === 'string') return el.outerHTML;      // DOM אמיתי
  if (typeof el.innerHTML === 'string' && el.tagName) {
    return `<${el.tagName}>${el.innerHTML}</${el.tagName}>`;       // מוצא אחרון
  }
  return '';
}

// ============ HTML עצמאי (REQ-EXP-02) ============

/**
 * **W-2 (שארית cutover — עטיפה עצלה):** נתיב מורשתי לבדיקות/כלים בלבד
 * (אפס קוראי מוצר — מפת הצרכנים 27.11). המימוש ב-export-api-legacy; בבאנדלי
 * המוצר המודול מוחרג (tools/build-worker-bundle.js) — אין קריאה חיה.
 */
function exportHtml(result, settings, doc, meta = {}) {
  /* bundle-excluded */ const impl = require('./export-api-legacy');
  return impl.exportHtml(result, settings, doc, meta);
}

/**
 * **פרוסה 4 (§3 — HTML מה-PageModel בלבד):** ייצוא HTML עצמאי מתוך PageModel
 * שכבר חושב — אותו מקרין הקורא את אותו מודל שהתצוגה החיה מציגה בפרופיל
 * המאוחד. אין כאן typeset/Parser/Planner/מדידה/חלוקת הערות — הקרנה טהורה
 * של מה שכבר נקבע. קישורי תוכן-העניינים מוקרנים מ-tocLinks שבמודל.
 * @param {object} model — PageModel (pagemodel-v1) שהועבר לצרכן ה-UI
 * @param {object} settings — הגדרות ממוזגות (כרום תצוגה בלבד)
 * @param {{createElement:Function}} doc — מפעל DOM
 * @param {object} [meta] — {title, fontCss}
 * @throws שגיאה מפורשת כשהמודל חסר/שגוי — אין fallback שקט (§3)
 */
function exportHtmlFromModel(model, settings, doc, meta = {}) {
  if (!model || model.schema !== 'pagemodel-v1' || !Array.isArray(model.pages)) {
    throw new Error('exportHtmlFromModel: נדרש PageModel תקין (pagemodel-v1) — ייצוא מהמודל בלבד, אין נתיב חלופי');
  }
  const pagesHtml = [];
  // **9c.3 (§4.3 — מקור יחיד לקישורי TOC):** המקרין מהמודל מקרין את מלבני
  // הקישור (document.tocLinks) כשכבת-על לחיצה — אותו קוד כמו התצוגה החיה;
  // אין עוד הוספת קישורים ידנית כאן (מנע סטייה בין התצוגה לייצוא).
  const tocLinks = (model.document && Array.isArray(model.document.tocLinks)) ? model.document.tocLinks : [];
  // **T1.2 (30.11 — AC-T5, "דוח ייצוא"):** אבחוני המקרין (pmr-*) נאספים
  // בזמן ההקרנה ומוצמדים לקובץ כפס אבחון גלוי בסוף המסמך — הכשל גלוי גם
  // בקובץ העצמאי האופליין. אין אבחונים ⇒ הפלט זהה-ביטים לקודם.
  const exportDiags = [];
  const onDiag = (d) => exportDiags.push(d);
  // **M1.2 (13.12):** רישום סמלים משותף לכל העמודים — <symbol> אחד לכל גליפ;
  // ה-<defs> מסודר בתחילת הקובץ (לפני העמודים) ומופיע פעם אחת בלבד.
  const glyphRegistry = { map: new Map(), defs: null, next: 1 };
  const fontClasses = new Map();
  // **M1.2 (13.12 — very_long):** סף מורכבות — מעל 300k גליפים מיוצאים ייצוג
  // ה-SVG מפיל את Chrome (נמדד: 194 עמ'/410k גליפים קורס; 129 עמ'/231k נפתח).
  // במצב טקסטואלי הקובץ נפתח (very_long: 45.9MB/658 עמ'), ואילו ה-PDF נשאר
  // נתיב הדיוק הגרפי. ההחלטה מתועדת ב-D-195.
  let glyphCount = 0;
  for (const mp of model.pages) {
    for (const ln of (mp.lines || [])) {
      for (const wd of (ln.words || [])) {
        if (wd.sg && Array.isArray(wd.sg.segs)) {
          for (const seg of wd.sg.segs) glyphCount += Array.isArray(seg.g) ? seg.g.length : 0;
        }
      }
    }
  }
  const textOnly = meta.textOnly != null ? !!meta.textOnly : glyphCount > 300000;
  for (const mp of model.pages) {
    // **שלב G (29.11 — TYP-SHAPING-01):** ספק הגופנים המעוצבים עובר למקרין —
    // מילים עם רשומות sg (measure-impl='shaped') מוקרנות כאן גם הן ממתארי
    // הגליף (GID) ולא דרך textContent שהדפדפן מעצב מחדש — תצוגה=ייצוא=PDF.
    // **D-121 (הכרעה #4 — תמונות מסמך):** פותר נכסי-תמונה לייצוא ה-HTML
    // (resourcePath → data:URI מהבתים שבידי הקורא — offline שלם).
    pagesHtml.push(elementOuterHtml(renderModelPage(mp, settings, doc, {
      tocLinks, shapedGlyphs: meta.shapedGlyphs || null,
      resolveDocumentAsset: typeof meta.resolveDocumentAsset === 'function' ? meta.resolveDocumentAsset : null,
      glyphRegistry, // **M1.2:** שימוש חוזר במתארי גליפים
      fontClasses, // **M1.2:** מחלקות גופן (חיסכון בכל מילה)
      textOnly, // **M1.2 (very_long):** ייצוא טקסטואלי למסמכי ענק
      onDiagnostic: onDiag // **T1.2:** איסוף לדוח הייצוא
    })));
  }
  if (glyphRegistry.defs) {
    // הסמלים בתחילת הספר — לפני כל העמודים; hidden, 0x0, אינו משנה גאומטריה.
    pagesHtml.unshift(elementOuterHtml(glyphRegistry.defs));
  }
  if (exportDiags.length) {
    const byKind = new Map();
    for (const d of exportDiags) {
      const k = d.kind || 'unknown';
      byKind.set(k, (byKind.get(k) || 0) + 1);
    }
    const rows = Array.from(byKind.entries())
      .map(([k, n]) => `<tr><td>${k}</td><td>${n}</td></tr>`).join('');
    pagesHtml.push(
      '<section class="pm-diagnostics-report" dir="rtl" aria-label="דוח אבחוני הקרנה">' +
      '<h2>דוח אבחוני הקרנה (pmr-*)</h2>' +
      '<p>המקרין דיווח אבחונים בזמן ההקרנה — שום פריט לא נעלם בשקט. פירוט מלא: פס המצב/לשונית הבדיקה באפליקציה.</p>' +
      `<table><thead><tr><th>סוג אבחון</th><th>מופעים</th></tr></thead><tbody>${rows}</tbody></table>` +
      '</section>');
  }
  const sizeMm = pageMmOf(settings);
  const pageRules = settings['export-html-page-rules'] !== false
    ? `@page { size: ${round2mm(sizeMm.w)}mm ${round2mm(sizeMm.h)}mm; margin: 0 }\n`
      + `.page{width:${Math.round(sizeMm.w * MM_TO_PX)}px;height:${Math.round(sizeMm.h * MM_TO_PX)}px}\n`
      + `.toc-link{display:block}\n`
    : '';
  let fontClassCss = '';
  for (const [fam, cls] of fontClasses) fontClassCss += `.${cls}{font-family:${fam}}\n`;
  const shell = buildStandaloneShell(settings, {
    title: meta.title || 'ספר',
    pageRules,
    fontCss: meta.fontCss || '',
    extraCss: fontClassCss
  });
  // **M1.2 (13.12 — very_long):** ייצוא גושים — כל עמוד הופך מיד ל-Blob ומשתחרר
  // מה-heap; הקובץ הסופי מורכב מחלקים בלי מחרוזת ענקה אחת. זה מאפשר ל-very_long
  // (658 עמודים, ~120MB) להיבנות בלי קריסת זיכרון, ותוכן הקובץ זהה בתיטים.
  if (meta.chunked && typeof Blob !== 'undefined') {
    const parts = [];
    if (settings['offline-guard']) assertOfflineSafe(shell.head);
    parts.push(new Blob([shell.head], { type: 'text/html' }));
    for (let i = 0; i < pagesHtml.length; i++) {
      if (settings['offline-guard']) assertOfflineSafe(pagesHtml[i]);
      parts.push(new Blob([pagesHtml[i] + (i < pagesHtml.length - 1 ? '\n' : '')], { type: 'text/html' }));
    }
    if (settings['offline-guard']) assertOfflineSafe(shell.tail);
    parts.push(new Blob([shell.tail], { type: 'text/html' }));
    return new Blob(parts, { type: 'text/html' });
  }
  const html = buildStandaloneHtml(pagesHtml, settings, {
    title: meta.title || 'ספר',
    pageRules,
    fontCss: meta.fontCss || '',
    extraCss: fontClassCss
  });
  return html;
}

// ============ PDF (REQ-EXP-03) ============

/**
 * **W-2 (שארית cutover — עטיפה עצלה):** נתיב מורשתי לבדיקות/כלים בלבד
 * (אפס קוראי מוצר — העימוד-ההקרנה שלו הוסר מהמוצר ב-9c.4). המימוש
 * ב-export-api-legacy; בבאנדלי המוצר המודול מוחרג — אין קריאה חיה.
 */
function exportPdf(text, settingsIn, fontBytes, fontName, env) {
  if (typeof Buffer === 'undefined') return { ok: false, error: 'no-buffer' }; // דפדפן — נתיב Node בלבד (מתועד)
  /* bundle-excluded */ const impl = require('./export-api-legacy');
  return impl.exportPdf(text, settingsIn, fontBytes, fontName, env);
}

/**
 * **D-12 (N-5): קישורי הערות הלוך-חזור ב-PDF** — מחושבים כאן, בייצוא,
 * מה-PageModel בלבד (בלי לשנות את המודל — V-3 נשאר 6/6; רק ה-PDF משתנה).
 * סמן בגוף ← ראש ההערה ברשימה; סמן ברשימה ← הסמן בגוף.
 * הצמדה: בכל עמוד, ההערות השורשיות (בלי continuationOf — המשך הערה מפוצלת
 * אינו נושא סמן משלו) מול מילות הסמן בגוף (דגל mk) — לפי טקסט הסמן
 * ולפי סדר ההופעה במסמך; אי-התאמה ⇒ אין קישור לאותו זיווג (נספר ב-info,
 * השמטה מוצהרת). מלבני הקישור עוברים בכותב את טרנספורמציית 17×24 (D-151)
 * כמו קישורי תוכן-העניינים.
 * @param {Array} pages — עמודי הכותב (אותן שורות/הערות שמצוירות בפועל)
 */
function noteLinksFromModel(pages) {
  const links = [];
  let skipped = 0;
  const norm = (s) => String(s == null ? '' : s).replace(/[\u200e\u200f\u00a0\uE000]/g, '').trim();
  const rectOf = (w, baseY, fallbackSizePt) => {
    if (!w || baseY == null || !(w.w > 0) || w.x == null) return null;
    const sizePx = (w.sizePt || fallbackSizePt || 9) * (96 / 72);
    return { x: w.x, y: baseY - sizePx, w: w.w, h: sizePx };
  };
  // בסיס השורה כמו בכותב (pdf-writer emitLines): מילה ללא baselineY משלה —
  // בסיס השורה, ובהיעדרו נגזר מתיבת השורה (half-leading + ascent).
  const lineBaseOf = (ln) => (ln && ln.baselineY != null)
    ? ln.baselineY
    : (ln ? ln.y + ln.h - (ln.sizePt || 9) * (96 / 72) * 0.78 : null);
  // איסוף גלובלי בסדר מסמך: הסמנים בגוף (mk) וההערות השורשיות (בלי
  // continuationOf — המשך הערה מפוצלת אינו נושא זיווג משלו). בפריסת
  // body-first הערה יכולה להיפול בעמוד שאחרי הסמן שלה — הזיווג הוא
  // גלובלי, לפי סדר ההופעה ולפי טקסט הסמן; אי-התאמה ⇒ אין קישור (נספר).
  const bodyMarkers = [];
  const roots = [];
  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    if (!pg) continue;
    const collect = (lines) => {
      for (const ln of lines || []) {
        const lb = lineBaseOf(ln);
        for (const w of (ln && ln.words) || []) {
          if (w && w.mk && !w.img) bodyMarkers.push({ w, base: w.baselineY != null ? w.baselineY : lb, page: i });
        }
      }
    };
    if (pg.spanning) collect(pg.spanning.lines);
    collect(pg.lines);
    if (Array.isArray(pg.footnotes)) {
      for (const n of pg.footnotes) {
        if (n && n.continuationOf == null) roots.push({ n, page: i });
      }
    }
  }
  const used = new Set();
  for (const { n, page: np } of roots) {
    const want = norm(n.marker);
    let bi = -1;
    for (let k = 0; k < bodyMarkers.length; k++) {
      if (!used.has(k) && norm(bodyMarkers[k].w.text) === want) { bi = k; break; }
    }
    const bm = bi >= 0 ? bodyMarkers[bi] : null;
    const lm = (n.words || []).find((w) => w && w.mk);
    const rectB = bm ? rectOf(bm.w, bm.base, 9) : null;
    const rectL = lm ? rectOf(lm, lm.baselineY != null ? lm.baselineY : n.baselineY, 9) : null;
    if (bm && rectB && rectL) {
      used.add(bi);
      // גוף ← רשימה: היעד בראש ההערה; רשימה ← גוף: היעד בראש הסמן בגוף
      links.push({ page: bm.page, x: rectB.x, y: rectB.y, w: rectB.w, h: rectB.h, targetPage: np, targetY: n.y != null ? n.y : rectL.y });
      links.push({ page: np, x: rectL.x, y: rectL.y, w: rectL.w, h: rectL.h, targetPage: bm.page, targetY: rectB.y });
    } else {
      skipped++;
    }
  }
  return { links, skipped };
}


/**
 * **פרוסה 5 (§4 — PDF מה-PageModel בלבד):** הסרת העימוד השני מנתיב ה-PDF.
 * הכותב צורך את **אותו PageModel** שה-DOM וה-HTML צורכים — אין typeset,
 * אין Parser/Planner, אין מדידה, אין חלוקת הערות, אין החלטות מיקום: כל
 * x/y/baseline/גודל/מפתח-גופן/צבע/פעולות-דיו מגיעים מהמודל. הפונקציה עוסקת
 * באריזה בלבד (רישום גופן הייצוא, מלאי תווים מהטקסט המצויר בפועל, מצווץ,
 * כתיבה) — כמו exportPdf, בלי שלב העימוד-ההקרנה.
 * @param {object} model — PageModel (pagemodel-v1) — אותו מודל שהגיע ל-UI
 * @param {object} settingsIn — הגדרות (עמוד/הגדרות כותב בלבד)
 * @param {Uint8Array} fontBytes — גופן הייצוא (TTF) ל-/F1
 * @param {string} [fontName] — שם פרופיל הרישום
 */
function exportPdfFromModel(model, settingsIn, fontBytes, fontName, opts = {}) {
  if (typeof Buffer === 'undefined') return { ok: false, error: 'no-buffer' }; // דפדפן — נתיב Node בלבד (מתועד)
  // **עיצובי שערים עשירים (תיקון DOM≠PDF):** מפת רסטרים מה-Worker
  // (svg-raster) — `p<page>#<decorationIndex>` → {jpeg,w,h}. העיטור מוקרן
  // לכותב עם הרסטר במקום הפענוח הווקטורי החלקי (strokes/use/defs נשמטים
  // בו — שורש "שחור ב-DOM, אפור ב-PDF"). ריק/חסר ⇒ הנתיב הווקטורי כמו קודם.
  const rasters = (opts && opts.rasters instanceof Map) ? opts.rasters : null;
  if (!model || model.schema !== 'pagemodel-v1' || !Array.isArray(model.pages) || !model.pages.length) {
    return { ok: false, error: 'model-required: נדרש PageModel תקין — אין נתיב עימוד חלופי בייצוא מהמודל' };
  }
  /* node-only */ const { registerFont, unregisterFont, restoreFontRegistration, registeredFonts: registeredFontsRef } = require('../typography/measure-api');
  /* node-only */ const { glyphIdOf } = require('../typography/font-metrics');
  /* node-only */ const { buildSubset, charInventory } = require('../typography/font-subset');
  /* node-only */ const { writePdf } = require('./pdf-writer');
  /* node-only */ const { getDefaultSettings } = require('../core/settings-registry');
  const profileName = fontName || settingsIn['body-font'] || 'ToraExport';
  const hadPrevFont = registeredFontsRef.has(profileName);
  const prevFont = hadPrevFont ? registeredFontsRef.get(profileName) : null;
  const reg = registerFont(profileName, fontBytes);
  if (!reg.ok) { if (!hadPrevFont) unregisterFont(profileName); return { ok: false, error: `font:${reg.error}` }; }
  try {
    const settings = { ...getDefaultSettings(), ...settingsIn, 'body-font': profileName };
    const { FAMILY: ORNAMENT_FAMILY, PDF_KEY: ORNAMENT_KEY } = require('../decoration/ornament-font');
    const ornFont = registeredFontsRef.get(ORNAMENT_FAMILY) || null;
    // ---- עמודי הכותב: התאמה טהורה של עמודי המודל לצורת הכותב (אפס החלטות) ----
    const pages = model.pages.map((mp, pi) => ({
      width: mp.geometry.width, height: mp.geometry.height,
      type: mp.type,
      ...(opts.proof && opts.proof[pi] ? { proof: opts.proof[pi] } : {}), // PDF למגיה בלבד
      // **D-121 (הכרעה #4 — תמונות מסמך):** תמונות ה-inline מהמודל (מיקום
      // סופי + assetId) — הכותב מטמיע ומצייר לפי מפת docImages (assetId→JPEG).
      images: mp.images || [],
      spanning: mp.spanning ? { lines: mp.lines.filter(l => l.area === 'spanning') } : null,
      // **Iteration-001 (legacy parity):** רשומות-צל (h3band-shadow) הן רזרבציות
      // מתוכננות בלי הקרנה — אין להן דיו והן אינן מגיעות לכותב ה-PDF.
      lines: mp.lines.filter(l => l.area !== 'spanning' && l.projected !== false),
      footnotes: mp.footnotes || [],
      folio: mp.folio || null,
      header: mp.header || null,
      decorations: (mp.decorations || [])
        .map((d, di) => {
          if (d.glyph && ornFont) return d; // תו בגופן העיטורים — בלי רסטר
          const r = rasters ? rasters.get(`p${mp.index}#${di}`) : null;
          return isRaster(r) ? { ...d, raster: r } : d; // המודל קפוא — העתק עם הרסטר, בלי לשנותו
        })
        .filter(d => d.raster || (d.glyph && ornFont) || (Array.isArray(d.pdfOps) && d.pdfOps.length))
    }));
    // ---- מלאי תווים מהטקסט שמצויר בפועל (מהמודל) ----
    const drawnParts = [];
    for (const pg of pages) {
      for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.lines]) for (const w of ln.words) drawnParts.push(w.text);
      for (const fn of pg.footnotes) for (const w of (fn.words || [])) drawnParts.push(w.text);
      if (pg.folio && pg.folio.text) drawnParts.push(pg.folio.text);
      if (pg.header) for (const s of pg.header.slots) drawnParts.push(s.text);
      if (pg.proof) for (const t of pg.proof.texts) drawnParts.push(t.text);
    }
    const font = reg.profile;
    const inventory = charInventory(drawnParts.join(' '));
    const f1Inventory = inventory.filter(ch => glyphIdOf(font, ch) !== 0);
    const subset = buildSubset(font, f1Inventory);
    if (!subset.ok) return { ok: false, error: `subset:${subset.error}` };
    // **S74 (תיקון שורש — הקרנת מדיניות הניקוד):** נתיב המודל הוא נתיב המנוע
    // המאוחד בלבד (pagemodel-v1), והמנוע המאוחד מודד סימנים משולבים ב-advance 0
    // (RC-M4). כל גופן-כותב שנבנה כאן מקרין את אותה החלטה — גליפי ניקוד ברוחב 0
    // ב-/W ⇒ רוחב המילה ב-PDF = רוחב המילה שהמודל תכנן. (שער s74 נועל זאת מול
    // רוחב המילה ב-PageModel.)
    const mkFont = (sub) => {
      const c2g = subsetNewCmap(sub);
      return applyCombinedMarkPolicy({
        subsetBytes: sub.bytes, widthsUnits: sub.widthsUnits, unitsPerEm: sub.unitsPerEm,
        cidOf: (ch) => { const g = c2g.get(ch); return g != null ? g : glyphIdOf(parseSubsetCache(sub), ch); },
        charToGidEntries: () => [...c2g.entries()]
      });
    };
    const fontForWriter = mkFont(subset);
    // ---- גופני-תפקידים מהמודל (window/heading/fnbody/margin) + משפחות רשודות ----
    // **Iteration-003 (תיקון שורש — תצוגה=ייצוא):** מילות המודל נושאות את
    // **מפתח התפקיד** ('heading'/'window'/'fnbody'/'margin' — כך מטביעים
    // structural-stamps/projectLine), לא את שם המשפחה. עד כאן החיפוש נעשה
    // לפי שם המשפחה בלבד ('DavidLibre-Bold' וכו') ⇒ אפס מילים נמצאו ⇒ כל
    // גופני התפקידים היו null וכל הטקסט נפל ל-/F1 (גוף הטקסט) — ההערות,
    // הערות-הצד, מילות-החלון ושורות ה-TOC נצבעו בגופן הגוף במקום בגופניהן.
    // כעת: איסוף לפי מפתח-התפקיד ומיפוי מפתח→משפחה (אותה טבלה הפוכה של
    // familyFontKeyOf — מקור יחיד ב-font-keys).
    const wordsByRole = new Map();
    const allLines = [];
    for (const pg of pages) { allLines.push(...(pg.spanning ? pg.spanning.lines : []), ...pg.lines); }
    for (const ln of allLines) for (const w of ln.words) {
      if (Array.isArray(w.parts) && w.parts.length) {
        for (const pt of w.parts) {
          const pk = pt && pt.fontKey != null ? pt.fontKey : w.fontKey;
          if (pk == null) continue;
          if (!wordsByRole.has(pk)) wordsByRole.set(pk, []);
          wordsByRole.get(pk).push(pt.text);
        }
        continue;
      }
      if (w.fontKey == null) continue;
      if (!wordsByRole.has(w.fontKey)) wordsByRole.set(w.fontKey, []);
      wordsByRole.get(w.fontKey).push(w.text);
    }
    for (const fn of pages.flatMap(p => p.footnotes)) for (const w of (fn.words || [])) {
      if (w.fontKey == null) continue;
      if (!wordsByRole.has(w.fontKey)) wordsByRole.set(w.fontKey, []);
      wordsByRole.get(w.fontKey).push(w.text);
    }
    // **Iteration-003 (תצוגה=ייצוא — סלוטי כותרת וגיליון):** טקסטים שאינם
    // בשורות/הערות — סלוטי הכותרת העליונה (fontKey = המשפחה מההגדרות,
    // למשל Livorna) והגיליון. בלי האיסוף הזה תת-הגופן של המשפחה נבנה ממלאי
    // חלקי (מקורות אחרים) ואותיות בודדות נפלו ל-/F1 — גופן מעורב בכותרת
    // (נמדע: 'בעניין' הוצג 'בע'+F1+'נ'+F2+'יין'). אוספים גם מילים ממוקמות
    // (legacy) וגם סלוט טקסטואלי מוטבע.
    for (const pg of pages) {
      if (pg.header) for (const s of (pg.header.slots || [])) {
        if (!s) continue;
        for (const w of (s.words || [])) {
          const k = w.fontKey != null ? w.fontKey : s.fontKey;
          if (k == null) continue;
          if (!wordsByRole.has(k)) wordsByRole.set(k, []);
          wordsByRole.get(k).push(w.text);
        }
        if ((!s.words || !s.words.length) && s.text && s.fontKey != null) {
          if (!wordsByRole.has(s.fontKey)) wordsByRole.set(s.fontKey, []);
          wordsByRole.get(s.fontKey).push(s.text);
        }
      }
      if (pg.folio && pg.folio.text && pg.folio.fontKey != null) {
        if (!wordsByRole.has(pg.folio.fontKey)) wordsByRole.set(pg.folio.fontKey, []);
        wordsByRole.get(pg.folio.fontKey).push(pg.folio.text);
      }
    }
    const mkRoleFont = (roleKey, family) => {
      const prof = registeredFontsRef.get(family);
      if (!prof) return null;
      const parts = wordsByRole.get(roleKey) || [];
      if (!parts.length) return null;
      // **W-11 (תצוגה=ייצוא, 27.11):** מלאי התפקיד = תווים שקיימים בפועל בגופן
      // התפקיד (דפוס S5.2-O1 של F1). בעבר תו חסר אחד (טעם במילת-חלון מנוקדת)
      // הכשיל את כל ה-subset ב-tofu ⇒ כל מילות התפקיד נצבעו בגוף הטקסט
      // ב-PDF בעוד ה-DOM הציגן בגופן התפקיד. החסרים נופלים בכותב לרשת
      // הפר-תו (תפקיד→F1→F4) — כמו נפילת המחסנית בדפדפן.
      const roleInventory = charInventory(parts.join(' ')).filter(ch => glyphIdOf(prof, ch) !== 0);
      const sub = buildSubset(prof, roleInventory);
      return sub.ok ? mkFont(sub) : null;
    };
    // **Iteration-003 (מילת-חלון):** משפחת החלון — FrankReal-Bold כשרשומה
    // תחת שמה, ואם לא — המשפחה 'FrankReal' (הקטלוג רושם את FrankReal-Bold.ttf
    // תחת 'FrankReal'; בלי הנפילה מילות החלון נפלו ל-/F1 גוף).
    const fontForWriter2 = mkRoleFont('window', 'FrankReal-Bold') || mkRoleFont('window', 'FrankReal');
    const fontForWriter3 = mkRoleFont('heading', 'DavidLibre-Bold');
    // **Iteration-003:** משפחת גוף ההערה מההגדרות (f-note-body-font — אסיסטנט
    // קל מאוד בפרוביל IMUD, כמו fnApi של המורשת); נפילה היסטורית ל-FRL.
    const fnBodyFamilyForRole = (settings && settings['f-note-body-font']) || 'Frank Ruhl Libre';
    const fontForWriter5 = mkRoleFont('fnbody', fnBodyFamilyForRole) || mkRoleFont('fnbody', 'Frank Ruhl Libre');
    const fontForWriter6 = mkRoleFont('margin', 'Hadassah Friedlaender');
    // **S4.26 (כמו נתיב הטקסט):** הגופן הרביעי — Frank Ruhl Libre כ-fallback
    // לפיסוק שחסר בגוף הראשי (בנתיב המודל היה מת תמיד — חיפוש מילים במפתח
    // 'David Libre' שאינו קיים אף פעם). תווים חסרים ב-/F1 שקיימים ב-FRL.
    let fontForWriter4 = null;
    {
      const frlProfile = registeredFontsRef.get('Frank Ruhl Libre');
      if (frlProfile && fontForWriter) {
        const missingChars = new Set();
        const scan = (lines) => {
          for (const ln of lines) {
            for (const w of (ln.words || [])) {
              for (const ch of String(w.text || '')) {
                if (fontForWriter.cidOf(ch) === 0 && glyphIdOf(frlProfile, ch) !== 0) missingChars.add(ch);
              }
            }
          }
        };
        for (const pg of pages) {
          scan(pg.spanning ? pg.spanning.lines : []);
          scan(pg.lines || []);
          for (const fn of (pg.footnotes || [])) scan([{ words: fn.words || [] }]);
          if (pg.folio && pg.folio.text) scan([{ words: [{ text: pg.folio.text }] }]);
          if (pg.header) for (const s of pg.header.slots || []) if (s && s.text) scan([{ words: [{ text: s.text }] }]);
        }
        if (missingChars.size) {
          const punctSubset = buildSubset(frlProfile, charInventory([...missingChars].join('')));
          if (punctSubset.ok) fontForWriter4 = mkFont(punctSubset);
        }
      }
    }
    // משפחות רשודות נוספות (מפתחות שאינם תפקידים) — כמו הנתיב הקיים
    const ROLE_KEYS = new Set(['window', 'heading', 'fnbody', 'margin']);
    const extraFonts = [];
    for (const key of wordsByRole.keys()) {
      if (ROLE_KEYS.has(key) || !registeredFontsRef.has(key)) continue;
      // תו שחסר בגופן שנבחר נופל לבדו לגופן אחר, ואינו מפיל את כל המילים של הגופן הזה
      const prof = registeredFontsRef.get(key), sub = buildSubset(prof, charInventory(wordsByRole.get(key).join(' ')).filter((ch) => glyphIdOf(prof, ch) !== 0));
      if (sub.ok) extraFonts.push({ key, font: mkFont(sub) });
    }
    if (ornFont) {
      const chars = [...new Set(pages.flatMap((p) => p.decorations.filter((d) => d.glyph).map((d) => d.glyph.char)))].sort();
      const sub = chars.length ? buildSubset(ornFont, chars) : null;
      if (sub && !sub.ok) return { ok: false, error: `ornament-font:${sub.error}` };
      if (sub) {
        const f = mkFont(sub);
        // קורא PDF שאינו מכיר ActualText יקבל רווח, לא תו פרטי
        extraFonts.push({ key: ORNAMENT_KEY, font: { ...f, charToGidEntries: () => f.charToGidEntries().map(([, g]) => [' ', g]) }, ascentEm: 1, descentEm: 0 });
      }
    }
    // ---- **TYP-SHAPING-01 שלב F (אופט-אין):** גופני ה-glyph המעוצבים ----
    // איסוף מהמודל: GID-ים מקוריים + טקסט-cluster לכל גליף (מדיניות
    // ToUnicode: הגליף הראשון של כל cluster נושא את טקסט ה-cluster המלא;
    // גליפים נוספים של אותו cluster — ZWSP; נאמנות מלאה דרך ActualText
    // פר-מילה שנפלט בכותב). תת-גופן לפי GID (סגירה טרנזיטיבית); כשל —
    // שגיאת ייצוא מקודדת (אין נפילה שקטה לציור מחרוזות).
    const shapedFontsForWriter = [];
    {
      const collector = new Map(); // fontId|hash → {fontId, sourceHash, unitsPerEm, gids:Set, text:Map(gid→text)}
      const collectFromLine = (ln) => {
        if (!ln || !Array.isArray(ln.shapedFonts)) return;
        for (const w of (ln.words || [])) {
          if (!w || !w.sg || w.sg.v !== 1 || !Array.isArray(w.sg.segs)) continue;
          for (const seg of w.sg.segs) {
            const fnt = ln.shapedFonts[seg.f];
            if (!fnt) continue;
            const key = fnt.fontId + '|' + fnt.sourceHash;
            let entry = collector.get(key);
            if (!entry) {
              entry = { fontId: fnt.fontId, sourceHash: fnt.sourceHash, unitsPerEm: fnt.unitsPerEm, gids: new Set(), text: new Map() };
              collector.set(key, entry);
            }
            // מיפוי cluster → הגליפים שלו (סדר לוגי) — הראשון נושא את הטקסט
            const byCluster = new Map();
            for (const g of seg.g) {
              if (!byCluster.has(g[1])) byCluster.set(g[1], []);
              byCluster.get(g[1]).push(g[0]);
            }
            const clusterText = new Map();
            for (const c of (seg.cl || [])) clusterText.set(c[0], c[2]);
            for (const [cluster, gidsOfCluster] of byCluster) {
              const text = clusterText.get(cluster);
              gidsOfCluster.forEach((gid, gi) => {
                entry.gids.add(gid);
                if (text == null) return;
                if (gi === 0) {
                  // ראשון ה-cluster — טקסט מלא; השדרוג מתבצע רק מ-ZWSP (מיפוי
                  // אמיתי ראשון קובע — דטרמיניסטי לפי סדר המסמך)
                  if (!entry.text.has(gid) || entry.text.get(gid) === '\u200B') entry.text.set(gid, text);
                } else if (!entry.text.has(gid)) {
                  entry.text.set(gid, '\u200B'); // המשך cluster — ZWSP (ActualText משלים)
                }
              });
            }
          }
        }
      };
      for (const pg of pages) {
        if (pg.spanning) for (const ln of pg.spanning.lines) collectFromLine(ln);
        for (const ln of pg.lines) collectFromLine(ln);
      }
      if (collector.size) {
        /* node-only */ const fontResolver = require('../typography/font-resolver');
        /* node-only */ const { buildSubsetFromGids } = require('../typography/font-subset');
        /* node-only */ const { MeasureAPI } = require('../typography/measure-api');
        for (const entry of collector.values()) {
          const resolution = fontResolver.resolveFontById(entry.fontId);
          if (!resolution || !resolution.ok || !resolution.record ||
              resolution.record.sourceHash !== entry.sourceHash) {
            return { ok: false, error: `shaped-font-unresolved:${entry.fontId}` };
          }
          const sub = buildSubsetFromGids(resolution.record.font, entry.gids);
          if (!sub.ok) return { ok: false, error: `shaped-subset:${entry.fontId}:${sub.error}` };
          const fApi = MeasureAPI.forFontId(entry.fontId, {});
          const gidToNew = sub.gidToNew;
          // **C-01 (תיקון שורש ToUnicode לגופנים מעוצבים):** בניית מיפוי GID→Unicode
          // ישירות מטבלת ה-cmap של הגופן המקורי, כך שכל אות עברית וכל סימן ניקוד
          // ממופים חד-חד-ערכית לנקודת הקוד האמיתית שלהם (ללא דריסת סימני ניקוד
          // משותפים כגון קמץ בטקסט של אשכול ראשון, וללא הפיכת אותיות בסיס ל-ZWSP).
          // רק גליפים חסרי cmap (ליגטורות/צורות מצג) נופלים לטקסט ה-cluster מ-entry.text.
          const cmapByGid = new Map();
          const c2g = resolution.record.font && resolution.record.font.charToGlyph;
          if (c2g && typeof c2g.entries === 'function') {
            const rankCp = (cp) => {
              if (cp === 0x0020) return 0; // רווח רגיל עדיף על NBSP
              if (cp >= 0x0591 && cp <= 0x05F4) return 1; // עברית, ניקוד, טעמים, גרש/גרשיים
              if (cp >= 0x0021 && cp <= 0x007E) return 2; // ASCII / ספרות / פיסוק
              if (cp === 0x00A0) return 5;
              if (cp >= 0xFB1D && cp <= 0xFB4F) return 6; // צורות מצג עבריות — רק כשאין בסיס
              return 3;
            };
            for (const [cp, origGid] of c2g.entries()) {
              if (!entry.gids.has(origGid)) continue;
              const prev = cmapByGid.get(origGid);
              if (prev === undefined || rankCp(cp) < rankCp(prev)) {
                cmapByGid.set(origGid, cp);
              }
            }
          }
          const toUniPairs = [];
          for (const origGid of entry.gids) {
            const cid = gidToNew.get(origGid);
            if (!Number.isSafeInteger(cid) || cid <= 0) continue;
            const cp = cmapByGid.get(origGid);
            if (cp !== undefined) {
              toUniPairs.push([cid, String.fromCodePoint(cp)]);
            } else {
              const fallbackTxt = entry.text.get(origGid);
              if (fallbackTxt != null) toUniPairs.push([cid, fallbackTxt]);
            }
          }
          shapedFontsForWriter.push({
            fontId: entry.fontId,
            sourceHash: entry.sourceHash,
            subsetBytes: sub.bytes,
            widthsUnits: sub.widthsUnits,
            unitsPerEm: sub.unitsPerEm,
            ascentEm: fApi ? fApi.ascentEm() : 0.8,
            descentEm: fApi ? fApi.descentEm() : 0.2,
            cidOf: (origGid) => { const n = gidToNew.get(origGid); return n != null ? n : 0; },
            toUnicodeEntries: () => toUniPairs
          });
        }
      }
    }
    // ---- סימניות וקישורים: מהמודל (נבנו בבונה מהטוקנים/החותמות) ----
    const outline = (model.document && model.document.outline) || [];
    const tocLinks = (model.document && model.document.tocLinks) || [];
    // **D-12 (N-5): קישורי הערות הלוך-חזור** — מחושבים כאן מעמודי הכותב (בלי
    // לשנות את המודל). מופעלים כברירת מחדל; היעדר זיווג סמן↔הערה נספר ב-info.
    const noteRes = settings['pdf-note-links'] !== false ? noteLinksFromModel(pages) : { links: [], skipped: 0 };
    const allLinks = tocLinks.concat(noteRes.links);
    // **T7.3/T73-F2 (30.11 — גודל עמוד הייצוא מהמודל; תצוגה=ייצוא):** ה-PageModel
    // הוא מקור האמת היחיד לגאומטריה וההקרנות אינן מחליטות. עד כאן נגזר מ-
    // settings['page-size'] בלבד: תחת פרופיל IMUD הפריסה קבועה A4 (imud-geometry)
    // והפקד שינה את תיבת ה-PDF בלבד ⇒ המשתמש ראה A4 וקיבל A5 עם דיו שנחתך
    // (פער תצוגה↔ייצוא). כעת התיבה נגזרת מהגאומטריה שבמודל; pageMmOf נותר
    // נפילה בלבד לנתיב ללא גאומטריה (ישן). ברירת המחדל זהה-ביטים (A4=A4).
    const modelGeo = model.pages[0] && model.pages[0].geometry;
    const pageSizeMm = (modelGeo && Number(modelGeo.width) > 0 && Number(modelGeo.height) > 0)
      ? { w: modelGeo.width / MM_TO_PX, h: modelGeo.height / MM_TO_PX }
      : pageMmOf(settings);
    // **D-06 / D-151:** 17×24 — העמוד כולו (כולל הגופן) מוקטן באופן אחיד אל 170×240 מ״מ;
    // העימוד עצמו (המודל) אינו משתנה. מקור יחיד: pageOutputScale.
    const outputScale = pageOutputScale(settings, pageSizeMm);
    const bytes = writePdf({
      pages, pageSizeMm, outputScale,
      font: fontForWriter, font2: fontForWriter2, font3: fontForWriter3,
      font4: fontForWriter4, font5: fontForWriter5, font6: fontForWriter6,
      extraFonts, settings, outline, tocLinks: allLinks,
      // **שלב F:** גופני glyph מעוצבים (אופט-אין — ריק בברירת המחדל)
      shapedFonts: shapedFontsForWriter,
      // **D-121 (הכרעה #4):** תמונות מסמך — assetId → JPEG (הוכן ב-Worker)
      docImages: (opts.docImages instanceof Map) ? opts.docImages : null
    });
    return {
      ok: true, bytes,
      info: {
        pages: pages.length, glyphs: subset.kept, fontBytes: subset.bytes.length,
        outline: outline.length, tocLinks: tocLinks.length,
        noteLinks: noteRes.links.length, noteLinksSkipped: noteRes.skipped,
        geometryHash: model.geometryHash || null,
        outlineItems: outline,
        tocLinkTargets: tocLinks.map(l => l.targetPage),
        tocLinkPages: tocLinks.map(l => l.page),
        fromPageModel: true
      }
    };
  } finally {
    restoreFontRegistration(profileName, prevFont);
  }
}

/** קריאת תת־הגופן (פעם אחת) למיפוי תו→gid חדש — ה־cidOf/charToGidEntries של הכותב. */
const _subsetCache = new WeakMap();
function parseSubsetCache(subset) {
  if (!_subsetCache.has(subset)) {
    /* node-only */ const { parseFont } = require('../typography/font-metrics');
    _subsetCache.set(subset, parseFont(subset.bytes).font);
  }
  return _subsetCache.get(subset);
}
function subsetNewCmap(subset) {
  const f = parseSubsetCache(subset);
  const out = new Map();
  for (const [cp, g] of f.charToGlyph) out.set(String.fromCodePoint(cp), g);
  return out;
}

// ============ חבילת פרויקט ZIP (REQ-EXP-04) ============

/**
 * ייצוא חבילת פרויקט: מסמך + הגדרות (עם settings_version) + הרחבות + תבנית ערכה
 * + **נכסי תמונות המסמך (29.11, השלמת D-121 — §7.4.1 של נספח הביקורת):**
 * extras.docAssets (מערך {path,bytes}) נכתב כרשומות `assets/<path>` —
 * בתים גולמיים, בדיוק כפי שנמדדו/הוטמעו (מקור זהה לעימוד ולייצוא). ה-manifest
 * מועלה ל-format_version 2 ומראה את רשימת הנכסים — ייבוא v1 ישן מתעלם
 * מרשומות שאינו מכיר (קורא לפי שמות מפורשים), ולהפך — תאימות מלאה.
 * כל החלקים JSON מובנה — אפס תבניות מחרוזות (שיעור regex-replacement).
 * @returns {Buffer} — ZIP
 */
function exportProjectZip(text, settings, extras = {}) {
  if (typeof Buffer === 'undefined') return Buffer.alloc(0); // דפדפן — נתיב Node בלבד (מתועד)
  /* node-only */ const { buildZip } = require('./zip-writer');
  /* node-only */ const { exportProject } = require('./project-io');
  /* node-only */ const { exportExtensions } = require('../extensions/extensions-io');
  const settingsJson = exportProject(null, cleanSettings(settings), { timestamp: null });
  const extensionsJson = (extras.extensions != null)
    ? exportExtensions(extras.extensions)
    : exportExtensions({ styles: [], pages: [], images: [] });
  const themeJson = JSON.stringify(extras.theme || { 'theme-set-id': settings['theme-set-id'] || 'default' }, null, 2);
  // **נכסי תמונה (v2):** מערך {path,bytes} — הולך ל-ZIP כ-bytes גולמיים
  // (אין base64 — הפרדה ברורה בין ה-JSON המובנה לבינארי). מסלול safe:
  // תחת assets/ בלבד, בלי .. — אחרת נדחה רשומה (הייצוא נכשל ברעש, לא שקט).
  const docAssets = Array.isArray(extras.docAssets) ? extras.docAssets : [];
  const assetEntries = [];
  const assetList = [];
  for (const a of docAssets) {
    const p = String(a && a.path || '');
    const b = a && a.bytes;
    if (!p || !/^images\/[A-Za-z0-9א-ת._-]+$/.test(p)) {
      throw new Error(`project-zip: illegal asset path ${JSON.stringify(p)}`);
    }
    const u8 = b instanceof Uint8Array ? b : (b && b.byteLength != null ? new Uint8Array(b.buffer || b, b.byteOffset || 0, b.length != null ? b.length : b.byteLength) : null);
    if (!u8 || !u8.length) {
      throw new Error(`project-zip: empty asset bytes for ${JSON.stringify(p)}`);
    }
    // המרה ל-Buffer (buildZip עובד Buffer; השימה ב-Worker מקבלת Uint8Array)
    const buf = Buffer.from(u8);
    assetEntries.push({ name: `assets/${p}`, data: buf });
    assetList.push({ path: p, bytes: u8.length });
  }
  const parts = ['document.txt', 'settings.json', 'extensions.json', 'theme.json', ...(assetEntries.length ? ['assets/*'] : [])];
  // **F-02 (D-05 — הפניות לגופנים מקומיים):** שמות המשפחה בלבד (לעולם לא בתי
  // הגופן — D-05), ממוינים ומנורמלים ⇒ הלוך-חזור זהה בבתים. בלי גופנים מקומיים
  // השדה אינו נכתב — חבילות קיימות זהות בבתים לפני ואחרי.
  const localFonts = normalizeLocalFontRefs(extras.localFonts);
  const manifest = JSON.stringify({
    format: 'tora-typesetter-project-zip',
    format_version: 2,
    parts,
    ...(assetList.length ? { assets: assetList } : {}),
    ...(localFonts.length ? { local_fonts: localFonts } : {}),
    settings_version: 2
  }, null, 2);
  const entries = [
    { name: 'manifest.json', data: manifest },
    { name: 'document.txt', data: String(text || '') },
    { name: 'settings.json', data: settingsJson },
    { name: 'extensions.json', data: extensionsJson },
    { name: 'theme.json', data: themeJson }
  ];
  for (const e of assetEntries) entries.push(e);
  return buildZip(entries);
}

/**
 * ייבוא חבילת פרויקט.
 * **v2 (29.11):** רשומות `assets/<path>` (תמונות המסמך) מוחזרות כ-docAssets —
 * מערך {path,bytes} גולמי; חבילות v1 ללא נכסים ⇒ מערך ריק (תאימות מלאה).
 * @returns {{ok:boolean, error?:string, text?:string, settings?:object, extensions?:object, theme?:object, docAssets?:Array<{path:string,bytes:Uint8Array}>, unknownKeys?:Array, issues?:Array}}
 */
/**
 * **F-02 (D-05):** נרמול רשימת ההפניות לגופנים מקומיים — {family, subfamily?, installed?, hash?}
 * בלבד (מחרוזות קצרות, בלי בתים), ייחודי לפי family, ממוין. אותה פונקציה
 * בייצוא ובייבוא — קלט זר/פגום מסונן ולא מפיל את הפתיחה.
 */
function normalizeLocalFontRefs(list) {
  if (!Array.isArray(list)) return [];
  const byFamily = new Map();
  for (const r of list) {
    const family = r && typeof r.family === 'string' ? r.family.trim().slice(0, 200) : '';
    if (!family || byFamily.has(family)) continue;
    const sub = r && typeof r.subfamily === 'string' && r.subfamily.trim() ? r.subfamily.trim().slice(0, 100) : null;
    const str = (v, re) => (typeof v === 'string' && re.test(v) ? v : null);
    const hash = str(r.hash, /^[0-9a-f]{16}$/), installed = str(r.installed, /^[^\u0000-\u001f]{1,200}$/);
    byFamily.set(family, { family, ...(sub ? { subfamily: sub } : {}), ...(installed ? { installed } : {}), ...(hash ? { hash } : {}) });
  }
  return Array.from(byFamily.values()).sort((a, b) => (a.family < b.family ? -1 : a.family > b.family ? 1 : 0));
}

/**
 * **F-04 (קלט פגום — הודעה בעברית):** כשל פתיחת חבילה = קוד טכני (error, לאבחון)
 * + משפט עברי למשתמש (message). התוכן הקודם אינו נגוע — הפונקציה טהורה, וה-UI
 * מחיל רק תוצאה מוצלחת (openProjectZipFile).
 */
function projectZipFailure(code, detail) {
  const c = String(code || 'unknown');
  let why;
  if (c.startsWith('zip:')) {
    /* node-only */ const { zipErrorHe } = require('../import/zip-reader');
    why = zipErrorHe(c.slice(4));
  } else if (c === 'missing-parts') why = `בחבילה חסרים חלקי חובה של פרויקט${detail ? ` (${detail})` : ''}`;
  else if (c === 'unknown-format') why = 'החבילה אינה פרויקט של תוכנת העימוד';
  else if (c.startsWith('manifest:')) why = 'קובץ התיאור (manifest.json) בחבילה פגום';
  else if (c.startsWith('settings:')) why = 'קובץ ההגדרות (settings.json) בחבילה פגום';
  else if (c.startsWith('theme:')) why = 'קובץ ערכת העיצוב (theme.json) בחבילה פגום';
  else if (c === 'no-buffer') why = 'הסביבה אינה תומכת בפענוח חבילות';
  else why = 'החבילה אינה קריאה';
  return { ok: false, error: c, message: `פתיחת הפרויקט נכשלה: ${why}.` };
}

function importProjectZip(bytes) {
  if (typeof Buffer === 'undefined') return projectZipFailure('no-buffer');
  /* node-only */ const { readZip } = require('../import/zip-reader');
  /* node-only */ const { importProject } = require('./project-io');
  const zip = readZip(bytes);
  if (!zip.ok) return projectZipFailure(`zip:${zip.error}`);
  const entry = (name) => zip.entries.find(e => e.name === name);
  const manifestE = entry('manifest.json');
  const docE = entry('document.txt');
  const setE = entry('settings.json');
  if (!manifestE || !docE || !setE) {
    const missing = [['manifest.json', manifestE], ['document.txt', docE], ['settings.json', setE]].filter(x => !x[1]).map(x => x[0]);
    return projectZipFailure('missing-parts', missing.join(', '));
  }
  let manifest;
  try { manifest = JSON.parse(utf8Decode(manifestE.data)); } catch (e) { return projectZipFailure(`manifest:${e.message}`); }
  if (!manifest || manifest.format !== 'tora-typesetter-project-zip') return projectZipFailure('unknown-format');
  // **F-04:** settings.json פגום (JSON שבור/פורמט זר) — importProject זורק; בעבר
  // השגיאה האנגלית הגיעה כמו שהיא למשתמש. כעת כשל מוצהר בעברית.
  let proj;
  try { proj = importProject(utf8Decode(setE.data)); } catch (e) { return projectZipFailure(`settings:${e && e.message ? e.message : String(e)}`); }
  let extensions = null;
  const extE = entry('extensions.json');
  if (extE) {
    /* node-only */ const { importExtensions } = require('../extensions/extensions-io');
    const res = importExtensions(utf8Decode(extE.data));
    extensions = res; // כולל ok/errors — מדווח, לא שותק
  }
  let theme = null;
  const themeE = entry('theme.json');
  if (themeE) { try { theme = JSON.parse(utf8Decode(themeE.data)); } catch (e) { return projectZipFailure(`theme:${e.message}`); } }
  // **נכסי תמונה (v2):** כל רשומה שמתחילה ב-assets/ — המסלול חייב להיות
  // תחת images/ ובטוח; רשומה חריגה מדווחת ומדולגת (לא נפילת כל הייבוא,
  // לא הזרקת נתיב שרירותי למאגר הנכסים). הסופרים מדווחים ב-issues.
  const docAssets = [];
  const assetIssues = [];
  for (const e of zip.entries) {
    if (!e || typeof e.name !== 'string' || !e.name.startsWith('assets/')) continue;
    const p = e.name.slice('assets/'.length);
    if (!/^images\/[A-Za-z0-9א-ת._-]+$/.test(p)) { assetIssues.push({ path: p, reason: 'illegal-path' }); continue; }
    const data = e.data instanceof Uint8Array ? e.data : (e.data && e.data.byteLength != null ? new Uint8Array(e.data) : null);
    if (!data || !data.length) { assetIssues.push({ path: p, reason: 'empty' }); continue; }
    docAssets.push({ path: p, bytes: data });
  }
  return {
    ok: true,
    text: utf8Decode(docE.data),
    settings: proj.settings,
    extensions, theme,
    docAssets,
    localFonts: normalizeLocalFontRefs(manifest.local_fonts), // **F-02 (D-05)**
    ...(assetIssues.length ? { assetIssues } : {}),
    unknownKeys: proj.unknownKeys,
    issues: proj.issues
  };
}

// ============ עזרים ============

/** **D-06 / D-151:** גודל פלט שאינו גודל הפריסה — הקטנה אחידה וממורכזת של עמוד
 *  הפריסה כולו. היום: '17x24' (170×240 מ״מ). ברירת המחדל (A4) ⇒ null ⇒ זהה-ביטים. */
const OUTPUT_SCALED_SIZES_MM = { '17x24': { w: 170, h: 240 } };
function pageOutputScale(settings, layoutMm) {
  const out = OUTPUT_SCALED_SIZES_MM[settings && settings['page-size']];
  if (!out || !layoutMm || !(layoutMm.w > 0) || !(layoutMm.h > 0)) return null;
  return { s: Math.min(out.w / layoutMm.w, out.h / layoutMm.h), outWmm: out.w, outHmm: out.h };
}

function pageMmOf(settings) {
  const px = PAGE_SIZES[settings['page-size']] || PAGE_SIZES.A4;
  return { w: px.w / MM_TO_PX, h: px.h / MM_TO_PX }; // px → מ״מ (אותו גורם)
}
function round2mm(v) { return Math.round(v * 100) / 100; }

/** הגדרות נקיות לייצוא: מפתחות פנימיים (מקווקוות) מוסרים — נכסי זמן־ריצה. */
function cleanSettings(settings) {
  const out = {};
  // **S5.2 (O16 — תלכיד ZIP מאבד הגדרות מורשת):** בעבר כל מפתח שמתחיל
  // ב '_' נזרק — כולל _imudRaw (שממנו נתיב המורשת קורא ~12 מפתחות
  // חיים: hdr-r/c/l-type, note-marker-size, note-num-separator ועוד),
  // _layout-profile (מפעיל את המנוע) ו-_legacy-ui-state. פרויקט שנשמר
  // ונטען איבד את ההגדרות והעימוד השתנה בשקט. כעת המפתחות החיים נשמרים.
  const KEEP = new Set(['_imudRaw', '_layout-profile', '_legacy-ui-state', '_customPages', '_customStyles', '_proofAccepted',
    '_proofAbbreviations', '_tocSummaries', '_tocSummaryDrafts', '_edition', '_profile', '_shaarTextScale']); // עבודת הכותב על הספר: תקצירים, ראשי תיבות, סימון המהדורה והפרופיל שנבחר
  for (const [k, v] of Object.entries(settings || {})) {
    if (k.startsWith('_') && !KEEP.has(k)) continue;
    out[k] = v;
  }
  return out;
}

module.exports = {
  exportHtml, exportHtmlFromModel, exportPdf, exportPdfFromModel, exportProjectZip, importProjectZip, pageMmOf,
  // **W-2 (שארית cutover):** עזרים משותפים לנתיב המורשתי (export-api-legacy)
  parseSubsetCache, subsetNewCmap
};
