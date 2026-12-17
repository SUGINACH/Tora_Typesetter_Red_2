// ui/store/shaar-text-scale.js — גודל הטקסט בשער לפי גודל התיבה של הציור שנבחר
'use strict';

/*
 * הגדלים שבלוח מתאימים לתיבה של סט 40. בחירת ציור אחר משנה את הגדלים שבלוח באותו יחס שבו
 * התיבה שלו שונה מזו של סט 40, והמנוע קורא את הלוח כמו תמיד: אין בו שום יחס נסתר.
 * היחס הוא הקטן משני הצדדים (רוחב וגובה), כדי שטקסט שנכנס בתיבה של סט 40 ייכנס גם כאן.
 */

const REFERENCE = 40;
const A4 = { width: 210, height: 297 };
const ROLE_SIZES = {
  main: ['shaar-title-size-pt', 'shaar-subtitle-size-pt', 'shaar-desc-size-pt', 'shaar-sections-size-pt', 'shaar-author-size-pt', 'shaar-year-size-pt'],
  sub: ['heading-1-size-pt', 'shaar-sub-subtitle-size-pt'],
  back: ['shaar-back-header-size-pt', 'shaar-back-copyright-size-pt', 'shaar-back-publishing-size-pt', 'shaar-back-contact-size-pt', 'shaar-back-extra-size-pt']
};

const round1 = (v) => Math.round(v * 10) / 10;
const sizeOf = (b) => ({ w: A4.width - b.right - b.left, h: A4.height - b.top - b.bottom });

/** היחס של תיבת הציור לתיבה של סט 40. העיצוב המובנה, «ללא» וציור בלי תיבה = 1. @param {Array<{id:string,box:object|null}>} items */
function scaleOf(items, ref) {
  const id = String(ref || '').split(':')[2];
  const item = items.find((i) => i.id === id), base = items.find((i) => i.id.startsWith(`ext_${REFERENCE}_`));
  if (!item || !item.box || !base || !base.box) return 1;
  const a = sizeOf(item.box), b = sizeOf(base.box);
  return Math.round(Math.min(a.w / b.w, a.h / b.h) * 1000) / 1000;
}

/**
 * הגדלים החדשים של תפקיד אחד. גודל שלא שונה ביד מחושב מברירת המחדל, ולכן מעבר הלוך ושוב
 * בין ציורים אינו צובר עיגולים. גודל ששונה ביד משתנה מהערך שלו, באותו יחס.
 * @param {number} from היחס שבו נמצאים הגדלים עכשיו  @param {number} to היחס של הציור שנבחר
 */
function rescale(role, settings, from, to, defOf) {
  const out = {};
  for (const key of ROLE_SIZES[role]) {
    const def = defOf(key), now = Number(settings[key]);
    if (!def || !Number.isFinite(now)) continue;
    const base = now === def.default || now === round1(def.default * from) ? def.default : now / from;
    out[key] = Math.min(def.max, Math.max(def.min, round1(base * to)));
  }
  return out;
}

const untouched = (role, settings, defOf) => ROLE_SIZES[role].every((k) => !defOf(k) || settings[k] === defOf(k).default);

module.exports = { scaleOf, rescale, untouched, ROLE_SIZES };
