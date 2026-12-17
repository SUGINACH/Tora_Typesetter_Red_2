// engine/core/chapter-pages.js — עמודי פרק: טווח, העתקה לאינדקס חדש והערה גולשת (בלי המנוע)
'use strict';

const NOT_CHAPTER = new Set(['blank', 'toc-general', 'toc-detail', 'endnotes', 'shaar-main', 'shaar-back', 'shaar-sub', 'custom']);

/** עמודי הגוף של הפרק בין from ל-limit, ועמוד השער שלו (gate) אם יש. */
function chapterPageRange(pages, from, limit) {
  let first = -1, last = -1;
  for (let i = from; i < limit; i++) {
    if (NOT_CHAPTER.has(pages[i].type)) continue;
    if (first < 0) first = i;
    last = i;
  }
  return { first, last, gate: pages[from] && pages[from].type === 'shaar-sub' ? from : -1 };
}

/** העתק עמוד באינדקס חדש: index, שדות page של הפריטים, ומזהי השורות (p<index>.…). */
function rebasePage(page, index) {
  if (page.index === index) return page;
  const from = `p${page.index}.`, to = `p${index}.`;
  const item = (o) => {
    if (!o || typeof o !== 'object' || !('page' in o || 'id' in o)) return o;
    const c = { ...o };
    if (c.page === page.index) c.page = index;
    if (typeof c.id === 'string' && c.id.startsWith(from)) c.id = to + c.id.slice(from.length);
    return c;
  };
  const out = { ...page, index };
  for (const k of ['lines', 'footnotes', 'sideNotes', 'images', 'reservations']) if (Array.isArray(out[k])) out[k] = out[k].map(item);
  if (Array.isArray(out.decorations)) out.decorations = out.decorations.map((d) => (typeof d.ornId === 'string' && d.ornId.startsWith(`orn-p${page.index}-`) ? { ...d, ornId: `orn-p${index}-` + d.ornId.slice(`orn-p${page.index}-`.length) } : d));
  return out;
}

/** יש בעמוד הערה שמקורה לפני הטוקן n — המשך הערה שגלש מהפרק הקודם. */
function hasNotesBefore(page, n) {
  return (page.footnotes || []).some((f) => f.sourceId != null && Number(String(f.sourceId).slice(1)) < n);
}

/** פרקים שהעמוד הראשון שלהם נושא המשך הערה מהפרק הקודם — עומדים יחד איתו. */
function carriesFromPrevious(pages, state, limit) {
  const { first } = chapterPageRange(pages, state.page, limit);
  return first >= 0 && hasNotesBefore(pages[first], Number(state.tokenId.slice(1)));
}

module.exports = { rebasePage, chapterPageRange, carriesFromPrevious };
