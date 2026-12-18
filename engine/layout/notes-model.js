// src/engine/layout/notes-model.js — שלב 6 פרוסה 2: מודל הערות מאוחד (חוזה מקור/עוגן + מדידה קנונית)
'use strict';
const { fnMarkerListSizePt } = require('../typography/note-marker-style'); // D-02 (N-6)
const { isImudProfile } = require('./page-templates'); // **C-09 / D-131:** מקור יחיד לפרופיל (במקום בדיקת _layout-profile/_imudRaw)

/**
 * **חוזה ההערות האחיד (הוראת שלב 6 §§7-10):** כל סוגי ההערות — שוליים (מרזב),
 * צד (שוליים חיצוניים), סיום (עמודי הערות), המשכים מפיצול והערות מועברות — חולקים
 * אותו מודל מקור/עוגן ואותה חותמת מדידה. העיקרון:
 *
 *   מקור תוכן אחד → עוגן אחד → מדידה אחת (לפי הקשר יעד) → תקציב/הצבה/הקרנה
 *   מאותה חותמת → PagePlan → מקרינים טהורים.
 *
 * **זהות ושרשור (§7):** לכל הערה יש `noteId` יציב (kind|sourceId|noteIndex),
 * `sourceId` (הטוקן שבבעלותו טקסט ההערה), `anchorId` (עוגן הגוף), ומדיניות
 * מספור/פיצול/המשך. המשך מפיצול הוא רשומה משלו עם `continuationOf` = noteId
 * המקור ו-`wordRange` — טווח המילים המדויק שלו במקור: מילה לא נעלמת, לא מוכפלת
 * ולא נסדרת מחדש.
 *
 * **מדידה קנונית (§§9-10):** החותמת (`noteRows/noteWords/markerW/markerGlyphW/
 * contMarkW/spaceW/lineH/heightPx/linesCount/stampCtx`) נוצרת פעם אחת לכל
 * (הערה, הקשר יעד) — ההקשר קובא את הרוחב, הגודל, הפיץ' והפקטור. מרגע ההטבעה
 * התקציב, ההצבה ושני המקרינים קוראים את החותמת ואינם מודדים שוב. המקרינים
 * שאוחזים הערה בלי חותמת מפיקים diagnostic מפורש — ולא מדידה חלופית שקטה.
 *
 * דטרמיניזם: פונקציות טהורות של (טקסט, הגדרות, מדידה); אין תאריך/אקראיות.
 */

/**
 * **פרופילי רוחב הגופן (SSOT של מודל ההערות):** עד כאן הועתקה הטבלה בשלושה
 * אתרים (footnote-budget, endnote-pages, side-notes). כעת היא חיה כאן —
 * והמודולים ההם מייצאים אותה הלאה לצרכנים הקיימים (בלי שבירת חוזה).
 * הפקטור מתקן את טבלת impl A בלבד; ב-impl B (font-metrics — ייצוא PDF)
 * המטריקות מדויקות והכפלה מנפחת (S70/R7-M4) — measureContextFor מכבה אותו שם.
 */
const { SZ_CORE } = require('../core/imud-geometry');
// **P1 (D-107ג — תמונות בהערות שוליים תחתונות):** הפרסר הקנוני של ה-marker —
// אותה הגדרת תחביר כמו בגוף (אין מנוע/פרסר שני).
const { parseImagePayload } = require('../parser/inline-content');
const { noBreakAfter } = require('../line/breaks');
const NOTE_FONT_FACTORS = { 'David HB': 1.06, 'David': 1.04, 'Narkisim': 1.10, 'Nachlieli': 0.96, 'Alef': 1.02, 'Rubin': 1.05 };
const SIDE_NOTE_FONT_FACTORS = { 'David HB': 1.06, 'David': 1.04, 'Narkisim': 1.10, 'Nachlieli': 0.96, 'Alef': 1.02, 'Rubin': 1.05 };

/** סוגי ההערות במודל המאוחד. */
const NOTE_KINDS = Object.freeze({
  FOOTNOTE: 'footnote',   // מרזב תחתון (עמוד)
  SIDE_NOTE: 'side-note', // שוליים חיצוניים, עוגן פסקה מארחת
  ENDNOTE: 'endnote',     // עמודי הערות-סיום
  INFO_BOX: 'info-box'    // פריט עוגן מורחב (תיבת מידע) — שלב 6 פרוסה 2, דרך registry
});

/** סימון ההמשך של פיצול — טקסט קבוע (מקור יחיד למחרוזת). */
const CONTINUATION_MARK = '(המשך)';

/** ניקוי תווי ה-PUA הפנימיים מטקסט הערה — **אותו טקסט שהמקרינים מציירים**
 * (E000 רווח אטומי ⇒ רווח אמת; E101/E102 ⇒ מוסרים). החותמת מודדת את מה
 * שמצויר — אחרת תקציב≠הקרנה (§9). */
function scrubNoteText(s) {
  return String(s == null ? '' : s)
    .replace(/\uE000/g, ' ')
    .replace(/[\uE101\uE102]/g, '');
}

// ─── הקשרי מדידה — מקור יחיד לגודל/פיץ'/רוחב/פקטור לכל סוג הערה (§10) ───

/**
 * הקשר המדידה של סוג הערה: { sizePt, lineH, widthPx, fontName, factor }.
 * @param {string} kind — אחד מ-NOTE_KINDS
 * @param {object} settings
 * @param {object} [opts] — { widthPx } (עקיפת רוחב לפריט עוגן מורחב), { sizePt }
 * @param {Function} [measure] — פונקציית המדידה (לזיהוי impl לצורך הפקטור)
 */
/**
 * פיץ' השורה של הערת שוליים: לפי 0.8× הגוף כמו תמיד, אבל לא פחות מהפיץ' של הגודל שבו
 * ההערה מצוירת (footnote-body-size-pt בפרופיל IMUD). כך הערות שהוגדלו (14 בגוף 12) אינן
 * צפופות, וספר בגודל ההערות הרגיל (9) יוצא זהה (הכרעת מוטי, 18.12.2026).
 */
function footnoteLineH(settings) {
  const bodyPt = Number(settings['body-font-size-pt']) || 14;
  const base = Math.round(bodyPt * 0.8 * (96 / 72) * 1.25);
  const drawPt = isImudProfile(settings) ? Number(settings['footnote-body-size-pt']) : NaN;
  return Number.isFinite(drawPt) && drawPt > 0 ? Math.max(base, Math.round(drawPt * (96 / 72) * 1.25)) : base;
}

function measureContextFor(kind, settings, opts = {}, measure = null) {
  const bodyPt = Number(settings['body-font-size-pt']) || 14;
  const implB = measure && (measure.impl === 'font-metrics' || measure.impl === 'shaped');
  if (kind === NOTE_KINDS.FOOTNOTE) {
    // היסטורי (noteMetrics, שלב 5): 0.8× הגוף, פיץ' 1.25 — כמו המרזב בשני הרנדרים.
    const sizePt = bodyPt * 0.8;
    return {
      kind, sizePt,
      lineH: footnoteLineH(settings),
      widthPx: settings._fnColWidthPx || 200,
      fontName: opts.fontName || settings['f-note-body-font'],
      factor: implB ? 1 : (NOTE_FONT_FACTORS[opts.fontName || settings['f-note-body-font']] || 1)
    };
  }
  if (kind === NOTE_KINDS.SIDE_NOTE || kind === NOTE_KINDS.INFO_BOX) {
    // היסטורי (estimateSideNoteHeight): 0.75× הגוף, פיץ' 1.15 — כמו .side-note.
    // **Iteration-003 (legacy parity):** בפרופיל IMUD הערת-הצד ב-6pt המכויל
    // (SZ_CORE.marginNote — נמדד בייחוס: ToraMargin 6pt; s-note-body=9 של
    // המקור אינו נצרך שם, כמו f-gtoc).
    const imudProf = isImudProfile(settings);
    const h7Size = Number(settings['heading-7-size-pt']);
    const defaultSideSize = Number.isFinite(h7Size) && h7Size > 0
      ? h7Size
      : (imudProf ? (Number(SZ_CORE.marginNote) || 6) : bodyPt * 0.75);
    const sizePt = Number(opts.sizePt) > 0 ? Number(opts.sizePt) : defaultSideSize;
    // **תיקון H7/side-heading (29.11) + D-181 / D-173:** משפחת המדידה = משפחת
    // הרינדור של הערת-הצד. ברירת המחדל (heading-7-font='Hadassah Friedlaender',
    // s-note-body-font='Frank Ruhl Libre') שומרת את 'Hadassah Friedlaender' זהה-ביטים;
    // שינוי מפורש של heading-7-font או s-note-body-font עובר למדידה ולהקרנה כאחד.
    const MARGIN_FAMILY = 'Hadassah Friedlaender';
    const h7Fam = String(settings['heading-7-font'] || '').trim();
    const sNoteFam = String(settings['s-note-body-font'] || '').trim();
    const effectiveSideFam = (h7Fam && h7Fam !== MARGIN_FAMILY)
      ? h7Fam
      : ((sNoteFam && sNoteFam !== 'Frank Ruhl Libre') ? sNoteFam : MARGIN_FAMILY);
    const fontName = opts.fontName || effectiveSideFam;
    const fallbackW = Math.max(60, Math.round(settings._outerMarginPx || 120) - 12);
    // **G4/RC-4c (i004):** בפרופיל IMUD הפיץ' המכויל — GEO.MN_PITCH (9.6px =
    // 6pt×1.2×4/3, כמו המקור; נמדד בייחוס). היה Math.round(6×1.333×1.15)=9 —
    // 0.6px צפוף מדי לכל שורת הערה.
    const imudLineH = imudProf ? sizePt * (96 / 72) * 1.2 : Math.round(sizePt * (96 / 72) * 1.15); // **RC-4c:** 9.6 מדויק — עיגול היה הופך ל-10
    return {
      kind, sizePt,
      lineH: imudLineH,
      widthPx: Number(opts.widthPx) > 0 ? Math.round(Number(opts.widthPx)) : (settings._sideNoteColWidthPx || fallbackW),
      fontName,
      // **תיקון H7 (29.11):** פקטור הקירוב (סביבה ללא רישום המשפחה) נשאר
      // **ההיסטורי** — לפי s-note-body-font/effectiveSideFam ⇒ A/B בסביבת table זהה-ביטים.
      // כשהמשפחה רשומה — stampNote מודד במטריקות אמת שלה והפקטור מנוטרל (מדידה=דיו).
      factor: implB ? 1 : (SIDE_NOTE_FONT_FACTORS[effectiveSideFam !== MARGIN_FAMILY ? effectiveSideFam : settings['s-note-body-font']] || ((effectiveSideFam !== MARGIN_FAMILY ? effectiveSideFam : settings['s-note-body-font']) && (effectiveSideFam !== MARGIN_FAMILY ? effectiveSideFam : settings['s-note-body-font']) !== settings['body-font'] ? 1.08 : 1))
    };
  }
  if (kind === NOTE_KINDS.ENDNOTE) {
    // היסטורי (endnote-pages/estimateNoteHeight): 0.8× הגוף, פיץ' לפי body-line-height
    // (בדיוק api.lineHeightPx) — ללא עיגול, כמו שהיה בתקציב עמודי ההערות.
    const sizePt = bodyPt * 0.8;
    return {
      kind, sizePt,
      lineH: sizePt * (96 / 72) * (Number(settings['body-line-height']) || 1.4),
      widthPx: Number(opts.widthPx) > 0 ? Math.round(Number(opts.widthPx)) : (settings._endnoteColWidthPx || 300),
      fontName: settings['f-note-body-font'],
      factor: implB ? 1 : (NOTE_FONT_FACTORS[settings['f-note-body-font']] || 1)
    };
  }
  throw new TypeError('notes-model: unknown note kind: ' + kind);
}

// ─── ליבת השבירה — מימוש אחד לכל ההקשרים (§9: אין wrap עצמאי במקרינים) ───

/**
 * עטיפה חמדנית של מילי הערה ברוחב ההקשר, עם קידומת (סמן +/(המשך)) בשורה
 * הראשונה — **אותה אריתמטיקה שקבעה את תקציב המרזב מאז שלב 5** (R3-C3):
 * row0 נפתח ברוחב הקידומת; כל מילה מוסיפה רווח+רוחב; מעבר לרוחב ⇒ שורה.
 * @param {string[]} words — המילים (לאחר ניקוי PUA)
 * @param {object} ctx — הקשר ({ sizePt, widthPx, factor } מ-measureContextFor)
 * @param {Function} measure — פונקציית מדידה (טקסט, גודל) ⇒ רוחב
 * @param {number} prefixW — רוחב הקידומות של שורה 0 (סמן/המשך, כולל רווח)
 * @param {number} spaceW — רוחב הרווח בהקשר (כבר מחושב — מודדים פעם אחת)
 * @returns {{rows:Array}} שורות {wFrom,wTo,widthPx,wordW[]}
 */
function wrapNoteWords(words, ctx, measure, prefixW, spaceW, imageUnits, tied) {
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const rows = [];
  let rowW = Math.min(prefixW, ctx.widthPx); // קידומת בפינת השורה הראשונה
  let wFrom = 0;
  let rowWordW = [];
  // **P1 (29.11 — D-107ג):** תמונה בהערה = יחידת תוכן אטומה — שורה משלה
  // (גובה התמונה, לא פיץ' הטקסט), אינה מתחלקת עם מילים ואינה מתפצלת.
  // המילה (ה-marker) נשארת בטווח השורה לחשבונאות (wordW=0 — לא מצוירת).
  const flushRow = (wTo) => {
    rows.push({ wFrom, wTo, widthPx: r3(rowW), wordW: rowWordW });
    rowW = 0; rowWordW = [];
  };
  const IMG_ROW_PAD = 2; // px — נשימה מינימלית מעל/מתחת לתמונה בשורתה
  let hold = 0; // כמה מהמילים הבאות הן המשך של ביטוי שכבר נמצא לו מקום בשורה
  for (let i = 0; i < words.length; i++) {
    const unit = imageUnits ? imageUnits.get(i) : null;
    if (unit) {
      if (rowW > 0 || rowWordW.length) flushRow(i);
      rows.push({
        wFrom: i, wTo: i + 1, widthPx: r3(unit.w), wordW: [0],
        h: r3(unit.h + 2 * IMG_ROW_PAD), image: { resourcePath: unit.resourcePath, assetId: unit.assetId, w: r3(unit.w), h: r3(unit.h) }
      });
      wFrom = i + 1;
      rowW = 0; rowWordW = [];
      continue;
    }
    const ww = measure(words[i], ctx.sizePt) * ctx.factor;
    const addW = (rowW > 0 ? spaceW : 0) + ww;
    // tied (no-break-phrases): מילה שפותחת ביטוי עוברת לשורה הבאה כשאין מקום לכולו. ביטוי רחב משורה, או שפותח את ההערה, נשבר כרגיל
    let rest = 0, restWords = 0;
    if (tied && !hold && rowWordW.length) {
      for (let k = i + 1; k < words.length && tied[k]; k++) { rest += spaceW + measure(words[k], ctx.sizePt) * ctx.factor; restWords++; }
      if (ww + rest > ctx.widthPx) { rest = 0; restWords = 0; }
    }
    if (!hold && rowW + addW + rest > ctx.widthPx && rowW > 0) {
      flushRow(i);
      wFrom = i; rowW = ww; rowWordW = [r3(ww)];
    } else {
      rowW += addW;
      rowWordW.push(r3(ww));
    }
    hold = hold ? hold - 1 : restWords;
  }
  if (rowW > 0 || rowWordW.length || wFrom < words.length) {
    rows.push({ wFrom, wTo: words.length, widthPx: r3(rowW), wordW: rowWordW });
  } else if (rows.length && rows[rows.length - 1].wTo === words.length && rows[rows.length - 1].image) {
    // השורה האחרונה היא שורת-תמונה שנסגרה — אין שורת-זנב ריקה
  } else if (wFrom < words.length) {
    rows.push({ wFrom, wTo: words.length, widthPx: r3(rowW), wordW: rowWordW });
  }
  return { rows };
}

// ─── חשבונאות מדידה (דפוס api.cacheStats / _rowsStats): הוכחת "פעם אחת" ───
const _stampStats = { calls: [] };
function __resetStampStats() { _stampStats.calls.length = 0; }
function __stampStats() {
  const perKey = Object.create(null);
  for (const k of _stampStats.calls) perKey[k] = (perKey[k] || 0) + 1;
  return { total: _stampStats.calls.length, keys: _stampStats.calls.slice(), perKey };
}

/**
 * **הטבעת חותמת המדידה (§§9-10):** המדידה הראשונה והאחרונה של ההערה בהקשר
 * היעד שלה. מוטציה באתר על אובייקט ההערה (המקור בידי ה-pipeline/המתכנן).
 * הערה שכבר חתומה **באותו הקשר** אינה נמדדת שוב (מחזיר כפי שהיא).
 * @param {object} note — { text, marker?, isContinuation?/mode?, counterMark? }
 * @param {object} settings
 * @param {Function} measure
 * @param {string} kind — NOTE_KINDS.*
 * @param {object} [opts] — עקיפות הקשר ({ widthPx, sizePt, fontName }) לפריטים מורחבים
 * @returns {object} ה-note עצמו (שרשרת)
 */
function stampNote(note, settings, measure, kind, opts = {}) {
  if (note.series && kind === NOTE_KINDS.FOOTNOTE && settings['fn2-font']) opts = { ...opts, fontName: settings['fn2-font'] }; // המערכת השנייה — גופן משלה
  const ctx = measureContextFor(kind, settings, opts, measure);
  if (note.stampCtx && note.stampCtx.kind === ctx.kind
    && note.stampCtx.widthPx === ctx.widthPx && note.stampCtx.sizePt === ctx.sizePt
    && String(note.stampCtx.fontName || '') === String(ctx.fontName || '')) { // **H7 (29.11):** משפחת המדידה חלק מזהות החותמת
    return note; // כבר נמדדה בדיוק בהקשר הזה — לא מודדים שוב
  }
  _stampStats.calls.push(`${ctx.kind}:${note.noteId || note.tokenId || ''}#${note.noteIndex != null ? note.noteIndex : ''}`);
  const text = scrubNoteText(note.text);
  const words = text.split(/\s+/).filter(Boolean);
  // **P1 (29.11 — D-107ג):** תמונות בהערות-שוליים תחתונות בלבד. ה-marker
  // (מילה בפני עצמה — אין רווחים בתוכו) נפרס בפרסר הקנוני (parseImagePayload —
  // אין הגדרת תחביר שנייה), נמדד מהבתים דרך measure.imageMeta (מוזרם מה-pipeline
  // מה-AssetResolver — מקור בתים אחד) ומוצב כשורת-תמונה אטומה. רוחב: מינימום
  // (טבעי, רוחב הנתיב) — widthPct מהסיומת יחסי לנתיב כמו בגוף; יחס נשמר.
  // מטא-כושל/לא זמין ⇒ ה-marker נשאר טקסט רגיל (עקבי עם נתיב הגוף:
  // image-unresolved-text-fallback — גלוי, לא היעלמות שקטה). הערות-צד/סיום —
  // מחוץ לתחולת D-107ג: אין imageMeta, ההתנהגות ההיסטורית מילולית.
  let imageUnits = null;
  if (kind === NOTE_KINDS.FOOTNOTE && words.length && typeof measure === 'function' && typeof measure.imageMeta === 'function') {
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w.length < 5 || w.charCodeAt(0) !== 0x23 || w.charCodeAt(w.length - 1) !== 0x23) continue;
      let parsed = null;
      try { parsed = parseImagePayload(w.slice(1, -1)); } catch (e) { parsed = null; }
      if (!parsed || !parsed.ok) continue;
      let meta = null;
      try { meta = measure.imageMeta(parsed.resourcePath); } catch (e) { meta = null; }
      if (!meta || !meta.ok || !(meta.aspectRatio > 0)) continue;
      const pct = parsed.widthPct != null ? Math.min(100, Math.max(1, parsed.widthPct)) / 100 : 1;
      const naturalW = Number.isFinite(meta.displayWidth) && meta.displayWidth > 0 ? meta.displayWidth : meta.width;
      const wPx = Math.max(8, Math.min(naturalW || ctx.widthPx, ctx.widthPx * pct));
      const hPx = wPx / meta.aspectRatio;
      if (!imageUnits) imageUnits = new Map();
      imageUnits.set(i, { resourcePath: parsed.resourcePath, assetId: meta.assetId || null, w: wPx, h: hPx });
    }
  }
  // **תיקון H7 (29.11):** כל מדידה כאן עוברת את משפחת ההקשר (ctx.fontName) —
  // מודד פר-משפחה בצד ה-pipeline (דפוס ה-TOC). משפחה **רשומה** ⇒ מטריקות
  // אמת של גופן הרינדור והפקטור מנוטרל (mCtx.factor=1 — המדידה היא הדיו);
  // משפחה ריקה/לא-רשומה ⇒ המודד הכללי + הפקטור ההיסטורי (התנהגות קודמת,
  // A/B בסביבת table זהה-ביטים). כך החותמת נושאת את רוחבי הדיו שיצויר.
  const fam = ctx.fontName && String(ctx.fontName).trim() ? String(ctx.fontName) : null;
  const famReal = !!(fam && measure && measure.registeredFamilies
    && typeof measure.registeredFamilies.has === 'function' && measure.registeredFamilies.has(fam));
  const mCtx = famReal ? { ...ctx, factor: 1 } : ctx;
  const mFam = (t, s) => (fam ? measure(t, s, fam) : measure(t, s));
  const spaceW = mFam(' ', mCtx.sizePt) * mCtx.factor;
  const mkTxt = note.marker != null && String(note.marker) !== '' ? String(note.marker) : '';
  // **D-02 (N-6):** גודל הסמן ברשימת ההערות (הערות שוליים וסיום) — נפרד מגוף ההערה;
  // 0 = כמו גוף ההערה (כמו היום). הסמן וגוף ההערה נשארים באותה שורה (קידומת שורה 0).
  const listKind = kind === NOTE_KINDS.FOOTNOTE || kind === NOTE_KINDS.ENDNOTE;
  const mkSizePt = listKind ? fnMarkerListSizePt(settings, mCtx.sizePt) : mCtx.sizePt;
  const mkGlyphW = mkTxt ? mFam(mkTxt, mkSizePt) * mCtx.factor : 0;
  const markerW = mkTxt ? mkGlyphW + spaceW : 0;
  const isCont = note.isContinuation === true || note.mode === 'split-rest';
  const contMarkW = isCont ? mFam(CONTINUATION_MARK, mCtx.sizePt) * mCtx.factor + spaceW : 0;
  // **תיקון פרוסה 2 (§9):** הקידומות של שורה 0 — הסמן **וגם סימון ההמשך** —
  // נכנסות לתקציב השורה. בעבר ההמשכים נמדדו בלי '(המשך)' בזמן ששני הרנדרים
  // ציירו אותו ⇒ השורה הראשונה של כל המשך הייתה צרה בכ~30px מהמצויר.
  // הערות-צד עם counterMark — אותו תיקון (הסמן מוצג ולא תוקצב).
  const cmTxt = (!isCont && note.counterMark != null && String(note.counterMark) !== '') ? String(note.counterMark) : '';
  const cmGlyphW = cmTxt ? mFam(cmTxt, mCtx.sizePt) * mCtx.factor : 0;
  const counterMarkW = cmTxt ? cmGlyphW + spaceW : 0;
  const prefixW = contMarkW + markerW + counterMarkW;
  // no-break-phrases: tied[i] = המילה i היא המשך של ביטוי שהמילה שלפניה פתחה («סימן לז»)
  let tied = null;
  if (settings['no-break-phrases'] === true) {
    const t = words.map((w, i) => i > 0 && noBreakAfter(words[i - 1], w));
    if (t.includes(true)) tied = t;
  }
  const { rows } = wrapNoteWords(words, mCtx, mFam, prefixW, spaceW, imageUnits, tied);
  note.noteRows = rows;
  note.noteWords = words;
  if (tied) note.noBreakAt = tied; else delete note.noBreakAt;
  // **P1 (D-107ג):** גובה ההערה = סכום גבהי השורות — שורת טקסט בפיץ' שלה,
  // שורת-תמונה בגובה התמונה (+ריפוד). בלי תמונות — הנוסחה ההיסטורית
  // מילולית (rows.length×lineH — אריתמטיקה זהה, A/B זהה-ביטים).
  note.heightPx = imageUnits
    ? Math.round(rows.reduce((s, row) => s + (row.h != null ? row.h : ctx.lineH), 0) * 1000) / 1000
    : Math.round(rows.length * ctx.lineH * 1000) / 1000;
  note.linesCount = rows.length;
  note.lineH = ctx.lineH;
  if (imageUnits) {
    // תיעוד חותמת: הערה עם תמונות — לדוחות/לאבחון (מנייה גלויה, לא שקט)
    note.imageCount = imageUnits.size;
  }
  note.markerW = markerW ? Math.round(markerW * 1000) / 1000 : 0;
  if (mkSizePt !== mCtx.sizePt) note.markerSizePt = mkSizePt; else delete note.markerSizePt; // D-02
  note.markerGlyphW = mkGlyphW ? Math.round(mkGlyphW * 1000) / 1000 : 0;
  note.contMarkW = contMarkW ? Math.round(contMarkW * 1000) / 1000 : 0;
  note.counterMarkW = counterMarkW ? Math.round(counterMarkW * 1000) / 1000 : 0;
  note.spaceW = Math.round(spaceW * 1000) / 1000;
  note.stampCtx = { kind: ctx.kind, sizePt: ctx.sizePt, widthPx: ctx.widthPx, lineH: ctx.lineH, factor: mCtx.factor, ...(fam ? { fontName: fam } : {}), ...(famReal ? { familyMetrics: true } : {}), ...(imageUnits ? { hasImages: true } : {}) };
  return note;
}

/** בדיקת תקינות חותמת (למקרינים ולאימות): שורות+מילים+פיץ' עקביים. */
function stampIsValid(note) {
  if (!note || !Array.isArray(note.noteRows) || note.noteRows.length === 0) return false;
  if (!Array.isArray(note.noteWords)) return false;
  if (!(Number(note.lineH) > 0) || !(Number(note.heightPx) > 0)) return false;
  if (note.noteRows.length !== Number(note.linesCount)) return false;
  for (const row of note.noteRows) {
    if (!(row.wTo >= row.wFrom) || !Array.isArray(row.wordW)) return false;
    if (row.wordW.length !== row.wTo - row.wFrom) return false;
  }
  return true;
}

// ─── D-12ג / D-156(4): אריזת run-on של נתיב הערות — מקור אמת אחד ───

/** ריפוד שורת-תמונה (px) — זהה ל-wrapNoteWords (P1/D-107ג). */
const RUNON_IMG_ROW_PAD = 2;

/**
 * עטיפה מחדש של מילי הערה מרוחבי החותמת בלבד — אותה אריתמטיקה חמדנית
 * כמו wrapNoteWords, אך שורה 0 נפתחת בתקציב צר (budget0 = רוחב הנתיב
 * פחות ההיסק של החיבור) והשאר ברוחב הנתיב המלא. אין מדידה חוזרת.
 */
function rewrapStampedRows(flatW, imgAt, prefixW, budget0, widthPx, spaceW, tied) {
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const rows = [];
  let rowW = Math.min(prefixW, budget0); // קידומת בפינת השורה הראשונה (כמו wrapNoteWords)
  let wFrom = 0;
  let rowWordW = [];
  let rowIdx = 0;
  const flush = (wTo) => {
    rows.push({ wFrom, wTo, widthPx: r3(rowW), wordW: rowWordW });
    rowW = 0; rowWordW = []; rowIdx++;
  };
  let hold = 0; // כמו ב-wrapNoteWords: המשך של ביטוי שכבר נמצא לו מקום
  for (let i = 0; i < flatW.length; i++) {
    const unit = imgAt ? imgAt.get(i) : null;
    if (unit) {
      if (rowW > 0 || rowWordW.length) flush(i);
      rows.push({
        wFrom: i, wTo: i + 1, widthPx: r3(unit.w), wordW: [0],
        h: r3(unit.h + 2 * RUNON_IMG_ROW_PAD),
        image: { resourcePath: unit.resourcePath, assetId: unit.assetId, w: r3(unit.w), h: r3(unit.h) }
      });
      rowIdx++;
      wFrom = i + 1; rowW = 0; rowWordW = [];
      continue;
    }
    const cap = rowIdx === 0 ? budget0 : widthPx;
    const ww = flatW[i];
    const addW = (rowW > 0 ? spaceW : 0) + ww;
    let rest = 0, restWords = 0;
    if (tied && !hold && rowWordW.length) {
      for (let k = i + 1; k < flatW.length && tied[k]; k++) { rest += spaceW + flatW[k]; restWords++; }
      if (ww + rest > widthPx) { rest = 0; restWords = 0; }
    }
    if (!hold && rowW + addW + rest > cap && rowW > 0) {
      flush(i);
      wFrom = i; rowW = ww; rowWordW = [ww];
    } else {
      rowW += addW;
      rowWordW.push(ww);
    }
    hold = hold ? hold - 1 : restWords;
  }
  if (rowW > 0 || rowWordW.length || wFrom < flatW.length) {
    rows.push({ wFrom, wTo: flatW.length, widthPx: r3(rowW), wordW: rowWordW });
  }
  return rows;
}

/**
 * **D-12ג / D-156(4) — אריזת run-on של נתיב ההערות (מקור אמת אחד):**
 * בהינתן רשימת ההערות של עמוד/נתיב (כולן חתומות באותו הקשר יעד), ההערה
 * הבאה נפתחת בשורה שבה הסתיימה קודמתה: ההיסק = רוחב השורה האחרונה
 * **הטבעי** של הקודמת + רווח מוגדל (gapSpaces×spaceW — ברירת מחדל 2,
 * רווח כפול, כהכרעת D-156). האריזה עובדת מרוחבי החותמת בלבד
 * (wordW/markerW/contMarkW/counterMarkW/spaceW/lineH) — בלי מדידה חוזרת —
 * ולכן היא טהורה ודטרמיניסטית. אותה פונקציה משרתת את שני הצרכנים —
 * תקציב הגובה (footnote-budget/dp-planner) וההקרנה (materialize) — כך
 * הגובה והדיו זהים תמיד.
 *
 * חוקי החיבור:
 *  - המשך פיצול (isContinuation / mode='split-rest' / continuationOf) פותח
 *    שורה משלו — חוקי הפיצול הקיימים נשמרים; הערה טרייה שאחריו רשאית
 *    להיצמד לשורתו האחרונה.
 *  - שורת-תמונה אטומה (P1/D-107ג): אין חיבור אל שורת-תמונה ואין חיבור
 *    ממנה (הערה שמילתה הראשונה תמונה נפתחת בשורה משלה).
 *  - חיבור לא חוצה עמוד ולא נתיב — הפונקציה נקראת פר-נתיב.
 *  - אין מקום לקידומת+מילה ראשונה בשורה הפתוחה ⇒ פתיחה בשורה חדשה.
 *  - הערה ללא חותמה תקפה היא מחסום (אין חיבור סביבה); ההתקדמות שלה
 *    לפי heightPx שמור — הצרכן מדווח על החותמה החסרה כרגיל.
 *
 * @param {Array<object>} notes — הערות הנתיב בסדר מסמך
 * @param {number} widthPx — רוחב הנתיב
 * @param {object} [opts] — { gapSpaces=2 }
 * @returns {{items:Array<object>, totalHeightPx:number}}
 *   items[i] = { note, rows|null, joined, yTop, heightPx, offsetPx } —
 *   rows (כשיש חותמת) נושאים dy (יחסי לראש ההערה), offsetPx על שורה 0
 *   (היסק מימין; 0 = פתיחה בשפה), ו- heightPx = סכום גבהי שורות ההערה.
 *   yTop יחסי לראש הנתיב. totalHeightPx = תחתית השורה האחרונה.
 */
function repackNoteLane(notes, widthPx, opts = {}) {
  const gapSpaces = Number(opts.gapSpaces) > 0 ? Number(opts.gapSpaces) : 2;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const items = [];
  let penY = 0;        // ראש השורה החדשה הבאה (יחסי לראש הנתיב)
  let openLine = null; // { y, extent } — שורת טקסט פתוחה לחיבור; extent = הרוחב
  // התפוס מהשפה הימנית עד סוף הדיו של ההערה האחרונה בשורה (מצטבר — כך הערה
  // שלישית באותה שורה אינה חופפת את השנייה)
  for (const n of (notes || [])) {
    if (!n || !stampIsValid(n)) {
      const h = n && Number(n.heightPx) > 0 ? Number(n.heightPx) : 0;
      items.push({ note: n || null, rows: null, joined: false, yTop: r3(penY), heightPx: h, offsetPx: 0 });
      penY += h; openLine = null;
      continue;
    }
    const lineH = Number(n.lineH);
    const spaceW = Number(n.spaceW) || 0;
    const isCont = n.isContinuation === true || n.mode === 'split-rest' || n.continuationOf != null;
    // שיטוח מהחותמת: רוחב מילה פר-מילה + יחידות תמונה (מדידה אפס — רוחבים כבר נמדדו)
    const flatW = [];
    const imgAt = new Map();
    for (const row of n.noteRows) {
      for (let i = row.wFrom; i < row.wTo; i++) {
        flatW[i] = row.wordW[i - row.wFrom] != null ? row.wordW[i - row.wFrom] : 0;
        if (row.image && i === row.wFrom) {
          imgAt.set(i, {
            w: row.image.w != null ? row.image.w : row.widthPx,
            h: row.image.h != null ? row.image.h : Math.max(0, Number(row.h) - 2 * RUNON_IMG_ROW_PAD),
            resourcePath: row.image.resourcePath, assetId: row.image.assetId
          });
        }
      }
    }
    const nWords = flatW.length;
    // הקידומות של שורה 0 — אותה נוסחה כמו stampNote (המשך/סמן/מונה)
    const prefixW = (isCont ? Number(n.contMarkW) || 0 : 0)
      + (Number(n.markerW) || 0)
      + (!isCont && n.counterMark != null && String(n.counterMark) !== '' ? Number(n.counterMarkW) || 0 : 0);
    // ניסיון חיבור לשורה הפתוחה של הקודמת — ההיסק הוא מיקום אבסולוטי מצטבר:
    // סוף הדיו של כל ההערות שכבר בשורה + רווח כפול (אין חפיפה בין חיבורים)
    let joined = false;
    let offset = 0;
    let rows = null;
    if (openLine && !isCont && nWords > 0 && !imgAt.has(0)) {
      const off = openLine.extent + gapSpaces * spaceW;
      const remain = widthPx - off;
      if (remain > 0) {
        const firstFit = prefixW + (prefixW > 0 ? spaceW : 0) + flatW[0];
        if (firstFit <= remain) {
          const tied = Array.isArray(n.noBreakAt) ? n.noBreakAt : null;
          const cand = rewrapStampedRows(flatW, imgAt, prefixW, remain, widthPx, spaceW, tied);
          // חיבור רק אם שורה 0 נושאת לפחות מילה אחת (לא קידומת בלבד), ואינה נגמרת באמצע ביטוי
          if (cand.length && cand[0].wTo > cand[0].wFrom && !(tied && tied[cand[0].wTo])) {
            rows = cand; offset = r3(off); joined = true;
          }
        }
      }
    }
    if (!joined) rows = n.noteRows; // שורות החותמת כמו שהן — עטיפת היום
    const startY = joined ? openLine.y : penY;
    // dy פר-שורה (יחסי לראש ההערה) + גובה ההערה עצמה
    let acc = 0;
    const rowsOut = new Array(rows.length);
    for (let li = 0; li < rows.length; li++) {
      const row = rows[li];
      const h = row.h != null ? row.h : lineH;
      rowsOut[li] = {
        wFrom: row.wFrom, wTo: row.wTo, widthPx: row.widthPx, wordW: row.wordW,
        ...(row.h != null ? { h: row.h } : {}),
        ...(row.image ? { image: row.image } : {}),
        dy: r3(acc),
        ...(li === 0 && joined ? { offsetPx: offset } : {})
      };
      acc += h;
    }
    const lastRow = rowsOut[rowsOut.length - 1];
    const lastBottom = startY + lastRow.dy + (lastRow.h != null ? lastRow.h : lineH);
    penY = lastBottom;
    // שורת-טקסט אחרונה פתוחה לחיבור הבא — הרוחב התפוס מצטבר (ההיסק של ההערה
    // + רוחב שורתה האחרונה); שורת-תמונה סוגרת את השורה
    openLine = lastRow.image ? null : {
      y: r3(startY + lastRow.dy),
      extent: r3((joined ? offset : 0) + lastRow.widthPx)
    };
    items.push({ note: n, rows: rowsOut, joined, yTop: r3(startY), heightPx: r3(acc), offsetPx: offset });
  }
  return { items, totalHeightPx: r3(penY) };
}


// ─── חוזה הרשומה: זהות, עוגן, מדיניות (§7) ───

/**
 * יצירת רשומת הערה מנורמלת — זהות אחת לכל סוגי ההערות. לא מודדת (המדידה
 * ב-stampNote, פעם אחת בהקשר היעד).
 * @param {object} raw — { text, marker?, tokenId, noteIndex?, part? }
 * @param {object} ctxArgs — { kind, sourceId?, anchorId?, numberingScope?, splitPolicy?,
 *   continuationPolicy?, continuationOf?, wordRange? }
 */
function makeNoteRecord(raw, ctxArgs) {
  const kind = ctxArgs.kind;
  if (!Object.values(NOTE_KINDS).includes(kind)) {
    throw new TypeError('notes-model: makeNoteRecord kind must be one of ' + Object.values(NOTE_KINDS).join('|'));
  }
  const sourceId = raw.tokenId != null ? String(raw.tokenId) : (ctxArgs.sourceId != null ? String(ctxArgs.sourceId) : '');
  const noteIndex = raw.noteIndex != null ? raw.noteIndex : 0;
  const rec = {
    ...raw,
    kind,
    noteId: `${kind}|${sourceId}|${noteIndex}${ctxArgs.fragmentIndex != null ? '|f' + ctxArgs.fragmentIndex : ''}`,
    sourceId,
    anchorId: ctxArgs.anchorId != null ? String(ctxArgs.anchorId) : sourceId,
    numberingScope: ctxArgs.numberingScope || null,
    splitPolicy: ctxArgs.splitPolicy || null,
    continuationPolicy: ctxArgs.continuationPolicy || null,
    ...(ctxArgs.continuationOf != null ? { continuationOf: ctxArgs.continuationOf } : {}),
    ...(ctxArgs.wordRange ? { wordRange: { from: ctxArgs.wordRange.from, to: ctxArgs.wordRange.to } } : {})
  };
  return rec;
}

/** אימות חוזה רשומת הערה (צרכן: page-items + בדיקות). מחזיר רשימת הפרות. */
function validateNoteRecord(rec) {
  const errs = [];
  if (!rec || typeof rec !== 'object') return [{ code: 'note-not-object' }];
  if (!rec.noteId || typeof rec.noteId !== 'string') errs.push({ code: 'note-id-missing' });
  if (!rec.kind || !Object.values(NOTE_KINDS).includes(rec.kind)) errs.push({ code: 'note-kind-invalid', kind: rec.kind });
  if (rec.sourceId == null || rec.sourceId === '') errs.push({ code: 'note-source-missing' });
  if (rec.anchorId == null || rec.anchorId === '') errs.push({ code: 'note-anchor-missing' });
  if (rec.text == null || String(rec.text).trim() === '') errs.push({ code: 'note-text-empty' });
  // **§7:** כל המשך — פיצול או העברה — חייב קישור למקור וטווח מילים מדויק:
  // מילה לא נעלמת, לא מוכפלת ולא נסדרת מחדש.
  const isCont = rec.isContinuation === true || rec.mode === 'split-rest' || rec.continuationOf != null;
  if (isCont) {
    if (rec.continuationOf == null) errs.push({ code: 'note-continuation-without-source' });
    if (rec.wordRange == null) errs.push({ code: 'note-continuation-without-range' });
  }
  if (rec.wordRange != null) {
    const wr = rec.wordRange;
    if (!(wr.from >= 0) || !(wr.to >= wr.from)) errs.push({ code: 'note-word-range-invalid' });
  }
  return errs;
}

/** קישור עוגן-להערה: מפה anchorId ⇒ רשימת noteId (לאימות שאין עוגן יתום). */
function anchorLinksOf(records) {
  const byAnchor = new Map();
  for (const r of records || []) {
    if (!r || !r.noteId) continue;
    if (!byAnchor.has(r.anchorId)) byAnchor.set(r.anchorId, []);
    byAnchor.get(r.anchorId).push(r.noteId);
  }
  return byAnchor;
}

module.exports = {
  NOTE_KINDS,
  CONTINUATION_MARK,
  NOTE_FONT_FACTORS,
  SIDE_NOTE_FONT_FACTORS,
  scrubNoteText,
  measureContextFor,
  footnoteLineH,
  wrapNoteWords,
  stampNote,
  stampIsValid,
  repackNoteLane, // D-12ג / D-156(4): אריזת run-on — מקור אמת לתקציב ולהקרנה
  makeNoteRecord,
  validateNoteRecord,
  anchorLinksOf,
  __resetStampStats,
  __stampStats
};
