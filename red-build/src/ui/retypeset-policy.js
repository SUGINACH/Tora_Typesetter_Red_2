// src/ui/retypeset-policy.js — מדיניות עימוד־מחדש (REQ-UI-02, D-19/D-64; סגירת D-44)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * **D-64 — מחלקת שינוי קל/כבד:**
 * - **קל (light):** מפתחות שה־PageModel הקיים נשאר תקף עבורם, והמקרין המאוחד
 *   צורך אותם ישירות בזמן רינדור. שינוי קל ⇒ רינדור מחדש בלבד, ללא הרצת מנוע.
 * - **כבד (heavy):** כל מפתח שמוטמע במדידה, בשורות, בעיטורים או ב־PageModel.
 *   שינוי כזה מחייב יצירת PageModel חדש לפני שהמקרינים יכולים להציגו.
 *   שינוי כבד ⇒ **אין עימוד אוטומטי** (F-06) — כפתור ⚡ מהבהב; לחיצה = נתיב
 *   מיידי בלי debounce (Claude §6.2(7)).
 *
 * הוכחת D-64 חייבת להתבצע מול renderModelPage במסלול Unified, לא מול renderPage
 * של Legacy. הגדרה שמייצרת נתון ב־PageModel (למשל LineModel.align או fn-rule
 * decoration) לעולם אינה יכולה להיות light, גם אם ה־DOM הישן ידע לצייר אותה.
 */

/** מפתחות קלים — נצרפים בזמן־רינדור בלבד (הוכחת שקילות בבדיקה; ראו D-64). */
const LIGHT_KEYS = new Set([
  'background-color',        // renderModelPage: root.style.backgroundColor (rgba אמיתי — P0-5)
  'background-opacity'       // renderModelPage: rgba() — שני המפתחות אינם משנים PageModel
]);

/** @returns {'light'|'heavy'} מחלקת השינוי של מפתח הגדרה */
function classifyChange(key) {
  return LIGHT_KEYS.has(key) ? 'light' : 'heavy';
}

/** רוחב הריכוז לשינויים קלים — צרכן אמיתי של debounce-light-change-ms (D-44). */
function getDebounceMs(settings) {
  const v = Number(settings && settings['debounce-light-change-ms']);
  return Number.isFinite(v) && v >= 50 ? Math.min(2000, v) : 350;
}

/**
 * טבלת המדיניות לתצוגה בעזרת ה־UI (REQ-UI-02: "policy table rendered in UI help").
 * נתונים בלבד — הפאנל מרנדר מכאן; אין הגיון כפול.
 */
function policyTable() {
  return [
    {
      cls: 'light', labelHe: i18n.t('שינוי קל — רינדור מחדש אוטומטי (מרוכז)'),
      keys: [...LIGHT_KEYS],
      behaviorHe: 'מרוכז לפי «השהיית שינויים קלים» (ברירת מחדל 350ms); רינדור בלבד — בלי הרצת מנוע; תקציב ≤ 2 שניות.'
    },
    {
      cls: 'heavy', labelHe: i18n.t('שינוי כבד — כפתור ⚡ «עדכן ועמד מחדש»'),
      keys: [i18n.t('(כל שאר ההגדרות — פריסה, טיפוגרפיה, מספור, כותרות, הערות, מבנה)')],
      behaviorHe: i18n.t('אין עימוד אוטומטי משום בקרה (F-06); הכפתור מהבהב עד לחיצה; לחיצה = עימוד מיידי בלי debounce.')
    }
  ];
}

module.exports = { LIGHT_KEYS, classifyChange, getDebounceMs, policyTable };
