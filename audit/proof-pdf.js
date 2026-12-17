// audit/proof-pdf.js — מה נוסף על העמוד ב-PDF למגיה: מספר כל 5 שורות, סימון מקומות וכותרת «עותק להגהה».
//
// גיאומטריה בלבד, מתוך ה-PageModel. ה-PDF להדפסה אינו עובר כאן.
'use strict';

const STEP = 5;
const NUM_PT = 6.5;
const RED = [0.75, 0.15, 0.1], AMBER = [0.8, 0.5, 0.05], GREY = [0.45, 0.45, 0.45];
const COLOR = { hole: RED, widow: RED, columns: AMBER, bottom: AMBER };
const widthOf = (text) => text.length * NUM_PT * 0.72; // בפיקסלים; ספרה היא כחצי מגודל האות

/**
 * @param {object} model — PageModel
 * @param {object} tension — תוצאת bookTension
 * @returns {Array<{texts:Array, bars:Array}>} — לפי אינדקס העמוד
 */
function proofMarks(model, tension) {
  const byPage = new Map((tension ? tension.pages : []).map((p) => [p.page, p.items]));
  return model.pages.map((p, i) => {
    const out = { texts: [], bars: [] };
    const lines = p.lines.filter((l) => l.area === 'column' && l.projected !== false && l.words.length);
    if (!lines.length) return out;
    out.texts.push({ text: 'עותק להגהה', x: p.geometry.width / 2 - 24, y: 26, sizePt: 8, color: GREY });
    const margin = p.lines.filter((l) => l.area === 'margin');
    const cols = [...new Set(lines.map((l) => l.col))].sort();
    const box = new Map(cols.map((c) => {
      const own = lines.filter((l) => l.col === c);
      return [c, { own, x: Math.min(...own.map((l) => l.x)), r: Math.max(...own.map((l) => l.x + l.w)), top: own[0].y, bottom: Math.max(...own.map((l) => l.y + l.h)) }];
    }));
    for (const c of cols) {
      const b = box.get(c), left = c > 0; // הטור השמאלי ממוספר בשוליים השמאליים
      b.own.forEach((l, k) => {
        if ((k + 1) % STEP) return;
        const text = String(k + 1), w = widthOf(text);
        let x = left ? b.x - 5 - w : b.r + 5;
        for (const m of margin) { // הערת צד באותו גובה — המספר עובר אל מעבר לה
          if (m.y + m.h < l.y || m.y > l.y + l.h || x + w < m.x - 2 || x > m.x + m.w + 2) continue;
          x = left ? m.x - 4 - w : m.x + m.w + 4;
        }
        out.texts.push({ text, x, y: l.baselineY, sizePt: NUM_PT, color: GREY });
      });
    }
    for (const it of byPage.get(i) || []) {
      const own = it.col == null ? cols : [it.col];
      for (const c of own) {
        const b = box.get(c);
        if (!b) continue;
        if (it.kind === 'short') { // קו מתחת לשורה האחרונה הקצרה
          const l = b.own.find((x) => x.isLast && x.words.map((w) => w.text).join(' ') === it.text);
          if (l) { const x = Math.min(...l.words.map((w) => w.x)); out.bars.push({ x, y: l.baselineY + 4, w: Math.max(...l.words.map((w) => w.x + w.w)) - x, h: 1, color: AMBER }); }
        } else if (COLOR[it.kind]) { // קו לאורך השורות האחרונות של הטור
          const from = Math.max(b.top, b.bottom - 170);
          const bar = { x: c > 0 ? b.x - 3 : b.r + 2, y: from, w: 1.6, h: b.bottom - from, color: COLOR[it.kind] };
          const same = out.bars.find((q) => q.x === bar.x && q.y === bar.y);
          if (!same) out.bars.push(bar); else if (bar.color === RED) same.color = RED;
        }
      }
    }
    return out;
  });
}

module.exports = { proofMarks };
