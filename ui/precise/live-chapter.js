// ui/precise/live-chapter.js — עריכה מיידית: הפרק שנערך מתעמד לבדו ומוחלף בתצוגה
'use strict';

const { chapterSpans, splitChapters, headLines, pageStarts } = require('./chapter-map');
const { chapterPageRange, carriesFromPrevious, rebasePage } = require('../../engine/core/chapter-pages');

/** כמה זמן אחרי התו האחרון הפרק מתעמד — שלא יהיו קפיצות תוך כדי הקלדה. */
const IDLE_MS = 900;
/** הזזת המפרידים עם הטקסט בזמן הקלדה. */
const SHIFT_MS = 120;
/** שינוי ביותר פרקים מזה (תיקון כולל, הדבקה) — נשאר לעימוד מלא. */
const MAX_CHAPTERS = 6;

const tokenNo = (id) => Number(String(id).slice(1));

/** אורך התחילית המשותפת של שתי מחרוזות (חיפוש בינארי על השוואה מהירה). */
function commonPrefix(a, b) {
  let lo = 0, hi = Math.min(a.length, b.length);
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (a.slice(lo, mid) === b.slice(lo, mid)) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/**
 * @param {{requestChapter:(req:object)=>Promise<object>, onPages:Function, onMarks:Function, onNotice:Function,
 *   delayMs?:number, setTimer?:Function, clearTimer?:Function}} o
 */
function createLiveChapters(o) {
  const setT = o.setTimer || ((f, ms) => setTimeout(f, ms));
  const clearT = o.clearTimer || ((t) => clearTimeout(t));
  let base = null;   // {meta, chapters[], settings, fn, model}; null ⇒ אין עדכון מיידי
  let text = '';
  let marksText = '';
  let settled = '';  // הטקסט האחרון שטופל
  let gen = 0, timer = null, shiftTimer = null, running = false;

  const fnOpts = (s) => ({ endnotePrefix: s['en-line-prefix'], fnOpen: s['fn-delim-open'], fnClose: s['fn-delim-close'], keepGershayim: s['keep-gershayim'] === true });

  function startsOf(chText, pages, tokenBase) {
    return pageStarts(chText, pages, tokenBase, base.fn);
  }

  /** עצירת העדכונים שבדרך (עימוד מלא מתחיל). המפרידים והסמן ממשיכים לפעול. */
  function pause() {
    gen++; running = false;
    if (timer != null) clearT(timer);
    if (shiftTimer != null) clearT(shiftTimer);
    timer = shiftTimer = null;
  }

  /** תוצאת עימוד מלא — נקודת הבסיס לכל עדכון. */
  function setFull(fullText, result, model, settings) {
    pause();
    base = null; text = marksText = settled = fullText;
    if (!model || /\r/.test(fullText)) { o.onMarks([], null); return; }
    const { meta, spans, chapters } = splitChapters(fullText, result.chapterStates);
    const pages = model.pages;
    base = { meta, settings: { ...settings }, fn: fnOpts(settings), model, live: !!chapters };
    if (!chapters) { // חלוקה שאינה תואמת: מפרידים כן, עדכון מיידי לא
      const from = spans.length ? spans[0].start : 0;
      base.chapters = [{ start: from, end: fullText.length, first: 0, starts: startsOf(fullText.slice(from), pages, 0) }];
    } else {
      base.chapters = chapters.map((c, i) => {
        const limit = chapters[i + 1] ? chapters[i + 1].state.page : pages.length;
        const { first, last, gate } = chapterPageRange(pages, c.state.page, limit);
        return {
          start: c.start, end: c.end, text: c.text, state: c.state, first, last, gate,
          carry: i > 0 && carriesFromPrevious(pages, c.state, limit),
          starts: first < 0 ? [] : startsOf(c.text, pages.slice(first, last + 1), tokenNo(c.state.tokenId) - 1)
        };
      });
      base.live = base.chapters.every((c) => c.first >= 0);
    }
    o.onMarks(segments(), null);
  }

  /** קטעי העורך: לכל פרק טווח התווים ומפרידי העמודים שבו. */
  function segments() {
    return base.chapters.map((c) => ({
      start: c.start, end: c.end,
      marks: c.starts.map((s, i) => (s == null ? null : { caret: c.start + s, pageIndex: c.first + i })).filter(Boolean)
    }));
  }

  /** הזזת הטווחים והמפרידים לפי העריכה, עד שהפרק יתעמד. */
  function shiftTo(next) {
    if (!base || next === marksText) return;
    const at = commonPrefix(marksText, next);
    let tail = 0;
    const max = Math.min(marksText.length, next.length) - at;
    while (tail < max && marksText.charCodeAt(marksText.length - 1 - tail) === next.charCodeAt(next.length - 1 - tail)) tail++;
    const oldEnd = marksText.length - tail, d = next.length - marksText.length;
    const move = (p) => (p <= at ? p : p >= oldEnd ? p + d : Math.min(p, at));
    for (const c of base.chapters) {
      const s = c.start;
      const abs = c.starts.map((x) => (x == null ? null : move(s + x)));
      c.start = move(s); c.end = c === base.chapters[base.chapters.length - 1] ? next.length : move(c.end);
      c.starts = abs.map((x) => (x == null ? null : Math.max(0, x - c.start)));
    }
    marksText = next;
  }

  function onEdit(next) {
    text = next;
    if (!base) return;
    if (timer != null) clearT(timer);
    timer = setT(() => { timer = null; run(); }, o.delayMs || IDLE_MS);
    if (shiftTimer == null) shiftTimer = setT(() => { // המפרידים זזים עם הטקסט עוד לפני העימוד
      shiftTimer = null;
      if (!base || text === marksText) return;
      const at = commonPrefix(marksText, text);
      let k = 0;
      while (k + 1 < base.chapters.length && base.chapters[k + 1].start <= at) k++;
      const n = chapterSpans(text).spans.length;
      shiftTo(text);
      o.onMarks(segments(), n === base.chapters.length ? { from: Math.max(0, k - 1), to: k } : null, true);
    }, SHIFT_MS);
  }

  async function run() {
    if (running || !base) return;
    running = true;
    const myGen = gen;
    try {
      const sent = settled = text;
      const { meta, spans } = chapterSpans(sent);
      if (!base.live || meta !== base.meta || spans.length !== base.chapters.length) {
        shiftTo(sent);
        o.onMarks(segments(), null);
        o.onNotice('structure');
        return;
      }
      const dirty = [];
      spans.forEach((s, i) => { if (sent.slice(s.start, s.end) !== base.chapters[i].text) dirty.push(i); });
      if (!dirty.length) { shiftTo(sent); o.onMarks(segments(), null); return; }
      if (dirty.length > MAX_CHAPTERS) { shiftTo(sent); o.onMarks(segments(), null); o.onNotice('many'); return; }
      let delta = 0, done = -1;
      for (const i of dirty) {
        if (i <= done) continue;
        const r = await typesetGroup(sent, spans, i, myGen);
        if (!r) return; // הוחלף בעימוד מלא
        delta += r.delta; done = r.b;
      }
      o.onNotice(delta ? 'pages' : 'done', delta);
    } catch (e) {
      if (myGen === gen) o.onNotice('error', e);
    } finally {
      if (myGen === gen) {
        running = false;
        if (text !== settled && timer == null) onEdit(text);
      }
    }
  }

  async function typesetGroup(sent, spans, i, myGen) {
    const ch = base.chapters;
    let a = i, b = i;
    while (a > 0 && ch[a].carry) a--;
    while (b + 1 < ch.length && ch[b + 1].carry) b++;
    let r;
    for (;;) {
      const nextCh = spans[b + 1];
      r = await o.requestChapter({
        meta: base.meta, text: sent.slice(spans[a].start, spans[b].end),
        tail: nextCh ? headLines(sent.slice(nextCh.start, nextCh.end)) : '',
        settings: base.settings, state: ch[a].state, firstPage: ch[a].first, gatePage: ch[a].gate
      });
      if (myGen !== gen) return null;
      if (!r.spills || b + 1 >= ch.length) break;
      b++; // הערה גולשת לפרק הבא — גם הוא מתעמד
      while (b + 1 < ch.length && ch[b + 1].carry) b++;
    }
    // מיקום הפרקים שבקבוצה בתוך העמודים החדשים
    const heads = r.states.filter((s, k, arr) => k === 0
      || !(tokenNo(s.tokenId) === tokenNo(arr[k - 1].tokenId) + 1 && arr[k - 1].level != null && arr[k - 1].level <= 2));
    if (heads.length !== b - a + 1 || heads.some((h) => h.page == null)) throw new Error('chapter-structure');
    const f0 = ch[a].first, oldLast = ch[b].last, delta = r.pages.length - (oldLast - f0 + 1);
    const old = base.model;
    const pages = old.pages.slice(0, f0).concat(r.pages,
      delta ? old.pages.slice(oldLast + 1).map((p) => rebasePage(p, p.index + delta)) : old.pages.slice(oldLast + 1));
    const changed = r.pages.map((_, k) => f0 + k);
    if (r.gate && ch[a].gate >= 0) {
      const g = old.pages[ch[a].gate];
      pages[ch[a].gate] = { ...r.gate, pageNumber: g.pageNumber, folioDisplay: g.folioDisplay };
      changed.push(ch[a].gate);
    }
    const mv = (n) => (typeof n === 'number' && n > oldLast ? n + delta : n);
    const doc = old.document || {};
    base.model = {
      ...old, pages,
      document: delta ? {
        ...doc, plannedPages: pages.length,
        outline: (doc.outline || []).map((x) => ({ ...x, page: mv(x.page) })),
        tocLinks: (doc.tocLinks || []).map((x) => ({ ...x, targetPage: mv(x.targetPage) }))
      } : doc
    };
    // עדכון רשומות הפרקים: קודם הזזה כללית לפי הטקסט, ואז הפרקים שהתעמדו
    shiftTo(sent);
    for (let k = b + 1; k < ch.length; k++) {
      ch[k].first += delta; ch[k].last += delta;
      if (ch[k].gate >= 0) ch[k].gate += delta;
    }
    for (let k = a; k <= b; k++) {
      const h = heads[k - a], n = heads[k - a + 1];
      const lim = n ? n.page - f0 : r.pages.length;
      const rg = k === a ? chapterPageRange(r.pages, 0, lim) : chapterPageRange(r.pages, h.page - f0, lim);
      const own = r.pages.slice(rg.first, rg.last + 1);
      const c = ch[k];
      c.start = spans[k].start; c.end = spans[k].end;
      c.text = sent.slice(c.start, c.end);
      c.first = f0 + rg.first; c.last = f0 + rg.last;
      if (k > a) {
        c.gate = rg.gate >= 0 ? f0 + rg.gate : -1;
        c.carry = carriesFromPrevious(r.pages, { ...h, page: h.page - f0 }, lim);
        c.state = { ...c.state, note: h.note, custom: h.custom };
      }
      c.starts = startsOf(c.text, own, tokenNo(h.tokenId) - 1);
    }
    o.onPages(base.model, changed, delta);
    shiftTo(text); // הקלדה שנוספה בינתיים
    o.onMarks(segments(), { from: a, to: b });
    return { delta, b };
  }

  return {
    setFull, onEdit, run,
    pause,
    clear: () => { pause(); base = null; },
    /** תו בטקסט ← עמוד; עמוד ← התו שפותח אותו. */
    caretToPage(ch) {
      if (!base) return null;
      let best = null;
      for (const c of base.chapters) {
        if (best != null && c.start > ch) break;
        c.starts.forEach((s, i) => { if (s != null && (best == null || c.start + s <= ch)) best = c.first + i; });
      }
      return best;
    },
    pageToCaret(page) {
      if (!base) return null;
      for (const c of base.chapters) {
        const s = c.starts[page - c.first];
        if (page >= c.first && s != null) return c.start + s;
      }
      return null;
    },
    isActive: () => !!(base && base.live),
    isBusy: () => running || timer != null
  };
}

module.exports = { createLiveChapters, commonPrefix, IDLE_MS };
