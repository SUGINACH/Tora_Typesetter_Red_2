// engine/decoration/ornament-font.js — עיטור כתו בגופן העיטורים: איזה תו, באיזה גודל ובאיזה מקום
'use strict';

const { FAMILY, GLYPHS } = require('./ornament-glyphs');

const PT = 72 / 96;
/** מפתח הגופן ב-PDF. אינו שם משפחה, כדי ששום מילה בספר לא תגיע אליו. */
const PDF_KEY = '@ornaments';
/** הגופן הוא בצבע אחד; אלה העיטורים המובנים שאינם שחורים. */
const COLORS = { scroll: '#111111', 'shaar-wave': '#222222', 'shaar-frame-chain': '#D8D8D8' };
const SAME_AS = { 'crown-main': 'shaar-main-orn', 'crown-sub': 'shaar-wave' };

/**
 * הגליף של עיטור בתוך התיבה שלו — באותה הגדלה ובאותו מרכוז שבהם מצויר ה-SVG.
 * @returns {null|{char:string, x:number, y:number, w:number, h:number, sizePx:number, color:string}} y = ראש הגליף; הבסיס ב-y+h
 */
function glyphInk(kindStyle, box) {
  const key = SAME_AS[kindStyle] || kindStyle, g = Object.prototype.hasOwnProperty.call(GLYPHS, key) ? GLYPHS[key] : null;
  if (!g || !(box.w > 0) || !(box.h > 0)) return null;
  const [cp, vw, vh, em = 1] = g, s = Math.min(box.w / vw, box.h / vh);
  return { char: String.fromCharCode(cp), x: box.x + (box.w - vw * s) / 2, y: box.y + (box.h - vh * s) / 2, w: vw * s, h: vh * s, sizePx: (vh * s) / em, color: COLORS[key] || '#000000' };
}

/** פעולות ה-PDF לגליף. ActualText ריק: העתקת טקסט מהעמוד אינה מביאה תו זר. */
function glyphPdfOps(g, pageHeightPx, fontName, cid) {
  const r = (v) => Math.round(v * 1000) / 1000, n = parseInt(g.color.slice(1), 16), c = (k) => r(((n >> k) & 255) / 255);
  return [`/Span << /ActualText () >> BDC`, `BT ${c(16)} ${c(8)} ${c(0)} rg /${fontName} ${r(g.sizePx * PT)} Tf 1 0 0 1 ${r(g.x * PT)} ${r((pageHeightPx - g.y - g.h) * PT)} Tm <${cid.toString(16).padStart(4, '0')}> Tj ET`, 'EMC'];
}

module.exports = { FAMILY, PDF_KEY, glyphInk, glyphPdfOps };
