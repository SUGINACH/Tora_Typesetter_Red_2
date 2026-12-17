// audit/proof-runner.js — ניסיונות ההגהה: עימוד הפרק עם השינוי המוצע, והוכחה שהבעיה נפתרה.
//
// המנוע רץ כאן כמו בעריכה מיידית: פרק אחד, אותן הגדרות. הצעה מוחזרת רק אם הממצא נעלם
// מהעמוד וסכום המתיחות בפרק ירד, כלומר הבעיה לא עברה לעמוד אחר.
'use strict';

const { tensionMap, textOf } = require('./tension');
const { amountsFor, paragraphsOf, trialText, PLACES } = require('./edit-amounts');
const { parseAbbreviations, replacementsIn, pick, applyReplacements } = require('./abbreviations');
const { splitChapters, headLines } = require('../ui/precise/chapter-map');
const { chapterPageRange, carriesFromPrevious } = require('../engine/core/chapter-pages');
const { typesetChapter } = require('../engine/core/chapter-typeset');
const { mapTokensToRawLines } = require('../engine/audit/editing-recommendations');
const { detectSparseLines } = require('../engine/audit/sparse-lines');

const MAX_PARAGRAPHS = 5;   // פסקאות שמנסים לכל כיוון
const MAX_TRIALS = 90;      // עימודי פרק לכל ממצא
const LAYOUT = new Set(['hole', 'columns', 'bottom', 'widow']);
const tokenNo = (id) => Number(String(id).slice(1));

/** מפת המתיחות של הספר כולו, מתוצאת העימוד. */
function bookTension(result) {
  return tensionMap(result.pages, { sparse: detectSparseLines(result.pageModel.pages).findings });
}

/** הפרק שהעמוד שייך לו. פרקים שהערה גולשת ביניהם נבדקים יחד, כמו בעריכה מיידית. */
function chapterOfPage(text, result, page) {
  const { meta, chapters } = splitChapters(text, result.chapterStates);
  if (!chapters) return null;
  const pages = result.pageModel.pages;
  const ranges = chapters.map((c, i) => {
    const limit = chapters[i + 1] ? chapters[i + 1].state.page : pages.length;
    return { ...c, ...chapterPageRange(pages, c.state.page, limit), carry: i > 0 && carriesFromPrevious(pages, c.state, limit) };
  });
  let a = ranges.findIndex((c) => page >= c.first && page <= c.last), b = a;
  if (a < 0) return null;
  while (a > 0 && ranges[a].carry) a--;
  while (b + 1 < ranges.length && ranges[b + 1].carry) b++;
  const next = ranges[b + 1];
  return { ...ranges[a], meta, end: ranges[b].end, last: ranges[b].last, text: text.slice(ranges[a].start, ranges[b].end), tail: next ? headLines(next.text) : '' };
}

function createProofRunner({ text, result, settings, env, typeset, abbreviations }) {
  const abbr = parseAbbreviations(abbreviations);
  const run = (ch, chapterText) => {
    const r = typesetChapter({ meta: ch.meta, text: chapterText, tail: ch.tail, settings, state: ch.state, firstPage: ch.first, gatePage: ch.gate },
      { ...env, keepRaw: true, wantRecommendations: false, noRecommendations: true }, typeset);
    const { result: raw, first, last } = r.raw;
    const pages = raw.pages.slice(0, last + 2); // עמוד נוסף — כדי לזהות את סוף הפרק
    const t = tensionMap(pages);
    const own = t.pages.filter((p) => p.page >= first && p.page <= last);
    return { pages: raw.pages.slice(first, last + 1), first, tokenBase: r.tokenBase, tension: own, total: own.reduce((s, p) => s + p.weight, 0), count: last - first + 1, preserved: raw.contentPreserved, spills: r.spills };
  };
  const itemOn = (t, page, item) => {
    const p = t.tension.find((x) => x.page - t.first === page);
    if (!p) return null;
    if (item.kind === 'short') return p.items.find((x) => x.kind === 'short' && x.text === item.text) || null;
    const weight = p.items.reduce((s, x) => s + (LAYOUT.has(x.kind) ? x.weight : 0), 0); // בעיות העימוד של העמוד כולו
    return weight > 0 ? { weight } : null;
  };
  const solved = (base, after, page, item) => {
    if (!after || after.spills !== base.spills || after.preserved === false) return false;
    if (Math.abs(after.count - base.count) > 1) return false;
    const w = itemOn(base, page, item).weight;
    const left = itemOn(after, page, item);
    return (!left || left.weight < w * 0.3) && after.total <= base.total - w * 0.5;
  };

  /**
   * @param {{page:number, kind:string, text?:string}} item — ממצא ממפת המתיחות; בעיות עימוד נפתרות לכל העמוד יחד
   * @returns {Promise<{ok:boolean, reason?:string, suggestions:Array, trials:number}>}
   */
  async function suggest(item, { onProgress, shouldCancel } = {}) {
    const fail = (reason, trials = 0) => ({ ok: false, reason, suggestions: [], trials });
    const ch = chapterOfPage(text, result, item.page);
    if (!ch) return fail('chapter');
    const tick = async () => { await new Promise((res) => setTimeout(res, 0)); if (shouldCancel && shouldCancel()) throw Object.assign(new Error('cancelled'), { cancelled: true }); };
    const base = run(ch, ch.text);
    const page = item.page - ch.first;
    if (!itemOn(base, page, item)) return fail('differs', 1);
    // מיקום כל פסקה בטקסט הפרק
    const map = mapTokensToRawLines((ch.meta ? ch.meta + '\n' : '') + '\n' + ch.text);
    if (!map) return fail('mapping', 1);
    const skip = (ch.meta ? ch.meta.split('\n').length : 0) + 1;
    const lineStart = [0];
    for (let i = 0; i < ch.text.length; i++) if (ch.text[i] === '\n') lineStart.push(i + 1);
    const srcRange = (tokenId) => {
      const n = tokenNo(tokenId) - base.tokenBase;
      const k = map.tokens.findIndex((t) => tokenNo(t.id) === n);
      if (k < 0 || map.tokens[k].type !== 'paragraph') return null;
      const from = lineStart[map.tokenLineIdx.get(map.tokens[k].id) - skip];
      const nx = map.tokens[k + 1];
      let to = nx ? lineStart[map.tokenLineIdx.get(nx.id) - skip] : ch.text.length;
      if (from == null || to == null) return null;
      while (to > from && /\s/.test(ch.text[to - 1])) to--;
      if (ch.text.slice(from, to).includes('{{')) return null; // סימון הפניה: הטקסט המודפס אינו הטקסט שבעורך
      return { from, to };
    };
    const cands = { add: [], del: [] };
    for (const p of paragraphsOf(base.pages).values()) {
      if (p.from > page) continue;
      if (item.kind === 'short' && (p.to !== page || textOf(p.lines[p.lines.length - 1]) !== item.text)) continue; // הפסקה עצמה בלבד
      const amt = amountsFor(p.lines);
      if (amt && item.kind === 'short') amt.add = amt.short;
      const at = amt && srcRange(p.tokenId);
      if (!at) continue;
      const far = 12 * Math.max(0, page - p.to);
      if (amt.add[1] > amt.add[0]) cands.add.push({ p, at, lines: amt.lines, lineChars: amt.lineChars, range: amt.add, cost: amt.add[0] + far });
      if (amt.del[1] > amt.del[0] && amt.lines > (item.kind === 'short' ? 1 : 2)) cands.del.push({ p, at, lines: amt.lines, lineChars: amt.lineChars, range: amt.del, cost: amt.del[0] + far });
    }
    let trials = 1;
    const attempt = async (c, sign, count, place) => {
      if (trials >= MAX_TRIALS) return null;
      await tick();
      const src = ch.text.slice(c.at.from, c.at.to);
      const tr = trialText(src, sign * count, place);
      if (!tr) return undefined; // אין מקום כזה בפסקה — אינו כישלון
      trials++;
      if (onProgress) onProgress({ trials });
      let after = null;
      try { after = run(ch, ch.text.slice(0, c.at.from) + tr.text + ch.text.slice(c.at.to)); } catch (e) { return null; }
      return solved(base, after, page, item) ? { amount: tr.amount, pages: after.count - base.count } : null;
    };
    const suggestions = [];
    const place = (c, pages, extra) => ({
      start: ch.start + c.at.from, end: ch.start + c.at.to,
      head: ch.text.slice(c.at.from, c.at.to).replace(/\s+/g, ' ').split(' ').slice(0, 6).join(' '),
      page: ch.first + c.p.to, pagesDelta: pages, ...extra
    });
    const lists = {};
    for (const dir of ['add', 'del']) {
      const best = cands[dir].sort((a, b) => a.cost - b.cost);
      const list = best.slice(0, MAX_PARAGRAPHS);
      if (item.kind !== 'short') { // כשלא די בשורה אחת — שתיים עד ארבע, בפסקאות הקרובות ביותר
        for (const k of [1, 2, 3]) for (const c of best.slice(0, 3)) {
          if (dir === 'del' && c.lines <= k + 2) continue;
          list.push({ ...c, range: c.range.map((x) => x + Math.round(k * c.lineChars)), more: k });
        }
      }
      lists[dir] = list;
    }
    // ראשי תיבות תחילה: הטקסט החדש ידוע, ולכן נבדקת ההחלפה עצמה
    for (const c of [...lists.add.map((x) => ({ ...x, dir: 'expand' })), ...lists.del.map((x) => ({ ...x, dir: 'contract' }))]) {
      if (suggestions.length || trials >= MAX_TRIALS / 2) break;
      const src = ch.text.slice(c.at.from, c.at.to);
      const all = replacementsIn(src, abbr)[c.dir];
      const seen = new Set();
      for (const order of ['start', 'end']) {
        const got = pick(all, c.range[0], c.range[1], order);
        const next = got && applyReplacements(src, got.items);
        if (!next || seen.has(next)) continue;
        seen.add(next);
        await tick();
        trials++;
        if (onProgress) onProgress({ trials });
        let after = null;
        try { after = run(ch, ch.text.slice(0, c.at.from) + next + ch.text.slice(c.at.to)); } catch (e) { continue; }
        if (!solved(base, after, page, item)) continue;
        suggestions.push(place(c, after.count - base.count, { kind: 'abbr', before: src, text: next, changes: got.items.map((x) => [x.from, x.to]) }));
        break;
      }
    }
    for (const dir of ['add', 'del']) {
      const sign = dir === 'add' ? 1 : -1;
      for (const c of lists[dir]) {
        const [lo, hi] = c.range;
        if (trials >= MAX_TRIALS) break;
        const first = await attempt(c, sign, lo, 'end') || await attempt(c, sign, lo, 'middle');
        if (!first) continue;
        // הקצה התחתון בכל המקומות; אם נכשל באחד — מעלים מעט
        const tested = async (count) => {
          let min = Infinity, max = 0, n = 0, pages = 0;
          for (const place of PLACES) {
            const r = await attempt(c, sign, count, place);
            if (r === null) return null;
            if (r) { n++; min = Math.min(min, r.amount); max = Math.max(max, r.amount); pages = r.pages; }
          }
          return n ? { min, max, pages } : null;
        };
        let low = null, high = null;
        for (const x of [lo, lo + 3, lo + 7]) if (x < hi && !low) low = await tested(x);
        if (!low) continue;
        for (const x of [hi, Math.round(lo + (hi - lo) * 0.75), Math.round(lo + (hi - lo) * 0.5), Math.round(lo + (hi - lo) * 0.25)]) if (x > low.max && !high) high = await tested(x);
        const from = low.max, to = high ? high.min : low.max;
        suggestions.push(place(c, low.pages, { kind: dir, from: Math.min(from, to), to: Math.max(from, to) }));
        break; // הצעה אחת לכל כיוון — הזולה ביותר שהוכחה
      }
    }
    return { ok: true, suggestions, trials };
  }

  return { suggest, chapterOfPage: (page) => chapterOfPage(text, result, page), run };
}

module.exports = { createProofRunner, bookTension, chapterOfPage };
