// engine/core/cross-refs.js — הפניות בתוך הספר: «עיין {{לקמן סימן: שם הכותרת}}» ⇐ «עיין לקמן סימן לז»
'use strict';

/*
 * הסימון נכתב כמו שההפניה תודפס, ואחרי הנקודתיים שם היעד: כותרת בספר, או מקום שסומן
 * ב־{{עוגן: שם}}. לפני העימוד כל סימון מוחלף בטקסט רגיל, ולכן המנוע אינו יודע עליו דבר.
 * המספרים נקראים מהספר המעומד; אם השתנו, הספר מתעמד שוב עד שהם מתייצבים.
 * יעד שלא נמצא מודפס כ־?? ולעולם לא כמספר משוער.
 */
const { lexDocument } = require('../parser/dfa-lexer');
const { tokenizeDetailed } = require('../parser/block-tokenizer');
const { numeralOf, normalizeWord } = require('../index/source-refs');
const { toBareGematria, tocPageLabel } = require('../decoration/folio');

const MAX_ROUNDS = 6;
const MISSING = '??';
const ANCHOR = 'עוגן';
const BACK = 'לעיל', AHEAD = ['לקמן', 'להלן'];
const UNITS = ['סימן', 'פרק', 'סעיף', 'שער', 'חלק', 'הלכה', 'משנה', 'אות', 'דף'];
const PAGES = ['עמוד', "עמ'", 'עמ׳'];
const TITLE = 'כותרת';
const VALUES = [...UNITS, ...PAGES, TITLE];
const MARK = /\{\{\s*([^{}:\n]{1,60}?)\s*:\s*([^{}\n]{1,300}?)\s*\}\}/g;
const ORDINAL = '(?:ראשו(?:ן|נה)|שני(?:ה|ת)?|שלישית?|רביעית?|חמישית?|שי?שית?|שביעית?|שמינית?|תשיעית?|עשירית?)';
const UNIT_RX = new RegExp(`^[\\s(\\[]*(${UNITS.filter((u) => u !== 'דף').join('|')})\\s+(${ORDINAL}|[א-ת]{1,4}(?:["״][א-ת])?['׳]?)(?![א-ת"״])`);

const tokenNo = (id) => Number(String(id).slice(1));
const letters = (s) => String(s == null ? '' : s).replace(/[\u0591-\u05C7]/g, '').replace(/[^א-תA-Za-z0-9]/g, '');
const keyOf = (s) => String(s).split(/\s+/).map((w) => letters(normalizeWord(w))).filter(Boolean).join(' ');

/** הסימונים שבטקסט. סימון שאין בו אחת ממילות המפתח אינו שלנו ונשאר כמות שהוא. */
function parseMarks(text) {
  const out = [];
  if (!text || text.indexOf('{{') < 0) return out;
  let line = 0, at = 0, m;
  MARK.lastIndex = 0;
  while ((m = MARK.exec(text))) {
    const words = m[1].split(/\s+/);
    const anchor = words.length === 1 && words[0] === ANCHOR;
    if (!anchor && !words.some((w) => VALUES.includes(w))) continue;
    for (; at < m.index; at++) if (text.charCodeAt(at) === 10) line++;
    out.push({ kind: anchor ? 'anchor' : 'ref', start: m.index, end: m.index + m[0].length, line, words, name: m[2], raw: m[0] });
  }
  return out;
}
const hasMarks = (text) => parseMarks(text).length > 0;

/** רישום יעד. עוגן קודם לכותרת, וכותרת ברמה גבוהה קודמת לאחרת באותו שם; שוויון ⇐ דו־משמעי. */
function putTarget(table, key, v) {
  if (!key) return;
  const old = table[key], rank = (x) => (x.anchor ? -1 : x.level);
  if (!old || rank(v) < rank(old)) table[key] = v;
  else if (rank(v) === rank(old)) table[key] = { many: true, anchor: v.anchor, level: v.level };
}

/** יעד לפי שם: זהות מלאה, ואחריה כותרת יחידה שהשם מופיע בתוכה. */
function findTarget(table, name) {
  const k = keyOf(name);
  const hit = k && table[k];
  if (hit) return hit.many ? { problem: 'many' } : { target: hit };
  const part = k ? Object.keys(table).filter((x) => !table[x].anchor && ` ${x} `.includes(` ${k} `)) : [];
  if (part.length === 1 && !table[part[0]].many) return { target: table[part[0]] };
  return { problem: part.length ? 'many' : 'missing' };
}

/** הטקסט שיודפס במקום הסימון. */
function renderRef(ref, table, isAhead) {
  const { target, problem } = findTarget(table, ref.name);
  let lacks = problem || null;
  const text = ref.words.map((w) => {
    if (w === BACK || AHEAD.includes(w)) return !target ? w : isAhead(target, ref) ? (w === BACK ? AHEAD[0] : w) : BACK;
    if (!VALUES.includes(w)) return w;
    const v = !target ? null : w === TITLE ? target.title : PAGES.includes(w) ? target.label : target.units[w];
    if (!v && !lacks) lacks = 'value';
    return w === TITLE ? v || MISSING : `${w} ${v || MISSING}`;
  }).join(' ');
  return { text, problem: lacks, target: target || null };
}

/** הטקסט למנוע. מחזיר גם, לכל סימון, את מה שלפניו באותה שורה — לאיתור המקום המודפס. */
function substitute(text, marks, render) {
  let out = '', pos = 0, lineStart = 0;
  const placed = marks.map((m) => {
    out += text.slice(pos, m.start);
    pos = m.end;
    lineStart = out.lastIndexOf('\n') + 1;
    let r = null;
    const before = out.slice(lineStart);
    if (m.kind === 'anchor') { if (/(^|\s)$/.test(before) && /[ \t]/.test(text[pos] || '')) pos++; }
    else { r = render(m); out += r.text; }
    return { ...m, before, ...(r || {}) };
  });
  out += text.slice(pos);
  return { text: out, placed };
}

/** שורת מקור ⇐ מספר הטוקן שלה. שורה שנותרה ריקה (עוגן לבדו) שייכת לפסקה שאחריה. */
function lineTokens(text, opts) {
  const lex = lexDocument(text, opts);
  const { tokens, lines } = tokenizeDetailed(lex.bodyLines, opts);
  const at = lines.filter((r) => r.tokenId != null).map((r) => [lex.bodyLineStart + r.bodyLineIndex, tokenNo(r.tokenId)]);
  return { tokens, of: (line) => { let lo = 0, hi = at.length - 1; if (hi < 0) return 0; while (lo < hi) { const m = (lo + hi) >> 1; if (at[m][0] >= line) hi = m; else lo = m + 1; } return at[lo][1]; } };
}

/** הטקסט שלפני המקום: גוף בלי הערות, או תוך ההערה כשהמקום נמצא בתוכה. */
function streamBefore(before, opts) {
  const open = String(opts.fnOpen || '').trim(), close = String(opts.fnClose || '').trim();
  let body = '', note = null;
  for (let i = 0; i < before.length; i++) {
    if (note == null && open && before.startsWith(open, i)) { note = ''; i += open.length - 1; continue; }
    if (note != null && close && before.startsWith(close, i)) { note = null; i += close.length - 1; continue; }
    if (note == null) body += before[i]; else note += before[i];
  }
  return { inNote: note != null, text: note != null ? note : body };
}

const bodyLinesOf = (pages) => {
  const byToken = new Map();
  for (const pg of pages) {
    if (/^(toc|blank|custom)/.test(pg.type)) continue;
    for (const ln of pg.lines || []) {
      if (ln.sourceTokenId == null || ln.kind === 'h3band-shadow' || (ln.area !== 'column' && ln.area !== 'spanning')) continue; // הערות צד נושאות את מספר הפסקה
      const n = tokenNo(ln.sourceTokenId);
      if (!byToken.has(n)) byToken.set(n, []);
      byToken.get(n).push({ page: pg.index, ln });
    }
  }
  return byToken;
};

/** כל היעדים שבספר, מהספר המעומד. */
function buildTable(result, anchors, lineOf, opts) {
  const { settings } = result, pages = result.pageModel.pages;
  const byToken = bodyLinesOf(pages);
  const numbered = (i) => { while (i < pages.length && pages[i].pageNumber == null) i++; return i < pages.length ? tocPageLabel(pages[i].pageNumber, settings) : ''; };
  const simans = new Map();
  const sm = require('../layout/structural-stamps').simanOfPages(result.pages, settings, 0);
  if (sm) sm.forEach((s, i) => { if (s.num) { const ln = result.pages[i].spanning.lines.find((l) => l.kind === 'heading' && l.level === 2); simans.set(tokenNo(ln.tokenId != null ? ln.tokenId : ln.meta.tokenId), s.num); } });
  const { placeOf } = require('../decoration/header-ranges');
  const table = Object.create(null);
  const anchorsAt = new Map();
  for (const a of anchors) { const n = lineOf(a.line); if (!anchorsAt.has(n)) anchorsAt.set(n, []); anchorsAt.get(n).push(a); }
  // כותרת שאינה שורה בטור: שער (H1) לפי עמוד השער, וכותרת צד לפי הפסקה שהיא עומדת לידה
  const gates = new Map((result.chapterStates || []).map((s) => [tokenNo(s.tokenId), s.page]));
  const last = tokenNo(result.tokens[result.tokens.length - 1].id);
  const pageOfHeading = (n, level) => {
    if (level <= 2 && !byToken.has(n) && gates.get(n) != null) return gates.get(n);
    for (let k = n; k <= last; k++) if (byToken.has(k)) return byToken.get(k)[0].page;
    return null;
  };
  let stack = []; // היחידות הפתוחות: [{level, name, num}]
  const unitsNow = () => { const u = {}; for (const s of stack) u[s.name] = s.num; return u; };
  for (const t of result.tokens) {
    const n = tokenNo(t.id), head = t.type === 'heading', text = head ? t.text : t.raw;
    const level = head ? t.level : 9;
    if (head) stack = stack.filter((s) => s.level < level);
    const m = UNIT_RX.exec(String(text || '').replace(/[\u0591-\u05C7]/g, ''));
    const daf = (placeOf(text) || {}).daf ? placeOf(text) : null;
    const add = (name, num) => { stack = stack.filter((s) => s.name !== name && (s.level < level || head)); stack.push({ level, name, num }); };
    if (simans.has(n)) add('סימן', toBareGematria(simans.get(n)));
    if (m && (new RegExp(`^${ORDINAL}$`).test(m[2]) || numeralOf(m[2]))) add(m[1], m[2]);
    if (daf) add('דף', daf.daf + (daf.amud ? ` ע"${daf.amud}` : ''));
    const lines = byToken.get(n) || [];
    if (head) {
      const page = pageOfHeading(n, level);
      putTarget(table, keyOf(text), { level, token: n, title: String(text).trim(), page, label: page != null ? numbered(page) : '', units: unitsNow() });
    }
    for (const a of anchorsAt.get(n) || []) {
      // העמוד של העוגן: לפי מספר האותיות שלפניו בפסקה
      const s = streamBefore(a.before, opts), want = s.inNote ? 0 : letters(s.text).length;
      let page = lines.length ? lines[0].page : null, sum = 0;
      for (const { page: p, ln } of lines) { page = p; sum += letters((ln.words || []).filter((w) => !w.mk).map((w) => w.text).join('')).length; if (sum > want) break; }
      putTarget(table, keyOf(a.name), { anchor: true, token: n, col: a.col, title: a.name, page, label: page != null ? numbered(page) : '', units: unitsNow() });
    }
  }
  return table;
}

/** מקומות המילים של ההפניה ⇐ מלבני קישור, אחד לכל שורה. */
function refLinks(pages, refs) {
  const links = [];
  if (!refs || !refs.length) return links;
  const body = bodyLinesOf(pages), notes = new Map();
  for (const pg of pages) for (const n of pg.footnotes || []) {
    const t = tokenNo(n.anchorId);
    if (!notes.has(t)) notes.set(t, []);
    for (const w of n.words || []) notes.get(t).push({ text: letters(w.text), page: pg.index, x: w.x, w: w.w, base: w.baselineY, size: (w.sizePt || 9) * 96 / 72 });
  }
  for (const r of refs) {
    const targetPage = r.page;
    if (targetPage == null) continue;
    const words = (r.inNote ? notes.get(r.token) || [] : (body.get(r.token) || []).flatMap(({ page, ln }) => (ln.words || []).map((w) => ({
      text: letters(w.text), page, x: w.x, w: w.w, base: ln.baselineY != null ? ln.baselineY : ln.y + ln.h * 0.75, size: (w.sizePt || ln.sizePt || 12) * 96 / 72
    })))).filter((w) => w.text);
    const hit = matchesOf(words.map((w) => w.text), r.words)[r.nth];
    if (hit == null) continue;
    let cur = null;
    for (const w of words.slice(hit, hit + r.words.length)) {
      if (cur && cur.page === w.page && Math.abs(cur.base - w.base) < 2) { const right = Math.max(cur.x + cur.w, w.x + w.w); cur.x = Math.min(cur.x, w.x); cur.w = right - cur.x; }
      else links.push(cur = { page: w.page, x: w.x, w: w.w, base: w.base, size: w.size, targetPage });
    }
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  return links.map((l) => ({ page: l.page, x: r2(l.x), y: r2(l.base - l.size * 0.85), w: r2(l.w), h: r2(l.size * 1.1), targetPage: l.targetPage }));
}
function matchesOf(words, want) {
  const out = [];
  for (let i = 0; i + want.length <= words.length; i++) {
    if (want.every((w, k) => (k === 0 ? words[i].endsWith(w) : k === want.length - 1 ? words[i + k].startsWith(w) : words[i + k] === w))) out.push(i);
  }
  return out;
}

/** מה שהמנוע צריך כדי לצייר את הקישורים, לפי הטקסט שהוחלף. */
function linkPlan(placed, lineOf, opts) {
  return placed.filter((p) => p.kind === 'ref' && p.target).map((p) => {
    const s = streamBefore(p.before, opts);
    const words = p.text.split(/\s+/).map(letters).filter(Boolean);
    const prior = (s.text + p.text).split(/\s+/).map(letters).filter(Boolean);
    return { token: lineOf(p.line), inNote: s.inNote, words, nth: Math.max(0, matchesOf(prior, words).length - 1), page: p.target.page };
  });
}

const optsOf = (s) => ({ endnotePrefix: s['en-line-prefix'], fnOpen: s['fn-delim-open'], fnClose: s['fn-delim-close'], keepGershayim: s['keep-gershayim'] === true });

/** עימוד של טקסט שיש בו סימוני הפניה. run = המנוע עצמו. */
function typesetWithRefs(run, text, settings, env = {}) {
  const marks = parseMarks(text);
  const opts = optsOf({ 'en-line-prefix': 'הערת סיום -', 'fn-delim-open': '[', 'fn-delim-close': ']', ...settings });
  const ctx = env.chapterContext || null;
  // מבנה השורות אינו תלוי במספרים, ולכן נקרא פעם אחת
  const { of: localToken } = lineTokens(substitute(text, marks, (m) => ({ text: m.words.join(' ') })).text, opts);
  const isAhead = (t, ref) => {
    const own = localToken(ref.line);
    if (ctx) { // פרק יחיד: מיקום היעד ידוע רק ביחס לפרק
      const start = ctx.tokenId != null ? tokenNo(ctx.tokenId) : 1;
      const mine = own - (ctx.firstToken || 0) + start - 1;
      return t.token !== mine ? t.token > mine : (t.col || 0) > ref.col;
    }
    return t.token !== own ? t.token > own : t.anchor ? t.col > ref.col : false;
  };
  for (const m of marks) m.col = m.start - (text.lastIndexOf('\n', m.start) + 1);
  const render = (table) => (m) => renderRef(m, table, isAhead);
  const once = (table, round) => {
    const sub = substitute(text, marks, render(table));
    const onProgress = env.onProgress && round > 1 ? (i) => env.onProgress({ ...i, label: `${i.label || ''} (הפניות, סבב ${round})`.trim() }) : env.onProgress;
    const result = run(sub.text, settings, { ...env, onProgress, _refsDone: true, refPlan: linkPlan(sub.placed, localToken, opts) });
    return { sub, result };
  };
  if (ctx) {
    const { sub, result } = once(ctx.refs || Object.create(null), 1);
    result.crossRefs = reportOf(sub.placed, 1, []);
    return result;
  }
  const anchors = marks.filter((m) => m.kind === 'anchor');
  let table = env.refSeed || Object.create(null), round = 0, r, open;
  for (;;) {
    r = once(table, ++round);
    const next = buildTable(r.result, r.sub.placed.filter((p) => p.kind === 'anchor'), localToken, opts);
    const now = render(next);
    open = r.sub.placed.filter((p) => p.kind === 'ref' && now(p).text !== p.text);
    const samePages = r.sub.placed.every((p) => p.kind !== 'ref' || !p.target || p.target.page === (now(p).target || {}).page);
    table = next;
    if ((!open.length && samePages) || round >= MAX_ROUNDS) break;
  }
  r.result.crossRefs = { ...reportOf(r.sub.placed, round, open.map((p) => ({ line: p.line, raw: p.raw, printed: p.text, actual: render(table)(p).text }))), anchors: anchors.length };
  for (const st of r.result.chapterStates || []) st.refs = table; // לעימוד פרק יחיד
  return r.result;
}

function reportOf(placed, rounds, unsettled) {
  const refs = placed.filter((p) => p.kind === 'ref');
  return { count: refs.length, rounds, unsettled, problems: refs.filter((p) => p.problem).map((p) => ({ line: p.line, start: p.start, end: p.end, raw: p.raw, name: p.name, problem: p.problem })) };
}

/** סימון שנראה כמו הפניה אך אינו מוכר, ולכן יודפס כמות שהוא. */
function strayMarks(text) {
  const own = parseMarks(text), out = [];
  if (text.indexOf('{{') < 0) return out;
  const near = new RegExp(`(?:${[ANCHOR, BACK, ...AHEAD, ...UNITS, 'עמוד', TITLE].join('|')})`);
  for (const m of text.matchAll(/\{\{[^\n]{0,120}?(?:\}\}|(?=\n|$))/g)) {
    if (near.test(m[0]) && !own.some((o) => o.start < m.index + m[0].length && o.end > m.index)) out.push({ start: m.index, end: m.index + Math.max(2, m[0].length) });
  }
  return out;
}

/** בדיקה לפני עימוד (הגהה): יעד שאינו קיים, או שם שיש ממנו כמה. */
function checkRefs(text, settings) {
  const marks = parseMarks(text);
  if (!marks.length) return [];
  const { tokens } = lineTokens(substitute(text, marks, (m) => ({ text: m.words.join(' ') })).text, optsOf(settings || {}));
  const table = Object.create(null);
  for (const t of tokens) if (t.type === 'heading') putTarget(table, keyOf(t.text), { level: t.level, title: t.text });
  for (const m of marks) if (m.kind === 'anchor') putTarget(table, keyOf(m.name), { anchor: true });
  return marks.filter((m) => m.kind === 'ref').map((m) => ({ ...m, problem: findTarget(table, m.name).problem || null })).filter((m) => m.problem);
}

module.exports = { parseMarks, hasMarks, keyOf, typesetWithRefs, refLinks, checkRefs, strayMarks, renderRef, findTarget, buildTable, VALUES, AHEAD, BACK, ANCHOR, MARK };
