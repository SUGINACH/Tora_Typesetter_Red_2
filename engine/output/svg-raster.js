// src/engine/output/svg-raster.js — ריסטוריזציית עיצובי SVG עשירים לייצוא PDF (תיקון DOM≠PDF בשערים)
'use strict';

/**
 * **שורש התקלה (דיווח משתמש: "השערים ב-DOM שחורים, ב-PDF אפורים"):**
 * עיצובי השערים המקוריים (shaar_main/sub/back) בנויים מ-<use>/<defs>/
 * <pattern>/strokes/#-transformים מקוננים — הרחק מעבר לתת-הקבוצה שמפענח
 * הנתיב הווקטורי (ornament-ink: מילוי בלבד, ללא use/defs). הדיו הכהה של
 * השערים חי בעיקר ב-strokes (#333/#222) ובהגדרות-defs — שניהם נשמטים
 * בפענוח הווקטורי, וב-PDF נותרים רק המילויים האפורים הבהירים. הדפדפן
 * (DOM) מציג את ה-SVG במלואו — מכאן הפער השיטתי.
 *
 * **הפתרון — מקור יחיד, בלי מנוע SVG שני:** את אותו ה-SVG בדיוק שה-DOM
 * מציג (ink.svg מהמודל) מרסטרים פעם אחת בזמן הייצוא — באמצעות מרכיבי
 * הדפדפן המובנים ב-Worker (OffscreenCanvas + createImageBitmap — אותו
 * מנוע רינדור שה-DOM משתמש בו) — ומטמיעים את התוצאה ב-PDF כתמונת
 * JPEG (XObject). DOM ו-PDF מציגים את אותו דיו — זהות חזותית מלאה.
 *
 * דטרמיניזם: אותו SVG + אותו יעד ⇒ אותם בתים (ריסטוריזציית canvas
 * דטרמיניסטית בגרסת דפדפן נתונה). בסביבה ללא OffscreenCanvas (Node) —
 * מפה ריקה והנתיב הווקטורי הקיים נשאר כמו שהו (מתועד; אין נפילה שקטה
 * למנגנון אחר — העיטור פשוט ממשיך להיות מוקרן וקטורית כמו קודם).
 */

/** האם ל-SVG יש רכיבים מעבר לתת-הקבוצה הווקטורית הנתמכת.
 * שימת לב: זיהוי שמרני — רק כשברור שהפענוח הווקטורי חלקי. */
function svgNeedsRaster(svg) {
  const s = String(svg || '');
  if (!s) return false;
  if (/<use[\s>]/i.test(s)) return true;          // הפניות defs — לא נתמכות
  if (/<pattern[\s>]/i.test(s)) return true;      // מילויי דפוס — לא נתמכים
  // stroke אמיתי על אלמנט צורה (לא stroke="none") — נשמט בפענוח המילוי-בלבד
  if (/<(?:path|rect|circle|ellipse|polyline|polygon|g)\b[^>]*\bstroke\s*=\s*"(?!none)[^"]*"/i.test(s)) return true;
  return false;
}

/** ריסטוריזציה של SVG ל-JPEG בגודל היעד (יחס היעד = תיבת העיטור בעמוד).
 * meet (contain) במרכז, רקע לבן — בדיוק כמו ה-DOM (background-size:contain
 * על עמוד לבן; שוליים שקופים ב-DOM נראים לבנים על העמוד — כאן נצבעים לבן).
 * @returns {Promise<{jpeg:Uint8Array,w:number,h:number}|null} */
async function rasterSvgToJpeg(svg, outW, outH) {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') return null;
  const W = Math.max(1, Math.round(outW)), H = Math.max(1, Math.round(outH));
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  let bmp = null;
  try {
    bmp = await createImageBitmap(blob);
  } catch (e) {
    return null; // SVG שהדפדפן אינו מפענח — נשאר הנתיב הווקטורי (מתועד)
  }
  try {
    const canvas = new OffscreenCanvas(W, H);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    // meet: סקייל אחיד מרבי שנכנס, ממורכז — זהה ל-svgToPdfOps ול-DOM
    const s = Math.min(W / bmp.width, H / bmp.height);
    const dw = bmp.width * s, dh = bmp.height * s;
    ctx.drawImage(bmp, (W - dw) / 2, (H - dh) / 2, dw, dh);
    const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    if (!outBlob) return null;
    const buf = await outBlob.arrayBuffer();
    return { jpeg: new Uint8Array(buf), w: W, h: H };
  } catch (e) {
    return null;
  } finally {
    if (bmp && typeof bmp.close === 'function') bmp.close();
  }
}

/** ריסטוריזציה של מקור תמונה (Blob) ל-JPEG בגודל היעד — **מתיחה מלאה**
 * (stretch) — כמו background-size:100% 100% ב-DOM וה-cm המתוח ב-PDF.
 * רקע לבן מתחת לתמונה — שקיפות ב-DOM נראית לבנה על העמוד.
 * @returns {Promise<{jpeg:Uint8Array,w:number,h:number}|null>} */
async function rasterImageSourceToJpeg(blob, outW, outH) {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') return null;
  let bmp = null;
  try {
    bmp = await createImageBitmap(blob);
  } catch (e) {
    return null; // תמונה שהדפדפן אינו מפענח — מתועד; אין נפילה שקטה למנגנון אחר
  }
  try {
    const W = Math.max(1, Math.round(outW)), H = Math.max(1, Math.round(outH));
    const canvas = new OffscreenCanvas(W, H);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(bmp, 0, 0, W, H); // מתיחה למלוא תיבת העיטור — כמו ה-DOM
    const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    if (!outBlob) return null;
    const buf = await outBlob.arrayBuffer();
    return { jpeg: new Uint8Array(buf), w: W, h: H };
  } catch (e) {
    return null;
  } finally {
    if (bmp && typeof bmp.close === 'function') bmp.close();
  }
}

/** פענוח טקסט SVG מ-data-URI (percent-encoding או base64). */
function decodeDataUriSvgText(uri) {
  const comma = uri.indexOf(',');
  if (comma < 0) return null;
  const meta = uri.slice(0, comma);
  const payload = uri.slice(comma + 1);
  try {
    if (/;base64/i.test(meta)) {
      if (typeof atob !== 'function') return null;
      return atob(payload);
    }
    return decodeURIComponent(payload);
  } catch (e) {
    return null;
  }
}

/** **W-8 (29.11) — רקעי עמודים ב-PDF:** ריסטוריזציה של URI תמונה (data: של
 * רסטר או SVG, או כתובת http(s) שה-Worker מצליח למשוך) ל-JPEG במתיחה מלאה
 * לתיבת העיטור. כשל משיכה/פענוח ⇒ null — העיטור אינו מוטמע ב-PDF (מתועד;
 * ה-DOM ממשיך להציגו — אותו גבול כמו תמונות שער חיצוניות).
 * @returns {Promise<{jpeg:Uint8Array,w:number,h:number}|null>} */
async function imageUriToJpeg(uri, outW, outH) {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') return null;
  if (!uri || typeof uri !== 'string') return null;
  // SVG כ-data-URI → פענוח למקור וריסטוריזציה (אותם מנועי דפדפן כמו ה-DOM)
  if (/^data:image\/svg\+xml/i.test(uri)) {
    const svg = decodeDataUriSvgText(uri);
    if (!svg) return null;
    return rasterImageSourceToJpeg(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), outW, outH);
  }
  // רסטר (data: או http(s) שה-Worker מצליח למשוך — כולל CORS)
  if (/^data:image\//i.test(uri) || /^https?:\/\//i.test(uri)) {
    try {
      const res = await fetch(uri);
      if (!res || !res.ok) return null;
      return rasterImageSourceToJpeg(await res.blob(), outW, outH);
    } catch (e) {
      return null;
    }
  }
  return null;
}

/** עיטורי רקע עמודים (page-background/page-texture) — בבעלות התהליך הראשי
 *  (ראו rasterizeMainProcessInks): שם מרוכבות כל שכבות הרקע עם שקיפות אמיתית
 *  לפני ההטמעה (ממצא 3.1 של ביקורת 29.11 — JPEG שרוף-לבן כיסה את שכבת
 *  התמונה שמתחת לטקסטורה). ה-Worker אינו מרסטר אותם עוד. */
const BACKGROUND_SLOTS = new Set(['page-background', 'page-texture',
  // **D-13 (G-4):** רקעים לפי תפקיד עמוד — מצטרפים לאותה מחסנית הרכבה
  'page-bg-regular', 'page-bg-toc-first', 'page-bg-toc-last', 'page-bg-toc-regular', 'page-bg-h0-open', 'page-bg-h2-open']);

/** ריסטוריזציה של כל עיטורי המודל בצד ה-Worker (SVG-ink בלבד — שערים/עיטורים
 *  שהפענוח הווקטורי אינו מסוגל להם). דיו-תמונה של רקעי עמודים אינו כאן —
 *  התהליך הראשי מרכב את מלוא מחסנית השכבות (bg→texture) בקנבס אחד עם
 *  אלפא נכונה ומעביר בבקשת הייצוא.
 * @param {object} model — PageModel (לקריאה בלבד; אין שינוי — המודל קפוא)
 * @param {{scale?:number}} opts — scale: רזולוציית יתר (ברירת מחדל 2 — חדות רטינה)
 * @returns {Promise<Map<string,{jpeg:Uint8Array,w:number,h:number}>>} */
async function rasterizeModelDecorations(model, opts = {}) {
  const scale = Number(opts.scale) > 0 ? Number(opts.scale) : 2;
  const out = new Map();
  if (!model || !Array.isArray(model.pages)) return out;
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') return out;
  // **W-8 (דה-דופליקציה):** רקע מלא-ספר חוזר על אותם ממדים בכל עמודי המחלקה —
  // אותו URI + אותה תיבה ⇒ רסטר אחד משותף (JPEG זהה בבתים; הקנבס דטרמיניסטי).
  // בלי המטמון הוטמעו N עותקים של אותה תמונה ב-PDF (נמדד: 404 עותקים ⇒ ‏+21MB).
  // מטמון מקומי לריצה זו בלבד — אין מצב גלובלי בין ייצואים.
  const rasterCache = new Map();
  for (const page of model.pages) {
    const decos = (page && Array.isArray(page.decorations)) ? page.decorations : [];
    for (let i = 0; i < decos.length; i++) {
      const d = decos[i];
      const ink = d && d.ink;
      if (!ink) continue;
      // תיבת היעד: ה-rect של העיטור בעמוד (px) — כפי שה-DOM מציב אותו
      const w = Number(d.w), h = Number(d.h);
      if (!(w > 0) || !(h > 0)) continue;
      if (ink.type === 'svg' && ink.svg) {
        if (!svgNeedsRaster(ink.svg)) continue;
        const key = 'svg|' + w + 'x' + h + '|' + ink.svg.length + '|' + simpleHash(ink.svg);
        let r = rasterCache.get(key);
        if (r === undefined) { r = await rasterSvgToJpeg(ink.svg, w * scale, h * scale); rasterCache.set(key, r); }
        if (r) out.set(`p${page.index}#${i}`, r);
      } else if (ink.type === 'image' && ink.uri) {
        // **W-8 ממצא 3.1 (ביקורת 29.11):** רקעי עמודים אינם מרוסטרים כאן
        // עוד — כל שכבות הרקע מרוכבות בתהליך הראשי (HTMLImageElement מפענח
        // גם SVG; שם נשמרת השקיפות בין השכבות לפני ההטמעה). שאר דיו-תמונה
        // (למשל תמונות שער מרוחקות) נותר בנתיב זה כמו קודם.
        if (d.slot && BACKGROUND_SLOTS.has(d.slot)) continue;
        const key = 'img|' + w + 'x' + h + '|' + simpleHash(ink.uri);
        let r = rasterCache.get(key);
        if (r === undefined) { r = await imageUriToJpeg(ink.uri, w * scale, h * scale); rasterCache.set(key, r); }
        if (r) out.set(`p${page.index}#${i}`, r);
      }
    }
  }
  return out;
}

/** גיבוב זריז למפתח מטמון (אינו קריפטוגרפי — זיהוי זהות בלבד). */
function simpleHash(s) {
  let h = 0;
  const str = String(s);
  for (let i = 0; i < str.length; i++) { h = (h * 31 + str.charCodeAt(i)) | 0; }
  return h + '_' + str.length;
}

/**
 * **W-8 + ביקורת 29.11 ממצאים 3.1–3.3 — ריסטוריזציית דיו בתהליך הראשי.**
 * ב-Chromium, ‏createImageBitmap אינו מפענח Blob של SVG וב-Worker אין
 * HTMLImageElement — לכן הדיו שדורש דפדפן-אמת מרוסטר כאן ומועבר ל-Worker
 * בתוך בקשת הייצוא (מנגנון W-8). היקף:
 *
 *  (א) **מחסנית רקעי העמודים (ממצא 3.1 + 3.2):** page-background ואחריו
 *      page-texture מרוכבים לקנבס אחד — התמונה מצוירת ראשונה והטקסטורה
 *      מעליה **עם האלפא שלה** (drawImage שומר שקיפות בקומפוזיציה — כמו
 *      שכיבת ה-div-ים ב-DOM). בעבר כל שכבה נצרבה בנפרד על לבן (JPEG) —
 *      טקסטורה שקופה כיסתה את תמונת הרקע שמתחתיה ב-PDF. הרכבה נעשית
 *      על בסיס לבן (=צבע העמוד ב-PDF) ומוטמעת כ-JPEG אחד תחת מפתח
 *      העיטור התחתון — העליון אינו מצויר בנפרד (אין ציור כפול).
 *      טעינת נכס: **כל URI שהדפדפן טוען** (data: רסטר/SVG, http(s) —
 *      ממצא 3.2: אין עוד הגבלה ל-data:SVG בלבד); http(s) נטען עם
 *      crossOrigin=anonymous (בלי CORS הקנבס נצבע — הכשל מדווח גלוי);
 *  (ב) **עיטורי SVG שהפענוח הווקטורי אינו מסוגל להם** (SHAAR-RASTER-01 —
 *      use/pattern/stroke ⇒ svgNeedsRaster) — כמו קודם, דרך אותו מנגנון.
 *
 * **ממצא 3.3 (אזהרה גלויה):** כל נכס שנכשל בטעינה/פענוח מדווח מיד דרך
 * `opts.onFailure({page, slot, reason})` — ה-UI מציג אזהרה גלויה למשתמש
 * לפני/אחרי הייצוא; אין עוד השתקה ב-info בלבד.
 *
 * @param {object} model — PageModel (המודל שהוסע לתהליך הראשי)
 * @param {{scale?:number, onFailure?:(f:{page:number,slot:string,reason:string})=>void}} opts
 * @returns {Promise<Object<string,{jpeg:Uint8Array,w:number,h:number}>>} מפת 'p<page>#<deco>' — ערכי העברה ל-Worker
 */
async function rasterizeSvgBackgroundInks(model, opts = {}) {
  const scale = Number(opts.scale) > 0 ? Number(opts.scale) : 2;
  const out = {};
  if (!model || !Array.isArray(model.pages)) return out;
  if (typeof Image === 'undefined' || typeof document === 'undefined') return out; // תהליך ראשי בלבד
  const onFailure = typeof opts.onFailure === 'function' ? opts.onFailure : null;
  const fail = (page, slot, reason) => {
    if (onFailure) onFailure({ page, slot, reason });
  };
  const cache = new Map(); // uri → HTMLImageElement|null (טעינה חד-פעמית לכל URI)
  const loadImg = async (uri) => {
    if (cache.has(uri)) return cache.get(uri);
    let img = null;
    try {
      img = await loadImageElement(uri);
    } catch (e) {
      img = null;
    }
    cache.set(uri, img);
    return img;
  };
  for (const page of model.pages) {
    const decos = (page && Array.isArray(page.decorations)) ? page.decorations : [];
    if (!decos.length) continue;
    // (א) מחסנית רקעי העמוד — תחתונה עליונה, הרכבה אחת. סימון הטופלוּת
    // בקבוצת אינדקסים — המודל קפוא בצד המקבל ואינו משתנה כאן (deepFreeze).
    const compositedIdx = new Set();
    const bgIdxs = [];
    for (let i = 0; i < decos.length; i++) {
      const d = decos[i];
      if (d && BACKGROUND_SLOTS.has(d.slot) && d.ink && d.ink.type === 'image' &&
          typeof d.ink.uri === 'string' && d.ink.uri && Number(d.w) > 0 && Number(d.h) > 0) {
        bgIdxs.push(i);
      }
    }
    if (bgIdxs.length) {
      // סדר שכבות לפי zOrder עולה (תחתון ראשון) — כמו סדר ה-div-ים ב-DOM
      const layers = bgIdxs
        .map((i) => ({ i, d: decos[i], z: Number(decos[i].zOrder != null ? decos[i].zOrder : 0) }))
        .sort((a, b) => a.z - b.z);
      const base = layers[0].d; // התיבה של השכבה התחתונה (כולן חולקות אותה מהחותמת)
      const W = Math.max(1, Math.round(Number(base.w) * scale));
      const H = Math.max(1, Math.round(Number(base.h) * scale));
      const stackKey = layers.map((l) => l.d.ink.uri.length + '|' + simpleHash(l.d.ink.uri)
        // **D-13:** אטימות/התאמה משנות את ההרכבה — חלק מהמפתח
        + '|' + (l.d.ink.opacity != null ? l.d.ink.opacity : 1) + '|' + (l.d.ink.fit || '')
      ).join('||') + '|' + W + 'x' + H;
      let composited = null;
      if (cache.has('#stack|' + stackKey)) {
        composited = cache.get('#stack|' + stackKey);
      } else {
        let drewAny = false;
        try {
          const canvas = new OffscreenCanvas(W, H);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff'; // בסיס = צבע העמוד ב-PDF (ממצא 3.1)
            ctx.fillRect(0, 0, W, H);
            for (const layer of layers) {
              const img = await loadImg(layer.d.ink.uri);
              if (!img) {
                // **ממצא 3.3:** כשל פענוח נכס — דיווח גלוי; השכבות שמעליו עדיין
                // מורכבות (אין אובדן דיו נוסף בגלל נכס אחד פגום).
                fail(page.index, layer.d.slot, 'image-decode-failed:' + String(layer.d.ink.uri).slice(0, 40));
                continue;
              }
              // מתיחה לתיבת השכבה ביחס לתיבת הבסיס — כמו background-size:100% 100%
              const lx = (Number(layer.d.x) - Number(base.x)) * scale;
              const ly = (Number(layer.d.y) - Number(base.y)) * scale;
              // **D-13:** אטימות השכבה (ערבוב מעל לבן — שקול ל-CSS opacity ב-DOM)
              const la = (layer.d.ink.opacity != null) ? Math.max(0, Math.min(1, Number(layer.d.ink.opacity))) : 1;
              if (la !== 1) ctx.globalAlpha = la;
              if (layer.d.ink.fit === 'tile' && img.naturalWidth > 0 && img.naturalHeight > 0) {
                // **D-13 (מרקם):** ריצוף בגודל הטבעי של התמונה — כמו background-repeat
                const tw = img.naturalWidth * scale, th = img.naturalHeight * scale;
                const lw = Number(layer.d.w) * scale, lh = Number(layer.d.h) * scale;
                for (let ty = ly; ty < ly + lh; ty += th) {
                  for (let tx = lx; tx < lx + lw; tx += tw) {
                    ctx.drawImage(img, Math.round(tx), Math.round(ty), Math.round(tw), Math.round(th));
                  }
                }
              } else {
                ctx.drawImage(img, Math.round(lx), Math.round(ly), Math.round(Number(layer.d.w) * scale), Math.round(Number(layer.d.h) * scale));
              }
              if (la !== 1) ctx.globalAlpha = 1;
              drewAny = true;
            }
          }
          if (drewAny) {
            const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
            if (blob) {
              const buf = await blob.arrayBuffer();
              composited = { jpeg: new Uint8Array(buf), w: W, h: H };
            }
          }
        } catch (e) {
          composited = null;
        }
        cache.set('#stack|' + stackKey, composited);
      }
      if (composited) {
        // מפתח = השכבה התחתונה; העליונה כבורה בתוך הרכב — אינה מצוירת בנפרד
        // (לכל שאר שכבות הרקע אין רסטר משלהן ⇒ הן נשמטות מה-PDF כפי שצריך).
        out[`p${page.index}#${layers[0].i}`] = composited;
      } else {
        for (const layer of layers) fail(page.index, layer.d.slot, 'composite-failed');
      }
      // השכבות שכבר טופלו בהרכב — לא לטפל בהן שוב בהמשך הלולאה
      for (const layer of layers) compositedIdx.add(layer.i);
    }
    // (ב) עיטורי SVG שהפענוח הווקטורי אינו מסוגל להם (SHAAR-RASTER-01)
    for (let i = 0; i < decos.length; i++) {
      const d = decos[i];
      if (!d || compositedIdx.has(i)) continue;
      const ink = d.ink;
      const w = Number(d.w), h = Number(d.h);
      if (!(w > 0) || !(h > 0)) continue;
      if (ink && ink.type === 'svg' && typeof ink.svg === 'string' && ink.svg &&
          svgNeedsRaster(ink.svg)) {
        const key = 'shaar|' + w + 'x' + h + '|' + ink.svg.length + '|' + simpleHash(ink.svg);
        let r = cache.get(key);
        if (r === undefined) {
          const uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ink.svg);
          r = await svgUriToJpegViaImage(uri, w * scale, h * scale);
          cache.set(key, r);
        }
        if (r) out[`p${page.index}#${i}`] = r;
      }
      // **D-14 (U-10):** עיטורי דיו-תמונה שאינם רקעי-עמוד (תמונות עמודים
      // מותאמים) — רסטוריזציה בתהליך הראשי (הכותב אינו יכול לפענח תמונה):
      // בסיס לבן + התמונה במתיחה מלאה לתיבתה — כמו שה-DOM מציב אותה.
      else if (ink && ink.type === 'image' && inkUri(d)) {
        const uri = inkUri(d);
        // ציור SVG חד בכל גודל: עד 8 נקודות לפיקסל בעיטור קטן, וכ-300dpi בעמוד שלם
        const sc = uri.startsWith('data:image/svg') ? Math.max(scale, Math.min(8, 2400 / w)) : scale;
        const key = 'imgdeco|' + Math.round(w) + 'x' + Math.round(h) + '|' + uri.length + '|' + simpleHash(uri);
        let r = cache.get(key);
        if (r === undefined) {
          r = await (async () => {
            try {
              const img = await loadImg(uri);
              if (!img) { fail(page.index, d.slot || d.kind, 'image-decode-failed'); return null; }
              const W = Math.max(1, Math.round(w * sc)), H = Math.max(1, Math.round(h * sc));
              const canvas = new OffscreenCanvas(W, H);
              const ctx = canvas.getContext('2d');
              if (!ctx) return null;
              ctx.fillStyle = '#ffffff'; // בסיס = צבע העמוד ב-PDF (כמו הרכבת הרקעים)
              ctx.fillRect(0, 0, W, H);
              drawInBox(ctx, img, uri, W, H);
              const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
              const buf = await blob.arrayBuffer();
              return { jpeg: new Uint8Array(buf), w: W, h: H };
            } catch (e) { return null; }
          })();
          cache.set(key, r);
        }
        if (r) out[`p${page.index}#${i}`] = r;
      }
    }
  }
  return out;
}

/** כתובת הציור. עיטור מהספרייה נושא הפניה (imud:…) ולא כתובת, והיא נפתרת כאן כמו בתצוגה. */
function inkUri(d) {
  const { resolveAssetRef } = require('../decoration/asset-registry');
  return resolveAssetRef(d.ink.ref || d.image || '').uri || d.ink.uri || null;
}

/** ציור לתיבה כמו בתצוגה: SVG שומר על היחס שלו ויושב במרכז, אלא אם ביקש להימתח; תמונה רגילה נמתחת. */
function drawInBox(ctx, img, uri, W, H) {
  const svg = uri.startsWith('data:image/svg') ? decodeDataUriSvgText(uri) : '';
  const root = (/<svg[^>]*>/i.exec(svg || '') || [''])[0];
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if (!/viewBox/i.test(root) || /preserveAspectRatio\s*=\s*["']\s*none/i.test(root) || !(nw > 0) || !(nh > 0)) { ctx.drawImage(img, 0, 0, W, H); return; }
  const k = Math.min(W / nw, H / nh);
  ctx.drawImage(img, (W - nw * k) / 2, (H - nh * k) / 2, nw * k, nh * k);
}

/** טעינת תמונה מכל URI שהדפדפן טוען (data: רסטר/SVG, http(s)) דרך
 * HTMLImageElement — אותו מנוע פענוח שה-DOM משתמש בו. http(s) נטען
 * crossOrigin=anonymous (בלי כותרות CORS הקנבס היה נצבע). */
function loadImageElement(uri) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    if (/^https?:\/\//i.test(uri)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image-load-failed'));
    img.src = uri;
  });
}

/** SVG (data-URI או טקסט) → JPEG במתיחה מלאה — דרך HTMLImageElement (תהליך ראשי). */
async function svgUriToJpegViaImage(uri, outW, outH) {
  let url = null;
  try {
    const svg = decodeDataUriSvgText(uri);
    if (!svg) return null;
    url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('svg-image-decode-failed'));
      img.src = url;
    });
    const W = Math.max(1, Math.round(outW)), H = Math.max(1, Math.round(outH));
    const canvas = new OffscreenCanvas(W, H);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, W, H); // מתיחה — כמו background-size:100% 100% וה-cm ב-PDF
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    if (!blob) return null;
    const buf = await blob.arrayBuffer();
    return { jpeg: new Uint8Array(buf), w: W, h: H };
  } catch (e) {
    return null; // מתועד — אין נפילה שקטה למנגנון אחר; הרקע פשוט לא יוטמע ב-PDF
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

module.exports = { svgNeedsRaster, rasterSvgToJpeg, rasterImageSourceToJpeg, imageUriToJpeg, decodeDataUriSvgText, rasterizeModelDecorations, rasterizeSvgBackgroundInks };
