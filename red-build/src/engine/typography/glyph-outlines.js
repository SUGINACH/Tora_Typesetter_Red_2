// src/engine/typography/glyph-outlines.js — חילוץ מתארי גליף מ-glyf לציור GID נאמן (TYP-SHAPING-01 שלב G)
'use strict';

/**
 * חוזה (נספח ביקורת 29.11 §7 — "היעד ההנדסי הבא: הקרנת GID ב-DOM/HTML — רינדר
 * מתווי-גליף"): המקרין הקנוני צריך לצייר את אותם GID-ים/מיקומים שה-PDF מצייר
 * (שלב F, 17cc000), בלי לתת לדפדפן לבצע shaping מחדש של Unicode דרך
 * textContent. מודול זה הוא מקור המתארים: פענוח טבלת glyf (גליפים פשוטים
 * TrueType ריבועיים + קומפוזיטיביים עם שטיחה אפינית רקורסיבית) לנתיבי SVG
 * בקואורדינטות יחידות-גופן (y כלפי מעלה).
 *
 * עקרונות:
 *  - קריאה טהורה מהבתים שכבר נטענו (אותה זהות תוכן שנמדדה/עוצבה ב-Worker —
 *    אין מקור גופן שני ואין המרה); פענוח עצל לפי GID עם מטמון לכל גליף.
 *  - אין כאן מדידה, החלטות עימוד או fallback: GID חסר/בלתי-נתון מדווח במפורש
 *    (errorOf), וגליף ריק (רווח) הוא חוקי — נתיב null ללא שגיאה.
 *  - גליף קומפוזיטיבי בהתאמת-נקודות (ARGS_ARE_XY_VALUES=0) אינו נתמך —
 *    שגיאה מקודדת, לא ציור שגוי בשקט (נדיר בפועל בגופני sfnt מודרניים).
 */

const fm = require('./font-metrics');

function rdU16(b, o) { return (b[o] << 8) | b[o + 1]; }
function rdS16(b, o) { const v = rdU16(b, o); return v >= 0x8000 ? v - 0x10000 : v; }
function rdS8(b, o) { const v = b[o]; return v >= 0x80 ? v - 0x100 : v; }
function rdU32(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
/** F2Dot14 (נעילה קוונטית 1/16384) → צף */
function f2dot14(b, o) { return rdS16(b, o) / 16384; }

const MAX_COMPOSITE_DEPTH = 8;

/** עיגול לשתי ספרות — דיוק 0.01 יחידות-גופן ≪ פיקסל אחד בכל גודל ריאלי. */
const r2c = (v) => Math.round(v * 100) / 100;

/**
 * המרת קווי-מתאר (נקודות on/off TrueType) לנתיב SVG.
 * רצף off-curve בין שתי on-curve מיוצג כ-Q כפולים עם נקודות-אמצע משתמעות;
 * קו-מתאר שכולו off-curve נפתח מנקודת-האמצע המשתמעת של קצה→פתיחה.
 * @param {Array<Array<{x:number,y:number,on:boolean}>>} contours
 * @returns {string|null} נתיב SVG ביחידות גופן (y כלפי מעלה); null כשאין דיו
 */
function contoursToPath(contours) {
  if (!contours || !contours.length) return null;
  let d = '';
  for (const pts of contours) {
    const n = pts.length;
    if (!n) continue;
    let firstOn = -1;
    for (let i = 0; i < n; i++) { if (pts[i].on) { firstOn = i; break; } }
    let sx, sy;
    const allOff = firstOn < 0;
    if (allOff) {
      sx = (pts[n - 1].x + pts[0].x) / 2;
      sy = (pts[n - 1].y + pts[0].y) / 2;
    } else {
      sx = pts[firstOn].x;
      sy = pts[firstOn].y;
    }
    d += `M${r2c(sx)} ${r2c(sy)}`;
    let ctrl = null;
    const startIdx = allOff ? 0 : 1; // נקודת ה-M כבר נצרכה כשהיא on-curve
    for (let k = startIdx; k < n; k++) {
      const p = pts[(firstOn + k + n) % n];
      if (p.on) {
        if (ctrl) { d += `Q${r2c(ctrl.x)} ${r2c(ctrl.y)} ${r2c(p.x)} ${r2c(p.y)}`; ctrl = null; }
        else d += `L${r2c(p.x)} ${r2c(p.y)}`;
      } else if (ctrl) {
        // שתי off רצופות — נקודת-אמצע משתמעת סוגרת מקטע קודם
        const mx = (ctrl.x + p.x) / 2;
        const my = (ctrl.y + p.y) / 2;
        d += `Q${r2c(ctrl.x)} ${r2c(ctrl.y)} ${r2c(mx)} ${r2c(my)}`;
        ctrl = p;
      } else {
        ctrl = p;
      }
    }
    if (ctrl) d += `Q${r2c(ctrl.x)} ${r2c(ctrl.y)} ${r2c(sx)} ${r2c(sy)}`;
    d += 'Z';
  }
  return d || null;
}

/**
 * מקור מתארי-גליף לגופן sfnt אחד.
 * @param {Uint8Array|ArrayBuffer|Buffer} bytes — בתי הגופן המקוריים (TTF/sfnt)
 * @returns {{ok:boolean, error?:string, unitsPerEm?:number, numGlyphs?:number,
 *   has?:(gid:number)=>boolean, pathOf?:(gid:number)=>string|null,
 *   errorOf?:(gid:number)=>string|null}}
 */
function createGlyphOutlineSource(bytes) {
  if (!bytes) return { ok: false, error: 'no-bytes' };
  // **תיקון שלב G (29.11, בדיקה חיה):** הספק בתהליך הראשי מוסר ArrayBuffer
  // גולמי (bytesRaw) — ל-ArrayBuffer אין .length (רק .byteLength) והבדיקה
  // הקודמת דחתה אותו כ-no-bytes ⇒ כל מילה מעוצבת נפלה לטקסט בדפדפן (ב-Node
  // עבר כי הועבר Buffer). מנרמלים קודם, בודקים אורך אחרי הנרמול.
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!u8.length) return { ok: false, error: 'no-bytes' };
  const parsed = fm.parseFont(u8);
  if (!parsed || !parsed.ok) return { ok: false, error: 'unparseable:' + (parsed && parsed.error) };
  const font = parsed.font;
  const locaOff = font.tables.loca ? font.tables.loca.offset : null;
  const glyfOff = font.tables.glyf ? font.tables.glyf.offset : null;
  if (locaOff == null || glyfOff == null) return { ok: false, error: 'no-glyf-loca' };
  const locFormat = font.indexToLocFormat;
  const numGlyphs = font.numGlyphs;
  const glyphStart = (g) => locFormat === 0 ? rdU16(u8, locaOff + g * 2) * 2 : rdU32(u8, locaOff + g * 4);
  const glyphEnd = (g) => locFormat === 0 ? rdU16(u8, locaOff + (g + 1) * 2) * 2 : rdU32(u8, locaOff + (g + 1) * 4);

  /** נקודות גליף פשוט (numberOfContours ≥ 0). ראשית הגליף ב-s (מוחלט). */
  function simpleContours(s) {
    const nContours = rdS16(u8, s);
    if (nContours <= 0) return []; // 0 קווי-מתאר — גליף ריק חוקי (רווח וכד')
    let off = s + 10;
    const endPts = [];
    for (let i = 0; i < nContours; i++) endPts.push(rdU16(u8, off + i * 2));
    off += nContours * 2;
    const instrLen = rdU16(u8, off);
    off += 2 + instrLen;
    const nPts = endPts[nContours - 1] + 1;
    if (nPts <= 0) return [];
    // דגלים (0x01 on-curve, 0x02 x-short, 0x04 y-short, 0x08 repeat,
    // 0x10 x-same/positive, 0x20 y-same/positive)
    const flags = new Uint8Array(nPts);
    let fi = 0;
    while (fi < nPts) {
      const fl = u8[off++];
      flags[fi++] = fl;
      if (fl & 0x08) {
        const rep = u8[off++];
        for (let rr = 0; rr < rep && fi < nPts; rr++) flags[fi++] = fl;
      }
    }
    const xs = new Int32Array(nPts);
    let x = 0;
    for (let i = 0; i < nPts; i++) {
      const fl = flags[i];
      if (fl & 0x02) { const dv = u8[off++]; x += (fl & 0x10) ? dv : -dv; }
      else if (!(fl & 0x10)) { x += rdS16(u8, off); off += 2; }
      xs[i] = x;
    }
    const ys = new Int32Array(nPts);
    let y = 0;
    for (let i = 0; i < nPts; i++) {
      const fl = flags[i];
      if (fl & 0x04) { const dv = u8[off++]; y += (fl & 0x20) ? dv : -dv; }
      else if (!(fl & 0x20)) { y += rdS16(u8, off); off += 2; }
      ys[i] = y;
    }
    const contours = [];
    let start = 0;
    for (const ep of endPts) {
      const pts = [];
      for (let i = start; i <= ep; i++) pts.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 0x01) });
      if (pts.length) contours.push(pts);
      start = ep + 1;
    }
    return contours;
  }

  /** רכיבי גליף קומפוזיטיבי עם מטריצות אפיניות (XY-values בלבד). */
  function compositeComponents(s) {
    const comps = [];
    let off = s + 10;
    for (;;) {
      const flags = rdU16(u8, off);
      const gid = rdU16(u8, off + 2);
      if (!(flags & 0x0002)) return { error: 'composite-point-matching' };
      let e, f;
      if (flags & 0x0001) { e = rdS16(u8, off + 4); f = rdS16(u8, off + 6); off += 8; }
      else { e = rdS8(u8, off + 4); f = rdS8(u8, off + 5); off += 6; }
      let a = 1, b = 0, c = 0, d = 1;
      if (flags & 0x0008) { a = f2dot14(u8, off); d = a; off += 2; }
      else if (flags & 0x0040) { a = f2dot14(u8, off); d = f2dot14(u8, off + 2); off += 4; }
      else if (flags & 0x0080) {
        a = f2dot14(u8, off); b = f2dot14(u8, off + 2);
        c = f2dot14(u8, off + 4); d = f2dot14(u8, off + 6); off += 8;
      }
      comps.push({ gid, a, b, c, d, e, f });
      if (!(flags & 0x0020)) break;
    }
    return { comps };
  }

  const entryCache = new Map(); // gid → { d, contours?, error? }

  function buildEntry(gid, depth, seen) {
    if (!(gid >= 0 && gid < numGlyphs)) return { d: null, error: 'gid-out-of-range:' + gid };
    if (depth > MAX_COMPOSITE_DEPTH) return { d: null, error: 'composite-depth' };
    if (seen && seen.has(gid)) return { d: null, error: 'composite-cycle' };
    const s = glyfOff + glyphStart(gid);
    const e = glyfOff + glyphEnd(gid);
    if (e <= s) return { d: null }; // גליף ריק — חוקי
    if (e - s < 10) return { d: null };
    const nContours = rdS16(u8, s);
    let contours;
    if (nContours >= 0) {
      contours = simpleContours(s);
    } else {
      const cc = compositeComponents(s);
      if (cc.error) return { d: null, error: cc.error };
      contours = [];
      const nextSeen = seen ? new Set(seen) : new Set();
      nextSeen.add(gid);
      for (const comp of cc.comps) {
        if (!(comp.gid >= 0 && comp.gid < numGlyphs)) return { d: null, error: 'component-out-of-range:' + comp.gid };
        const sub = glyphEntry(comp.gid, depth + 1, nextSeen);
        if (sub.error) return { d: null, error: sub.error };
        // העתקה אפינית של נקודות הרכיב — בזייה נשאר בזייה תחת אפיני
        for (const pts of (sub.contours || [])) {
          const out = new Array(pts.length);
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            out[i] = {
              x: comp.a * p.x + comp.c * p.y + comp.e,
              y: comp.b * p.x + comp.d * p.y + comp.f,
              on: p.on
            };
          }
          contours.push(out);
        }
      }
    }
    return { d: contoursToPath(contours), contours };
  }

  function glyphEntry(gid, depth, seen) {
    if (depth === 0 && entryCache.has(gid)) return entryCache.get(gid);
    const entry = buildEntry(gid, depth, seen);
    if (depth === 0) entryCache.set(gid, entry);
    return entry;
  }

  return {
    ok: true,
    unitsPerEm: font.unitsPerEm,
    numGlyphs,
    has: (gid) => Number.isInteger(gid) && gid >= 0 && gid < numGlyphs,
    pathOf: (gid) => {
      const en = glyphEntry(gid, 0, null);
      return en.d || null;
    },
    errorOf: (gid) => {
      const en = glyphEntry(gid, 0, null);
      return en.error || null;
    }
  };
}

/** מטמון פר-אובייקט-בתים — הספק אמור להחזיר את אותו אובייקט בתים בין קריאות. */
const _byBytes = new WeakMap();

/**
 * מקור מתארים לפי בתים (עם מטמון WeakMap — בלי פענוח כפול של אותו גופן).
 * @param {Uint8Array|ArrayBuffer|Buffer} bytes
 */
function outlineSourceFor(bytes) {
  if (!bytes) return null;
  let src = _byBytes.get(bytes);
  if (!src) {
    src = createGlyphOutlineSource(bytes);
    _byBytes.set(bytes, src);
  }
  return src;
}

module.exports = { createGlyphOutlineSource, outlineSourceFor, contoursToPath };
