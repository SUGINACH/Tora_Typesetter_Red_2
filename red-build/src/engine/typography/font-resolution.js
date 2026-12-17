// src/engine/typography/font-resolution.js — שלב החלטת-הגופן לפני כל מדידה (D-119)
'use strict';

/**
 * **D-119 (30.11 — הכרעת משתמש #2, מילולית):** "אני לא מבין למה נעשית מדידה
 * לפני שברור באיזה גופן יעשה שימוש? צריך ששיהיה כלל ברור — קודם תהיה בחירה
 * ברורה של הגופן (או נפילה לברירת מחדל), והמדידות יעשו רק אחרי זה!"
 *
 * **הכלל שנקבע כאן (מקור-סמכות יחיד):** בכל typeset, לפני המדידה הראשונה,
 * כל תפקיד-גופן ברישום (type='font') נפתר ל**משפחה קונקרטית אחת שנרשמה
 * בפועל** (registerFont — הבתים נמדדים ב-hmtx אמת):
 *  1. ערך ריק — ירושה מכוונת (למשל page-num-font ריק = גוף הטקסט) — לא נוגעים.
 *  2. הערך כולו רשום — כבר בחירה ברורה; ללא שינוי (אפס תקורה, אפס שינוי ברירת מחדל).
 *  3. מחסנית ("A, B, C") — המשפחה הראשונה במחסנית שרשומה היא הבחירה (סמנטיקת
 *     מחסנית-גופן של הדפדפן); שאר המחסנית נושרת — MeasureAPI קושרת זהות-מחרוזת
 *     מלאה, ולכן ערך מחסנית מעולם לא נקשר למטריקות אמת.
 *  4. אף משפחה אינה רשומה — **נפילה לברירת מחדל מפורשת**: ברירת הרישום של
 *     המפתח (אם רשומה) ← גופן ברירת-המחדל של הגוף. הנפילה מתועדת בדוח —
 *     לא בשקט, ולא נפילה עיוורת לטבלאות קירוב.
 *  5. אין אף גופן רשום בסביבה (Node/כלים ללא registerFont) — המצב נרשם
 *     כ-unresolved בדוח (מדידת-טבלה, מתועדת וגלויה) — המשך עבודה, לא כשל.
 *
 * ההחלטה מוחלת על **כל** הצרכנים כאחד — מדידה, תצוגה (fontStack ב-DOM),
 * הקרנת PDF (תת-גופן לפי משפחה) — תצוגה=ייצוא נשמר מאותה בחירה ברורה אחת.
 * הפונקציה טהורה: אינה רושמת/מסירה גופנים ואינה מודדת כלום.
 */

const { getSettingDefs } = require('../core/settings-registry');
const { registeredFonts } = require('./measure-api');

/** גופן ברירת-המחדל של הגוף — הנפילה האחרונה בשרשרת (מוטמע בקטלוג החי). */
const DEFAULT_BODY_FONT = 'Frank Ruhl Libre';

/** המשפחה הראשונה במחסנית שנרשמה בפועל; null אם אף אחת. */
function firstRegisteredInStack(value, registered) {
  const stack = String(value == null ? '' : value).split(',').map(x => x.trim()).filter(Boolean);
  for (const fam of stack) if (registered.has(fam)) return fam;
  return null;
}

/**
 * פותר את כל תפקידי-הגופן בהגדרות למשפחות קונקרטיות.
 * @param {object} settings — הגדרות ממוזגות (אינן משתנות; מוחזר עותק)
 * @returns {{settings:object, report:{roles:number, resolvedInline:number, fallbacks:Array, unresolved:Array, anyRegistered:boolean, resolvedCount:number}}}
 */
function resolveTypographyFonts(settings) {
  const s = { ...(settings || {}) };
  const registered = registeredFonts;
  const report = {
    roles: 0,
    resolvedInline: 0,
    fallbacks: [],
    unresolved: [],
    anyRegistered: registered.size > 0,
    resolvedCount: 0
  };
  for (const def of getSettingDefs()) {
    if (def.type !== 'font') continue;
    const raw = s[def.id];
    if (raw == null || String(raw).trim() === '') continue; // ריק = ירושה מכוונת
    report.roles++;
    const value = String(raw).trim();
    if (registered.size === 0) {
      report.unresolved.push({ key: def.id, value, reason: 'no-registered-fonts' });
      continue;
    }
    if (registered.has(value)) { report.resolvedInline++; continue; } // כבר בחירה ברורה
    const stackHit = firstRegisteredInStack(value, registered);
    if (stackHit != null) {
      s[def.id] = stackHit;
      report.fallbacks.push({ key: def.id, from: value, to: stackHit, reason: 'stack-family-resolved' });
      continue;
    }
    // אף משפחה אינה רשומה — נפילה לברירת מחדל מפורשת (רישום ← גוף ברירת-המחדל)
    const defDefault = def.default != null && String(def.default).trim() !== '' ? firstRegisteredInStack(def.default, registered) : null;
    const target = defDefault != null ? defDefault : (registered.has(DEFAULT_BODY_FONT) ? DEFAULT_BODY_FONT : null);
    if (target != null) {
      s[def.id] = target;
      report.fallbacks.push({ key: def.id, from: value, to: target, reason: 'font-not-registered-fallback-default' });
    } else {
      report.unresolved.push({ key: def.id, value, reason: 'font-not-registered-no-default' });
    }
  }
  report.resolvedCount = report.roles - report.unresolved.length;
  return { settings: s, report };
}

module.exports = { resolveTypographyFonts, firstRegisteredInStack, DEFAULT_BODY_FONT };
