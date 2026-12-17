// src/engine/output/pagemodel-dom-renderer.js — **שלב 8 פרוסה 3 (§2): מקרין DOM טהור מ-PageModel בלבד.**
'use strict';

/**
 * חוזה (הוראת שלב 8 §2.2): המקרין הזה מקבל **עמוד מתוך PageModel** ומצייר
 * אותו בלבד. אסור לו למדוד גופנים/מילים, לחשב רוחבים, לשבור שורות, לבצע
 * wrapping/reflow, להחליט מיקום/סדר, לחשב מחדש חלוקת הערות, גיאומטריית
 * עיטורים, מידות תמונות או fit — ולא להשלים מידע חסר ב-fallback שקט.
 *
 * כל x/y/w/h, baseline, מידות, סדר שכבות, מפתח גופן, צבע, asset identity
 * ועוגן מגיעים מהמודל. מה שמותר: טעינת/פענוח משאבים לצורך ציור (תמונות,
 * data-URI של SVG) ואריזת-תצוגה בלבד (מחלקות CSS, כרום). אם חסר מידע
 * חיוני — המקרין מדווח diagnostic גלוי (dataset + onDiagnostic) ולא משלים
 * בעצמו (התיקון שייך לבונה המודל).
 *
 * מבנה ה-DOM שומר במכוון על אותם עוגנים שהאודיט החי בודק (.page/.column/
 * .line/.footnotes/.fn-rule/.side-note/.orn) — כך שכל כלי הבדיקה הקיימים
 * עובדים על הפרופיל המאוחד בלי שכפול מנגנונים.
 */

const { scrubPUAText } = require('../core/pua-text');
const { familyOfFontKey } = require('../typography/font-keys');
const { resolveAssetRef } = require('../decoration/asset-registry');
const { FAMILY: ORNAMENT_FAMILY } = require('../decoration/ornament-font');
const { PT_CLASS, bgRgba, fontStack } = require('./line-font'); // **W-2 (שארית cutover):** עזרי-הסגנון — מקור יחיד; dom-renderer אינו נאגד עוד בבאנדל
// **TYP-SHAPING-01 שלב G (29.11):** מקור מתארי הגליף לציור GID נאמן ב-DOM/HTML
// (רינדר מתווי-גליף — הדפדפן אינו מעצב עוד את ה-Unicode של מילים מעוצבות).
const { outlineSourceFor } = require('../typography/glyph-outlines');
const { paintOrderForSegment } = require('../typography/glyph-paint-order'); // **M1.3 (BIDI-NUMPREFIX-01)**

const PT_TO_PX = 96 / 72;
const px2 = (v) => Math.round(v * 100) / 100;

// ─── M1.2 (13.12): שימוש חוזר במתארי גליפים — <symbol> אחד לכל (גופן, גליף) ───
// לפני התיקון כל מופע של גליף שכפל את מחרוזת ה-path המלאה (95,138 <path> =
// 36MB ב-no_long; 48MB סה"כ). כעת המתאר נכתב פעם אחת ב-<symbol>, וכל מופע
// מפנה אליו ב-<use href="#pmr-gN">. תצוגה=ייצוא=PDF — אותם מסלולים ואותן
// קואורדינטות; רק הייצוג בקובץ השתנה.
const GLYPH_DEFS_CLASS = 'pmr-glyph-defs';
const previewRegistries = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

/** רישום סמלים משותף למסמך (תצוגה חיה: לפי doc; ייצוא: מועבר מהמייצא). */
function registryForDoc(doc) {
  if (previewRegistries) {
    let reg = previewRegistries.get(doc);
    if (!reg) { reg = { map: new Map(), defs: null, next: 1 }; previewRegistries.set(doc, reg); }
    return reg;
  }
  return { map: new Map(), defs: null, next: 1 };
}

/** יצירת/אחזור מכל ה-<symbol> — מוסתר ומחוץ לזרימה; בתצוגה החיה מוצמד ל-body. */
function ensureGlyphDefs(doc, registry, attach) {
  if (registry.defs) return registry.defs;
  if (!doc || typeof doc.createElementNS !== 'function') return null;
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', GLYPH_DEFS_CLASS);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  if (svg.style) {
    svg.style.position = 'absolute';
    svg.style.width = '0';
    svg.style.height = '0';
    svg.style.overflow = 'hidden';
    svg.style.pointerEvents = 'none';
  }
  registry.defs = svg;
  if (attach) {
    const host = doc.body || doc.documentElement || null;
    if (host && typeof host.appendChild === 'function') {
      try { host.appendChild(svg); } catch (e) { /* shim בלי body — נשאר מנותק */ }
    }
  }
  return svg;
}

/** מזהה <symbol> ל-(גופן, גליף, סקאלה) — יצירה עצלה במפגש הראשון.
 *  הסקאלה קבועה בתוך הסמל (scale(s,-s) על ה-path), ולכן כל מופע ממוקם רק ב-x/y
 *  קצרים — הייצוג הקומפקטי ביותר ששומר על הגאומטריה בדיוק. */
function glyphSymbolId(doc, sctx, key, d, scale) {
  if (!sctx.glyphRegistry) sctx.glyphRegistry = { map: new Map(), defs: null, next: 1 };
  const reg = sctx.glyphRegistry;
  const fullKey = key + '|' + scale;
  const existing = reg.map.get(fullKey);
  if (existing != null) return existing;
  const defs = ensureGlyphDefs(doc, reg, !sctx.exportMode);
  if (!defs) return null;
  const id = 'g' + (reg.next++).toString(36);
  const sym = doc.createElementNS('http://www.w3.org/2000/svg', 'symbol');
  sym.setAttribute('id', id);
  sym.setAttribute('overflow', 'visible'); // דיו חורג (ניקוד עליון) אינו נחתך — כמו ה-PDF
  const g = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('transform', `scale(${scale} ${-scale})`);
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', 'currentColor');
  // vector-effect ל-faux-bold נקבע על ה-<use> למילים מודגשות בלבד (לא בכל סמל)
  g.appendChild(path);
  sym.appendChild(g);
  defs.appendChild(sym);
  reg.map.set(fullKey, id);
  return id;
}

/** צבע שאינו שחור — null אחרת (כמו הרנדרר הקיים; שחור ⇒ ירושת ברירת מחדל).
 * המודל נושא צבעים כ-[r,g,b] בטווח 0..1, כמו ב-PDF; ההגדרות הן מחרוזת. */
function nonBlack(c) {
  if (Array.isArray(c)) {
    const v = c.slice(0, 3).map((x) => Math.round(Math.min(1, Math.max(0, Number(x) || 0)) * 255));
    return v.length === 3 && v.some(Boolean) ? `rgb(${v.join(', ')})` : null;
  }
  if (!c || typeof c !== 'string') return null;
  const s = c.trim().toLowerCase();
  if (s === '#000' || s === '#000000' || s === 'black' || s === 'rgb(0, 0, 0)') return null;
  return c;
}

/** משפחת תצוגה למפתח גופן מהמודל (§2.2 — זהות מהמודל; 'body'/null ⇒ ירושת שורש). */
function familyOf(key) {
  const fam = familyOfFontKey(key);
  return fam ? fontStack(fam) : null;
}

/** גופן ההערות: המפתח שלהן במודל הוא 'fnbody', והמשפחה נקבעת ב-f-note-body-font — כמו ב-PDF (mkRoleFont ב-export-api). */
function noteFamilyOf(key, settings) {
  const fam = key === 'fnbody' && settings ? String(settings['f-note-body-font'] || '').trim() : '';
  return (fam && fontStack(fam)) || familyOf(key);
}

// ─── שורת טקסט: תיבה ממוקמת מהמודל + מילים ממוקמות מהמודל ───
/**
 * כל שורה = div.line ממוקם ב-(x,y,w,h) מהמודל; כל מילה = span.w ממוקם
 * ב-x הסופי שלה (כולל הקצאת דבק/יישור שנקבעה בתכנון). הדפדפר אינו זז
 * דבר — גם לא מילים בתוך השורה. הקו-בסיס נופל באותה נוסחת half-leading
 * שבה הסמכות (attachBaselines) חישבה את baselineY במודל.
 */
/** **RC-A1 (i006 — רווח בין שורות של אותו טקסט לוגי):** השורות ממוקמות-מוחלט
 *  ואין ביניהן רווחי-זרימה; בתוך שורה מוכנסת צומת רווח (renderModelLine),
 *  אך בין שורות באותו מיכל לוגי — ביאור-צד, שורות הערה, פס — לא נוסף
 *  דבר, ו-textContent מתמזג בכל צומת-שורה (נמדד: 8,848 מילים מודבקות
 *  בביאורי-הצד + 626 בהערות-הגוף ב-very_long ⇒ רצפת הנפח של האודיט החי
 *  נכשלה 341,160 < 345,999; גם העתקה ונגישות נפגעות). מקור אחד לכל
 *  המיכלים: צומת רווח לפני כל שורה שאינה הראשונה באותו טקסט. הרווח
 *  אינו נראה (whitespace בתחילת מיכל ממוקט-מוחלט מתמוטם). */
function appendLineSep(container, doc, isFirstLogicalLine) {
  if (!isFirstLogicalLine && typeof doc.createTextNode === 'function') {
    container.appendChild(doc.createTextNode(' '));
  }
}

// ─── TYP-SHAPING-01 שלב G (29.11): הקרנת GID ב-DOM/HTML — מתארי גליף מהמודל ───
/**
 * מילה עם רשומת glyph מעוצבת (wd.sg — שלב E) מצוירת מהגליפים והמיקומים
 * שבמודל, באותה מתמטיקה כמו emitShapedWord ב-PDF (שלב F, 17cc000):
 * הסגמנטים כבר בסדר חזותי (UAX#9 L2 — materialize); ריצת RTL מצוירת
 * בהיפוך פלט-הריצה (שמאל→ימין); סקאלה = רוחב-המודל ÷ סך-יחידות-העיצוב
 * (אין מקור מדידה שני); מיקום פר-גליף מהתקדמויות + היסטי x/y של ה-shaping.
 * שכבת-טקסט שקופה שומרת בחירה/העתקה/נגישות ואת ספירת המילים של האודיט
 * החי (חוזה §8.2) — הדיו עצמו מהמסלולים בלבד, מקור סמכות אחד.
 *
 * **חוזה fallback בטוח (תיקון חסם שלב G — נספח ביקורת 29.11 §5.3):**
 * לפני יצירת/הוספת SVG מבוצע preflight לכל הגליפים של כל הפרוסות הצובעות.
 * או שכל הגליפים של המילה תקינים ונציירים, או שכל המילה נופלת לטקסט גלוי
 * מאובחן (return false ⇒ ה-caller מציג textContent גלוי) — אין ציור חלקי
 * ואין שכבת-טקסט שקופה בלי דיו. גליף ש-pathOf(gid) שלו null **בלי** errorOf
 * הוא גליף ריק חוקי (רווח/בקרה — אפס דיו, כמו ב-PDF); לעומת זאת has(gid)=false
 * או errorOf(gid) שאינו null (gid-out-of-range/composite-cycle/composite-depth/
 * composite-point-matching/component-out-of-range) ⇒ אבחון מפורש עם
 * fontId/gid/קוד-שגיאה ונפילה של כל המילה. גופני CFF אינם בהיקף (כמו
 * subsetting ה-GID של שלב F ב-PDF — no-glyf-loca) — שגיאה מקודדת ברמת
 * הגופן, לא ציור שגוי.
 *
 * @returns {boolean} האם הוקרן דיו-גליף (true) או שהמילה נפלה לטקסט (false)
 */
function appendShapedWord(span, wd, ml, doc, sctx) {
  const sg = wd.sg;
  if (!sg || sg.v !== 1 || !Array.isArray(sg.segs) || !sg.segs.length) return false;
  if (sctx && sctx.textOnly) return false; // ייצוא טקסטואלי — המילה נשארת טקסט גלוי
  if (!sctx || typeof sctx.provider !== 'function') {
    if (sctx) sctx.diags.push({ kind: 'pmr-shaped-provider-missing' });
    return false;
  }
  if (typeof doc.createElementNS !== 'function') {
    sctx.diags.push({ kind: 'pmr-shaped-no-svg-api' });
    return false;
  }
  // פענוח כל גופני המילה קודם — אין ציור חלקי (כל הפרוסות או כלום)
  const fonts = [];
  const segFonts = []; // fnt לכל פרוסה — לאבחון מפורש (fontId) ב-preflight
  for (const seg of sg.segs) {
    const fnt = ml.shapedFonts ? ml.shapedFonts[seg.f] : null;
    if (!fnt) {
      sctx.diags.push({ kind: 'pmr-shaped-font-missing', fontId: null, reason: 'no-font-entry' });
      return false;
    }
    const key = String(fnt.fontId) + '|' + String(fnt.sourceHash);
    let src = sctx.sources.get(key);
    if (src === undefined) {
      // **שלב G:** חריגה מהספק אינה מפילה את העמוד — נפילה מאובחנת לטקסט עם הסיבה
      let res = null, provErr = null;
      try { res = sctx.provider(fnt.fontId, fnt.sourceHash); } catch (e) { provErr = e && e.message; }
      if (!res || !res.bytes) {
        sctx.sources.set(key, null);
        sctx.diags.push({ kind: 'pmr-shaped-font-missing', fontId: fnt.fontId, reason: provErr ? 'provider-threw:' + provErr : 'unresolved' });
        return false;
      }
      const os = outlineSourceFor(res.bytes);
      if (!os || !os.ok) {
        sctx.sources.set(key, null);
        sctx.diags.push({ kind: 'pmr-shaped-font-parse-failed', fontId: fnt.fontId, error: os && os.error });
        return false;
      }
      src = os;
      sctx.sources.set(key, src);
    }
    if (src === null) {
      sctx.diags.push({ kind: 'pmr-shaped-font-missing', fontId: fnt.fontId, reason: 'unresolved' });
      return false;
    }
    fonts.push(src);
    segFonts.push(fnt);
  }
  // **תיקון חסם שלב G (נספח ביקורת 29.11 §5.3):** preflight לכל הגליפים של
  // כל הפרוסות הצובעות **לפני** יצירת/הוספת SVG — או שכל הגליפים של המילה
  // תקינים ונציירים, או שכל המילה נופלת לטקסט גלוי מאובחן. לפני התיקון
  // הוסף שכבת-טקסט שקופה והוחזר true גם כשגליף חסר/שגוי לא צויר (errorOf
  // לא נצרך כלל) ⇒ גליף בלתי-נראה ללא fallback. פרוסות אפס-דיו (בקרה)
  // לא נבדקות — כמו ה-PDF (emitShapedWord מדלג עליהן לפני cidOf).
  for (let si = 0; si < sg.segs.length; si++) {
    const seg = sg.segs[si];
    const src = fonts[si];
    const fnt = segFonts[si];
    let totalUnits = 0;
    for (const g of seg.g) totalUnits += g[2];
    if (!(totalUnits > 0) || !(seg.w > 0)) continue; // פרוסת תווי-בקרה — אפס דיו (כמו ה-PDF)
    for (const g of seg.g) {
      const gid = g[0];
      if (!src.has(gid)) {
        const mkey = String(fnt.fontId) + '|' + String(gid);
        if (!sctx.missingGids.has(mkey)) {
          sctx.missingGids.add(mkey);
          sctx.diags.push({ kind: 'pmr-shaped-gid-missing', fontId: fnt.fontId, gid });
        }
        return false;
      }
      const oerr = src.errorOf(gid);
      if (oerr) {
        const ekey = String(fnt.fontId) + '|' + String(gid) + '|' + String(oerr);
        if (!sctx.outlineErrors.has(ekey)) {
          sctx.outlineErrors.add(ekey);
          sctx.diags.push({ kind: 'pmr-shaped-gid-outline-error', fontId: fnt.fontId, gid, error: oerr });
        }
        return false;
      }
      // pathOf(gid)===null בלי errorOf ⇒ גליף ריק חוקי (רווח/בקרה) — אפס דיו, כמו ה-PDF
    }
  }
  // קו-בסיס — אותה העדפה כמו ה-PDF: מילה ← שורה ← נוסחת הנפילה (emitLines)
  const baselineAbs = wd.baselineY != null ? wd.baselineY
    : (ml.baselineY != null ? ml.baselineY
      : ml.y + ml.h - (ml.sizePt != null ? ml.sizePt : 12) * PT_TO_PX * 0.78);
  const baselineRel = baselineAbs - ml.y; // ה-span יושב ב-top:0 של השורה
  const NS = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(NS, 'svg');
  // **M1.2 (13.12):** אין טקסט בתוך ה-SVG (הטקסט הסמנטי בשכבה השקופה) — אין צורך
  // ב-aria-hidden; המיקום/גלימה בכלל `.w--shaped>svg` ב-BASE_CSS.
  svg.setAttribute('width', String(px2(wd.w)));
  svg.setAttribute('height', String(px2(ml.h)));
  // **M1.2 (13.12):** ה-viewBox חובה לזהות פיקסלים מול הייצוא הקודם (בלעדיו
  // Chrome מרסטר את ה-SVG בפאזת-תת-פיקסל אחרת); המיקום/גלימה עברו ל-CSS.
  svg.setAttribute('viewBox', `0 0 ${px2(wd.w)} ${px2(ml.h)}`);
  let painted = 0;
  for (let si = 0; si < sg.segs.length; si++) {
    const seg = sg.segs[si];
    const src = fonts[si];
    let totalUnits = 0;
    for (const g of seg.g) totalUnits += g[2];
    if (!(totalUnits > 0) || !(seg.w > 0)) continue; // פרוסת תווי-בקרה — אפס דיו (כמו ה-PDF)
    const scale = seg.w / totalUnits; // px ליחידת גופן — מהמודל בלבד
    // **C-01 (תיקון שורש תצוגה=ייצוא):** HarfBuzz פולט את גליפי ריצת RTL כבר בסדר
    // חזותי (שמאל→ימין, כולל סימני ניקוד לפני האות המארחת שלהם). היפוך חוזר הפך
    // את האותיות גם ב-SVG של התצוגה החיה וגם ב-PDF.
    // **M1.3 (BIDI-NUMPREFIX-01):** סדר ציור חזותי למילה עם ריצת מספרים בסוף —
    // החלפת בלוקים ברמת הציור בלבד; המודל ו-modelSha אינם משתנים.
    const glyphsPaint = paintOrderForSegment(seg, wd.text);
    let flowPx = seg.o;
    for (const g of glyphsPaint) {
      const gid = g[0];
      const originX = flowPx + g[4] * scale;      // היסט x מה-shaping
      const originY = baselineRel - g[5] * scale;  // היסט y (מעלה חיובי)
      // preflight הבטיח: has(gid) ואין errorOf — pathOf null כאן הוא רק גליף
      // ריק חוקי (רווח/בקרה) שאין לו דיו, כמו ב-PDF; אין מקרה "חסר" בכלל.
      const d = src.pathOf(gid);
      if (d) {
        // **M1.2 (13.12):** המתאר עצמו נכתב פעם אחת ב-<symbol>; כאן רק הפניה
        // והמיקום. אותה גאומטריה בדיוק (transform זהה), צבע מ-currentColor של המילה.
        const s6 = Math.round(scale * 1e6) / 1e6;
        const symId = glyphSymbolId(doc, sctx, String(segFonts[si].fontId) + '|' + String(segFonts[si].sourceHash) + '|' + String(gid), d, s6);
        if (symId) {
          const use = doc.createElementNS(NS, 'use');
          use.setAttribute('href', '#' + symId);
          // **M1.2 (13.12):** הסקאלה אפויה בסמל; כאן רק הזזה ב-x/y — הגאומטריה
          // שקולה בדיוק ל-translate+scale, בייצוג הקצר ביותר.
          const gx = px2(originX);
          if (gx !== 0) use.setAttribute('x', String(gx));
          use.setAttribute('y', String(px2(originY)));
          if (wd.bold || ml.bold) {
            const boldSizePt = wd.sizePt != null ? wd.sizePt : (ml.sizePt != null ? ml.sizePt : 12);
            use.setAttribute('stroke', 'currentColor');
            use.setAttribute('stroke-width', String(px2(boldSizePt * 0.025 * PT_TO_PX)));
            use.setAttribute('stroke-linejoin', 'round');
            use.setAttribute('vector-effect', 'non-scaling-stroke');
          }
          svg.appendChild(use);
          painted++;
        }
      }
      flowPx += g[2] * scale; // התקדמות המודל — אחרי קביעת המיקום (כמו ה-PDF)
    }
  }
  // שכבת-טקסט שקופה — בחירה/העתקה/נגישות; הדיו מהמסלולים בלבד
  const txt = doc.createElement('span');
  // **M1.2 (13.12):** בלי מחלקה — הצבע השקוף בא מ-`.w--shaped>span` ב-BASE_CSS
  // (חיסכון של ~0.4MB ב-no_long); הטקסט הסמנטי נשאר בדיוק באותו מקום.
  txt.textContent = scrubPUAText(wd.text);
  span.classList.add('ws');
  if (span.style) span.style.width = `${px2(wd.w)}px`; // תיבת המילה מהמודל (לא מהדפדפן)
  span.appendChild(svg);
  span.appendChild(txt);
  void painted; // אפס מסלולים כאן הוא מצב חוקי בלבד: כל הגליפים עברו preflight
  // (אין שגיאה, אין GID חסר) — מילת בקרה/רווח שאין לה דיו, בדיוק כמו ב-PDF.
  // גליף שגוי היה מחזיר false לפני יצירת ה-SVG — המילה הייתה מוצגת כטקסט גלוי.
  return true;
}

function renderModelLine(ml, doc, relX, relY, sctx) {
  const el = doc.createElement('div');
  el.className = 'line'
    + (ml.isLast ? ' line--last' : '')
    + (ml.kind === 'heading' ? ' line--heading' : '')
    + (ml.kind === 'toc-title' ? ' toc-title' : '')
    // **Iteration-006 (RC-W1 — חלון קלאסי שקוע):** שורת ההמשך של פסקת-חלון
    // (window בלי windowWords) נמדדה ברוחב מוקטן — השפה הימנית תפוסה
    // בכוונה ע"י החלון המרחף (חוזה המקור: float height:1.25em על שתי
    // השורות; מדידת ייחוס p44: שורה 2 מסתיימת ב-472 מול קצה טור 513).
    // המחלקה מסמנת לאודיט החי לדלג על בדיקת היישור — אותה החלטה כמו
    // line--window-wrap במקרין המורשת (dom-renderer S4.26); הגיאומטריה
    // עצמה כבר מצומצמת במודל (w=colW−windowW, עוגן שמאלי בשפת הטור).
    + (ml.window && !ml.windowWords && ml.windowW ? ' line--window-wrap' : '');
  el.setAttribute('dir', 'rtl');
  el.style.left = `${px2(ml.x - relX)}px`;
  el.style.top = `${px2(ml.y - relY)}px`;
  el.style.width = `${px2(ml.w)}px`;
  el.style.height = `${px2(ml.h)}px`;
  el.style.lineHeight = `${px2(ml.h)}px`;
  if (ml.align && !(ml.align === 'center' && ml.isLast)) el.style.textAlign = ml.align === 'stretch' ? 'justify' : ml.align;
  if (ml.sizePt != null) el.style.fontSize = `${px2(ml.sizePt * PT_TO_PX)}px`;
  if (ml.bold) el.style.fontWeight = '700';
  if (ml.letterSpacingPx) el.style.letterSpacing = `${px2(ml.letterSpacingPx)}px`;
  // Diagnostic provenance from the immutable PageModel; no layout behavior changes.
  // **M1.2 (13.12):** בייצוא הקובץ העצמאי אין אודיט חי — מאפייני ה-data אינם
  // נכתבים (חיסכון של ~0.6MB ב-no_long); בתצוגה החיה הם נשמרים כספר.
  if (!sctx.exportMode) {
    el.dataset.modelY = String(ml.y);
    el.dataset.modelH = String(ml.h);
    el.dataset.modelAQ = String(ml.aqStretch != null ? ml.aqStretch : 1);
    el.dataset.modelGap = String(ml.gapBeforePx != null ? ml.gapBeforePx : 0);
    if (ml.sourceTokenId != null) el.dataset.sourceTokenId = String(ml.sourceTokenId);
    if (ml.styleClass) el.dataset.styleClass = ml.styleClass;
    if (ml.id) el.dataset.id = ml.id;
    const tok = ml.sourceTokenId != null ? ml.sourceTokenId : null;
    if (tok != null) el.dataset.token = tok;
  }
  // **תוויות רווח בין המילים:** המילים ממוקמות-מוחלט ולכן אין רווחי-זרימה
  // ביניהן; בלי צומת רווח מפורשת textContent מתמזג למילה אחת — שובר
  // ספירת נפח (רצפת האודיט), העתקה ונגישות. הרווח אינו נראה.
  let firstWord = true;
  for (const wd of (ml.words || [])) {
    // **P1 (D-107ג — מילות-תמונה אינן דיו):** ה-marker אינו מצויר כטקסט —
    // הדיו הוא התמונה (.pmr-img ממלאי העמוד). המילה נשארת במודל לגיאומטריה
    // ולחשבונאות בלבד.
    if (wd.img) continue;
    if (!firstWord && typeof doc.createTextNode === 'function') el.appendChild(doc.createTextNode(' '));
    firstWord = false;
    const span = doc.createElement('span');
    // **Iteration-006 (RC-W1):** מילת-החלון (fontKey 'window') מסומנת
    // w--window — כמו במקרין המורשת; האודיט החי בודק את מיקומה (צמודה
    // לקצה הימני, הדיו הראשון בשורה) דרך המחלקה הזו בדיוק.
    // **M1.2 (13.12):** מחלקת-בסיס `w` הוסרה — המילים הן span ישירים של `.line`
    // (ה-CSS תופס אותן); מילה מעוצבת מסומנת במחלקה הקצרה `ws`.
    span.className = (wd.mk ? 'w--fnmarker' : '') + (wd.fontKey === 'window' ? (wd.mk ? ' w--window' : 'w--window') : '');
    span.style.left = `${px2(wd.x - ml.x)}px`;
    // **M1.2 (13.12):** top=0 הוא ברירת המחדל של `.w` ב-CSS; נכתב רק כשהוא שונה
    // (חיסכון בכל מילה ב-HTML המיוצא).
    // **D-02 (N-6) + D-173:** סמן בכתב עילי או מילת חלון עם יישור בסיס מותאם
    // (first-word-align-cap-top=false) — נתיב הגליפים (wd.sg) כבר קורא את baselineY של המילה.
    if (!wd.sg && wd.baselineY != null && ml.baselineY != null) {
      if (wd.mk) span.style.top = `${px2(wd.baselineY - ml.baselineY)}px`;
      else if ((wd.fontKey === 'window' || wd.win) && wd.baselineY !== ml.baselineY + 2) span.style.top = `${px2(wd.baselineY - ml.baselineY)}px`;
    }
    // **M1.2 (13.12):** גודל/משקל זהים לשורה אינם נכתבים — השורה קובעת אותם והמילה יורשת.
    if (wd.sizePt != null && !(ml.sizePt != null && Math.abs(wd.sizePt - ml.sizePt) < 1e-9)) {
      span.style.fontSize = `${px2(wd.sizePt * PT_TO_PX)}px`;
    }
    if (wd.bold && !ml.bold) span.style.fontWeight = '700';
    const fam = ml.area === 'endnotes' ? noteFamilyOf(wd.fontKey, sctx.settings) : familyOf(wd.fontKey);
    if (fam) {
      if (sctx.fontClasses) {
        let cls = sctx.fontClasses.get(fam);
        if (cls == null) { cls = 'f' + sctx.fontClasses.size; sctx.fontClasses.set(fam, cls); }
        span.classList.add(cls);
      } else {
        span.style.fontFamily = fam;
      }
    }
    const col = nonBlack(wd.color);
    if (col) span.style.color = col;
    // **שלב G (29.11):** מילה מעוצבת — דיו מהגליפים שבמודל (wd.sg) ולא
    // מ-shaping של הדפדפן; הטקסט נשאר כשכבה סמנטית שקופה. נפילה לטקסט
    // רק עם אבחון גלוי (dataset.shapedInk + onDiagnostic) — לא שקטה.
    if (wd.sg) {
      const shapedOk = appendShapedWord(span, wd, ml, doc, sctx);
      if (!shapedOk) {
        if (!sctx.textOnly) span.dataset.shapedInk = 'fallback';
        span.textContent = scrubPUAText(wd.text);
      }
    } else if (Array.isArray(wd.parts) && wd.parts.length) {
      // **C-02 (INLINE-TABLE-01 / S1-ARCH3):** מילה עם כמה משפחות גופן בנתיבי
      // table/font-metrics — כל קטע מוצב בקואורדינטה המדודה שלו (תצוגה=ייצוא).
      const hasRtl = /[\u0590-\u05ff\u0600-\u06ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(String(wd.text || ''));
      span.style.width = `${px2(wd.w)}px`;
      let offPx = hasRtl ? (Number(wd.w) || 0) : 0;
      for (const pt of wd.parts) {
        const pw = Number(pt.w) || 0;
        const leftPx = hasRtl ? (offPx - pw) : offPx;
        offPx = hasRtl ? leftPx : (offPx + pw);
        const sub = doc.createElement('span');
        sub.className = 'wp';
        sub.style.position = 'absolute';
        sub.style.left = `${px2(leftPx)}px`;
        sub.style.top = '0';
        sub.style.whiteSpace = 'pre';
        const pFam = familyOf(pt.fontKey != null ? pt.fontKey : wd.fontKey);
        if (pFam) sub.style.fontFamily = pFam;
        sub.textContent = scrubPUAText(pt.text);
        span.appendChild(sub);
      }
    } else {
      span.textContent = scrubPUAText(wd.text);
    }
    el.appendChild(span);
  }
  return el;
}

// ─── עיטור: דיו מהמודל בלבד (§2.2) ───
/** גופן העיטורים נטען במסמך? אם לא (וגם בייצוא HTML, שהוא קובץ בפני עצמו) מוצג אותו עיטור כ-SVG. */
const ornamentFontReady = new WeakSet();
function ornamentFontLoaded(doc) {
  if (ornamentFontReady.has(doc)) return true;
  if (!doc.fonts || typeof doc.fonts.forEach !== 'function') return false;
  let ok = false;
  doc.fonts.forEach((f) => { if (f.status === 'loaded' && f.family.replace(/["']/g, '') === ORNAMENT_FAMILY) ok = true; });
  if (ok) ornamentFontReady.add(doc);
  return ok;
}
function glyphSpan(d, doc) {
  const g = d.glyph, s = doc.createElement('span');
  s.className = 'orn-glyph';
  s.textContent = g.char;
  s.setAttribute('aria-hidden', 'true');
  s.style.cssText = `position:absolute;left:${px2(g.x - d.x)}px;top:${px2(g.y - d.y + g.h - g.sizePx)}px;font:${px2(g.sizePx)}px/1 "${ORNAMENT_FAMILY}";color:${g.color};white-space:pre;user-select:none`;
  return s;
}
function renderModelDecoration(d, doc, diags) {
  const el = doc.createElement('div');
  el.className = d.cssClass || 'orn';
  if (d.slot) el.dataset.slot = d.slot;
  if (d.kindStyle) el.dataset.kindStyle = d.kindStyle;
  el.style.position = 'absolute';
  el.style.left = `${px2(d.x)}px`;
  el.style.top = `${px2(d.y)}px`;
  el.style.width = `${px2(d.w)}px`;
  el.style.height = `${px2(d.h)}px`;
  if (d.ornId) el.dataset.ornId = d.ornId;
  if (d.zOrder != null) el.style.zIndex = String(d.zOrder);
  const ink = d.ink || (d.image ? { type: 'image', uri: null, ref: d.image } : null);
  // **D-12 (N-3):** קו/סמלי מפריד — ציור מהפרימיטיבים של המודל (אותם שה-PDF מצייר).
  // עד כאן קו שאין לו ink נשאר div ריק בתצוגה (המפריד לא נראה), ו-ink 'rule' צויר
  // כקו אחיד בלי סגנון.
  if (Array.isArray(d.vector) && d.vector.length && typeof doc.createElementNS === 'function') {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'rule-vector');
    svg.setAttribute('width', String(px2(Math.max(1, d.w))));
    svg.setAttribute('height', String(px2(Math.max(1, d.h))));
    if (svg.style) { svg.style.position = 'absolute'; svg.style.left = '0'; svg.style.top = '0'; svg.style.overflow = 'visible'; }
    const rgb = (c) => `rgb(${(c || [0, 0, 0]).map(v => Math.max(0, Math.min(255, Math.round(Number(v) * 255)))).join(',')})`;
    const PT2PX = 96 / 72;
    for (const v of d.vector) {
      let e;
      if (v.t === 'line') {
        e = doc.createElementNS(NS, 'line');
        e.setAttribute('x1', String(px2(v.x1 - d.x))); e.setAttribute('y1', String(px2(v.y1 - d.y)));
        e.setAttribute('x2', String(px2(v.x2 - d.x))); e.setAttribute('y2', String(px2(v.y2 - d.y)));
        e.setAttribute('stroke', rgb(v.color)); e.setAttribute('stroke-width', String(px2(v.w * PT2PX)));
        if (Array.isArray(v.dash)) e.setAttribute('stroke-dasharray', v.dash.map(x => px2(x * PT2PX)).join(' '));
      } else if (v.t === 'circle') {
        e = doc.createElementNS(NS, 'circle');
        e.setAttribute('cx', String(px2(v.cx - d.x))); e.setAttribute('cy', String(px2(v.cy - d.y))); e.setAttribute('r', String(px2(v.r)));
        e.setAttribute('fill', 'none'); e.setAttribute('stroke', rgb(v.color)); e.setAttribute('stroke-width', String(px2(v.w * PT2PX)));
      } else if (v.t === 'diamond') {
        e = doc.createElementNS(NS, 'polygon');
        const cx = v.cx - d.x, cy = v.cy - d.y, r = v.r;
        e.setAttribute('points', `${px2(cx)},${px2(cy - r)} ${px2(cx + r)},${px2(cy)} ${px2(cx)},${px2(cy + r)} ${px2(cx - r)},${px2(cy)}`);
        e.setAttribute('fill', rgb(v.color));
      }
      if (e) svg.appendChild(e);
    }
    el.appendChild(svg);
    return el;
  }
  if (ink && ink.type === 'image') {
    const uri = (ink.ref ? (resolveAssetRef(ink.ref) || {}).uri : null) || ink.uri || (d.image ? (resolveAssetRef(d.image) || {}).uri : null);
    if (uri) {
      el.style.backgroundImage = `url("${uri}")`;
      // **D-13:** התאמת רקע מהמודל — tile (מרקם: ריצוף בגודל הטבעי) כמו
      // ההרכבה ב-PDF; ברירת המחדל הוותיקה 100% 100% (מתיחה לתיבה).
      if (ink.fit === 'tile') {
        el.style.backgroundSize = 'auto';
        el.style.backgroundRepeat = 'repeat';
        el.style.backgroundPosition = '0 0';
      } else {
        el.style.backgroundSize = '100% 100%';
        el.style.backgroundRepeat = 'no-repeat';
      }
      // **D-13:** אטימות הרקע — שקול לערבוב מעל לבן בהרכבת הרסטר ב-PDF
      if (ink.opacity != null) el.style.opacity = String(Math.max(0, Math.min(1, Number(ink.opacity))));
    } else {
      el.dataset.inkMissing = '1';
      diags.push({ kind: 'pmr-decoration-ink-missing', ornId: d.ornId || null, slot: d.slot || null });
    }
  } else if (d.glyph && ornamentFontLoaded(doc)) {
    el.appendChild(glyphSpan(d, doc));
  } else if (ink && ink.type === 'svg' && ink.uri) {
    el.style.backgroundImage = `url("${ink.uri}")`;
    el.style.backgroundSize = 'contain';
    el.style.backgroundPosition = 'center center';
    el.style.backgroundRepeat = 'no-repeat';
  } else if (ink && ink.type === 'rule') {
    el.style.borderTop = '0.75px solid #000';
    el.style.height = '0px';
  } else if (ink && ink.type === 'rect' && (ink.color || ink.stroke)) {
    // **D-14:** מסגרת תיבה (stroke) לצד המילוי — כמו קו ההיקף של pdfOps ב-PDF
    if (ink.stroke && Array.isArray(ink.stroke.color)) {
      const b255 = (v) => Math.max(0, Math.min(255, Math.round(Number(v) * 255)));
      const bw = Math.max(1, Math.round((Number(ink.stroke.widthPt) || 0.75) * (96 / 72)));
      el.style.border = `${bw}px solid rgb(${b255(ink.stroke.color[0])}, ${b255(ink.stroke.color[1])}, ${b255(ink.stroke.color[2])})`;
      el.style.boxSizing = 'border-box';
    }
    if (ink.color) {
    // **W-7 (27.11, נמצא באימות החי):** ink.color הוא צף 0..1 (מוסכמת PDF —
    // materialize כותב אותו כמו שהוא ל-pdfOps). CSS rgb() מפרש מספרים בסקלת
    // 0..255 ⇒ ‏#F0F0F0 (0.941) עוגל ל-rgb(1,1,1) — כמעט-שחור. המרה לסקלת
    // ה-CSS מיישרת את ה-DOM ל-PDF (תיקון סטיית צבע דומה לזו שתוקנה בשערים).
      const c255 = (v) => Math.max(0, Math.min(255, Math.round(Number(v) * 255)));
      el.style.backgroundColor = `rgb(${c255(ink.color[0])}, ${c255(ink.color[1])}, ${c255(ink.color[2])})`;
    }
  } else if (d.kindStyle && d.kindStyle !== 'none') {
    el.dataset.inkMissing = '1';
    diags.push({ kind: 'pmr-decoration-ink-missing', ornId: d.ornId || null, slot: d.slot || null });
  }
  if (d.inkMissing) { el.dataset.inkMissing = '1'; if (!d.kindStyle) diags.push({ kind: 'pmr-decoration-ink-missing', ornId: d.ornId || null, slot: d.slot || null }); }
  return el;
}

// ─── עמוד שלם ───
/**
 * @param {object} mp — עמוד מתוך PageModel (model.pages[i])
 * @param {object} settings — הגדרות (ברירות מחדל גלובליות בלבד: גוף/רקע/כרום)
 * @param {object} doc — מפעל DOM
 * @param {object} [opts] — { onDiagnostic?: (d)=>void }
 * @returns {HTMLElement} אלמנט העמוד
 */
function renderModelPage(mp, settings, doc, opts = {}) {
  const diags = [];
  // **שלב G (29.11):** הקשר הקרנת הגליפים — ספק הגופנים המעוצבים מהקריאה
  // (תצוגה חיה: preview-tab; ייצוא HTML: exportHtmlFromModel — שניהם מספקים
  // את אותם בתים שנמדדו/עוצבו ב-Worker לפי זהות תוכן fontId|sourceHash).
  // מודל עם רשומות sg בלי ספק = אבחון גלוי — לא השלמה שקטה.
  // **תיקון חסם שלב G (29.11 §5.3):** outlineErrors לדה-דופ של אבחוני
  // pmr-shaped-gid-outline-error (fontId|gid|error) — כמו missingGids, מנע
  // הצפה כשאותו גליף שגוי חוזר במילים רבות. ה-fallback עצמו פר-מילה.
  const sctx = {
    provider: typeof opts.shapedGlyphs === 'function' ? opts.shapedGlyphs : null,
    sources: new Map(), missingGids: new Set(), outlineErrors: new Set(), diags, settings,
    // **M1.2:** רישום סמלים משותף — בייצוא מועבר מהמייצא (attach=false), בתצוגה החיה לפי doc.
    glyphRegistry: opts.glyphRegistry || registryForDoc(doc),
    exportMode: !!opts.glyphRegistry,
    // **M1.2 (13.12 — very_long):** מצב טקסטואלי למסמכי ענק — בלי שכבת SVG
    // (הקובץ נפתח בדפדפן; ה-PDF נשאר נתיב הדיוק).
    textOnly: !!opts.textOnly,
    // **M1.2 (13.12):** מחלקות גופן לייצוא — מחרוזת font-family אחת לכל משפחה
    // במקום חזרה עליה בכל מילה (חיסכון ~140KB ב-no_long).
    fontClasses: opts.fontClasses || null
  };
  const geo = mp.geometry || {};
  const root = doc.createElement('article');
  root.className = (PT_CLASS[mp.type] || 'page') + ' pmr-page';
  root.dataset.pageIndex = String(mp.index);
  root.setAttribute('id', `page-${mp.index}`);
  root.setAttribute('dir', 'rtl');
  if (geo.width != null) { root.style.width = `${px2(geo.width)}px`; root.dataset.modelWidth = String(geo.width); }
  if (geo.height != null) { root.style.height = `${px2(geo.height)}px`; root.dataset.modelHeight = String(geo.height); }
  // ברירות מחדל גלובליות (הגדרות משתמש — לא החלטות עימוד): גוף/רקע
  const bf = settings['body-font'];
  if (bf) root.style.fontFamily = fontStack(bf);
  const bodyCol = nonBlack(settings['body-color']);
  if (bodyCol) root.style.color = bodyCol;
  const bsPt = Number(settings['body-font-size-pt']);
  if (Number.isFinite(bsPt) && bsPt > 0) root.style.fontSize = `${px2(bsPt * PT_TO_PX)}px`;
  const bg = settings['background-color'];
  const bgOp = settings['background-opacity'];
  if (bg && bg !== '#ffffff') root.style.backgroundColor = bgRgba(bg, bgOp != null ? bgOp : 1);
  else if (Number.isFinite(bgOp) && bgOp < 1) root.style.backgroundColor = bgRgba('#ffffff', bgOp);

  // (1) עיטורי רקע (סלוטים מהמודל: page-*/shaar-* — מתחת לתוכן)
  const decoAll = mp.decorations || [];
  const isBg = (d) => /^(page-|shaar-)/.test(String(d.slot || '')) || d.kind === 'page-background' || d.kind === 'page-texture' || d.kind === 'shaar-crown';
  for (const d of decoAll) {
    if (!isBg(d)) continue;
    root.appendChild(renderModelDecoration(d, doc, diags));
  }

  // (2) תיבת השער (כרום בלבד — variant + rect מהמודל) ושורותיה החותמות
  if (mp.shaar) {
    const wrap = doc.createElement('div');
    wrap.className = `shaar-content shaar-content--${mp.shaar.variant}`;
    wrap.setAttribute('dir', 'rtl');
    wrap.style.position = 'absolute';
    wrap.style.left = `${px2(mp.shaar.box.x)}px`;
    wrap.style.top = `${px2(mp.shaar.box.y)}px`;
    wrap.style.width = `${px2(mp.shaar.box.w)}px`;
    wrap.style.height = `${px2(mp.shaar.box.h)}px`;
    for (const ln of mp.lines.filter(l => l.area === 'structural')) {
      wrap.appendChild(renderModelLine(ln, doc, mp.shaar.box.x, mp.shaar.box.y, sctx));
    }
    root.appendChild(wrap);
  } else if ((mp.lines || []).some(l => l.area === 'structural')) {
    // שורות מובנות בלי תיבה (TOC/כותרת הערות) — מוקרנות ישירות בקואורדינטות העמוד
    for (const ln of mp.lines.filter(l => l.area === 'structural')) {
      root.appendChild(renderModelLine(ln, doc, 0, 0, sctx));
    }
  }

  // (3) עמוד מותאם — תיבות ותמונות בגיאומטריה סופית מהמודל
  // **D-14:** תוכן העמודים המותאמים מגיע עכשיו מהשורות והעיטורים של המודל
  // (תצוגה = PDF) — בלוק mp.custom הוסר.

  // (4) פס חוצה-טורים — מלבן הפס מהמודל; שורותיו בתוכו בקואורדינטות יחסיות
  if (mp.spanning) {
    const band = doc.createElement('div');
    band.className = 'spanning-band';
    band.setAttribute('dir', 'rtl');
    band.style.position = 'absolute';
    band.style.left = `${px2(mp.spanning.x)}px`;
    band.style.top = `${px2(mp.spanning.y)}px`;
    band.style.width = `${px2(mp.spanning.w)}px`;
    band.style.height = `${px2(mp.spanning.h)}px`;
    let firstSpanningLine = true;
    for (const ln of mp.lines.filter(l => l.area === 'spanning')) {
      appendLineSep(band, doc, firstSpanningLine); // **RC-A1:** רווח בין שורות הפס
      firstSpanningLine = false;
      band.appendChild(renderModelLine(ln, doc, mp.spanning.x, mp.spanning.y, sctx));
    }
    root.appendChild(band);
  }

  // **(4.2) Iteration-001 (legacy parity) — פסי H3 באמצע עמוד:** שורות הפס
  // הן גיאומטריית עמוד (רוחב כל הטורים, ממורכזות) — הן מרונדרות במיכל
  // עמוד-מוחלט ולא בתוך קופסת טור בודד (בתוך טור היו מקבלות left שלילי
  // ונחתכות בהקשרי clipping). הקואורדינטות מהמודל — טהור.
  const midBandLines = mp.lines.filter(l => l.area === 'column' && l.midBand === true && l.projected !== false);
  let prevMidBandToken = null;
  if (midBandLines.length) {
    const mbWrap = doc.createElement('div');
    mbWrap.className = 'mid-bands';
    mbWrap.setAttribute('dir', 'rtl');
    mbWrap.style.position = 'absolute';
    mbWrap.style.left = '0';
    mbWrap.style.top = '0';
    mbWrap.style.width = `${px2(geo.width)}px`;
    mbWrap.style.height = `${px2(geo.height)}px`;
    for (const ln of midBandLines) {
      // **RC-A1:** רווח בין שורות של אותו פס (אותו token) — לא בין פסים שונים
      appendLineSep(mbWrap, doc, prevMidBandToken == null || ln.sourceTokenId !== prevMidBandToken);
      prevMidBandToken = ln.sourceTokenId != null ? ln.sourceTokenId : null;
      mbWrap.appendChild(renderModelLine(ln, doc, 0, 0, sctx));
    }
    root.appendChild(mbWrap);
  }

  // (4.5) עמודי הערות-סיום — שורות area=endnotes בקואורדינטות עמוד מוחלטות
  // מההקרנה (החותמות של buildEndnotePages). הקרנה טהורה — המיקומים סופיים
  // במודל; הקיבוץ לפי kind/sourceTokenId (נתוני זהות מהמודל) מייצר את
  // העוגנים שהאודיט והנגישות מצפים להם: .endnote-title + .endnote-note.
  const enLines = mp.lines.filter(l => l.area === 'endnotes');
  if (enLines.length) {
    const enWrap = doc.createElement('div');
    enWrap.className = 'endnote-list';
    enWrap.setAttribute('dir', 'rtl');
    enWrap.style.position = 'absolute';
    enWrap.style.left = '0';
    enWrap.style.top = '0';
    enWrap.style.width = '100%';
    for (const ln of enLines) {
      if (ln.kind === 'endnote-title') {
        const h = doc.createElement('h2');
        h.className = 'endnote-title';
        h.setAttribute('dir', 'rtl');
        h.style.position = 'absolute';
        h.style.left = `${px2(ln.x)}px`;
        h.style.top = `${px2(ln.y)}px`;
        h.style.width = `${px2(ln.w)}px`;
        h.style.height = `${px2(ln.h)}px`;
        h.style.lineHeight = `${px2(ln.h)}px`;
        if (ln.sizePt != null) h.style.fontSize = `${px2(ln.sizePt * PT_TO_PX)}px`;
        const fam = familyOf((ln.words || [])[0] && ln.words[0].fontKey);
        if (fam) h.style.fontFamily = fam;
        h.textContent = scrubPUAText((ln.words || []).map(w => w.text).join(' '));
        enWrap.appendChild(h);
        continue;
      }
      const note = doc.createElement('div');
      note.className = 'endnote-note';
      note.setAttribute('dir', 'rtl');
      if (ln.sourceTokenId != null) note.dataset.token = ln.sourceTokenId;
      note.style.position = 'absolute';
      note.style.left = `${px2(ln.x)}px`;
      note.style.top = `${px2(ln.y)}px`;
      note.style.width = `${px2(ln.w)}px`;
      note.appendChild(renderModelLine(ln, doc, ln.x, ln.y, sctx));
      enWrap.appendChild(note);
    }
    root.appendChild(enWrap);
  }

  // (5) טורים — התיבות מ-geometry; השורות ילדות ישירות של הטור (עוגן האודיט)
  const colTops = (geo.columns || []).map(() => (geo.contentBox ? geo.contentBox.top : 0) + (geo.spanOffset || 0));
  const colsWrap = doc.createElement('div');
  colsWrap.className = 'columns';
  (geo.columns || []).forEach((c, ci) => {
    const colEl = doc.createElement('section');
    colEl.className = 'column';
    colEl.style.position = 'absolute';
    const colHeight = Math.max(0, (geo.contentBox ? geo.contentBox.height : 0) - (geo.spanOffset || 0));
    colEl.style.left = `${px2(c.x)}px`;
    colEl.style.width = `${px2(c.w)}px`;
    colEl.style.top = `${px2(colTops[ci])}px`;
    colEl.style.height = `${px2(colHeight)}px`;
    colEl.dataset.modelX = String(c.x);
    colEl.dataset.modelW = String(c.w);
    colEl.dataset.modelTop = String(colTops[ci]);
    colEl.dataset.modelHeight = String(colHeight);
    colEl.dataset.modelBottom = String(colTops[ci] + colHeight);
    for (const ln of mp.lines.filter(l => l.area === 'column' && l.col === ci && l.projected !== false && l.midBand !== true)) {
      colEl.appendChild(renderModelLine(ln, doc, c.x, colTops[ci], sctx));
    }
    colsWrap.appendChild(colEl);
  });
  root.appendChild(colsWrap);

  // (6) תמונות — מלאי הנכסים בגיאומטריה סופית מהמודל (כולל צפים; §2.2)
  for (const im of (mp.images || [])) {
    if (im.x == null || im.y == null) {
      // נתון חסר במודל — diagnostic גלוי, לא השלמה שקטה (§2.2)
      diags.push({ kind: 'pmr-image-without-geometry', itemId: im.itemId || null, assetId: im.assetId || null });
      continue;
    }
    const el = doc.createElement('div');
    el.className = 'pmr-img';
    el.setAttribute('role', 'img');
    if (im.altText) el.setAttribute('aria-label', scrubPUAText(im.altText));
    if (im.itemId != null) el.dataset.itemId = String(im.itemId);
    if (im.assetId != null) el.dataset.assetId = String(im.assetId);
    el.style.position = 'absolute';
    el.style.left = `${px2(im.x)}px`; el.style.top = `${px2(im.y)}px`;
    el.style.width = `${px2(im.w)}px`; el.style.height = `${px2(im.h)}px`;
    const ref = im.resourcePath || null;
    // **D-121 (הכרעה #4 — תמונות מסמך):** הפניות של נכסי-מסמך (נתיב יחסי,
    // למשל images/pic.png) נפתרות ל-data:URI דרך פותר הנכסים של הקורא
    // (התצוגה החיה: מאגר נכסי המסמך של האפליקציה; ייצוא HTML: אותם בתים)
    // — ולא כ-URL יחסי שבור שהיה נכשל בטעינה. הפניות imud: נשארות ב-resolver
    // העיטורים (asset-registry). לא נפתר ⇒ אבחון גלוי (asset-missing).
    let uri = null;
    if (ref) {
      if (ref.startsWith('imud:')) uri = (resolveAssetRef(ref) || {}).uri || null;
      else if (typeof (opts.resolveDocumentAsset) === 'function') uri = opts.resolveDocumentAsset(ref) || null;
    }
    if (uri) {
      el.style.backgroundImage = `url("${uri}")`;
      el.style.backgroundSize = '100% 100%';
      el.style.backgroundRepeat = 'no-repeat';
    } else {
      el.dataset.assetMissing = '1';
      diags.push({ kind: 'pmr-image-asset-unresolved', itemId: im.itemId || null, assetId: im.assetId || null });
    }
    root.appendChild(el);
  }

  // (7) הערות-צד/תיבות מידע — כרום+זהות מהרשומה; שורות הטקסט בתוכה (עוגן
  // האודיט: .side-note/.margin-note עם textContent לספירת המילים).
  const marginLines = mp.lines.filter(l => l.area === 'margin');
  for (const sn of (mp.sideNotes || [])) {
    const isBox = sn.itemKind === 'info-box';
    const el = doc.createElement('aside');
    el.className = 'side-note' + (isBox ? ' info-box' : '');
    if (sn.noteId != null) el.dataset.noteId = String(sn.noteId);
    if (sn.anchorId != null) el.dataset.anchor = String(sn.anchorId);
    el.setAttribute('dir', 'rtl');
    el.style.position = 'absolute';
    if (sn.x != null) { el.style.left = `${px2(sn.x)}px`; el.style.right = 'auto'; }
    if (sn.yTop != null) el.style.top = `${px2(sn.yTop)}px`;
    if (sn.w) el.style.width = `${px2(sn.w)}px`;
    if (sn.heightPx != null) el.style.height = `${px2(sn.heightPx)}px`;
    if (sn.boxChrome && isBox) {
      const ch = sn.boxChrome;
      if (ch.background) el.style.backgroundColor = ch.background;
      if (ch.border > 0) el.style.border = `${ch.border}px solid ${ch.borderColor || '#1a1a1a'}`;
      if (ch.pad) el.style.padding = `${ch.pad}px`;
    }
    // שורות הטקסט של אותה הערה: אותו עמוד-שוליים (x) בטווח התיבה (yTop..yTop+h)
    const own = marginLines.filter(l => l.x != null && sn.x != null && Math.abs(l.x - sn.x) < 0.01
      && l.y != null && sn.yTop != null && l.y >= sn.yTop - 0.01 && l.y <= sn.yTop + (sn.heightPx || 0) + 0.01);
    let firstOwnLine = true; // **RC-A1:** רווח בין שורות הביאור (טקסט אחד לוגי)
    for (const ln of own) {
      appendLineSep(el, doc, firstOwnLine);
      firstOwnLine = false;
      el.appendChild(renderModelLine(ln, doc, sn.x, sn.yTop, sctx));
    }
    if (!own.length && sn.text) {
      // רשומה בלי שורות מוקרנות — דיאגנוסטיק גלוי; הטקסט אינו נעלם (§2.4)
      diags.push({ kind: 'pmr-side-note-without-lines', noteId: sn.noteId || null, anchorId: sn.anchorId || null });
      const p = doc.createElement('div');
      p.className = 'pmr-missing';
      p.dataset.missing = 'side-note-lines';
      p.textContent = scrubPUAText(sn.text).slice(0, 200);
      el.appendChild(p);
    }
    root.appendChild(el);
  }
  // שורות margin שלא שויכו לשום רשומה — מוקרנות בקואורדינטות העמוד + דיאגנוסטיק
  const claimed = new Set();
  for (const sn of (mp.sideNotes || [])) {
    for (const l of marginLines) {
      if (l.x != null && sn.x != null && Math.abs(l.x - sn.x) < 0.01
        && l.y != null && sn.yTop != null && l.y >= sn.yTop - 0.01 && l.y <= sn.yTop + (sn.heightPx || 0) + 0.01) claimed.add(l.id);
    }
  }
  for (const ln of marginLines) {
    if (claimed.has(ln.id)) continue;
    diags.push({ kind: 'pmr-margin-line-orphan', lineId: ln.id || null });
    const el = renderModelLine(ln, doc, 0, 0, sctx);
    el.classList.add('pmr-orphan-margin');
    root.appendChild(el);
  }

  // (8) מרזב הערות — אריזת-תצוגה של כיסוי הרשומות (נגזרת מנתוני המודל בלבד);
  // הקו-המפריד (עיטור fn-rule מהמודל) מוצב בתוכה — כמו שהאודיט בודק.
  const fnNotes = (mp.footnotes || []).filter((n) => n.area !== 'endnote-page'); // הערות הסיום כבר צוירו ב-(4.5)
  if (fnNotes.length) {
    const fnRules = decoAll.filter(d => d.kind === 'fn-rule');
    const xs = fnNotes.map(n => n.x).filter(v => v != null).concat(fnRules.map(r => r.x));
    const ys = fnNotes.map(n => n.y).filter(v => v != null).concat(fnRules.map(r => r.y));
    const area = doc.createElement('div');
    area.className = `footnotes footnotes--${settings['fn-layout-mode']}`;
    area.style.position = 'absolute';
    // **D-12 (תיקון תצוגה=PDF, V-10 חי ל-d4):** נטרול כללי BASE_CSS של הייצוא
    // העצמאי (.footnotes{left:12px;right:12px;border-top:...}) — כאן האזור ממוקם
    // בקואורדינטות המודל: right:12px גובר ב-RTL על left (אילוץ-יתר) ומזיז את כל
    // המרזב ב-~109px, ומסגרת 1px מורידה את הילדים בפיקסל.
    area.style.right = 'auto';
    area.style.borderTop = 'none';
    area.style.margin = '0';
    if (xs.length && ys.length) {
      const minX = Math.min(...xs), minY = Math.min(...ys);
      const maxX = Math.max(...fnNotes.map(n => (n.x != null && n.w != null ? n.x + n.w : null)).filter(v => v != null)
        .concat(fnRules.map(r => r.x + r.w)));
      area.style.left = `${px2(minX)}px`;
      area.style.top = `${px2(minY)}px`;
      if (maxX != null) area.style.width = `${px2(maxX - minX)}px`;
      area.style.bottom = 'auto';
    }
    // **D-12 (תיקון תצוגה=PDF, V-10 חי ל-d4):** המפריד מוצב במסגרת האזור — כמו
    // הרשומות. בעבר הוצב בקואורדינטות עמוד אבסולוטיות בתוך האזור (שעצמו ממוקם
    // ב-minX/minY), ולכן נדחק בהיסט כפול מחוץ לעמוד — התצוגה אינה תואמת את ה-PDF.
    const shiftX = xs.length ? Math.min(...xs) : 0;
    const shiftY = ys.length ? Math.min(...ys) : 0;
    for (const r of fnRules) {
      const rel = { ...r, x: r.x - shiftX, y: r.y - shiftY };
      if (Array.isArray(r.vector)) {
        rel.vector = r.vector.map((v) => {
          const s = { ...v };
          if (s.x1 != null && s.y1 != null) { s.x1 -= shiftX; s.y1 -= shiftY; }
          if (s.x2 != null && s.y2 != null) { s.x2 -= shiftX; s.y2 -= shiftY; }
          if (s.cx != null && s.cy != null) { s.cx -= shiftX; s.cy -= shiftY; }
          return s;
        });
      }
      area.appendChild(renderModelDecoration(rel, doc, diags));
    }
    for (const n of fnNotes) {
      const el = doc.createElement('div');
      el.className = 'footnote';
      if (n.noteId != null) el.dataset.noteId = String(n.noteId);
      if (n.anchorId != null) el.dataset.anchor = String(n.anchorId);
      if (n.continuationOf != null) el.dataset.continuationOf = String(n.continuationOf);
      el.setAttribute('dir', 'rtl');
      el.style.position = 'absolute';
      el.style.margin = '0'; // **D-12:** BASE_CSS מציב margin:1px ל-.footnote — מזיז את הרשומה מול המודל
      if (n.x != null) el.style.left = `${px2(n.x - (xs.length ? Math.min(...xs) : 0))}px`;
      if (n.y != null) el.style.top = `${px2(n.y - (ys.length ? Math.min(...ys) : 0))}px`;
      if (n.w) el.style.width = `${px2(n.w)}px`;
      // שורות ההערה: קיבוץ לפי baselineY (נתון מהמודל) — שורה k בגובה lineH
      const lineH = n.lineH || 0;
      const rows = new Map();
      for (const wd of (n.words || [])) {
        const key = wd.baselineY != null ? wd.baselineY : 0;
        if (!rows.has(key)) rows.set(key, []);
        rows.get(key).push(wd);
      }
      const sortedRows = [...rows.entries()].sort((a, b) => a[0] - b[0]);
      if (!sortedRows.length && n.text) {
        diags.push({ kind: 'pmr-footnote-without-words', noteId: n.noteId || null });
      }
      sortedRows.forEach(([baselineY, words], k) => {
        // **RC-A1:** רווח בין שורות ההערה (טקסט אחד לוגי) — textContent שלם
        appendLineSep(el, doc, k === 0);
        const row = doc.createElement('div');
        row.className = 'fn-row';
        row.style.position = 'relative';
        if (lineH > 0) { row.style.height = `${px2(lineH)}px`; row.style.lineHeight = `${px2(lineH)}px`; }
        let firstFnWord = true;
        for (const wd of words) {
          if (!firstFnWord && typeof doc.createTextNode === 'function') row.appendChild(doc.createTextNode(' '));
          firstFnWord = false;
          const span = doc.createElement('span');
          span.className = wd.mk ? 'w--fnmarker' : '';
          span.style.position = 'absolute';
          span.style.left = `${px2(wd.x - (n.x != null ? n.x : 0))}px`;
          span.style.top = '0';
          span.style.whiteSpace = 'pre';
          if (wd.sizePt != null) span.style.fontSize = `${px2(wd.sizePt * PT_TO_PX)}px`;
          const fam = noteFamilyOf(wd.fontKey, settings), col = nonBlack(wd.color);
          if (fam) span.style.fontFamily = fam;
          if (col) span.style.color = col;
          span.textContent = scrubPUAText(wd.text);
          row.appendChild(span);
        }
        void baselineY; void k;
        el.appendChild(row);
      });
      area.appendChild(el);
    }
    root.appendChild(area);
  }

  // (9) כותרת עליונה — סלוטים במיקומים סופיים מהמודל
  if (mp.header && (mp.header.slots || []).length) {
    const el = doc.createElement('div');
    // **W-2 (F-3.1/F-3.2, 27.11):** המפתח האמיתי ברישום הוא header-separator-line
    // (settings-registry:125; headers-builder:168) — לא header-separator-style
    // (מפתח-רפאים שהחזיר תמיד 'none'). ה-class הוא סמנטיקה חיה לקוראי DOM בלבד:
    // אין לו כלל CSS (הוסר מ-BASE_CSS באותו שינוי) — הקו עצמו מצויר מעיטור
    // hdr-rule של gate-design, בדיוק כמו ב-PDF.
    el.className = `running-head head--sep-${settings['header-separator-line'] || 'none'}`;
    el.style.position = 'absolute';
    el.style.top = `${px2(mp.header.y)}px`;
    el.style.left = '0';
    el.style.width = '100%';
    el.style.height = '14px';
    for (const s of mp.header.slots) {
      if (!s.text) continue;
      const span = doc.createElement('span');
      span.className = `rh rh--${s.pos}`;
      span.style.position = 'absolute';
      // **RC-HDR2-20261127 (התיקון ב-DOM — כהוראת המשתמש):** עד כאן הספאן
      // ישב בטופ המיכל (mp.header.y=89.2px) — **מתחת** לקו המפריד (hdr-rule
      // ב-y=82.67px), בסתירה לייחוס (פס גליפים 42.56–57.56pt ⇒ בסיס 71.9px,
      // **מעל** הקו). כעת: top פר-סלוט = baselineY − ascent×sizePx (ביחס למיכל),
      // בדיוק הנוסחה של ה-PDF — הכותרת עולה מעל הקו ומתיישרת עם הייצוא.
      // נפילה להתנהגות הישנה רק בלי בסיס/עלייה מהחותמת (פרופיל DP).
      if (s.baselineY != null && s.ascentEm != null && s.sizePt != null) {
        const spanTop = s.baselineY - s.ascentEm * (s.sizePt * PT_TO_PX) - mp.header.y;
        span.style.top = `${px2(spanTop)}px`;
      }
      // **Iteration-006 (G6/RC-F1):** סלוט כותרת = שורה אחת תמיד (חוזה הייחוס —
      // כותרת-מרכז ארוכה נשארת שורה אחת וחופפת את מילות-הצד, p647-653). בלי
      // nowrap הדפדפן שובר לשתי שורות בתיבת 14px ⇒ שורות מודבקות זו על זו.
      span.style.whiteSpace = 'nowrap';
      if (s.x != null) { span.style.left = `${px2(s.x)}px`; span.style.right = 'auto'; }
      if (s.w != null) span.style.width = `${px2(s.w)}px`;
      if (s.align) span.style.textAlign = s.align;
      if (s.sizePt != null) span.style.fontSize = `${px2(s.sizePt * PT_TO_PX)}px`;
      const fam = familyOf(s.fontKey);
      if (fam) span.style.fontFamily = fam;
      const col = nonBlack(s.color);
      if (col) span.style.color = col;
      span.textContent = scrubPUAText(s.text);
      el.appendChild(span);
    }
    root.appendChild(el);
  }

  // (10) גיליון — מלבן+טקסט+זהות מהמודל; הכרום (מסגרת) מההגדרות
  if (mp.folio && mp.folio.text && settings['page-num-position'] !== 'none') {
    const el = doc.createElement('footer');
    el.className = `folio folio--${settings['page-num-position']} folio--frame-${settings['page-num-frame']}`;
    el.style.position = 'absolute';
    if (mp.folio.x != null) { el.style.left = `${px2(mp.folio.x)}px`; el.style.right = 'auto'; }
    if (mp.folio.y != null) { el.style.top = `${px2(mp.folio.y)}px`; el.style.bottom = 'auto'; }
    if (mp.folio.w != null) el.style.width = `${px2(mp.folio.w)}px`;
    if (mp.folio.sizePt != null) el.style.fontSize = `${px2(mp.folio.sizePt * PT_TO_PX)}px`;
    const fam = familyOf(mp.folio.fontKey);
    if (fam) el.style.fontFamily = fam;
    const col = nonBlack(mp.folio.color);
    if (col) el.style.color = col;
    if (mp.folio.baselineY != null && mp.folio.y != null) el.style.lineHeight = `${px2(mp.folio.baselineY - mp.folio.y)}px`;
    if (isCssFrame(settings['page-num-frame'])) {
      const badge = doc.createElement('span');
      badge.className = `page-num-badge page-num-frame-${settings['page-num-frame'] === 'circle' ? 'circle' : 'box'}`;
      badge.textContent = mp.folio.text;
      el.appendChild(badge);
    } else {
      el.textContent = mp.folio.text;
    }
    root.appendChild(el);
  }

  // (11) עיטורי חזית — השאר (מעל התוכן; zOrder מהמודל)
  for (const d of decoAll) {
    if (isBg(d) || d.kind === 'fn-rule') continue;
    root.appendChild(renderModelDecoration(d, doc, diags));
  }

  // **9c.3 (§4.3 — TOC click בתצוגה החיה):** מלבני הקישור מהמודל
  // (document.tocLinks) מוקרנים כשכבת-על לחיצה — אותה הקרנה כמו בייצוא
  // ה-HTML העצמאי. הקריאה מעבירה את הרשימה דרך opts.tocLinks; היעדים
  // הם ה-id של אלמנטי העמוד (#page-N) — קליק מסונכרן ב-preview-tab.
  if (Array.isArray(opts.tocLinks)) {
    for (const l of opts.tocLinks) {
      if (l.page !== mp.index) continue;
      const a = doc.createElement('a');
      a.className = 'toc-link';
      a.setAttribute('href', `#page-${l.targetPage}`);
      a.setAttribute('dir', 'rtl');
      if (a.style) {
        a.style.position = 'absolute';
        a.style.left = `${Math.round(l.x * 100) / 100}px`;
        a.style.top = `${Math.round(l.y * 100) / 100}px`;
        a.style.width = `${Math.round(l.w * 100) / 100}px`;
        a.style.height = `${Math.round(l.h * 100) / 100}px`;
      }
      root.appendChild(a);
    }
  }

  // חשבונאות גלויה (§2.4): פריט שלא מוקרן — diagnostic בר-צפייה, לא היעלמות
  const projectedLineIds = new Set([...(mp.lines || [])].map(l => l.id));
  for (const ln of (mp.lines || [])) {
    if (ln.projected === false) diags.push({ kind: 'pmr-line-not-projected', lineId: ln.id || null });
  }
  void projectedLineIds;
  if (diags.length) {
    root.dataset.pmDiagnostics = String(diags.length);
    if (opts.onDiagnostic) for (const d of diags) opts.onDiagnostic(d);
  }
  return root;
}

function isCssFrame(v) { return v === 'circle' || v === 'square'; }

module.exports = { renderModelPage };
