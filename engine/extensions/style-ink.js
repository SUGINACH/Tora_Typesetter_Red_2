// engine/extensions/style-ink.js — המראה של סגנון מותאם: גופן וגודל למדידה, צבע, רקע ומסגרת לציור
'use strict';
const { hexColorToRgb } = require('../output/line-font');

const PX_TO_PT = 72 / 96;
const BOX_PAD_X = 4, BOX_PAD_Y = 1; // הרקע בולט מעט מהטקסט; הטקסט עצמו אינו זז
const r2 = (v) => Math.round(v * 100) / 100;

/** הגופן והגודל של פסקה בסגנון מותאם, לפני המדידה. null = כמו גוף הטקסט. */
function styleFace(spec, bodyPt) {
  if (!spec) return null;
  const family = String(spec.fontName || '').trim() || null;
  const delta = Number(spec.sizeDeltaPt) || 0;
  const sizePt = Number(spec.fontSizePt) > 0 ? Number(spec.fontSizePt) : delta ? Math.max(6, bodyPt + delta) : null;
  return family || sizePt ? { family, sizePt: sizePt || bodyPt } : null;
}

/**
 * סגנון בתוך שורה («*מילה*»): צבע, הדגשה וגופן לטווח התווים שלו, באותה צורה כמו דיבור המתחיל.
 * סגנון שמשנה רק גודל אינו נכלל כאן: הוא עובר במסלול שלו (wordOverlayFactory ב-line/pipeline-bridge.js).
 */
function inlineStyleRanges(spans, sizeFactorOf) {
  return (spans || []).filter(({ styleSpec: s }) => s && (s.color || s.bold === true || String(s.fontName || '').trim())).map(({ from, to, styleSpec: s }) => ({
    from, to, fontFamily: String(s.fontName || '').trim() || null, color: s.color || null, bold: s.bold === true, advanceFactor: sizeFactorOf(s)
  }));
}

/** מסגרת: '#רררררר' או '1px solid #רררררר'; ערך אחר שאינו ריק = קו שחור דק. */
function borderOf(border) {
  if (!border || border === 'none') return null;
  const s = String(border), hex = s.match(/#[0-9a-f]{3,6}\b/i), w = s.match(/([\d.]+)\s*px/i);
  return { color: (hex && hexColorToRgb(hex[0])) || [0.1, 0.1, 0.1], widthPx: w ? Number(w[1]) : 1 };
}

/** רקע ומסגרת של מלבן, כעיטור שמצויר מתחת לטקסט. null = אין מה לצייר. */
function boxInk(rect, spec, pageHeightPx, kind) {
  const fill = spec && spec.background ? hexColorToRgb(spec.background) : null, border = borderOf(spec && spec.border);
  if (!fill && !border) return null;
  const at = `${r2(rect.x * PX_TO_PT)} ${r2((pageHeightPx - rect.y - rect.h) * PX_TO_PT)} ${r2(rect.w * PX_TO_PT)} ${r2(rect.h * PX_TO_PT)} re`;
  const ops = [], rgb = (c) => c.map(r2).join(' ');
  if (fill) ops.push(`${rgb(fill)} rg ${at} f`);
  if (border) ops.push(`${rgb(border.color)} RG ${r2(border.widthPx * PX_TO_PT)} w ${at} S`);
  return {
    ...rect, kind, slot: kind === 'info-box' ? 'margin' : kind, kindStyle: null, inkType: 'rect', inkUri: null, paint: null, pdfOps: ops, zOrder: -1, source: 'custom-style',
    ink: { type: 'rect', ...(fill ? { color: fill } : {}), ...(border ? { stroke: { color: border.color, widthPt: border.widthPx * PX_TO_PT } } : {}) }
  };
}

/** צובר את השורות הרצופות של כל פסקה מסוגננת, ומחזיר מלבן רקע אחד לכל רצף. */
function styleBoxes(lines, pageHeightPx) {
  const out = [];
  let run = null;
  const close = () => {
    if (!run) return;
    const d = boxInk({ x: run.x - BOX_PAD_X, y: run.top - BOX_PAD_Y, w: run.w + 2 * BOX_PAD_X, h: run.bottom - run.top + 2 * BOX_PAD_Y }, run.cs.styleSpec, pageHeightPx, 'style-box');
    if (d) out.push(d);
    run = null;
  };
  for (const l of lines) {
    if (run && (!l.cs || l.token !== run.token || l.col !== run.col)) close();
    if (!l.cs) continue;
    if (!run) run = { ...l, top: l.y, bottom: l.y + l.h };
    run.bottom = l.y + l.h;
  }
  close();
  return out;
}

module.exports = { styleFace, inlineStyleRanges, boxInk, styleBoxes };
