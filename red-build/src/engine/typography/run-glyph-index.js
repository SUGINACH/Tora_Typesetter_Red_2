// red-build/src/engine/typography/run-glyph-index.js
// **T6.1 (01.12, Q-3/D-124):** אינדקס טווח-Cluster לריצות מעוצבות — חיפוש
// בינארי במקום סריקה לינארית מלאה של גליפי הריצה לכל מילה/פרוסה
// (סריקה כפולה: גם בהקשר הפסקה וגם בהקשר השורה, לכל פריסת מילה).
//
// חוזה המונוטוניות: createShapedRun נכשל במפורש על clusters לא-מונוטוניים
// (non-monotone-glyph-clusters) — כל ShapedRun שעבר בנאי זה מובטח מונוטוני
// (עולה ב-LTR, יורד ב-RTL). לכן קבוצת הגליפים של טווח [start,end) היא
// פרוסה רציפה של מערך הגליפים בסדר המקורי, ומאותררת בחיפוש בינארי.
// הגרפמות של ריצה מובטחות רצופות ועולות (normalizeGraphemes מאמת כיסוי
// מלא בלי רווחים). התוצאות זהות-ביטים לסריקה הלינארית שעמדה כאן קודם —
// אומת על very_long (layoutHash/modelSha זהים לפני ואחרי, סוללת T-04).
'use strict';

/** **T6.1 phase-2 (01.12):** גרסת SoA — [lo,hi) על ה-clustersArr המסוגג של
 * ShapedRun v2, בלי מימוש חזית אובייקטים ובלי הקצאת מערך אינדקסים.
 * זהה-ביטים ל-glyphIndicesForRange (אותם גבולות, אותו סדר עולה). */
function glyphRangeLoHi(run, start, end) {
  const clustersArr = run.clustersArr;
  const n = run.glyphCount;
  if (!n || end <= start) return [0, 0];
  const ascending = clustersArr[n - 1] >= clustersArr[0];
  let lo, hi;
  if (ascending) {
    lo = _boundAsc(clustersArr, n, start);
    hi = _boundAsc(clustersArr, n, end);
  } else {
    lo = _boundDesc(clustersArr, n, end);
    hi = _boundDesc(clustersArr, n, start);
  }
  return lo <= hi ? [lo, hi] : [0, 0];
}

function _boundAsc(arr, n, v) {
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function _boundDesc(arr, n, v) {
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] >= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** **T6.1 phase-2:** גרפמות בטווח [ds,de) מעל ה-SoA (gStarts עולה-רצוף) —
 * זהה-ביטים ל-graphemeIndicesWithin. מחזיר [lo,hi) (עצירה בחריגה ראשונה). */
function graphemeRangeLoHi(gStarts, gEnds, ds, de) {
  const n = gStarts && gStarts.length;
  if (!n || de <= ds) return [0, 0];
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (gStarts[mid] < ds) lo = mid + 1;
    else hi = mid;
  }
  let last = lo;
  while (last < n && gEnds[last] <= de) last++;
  return lo <= last ? [lo, last] : [0, 0];
}

/**
 * אינדקסים (בסדר המערך המקורי) של גליפים ש-cluster שלהם בטווח [start,end).
 * שקול-ביטים ל: for (i) if (c[i] >= start && c[i] < end) push(i)
 * על מערך מונוטוני מאומת.
 *
 * LTR (עולה):  lo = האינדקס הראשון עם c ≥ start;  hi = הראשון עם c ≥ end;
 *              התאמות = [lo, hi) — שכן לכל i≥lo: c[i] ≥ start, ולכל i<hi: c[i] < end.
 * RTL (יורד):  lo = האינדקס הראשון עם c < end;  hi = הראשון עם c < start;
 *              התאמות = [lo, hi) — שכן לכל i≥lo: c[i] < end, ולכל i<hi: c[i] ≥ start.
 * (טווח ריק ⇒ lo ≥ hi ⇒ פרוסה ריקה — נכון בשני הכיוונים.)
 */
function glyphIndicesForRange(run, start, end) {
  const glyphs = run.glyphs;
  const n = glyphs && glyphs.length;
  const out = [];
  if (!n || end <= start) return out;
  const ascending = glyphs[n - 1].cluster >= glyphs[0].cluster;
  let lo, hi;
  if (ascending) {
    lo = boundAsc(glyphs, start);
    hi = boundAsc(glyphs, end);
  } else {
    lo = boundDesc(glyphs, end);
    hi = boundDesc(glyphs, start);
  }
  for (let i = lo; i < hi; i++) out.push(i);
  return out;
}

/** מערך מונוטוני עולה: האינדקס הראשון שבו c[i] ≥ v. */
function boundAsc(glyphs, v) {
  let lo = 0, hi = glyphs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (glyphs[mid].cluster < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** מערך מונוטוני יורד: האינדקס הראשון שבו c[i] < v. */
function boundDesc(glyphs, v) {
  let lo = 0, hi = glyphs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (glyphs[mid].cluster >= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * אינדקסים של גרפמות (מערך עולה-רצוף מאומת) ש-start ≥ ds ו-end ≤ de —
 * שקול-ביטים ל: for (g of graphemes) if (g.start >= ds && g.end <= de) push.
 * starts עולים ⇒ אינדקס ההתחלה נמצא בחיפוש בינארי; ends עולים ⇒ ההליכה
 * נעצרת בחריגה הראשונה מ-de.
 */
function graphemeIndicesWithin(graphemes, ds, de) {
  const n = graphemes && graphemes.length;
  const out = [];
  if (!n || de <= ds) return out;
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (graphemes[mid].start < ds) lo = mid + 1;
    else hi = mid;
  }
  for (let k = lo; k < n; k++) {
    const g = graphemes[k];
    if (g.end > de) break;
    if (g.start >= ds) out.push(k);
  }
  return out;
}

module.exports = { glyphIndicesForRange, graphemeIndicesWithin, glyphRangeLoHi, graphemeRangeLoHi };
