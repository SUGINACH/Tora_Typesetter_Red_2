// audit/edition.js — מהדורה יציבה: מה זז בין מהדורה שנדפסה לבין העימוד הנוכחי. קריאה בלבד.
//
// ספרים אחרים מפנים לעמוד. «חותם» המהדורה שומר לכל עמוד את מספרו, את מילותיו הראשונות ואת
// מספר המילים שבו, ולכל כותרת את עמודה. ההשוואה מאתרת את אותן מילים בעימוד החדש, ולכן היא
// עובדת גם אחרי שהטקסט תוקן.
'use strict';

const { normalizeWord } = require('../engine/index/source-refs');

const HEAD_WORDS = 12;      // מילים שנשמרות מתחילת כל עמוד
const GRAM = 3;             // רצף מילים לחיפוש
const MIN_MATCH = 5;        // פחות מזה אינו זיהוי
const BODY = /^(column|spanning)$/;
const SKIP_KIND = /^h3band/; // כפילות של כותרת 3 לצורך הציור

const norm = (w) => normalizeWord(String(w)).replace(/[^א-תA-Za-z0-9]/g, '');
const plain = (ln) => [...(ln.windowWords || []), ...ln.words.map((w) => w.text)];
const labelOf = (p) => String(p.folioDisplay || p.pageNumber);

/** רצף מילות הגוף של הספר, וגבולות העמודים הממוספרים בתוכו. */
function streamOf(model) {
  const words = [], pages = [], heads = [];
  for (const p of model.pages) {
    if (p.pageNumber == null || /^(toc|index|blank|shaar|custom)/.test(p.type)) continue;
    const start = words.length;
    let h = null;
    for (const ln of p.lines) {
      if (!BODY.test(ln.area) || SKIP_KIND.test(ln.kind) || !ln.words) continue;
      const own = plain(ln);
      if (ln.kind === 'heading') {
        if (h && h.token === ln.sourceTokenId) h.text += ' ' + own.join(' ');
        else heads.push(h = { token: ln.sourceTokenId, level: ln.level, text: own.join(' '), page: pages.length });
      } else h = null;
      for (const w of own) { const n = norm(w); if (n) words.push(n); }
    }
    if (words.length > start) pages.push({ index: p.index, label: labelOf(p), start, end: words.length });
    else while (heads.length && heads[heads.length - 1].page === pages.length) heads.pop();
  }
  return { words, pages, heads };
}

/** @returns {object} — חותם קצר לשמירה בקובץ הפרויקט */
function editionStamp(model, at) {
  const s = streamOf(model);
  return {
    v: 1, at: at || null,
    pages: s.pages.map((p) => [p.label, p.end - p.start, s.words.slice(p.start, Math.min(p.end, p.start + HEAD_WORDS)).join(' ')]),
    heads: s.heads.map((h) => [h.level, h.text.trim(), h.page])
  };
}

const validStamp = (s) => !!s && s.v === 1 && Array.isArray(s.pages) && s.pages.length > 0 && Array.isArray(s.heads)
  && s.pages.every((p) => Array.isArray(p) && typeof p[2] === 'string' && p[1] > 0);

/** מספר עמוד שחוזר בספר (מספור שמתחיל מחדש) — מזוהה לפי מספרו הסידורי בין בעלי אותו מספר. */
function keyed(labels) {
  const seen = new Map();
  return labels.map((l) => { const n = seen.get(l) || 0; seen.set(l, n + 1); return l + '#' + n; });
}

/**
 * @param {object} stamp — מ-editionStamp
 * @param {object} model — PageModel של העימוד הנוכחי
 * @returns {{pages:Array, ranges:Array, heads:Array, otherBook:boolean, same:number, moved:number, before:number, now:number}}
 *   pages: {label, index (עמוד בעל אותו מספר, או null), same, stay (החלק שנשאר בו, 0–1), known,
 *     shift (כמה עמודים זז עיקר הטקסט)}; ranges: רצפי עמודים שזזו, עם טווח ההזזה
 */
function compareEdition(stamp, model) {
  const now = streamOf(model);
  const W = now.words;
  const grams = new Map();
  for (let i = 0; i + GRAM <= W.length; i++) {
    const g = W[i] + ' ' + W[i + 1] + ' ' + W[i + 2];
    const a = grams.get(g);
    if (a) a.push(i); else grams.set(g, [i]);
  }
  /** המקום שבו מתחיל העמוד הישן. שוויון בין כמה מקומות — הקרוב למקום הצפוי. */
  const locate = (head, expected) => {
    const hw = head.split(' ');
    const need = Math.min(MIN_MATCH, hw.length);
    const tried = new Set();
    let best = null;
    for (let k = 0; k + GRAM <= hw.length; k++) {
      for (const at of grams.get(hw[k] + ' ' + hw[k + 1] + ' ' + hw[k + 2]) || []) {
        const p = at - k;
        if (tried.has(p)) continue;
        tried.add(p);
        let n = 0;
        for (let j = 0; j < hw.length; j++) if (W[p + j] === hw[j]) n++;
        const far = Math.abs(p - expected);
        if (n >= need && (!best || n > best.n || (n === best.n && far < best.far))) best = { p: Math.max(0, p), n, far };
      }
    }
    return best ? best.p : null;
  };
  const starts = [], known = [];
  let expected = 0;
  for (const [, count, head] of stamp.pages) {
    const at = locate(head, expected);
    known.push(at != null);
    starts.push(at != null ? at : Math.min(expected, W.length));
    expected = starts[starts.length - 1] + count;
  }
  const byKey = new Map();
  keyed(now.pages.map((p) => p.label)).forEach((k, i) => byKey.set(k, now.pages[i]));
  const keys = keyed(stamp.pages.map((p) => p[0]));
  /** מקומו של העמוד שהמילה ה-w נמצאת בו, ברצף העמודים החדש. */
  const pageAt = (w) => { let a = 0, b = now.pages.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (now.pages[m].start <= w) a = m; else b = m - 1; } return a; };
  const pages = stamp.pages.map(([label, count], i) => {
    const s = starts[i];
    const next = i + 1 < starts.length ? starts[i + 1] : W.length;
    // העמוד הבא אינו רצוף (קטע שעבר מקום או נמחק) — האורך המקורי
    const e = next > s && next - s < count * 2 + 40 ? next : Math.min(W.length, s + count);
    const p = byKey.get(keys[i]);
    const inside = p ? Math.max(0, Math.min(e, p.end) - Math.max(s, p.start)) : 0;
    return { label, index: p ? p.index : null, same: !!p && p.start === s && p.end === e, stay: e > s ? inside / (e - s) : 0, known: known[i], startMoved: !p || p.start !== s,
      shift: p && e > s && known[i] ? pageAt(Math.floor((s + e - 1) / 2)) - now.pages.indexOf(p) : null };
  });
  // רצפים של עמודים שזזו. הסיבה נמצאת בעמוד הראשון שבכל רצף
  const ranges = [];
  pages.forEach((p, i) => {
    if (p.same) return;
    const last = ranges[ranges.length - 1];
    if (last && last.to === i - 1 && p.startMoved) last.to = i;
    else ranges.push({ from: i, to: i });
  });
  for (const r of ranges) {
    const own = pages.slice(r.from, r.to + 1), shifts = own.map((p) => p.shift).filter((x) => x != null);
    Object.assign(r, { count: own.length, first: own[0].label, last: own[own.length - 1].label, index: (own.find((p) => p.index != null) || { index: null }).index, stay: Math.min(...own.map((p) => p.stay)),
      shiftMin: Math.min(...shifts), shiftMax: Math.max(...shifts), toEnd: r.to === pages.length - 1 });
    if (!shifts.length) r.shiftMin = r.shiftMax = null;
  }
  return { pages, ranges, heads: movedHeads(stamp, now), otherBook: known.filter(Boolean).length * 3 < known.length, same: pages.filter((p) => p.same).length, moved: pages.filter((p) => p.stay < 0.5).length, before: pages.length, now: now.pages.length };
}

/** כותרות שעברו עמוד, נוספו או נמחקו. כותרת בעלת אותו שם — לפי הסדר. */
function movedHeads(stamp, now) {
  const key = (level, text) => level + '|' + text.split(/\s+/).map(norm).filter(Boolean).join(' ');
  const old = new Map();
  keyed(stamp.heads.map((h) => key(h[0], h[1]))).forEach((k, i) => old.set(k, stamp.heads[i]));
  const out = [];
  keyed(now.heads.map((h) => key(h.level, h.text))).forEach((k, i) => {
    const h = now.heads[i], p = now.pages[h.page], was = old.get(k);
    if (!p) return;
    old.delete(k);
    const from = was && stamp.pages[was[2]] ? stamp.pages[was[2]][0] : null;
    if (from !== p.label) out.push({ kind: was ? 'moved' : 'new', level: h.level, text: h.text.trim(), from, to: p.label, index: p.index });
  });
  for (const h of old.values()) out.push({ kind: 'gone', level: h[0], text: h[1], from: stamp.pages[h[2]] ? stamp.pages[h[2]][0] : null, to: null, index: null });
  return out;
}

module.exports = { editionStamp, compareEdition, validStamp };
