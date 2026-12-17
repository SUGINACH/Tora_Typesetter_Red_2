// src/engine/import/docx-import.js — ייבוא DOCX (S11.1-3, REQ-PAR-07, §12.3; "mammoth-style")
'use strict';

/**
 * המרת DOCX לטקסט המנוע (mammoth ברוח: Heading1–7 → «כותרת N - …», הערות
 * Word → [...] בגוף (bracket notes — סורק הסוגריים המרובעים של השכבה 1),
 * פסקאות רגילות → שורות פסקה. פליין־טקסט לעורך (§12.3).
 *
 * **תמונות DOCX (P1 — תכנית-על פורנזית 29.11 §10/§7.4, D-107ג):** ציורי
 * DrawingML (w:drawing/wp:inline וגם wp:anchor) ו-VML (w:pict/w:object) נפרסים
 * לפי ה-rels אל word/media/*, מומרים לתחביר הקנוני `#images/<name>.<suffix>#`
 * ומוחזרים כנכסים ({path,bytes}) לרישום ב-app-shell. מיפוי מדיניות דטרמיניסטי
 * מתועד: inline ⇒ inline בגודל יחסי לטור; anchor ⇒ float לפי הצד (wrapSquare/
 * wrapTight ⇒ צד; wrapNone/wrapTopAndBottom ⇒ ממורזז); רוחב = extent/רוחב-שימוש
 * של המקור (EMU→px), חסר ⇒ טבעי (inline) / ממורכז מלא (anchor). תמונה שאינה
 * ניתנת לייבוא — פורמט לא נתמך (EMF/WMF/GIF/BMP/WebP/SVG/TIFF), קישור חיצוני,
 * מדיה חסרה או תמונה בתוך הערת וורד — **נספרת ומדווחת באזהרה מפורשת**; לעולם
 * לא מושלכת בשקט (חוזה §1890: "warn before dropping them or be declared
 * unsupported").
 *
 * **סירוב בשקט של פורמטים לא נתמכים (חוק ברזל 14):** אין קריסה, אין טעינה
 * חלקית — הודעה עברית ברורה «פורמט לא נתמך» + סיבה. כל נתיב הכישלון מחזיר
 * {ok:false, reason, message} והקובץ אינו נטען.
 */

const { readZip, utf8Decode, zipErrorHe } = require('./zip-reader');
const { parseXml, parseXmlStream } = require('./xml-lite');

/** מיפוי סגנונות Word → רמות כותרת של המנוע. */
const HEADING_STYLE_RE = /^Heading([1-7])$/i;
const ALT_HEADING_RE = /^(?:כותרת|Heading|heading|Ttulo)[\s_-]*([1-7])$/;

/** סיומות מדיה שהמנוע מטמיע בפועל בתחביר הקנוני (inline-content: png/jpg/jpeg). */
const EMBEDDABLE_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg']);
/** סיומות מדיה מוכרות ב-OOXML שאינן ניתנות להטמעה — מדווחות בשם הפורמט. */
const KNOWN_UNEMBEDDABLE_EXTS = new Set(['gif', 'bmp', 'webp', 'svg', 'tif', 'tiff', 'emf', 'wmf', 'pcz', 'cdr', 'eps']);

const EMU_PER_PX = 9525;        // 914400 EMU/אינץ' ÷ 96 px/אינץ'
const TWIPS_PER_PX = 15;        // 1440 twips/אינץ' ÷ 96 px/אינץ'

function headingLevelOf(styleVal) {
  if (typeof styleVal !== 'string') return null;
  let m = styleVal.match(HEADING_STYLE_RE);
  if (m) return Number(m[1]);
  m = styleVal.match(ALT_HEADING_RE);
  if (m) return Number(m[1]);
  return null;
}

/**
 * **F-01 / C-7 (אושר בידי המשתמש 02.12):** מפת הסגנונות של המסמך (word/styles.xml)
 * — styleId → {name, outlineLvl, basedOn}. בוורד בעברית מזהי סגנונות הכותרת הם
 * «1», «2»… (מזהה מקומי), אבל השם הפנימי תמיד באנגלית («heading 1», «Title»)
 * ורמת המתאר (w:outlineLvl) מוגדרת בסגנון. בלי styles.xml — מפה ריקה.
 * @param {string|null} stylesXml
 * @returns {Map<string,{name:string|null, outlineLvl:number|null, basedOn:string|null}>}
 */
function parseStyles(stylesXml) {
  const map = new Map();
  if (!stylesXml) return map;
  const res = parseXml(stylesXml);
  if (res.error && res.error !== 'truncated') return map;
  let cur = null;
  for (const ev of res.events) {
    if (ev.type === 'start' && ev.tag === 'w:style') {
      const id = ev.attrs && ev.attrs['w:styleId'] != null ? String(ev.attrs['w:styleId']) : null;
      const type = ev.attrs && ev.attrs['w:type'] != null ? String(ev.attrs['w:type']) : 'paragraph';
      cur = id && type === 'paragraph' ? { id, name: null, outlineLvl: null, basedOn: null } : null;
      if (cur) map.set(id, cur);
      continue;
    }
    if (ev.type === 'end' && ev.tag === 'w:style') { cur = null; continue; }
    if (!cur || ev.type !== 'start' || !ev.attrs || ev.attrs['w:val'] == null) continue;
    const val = String(ev.attrs['w:val']);
    if (ev.tag === 'w:name') cur.name = val;
    else if (ev.tag === 'w:basedOn') cur.basedOn = val;
    else if (ev.tag === 'w:outlineLvl' && /^\d+$/.test(val)) cur.outlineLvl = Number(val);
  }
  return map;
}

/** רמת מתאר (0-based) → רמת כותרת: 0–6 ⇒ 1–7; 7–8 ⇒ 'too-deep' (כותרת 8–9); 9 = גוף. */
function levelOfOutline(lvl) {
  if (!Number.isInteger(lvl) || lvl < 0 || lvl >= 9) return null;
  return lvl <= 6 ? lvl + 1 : 'too-deep';
}

/**
 * **F-01 / C-7:** רמת הכותרת של פסקה — לפי הסדר: (1) המזהה עצמו (Heading1–7 /
 * «כותרת N» — ההתנהגות הקיימת); (2) שם הסגנון: «Title» ⇒ 0, «heading N» ⇒ N
 * (גם בשמות מותאמים «כותרת N»); (3) רמת המתאר של הסגנון או של הסגנונות שהוא
 * מבוסס עליהם; (4) רמת מתאר ישירה בפסקה. כותרת 8–9 ⇒ 'too-deep' (פסקה + אזהרה).
 * @returns {number|'too-deep'|null}
 */
function headingLevelForPara(styleVal, paraOutlineLvl, styles) {
  const direct = headingLevelOf(styleVal);
  if (direct != null) return direct;
  if (styleVal != null && styles && styles.size) {
    let st = styles.get(String(styleVal));
    for (let hops = 0; st && hops < 12; hops++) {
      const name = st.name ? String(st.name).trim() : '';
      if (/^title$/i.test(name)) return 0;
      let m = name.match(/^heading\s*([1-9])$/i);
      if (m) return Number(m[1]) <= 7 ? Number(m[1]) : 'too-deep';
      const alt = headingLevelOf(name.replace(/\s+/g, ' '));
      if (alt != null) return alt;
      if (st.outlineLvl != null) return levelOfOutline(st.outlineLvl);
      st = st.basedOn ? styles.get(st.basedOn) : null;
    }
  }
  return paraOutlineLvl != null ? levelOfOutline(paraOutlineLvl) : null;
}

/** נתיב מדיה מ-target של relationship: target יחסי ל-word/ או אבסולוטי בחבילה. */
function mediaZipPath(target) {
  let t = String(target || '').replace(/\\/g, '/').trim();
  if (!t) return null;
  if (t.startsWith('/')) return t.slice(1);           // אבסולוטי בחבילה — מהשורש
  return `word/${t}`;                                  // יחסי ל-word/
}

/** שם בטוח וקריא תחת images/ משם המדיה של המקור (שימור שם; סניטציה). */
function safeMediaResourcePath(mediaName, used) {
  const base = String(mediaName || 'image')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[\s\\/]+/g, '-')
    .replace(/[^A-Za-z0-9א-ת._-]+/g, '')
    .replace(/^[-.]+|[-.]+$/g, '') || 'image';
  const ext = (/\.([a-z0-9]+)$/i.exec(String(mediaName || '')) || [null, 'png'])[1].toLowerCase();
  let candidate = `images/${base}.${ext}`;
  let n = 2;
  while (used.has(candidate)) { candidate = `images/${base}-${n}.${ext}`; n++; }
  return candidate;
}

/** פרסוס רשימת ה-relationships של document.xml — rId → {target, mode, type}. */
function parseRels(relsXml) {
  const map = new Map();
  if (!relsXml) return map;
  const res = parseXml(relsXml);
  if (res.error && res.error !== 'truncated') return map;
  for (const ev of res.events) {
    if (ev.type !== 'start' || ev.tag !== 'Relationship' || !ev.attrs) continue;
    const id = ev.attrs.Id != null ? String(ev.attrs.Id) : null;
    if (!id) continue;
    map.set(id, {
      target: ev.attrs.Target != null ? String(ev.attrs.Target) : null,
      mode: ev.attrs.TargetMode != null ? String(ev.attrs.TargetMode) : 'Internal',
      type: ev.attrs.Type != null ? String(ev.attrs.Type) : ''
    });
  }
  return map;
}

/** רוחב-שימוש בפיקסלים מה-sectPr הראשון של המסמך (pgSz/pgMar בטוויפים). */
function usableWidthPxOf(docRes) {
  const evs = docRes.events;
  let sect = -1;
  for (let i = 0; i < evs.length; i++) {
    if (evs[i].type === 'start' && evs[i].tag === 'w:sectPr') { sect = i; break; } // הראשון — מדיניות מתועדת
  }
  if (sect < 0) return null;
  const end = endIndexOf(evs, sect, 'w:sectPr', evs[sect].depth);
  let pgW = null, left = null, right = null, gutter = 0;
  for (let i = sect + 1; i < end; i++) {
    const ev = evs[i];
    if (ev.type !== 'start' || !ev.attrs) continue;
    if (ev.tag === 'w:pgSz' && ev.attrs['w:w'] != null) pgW = Number(ev.attrs['w:w']) || null;
    if (ev.tag === 'w:pgMar') {
      if (ev.attrs['w:left'] != null) left = Number(ev.attrs['w:left']) || 0;
      if (ev.attrs['w:right'] != null) right = Number(ev.attrs['w:right']) || 0;
      if (ev.attrs['w:gutter'] != null) gutter = Number(ev.attrs['w:gutter']) || 0;
    }
  }
  if (pgW == null || left == null || right == null) return null;
  const usableTwips = pgW - left - right - gutter;
  if (usableTwips <= 0) return null;
  return usableTwips / TWIPS_PER_PX;
}

/** אינדקס האירוע 'end' התואם (אותו tag + אותו depth). */
function endIndexOf(evs, startIdx, tag, depth) {
  for (let i = startIdx + 1; i < evs.length; i++) {
    if (evs[i].type === 'end' && evs[i].tag === tag && evs[i].depth === depth) return i;
  }
  return evs.length - 1;
}

/** מידות/צד/עטיפה מתוך w:drawing (DrawingML: inline וגם anchor). */
function extractDrawingImage(evs, s, e) {
  let refId = null, external = false, cx = null, cy = null;
  let mode = 'inline';
  let alignH = null;
  let wrapMode = null;
  let pendingAlign = false;
  for (let i = s + 1; i < e; i++) {
    const ev = evs[i];
    if (ev.type === 'start' && ev.attrs) {
      switch (ev.tag) {
        case 'a:blip':
          if (ev.attrs['r:embed'] != null) { refId = String(ev.attrs['r:embed']); external = false; }
          else if (ev.attrs['r:link'] != null) { refId = String(ev.attrs['r:link']); external = true; }
          break;
        case 'wp:extent':
          if (cx == null) { cx = Number(ev.attrs.cx) || null; cy = Number(ev.attrs.cy) || null; }
          break;
        case 'a:ext':
          if (cx == null) { cx = Number(ev.attrs.cx) || null; cy = Number(ev.attrs.cy) || null; }
          break;
        case 'wp:anchor': mode = 'anchor'; break;
        case 'wp:inline': mode = 'inline'; break;
        case 'wp:align': pendingAlign = true; break;
        case 'wp:wrapSquare': wrapMode = 'square'; break;
        case 'wp:wrapTight': case 'wp:wrapThrough': wrapMode = 'tight'; break;
        case 'wp:wrapTopAndBottom': wrapMode = 'topAndBottom'; break;
        case 'wp:wrapNone': wrapMode = 'none'; break;
        default: break;
      }
      continue;
    }
    if (ev.type === 'text' && pendingAlign) {
      pendingAlign = false;
      const v = String(ev.text || '').trim().toLowerCase();
      if (v === 'left' || v === 'right' || v === 'center' || v === 'inside' || v === 'outside') alignH = v;
    }
  }
  if (refId == null) return null;
  return { refId, external, cx, cy, mode, alignH, wrapMode, source: 'drawingml' };
}

/** מידות מתוך w:pict/w:object (VML: v:imagedata r:id; v:shape style רוחב/גובה). */
function extractVmlImage(evs, s, e) {
  let refId = null, ext = null;
  let wPx = null, hPx = null;
  for (let i = s + 1; i < e; i++) {
    const ev = evs[i];
    if (ev.type !== 'start' || !ev.attrs) continue;
    if (ev.tag === 'v:imagedata' || ev.tag === 'v:fill') {
      const rid = ev.attrs['r:id'] != null ? ev.attrs['r:id'] : (ev.attrs['r:embed'] != null ? ev.attrs['r:embed'] : null);
      if (rid != null && refId == null) { refId = String(rid); ext = ev.attrs['r:href'] != null ? String(ev.attrs['r:href']) : null; }
    }
    if ((ev.tag === 'v:shape' || ev.tag === 'v:rect' || ev.tag === 'v:oval') && ev.attrs.style != null && wPx == null) {
      const st = String(ev.attrs.style);
      const wm = /(?:^|;)\s*width\s*:\s*([\d.]+)(pt|px|in|cm|mm)\s*(?:;|$)/i.exec(st);
      const hm = /(?:^|;)\s*height\s*:\s*([\d.]+)(pt|px|in|cm|mm)\s*(?:;|$)/i.exec(st);
      const toPx = (v, u) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return null;
        if (u === 'pt') return n * 4 / 3;
        if (u === 'in') return n * 96;
        if (u === 'cm') return n * 96 / 2.54;
        if (u === 'mm') return n * 96 / 25.4;
        return n; // px
      };
      if (wm) wPx = toPx(wm[1], wm[2].toLowerCase());
      if (hm) hPx = toPx(hm[1], hm[2].toLowerCase());
    }
  }
  if (refId == null) return null;
  return { refId, external: ext != null, cx: wPx != null ? wPx * EMU_PER_PX : null, cy: hPx != null ? hPx * EMU_PER_PX : null, mode: 'inline', alignH: null, wrapMode: null, source: 'vml' };
}

/** המרה של פריט תמונה שנפרס ל-marker קנוני + נכס — או לאזהרה מפורשת (אין השלכה שקטה). */
function imageMarkerOf(img, ctx) {
  const stats = ctx.imageStats;
  const rel = ctx.rels ? ctx.rels.get(img.refId) : null;
  if (!rel || !rel.target) {
    stats.missing.push({ ref: img.refId, reason: 'relationship-not-found' });
    return { marker: null };
  }
  if (rel.mode === 'External' || img.external) {
    stats.external.push({ ref: img.refId, target: rel.target });
    return { marker: null };
  }
  const zipPath = mediaZipPath(rel.target);
  const mediaName = String(rel.target).split('/').pop() || 'image';
  const extM = /\.([a-z0-9]+)$/i.exec(mediaName);
  const ext = extM ? extM[1].toLowerCase() : '';
  const bytes = zipPath != null && ctx.media ? ctx.media.get(zipPath) : null;
  if (!bytes || !bytes.length) {
    stats.missing.push({ ref: img.refId, target: rel.target, reason: 'media-entry-missing' });
    return { marker: null };
  }
  if (!EMBEDDABLE_IMAGE_EXTS.has(ext)) {
    stats.unsupported.push({
      ref: img.refId, name: mediaName, ext,
      format: KNOWN_UNEMBEDDABLE_EXTS.has(ext) ? ext.toUpperCase() : (ext ? `.${ext}` : 'ללא סיומת')
    });
    return { marker: null };
  }
  // נתיב קנוני ייחודי לפי rId (אותו rId ⇒ אותו נתיב ⇒ אותו marker; דה-דופליקציה טבעית)
  let resourcePath = ctx.relPaths.get(img.refId);
  if (resourcePath == null) {
    resourcePath = safeMediaResourcePath(mediaName, ctx.usedPaths);
    ctx.usedPaths.add(resourcePath);
    ctx.relPaths.set(img.refId, resourcePath);
    ctx.assets.push({ path: resourcePath, bytes });
  }
  // רוחב יחסי מה-extent של המקור מול רוחב-השימוש שלו (מדיניות מתועדת)
  let widthPct = null;
  if (img.cx != null && img.cx > 0 && ctx.usablePx != null && ctx.usablePx > 0) {
    widthPct = Math.round(((img.cx / EMU_PER_PX) / ctx.usablePx) * 100);
    if (widthPct < 1) widthPct = 1;
    if (widthPct > 100) widthPct = 100;
  }
  // צד/פריסה: inline ⇒ inline; anchor ⇒ float לפי צד+wrap, wrapNone/TopAndBottom ⇒ ממורזז
  let alignLetter = '';
  if (img.mode === 'anchor') {
    const wraps = img.wrapMode === 'square' || img.wrapMode === 'tight';
    const side = (img.alignH === 'left') ? 'l' : (img.alignH === 'right') ? 'r' : (wraps ? 'r' : 'c');
    alignLetter = (wraps || img.alignH === 'left' || img.alignH === 'right') ? side : 'c';
    if (img.wrapMode === 'none' || img.wrapMode === 'topAndBottom') alignLetter = 'c';
    if (widthPct == null) widthPct = 100; // anchor בלי extent ⇒ בלוק ממורכז מלא (מדיניות)
  }
  const suffix = `${alignLetter}${widthPct != null ? widthPct : ''}`;
  stats.embedded++;
  return { marker: `#${resourcePath}${suffix ? `.${suffix}` : ''}#` };
}

/** תגי document.xml שרק להם נדרשים מאפיינים בזרם הייבוא (חיסכון בקבצים ענקיים). */
const DOCX_STREAM_ATTR_TAGS = new Set([
  'w:pStyle', 'w:outlineLvl', 'w:footnoteReference', 'w:footnote',
  'w:sectPr', 'w:pgSz', 'w:pgMar',
  'w:drawing', 'w:pict', 'w:object',
  'a:blip', 'wp:extent', 'a:ext', 'wp:anchor', 'wp:inline', 'wp:align',
  'wp:wrapSquare', 'wp:wrapTight', 'wp:wrapThrough', 'wp:wrapTopAndBottom', 'wp:wrapNone',
  'v:imagedata', 'v:fill', 'v:shape', 'v:rect', 'v:oval'
]);

/**
 * **M1.1 (13.12):** רוחב-שימוש מה-sectPr הראשון בלי פענוח מלא של document.xml.
 * סורק ממוקד: מוצא את תחילת ה-sectPr, קובע אם הוא סוגר-עצמו או מכיל ילדים,
 * ומפענח רק את הקטע הקטן (אותה סמנטיקה כמו usableWidthPxOf על מסמך מלא).
 * @param {string} docXml
 * @returns {number|null}
 */
function usableWidthPxOfXml(docXml) {
  const src = String(docXml || '');
  const start = src.indexOf('<w:sectPr');
  if (start < 0) return null;
  const gt = src.indexOf('>', start);
  if (gt < 0) return null;
  let chunk;
  if (src[gt - 1] === '/') {
    chunk = src.slice(start, gt + 1);
  } else {
    const close = src.indexOf('</w:sectPr>', gt);
    if (close < 0) return null;
    chunk = src.slice(start, close + 11);
  }
  const res = parseXml(chunk);
  if (res.error && res.error !== 'truncated') return null;
  return usableWidthPxOf(res);
}

/**
 * המרה מלאה של document.xml + footnotes.xml לטקסט מנוע.
 * **M1.1 (13.12 — ייבוא DOCX גדול):** document.xml מפוענח בזרם (parseXmlStream)
 * ולא למערך אירועים; בכל רגע מאוחסן רק תת-העץ של הפסקה הנוכחית. לפני כן
 * 45MB / ≈6.7M אירועים חרגו מ-MAX_EVENTS=200000 והקובץ נדחה בטעות «XML פגום».
 * @param {string} docXml, {string|null} fnXml
 * @param {object} [opts] — ייבוא תמונות: {rels:Map, media:Map, usablePx:number|null, styles:Map}.
 *   בלי opts — התנהגות היסטורית מילולית (אין פרסוס תמונות בכלל).
 * @returns {{ok:boolean, text:string, stats:object, assets:Array, error:string|null}}
 */
function convert(docXml, fnXml, opts) {
  // 0) בדיקת מבנה WordML: חייב להיות אלמנט w:body (או לפחות w:p) — אחרת אינו מסמך
  //     וורד תקין (קלט XML לא מסמך ⇒ דחייה «XML פגום», לא טעינה שקטה של מסמך ריק).
  //     בדיקת הקדם-זולה לפני פענוח ההערות — שומרת את סדר הדחיות ההיסטורי.
  if (!/<w:(?:body|p)[\s/>]/.test(docXml)) {
    return { ok: false, text: '', stats: {}, assets: [], error: 'not-wordml' };
  }

  // הקשר ייבוא התמונות (רק כשהועבר opts — תאימות לאחור מלאה ללא opts)
  const imgCtx = opts
    ? {
      rels: opts.rels || null,
      media: opts.media || null,
      usablePx: Number.isFinite(opts.usablePx) ? opts.usablePx : null,
      imageStats: { embedded: 0, unsupported: [], external: [], missing: [], footnoteImages: 0 },
      assets: [],
      usedPaths: new Set(),
      relPaths: new Map()
    }
    : null;

  // 1) מפתח הערות: id → טקסט (footnotes.xml קטן — פענוח מערך רגיל)
  const fnMap = new Map(); // id → text
  let fnStats = 0;
  if (fnXml) {
    const fnRes = parseXml(fnXml);
    if (fnRes.error && fnRes.error !== 'truncated') return { ok: false, text: '', stats: {}, assets: [], error: `footnotes:${fnRes.error}` };
    const fevs = fnRes.events;
    for (let i = 0; i < fevs.length; i++) {
      const ev = fevs[i];
      if (ev.type === 'start' && ev.tag === 'w:footnote' && ev.attrs && ev.attrs['w:id'] != null) {
        const id = String(ev.attrs['w:id']);
        if (id !== '0' && id !== '-1') { // 0/-1 = separator/continuation (מוסתרים)
          if (imgCtx) {
            // תמונות בתוך הערות וורד — נספרות ומדווחות (אין הטמעה בגוף ההערה; לא השלכה שקטה)
            const fnEnd = endIndexOf(fevs, i, 'w:footnote', ev.depth);
            for (let k = i + 1; k < fnEnd; k++) {
              if (fevs[k].type === 'start' && (fevs[k].tag === 'w:drawing' || fevs[k].tag === 'w:pict' || fevs[k].tag === 'w:object')) {
                imgCtx.imageStats.footnoteImages++;
                break;
              }
            }
          }
          const { text } = collectFootnoteText(fevs, i);
          fnMap.set(id, text); fnStats++;
        }
      }
    }
  }

  // 2) המרת הפסקאות בזרם — הערות וורד מוכנסות **במקום ההפניה** (בסדר הופעתן):
  //    footnotes→[...]. בכל רגע מאוחסן רק תת-העץ של הפסקה העליונה הנוכחית
  //    (ופסקאות מקוננות מעובדות ממנו, כמו במערך המלא ההיסטורי).
  const lines = [];
  let headings = 0, paragraphs = 0, footnotes = 0, skipped = 0, tooDeep = 0;
  const styleMap = opts && opts.styles instanceof Map ? opts.styles : new Map();
  let seenWordMl = false;
  let buffer = null;        // אירועי תת-העץ של הפסקה העליונה הפתוחה
  const pStack = [];        // עומקי w:p פתוחים

  function processParagraphBuffer() {
    if (!buffer) return;
    const evs = buffer;
    buffer = null;
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      if (ev.type !== 'start' || ev.tag !== 'w:p') continue;
      const paraEnd = paraEndIndex(evs, i);
      const { styleVal, outlineLvl, seq } = paraParts(evs, i, paraEnd, !!imgCtx);
      // **F-01 / C-7:** מזהה הסגנון, שמו ורמת המתאר (styles.xml) — גם בוורד בעברית
      let lvl = headingLevelForPara(styleVal, outlineLvl, styleMap);
      if (lvl === 'too-deep') { tooDeep++; lvl = null; }
      // בניית השורה: רצף מסודר של טקסט, הפניות ותמונות — ההערה/התמונה נכנסת במקומה (לא בסוף)
      let flat = '';
      const refIds = [];
      for (const item of seq) {
        if (item.kind === 'text') { flat += item.text; continue; }
        if (item.kind === 'image') {
          if (!imgCtx) continue; // בלי opts — התנהגות היסטורית (טקסט בלבד)
          const { marker } = imageMarkerOf(item, imgCtx);
          if (marker) {
            const needsSpace = flat.length > 0 && !/\s$/.test(flat);
            flat += `${needsSpace ? ' ' : ''}${marker}`;
          }
          continue;
        }
        refIds.push(item.id);
        const noteText = item.id != null && fnMap.has(item.id) ? fnMap.get(item.id) : '';
        if (noteText) {
          footnotes++;
          const needsSpace = flat.length > 0 && !/\s$/.test(flat); // רווח לפני הסוגריים אם אין
          flat += `${needsSpace ? ' ' : ''}[${noteText}]`;
        }
      }
      flat = flat.replace(/\u00A0/g, ' ').trim();
      if (!flat && !refIds.length) { skipped++; continue; } // פסקה ריקה — מוסתרת (לא תוכן)
      let line = flat;
      if (lvl != null) {
        headings++;
        line = `כותרת ${lvl} - ${flat}`;
      } else {
        paragraphs++;
      }
      lines.push(line);
    }
  }

  const stream = parseXmlStream(docXml, (type, tag, attrs, depth, text) => {
    if (type === 'start') {
      if (!seenWordMl && (tag === 'w:body' || tag === 'w:p')) seenWordMl = true;
      if (tag === 'w:p') {
        pStack.push(depth);
        if (pStack.length === 1) buffer = [];
      }
      if (buffer) buffer.push({ type, tag, attrs, depth });
      return true;
    }
    if (type === 'end') {
      if (buffer) buffer.push({ type, tag, attrs: null, depth });
      if (tag === 'w:p' && pStack.length) {
        if (pStack[pStack.length - 1] === depth) {
          pStack.pop();
          if (pStack.length === 0) processParagraphBuffer();
        } else {
          // סגירה לא מזווגת — סוגר עד ההתאמה במחסנית (אירועי ה-end כבר סונתזו)
          const idx = pStack.lastIndexOf(depth);
          if (idx >= 0) {
            pStack.length = idx;
            if (pStack.length === 0) processParagraphBuffer();
          }
        }
      }
      return true;
    }
    // text
    if (buffer) buffer.push({ type: 'text', tag: null, attrs: null, depth, text });
    return true;
  }, { attrTags: DOCX_STREAM_ATTR_TAGS });

  if (!seenWordMl) {
    return { ok: false, text: '', stats: {}, assets: [], error: 'not-wordml' };
  }
  if (stream.error && stream.error !== 'truncated') {
    return { ok: false, text: '', stats: {}, assets: [], error: `docxml:${stream.error}` };
  }
  // **S6.0 (R9 — קיטוע שקט):** XML קטוע התקבל בעבר כהצלחה עם ספר קצר
  // יותר בלי אזהרה. כעת הקיטוע מדווח במפורש ב-stats.warnings (הפריטים
  // שאחרי נקודת הקיטוע אבדו).
  const warnings = stream.error === 'truncated' ? ['docxml:truncated'] : [];

  const stats = { headings, paragraphs, footnotes, skipped, footnoteDefs: fnStats, warnings, headingsTooDeep: tooDeep };
  if (imgCtx) stats.images = imgCtx.imageStats;
  return {
    ok: true,
    text: lines.join('\n'),
    stats,
    assets: imgCtx ? imgCtx.assets : [],
    error: null
  };
}

/** מציאת אינדקס הסוף של w:p (אירוע end באותו depth). */
function paraEndIndex(evs, startIdx) {
  const d0 = evs[startIdx].depth;
  for (let i = startIdx + 1; i < evs.length; i++) {
    if (evs[i].type === 'end' && evs[i].depth === d0 && evs[i].tag === 'w:p') return i;
  }
  return evs.length - 1;
}

/** איסוף חלקי פסקה כרצף מסודר: pStyle + רצף [{kind:'text'|'ref'|'image'}] לפי סדר הופעתם.
 *  ללא בדיקות עומק קפדניות — w:pStyle בא בתוך w:pPr (עומק 2); w:footnoteReference בתוך w:r.
 *  תמונות: w:drawing (inline/anchor) ו-w:pict/w:object (VML) — מכוסים כיחידה אחת
 *  בסדר המקור; הטקסט שבתוכם (descr וכו') אינו טקסט זורם ואינו נאסף. */
function paraParts(evs, startIdx, endIdx, withImages) {
  const d0 = evs[startIdx].depth;
  void d0;
  const out = { styleVal: null, outlineLvl: null, seq: [] };
  let inR = false, inT = false;
  let i = startIdx + 1;
  while (i <= endIdx) {
    const ev = evs[i];
    if (ev.type === 'start') {
      if (withImages && (ev.tag === 'w:drawing' || ev.tag === 'w:pict' || ev.tag === 'w:object')) {
        const containerEnd = endIndexOf(evs, i, ev.tag, ev.depth);
        const img = ev.tag === 'w:drawing'
          ? extractDrawingImage(evs, i, containerEnd)
          : extractVmlImage(evs, i, containerEnd);
        if (img) out.seq.push({ kind: 'image', ...img });
        i = containerEnd + 1;
        continue;
      }
      if (ev.tag === 'w:r') inR = true;
      if (ev.tag === 'w:t' && inR) inT = true;
      if (ev.tag === 'w:pStyle' && ev.attrs && ev.attrs['w:val'] != null) {
        out.styleVal = String(ev.attrs['w:val']);
      }
      // **F-01 / C-7:** רמת מתאר ישירה (w:pPr/w:outlineLvl) — כמו בחלונית הניווט של וורד
      if (ev.tag === 'w:outlineLvl' && !inR && ev.attrs && /^\d+$/.test(String(ev.attrs['w:val']))) {
        out.outlineLvl = Number(ev.attrs['w:val']);
      }
      if (ev.tag === 'w:footnoteReference' && inR) {
        out.seq.push({ kind: 'ref', id: ev.attrs && ev.attrs['w:id'] != null ? String(ev.attrs['w:id']) : null });
      }
      i++;
      continue;
    }
    if (ev.type === 'end') {
      if (ev.tag === 'w:r') inR = false;
      if (ev.tag === 'w:t') inT = false;
      i++;
      continue;
    }
    if (ev.type === 'text' && inR && inT) {
      out.seq.push({ kind: 'text', text: ev.text });
    }
    i++;
  }
  return out;
}

/** איסוף טקסט הערה מתוך w:footnote.
 * **תיקון S11:** w:r יושב בתוך w:p (עומק d0+2) — בדיקת עומק נוקשה (d0+1)
 * פסלה כל הערת־מקור אמיתית והחזירה טקסט ריק, כך שההערות נשמטו בשקט.
 * הגבול העליון הוא סוף ה־w:footnote (break) — אין צורך בבדיקת עומק על w:r. */
function collectFootnoteText(evs, startIdx) {
  const d0 = evs[startIdx].depth;
  let text = '';
  let inR = false, inT = false;
  for (let i = startIdx + 1; i < evs.length; i++) {
    const ev = evs[i];
    if (ev.type === 'end' && ev.tag === 'w:footnote' && ev.depth === d0) break;
    if (ev.type === 'start') {
      if (ev.tag === 'w:r') inR = true;
      if (ev.tag === 'w:t' && inR) inT = true;
      continue;
    }
    if (ev.type === 'end') {
      if (ev.tag === 'w:r') inR = false;
      if (ev.tag === 'w:t') inT = false;
      continue;
    }
    if (ev.type === 'text' && inR && inT) text += ev.text;
  }
  return { text: text.replace(/\u00A0/g, ' ').trim() };
}

/** תקציר אזהרות התמונות להודעת המשתמש — גלוי, לעולם לא השלכה שקטה. */
function imageWarningsText(images) {
  if (!images) return '';
  const parts = [];
  if (images.unsupported.length) {
    const byFormat = {};
    for (const u of images.unsupported) byFormat[u.format] = (byFormat[u.format] || 0) + 1;
    parts.push(`${images.unsupported.length} תמונות בפורמט לא נתמך להטמעה (${Object.entries(byFormat).map(([f, n]) => `${f}×${n}`).join(', ')} — נתמך: PNG/JPG/JPEG)`);
  }
  if (images.external.length) parts.push(`${images.external.length} תמונות מקושרות חיצונית (קישור, לא מדיה מוטמעת)`);
  if (images.missing.length) parts.push(`${images.missing.length} תמונות שהמדיה שלהן חסרה בקובץ`);
  if (images.footnoteImages) parts.push(`${images.footnoteImages} תמונות בתוך הערות Word (הערות המנוע הן טקסט בלבד)`);
  return parts.length ? `  ⚠ אזהרת תמונות: ${parts.join('; ')} — הן אינן מוצגות במסמך המיובא.` : '';
}

/**
 * נקודת הכניסה: בתים של קובץ → טקסט מנוע + נכסי תמונות לרישום.
 * @param {Buffer|Uint8Array} bytes
 * @param {string} fileName — להודעת הסירוב
 * @returns {{ok:boolean, text:string, stats:object, assets:Array, message:string}}
 */
function importDocx(bytes, fileName) {
  const name = String(fileName || 'קובץ');
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext !== 'docx' && ext !== 'zip') {
    return { ok: false, text: '', stats: {}, assets: [], message: `פורמט לא נתמך: «${name}». ניתן לייבא קבצי DOCX בלבד. הקובץ לא נטען.` };
  }
  const zip = readZip(bytes);
  if (!zip.ok) {
    // **F-04:** תיאור עברי במקום הקוד הטכני (הקוד נשאר בשדה error לאבחון)
    return { ok: false, error: `zip:${zip.error}`, text: '', stats: {}, assets: [], message: `לא ניתן לפתוח את «${name}»: ${zipErrorHe(zip.error)}. הקובץ לא נטען.` };
  }
  if (zip.denied.length) {
    // רשומות מסוכנות נדחו — מדווח; לא חוסם אם המסמך עצמו תקין (path traversal לא מגיע לדיסק)
    void zip.denied;
  }
  const doc = zip.entries.find(e => e.name === 'word/document.xml');
  if (!doc) {
    return { ok: false, text: '', stats: {}, assets: [], message: `פורמט לא נתמך: «${name}» אינו מסמך Word (חסר word/document.xml). הקובץ לא נטען.` };
  }
  const fn = zip.entries.find(e => e.name === 'word/footnotes.xml');
  // **P1 (ייבוא תמונות):** הקשר מלא — rels, מדיה ורוחב-שימוש של המקור
  const relsEntry = zip.entries.find(e => e.name === 'word/_rels/document.xml.rels');
  const rels = relsEntry ? parseRels(utf8Decode(relsEntry.data)) : null;
  const media = new Map();
  for (const e of zip.entries) {
    if (e.name && e.name.startsWith('word/media/') && e.data && e.data.length) {
      media.set(e.name, e.data);
    }
  }
  const docXml = utf8Decode(doc.data);
  // **M1.1 (13.12):** רוחב-שימוש מה-sectPr הראשון בסריקה ממוקדת — בלי פענוח
  // מלא נוסף של document.xml (פענוח כפול של 45MB היה בזבוז זיכרון/זמן מיותר).
  const usablePx = (() => {
    try { return usableWidthPxOfXml(docXml); } catch (e) { return null; }
  })();
  // **F-01 / C-7:** מפת הסגנונות (styleId → שם/רמת מתאר) — מיפוי כותרות גם בוורד בעברית
  const stylesEntry = zip.entries.find(e => e.name === 'word/styles.xml');
  const styles = parseStyles(stylesEntry ? utf8Decode(stylesEntry.data) : null);
  const res = convert(docXml, fn ? utf8Decode(fn.data) : null, { rels, media, usablePx, styles });
  if (!res.ok) {
    if (res.error === 'not-wordml') {
      return { ok: false, text: '', stats: {}, assets: [], message: `פורמט לא נתמך: «${name}» אינו מסמך Word תקין (document.xml אינו WordML). הקובץ לא נטען.` };
    }
    return { ok: false, text: '', stats: {}, assets: [], message: `פורמט לא נתמך: XML פגום בתוך «${name}» (${res.error}). הקובץ לא נטען.` };
  }
  // **S6.0 (R9):** אזהרת קיטוע נראית למשתמש — לא עוד "נטען" חלק בשקט.
  const truncWarn = (res.stats && res.stats.warnings && res.stats.warnings.length)
    ? `  ⚠ אזהרה: הקובץ קטוע — ייתכן שתוכן בסופו אבד (${res.stats.warnings.join(', ')}).`
    : '';
  // **F-01 / C-7:** כותרות ברמה 8–9 — המנוע תומך ברמות 0–7; נכנסות כפסקה רגילה, מוצהר
  const deepWarn = res.stats.headingsTooDeep
    ? `  ⚠ ${res.stats.headingsTooDeep} כותרות ברמה 8–9 נכנסו כפסקאות רגילות (המנוע תומך ברמות 0–7).`
    : '';
  const imgs = res.stats.images;
  const imgSummary = imgs
    ? (imgs.embedded ? `, ${imgs.embedded} תמונות שולבו (גודל יחסי לטור המקור)` : '')
    : '';
  return {
    ok: true,
    text: res.text,
    stats: res.stats,
    assets: res.assets,
    message: `הקובץ «${name}» נטען: ${res.stats.headings} כותרות, ${res.stats.paragraphs} פסקאות, ${res.stats.footnotes} הערות Word הומרו להערות סוגריים${imgSummary}.${truncWarn}${deepWarn}${imageWarningsText(imgs)}`
  };
}

module.exports = { importDocx, convert, headingLevelOf, headingLevelForPara, parseStyles };
