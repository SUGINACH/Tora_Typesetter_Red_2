// src/engine/layout/structural-stamps.js — הטבעת גיאומטריית התוכן המבני בזמן התכנון (שלב 8, §4.1)
'use strict';
const { isImudProfile } = require('./page-templates'); // **C-09 / D-131:** מקור יחיד לפרופיל (במקום בדיקת _layout-profile/_imudRaw)

/**
 * **מדידה אחת לתוכן המבני — לפני ההחלטות הסופיות ולא בהקרנה.**
 *
 * עד שלב 8, projectDocument מדד בעצמו את התוכן המבני בזמן ההקרנה: שורות
 * תוכן-העניינים (fakeLine), כריכת שורות עמודי השער (buildShaarBlocks + wrap),
 * רוחבי סלוטי הכותרת העליונה, גיאומטריית הגיליון וחלוקת נתיבי מרזב ההערות
 * (assignFootnoteLanes). זו הייתה החלטת גיאומטריה שנייה במקרין — בדיוק מה
 * שהוראת שלב 8 אוסרת: "אם חסר נתון במודל, תקן את שלב יצירת הנתון ולא את
 * המקרין".
 *
 * כאן מוטבעים הנתונים האלה על העמודים **בסוף התכנון** (ה-pipeline קורא מיד
 * לפני בניית ה-PageModel; אחרי הצבת ההערות והאיזונים — כך שההטבעה רואה את
 * המצב הסופי): page.tocLayout / page.shaarLayout / page.headerSlotGeo /
 * page.folioGeo / page.footnoteLanes. ההחלטות נקבעות פעם אחת; ההקרנה (שלב 8)
 * והמקרינים צורכים בלבד.
 *
 * טוהר: פונקציות טהורות על (pages, settings, measure) — מוטציה מבוקרת בשדות
 * ההטבעה בלבד; דטרמיניסטיות מלאה (אותו קלט ⇒ אותן חותמות).
 */

const { buildShaarBlocks, shaarFontOf } = require('../output/shaar-content');
const { tocGeometry, streamLevel, flowStream, justifyLine, tocNumberStyle } = require('../decoration/toc-flow');
const { streamItemText, tocLevelFamily, tocTitleStyle } = require('../decoration/toc-builder');
const {
  GEO, TOC_FIRST_TOP, TOC_CONT_TOP, TOC_STRETCH_BOTTOM, SZ_CORE, H2_SIMAN_Y, H2_SIMAN_Y_SPAN, simanOrnamentSpec,
  TOC_STREAM_PITCH,
  TOC_STREAM_TITLE_PITCH, TOC_STREAM_PIPE_PT
} = require('../core/imud-geometry'); // **G3/RC-3 (i004):** H2_SIMAN_Y* — עוגן דואלי, מקור יחיד
const { folioGeometry, headerGeometry, headerSlotX } = require('../layout/furniture-geometry');
const { noBreakAfter } = require('../line/breaks');
const { assignFootnoteLanes } = require('../layout/footnote-lanes');
const { seriesGroups } = require('../notes/series');
// **שלב 8 ביקורת §3.1:** המיפוי משפחה→מפתח גופן — מקור יחיד משותף (היה כפול
// כאן וב-materialize); ה-scrub — מהמודול הניטרלי core/pua-text.
const { familyFontKeyOf, literalFamilyKeyOf } = require('../typography/font-keys');
const { hexColorToRgb } = require('../output/line-font');
const { scrubPUAText } = require('../core/pua-text');
const { createMeasureRegistry } = require('../core/measure-registry');

/** מדידה בגופן משפחה רשומה (אחרת המדידה הרגילה) — להטבעת שערים/גיליון/כותרות. */
function measureOfFamily(baseMeasure, fam, settings, measureFor) {
  if (fam && familyFontKeyOf(fam)) {
    if (typeof measureFor === 'function') return measureFor(fam, 'font-metrics') || baseMeasure;
    const { MeasureAPI } = require('../typography/measure-api');
    return new MeasureAPI({ ...settings, 'body-font': fam }, 'font-metrics');
  }
  return baseMeasure;
}

const TOC_SPREAD_MAX_PX = 24; // כמה רווח מותר להוסיף בין שני חלקים בתוכן

/** צבע הגדרה '#RRGGBB' → [r,g,b] בין 0 ל-1 (כמו שה-PDF והמסך קוראים אותו), או null. */
function colorOfSetting(hex) {
  return hex ? hexColorToRgb(hex) : null;
}

/** צבע של כותרת עליונה. שחור נשאר כפי שנכתב: הוא ברירת המחדל, ושני הפלטים מדפיסים אותו שחור ממילא. */
function headerColorOf(hex) {
  const rgb = colorOfSetting(hex);
  return rgb && rgb.some(Boolean) ? rgb : hex;
}

/**
 * הטבעת שורות תוכן-העניינים — כותרת מימין ותווית משמאל; **D-117:** מתחת לכל
 * הורה זורם זרם האינליין של תתי-הכותרות («כותרת – עמוד» מופרדות במקצוע 9pt,
 * נעטף כפסקה בפס 21px) — כמו "דוגמא לתוכן עניינים.pdf". רוחבי מילים ורווחים
 * **נמדדים פעם אחת** כאן (ההקרנה מקבלת מילים ממוקמות, לא טקסט למדידה).
 * פריסה אנכית טבעית: תיבת ההורה (H1=70/H2=60, כולל המרווח עד הזרם) + שורות
 * זרם (21px) + מרווח בלוק (49px) — משחזר את הייחוס ללא מתיחה. נשמר ב-page.tocLayout.
 */
function stampTocLayout(page, settings, measure, measureFor) {
  if (page.type !== 'toc-general' && page.type !== 'toc-detail') return false;
  const rows = (page.toc && page.toc.rows) || [];
  if (!rows.length) return false;
  if (page.toc.styled) return require('../decoration/toc-styles').stampStyledToc(page);
  const tpl = page.template;
  const imud = !!(tpl && tpl.imud);
  const layout = [];

  if (imud) {
    const first = page.toc.isFirst === true;
    const top = first ? TOC_FIRST_TOP : TOC_CONT_TOP;
    const bottom = TOC_STRETCH_BOTTOM;
    const geo = tocGeometry(settings), num = tocNumberStyle(settings);
    const prefix = page.type === 'toc-detail' ? 'dtoc' : 'gtoc';
    const levelOf = row => row.kind === 'group' ? Math.max(...row.items.map(it => it.level))
      : (row.level != null ? row.level : 3);
    // **C-09 / D-131:** גודל השורה מהרישום (toc-general/detail-level-N-size-pt) — לא מ-_imudRaw.
    const sizeOfLevel = level => {
      const regSize = Number(settings[`toc-${prefix === 'dtoc' ? 'detail' : 'general'}-level-${level}-size-pt`]);
      if (Number.isFinite(regSize) && regSize > 0) return regSize;
      return Number(SZ_CORE.tocLevel[level]) || 10.5;
    };
    // **Iteration-003 (legacy parity — גופן שורות ה-TOC):** כמו legacy-projector
    // §599 — גופן הרמה מההגדרות (heading-N-font; נפילה ל-raw f-gtoc-N, ואז
    // ל-fontFamily שהבונה קבע). הייחוס: רמה 1 ⇒ Lia Sgula, רמה 2 ⇒ AlphaBlack,
    // רמה 3+ ⇒ Alpha.
    // **D-11 (T-5):** מקור יחיד עם הבונה — tocLevelFamily (הגדרה נפרדת ← heading-N-font ← raw ← row).
    const familyOfLevel = (level, row) => tocLevelFamily(settings, prefix, level, row && row.fontFamily);
    // מודד לפי משפחה — דרך רישום המדידה פר-typeset (B-02)
    const famMeasureCache = new Map();
    const measureOf = (fam) => {
      if (!fam) return measure;
      if (!famMeasureCache.has(fam)) famMeasureCache.set(fam, measureOfFamily(measure, fam, settings, measureFor));
      return famMeasureCache.get(fam);
    };

    const makeWords = (text, sizePt, family) => {
      const m = measureOf(family);
      const fontKey = family ? familyFontKeyOf(family) : null;
      const words = String(text || '').split(/\s+/).filter(Boolean).map(word => ({
        text: scrubPUAText(word),
        w: m.measureTextWidth(scrubPUAText(word), sizePt, 0),
        ...(fontKey ? { fontKey } : {})
      }));
      return { words, spaceW: m.measureTextWidth(' ', sizePt, 0), fontKey };
    };

    // **D-117 — בניית שורות הזרם עם התוויות האמיתיות:** כל פריט «כותרת – עמוד»
    // בגודל/גופן הרמה שלו, מופרד במקצוע '|' ב-9pt; עטיפה בגבולות מילים על רוחב
    // הזרם. לכל שורה — מילים עם גודל/גופן פר-מילה + תיבות קישור פר-פריט
    // (מיקום אופקי מחושב כאן — אותה מתמטיקה כמו stampedRowLine ב-materialize).
    const streamW = Math.max(60, geo.streamX1 - GEO.TOC_NUM_X);
    /** מספר עמוד, בגופן ובצבע של המספרים (ריק = כמו השורה) */
    const numberWord = (text, sizePt, fam) => {
      const f = num.family || fam, key = f ? familyFontKeyOf(f) : null;
      return { text: scrubPUAText(text), w: measureOf(f).measureTextWidth(scrubPUAText(text), sizePt, 0), sizePt, ...(key ? { fontKey: key } : {}), ...(num.color ? { color: num.color } : {}) };
    };
    const alignedLines = (items, continues) => {
      const lines = flowStream(items, streamW, (it) => {
        const size = sizeOfLevel(it.level), fam = familyOfLevel(streamLevel(settings, prefix, it.level), null), m = measureOf(fam);
        const key = fam ? familyFontKeyOf(fam) : null;
        const word = (t, pt) => ({ text: t, w: m.measureTextWidth(t, pt, 0), sizePt: pt, ...(key ? { fontKey: key } : {}) });
        return {
          words: scrubPUAText(it.text || '').split(/\s+/).filter(Boolean).map((t) => word(t, size)),
          dash: word('-', size), pipe: word('|', TOC_STREAM_PIPE_PT), label: it.label ? numberWord(String(it.label), size, fam) : null,
          space: m.measureTextWidth(' ', size, 0), sizePt: size
        };
      });
      lines.forEach((ln, i) => { if (continues || i < lines.length - 1) justifyLine(ln, streamW); });
      return lines;
    };
    const buildStreamLines = (items, continues) => {
      const lines = geo.aligned ? alignedLines(items, continues) : [];
      let cur = null;
      const newLine = () => ({ words: [], spaceW: 0, sizePt: null, w: 0, items: [] });
      const addWord = (word, box) => {
        if (cur.words.length) cur.w += cur.spaceW;
        cur.words.push(word);
        cur.w += word.w;
        // **B-02 (CHECKLIST שלב 0, 30.11 — קישור ת״ע ברוחב אפס):** עד כאן פריט
        // שנשבר בין שורות החזיק אובייקט box יחיד משותף: במעבר לשורה הבאה
        // box.words התאפס וההפניה נשארה גם ב-items של השורה הקודמת ⇒ במעבר
        // תיבות-הקישור קיבלה השורה הראשונה x=∞/w=−∞ (40 קישורים מנוונים ב-PDF
        // אמיתי של mid_long) והפריט לא היה לחיץ בשתי שורותיו. כעת: בכל מעבר
        // שורה השורה הקודמת שומרת לעצמה רשומה נפרדת (המילים שנצברו עד שם,
        // אותו פריט ואותו targetPage), וה-box ממשיך ריק לשורה החדשה. מיקומי
        // המילים עצמם לא משתנים כלל (רק סדר הבנייה של תיבות הקישור).
        if (box && box.line !== cur) {
          if (box.line && box.words.length) {
            const carried = { it: box.it, words: box.words, line: box.line };
            const arr = box.line.items;
            const idx = arr.indexOf(box);
            if (idx >= 0) arr[idx] = carried;
          }
          box.line = cur;
          box.words = [];
          if (!cur.items.includes(box)) cur.items.push(box);
        }
        if (box) box.words.push(word);
      };
      for (const it of geo.aligned ? [] : items) {
        const size = sizeOfLevel(it.level);
        const fam = familyOfLevel(it.level, null);
        const m = measureOf(fam);
        const fontKey = fam ? familyFontKeyOf(fam) : null;
        const box = { it, words: [], line: null };
        const text = scrubPUAText(streamItemText(it));
        const words = String(text).split(/\s+/).filter(Boolean);
        if (cur && cur.words.length) {
          // מקצוע בין פריטים — 9pt כמו בייחוס
          addWord({ text: '|', w: m.measureTextWidth('|', TOC_STREAM_PIPE_PT, 0), sizePt: TOC_STREAM_PIPE_PT, ...(fontKey ? { fontKey } : {}) });
        }
        if (!cur) cur = newLine();
        if (!cur.spaceW) cur.spaceW = m.measureTextWidth(' ', size, 0);
        if (cur.sizePt == null) cur.sizePt = size;
        for (const word of words) {
          const wpx = m.measureTextWidth(word, size, 0);
          if (cur.words.length && cur.w + cur.spaceW + wpx > streamW) {
            lines.push(cur);
            cur = newLine();
            cur.spaceW = m.measureTextWidth(' ', size, 0);
            cur.sizePt = size;
          }
          addWord({ text: word, w: wpx, ...(size != null ? { sizePt: size } : {}), ...(fontKey ? { fontKey } : {}) }, box);
        }
      }
      if (cur && cur.words.length) lines.push(cur);
      // תיבות קישור פר-פריט: מיקום מילים מימין לשמאל (כמו stampedRowLine)
      for (const ln of lines) {
        let cursor = GEO.TOC_NUM_X + streamW;
        const wordX = new Map();
        for (const wd of ln.words) {
          cursor -= wd.w;
          wordX.set(wd, cursor);
          cursor -= ln.spaceW;
        }
        ln.itemBoxes = [];
        for (const box of ln.items) {
          if (!box.words.length) continue;
          let x0 = Infinity, x1 = -Infinity;
          box.words.forEach((wd, i2) => {
            const wx = wordX.get(wd);
            if (wx < x0) x0 = wx;
            if (wx + wd.w > x1) x1 = wx + wd.w;
          });
          ln.itemBoxes.push({ x: x0, w: x1 - x0, h: TOC_STREAM_PITCH, targetPage: box.it.targetPage != null ? box.it.targetPage : null });
        }
      }
      return lines;
    };

    // פריסה אנכית טבעית (D-117): תיבת ההורה + שורות זרם + מרווח בלוק
    let y = top;
    const blockAt = []; // תחילת כל חלק ברשימת השורות
    for (const row of rows) {
      blockAt.push(layout.length);
      const level = levelOf(row);
      const sizePt = sizeOfLevel(level);
      const family = familyOfLevel(level, row);
      const rightEdge = GEO.TOC_TITLE_X1 - (level - 1) * geo.stair;
      const labelW = 64;
      const x = GEO.TOC_NUM_X + labelW;
      const w = Math.max(40, rightEdge - x);
      const titleBase = (geo.rowH[level] != null ? geo.rowH[level]
        : sizePt * (96 / 72) * 1.3 + 8);
      const firstLineH = sizePt * (96 / 72) * 1.3 + 8;

      // המשך זרם מפוצל (D-117) — שורות זרם בלבד, בלי כותרת הורה
      if (row.kind === 'stream-cont') {
        const lines = buildStreamLines(row.items || [], row.continues);
        let ly = y;
        for (const ln of lines) {
          // **תיקון TOC-STREAM-LINK-Y (29.11, מאוחר):** תיבת הקישור פר-פריט חייבת
          // את ה-y של שורת הזרם שלה — buildStreamLines יודע רק x/w/h (ה-y
          // של השורה נקבע כאן). בלי זאת הקישור נולד בלי y ⇒ הקרנה שבורה
          // בכל היעדים (NaN ב-PDF — תיבות בגובה 0 בתחתית העמוד; top:NaNpx
          // ב-DOM/HTML).
          for (const ib of ln.itemBoxes) ib.y = ly;
          layout.push({
            x: GEO.TOC_NUM_X, y: ly, w: streamW, h: 26, words: ln.words, spaceW: ln.spaceW,
            align: 'right', kind: 'toc-stream', sizePt: ln.sizePt || sizePt, items: ln.itemBoxes
          });
          ly += TOC_STREAM_PITCH;
        }
        y = ly + geo.blockMargin;
        continue;
      }

      const items = row.kind === 'entry' ? (row.inlineItems || []) : (row.items || []);
      // **D-117 — קבוצה ללא הורה:** אין שורת כותרת — הזרם הוא התוכן כולו
      if (row.kind === 'group') {
        const lines = buildStreamLines(items);
        let ly = y;
        for (const ln of lines) {
          // **תיקון TOC-STREAM-LINK-Y (29.11, מאוחר):** כמו ב-stream-cont — הטבעת
          // ה-y של שורת הזרם בתיבות הקישור פר-פריט (בלי זאת: NaN בהקרנות).
          for (const ib of ln.itemBoxes) ib.y = ly;
          layout.push({
            x: GEO.TOC_NUM_X, y: ly, w: streamW, h: 26, words: ln.words, spaceW: ln.spaceW,
            align: 'right', kind: 'toc-stream', sizePt: ln.sizePt || sizePt, items: ln.itemBoxes
          });
          ly += TOC_STREAM_PITCH;
        }
        y = ly + geo.blockMargin;
        continue;
      }

      // שורת ההורה: כותרת מימין (תיבת רינדור firstLineH; ההתקדמות titleBase)
      const lineTexts = Array.isArray(row.wrapped) && row.wrapped.length ? row.wrapped.slice() : [row.text];
      let ly = y;
      lineTexts.forEach((lineText, li) => {
        const h = li === 0 ? firstLineH : TOC_STREAM_TITLE_PITCH;
        const measured = makeWords(lineText, sizePt, family);
        layout.push({
          x, y: ly, w, h, words: measured.words, spaceW: measured.spaceW,
          align: 'right', kind: 'toc-row', sizePt, fontKey: measured.fontKey,
          targetPage: row.targetPage != null ? row.targetPage : null
        });
        ly += h;
      });
      // תווית הגיליון של ההורה — עמודת המספר משמאל
      const labelText = [row.rowNum, row.label].filter(v => v != null && String(v) !== '').join(' ');
      if (labelText) {
        const labelSize = Number(SZ_CORE.tocNum) || 10.5;
        const measured = makeWords(labelText, labelSize, num.family || family);
        if (num.color) for (const wd of measured.words) wd.color = num.color;
        const inkW = measured.words.reduce((s, wd) => s + wd.w, 0) + Math.max(0, measured.words.length - 1) * measured.spaceW;
        layout.push({
          x: GEO.TOC_NUM_X, y, w: geo.aligned ? inkW : labelW - 8, h: firstLineH,
          words: measured.words, spaceW: measured.spaceW,
          align: geo.aligned ? 'right' : 'center', kind: 'toc-label', sizePt: labelSize, fontKey: measured.fontKey
        });
      }
      // **D-117 — הזרם:** מתחיל בתום תיבת ההורה (titleBase כולל את המרווח
      // שנמדד בייחוס בין הכותרת לשורת הזרם הראשונה)
      if (items.length) {
        let sy = y + titleBase + Math.max(0, lineTexts.length - 1) * TOC_STREAM_TITLE_PITCH;
        const lines = buildStreamLines(items, row.continues);
        for (const ln of lines) {
          // **תיקון TOC-STREAM-LINK-Y (29.11, מאוחר):** כמו ב-stream-cont/group —
          // הטבעת ה-y של שורת הזרם בתיבות הקישור פר-פריט (בלי זאת: NaN).
          for (const ib of ln.itemBoxes) ib.y = sy;
          layout.push({
            x: GEO.TOC_NUM_X, y: sy, w: streamW, h: 26, words: ln.words, spaceW: ln.spaceW,
            align: 'right', kind: 'toc-stream', sizePt: ln.sizePt || sizePt, items: ln.itemBoxes
          });
          sy += TOC_STREAM_PITCH;
        }
        y = sy + geo.blockMargin;
      } else {
        y = y + titleBase + Math.max(0, lineTexts.length - 1) * TOC_STREAM_TITLE_PITCH;
      }
    }
    // עמוד שאינו האחרון נגמר בתחתית: השארית מתחלקת בין החלקים
    if (geo.aligned && !page.toc.isLast && blockAt.length > 1) {
      const extra = Math.min(TOC_SPREAD_MAX_PX, Math.max(0, bottom - (y - geo.blockMargin)) / (blockAt.length - 1));
      layout.forEach((r, i) => {
        const dy = extra * (blockAt.filter((b) => b <= i).length - 1);
        r.y += dy;
        for (const ib of r.items || []) ib.y += dy;
      });
    }

    let title = null;
    if (first && String(page.toc.title || '').trim()) {
      // **Iteration-003 (legacy parity):** כותרת התוכן בגוף הטקסט (ToraBook
      // בייחוס, 17pt) — לא בגופן הרמה; ללא fontKey ⇒ /F1 בייצוא.
      // **D-11 (T-5):** הסגנון מהלוח (toc-title-font/size/bold); ברירת המחדל = היום.
      const ts = tocTitleStyle(settings, SZ_CORE.tocTitle);
      const titleSize = ts.sizePt;
      const measured = makeWords(page.toc.title, titleSize, ts.family);
      title = {
        x: GEO.COL_L_X, y: GEO.FLOW_TOP + 136, w: 552.3, h: 30,
        words: measured.words, spaceW: measured.spaceW, align: 'center',
        sizePt: titleSize, fontKey: measured.fontKey || null, bold: ts.bold, kind: 'toc-title'
      };
    }
    page.tocLayout = {
      schema: 'toc-layout-v3', rows: layout, title,
      firstTop: top, stretchBottom: bottom, pageWidth: tpl.width
    };
    return true;
  }

  // פרופיל DP הגנרי: רשומה = שורה; **D-117:** פריטי זרם (inlineItems/stream-cont)
  // מוצגים כשורות נפרדות — שימור תוכן מלא (אין השמטה בפרופיל הגנרי).
  const PT = 12;
  const spaceW = measure.measureTextWidth(' ', PT, 0);
  const wordsOf = text => String(text || '').split(/\s+/).filter(Boolean).map(w => ({
    text: w, w: measure.measureTextWidth(w, PT, 0)
  }));
  let yi = 0;
  const pushSimpleRow = (text, targetPage) => {
    layout.push({ kind: 'row', x: 18, y: 70 + yi * 24, w: tpl.width - 36, h: 22, words: wordsOf(text), spaceW,
      targetPage: targetPage != null ? targetPage : null });
    yi++;
  };
  for (const row of rows) {
    const y = 70 + yi * 24;
    if (row.kind === 'group') {
      let xi = 0;
      const items = [];
      for (const it of row.items || []) {
        const text = [it.text, it.label || ''].filter(Boolean).join(' ');
        items.push({ x: 18 + xi, y, w: 60, h: 22, words: wordsOf(text), spaceW,
          targetPage: it.targetPage != null ? it.targetPage : null });
        xi += 80;
      }
      layout.push({ kind: 'group', y, items });
      yi++;
    } else if (row.kind === 'entry' && Array.isArray(row.inlineItems) && row.inlineItems.length) {
      // **D-117 (DP):** ההורה ואחריו כל פריט זרם כשורה משלו — שימור תוכן
      pushSimpleRow([row.text, row.label || ''].filter(Boolean).join(' '), row.targetPage);
      for (const it of row.inlineItems) {
        pushSimpleRow([it.text, it.label || ''].filter(Boolean).join(' '), it.targetPage);
      }
    } else if (row.kind === 'stream-cont') {
      for (const it of row.items || []) {
        pushSimpleRow([it.text, it.label || ''].filter(Boolean).join(' '), it.targetPage);
      }
    } else {
      const text = [row.text, row.label || ''].filter(Boolean).join(' ');
      pushSimpleRow(text, row.targetPage);
    }
  }
  page.tocLayout = { schema: 'toc-layout-v1', rows: layout, pageWidth: tpl.width, sizePt: PT };
  return true;
}

/**
 * הטבעת תוכן עמודי השער — בלוקים, שבירת שורות ברוחב התיבה, פריסה אנכית
 * ('between' — פיזור שווה; 'center' — מחסנית ממורכזת; 'even' — רווח שווה מעל
 * כל מקטע ומתחת לאחרון, כמו במיקומים המכוילים של השער האחורי), גופן וצבע פר-בלוק.
 * אותה גיאומטריה שהייתה נבנית בהקרנה — כעת פעם אחת בהטבעה. נשמר ב-page.shaarLayout.
 */
function stampShaarLayout(page, settings, measure, measureFor) {
  if (!/^shaar-/.test(page.type)) return false;
  const model = buildShaarBlocks(page, settings, page._metadata);
  // **9b.5:** שער אחורי ללא מקטעים (אין ערכים — אין המצאה) הוא מצב לגיטימי
  // ומוחלט: החותמת נרשמת גם עם רשימת בלוקים ריקה — כך המקרינים יודעים שזו
  // ההחלטה הסופית ולא נפילת מדידה (materialize-fallback-shaar-stamp).
  if (!model) return false;
  // **Iteration-003 (parity משקל):** בפרופיל IMUD שורות השער מקבלות את המשפחה
  // המילולית כמפתח גופן — הייחוס מציג מהדורה/מחבר/המשך-כותרת-משנה ב-David
  // Libre רגיל (לא Bold). המדידה כבר מילולית (measureOfFamily) — כעת גם
  // הרינדר: תצוגה=ייצוא. ב-DP נשמרת המנהרה התפקידית (עיצוב RED המקורי).
  const imudProf = isImudProfile(settings);
  const shaarKeyOf = (fam) => (imudProf ? literalFamilyKeyOf(fam) : familyFontKeyOf(fam));
  const b = model.box;
  const tpl = page.template;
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
  // גובה כל בלוק: שבירת שורות לרוחב התיבה במדידת הגופן שלו + גובה שורה לפי הגודל.
  // **רוחבי המילים נצברים בהטבעה** — ההקרנה מקבלת מילים ממוקמות, לא טקסט למדידה.
  // **Iteration-003 (legacy parity):** פיץ' שורות שער = גודל×1.3 (כמו wrapGate
  // של המורשת) — לא 1.25.
  const buildBlocks = (scale) => model.blocks.map(bl0 => {
    const bl = scale === 1 || bl0.graphic ? bl0 : { ...bl0, sizePt: Math.round(bl0.sizePt * scale * 10) / 10 };
    // **Iteration-003 (היקף DP):** בלוק גרפי (כתר השער של פרופיל DP) — אין
    // טקסט למדידה; גובה קבוע כמו החוזה המקורי. ב-IMUD אין בלוקים גרפיים
    // (עיצוב השער בא מ-gate-design).
    if (bl.graphic) return { ...bl, lines: [], h: 24, fontKey: null, color: null, sizePt: bl.sizePt };
    const blFam = (bl.fontFamily != null && String(bl.fontFamily) !== '')
      ? String(bl.fontFamily)
      : (shaarFontOf(bl.cls, settings) || null);
    const blMeasure = measureOfFamily(measure, blFam, settings, measureFor);
    const words = String(bl.text || '').split(/\s+/).filter(Boolean);
    const spaceW = blMeasure.measureTextWidth(' ', bl.sizePt, 0);
    const lines = [];
    let cur = [], curW = 0;
    // מקף שעומד לבדו («חלק א - הלכות») אינו פותח שורה: הוא עובר לשורה הבאה יחד עם
    // המילה שלפניו (הכרעת מוטי, 18.12.2026). מילה שאינה מקף נשברת כמו קודם.
    const DASH_RE = settings['shaar-dash-keep'] === false ? /(?!)/ : /^[-\u2013\u2014\u05BE]$/;
    for (const w of words) {
      const ww = blMeasure.measureTextWidth(w, bl.sizePt, 0);
      const add = cur.length ? spaceW + ww : ww;
      if (cur.length && curW + add > boxW) {
        if (DASH_RE.test(w) && cur.length > 1) {
          const prev = cur.pop();
          lines.push(cur);
          cur = [prev, { text: w, w: ww }]; curW = prev.w + spaceW + ww;
        } else if (DASH_RE.test(w)) {
          cur.push({ text: w, w: ww }); curW += add; // מילה אחת ומקף: נשארים יחד, גם אם חורגים
        } else { lines.push(cur); cur = [{ text: w, w: ww }]; curW = ww; }
      } else { cur.push({ text: w, w: ww }); curW += add; }
    }
    if (cur.length) lines.push(cur);
    const lh = Math.max(12, Math.round((bl.sizePt * (96 / 72)) * 1.3));
    return { ...bl, lines, spaceW, h: lines.length * lh, fontKey: shaarKeyOf(blFam), color: shaarColorOf(bl.cls), sizePt: bl.sizePt };
  });
  const placeBlocks = (blocks) => {
  const placed = [];
  let y;
  if (model.mode === 'between') {
    const total = blocks.reduce((a2, b2) => a2 + b2.h, 0);
    const gaps = Math.max(0, blocks.length - 1);
    const gap = gaps ? Math.max(0, (boxH - total) / gaps) : 0;
    y = boxY;
    for (const bl of blocks) { placed.push({ ...bl, yTop: y }); y += bl.h + gap; }
  } else if (model.mode === 'center') {
    const total = blocks.reduce((a2, b2) => a2 + b2.h, 0);
    y = boxY + Math.max(0, (boxH - total) / 2);
    for (const bl of blocks) { placed.push({ ...bl, yTop: y }); y += bl.h; }
  } else if (model.mode === 'even') {
    const total = blocks.reduce((a2, b2) => a2 + b2.h, 0), parts = blocks.filter((bl) => !bl.joined).length;
    const gap = Math.max(0, (boxH - total) / (parts + 1));
    y = boxY;
    for (const bl of blocks) { if (!bl.joined) y += gap; placed.push({ ...bl, yTop: y }); y += bl.h; }
  } else {
    // **Iteration-003 (legacy parity — מיקומים קבועים):** כל בלוק נעוץ
    // ב-yTop המכויל שלו; בלוק עם followGap לא עולה מעל תחתית הקודם+המרווח
    // (עטיפת כותרת דוחפת את ההמשך — כמו ה-S6.3/S74 של המורשת).
    let prevBottom = -Infinity;
    let minY = Infinity, maxBottom = -Infinity;
    for (const bl of blocks) {
      const gap = Number.isFinite(bl.followGap) ? bl.followGap : 0;
      const yTop = Math.max(Number.isFinite(bl.yTop) ? bl.yTop : boxY, prevBottom + gap);
      placed.push({ ...bl, yTop });
      prevBottom = yTop + bl.h;
      if (yTop < minY) minY = yTop;
      if (yTop + bl.h > maxBottom) maxBottom = yTop + bl.h;
    }
    // **D-03 (גרירה אנכית של תיבת השער):** הפרש התיבה מברירת המחדל (shiftY)
    // מוסט לכל המיקומים המכוילים, בהצמדה לעמוד — הבלוק הראשון לא עולה מעל
    // ‏4px והאחרון לא יורד מתחתית העמוד. הגבהים כבר ידועים כאן; חישוב
    // דטרמיניסטי במעבר אחד. ברירת מחדל ⇒ shiftY=0 ⇒ זהה-ביטים להיום.
    const shiftY = Number.isFinite(b.shiftY) ? b.shiftY : 0;
    if (shiftY !== 0 && placed.length) {
      let shift = shiftY;
      if (shift > 0) shift = Math.min(shift, Math.max(0, tpl.height - 4 - maxBottom));
      else shift = Math.max(shift, Math.min(0, 4 - minY));
      if (shift !== 0) for (const bl of placed) bl.yTop += shift;
    }
  }
  return placed;
  };
  // טקסט שגולש מתחת לתיבה (למשל שם חלק ארוך מאוד) מוקטן כולו באותו יחס עד שייכנס
  // (הכרעת מוטי, 18.12.2026). שער שנכנס לתיבה אינו משתנה.
  const bottomOf = (pl) => pl.reduce((m, bl) => Math.max(m, bl.yTop + bl.h), -Infinity);
  let scale = 1;
  let placed = placeBlocks(buildBlocks(scale));
  while (placed.length && bottomOf(placed) > boxY + boxH + 0.5 && scale > 0.3) {
    scale = Math.round(scale * 0.92 * 1000) / 1000;
    placed = placeBlocks(buildBlocks(scale));
  }
  page.shaarLayout = { schema: 'shaar-layout-v1', box: { x: boxX, y: boxY, w: boxW, h: boxH }, blocks: placed };
  return true;
}

/** הרווח הקטן ביותר בין שני חלקים של הכותרת העליונה כשכותרת ארוכה מתקצרת, ביחס לגודל האות הקטן שבהם. */
const HEADER_MIN_GAP_EM = 1;
/** הסיומת של כותרת עליונה שקוצרה, לפי header-long-title. */
const HEADER_SHORT_TAIL = { dots: '...', vechu: ' וכו\u05F3' };
/** מילה שאינה יכולה לסיים כותרת שקוצרה («…של וכו׳»). */
const HEADER_WEAK_END = /^ו?(?:של|את|על|אל|עם|או|כי|אם|מן|בין|כל|לפי|אצל|גם|ש?לא|בלא|בלי|אשר|כמו)$/;
const openBracket = (t) => (t.match(/[(\[{]/g) || []).length > (t.match(/[)\]}]/g) || []).length;

/**
 * **header-long-title:** כותרת (h1/h2) בכותרת העליונה שנוגעת בחלק אחר, או שיוצאת משטח
 * הטקסט, מתקצרת מילה אחר מילה ומקבלת סיומת. בכל צעד מתקצרת הרחבה ביותר מבין החריגות.
 * הגבול של חלק הוא שטח הטקסט, חוץ מקצה שאינו זז כשהחלק מתקצר (חלק שמוצמד לקצה העמוד).
 * אין חותכים בתוך ביטוי (noBreakAfter), אחרי מילת יחס או בתוך סוגריים, ונשארת לפחות
 * מילה אחת. שם הספר, מספר העמוד וטווחים אינם מתקצרים. הרוחב החדש נמדד באותה מדידה
 * של החלק, וה-x נגזר ממנו ב-materialize כרגיל.
 */
function shortenLongHeaderTitles(stamped, slots, measures, page, imudHdr, tail) {
  const tplW = page.template.width;
  const cols = page.template.columns || [];
  const areaL = cols.length ? Math.min(...cols.map((c) => c.x)) : 0;
  const areaR = cols.length ? Math.max(...cols.map((c) => c.x + c.w)) : tplW;
  const pctOf = (pos) => page.header.slots[pos] && page.header.slots[pos].widthPct;
  const span = (s, w = s.w) => { const x = headerSlotX({ ...s, w }, tplW, imudHdr, pctOf(s.pos)); return [x, x + w]; };
  const limit = stamped.map((s) => { const [a, b] = span(s, 1); return [Math.min(areaL, a) - 1, Math.max(areaR, b) + 1]; });
  const words = stamped.map((s) => s.text.split(/\s+/).filter(Boolean));
  const kept = words.map((w) => w.length);
  const isTitle = (i) => slots[i].source === 'h1' || slots[i].source === 'h2';
  for (;;) {
    let pick = -1;
    const want = (i) => { if (isTitle(i) && kept[i] > 1 && (pick < 0 || stamped[i].w > stamped[pick].w)) pick = i; };
    for (let i = 0; i < stamped.length; i++) {
      const a = span(stamped[i]);
      if (a[0] < limit[i][0] || a[1] > limit[i][1]) want(i);
      for (let j = i + 1; j < stamped.length; j++) {
        const b = span(stamped[j]);
        const gap = Math.max(a[0], b[0]) - Math.min(a[1], b[1]); // שלילי = חפיפה
        if (gap < HEADER_MIN_GAP_EM * Math.min(stamped[i].sizePt, stamped[j].sizePt) * (96 / 72)) { want(i); want(j); }
      }
    }
    if (pick < 0) return;
    const w = words[pick];
    let n = kept[pick] - 1;
    while (n > 1 && (noBreakAfter(w[n - 1], w[n]) || HEADER_WEAK_END.test(w[n - 1].replace(/[.,;:]+$/, '')) || openBracket(w.slice(0, n).join(' ')))) n--;
    kept[pick] = n;
    const text = w.slice(0, n).join(' ').replace(/[\s.,;:!?\-\u05BE\u2013\u2014(\[{]+$/, '') + tail;
    stamped[pick].text = text;
    stamped[pick].w = Math.max(1, Math.round(measures[pick].measureTextWidth(text, stamped[pick].sizePt)));
  }
}

/**
 * הטבעת רוחבי סלוטי הכותרת העליונה — מדידה אחת ב-9pt בגופן הסלוט; ה-x נגזר
 * מה-pos (טהור). נשמר ב-page.headerSlotGeo.
 */
function stampHeaderSlots(page, settings, measure, measureFor) {
  if (!page.header || !page.header.slots) return false;
  const slots = ['right', 'center', 'left']
    .map(pos => ({ pos, ...page.header.slots[pos] }))
    .filter(s => s && s.text);
  if (!slots.length) return false;
  const geo = headerGeometry(page);
  // **RC-HDR2-20261127:** עוגן הבסיס בפרופיל IMUD — GEO.HEADER_BASELINE (71.9px),
  // מעל קו המפריד (82.67px) כמו בייחוס. משוחזר לאחר ש-RC-HDR הקודם הסירו בטעות.
  const imudHdr = isImudProfile(settings);
  let hdrAnchor = null;
  if (imudHdr) {
    const { GEO } = require('../core/imud-geometry');
    hdrAnchor = GEO.HEADER_BASELINE;
  }
  const slotMeasures = [];
  const stamped = slots.map(s => {
    const t = scrubPUAText(String(s.text || ''));
    const sKey = familyFontKeyOf(s.font);
    const sMeasure = (sKey && sKey !== 'heading' && sKey !== 'fnbody' && sKey !== 'margin' && sKey !== 'window')
      ? measureOfFamily(measure, s.font, settings, measureFor) : measure;
    slotMeasures.push(sMeasure);
    // **Iteration-003 (legacy parity):** מדידה ורישום בגודל האמיתי של הסלוט
    // מההגדרות (15pt צדדים / 11pt מרכז — כמו הייחוס) — עד כאן 9pt קבוע
    // גם לרינדור, והכותרת הודפסה זעירה.
    const slotSize = Number(s.sizePt) > 0 ? Number(s.sizePt) : 9;
    const w = Math.max(1, Math.round(sMeasure.measureTextWidth(t, slotSize)));
    // **D-120 (30.11 — הכרעת משתמש #3: 4 מצבי יישור לכותרות העליונות):**
    // פענוח 'mirror' ליישור אפקטיבי לפי צד הסלוט — מקור יחיד בחותמת:
    // סלוט ימין⇒שמאל, סלוט שמאל⇒ימין, מרכז⇒מרכז. שאר הערכים עוברים כמו
    // שהם; ה-x לפי היישור האפקטיבי נקבע ב-materialize (תיבת הסלוט =
    // עוגן ± header-{side}-{pos}-width-pct). ברירת המחדל 'center' זהה-ביטים
    // למצב שקדם להגדרה.
    const alignEffective = s.align === 'mirror'
      ? (s.pos === 'right' ? 'left' : s.pos === 'left' ? 'right' : 'center')
      : (s.align === 'right' || s.align === 'left' ? s.align : 'center');
    // **RC-HDR2-20261127 (היפוך RC-HDR):** הכותרת העליונה חייבת להיות **מעל**
    // קו המפריד (hdr-rule ב-y=82.67 — decoration/gate-design) כמו בייחוס
    // (old-engine: פס גליפים 42.56–57.56pt ⇒ בסיס 71.9px = GEO.HEADER_BASELINE).
    // RC-HDR הקודם טעה והוריד את הכותרת מתחת לקו "כדי להתאים ל-DOM" — ה-DOM
    // הוא שהיה שגוי (ספאנים בטופ 89.2px), והתיקון חל עליו (pagemodel-dom-renderer).
    // ascentEm נשמר פר-סלוט — ה-DOM זקוק לו לחישוב top=baseline−ascent×size.
    const sizePx = slotSize * (96 / 72);
    let ascentEm = 0.75;
    try {
      if (sMeasure && typeof sMeasure.ascentEm === 'function') {
        const v = Number(sMeasure.ascentEm());
        if (Number.isFinite(v) && v > 0) ascentEm = v;
      }
    } catch (e) { /* נפילה מכוילת 0.75em */ }
    return { pos: s.pos, align: alignEffective, alignRaw: s.align, text: t, w, sizePt: slotSize, ascentEm,
      ...(hdrAnchor != null ? { baselineY: hdrAnchor } : {}),
      ...(sKey ? { fontKey: sKey } : {}), ...(s.color ? { color: headerColorOf(s.color) } : {}) };
  });
  // **RC-HDR2-20261127:** בסיס הכותרת בפרופיל IMUD = GEO.HEADER_BASELINE (71.9px —
  // מעל קו המפריד ב-82.67px, כמו הייחוס) — גם פר-סלוט (מקור יחיד ל-DOM ול-PDF)
  // וגם ברמת ה-header (לנפילת materialize/pdf-writer — כמו שהיה טרום RC-HDR).
  // בפרופיל DP אין עוגן — הנוסחאות הגנריות נשארות נפילה בלבד (התנהגות טרום-RC-HDR).
  const shortTail = HEADER_SHORT_TAIL[settings['header-long-title']];
  if (shortTail) shortenLongHeaderTitles(stamped, slots, slotMeasures, page, imudHdr, shortTail);
  page.headerSlotGeo = { schema: 'header-slots-v1', y: geo.y,
    ...(hdrAnchor != null ? { baselineY: hdrAnchor } : {}), slots: stamped };
  return true;
}

/**
 * הטבעת גיאומטריית הגיליון — folioGeometry (מקור יחיד) נקרא פעם אחת בגופן
 * הגיליון מההגדרות. נשמר ב-page.folioGeo.
 */
function stampFolioGeometry(page, settings, measure, measureFor) {
  if (!page.folioDisplay) return false;
  const fam = settings['page-num-font'] || '';
  const folioMeasure = (fam && familyFontKeyOf(fam)) ? measureOfFamily(measure, fam, settings, measureFor) : measure;
  const geo = folioGeometry(page, settings, folioMeasure);
  if (!geo) return false;
  // **Iteration-006 (F5/RC-F5a — עוגן העמודון בפרופיל IMUD):** הנוסחה הגנרית
  // (bottom:25px מה-CSS) הנמיכה את הגיליון ב-36.8px מהייחוס (נמדד ב-PDF:
  // y=818.8 מול 791.2). העוגן המכויל = GEO.FOLIO_BASELINE (1054.5px —
  // «עמודון: y0=783.82pt בייחוס»; עם 11pt גיליון: glyph-top=791.2pt במדויק) —
  // כמו HEADER_BASELINE לכותרת העליונה. ההיסט מוחל על y ו-baselineY כאחד.
  const imudFolio = isImudProfile(settings);
  if (imudFolio && geo.baselineY != null) {
    const { GEO } = require('../core/imud-geometry');
    const dy = GEO.FOLIO_BASELINE - geo.baselineY;
    if (Number.isFinite(dy) && dy !== 0) { geo.y += dy; geo.baselineY += dy; }
  }
  const key = (fam && familyFontKeyOf(fam)) || null;
  const color = colorOfSetting(settings['page-num-color']);
  page.folioGeo = { ...geo, ...(key ? { fontKey: key } : {}), ...(color ? { color } : {}) };
  return true;
}

/**
 * הטבעת חלוקת נתיבי מרזב ההערות — אותה חלוקה שהתקציב קבע (assignFootnoteLanes —
 * מקור-אמת אחד) מוטבעת פעם אחת; ההקרנה וה-DOM צורכים ואינם מחלקים שוב.
 * נשמר ב-page.footnoteLanes.
 */
function stampFootnoteLanes(page, settings) {
  if (!(page.footnotes && page.footnotes.length)) return false;
  const { lanes } = assignFootnoteLanes(page.footnotes);
  page.footnoteLanes = { schema: 'fn-lanes-v1', lanes: lanes.map(lane => lane.slice()) };
  const groups = seriesGroups(page.footnotes, settings); // שתי מערכות הערות — חלוקה לכל אחת, באינדקסים של העמוד
  if (groups.length > 1) {
    const at = new Map(page.footnotes.map((n, i) => [n, i]));
    page.footnoteLanes.groups = groups.map((g) => assignFootnoteLanes(g).lanes.map((lane) => lane.map((i) => at.get(g[i]))));
  }
  return true;
}

/**
 * **שלב 8 ביקורת §3.2 (סגירת נקב):** הטבעת כותרת עמוד הערות-הסיום — עד כאן
 * ההקרנה סינתזה אותה בעצמה (fakeLine — מדידה בזמן materialization), כך שבמסמכים
 * עם note-placement-mode=endnotes היה מדידה שנייה במסלול הייצור. כאן היא
 * נמדדת פעם אחת בהטבעה: מילים {text,w} + רוחב רווח + גודל/מפתח גופן/צבע.
 * נשמר ב-page.endnoteTitleGeo.
 */
function stampEndnoteHeading(page, settings, measure, measureFor) {
  if (page.type !== 'endnotes' || !page.heading) return false;
  const tpl = page.template;
  const bodyPt = settings['body-font-size-pt'];
  const sizePt = bodyPt * 1.2; // כמו projectEndnotePage (h2, 1.2× הגוף)
  const fam = settings['endnote-title-font'] || '';
  const m = (fam && familyFontKeyOf(fam)) ? measureOfFamily(measure, fam, settings, measureFor) : measure;
  const t = scrubPUAText(String(page.heading));
  const words = t.split(/\s+/).filter(Boolean).map(w => ({ text: w, w: m.measureTextWidth(w, sizePt, 0) }));
  const spaceW = m.measureTextWidth(' ', sizePt, 0);
  const bandH = (page.titleBandPx && page.titleBandPx > 16) ? page.titleBandPx - 16 : Math.max(12, Math.round(sizePt * (96 / 72) * 1.34));
  page.endnoteTitleGeo = {
    schema: 'endnote-title-v1',
    x: Math.min(...tpl.columns.map(c => c.x)),
    w: Math.max(...tpl.columns.map(c => c.x + c.w)) - Math.min(...tpl.columns.map(c => c.x)),
    y: tpl.contentBox.top + 8, h: bandH, words, spaceW, sizePt,
    fontKey: fam && familyFontKeyOf(fam) ? familyFontKeyOf(fam) : 'heading'
  };
  return true;
}

/**
 * ההטבעה המלאה — נקראת מה-pipeline אחרי סיום ההצבות ולפני בניית ה-PageModel.
 * @param {Array} pages — עמודי התוצר הסופיים
 * @param {object} settings — הגדרות ממוזגות
 * @param {object} measure — MeasureAPI פעיל
 * @returns {{stamped: Object<string, number>, pagesStamped: number}}
 */
/**
 * **Iteration-003 (legacy parity — פס הסימן):** כמו bands.push(kind:'h2-siman')
 * של המורשת (§1341): בכל עמוד פתיחת-סימן נחתם פס "סימן <גימטריה>" מעל כותרת
 * ה-H2 (עוגן מכויל 307.88px, 20pt, גופן f-siman). המונה מתאפס בכל חלק
 * (h2-reset-siman של המקור, ברירת מחדל true). המילים נמדדות כאן פעם אחת.
 */
/**
 * מספר ה«סימן» האוטומטי של כל עמוד — מקור יחיד לפס הסימן ולכותרת העליונה.
 * @returns {Array<{before:number, num:number}>|null} — num=0: אין פס בעמוד; null: אין סימנים אוטומטיים
 */
function simanOfPages(pages, settings, simanStart = 0) {
  const s = settings || {};
  if (!isImudProfile(settings) || s['siman-enabled'] === false || s['siman-enabled'] === 'false') return null;
  const resetSiman = s['siman-reset-on-part'] !== false && s['siman-reset-on-part'] !== 'false';
  let n = simanStart;
  return pages.map((page) => {
    const before = n;
    // איפוס רק בשער של חלק (H1); שער משנה של רמה אחרת (D-07, _gateLevel≥2) אינו מאפס.
    if (page.type === 'shaar-sub') { if (resetSiman && !(page._gateLevel >= 2)) n = 0; return { before, num: 0 }; }
    const lines = page.type === 'sign-open' && page.spanning && page.spanning.lines;
    if (!lines || !lines.some((ln) => ln.kind === 'heading' && ln.level === 2)) return { before, num: 0 };
    return { before, num: ++n };
  });
}

function stampSimanBands(pages, settings, measure, stamped, measureFor, simanStart = 0) {
  // **היקף:** פרופיל IMUD בלבד — פס הסימן הוא חוזה המקור (h2-auto-siman);
  // ב-DP אין פסי סימן והחותמת אינה רצה.
  const simans = simanOfPages(pages, settings, simanStart);
  if (!simans) return 0;
  // **D-09 (H-2):** מפתחות רשומים (siman-*) — לא _imudRaw. ברירות המחדל = ערכי המקור.
  const s = settings || {};
  const { toBareGematria } = require('../decoration/folio');
  const simanSize = Number(s['siman-size-pt']) > 0 ? Number(s['siman-size-pt']) : (Number(SZ_CORE.siman) || 20);
  const stack = String(s['siman-font'] || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  const fam = stack || 'AlphaBlack';
  const famMeasure = measureOfFamily(measure, fam, settings, measureFor);
  const simanOrn = simanOrnamentSpec(settings); // D-152 (null בברירת המחדל)
  const simanOrnRejected = [];
  const { pushOrnament } = simanOrn ? require('../decoration/ornament-plan') : {};
  const fontKey = familyFontKeyOf(fam);
  let placed = 0;
  for (const [pi, page] of pages.entries()) {
    page._simanBefore = simans[pi].before;
    if (!simans[pi].num) continue;
    const text = 'סימן ' + toBareGematria(simans[pi].num);
    const words = text.split(/\s+/).filter(Boolean).map(word => ({
      text: scrubPUAText(word),
      w: famMeasure.measureTextWidth(scrubPUAText(word), simanSize, 0)
    }));
    // **G3/RC-3 (i004) — עוגן דואלי כמו המורשת (S4.19):** פתיחה שהמקטע שלה נפתח
    // בכותרת רוחבית (h3-span — מסומן על-ידי המתכנן ב-_h2SpanExempt) מרימה את
    // פס הסימן ל-284.9px; פתיחה רגילה — 307.88px. עד כאן עוגן קבוע 307.88 —
    // נמדד ב-PDF הייחוס: 69/88 פתיחות ב-226.1pt (עם-span) מול 13 ב-243.3 (רגילות).
    page.simanBand = {
      y: page._h2SpanExempt ? H2_SIMAN_Y_SPAN : H2_SIMAN_Y, h: 36, sizePt: simanSize, fontKey,
      words, spaceW: famMeasure.measureTextWidth(' ', simanSize, 0)
    };
    // **D-09 / D-152:** עיטור נפרד ל«סימן» — מעל / משני הצדדים / מעל ומתחת. המידות
    // וההזזה ממקור יחיד (simanOrnamentSpec); «מתחת» כבר הוריד את הכותרת ואת הטורים.
    if (simanOrn) {
      const sb = page.simanBand;
      const cols = (page.template && page.template.columns) || [];
      const x0 = Math.min(...cols.map(c => c.x)), x1 = Math.max(...cols.map(c => c.x + c.w));
      const cx = (x0 + x1) / 2;
      const textW = sb.words.reduce((a, w) => a + w.w, 0) + sb.spaceW * Math.max(0, sb.words.length - 1);
      const decl = { semantic: 'beside-heading', relativeTo: 'heading', reservationMode: simanOrn.shiftPx ? 'row-padding' : 'overlay', reservedPx: simanOrn.shiftPx, reservationWhere: simanOrn.shiftPx ? 'template.h2TopOffset' : null };
      const push = (slot, x, y, w, h) => pushOrnament(page, { kind: 'siman-ornament', slot, kindStyle: simanOrn.kind, x: Math.round(x), y: Math.round(y), w, h }, simanOrnRejected, page.index, settings, {}, { ...decl, naturalW: w, naturalH: h });
      if (!page.decorations) page.decorations = [];
      if (simanOrn.pos === 'above' || simanOrn.pos === 'above-below') push('siman-top', cx - simanOrn.w / 2, sb.y - simanOrn.gap - simanOrn.h, simanOrn.w, simanOrn.h);
      if (simanOrn.pos === 'above-below') push('siman-bottom', cx - simanOrn.w / 2, sb.y + sb.h + simanOrn.gap, simanOrn.w, simanOrn.h);
      if (simanOrn.pos === 'sides') {
        const yy = sb.y + (sb.h - simanOrn.sideH) / 2;
        push('siman-side-right', cx + textW / 2 + simanOrn.gap * 3, yy, simanOrn.sideW, simanOrn.sideH);
        push('siman-side-left', cx - textW / 2 - simanOrn.gap * 3 - simanOrn.sideW, yy, simanOrn.sideW, simanOrn.sideH);
      }
    }
    placed++;
  }
  if (stamped) stamped.siman = placed;
  return placed;
}

// **W-8 (29.11, REQ-ORN-08) — רקעי עמודים במנוע המאוחד:** תכנון הרקעים
// (מחלקת-עמוד + inset מ"מ + תמונה/טקסטורה) נעשה כאן — באותו SSOT של המורשת
// (planBackground מ-page-decorations) — אך מוטבע כחוזה עיטור גיאומטרי מלא
// (x/y/w/h + zOrder שלילי) ב-page.decorations, כך ששלושת ההקרנות
// (DOM חי / HTML עצמאי / PDF) צורכות את אותה החלטה מה-PageModel בלבד.
// ההפניות נפתרות כאן פעם אחת (asset-registry — רשום גם ב-Worker): הפניית
// imud:<collection>:<id> הופכת ל-data-URI בזמן התכנון; data:/URL עוברים כמו שהם.
// שערי הספר (shaar-main/sub/back) אינם מקבלים רקע-עמוד — להם מנגנון העיצובים
// שלהם (parity עם הענף ה-default של planDecorations במורשת).
const { planBackground } = require('../decoration/page-decorations');
const { resolveAssetRef } = require('../decoration/asset-registry');

function stampPageBackgrounds(pages, settings) {
  const { planBackground, backgroundRoleForPage, planRoleBackground } = require('../decoration/page-decorations');
  let placed = 0;
  // **D-13:** גבולות רצף עמודי תוכן-העניינים (ראשון/אחרון) — לתפקידי הרקע
  let firstToc = -1, lastToc = -1;
  for (let i = 0; i < pages.length; i++) {
    if (pages[i] && /^toc-/.test(pages[i].type || '') && !(pages[i].toc && pages[i].toc.index)) { if (firstToc < 0) firstToc = i; lastToc = i; }
  }
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (!page || !page.template) continue;
    if (page.type === 'shaar-main' || page.type === 'shaar-sub' || page.type === 'shaar-back') continue;
    const fresh = [];
    // (א) **הרקע הוותיק (W-8, REQ-ORN-08)** — מחלקת עמוד אחת (background-page-type);
    // ללא שינוי התנהגות: ריק בברירות המחדל ⇒ כלום.
    const bg = planBackground(page, settings); // SSOT: התאמת מחלקה + inset (מ"מ→px)
    if (bg) {
      const tpl = page.template;
      const inset = Math.max(0, Math.round(bg.insetPx));
      const w = Math.max(1, tpl.width - inset * 2);
      const h = Math.max(1, tpl.height - inset * 2);
      const mk = (slot, zOrder, ref) => {
        const resolved = resolveAssetRef(ref);
        return {
          slot, kind: slot,
          x: inset, y: inset, w, h,
          image: (resolved && resolved.uri) || ref, // imud:←data-URI; ערך קיים כמו שהוא
          zOrder, // שלילי — מתחת לכל דיו אחר (גם ב-DOM וגם: רסטרים נצבעים ראשונים ב-PDF)
          source: 'page-background'
        };
      };
      if (bg.image) fresh.push(mk('page-background', -12, bg.image));
      if (bg.texture) fresh.push(mk('page-texture', -11, bg.texture)); // הטקסטורה מעל התמונה
    }
    // (ב) **D-13 (G-4):** רקע לפי תפקיד העמוד — 6 תפקידים × 4 מצבים. ברירת
    // המחדל none בכולם ⇒ ללא שינוי פלט. color: דיו rect אחיד (הצבע מעורבב
    // מעל לבן בתכנון — תצוגה=PDF מבנית); texture/image: דיו תמונה עם
    // אטימות+התאמה (tile/fill) — ההרכבה ב-PDF וה-DOM שווי-ערך מעל לבן.
    const role = backgroundRoleForPage(page, i, firstToc, lastToc);
    const rbg = role ? planRoleBackground(role, settings) : null;
    if (rbg) {
      const W = page.template.width, H = page.template.height;
      if (rbg.mode === 'color') {
        fresh.push({
          slot: `page-bg-${role}`, kind: 'page-bg-color',
          x: 0, y: 0, w: W, h: H, zOrder: -12,
          ink: { type: 'rect', color: rbg.color }, source: 'page-background'
        });
      } else {
        fresh.push({
          slot: `page-bg-${role}`, kind: 'page-bg-image',
          x: 0, y: 0, w: W, h: H, image: rbg.image, zOrder: -12,
          ink: { type: 'image', uri: rbg.image, opacity: rbg.opacity, fit: rbg.fit },
          source: 'page-background'
        });
      }
    }
    if (fresh.length) {
      page.decorations = Array.isArray(page.decorations) ? page.decorations : [];
      page.decorations.unshift(...fresh); // ראשונים במערך = סדר ציור עקבי בהקרנות
      placed += fresh.length;
    }
  }
  return placed;
}

function stampStructuralGeometry(pages, settings, measure, opts) {
  const stamped = { toc: 0, shaar: 0, header: 0, folio: 0, lanes: 0, endnoteTitle: 0, gateDesign: 0, siman: 0, pageBackground: 0 };
  const measureFor = (opts && typeof opts.measureFor === 'function')
    ? opts.measureFor
    : createMeasureRegistry(settings);
  const { planGateDesign } = require('../decoration/gate-design');
  // **W-8:** רקעי העמודים מוטבעים ראשונים — לפני כל עיטור אחר — כך שהם גם
  // ראשונים ברשימת העיטורים של כל עמוד (סדר ההמערך = סדר הציור בהקרנות;
  // ה-zOrder השלילי מבטיח את השכבה גם מול עיטורים ללא zOrder).
  stamped.pageBackground = stampPageBackgrounds(pages, settings);
  stampSimanBands(pages, settings, measure, stamped, measureFor, (opts && opts.simanStart) || 0);
  for (const page of pages) {
    if (stampTocLayout(page, settings, measure, measureFor)) stamped.toc++;
    if (stampShaarLayout(page, settings, measure, measureFor)) stamped.shaar++;
    // **Iteration-003 (legacy parity):** עיצוב השערים המכויל + כלל הכותרת —
    // אחרי חותמת השער (עוגן הגל נקרא ממנה) ואחרי buildHeader של ה-pipeline
    // (הכלל מתנה בקיום סלוטים). overlay גיאומטרי נייטרלי בלבד.
    const gateDeco = planGateDesign(page, settings);
    if (gateDeco.length) {
      page.decorations = Array.isArray(page.decorations) ? page.decorations : [];
      page.decorations.push(...gateDeco);
      stamped.gateDesign += gateDeco.length;
    }
    if (stampHeaderSlots(page, settings, measure, measureFor)) stamped.header++;
    if (stampFolioGeometry(page, settings, measure, measureFor)) stamped.folio++;
    if (stampFootnoteLanes(page, settings)) stamped.lanes++;
    if (stampEndnoteHeading(page, settings, measure, measureFor)) stamped.endnoteTitle++;
  }
  return { stamped, pagesStamped: pages.length };
}

module.exports = {
  stampStructuralGeometry, stampPageBackgrounds, simanOfPages,
  stampTocLayout, stampShaarLayout, stampHeaderSlots, stampFolioGeometry, stampFootnoteLanes, stampEndnoteHeading
};
