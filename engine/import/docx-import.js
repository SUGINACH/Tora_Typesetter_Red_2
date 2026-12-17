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

/** שורה מודגשת ארוכה מזה היא משפט מודגש, ולא כותרת. */
const BOLD_HEADING_MAX = 80;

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
  'w:pStyle', 'w:outlineLvl', 'w:footnoteReference', 'w:footnote', 'w:endnoteReference', 'w:endnote', 'w:b', 'w:bCs', 'w:br',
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

/** נוסח שהוסר או הועבר במעקב שינויים: Word שומר אותו בקובץ, אבל הוא אינו חלק מהמסמך. */
const SKIP_TAGS = new Set(['w:del', 'w:moveFrom']);

/**
 * פסקה בלי מה שהוסר במעקב שינויים, ובלי עותק התאימות (mc:Fallback) ש-Word שומר ליד תיבת טקסט או
 * ציור. העותק נשמר רק אם בגרסה הראשית אין טקסט ואין תמונה.
 */
function liveEvents(evs) {
  if (!evs.some((e) => SKIP_TAGS.has(e.tag) || e.tag === 'mc:Fallback')) return evs;
  const out = [];
  let choice = false;
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    if (e.type === 'start') {
      if (e.tag === 'mc:Choice') choice = evs.slice(i, endIndexOf(evs, i, e.tag, e.depth)).some((x) => x.type === 'start' && (x.tag === 'w:t' || x.tag === 'a:blip' || x.tag === 'v:imagedata'));
      if (SKIP_TAGS.has(e.tag) || (e.tag === 'mc:Fallback' && choice)) { i = endIndexOf(evs, i, e.tag, e.depth); continue; }
    }
    out.push(e);
  }
  return out;
}

/** תווים ש-Word שומר כתג ולא כטקסט. */
const CHAR_TAGS = { 'w:tab': ' ', 'w:ptab': ' ', 'w:cr': ' ', 'w:noBreakHyphen': '-' };

/** סוגר או פותח בודד בתוך הערה היה סוגר אותה באמצע, או בולע את המשך הספר: הבודדים נעשים עגולים. */
function safeNote(text) {
  const open = [], odd = new Set();
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '[') open.push(i);
    else if (text[i] === ']' && open.pop() === undefined) odd.add(i);
  }
  for (const i of open) odd.add(i);
  if (!odd.size) return { text, fixed: 0 };
  return { text: text.split('').map((c, i) => (odd.has(i) ? (c === '[' ? '(' : ')') : c)).join(''), fixed: odd.size };
}

/**
 * קובץ הערות (שוליים או סיום) ⇐ מספר הערה → טקסט. בזרם, בלי תקרת גודל.
 * @param {'w:footnote'|'w:endnote'} tag
 */
function readNotes(xml, tag) {
  const map = new Map();
  let id = null, text = '', inR = false, inT = false, skip = 0, images = 0, hasImage = false, fixed = 0;
  const space = () => { if (text && !/\s$/.test(text)) text += ' '; };
  const res = parseXmlStream(xml, (type, t, attrs, depth, chunk) => {
    if (type === 'text') { if (id != null && inR && inT && !skip) text += chunk; return true; }
    const start = type === 'start';
    if (t === tag) {
      if (start) {
        const v = attrs && attrs['w:id'] != null ? String(attrs['w:id']) : null;
        const kind = attrs && attrs['w:type']; // קו המפריד של Word שמור כהערה
        id = v === '0' || v === '-1' || (kind && kind !== 'normal') ? null : v;
        text = ''; hasImage = false;
      } else if (id != null) {
        const n = safeNote(text.replace(/\u00A0/g, ' ').trim());
        fixed += n.fixed; map.set(id, n.text); if (hasImage) images++;
        id = null;
      }
      return true;
    }
    if (SKIP_TAGS.has(t) || t === 'mc:Fallback') { skip += start ? 1 : -1; return true; }
    if (id == null) return true;
    if (t === 'w:r') inR = start;
    else if (t === 'w:t') inT = start && inR;
    else if (t === 'w:p' && start) space(); // כמה פסקאות בהערה אחת
    else if (start && inR && (t === 'w:br' || CHAR_TAGS[t])) { if (CHAR_TAGS[t] === '-') text += '-'; else space(); }
    else if (start && (t === 'w:drawing' || t === 'w:pict' || t === 'w:object')) hasImage = true;
    return true;
  }, { attrTags: DOCX_STREAM_ATTR_TAGS });
  return { map, images, fixed, error: res.error };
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

  // 1) מפתח הערות: id → טקסט. להערות שוליים ולהערות סיום יש ב-Word מספור נפרד, ולכן שתי מפות
  const noteMaps = { foot: new Map(), end: new Map() };
  const warnings = [];
  let fnStats = 0, fixedBrackets = 0;
  for (const [kind, xml, tag] of [['foot', fnXml, 'w:footnote'], ['end', opts && opts.endXml, 'w:endnote']]) {
    if (!xml) continue;
    const r = readNotes(xml, tag);
    if (r.error && r.error !== 'truncated') return { ok: false, text: '', stats: {}, assets: [], error: `${kind}notes:${r.error}` };
    if (r.error) warnings.push(`${kind}notes:truncated`);
    noteMaps[kind] = r.map; fnStats += r.map.size; fixedBrackets += r.fixed;
    if (imgCtx) imgCtx.imageStats.footnoteImages += r.images;
  }

  // 2) המרת הפסקאות בזרם — הערות וורד מוכנסות **במקום ההפניה** (בסדר הופעתן):
  //    footnotes→[...]. בכל רגע מאוחסן רק תת-העץ של הפסקה העליונה הנוכחית
  //    (ופסקאות מקוננות מעובדות ממנו, כמו במערך המלא ההיסטורי).
  const lines = [];
  const boldLines = [];     // שורות שכולן מודגשות: ב-Word זו לרוב כותרת משנה
  let headings = 0, paragraphs = 0, footnotes = 0, endnotes = 0, skipped = 0, tooDeep = 0, bodyBrackets = 0;
  const styleMap = opts && opts.styles instanceof Map ? opts.styles : new Map();
  let seenWordMl = false;
  let buffer = null;        // אירועי תת-העץ של הפסקה העליונה הפתוחה
  const pStack = [];        // עומקי w:p פתוחים

  function processParagraphBuffer() {
    if (!buffer) return;
    const evs = liveEvents(buffer);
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
      let flat = '', plain = '', bold = true, refs = 0, breaks = 0;
      const space = () => { if (flat && !/\s$/.test(flat)) flat += ' '; };
      const flush = () => {
        flat = flat.replace(/\u00A0/g, ' ').trim();
        if (!flat && !refs) { skipped++; return; } // פסקה ריקה — מוסתרת (לא תוכן)
        if (lvl != null) headings++; else paragraphs++;
        if (lvl == null && bold && plain.trim() && plain.trim().length <= BOLD_HEADING_MAX) boldLines.push(lines.length);
        lines.push(lvl != null ? `כותרת ${lvl} - ${flat}` : flat);
        flat = ''; plain = ''; bold = true; refs = 0;
      };
      for (const item of seq) {
        if (item.kind === 'break') { breaks += item.hard ? 2 : 1; continue; }
        if (breaks && (item.kind !== 'text' || item.text.trim())) {
          // שני מעברי שורה רצופים הם שורה ריקה, כלומר פסקה חדשה. מעבר יחיד, ותמיד בכותרת: רווח
          if (breaks > 1 && lvl == null && flat.trim()) flush(); else space();
          breaks = 0;
        }
        if (item.kind === 'text') {
          flat += item.text; plain += item.text;
          if (item.text.trim()) { if (!item.bold) bold = false; if (item.text.includes('[')) bodyBrackets++; }
          continue;
        }
        if (item.kind === 'image') {
          if (!imgCtx) continue; // בלי opts — התנהגות היסטורית (טקסט בלבד)
          const { marker } = imageMarkerOf(item, imgCtx);
          if (marker) { space(); flat += marker; }
          continue;
        }
        refs++;
        const noteText = (item.id != null && noteMaps[item.note].get(item.id)) || '';
        if (noteText) {
          if (item.note === 'end') endnotes++; else footnotes++;
          space(); // רווח לפני הסוגריים אם אין
          flat += `[${noteText}]`;
        }
      }
      flush();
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
  if (stream.error === 'truncated') warnings.push('docxml:truncated');

  const stats = { headings, paragraphs, footnotes, endnotes, skipped, footnoteDefs: fnStats, warnings, headingsTooDeep: tooDeep, fixedBrackets, bodyBrackets };
  if (imgCtx) stats.images = imgCtx.imageStats;
  return {
    ok: true,
    text: lines.join('\n'),
    stats,
    boldLines: boldLines.length * 3 <= paragraphs ? boldLines : [], // ספר שרובו מודגש: ההדגשה אינה כותרת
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
  let inR = false, inT = false, bold = false;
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
      if (ev.tag === 'w:r') { inR = true; bold = false; }
      if ((ev.tag === 'w:b' || ev.tag === 'w:bCs') && inR && !(ev.attrs && /^(?:0|false|off)$/.test(String(ev.attrs['w:val'])))) bold = true;
      if (ev.tag === 'w:t' && inR) inT = true;
      if (inR && ev.tag === 'w:br') out.seq.push({ kind: 'break', hard: !!(ev.attrs && /^(?:page|column)$/.test(String(ev.attrs['w:type']))) });
      else if (inR && CHAR_TAGS[ev.tag]) out.seq.push({ kind: 'text', text: CHAR_TAGS[ev.tag], bold });
      if (ev.tag === 'w:pStyle' && ev.attrs && ev.attrs['w:val'] != null) {
        out.styleVal = String(ev.attrs['w:val']);
      }
      // **F-01 / C-7:** רמת מתאר ישירה (w:pPr/w:outlineLvl) — כמו בחלונית הניווט של וורד
      if (ev.tag === 'w:outlineLvl' && !inR && ev.attrs && /^\d+$/.test(String(ev.attrs['w:val']))) {
        out.outlineLvl = Number(ev.attrs['w:val']);
      }
      if ((ev.tag === 'w:footnoteReference' || ev.tag === 'w:endnoteReference') && inR) {
        out.seq.push({ kind: 'ref', note: ev.tag === 'w:endnoteReference' ? 'end' : 'foot', id: ev.attrs && ev.attrs['w:id'] != null ? String(ev.attrs['w:id']) : null });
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
      out.seq.push({ kind: 'text', text: ev.text, bold });
    }
    i++;
  }
  return out;
}

/**
 * שורות מודגשות שהמשתמש אישר ככותרות משנה ⇐ «כותרת N - …».
 * הרמה: אחת מתחת לכותרת שלפניהן, ולא פחות מ-3 (כותרת 1 ו-2 פותחות פרק וסימן).
 */
function promoteBoldLines(text, boldLines) {
  const set = new Set(boldLines);
  let above = 2;
  return String(text).split('\n').map((line, i) => {
    if (set.has(i)) return `כותרת ${Math.min(6, Math.max(3, above + 1))} - ${line}`;
    const m = /^כותרת (\d)/.exec(line);
    if (m) above = Number(m[1]);
    return line;
  }).join('\n');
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
  const en = zip.entries.find(e => e.name === 'word/endnotes.xml');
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
  const res = convert(docXml, fn ? utf8Decode(fn.data) : null, { rels, media, usablePx, styles, endXml: en ? utf8Decode(en.data) : null });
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
  const notes = res.stats.footnotes + res.stats.endnotes;
  const endNote = res.stats.endnotes ? ` (${res.stats.endnotes} מהן הערות סיום)` : '';
  const oddWarn = res.stats.fixedBrackets
    ? `  ⚠ ${res.stats.fixedBrackets} סוגריים מרובעים בודדים בתוך הערות הוחלפו בעגולים, כדי שההערה לא תיסגר באמצע.`
    : '';
  const bodyWarn = notes && res.stats.bodyBrackets
    ? `  ⚠ ב-${res.stats.bodyBrackets} מקומות בגוף המסמך יש סוגריים מרובעים. מה שבתוכם ייקרא כהערה.`
    : '';
  const imgs = res.stats.images;
  const imgSummary = imgs
    ? (imgs.embedded ? `, ${imgs.embedded} תמונות שולבו (גודל יחסי לטור המקור)` : '')
    : '';
  return {
    ok: true,
    text: res.text,
    stats: res.stats,
    boldLines: res.boldLines,
    assets: res.assets,
    message: `הקובץ «${name}» נטען: ${res.stats.headings} כותרות, ${res.stats.paragraphs} פסקאות, ${notes} הערות Word הומרו להערות סוגריים${endNote}${imgSummary}.${truncWarn}${deepWarn}${oddWarn}${bodyWarn}${imageWarningsText(imgs)}`
  };
}

module.exports = { importDocx, convert, promoteBoldLines, headingLevelOf, headingLevelForPara, parseStyles };
