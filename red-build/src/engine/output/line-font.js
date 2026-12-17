// src/engine/output/line-font.js — מפרט גופן/גודל של שורה לפי סוגה (03.11(ג))
'use strict';

/**
 * **מקור יחיד** לגודל/גופן של שורה לפי סוגה — נצרך גם על ידי geometry-projector
 * (הקרנת PDF) וגם על ידי dom-renderer (תצוגה חיה + ייצוא HTML). בעבר הפרויקטור
 * ידע לחשב את גודל הכותרת אך ה-DOM לא — והתצוגה הציגה כותרות בגודל הגוף
 * והתעלמה מהחלפת גופן הגוף (דיווח משתמש 03.11: "ניסיתי להחליף גופן, בתצוגה
 * לא השתנה כלום").
 */

/** גודל גופן (pt) של שורה לפי סוגה (מקור: מפתחות heading-N-size-pt של הרישום).
 * **S6.3:** המודל קובע — ln.sizePt שנישא על השורה (הקדמה 11.5pt, הערות,
 * כותרות inline) גובר; רק בהיעדרו נופלים להגדרות. בלי זה גוף ההקדמה
 * הוצג ב-12pt בעוד המנוע מדד 11.5pt — סחף מדידה↔רינדור. */
function lineFontSizePt(ln, settings) {
  if (ln && ln.sizePt != null && Number.isFinite(Number(ln.sizePt)) && Number(ln.sizePt) > 0) {
    return Number(ln.sizePt);
  }
  if (ln && ln.kind === 'heading') {
    const s = settings[`heading-${ln.level}-size-pt`];
    return s || settings['body-font-size-pt'];
  }
  return settings['body-font-size-pt'];
}

/** משפחת גופן של שורה לפי סוגה (heading-N-font; ריק ⇒ גופן הגוף).
 * **S6.3:** ln.font שנישא על השורה (גוף ההקדמה ⇒ Frank Ruhl Libre) גובר —
 * הרינדור באותו גופן שבו המנוע מדד (prefaceApi). */
function lineFontFamily(ln, settings) {
  if (ln && ln.font) return ln.font;
  if (ln && ln.kind === 'heading') {
    const f = settings[`heading-${ln.level}-font`];
    if (f) return f;
  }
  return settings['body-font'] || '';
}

/** pt → px (96/72) עם עיגול יציב (אותו נוסח בכל הנתיבים). */
function ptToPx(pt) {
  return Math.round(Number(pt) * (96 / 72) * 100) / 100;
}

/** **S73 (צבע פר-גופן מההגדרות):** '#RRGGBB'/'#RGB' → [r,g,b] בטווח 0..1
 * ל-pdf-writer (rg) ול-DOM. ערך חסר/בלתי-תקין ⇒ null (=שחור, ברירת המחדל
 * של כל ההגדרות — ברירת מחדל שחורה פולטת 0 בתים ב-PDF: אין אופרטור rg). */
function hexColorToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255
  ];
}

// הייצוא המלא בסוף הקובץ (כולל עזרי W-2)


// ============ W-2 (cutover residue, מפת צרכנים 27.11): עזרי-סגנון משותפים ============
// **PT_CLASS / bgRgba / fontStack** הועברו לכאן מ-dom-renderer (שארית cutover —
// dom-renderer הוא אורקל בדיקות בלבד ואינו נאגד עוד בבאנדלי המוצר; המקרין
// הקנוני pagemodel-dom-renderer צורך אותם מכאן). החוזה הציבורי של dom-renderer
// נשמר במלואו — הוא מייבא מכאן ומייצא הלאה (אפס שינוי לבדיקות).

const PT_CLASS = {
  'regular': 'page page--regular',
  'shaar-main': 'page page--shaar page--shaar-main',
  'shaar-sub': 'page page--shaar page--shaar-sub',
  'shaar-back': 'page page--shaar page--shaar-back',
  'preface': 'page page--preface',
  'sign-open': 'page page--sign-open',
  'h3-spread': 'page page--h3-spread',
  'endnotes': 'page page--endnotes',
  'toc-general': 'page page--toc page--toc-general',
  'toc-detail': 'page page--toc page--toc-detail',
  'custom': 'page page--custom',
  'filler': 'page page--filler',
  // **Iteration-006 (RC-B1 — עמודי מילוי ריקים בפרופיל המאוחד):** המודל
  // המאוחד מייצר עמודי blank (מילוי לפני שער-משנה שחייב recto — נמדד:
  // 8 עמודים כאלה ב-very_long, תמיד צמודים ל-shaar-sub). בלי המיפוי הם
  // קיבלו className='page' בלי page--* ⇒ TYPE_UNKNOWN באודיט החי (סיווג
  // העמוד לא זיהה אף מחלקה). מחלקת CSS ייעודית לכל סוג עמוד.
  'blank': 'page page--blank'
};

/** rgba() אמיתי מ‑background-color + background-opacity (תיקון P0-5). */
function bgRgba(color, opacity) {
  const hex = String(color || '#ffffff');
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  const op = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
  if (!m) return hex; // שם־צבע/תבנית אחרת — כמו שהוא
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${op})`;
}

/** **03.11(ד):** מחסנית גופן — תומכת גם בערך מרובה־משפחות ("'A', 'B', serif"
 * מהמקור). גרשיים מנוטרלים (הזרקה בטוחה ל-CSS), משפחות גנריות (serif/sans-serif)
 * עוברות כמו שהן, ופולבאקים עבריים נוספים רק אם אינם כבר ברשימה. */
function fontStack(family) {
  // ניקוי לפי משפחה: גרשיים מוסרים, ותווים מסוכנים להזרקת CSS (; : { } / וכו')
  // נפסלים — נשארים אותיות (לטיניות ועבריות), ספרות, רווחים ומקפים בלבד.
  const safe = (x) => String(x || '').replace(/'/g, '').replace(/[^\w\u0590-\u05FF\uFB1D-\uFB4F\s-]/g, '').trim();
  const parts = String(family || '').split(',').map(safe).filter(Boolean);
  if (!parts.length) return '';
  const out = [];
  const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i;
  for (const p of parts) {
    out.push(GENERIC.test(p) ? p : `'${p}'`);
  }
  for (const fb of ['Frank Ruhl Libre', 'David', 'serif']) {
    const plain = `'${fb}'`;
    if (!out.includes(plain) && !out.includes(fb)) out.push(GENERIC.test(fb) ? fb : plain);
  }
  return out.join(', ');
}
module.exports = { lineFontSizePt, lineFontFamily, ptToPx, hexColorToRgb, PT_CLASS, bgRgba, fontStack };
