// src/audit/output-findings.js — ממצאי פלט עצמאיים (E-02, U-7: «הבדיקה הגאומטרית שמחליפה בדיקה חזותית»)
'use strict';

/**
 * **E-02 (01.12):** ניתוח עצמאי של הפלט הסופי — בלי להסתמך על ה-ledger — באותם
 * כללים גיאומטריים כמו גלאי האימות החיצוניים (widows.js, segs2.js, seqcheck.js,
 * escort.js, gate.js — מחוץ לריפו): שורה בודדת של פסקה בתחילת/סוף טור, טור ריק
 * בפלח בין פסי H3, שבירת סדר קריאה, כותרת בלי ליווי בתחתית טור, וסוגריים
 * מרובעים «[]» שנותרו. עמודי הפלט כאן הם האינדקסים הסופיים (אחרי הכנסת שערים
 * ותוכן-עניינים) — בניגוד לעמודי ה-ledger שהם אינדקסי מתכנן.
 *
 * דטרמיניזם: סדר מעברים קבוע, אין Date/Math.random. קלט: נתונים טהורים
 * (planner pages + PageModel pages כפי שהם עוברים ב-Worker) — אין תלות במנוע.
 */

const { GEOM_KIND_NAMES, severityOf, SEVERITY_HE } = require('./report-schema');

const isBand = (l) => l && (l.h3Band || l.h3BandShadow || l.h3BandTail);
const tokOf = (l) => (l.meta && l.meta.tokenId != null) ? l.meta.tokenId : l.tokenId;

/** פיצול טור לפלחים לפי רשומות פס H3 (כמו segs2.js/seqcheck.js החיצוניים). */
function splitAtBands(col) {
  const out = [[]];
  let prevBand = false;
  for (const l of col) {
    if (isBand(l)) {
      if (!prevBand) out.push([]);
      prevBand = true;
      continue;
    }
    prevBand = false;
    out[out.length - 1].push(l);
  }
  return out;
}

/**
 * @param {Array} plannerPages — עמודי התוצאה עם columns (result.pages; אינדקסים סופיים)
 * @param {Array} pmPages — עמודי ה-PageModel (pageModel.pages) — לגלאי השורות והסוגריים
 * @returns {Array} ממצאי פלט: {id, kind, kindHe, severity, severityHe, page, target, evidence, source:'output'}
 */
function analyzeOutputFindings(plannerPages, pmPages) {
  const findings = [];
  let n = 0;
  const add = (kind, page, target, evidence) => {
    const sev = severityOf(kind);
    findings.push({
      id: `out:${kind}@${target || ('p' + page)}#${++n}`,
      kind, kindHe: GEOM_KIND_NAMES[kind] || kind,
      severity: sev, severityHe: SEVERITY_HE[sev] || sev,
      page: page != null ? page : null, target: target || null,
      evidence: evidence || null, source: 'output'
    });
  };

  // ---- 1. שורה בודדת של פסקה בתחילת/סוף טור (כמו widows.js) — על ה-PageModel ----
  const all = [];
  for (const p of (pmPages || [])) {
    for (const ln of (p.lines || [])) {
      if (ln.area !== 'column' || ln.kind !== 'paragraph' || !ln.sourceTokenId) continue;
      all.push({ p: p.index, col: ln.col, y: ln.y, tok: ln.sourceTokenId, isLast: !!ln.isLast, text: (ln.words || []).map(w => w.text).join(' ') });
    }
  }
  all.sort((a, b) => (a.p - b.p) || (a.col - b.col) || (a.y - b.y));
  for (let i = 0; i < all.length; i++) {
    all[i].prevTok = i > 0 ? all[i - 1].tok : null;
    all[i].nextTok = i + 1 < all.length ? all[i + 1].tok : null;
  }
  const byCol = new Map();
  for (const l of all) { const k = l.p + ':' + l.col; if (!byCol.has(k)) byCol.set(k, []); byCol.get(k).push(l); }
  for (const [k, ls] of byCol) {
    const first = ls[0], last = ls[ls.length - 1];
    if (first.isLast && first.prevTok === first.tok) {
      add('widow-top', first.p, `p${first.p}c${first.col}`, { colLines: ls.length, text: first.text.slice(0, 40) });
    }
    const prevInCol = ls.length > 1 ? ls[ls.length - 2] : null;
    if (!last.isLast && last.nextTok === last.tok && (!prevInCol || prevInCol.tok !== last.tok) && last.prevTok !== last.tok) {
      add('orphan-bottom', last.p, `p${last.p}c${last.col}`, { colLines: ls.length, text: last.text.slice(0, 40) });
    }
  }

  // ---- 2–4. פלחים, סדר קריאה וליווי כותרות (כמו segs2.js/seqcheck.js/escort.js) — על עמודי המתכנן ----
  for (const p of (plannerPages || [])) {
    if (!p.columns || p.columns.length !== 2) continue;
    const s0 = splitAtBands(p.columns[0]);
    const s1 = splitAtBands(p.columns[1]);
    const nSeg = Math.max(s0.length, s1.length);
    // 2. טור ריק בפלח
    for (let k = 0; k < nSeg; k++) {
      const a = (s0[k] || []).length, b = (s1[k] || []).length;
      if ((a === 0) !== (b === 0) && nSeg > 1) {
        add('empty-column-seg', p.index, `p${p.index}:seg${k}`, { seg: k, of: nSeg, col0: a, col1: b });
      }
    }
    // 3. סדר קריאה (seq מונוטוני בתוך פלח, טור 0 ואז 1)
    let prev = -1;
    for (let k = 0; k < nSeg; k++) {
      for (const c of [0, 1]) {
        for (const l of ((c === 0 ? s0 : s1)[k] || [])) {
          if (l.seq == null) continue;
          if (l.seq < prev) add('reading-order-break', p.index, `p${p.index}@seq${l.seq}`, { seg: k, col: c, seq: l.seq, prev });
          prev = Math.max(prev, l.seq);
        }
      }
    }
    // 4. כותרת בלי ליווי בתחתית טור
    for (let c = 0; c < 2; c++) {
      const col = p.columns[c].filter(l => !isBand(l));
      if (!col.length) continue;
      const last = col[col.length - 1];
      if (last.kind === 'heading') {
        add('heading-escort', p.index, `p${p.index}c${c}`, { what: 'heading-at-bottom', text: (last.words || []).join(' ').slice(0, 40) });
      } else if (col.length >= 2 && col[col.length - 2].kind === 'heading' && !last.isLast) {
        add('heading-escort', p.index, `p${p.index}c${c}`, { what: 'heading+1line', text: (col[col.length - 2].words || []).join(' ').slice(0, 40) });
      }
    }
    const rawC0 = p.columns[0] || [];
    if (rawC0.length && isBand(rawC0[rawC0.length - 1])) {
      let bTxt = '';
      for (let i = rawC0.length - 1; i >= 0 && isBand(rawC0[i]); i--) {
        if (rawC0[i].h3Band && rawC0[i].words) { bTxt = rawC0[i].words.join(' ').slice(0, 40); break; }
      }
      add('heading-escort', p.index, `p${p.index}:band-bottom`, { what: 'band-at-bottom', text: bTxt });
    }
  }

  // ---- 5. סוגריים מרובעים שנותרו (כמו gate.js) — על טקסט המודל הסופי ----
  for (const p of (pmPages || [])) {
    let txt = '';
    for (const ln of (p.lines || [])) txt += (ln.words || []).map(w => w.text).join(' ') + '\n';
    const empty = (txt.match(/\[\s*\]/g) || []).length;
    const marker = (txt.match(/\[סמן/g) || []).length;
    if (empty) add('leftover-brackets', p.index, `p${p.index}:empty`, { empty: empty });
    if (marker) add('leftover-brackets', p.index, `p${p.index}:marker`, { markerPlaceholder: marker });
  }

  // ---- 6. אימות גאומטרי עצמאי על ה-PageModel הסופי (D-171 / E-06-STALE-SEVERE) ----
  for (const gf of analyzePageModelGeometry(pmPages)) {
    findings.push(gf);
  }

  return findings;
}

/**
 * **D-171 (E-06-STALE-SEVERE):** אימות גאומטרי עצמאי של ה-PageModel הסופי (סובלנות 1.5px —
 * זהה ל-BOUNDS_TOLERANCE_PX ב-page-model.js):
 * - containment: חריגת שורת טור מ-contentBox (אנכית), מגבולות הטור (אופקית), או פלישה למרזב ההערות.
 * - fn-tail-overflow: גלישת הערת שוליים מחוץ לתחתית/ראשית contentBox.
 * - fn-anchor-compromise: הערה (לא-המשך) המופיעה בעמוד מוקדם מעמוד תחילת פסקת העוגן שלה.
 */
function analyzePageModelGeometry(pmPages, tolPx = 1.5) {
  const findings = [];
  if (!Array.isArray(pmPages) || !pmPages.length) return findings;
  const TOL = Number.isFinite(tolPx) ? tolPx : 1.5;
  let n = 0;
  const add = (kind, page, target, evidence) => {
    const sev = severityOf(kind);
    findings.push({
      id: `out:${kind}@${target || ('p' + page)}#${++n}`,
      kind, kindHe: GEOM_KIND_NAMES[kind] || kind,
      severity: sev, severityHe: SEVERITY_HE[sev] || sev,
      page: page != null ? page : null, target: target || null,
      evidence: evidence || null, source: 'output'
    });
  };

  // מיפוי העמוד הראשון של כל פסקת גוף (לזיהוי הערה שהקדימה את פסקת העוגן שלה)
  const firstPageOfToken = new Map();
  for (const p of pmPages) {
    if (!p || !Array.isArray(p.lines)) continue;
    for (const ln of p.lines) {
      if (ln && ln.sourceTokenId != null) {
        const k = String(ln.sourceTokenId);
        if (!firstPageOfToken.has(k) || p.index < firstPageOfToken.get(k)) {
          firstPageOfToken.set(k, p.index);
        }
      }
    }
  }

  for (const p of pmPages) {
    const cb = p && p.geometry && p.geometry.contentBox;
    if (!cb) continue;
    const cols = (p.geometry && p.geometry.columns) || [];
    const bodyToks = new Set();
    let minFnY = Infinity;
    for (const fn of (p.footnotes || [])) {
      if (fn && fn.area === 'footnote-gutter' && fn.y != null) {
        if (fn.y < minFnY) minFnY = fn.y;
      }
    }
    const reportedColCont = new Set();
    for (const ln of (p.lines || [])) {
      if (!ln) continue;
      if (ln.sourceTokenId != null) bodyToks.add(String(ln.sourceTokenId));
      if (ln.area !== 'column' || ln.projected === false) continue;
      const colKey = `p${p.index}c${ln.col != null ? ln.col : 0}`;
      if (reportedColCont.has(colKey)) continue;
      let breach = null;
      if (ln.y < cb.top - TOL || ln.y + ln.h > cb.bottom + TOL) {
        breach = { axis: 'vertical', y: ln.y, h: ln.h, top: cb.top, bottom: cb.bottom };
      } else if (Number.isFinite(minFnY) && ln.y + ln.h > minFnY + TOL) {
        breach = { axis: 'footnote-collision', y: ln.y, h: ln.h, minFnY };
      } else {
        const c = (ln.col != null && ln.col >= 0 && cols[ln.col]) ? cols[ln.col] : null;
        const isBand = ln.kind === 'heading' && c && ln.w > c.w + TOL;
        if (isBand) {
          if (ln.x < cb.left - TOL || ln.x + ln.w > cb.right + TOL) {
            breach = { axis: 'horizontal-band', x: ln.x, w: ln.w, left: cb.left, right: cb.right };
          }
        } else if (c) {
          if (ln.x < c.x - TOL || ln.x + ln.w > c.x + c.w + TOL) {
            breach = { axis: 'horizontal-col', x: ln.x, w: ln.w, colX: c.x, colW: c.w };
          }
        }
      }
      if (breach) {
        reportedColCont.add(colKey);
        add('containment', p.index, colKey, breach);
      }
    }

    for (const fn of (p.footnotes || [])) {
      if (!fn || fn.area !== 'footnote-gutter') continue;
      let fnOver = false;
      if ((fn.y != null && fn.heightPx != null && fn.y + fn.heightPx > cb.bottom + TOL) || (fn.y != null && fn.y < cb.top - TOL)) {
        fnOver = true;
      } else if (Array.isArray(fn.words)) {
        for (const w of fn.words) {
          const yBot = (w.baselineY != null ? w.baselineY : fn.y) + (w.sizePt || 8.5) * (96 / 72) * 0.25;
          if (yBot > cb.bottom + TOL) { fnOver = true; break; }
        }
      }
      if (fnOver) {
        add('fn-tail-overflow', p.index, `${fn.noteId || fn.marker || 'fn'}@p${p.index}`, { y: fn.y, heightPx: fn.heightPx, bottom: cb.bottom });
      }
      if (!fn.continuationOf && fn.anchorId != null) {
        const ak = String(fn.anchorId);
        if (!bodyToks.has(ak)) {
          const firstAnchorPage = firstPageOfToken.get(ak);
          if (firstAnchorPage != null && firstAnchorPage > p.index) {
            add('fn-anchor-compromise', p.index, `${fn.noteId || ak}@p${p.index}`, { anchorId: ak, notePage: p.index, anchorPage: firstAnchorPage });
          }
        }
      }
    }
  }
  return findings;
}

module.exports = { analyzeOutputFindings, analyzePageModelGeometry };

