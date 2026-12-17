// src/engine/typography/glyph-paint-order.js — סדר ציור גליפים למילה מעוצבת (M1.3, 13.12)
'use strict';

/**
 * **BIDI-NUMPREFIX-01 (M1.3, 13.12):** HarfBuzz מחזיר את גליפי המילה כשהם מסודרים
 * לפי ריצות ה-bidi: ריצת RTL הפוכה לסדר חזותי, ואחריה ריצת המספרים (LTR) בסדר
 * לוגי. כששתי הריצות חולקות **אותו גופן** (פרוסה אחת) הסדר הזה מצויר משמאל
 * לימין כמו שהוא, והתוצאה היא «וג3.14-» במקום «וג-3.14» — המפריד נשאר בקצה
 * השמאלי במקום בין העברית למספר.
 *
 * התיקון ברמת הציור בלבד (המודל ו-modelSha אינם משתנים — התנאי שדחה את
 * הניסיון הקודם ב-D-176): אם המילה מכילה עברית **ומסתיימת** בריצת ספרות, שני
 * הבלוקים מוחלפים — ריצת המספרים מצוירת בצד שמאל (הסדר החזותי הנכון), וריצת
 * ה-RTL (שכבר הפוכה לסדר חזותי) אחריה. מילים עם כמה פרוסות (F-08, «ו-abc1»)
 * אינן מושפעות: הפרוסה העברית קצרה ממספר התווים הלועזיים, ולכן לא מתבצעת
 * החלפה; הסדר בין הפרוסות כבר נכון דרך המיקומים (seg.o).
 *
 * @param {{g?:Array}} seg — פרוסה מהמודל (seg.g = [gid, ?, xAdv, ?, dx, dy])
 * @param {string} text — טקסט המילה
 * @returns {Array} סדר הגליפים לציור (אותו מערך או עותק מסודר)
 */
function paintOrderForSegment(seg, text) {
  const g = seg && Array.isArray(seg.g) ? seg.g : null;
  if (!g || g.length < 2) return g || [];
  const s = String(text == null ? '' : text);
  if (!/[\u0590-\u05FF]/.test(s)) return g; // אין עברית — אין ריצת RTL להחליף
  const m = /[0-9][0-9.,]*$/.exec(s);
  if (!m || m.index === 0) return g; // אין ריצת מספרים בסוף המילה
  const n = m[0].length;
  if (n <= 0 || n >= g.length) return g; // הריצה הלועזית היא כל הפרוסה — אין מה להחליף
  // החלפת בלוקים: [RTL חזותי][LTR לוגי] → [LTR לוגי][RTL חזותי]
  return g.slice(g.length - n).concat(g.slice(0, g.length - n));
}

module.exports = { paintOrderForSegment };
