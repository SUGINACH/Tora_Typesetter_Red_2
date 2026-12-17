// src/engine/assets/document-image-admission.js — קבלת תמונת מסמך (F-04)
'use strict';

/**
 * **F-04 (קלט פגום או עוין — «תמונה ענקית», SVG עם קוד):** שער קבלה אחד לכל
 * נקודות הכניסה של תמונות המסמך — הוספת תמונה מהעורך, ייבוא DOCX ופתיחת
 * פרויקט ZIP. הבדיקה כותרים בלבד (measureImageMeta — בלי decode), זהה ב-Node
 * ובדפדפן, ותמונה שנדחית מוצהרת בעברית (E-6: השמטה מוצהרת, לא שקטה).
 *
 * למה כאן ולא בתצוגה/בייצוא: הפענוח המלא קורה רק בדפדפן — רקע CSS בתצוגה,
 * createImageBitmap ו-OffscreenCanvas בייצוא ה-PDF. תמונה של 20000×20000
 * דורשת ~1.6GB לפענוח (RGBA), מעבר לגבולות הקנבס של הדפדפנים (Chrome:
 * 268M פיקסל), וסך בתים מעל תקרת ההעברה ל-Worker (64MB, serializeForTransport)
 * חוסם כל עימוד — בעבר המסמך הוחלף והעימוד נכשל בשגיאה אנגלית.
 *
 * הפורמטים: תחביר התמונות מקבל הפניות png/jpg/jpeg (inline-content.js);
 * התוכן נבדק לפי חתימה — כל פורמט רסטר שנתיב ה-PDF מפענח (PNG/JPEG/GIF/BMP/WebP)
 * מתקבל, כמו היום. SVG אינו תמונת מסמך (ה-PDF אינו מטמיע אותו והתצוגה אינה
 * מציגה אותו) — נדחה, ואם יש בו קוד פעיל זה נאמר במפורש. קוד כזה לעולם אינו
 * רץ: תמונות מוצגות כרקע CSS / data:URI, הקשר שבו דפדפנים אינם מריצים סקריפט.
 */

const { measureImageMeta } = require('./image-meta');

const MB = 1024 * 1024;

/** הגבולות — ראו D-F04 ב-DECISIONS.md. */
const DOC_IMAGE_LIMITS = Object.freeze({
  maxPixels: 64 * 1000 * 1000,   // 64 מגה-פיקסל (A4 ב-600dpi ≈ 35MP)
  maxSide: 16384,                // צלע מרבית בפיקסלים (גבול קנבס נפוץ)
  maxTotalBytes: 64 * MB         // = תקרת ההעברה ל-Worker
});

const RASTER_FORMATS = new Set(['png', 'jpeg', 'gif', 'bmp', 'webp']);

/** האם בתוכן SVG יש קוד פעיל (סקריפט, מאזין אירוע, javascript:, foreignObject). */
function svgHasActiveContent(bytes) {
  try {
    const n = Math.min(bytes.length, 4 * MB);
    const head = bytes.subarray ? bytes.subarray(0, n) : bytes.slice(0, n);
    const text = typeof TextDecoder !== 'undefined'
      ? new TextDecoder('utf-8').decode(head)
      : Buffer.from(head).toString('utf8');
    return /<script[\s>/]|<foreignObject[\s>/]|\son[a-z]+\s*=|javascript:/i.test(text);
  } catch (e) { return false; }
}

/**
 * @param {string} path — שם הנכס (images/x.png)
 * @param {Uint8Array} bytes
 * @param {number} usedBytes — סך הבתים של תמונות המסמך שכבר התקבלו
 * @returns {{ok:true, meta:object} | {ok:false, code:string, reason:string, message:string}}
 */
function admitDocumentImage(path, bytes, usedBytes = 0) {
  const name = String(path || '').replace(/^images\//, '');
  const fail = (code, reason) => ({ ok: false, code, reason, message: `התמונה «${name}» לא נטענה: ${reason}.` });
  if (!bytes || !bytes.length) return fail('empty-bytes', 'הקובץ ריק');
  const meta = measureImageMeta(bytes);
  if (!meta.ok) {
    if (meta.code === 'svg-no-dims') {
      return fail('svg-not-embeddable', `התוכן הוא SVG — בגוף המסמך נתמכות תמונות PNG ו-JPEG${svgHasActiveContent(bytes) ? ' (הקובץ מכיל קוד פעיל; הקוד לא הורץ)' : ''}`);
    }
    return fail(meta.code || 'unreadable', meta.message || 'התמונה אינה קריאה');
  }
  if (meta.format === 'svg') {
    return fail('svg-not-embeddable', `התוכן הוא SVG — בגוף המסמך נתמכות תמונות PNG ו-JPEG${svgHasActiveContent(bytes) ? ' (הקובץ מכיל קוד פעיל; הקוד לא הורץ)' : ''}`);
  }
  if (!RASTER_FORMATS.has(meta.format)) return fail('format-not-embeddable', `פורמט ${String(meta.format).toUpperCase()} אינו נתמך בגוף המסמך`);
  const w = meta.width, h = meta.height;
  const L = DOC_IMAGE_LIMITS;
  if (w > L.maxSide || h > L.maxSide || w * h > L.maxPixels) {
    return fail('image-too-large', `${w}×${h} פיקסלים — מעבר למרבי (${L.maxSide} פיקסלים לצלע, ${L.maxPixels / 1e6} מגה-פיקסל); יש להקטין את התמונה`);
  }
  if ((Number(usedBytes) || 0) + bytes.length > L.maxTotalBytes) {
    return fail('images-total-too-large', `סך תמונות המסמך יעבור ${L.maxTotalBytes / MB}MB (התמונה ${(bytes.length / MB).toFixed(1)}MB)`);
  }
  return { ok: true, meta };
}

module.exports = { admitDocumentImage, svgHasActiveContent, DOC_IMAGE_LIMITS };
