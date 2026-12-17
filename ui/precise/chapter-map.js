// ui/precise/chapter-map.js — חלוקת הטקסט לפרקים, והתאמת תחילת כל עמוד לתו המדויק בעורך
'use strict';

const { lexDocument, HEADING_RE } = require('../../engine/parser/dfa-lexer');
const { tokenizeDetailed } = require('../../engine/parser/block-tokenizer');
const { parseMarks } = require('../../engine/core/cross-refs');

/** סימוני ההפניות מוחלפים ברווחים באותו אורך: שמם אינו מודפס, ועוגן לבדו בשורה אינו פסקה. */
function blankMarks(text) {
  let out = text;
  for (const m of parseMarks(text)) out = out.slice(0, m.start) + (m.kind === 'anchor' ? ' '.repeat(m.end - m.start) : ('ה' + ' '.repeat(m.end - m.start - 1))) + out.slice(m.end);
  return out;
}

/** רמת כותרת שפותחת פרק (0–2), או null. «חלק» = 1, «הקדמה» = 0 כמו במפענח. */
function chapterLevel(line) {
  const t = line.trim();
  const m = HEADING_RE.exec(t);
  if (!m) return null;
  const lv = m[2] != null ? Number(m[2]) : (/^חלק/.test(t) ? 1 : 0);
  return lv <= 2 ? lv : null;
}

/** מיקומי הפרקים בטקסט. כותרות 0–2 צמודות (בלי גוף ביניהן) הן פרק אחד. */
function chapterSpans(text) {
  const lex = lexDocument(text);
  const lines = text.split('\n');
  let pos = 0;
  for (let i = 0; i < lex.bodyLineStart && i < lines.length; i++) pos += lines[i].length + 1;
  const meta = text.slice(0, Math.max(0, Math.min(text.length, pos) - 1));
  const spans = [];
  let onlyHeads = false;
  for (let i = lex.bodyLineStart; i < lines.length; i++) {
    const ln = lines[i];
    if (ln.trim()) {
      const head = chapterLevel(ln) != null;
      if (!spans.length || (head && !onlyHeads)) spans.push({ start: pos, end: text.length });
      onlyHeads = head;
      if (spans.length > 1 && spans[spans.length - 1].start === pos) spans[spans.length - 2].end = pos;
    }
    pos += ln.length + 1;
  }
  return { meta, spans };
}

/** שיוך כל פרק למצב שהמנוע רשם בפתיחתו. chapters=null כשהחלוקות אינן תואמות. */
function splitChapters(text, states) {
  const { meta, spans } = chapterSpans(text);
  const idx = (s) => Number(String(s.tokenId).slice(1));
  const heads = (states || []).filter((s, i, a) => i === 0 || !(idx(s) === idx(a[i - 1]) + 1 && a[i - 1].level != null && a[i - 1].level <= 2));
  if (heads.length !== spans.length || heads.some((h) => h.page == null)) return { meta, spans, chapters: null };
  return { meta, spans, chapters: spans.map((s, i) => ({ ...s, text: text.slice(s.start, s.end), state: heads[i] })) };
}

/** הכותרות שפותחות פרק (בלי גופו) — «זנב» לעימוד הפרק שלפניו. */
function headLines(chapterText) {
  const out = [];
  for (const ln of chapterText.split('\n')) {
    if (!ln.trim()) continue;
    if (chapterLevel(ln) == null) break;
    out.push(ln);
  }
  return out.join('\n');
}

const LETTER = /[א-תA-Za-z0-9]/;
const lettersOf = (t) => String(t).replace(/[^א-תA-Za-z0-9]/g, '');

/** אותיות הגוף בקטע מקור (בלי הערות ובלי ##…##) עם מיקומן. */
function bodyLetters(text, from, to, open, close) {
  let letters = '';
  const at = [];
  let depth = 0;
  for (let i = from; i < to; i++) {
    if (open && text.startsWith(open, i)) { depth++; i += open.length - 1; continue; }
    if (depth && close && text.startsWith(close, i)) { depth--; i += close.length - 1; continue; }
    if (text.startsWith('##', i)) {
      const e = text.indexOf('##', i + 2);
      if (e > 0 && e < to) { i = e + 1; continue; }
    }
    if (!depth && LETTER.test(text[i])) { letters += text[i]; at.push(i); }
  }
  return { letters, at };
}

/**
 * תחילת כל עמוד בטקסט — לפי המילה הראשונה שלו, גם כשהעמוד מתחלף באמצע פסקה.
 * האות הראשונה מאותרת לפי תוכן השורה, בסמוך למספר האותיות שכבר הודפסו מאותה פסקה.
 * @returns {Array<number|null>} היסט בתוך text לכל עמוד; null = עמוד בלי גוף (שער, תוכן, ריק)
 */
function pageStarts(source, pages, tokenBase, opts = {}) {
  const text = blankMarks(source);
  const open = opts.fnOpen != null ? String(opts.fnOpen).trim() : '[';
  const close = opts.fnClose != null ? String(opts.fnClose).trim() : ']';
  const lines = text.split('\n');
  const startOf = [0];
  for (const ln of lines) startOf.push(startOf[startOf.length - 1] + ln.length + 1);
  const { tokens, lines: recs } = tokenizeDetailed(lines, opts);
  const real = recs.filter((r) => r.kind !== 'blank');
  const ranges = new Map(); // מספר טוקן ← {from,to}
  let before = 0;
  for (let i = 0; i < real.length; i++) {
    const r = real[i];
    const own = r.tokenId != null ? Number(String(r.tokenId).slice(1)) : before + (r.editorialTokenIds || []).length;
    const range = { from: startOf[r.bodyLineIndex], to: Math.min(text.length, real[i + 1] ? startOf[real[i + 1].bodyLineIndex] : text.length) };
    for (let n = before + 1; n <= own; n++) ranges.set(n, range);
    before = own;
  }
  const headOf = (n) => { // כותרות צד והערות עורך שלפני הפסקה שייכות לעמוד שלה
    let k = n;
    while (k > 1 && !placed.has(k - 1) && tokens[k - 2] && tokens[k - 2].type !== 'endnote') k--;
    return ranges.get(k).from;
  };
  const placed = new Set();
  const printed = new Map(); // מספר טוקן ← כמה אותיות גוף הודפסו עד כה
  const cache = new Map();
  return pages.map((pg) => {
    const body = (pg.lines || []).filter((l) => (l.area === 'column' || l.area === 'spanning') && l.sourceTokenId != null
      && l.kind !== 'h3band-shadow' && (l.words || []).length);
    let min = Infinity;
    for (const l of body) { const n = Number(String(l.sourceTokenId).slice(1)) - tokenBase; if (n >= 1 && n < min) min = n; }
    let start = null;
    const range = ranges.get(min);
    if (range) {
      const done = printed.get(min) || 0;
      if (!placed.has(min)) start = headOf(min);
      else {
        if (!cache.has(min)) cache.set(min, bodyLetters(text, range.from, range.to, open, close));
        const src = cache.get(min);
        const line = body.find((l) => Number(String(l.sourceTokenId).slice(1)) - tokenBase === min);
        const first = lettersOf(line.words.map((w) => w.text).join(''));
        let at = -1;
        for (const len of [40, 24, 14, 8, 5]) {
          const key = first.slice(0, len);
          if (!key) break;
          const a = src.letters.indexOf(key, done), b = src.letters.lastIndexOf(key, done);
          at = a < 0 ? b : (b < 0 || a - done <= done - b ? a : b);
          if (at >= 0) break;
        }
        if (at < 0) at = Math.min(done, src.at.length - 1);
        start = src.at.length ? src.at[at] : range.from;
        while (start > range.from && !/\s/.test(text[start - 1])) start--; // פיסוק שלפני האות הראשונה
      }
    }
    for (const l of body) {
      const n = Number(String(l.sourceTokenId).slice(1)) - tokenBase;
      placed.add(n);
      printed.set(n, (printed.get(n) || 0) + lettersOf(l.words.map((w) => w.text).join('')).length);
    }
    return start;
  });
}

module.exports = {
  pageStarts, bodyLetters, lettersOf,
  headLines, chapterSpans, splitChapters, tokenizeDetailed };
