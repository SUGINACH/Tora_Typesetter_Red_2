// src/engine/audit/sparse-lines.js — C-06 / L-5: זיהוי שורות דלילות (בלי שינוי עימוד)
'use strict';

/**
 * **L-5 (FINAL_GOAL_V3 §6.2; משימה C-06 — שלב הזיהוי):** שורה דלילה היא שורה
 * באמצע פסקה שבה הרווח בין המילים גדול מ-150% מחציון הרווחים בעמוד. הבדיקה
 * היא לפי רווחים, לא לפי רוחב השורה. שורת סוף פסקה (p-end, `isLast`) אינה
 * דלילה (L-4).
 *
 * המעבר קורא את ה-PageModel הסופי בלבד — אותן תיבות דיו שהמקרינים מציירים
 * (מדידה = דיו, E-3) — ואינו משנה דבר (E-2: אין תיקון אחרי הפריסה). כל ממצא
 * נרשם ב-ledger (`sparse-line`) ומוצג בלשונית הבדיקה (E-7). לפי D-148 השארית
 * שאחרי הפיזור בתוך הפסקה (D-147) מוסברת, ולכן היא נרשמת כמידע (`info`).
 *
 * - **מועמדות:** שורות גוף (`kind:'paragraph'`, `area:'column'`), מיושרות לשני
 *   הצדדים (`align:'justify'` — רק בהן הרווח נמתח), שאינן שורת סוף פסקה,
 *   ושיש בהן לפחות שתי מילים. שורה שנחתכה בסוף טור או עמוד (p-cut) נבדקת.
 * - **רווח בין מילים:** המרחק האופקי בין תיבות דיו סמוכות (`x`, `w`) בסדר החזותי.
 * - **רווח השורה:** חציון הרווחים שבה (עמיד לצמידות בודדת, כמו סמן הערה).
 * - **חציון העמוד:** חציון כל הרווחים בשורות הגוף של העמוד, כולל שורות סוף
 *   פסקה — «חציון הרווחים בעמוד» כלשון L-5.
 *
 * **היקף:** שורות הגוף שבטורים. שורות הערות השוליים, הערות הצד והשורות
 * המבניות (תוכן עניינים, שערים) אינן בהיקף הזיהוי הזה.
 */

/** סף L-5: רווח השורה גדול מ-150% מחציון הרווחים בעמוד. */
const SPARSE_GAP_RATIO = 1.5;

function median(values) {
  if (!values.length) return null;
  const s = values.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * רווחים בין תיבות דיו סמוכות של מילים גלויות, בסדר חזותי (משמאל לימין).
 * **D-147 (אין זיהוי כוזב):** בשורה שיש בה חלון של מילה ראשונה (`window`) —
 * המילה הפותחת המוגדלת בשורה הראשונה, או השטח הריק שמתחתיה בשורה השנייה —
 * הרווח הצמוד לקצה הפותח (הימני) אינו רווח בין מילים ואינו נספר.
 */
function wordGaps(line) {
  const words = (line && Array.isArray(line.words) ? line.words : [])
    .filter((w) => w && w.w > 0 && Number.isFinite(w.x) && String(w.text != null ? w.text : '').trim() !== '')
    .sort((a, b) => a.x - b.x);
  const gaps = [];
  for (let i = 1; i < words.length; i++) gaps.push(words[i].x - (words[i - 1].x + words[i - 1].w));
  if (line && line.window === true && gaps.length) gaps.pop();
  return gaps;
}

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * @param {Array<object>} pages — עמודי ה-PageModel הסופי (קריאה בלבד)
 * @returns {{ratio:number, checked:number, findings:Array<{page:number, lineId:string, col:(number|null), words:number, lineGapPx:number, pageMedianPx:number, ratio:number}>}}
 */
function detectSparseLines(pages) {
  const findings = [];
  let checked = 0;
  (Array.isArray(pages) ? pages : []).forEach((page, pIdx) => {
    const body = ((page && page.lines) || []).filter((l) => l && l.kind === 'paragraph' && l.area === 'column');
    if (!body.length) return;
    const gapsByLine = body.map(wordGaps);
    const pageMedian = median([].concat(...gapsByLine));
    if (!(pageMedian > 0)) return;
    const pageIndex = page.index != null ? page.index : pIdx;
    body.forEach((line, i) => {
      if (line.isLast === true || line.align !== 'justify') return;
      const gaps = gapsByLine[i];
      if (!gaps.length) return;
      checked++;
      const lineGap = median(gaps);
      if (lineGap > SPARSE_GAP_RATIO * pageMedian) {
        findings.push({
          page: pageIndex,
          lineId: line.id != null ? String(line.id) : `p${pageIndex}.l${i}`,
          col: line.col != null ? line.col : null,
          words: gaps.length + 1,
          lineGapPx: round2(lineGap),
          pageMedianPx: round2(pageMedian),
          ratio: round2(lineGap / pageMedian)
        });
      }
    });
  });
  return { ratio: SPARSE_GAP_RATIO, checked, findings };
}

module.exports = { detectSparseLines, SPARSE_GAP_RATIO };
