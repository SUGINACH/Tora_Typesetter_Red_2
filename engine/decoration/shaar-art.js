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

/** הציור על כל העמוד, מתחת לטקסט. */
function planShaarArt(page, art) {
  return art.none ? [] : [{ slot: 'shaar-art', kind: 'shaar-art', x: 0, y: 0, w: page.template.width, h: page.template.height, image: art.uri, zOrder: -12, source: 'shaar-art' }];
}

module.exports = { shaarArtOf, planShaarArt };
