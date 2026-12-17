// src/engine/decoration/custom-pages.js — PT-09 custom page types: JSON parse + geometry (S8.1 task 9)
'use strict';

/**
 * עמודים מותאמים אישית (PT-09): JSON עם רקע/תיבות/תמונות/מיקום קבוע.
 * מיקום: לפני/אחרי שער ראשי, לפני/אחרי חלק (מספר), או בסוף המסמך.
 * "האם נספר" — דגל counted לכל עמוד.
 *
 * תוכן קבוע = טקסט חופשי בתיבות (לא עובר טוקניזציה — אינו חלק מזרימת הגוף;
 * לכן אינו נספר בשימור התוכן — מתועד בפירוש).
 */

const { MM_TO_PX } = require('../layout/page-templates');

/** מקומות הצבה חוקיים. */
const POSITIONS = ['before-shaar-main', 'after-shaar-main', 'before-part', 'after-part', 'end'];

/** **D-14 (U-10):** תבנית צבע הקסדצימלית לשדות הצבע של התיבות. */
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/**
 * פענוח ואימות הגדרות עמודים מותאמים.
 * @param {string|object} json - או מערך הגדרות, או {pages:[...]}
 * @returns {{ok:boolean, pages:Array, errors:Array}}
 */
function parseCustomPageTypes(json) {
  let raw;
  try {
    raw = typeof json === 'string' ? JSON.parse(json) : json;
  } catch (e) {
    return { ok: false, pages: [], errors: [`unparseable-json:${e.message}`] };
  }
  const defs = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.pages) ? raw.pages : null);
  if (!defs) return { ok: false, pages: [], errors: ['expected-array-or-{pages}'] };

  const errors = [];
  const seenIds = new Set();
  const pages = [];
  defs.forEach((d, i) => {
    const where = `#${i}`;
    if (!d || typeof d !== 'object') { errors.push(`${where}:not-an-object`); return; }
    const id = String(d.id || `custom-${i + 1}`);
    if (seenIds.has(id)) { errors.push(`${where}:duplicate-id:${id}`); return; } // ייחודיות id — כפילים נדחים (שיעור packer)
    seenIds.add(id);
    const pos = d.position || 'end';
    // **D-14 (פענוח, R-36):** position יכול להיות מחרוזת או אובייקט — עד כאן
    // מחרוזת נשברה בשקט ('end'.at היא פונקציית String אמיתית!). עכשיו שני הצורות חוקיות.
    const at = String((pos && typeof pos === 'object') ? (pos.at != null ? pos.at : 'end') : (pos || 'end'));
    if (!POSITIONS.includes(at)) { errors.push(`${where}:bad-position:${at}`); return; }
    let part = null;
    if ((at === 'before-part' || at === 'after-part')) {
      part = Number(pos.part != null ? pos.part : d.part);
      if (!Number.isInteger(part) || part < 1) { errors.push(`${where}:bad-part-number`); return; }
    }
    const boxes = Array.isArray(d.boxes) ? d.boxes.filter(b => b && Number.isFinite(Number(b.x)) && Number.isFinite(Number(b.y))
      && Number.isFinite(Number(b.w)) && Number.isFinite(Number(b.h))) : [];
    if (Array.isArray(d.boxes) && d.boxes.length !== boxes.length) {
      errors.push(`${where}:boxes-invalid-dropped:${d.boxes.length - boxes.length}`);
    }
    // **D-14 (U-10 — צבע ומסגרת, גודל בנקודות):** שדות חדשים לתיבות — גודל הטקסט
    // בנקודות (ברירת מחדל 12), צבע הטקסט, מילוי התיבה ומסגרתה. ערך שגוי שהוגדר
    // מפורשות => רשומת שגיאה (אפס השמטה שקטה) ונפילה לברירת המחדל.
    const boxChromeErrors = [];
    const normBoxes = boxes.map((b, bi) => {
      const bad = (code) => boxChromeErrors.push(`${where}:box-${bi}:${code}`);
      let sizePt = 12;
      if (b.sizePt != null) {
        const n = Number(b.sizePt);
        if (Number.isFinite(n) && n >= 6 && n <= 48) sizePt = n; else bad('bad-sizePt');
      }
      let color = null;
      if (b.color != null) { if (typeof b.color === 'string' && HEX_COLOR.test(b.color)) color = b.color; else bad('bad-color'); }
      let fill = null;
      if (b.fill != null) { if (typeof b.fill === 'string' && HEX_COLOR.test(b.fill)) fill = b.fill; else bad('bad-fill'); }
      let frame = null;
      if (b.frame != null) {
        const f = (typeof b.frame === 'string') ? { color: b.frame, widthPx: 1 } : (b.frame && typeof b.frame === 'object' ? b.frame : null);
        const fc = f && typeof f.color === 'string' && HEX_COLOR.test(f.color) ? f.color : null;
        const fw = f && Number.isFinite(Number(f.widthPx)) && Number(f.widthPx) > 0 ? Number(f.widthPx) : 1;
        if (fc) frame = { color: fc, widthPx: fw }; else bad('bad-frame');
      }
      return { ...b, sizePt, color, fill, frame };
    });
    for (const e of boxChromeErrors) errors.push(e);
    const images = Array.isArray(d.images) ? d.images.filter(im => im && im.src && Number.isFinite(Number(im.x)) && Number.isFinite(Number(im.y))
      && Number.isFinite(Number(im.w)) && Number.isFinite(Number(im.h))) : [];
    if (Array.isArray(d.images) && d.images.length !== images.length) {
      errors.push(`${where}:images-invalid-dropped:${d.images.length - images.length}`);
    }
    pages.push({
      id, type: 'custom',
      name: typeof d.name === 'string' && d.name.trim() ? d.name.trim() : null, // **S11 (§8.3):** כותרת קריאה לאדם (תקציר שיתוף/רשימת UI)
      position: { at: at, part },
      counted: d.counted !== false, // ברירת מחדל: נספר (PT-09)
      background: typeof d.background === 'string' ? d.background : null,
      boxes: normBoxes.map(b => ({
        text: String(b.text || ''), x: Number(b.x), y: Number(b.y), w: Number(b.w), h: Number(b.h),
        // **D-14 / D-184 (E-07-METAKEY-BOX):** צבע ומסגרת + גודל בנקודות + metaKey — עוברים להקרנה בשלמותם
        sizePt: b.sizePt, color: b.color, fill: b.fill, frame: b.frame,
        ...(typeof b.metaKey === 'string' && b.metaKey.trim() ? { metaKey: b.metaKey.trim() } : {})
      })),
      images: images.map(im => ({ src: String(im.src), x: Number(im.x), y: Number(im.y), w: Number(im.w), h: Number(im.h) }))
    });
  });

  return { ok: errors.length === 0, pages, errors };
}

/**
 * מיקום העמודים המותאמים ברצף המסמך: מחזיר עמודים להכנסה לפי נקודות עיגון.
 * @param {Array} customDefs - תוצר parseCustomPageTypes().pages
 * @param {{partsCount:number, hasShaarMain:boolean}} docStructure
 * @returns {{start:Array, beforePart:Map<number,Array>, afterPart:Map<number,Array>, end:Array}}
 */
function planCustomPages(customDefs, docStructure) {
  const out = { start: [], beforePart: new Map(), afterPart: new Map(), end: [] };
  for (const d of customDefs || []) {
    switch (d.position.at) {
      // **S11 (תיקון שער 5):** לפני השער הראשי — וגם כשאין שער כזה (בלי ערכת נושא):
      // העמוד המותאם פותח את המסמך, לפני הפתיחה/התוכן. הסרת התניה מגדירה את
      // ההתנהגות המובטחת בשער: "עמוד לוגו לפני הפתיחה מוצב ונספר" גם במסמכים
      // צנועים בלי שער־ערכת (העיגון המבני היחיד שקיים תמיד הוא ראש המסמך).
      case 'before-shaar-main': out.start.push(d); break;
      case 'after-shaar-main': out.start.push(d); break; // אחרי שער ראשי/בראש המסמך אם אין
      case 'before-part': {
        const k = d.position.part;
        if (k <= (docStructure.partsCount || 0)) {
          if (!out.beforePart.has(k)) out.beforePart.set(k, []);
          out.beforePart.get(k).push(d);
        }
        break;
      }
      case 'after-part': {
        const k = d.position.part;
        if (!out.afterPart.has(k)) out.afterPart.set(k, []);
        out.afterPart.get(k).push(d);
        break;
      }
      case 'end': out.end.push(d); break;
    }
  }
  return out;
}

/**
 * גיאומטריית עמוד מותאם: תיבות ותמונות במ"מ → פיקסלים (mm × MM_TO_PX).
 * תוכן קבוע; אין טורים; counted לפי ההגדרה.
 */
function buildCustomPageGeometry(def, settings) {
  void settings;
  return {
    type: 'custom',
    customId: def.id,
    counted: def.counted !== false,
    background: def.background || null,
    boxes: (def.boxes || []).map(b => ({
      text: b.text, x: Math.round(b.x * MM_TO_PX), y: Math.round(b.y * MM_TO_PX),
      w: Math.round(b.w * MM_TO_PX), h: Math.round(b.h * MM_TO_PX),
      // **D-14:** שדות העיצוב עוברים גם כאן (אותה סכמה — עמודים מהפרויקט/ההרחבות)
      sizePt: Number.isFinite(Number(b.sizePt)) && Number(b.sizePt) > 0 ? Number(b.sizePt) : 12,
      color: (typeof b.color === 'string' && HEX_COLOR.test(b.color)) ? b.color : null,
      fill: (typeof b.fill === 'string' && HEX_COLOR.test(b.fill)) ? b.fill : null,
      frame: (b.frame && typeof b.frame === 'object' && typeof b.frame.color === 'string' && HEX_COLOR.test(b.frame.color))
        ? { color: b.frame.color, widthPx: Number.isFinite(Number(b.frame.widthPx)) && Number(b.frame.widthPx) > 0 ? Number(b.frame.widthPx) : 1 }
        : (typeof b.frame === 'string' && HEX_COLOR.test(b.frame) ? { color: b.frame, widthPx: 1 } : null),
      ...(typeof b.metaKey === 'string' && b.metaKey.trim() ? { metaKey: b.metaKey.trim() } : {})
    })),
    images: (def.images || []).map(im => ({
      src: im.src, x: Math.round(im.x * MM_TO_PX), y: Math.round(im.y * MM_TO_PX),
      w: Math.round(im.w * MM_TO_PX), h: Math.round(im.h * MM_TO_PX)
    }))
  };
}

module.exports = { POSITIONS, parseCustomPageTypes, planCustomPages, buildCustomPageGeometry };
