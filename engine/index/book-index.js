// engine/index/book-index.js — המפתחות שבסוף הספר: מפתח מקורות ומפתח עניינים
'use strict';

/**
 * נבנה אחרי שכל העמודים כבר במקומם, ולכן מספרי העמודים סופיים והמפתח אינו מזיז דבר.
 * מספר העמוד נקבע לפי השורה שבה מראה המקום מודפס, ולא לפי תחילת הפסקה.
 * העמודים הם מסוג toc-detail עם page.toc.index = true: אותה תבנית, אותה הקרנה
 * ואותם קישורים כמו בתוכן העניינים.
 */
const { findSourceRefs, normalizeWord, CATEGORIES } = require('./source-refs');
const { buildPageTemplate, PAGE_TYPES } = require('../layout/page-templates');
const { assignNumbers, tocPageLabel } = require('../decoration/folio');
const { tocLevelFamily, tocTitleStyle } = require('../decoration/toc-builder');
const { familyFontKeyOf } = require('../typography/font-keys');
const { scrubPUAText } = require('../core/pua-text');
const { GEO, FLOW_BOTTOM } = require('../core/imud-geometry');

const PT = 96 / 72;
const COLUMN_GAP_PX = 28;
const TITLE_H_PX = 62;

/** הערת מקור: מהמערכת השנייה, או הערה שנפתחת ב«מקור:». כולה מראה מקום. */
const isSourceNote = (n) => n.series === 2 || /^\s*מקור(?:ות)?\s*:/.test(n.text || '');

/** הטקסט המודפס לפי פסקה או הערה: רצף מילים, ולכל מילה העמוד שבו היא מודפסת. */
function printedStreams(pages, sideNotes) {
  const streams = new Map();
  const put = (key, words, page, kind, source) => {
    if (!streams.has(key)) streams.set(key, { kind, source: !!source, words: [], pages: [] });
    const s = streams.get(key);
    for (const raw of words) { const w = normalizeWord(raw).replace(/\u00A0/g, ' ').trim(); if (w) { s.words.push(w); s.pages.push(page); } }
  };
  const split = (t) => String(t || '').split(/\s+/);
  for (const pg of pages) {
    if (/^(shaar|toc|blank|custom)/.test(pg.type)) continue;
    for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...(pg.columns || []).flat()]) {
      const tok = ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId);
      if (tok == null) continue;
      const kind = ln.kind === 'heading' ? 'heading' : 'body';
      put('b' + tok, [...(ln.windowWords || []), ...(ln.words || [])], pg.index, kind);
    }
    for (const n of (pg.footnotes || [])) if (!n.rejected) put('n' + (n.noteId || `${n.tokenId}:${n.noteIndex}`), split(n.text), pg.index, 'note', isSourceNote(n));
    (pg.notes || []).forEach((n, i) => put('e' + (n.noteId || `${pg.index}:${i}`), split(n.text), pg.index, 'note', isSourceNote(n)));
  }
  (sideNotes || []).forEach((n, i) => { const p = n.page != null ? n.page : n.pageIndex; if (p != null) put('s' + i, split(n.text), p, 'note'); });
  const out = [];
  for (const s of streams.values()) {
    const starts = []; let at = 0;
    for (const w of s.words) { starts.push(at); at += w.length + 1; }
    const pageAt = (pos) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= pos) lo = m; else hi = m - 1; } return s.pages[lo]; };
    out.push({ kind: s.kind, source: s.source, text: s.words.join(' '), pageAt });
  }
  return out;
}

/** מפתח מקורות — לפי סדר הספרים, ובתוך כל ספר לפי סדר הדפים או הפרקים. */
function collectSources(streams) {
  const books = new Map(); let unresolved = 0, found = 0;
  for (const s of streams) {
    const r = findSourceRefs(s.text, s.source);
    unresolved += r.unresolved; found += r.refs.length;
    for (const x of r.refs) {
      const key = x.cat + ':' + x.book;
      if (!books.has(key)) books.set(key, new Map());
      const b = books.get(key);
      if (!b.has(x.label)) b.set(x.label, { label: x.label, a: x.a, b: x.b, pages: new Set() });
      b.get(x.label).pages.add(s.pageAt(x.at));
    }
  }
  const rows = [];
  for (const cat of CATEGORIES) {
    let opened = false;
    cat.books.forEach((b, i) => {
      const list = books.get(cat.id + ':' + i);
      if (!list) return;
      if (!opened) { rows.push({ kind: 'group', text: cat.title }); opened = true; }
      rows.push({ kind: 'book', text: b[0] });
      for (const e of [...list.values()].sort((x, y) => x.a - y.a || x.b - y.b)) rows.push({ kind: 'entry', text: e.label, pages: [...e.pages] });
    });
  }
  return { rows, found, unresolved };
}

/** «מוקצה = מוקצה, מוקצות; הוצאה» ⇐ ערכים וצורותיהם. מפריד: נקודה־פסיק או שורה חדשה. */
function parseTerms(text) {
  return String(text || '').split(/[;\n]+/).map((line) => {
    const [head, forms] = line.split('=');
    const name = head.trim().replace(/\s+/g, ' ');
    if (!name) return null;
    const all = [name, ...(forms || '').split(',')].map((f) => f.trim().split(/\s+/).map(normalizeWord).join(' ')).filter(Boolean);
    return { name, forms: [...new Set(all)] };
  }).filter(Boolean);
}

/** מפתח עניינים — לפי א״ב: ערכים שהמשתמש רשם, וכותרות הספר. */
function collectSubjects(streams, headings, settings) {
  const map = new Map();
  const put = (name, page) => { if (!map.has(name)) map.set(name, new Set()); map.get(name).add(page); };
  const terms = parseTerms(settings['index-subjects-terms']);
  const missing = [];
  if (terms.length) {
    const owner = new Map();
    for (const t of terms) for (const f of t.forms) if (!owner.has(f)) owner.set(f, t.name);
    const alt = [...owner.keys()].sort((a, b) => b.length - a.length).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const rx = new RegExp(`(?<![א-ת"'])[ומשהכלבד]{0,3}?(${alt})(?![א-ת"'])`, 'g');
    for (const s of streams) { let m; rx.lastIndex = 0; while ((m = rx.exec(s.text))) put(owner.get(m[1]), s.pageAt(m.index)); }
    for (const t of terms) if (!map.has(t.name)) missing.push(t.name);
  }
  const levels = { none: [], h2: [2], h3: [3], 'h2-h3': [2, 3] }[settings['index-subjects-headings']] || [2];
  for (const h of headings) {
    if (!levels.includes(h.level)) continue;
    // בלי מספור בראש הכותרת: «סימן ה - », «א. », «ב) »
    const name = h.text.replace(/\s+/g, ' ').replace(/^סימן\s+[א-ת"'״׳]+\s*[-–—:]*\s*/, '').replace(/^[א-ת]{1,3}[.)]\s*/, '').replace(/[\s.:,;]+$/, '').trim();
    if (name) put(name, h.page);
  }
  const key = (s) => normalizeWord(s).replace(/["']/g, '').replace(/^[^א-ת0-9A-Za-z]+/, '');
  const cmp = (a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; };
  const rows = []; let letter = null;
  for (const name of [...map.keys()].sort(cmp)) {
    const l = key(name)[0] || '';
    if (l !== letter) { rows.push({ kind: 'group', text: l }); letter = l; }
    rows.push({ kind: 'entry', text: name, pages: [...map.get(name)] });
  }
  return { rows, missing };
}

/** שלושה עמודים רצופים ומעלה נכתבים כטווח. */
function pageLabels(pageIdx, numbers, settings) {
  const list = pageIdx.sort((a, b) => a - b).map((i) => ({ i, n: numbers[i] })).filter((x) => x.n && x.n.counted && x.n.page != null);
  const out = [];
  for (let k = 0; k < list.length;) {
    let e = k;
    while (e + 1 < list.length && list[e + 1].n.page === list[e].n.page + 1) e++;
    if (e - k >= 2) { out.push({ text: `${tocPageLabel(list[k].n.page, settings)}–${tocPageLabel(list[e].n.page, settings)}`, page: list[k].i }); k = e + 1; }
    else { out.push({ text: tocPageLabel(list[k].n.page, settings), page: list[k].i }); k++; }
  }
  return out;
}

/** פריסת המפתח לעמודים ולטורים. כל שורה — מילים ממוקמות, כמו בתוכן העניינים. */
function layoutIndex(rows, title, settings, ctx) {
  const { measureOf, numbers, firstIndex } = ctx;
  const sizePt = Number(settings['index-size-pt']) || 10.5;
  const own = String(settings['index-font'] || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  const styles = {
    entry: { sizePt, family: own || tocLevelFamily(settings, 'gtoc', 3) },
    book: { sizePt: sizePt + 1, family: tocLevelFamily(settings, 'gtoc', 2) },
    group: { sizePt: sizePt + 3, family: tocLevelFamily(settings, 'gtoc', 1) }
  };
  const tpl0 = buildPageTemplate(PAGE_TYPES.TOC_DETAIL, settings, firstIndex % 2 === 0);
  const x0 = Math.min(...tpl0.columns.map((c) => c.x)), width = Math.max(...tpl0.columns.map((c) => c.x + c.w)) - x0;
  const nCols = Math.max(1, Math.min(3, Math.round(Number(settings['index-columns']) || 2)));
  const colW = (width - COLUMN_GAP_PX * (nCols - 1)) / nCols;
  const lineH = sizePt * PT * 1.45;

  const words = (text, st) => {
    const m = measureOf(st.family), fontKey = st.family ? familyFontKeyOf(st.family) : null;
    return String(scrubPUAText(text)).split(/\s+/).filter(Boolean).map((t) => ({ text: t, w: m.measureTextWidth(t, st.sizePt, 0), ...(fontKey ? { fontKey } : {}) }));
  };
  const spaceOf = (st) => Math.max(st.sizePt * PT * 0.22, measureOf(st.family).measureTextWidth(' ', st.sizePt, 0));
  const widthOf = (list, sp) => list.reduce((a, w) => a + w.w, 0) + Math.max(0, list.length - 1) * sp;

  /** יחידה = שורות שאינן נפרדות זו מזו. */
  const units = rows.map((r) => {
    const st = styles[r.kind], sp = spaceOf(st);
    if (r.kind !== 'entry') {
      const h = st.sizePt * PT * 1.45;
      return { r, lines: [{ words: words(r.text, st), sp, st, align: r.kind === 'group' ? 'center' : 'right', h }], before: r.kind === 'group' ? lineH * 0.6 : lineH * 0.25 };
    }
    const labels = pageLabels(r.pages, numbers, settings);
    const pageWords = labels.map((l, i) => ({ ...words(l.text + (i < labels.length - 1 ? ',' : ''), st)[0], target: l.page }));
    // הערך עצמו, נשבר לשורות אם צריך; מספרי העמודים בקצה השמאלי של השורה האחרונה
    const lines = []; let cur = [];
    for (const w of words(r.text, st)) { if (cur.length && widthOf([...cur, w], sp) > colW - 10) { lines.push({ words: cur, sp, st, h: lineH }); cur = []; } cur.push(w); }
    lines.push({ words: cur, sp, st, h: lineH });
    const indent = 14, gap = 12;
    let left = pageWords.slice(), last = lines[lines.length - 1];
    let room = colW - widthOf(last.words, sp) - gap;
    while (left.length) {
      let n = 0;
      while (n < left.length && widthOf(left.slice(0, n + 1), sp) <= room) n++;
      if (n === 0 && last.words.length) { last = { words: [], sp, st, h: lineH }; lines.push(last); room = colW - indent; continue; }
      last.pages = left.slice(0, Math.max(1, n)); left = left.slice(Math.max(1, n));
      if (left.length) { last = { words: [], sp, st, h: lineH }; lines.push(last); room = colW - indent; }
    }
    return { r, lines, before: 0 };
  });

  const topOf = (pi) => GEO.FLOW_TOP + (pi === 0 ? TITLE_H_PX : 6);
  const bottom = FLOW_BOTTOM - 4;
  /** מילוי הטורים; limit מקצר את טורי העמוד האחרון כדי לאזן אותם. */
  const flow = (fromUnit, fromPage, limit) => {
    const placed = []; let pi = fromPage, ci = 0, y = 0, book = null;
    const cap = () => Math.min(limit || 1e9, bottom - topOf(pi));
    const next = () => { ci++; y = 0; if (ci >= nCols) { ci = 0; pi++; } };
    for (let k = fromUnit; k < units.length; k++) {
      const u = units[k];
      if (u.r.kind === 'group') book = null;
      if (u.r.kind === 'book') book = u;
      const h = u.lines.reduce((a, l) => a + l.h, 0);
      // כותרת אינה נשארת לבדה בתחתית הטור
      let need = h;
      for (let j = k; units[j] && units[j].r.kind !== 'entry' && units[j + 1]; j++) need += units[j + 1].before + units[j + 1].lines.reduce((a, l) => a + l.h, 0);
      if (y > 0 && y + u.before + need > cap()) {
        next();
        if (u.r.kind === 'entry' && book) { const c = { ...book, cont: true, k, lines: [{ ...book.lines[0], words: [...book.lines[0].words, ...words('(המשך)', { ...styles.entry })] }] }; placed.push({ u: c, pi, ci, y: 0, k }); y = c.lines[0].h; }
      }
      const before = y > 0 ? u.before : 0;
      placed.push({ u, pi, ci, y: y + before, k });
      y += before + h;
    }
    return { placed, lastPage: pi, lastCol: ci };
  };
  let plan = flow(0, 0, 0);
  if (nCols > 1 && plan.placed.length) {
    const lastPi = plan.lastPage;
    const head = plan.placed.filter((p) => p.pi < lastPi), tail = plan.placed.filter((p) => p.pi === lastPi);
    const startK = tail[0].k, contFirst = tail[0].u.cont;
    if (!contFirst) for (let lim = lineH * 4; lim < bottom - topOf(lastPi); lim += lineH / 2) {
      const t = flow(startK, lastPi, lim);
      if (t.lastPage === lastPi) { plan = { placed: [...head, ...t.placed], lastPage: lastPi }; break; }
    }
  }

  const pages = [];
  for (let pi = 0; pi <= plan.lastPage; pi++) {
    const isRecto = (firstIndex + pi) % 2 === 0;
    const template = buildPageTemplate(PAGE_TYPES.TOC_DETAIL, settings, isRecto);
    const px0 = Math.min(...template.columns.map((c) => c.x));
    const out = [];
    for (const p of plan.placed) {
      if (p.pi !== pi) continue;
      const right = px0 + width - p.ci * (colW + COLUMN_GAP_PX);
      let y = topOf(pi) + p.y;
      for (const l of p.u.lines) {
        const row = { y, h: l.h, spaceW: l.sp, sizePt: l.st.sizePt, fontKey: (l.words[0] || l.pages[0]).fontKey || null };
        if (l.words.length) out.push({ ...row, x: right - colW, w: colW, words: l.words, align: l.align || 'right', kind: 'toc-row' });
        if (l.pages) {
          const w = widthOf(l.pages, l.sp); let cx = right - colW + w;
          const items = l.pages.map((pw) => { cx -= pw.w; const it = { x: cx, y, w: pw.w, h: l.h, targetPage: pw.target }; cx -= l.sp; return it; });
          out.push({ ...row, x: right - colW, w, words: l.pages.map(({ target, ...q }) => q), align: 'right', kind: 'toc-label', items });
        }
        y += l.h;
      }
    }
    let titleRow = null;
    if (pi === 0) {
      const ts = tocTitleStyle(settings, 17), tw = words(title, ts);
      titleRow = { x: px0, y: GEO.FLOW_TOP + 8, w: width, h: ts.sizePt * PT * 1.3, words: tw, spaceW: spaceOf(ts), align: 'center', sizePt: ts.sizePt, fontKey: (tw[0] && tw[0].fontKey) || null, bold: ts.bold, kind: 'toc-title' };
    }
    pages.push({
      index: firstIndex + pi, isRecto, type: PAGE_TYPES.TOC_DETAIL, template,
      columns: template.columns.map(() => []), footnotes: [], sideNotes: [], headingsOnPage: [], decorations: [],
      balanceInfo: null, fnReservedHeightPx: 0, chapterOpening: false,
      toc: { index: true, title: pi === 0 ? title : '', headerTitle: title, rows: [], isFirst: pi === 0, isLast: pi === plan.lastPage },
      tocLayout: { schema: 'toc-layout-v3', rows: out, title: titleRow, firstTop: topOf(pi), stretchBottom: bottom, pageWidth: template.width }
    });
  }
  return pages;
}

/**
 * מוסיף את המפתחות בסוף pages. כבוי כברירת מחדל, ואז אינו עושה דבר.
 * @returns {null|{sources?:object, subjects?:object, pages:number}}
 */
function appendBookIndexes(pages, settings, io) {
  const want = { sources: settings['index-sources-enabled'] === true, subjects: settings['index-subjects-enabled'] === true };
  if (!want.sources && !want.subjects) return null;
  const numbers = assignNumbers(pages, settings);
  const streams = printedStreams(pages, io.sideNotes);
  const baseMeasure = { measureTextWidth: (t, s, l) => io.measure.measureTextWidth(t, s, l || 0) };
  const measureOf = (fam) => (fam && familyFontKeyOf(fam) && io.measureFor(fam, 'font-metrics')) || baseMeasure;
  const info = { pages: 0 }, start = pages.length;
  const place = (rows, title) => {
    if (!rows.some((r) => r.kind === 'entry')) return 0;
    const made = layoutIndex(rows, title, settings, { measureOf, numbers, firstIndex: pages.length });
    pages.push(...made);
    return made.length;
  };
  if (want.sources) {
    const s = collectSources(streams);
    info.sources = { pages: place(s.rows, 'מפתח מקורות'), entries: s.rows.filter((r) => r.kind === 'entry').length, found: s.found, unresolved: s.unresolved };
  }
  if (want.subjects) {
    const s = collectSubjects(streams, io.headings || [], settings);
    info.subjects = { pages: place(s.rows, 'מפתח עניינים'), entries: s.rows.filter((r) => r.kind === 'entry').length, missing: s.missing };
  }
  info.pages = pages.length - start;
  if (io.eventLog) io.eventLog.emit('toc', 'book-index-built', { ...info });
  return info;
}

module.exports = { appendBookIndexes, printedStreams, parseTerms, collectSources, collectSubjects };
