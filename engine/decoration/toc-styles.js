// engine/decoration/toc-styles.js — סגנונות תוכן העניינים: שורות מנוקדות, שני טורים, מספרים בימין, ותוכן עם תקציר
'use strict';

/*
 * הסגנון המקורי (classic) נשאר ב-toc-builder. כאן כל כותרת היא שורה, והפריסה כולה נקבעת
 * לפני המספור: רוחב מספר העמוד שמור מראש, ולכן המספור אינו מזיז שורה. המספרים עצמם
 * נכנסים ב-stampStyledToc, אחרי שהעמודים במקומם.
 */
const { buildPageTemplate, isImudProfile } = require('../layout/page-templates');
const { GEO, TOC_CONT_TOP, TOC_STRETCH_BOTTOM } = require('../core/imud-geometry');
const { tocLevelFamily, tocTitleStyle } = require('./toc-builder');
const { tocNumberStyle } = require('./toc-flow');
const { familyFontKeyOf } = require('../typography/font-keys');
const { scrubPUAText } = require('../core/pua-text');

const PT = 96 / 72;
const COLUMN_GAP_PX = 28;
const LABEL_SAMPLE = 'תתקצט';
const NUM_GAP_PX = 14;
const MAX_PAGES = 500;

const LOOK = {
  // indent = כניסה לכל רמה; before = רווח לפני הרמה; grow = תוספת לגודל הרמה העליונה
  dotted: { cols: 1, indent: 18, before: { 1: 18, 2: 8 }, pitch: 1.55, grow: 2 },
  columns: { cols: 2, indent: 10, before: { 1: 16, 2: 6 }, pitch: 1.45, grow: 1.5, centerTop: true },
  numbers: { cols: 1, indent: 16, before: { 1: 20, 2: 9 }, pitch: 1.55, grow: 3, numbersFirst: true },
  summary: { cols: 1, indent: 0, before: { 1: 22, 2: 14 }, pitch: 1.5, grow: 3, centerTop: true }
};

function wrap(list, spaceW, width) {
  const lines = []; let cur = [], w = 0;
  for (const x of list) {
    const add = x.w + (cur.length ? spaceW : 0);
    if (cur.length && w + add > width) { lines.push(cur); cur = [x]; w = x.w; } else { cur.push(x); w += add; }
  }
  if (cur.length) lines.push(cur);
  return lines;
}
const widthOf = (list, sp) => list.reduce((a, w) => a + w.w, 0) + Math.max(0, list.length - 1) * sp;

/**
 * @param {Array<{level:number,text:string,tokenId:string,pageRef:object,summary?:string}>} headings
 * @param {'dotted'|'columns'|'numbers'|'summary'} style
 * @param {{measureOf:(family:string|null)=>object, eventLog?:object, ledger?:object}} io
 */
function buildStyledToc(headings, style, pageType, title, settings, io) {
  const look = LOOK[style];
  const prefix = pageType === 'toc-detail' ? 'dtoc' : 'gtoc', kind = prefix === 'dtoc' ? 'detail' : 'general';
  const shown = headings.filter((h) => settings[`toc-level-${h.level}-show`] !== false);
  if (!shown.length) return { pages: [] };
  const topLevel = Math.min(...shown.map((h) => h.level));
  const single = new Set(shown.map((h) => h.level)).size === 1;
  const imud = isImudProfile(settings);
  const tpl0 = buildPageTemplate(pageType, settings, true);
  const width = Math.max(...tpl0.columns.map((c) => c.x + c.w)) - Math.min(...tpl0.columns.map((c) => c.x));
  const colW = (width - COLUMN_GAP_PX * (look.cols - 1)) / look.cols;

  const styleOf = (level) => {
    const base = Number(settings[`toc-${kind}-level-${level}-size-pt`]) || 10.5;
    const sizePt = level === topLevel && !single ? base + look.grow : base;
    const family = tocLevelFamily(settings, prefix, level);
    const m = io.measureOf(family);
    return { sizePt, fontKey: family ? familyFontKeyOf(family) : null, m, space: Math.max(sizePt * PT * 0.22, m.measureTextWidth(' ', sizePt, 0)), h: sizePt * PT * look.pitch };
  };
  const styles = new Map();
  const st = (level) => { if (!styles.has(level)) styles.set(level, styleOf(level)); return styles.get(level); };
  const wordsOf = (text, s) => String(scrubPUAText(text)).split(/\s+/).filter(Boolean).map((t) => ({ text: t, w: s.m.measureTextWidth(t, s.sizePt, 0), ...(s.fontKey ? { fontKey: s.fontKey } : {}) }));
  const labelW = (s) => s.m.measureTextWidth(LABEL_SAMPLE, s.sizePt, 0) + 4;
  const bodySize = Number(settings['toc-summary-size-pt']) || 10;
  const body = { sizePt: bodySize, fontKey: null, m: io.measureOf(null), h: bodySize * PT * 1.42 };
  body.space = body.m.measureTextWidth(' ', bodySize, 0);
  const numCol = look.numbersFirst ? Math.max(...shown.map((h) => labelW(st(h.level)))) : 0;

  let n = 0;
  const units = shown.map((h) => {
    const s = st(h.level), top = h.level === topLevel && !single;
    const entry = { kind: 'entry', level: h.level, text: h.text, tokenId: h.tokenId, pageRef: h.pageRef, anchorId: `heading-tok-${h.tokenId}`, targetPage: null, label: '', rowNum: settings['toc-count-row-numbers'] === true ? ++n : null, inline: false };
    const indent = Math.max(0, h.level - topLevel - (look.centerTop && !single ? 1 : 0)) * look.indent;
    const center = top && look.centerTop;
    const text = (entry.rowNum != null ? `${entry.rowNum}. ` : '') + h.text;
    const avail = look.numbersFirst ? colW - numCol - NUM_GAP_PX - indent : colW - indent - (center ? 2 : 1) * labelW(s) - (center ? 12 : 22);
    const lines = wrap(wordsOf(text, s), s.space, Math.max(60, avail)).map((words) => ({ s, words, w: widthOf(words, s.space), h: s.h, indent, center, part: 'title' }));
    lines[look.numbersFirst ? 0 : lines.length - 1].label = true;
    if (top && look.numbersFirst) { lines[lines.length - 1].rule = true; lines[lines.length - 1].h += 5; }
    if (h.summary) {
      const own = wrap(wordsOf(h.summary, body), body.space, colW - 24);
      own.forEach((words, i) => {
        const natural = widthOf(words, body.space), last = i === own.length - 1;
        lines.push({ s: body, words, w: natural, h: body.h, indent: 12, part: 'summary', space: !last && words.length > 1 ? body.space + (colW - 24 - natural) / (words.length - 1) : body.space });
      });
    }
    return { entry, lines, before: look.before[h.level] || 0, h: lines.reduce((a, l) => a + l.h, 0) };
  });

  const ts = tocTitleStyle(settings, 17);
  const titleM = { sizePt: ts.sizePt, fontKey: ts.family ? familyFontKeyOf(ts.family) : null, m: io.measureOf(ts.family) };
  const titleH = ts.sizePt * PT * 1.3;
  const top0 = imud ? GEO.FLOW_TOP + 24 : tpl0.contentBox.top;
  const topOf = (pi) => (pi === 0 ? top0 + titleH + 26 : imud ? TOC_CONT_TOP : tpl0.contentBox.top);
  const bottom = imud ? TOC_STRETCH_BOTTOM : tpl0.contentBox.top + tpl0.contentBox.height;

  /** מילוי הטורים; limit מקצר את טורי העמוד האחרון כדי לאזן אותם. */
  const flow = (from, fromPage, limit) => {
    const placed = []; let pi = fromPage, ci = 0, y = 0;
    const cap = () => Math.min(limit || 1e9, bottom - topOf(pi));
    const next = () => { ci++; y = 0; if (ci >= look.cols) { ci = 0; pi++; } };
    for (let k = from; k < units.length && pi < MAX_PAGES; k++) {
      const u = units[k];
      let need = u.h; // כותרת אינה נשארת בתחתית בלי הכותרת שתחתיה
      for (let j = k; units[j + 1] && units[j + 1].entry.level > units[j].entry.level; j++) need += units[j + 1].before + units[j + 1].lines[0].h;
      const before = y > 0 ? u.before : 0;
      if (y > 0 && y + before + Math.min(need, bottom - topOf(1)) > cap()) next();
      if (y > 0) y += u.before;
      for (const l of u.lines) {
        if (y > 0 && y + l.h > bottom - topOf(pi) + 0.5) next();
        placed.push({ k, l, pi, ci, y });
        y += l.h;
      }
    }
    return { placed, lastPage: pi };
  };
  let plan = flow(0, 0, 0);
  if (look.cols > 1) {
    const pi = plan.lastPage, head = plan.placed.filter((p) => p.pi < pi), tail = plan.placed.filter((p) => p.pi === pi);
    if (tail.length && tail[0].l === units[tail[0].k].lines[0]) {
      for (let lim = 60; lim < bottom - topOf(pi); lim += 8) { const t = flow(tail[0].k, pi, lim); if (t.lastPage === pi) { plan = { placed: [...head, ...t.placed], lastPage: pi }; break; } }
    }
  }

  const ns = tocNumberStyle(settings), numberStyle = { color: ns.color, m: ns.family ? io.measureOf(ns.family) : null, fontKey: ns.family ? familyFontKeyOf(ns.family) : null };
  const pages = [];
  for (let pi = 0; pi <= plan.lastPage; pi++) {
    const mine = plan.placed.filter((p) => p.pi === pi);
    const template = buildPageTemplate(pageType, settings, pi % 2 === 0);
    const page = {
      index: -1, type: pageType, template, columns: template.columns.map(() => []),
      footnotes: [], sideNotes: [], headingsOnPage: [], balanceInfo: null, fnReservedHeightPx: 0, chapterOpening: false,
      toc: {
        title: pi === 0 ? title : '', headerTitle: title, rows: [...new Set(mine.map((p) => units[p.k].entry))], isFirst: pi === 0, isLast: pi === plan.lastPage }
    };
    // מחזיק את המודד, ולכן אינו נספר: התוצאה עוברת מה-Worker בהעתקה
    Object.defineProperty(page.toc, 'styled', { value: {
      num: numberStyle, style, width, colW, numCol, top: topOf(pi), bottom,
      lines: mine.map((p) => ({ ...p.l, entry: units[p.k].entry, ci: p.ci, y: topOf(pi) + p.y })),
      title: pi === 0 ? { y: top0, h: titleH, sizePt: ts.sizePt, fontKey: titleM.fontKey, bold: ts.bold, words: wordsOf(title, titleM), space: titleM.m.measureTextWidth(' ', ts.sizePt, 0) } : null
    } });
    pages.push(page);
  }
  if (plan.lastPage >= MAX_PAGES - 1 && io.ledger) {
    const rec = io.ledger.create('toc-budget-exceeded', pageType, null, { pages: pages.length, maxPages: MAX_PAGES }, 'toc');
    io.ledger.transition(rec.issue_id, 'persists', 'toc', 'TOC page budget exceeded');
  }
  if (io.eventLog) io.eventLog.emit('toc', 'toc-pages-built', { type: pageType, style, pages: pages.length, rows: units.length, overflow: 0, budgetExceeded: false });
  return { pages };
}

/** הצבה סופית: שורות, מספרי עמודים וקווים מובילים, בקואורדינטות העמוד. */
function stampStyledToc(page) {
  const d = page.toc.styled, x0 = Math.min(...page.template.columns.map((c) => c.x));
  const rows = [], rules = [];
  const look = LOOK[d.style];
  let yMax = d.top;
  for (const l of d.lines) {
    const right = x0 + d.width - l.ci * (d.colW + COLUMN_GAP_PX), left = right - d.colW;
    const base = { y: l.y, h: l.s.h, sizePt: l.s.sizePt, fontKey: l.s.fontKey, targetPage: l.entry.targetPage };
    const titleRight = right - l.indent - (look.numbersFirst ? d.numCol + NUM_GAP_PX : 0);
    const space = l.space != null ? l.space : l.s.space;
    rows.push(l.center
      ? { ...base, x: left + (d.colW - l.w) / 2, w: l.w, words: l.words, spaceW: space, align: 'center', kind: 'toc-row' }
      : { ...base, x: titleRight - widthOf(l.words, space), w: widthOf(l.words, space), words: l.words, spaceW: space, align: 'right', kind: l.part === 'summary' ? 'toc-summary' : 'toc-row' });
    const label = l.label && l.entry.label ? String(l.entry.label) : '';
    if (label) {
      const w = d.num.m ? d.num.m.measureTextWidth(label, l.s.sizePt, 0) : l.s.m.measureTextWidth(label, l.s.sizePt, 0), key = d.num.fontKey || l.s.fontKey;
      const word = [{ text: label, w, ...(key ? { fontKey: key } : {}), ...(d.num.color ? { color: d.num.color } : {}) }];
      rows.push({ ...base, x: look.numbersFirst ? right - d.numCol + (d.numCol - w) / 2 : left, w, words: word, spaceW: 0, align: 'right', kind: 'toc-label' });
      if (!look.numbersFirst && !l.center) {
        const a = left + w + 7, b = titleRight - l.w - 7;
        if (b - a > 12) rules.push({ style: 'leader', x: a + (3.6 - (a - left) % 3.6), y: l.y + l.s.h * 0.68, w: b - a - 3.6 });
      }
    }
    if (l.rule) rules.push({ style: 'line', x: left, y: l.y + l.s.h + 1, w: d.colW });
    yMax = Math.max(yMax, l.y + l.h);
  }
  if (look.numbersFirst) rules.push({ style: 'line', vertical: true, x: x0 + d.width - d.numCol - NUM_GAP_PX / 2, y: d.top, h: yMax - d.top });
  if (look.cols > 1 && d.lines.some((l) => l.ci === 1)) rules.push({ style: 'line', vertical: true, x: x0 + d.colW + COLUMN_GAP_PX / 2, y: d.top, h: yMax - d.top });
  const t = d.title;
  page.tocLayout = {
    schema: 'toc-layout-v3', rows, rules,
    title: t ? { x: x0, y: t.y, w: d.width, h: t.h, words: t.words, spaceW: t.space, align: 'center', sizePt: t.sizePt, fontKey: t.fontKey, bold: t.bold, kind: 'toc-title' } : null,
    firstTop: d.top, stretchBottom: d.bottom, pageWidth: page.template.width
  };
  return true;
}

module.exports = { buildStyledToc, stampStyledToc, STYLES: Object.keys(LOOK) };
