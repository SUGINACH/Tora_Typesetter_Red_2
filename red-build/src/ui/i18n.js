// src/ui/i18n.js — מערכת שפות (i18n) לכל התוכנה: עברית (ברירת המחדל) + ערכת אנגלית (D-193)
'use strict';

/**
 * **D-193 (04.12 — בקשת משתמש):** «יצירת ערכת שפה אנגלית לכל התוכנה, הבחירה
 * בשפה תהיה בתוך כרטיסיית "מראה", ועברית היא ברירת המחדל».
 *
 * עקרונות המימוש:
 *  - **עברית היא שפת המקור וברירת המחדל.** המחרוזות בקוד נשארות עברית צחה;
 *    `t('...')` מחזיר אותן כלעומת שהן כשהשפה היא עברית.
 *  - **ערכת אנגלית = מילון חד-מפתחי** (lang-en.js): המפתח הוא המחרוזת העברית
 *    עצמה (single source — אין מפתחות סימטיים שיכולים להתפזר). מחרוזת
 *    שאין לה תרגום נופלת חזרה לעברית בשקיפות — לעולם לא תווית ריקה.
 *  - **מחרוזות עם פרמטרים** — `tF('…{n} עמודים…', {n: 12})`: הפרמטרים מוחלפים
 *    בפלייסהולדרים `{name}` בשתי השפות.
 *  - **החלפת שפה = ריענון מלא של הממשק**: המסמך שבעורך נשמר ב-sessionStorage
 *    ומושב לאחר הריענון (מסלול handoff ב-browser-entry) — ההגדרות שמורות
 *    ממילא ב-localStorage (SRS §17.1).
 *  - **כיוון הפריסה נשאר RTL בשתי השפות** (הכרעה מתועדת D-193): התוכנה מעמדת
 *    ספרי קודש עבריים, עמודי הספר ותצוגתם RTL מטבעם; רק `lang` מסמן החלפה
 *    עבור קוראי מסך וכליי נגישות. תרגום הכרום אינו משנה כיוון פיזי של רכיבים.
 *  - אפס תלות חיצונית; DOM-agnostic (עובד גם ב-Node לבדיקות).
 */

const LANG_STORAGE_KEY = 'imudify-ui-lang';
const SUPPORTED_LANGS = ['he', 'en'];

/** ערכת השפה האנגלית (נטענת בעצלת פעם ראשונה בלבד כשהשפה אינה עברית). */
let enPack = null;
function getEnPack() {
  if (enPack === null) {
    try { enPack = require('./lang-en') || {}; }
    catch (e) { enPack = {}; } // חבילה חסרה — נפילה שקופה לעברית
  }
  return enPack;
}

let currentLang = 'he';
const changeListeners = new Set();

/** ברירת המחדל: עברית. ערך שמור חוקי ('en') מכריע; כל דבר אחר — עברית. */
function detectInitialLang() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'he';
    const raw = String(window.localStorage.getItem(LANG_STORAGE_KEY) || '').trim().toLowerCase();
    return raw === 'en' ? 'en' : 'he';
  } catch (e) { return 'he'; }
}

/** סימון `lang` על המסמך (נגישות); הפריסה נשארת RTL — ראה כותרת המודול. */
function applyDocumentLang() {
  try {
    if (typeof document !== 'undefined' && document.documentElement && document.documentElement.setAttribute) {
      document.documentElement.setAttribute('lang', currentLang);
    }
  } catch (e) { /* Node DOM-shim */ }
}

/** אתחול בעלייה — קריאה אחת מ-browser-entry לפי בניית ה-UI. מחזיר את השפה. */
function init() {
  currentLang = detectInitialLang();
  applyDocumentLang();
  return currentLang;
}

function getLang() { return currentLang; }
function isRtl() { return true; } // הפריסה RTL תמיד (D-193) — מוצג לצרכנים עתידיים

/** תרגום מחרוזת. עברית/חסר — כלעומת שהן; אנגלית — מילון, ואם אין — עברית. */
function t(s) {
  if (s == null) return s;
  if (currentLang === 'he') return s;
  const pack = getEnPack();
  if (Object.prototype.hasOwnProperty.call(pack, s) && pack[s] != null) return pack[s];
  return s; // נפילה שקופה — לעולם לא ריק
}

/** תרגום מחרוזת עם פרמטרים: tF('…{n}…', {n: 3}) — החלפה בכל השפות. */
function tF(s, params) {
  let out = t(s);
  if (params) {
    for (const k of Object.keys(params)) {
      out = String(out).split('{' + k + '}').join(String(params[k]));
    }
  }
  return out;
}

/**
 * החלפת שפה: שמירה ב-localStorage + הודעה למאזינים. את ריענון ה-UI מבצע
 * המאזין ב-app-shell (שמירת handoff ⇒ location.reload) — לא כאן, כדי
 * שהמודול יישאר DOM-agnostic ובטוח ל-Node.
 */
function setLang(lang) {
  const next = (String(lang || '').trim().toLowerCase() === 'en') ? 'en' : 'he';
  if (next === currentLang) return currentLang;
  currentLang = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANG_STORAGE_KEY, currentLang);
    }
  } catch (e) { /* אחסון חסום — ההחלפה תחיה לסשן הנוכחי בלבד */ }
  applyDocumentLang();
  for (const cb of changeListeners) { try { cb(currentLang); } catch (e) { /* מאזין לא חוסם */ } }
  return currentLang;
}

function onChange(cb) {
  if (typeof cb === 'function') changeListeners.add(cb);
  return () => changeListeners.delete(cb);
}

function supportedLangs() { return SUPPORTED_LANGS.slice(); }

module.exports = { t, tF, init, setLang, getLang, isRtl, onChange, supportedLangs, LANG_STORAGE_KEY };
