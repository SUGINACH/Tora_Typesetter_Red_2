// src/engine/output/shaar-content.js — מודל תוכן עמודי השער (03.11(ד))
'use strict';
const { isImudProfile } = require('../layout/page-templates'); // **C-09 / D-131:** מקור יחיד לפרופיל (במקום בדיקת _layout-profile/_imudRaw)

/**
 * **מקור יחיד (F-09) לתוכן המובנה של עמודי השער** — פורט renderMainShaar/
 * renderSubShaar/renderBackShaar של הפרויקט המקורי. נצרך על ידי שני הנתיבים:
 * dom-renderer (תצוגה חיה + ייצוא HTML) ו-geometry-projector (ייצוא PDF) —
 * כך שהשער נראה אותו דבר בכל הפלטים (עד כאן ההיטל לא כלל את תוכן השער
 * וה־PDF הראה עמודים ריקים).
 *
 * **Iteration-003 (legacy parity — חוזה השערים של המקור):**
 *  - מקור התוכן של השער הראשי = המטא-דאטה של המסמך (כמו gateLinesFor במורשת:
 *    meta.bookTitle/subject/desc/edition/author). הגדרות imud-book-* הן שדות
 *    טופס שברירת המחדל שלהן ב-default_settings.json היא שמות מקום — הן
 *    גיבוי בלבד כשאין מטא. השער האחורי — להפך (שדות הפאנל קודם, מטא ממלא —
 *    כמו cfg.backCopyright || meta.copyright במורשת).
 *  - מיקומים אנכיים מכוילים מהייחוס (px@96dpi; המקור במ"מ — pt(v)=v×4/3):
 *    ראשי — כותרת 170.8, משנה 300.3, תיאור 547.1, מהדורה 744.0, מחבר 951.3;
 *    אחורי — כותרת-זכויות 255.7, זכויות 288.5, הוצאה 476.4, קשר 667.9,
 *    נוספים 859.1; משנה — כותרת 460.9, המשך 626.3.
 *  - גודל כותרת שער-המשנה = s-h1 (heading-1-size-pt, 50pt במקור) — לא 36
 *    קבוע. גופן ההמשך של שער-המשנה = David Libre (כמו ההקשחה המכוילת
 *    במורשת — הייחוס מציג אותו, לא את f-sh-sub).
 *  - אין בס״ד/שנה בשער הראשי ואין כתרים גרפיים — העיטורים הם רקע השער
 *    המכויל (decoration/gate-design.js) כמו במקור.
 */

const MM_TO_PX = 96 / 25.4;
const PT = (v) => v * (96 / 72); // "mm-ish" units of the legacy calibration → px
const { shaarArtOf } = require('../decoration/shaar-art');
const { resolveShaarBox, clampShaarBox } = require('../decoration/shaar-boxes'); // **D-03:** גיאומטריה טהורה — מקור יחיד

/** **D-03:** מזהה שער פרטני לשמירת מיקום — ראשי/אחורי קבועים; משנה לפי החלק
 * (או כותרת הרמה כשאין חלק) — יציב מול שינויי עימוד (לא אינדקס עמוד!). */
function shaarIdOf(page) {
  const t = page && page.type;
  if (t === 'shaar-main') return 'main';
  if (t === 'shaar-back') return 'back';
  const info = (page && page.shaarInfo) || {};
  if (info.part != null && String(info.part) !== '') return String(info.part);
  if (info.title != null && String(info.title) !== '') return String(info.title);
  return 'sub';
}

/** **D-03:** פרסור בטוח של מפת המיקומים (shaar-box-positions) — קלקול/זבל ⇒ ריק (= ברירות מחדל). */
function parseSavedShaarPositions(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    return d;
  } catch (e) { return null; }
}

/** תיבת השער לפי הסוג — מיקומי המקור (מ"מ → פיקסלים); **D-03:** מיקום שנערך
 * בגרירה (shaar-box-positions, לפי מזהה שער פרטני) גובר על ברירת המחדל.
 * ‏`shiftY` — הפרש הגרירה האנכית מברירת המחדל: במצב fixed (פרופיל IMUD)
 * הבלוקים נעוצים במיקומים מכוילים אבסולוטיים, ולכן ההיסט מוחל עליהם בחותמת
 * (ב-between/center התיבה עצמה מנחה את הפריסה — אין היסט). ריק/ברירת מחדל ⇒
 * ‏shiftY=0 והפלט זהה-ביטים להיום. */
function shaarBoxOf(pageOrType, settings) {
  const type = typeof pageOrType === 'string' ? pageOrType : (pageOrType && pageOrType.type);
  const imudProf = isImudProfile(settings);
  const mode = imudProf ? 'fixed' : null;
  const mm = (v) => Math.round(v * MM_TO_PX);
  let dflt;
  if (type === 'shaar-main') dflt = { top: mm(20), bottom: mm(16), right: mm(15), left: mm(15), mode: mode || 'between' };
  else if (type === 'shaar-sub') dflt = { top: mm(20), bottom: mm(20), right: mm(95), left: mm(15), mode: mode || 'center' };
  else dflt = { top: mm(22), bottom: mm(18), right: mm(15), left: mm(95), mode: mode || 'center' };
  // לציור מהספרייה יש מסגרת משלו, והטקסט מתחלק בתוכה במקום לשבת במיקומים של העיצוב המובנה
  const art = shaarArtOf(type, settings, pageOrType && pageOrType.template);
  const builtin = dflt;
  if (art) dflt = { ...dflt, ...art.box, mode: type === 'shaar-main' ? 'between' : type === 'shaar-sub' ? 'center' : 'even' };
  let saved = parseSavedShaarPositions(settings['shaar-box-positions']);
  const category = type === 'shaar-main' ? 'main' : type === 'shaar-sub' ? 'sub' : 'back';
  // מיקום שמור שזהה לעיצוב המובנה לא נבחר עבור הציור הזה
  const own = art && saved && saved[category] && saved[category][shaarIdOf(pageOrType)];
  if (own && ['top', 'bottom', 'right', 'left'].every((k) => Number(own[k]) === builtin[k])) saved = null;
  if (saved) {
    const tpl = pageOrType && pageOrType.template;
    let { box } = resolveShaarBox(category, shaarIdOf(pageOrType), null, saved, dflt);
    if (tpl && Number.isFinite(tpl.width) && Number.isFinite(tpl.height)) {
      box = clampShaarBox(box, tpl.width, tpl.height); // הגנה לעריכת יד/פרויקט חיצוני
    }
    const shiftY = dflt.mode === 'fixed' ? (box.top - dflt.top) : 0;
    return { ...box, mode: dflt.mode, shiftY };
  }
  return { ...dflt, shiftY: 0 };
}

/** פיצול מקף של כותרת חלק (renderSubShaar המקורי): main=לפני, sub=אחרי. */
function splitPartTitle(text) {
  let titleMain = String(text || '');
  let titleSub = '';
  if (/[-–—]/.test(titleMain)) {
    const parts = titleMain.split(/[-–—]/);
    titleMain = parts[0].trim();
    titleSub = parts.slice(1).join(' - ').trim();
  }
  return { titleMain, titleSub };
}

/**
 * בניית בלוקי תוכן השער. גישה מילולית להגדרות (דרישת סורק ה-phantom-key).
 * @param {object} page - עמוד CP5 (shaarInfo.title לשער־משנה, _metadata למטא)
 * @param {object} settings
 * @param {object} [metadata] - מטא המסמך (גובר _metadata)
 * @returns {{mode:string, box:object, blocks:Array<{cls,text,sizePt,bold,yTop,followGap?,fontFamily?}>}|null}
 */
function buildShaarBlocks(page, settings, metadata) {
  if (!page || !page.type || !/^shaar-/.test(page.type)) return null;
  const meta = metadata || page._metadata || {};
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 12; };
  const box = shaarBoxOf(page, settings); // **D-03:** עמוד שלם — לזיהוי השער הפרטני ולהצמדה
  const B = [];

  if (page.type === 'shaar-main') {
    // **Iteration-003 / C-03 (D-139):** מקור התוכן = המטא של המסמך; ההגדרות גיבוי;
    // בלי מטא-דאטה ובלי הגדרה — ריק (ללא מציין מקום «שם הספר», לפי הכרעת D-139).
    const bookTitle = meta['שם הספר'] || meta['ספר'] || meta['title'] || settings['imud-book-title'] || '';
    const subtitle = meta['נושא'] || settings['imud-book-subtitle'] || '';
    const desc = meta['נושא מפורט'] || settings['imud-book-desc'] || '';
    const sections = meta['פרטי מהדורא'] || settings['imud-book-sections'] || '';
    const author = meta['שם המחבר'] || settings['imud-book-author'] || '';
    // **Iteration-003 (legacy parity):** בס״ד/שורת-שנה — תכונת פרופיל DP בלבד.
    // שער ה-IMUD של המקור אינו מציג אף אחד מהם (נמדד בייחוס עמ' 1: חמש
    // שורות בלבד — כותרת/נושא/תיאור/מהדורה/מחבר).
    const imudProf = isImudProfile(settings);
    if (!imudProf) {
      B.push({ cls: 'bsd-header', text: 'בס״ד', sizePt: num(settings['shaar-year-size-pt']), bold: true, letterSpacingPx: 5 });
    }
    // **Iteration-006 (G8/F11 — עוגן כותרת השער הראשי):** בייחוס עמ' 1 שורת
    // הכותרת «מקום בינה» (46pt) ב-y=123.5pt; העוגן הקודם (PT(128.1)) הניח
    // אותה ב-142.4pt — נמוכה ב-18.9pt. הותאם ב-−18.9pt (bbox השורה נבדק
    // מול הייחוס ברגרסיה). שאר הבלוקים (משנה/תיאור/מהדורה/מחבר) נשארים
    // על עוגניהם — הם כבר תואמים (נמדד: 236.3 מול 237.4; 420.3 מול 420.9).
    B.push({ cls: 'book-title-main', text: bookTitle, sizePt: num(settings['shaar-title-size-pt']), ...(imudProf ? { yTop: PT(109.2) } : {}) });
    // **Iteration-003 (parity משקל):** בייחוס IMUD כותרת-המשנה ב-Livorna רגיל
    // (ToraEx6="Livorna", לא Bold) — ההדגשה נשארת לעיצוב DP בלבד.
    B.push({ cls: 'book-subtitle', text: subtitle, sizePt: num(settings['shaar-subtitle-size-pt']), bold: !imudProf, ...(imudProf ? { yTop: PT(225.2), followGap: 25 } : {}) });
    if (!imudProf) {
      B.push({ cls: 'shaar-crown', text: '', sizePt: 0, graphic: 'crown-main' });
    }
    B.push({ cls: 'book-description', text: desc, sizePt: num(settings['shaar-desc-size-pt']), ...(imudProf ? { yTop: PT(410.3), followGap: 44 } : {}) }); // 44 = מקום לעיטור שמעל התיאור
    // **Iteration-003 (parity משקל):** שורת פרטי-המהדורא בייחוס ב-David Libre
    // רגיל (נמדד: ToraEx4="David Libre Regular", 11.5pt) — לא מודגש.
    B.push({ cls: 'book-sections-summary', text: sections, sizePt: num(settings['shaar-sections-size-pt']), bold: !imudProf, ...(imudProf ? { yTop: PT(558.0) } : {}) });
    B.push({ cls: 'author-block', text: author, sizePt: num(settings['shaar-author-size-pt']), ...(imudProf ? { yTop: PT(713.5) } : {}) });
    if (!imudProf) {
      const year = settings['imud-book-year'] || meta['מקום ושנת הוצאה'] || '';
      if (year) B.push({ cls: 'publication-footer', text: year, sizePt: num(settings['shaar-year-size-pt']), bold: true, letterSpacingPx: 1 });
    }
  } else if (page.type === 'shaar-sub') {
    const { titleMain, titleSub } = splitPartTitle(page.shaarInfo && page.shaarInfo.title);
    const imudProf = isImudProfile(settings);
    if (imudProf) {
      // **Iteration-003:** גודל הכותרת מההגדרות (s-h1 ⇒ heading-1-size-pt; 50 במקור)
      const h1Size = num(settings['heading-1-size-pt']);
      B.push({ cls: 'book-title-main', text: titleMain, sizePt: h1Size, yTop: PT(345.7) });
      if (titleSub) {
        // ההמשך ב-David Libre המכויל (כמו ההקשחה במורשת — הייחוס בגופן זה);
        // **Iteration-003 (parity משקל):** בייחוס רגיל (ToraEx4="David Libre
        // Regular"), לא מודגש — המפתח המילולי בחותמת מביא את הקובץ הרגיל.
        B.push({ cls: 'book-subtitle', text: titleSub, sizePt: num(settings['shaar-sub-subtitle-size-pt'] ?? 21), bold: false, yTop: PT(469.7), followGap: 40.8, fontFamily: 'David Libre' });
      }
    } else {
      B.push({ cls: 'book-title-main', text: titleMain, sizePt: 36 });
      if (titleSub) {
        B.push({ cls: 'shaar-crown', text: '', sizePt: 0, graphic: 'crown-sub' });
        B.push({ cls: 'book-subtitle', text: titleSub, sizePt: num(settings['shaar-sub-subtitle-size-pt'] ?? 21), bold: true });
      }
    }
  } else {
    // **9b.5 (D-107 + F-9a-8):** ארבעת מקטעי השער האחורי — פורט renderBackShaar
    // של המקור. מקור הערך: שדה ההגדרה גובר (ייבוא inp-book-back-*;
    // shaar-back-text ההיסטורי לזכויות); נפילה למטא המסמך (כמו המורשת).
    // **אין כותרת-ספר/מחבר/שנה בשער האחורי** ו**אין ערכים מומצאים**.
    const copyright = settings['imud-book-back-copyright'] || settings['shaar-back-text'] || meta['שמירת זכויות'] || '';
    const publisher = settings['imud-book-back-publishing'] || meta['פרטי הוצאה לאור'] || '';
    const contact = settings['imud-book-back-contact'] || meta['פרטי קשר'] || '';
    const extra = settings['imud-book-back-extra'] || meta['פרטים נוספים'] || '';
    const imudProf = isImudProfile(settings);
    // joined = שורה שממשיכה את המקטע. במצב 'even' הרווחים נכנסים רק בין המקטעים
    const pushSection = (value, sizePt, yTop, hasHeader) => {
      String(value).split('\n').map(l => l.trim()).filter(Boolean)
        .forEach((l, i) => B.push({ cls: 'back-shaar-text-line', text: l, sizePt, ...(i || hasHeader ? { joined: true } : {}), ...(imudProf && yTop != null ? { yTop } : {}) }));
    };
    if (copyright) B.push({ cls: 'back-shaar-copyright-header', text: 'כל הזכויות שמורות', sizePt: num(settings['shaar-back-header-size-pt'] ?? 13.5), bold: !imudProf, ...(imudProf ? { yTop: PT(191.8) } : {}) });
    pushSection(copyright, num(settings['shaar-back-copyright-size-pt'] ?? 10), PT(216.4), true);
    pushSection(publisher, num(settings['shaar-back-publishing-size-pt'] ?? 11), PT(357.3));
    pushSection(contact, num(settings['shaar-back-contact-size-pt'] ?? 10), PT(500.9));
    pushSection(extra, num(settings['shaar-back-extra-size-pt'] ?? 9.5), PT(644.3));
  }
  return { mode: box.mode, box, blocks: B.filter(b => String(b.text || '').length || b.graphic) };
}

/** משפחות הגופן של הבלוקים — לפי ההגדרות (גישה מילולית לסורק). */
function shaarFontOf(cls, settings) {
  switch (true) {
    case cls.includes('bsd-header'):
    case cls.includes('publication-footer'): return settings['shaar-year-font'];
    case cls.includes('book-title-main'): return settings['shaar-title-font'];
    case cls.includes('book-subtitle'): return settings['shaar-subtitle-font'];
    case cls.includes('book-description'): return settings['shaar-desc-font'];
    case cls.includes('book-sections-summary'): return settings['shaar-sections-font'];
    case cls.includes('author-block'): return settings['shaar-author-font'];
    case cls.includes('back-shaar-copyright-header'):
    case cls.includes('back-shaar-text-line'): return settings['shaar-back-text-font'];
    default: return '';
  }
}

/** **פרוסה 3 (§2.2 — הדיו מגיע מהמודל):** SVG הכתרים של השערים — מקור יחיד.
 * הוסרו מהתוכן ב-Iteration-003: עיטורי השער באים מעיצוב השער המכויל
 * (decoration/gate-design.js) כמו במקור — לא כבלוק גרפי בזרימת התוכן.
 * נשמר לצרכנים חיצוניים קיימים (בדיקות/תאימות). */
function crownSvgOf(graphic) {
  if (graphic === 'crown-sub') {
    return '<svg viewBox="0 0 300 30" xmlns="http://www.w3.org/2000/svg"><path d="M10,15 Q75,5 140,15 Q145,10 150,5 Q155,10 160,15 Q225,5 290,15 Q225,25 160,15 Q155,20 150,25 Q145,20 140,15 Q75,25 10,15 Z" fill="#222"/></svg>';
  }
  return '<svg viewBox="0 0 400 40" xmlns="http://www.w3.org/2000/svg"><circle cx="200" cy="20" r="10" fill="none" stroke="#000" stroke-width="4.5"/><circle cx="200" cy="20" r="4.5" fill="#000"/><path d="M182,20 C182,24 165,27 140,27 C90,27 40,22 5,20 C40,18 90,13 140,13 C165,13 182,16 182,20 Z" fill="#000"/><path d="M218,20 C218,24 235,27 260,27 C310,27 360,22 395,20 C360,18 310,13 260,13 C235,13 218,16 218,20 Z" fill="#000"/></svg>';
}

module.exports = { buildShaarBlocks, shaarBoxOf, shaarIdOf, shaarFontOf, crownSvgOf, splitPartTitle, MM_TO_PX };
