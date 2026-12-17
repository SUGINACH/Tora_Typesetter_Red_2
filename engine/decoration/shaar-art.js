// engine/decoration/shaar-art.js — הציור שנבחר לשער: מה לצייר, ואיפה מקום הטקסט בו
'use strict';

const { resolveAssetRef } = require('./asset-registry');

const KEY = { 'shaar-main': 'imud-shaar-main', 'shaar-sub': 'imud-shaar-sub', 'shaar-back': 'imud-shaar-back' };
const A4 = { width: 210, height: 297 }; // התיבות בספרייה נמדדו במ"מ על עמוד כזה, והציור נמתח לעמוד הספר

/**
 * ריק, או ערכה 40 (ברירת המחדל): העיצוב המובנה של gate-design.js, שהוא אותה ערכה מכוילת לייחוס,
 * כל עוד לא הוגדרה לה תיבת טקסט משלה (box.custom, נכתב בעורך השערים).
 * @returns {null | {none:true} | {uri:string, box:object|null}} null = העיצוב המובנה; none = בלי עיצוב
 */
function shaarArtOf(type, settings, template) {
  const ref = KEY[type] ? String(settings[KEY[type]] || '') : '';
  if (!ref) return null;
  if (ref === 'none') return { none: true };
  const { resolved, uri, item } = resolveAssetRef(ref);
  if (!resolved || (/:ext_40_/.test(ref) && !(item.box && item.box.custom))) return null;
  const b = item.box, page = template || { width: 794, height: 1123 };
  const x = (v) => Math.round(Number(v) * page.width / A4.width), y = (side) => Math.round(Number(b[side]) * page.height / A4.height);
  return { uri, box: b ? { top: y('top'), bottom: y('bottom'), right: x(b.right), left: x(b.left) } : null };
}

/**
 * קו המפריד של השער (shaar-main-divider, shaar-sub-divider) ממוקם במרכז העמוד, קרוב לתחתית. זה מתאים לשער הראשי המובנה
 * בלבד: בציור אחר הוא נופל על המסגרת, ובשער המשנה הוא יוצא מהחלונית. כאן הוא עובר לתיבת הטקסט: מעל השורה האחרונה כשיש לפניה רווח (שם המחבר בשער הראשי), ואחרת מתחת לטקסט.
 */
function placeDivider(page) {
  const d = (page.decorations || []).find((x) => /^shaar-div-/.test(x.slot || '')), L = page.shaarLayout;
  const B = L ? L.blocks.filter((b) => b.lines.length) : [], last = B[B.length - 1], prev = B[B.length - 2];
  if (!d || !last) return;
  const free = prev ? last.yTop - prev.yTop - prev.h : 0;
  d.w = Math.round(L.box.w * 0.4);
  d.x = Math.round(L.box.x + (L.box.w - d.w) / 2);
  d.y = Math.round(free >= 24 ? last.yTop - Math.min(14, free / 2) : last.yTop + last.h + 8);
  d.natural = { ...d.natural, w: d.w };
}

/** הציור על כל העמוד, מתחת לטקסט. */
function planShaarArt(page, art) {
  placeDivider(page);
  return art.none ? [] : [{ slot: 'shaar-art', kind: 'shaar-art', x: 0, y: 0, w: page.template.width, h: page.template.height, image: art.uri, zOrder: -12, source: 'shaar-art' }];
}

module.exports = { shaarArtOf, planShaarArt, placeDivider };
