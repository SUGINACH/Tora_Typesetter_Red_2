// fp.js — טביעת אצבע של עמודים לפי רכיב: גוף, כל רמת כותרת, הערות, שערים, תוכן, כותרות עליונות, מספרי עמוד, עיטורים.
// משותף לבדיקה במנוע (engine.js) ולבדיקה דרך הממשק (ui.js), כדי ששתיהן ישוו באותה דרך.
'use strict';
const crypto = require('crypto');
// ---------- טביעת אצבע לפי רכיב ----------
const R = (x) => Math.round(Number(x) || 0);
const stable = (o) => JSON.stringify(o, (k, v) => (typeof v === 'number' ? Math.round(v) : (k === 'id' || k === 'seq' || k === 'sourceTokenId' || k === 'lineModel' || k === 'projected' || k === 'shapedFonts' || k === 'noteId' ? undefined : v)));
const H = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
function lineKind(l) {
  if (l.kind === 'paragraph') return 'body';
  if (l.kind === 'heading') return 'h' + l.level;
  if (/^h3band/.test(l.kind)) return 'h3';
  if (l.kind === 'info-box' || l.kind === 'side-note') return 'side';
  if (/^toc/.test(l.kind)) return 'toc';
  if (l.kind === 'shaar-content') return 'shaar';
  if (l.kind === 'custom-box') return 'custom';
  return l.kind || 'other';
}
const KIND_NAMES = {
  body: 'גוף הטקסט', h0: 'כותרת 0', h1: 'כותרת 1', h2: 'כותרת 2', h3: 'כותרת 3', h4: 'כותרת 4', h5: 'כותרת 5', h6: 'כותרת 6', h7: 'כותרת 7',
  side: 'הערות צד ותיבות', toc: 'תוכן העניינים', shaar: 'שערים', custom: 'עמוד מותאם', notes: 'הערות שוליים', images: 'תמונות',
  decor: 'עיטורים ורקעים', header: 'כותרות עליונות', folio: 'מספרי עמודים', geometry: 'מידות העמוד', spanning: 'פסים חוצי טורים (סימן, כותרות)',
  pages: 'מספר העמודים וסוגם', endnotes: 'עמודי הערות הסיום', other: 'אחר'
};
const PT = { 'shaar-main': 'שער ראשי', 'shaar-back': 'גב השער', 'shaar-sub': 'שער חלק', 'toc-general': 'תוכן כללי', 'toc-detail': 'תוכן מפורט', preface: 'הקדמה ופתיחת חלק', 'sign-open': 'פתיחת סימן', regular: 'עמוד רגיל', custom: 'עמוד מותאם', endnotes: 'הערות סיום', blank: 'ריק' };
const DECOR = { 'frame-v': 'מסגרת', 'frame-h': 'מסגרת', 'frame-band': 'פס מסגרת', 'frame-chain': 'שרשרת מסגרת', 'shaar-ornament': 'עיטור שער', 'edition-rule': 'קו מהדורה', 'shaar-panel': 'לוח שער', 'hdr-rule': 'קו כותרת עליונה', 'info-box': 'מסגרת תיבת מידע' };
const kindLabel = (k) => { const [a, b] = k.split('@'); const d = /^decor:(.+)$/.exec(a); return (d ? 'עיטור: ' + (DECOR[d[1]] || d[1]) : (KIND_NAMES[a] || a)) + (b ? ' · ' + (PT[b] || b) : ''); };

/** מפה: רכיב@סוג-עמוד → [{page, sig, rects}] */
function elements(pm) {
  const m = new Map();
  const add = (k, page, obj, rects) => {
    if (!m.has(k)) m.set(k, []);
    m.get(k).push({ page, sig: stable(obj), rects });
  };
  const rectsOf = (o) => {
    const out = [];
    const walk = (x, d) => {
      if (!x || typeof x !== 'object' || d > 6) return;
      if (Array.isArray(x)) { x.forEach((y) => walk(y, d + 1)); return; }
      const y = x.y != null ? x.y : x.yTop, h = x.h != null ? x.h : x.heightPx;
      if ([x.x, y, x.w, h].every((v) => Number.isFinite(Number(v))) && Number(x.w) > 0 && Number(h) > 0) { out.push([+x.x, +y, +x.x + +x.w, +y + +h]); return; }
      for (const k of Object.keys(x)) if (k !== 'lineModel' && k !== 'words') walk(x[k], d + 1);
    };
    walk(o, 0);
    return out;
  };
  pm.pages.forEach((p, i) => {
    const t = p.type;
    const byKind = new Map();
    for (const l of p.lines || []) { const k = lineKind(l); if (!byKind.has(k)) byKind.set(k, []); byKind.get(k).push(l); }
    for (const [k, ls] of byKind) add(k + '@' + t, i, ls, rectsOf(ls));
    if (p.footnotes && p.footnotes.length) add('notes@' + t, i, p.footnotes, rectsOf(p.footnotes));
    if (p.sideNotes && p.sideNotes.length) add('side@' + t, i, p.sideNotes, rectsOf(p.sideNotes));
    if (p.images && p.images.length) add('images@' + t, i, p.images, rectsOf(p.images));
    if (p.decorations && p.decorations.length) {
      const byD = new Map();
      for (const d of p.decorations) { const k = 'decor:' + (d.kind || d.type || 'x'); if (!byD.has(k)) byD.set(k, []); byD.get(k).push(d); }
      for (const [k, ds] of byD) add(k + '@' + t, i, ds, rectsOf(ds));
    }
    if (p.header) add('header@' + t, i, p.header, rectsOf(p.header));
    if (p.folio || p.folioDisplay) add('folio@' + t, i, [p.folio, p.folioDisplay], rectsOf(p.folio));
    if (p.spanning) add('spanning@' + t, i, p.spanning, rectsOf(p.spanning));
    if (p.shaar) add('shaar@' + t, i, p.shaar, rectsOf(p.shaar));
    add('geometry@' + t, i, p.geometry || null, []);
  });
  add('pages', -1, pm.pages.map((p) => p.type), []);
  return m;
}
function fingerprint(pm) {
  const el = elements(pm), fp = {};
  for (const [k, list] of el) fp[k] = H(list.map((e) => e.page + ':' + e.sig).join('\n'));
  // «זרימה»: איזה טקסט עומד באיזה עמוד. שינוי בה מזיז את כל מה שאחריה
  // מיקום שורות הגוף, בלי סגנון: שינוי בו מזיז דברים שתלויים בו (קו בין טורים, עיטור סוף פרק)
  fp._bodyGeom = H(pm.pages.map((p) => (p.lines || []).filter((l) => l.kind === 'paragraph').map((l) => [Math.round(l.x), Math.round(l.y), Math.round(l.w)].join(',')).join('|')).join('\n'));
  fp._notes = H(pm.pages.map((p) => (p.footnotes || []).length).join(','));
  fp._flow = H(pm.pages.map((p) => (p.lines || []).filter((l) => l.kind === 'paragraph').map((l) => (l.words || []).map((w) => w.text).join(' ')).join('|')).join('\n'));
  return { fp, el };
}
const diffKinds = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => k[0] !== '_' && a[k] !== b[k]).sort();


/** רכיב → העמוד הראשון שבו השתנה, ומלבן סביב השינוי (בפיקסלים של העמוד) */
function where(elA, elB, pmA, pmB, kind) {
  const A = elA.get(kind) || [], B = elB.get(kind) || [];
  const pages = [...new Set([...A, ...B].map((e) => e.page))].sort((x, y) => x - y);
  for (const p of pages) {
    const a = A.filter((e) => e.page === p), b = B.filter((e) => e.page === p);
    if (a.map((e) => e.sig).join() === b.map((e) => e.sig).join()) continue;
    const rects = [...a, ...b].flatMap((e) => e.rects);
    const bb = rects.length ? [Math.min(...rects.map((r) => r[0])), Math.min(...rects.map((r) => r[1])), Math.max(...rects.map((r) => r[2])), Math.max(...rects.map((r) => r[3]))] : null;
    const g = ((pmB.pages[p] || pmA.pages[p] || {}).geometry) || {};
    return { page: p, bbox: bb, pageW: g.width || g.pageW || 793.7, pageH: g.height || g.pageH || 1122.5 };
  }
  return null;
}
module.exports = { elements, fingerprint, diffKinds, kindLabel, where, KIND_NAMES, PT };
