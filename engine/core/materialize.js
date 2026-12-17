// src/engine/core/materialize.js — **שלב 8 (§4.1): materialization חד-פעמי של הגאומטריה**
'use strict';
const { boxInk, styleBoxes } = require('../extensions/style-ink');
const { fnMarkerBodySizePt, fnMarkerRisePx, fnMarkerShown } = require('../typography/note-marker-style'); // D-02 (N-6)
const { isImudProfile } = require('../layout/page-templates'); // **C-09 / D-131:** מקור יחיד לפרופיל (במקום בדיקת _layout-profile/_imudRaw)

/**
 * **מקור גיאומטריה יחיד:** הרנדרר החי (DOM) ממקם שורות בזרימת CSS; הפרויקטור
 * מחשב את אותן מיקומים **מפורש** ממודל CP5 (pages/lines/heightPx/columns) —
 * כך שההדפסה (PDF) והייצוא מקרינים מאותו מקור בלבד (הורג את מחלקת
 * live≠export של כל הגרסאות הקודמות).
 *
 * חוזה מיקום (תואם dom-renderer): טור = תיבה absolute מ־template.columns;
 * שורות נערמות מ־contentBox.top + spanOffset; גובה שורה = ln.heightPx.
 * מילים: RTL — יישור לפי המחלקות (right לשורה רגילה; שורה אחרונה לפי
 * body-last-line-align; קריעה/AQ ברווחים). PUA נאסף לפני הפלט (BRZ-13).
 */

const { scrubPUAText } = require('./pua-text'); // **ביקורת §3.1:** מודול ניטרלי — הליבה אינה מייבאת מהרנדרר עוד
const { MeasureAPI } = require('../typography/measure-api'); // פרופיל גופן (ascent/descent) — לא מדידת טקסט ב-production
const { familyFontKeyOf, literalFamilyKeyOf, windowFontKeyOf } = require('../typography/font-keys'); // **ביקורת §3.1 + C-02:** מקור יחיד למיפוי משפחה→מפתח (כולל משפחה מילולית לטווחי inline)
const { folioGeometry: folioGeoOf, headerGeometry: headerGeoOf } = require('../layout/furniture-geometry'); // **שלב 6:** גיאומטריית ריהוט — מקור יחיד ל-DOM ול-PDF
const NM = require('../layout/notes-model'); // **שלב 6 פרוסה 2 (§9):** חותמות ההערות — המקרינים צורכים ואינם מודדים
const { markerForSettings } = require('../notes/markers');
// **TYP-SHAPING-01 שלב E:** סדר חזותי משותף (UAX#9 L2) — להרכבת ריצות ה-glyph של מילה מרובה מתוך רשומות המודל.
const { visualOrderOfLevels } = require('../typography/line-shaping');
const { lineFontSizePt, hexColorToRgb } = require('../output/line-font'); // **03.11(ד):** מקור יחיד — נצרך גם ע"י dom-renderer (תצוגה חיה + ייצוא); מיוצא הלאה לצרכנים קיימים // **03.11(ג):** מקור יחיד — נצרך גם ע"י dom-renderer (תצוגה חיה + ייצוא); מיוצא הלאה לצרכנים קיימים
// **S73:** גופן השערים לפי מחלקת בלוק — מקור יחיד לשני הנתיבים (DOM+PDF)
const { buildShaarBlocks, shaarFontOf } = require('../output/shaar-content');
const { glyphInk } = require('../decoration/ornament-font');
const { ornamentInk, decodeDataUriSvg, parseSvgPaint, svgToPdfOps, svgInkBBox } = require('../decoration/ornament-ink'); // **EXT-4:** הדיו — מקור יחיד לכל הנתיבים // **03.11(ד):** תוכן השערים — אותו מודל כמו ה-DOM
const { SECOND, runsOn, seriesGapPx } = require('../notes/series'); // מערכת הערות שנייה
const { noteMetrics } = require('../layout/footnote-budget');
const { assignFootnoteLanes } = require('../layout/footnote-lanes'); // **שלב 5:** מקור-אמת יחיד לחלוקת נתיבי המרזב
const { createMeasureRegistry } = require('./measure-registry');

/** מונה נפילות materialization — מאופס בכל הרצה; לעולם לא שקט (diagnostics בפלט). */
let materializeFallbacks = null;

/** **S73 (צבע פר-גופן — גישה מילולית לסורק phantom-key):** '#RRGGBB' → [r,g,b]
 * או null (=שחור — ברירת המחדל של כל הגדרות הצבע; אפס אופרטורי rg ב-PDF). */
function colorOfSetting(hex) {
  return hex ? hexColorToRgb(hex) : null;
}

/** פענוח ארגומנט שלישי: API ישירות (compat) או אובייקט אפשרויות {measure, measureFor, mode, releaseTransient, skipInkBounds}. */
function resolveRunOpts(apiOrOpts) {
  if (apiOrOpts && typeof apiOrOpts.measureTextWidth === 'function') {
    return { measure: apiOrOpts, measureFor: null, production: false, releaseTransient: false, skipInkBounds: false };
  }
  const o = (apiOrOpts && typeof apiOrOpts === 'object') ? apiOrOpts : {};
  return {
    measure: o.measure || null,
    measureFor: typeof o.measureFor === 'function' ? o.measureFor : null,
    production: o.mode === 'production',
    releaseTransient: o.releaseTransient === true,
    skipInkBounds: o.skipInkBounds === true
  };
}

/**
 * הקרנת עמוד בודד לגיאומטריה מפורשת.
 * @param {object} page — עמוד CP5
 * @param {object} settings — הגדרות ממוזגות
 * @param {MeasureAPI} [api] — מדידה (נבנה אם לא הוזרק)
 * @returns {{width, height, contentBox, lines:Array, footnotes, folio, header, spanning}}
 */
function projectPage(page, settings, apiOrOpts) {
  const runOpts = resolveRunOpts(apiOrOpts);
  const production = runOpts.production;
  const releaseTransient = runOpts.releaseTransient;
  // פרופיל גופן לבסיסים בלבד (ascent/descent/cap — נתוני טבלה סטטיים); מדידת
  // טקסט אסורה ב-production — מוכח בבדיקת s8b (patch ל-prototype שזורק).
  const measure = runOpts.measure || new MeasureAPI(settings, 'table');
  const measureFor = runOpts.measureFor || createMeasureRegistry(settings);
  const tpl = page.template;
  const spanOffset = page.spanning ? page.spanning.heightPx : 0;

  const out = {
    width: tpl.width,
    height: tpl.height,
    contentBox: { ...tpl.contentBox },
    columns: tpl.columns.map(c => ({ ...c })),
    lines: [],        // {x, y, w, h, words:[{text,x,w}], align, kind, level, isLast}
    footnotes: [],    // {y, marker, text}
    folio: null,      // {y, text}
    header: null,     // {y, parts}
    spanning: null
  };

  // פס חוצה־טורים — שורותיו ברוחב הפס (מעל הטורים)
  if (page.spanning && page.spanning.lines.length) {
    const left = Math.min(...tpl.columns.map(c => c.x));
    const right = Math.max(...tpl.columns.map(c => c.x + c.w));
    const band = { x: left, y: tpl.contentBox.top, w: right - left, h: page.spanning.heightPx, lines: [] };
    // **חוזה H3 + הזמנות עיטור (D-S2H3/F-08):** שורות הפס מתחילות אחרי הריפוד
    // העליון שהוזמן בתכנון — titleTopPadPx (ריפוד 8px של פס H3 לפי ה-CSS המקורי,
    // או הזמנת עיטור-H2). ornament-plan כבר מניח הנחה זו (titleTop); עד כאן
    // ההקרנה התעלמה ממנה ושורות הפס עלו על שטח ההזמנה.
    const topPad = page.spanning.titleTopPadPx || 0;
    // **Iteration-003 (legacy parity — פסים ממוקמים בעוגן מכויל):** לפסי
    // פתיחת-הסימן/ההקדמה יש עוגן אנכי מכויל (bandTopPx) בתוך השטח השמור
    // של התבנית — לא בראש תיבת התוכן; שורה עם yPx משלה נעוצה בו.
    let y = (page.spanning.bandTopPx != null ? page.spanning.bandTopPx : tpl.contentBox.top) + topPad;
    const bandCs = page.spanning.customStyle || null, bandBoxLines = [];
    for (const ln of page.spanning.lines) {
      if (ln.yPx != null) y = ln.yPx;
      if (bandCs) bandBoxLines.push({ cs: bandCs, token: 0, col: -1, x: band.x, w: band.w, y, h: ln.heightPx || 0 });
      // **U-15:** אותו מקור סמכות ליישור בפס החוצה־טורים — בעבר 'right' קבוע
      // לכל שורות הפס (כותרות H2/H3–H6 ו-callouts) ⇒ כותרות צמודות-ימין
      // (נמדד: אסימטריה 170–222px ממרכז הפס) בניגוד לחוזה המרכוז של המורשת
      // ושל המקרן הישן. כותרת ⇒ center; שורת callout שאינה-אחרונה ⇒ justify —
      // בדיוק כמו renderLine הישן שרינדר את שורות הפס באותה החלטה.
      band.lines.push(projectLine(ln, band.x, y, band.w, settings, measure, lineAlignOf(ln, settings), production, releaseTransient));
      y += ln.heightPx || 0;
    }
    out.spanning = band;
    if (bandCs) out.decorations = (out.decorations || []).concat(styleBoxes(bandBoxLines, out.height));
  }

  // **Iteration-003 (legacy parity — פס הסימן):** חותמת h2-siman מהתכנון —
  // שורה ממורכזת בעוגן המכויל, מילים נמדדות בהטבעה (אין מדידה כאן).
  if (page.simanBand && page.simanBand.words && page.simanBand.words.length) {
    const sb = page.simanBand;
    // **G3/RC-3 (i004) — איחוד הטורים, לא החיתוך:** עד כאן חושב min(x+w)−max(x) —
    // חפיפת הטורים — שלילית בגריד דו-טורי (390−404=−14px) ⇒ שורת הסימן
    // "התמרכזה" על תיבה ברוחב שלילי ונחתה בקצה השמאלי (נמדד ב-PDF: x=67–121
    // מול 279–333 בייחוס). האיחוד = תיבת הפס החוצה-טורים שכותרת ה-H2 כבר משתמשת
    // בה (x=120.7 w=552.3 — מרכז 396.85px=306.15pt=מרכז העמוד; בייחוס: כל
    // 88 היחידות ב-306.2pt בדיוק).
    const tplW2 = Math.max(...tpl.columns.map(c => c.x + c.w)) - Math.min(...tpl.columns.map(c => c.x));
    out.lines.push(stampedRowLine({
      x: Math.min(...tpl.columns.map(c => c.x)), y: sb.y, w: tplW2, h: sb.h || 36,
      words: sb.words, spaceW: sb.spaceW, align: 'center'
    }, sb.sizePt || 20, 'h2-siman', sb.fontKey || null));
  }

  // **פרוסה 3 (§2.4 — כיסוי מלא):** עמודים מותאמים — התיבות והתמונות בגיאומטריה
  // סופית מהתוכנית (page.custom; הוחלטו בתכנון העמוד) עוברות כמו שהן להקרנה.
  // מעבר נתונים טהור — אין כאן מדידה ואין החלטה; המקרין של ה-PageModel מצייר
  // והמקרין הישן ממשיך בנתיב שלו (עד שלב 9).
  if (page.type === 'custom' && page.custom) {
    out.custom = {
      boxes: (page.custom.boxes || []).map(b => ({ x: b.x, y: b.y, w: b.w, h: b.h, text: b.text || '' })),
      images: (page.custom.images || []).map(im => ({ x: im.x, y: im.y, w: im.w, h: im.h, src: im.src || null }))
    };
  }

  // **S12 (REQ-EXP-03) + שלב 8 (§4.1):** עמודי תוכן־העניינים — השורות מהחותמת
  // שהוטבעה בזמן התכנון (structural-stamps: מילים נמדדות פעם אחת); ההקרנה
  // ממקמת את המילים החותמות ואינה מודדת. חותמה חסרה — נפילה מדווחת.
  if (page.type === 'toc-general' || page.type === 'toc-detail') {
    if (page.tocLayout && page.tocLayout.rows) {
      if (page.tocLayout.title) {
        const t = page.tocLayout.title;
        out.lines.push(stampedRowLine(t, t.sizePt || page.tocLayout.sizePt || 12, 'toc-title', t.fontKey));
      }
      for (const row of page.tocLayout.rows) {
        out.lines.push(stampedRowLine(row, row.sizePt || page.tocLayout.sizePt || 12, row.kind || 'toc-row', row.fontKey));
      }
      for (const r of page.tocLayout.rules || []) pushRuleDecoration(out, tpl, { kind: 'toc-rule', ...r });
    } else {
      materializeFallbacks.push({ kind: 'materialize-fallback-toc-stamp', page: page.index });
      if (!production) { // **§3.1:** compat בלבד; בייצור — diagnostic מזוהה, אין השחזור/מדידה
      const rows = (page.toc && page.toc.rows) || [];
      let yi = 0;
      for (const row of rows) {
        const y = 70 + yi * 24;
        if (row.kind === 'group') {
          let xi = 0;
          for (const it of row.items || []) {
            const text = [it.text, it.label || ''].filter(Boolean).join(' ');
            out.lines.push(fakeLine(text, 18 + xi, y, 60, 24, settings, measure));
            xi += 80;
          }
        } else {
          const text = [row.text, row.label || ''].filter(Boolean).join(' ');
          out.lines.push(fakeLine(text, 18, y, tpl.width - 36, 24, settings, measure));
        }
        yi++;
      }
      } // סוף שמירת compat
    }
  }

  // **03.11(ד) + שלב 8 (§4.1):** תוכן מובנה של עמודי השער — מהחותמת שהוטבעה
  // בזמן התכנון (structural-stamps: בלוקים+שורות+רוחבי מילים+גופן+צבע+מיקום
  // אנכי). ההקרנה ממקמת מילים חותמות — אין שבירה ואין מדידה כאן.
  if (/^shaar-/.test(page.type) && page.shaarLayout && page.shaarLayout.blocks) {
    for (const bl of page.shaarLayout.blocks) {
      // **פרוסה 3 (§2.2/§2.4):** כתרי השער — דיו SVG ממקור יחיד (shaar-content),
      // מוקרן כעיטור בגיאומטריה הסופית מהחותמת; המקרינים קוראים ואינם
      // מטמיעים את הנתיבים בעצמם (אין עותק שני של הדיו).
      if (bl.graphic) {
        const { crownSvgOf } = require('../output/shaar-content');
        const { svgDataUri } = require('../decoration/asset-registry');
        if (!out.decorations) out.decorations = [];
        const crownBox = { x: page.shaarLayout.box.x, y: bl.yTop != null ? bl.yTop : 0, w: page.shaarLayout.box.w, h: bl.h || 24 };
        const crown = settings['ornaments-as-font'] === true ? glyphInk(String(bl.graphic), crownBox) : null;
        out.decorations.push({
          ...(crown ? { glyph: crown } : {}),
          x: page.shaarLayout.box.x, y: bl.yTop != null ? bl.yTop : 0,
          w: page.shaarLayout.box.w, h: bl.h || 24,
          kind: 'shaar-crown', slot: 'shaar', kindStyle: String(bl.graphic),
          inkType: 'svg', inkUri: null, ink: { type: 'svg', uri: svgDataUri(crownSvgOf(bl.graphic)) },
          paint: null, pdfOps: null, ornId: null, source: 'shaar'
        });
        continue;
      }
      if (!bl.lines || !bl.lines.length) continue;
      const lh = bl.h / bl.lines.length;
      bl.lines.forEach((words, li) => {
        const lineH = Math.max(12, Math.round((bl.sizePt * (96 / 72)) * 1.25));
        void lh;
        // **פרוסה 3 (§2.2):** מאפייני העיצוב של הבלוק (מחלקה/משקל/ריווח-אותיות)
        // עוברים בשלמותם להקרנה — המקרין של ה-PageModel קורא ואינו גוזר מההגדרות.
        out.lines.push(centeredStampedLine(words, bl.spaceW, page.shaarLayout.box.x, bl.yTop + li * lineH, page.shaarLayout.box.w, lineH, bl.sizePt, bl.cls, bl.fontKey, bl.color, { bold: bl.bold === true, letterSpacingPx: bl.letterSpacingPx || null }));
      });
    }
  } else if (/^shaar-/.test(page.type)) {
    materializeFallbacks.push({ kind: 'materialize-fallback-shaar-stamp', page: page.index });
    if (!production) { // **§3.1:** compat בלבד; בייצור — diagnostic מזוהה בלבד
    const model = buildShaarBlocks(page, settings, page._metadata);
    if (model && model.blocks.length) {
      const b = model.box;
      const boxX = b.left, boxW = Math.max(40, tpl.width - b.left - b.right);
      const boxY = b.top, boxH = Math.max(60, tpl.height - b.top - b.bottom);
      const shaarColorOf = (cls) => {
        if (cls.includes('bsd-header') || cls.includes('publication-footer')) return colorOfSetting(settings['shaar-year-color']);
        if (cls.includes('book-title-main')) return colorOfSetting(settings['shaar-title-color']);
        if (cls.includes('book-subtitle')) return colorOfSetting(settings['shaar-subtitle-color']);
        if (cls.includes('book-description')) return colorOfSetting(settings['shaar-desc-color']);
        if (cls.includes('book-sections-summary')) return colorOfSetting(settings['shaar-sections-color']);
        if (cls.includes('author-block')) return colorOfSetting(settings['shaar-author-color']);
        if (cls.includes('back-shaar-text-line') || cls.includes('back-shaar-copyright-header')) return colorOfSetting(settings['shaar-back-text-color']);
        return null;
      };
      const shaarMeasureOf = (fam) => {
        const { registeredFonts: rf } = require('../typography/measure-api');
        return (fam && rf.has(fam))
          ? (measureFor(fam, 'font-metrics') || measure)
          : measure;
      };
      const blocks = model.blocks.map(bl => {
        if (bl.graphic) return { ...bl, lines: [], h: 24 };
        const blFam = shaarFontOf(bl.cls, settings) || null;
        const blMeasure = shaarMeasureOf(blFam);
        const words = String(bl.text || '').split(/\s+/).filter(Boolean);
        const lines = [];
        let cur = [], curW = 0;
        for (const w of words) {
          const ww = blMeasure.measureTextWidth(w, bl.sizePt, 0);
          const add = cur.length ? blMeasure.measureTextWidth(' ', bl.sizePt, 0) + ww : ww;
          if (cur.length && curW + add > boxW) { lines.push(cur); cur = [w]; curW = ww; }
          else { cur.push(w); curW += add; }
        }
        if (cur.length) lines.push(cur);
        const lh = Math.max(12, Math.round((bl.sizePt * (96 / 72)) * 1.25));
        return { ...bl, lines, h: lines.length * lh, _fam: blFam, _measure: blMeasure };
      });
      let y;
      if (model.mode === 'between') {
        const total = blocks.reduce((a2, b2) => a2 + b2.h, 0);
        const gaps = Math.max(0, blocks.length - 1);
        const gap = gaps ? Math.max(0, (boxH - total) / gaps) : 0;
        y = boxY;
        for (const bl of blocks) {
          if (bl.lines && bl.lines.length) pushCentered(bl, y);
          y += bl.h + gap;
        }
      } else {
        const total = blocks.reduce((a2, b2) => a2 + b2.h, 0);
        y = boxY + Math.max(0, (boxH - total) / 2);
        for (const bl of blocks) {
          if (bl.lines && bl.lines.length) pushCentered(bl, y);
          y += bl.h;
        }
      }
      function pushCentered(bl, yTop) {
        const lh = bl.h / bl.lines.length;
        const fk = familyFontKeyOf(bl._fam);
        const color = shaarColorOf(bl.cls);
        bl.lines.forEach((words, li) => {
          const text = words.join(' ');
          const lineH = Math.max(12, Math.round((bl.sizePt * (96 / 72)) * 1.25));
          out.lines.push(centeredLine(text, boxX, yTop + li * lh, boxW, lineH, bl.sizePt, bl._measure, bl.cls, fk, color));
        });
      }
    }
    } // סוף שמירת compat
  }

  // **S5.4 (P-5 — עמודי endnotes ריקים):** לעמודי הערות-הסיום יש מודל משלהם —
  // ה"טורים" שלהם מכילים אובייקטי הערה (marker/text/heightPx/colIdx), לא
  // שורות. הלולאה הכללית הקרינה אותם כשורות בלי מילים ⇒ עמודים ריקים לחלוטין
  // ב-PDF. הקרנה ייעודית: כותרת + הערות בטורי המודל.
  if (page.type === 'endnotes') {
    projectEndnotePage(page, settings, measure, out, production);
  } else {
    // טורים ושורות הגוף
    const csLines = []; // שורות של סגנון מותאם עם רקע או מסגרת
    page.columns.forEach((colLines, ci) => {
      const col = tpl.columns[ci] || { x: 0, w: 0 };
      let y = tpl.contentBox.top + spanOffset;
      for (const ln of colLines) {
        // **FX-6 (פרוסה 2 — הפער מהחוזה הגיאומטרי):** התקדמות ה-y כוללת את
        // פער הבלוקים מהחותמת שנקבעה בתכנון (gapBeforePx) — בדיוק כמו
        // margin-top ב-DOM. מקור יחיד: אין כאן חישוב פער עצמאי ואין כפילה.
        y += ln.gapBeforePx || 0;
        // **Iteration-001 (legacy parity — פס H3 באמצע עמוד):** רשומת-צל/זנב —
        // רזרבציה ללא טקסט בטור המשני וגיאומטריית הזנב של הפס. אינן מוקרנות
        // כשורות כלל (אין דיו); ה-y מתקדם בגובהן, וה-PageModel מסמן אותן
        // כ-projected:false (מיפוי 1:1 של שורות-התוכנית נשמר שם — ראה page-model.js).
        if (ln.h3BandShadow || ln.h3BandTail) {
          y += (ln.heightPx || 0) * (ln.aqStretch || 1);
          continue;
        }
        // **Iteration-001:** רשומת-פס — שורת כותרת H3 שהוצבה באמצע העמוד.
        // מוקרנת ברוחב כל הטורים וממורכזת (כמו שורות הפס העליון — אותו
        // lineAlignOf); הגובה הוא lineHeightPx המקורי (טוהר מדידה — הזנב
        // הוא רשומה נפרדת), והתקדמות ה-y על גובה הרשומה כמו שהיא.
        if (ln.h3Band) {
          const bLeft = Math.min(...tpl.columns.map(c => c.x));
          const bRight = Math.max(...tpl.columns.map(c => c.x + c.w));
          const bandProj = projectLine(ln, bLeft, y, bRight - bLeft, settings, measure, lineAlignOf(ln, settings), production, releaseTransient);
          bandProj.midBand = true; // **Iteration-001:** גיאומטריית עמוד (רוחב כל הטורים) — מרונדר ברמת העמוד
          out.lines.push(bandProj);
          y += (ln.heightPx || 0) * (ln.aqStretch || 1);
          continue;
        }
        // **Iteration-003 (מילת-חלון):** שורות 0–1 של פסקת-חלון נמדדו ברוחב
        // מוקטן — התיבה מוזזת מעבר לחלון בצד ימין (RTL) ומילת החלון
        // נפלטת בשפה בגודל 1.5× בגופן החלון (window — FrankReal-Bold),
        // בסיס +2px מתחת לבסיס השורה (כמו winBase במקרן המורשת וב-DOM).
        const winShift = ln.window && Number.isFinite(ln.windowW) ? ln.windowW : 0;
        // **T2.5/FLOAT-BOX-01 (30.11 — תיקון שורש):** תיבת הטקסט של שורות-הצף
        // מוזזת/מצומצמת לפי אילוץ התיבה מה-LineModel (floatBox; ראה
        // line-model.js): start ⇒ התיבה נחתכת מהצד הימני (התמונה שם); end ⇒
        // התיבה נדחפת ימינה מעבר לתמונה שמאלה. בלי צף — אין שדה, התיבה כמו
        // קודם (זהות-ביטים למסמכים רגילים). המילים עצמן ממוקמות-מוחלט
        // בתוך התיבה המוקטנת — דיו טקסט ודיו תמונה אינם חופפים עוד.
        const fBox = ln.lineModel ? (ln.lineModel.floatBox || null) : null;
        const fShiftX = fBox && fBox.side === 'end' ? fBox.imgW : 0;
        const fReduceW = fBox && fBox.side !== 'band' ? fBox.imgW : 0;
        // **RTL:** השפה הימנית של תיבת השורה זזה שמאלה מעבר לחלון (כמו
        // right=windowW ב-DOM) — השפה השמאלית נשארת בשפת הטור.
        const lnProj = projectLine(ln, col.x + fShiftX, y, col.w - winShift - fReduceW, settings, measure, lineAlignOf(ln, settings), production, releaseTransient);
        // **Iteration-006 (RC-W1 — דגלי חלון בהקרנה):** הפרופיל המאוחד מצר את
        // שתי השורות הראשונות של פסקת-חלון וממקם את מילת-החלון מחוץ לתיבה —
        // אך הדגלים (window/windowW/windowWords) נשארו על שורת התוכנית ולא
        // עברו להקרנה ולמודל. בלי זה המקרין החי (PageModel) לא יכול היה לסמן
        // את שורת ההמשך line--window-wrap — והאודיט החי דיווח INK_NOT_JUSTIFIED
        // על שורה שמוצרת בכוונה (חוזה המקור: החלון מרחף height:1.25em על שתי
        // השורות; הייחוס p44: שורה 2 מסתיימת ב-472 מול קצה טור 513 = רוחב
        // החלון). אותה החלטה כבר קיימת במקרין המורשת (dom-renderer: S4.26).
        csLines.push({ cs: ln.customStyle && ln.customStyle.styleSpec ? ln.customStyle : null, token: ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId), col: ci, x: col.x, w: col.w, y, h: (ln.heightPx || 0) * (ln.aqStretch || 1) });
        if (ln.csCounterMark && lnProj.words) { // מספר הכלל עומד במקום שנשמר לו בתחילת השורה
          const first = lnProj.words[0] || {}, pt = first.sizePt || lnProj.sizePt, text = `${ln.csCounterMark}${/[.)׳']$/.test(String(ln.csCounterMark)) ? '' : '.'}`;
          const w = measure.measureTextWidth(text, pt, 0);
          lnProj.words.unshift({ text, x: col.x + col.w - w, w, ...(first.sizePt ? { sizePt: first.sizePt } : {}), ...(first.fontKey ? { fontKey: first.fontKey } : {}), ...(first.color ? { color: first.color } : {}), ...(first.bold ? { bold: true } : {}) });
        }
        if (ln.window && Number.isFinite(ln.windowW)) {
          lnProj.window = true;
          lnProj.windowW = ln.windowW;
          if (ln.windowWords && ln.windowWords.length) lnProj.windowWords = ln.windowWords.slice();
        }
        if (ln.windowWords && ln.windowWords.length) {
          const winText = ln.windowWords.join(' ');
          const winSizePt = (ln.sizePt || settings['body-font-size-pt']) * (Number(settings['first-word-size-em']) || 1.5);
          // **Iteration-006 (RC-W2 — מילת-חלון צמודה לשפה):** המילה נמדדת
          // במטריקות גופן החלון (FrankReal — כמו המקרין המורשת: winMeasure
          // + tracking 0 לדיו) ומוצבת מהשפה הימנית של הטור שמאלה — כמו
          // הייחוס ('השבת' x1=513.3 = קצה הטור במדויק, p44) וכמו המורשת
          // (legacy-projector: cx=col.x+col.w; cx-=w). בעבר התיבה הייתה
          // ההשקעה כולה (windowW−2) — הטיה של ~3px מהקצה (ההשקעה כוללת
          // רווח+0.5 שאינם דיו של המילה) ⇒ WINDOW_WRONG_SIDE באודיט החי.
          // הצרינת השורות נשארת לפי ההשקעה המלאה (winShift לעיל) — מקור אחד.
          const winFam = settings['first-word-font'] || null;
          const MeasureAPICls = require('../typography/measure-api').MeasureAPI;
          const wApi = (winFam && MeasureAPICls.forFamily(winFam, settings)) || measure;
          const winInkW = Math.max(4, wApi.measureTextWidth(winText, winSizePt, 0)), winKey = windowFontKeyOf(winFam);
          lnProj.words = lnProj.words || [];
          lnProj.words.push({
            text: winText, x: col.x + col.w - winInkW, w: winInkW,
            baselineY: null, __window: true, // נקבע במעבר התיקון אחרי attachBaselines
            sizePt: winSizePt, ...(winKey ? { fontKey: winKey } : {}), ...(winKey === 'window' ? {} : { win: true }),
            ...(settings['first-word-color'] && settings['first-word-color'] !== '#000000'
              ? { color: hexColorToRgb(settings['first-word-color']) } : {})
          });
        }
        out.lines.push(lnProj);
        // **EXT-20:** מקדם ה-AQ מיושם על גובה השורה (אנכי) — השורות שאחריה
        // זזות בהתאם; התיבה והבסיס מחושבים מהגובה הנמתח (מודל תיבת שורה).
        // **FX-6:** הפער קבוע — אינו מתמתח עם השורות.
        y += (ln.heightPx || 0) * (ln.aqStretch || 1);
      }
    });
    if (csLines.some((l) => l.cs)) out.decorations = (out.decorations || []).concat(styleBoxes(csLines, out.height));
    // **S5.4 (P-5 — הערות-צד חסרות):** הקרנה לפי ה-placement (x/yTop/colWidth)
    // — כמו ה-aside המוחלט ב-DOM. fontKey 'margin' ⇒ ‏/F6 (Hadassah) ב-PDF.
    if (page.sideNotes && page.sideNotes.length) projectSideNotes(page, settings, measure, out);
    // **S5.4 (P-5 — מפריד טורים חסר):** אותה גיאומטריה כמו renderColumnDivider
    // ב-DOM (x במרכז המרזב; הקטעים מ-columnDividerSpans).
    projectColumnDivider(page, settings, measure, out);
  }

  // **S5.4 (P-5 — הערות מרוסקות):** מרזב הערות — מילים במדידה אמיתית, שבירה
  // לשורות ברוחב הנתיב, סמן/(המשך), יישור לשני הצדדים, בסיסים פר-שורה ושני
  // נתיבים לפי footnote-columns. בעבר: רשומת טקסט אחת לכל הערה, וה-pdf-writer
  // "פיזר" את מילותיה בקידום קבוע 8.2px ⇒ הערות מרוסקות זו על זו.
  if (page.footnotes && page.footnotes.length) projectFootnoteGutter(page, settings, measure, out, production);

  // גיליון — **שלב 8 (§4.1):** מהחותמת שהוטבעה בזמן התכנון (folioGeo מ-
  // furniture-geometry, המקור היחיד, בגופן הגיליון מההגדרות). בלי חותמה —
  // נפילה מדווחת ואז אותו חישוב חד-פעמי.
  if (page.folioDisplay) {
    if (page.folioGeo) {
      out.folio = { ...page.folioGeo };
    } else {
      materializeFallbacks.push({ kind: 'materialize-fallback-folio-stamp', page: page.index });
      if (!production) { // **§3.1:** compat בלבד; בייצור הגיליון נשאר ריק + diagnostic
      const folioFam = settings['page-num-font'] || '';
      const folioMeasure = (folioFam && familyFontKeyOf(folioFam))
        ? (measureFor(folioFam, 'font-metrics') || measure) : measure;
      out.folio = folioGeoOf(page, settings, folioMeasure);
      if (out.folio) {
        const folioKey = (folioFam && familyFontKeyOf(folioFam)) || null;
        const folioColor = colorOfSetting(settings['page-num-color']);
        if (folioKey) out.folio.fontKey = folioKey;
        if (folioColor) out.folio.color = folioColor;
      }
      } // סוף שמירת compat
    }
  }

  // כותרת עליונה — **שלב 8 (§4.1):** מהחותמת שהוטבעה בזמן התכנון
  // (headerSlotGeo: רוחבי סלוטים נמדדו פעם אחת בגודל הסלוט בגופן הסלוט; ה-x
  // נגזר מה-pos — טהור). בלי חותמה — נפילה מדווחת ואותה מדידה חד-פעמית.
  // **Iteration-006 (G6/RC-F1):** בפרופיל IMUD סלוטי-הצד ממורכזים על עוגני
  // הייחוס — מרכז העמוד ±HDR_SIDE_SLOT_CENTER_OFFSET_PX (170.2px, מכויל
  // מ-old-engine.pdf: «מקום»/«בינה» ב-566.8/226.35px) — ולא בקצוות העמוד
  // (tpl.width−60−w / 60; פער 116..153px). סלוט המרכז נשאר ממורכז-עמוד —
  // תואם את הייחוס גם כך. ה-x הוא שפת המילה (שמאל) — הסלוט נצייר כמילה
  // אחת ב-PDF וה-DOM ממורכז בתיבת רוחב-הטקסט.
  const imudHdr = isImudProfile(settings);
  if (page.header && page.header.slots) {
    if (page.headerSlotGeo && page.headerSlotGeo.slots) {
      out.header = {
        y: page.headerSlotGeo.y,
        ...(page.headerSlotGeo.baselineY != null ? { baselineY: page.headerSlotGeo.baselineY } : {}),
        slots: page.headerSlotGeo.slots.map(s => {
          // **D-120 (30.11 — הכרעת משתמש #3: 4 מצבי יישור לסלוטי הכותרת):**
          // ה-x לפי היישור האפקטיבי ('mirror' פוענח בחותמת — structural-stamps).
          // **center (ברירת המחדל) = הנוסחאות הקיימות מילולית — זהות-ביטים למצב
          // שקדם להגדרה.** מצבי right/left (והמראה שפוענח אליהם) נקבעים בתוך
          // **תיבת הסלוט**: עוגן הסלוט (IMUD: RC-F1 מרכז העמוד ±offset לצדדים,
          // מרכז-עמוד למרכז; DP: מרכז המיקום הקיים) ± חצי רוחב header-{side}-
          // {pos}-width-pct. right ⇒ סוף הטקסט בקצה הימני של התיבה; left ⇒
          // תחילתו בקצה השמאלי. ה-DOM וה-PDF קוראים את אותו x — תצוגה=ייצוא.
          // היישור האפקטיבי: החותמת כבר פענחה 'mirror' (alignEffective) וכתבה
          // אותו בשדה align; כאן הגנה בלבד למקרה של ערך גולמי ('mirror'/לא-חוקי).
          const align = s.align === 'mirror'
            ? (s.pos === 'right' ? 'left' : s.pos === 'left' ? 'right' : 'center')
            : (s.align === 'right' || s.align === 'left' ? s.align : 'center');
          let x;
          if (align === 'center') {
            // ברירת המחדל — הנוסחאות הקודמות בדיוק (פרופיל IMUD = עוגני RC-F1;
            // פרופיל DP = קצוות/מרכז העמוד)
            if (imudHdr && s.pos !== 'center') {
              const { HDR_SIDE_SLOT_CENTER_OFFSET_PX } = require('../core/imud-geometry');
              const c = tpl.width / 2 + (s.pos === 'right' ? HDR_SIDE_SLOT_CENTER_OFFSET_PX : -HDR_SIDE_SLOT_CENTER_OFFSET_PX);
              x = Math.round(c - s.w / 2);
            } else if (s.pos === 'center') {
              x = Math.round((tpl.width - s.w) / 2);
            } else {
              x = s.pos === 'right' ? tpl.width - 60 - s.w : 60;
            }
          } else {
            const pctRaw = Number(page.header.slots[s.pos] && page.header.slots[s.pos].widthPct);
            const pct = Number.isFinite(pctRaw) && pctRaw >= 5 && pctRaw <= 90 ? pctRaw : 33;
            const zoneW = Math.max((pct / 100) * tpl.width, s.w || 0);
            let anchor;
            if (imudHdr && s.pos !== 'center') {
              const { HDR_SIDE_SLOT_CENTER_OFFSET_PX } = require('../core/imud-geometry');
              anchor = tpl.width / 2 + (s.pos === 'right' ? HDR_SIDE_SLOT_CENTER_OFFSET_PX : -HDR_SIDE_SLOT_CENTER_OFFSET_PX);
            } else if (s.pos === 'center') {
              anchor = tpl.width / 2;
            } else if (s.pos === 'right') {
              anchor = tpl.width - 60 - s.w / 2; // מרכז המיקום הקיים (פרופיל DP)
            } else {
              anchor = 60 + s.w / 2;
            }
            const zoneL = anchor - zoneW / 2, zoneR = anchor + zoneW / 2;
            x = align === 'right' ? zoneR - s.w : zoneL;
          }
          return { ...s, x };
        })
      };
    } else {
      const slots = ['right', 'center', 'left']
        .map(pos => ({ pos, ...page.header.slots[pos] }))
        .filter(s => s && s.text);
      if (slots.length) {
        materializeFallbacks.push({ kind: 'materialize-fallback-header-stamp', page: page.index });
        if (!production) { // **§3.1:** compat בלבד; בייצור הכותרת נשארת ריקה + diagnostic
        out.header = {
          y: headerGeoOf(page).y,
          slots: slots.map(s => {
            const t = scrubPUAText(String(s.text || ''));
            const sKey = familyFontKeyOf(s.font);
            const sMeasure = sKey && sKey !== 'heading' && sKey !== 'fnbody' && sKey !== 'margin' && sKey !== 'window'
              ? (measureFor(s.font, 'font-metrics') || measure) : measure;
            const w = Math.max(1, Math.round(sMeasure.measureTextWidth(t, 9)));
            const x = s.pos === 'right' ? tpl.width - 60 - w : s.pos === 'center' ? Math.round((tpl.width - w) / 2) : 60;
            return { pos: s.pos, align: s.align, text: t, x, w, sizePt: 9, ...(sKey ? { fontKey: sKey } : {}), ...(s.color ? { color: s.color } : {}) };
          })
        };
      }
      } // סוף שמירת compat
    }
  }

  // **EXT-4 (הדיו):** הקרנת העיטורים — ה-rect מהתוכנית + הדיו הפתוח
  // **D-14 (U-10/R-36 — עורך התוספים): עמודים מותאמים בשני המקרינים.** עד כאן
  // תיבות/תמונות העמודים המותאמים הוצגו ב-DOM בלבד (mp.custom) ולא הגיעו
  // ל-PDF כלל — תצוגה ≠ ייצוא. עכשיו: כרום התיבה (מילוי/מסגרת) — עיטו�ר עם
  // pdfOps (PDF) ו-ink rect (DOM); הטקסט — מדידה ושבירה ברוחב התיבה לשורות
  // ממוקמות (אותו דיו בשני המקרינים, כמו תוכן השער); התמונות — עיטורי דיו-
  // תמונה (DOM מה-ink; ‏PDF מהרסטר של התהליך הראשי). מקור יחיד: התוכנית.
  if (page.custom) stampCustomContent(out, page, settings, measure);

  // (מקור יחיד: ornament-ink). ה-PDF וה-DOM צורכים את אותה רשימה; לאלה
  // שאין להם דיו (image חיצוני) — ה-rect עובר כרקע בלבד.
  if (page.decorations && page.decorations.length) {
    const hPt = out.height * (72 / 96);
    const PX_TO_PT = 72 / 96;
    const r2 = (v) => Math.round(v * 100) / 100;
    // **Iteration-003 (תיקון שורח חבוי):** ההקרנה מוסיפה לרשימה — אינה מחליפה
    // אותה. עדכני out.decorations כבר הכיל את העיטורים של הערות-הצד/תיבות
    // המידע (מוקרנים לפני כן), והמיפוי מעל תוכנית העמוד מחק אותם בכל עמוד
    // שיש לו עיטורי תוכנית (למשל כלל כותרת) — תיבת המידע נעלמה מה-PDF.
    out.decorations = [...(out.decorations || []), ...page.decorations.map((d) => {
      // **D-13:** דיו מפורש מהתוכנית (d.ink — רקעי תפקידים: rect בצבע מעורבב /
      // image עם אטימות+התאמה) גובר על הספרייה — מקור יחיד לשני המקרינים.
      const ink = d.image ? { type: 'image', uri: d.image } : (d.ink ? d.ink : ornamentInk(d.kindStyle));
      let paint = null;
      let pdfOps = null;
      let vector = null;
      if (ink && ink.type === 'svg') {
        // עיטור שהדיו שלו נפתר בתכנון נושא רק כתובת (uri) ולא את ה-SVG עצמו. בלי הפענוח
        // כאן הוא הוצג במסך ולא הגיע ל-PDF: סוף פרק, עיטורי H2 ו«סימן».
        paint = parseSvgPaint(ink.svg || decodeDataUriSvg(ink.uri || ''));
        // **EXT-4:** פעולות הציור נחשבות כאן — ה-pdf-writer חף-תלויות
        // (אוסף אובייקטים טהור) ורק מקבל את הפעולות מוכנות (מקור יחיד).
        if (paint) pdfOps = svgToPdfOps(paint, d, hPt, PX_TO_PT);
      } else if (ink && ink.type === 'rect') {
        // **Iteration-003 (legacy parity — D-89):** מלבן בצבע אחיד (פאנלי שער,
        // מסגרות, כלל כותרת) — אותו דיו כמו legacy-projector (§713): צבע
        // ה-rect מה-kindStyle, לא שחור קבוע. **תיקון המשך:** parseColor מחזיר
        // ערכים מנורמלים 0–1 — החלוקה ב-255 כאן איפסה את הצבע (0.957/255≈0)
        // וכל הרקעים נצבעו שחור ב-PDF.
        const yTopR = hPt - (d.y + d.h) * PX_TO_PT;
        pdfOps = [`${r2(ink.color[0])} ${r2(ink.color[1])} ${r2(ink.color[2])} rg ${r2(d.x * PX_TO_PT)} ${r2(yTopR)} ${r2(d.w * PX_TO_PT)} ${r2(d.h * PX_TO_PT)} re f`];
      } else if (ink && ink.type === 'rule' && (ink.style || d.h > 2)) {
        // מפריד השער: קו מקווקו או כפול, או קו דק בתיבה גבוהה. הקו עומד באמצע התיבה ואינו ממלא אותה.
        const o = {};
        pushRuleDecoration(o, tpl, { kind: 'shaar-divider', style: ink.style || 'thin', x: d.x, y: d.y + d.h / 2, w: d.w });
        ({ pdfOps, vector } = o.decorations[0]);
      } else if (ink && ink.type === 'rule') {
        const yTop = hPt - (d.y + d.h) * PX_TO_PT;
        pdfOps = [`0 0 0 rg ${r2(d.x * PX_TO_PT)} ${r2(yTop)} ${r2(d.w * PX_TO_PT)} ${Math.max(0.5, r2(d.h * PX_TO_PT))} re f`];
      }
      return {
        x: d.x, y: d.y, w: d.w, h: d.h,
        kind: d.kind || null, slot: d.slot || null, kindStyle: d.kindStyle || null,
        inkType: ink ? ink.type : null, inkUri: ink && ink.uri ? ink.uri : null,
        // **פרוסה 3 (§2.2 — הדיו מגיע מהמודל):** מטען הדיו בשלמותו (svg/image-
        // ref/rule) עובר להקרנה — המקרין ה-DOM של ה-PageModel קורא ואינו פותר
        // מחדש את הספרייה (אין חישוב מקביל ברנדרר).
        ...(ink ? { ink } : {}),
        paint, pdfOps, ...(vector ? { vector } : {}),
        ...(ink && ink.type === 'svg' && settings['ornaments-as-font'] === true ? { glyph: glyphInk(d.kindStyle, d) } : {}),
        // **השלמת חוזה העיטורים (שלב 6):** ההצהרה מהתוכנית עוברת בשלמותה —
        // ההקרנה מוסיפה אריזת-ציור (paint/pdfOps) ואינה מפילה נתוני חוזה.
        ...(d.ornId ? { ornId: d.ornId } : {}),
        ...(d.source != null ? { source: d.source } : {}),
        ...(d.image ? { image: d.image } : {}),
        ...(d.ink ? { ink: { ...d.ink } } : {}),
        ...(d.inkMissing ? { inkMissing: true } : {}),
        ...(d.natural ? { natural: { w: d.natural.w, h: d.natural.h } } : {}),
        ...(d.scale != null ? { scale: d.scale } : {}),
        ...(d.fit ? { fit: { ...d.fit } } : {}),
        ...(d.anchor ? { anchor: { ...d.anchor } } : {}),
        ...(d.clip ? { clip: { ...d.clip } } : {}),
        ...(d.zOrder ? { zOrder: d.zOrder } : {}),
        ...(d.reservation ? { reservation: { ...d.reservation } } : {}),
        ...(d.constraints ? { constraints: { ...d.constraints } } : {}),
        ...(d.cssClass ? { cssClass: d.cssClass } : {})
      };
    })];
  }

  // **S12 (parity):** בסיסי שורות/מרזב/גיליון/כותרת — מודל תיבת שורה אחיד
  attachBaselines(out, settings, measure);
  // **Iteration-003 (מילת-חלון):** בסיס מילת החלון — 2px מתחת לבסיס שורת
  // הטקסט (כמו winBase=baseY+2 במקרן המורשת; נמדע בייחוס: חלון 155.25
  // מול שורה 153.75). נקבע כאן — אחרי שבסיסי השורות חושבו.
  // **D-02 (N-6):** סמן בכתב עילי — בסיס המילה מוגבה מעל בסיס השורה (שני המקרנים
  // קוראים baselineY של המילה). הדגל הזמני נמחק — אינו חלק מהמודל.
  const supRisePx = fnMarkerRisePx(settings);
  for (const ln of (out.lines || [])) {
    if (!ln.words) continue;
    for (const w of ln.words) {
      if (w.__window && ln.baselineY != null) {
        w.baselineY = settings['first-word-align-cap-top'] === false
          ? Math.round((ln.baselineY - Math.max(2, ((w.sizePt || ln.sizePt) - ln.sizePt) * 0.35)) * 1000) / 1000
          : ln.baselineY + 2;
      }
      if (w.__sup) { if (ln.baselineY != null && supRisePx > 0) w.baselineY = Math.round((ln.baselineY - supRisePx) * 1000) / 1000; delete w.__sup; }
    }
  }

  return out;
}

function colLeftOf(tpl) { return Math.min(...tpl.columns.map(c => c.x)); }
function colWidthOf(tpl) {
  const left = Math.min(...tpl.columns.map(c => c.x));
  const right = Math.max(...tpl.columns.map(c => c.x + c.w));
  return right - left;
}

// ============ S5.4 (P-5) — הקרנת הערות-שוליים / עמודי-הערות / הערות-צד / מפרידים ============
// **שלב 6 פרוסה 2 (§9):** המקרינים צורכים את חותמת המדידה בלבד — שורות,
// רוחבי מילים, סמן/המשך/מונה, רווח ופיץ' — הכול מה-notes-model. אין מדידת
// מילים, אין שבירה עצמאית ואין נוסחת גובה נפרדת: תקציב = הצבה = הקרנה.
// חותמת חסרה/פגומה ⇒ diagnostic מפורש (out.diagnostics) — לא מדידה חלופית שקטה.

/** גודל גוף הערה — 0.8× הגוף (כמו .footnotes{font-size:.8em} ו-noteHeight בתקציב). */
function fnNoteSizePt(settings) {
  // **Iteration-003 (legacy parity):** בפרופיל IMUD גודל גוף ההערה מהמקור
  // (s-note-body=9 — SZ.fnBody של המורשת); מחוץ ל-IMUD — 0.8× הגוף כמקודם.
  if (isImudProfile(settings)) {
    // **C-09 / D-131:** מהרישום (footnote-body-size-pt = 9, מיובא מ-s-note-body) — לא מ-_imudRaw
    const fnSize = Number(settings['footnote-body-size-pt']);
    if (Number.isFinite(fnSize) && fnSize > 0) return fnSize;
  }
  return settings['body-font-size-pt'] * 0.8;
}

/** רישום diagnostic של חותמת חסרה/פגומה (§9.8) — מקור וסיבתיות, לא החלפה שקטה. */
function pushStampDiagnostic(out, area, page, n) {
  if (!out.diagnostics) out.diagnostics = [];
  out.diagnostics.push({
    kind: 'note-stamp-missing', area,
    page: page && page.index != null ? page.index : null,
    note: (n && (n.noteId || n.tokenId)) || null,
    marker: n && n.marker != null ? String(n.marker) : null
  });
}

/** הקרנת שורות ההערה **מהחותמת** — אותו חוזה מיקום שהיה ב-wrapNoteTokens
 * (סמן/(המשך)/מונה בפינה הימנית של השורה הראשונה, יישור מלא לשורות שאינן
 * אחרונות, בסיס פר-שורה לפי מודל תיבת השורה) — אך הרוחבים מהחותמת שנמדדה
 * פעם אחת, ולא מדידה חוזרת של המקרין.
 * **D-12ג / D-156(4):** opts.rowsOverride — שורות מאריסת ה-run-on
 * (repackNoteLane): כל שורה נושאת dy (יחסי לראש ההערה) ושורה 0 עשויה
 * offsetPx (היסק מימין — ההערה נפתחת בשורה שבה הסתיימה קודמתה). היישור
 * ועוגן הפתיחה מחושבים ברוחב האפקטיבי (רוחב הנתיב פחות ההיסק).
 * @param {object} n — הערה עם חותמת (noteRows/noteWords/markerW/contMarkW/
 *   counterMarkW/spaceW/lineH מ-notes-model.stampNote)
 * @param {object} opts — { sizePt, fontKey, color, measure, counterMark?, padPx?, rowsOverride? }
 * @returns {{lines:Array, words:Array, lineCount:number, firstTop:number, firstBaseline:number, h:number}|null}
 */
/** מה שמצויר לפני המילה הראשונה של הערה: סימון המשך, הסמן והמונה. */
function notePrefixOf(n) {
  const glyph = (v) => Math.max(0, (Number(v) || 0) - (Number(n.spaceW) || 0)); // חותמת נושאת גליף+רווח
  const isCont = n.isContinuation === true || n.mode === 'split-rest';
  const prefix = [];
  if (isCont && Number(n.contMarkW) > 0) prefix.push({ text: NM.CONTINUATION_MARK, w: glyph(n.contMarkW) });
  const mkTxt = noteMarkerOf(n, { 'footnote-marker-style': null });
  if (mkTxt && Number(n.markerW) > 0) prefix.push({ text: scrubPUAText(mkTxt), w: glyph(n.markerW), mk: true, ...(Number(n.markerSizePt) > 0 ? { sizePt: Number(n.markerSizePt) } : {}) });
  if (!isCont && n.counterMark != null && String(n.counterMark) !== '' && Number(n.counterMarkW) > 0) {
    prefix.push({ text: scrubPUAText(String(n.counterMark)), w: glyph(n.counterMarkW) });
  }
  return prefix;
}

/** נתיב של הערות רציפות, מוכן לציור: השורות המשותפות מיושרות כשורה אחת והאחרונה מתמלאת. */
function runOnLane(notes, laneW, settings) {
  const rep = NM.repackNoteLane(notes, laneW, { gapSpaces: 2 });
  const { lastLineFillOf } = require('../typography/last-line-fill');
  const mode = settings['footnote-last-line'];
  if (mode === 'right') return { items: rep.items, savedPx: 0 };
  const bounds = lastLineFillOf({ ...settings, 'body-last-line-align': 'fill' });
  const isLive = (t) => Boolean(scrubPUAText(String(t)).trim());
  return require('../layout/note-lane-fill').fillNoteLane(rep, laneW, { ...bounds, fillLast: true, gapSpaces: 2 }, (n) => notePrefixOf(n).filter((p) => isLive(p.text)).map((p) => p.w), isLive);
}

function projectStampedRows(n, x, w, yTop, opts) {
  if (!NM.stampIsValid(n)) return null; // חותמה חסרה/פגומה — הקריאה מדווחת, לא מודדת
  // **D-12ג:** שורות האריסה (עם dy/offsetPx) גוברות על שורות החותמת; בלי אריסה —
  // שורות החותמת כמו שהן (התנהגות היסטורית מילולית).
  const override = opts && Array.isArray(opts.rowsOverride) && opts.rowsOverride.length ? opts.rowsOverride : null;
  const rows = override || n.noteRows;
  const words = n.noteWords;
  const lineH = n.lineH;
  const spaceW = Number(n.spaceW) || 0;
  const sizePt = opts.sizePt;
  const pad = opts.padPx || 0;
  const gx = x + pad, gw = Math.max(4, w - 2 * pad); // תיבת מידע: הטקסט בתוך הריפוד
  // **D-163 (בקשת משתמש 01.12):** חלק ראשון של הערה שממשיכה לעמוד הבא
  // (split-first) — השורה האחרונה שלו בעמוד היא שורה חתוכה, ולכן היא מיושרת
  // לשני הצדדים, אותו חוק כמו בגוף הטקסט. השורה האחרונה האמיתית של הערה
  // (וכן של חלק ההמשך) נשארת מיושרת לימין כמו היום.
  const continuesNext = n.mode === 'split-first';
  const prefix = notePrefixOf(n);
  const ascent = opts.measure.ascentEm(), descent = opts.measure.descentEm();
  const sizePx = sizePt * (96 / 72);
  const half = Math.max(0, (lineH - (ascent + descent) * sizePx) / 2);
  const flat = [];
  // **P1 (D-107ג — תמונות בהערות):** גובה פר-שורה — שורת-תמונה בגובהה (התמונה
  // ממורכזת ברוחב התיבה; ה-marker אינו מצויר — נספר בטקסט לחשבונאות בלבד);
  // שורת טקסט בפיץ' — מיקום השורות שאחרי התמונה מוסט בהתאם. עד לשורת-התמונה
  // הראשונה (ובכל הערה ללא תמונות) — הנוסחה ההיסטורית מילולית (li×lineH).
  const rowHOf = (row) => (row.h != null ? row.h : lineH);
  const rimg = (v) => Math.round(v * 1000) / 1000;
  const images = [];
  const rowYs = [];
  if (override) {
    // **D-12ג:** מיקומי השורות מהאריסה — dy יחסי לראש ההערה (שורה 0 עשויה לשבת
    // בשורה מחוברת של הקודמת); הגובה = תחתית השורה האחרונה — כמו בתקציב.
    for (let li = 0; li < rows.length; li++) rowYs.push(yTop + pad + (Number(rows[li].dy) || 0));
  } else {
    let acc = 0;
    let seenImage = false;
    for (let li = 0; li < rows.length; li++) {
      if (!seenImage) {
        rowYs.push(yTop + pad + li * lineH);
      } else {
        acc += rowHOf(rows[li - 1]);
        rowYs.push(yTop + pad + acc);
      }
      if (rows[li].image) seenImage = true;
    }
  }
  const lastRowRef = rows.length ? rows[rows.length - 1] : null;
  const totalH = override
    ? (lastRowRef ? (Number(lastRowRef.dy) || 0) + rowHOf(lastRowRef) : 0)
    : (rows.some(r => r.image)
      ? rowYs.length ? (rowYs[rowYs.length - 1] - (yTop + pad) + rowHOf(lastRowRef)) : 0
      : rows.length * lineH);
  const lineRecs = rows.map((row, li) => {
    const rowH = rowHOf(row);
    const y = rowYs[li];
    if (row.image) {
      const im = row.image;
      const iw = Math.min(im.w, gw);
      const ih = im.h * (iw / (im.w || 1));
      const ix = gx + (gw - iw) / 2;
      images.push({
        resourcePath: im.resourcePath, assetId: im.assetId || null,
        x: rimg(ix), y: rimg(y + (rowH - ih) / 2), w: rimg(iw), h: rimg(ih),
        lineIndex: li
      });
      return { y, h: rowH, baselineY: y + rowH, words: [], image: im };
    }
    const isLast = li === rows.length - 1 && !continuesNext; // D-163: שורה חתוכה אינה «אחרונה»
    const toks = [];
    if (li === 0) for (const p of prefix) toks.push(p);
    for (let i = row.wFrom; i < row.wTo; i++) {
      toks.push({ text: scrubPUAText(String(words[i])), w: row.wordW[i - row.wFrom] });
    }
    const live = toks.filter(t => t.text && String(t.text).trim());
    const sumW = live.reduce((s, t) => s + t.w, 0);
    const gaps = Math.max(0, live.length - 1);
    // **G4/RC-4d (i004 — הערות-צד ממורכזות כמו המקור):** placeWords('center')
    // של המקרין המורשת ממרז את **כל** שורות הערת-הצד — כולל האחרונה (נמדד
    // בייחוס: מרכז קבוע, סטייה 0.00 על n=11,840 שורות). המרזב התחתון נשאר
    // ביישור-מלא + אחרונה-לימין (כמו .note-line של המקור) — מצב ברירת המחדל.
    // **תיקון P1 (29.11 — יישור לפי הטור):** align 'left' — עוגן בטור הימני,
    // הדיו נצמד לשפה השמאלית של התיבה (לכיוון הטור): שורות מלאות מתמלאות
    // כרגיל באותה מתמטיקת יישור-מלא; השורה האחרונה בשפה השמאלית.
    const centerAlign = opts.align === 'center';
    const leftAlign = opts.align === 'left';
    // **D-12ג:** היסק run-on — עוגן הפתיחה ותקציב היישור זזים שמאלה ב-offsetPx
    // (ההערה נפתחת אחרי סוף הטבעי של קודמתה + רווח כפול). רק בנתיב המרזב ('right').
    const offPx = row.offsetPx != null ? Math.max(0, Number(row.offsetPx) || 0) : 0;
    const effW = gw - offPx;
    let gapW = spaceW;
    if (!centerAlign && !isLast && gaps > 0 && sumW + gaps * spaceW < effW) gapW = (effW - sumW) / gaps;
    if (row.gapPx != null) gapW = row.gapPx; // שורה של הערות רציפות: הרווח נקבע לכל השורה יחד
    const baselineY = y + half + ascent * sizePx;
    const wds = [];
    // RTL — מימין לשמאל; מרוכז: רוחבי החותמת כוללים רווח עוקב לכל מילה — הרווח
    // שאחרי המילה השמאלית ביותר מנפח את התיבה משמאל; האמת ממורכזת על הדיו:
    // עוגן ההתחלה מוסט שמאלה בחצי אותו רווח (נמדד: מרכז הדיו יורד מ-712.9 ל-711.6px
    // — מרכז עמודת-השוליים בייחוס, סטייה 0.00).
    let cursor;
    if (centerAlign) cursor = gx + (gw + sumW + gaps * gapW) / 2 - gapW / 2;
    else if (leftAlign) cursor = isLast ? gx + sumW + gaps * gapW : gx + gw; // אחרונה: שפה שמאלית; מלאה: דיו על כל הרוחב
    else cursor = gx + gw - offPx; // 'right' — היסטורי (מרזב תחתון); D-12ג: פחות היסק החיבור
    for (const t of live) {
      cursor -= t.w;
      const wd = { text: t.text, x: cursor, w: t.w, sizePt: t.sizePt || sizePt, baselineY, fontKey: opts.fontKey,
        ...(t.mk ? { mk: true } : {}), ...(opts.color ? { color: opts.color } : {}) };
      wds.push(wd);
      flat.push(wd);
      cursor -= gapW;
    }
    return { y, h: rowH, baselineY, words: wds };
  });
  return {
    lines: lineRecs, words: flat, lineCount: rows.length, firstTop: yTop,
    firstBaseline: lineRecs.length ? lineRecs[0].baselineY : yTop,
    // בלי תמונות — הנוסחה ההיסטורית מילולית (rows.length×lineH; A/B זהה-ביטים)
    h: totalH,
    ...(images.length ? { images } : {})
  };
}

/** סמן הערה — מקור אחיד: הסמן שהוקצה, או markerFor לפי המספר (כמו renderFootnoteArea). */
function noteMarkerOf(n, settings) {
  if (n.marker != null && String(n.marker) !== '') return String(n.marker);
  if (Number.isInteger(n.docIndex) || Number.isInteger(n.markerNum)) {
    return markerForSettings(Number.isInteger(n.docIndex) ? n.docIndex : (n.markerNum || 1), settings);
  }
  return '';
}

/**
 * **S5.4 (P-5 — הערות מרוסקות) + שלב 6 פרוסה 2 (§9 — מהחותמת):** הקרנת מרזב
 * הערות-השוליים של עמוד DP — נתיב אחד או שניים (footnote-columns), חלוקת
 * הערות זהה לתקציב (LPT דטרמיניסטית — גובה המרזב לעולם אינו חורג מהשמור),
 * וחוט מפריד (fn-rule) מעל המרזב כמו ב-DOM. השורות, רוחבי המילים והפיץ'
 * **מהחותמת** (מדידה אחת ב-CP2/בפיצול) — המקרין אינו מודד ואינו שובר שוב.
 */
function projectFootnoteGutter(page, settings, measure, out, production) {
  const tpl = page.template;
  const fnSize = fnNoteSizePt(settings);
  const fullX = colLeftOf(tpl), fullW = colWidthOf(tpl);
  let laneW = settings._fnColWidthPx || Math.round(fullW);
  if (!(laneW > 0) || laneW > fullW) laneW = Math.round(fullW);
  // **S6.0 (R4-M6):** התנא מיושר לשער ה-DOM — שני נתיבים רק בתבנית
  // רב-טורית (בעבר ה-PDF שרטט שני נתיבים גם בתבנית חד-טורית מול נתיב
  // אחד ב-DOM — תצוגה≠ייצוא).
  const twoLanes = settings['footnote-columns'] === 2
    && Array.isArray(tpl.columns) && tpl.columns.length >= 2
    && laneW * 2 + (tpl.gutter || 0) <= fullW + 0.75;
  const notes = page.footnotes;
  const lanes = [[], []];
  if (!twoLanes) {
    lanes[0] = notes.slice();
  } else if (page.footnoteLanes && page.footnoteLanes.lanes) {
    // **שלב 8 (§4.1):** חלוקת הנתיבים מהחותמת שהוטבעה בזמן התכנון — אותה
    // חלוקה שהתקציב קבע (footnote-lanes, מקור-אמת יחיד), מוטבעת פעם אחת;
    // ההקרנה צורכת ואינה מחלקת שוב.
    for (const li of [0, 1]) lanes[li] = page.footnoteLanes.lanes[li].map(i => notes[i]).filter(Boolean);
  } else {
    materializeFallbacks.push({ kind: 'materialize-fallback-fn-lanes', page: page.index });
    if (production) {
      // **§3.1:** בייצור — חותמה חסרה ⇒ נתיב אחד בלבד (מדווח); אין חלוקה מחדש במקרין.
      lanes[0] = notes.slice();
    } else {
      const { lanes: idxLanes } = assignFootnoteLanes(notes);
      for (const li of [0, 1]) lanes[li] = idxLanes[li].map(i => notes[i]);
    }
  }
  // **D-12ג / D-156(4):** run-on — אריסת הנתיב מ-repackNoteLane (אותה פונקציה
  // שקבעה את התקציב): ההערה הבאה נפתחת בשורה שבה הסתיימה קודמתה, בהיסק
  // מרוחב שורתה האחרונה הטבעי + רווח כפול. גובה = דיו — שני הצרכנים מאותה אריסה.
  const reserved = page.fnReservedHeightPx > 0
    ? page.fnReservedHeightPx
    : (runsOn(notes[0], settings)
      ? NM.repackNoteLane(notes, laneW, { gapSpaces: 2 }).totalHeightPx
      : notes.reduce((s, n) => s + (n.heightPx || 0), 0));
  const laneX = twoLanes ? [fullX + laneW + (tpl.gutter || 0), fullX] : [fullX, fullX]; // RTL: הנתיב הראשון מימין
  // שתי מערכות הערות ⇒ שני מרזבים זה מעל זה, באותה חלוקה שהתקציב והחותמת קבעו
  const stamp = page.footnoteLanes;
  const groups = stamp && stamp.groups
    ? stamp.groups.map((g) => {
      const own = g.map((lane) => lane.map((i) => notes[i]).filter(Boolean));
      return twoLanes ? own : [g[0].concat(g[1]).sort((a, b) => a - b).map((i) => notes[i]).filter(Boolean), []];
    })
    : [lanes];
  const laneHeight = (list) => (runsOn(list[0], settings) ? NM.repackNoteLane(list, laneW, { gapSpaces: 2 }).totalHeightPx : list.reduce((h, n) => h + (n.heightPx || 0), 0));
  let gutterTop = tpl.contentBox.bottom - reserved + (page.fnReservedHeightPx > 0 ? page.fnRuleGapPx || 0 : 0);
  groups.forEach((own, gi) => {
    if (gi) gutterTop += Math.max(...groups[gi - 1].map(laneHeight)) + seriesGapPx(noteMetrics(settings).lineHeightPx);
    projectGroup(own, gutterTop, gi ? seriesGapPx(noteMetrics(settings).lineHeightPx) * 0.4 : (page.fnRuleGapPx || 0) * 0.75);
  });

  function projectGroup(lanes, gutterTop, ruleLift) {
  const second = lanes.some((l) => l.some((n) => n && n.series === SECOND)) && !lanes.some((l) => l.some((n) => n && n.series !== SECOND));
  const fontKey = (second && literalFamilyKeyOf(settings['fn2-font'])) || 'fnbody';
  const runOn = runsOn(lanes[0][0] || lanes[1][0], settings);
  let inkTop = Infinity;
  const packed = runOn ? lanes.map((l) => runOnLane(l, laneW, settings)) : null;
  // שורה שנחסכה משאירה את ההערות צמודות לתחתית העמוד
  if (packed) gutterTop += Math.min(...packed.filter((p) => p.items.length).map((p) => p.savedPx));
  lanes.forEach((laneNotes, li) => {
    if (runOn) {
      for (const it of packed[li].items) {
        const n = it.note;
        const y = gutterTop + it.yTop;
        if (!it.rows) {
          // §9.8 — חותמה חסרה/פגומה: diagnostic מפורש; ההתקדמות לפי התקציב שמור
          pushStampDiagnostic(out, 'footnote-gutter', page, n);
          out.footnotes.push({
            y, x: laneX[li], w: laneW,
            marker: scrubPUAText(String((n && n.marker) || '')),
            text: scrubPUAText(String((n && n.text) || '').replace(/\uE000/g, ' ')),
            words: [], baselineY: y, h: (n && n.heightPx) || 0, stampMissing: true, ...(n && n.series ? { series: n.series } : {})
          });
          continue;
        }
        const rec = projectStampedRows(n, laneX[li], laneW, y, {
          sizePt: fnSize, fontKey,
          color: colorOfSetting(settings['f-note-body-color']), measure,
          rowsOverride: it.rows
        });
        if (!rec) {
          pushStampDiagnostic(out, 'footnote-gutter', page, n);
          out.footnotes.push({
            y, x: laneX[li], w: laneW,
            marker: scrubPUAText(String(n.marker || '')),
            text: scrubPUAText(String(n.text || '').replace(/\uE000/g, ' ')),
            words: [], baselineY: y, h: n.heightPx || 0, stampMissing: true, ...(n && n.series ? { series: n.series } : {})
          });
          continue;
        }
        out.footnotes.push({
          y: rec.firstTop, x: laneX[li], w: laneW,
          marker: scrubPUAText(String(n.marker || '')),
          text: scrubPUAText(String(n.text || '').replace(/\uE000/g, ' ')),
          words: rec.words, baselineY: rec.firstBaseline, h: rec.h, ...(n.series ? { series: n.series } : {}),
          runOnJoined: it.joined === true,
          ...(rec.images && rec.images.length ? { images: rec.images } : {})
        });
        inkTop = Math.min(inkTop, rec.firstTop);
      }
      return;
    }
    let y = gutterTop;
    for (const n of laneNotes) {
      const pitch = n.lineH || Math.round(fnSize * (96 / 72) * 1.25);
      const marker = noteMarkerOf(n, settings);
      const rec = projectStampedRows(n, laneX[li], laneW, y, {
        sizePt: fnSize, fontKey,
        color: colorOfSetting(settings['f-note-body-color']), measure
      });
      if (!rec) {
        // **§9.8:** חותמה חסרה/פגומה — diagnostic מפורש; הטקסט נשמר ברשומת
        // ההערה (מלאי/חשבונאות) אך אין מדידה חלופית שקטה של מילים.
        pushStampDiagnostic(out, 'footnote-gutter', page, n);
        out.footnotes.push({
          y, x: laneX[li], w: laneW,
          marker: scrubPUAText(String(n.marker || '')),
          text: scrubPUAText(String(n.text || '').replace(/\uE000/g, ' ')),
          words: [], baselineY: y, h: n.heightPx || 0, stampMissing: true, ...(n && n.series ? { series: n.series } : {})
        });
      } else {
        out.footnotes.push({
          y: rec.firstTop, x: laneX[li], w: laneW,
          marker: scrubPUAText(String(n.marker || '')),
          text: scrubPUAText(String(n.text || '').replace(/\uE000/g, ' ')),
          words: rec.words, baselineY: rec.firstBaseline, h: Math.max(n.heightPx || 0, rec.h), ...(n.series ? { series: n.series } : {}),
          // **P1 (D-107ג):** תמונות ההערה בגיאומטריה סופית — עולות למודל העמוד
          // ומוקרנות בשלושת הנתיבים מאותה גיאומטריה (כמו תמונות הגוף).
          ...(rec.images && rec.images.length ? { images: rec.images } : {})
        });
        inkTop = Math.min(inkTop, rec.firstTop);
      }
      y += (n.heightPx != null ? n.heightPx : pitch); // התקדמות לפי התקציב — פריסת העמוד לעולם אינה נפרצת
    }
  });
  // חוט המפריד מעל המרזב — כמו .fn-rule ב-renderFootnoteArea (לא במצב 'none')
  const ruleStyle = settings[second ? 'fn2-separator-rule' : 'footnote-separator-rule'];
  if (ruleStyle && ruleStyle !== 'none' && Number.isFinite(inkTop)) {
    pushRuleDecoration(out, tpl, { kind: 'fn-rule', style: String(ruleStyle), x: fullX, w: fullW, y: inkTop - ruleLift });
  }
  }
}

/**
 * **S5.4 (P-5 — עמודי endnotes ריקים) + שלב 6 פרוסה 2 (§9):** הקרנת עמוד
 * הערות-הסיום — כותרת (h2, 1.2× הגוף) ואז ההערות בטורי המודל (colIdx/heightPx
 * מ-buildEndnotePages). השורות, רוחבי המילים, הסמן והפיץ' **מהחותמת** שנקבעה
 * בבונה עצמו (המדידה היחידה של ההערה בהקשר עמודי-ההערות) — המקרין אינו
 * מודד ואינו שובר שוב. חותמה חסרה ⇒ diagnostic מפורש (§9.8).
 * השורות נכנסות ל-out.lines ⇒ מצוירות ב-PDF, נכנסות למלאי הגליפים ולתיבת הדיו.
 */
function projectEndnotePage(page, settings, measure, out, production) {
  const tpl = page.template;
  const bodyPt = settings['body-font-size-pt'];
  const notePt = bodyPt * 0.8;
  if (page.heading) {
    // **שלב 8 ביקורת §3.2:** כותרת עמוד ההערות — מהחותמת שהוטבעה בתכנון
    // (stampEndnoteHeading: מדידה אחת). חותמה חסרה ⇒ diagnostic (בייצור) או
    // fakeLine (compat בלבד) — לא מדידה שקטה במסלול הייצור.
    if (page.endnoteTitleGeo && page.endnoteTitleGeo.words) {
      const g = page.endnoteTitleGeo;
      out.lines.push(stampedRowLine({ x: g.x, y: g.y, w: g.w, h: g.h, words: g.words, spaceW: g.spaceW }, g.sizePt, 'endnote-title', g.fontKey || 'heading'));
    } else {
      materializeFallbacks.push({ kind: 'materialize-fallback-endnote-title', page: page.index });
      if (!production) {
        const sizePt = bodyPt * 1.2;
        const bandH = (page.titleBandPx && page.titleBandPx > 16) ? page.titleBandPx - 16 : (measure.lineHeightPx ? measure.lineHeightPx(sizePt) : Math.round(sizePt * (96 / 72) * 1.34));
        out.lines.push(fakeLine(scrubPUAText(String(page.heading)), colLeftOf(tpl), tpl.contentBox.top + 8, colWidthOf(tpl), bandH, settings, measure, sizePt, 'heading', 'endnote-title'));
      }
    }
  }
  const top = tpl.contentBox.top + (page.titleBandPx || 0);
  const cols = Math.max(1, (page.columns || []).length);
  // טור-אחד (endnote-columns=1): רשימה ברוחב תיבת התוכן המלא (כמו המנוע
  // שמדד את ההערה ברוחב המלא) — התבנית עצמה דו-טורית תמיד.
  const singleColMode = (page.columns || []).length === 1;
  for (let ci = 0; ci < cols; ci++) {
    const colNotes = page.columns[ci] || [];
    if (!colNotes.length) continue;
    const col = singleColMode
      ? { x: colLeftOf(tpl), w: colWidthOf(tpl) }
      : (tpl.columns[ci] || { x: colLeftOf(tpl), w: colWidthOf(tpl) / cols });
    let y = top;
    for (const n of colNotes) {
      const pitch = n.lineH || (measure.lineHeightPx ? measure.lineHeightPx(notePt) : Math.round(notePt * (96 / 72) * 1.34));
      const rec = projectStampedRows(n, col.x, col.w, y, {
        sizePt: notePt, fontKey: 'fnbody',
        color: colorOfSetting(settings['f-note-body-color']), measure
      });
      if (!rec) {
        pushStampDiagnostic(out, 'endnote-page', page, n); // §9.8 — לא מדידה חלופית שקטה
      } else {
        rec.lines.forEach((line) => {
          out.lines.push({
            x: col.x, y: line.y, w: col.w, h: pitch,
            words: line.words.map(wd => ({ text: wd.text, x: wd.x, w: wd.w, sizePt: wd.sizePt, fontKey: wd.fontKey })),
            align: 'right', kind: 'endnote-note', level: null, isLast: true, sizePt: notePt,
            baselineY: null, tokenId: n.tokenId != null ? n.tokenId : null
          });
        });
      }
      y += (n.heightPx || pitch); // לפי גובה ההערה במודל — כמו הקיבולת שנקבעה
    }
  }
}

/**
 * **S5.4 (P-5 — הערות-צד חסרות) + שלב 6 פרוסה 2 (§§9-10):** הקרנת הערות-הצד
 * לפי ה-placement — אותו מיקום מוחלט כמו ה-aside ב-DOM (x/yTop/colWidth),
 * והשורות/רוחבי המילים/הפיץ' **מהחותמת** (מדידה אחת ביצירת הפריט ב-DP) —
 * המקרין אינו מודד ואינו שובר שוב. תיבת מידע: רקע/מסגרת מהחוזה (styleSpec +
 * boxChrome) והטקסט בתוך הריפוד — אותה גיאומטריה שהוקצתה (§11).
 */
function projectSideNotes(page, settings, measure, out) {
  // **תיקון P1 (29.11 — יישור כותרות-צד לפי הטור; פריסת-על §7.2):** ברירת
  // המחדל נשארת **ממורכזת** (G4/RC-4d — זהה-ביטים למצב שקדם להגדרה). מצב
  // 'column' — היישור עוקב אחרי הטור המארח: הערה בשוליים הימניים (עוגן בטור
  // הימני) תיושר שמאלה — לכיוון הטור; הערה בשוליים השמאליים — ימינה. הכרעת
  // ה-x/המדיניות נקבעת **כאן במנוע** (מיקומי המילים אבסולוטיים מהמודל) —
  // המקרינים רק מציירים; אין CSS-only ואין חישוב חדש בהקרנה.
  const colAlignMode = settings['side-note-align'] === 'column';
  const pageW = Number(out.width) > 0 ? Number(out.width) : (page.template && page.template.contentBox && page.template.contentBox.right) || 0;
  for (const sn of page.sideNotes) {
    if (sn.yTop == null) continue; // רק המוקמות בפועל (placeSideNotes)
    // גודל הגוף מהחותמת (פריט עוגן מורחב יכול להצהיר גודל משלו — §11)
    const sizePt = (sn.stampCtx && Number(sn.stampCtx.sizePt) > 0) ? sn.stampCtx.sizePt : settings['body-font-size-pt'] * 0.75;
    const isBox = sn.itemKind === 'info-box';
    const chrome = sn.boxChrome || { pad: 0, border: 0 };
    const boxW = (sn.boxSpec && Number(sn.boxSpec.widthPx) > 0) ? sn.boxSpec.widthPx : sn.colWidth;
    const boxOnRight = pageW > 0 && (Number(sn.x) + boxW / 2) > pageW / 2;
    const alignPolicy = colAlignMode ? (boxOnRight ? 'left' : 'right') : 'center';
    if (isBox) {
      // רקע ומסגרת התיבה — מהחוזה בלבד, מתחת לטקסט
      const d = boxInk({ x: sn.x, y: sn.yTop, w: boxW, h: sn.heightPx }, sn.styleSpec, out.height, 'info-box');
      if (d) (out.decorations = out.decorations || []).push(d);
    }
    const effSideFam = (sn.stampCtx && sn.stampCtx.fontName && sn.stampCtx.fontName !== 'Hadassah Friedlaender')
      ? sn.stampCtx.fontName : null;
    const sideFontKey = effSideFam ? (familyFontKeyOf(effSideFam) || effSideFam) : 'margin';
    const isNonBlackHex = (hex) => { const s = String(hex || '').trim().toLowerCase(); return Boolean(s && s !== '#000000' && s !== '#000'); };
    const sideColorHex = isNonBlackHex(settings['heading-7-color'])
      ? settings['heading-7-color']
      : (isNonBlackHex(settings['s-note-body-color']) ? settings['s-note-body-color'] : null);
    const ownHex = sn.styleSpec && sn.styleSpec.color;
    const sideColor = ownHex || sideColorHex ? colorOfSetting(ownHex || sideColorHex) : null;
    const rec = projectStampedRows(sn, sn.x, boxW, sn.yTop, {
      sizePt, fontKey: sideFontKey,
      color: sideColor, measure,
      padPx: isBox ? chrome.pad + chrome.border : 0,
      align: alignPolicy // **G4/RC-4d:** ממורכז כברירת מחדל; 'column' ⇒ לפי הטור (P1 29.11)
    });
    if (!rec) { pushStampDiagnostic(out, 'side-note', page, sn); continue; } // §9.8
    rec.lines.forEach((line) => {
      out.lines.push({
        x: sn.x, y: line.y, w: boxW, h: sn.lineH,
        words: line.words.map(wd => ({
          text: wd.text, x: wd.x, w: wd.w, sizePt: wd.sizePt, fontKey: wd.fontKey,
          ...(wd.color ? { color: wd.color } : {})
        })),
        align: alignPolicy, kind: isBox ? 'info-box' : 'side-note', level: sn.level != null ? sn.level : null,
        isLast: true, sizePt, baselineY: null,
        tokenId: sn.anchorToken != null ? sn.anchorToken : (sn.ownToken != null ? sn.ownToken : null)
      });
    });
  }
}

/**
 * **S5.4 (P-5 — מפריד חסר):** חוט מפריד בין הטורים — קו אנכי במרכז המרזב. מוקרן
 * כעיטור rule: מצויר ב-PDF (pdfOps) ונצבר בתיבת הדיו (parity) באותו ערוץ.
 */
function projectColumnDivider(page, settings, measure, out) {
  const style = settings['column-divider-style'];
  if (!style || style === 'none' || !page.template || (page.columns || []).length < 2) return;
  const tpl = page.template;
  const c1 = tpl.columns[1];
  if (!c1) return;
  const x = c1.x + c1.w + (tpl.gutter || 0) / 2;
  for (const span of require('../layout/side-notes').columnDividerSpans(page, settings, measure)) {
    pushRuleDecoration(out, tpl, { kind: 'col-divider', style: String(style), x, y: span.y, h: span.h, vertical: true });
  }
}

/** הגדרות קו לפי ה-CSS: עובי (pt), צבע RGB 0..1, מקף (px), כפול (px), צמצום רוחב. */
const RULE_STYLES = {
  'toc-rule': { leader: { w: 0.8, color: [0.25, 0.25, 0.25], dash: [0.8, 1.9] }, line: { w: 0.5, color: [0.45, 0.45, 0.45] } },
  'fn-rule': {
    regular: { w: 0.75, color: [0, 0, 0] },
    circles: { w: 1.1, color: [0, 0, 0], dash: [0.75, 1.7] },
    sparkle: { w: 1.1, color: [0.42, 0.42, 0.42], dash: [2.25, 2.25] },
    star: { w: 0.75, color: [0.29, 0.29, 0.29], double: 1.5 },
    diamond: { w: 1.1, color: [0, 0, 0], scaleX: 0.6 },
    // **D-12 (N-3):** מפרידי סמלים — שלושה סמלים וקטוריים ממורכזים (◦◦◦ / ❖❖❖)
    'symbols-circles': { w: 0.75, color: [0, 0, 0], symbol: 'circle' },
    'symbols-diamonds': { w: 0.75, color: [0, 0, 0], symbol: 'diamond' }
  },
  'shaar-divider': {
    thin: { w: 0.75, color: [0, 0, 0] },
    dashed: { w: 0.75, color: [0, 0, 0], dash: [2.25, 2.25] },
    double: { w: 0.75, color: [0, 0, 0], double: 3 }
  },
  'col-divider': {
    thin: { w: 0.75, color: [0.6, 0.6, 0.6] },
    dashed: { w: 0.75, color: [0.6, 0.6, 0.6], dash: [2.25, 2.25] },
    double: { w: 0.75, color: [0.6, 0.6, 0.6], double: 1.5 }
  }
};

/**
 * הוספת קו (אופקי/אנכי) כעיטור rule — מצויר ב-PDF דרך pdfOps ונצבר בתיבת הדיו
 * במלואו (אותו ערוץ כמו עיטורי המנוע). מרכז הדיו על הקו עצמו.
 */
function pushRuleDecoration(out, tpl, spec) {
  const table = RULE_STYLES[spec.kind] || {};
  const st = table[spec.style] || { w: 0.75, color: [0, 0, 0] };
  const PX_TO_PT = 72 / 96;
  const hPt = tpl.height * PX_TO_PT;
  const r2 = (v) => Math.round(v * 100) / 100;
  const col = st.color;
  const ops = [];
  const vectorLines = []; // **D-12:** אותם פרימיטיבים לתצוגה (DOM) — תצוגה = PDF
  const emit = (x1, y1, x2, y2) => {
    ops.push(`${r2(col[0])} ${r2(col[1])} ${r2(col[2])} RG`);
    if (st.dash) ops.push(`[${st.dash.map(r2).join(' ')}] 0 d`);
    ops.push(`${r2(st.w)} w`);
    ops.push(`${r2(x1 * PX_TO_PT)} ${r2(hPt - y1 * PX_TO_PT)} m ${r2(x2 * PX_TO_PT)} ${r2(hPt - y2 * PX_TO_PT)} l S`);
    if (st.dash) ops.push('[] 0 d');
    vectorLines.push({ t: 'line', x1: r2(x1), y1: r2(y1), x2: r2(x2), y2: r2(y2), w: st.w, color: col, ...(st.dash ? { dash: st.dash } : {}) });
  };
  let inkX = spec.x, inkY = spec.y, inkW = spec.w || 0, inkH = spec.h != null ? spec.h : 1;
  // **D-12 (N-3):** מפריד סמלים — שלושה סמלים ממורכזים על קו המפריד (◦ עיגול חלול /
  // ❖ מעוין מלא), וקטוריים: אותם פרימיטיבים לציור ה-PDF ולציור התצוגה (vector).
  const vector = [];
  if (st.symbol && !spec.vertical) {
    const R = 2.6, GAP = 9; // px — רדיוס סמל ומרווח בין מרכזים
    const cx0 = spec.x + (spec.w || 0) / 2;
    const cy = spec.y;
    for (const k of [-1, 0, 1]) {
      const cx = cx0 + k * GAP;
      if (st.symbol === 'circle') {
        // עיגול חלול בארבע עקומות בזייה (קירוב 0.5523)
        const c = 0.5523 * R, P = (x, y) => `${r2(x * PX_TO_PT)} ${r2(hPt - y * PX_TO_PT)}`;
        ops.push(`${r2(col[0])} ${r2(col[1])} ${r2(col[2])} RG`, `${r2(st.w)} w`,
          `${P(cx + R, cy)} m ${P(cx + R, cy - c)} ${P(cx + c, cy - R)} ${P(cx, cy - R)} c ${P(cx - c, cy - R)} ${P(cx - R, cy - c)} ${P(cx - R, cy)} c ${P(cx - R, cy + c)} ${P(cx - c, cy + R)} ${P(cx, cy + R)} c ${P(cx + c, cy + R)} ${P(cx + R, cy + c)} ${P(cx + R, cy)} c S`);
        vector.push({ t: 'circle', cx, cy, r: R, w: st.w, color: col });
      } else {
        const P = (x, y) => `${r2(x * PX_TO_PT)} ${r2(hPt - y * PX_TO_PT)}`;
        ops.push(`${r2(col[0])} ${r2(col[1])} ${r2(col[2])} rg`,
          `${P(cx, cy - R)} m ${P(cx + R, cy)} l ${P(cx, cy + R)} l ${P(cx - R, cy)} l h f`);
        vector.push({ t: 'diamond', cx, cy, r: R, color: col });
      }
    }
    inkX = cx0 - GAP - R; inkW = 2 * (GAP + R); inkY = spec.y - R; inkH = 2 * R;
    if (!out.decorations) out.decorations = [];
    out.decorations.push({
      x: inkX, y: inkY, w: inkW, h: inkH,
      kind: spec.kind, slot: null, kindStyle: null,
      inkType: 'rule', inkUri: null, paint: null, pdfOps: ops, vector
    });
    return;
  }
  if (spec.vertical) {
    emit(spec.x, spec.y, spec.x, spec.y + spec.h);
    if (st.double) emit(spec.x + st.double, spec.y, spec.x + st.double, spec.y + spec.h);
    const strokePx = st.w * (96 / 72) + (st.double ? st.double : 0);
    inkX = spec.x - strokePx / 2;
    inkW = Math.max(0.75, strokePx);
  } else {
    let x1 = spec.x, x2 = spec.x + (spec.w || 0);
    if (st.scaleX) { const cx = (x1 + x2) / 2; x1 = cx - (spec.w * st.scaleX) / 2; x2 = cx + (spec.w * st.scaleX) / 2; }
    emit(x1, spec.y, x2, spec.y);
    if (st.double) emit(x1, spec.y + st.double, x2, spec.y + st.double);
    inkX = x1;
    inkW = x2 - x1;
    inkH = Math.max(0.75, st.w * (96 / 72) + (st.double ? st.double : 0));
  }
  if (!out.decorations) out.decorations = [];
  out.decorations.push({
    x: inkX, y: inkY, w: inkW, h: Math.max(0.75, inkH),
    kind: spec.kind, slot: null, kindStyle: null,
    inkType: 'rule', inkUri: null, paint: null, pdfOps: ops, vector: vectorLines
  });
}

/** יישור שורה בודדת — **מקור הסמכות היחיד להחלטת היישור** (U-15, ביקורת שלמות 20-21.11).
 * חוזה יישור הכותרות — כל שורות הכותרת ממורכזות, בכל מסלול (טור/פס חוצה־טורים),
 * בלי תלות ב-isLast. חמש רשויות מסכימות: המקרן הישן (dom-renderer renderLine —
 * text-align:center לכל kind='heading'), המקרן של המורשת (legacy-projector:407 —
 * `ln.kind === 'heading' ? 'center'`), הפסים במורשת (legacy-projector:238 — placeWords
 * 'center'; נמדד h0/h2/h3: Lgap=Rgap בדיוק), BASE_CSS (.line--heading מוחרג
 * מ-text-align-last:justify — "ממורכזות מטבען") ומפרט האודיט (סעיף 8 — "כותרת:
 * ממורכזת, לא מתוחה").
 * **הכשל שנסגר:** לפני U-15 הוחזר 'justify' לכל שורה שאינה-אחרונה גם לכותרות
 * ⇒ שורות המשך של כותרות מרובות-שורות נמתחו מקצה לקצה בגיאומטריית המילים
 * (gapW=(colW−sumW)/gaps ב-projectLine) — לא רק ב-CSS. נמדד ב-very_long:
 * ‏28 ממצאי HEAD_JUSTIFIED ב-Full Math (sign-open 22/preface 5/regular 1),
 * בכולן הדיו פרוש בדיוק על רוחב התיבה (inkL=x, inkR=x+w). בנוסף נמצא
 * הכפל שני באותו שורש: שורות הפס החוצה־טורים קיבלו 'right' קבוע (H2/H3 —
 * ‏340 שורות צמודות-ימין ב-very_long, אסימטריה 170–222px ממרכז הפס) בניגוד
 * למורשת שממרכזת אותן. שני המסלולים מנותבים כעת דרך פונקציה זו — החלטה אחת.
 * (מיזוג 21.11: תיקון העמית c45467a — כותרות ממורכזות בנתיב הטור, שינוי השם
 * ‏lastAlignOf→lineAlignOf — מאומץ כאן; ההשלמה: ניתוב הפס החוצה-טורים.) */
function lineAlignOf(ln, settings) {
  if (ln && ln.kind === 'heading') return 'center';
  if (!ln.isLast && !ln.openLast) return 'justify';
  const mode = settings['body-last-line-align'] || 'center';
  // fill: שורה שהמנוע מילא (typography/last-line-fill.js) מיושרת כמו כל שורה; שורה שלא היה אפשר
  // למלא בלי רווחים מוגזמים נשארת ממורכזת, או צמודה לימין אם כך נבחר.
  if (mode === 'fill') return ln.fillLast ? 'justify' : (settings['last-line-fill-fallback'] === 'right' ? 'right' : 'center');
  return mode === 'stretch' ? 'justify' : mode; // stretch בשורה האחרונה = יישור מלא כמו רגילה
}
/**
 * הקרנת שורה בודדת: מילים עם מיקומי x מפורשים (RTL — מימין לשמאל).
 * @param {string} align — 'justify' | 'right' | 'center'
 */
/** **S68 (R2-M6):** מפת גורמי גודל של סגנונות inline מותאמים — עם מטמון
 *  פר-settings (WeakMap) כדי שלא לפרסר את ה-JSON בכל שורה מוקרנת.
 *  אותו חישוב כמו בפענוח (pipeline→inlineSizeFactor) — מקור יחיד לגורם. */
const _csFactorCache = new WeakMap();
function customFactorMapOf(settings) {
  if (!settings || !settings._customStyles) return null;
  let m = _csFactorCache.get(settings);
  if (!m) {
    m = new Map();
    try {
      const { parseCustomStyles } = require('../extensions/style-schema');
      const { inlineSizeFactor } = require('../extensions/apply-styles');
      const res = parseCustomStyles(settings._customStyles);
      for (const st of (res.styles || [])) {
        const f = inlineSizeFactor(st.style, settings['body-font-size-pt']);
        if (Number.isFinite(f) && f > 0) m.set(st.id, f);
      }
    } catch (e) { /* סגנונות שבורים — גורם 1 במקום קריסה */ }
    _csFactorCache.set(settings, m);
  }
  return m;
}

/**
 * **שלב 8 (§4.1):** רוחבי מילות השורה מה-LineModel — מיפוי זהה ל-legacyViewOfLines
 * (הליכה על ה-flow; צבירת measuredAdvance של הפרגמנטים לפי יחידות מילה), בתוספת
 * רוחב הרווח מה-glue החיצוני הראשון (naturalPx — הרווח שנמדד בזמן השבירה).
 * מחזיר null כשאין LineModel/flow (שורה סינתטית) — הנפילה מדווחת ב-projectLine.
 */
function lineWidthsFromModel(ln) {
  const lm = ln && ln.lineModel;
  if (!lm) return null;
  // **פרוסה 2 (§4.2):** שורת תמונת בלוק/ממורכזת — אין לה flow; הרוחב הוא
  // measuredAdvance של הפרגמנט (רוחב התצוגה של התמונה) — נתון מודל, לא מדידה.
  if (!Array.isArray(lm.flow) && Array.isArray(lm.fragments) && lm.fragments.length) {
    const widths = lm.fragments.map(f => Number(f.measuredAdvance) || 0);
    return { widths, spaceW: 0 };
  }
  if (!Array.isArray(lm.flow) || !Array.isArray(lm.fragments)) return null;
  const fragById = new Map((lm.fragments || []).map(f => [f.itemId, f]));
  const widths = [];
  // **פרוסה 3 (סמן מודבק — פיצול בסמכות):** מלאי הפרגמנטים של כל מילה שטוחה
  // (סוג+רוחב) — לפיו מפצלת ההקרנה מילה מורכבת "מילה+סמן" לשני חלקים בגדלים
  // שנמדדו בפועל (הסמן נמדד בגודל הרישום). בלי זה הסמן מוצג בגודל השורה
  // וגולש מהטור (נמדד: +8px; ברינדור זרימה נבלע בשבירה שקטה).
  const wordFrags = [];
  let curFrags = null;
  let curW = null;
  let spaceW = null;
  const flushWord = () => {
    if (curW !== null) { widths.push(curW); wordFrags.push(curFrags || []); }
    curW = null; curFrags = null;
  };
  for (const step of lm.flow) {
    if (step.type === 'glue') {
      if (step.internal) continue; // יחידה צמודה — אין גבול מילה
      if (step.breakGlue) { flushWord(); continue; } // דבק נקודת-החיתוך — מחוץ לרוחב השורה, אבל המילה נגמרת בו (בשורה שמשני צדי תמונה הוא באמצע השורה)
      flushWord();
      continue;
    }
    const f = fragById.get(step.itemId);
    if (!f) continue;
    const adv = Number(f.measuredAdvance) || 0;
    if (curFrags === null) curFrags = [];
    // **TYP-SHAPING-01 שלב E:** זהות התיבה נישאת להקרנה — לקשירת רשומות
    // ה-glyph המעוצבות (ln.lineModel.shaped) למילות ה-PageModel.
    // **C-02 (INLINE-TABLE-01):** העברת חלקי גופן inline (כשהם קיימים) להקרנה בנתיבי table/font-metrics.
    const inlineParts = Array.isArray(f.inlineParts) && f.inlineParts.length
      ? f.inlineParts
      : (Array.isArray(f.fragments) && f.fragments.some((sf) => sf && sf.fontFamily)
          ? f.fragments.map((sf) => ({ text: sf.text, fontFamily: sf.fontFamily || null, w: sf.advancePx || 0 }))
          : null);
    curFrags.push({ kind: f.kind || 'text', advance: adv, itemId: f.itemId, ...(inlineParts ? { inlineParts } : {}) });
    curW = curW === null ? adv : curW + adv;
  }
  flushWord();
  // רוחב הרווח — מה-glue החיצוני הראשון של השורה (naturalPx: הרווח שנמדד
  // בזמן השבירה, לא כאן)
  if (Array.isArray(lm.glue) && lm.glue.length && lm.glue[0].naturalPx != null) {
    spaceW = lm.glue[0].naturalPx;
  }
  return { widths, spaceW, wordFrags };
}

function projectLine(ln, colX, y, colW, settings, measure, align, production, releaseTransient) {
  const sizePt = lineFontSizePt(ln, settings);
  // **פרוסה 2 (§4.2):** שורת תמונת בלוק/ממורכזת — יישור מרכז לפי האילוץ שבמודל
  // (lm.constraints.align; breakReason 'image-block'). שורות רגילות אינן מושפעות.
  if (ln && ln.lineModel && ln.lineModel.constraints
    && (ln.lineModel.constraints.placement === 'block' || ln.lineModel.breakReason === 'image-block')
    && ln.lineModel.constraints.align) {
    align = String(ln.lineModel.constraints.align);
  }
  // **S73 (תצוגה=ייצוא בגופני כותרות — נתיב DP):** ה-DOM מציג כותרות inline
  // בגופן הרמה מההגדרות (heading-N-font) ובצבען (heading-N-color); עד כאן
  // ההקרנה ציירה הכול בגוף הטקסט (/F1). כעת: fontKey משפחה + צבע — כמו ה-DOM.
  // וכן צבע גוף (body-color; שחור ⇒ אפס אופרטורי rg).
  const isHeadingLine = ln.kind === 'heading' && ln.level != null;
  const hFontKey = isHeadingLine ? familyFontKeyOf(settings[`heading-${ln.level}-font`]) : null;
  const lineFontKey = hFontKey || (!isHeadingLine && ln.font ? ((ln.customStyle ? literalFamilyKeyOf(ln.font) : familyFontKeyOf(ln.font)) || ln.font) : null);
  const hColor = isHeadingLine ? colorOfSetting(settings[`heading-${ln.level}-color`]) : null;
  const csSpec = (!isHeadingLine && ln.customStyle && ln.customStyle.styleSpec) || null; // סגנון מותאם של הפסקה כולה
  if (csSpec && csSpec.align && (csSpec.align !== 'stretch') && align !== 'justify') align = csSpec.align;
  const bodyColor = (csSpec && csSpec.color && colorOfSetting(csSpec.color)) || colorOfSetting(settings['body-color']);
  // **S68 (R2-M6 — סגירת פער PDF↔DOM):** גודל אפקטיבי פר-מילה. המודל נמדד
  // בסקאלות אלה בזמן הפענוח (measureWithParen: paren×scale, custom×factor)
  // וה-DOM מציג אותן כך (span.w--paren / span.w--custom); ההקרנה ל-PDF חייבת
  // למדוד ולהציג באותם גדלים — אחרת מילות הסוגריים/הסגנון חורגות מה-DOM
  // ומהמודל שנמדד. ה-pdf-writer מכבד w.sizePt פר-מילה ממילא.
  const parenScale = Number(settings['paren-style-scale']) || 1;
  // **RC-2c (i004): גודל הסוגריים אבסולוטי** — כמו ה-DOM (parenPx =
  // SZ.body+parenDelta) וכמו המורשת (10pt קבוע גם בהקדמה שגופה 11.5pt;
  // הוכח מה-PDF הישן: p43 ספאני סוגריים 10.0pt). ה-scale המיובא יחסי לגוף
  // (10/12) — כאן נגזר הגודל האבסולוטי ומוצב ישירות, כך ששורת הקדמה
  // (11.5pt) מקבלת 10pt ולא 9.58pt — תצוגה = ייצוא = מדידה.
  const parenAbsPt = parenScale !== 1
    ? (Number(settings['body-font-size-pt']) || 12) * parenScale
    : null;
  const csFactors = (ln.customSpans && ln.customSpans.length) ? customFactorMapOf(settings) : null;
  const inlineStyleMap = (ln.inlineStyleSpans && ln.inlineStyleSpans.length)
    ? new Map(ln.inlineStyleSpans.map((sp) => [sp.wi, sp])) : null;
  const parenSet = (ln.parenSpans && ln.parenSpans.length && parenScale !== 1) ? new Set(ln.parenSpans) : null;
  const effSizeOf = (i) => {
    let s = sizePt;
    if (inlineStyleMap) {
      const isp = inlineStyleMap.get(i);
      if (isp && Number.isFinite(isp.factor) && isp.factor > 0 && isp.factor !== 1) s *= isp.factor;
    }
    if (csFactors) {
      const cs = ln.customSpans.find((c) => c.wi === i);
      if (cs) { const f = csFactors.get(cs.styleId); if (f != null) s *= f; }
    }
    if (parenSet && parenSet.has(i)) s = parenAbsPt != null ? parenAbsPt : s * parenScale;
    return s;
  };
  // **P1 (D-107ג — מילות-תמונה אינן דיו, 29.11):** ה-marker של תמונה הוא
  // תחביר, לא תוכן נראה — הדיו הוא התמונה עצמה (pmr-img ב-DOM; XObject
  // ב-PDF). עד כאן הוקרן ה-marker כמילת טקסט גולמית בפלט לצד התמונה
  // (inline: על גבי התמונה; float: K פעמים בשורות העטיפה). מדיניות:
  // inline/centered — המילה נשמרת בהקרנה (x/w משמשים את page-model לגיאומטריית
  // התמונה) ומסומנת img=true — המקרינים (DOM/PDF/HTML) מדלגים על ציורה;
  // float — מושמטת מההקרנה כליל (מחוץ לזרימה; הגיאומטריה מה-floatArea;
  // החשבונאות בוצעה בשורות התוכנית — outWordsOfAll קורא אותן שם).
  const lmImgs = ln.lineModel || null;
  const imgWordTexts = new Set();
  const floatWordTexts = new Set();
  if (lmImgs) {
    for (const f of (lmImgs.fragments || [])) {
      if (f && f.kind === 'image' && f.sourceText != null) imgWordTexts.add(f.sourceText);
    }
    for (const fa of (lmImgs.floatAreas || [])) {
      if (fa && fa.sourceText != null) floatWordTexts.add(fa.sourceText);
    }
  }
  const words = (ln.words || []).map(w => scrubPUAText(String(w).replace(/\u00A0/g, ' '))).filter(Boolean)
    .filter(w => !floatWordTexts.has(w));
  // **שלב 8 (§4.6 — הסרת חישוב כפול):** רוחבי המילים נצרכים מה-LineModel
  // (measuredAdvance של הפרגמנטים — מדידת השבירה היחידה, בגופן האמיתי של
  // השורה). בעבר נמדדו כאן שוב בגוף הטקסט — כולל כותרות שנמדדו בגוף הגוף
  // בזמן שהמודל נשבר בגופן הכותרת (תצוגה≠ייצוא ברמת המילה). שורה בלי
  // LineModel (סינתטית בבדיקות) — מדידת נפילה מסומנת, לא שקטה.
  const lm = lineWidthsFromModel(ln);
  let spaceW = lm ? lm.spaceW : null;
  // **פרוסה 2 (§4.2):** טקסט-המקור של תמונה צפה — מחוץ לזרימה אך נספר ב-words;
  // רוחבו הוטבע בזמן התכנון (sourceTextWidthPx) ונצרך כאן — בלי מדידה.
  const floatTextW = new Map();
  if (lm === null || lm === undefined) { /* no model */ }
  if (ln.lineModel && Array.isArray(ln.lineModel.floatAreas)) {
    for (const fa of ln.lineModel.floatAreas) {
      if (fa.sourceText != null && fa.sourceTextWidthPx != null) floatTextW.set(fa.sourceText, fa.sourceTextWidthPx);
    }
  }
  const nFloatWords = floatTextW.size ? words.reduce((a, w) => a + (floatTextW.has(w) ? 1 : 0), 0) : 0;
  let widths;
  if (lm && lm.widths.length + nFloatWords === words.length) {
    let k = 0;
    widths = words.map(w => (floatTextW.has(w) ? floatTextW.get(w) : lm.widths[k++]));
  } else if (production) {
    // **§3.1 (מסלול הייצור):** אין מדידה חלופית — הטקסט נשמר (חשבונאות מלאה)
    // ברוחב אפס מסומן, והנפילה מדווחת; תוקן במקור יצירת הנתון, לא כאן.
    widths = words.map(() => 0);
    spaceW = 0;
    materializeFallbacks.push({ kind: 'materialize-fallback-line-widths', line: ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId) || null });
  } else {
    widths = words.map((w, i) => measure.measureTextWidth(w, effSizeOf(i)));
    if (lm) { /* מיפוי חלקי — נפילה מתועדת להלן */ }
    spaceW = null;
  }
  // **שלב 8 ביקורת §3.2 (שורש נפילת-שווא):** שורה חד-מילית אין לה דבק במודל —
  // ואין לה צורך ברוחב רווח (אין רווחים למלא). דרישת רווח בלתי-מותנית הפכה
  // 852 שורות כאלה ב-very_long ל"נפילת מדידה" כזובה. רק שורה רב-מילית בלי
  // רוחב רווח קנוני היא נתון חסר אמיתי: בייצור — diagnostic + אפס; ב-compat —
  // מדידת נפילה מתועדת.
  if (spaceW == null && (words.length - nFloatWords) > 1) { // רווח נדרש רק בין מילות זרימה — טקסט-צף אינו מילת זרימה
    if (production) {
      spaceW = 0;
    } else {
      spaceW = measure.measureTextWidth(' ', sizePt, 0);
    }
    if (!materializeFallbacks) materializeFallbacks = [];
    materializeFallbacks.push({ kind: 'materialize-fallback-line-widths', line: ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId) || null });
  }
  if (spaceW == null) spaceW = 0; // חד-מילית: אין רווחים — אפס ללא נפילה
  // **U-16 (ביקורת שלמות 20.11 — מילים של תווי-כיוון בלבד, בלי רווח פנטום):**
  // מילה המורכבת מתווי כיוון בלבד (RLM/LRM וכו') היא ברוחב אפס, אבל הרווח
  // שמפריד אותה משכנתה נכלל בתיבת השורה ומזיז את המרכוז (נמדד באודיט החי:
  // אסימטריה 4–4.2px בשורות אחרונות ממורכזות, עמ' 723/724 — המקור מסתיים
  // ב-RLM מילולי לפני שורת הכותרת). חוזה S4.24 של המקרן הישן: הדבקה לשכן —
  // הרווח הפנטום נעלם, הכיווניות נשמרת (התו חסר-רוחב; אין חשש לגלישה).
  // כלל ההדבקה: מילת-כיוון נדבקת לשכנתה משמאל אם קיימת מילה גלויה לפניה
  // (הרווח שלפניה מת); אחרת (מובילה) — לשכנתה מימין (הרווח שאחריה מת).
  const FORMAT_WORD_RE = /^[\u200e\u200f\u2066-\u2069\u202a-\u202e\u00ad]+$/;
  const isFmtWord = words.map(w => FORMAT_WORD_RE.test(String(w)));
  const gapDead = new Array(Math.max(0, words.length - 1)).fill(false);
  for (let j = 0; j < words.length; j++) {
    if (!isFmtWord[j]) continue;
    let hasVisibleBefore = false;
    for (let k = 0; k < j; k++) if (!isFmtWord[k]) { hasVisibleBefore = true; break; }
    if (hasVisibleBefore) gapDead[j - 1] = true;
    else if (j + 1 < words.length) gapDead[j] = true;
  }
  const liveGaps = gapDead.reduce((s, d) => s + (d ? 0 : 1), 0);
  const sumW = widths.reduce((s, w) => s + w, 0);
  const gaps = liveGaps;

  // רוחב רווחים: שורת יישור מלאה מפרשת לרוחב הטור (לפחות רווח בסיס);
  // שורה אחרונה — רווח בסיס.
  // **EXT-20:** ה-AQ כבר אינו מוחל כאן — מקדם המתיחה הוא אנכי (גובה שורה)
  // ומיושם בלולאת ה-y של הטור; כאן רווחים גיאוגטריים בלבד.
  // **T2.5 (30.11 — band):** שורת-band = שתי תיבות (ימנית/שמאלית סביב
  // תמונה ממורכזת). המילים [0,subSplit) ממוקמות בתיבה הימנית (יישור
  // עצמאי בתוכה) והשאר בשמאלית (השמאלית — שורת-הסיום כשהשורה אחרונה).
  // הקרנה טהורה: הגיאומטריה מה-LineModel (floatBox) בלבד.
  const fbBand = ln && ln.lineModel && ln.lineModel.floatBox && ln.lineModel.floatBox.side === 'band'
    && Number.isFinite(ln.lineModel.floatBox.subSplit) ? ln.lineModel.floatBox : null;
  const bandSub = fbBand ? Math.max(0, Math.min(words.length, fbBand.subSplit)) : words.length;
  const sumOf = (from, to) => { let s = 0; for (let i = from; i < to; i++) s += widths[i]; return s; };
  const liveGapsOf = (from, to) => { let s = 0; for (let i = from; i < to; i++) if (i < words.length - 1 && !gapDead[i]) s++; return s; };
  let gapW = spaceW;
  // שורה צפופה של מילוי השורה האחרונה: הרווח קטן מהרגיל, בגבול שנבדק בשבירת השורות
  if (align === 'justify' && gaps > 0 && (ln.tight === true || sumW + gaps * spaceW < colW)) {
    gapW = Math.max(spaceW * 0.5, (colW - sumW) / gaps);
  }
  // **T2.5:** רווחי-המתיחה וקצה-העט של כל תיבה נקבעים בנפרד (justify בתוך
  // התיבה; מרכוז p-end בתיבה השמאלית בלבד כשהשורה אחרונה). המעבר בין
  // תתי-השורות הוא שבירת-שורה וירטואלית — הרווח שבה מת (לא נמתח/לא מצויר).
  let rightBox = null, leftBox = null, gapL = spaceW;
  if (fbBand) {
    if (bandSub > 0 && bandSub < words.length) gapDead[bandSub - 1] = true; // הרווח שבין התתי-שורות
    rightBox = { x: colX + fbBand.right.x, w: fbBand.right.w };
    leftBox = { x: colX + fbBand.left.x, w: fbBand.left.w };
    const rGaps = liveGapsOf(0, bandSub);
    const lGaps = liveGapsOf(bandSub, words.length);
    const rSum = sumOf(0, bandSub), lSum = sumOf(bandSub, words.length);
    if (align === 'justify' && rGaps > 0 && rSum + rGaps * spaceW < rightBox.w) gapW = (rightBox.w - rSum) / rGaps;
    if (align === 'justify' && lGaps > 0 && lSum + lGaps * spaceW < leftBox.w) gapL = (leftBox.w - lSum) / lGaps;
  }

  const lineW = sumW + gaps * gapW;
  let xRight; // הקצה הימני של השורה
  if (fbBand) {
    // שורת-band: המילים הראשונות מצמידות לשפת התיבה הימנית; העט "מתחיל מחדש"
    // בתיבה השמאלית בהגיע אל subSplit.
    xRight = rightBox.x + rightBox.w;
  } else if (align === 'center') xRight = colX + (colW + lineW) / 2;
  else if (align === 'right') xRight = colX + colW;
  else xRight = colX + colW; // justify: מילה ראשונה נצמדת לימין, האחרונה לשמאל

  const dhGaps = fbBand || !inlineStyleMap ? null : diburGaps(words.length, gapDead, inlineStyleMap, gapW, spaceW, align === 'justify' ? 0 : colW - lineW, sizePt);
  const wordPos = [];
  let cursor = xRight;
  // **T2.5:** מעבר בין תתי-השורות — העט קופץ לשפה הימנית של התיבה השמאלית
  // (בשורה אחרונה: התיבה השמאלית ממורכזת בתוך עצמה) ורוחב הרווח מוחלף.
  const bandJumpAt = fbBand ? bandSub : -1;
  const bandLeftRight = fbBand
    ? (align === 'center'
      ? leftBox.x + (leftBox.w + sumOf(bandSub, words.length) + liveGapsOf(bandSub, words.length) * gapL) / 2
      : leftBox.x + leftBox.w)
    : 0;
  // **פרוסה 3 (סמן מודבק — פיצול בסמכות ההקרנה):** מילה שטוחה "מילה+סמן הערה"
  // נמדדה בשני גדלים (גוף + גודל הרישום) אך הוקרנה כמילה אחת בגודל השורה —
  // הסמן הוצג גדול מכפי שנמדד וגלש מהטור (נמדד +8px; ברינדור הזרימה הישן
  // נבלע בשבירת-שורה שקטה בתוך תיבת השורה). כאן היא מפוצלת לפי מבנה
  // הפרגמנטים: חלק הטקסט בגודל השורה, הסמן בגודל הרישום — כפי שנמדד.
  const fnSizePt = fnMarkerBodySizePt(settings); // D-02 (N-6): גודל הסמן בגוף — מקור יחיד
  const fnRisePx = fnMarkerRisePx(settings); // D-02: כתב עילי (0 בברירת המחדל)
  const mkExtra = fnRisePx > 0 ? { mk: true, __sup: true } : { mk: true };
  // **TYP-SHAPING-01 שלב E (אופט-אין):** רשומות ה-glyph המעוצבות של השורה
  // (מנוע השורות, שלב D) נקשרות למילות ה-PageModel — המקרינים צורכים
  // מהמודל בלבד (חוזה שלב E/F). ללא measure-impl='shaped' — אפס שינוי.
  const lmShaped = ln.lineModel && ln.lineModel.shaped ? ln.lineModel.shaped : null;
  let shapedFonts = null;
  const shapedByItemId = lmShaped
    ? new Map((lmShaped.words || []).filter(Boolean).map((w) => [w.itemId, w]))
    : null;
  const fontIndexOfShaped = (seg) => {
    if (!shapedFonts) shapedFonts = [];
    for (let i = 0; i < shapedFonts.length; i++) {
      const f = shapedFonts[i];
      if (f.fontId === seg.fontId && f.sourceHash === seg.sourceHash) return i;
    }
    shapedFonts.push({
      fontId: seg.fontId, sourceHash: seg.sourceHash, unitsPerEm: seg.unitsPerEm
    });
    return shapedFonts.length - 1;
  };
  const shapedOfBoxes = (boxIds) => {
    if (!shapedByItemId || !Array.isArray(boxIds) || !boxIds.length) return null;
    const segs = [];
    for (const id of boxIds) {
      const w = shapedByItemId.get(id);
      if (w && Array.isArray(w.segments)) for (const s of w.segments) segs.push(s);
    }
    if (!segs.length) return null;
    const order = visualOrderOfLevels(segs.map((s) => s.bidiLevel));
    let off = 0;
    const out = [];
    // **שלב F:** טקסט המקור הלוגי של המילה (clusters לפי סדר המסמך) — ל-ActualText.
    // ActualText נדרש רק כשמיפוי CID↔טקסט 1:1 אינו מספיק (חוזה שלב F):
    // cluster מרובה-גליפים או טקסט cluster שאינו תו בודד (ליגטורה).
    const clAll = [];
    let needsActualText = false;
    for (const s of segs) {
      const glyphCountByCluster = new Map();
      for (const g of (s.glyphs || [])) glyphCountByCluster.set(g[1], (glyphCountByCluster.get(g[1]) || 0) + 1);
      for (const c of (s.clusters || [])) {
        clAll.push(c);
        const gn = glyphCountByCluster.get(c[0]) || 0;
        if (gn !== 1 || [...c[2]].length !== 1) needsActualText = true;
      }
    }
    clAll.sort((a, b) => a[0] - b[0]);
    const logicalText = clAll.map((c) => c[2]).join('');
    for (const oi of order) {
      const s = segs[oi];
      out.push({
        f: fontIndexOfShaped(s),
        o: Math.round(off * 1000) / 1000,
        rev: s.direction === 'rtl',
        g: s.glyphs,
        cl: s.clusters,
        w: Math.round(s.advancePx * 1000) / 1000
      });
      off += s.advancePx;
    }
    return { v: 1, segs: out, w: Math.round(off * 1000) / 1000, t: logicalText, at: needsActualText };
  };
  // **C-02 (INLINE-TABLE-01 / E-3, S1-ARCH3):** הקרנת גופן inline (טווח <Family>...</>)
  // ומילה רב-גופנית (parts: [{ text, fontKey, w }]) בנתיבי table/font-metrics
  // כשאין sg (ב-shaped ה-sg כבר נושא shapedFonts פר-קטע ⇒ 0 שינוי ב-shaped).
  const bodyFontFam = String((settings && settings['body-font']) || '').trim();
  const inlineFontExtraOf = (fragsList, sgObj) => {
    if (sgObj || isHeadingLine || !Array.isArray(fragsList) || !fragsList.length) return null;
    const rawParts = [];
    let anyInline = false;
    for (const f of fragsList) {
      if (!f || (f.kind && f.kind !== 'text')) continue;
      if (Array.isArray(f.inlineParts) && f.inlineParts.length) {
        for (const sf of f.inlineParts) {
          const fam = sf && sf.fontFamily ? String(sf.fontFamily).trim() : null;
          const fk = fam && fam !== bodyFontFam ? (literalFamilyKeyOf(fam) || fam) : null;
          if (fk) anyInline = true;
          rawParts.push({ text: scrubPUAText(String(sf.text || '')), fontKey: fk, w: Number(sf.w) || 0 });
        }
      }
    }
    if (!anyInline || !rawParts.length) return null;
    const merged = [];
    for (const p of rawParts) {
      if (!p.text) continue;
      const prev = merged.length ? merged[merged.length - 1] : null;
      if (prev && prev.fontKey === p.fontKey) {
        prev.text += p.text;
        prev.w += p.w;
      } else {
        merged.push({ text: p.text, fontKey: p.fontKey, w: p.w });
      }
    }
    if (!merged.length) return null;
    if (merged.length === 1) {
      return merged[0].fontKey ? { fontKey: merged[0].fontKey } : null;
    }
    return {
      parts: merged.map((p) => ({
        text: p.text,
        ...(p.fontKey != null ? { fontKey: p.fontKey } : {}),
        w: Math.round(p.w * 100) / 100
      }))
    };
  };
  const emitWord = (text, w, eff, extra) => {
    wordPos.push({
      text, x: cursor, w,
      ...(eff !== sizePt ? { sizePt: eff } : {}),
      ...(lineFontKey ? { fontKey: lineFontKey } : {}),
      ...(hColor ? { color: hColor } : {}),
      ...(!hColor && bodyColor ? { color: bodyColor } : {}),
      ...(csSpec && csSpec.bold ? { bold: true } : {}),
      ...(extra || {})
    });
  };
  const inlineOvExtraOf = (idx, sgObj, inlEx) => {
    if (!inlineStyleMap) return null;
    const isp = inlineStyleMap.get(idx);
    if (!isp) return null;
    const colRgb = isp.color ? colorOfSetting(isp.color) : null;
    const hasFont = !sgObj && !(inlEx && (inlEx.fontKey || inlEx.parts)) && isp.fontFamily;
    const fk = hasFont ? (familyFontKeyOf(isp.fontFamily) || isp.fontFamily) : null;
    if (!colRgb && !isp.bold && !fk) return null;
    return {
      ...(fk ? { fontKey: fk } : {}),
      ...(colRgb ? { color: colRgb } : {}),
      ...(isp.bold ? { bold: true } : {})
    };
  };
  for (let i = 0; i < words.length; i++) {
    // **T2.5 (band):** הגעה לתת-השורה השמאלית — העט קופץ לתיבה השמאלית
    // (רווחי המתיחה שלה) וממשיך בכיוון הקריאה. הקפיצה היא הקרנה טהורה
    // של החלטת השבירה (זוג תתי-שורות בשורת-פלט אחת).
    if (i === bandJumpAt) {
      cursor = bandLeftRight;
      gapW = gapL;
    }
    const eff = effSizeOf(i);
    const frags = (lm && lm.wordFrags && lm.wordFrags[i]) || null;
    // **U-17/U-16 (ביקורת שלמות 20.11 — סמן בכל מוקד במילה):** עד כאן זוהה
    // הסמן רק כשהיה הפרגמנט ה**אחרון** של מילה מודבקת "מילה+סמן". בפועל
    // נמדדו ב-very_long שלוש צורות נוספות שבהן זהות הסמן אבדה בהקרנה —
    // הסמן הוצג כמילת גוף בגודל השורה (12pt במקום 8pt, בלי .w--fnmarker):
    //   (א) [סמן] בלבד — סמנים עוקבים שלא הוצמדו (עמ' 877: "א״ד","א״ה" נפרדות;
    //       MARKER_NOTE_MATCH — פתיחת-הערה בלי סמן-גוף);
    //   (ב) [סמן, סמן] — פסקה שנפתחת בשתי הערות (עמ' 879: "א״ט א״י" — רק
    //       האחרון סומן; הראשון הוצג כטקסט 12pt ⇒ אסימטריית דיו 7.1px);
    //   (ג) [סמן, טקסט] — סמן מוביל שהוצמד למילה הבאה (עמ' 77/80: "ג׳ .",
    //       "ו׳ ." — הנקודה אחרי הסמן ⇒ אסימטריה 6.7–6.9px).
    // הכלל הכללי: כל פרגמנט noteMarker במילה מוקרן כחלק-סמן בגודל הרישום
    // (fnSizePt) עם דגל mk — לפי הרוחב שנמדד בפועל לאותו פרגמנט. הפיצול
    // לפי מספר הפיסות (המודבקות מופרדות ב-NBSP⇒רווח לאחר ה-scrub) עם נפילה
    // מוגנת להתנהגות הקודמת כשאין התאמת מספרים.
    const mkFragCount = frags ? frags.reduce((s, f) => s + (f.kind === 'noteMarker' && f.advance > 0 ? 1 : 0), 0) : 0;
    let handled = false;
    if (frags && mkFragCount >= 1) {
      const pieces = String(words[i]).split(' ');
      if (pieces.length === frags.length && pieces.every(p => p.length > 0)) {
        for (let j = 0; j < frags.length; j++) {
          const f = frags[j];
          cursor -= f.advance;
          // **שלב E:** רשומת glyph לחלק הטקסט של המילה המודבקת (סמנים אינם
          // מעוצבים — נמדדים כאטום; רק תיבות טקסט נושאות רשומה)
          const sgPiece = f.kind === 'text' ? shapedOfBoxes([f.itemId]) : null;
          if (f.kind === 'noteMarker' && f.advance > 0) {
            emitWord(fnMarkerShown(pieces[j], fnRisePx > 0), f.advance, fnSizePt, sgPiece ? { ...mkExtra, sg: sgPiece } : mkExtra);
          } else {
            const inlEx = inlineFontExtraOf([f], sgPiece);
            const ovEx = inlineOvExtraOf(i, sgPiece, inlEx);
            emitWord(pieces[j], f.advance, eff, {
              ...(sgPiece ? { sg: sgPiece } : (inlEx || {})),
              ...(ovEx || {})
            });
          }
        }
        handled = true;
      }
    }
    if (!handled) {
      const mkFrag = frags && frags.length >= 2 ? frags[frags.length - 1] : null;
      if (mkFrag && mkFrag.kind === 'noteMarker' && mkFrag.advance > 0 && widths[i] > mkFrag.advance) {
        // פיצול: [טקסט ..., סמן] — הסמן החלק האחרון (מודבק אחרי המילה)
        const mkW = mkFrag.advance;
        const txtW = widths[i] - mkW;
        const raw = String(words[i]);
        const sp = raw.lastIndexOf(' ');
        const mkTxt = sp >= 0 ? raw.slice(sp + 1) : raw;
        const txtTxt = sp >= 0 ? raw.slice(0, sp) : raw;
        cursor -= txtW;
        const textFrags = frags.slice(0, -1);
        const sgSplit = shapedOfBoxes(textFrags.map((f2) => f2.itemId));
        const inlSplit = inlineFontExtraOf(textFrags, sgSplit);
        const ovSplit = inlineOvExtraOf(i, sgSplit, inlSplit);
        emitWord(txtTxt, txtW, eff, {
          ...(sgSplit ? { sg: sgSplit } : (inlSplit || {})),
          ...(ovSplit || {})
        });
        cursor -= mkW;
        emitWord(fnMarkerShown(mkTxt, fnRisePx > 0), mkW, fnSizePt, mkExtra);
      } else {
        cursor -= widths[i];
        // **S68:** סמן גודל פר-מילה רק כשהוא שונה מגודל השורה — שורות רגילות
        // (ברירת מחדל, בלי סוגריים/סגנון) נשארות בדיוק כפי שהיו (נייטרליות).
        const textFrags = (frags || []).filter((f2) => (f2.kind || 'text') === 'text');
        const sgWhole = shapedOfBoxes(textFrags.map((f2) => f2.itemId));
        const inlWhole = inlineFontExtraOf(textFrags, sgWhole);
        const ovWhole = inlineOvExtraOf(i, sgWhole, inlWhole);
        // **P1 (D-107ג):** מילת-תמונה — מסומנת img; לא מצוירת (הדיו = התמונה)
        emitWord(words[i], widths[i], eff, {
          ...(sgWhole ? { sg: sgWhole } : {}),
          ...(inlWhole || {}),
          ...(ovWhole || {}),
          ...(imgWordTexts.has(words[i]) ? { img: true } : {})
        });
      }
    }
    // **U-16:** רווח חי רק בין מילים ששתיהן גלויות (מילת-כיוון נבלעה בשכנה)
    if (i < words.length - 1 && !gapDead[i]) cursor -= dhGaps ? dhGaps[i] : gapW;
  }

  // **D-144 (B-06 RSS):** רשומות הגליפים הועברו למילות ה-PageModel — משחררים את
  // עטיפות lineModel.shaped מיד כדי למנוע החזקה כפולה במקביל לבניית המודל.
  if (releaseTransient && ln && ln.lineModel && ln.lineModel.shaped) {
    ln.lineModel.shaped = null;
  }

  return {
    // **T2.5 (band):** תיבת השורה = איחוד שתי תיבות התת-שורה (המילים
    // ממוקמות-מוחלט בתוכן); שורה רגילה — כמו קודם, ובלי band זהה-ביטים.
    x: fbBand ? leftBox.x : colX,
    y,
    w: fbBand ? (rightBox.x + rightBox.w - leftBox.x) : colW,
    h: (ln.heightPx || 0) * (ln.aqStretch || 1),
    // המקום שנשמר בתיבת השורה לעיטור שמעל הכותרת או מתחתיה; הטקסט עומד בשאר התיבה
    ...(ln.h2OrnPadTop ? { padTopPx: ln.h2OrnPadTop } : {}),
    ...(ln.h2OrnPadBottom ? { padBottomPx: ln.h2OrnPadBottom } : {}),
    words: wordPos, align, kind: ln.kind || 'paragraph',
    level: ln.level, isLast: !!ln.isLast, sizePt,
    tokenId: ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId),
    // **שלב E:** טבלת הגופנים המעוצבים של השורה (אופט-אין; נוכחת רק תחת
    // measure-impl='shaped' כשנקשרה לפחות רשומת glyph אחת).
    ...(shapedFonts && shapedFonts.length ? { shapedFonts } : {}),
    // **S12 (parity):** קו בסיס לפי מודל תיבת השורה של CSS —
    // half-leading + ascent (מפרופיל הגופן/מכויל) — אותו חוזה ל־PDF ולרסטר.
    baselineY: null
  };
}

/**
 * רווח נוסף אחרי דיבור המתחיל. בשורה מלאה הוא נלקח משאר הרווחים (לא יותר מ-15% מרווח
 * רגיל לכל אחד), ובשורה קצרה מהמקום הפנוי. השבירה ורוחב השורה אינם משתנים.
 * @returns {number[]|null} — רוחב כל רווח; null = אין דיבור עם רווח בשורה
 */
function diburGaps(n, dead, spans, gapW, spaceW, free, sizePt) {
  const after = [];
  for (let i = 0; i < n - 1; i++) {
    const s = spans.get(i), nx = spans.get(i + 1);
    if (s && s.gapEm && s.dh && !dead[i] && !(nx && nx.dh === s.dh)) after.push([i, s.gapEm * sizePt * 96 / 72]);
  }
  if (!after.length) return null;
  const gaps = new Array(n - 1).fill(gapW);
  const others = gaps.map((_, i) => i).filter((i) => !dead[i] && !after.some(([k]) => k === i));
  const want = after.reduce((s, [, e]) => s + e, 0);
  const take = free > 0 ? 0 : others.length * Math.max(0, gapW - spaceW * 0.85);
  const k = Math.min(1, (free > 0 ? free : take) / want);
  if (!(k > 0)) return null;
  for (const [i, e] of after) gaps[i] += e * k;
  if (!(free > 0)) for (const i of others) gaps[i] -= (want * k) / others.length;
  return gaps;
}

/** השלמת baselineY לכל שורות העמוד (לאחר ההקרנה) — מקור מדידה אחד. */
function attachBaselines(page, settings, measure) {
  const ascent = measure.ascentEm(), descent = measure.descentEm();
  // **S71.1:** גובה cap לפי מדד אמת (OS/2 sCapHeight ב-impl B; 0.70 בטבלה) —
  // כמו ב-dropword. אותיות עברית/לטינית מגיעות לקו ה-cap, לא ל-ascender
  // (למעט למ"ד/גרשיים) — חיזוי ראש הדיו לפי ascent מנפח בכותרות.
  const capEm = measure.capHeightEm ? measure.capHeightEm() : 0.7;
  for (const ln of [...(page.spanning ? page.spanning.lines : []), ...page.lines]) {
    const sizePx = ln.sizePt * (96 / 72);
    const contentH = (ascent + descent) * sizePx;
    const padTop = ln.padTopPx || 0;
    const halfLeading = (ln.h - padTop - (ln.padBottomPx || 0) - contentH) / 2;
    ln.baselineY = ln.y + padTop + Math.max(0, halfLeading) + ascent * sizePx;
    ln.ascentPx = ascent * sizePx;
    ln.descentPx = descent * sizePx;
    ln.capPx = capEm * sizePx;
  }
  if (page.footnotes) {
    // **S5.4:** להערה עם מילים יש כבר בסיס פר-מילה מההקרנה; הנוסחה נשארת
    // כנפילה בלבד להערות בלי מילים.
    for (const fn of page.footnotes) { if (!fn.words || !fn.words.length) fn.baselineY = fn.y + ascent * 11 * (96 / 72); }
  }
  if (page.folio) page.folio.baselineY = page.folio.baselineY != null ? page.folio.baselineY : page.folio.y + 10; // **S69:** נוסחת הנפילה רק אם לא חושב בקרן
  // **Iteration-003 (legacy parity):** כמו הפוליו — הבסיס המכויל מהחותמת
  // (headerSlotGeo.baselineY — GEO.HEADER_BASELINE בפרופיל IMUD) גובר;
  // הנוסחה y+10 היא נפילה בלבד. עד כאן הדריסה הזיזה את הכותרת ~20pt מדי
  // נמוך מהייחוס (נמדד: בסיס 99.2px מול 71.9 המכויל).
  if (page.header) page.header.baselineY = page.header.baselineY != null ? page.header.baselineY : page.header.y + 10;
}

/** שורה מלאכותית (TOC/עזר) — מילה אחת מימין לשמאל; מיקום מפורש. */
/** **03.11(ד):** שורת שער ממורכזת — מילים ממוקמות מהמרכז החוצה (RTL). */
/* **S5.4 (P-5):** fakeLine הורחבה — sizePt/fontKey/kind נתונים לכותרת עמודי
   ההערות (1.2× הגוף, /F3) בלי לשנות את הקריאות הקיימות. */
/* **S73:** centeredLine — גופן (fontKey משפחה) וצבע פר-בלוק כמו ה-DOM. */
function centeredLine(text, x, y, w, h, sizePt, measure, cls, fontKey, color) {
  const words = String(text || '').split(/\s+/).filter(Boolean).map(w2 => scrubPUAText(w2));
  const widths = words.map(w2 => measure.measureTextWidth(w2, sizePt, 0));
  const gapW = measure.measureTextWidth(' ', sizePt, 0);
  const totalW = widths.reduce((a, b2) => a + b2, 0) + gapW * Math.max(0, words.length - 1);
  // RTL: המילה הראשונה בקצה הימני של הטקסט הממורכז, והשאר משמאל לה
  let cursor = x + (w + totalW) / 2; // הקצה הימני של הטקסט
  const wordPos = [];
  for (let i = 0; i < words.length; i++) {
    cursor -= widths[i];
    wordPos.push({ text: words[i], x: cursor, w: widths[i], ...(fontKey ? { fontKey } : {}), ...(color ? { color } : {}) });
    cursor -= gapW;
  }
  return { x, y, w, h, words: wordPos, align: 'center', kind: 'shaar-content', level: null, isLast: false, sizePt, baselineY: null, tokenId: null, cls: cls || '' };
}

/** **שלב 8 (§4.1):** שורת שער מהחותמת — מילים {text,w} ממוקמות מהמרכז החוצה (RTL); אפס מדידה. */
function centeredStampedLine(stampedWords, spaceW, x, y, w, h, sizePt, cls, fontKey, color, styleOpts) {
  const totalW = stampedWords.reduce((a, b2) => a + b2.w, 0) + (spaceW || 0) * Math.max(0, stampedWords.length - 1);
  let cursor = x + (w + totalW) / 2; // הקצה הימני של הטקסט הממורכז
  const wordPos = [];
  for (const wd of stampedWords) {
    cursor -= wd.w;
    wordPos.push({ text: wd.text, x: cursor, w: wd.w, ...(fontKey ? { fontKey } : {}), ...(color ? { color } : {}) });
    cursor -= (spaceW || 0);
  }
  return {
    x, y, w, h, words: wordPos, align: 'center', kind: 'shaar-content', level: null, isLast: false, sizePt, baselineY: null, tokenId: null,
    cls: cls || '',
    // **פרוסה 3 (§2.2):** מאפייני עיצוב מהבלוק — עוברים למודל (המקרין קורא).
    ...(styleOpts && styleOpts.bold ? { bold: true } : {}),
    ...(styleOpts && styleOpts.letterSpacingPx ? { letterSpacingPx: styleOpts.letterSpacingPx } : {})
  };
}

/** **שלב 8 (§4.1):** שורת TOC מהחותמת — מילים {text,w} מימין לשמאל; אפס מדידה.
 * **ביקורת §3.2:** fontKey אופציונלי — כותרת עמוד ההערות נושאת את מפתח הגופן
 * שלה מהחותמת ('heading' ⇒ ‏/F3), כמו בנתיב ה-fakeLine הישן (תצוגה=ייצוא). */
function stampedRowLine(row, pt, kind, fontKey) {
  const align = row.align || 'right';
  const wordPos = [];
  const words = row.words || [];
  const totalWordsWidth = words.reduce((sum, wd) => sum + wd.w, 0) + Math.max(0, words.length - 1) * (row.spaceW || 0);
  let cursor = align === 'center' ? row.x + (row.w + totalWordsWidth) / 2 : row.x + row.w;
  for (const wd of words) {
    cursor -= wd.w;
    // **D-117 (זרם ה-TOC):** גודל/גופן פר-מילה — מילות הזרם נושאות את גודל
    // הרמה של הפריט שלהן (והמקצוע 9pt); ברירת המחדל — הגודל/הגופן של השורה.
    wordPos.push({
      text: wd.text, x: cursor, w: wd.w,
      sizePt: wd.sizePt != null ? wd.sizePt : pt,
      ...((wd.fontKey || fontKey) ? { fontKey: wd.fontKey || fontKey } : {}),
      ...(wd.color ? { color: wd.color } : {})
    });
    cursor -= (row.spaceW || 0);
  }
  return { x: row.x, y: row.y, w: row.w, h: row.h, words: wordPos, align, kind: kind || 'toc-row', level: null, isLast: false, sizePt: pt, bold: row.bold === true, baselineY: null, tokenId: null };
}

/**
 * **D-14 (U-10):** הקרנת תוכן עמוד מותאם (תיבות טקסט + תמונות) — מהתוכנית
 * (page.custom) אל המודל: שורות ממודדות + עיטורי כרום/תמונה. הגודל בנקודות
 * לכל תיבה, צבע טקסט, מילוי ומסגרת (U-10: «צבע ומסגרת, גודל יחסי בנקודות»).
 */
function stampCustomContent(out, page, settings, measure) {
  const cu = page.custom;
  if (!cu) return;
  if (!Array.isArray(out.decorations)) out.decorations = []; // הכרום נכנס לפני מיזוג עיטורי התוכנית
  const PX_TO_PT = 72 / 96;
  const hPt = page.template.height * PX_TO_PT;
  const r2 = (v) => Math.round(v * 100) / 100;
  const hexTo01 = (hex) => {
    const n = parseInt(String(hex).slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  // מדידה בפרופיל הבסיס (גוף הטקסט) — כמו ה-fakeLine של הכותרות
  for (const b of (cu.boxes || [])) {
    // (1) כרום התיבה: מילוי + מסגרת — עיטור אחד: ‏pdfOps ל-PDF, ‏ink ל-DOM
    if (b.fill || b.frame) {
      const yTopPt = hPt - (b.y + b.h) * PX_TO_PT;
      const ops = [];
      let fill01 = null;
      if (b.fill) {
        fill01 = hexTo01(b.fill);
        ops.push(`${r2(fill01[0])} ${r2(fill01[1])} ${r2(fill01[2])} rg ${r2(b.x * PX_TO_PT)} ${r2(yTopPt)} ${r2(b.w * PX_TO_PT)} ${r2(b.h * PX_TO_PT)} re f`);
      }
      let stroke = null;
      if (b.frame) {
        const fc = hexTo01(b.frame.color);
        const wpt = Math.max(0.25, r2((Number(b.frame.widthPx) || 1) * PX_TO_PT));
        ops.push(`${r2(fc[0])} ${r2(fc[1])} ${r2(fc[2])} RG ${r2(wpt)} w ${r2(b.x * PX_TO_PT)} ${r2(yTopPt)} ${r2(b.w * PX_TO_PT)} ${r2(b.h * PX_TO_PT)} re S`);
        stroke = { color: fc, widthPt: wpt };
      }
      out.decorations.push({
        x: b.x, y: b.y, w: b.w, h: b.h,
        kind: 'custom-box', slot: 'custom-box', kindStyle: null,
        inkType: 'rect', inkUri: null, paint: null, pdfOps: ops,
        ...(fill01 || stroke ? { ink: { type: 'rect', ...(fill01 ? { color: fill01 } : {}), ...(stroke ? { stroke } : {}) } } : {}),
        source: 'custom'
      });
    }
    // (2) הטקסט: מדידה + שבירה ברוחב התיבה — שורות ממוקמות מימין (RTL)
    // **D-184 (E-07-METAKEY-BOX):** צריכת metaKey ממטא-דאטה של המסמך (עם גיבוי הגדרות ו-b.text)
    let boxText = String(b.text || '');
    if (b.metaKey) {
      const meta = (page && page._metadata) || {};
      const mk = String(b.metaKey).trim();
      const lower = mk.toLowerCase();
      let resolved = meta[mk] != null ? String(meta[mk]) : '';
      if (!resolved) {
        if (mk === 'שם הספר' || mk === 'ספר' || lower === 'title' || lower === 'booktitle') {
          resolved = meta['שם הספר'] || meta['ספר'] || meta['title'] || (settings && settings['imud-book-title']) || '';
        } else if (mk === 'נושא' || lower === 'subtitle' || lower === 'subject') {
          resolved = meta['נושא'] || (settings && settings['imud-book-subtitle']) || '';
        } else if (mk === 'נושא מפורט' || lower === 'desc' || lower === 'description') {
          resolved = meta['נושא מפורט'] || (settings && settings['imud-book-desc']) || '';
        } else if (mk === 'פרטי מהדורא' || lower === 'edition' || lower === 'sections') {
          resolved = meta['פרטי מהדורא'] || (settings && settings['imud-book-sections']) || '';
        } else if (mk === 'שם המחבר' || mk === 'מחבר' || lower === 'author') {
          resolved = meta['שם המחבר'] || meta['מחבר'] || (settings && settings['imud-book-author']) || '';
        } else if (mk === 'מקום ושנת הוצאה' || lower === 'year') {
          resolved = meta['מקום ושנת הוצאה'] || (settings && settings['imud-book-year']) || '';
        } else if (mk === 'שמירת זכויות' || lower === 'copyright') {
          resolved = meta['שמירת זכויות'] || (settings && settings['imud-book-back-copyright']) || '';
        } else if (mk === 'פרטי הוצאה לאור' || lower === 'publishing') {
          resolved = meta['פרטי הוצאה לאור'] || (settings && settings['imud-book-back-publishing']) || '';
        } else if (mk === 'פרטי קשר' || lower === 'contact') {
          resolved = meta['פרטי קשר'] || (settings && settings['imud-book-back-contact']) || '';
        } else if (mk === 'פרטים נוספים' || lower === 'extra') {
          resolved = meta['פרטים נוספים'] || (settings && settings['imud-book-back-extra']) || '';
        }
      }
      if (resolved) boxText = String(resolved);
    }
    const pt = Number.isFinite(Number(b.sizePt)) && Number(b.sizePt) > 0 ? Number(b.sizePt) : 12;
    const text01 = b.color ? hexTo01(b.color) : null;
    const words = boxText.split(/\s+/).filter(Boolean).map(scrubPUAText);
    if (words.length) {
      const widths = words.map((w2) => measure.measureTextWidth(w2, pt, 0));
      const spaceW = measure.measureTextWidth(' ', pt, 0);
      const lineH = Math.max(12, Math.round((pt * (96 / 72)) * 1.3));
      const rows = [];
      let cur = [], curW = 0;
      for (let i = 0; i < words.length; i++) {
        const add = cur.length ? spaceW + widths[i] : widths[i];
        if (cur.length && curW + add > b.w) { rows.push(cur); cur = [{ text: words[i], w: widths[i] }]; curW = widths[i]; }
        else { cur.push({ text: words[i], w: widths[i] }); curW += add; }
      }
      if (cur.length) rows.push(cur);
      rows.forEach((row, li) => {
        let cursor = b.x + b.w;
        const wordPos = [];
        for (const wd of row) {
          cursor -= wd.w;
          wordPos.push({ text: wd.text, x: cursor, w: wd.w, sizePt: pt, ...(text01 ? { color: text01 } : {}) });
          cursor -= spaceW;
        }
        out.lines.push({
          x: b.x, y: b.y + li * lineH, w: b.w, h: lineH, words: wordPos,
          align: 'right', kind: 'custom-box', level: null, isLast: li === rows.length - 1,
          sizePt: pt, baselineY: null, tokenId: null
        });
      });
    }
  }
  // (3) התמונות: עיטורי דיו-תמונה — ה-DOM מה-ink; ‏PDF מהרסטר של התהליך הראשי
  for (const im of (cu.images || [])) {
    out.decorations.push({
      x: im.x, y: im.y, w: im.w, h: im.h,
      kind: 'custom-image', slot: 'custom-image', kindStyle: null,
      image: im.src, inkType: 'image', inkUri: im.src, paint: null, pdfOps: null,
      ink: { type: 'image', uri: im.src },
      source: 'custom'
    });
  }
}

function fakeLine(text, x, y, w, h, settings, measure, sizePt, fontKey, kind) {
  const pt = sizePt || 12;
  const words = String(text || '').split(/\s+/).filter(Boolean).map(w2 => scrubPUAText(w2));
  const widths = words.map(w2 => measure.measureTextWidth(w2, pt, 0));
  const gapW = measure.measureTextWidth(' ', pt, 0);
  let cursor = x + w;
  const wordPos = [];
  for (let i = 0; i < words.length; i++) {
    cursor -= widths[i];
    wordPos.push({ text: words[i], x: cursor, w: widths[i], sizePt: pt, fontKey: fontKey || null });
    cursor -= gapW;
  }
  return { x, y, w, h, words: wordPos, align: 'right', kind: kind || 'toc-row', level: null, isLast: false, sizePt: pt, baselineY: null, tokenId: null };
}

/**
 * הקרנת מסמך שלם (כל העמודים) + תיבת דיו (ink bbox) לכל עמוד —
 * לבדיקת ה־parity (raster מול מודל).
 */
function projectDocument(result, settings, apiOrOpts) {
  const runOpts = resolveRunOpts(apiOrOpts);
  const production = runOpts.production;
  // **שלב 8 (§4.1):** הכניסה — materialization חד-פעמי. מונה הנפילות מאופס
  // בכל הרצה ומוחזר בפלט (חשבונאות גלויה: 0 במסלול המוצר — ה-pipeline מטביע
  // חותמות; >0 רק בקלטים סינתטיים/ישנים, תמיד עם diagnostic לכל נפילה).
  materializeFallbacks = [];
  const measureFor = runOpts.measureFor || createMeasureRegistry(settings);
  const pages = result.pages.map(p => projectPage(p, settings, {
    measure: runOpts.measure,
    measureFor,
    ...(production ? { mode: 'production' } : {}),
    ...(runOpts.releaseTransient ? { releaseTransient: true } : {})
  }));
  const fallbacks = materializeFallbacks;
  materializeFallbacks = null;
  if (runOpts.skipInkBounds) {
    return { pages, inkBounds: null, layoutHash: result.layoutHash, materializeFallbacks: fallbacks };
  }
  const profile = runOpts.measure || new MeasureAPI(settings, 'table'); // פרופיל בסיסים בלבד
  const ascent = profile.ascentEm();
  const descent = profile.descentEm();
  const inkBounds = pages.map(pg => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const acc = (x, y, w, h) => {
      if (x < minX) minX = x; if (x + w > maxX) maxX = x + w;
      if (y < minY) minY = y; if (y + h > maxY) maxY = y + h;
    };
    for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.lines]) {
      for (const w of ln.words) {
        if (!w.text.trim()) continue;
        const sizePx = ln.sizePt * (96 / 72);
        // דיו צמוד לגליפים: בסיס − (ascent×0.93) עד בסיס + descent; צדדים — תיבת המילה
        acc(w.x, ln.baselineY - ascent * sizePx * 0.93, w.w, (ascent * 0.93 + descent) * sizePx);
      }
    }
    // **S5.4:** דיו הערה — ממילותיה (רב-שורתית, בסיסים פר-שורה); הנוסחה
    // הישנה (תיבה 14px) נשארת כנפילה להערות בלי מילים.
    for (const fn of pg.footnotes) {
      if (fn.words && fn.words.length) {
        for (const w of fn.words) {
          if (!w.text || !w.text.trim()) continue;
          const sizePx = (w.sizePt || 8.5) * (96 / 72);
          acc(w.x, w.baselineY - ascent * sizePx * 0.93, w.w, (ascent * 0.93 + descent) * sizePx);
        }
      } else if ((String(fn.marker || '') + String(fn.text || '')).trim()) acc(fn.x, fn.baselineY - 9, fn.w, 14);
    }
    // **D-81:** כל טקסט מצויר נכנס לתיבת הדיו — גם גיליון וגם סלוטי כותרת עליונה,
    // במיקום/רוחב של המקור היחיד (הקרן). בעבר הכותרת לא נצברה כלל ⇒ המודל היה
    // צר מהרסטר בעמודים עם כותרת — פער שנחשף בחיזוק בדיקת הקבלה (S13, 03.11).
    if (pg.folio && pg.folio.text) {
      const w = pg.folio.w != null ? pg.folio.w : Math.max(20, pg.folio.text.length * 6);
      const x = pg.folio.x != null ? pg.folio.x : (pg.width - w) / 2;
      const by = pg.folio.baselineY != null ? pg.folio.baselineY : pg.folio.y + 10;
      // **Iteration-001 (דיוק מדידת דיו):** אותיות הגימטריה יושבות על קו-הבסיס
      // (אין יורדים) — תחתית הדיו ≈ by; אותיות קטנות (י׳) מרחפות מעליו. ההערכה
      // הגסה הישנה (by+6) נחשפה כשפסי-H3 באמצע שינו את הפגינציה ועמודים קצרים
      // (דיו הגיליון בתחתית) נכנסו לדגימת חוזה ה-≤6px.
      acc(x, by - 10, w, 10);
    }
    if (pg.header) {
      for (const s of pg.header.slots || []) {
        if (!s.text || !s.text.trim()) continue;
        const w = s.w != null ? s.w : s.text.length * 5.5;
        const x = s.x != null ? s.x : (s.pos === 'right' ? pg.width - 60 - w : s.pos === 'center' ? (pg.width - w) / 2 : 60);
        const by = pg.header.baselineY != null ? pg.header.baselineY : pg.header.y + 10;
        acc(x, by - 10, w, 15);
      }
    }
    // **EXT-4:** גם דיו העיטורים נצבר — הם מצוירים כעת ב-PDF (pdfOps) וברסטר
    // מופיעים. תיבת הדיו נלקחת מהצורות עצמן (svgInkBBox — אותה התאמת 'meet'
    // כמו הציור), לא מה-rect המלא: לצורה צרה בתיבה רחבה יש שוליים שאינם דיו.
    for (const d of (pg.decorations || [])) {
      if (d.inkType === 'rule') { acc(d.x, d.y, d.w, Math.max(0.75, d.h)); continue; }
      if (d.inkType === 'image' || !d.paint) continue;
      const bb = svgInkBBox(d.paint, d);
      if (bb) acc(bb.minX, bb.minY, bb.maxX - bb.minX, bb.maxY - bb.minY);
    }
    if (minX === Infinity) return null;
    return { minX, minY, maxX, maxY };
  });
  return { pages, inkBounds, layoutHash: result.layoutHash, materializeFallbacks: fallbacks };
}

/** **D-144 (B-06 RSS):** הקרנת עמוד בודד במצב streaming — מאפשרת ל-buildPageModel
 * לבנות PageModel עמוד-אחר-עמוד ולשחרר את LineModel מיד אחרי כל עמוד בלי להחזיק
 * במקביל את כל projected.pages. פלט זהה-ביטים ל-materializeDocument. */
function materializePage(page, settings, apiOrOpts, fallbacksOut) {
  const prev = materializeFallbacks;
  materializeFallbacks = Array.isArray(fallbacksOut) ? fallbacksOut : [];
  try {
    return projectPage(page, settings, apiOrOpts);
  } finally {
    materializeFallbacks = prev;
  }
}

const materializeDocument = projectDocument; // **שלב 8 (§4.1):** השם הקנוני — materialization, לא הקרנה

module.exports = { projectPage, projectLine, projectDocument, materializeDocument, materializePage, lineFontSizePt, attachBaselines, lineWidthsFromModel };
