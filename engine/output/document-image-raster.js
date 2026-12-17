// src/engine/output/document-image-raster.js — תמונות מסמך → הטמעה ב-PDF (D-121)
'use strict';

/**
 * **D-121 (29.11 — הכרעת משתמש #4 "להוסיף תמיכה לתמונות"):** עד כאן תמונות
 * המסמך (פריטי inline מהדקדוק `#path/to/img.png.c50#`) הוצהרו, נמדדו
 * והוצבו ב-PageModel — אך **לא הוטמעו ב-PDF כלל** (רק עיטורי רקע/שערים
 * עברו דרך מנגנון ה-raster של W-8). מודול זה ממיר בתים של נכס-תמונה
 * לרשומת הטמעה בכותב ה-PDF:
 *  - **JPEG (jpg/jpeg):** מעבר ישיר של הבתים המקוריים (DCTDecode — ללא
 *    קידוד-מחדש וללא איבוד איכות) + קריאת הממדים מסמני SOF.
 *  - **PNG/GIF/BMP/WebP אטומים:** פענוח וקידוד-מחדש JPEG דרך createImageBitmap
 *    + OffscreenCanvas (אותו מנגנון שהוכח ב-Worker ב-W-8) — איכות 0.92.
 *  - **PNG/GIF/BMP/WebP עם שקיפות (29.11, תיקון חוסם alpha — נספח ביקורת
 *    29.11 §7.4.2):** שימור alpha **מלא** ב-PDF — מישורי RGB ו-Alpha
 *    (DeviceGray) נדחסים ב-FlateDecode (CompressionStream 'deflate' = פורמט
 *    zlib, בדיוק תחביר FlateDecode של PDF) ונכתבים כ-XObject תמונה עם
 *    /SMask. כך ה-DOM (data:URI שקוף) וה-PDF (SMask) מציגים אותה שקיפות.
 *    אין CompressionStream בסביבה ⇒ **compositing מוגדר** על רקע לבן
 *    (מדיניות גלויה ומתועדת: נכס עם שקיפות מורכב על לבן — כמו דף נייר)
 *    — לעולם לא השחרה ברירת-מחדל של canvas שקוף ⇒ JPEG.
 *  - **SVG:** אינו נתמך כאן (נכסי עיצוב SVG עוברים דרך svg-raster).
 * סביבה ללא OffscreenCanvas/createImageBitmap (Node) ⇒ null מתועד —
 * הפריט אינו מוטמע ואין נפילה שקטה (הפרוטוקול מדווח missing).
 *
 * **צורת הרשומה** (אחת משתיים; הכותב בוחר לפי השדה הקיים):
 *  - אטום: `{jpeg:Uint8Array, w:number, h:number}` — DCTDecode כמקודם.
 *  - שקוף: `{rgb:Uint8Array, smask:Uint8Array, w:number, h:number}` — שניהם
 *    deflated (zlib); /ColorSpace /DeviceRGB ו-/DeviceGray בהתאמה.
 */

/** קריאת ממדי JPEG מסמני SOF0..SOF15 (אין decode מלא — מעבר ישיר). */
function jpegDimensions(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length < 4 || u8[0] !== 0xFF || u8[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < u8.length) {
    if (u8[i] !== 0xFF) { i++; continue; }
    const marker = u8[i + 1];
    if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { i += 2; continue; }
    if (marker === 0xC0 || (marker >= 0xC1 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC)) {
      const h = (u8[i + 5] << 8) | u8[i + 6];
      const w = (u8[i + 7] << 8) | u8[i + 8];
      if (h > 0 && w > 0) return { w, h };
      return null;
    }
    const segLen = (u8[i + 2] << 8) | u8[i + 3];
    if (segLen < 2) return null;
    i += 2 + segLen;
  }
  return null;
}

/** פורמט נכס לפי סיומת/קסם. */
function imageFormatOf(bytes, resourcePath) {
  const m = /\.([a-z0-9]+)$/i.exec(String(resourcePath || ''));
  const ext = m ? m[1].toLowerCase() : '';
  const u8 = bytes instanceof Uint8Array ? bytes : (bytes && bytes.buffer ? new Uint8Array(bytes) : null);
  if (u8 && u8.length >= 8 && u8[0] === 0xFF && u8[1] === 0xD8) return 'jpeg';
  if (u8 && u8.length >= 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return 'png';
  if (ext === 'png') return 'png';
  if (ext === 'jpg' || ext === 'jpeg') return 'jpeg';
  if (ext === 'gif') return 'gif';
  if (ext === 'bmp') return 'bmp';
  if (ext === 'webp') return 'webp';
  return null;
}

/** דחיסת zlib (CompressionStream 'deflate') — בדיוק פורמט FlateDecode של PDF.
 * @returns {Promise<Uint8Array|null>} — null כשאין CompressionStream בסביבה. */
async function deflateBytes(u8) {
  try {
    if (typeof CompressionStream !== 'function') return null;
    const stream = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'));
    const buf = await new Response(stream).arrayBuffer();
    const out = new Uint8Array(buf);
    return out.length ? out : null;
  } catch (e) { return null; }
}

/** האם לתמונה שקיפות אמיתית (סריקת ערוץ ה-alpha ב-ImageData). */
function imageDataHasAlpha(imgData) {
  const d = imgData.data;
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return true;
  return false;
}

/** מישורי RGB ו-Alpha מ-ImageData (RGBA). */
function planesOfImageData(imgData) {
  const d = imgData.data;
  const n = d.length >> 2;
  const rgb = new Uint8Array(n * 3);
  const a = new Uint8Array(n);
  for (let i = 0, j = 0, k = 0; i < d.length; i += 4, j += 3, k++) {
    rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2];
    a[k] = d[i + 3];
  }
  return { rgb, alpha: a };
}

/** רסטוריזציה/הכנת נכס-תמונה אחד להטמעה.
 * @returns {Promise<{jpeg:Uint8Array,w:number,h:number}|{rgb:Uint8Array,smask:Uint8Array,w:number,h:number}|null>} */
async function documentImageToJpeg(bytes, resourcePath) {
  try {
    const fmt = imageFormatOf(bytes, resourcePath);
    if (!fmt) return null;
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (fmt === 'jpeg') {
      const dims = jpegDimensions(u8);
      if (dims) return { jpeg: u8, w: dims.w, h: dims.h };
      // SOF לא נמצא (JPEG חריג) — נפילה לפענוח מלא למטה
    }
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') return null;
    const blob = new Blob([u8], { type: fmt === 'png' ? 'image/png' : fmt === 'jpeg' ? 'image/jpeg' : 'application/octet-stream' });
    const bmp = await createImageBitmap(blob);
    try {
      const canvas = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bmp, 0, 0);
      // **תיקון alpha (29.11, §7.4.2):** קודם בדיקת שקיפות אמיתית מהפיקסלים —
      // לא מהפורמט. תמונה אטומה ⇒ JPEG כמקודם (התנהגות D-121 הקיימת); תמונה
      // שקופה ⇒ שימור alpha ב-PDF (SMask) או compositing-לבן מוגדר אם אין
      // CompressionStream — לעולם לא JPEG של canvas שקוף (השחרה).
      let imgData = null;
      try { imgData = ctx.getImageData(0, 0, bmp.width, bmp.height); } catch (e) { imgData = null; }
      if (imgData && imageDataHasAlpha(imgData)) {
        const planes = planesOfImageData(imgData);
        const rgbZ = await deflateBytes(planes.rgb);
        const alphaZ = await deflateBytes(planes.alpha);
        if (rgbZ && alphaZ) return { rgb: rgbZ, smask: alphaZ, w: bmp.width, h: bmp.height };
        // אין CompressionStream ⇒ מדיניות compositing מוגדרת: רקע לבן (נייר)
        // — גלויה ומתועדת, לא השחרת ברירת-מחדל.
      }
      const flat = new OffscreenCanvas(bmp.width, bmp.height);
      const fctx = flat.getContext('2d');
      if (!fctx) return null;
      fctx.fillStyle = '#FFFFFF';
      fctx.fillRect(0, 0, bmp.width, bmp.height);
      fctx.drawImage(bmp, 0, 0);
      const outBlob = await flat.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
      const buf = new Uint8Array(await outBlob.arrayBuffer());
      return { jpeg: buf, w: bmp.width, h: bmp.height };
    } finally {
      if (bmp && typeof bmp.close === 'function') bmp.close();
    }
  } catch (e) {
    return null; // נכס פגום — מדווח בחוץ (missing), לא קריסת ייצוא
  }
}

/**
 * בניית מפת הרסטרים לכל תמונות המסמך ב-PageModel (לפי assetId — מנופה).
 * @param {object} pageModel — PageModel (pages[].images עם assetId)
 * @param {object} assetResolver — AssetResolver של הריצה (bytes לפי resourcePath)
 * @returns {Promise<Map<string,{jpeg,w,h}|{rgb,smask,w,h}>>} assetId → raster
 */
async function buildDocumentImageRasters(pageModel, assetResolver) {
  const out = new Map();
  try {
    if (!pageModel || !Array.isArray(pageModel.pages)) return out;
    if (!assetResolver || typeof assetResolver.resolve !== 'function') return out;
    const seen = new Set();
    for (const pg of pageModel.pages) {
      for (const im of (pg.images || [])) {
        if (!im || im.assetId == null || seen.has(im.assetId)) continue;
        seen.add(im.assetId);
        const res = assetResolver.resolve(im.resourcePath);
        // חוזה resolve: {ok, asset} — הבתים ב-asset.bytes
        const bytes = res && res.ok && res.asset && res.asset.bytes ? res.asset.bytes : null;
        if (!bytes) continue;
        const raster = await documentImageToJpeg(bytes, im.resourcePath);
        if (raster) out.set(String(im.assetId), raster);
      }
    }
  } catch (e) { /* מפה חלקית — החסרים מדווחים כ-missing בפרוטוקול */ }
  return out;
}

const ALPHA_MAX_PX = 4e6; // עמוד שלם נשאר JPEG על לבן: הוא הציור התחתון, ושקיפות בו רק מנפחת את הקובץ

/** קנבס שקוף → רסטר להטמעה. ציור שקוף שומר על השקיפות (SMask), כדי שלא יצויר ריבוע לבן על רקע העמוד. */
async function canvasToRaster(canvas, keepAlpha = canvas.width * canvas.height <= ALPHA_MAX_PX) {
  const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
  if (keepAlpha) {
    const data = ctx.getImageData(0, 0, w, h);
    if (imageDataHasAlpha(data)) {
      const planes = planesOfImageData(data);
      const rgb = await deflateBytes(planes.rgb), smask = await deflateBytes(planes.alpha);
      if (rgb && smask) return { rgb, smask, w, h };
    }
  }
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), w, h };
}

/** רסטר שאפשר להטמיע: אטום או שקוף. */
const isRaster = (r) => Boolean(r && (r.jpeg || (r.rgb && r.smask)));

module.exports = { canvasToRaster, isRaster, documentImageToJpeg, buildDocumentImageRasters, jpegDimensions, imageFormatOf };
