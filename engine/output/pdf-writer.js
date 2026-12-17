// src/engine/output/pdf-writer.js — Pure-JS PDF 1.4 writer (S12.1-3, REQ-EXP-03)
'use strict';

/**
 * כותב PDF מהקרנת הגיאומטריה (geometry-projector — מקור יחיד) + תת־גופן
 * TrueType מוטמע (CIDFontType2 + ToUnicode — טקסט אמיתי נבחר/מופק).
 *
 * יכולות (חוזה S12.1-3):
 *  - MediaBox/TrimBox/BleedBox מרישום גדלי העמוד (מ״מ→pt) + export-bleed-mm;
 *  - סימני חיתוך (pdf-crop-marks) — קווים מחוץ לתבנית החיתוך ב־4 פינות;
 *  - עץ סימניות (Outlines) ממודל הכותרות — H1 רמה 1, H2 רמה 2 תחתיו;
 *  - יעדי קישור לחיצים משורות ה־TOC (Link/GoTo → עמוד הכותרת);
 *  - טקסט אמיתי לכל מילה (BT/Tf/Td/Tj) — RTL מוצב מפורש;
 *  - דטרמיניזם: אין תאריך/מזהים אקראיים; סדר אובייקטים קבוע; ייצוא כפול ⇒ בתים זהים.
 *
 * עצמאי לחלוטין — אפס תלות חיצונית (אותה דוקטרינה כמו zip-writer/xml-lite).
 * מוכן גם לצינור הדפסת Chromium: ה־HTML העצמאי (html-export) כולל את אותם
 * כללי @page; ה־PDF הכתוב כאן הוא המסלול המנועי המלא (סימניות+קישורים).
 */

const PX_TO_PT = 72 / 96;
const MM_TO_PT = 72 / 25.4;
// **M1.3 (BIDI-NUMPREFIX-01):** סדר ציור חזותי משותף ל-DOM ול-PDF (בלי שינוי מודל)
const { isRaster } = require('./document-image-raster');
const { paintOrderForSegment } = require('../typography/glyph-paint-order');
const { PDF_KEY, glyphPdfOps } = require('../decoration/ornament-font');

/** כתיבת מסמך PDF — אוסף אובייקטים ומרכיב xref מדויק. */
class PdfBuilder {
  constructor() {
    this.objects = new Map(); // id → Buffer (האובייקט בלבד, בלי "N 0 obj")
    this.nextId = 1;
  }
  reserve() { return this.nextId++; }
  put(id, content) {
    this.objects.set(id, Buffer.isBuffer(content) ? content : Buffer.from(content, 'latin1'));
    return id;
  }
  add(content) { return this.put(this.reserve(), content); }
  build() {
    const parts = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    let pos = parts[0].length;
    const offsets = new Map();
    const maxId = Math.max(0, ...this.objects.keys());
    for (let id = 1; id <= maxId; id++) {
      if (!this.objects.has(id)) continue;
      const head = Buffer.from(`${id} 0 obj\n`, 'latin1');
      const body = this.objects.get(id);
      const tail = Buffer.from('\nendobj\n', 'latin1');
      offsets.set(id, pos);
      pos += head.length + body.length + tail.length;
      parts.push(head, body, tail);
    }
    const xrefPos = pos;
    let xref = `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
    for (let id = 1; id <= maxId; id++) {
      if (offsets.has(id)) xref += `${String(offsets.get(id)).padStart(10, '0')} 00000 n \n`;
      else xref += `0000000000 65535 f \n`;
    }
    parts.push(Buffer.from(xref, 'latin1'));
    parts.push(Buffer.from(`trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`, 'latin1'));
    return Buffer.concat(parts);
  }
}

/** רקע עמוד ותיבה מלאה: מצוירים לפני הטקסט, אחרת הם מכסים אותו. */
const isUnderText = (d) => !!(d && Array.isArray(d.pdfOps) && (Number(d.zOrder) < 0 || (d.kind === 'custom-box' && d.ink && d.ink.color)));

function escapePdfText(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
function round2(v) { return Math.round(v * 100) / 100; }

/** **כותרת סימנייה עברית:** מחרוזת טקסט PDF לא־לטינית ⇒ UTF-16BE עם BOM
 * כמחרוזת הקסדצימלית (חוזה PDF 1.4 §3.8.4) — קוראים מציגים עברית תקינה. */
function pdfTitleHex(s) {
  let out = 'FEFF';
  for (const ch of String(s)) {
    const cp = ch.codePointAt(0);
    if (cp > 0xFFFF) {
      const v = cp - 0x10000;
      const hi = 0xD800 + (v >> 10), lo = 0xDC00 + (v & 0x3FF);
      out += hi.toString(16).padStart(4, '0') + lo.toString(16).padStart(4, '0');
    } else {
      out += cp.toString(16).padStart(4, '0');
    }
  }
  return `<${out.toUpperCase()}>`;
}

/** **D-89 (דיווח משתמש: "כיוון הסוגריים בכל המופעים הפוך"):** חיקוי ה-bidi
 * של הדפדפן למילה עברית שמצוירת בסדר ויזואלי:
 *  - אותיות עברית/ניטרליים מהופכים (התו הלוגי הראשון בצד ימין) — כמו קודם;
 *  - ריצות ספרות/לטינית נשארות בסדר לוגי (קריאות שמאל→ימין). בלי זה מספר
 *    הטלפון 052-7666666 הוצג הפוך (6666667-250) — מדגם ה-CUTOVER, עמ' 2.
 *    פיסוק מספרי קצר (.,-+/:;%) בין שתי ריצות LTR נבלע לתוכן (1.5, 052-7666666);
 *    פיסוק עוקב/קודם (סוף משפט) נשאר בהקשר RTL — כמו UAX#9 בדפדפן.
 *  - סוגריים מכוונים בהקשר RTL משוקפים (Bidi Mirrored, UAX#9 §3.1.4):
 *    '(' לוגי מצויר כגליף ')' בקצה ימין של הרץ — "נפתח" כלפי כיוון הקריאה.
 *    סוגריים בתוך ריצת LTR (ספרות) אינם משוקפים.
 * המודול מיוצא לבדיקות (visualOrderRtl) — מקור יחיד לשני הצרכנים העתידיים. */
const LTR_RE = /[0-9A-Za-z]/;
const BRACKET_MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' };
// פיסוק ביניים (CS/ES — נבלע במספר רק **בין** שתי ריצות LTR: 052-7666666, 1.5)
const NUM_MID_GLUE = '.,-+/:;';
// פיסוק עוקב/קודם מסוג ET (W5 — נדבק למספר גם בקצה: 1.5%, $20)
const NUM_ET_GLUE = '%$#°₪';

function visualOrderRtl(chars) {
  // חלוקה לריצות LTR/שאר
  const runs = [];
  for (const ch of chars) {
    const l = LTR_RE.test(ch);
    if (runs.length && runs[runs.length - 1].ltr === l) runs[runs.length - 1].chars.push(ch);
    else runs.push({ ltr: l, chars: [ch] });
  }
  // בליעת פיסוק בין/בקצה ריצות LTR — חלק מהמספר (052-7666666, 1.5, 1.5%).
  // פיסוק ביניים נבלע רק כשריצת LTR באה אחריו; פיסוק ET נבלע גם בקצה (W5).
  const merged = [];
  for (const r of runs) {
    const prev = merged[merged.length - 1];
    const isMid = r.chars.length <= 3 && r.chars.every(c => NUM_MID_GLUE.includes(c));
    const isEt = r.chars.length <= 3 && r.chars.every(c => NUM_ET_GLUE.includes(c));
    if (!r.ltr && prev && prev.ltr && (isMid || isEt)) {
      prev._glue = (prev._glue || []).concat(r.chars); // עדיין לא ידוע אם תבוא LTR אחרי
      continue;
    }
    if (r.ltr && prev && prev._glue) { prev.chars.push(...prev._glue, ...r.chars); prev._glue = null; continue; }
    if (prev && prev._glue) {
      // לא באה LTR אחרי הפיסוק: ET נדבק למספר שלפניו (1.5%); ביניים — הקשר RTL (סוף משפט)
      if (prev._glue.every(c => NUM_ET_GLUE.includes(c))) { prev.chars.push(...prev._glue); }
      else merged.push({ ltr: false, chars: prev._glue });
      prev._glue = null;
    }
    merged.push({ ltr: r.ltr, chars: r.chars.slice() });
  }
  const tail = merged[merged.length - 1];
  if (tail && tail._glue) {
    if (tail._glue.every(c => NUM_ET_GLUE.includes(c))) { tail.chars.push(...tail._glue); }
    else merged.push({ ltr: false, chars: tail._glue }); // פיסוק עוקב בלי LTR אחריו — הקשר RTL
    tail._glue = null;
  }
  // סדר ויזואלי: היפוך סדר הריצות; RTL — היפוך פנימי + שיקוף סוגריים; LTR — כמו שהוא
  const out = [];
  for (let i = merged.length - 1; i >= 0; i--) {
    const r = merged[i];
    if (r.ltr) { out.push(...r.chars); continue; }
    for (let j = r.chars.length - 1; j >= 0; j--) out.push(BRACKET_MIRROR[r.chars[j]] || r.chars[j]);
  }
  return out;
}

// תווי כיוון ופורמט (RLM וכדומה, בדרך כלל מהדבקה מ-Word) — בלי רוחב במדידה (measure-api._isZeroWidthControl)
// ובלי ציור. יש גופנים שמציירים להם חץ קטן ומקדמים את העט.
const invisible = (cp) => (cp >= 0x200B && cp <= 0x200F) || (cp >= 0x202A && cp <= 0x202E) || (cp >= 0x2066 && cp <= 0x2069) || cp === 0xFEFF;

/** מחרוזת CID הקסדצימלית לטקסט (Identity-H: 2 בתים לגליף).
 * **RTL:** PDF מתקדם ימינה מ־Td ברוחבים חיוביים; לכן התווים נפלטים בסדר
 * **ויזואלי** (חילוץ לוגי אחרון ראשון = השמאלי ביותר) — דרך visualOrderRtl
 * (D-89: ריצות LTR שלמות + שיקוף סוגריים) — המילה מרונדרת נכון לקורא עברי. */
function cidHex(text, font) {
  const chars = [...String(text)].filter(ch => {
    const cp = ch.codePointAt(0);
    return cp >= 0x20 && cp !== 0x7F && !invisible(cp);
  });
  let out = '';
  for (const ch of visualOrderRtl(chars)) {
    const g = font.cidOf(ch);
    if (g === 0) continue;
    out += g.toString(16).padStart(4, '0');
  }
  return out;
}

/** ToUnicode CMap — מיפוי gid → Unicode (חילוץ טקסט אמיתי ב־pdftotext). */
function buildToUnicode(font) {
  const lines = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange'
  ];
  const entries = [];
  for (const [ch, gid] of font.charToGidEntries()) {
    if (gid === 0) continue;
    entries.push(`<${gid.toString(16).padStart(4, '0')}> <${ch.codePointAt(0).toString(16).padStart(4, '0')}>`);
  }
  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100);
    lines.push(`${chunk.length} beginbfchar`, ...chunk, 'endbfchar');
  }
  lines.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
  return lines.join('\n');
}

/** **TYP-SHAPING-01 שלב F:** ToUnicode מסט מיפויים מפורש [cid, טקסט] —
 * הטקסט ב-UTF-16BE (תומך cluster מרובה-סקלרים/גרפמות מורכבות). */
function buildShapedToUnicode(entries) {
  const lines = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincemap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange'
  ];
  const rows = [];
  for (const [cid, text] of entries) {
    if (!Number.isSafeInteger(cid) || cid <= 0) continue;
    let hex = '';
    for (let i = 0; i < String(text).length; i++) {
      hex += String(text).charCodeAt(i).toString(16).padStart(4, '0');
    }
    if (!hex) hex = '0020';
    rows.push(`<${cid.toString(16).padStart(4, '0')}> <${hex}>`);
  }
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    lines.push(`${chunk.length} beginbfchar`, ...chunk, 'endbfchar');
  }
  lines.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
  return lines.join('\n');
}

/** **שלב F:** מחרוזת PDF hex עם BOM עבור ActualText (טקסט לוגי ב-UTF-16BE). */
function pdfActualTextHex(text) {
  let hex = 'feff';
  const s = String(text == null ? '' : text);
  for (let i = 0; i < s.length; i++) {
    hex += s.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return `<${hex}>`;
}

/**
 * כתיבת מסמך PDF שלם.
 * @param {object} opts
 * @param {Array} opts.pages — תוצר projectPage() לכל עמוד
 * @param {{w:number,h:number}} opts.pageSizeMm — גודל עמוד במ״מ (מרישום גדלי העמוד)
 * @param {object} opts.font — {subsetBytes, widthsUnits:Map(gid→units), unitsPerEm, cidOf:(ch)=>gid, charToGidEntries:()=>[ch,gid][]}
 * @param {object} [opts.font2] — **S4.15:** גופן משני (FrankReal-Bold — מילות-חלון):
 *   אותה צורה; מילים עם fontKey==='window' נציירות בו (/F2). בלעדיו — הכל ב-/F1.
 * @param {object} [opts.font5] — **S5.1:** גוף ההערה (Frank Ruhl Libre — fontKey
 *   'fnbody'): אותה צורה; /F5. בלעדיו — הערות ב-/F1 (התנהגות קודמת).
 * @param {object} [opts.font6] — **S5.1:** הערות-צד (Hadassah Friedlaender —
 *   fontKey 'margin'): אותה צורה; /F6. בלעדיו — הערות-צד ב-/F1.
 * @param {Array} [opts.extraFonts] — **S73 (תצוגה=ייצוא בגופנים):** גופנים
 *   דינמיים לפי משפחה — [{key, font, ascentEm?, descentEm?}]. מילה שה-fontKey
 *   שלה שווה ל-key מצוירת בגופן זה (/F7, /F8, … לפי הסדר). מיועד למשפחות
 *   הכותרות/השער/הכותרות-העליונות מההגדרות — כמו שה-DOM מציג. משפחה
 *   שלא סופקה כאן נופלת ל-/F1 (גוף הטקסט) — התנהגות קודמת.
 * @param {object} opts.settings — pdf-crop-marks, export-bleed-mm
 * @param {Array} [opts.outline] — [{title, page, level}] — סימניות מכותרות
 * @param {Array} [opts.tocLinks] — [{page, x, y, w, h, targetPage}] — קישורי TOC (px מהמקרן)
 * @returns {Buffer}
 */
function writePdf(opts) {
  const { pages, pageSizeMm, font, font2, font3, font4, font5, font6, settings, outline, tocLinks } = opts;
  // **D-121 (30.11 — הכרעת משתמש #4 "להוסיף תמיכה לתמונות"):** תמונות מסמך
  // (inline `#path/to/img.png.c50#`) מה-PageModel — מפת assetId → JPEG שהוכן
  // ב-Worker (document-image-raster; JPEG מעבר-ישיר, אחרים OffscreenCanvas).
  // מנופה לפי assetId — תמונה חוזרת מוטמעת פעם אחת.
  const docImages = (opts && opts.docImages instanceof Map) ? opts.docImages : null;
  const pdf = new PdfBuilder();

  const wPt = pageSizeMm.w * MM_TO_PT;
  const hPt = pageSizeMm.h * MM_TO_PT;
  // **D-06 / D-151 (17×24 = הקטנה אחידה של עמוד הפריסה כולו, כולל הגופן):** התוכן
  // נכתב בקואורדינטות עמוד הפריסה (wPt×hPt) ועטוף ב-cm אחיד; תיבות העמוד (Trim/
  // Media/Bleed), סימני החיתוך ומלבני הקישורים — בגודל עמוד הפלט. בלי outputScale
  // (ברירת המחדל) ⇒ זהה-ביטים.
  const outScale = (opts && opts.outputScale && Number(opts.outputScale.s) > 0) ? opts.outputScale : null;
  const boxWPt = outScale ? outScale.outWmm * MM_TO_PT : wPt;
  const boxHPt = outScale ? outScale.outHmm * MM_TO_PT : hPt;
  const scS = outScale ? Number(outScale.s) : 1;
  const scDx = outScale ? (boxWPt - wPt * scS) / 2 : 0;
  const scDy = outScale ? (boxHPt - hPt * scS) / 2 : 0;
  const bleedPt = (Number(settings['export-bleed-mm']) || 0) * MM_TO_PT;
  const cropMarks = settings['pdf-crop-marks'] === true;
  const pageCount = pages.length;

  // ---- הקצאת מזהים דטרמיניסטית מראש ----
  // מפת מזהים קבוע: 1 קטלוג, 2 דפים, 3 Type0, 4 CIDFont, 5 FontDescriptor,
  // 6 FontFile2 (stream), 7 ToUnicode (stream), 8 Outlines; 9 שמור; 10+ דינמי.
  const ID = {
    catalog: 1, pages: 2, type0: 3, cidFont: 4, fontDescriptor: 5, fontFile: 6, toUnicode: 7, outlines: 8
  };
  pdf.nextId = 10;
  // **S4.15:** מזהי הגופן המשני (קבועים — דטרמיניזם): 9 היה שמור; 4 נוספים דינמיים
  // מיד אחריו, לפני הדפים — סדר קבוע לכל הרצות.
  if (font2) {
    ID.type0b = 9;
    ID.cidFontb = pdf.reserve();
    ID.fontDescriptorb = pdf.reserve();
    ID.fontFileb = pdf.reserve();
    ID.toUnicodeb = pdf.reserve();
  }
  // **S4.26:** מזהי הגופן השלישי (DavidLibre-Bold — כותרות) — אחרי אלו של
  // font2, סדר קבוע לפני הדפים (דטרמיניזם).
  if (font3) {
    ID.type0c = pdf.reserve();
    ID.cidFontc = pdf.reserve();
    ID.fontDescriptorc = pdf.reserve();
    ID.fontFilec = pdf.reserve();
    ID.toUnicodec = pdf.reserve();
  }
  // **S4.26:** מזהי הגופן הרביעי (Frank Ruhl Libre — fallback לפיסוק שחסר
  // בגוף הראשי, כמו מחסנית ה-CSS בדפדפן).
  if (font4) {
    ID.type0d = pdf.reserve();
    ID.cidFontd = pdf.reserve();
    ID.fontDescriptord = pdf.reserve();
    ID.fontFiled = pdf.reserve();
    ID.toUnicoded = pdf.reserve();
  }
  // **S5.1:** מזהי הגופן החמישי (Frank Ruhl Libre — גוף ההערה, /F5) והשישי
  // (Hadassah Friedlaender — הערות-צד, /F6) — אותו סדר קבוע (דטרמיניזם).
  if (font5) {
    ID.type0e = pdf.reserve();
    ID.cidFonte = pdf.reserve();
    ID.fontDescriptore = pdf.reserve();
    ID.fontFilee = pdf.reserve();
    ID.toUnicodee = pdf.reserve();
  }
  if (font6) {
    ID.type0f = pdf.reserve();
    ID.cidFontf = pdf.reserve();
    ID.fontDescriptorf = pdf.reserve();
    ID.fontFilef = pdf.reserve();
    ID.toUnicodef = pdf.reserve();
  }
  // **S73 (גופנים דינמיים — תצוגה=ייצוא):** משפחות נוספות (כותרות/שער/כותרות
  // עליונות מההגדרות). מזהים דטרמיניסטיים — 5 ברצף לכל גופן, בסדר המערך
  // שנקבע מראש ב-export-api (מיון לפי key) — ייצוא כפול ⇒ בתים זהים.
  const extraFonts = [];
  for (const ef of (opts.extraFonts || [])) {
    if (!ef || !ef.font) continue;
    extraFonts.push({
      key: String(ef.key),
      font: ef.font,
      ascentEm: Number.isFinite(ef.ascentEm) ? ef.ascentEm : 0.8,
      descentEm: Number.isFinite(ef.descentEm) ? ef.descentEm : 0.2,
      ids: { type0: pdf.reserve(), cidFont: pdf.reserve(), fontDescriptor: pdf.reserve(), fontFile: pdf.reserve(), toUnicode: pdf.reserve() }
    });
  }
  /** מפת key → {font, name} לציור מיידי ב-emitWord (נתיב יחיד). */
  const extraByKeys = new Map(extraFonts.map((ef, i) => [ef.key, { font: ef.font, name: `F${7 + i}` }]));
  // **TYP-SHAPING-01 שלב F (אופט-אין):** גופני ה-glyph המעוצבים (מתת-גופנים
  // לפי GID — export-api אוסף את הסטים מהמודל). מזהים דטרמיניסטיים 5-ברצף
  // לפי סדר המערך; שמות /S1../Sn. ברירת מחדל — מערך ריק, אפס שינוי.
  const shapedFontEntries = [];
  for (const sf of (opts.shapedFonts || [])) {
    if (!sf || !sf.subsetBytes || typeof sf.cidOf !== 'function') continue;
    shapedFontEntries.push({
      fontId: String(sf.fontId),
      sourceHash: String(sf.sourceHash),
      font: sf,
      ids: { type0: pdf.reserve(), cidFont: pdf.reserve(), fontDescriptor: pdf.reserve(), fontFile: pdf.reserve(), toUnicode: pdf.reserve() },
      name: `S${shapedFontEntries.length + 1}`
    });
  }
  const shapedFontBy = new Map(shapedFontEntries.map((e) => [e.fontId + '|' + e.sourceHash, e]));
  // **עיצובי שערים עשירים (תיקון DOM≠PDF):** תמונות JPEG מרוסטרות מה-SVG
  // המקורי (svg-raster — אותו דיו שה-DOM מציב). מזהים דטרמיניסטיים לפי
  // סדר הופעה ראשון בעמודים; עיטור בעל raster אינו מצויר וקטורית עוד
  // (התמונה מכסה את מלוא ה-SVG — ציור כפול היה מכפיל דיו).
  const imageEntries = [];
  const imageByRaster = new Map();
  for (const pg of pages) {
    for (const d of (pg.decorations || [])) {
      if (!d || !isRaster(d.raster)) continue;
      if (!imageByRaster.has(d.raster)) {
        const entry = { raster: d.raster, id: pdf.reserve(), name: `Im${imageEntries.length + 1}` };
        imageByRaster.set(d.raster, entry);
        imageEntries.push(entry);
      }
    }
    // **D-121 (הכרעה #4):** תמונות מסמך (inline #path#) — XObject ייעודי לפי
    // assetId (דדופליקציה טבעית: תמונה חוזרת = עצם אחד), מוכנסות לכל
    // המפתחות שנמצאו בעמודים ובכלל. חסר רסטר (נכס לא פוענח/סביבה בלי
    // OffscreenCanvas) ⇒ התמונה אינה מצוירת ואינה מוטמעת — המפתחות
    // מדווחים על ידי הפרוטוקול (missing), לא השמטה שקטה בכותב.
    // **תיקון alpha (29.11, §7.4.2):** רסטר מסמך הוא אחד משניים — אטום
    // ({jpeg} — DCTDecode כמקודם) או שקוף ({rgb,smask} — FlateDecode+SMask,
    // הוכן ב-document-image-raster מנתוני הפיקסלים). כך גם עיטורים.
    for (const im of (pg.images || [])) {
      const raster = im && im.assetId != null && docImages ? docImages.get(String(im.assetId)) : null;
      if (!raster || !(raster.jpeg || (raster.rgb && raster.smask))) continue;
      if (!imageByRaster.has(raster)) {
        const entry = { raster, id: pdf.reserve(), name: `Im${imageEntries.length + 1}` };
        imageByRaster.set(raster, entry);
        imageEntries.push(entry);
      }
    }
  }
  for (const entry of imageEntries) {
    if (entry.raster.rgb && entry.raster.smask) {
      // **תיקון alpha (29.11, §7.4.2):** תמונת מסמך שקופה — שני אובייקטים:
      // התמונה (DeviceRGB FlateDecode) + /SMask (DeviceGray FlateDecode).
      // הנתונים כבר נדחסו ב-zlib (CompressionStream 'deflate') — פורמט
      // FlateDecode של PDF מילולית. שקיפות נשמרת זהה ל-DOM (data:URI).
      const rgb = entry.raster.rgb;
      const sm = entry.raster.smask;
      const smaskId = pdf.reserve();
      entry.smaskId = smaskId;
      const head = Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${entry.raster.w} /Height ${entry.raster.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /SMask ${smaskId} 0 R /Length ${rgb.length} >>\nstream\n`, 'latin1');
      pdf.put(entry.id, Buffer.concat([head, Buffer.from(rgb), Buffer.from('\nendstream', 'latin1')]));
      const shead = Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${entry.raster.w} /Height ${entry.raster.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${sm.length} >>\nstream\n`, 'latin1');
      pdf.put(smaskId, Buffer.concat([shead, Buffer.from(sm), Buffer.from('\nendstream', 'latin1')]));
      continue;
    }
    const jpeg = entry.raster.jpeg;
    const head = Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${entry.raster.w} /Height ${entry.raster.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, 'latin1');
    pdf.put(entry.id, Buffer.concat([head, Buffer.from(jpeg), Buffer.from('\nendstream', 'latin1')]));
  }
  const pageIds = pages.map(() => pdf.reserve());
  const contentIds = pages.map(() => pdf.reserve());
  const linkIds = new Map(); // pageIndex → [ids]
  for (const link of tocLinks || []) {
    if (!linkIds.has(link.page)) linkIds.set(link.page, []);
    linkIds.get(link.page).push(pdf.reserve());
  }
  const outlineItems = (outline || []).map(o => ({ ...o, id: pdf.reserve() }));

  // ---- עץ הסימניות: היררכיה לפי level ----
  const stack = [];
  const roots = [];
  for (const it of outlineItems) {
    while (stack.length && stack[stack.length - 1].level >= it.level) stack.pop();
    it.parent = stack.length ? stack[stack.length - 1] : null;
    it.children = [];
    if (!it.parent) roots.push(it); else it.parent.children.push(it);
    stack.push(it);
  }
  const flatOrder = [];
  const walk = (list) => { for (const x of list) { flatOrder.push(x); walk(x.children); } };
  walk(roots);
  for (const list of [roots, ...flatOrder.filter(f => f.children.length).map(f => f.children)]) {
    for (let i = 0; i < list.length; i++) { list[i].prev = list[i - 1] || null; list[i].next = list[i + 1] || null; }
  }

  // ---- תוכן לכל עמוד (content streams) ----
  const contents = pages.map((pg) => {
    const ops = [];
    if (outScale) ops.push(`q ${scS.toFixed(6)} 0 0 ${scS.toFixed(6)} ${round2(scDx)} ${round2(scDy)} cm`);
    // רקע שנוגע בקצה העמוד נמשך באותו צד גם אל שולי החיתוך (export-bleed-mm), כדי שלא יישאר פס לבן אחרי החיתוך:
    // צבע על כל העמוד, תמונה על כל העמוד, וגם הפסים של השערים המובנים, שנוגעים רק בחלק מהקצוות
    const bleedIn = bleedPt / scS;
    const fullPage = (d) => bleedIn > 0.01 && Math.abs(d.x) < 1 && Math.abs(d.y) < 1 && d.w >= pg.width - 1 && d.h >= pg.height - 1;
    const edgeOps = (d) => {
      if (!(bleedIn > 0.01) || !d.ink || d.ink.type !== 'rect' || !d.ink.color || d.ink.stroke) return d.pdfOps;
      const l = d.x < 1 ? bleedIn : 0, r = d.x + d.w > pg.width - 1 ? bleedIn : 0, t = d.y < 1 ? bleedIn : 0, b = d.y + d.h > pg.height - 1 ? bleedIn : 0;
      if (!(l || r || t || b)) return d.pdfOps;
      return [`${d.ink.color.map(round2).join(' ')} rg ${round2(d.x * PX_TO_PT - l)} ${round2(hPt - (d.y + d.h) * PX_TO_PT - b)} ${round2(d.w * PX_TO_PT + l + r)} ${round2(d.h * PX_TO_PT + t + b)} re f`];
    };
    for (const d of (pg.decorations || [])) if (isUnderText(d) && d.source !== 'custom-style') ops.push('q', ...edgeOps(d), 'Q');
    // **עיצובי שערים מרוסטרים — רקע לפני כל דיו אחר:** התמונה מצוירת ראשונה
    // (מתחת לטקסט ולעיטורים) בתיבת העיטור בדיוק (px→pt, היפוך y) — אותה
    // גיאומטריה כמו ה-DOM (תיבת העיטור המוחלטת).
    for (const d of (pg.decorations || [])) {
      const entry = d && d.raster ? imageByRaster.get(d.raster) : null;
      if (!entry) continue;
      const xPt = d.x * PX_TO_PT;
      const yTopPt = hPt - (d.y + d.h) * PX_TO_PT;
      const b = fullPage(d) ? bleedIn : 0;
      ops.push(`q ${round2(d.w * PX_TO_PT + 2 * b)} 0 0 ${round2(d.h * PX_TO_PT + 2 * b)} ${round2(xPt - b)} ${round2(yTopPt - b)} cm /${entry.name} Do Q`);
    }
    for (const d of (pg.decorations || [])) if (isUnderText(d) && d.source === 'custom-style') ops.push('q', ...d.pdfOps, 'Q'); // מעל רקע העמוד, מתחת לטקסט
    // **D-121 (הכרעה #4 — תמונות מסמך):** ציור תמונות ה-inline מהמודל —
    // אחרי עיטורי הרקע, לפני כל דיו טקסט. הגיאומטריה הסופית (x/y/w/h
    // ב-px@96) מה-PageModel בלבד (§4.2 — ההחלטות התקבלו בתכנון); הכותב
    // רק מקרין px→pt + היפוך y — כמו עיטורי הרסטר. רסטר חסר ⇒ דילוג
    // מתועד (הפרוטוקול מדווח missing; אין השלמה שקטה).
    for (const im of (pg.images || [])) {
      if (!im || im.x == null || im.y == null || im.w == null || im.h == null) continue;
      const raster = im.assetId != null && docImages ? docImages.get(String(im.assetId)) : null;
      if (!raster || !(raster.jpeg || (raster.rgb && raster.smask))) continue;
      const entry = imageByRaster.get(raster);
      if (!entry) continue;
      const ixPt = im.x * PX_TO_PT;
      const iyTopPt = hPt - (im.y + im.h) * PX_TO_PT;
      ops.push(`q ${round2(im.w * PX_TO_PT)} 0 0 ${round2(im.h * PX_TO_PT)} ${round2(ixPt)} ${round2(iyTopPt)} cm /${entry.name} Do Q`);
    }
    // **S6.0 (R5-M2 — צבע דביק):** מצב מילוי נוכחי לכל אורך מסלול התוכן
    // של העמוד. בעבר 'rg' נפלט רק למילים צבועות ולא אופס לעולם ⇒ מילה
    // צבועה (הערת-שוליים אפורה) צבעה את כל הטקסט שאחריה בעמוד — הערות
    // שוליים, גיליון וכותרות (נמדד: #404040 מדביק עד סוף העמוד).
    let fillState = '0 0 0';
    const emitFill = (color) => {
      if (Array.isArray(color) && color.length === 3) {
        const cs = `${round2(color[0])} ${round2(color[1])} ${round2(color[2])} rg`;
        if (cs !== fillState) { ops.push(cs); fillState = cs; }
      } else if (fillState !== '0 0 0') {
        ops.push('0 0 0 rg'); fillState = '0 0 0';
      }
    };
    // **D-89 (צבע פר-מילה):** rgb 0..1 על המילה (כותרת עליונה בכחול-הייחוס
    // #0F1749, בלוקי השער האחורי) — ברירת מחדל שחור (0 0 0 rg מרומז ב-PDF).
    /** **TYP-SHAPING-01 שלב F:** ציור מילה מעוצבת מהמודל — GID-ים ומיקומים
     * סופיים בלבד (חוזה שלב F: אין ציור cmap לפר-תו ואין היפוך מקומי).
     * סדר ציור: שמאל→ימין לפי הסדר החזותי שנקבע בשלב E (UAX#9 L2) ופלט
     * HarfBuzz (שכבר פולט סדר חזותי שמאל→ימין בריצת RTL — בלי היפוך נוסף).
     * מיקום פר-גליף אבסולוטי דרך התקנות TJ/Ts — אין סחיפה של עיגולים. */
    const emitShapedWord = (sg, lnShapedFonts, xPx, yPx, color, bold, wordText) => {
      // **C-01 (TXT-LAYER-01 — תיקון שורש):**
      // 1. HarfBuzz פולט את גליפי ריצת RTL כבר בסדר חזותי (שמאל→ימין) — אסור להפוך
      //    את seg.g (ההיפוך הכפול הפך גם את הדיו וגם את שכבת הטקסט).
      // 2. ToUnicode של הגופן המעוצב נבנה ישירות מ-cmap של הגופן המקורי (1:1 לכל
      //    אות וסימן ניקוד), כך שגם pdftotext (Poppler), גם Chrome (PDFium) וגם
      //    PyMuPDF מחלצים את המילה העברית בסדר הנכון בלי פיצול TJ ובלי היפוך חוזר.
      // 3. עטיפת מילת RTL ב-/ActualText לוגי גורמת ל-Poppler להפוך אותה שוב במעבר
      //    ה-bidi; לכן /ActualText ברמת המילה נשמר רק לריצות LTR מרובות-גליפים.
      const hasRtl = Array.isArray(sg.segs) && sg.segs.some((s) => s.rev === true);
      const useActualText = sg.at === true && !hasRtl;
      if (useActualText) {
        ops.push(`/Span << /ActualText ${pdfActualTextHex(sg.t != null ? sg.t : '')} >> BDC`);
      }
      emitFill(color);
      const strokeRgb = bold
        ? (Array.isArray(color) && color.length === 3 ? `${round2(color[0])} ${round2(color[1])} ${round2(color[2])}` : '0 0 0')
        : null;
      const baselinePt = hPt - yPx * PX_TO_PT;
      for (const seg of sg.segs) {
        const fnt = lnShapedFonts[seg.f];
        const entry = fnt ? shapedFontBy.get(String(fnt.fontId) + '|' + String(fnt.sourceHash)) : null;
        if (!entry) {
          const err = new Error('shaped-font-missing-in-writer:' + (fnt ? fnt.fontId : 'idx' + seg.f));
          err.code = 'shaped-font-missing-in-writer';
          throw err;
        }
        const f = entry.font;
        // **M1.3 (BIDI-NUMPREFIX-01):** אותו סדר ציור חזותי כמו ב-DOM — החלפת
        // הבלוקים בציור בלבד; המודל ו-modelSha אינם משתנים (תצוגה = PDF).
        const paintGlyphs = paintOrderForSegment(seg, wordText != null ? wordText : sg.t);
        let totalUnits = 0;
        for (const g of paintGlyphs) totalUnits += g[2];
        if (!(totalUnits > 0) || !(seg.w > 0)) continue; // פרוסה של תווי-בקרה — אפס דיו
        const scale = seg.w / totalUnits;             // px ליחידת גופן (מהמודל)
        const sizePtOut = Math.round(scale * fnt.unitsPerEm * PX_TO_PT * 10000) / 10000;
        // **D-175 (BOLD-PDF-01):** הדגשה סינתטית ב-PDF (fill+stroke 2 Tr בתוך q/Q)
        // לשורות/מילים עם bold=true — תואם font-weight:700 / stroke בתצוגת DOM.
        if (bold) ops.push(`q ${strokeRgb} RG ${round2(sizePtOut * 0.025)} w 1 j 2 Tr`);
        let modelFlowPx = seg.o;
        let penPt = null;
        const tj = [];
        const flushTj = () => {
          if (tj.length) { ops.push(`[${tj.join(' ')}] TJ`); tj.length = 0; }
        };
        for (const g of paintGlyphs) {
          const gid = g[0];
          const axUnits = g[2];
          const dxUnits = g[4];
          const dyUnits = g[5];
          const cid = f.cidOf(gid);
          if (!cid) {
            const err = new Error('shaped-gid-not-in-subset:' + gid);
            err.code = 'shaped-gid-not-in-subset';
            throw err;
          }
          const targetOriginPt = (xPx + modelFlowPx + dxUnits * scale) * PX_TO_PT;
          if (penPt === null) {
            ops.push(`BT /${entry.name} ${sizePtOut} Tf ${round2(targetOriginPt)} ${round2(baselinePt)} Td`);
            penPt = targetOriginPt;
          }
          const needRise = dyUnits !== 0;
          const dispPt = targetOriginPt - penPt;
          const n = Math.round((-dispPt * 1000 / sizePtOut) * 100) / 100;
          const hex = cid.toString(16).padStart(4, '0');
          if (needRise) {
            flushTj();
            const risePt = round2(dyUnits * scale * PX_TO_PT);
            ops.push(`${risePt} Ts`);
            ops.push(`[${n !== 0 ? `${n} ` : ''}<${hex}>] TJ`);
            ops.push('0 Ts');
          } else {
            if (Math.abs(n) >= 0.01) tj.push(String(n));
            tj.push(`<${hex}>`);
          }
          const wUnits = f.widthsUnits.get(cid);
          const wv = Math.round(((wUnits != null ? wUnits : 0) / f.unitsPerEm) * 1000);
          penPt = targetOriginPt + (wv / 1000) * sizePtOut;
          modelFlowPx += axUnits * scale;
        }
        flushTj();
        ops.push('ET');
        if (bold) ops.push('Q');
      }
      if (useActualText) ops.push('EMC');
    };
    const emitWord = (text, xPx, yPx, sizePt, fontKey, color, sg, lnShapedFonts, bold) => {
      // **TYP-SHAPING-01 שלב F (אופט-אין):** מילה עם רשומת glyph מעוצבת
      // מצוירת מהגליפים/המיקומים שבמודל — ציור GID מפורש (Identity-H,
      // CID=GID של תת-הגופן), התקדמויות/היסטים מה-shaping, ActualText
      // לנאמנות החילוץ. אין פילבק שקט: גופן מעוצב חסר = שגיאה מקודדת.
      if (sg && sg.v === 1 && Array.isArray(sg.segs) && sg.segs.length && Array.isArray(lnShapedFonts)) {
        emitShapedWord(sg, lnShapedFonts, xPx, yPx, color, bold, text);
        return;
      }
      // **S4.15:** מילת-חלון בגופן המשני (FrankReal-Bold) — כמו המקור;
      // **S4.26:** כותרות בגופן השלישי (DavidLibre-Bold — כמו הייחוס);
      // **S4.26 (פיצול גליפים):** תווים שחסרים בגוף הראשי (פיסוק בסיסי
      // בגוטמן רש"י: ' . ׳) מצוירים בגופן ה-fallback (/F4) — המשך אותה
      // פעולת טקסט, העט ממשיך מאליו אחרי כל Tj.
      // **S5.1 (תיקון C4 + הרחבת ה-fallback לכל הגופנים):** הרשת כעת
      // פר-תו לכל גופן (F1..F6): תו שחסר בגופן המילה נופל לגוף הטקסט (/F1)
      // ורק אז ל-/F4. בעבר תו חסר ב-/F2 או //F3 הושמט בשקט מה-PDF
      // (הדפדפן הציג אותו — תצוגה ≠ ייצוא). פורמט ה-bytes של המקרים
      // הקיימים נשמר בדיוק (מסלול יחיד = המסלול הפשוט הקודם;
      // מסלול מרובה = פורמט ה-F4 הקודם).
      // **S73 (תצוגה=ייצוא בגופנים):** משפחה דינמית — ה-fontKey של המילה הוא
      // שם המשפחה מההגדרות (למשל 'Lia Sgula' בכותרת השער); היא נמדדת
      // באותו גופן במקרן ומצוירת כאן בתת-הגופן הייעודי (/F7…) — כמו ה-DOM.
      // משפחה שלא סופקה ⇒ המשך לשרשרת הקיימת (window/heading/fnbody/margin/F1).
      const ex = fontKey != null ? extraByKeys.get(fontKey) : null;
      const useF2 = !ex && font2 && fontKey === 'window';
      const useF3 = !ex && font3 && fontKey === 'heading';
      const useF5 = !ex && font5 && fontKey === 'fnbody';
      const useF6 = !ex && font6 && fontKey === 'margin';
      const f = ex ? ex.font : (useF2 ? font2 : (useF3 ? font3 : (useF5 ? font5 : (useF6 ? font6 : font))));
      const fName = ex ? ex.name : (useF2 ? 'F2' : (useF3 ? 'F3' : (useF5 ? 'F5' : (useF6 ? 'F6' : 'F1'))));
      const chars = [...String(text)].filter(ch => {
        const cp = ch.codePointAt(0);
        return cp >= 0x20 && cp !== 0x7F && !invisible(cp);
      // **S6.0 (R7-M3 — NBSP נעלם ב-PDF):** גופני Frank אינם ממפים U+00A0
      // ⇒ התו הושמט בשקט מהייצוא והמילים הודבקו. כעת NBSP ממופה לרווח
      // רגיל (הדפדפן מציג רווח — עתה גם ה-PDF).
      }).map(ch => (ch === '\u00A0' ? ' ' : ch));
      const visual = visualOrderRtl(chars);
      if (!visual.length) return;
      // ריצות פר-תו: הגופן הראשי של המילה; חסר ⇒ /F1 (גוף); חסר גם שם
      // וקיים ב-/F4 ⇒ /F4. תו שאינו בשום גופן מושמט (כמו קודם — tofu).
      const runs = [];
      for (const ch of visual) {
        let rn = fName, rf = f;
        if (f.cidOf(ch) === 0) {
          if (font.cidOf(ch) !== 0) { rn = 'F1'; rf = font; }
          else if (font4 && font4.cidOf(ch) !== 0) { rn = 'F4'; rf = font4; }
          else continue;
        }
        if (runs.length && runs[runs.length - 1].name === rn) runs[runs.length - 1].chars.push(ch);
        else runs.push({ name: rn, font: rf, chars: [ch] });
      }
      if (!runs.length) return;
      // **S6.0 (R5-M2):** הצבע נפלט פעם אחת לפני המסלולים — עם איפוס
      // מפורש כשהמילה אינה צבועה והקודם היה צבוע (בעבר: הצבע נדבק).
      emitFill(color);
      const emitBoldOpen = () => {
        if (!bold) return;
        const rgb = Array.isArray(color) && color.length === 3
          ? `${round2(color[0])} ${round2(color[1])} ${round2(color[2])}` : '0 0 0';
        ops.push(`q ${rgb} RG ${round2(sizePt * 0.025)} w 1 j 2 Tr`);
      };
      if (runs.length === 1) {
        // מסלוק יחיד — פורמט ה-bytes של המסלול הפשוט הקודם (ללא שינוי כש-!bold)
        let out = '';
        for (const ch of runs[0].chars) {
          const g = runs[0].font.cidOf(ch);
          if (g) out += g.toString(16).padStart(4, '0');
        }
        if (!out) return;
        emitBoldOpen();
        ops.push(`BT /${runs[0].name} ${round2(sizePt)} Tf ${round2(xPx * PX_TO_PT)} ${round2(hPt - yPx * PX_TO_PT)} Td <${out}> Tj ET`);
        if (bold) ops.push('Q');
        return;
      }
      // מסלוק מרובה — פורמט ה-F4 הקודם (BT x y Td; פר-ריצה /Fn sz Tf <hex> Tj; ET)
      emitBoldOpen();
      ops.push(`BT ${round2(xPx * PX_TO_PT)} ${round2(hPt - yPx * PX_TO_PT)} Td`);
      for (const run of runs) {
        let hex = '';
        for (const ch of run.chars) {
          const g = run.font.cidOf(ch);
          if (g) hex += g.toString(16).padStart(4, '0');
        }
        if (hex) ops.push(`/${run.name} ${round2(sizePt)} Tf <${hex}> Tj`);
      }
      ops.push('ET');
      if (bold) ops.push('Q');
    };
    const emitLines = (lines) => {
      for (const ln of lines) {
        // **S12 (parity):** בסיס השורה מהמקרן (מודל תיבת שורה CSS — half-leading+ascent)
        const baselineY = ln.baselineY != null ? ln.baselineY : ln.y + ln.h - ln.sizePt * (96 / 72) * 0.78;
        const lineBold = ln.bold === true;
        // **S4.9 (legacy IMUD):** מילים עם גודל/בסיס משלהן (מילת-חלון 1.5×, סמני הערות)
        // **P1 (D-107ג — מילות-תמונה אינן דיו):** מילת-תמונה (img=true) אינה
        // נכתבת כטקסט — הדיו הוא XObject התמונה ממלאי העמוד (כמו ה-DOM).
        for (const w of ln.words) {
          if (w.img) continue;
          const wy = w.baselineY != null ? w.baselineY : baselineY;
          const ws = w.sizePt || ln.sizePt;
          const wBold = lineBold || w.bold === true;
          if (!w.sg && Array.isArray(w.parts) && w.parts.length) {
            // **C-02 (INLINE-TABLE-01 / S1-ARCH3):** ציור קטעי גופן מעורבים במילה אחת
            // באותו סדר וקואורדינטות כמו pagemodel-dom-renderer (V-10 תצוגה=ייצוא).
            const hasRtl = /[\u0590-\u05ff\u0600-\u06ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(String(w.text || ''));
            let offPx = hasRtl ? (Number(w.w) || 0) : 0;
            for (const pt of w.parts) {
              const pw = Number(pt.w) || 0;
              const px = hasRtl ? (w.x + offPx - pw) : (w.x + offPx);
              offPx = hasRtl ? (offPx - pw) : (offPx + pw);
              emitWord(pt.text, px, wy, ws, pt.fontKey != null ? pt.fontKey : w.fontKey, w.color, null, null, wBold);
            }
            continue;
          }
          emitWord(w.text, w.x, wy, ws, w.fontKey, w.color, w.sg, ln.shapedFonts, wBold);
        }
      }
    };
    if (pg.spanning) emitLines(pg.spanning.lines);
    emitLines(pg.lines);
    // מרזב הערות — סמן + מילות ההערה (מימין לשמאל); בסיס מהמקרן
    for (const fn of pg.footnotes) {
      if (fn.area === 'endnote-page') continue; // רישום בלבד: הערות הסיום כבר נדפסו עם השורות (area: 'endnotes')
      if (fn.words && fn.words.length) {
        // **D-89 (דיווח משתמש: "בהערות השוליים יש מילים אחת על השניה"):**
        // בסיס פר-מילה מהמקרן (פר-שורה) — בעבר baselineY אחד לכל ההערה
        // וכל שורות הערה רבת-שורות נערמו זו על זו.
        for (const w of fn.words) emitWord(w.text, w.x, w.baselineY != null ? w.baselineY : fn.baselineY, w.sizePt || 8.5, w.fontKey, w.color);
        continue;
      }
      const fs = 11;
      const baseY = fn.baselineY != null ? fn.baselineY : fn.y + 9;
      let x = fn.x + fn.w - 4;
      // **S73:** צבע סמן ההערה — כצבע גוף ההערה מההגדרות (ברירת מחדל שחור)
      if (fn.marker) { emitWord(fn.marker, x - 14, baseY, fs, null, fn.color); x -= 18; }
      let cx = x;
      for (const w of fn.text.split(/\s+/).filter(Boolean)) {
        cx -= 8.2;
        emitWord(w, cx, baseY, fs);
      }
    }
    // **T73-F3 (D-126):** פתרון הגופן של הגיליון + התקדמות תו — למירכוז המספר
    // במסגרת floral (אותו סדר פתרון כמו emitWord: extra → F2/F3/F5/F6 → F1).
    const folioFontOf = (fontKey) => {
      const ex = fontKey != null ? extraByKeys.get(fontKey) : null;
      if (ex) return ex.font;
      if (font2 && fontKey === 'window') return font2;
      if (font3 && fontKey === 'heading') return font3;
      if (font5 && fontKey === 'fnbody') return font5;
      if (font6 && fontKey === 'margin') return font6;
      return font;
    };
    const advancePtOf = (f, ch, sizePt) => {
      const gid = f.cidOf(ch);
      if (!gid || !f.widthsUnits || !f.unitsPerEm) return 0;
      const units = f.widthsUnits.get ? f.widthsUnits.get(gid) : null;
      if (units == null) return 0;
      return (units / f.unitsPerEm) * sizePt;
    };
    // גיליון — מקור יחיד (D-81): מיקום/רוחב מהקרן; נפילה לנוסחה הישנה רק אם חסר
    // **S73:** גופן/צבע הגיליון מההגדרות (page-num-font/page-num-color) —
    // כמו ה-DOM; fontKey של משפחה רשומה מצויר בגופן שלה, אחרת גוף הטקסט.
    if (pg.folio && pg.folio.text) {
      const fw = pg.folio.w != null ? pg.folio.w : pg.folio.text.length * 6;
      const fx = pg.folio.x != null ? pg.folio.x : pg.width / 2 - fw / 2;
      const fy = pg.folio.baselineY != null ? pg.folio.baselineY : pg.folio.y + 10;
      // **T73-F3 (D-126 — הכרעת משתמש 01.12): דיו מסגרת הגיליון גם ב-PDF.**
      // עד כאן המסגרות המצוירות היו ב-DOM בלבד: circle/square (badge CSS) לא
      // הופיעו כאן כלל; floral — תווי U+2766 הושמטו מהטקסט (אינם באף גופן
      // מוטמע שנבדק — 444) והמספר נפל ממורכז. כעת: circle/square — טבעת/תיבה
      // במדדי ה-badge של ה-DOM (CSS: תוכן 22/20px, border 1.2px #333, radius
      // 50%/3px); floral — המספר ממורכז + שני פלרונים וקטוריים משני צדדיו
      // (קירוב ❦). הגיאומטריה מה-PageModel בלבד (folio.x/w/y/baselineY) —
      // אין מדידה חדשה ואין החלטת פריסה חדשה; הכותב מקרין בלבד (כמו סימני
      // החיתוך). ברירת המחדל none — פלט זהה-ביטים לקודם.
      const frameV = String(settings['page-num-frame'] || 'none');
      if (frameV === 'floral') {
        // המספר בלבד, ממורכז בתיבת הגיליון — כמו ב-DOM (התווית המלאה
        // "❦ n ❦" ממורכזת שם; המספר במרכזה). הפלרונים נצבעים לאחר הטקסט.
        const sizePt = pg.folio.sizePt || 10;
        const numText = String(pg.folio.text).replace(/\u2766/g, '').trim();
        if (numText) {
          // רוחב המספר לפי התקדמויות תת-הגופן (אותו פתרון-גופן כמו emitWord)
          const ffn = folioFontOf(pg.folio.fontKey || null);
          let numWpt = 0;
          for (const ch of numText) numWpt += advancePtOf(ffn, ch, sizePt);
          if (numWpt <= 0) numWpt = sizePt * 0.6;
          const cxPt = (fx + fw / 2) * PX_TO_PT;
          emitWord(numText, (cxPt - numWpt / 2) / PX_TO_PT, fy, sizePt, pg.folio.fontKey || null, pg.folio.color);
          // שני פלרונים וקטוריים (לב-פרחוני + גיד מרכזי) — גודל ~0.7em, מרווח
          // 0.35em, צבע הגיליון (כמו הטקסט ב-DOM). מיקום אנכי: מרכז חזותי
          // הסמן (בסיס השורה ‎− 0.3em‎) — גובה האותיות.
          const flW = 0.72 * sizePt, flH = 0.64 * sizePt, gap = 0.35 * sizePt;
          const sizePx = sizePt * (96 / 72);
          const cGlyphPx = fy - 0.30 * sizePx;
          const cGlyphPt = hPt - cGlyphPx * PX_TO_PT;
          const fc = (Array.isArray(pg.folio.color) && pg.folio.color.length === 3) ? pg.folio.color : [0, 0, 0];
          const colOp = `${round2(fc[0])} ${round2(fc[1])} ${round2(fc[2])}`;
          for (const x0 of [cxPt - numWpt / 2 - gap - flW, cxPt + numWpt / 2 + gap]) {
            const P = (ux, uy) => `${round2(x0 + ux * flW)} ${round2(cGlyphPt + (uy - 0.5) * flH)}`;
            ops.push(`${colOp} rg`);
            ops.push(`${P(0.5, 0.03)} m`);
            ops.push(`${P(0.24, 0.22)} ${P(0.10, 0.42)} ${P(0.12, 0.60)} c`);
            ops.push(`${P(0.14, 0.78)} ${P(0.32, 0.88)} ${P(0.5, 0.72)} c`);
            ops.push(`${P(0.68, 0.88)} ${P(0.86, 0.78)} ${P(0.88, 0.60)} c`);
            ops.push(`${P(0.90, 0.42)} ${P(0.76, 0.22)} ${P(0.5, 0.03)} c`);
            ops.push('h f');
            // גיד מרכזי (קו דק מהקצה התחתון על עומק הלב)
            ops.push(`${colOp} RG ${round2(0.07 * sizePt)} w`);
            ops.push(`${P(0.5, 0.10)} m ${P(0.5, 0.68)} l S`);
          }
        }
      } else {
        emitWord(pg.folio.text, fx, fy, pg.folio.sizePt || 10, pg.folio.fontKey || null, pg.folio.color);
      }
      if (frameV === 'circle' || frameV === 'square') {
        // מרכז המסגרת = מרכז תיבת השורה (ה-badge ב-DOM ממורכז על השורה:
        // y+lineHeight/2 = (y+baselineY)/2 — הנוסחה של הפרויקטור).
        const sizePt = pg.folio.sizePt || 10;
        const yTop = pg.folio.y != null ? pg.folio.y : fy - Math.round(1.2 * sizePt * (96 / 72));
        const cxFr = (fx + fw / 2) * PX_TO_PT;
        const cyFr = hPt - ((yTop + fy) / 2) * PX_TO_PT;
        // מדדי ה-badge (CSS .page-num-frame-circle/box; content-box 22/20px)
        const wPx = Math.max(22, fw) + (frameV === 'circle' ? 4.4 : 10.4);
        const hPx = frameV === 'circle' ? 24.4 : 23.4;
        const wBox = wPx * PX_TO_PT, hBox = hPx * PX_TO_PT;
        const x0 = cxFr - wBox / 2, y0 = cyFr - hBox / 2;
        ops.push(`0.9 w 0.2 0.2 0.2 RG`); // border 1.2px×0.75; #333 — כמו ה-CSS
        if (frameV === 'circle') {
          // אליפסה (radius 50%) — 4 עקומות בזייה עם קבוע 0.5523
          const rx = wBox / 2, ry = hBox / 2, k = 0.5523, ox = rx * k, oy = ry * k;
          ops.push(`${round2(cxFr - rx)} ${round2(cyFr)} m`);
          ops.push(`${round2(cxFr - rx)} ${round2(cyFr + oy)} ${round2(cxFr - ox)} ${round2(cyFr + ry)} ${round2(cxFr)} ${round2(cyFr + ry)} c`);
          ops.push(`${round2(cxFr + ox)} ${round2(cyFr + ry)} ${round2(cxFr + rx)} ${round2(cyFr + oy)} ${round2(cxFr + rx)} ${round2(cyFr)} c`);
          ops.push(`${round2(cxFr + rx)} ${round2(cyFr - oy)} ${round2(cxFr + ox)} ${round2(cyFr - ry)} ${round2(cxFr)} ${round2(cyFr - ry)} c`);
          ops.push(`${round2(cxFr - ox)} ${round2(cyFr - ry)} ${round2(cxFr - rx)} ${round2(cyFr - oy)} ${round2(cxFr - rx)} ${round2(cyFr)} c`);
          ops.push('S');
        } else {
          // תיבה מעוגלת (radius 3px×0.75) — 4 קשתות פינה בזייה
          const r = 3 * PX_TO_PT, kr = r * 0.5523;
          ops.push(`${round2(x0 + r)} ${round2(y0)} m ${round2(x0 + wBox - r)} ${round2(y0)} l`);
          ops.push(`${round2(x0 + wBox - r + kr)} ${round2(y0)} ${round2(x0 + wBox)} ${round2(y0 + r - kr)} ${round2(x0 + wBox)} ${round2(y0 + r)} c`);
          ops.push(`${round2(x0 + wBox)} ${round2(y0 + hBox - r)} l`);
          ops.push(`${round2(x0 + wBox)} ${round2(y0 + hBox - r + kr)} ${round2(x0 + wBox - r + kr)} ${round2(y0 + hBox)} ${round2(x0 + wBox - r)} ${round2(y0 + hBox)} c`);
          ops.push(`${round2(x0 + r)} ${round2(y0 + hBox)} l`);
          ops.push(`${round2(x0 + r - kr)} ${round2(y0 + hBox)} ${round2(x0)} ${round2(y0 + hBox - r + kr)} ${round2(x0)} ${round2(y0 + hBox - r)} c`);
          ops.push(`${round2(x0)} ${round2(y0 + r)} l`);
          ops.push(`${round2(x0)} ${round2(y0 + r - kr)} ${round2(x0 + r - kr)} ${round2(y0)} ${round2(x0 + r)} ${round2(y0)} c`);
          ops.push('S');
        }
      }
    }
    // PDF למגיה (audit/proof-pdf.js): מספרי שורות וסימוני מקומות. אינו קיים בייצוא להדפסה.
    if (pg.proof) {
      for (const b of pg.proof.bars) {
        emitFill(b.color);
        ops.push(`${round2(b.x * PX_TO_PT)} ${round2(hPt - (b.y + b.h) * PX_TO_PT)} ${round2(b.w * PX_TO_PT)} ${round2(b.h * PX_TO_PT)} re f`);
      }
      for (const t of pg.proof.texts) emitWord(t.text, t.x, t.y, t.sizePt, null, t.color);
    }
    // כותרת עליונה — סלוטים לפי מיקום פיזי מהקרן (D-81); נפילה מתועדת לנוסחה הישנה
    if (pg.header) {
      for (const s of pg.header.slots) {
        const sw = s.w != null ? s.w : s.text.length * 5.5;
        const x = s.x != null ? s.x : (s.pos === 'right' ? pg.width - 60 - sw : s.pos === 'center' ? (pg.width - sw) / 2 : 60);
        const y = pg.header.baselineY != null ? pg.header.baselineY : pg.header.y + 10;
        // **RC-HDR2-20261127:** בסיס פר-סלוט מהחותמת (GEO.HEADER_BASELINE=71.9px
        // — מעל קו המפריד ב-82.67px, כמו הייחוס) גובר על בסיס ה-header הכללי;
        // הנוסחאות הישנות נפילה בלבד.
        const sy = s.baselineY != null ? s.baselineY : y;
        // **D-89:** סלוט legacy עם מילים ממוקמות מהמקרן — בסיס/צבע פר-מילה;
        // נפילה לנוסחה הישנה רק כשאין מילים (נתיב DP).
        if (s.words && s.words.length) {
          for (const w of s.words) emitWord(w.text, w.x, w.baselineY != null ? w.baselineY : sy, w.sizePt || s.sizePt || 9, w.fontKey, w.color);
          continue;
        }
        // **Iteration-003 (תצוגה=ייצוא):** הסלוט המוטבע נושא fontKey (גופן
        // הסלוט מההגדרות — Livorna בייחוס) — עד כאן null קבוע ⇒ /F1 (גוף).
        emitWord(s.text, x, sy, s.sizePt || 9, s.fontKey || null, s.color);
      }
    }
    // **EXT-4 (ציור עיטורים):** פעולות הציור מגיעות מוכנות מהפרויקטור
    // (d.pdfOps — פוענחו שם מה-SVG במקור היחיד ornament-ink; הכותב עצמו
    // חף-תלויות ואוסף אובייקטים בלבד). תמונות רסטר אינן מצוירות כאן (מתועד).
    if (pg.decorations && pg.decorations.length) {
      for (const d of pg.decorations) {
        if (d && (d.raster || isUnderText(d))) continue; // כבר צויר למעלה, מתחת לטקסט — אין כפילות דיו
        const of = d.glyph && extraByKeys.get(PDF_KEY);
        if (of) ops.push(...glyphPdfOps(d.glyph, pg.height, of.name, of.font.cidOf(d.glyph.char)));
        else if (Array.isArray(d.pdfOps)) ops.push(...edgeOps(d));
      }
    }
    // סימני חיתוך (**S6.0 R5-M6** — בחוץ ל-TrimBox, כמו המסמך; בעבר צוירו
    // בפנים על העמוד החתוך עצמו): זוג קווים בכל פינה, מוסטים 0.5מ״מ משפת
    // החיתוך, באורך 5מ״מ — בתוך טבעת הבליד/ההרחבה של ה-MediaBox.
    if (outScale) ops.push('Q'); // D-151: סוף ההקטנה — סימני החיתוך בגודל עמוד הפלט
    if (cropMarks) {
      const g = 0.5 * MM_TO_PT, L = 5 * MM_TO_PT;
      const W = boxWPt, H = boxHPt;
      const xl0 = -(g + L), xl1 = -g, xr0 = W + g, xr1 = W + g + L;
      const yb0 = -(g + L), yb1 = -g, yt0 = H + g, yt1 = H + g + L;
      ops.push('0.6 w 0 G');
      ops.push(`${round2(xl0)} 0 m ${round2(xl1)} 0 l S`);
      ops.push(`0 ${round2(yb0)} m 0 ${round2(yb1)} l S`);
      ops.push(`${round2(xr0)} 0 m ${round2(xr1)} 0 l S`);
      ops.push(`${round2(W)} ${round2(yb0)} m ${round2(W)} ${round2(yb1)} l S`);
      ops.push(`${round2(xl0)} ${round2(H)} m ${round2(xl1)} ${round2(H)} l S`);
      ops.push(`0 ${round2(yt0)} m 0 ${round2(yt1)} l S`);
      ops.push(`${round2(xr0)} ${round2(H)} m ${round2(xr1)} ${round2(H)} l S`);
      ops.push(`${round2(W)} ${round2(yt0)} m ${round2(W)} ${round2(yt1)} l S`);
    }
    return Buffer.from(ops.join('\n'), 'latin1');
  });

  // ---- הרכבה: קטלוג, דפים, גופן ----
  const catalogKids = pageIds.map(id => `${id} 0 R`).join(' ');
  const outlinesRef = (outlineItems.length) ? ` /Outlines ${ID.outlines} 0 R /PageMode /UseOutlines` : '';
  pdf.put(ID.catalog, `<< /Type /Catalog /Pages ${ID.pages} 0 R${outlinesRef} >>`);
  pdf.put(ID.pages, `<< /Type /Pages /Count ${pageCount} /Kids [${catalogKids}] >>`);

  // W: לפי חוזה PDF — צורה 1: `c [w1 w2 … wn]` (רצף רוחבים בסוגריים); יחידות פר 1000
  const wArray = [];
  let run = null;
  let prevGid = -10;
  for (const g of [...font.widthsUnits.keys()].sort((a, b) => a - b)) {
    const wv = Math.round((font.widthsUnits.get(g) / font.unitsPerEm) * 1000);
    if (g === prevGid + 1 && run) run.push(wv);
    else { if (run) wArray.push(run); run = [g, wv]; }
    prevGid = g;
  }
  if (run) wArray.push(run);
  const wStr = wArray.map(r => `${r[0]} [${r.slice(1).join(' ')}]`).join(' ');

  pdf.put(ID.type0, `<< /Type /Font /Subtype /Type0 /BaseFont /ToraBook /Encoding /Identity-H /DescendantFonts [${ID.cidFont} 0 R] /ToUnicode ${ID.toUnicode} 0 R >>`);
  pdf.put(ID.cidFont, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ToraBook /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ID.fontDescriptor} 0 R /DW 1000 /W [${wStr}] >>`);
  pdf.put(ID.fontDescriptor, `<< /Type /FontDescriptor /FontName /ToraBook /Flags 4 /FontBBox [-200 -300 1200 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 ${ID.fontFile} 0 R >>`);
  const ffStream = Buffer.concat([
    Buffer.from(`<< /Length ${font.subsetBytes.length} /Length1 ${font.subsetBytes.length} >>\nstream\n`, 'latin1'),
    font.subsetBytes,
    Buffer.from('\nendstream', 'latin1')
  ]);
  pdf.put(ID.fontFile, ffStream); // 5
  const toUni = buildToUnicode(font);
  pdf.put(ID.toUnicode, `<< /Length ${toUni.length} >>\nstream\n${toUni}\nendstream`); // 6

  // **S4.15:** הגופן המשני (FrankReal-Bold — מילות-חלון) — אותם אובייקטים בשמות שונים
  if (font2) {
    const wArray2 = [];
    let run2 = null;
    let prevGid2 = -10;
    for (const g of [...font2.widthsUnits.keys()].sort((a, b) => a - b)) {
      const wv = Math.round((font2.widthsUnits.get(g) / font2.unitsPerEm) * 1000);
      if (g === prevGid2 + 1 && run2) run2.push(wv);
      else { if (run2) wArray2.push(run2); run2 = [g, wv]; }
      prevGid2 = g;
    }
    if (run2) wArray2.push(run2);
    const wStr2 = wArray2.map(r => `${r[0]} [${r.slice(1).join(' ')}]`).join(' ');
    pdf.put(ID.type0b, `<< /Type /Font /Subtype /Type0 /BaseFont /ToraWin /Encoding /Identity-H /DescendantFonts [${ID.cidFontb} 0 R] /ToUnicode ${ID.toUnicodeb} 0 R >>`);
    pdf.put(ID.cidFontb, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ToraWin /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ID.fontDescriptorb} 0 R /DW 1000 /W [${wStr2}] >>`);
    pdf.put(ID.fontDescriptorb, `<< /Type /FontDescriptor /FontName /ToraWin /Flags 4 /FontBBox [-200 -300 1200 1000] /ItalicAngle 0 /Ascent 751 /Descent -135 /CapHeight 700 /StemV 120 /FontFile2 ${ID.fontFileb} 0 R >>`);
    const ff2 = Buffer.concat([
      Buffer.from(`<< /Length ${font2.subsetBytes.length} /Length1 ${font2.subsetBytes.length} >>\nstream\n`, 'latin1'),
      font2.subsetBytes,
      Buffer.from('\nendstream', 'latin1')
    ]);
    pdf.put(ID.fontFileb, ff2);
    const toUni2 = buildToUnicode(font2);
    pdf.put(ID.toUnicodeb, `<< /Length ${toUni2.length} >>\nstream\n${toUni2}\nendstream`);
  }

  // **S4.26:** הגופן הרביעי (Frank Ruhl Libre — fallback לפיסוק) — אותם
  // אובייקטים בשמות שונים (מטריקות: asc 1000/1000, desc −200/1000).
  if (font4) {
    const wArray4 = [];
    let run4 = null;
    let prevGid4 = -10;
    for (const g of [...font4.widthsUnits.keys()].sort((a, b) => a - b)) {
      const wv = Math.round((font4.widthsUnits.get(g) / font4.unitsPerEm) * 1000);
      if (g === prevGid4 + 1 && run4) run4.push(wv);
      else { if (run4) wArray4.push(run4); run4 = [g, wv]; }
      prevGid4 = g;
    }
    if (run4) wArray4.push(run4);
    const wStr4 = wArray4.map(r => `${r[0]} [${r.slice(1).join(' ')}]`).join(' ');
    pdf.put(ID.type0d, `<< /Type /Font /Subtype /Type0 /BaseFont /ToraPunct /Encoding /Identity-H /DescendantFonts [${ID.cidFontd} 0 R] /ToUnicode ${ID.toUnicoded} 0 R >>`);
    pdf.put(ID.cidFontd, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ToraPunct /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ID.fontDescriptord} 0 R /DW 1000 /W [${wStr4}] >>`);
    pdf.put(ID.fontDescriptord, `<< /Type /FontDescriptor /FontName /ToraPunct /Flags 4 /FontBBox [-200 -300 1200 1000] /ItalicAngle 0 /Ascent 1000 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 ${ID.fontFiled} 0 R >>`);
    const ff4 = Buffer.concat([
      Buffer.from(`<< /Length ${font4.subsetBytes.length} /Length1 ${font4.subsetBytes.length} >>\nstream\n`, 'latin1'),
      font4.subsetBytes,
      Buffer.from('\nendstream', 'latin1')
    ]);
    pdf.put(ID.fontFiled, ff4);
    const toUni4 = buildToUnicode(font4);
    pdf.put(ID.toUnicoded, `<< /Length ${toUni4.length} >>\nstream\n${toUni4}\nendstream`);
  }

  // **S4.26:** הגופן השלישי (DavidLibre-Bold — כותרות/TOC) — אותם אובייקטים
  // בשמות שונים (מטריקות אמת: ascender 1599/2048=781, descender −449/2048=−219).
  if (font3) {
    const wArray3 = [];
    let run3 = null;
    let prevGid3 = -10;
    for (const g of [...font3.widthsUnits.keys()].sort((a, b) => a - b)) {
      const wv = Math.round((font3.widthsUnits.get(g) / font3.unitsPerEm) * 1000);
      if (g === prevGid3 + 1 && run3) run3.push(wv);
      else { if (run3) wArray3.push(run3); run3 = [g, wv]; }
      prevGid3 = g;
    }
    if (run3) wArray3.push(run3);
    const wStr3 = wArray3.map(r => `${r[0]} [${r.slice(1).join(' ')}]`).join(' ');
    pdf.put(ID.type0c, `<< /Type /Font /Subtype /Type0 /BaseFont /ToraHead /Encoding /Identity-H /DescendantFonts [${ID.cidFontc} 0 R] /ToUnicode ${ID.toUnicodec} 0 R >>`);
    pdf.put(ID.cidFontc, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ToraHead /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ID.fontDescriptorc} 0 R /DW 1000 /W [${wStr3}] >>`);
    pdf.put(ID.fontDescriptorc, `<< /Type /FontDescriptor /FontName /ToraHead /Flags 4 /FontBBox [-200 -300 1200 1000] /ItalicAngle 0 /Ascent 781 /Descent -219 /CapHeight 700 /StemV 120 /FontFile2 ${ID.fontFilec} 0 R >>`);
    const ff3 = Buffer.concat([
      Buffer.from(`<< /Length ${font3.subsetBytes.length} /Length1 ${font3.subsetBytes.length} >>\nstream\n`, 'latin1'),
      font3.subsetBytes,
      Buffer.from('\nendstream', 'latin1')
    ]);
    pdf.put(ID.fontFilec, ff3);
    const toUni3 = buildToUnicode(font3);
    pdf.put(ID.toUnicodec, `<< /Length ${toUni3.length} >>\nstream\n${toUni3}\nendstream`);
  }

  // **S5.1:** הגופן החמישי (Frank Ruhl Libre — גוף ההערה, /F5) — אותם
  // אובייקטים בשמות שונים. מטריקות: asc 1000/1000, desc −200/1000 (כמו /F4,
  // אותו גופן קובץ).
  if (font5) {
    const wArray5 = [];
    let run5 = null;
    let prevGid5 = -10;
    for (const g of [...font5.widthsUnits.keys()].sort((a, b) => a - b)) {
      const wv = Math.round((font5.widthsUnits.get(g) / font5.unitsPerEm) * 1000);
      if (g === prevGid5 + 1 && run5) run5.push(wv);
      else { if (run5) wArray5.push(run5); run5 = [g, wv]; }
      prevGid5 = g;
    }
    if (run5) wArray5.push(run5);
    const wStr5 = wArray5.map(r => `${r[0]} [${r.slice(1).join(' ')}]`).join(' ');
    pdf.put(ID.type0e, `<< /Type /Font /Subtype /Type0 /BaseFont /ToraFn /Encoding /Identity-H /DescendantFonts [${ID.cidFonte} 0 R] /ToUnicode ${ID.toUnicodee} 0 R >>`);
    pdf.put(ID.cidFonte, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ToraFn /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ID.fontDescriptore} 0 R /DW 1000 /W [${wStr5}] >>`);
    pdf.put(ID.fontDescriptore, `<< /Type /FontDescriptor /FontName /ToraFn /Flags 4 /FontBBox [-200 -300 1200 1000] /ItalicAngle 0 /Ascent 1000 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 ${ID.fontFilee} 0 R >>`);
    const ff5 = Buffer.concat([
      Buffer.from(`<< /Length ${font5.subsetBytes.length} /Length1 ${font5.subsetBytes.length} >>\nstream\n`, 'latin1'),
      font5.subsetBytes,
      Buffer.from('\nendstream', 'latin1')
    ]);
    pdf.put(ID.fontFilee, ff5);
    const toUni5 = buildToUnicode(font5);
    pdf.put(ID.toUnicodee, `<< /Length ${toUni5.length} >>\nstream\n${toUni5}\nendstream`);
  }

  // **S5.1:** הגופן השישי (Hadassah Friedlaender — הערות-צד, /F6).
  if (font6) {
    const wArray6 = [];
    let run6 = null;
    let prevGid6 = -10;
    for (const g of [...font6.widthsUnits.keys()].sort((a, b) => a - b)) {
      const wv = Math.round((font6.widthsUnits.get(g) / font6.unitsPerEm) * 1000);
      if (g === prevGid6 + 1 && run6) run6.push(wv);
      else { if (run6) wArray6.push(run6); run6 = [g, wv]; }
      prevGid6 = g;
    }
    if (run6) wArray6.push(run6);
    const wStr6 = wArray6.map(r => `${r[0]} [${r.slice(1).join(' ')}]`).join(' ');
    pdf.put(ID.type0f, `<< /Type /Font /Subtype /Type0 /BaseFont /ToraMargin /Encoding /Identity-H /DescendantFonts [${ID.cidFontf} 0 R] /ToUnicode ${ID.toUnicodef} 0 R >>`);
    pdf.put(ID.cidFontf, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ToraMargin /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ID.fontDescriptorf} 0 R /DW 1000 /W [${wStr6}] >>`);
    pdf.put(ID.fontDescriptorf, `<< /Type /FontDescriptor /FontName /ToraMargin /Flags 4 /FontBBox [-200 -300 1200 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 ${ID.fontFilef} 0 R >>`);
    const ff6 = Buffer.concat([
      Buffer.from(`<< /Length ${font6.subsetBytes.length} /Length1 ${font6.subsetBytes.length} >>\nstream\n`, 'latin1'),
      font6.subsetBytes,
      Buffer.from('\nendstream', 'latin1')
    ]);
    pdf.put(ID.fontFilef, ff6);
    const toUni6 = buildToUnicode(font6);
    pdf.put(ID.toUnicodef, `<< /Length ${toUni6.length} >>\nstream\n${toUni6}\nendstream`);
  }

  // **S73 (גופנים דינמיים):** כתיבת אובייקטי המשפחות הנוספות — אותם חמישה
  // אובייקטים כמו שאר הגופנים (Type0/CIDFontType2/FontDescriptor/FontFile2/
  // ToUnicode). שם ה-BaseFont נגזר מהאינדקס (ToraEx1, ToraEx2, …) — שמות
  // משפחה עלולים להכיל רווחים/תווים בלתי-חוקיים בשם PDF. מטריקות ה-Ascent/
  // Descent מפרופיל הגופן הרשום (נפילה 800/−200 — כמו הגוף).
  extraFonts.forEach((ef, i) => {
    const wArrE = [];
    let runE = null;
    let prevGidE = -10;
    for (const g of [...ef.font.widthsUnits.keys()].sort((a, b) => a - b)) {
      const wv = Math.round((ef.font.widthsUnits.get(g) / ef.font.unitsPerEm) * 1000);
      if (g === prevGidE + 1 && runE) runE.push(wv);
      else { if (runE) wArrE.push(runE); runE = [g, wv]; }
      prevGidE = g;
    }
    if (runE) wArrE.push(runE);
    const wStrE = wArrE.map(r => `${r[0]} [${r.slice(1).join(' ')}]`).join(' ');
    const baseName = `ToraEx${i + 1}`;
    const ascE = Math.round(ef.ascentEm * 1000);
    const descE = -Math.round(Math.abs(ef.descentEm) * 1000);
    pdf.put(ef.ids.type0, `<< /Type /Font /Subtype /Type0 /BaseFont /${baseName} /Encoding /Identity-H /DescendantFonts [${ef.ids.cidFont} 0 R] /ToUnicode ${ef.ids.toUnicode} 0 R >>`);
    pdf.put(ef.ids.cidFont, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${baseName} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ef.ids.fontDescriptor} 0 R /DW 1000 /W [${wStrE}] >>`);
    pdf.put(ef.ids.fontDescriptor, `<< /Type /FontDescriptor /FontName /${baseName} /Flags 4 /FontBBox [-200 -300 1200 1000] /ItalicAngle 0 /Ascent ${ascE} /Descent ${descE} /CapHeight ${Math.round(ef.ascentEm * 700)} /StemV 80 /FontFile2 ${ef.ids.fontFile} 0 R >>`);
    const ffE = Buffer.concat([
      Buffer.from(`<< /Length ${ef.font.subsetBytes.length} /Length1 ${ef.font.subsetBytes.length} >>\nstream\n`, 'latin1'),
      ef.font.subsetBytes,
      Buffer.from('\nendstream', 'latin1')
    ]);
    pdf.put(ef.ids.fontFile, ffE);
    const toUniE = buildToUnicode(ef.font);
    pdf.put(ef.ids.toUnicode, `<< /Length ${toUniE.length} >>\nstream\n${toUniE}\nendstream`);
  });

  // **TYP-SHAPING-01 שלב F (אופט-אין):** כתיבת גופני ה-glyph המעצבים — אותם חמישה
  // אובייקטים; ToUnicode מסט מפוריץ [cid, טקסט-cluster] ב-UTF-16BE
  // (מדיניות שלב F: ריאשון גליף של cluster ⇒ הטקסט המלא; יתר הגליפים ⇒ ZWSP;
  // הנאמנות המלאה דרך ActualText פר-מילה).
  shapedFontEntries.forEach((e) => {
    const wArrS = [];
    let runS = null;
    let prevGidS = -10;
    for (const g of [...e.font.widthsUnits.keys()].sort((a, b) => a - b)) {
      const wv = Math.round((e.font.widthsUnits.get(g) / e.font.unitsPerEm) * 1000);
      if (g === prevGidS + 1 && runS) runS.push(wv);
      else { if (runS) wArrS.push(runS); runS = [g, wv]; }
      prevGidS = g;
    }
    if (runS) wArrS.push(runS);
    const wStrS = wArrS.map((r) => `${r[0]} [${r.slice(1).join(' ')}]`).join(' ');
    const baseName = `ToraShp${e.name.slice(1)}`;
    const ascS = Math.round((Number.isFinite(e.font.ascentEm) ? e.font.ascentEm : 0.8) * 1000);
    const descS = -Math.round(Math.abs(Number.isFinite(e.font.descentEm) ? e.font.descentEm : 0.2) * 1000);
    pdf.put(e.ids.type0, `<< /Type /Font /Subtype /Type0 /BaseFont /${baseName} /Encoding /Identity-H /DescendantFonts [${e.ids.cidFont} 0 R] /ToUnicode ${e.ids.toUnicode} 0 R >>`);
    pdf.put(e.ids.cidFont, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${baseName} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${e.ids.fontDescriptor} 0 R /DW 1000 /W [${wStrS}] >>`);
    pdf.put(e.ids.fontDescriptor, `<< /Type /FontDescriptor /FontName /${baseName} /Flags 4 /FontBBox [-200 -300 1200 1000] /ItalicAngle 0 /Ascent ${ascS} /Descent ${descS} /CapHeight ${Math.round((Number.isFinite(e.font.ascentEm) ? e.font.ascentEm : 0.8) * 700)} /StemV 80 /FontFile2 ${e.ids.fontFile} 0 R >>`);
    const ffS = Buffer.concat([
      Buffer.from(`<< /Length ${e.font.subsetBytes.length} /Length1 ${e.font.subsetBytes.length} >>\nstream\n`, 'latin1'),
      e.font.subsetBytes,
      Buffer.from('\nendstream', 'latin1')
    ]);
    pdf.put(e.ids.fontFile, ffS);
    const toUniS = buildShapedToUnicode(typeof e.font.toUnicodeEntries === 'function' ? e.font.toUnicodeEntries() : []);
    pdf.put(e.ids.toUnicode, `<< /Length ${toUniS.length} >>\nstream\n${toUniS}\nendstream`);
  });

  // ---- עמודים ----
  // **S6.0 (R5-M6 — תיבות עמוד חוקיות):** TrimBox = גודל העמוד; BleedBox
  // בתוך ה-MediaBox (בעבר ה-BleedBox חרג **מחוץ** ל-MediaBox — הפרה של
  // PDF 32000-1 §14.11.2 והבליד לא היה קיים כלל). עם בליד/סימני-חיתוך
  // ה-MediaBox מתרחב סביב ה-Trim; הקואורדינטות של התוכן לא משתנות
  // (הן יחסיות לראשית ה-Trim שנותרת 0,0).
  const markExtPt = cropMarks ? (0.5 + 5) * MM_TO_PT : 0;
  const extPt = Math.max(bleedPt, markExtPt);
  const trimbox = `[0 0 ${round2(boxWPt)} ${round2(boxHPt)}]`;
  const mediabox = extPt > 0.01
    ? `[${round2(-extPt)} ${round2(-extPt)} ${round2(boxWPt + extPt)} ${round2(boxHPt + extPt)}]`
    : trimbox;
  const bleedbox = bleedPt > 0.01
    ? `[${round2(-bleedPt)} ${round2(-bleedPt)} ${round2(boxWPt + bleedPt)} ${round2(boxHPt + bleedPt)}]`
    : trimbox;
  pages.forEach((pg, i) => {
    const annots = linkIds.get(i) || [];
    const annotsStr = annots.length ? ` /Annots [${annots.map(id => `${id} 0 R`).join(' ')}]` : '';
    // **S5.1:** רשימת גופנים דינמית — מחרוזת זהה בדיוק לצירופים הקיימים
    // (סדר F1,F2,F3,F4), ותוספת טבעית ל-/F5 (גוף הערה) ו-/F6 (הערות-צד).
    const fontPairs = [['/F1', ID.type0]];
    if (font2) fontPairs.push(['/F2', ID.type0b]);
    if (font3) fontPairs.push(['/F3', ID.type0c]);
    if (font4) fontPairs.push(['/F4', ID.type0d]);
    if (font5) fontPairs.push(['/F5', ID.type0e]);
    if (font6) fontPairs.push(['/F6', ID.type0f]);
    // **S73:** הגופנים הדינמיים באותם משאבים לכל עמוד — סדר קבוע (דטרמיניזם)
    extraFonts.forEach((ef, i) => fontPairs.push([`/F${7 + i}`, ef.ids.type0]));
    // **שלב F:** גופניים מעוצבים באותם משאבים לכל העמודים (סדר קבוע)
    shapedFontEntries.forEach((e) => fontPairs.push([`/${e.name}`, e.ids.type0]));
    const fontRes = `/Font << ${fontPairs.map(([n, id]) => `${n} ${id} 0 R`).join(' ')} >>`;
    // תמונות העמוד (עיצובי שערים מרוסטרים) — משאב /XObject לפי הכרך בעמוד
    const pageImages = [];
    for (const d of (pg.decorations || [])) {
      const e = d && d.raster ? imageByRaster.get(d.raster) : null;
      if (e) pageImages.push(e);
    }
    // **D-121 (הכרעה #4):** תמונות מסמך — אותו משאב /XObject לפי הכרך בעמוד
    // (הציור בעצם התוכן כבר קיים; בלי רישום זה ה-Do נכשל בשקט בכל מציג).
    for (const im of (pg.images || [])) {
      const raster = im && im.assetId != null && docImages ? docImages.get(String(im.assetId)) : null;
      const e = raster ? imageByRaster.get(raster) : null;
      if (e && !pageImages.includes(e)) pageImages.push(e);
    }
    const xobjRes = pageImages.length ? ` /XObject << ${pageImages.map(e => `/${e.name} ${e.id} 0 R`).join(' ')} >>` : '';
    pdf.put(pageIds[i], `<< /Type /Page /Parent ${ID.pages} 0 R /MediaBox ${mediabox} /TrimBox ${trimbox} /BleedBox ${bleedbox} /Resources << ${fontRes}${xobjRes} >> /Contents ${contentIds[i]} 0 R${annotsStr} >>`);
    pdf.put(contentIds[i], Buffer.concat([
      Buffer.from(`<< /Length ${contents[i].length} >>\nstream\n`, 'latin1'),
      contents[i],
      Buffer.from('\nendstream', 'latin1')
    ]));
  });

  // ---- קישורי TOC ----
  let linkCursor = 0;
  for (const link of tocLinks || []) {
    const id = linkIds.get(link.page)[0] ? null : null;
    void id;
  }
  // סדר הקצאת הקישורים: לפי סדר tocLinks (אותו סדר בשמור המזהים)
  {
    const perPage = new Map();
    for (const link of tocLinks || []) {
      if (!perPage.has(link.page)) perPage.set(link.page, []);
      perPage.get(link.page).push(link);
    }
    for (const [pgIdx, links] of perPage) {
      const ids = linkIds.get(pgIdx);
      links.forEach((link, j) => {
        // D-151: מלבן הקישור עובר את אותה הקטנה כמו התוכן (s·p + d); בלי הקטנה — זהה.
        const x1 = link.x * PX_TO_PT * scS + scDx, y1 = (hPt - (link.y + link.h) * PX_TO_PT) * scS + scDy;
        const x2 = (link.x + link.w) * PX_TO_PT * scS + scDx, y2 = (hPt - link.y * PX_TO_PT) * scS + scDy;
        // **D-12 (N-5):** יעד עם גובה (XYZ top) — קישורי הערות גוללים אל נקודת
        // היעד גם באותו עמוד; בלי targetY — יעד עמוד, כמו קישורי תוכן-העניינים.
        const destY = link.targetY != null
          ? ` ${round2((hPt - link.targetY * PX_TO_PT) * scS + scDy)}`
          : ' null';
        pdf.put(ids[j], `<< /Type /Annot /Subtype /Link /Rect [${round2(x1)} ${round2(y1)} ${round2(x2)} ${round2(y2)}] /Border [0 0 0] /Dest [${pageIds[link.targetPage]} 0 R /XYZ null${destY} null] >>`);
      });
    }
    void linkCursor;
  }

  // ---- סימניות ----
  if (outlineItems.length) {
    pdf.put(ID.outlines, `<< /Type /Outlines /First ${roots[0].id} 0 R /Last ${roots[roots.length - 1].id} 0 R /Count ${flatOrder.length} >>`);
    for (const it of flatOrder) {
      const parts = [
        '<< /Title ' + pdfTitleHex(it.title),
        `/Parent ${it.parent ? it.parent.id : ID.outlines} 0 R`,
        `/Dest [${pageIds[it.page]} 0 R /XYZ null null null]`,
        `/Count ${it.children.length}`
      ];
      if (it.prev) parts.push(`/Prev ${it.prev.id} 0 R`);
      if (it.next) parts.push(`/Next ${it.next.id} 0 R`);
      if (it.children.length) parts.push(`/First ${it.children[0].id} 0 R /Last ${it.children[it.children.length - 1].id} 0 R`);
      pdf.put(it.id, parts.join(' ') + ' >>');
    }
  } else {
    pdf.put(ID.outlines, `<< /Type /Outlines /Count 0 >>`);
  }

  return pdf.build();
}

module.exports = { writePdf, PdfBuilder, PX_TO_PT, MM_TO_PT, visualOrderRtl, BRACKET_MIRROR };
