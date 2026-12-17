// src/engine/extensions/apply-styles.js — התאמת טריגרים + מונים + טווחי inline (S11.1-1/2, REQ-PAR-06)
'use strict';

/**
 * מנוע ההחלה של סגנונות מותאמים. שלוש שכבות:
 *  1. matchBlockStyle — טריגר ברמת הפסקה (linePrefix / pattern / combinator AND|OR)
 *  2. matchInlineRanges — טריגר ברמת טווח בתוך הטקסט (inlineMarker «…», מפרידים שרירותיים)
 *  3. CustomStyleCounters — מונים לפי counterReset (part/page/never) —
 *     סימון יחיד דרך notes/markers.markerFor (מקור יחיד; לא מספר מדומה).
 *
 * דטרמיניזם: אין Date/Math.random; הסדר קבוע (סדר ההצהרה); first-match-wins.
 */

const { markerFor } = require('../notes/markers');

/** התאמת טריגר־עלים בודד (בלי combinator — עלה). */
function matchLeaf(spec, line) {
  if ('linePrefix' in spec) return typeof spec.linePrefix === 'string' && line.startsWith(spec.linePrefix);
  if ('pattern' in spec) {
    try { return new RegExp(spec.pattern).test(line); } catch (e) { return false; }
  }
  if ('inlineMarker' in spec) {
    // עלה inlineMarker בהקשר בלוק: הפסקה מכילה לפחות טווח פתוח+סגור תקין
    const ranges = inlineRanges(line, spec.inlineMarker);
    return ranges.length > 0;
  }
  return false;
}

/** התאמת טריגר כלשהו (רקורסיבי — combinator AND/OR). */
function matchTriggerSpec(spec, line) {
  if (!spec || typeof spec !== 'object') return false;
  if ('combinator' in spec) {
    const c = spec.combinator;
    if (!c || !Array.isArray(c.conditions)) return false;
    if (c.op === 'AND') return c.conditions.every(sub => matchTriggerSpec(sub, line));
    if (c.op === 'OR') return c.conditions.some(sub => matchTriggerSpec(sub, line));
    return false;
  }
  return matchLeaf(spec, line);
}

/** טווחי inlineMarker בשורה: זוגות open/close לא חופפים, בסדר הופעתם.
 * **S11:** מפריד סימטרי (open === close, כמו ~…~) — טוגל: מופע ראשון פותח,
 * הבא סוגר (לפי סדר ההופעה), ולהפך — מחסנית לא עוזרת כשהסניף הראשון
 * תמיד תופס קודם. */
function inlineRanges(line, marker) {
  if (!marker || typeof marker.open !== 'string' || typeof marker.close !== 'string') return [];
  const out = [];
  const stack = [];
  const symmetric = marker.open === marker.close;
  for (let i = 0; i < line.length; i++) {
    if (line.startsWith(marker.open, i)) {
      if (symmetric) {
        // טוגל: פתוח אם אין פתיחה תלויה; סגור אחרת
        if (stack.length) {
          const from = stack.pop();
          out.push({ from: from + marker.open.length, to: i }); // טווח התוכן בין המפרידים
        } else {
          stack.push(i);
        }
        i += marker.open.length - 1;
        continue;
      }
      stack.push(i); i += marker.open.length - 1;
    } else if (line.startsWith(marker.close, i)) {
      const from = stack.pop();
      if (from !== undefined) out.push({ from: from + marker.open.length, to: i }); // טווח התוכן בין המפרידים
      i += marker.close.length - 1;
    }
  }
  return out; // סדירות: לפי מקום הסגירה; stack לא־מזווג נשמר — ההתאמה תקפה רק לזוגות שנסגרו
}

/**
 * **D-184 (E-07-MARKER-LEAK):** טווחי inlineMarker כולל גבולות התוחמים עצמם
 * (`outerFrom`/`outerTo`), ממוינים ולא חופפים (חיצוניים בלבד) — לצורך הסרת
 * התוחמים ובידוד הטקסט המסומן בלבד להערה או לטווח inline.
 */
function inlineRangesWithDelims(line, marker) {
  if (!marker || typeof marker.open !== 'string' || typeof marker.close !== 'string' || !marker.open || !marker.close) return [];
  const raw = [];
  const stack = [];
  const symmetric = marker.open === marker.close;
  for (let i = 0; i < line.length; i++) {
    if (line.startsWith(marker.open, i)) {
      if (symmetric) {
        if (stack.length) {
          const outerFrom = stack.pop();
          const from = outerFrom + marker.open.length;
          const to = i;
          const outerTo = i + marker.close.length;
          raw.push({ outerFrom, outerTo, from, to, innerText: line.slice(from, to) });
        } else {
          stack.push(i);
        }
        i += marker.open.length - 1;
        continue;
      }
      stack.push(i); i += marker.open.length - 1;
    } else if (line.startsWith(marker.close, i)) {
      const outerFrom = stack.pop();
      if (outerFrom !== undefined) {
        const from = outerFrom + marker.open.length;
        const to = i;
        const outerTo = i + marker.close.length;
        raw.push({ outerFrom, outerTo, from, to, innerText: line.slice(from, to) });
      }
      i += marker.close.length - 1;
    }
  }
  raw.sort((a, b) => a.outerFrom - b.outerFrom || b.outerTo - a.outerTo);
  const out = [];
  let cursor = 0;
  for (const r of raw) {
    if (r.outerFrom < cursor) continue;
    out.push(r);
    cursor = r.outerTo;
  }
  return out;
}

/** האם זהו סגנון בין-סימונים טהור (ללא combinator/prefix/pattern). */
function isPureInlineMarkerStyle(st) {
  return Boolean(
    st && st.trigger &&
    ('inlineMarker' in st.trigger) &&
    !('combinator' in st.trigger) &&
    !('linePrefix' in st.trigger) &&
    !('pattern' in st.trigger)
  );
}

/**
 * איסוף כל זוגות התוחמים הלא-חופפים בטקסט מתוך סגנונות בין-סימונים טהורים
 * (עדיפות first-match-wins לפי סדר הצהרת הסגנונות, פלט ממוין לפי outerFrom).
 */
function findNonOverlappingInlineMarkers(text, pureStyles) {
  const matches = [];
  const taken = [];
  for (const st of (pureStyles || [])) {
    if (!isPureInlineMarkerStyle(st)) continue;
    const ranges = inlineRangesWithDelims(text, st.trigger.inlineMarker);
    for (const r of ranges) {
      if (taken.some(t => r.outerFrom < t.outerTo && t.outerFrom < r.outerTo)) continue;
      taken.push(r);
      matches.push({ ...r, style: st });
    }
  }
  matches.sort((a, b) => a.outerFrom - b.outerFrom);
  return matches;
}

/**
 * התאמת סגנון ברמת פסקה. first-match-wins לפי סדר ההצהרה (דטרמיניסטי).
 * **D-184 (E-07-MARKER-LEAK):** סגנון בין-סימונים טהור (inlineMarker) במצבי
 * regular/footnote/endnote פועל על הטווח שבין התוחמים בלבד — אינו חוטף את הפסקה כולה.
 * @param {string} line — הטקסט השטוח של הפסקה (בלי הערות)
 * @param {Array} styles — רשימה מנורמלת מ־parseCustomStyles
 * @returns {{style, ranges}|null}
 */
function matchBlockStyle(line, styles) {
  for (const st of styles || []) {
    if (!st || !st.trigger) continue;
    if (isPureInlineMarkerStyle(st) && (st.layoutMode === 'regular' || st.layoutMode === 'footnote' || st.layoutMode === 'endnote')) {
      continue;
    }
    if (matchTriggerSpec(st.trigger, line)) {
      return { style: st };
    }
  }
  return null;
}

/**
 * trigger.hidePrefix: סימן הפתיחה («ציטוט:») רק בוחר את הסגנון ואינו מודפס. כבוי כברירת מחדל.
 * @returns {{style, blk}|null} — הפסקה בלי הסימן. פסקה שאין בה דבר מלבד הסימן נשארת כמו שהיא.
 */
function hideLinePrefix(blk, flat, styles) {
  if (!blk || !Array.isArray(blk.items) || !(styles || []).some((st) => st.trigger && st.trigger.hidePrefix === true)) return null;
  const m = matchBlockStyle(flat, styles), prefix = m && m.style.trigger.hidePrefix === true && m.style.trigger.linePrefix;
  const it = blk.items[0];
  if (!prefix || it.kind !== 'text' || !it.payload || !Array.isArray(it.payload.runs)) return null;
  const full = it.payload.runs.map((r) => String(r.text == null ? '' : r.text)).join('');
  const cut = prefix.length + /^\s*/.exec(full.slice(prefix.length))[0].length;
  if (!full.startsWith(prefix) || cut >= full.length) return null;
  const runs = [];
  let left = cut, at = 0;
  for (const r of it.payload.runs) {
    const text = String(r.text == null ? '' : r.text).slice(left);
    left = Math.max(0, left - String(r.text == null ? '' : r.text).length);
    if (text) runs.push({ ...r, text, sourceStart: at, sourceEnd: (at += text.length) });
  }
  const sr = it.sourceRange;
  const first = { ...it, id: `${it.id}#p`, payload: { ...it.payload, runs }, ...(sr ? { sourceRange: { start: sr.start + cut, end: sr.end } } : {}) };
  return { style: m.style, blk: { ...blk, items: [first, ...blk.items.slice(1)] } };
}

/**
 * סגנוני inline תואמים לשורה (כמה סגנונות יכולים לתפוס טווחים שונים;
 * טווח חופף — הראשון בהצהרה זוכה; שאר נפסלים לאותו טווח).
 * @returns {Array<{styleId, ranges}>}
 */
function matchInlineStyles(line, styles) {
  const out = [];
  const taken = []; // טווחים שנתפסו {from,to}
  for (const st of styles || []) {
    if (!st || !st.trigger || !('inlineMarker' in st.trigger)) continue;
    if ('combinator' in st.trigger) continue; // קומבינטור נוסה ברמת הבלוק בלבד (תיעוד חוזה)
    const ranges = inlineRanges(line, st.trigger.inlineMarker)
      .filter(r => !taken.some(t => r.from < t.to && t.from < r.to)); // אי־חפיפה
    if (!ranges.length) continue;
    for (const r of ranges) taken.push(r);
    out.push({ styleId: st.id, style: st, ranges });
  }
  return out;
}

/**
 * מונה per-style: counterReset part/page/never; תבנית hebrew-geresh/decimal —
 * **markerFor של notes/markers (מקור יחיד — לא העתקה).**
 */
class CustomStyleCounters {
  constructor() {
    this.state = new Map(); // styleId → {seq, lastPart, lastPage}
  }
  /**
   * הסמן הבא של הסגנון.
   * @param {object} st — סגנון מנורמל (counter: {format, reset} | null)
   * @param {{part:number, page:number}} ctx — הקשר התוכן הנוכחי
   */
  nextMark(st, ctx) {
    if (!st || !st.counter || !st.counter.enabled) return null;
    const key = st.id;
    let s = this.state.get(key);
    if (!s) { s = { seq: 0, lastPart: null, lastPage: null }; this.state.set(key, s); }
    if (st.counter.reset === 'part' && s.lastPart != null && ctx.part !== s.lastPart) s.seq = 0;
    if (st.counter.reset === 'page' && s.lastPage != null && ctx.page !== s.lastPage) s.seq = 0;
    s.seq += 1; s.lastPart = ctx.part; s.lastPage = ctx.page;
    return markerFor(s.seq, st.counter.format === 'hebrew-geresh' ? 'hebrew-geresh' : 'decimal');
  }
}

/** רוחב גופן יחסי של סגנון לגוף — למדידת טווחי inline בגודל שונה. */
function inlineSizeFactor(styleSpec, bodySizePt) {
  if (!styleSpec) return 1;
  const base = Number(bodySizePt) || 14;
  if (styleSpec.fontSizePt) return Math.max(0.25, Number(styleSpec.fontSizePt) / base);
  // **D-14 (U-10):** גודל יחסי בנקודות — יחסי לגודל הבסיס בנקודת ההפעלה
  if (Number.isFinite(Number(styleSpec.sizeDeltaPt)) && Number(styleSpec.sizeDeltaPt) !== 0) {
    return Math.max(0.25, (base + Number(styleSpec.sizeDeltaPt)) / base);
  }
  return 1;
}

module.exports = {
  matchBlockStyle, hideLinePrefix, matchInlineStyles, matchTriggerSpec, inlineRanges,
  inlineRangesWithDelims, isPureInlineMarkerStyle, findNonOverlappingInlineMarkers,
  CustomStyleCounters, inlineSizeFactor
};
