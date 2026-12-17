// src/engine/decoration/page-decorations.js — Theme/shaar/background box placement (S6, REQ-ORN-06/08, PT-03)
'use strict';

/**
 * מקום יחיד שבו מלוי עיטורי־דף נקבע: ערכת נושא, שערים (ראשי/משנה/אחורי),
 * ורקעים לפי סוג דף. אין פיצול ל‑"shaar boxes" נפרד — מנגנון אחד, צרכן אחד.
 *
 * עקרונות נגד באגי העבר (מ‑Gold/Green/Orange):
 * - D-11: אין הצטברות עיטורים; כל תבנית מקבלת מקום אחד בלבד לכל מלוי.
 * - F-09: אין !important; השליטה רק דרך מחלקות + inline שנכתב מכאן.
 * - PT-03: ארבעת מקטעי shaar_back הם עצמאיים — כל אחד נכבה בנפרד.
 *
 * **S8 (REQ-ORN-08):** פאנל רקעים מוזג לתוך פאנל נושאים — 3 סוגי עמודים
 * (רגיל / פתיחת הקדמה / פתיחת סימן); color/texture/image + opacity; insets במ"מ.
 */

/** 4 המקטעים העצמאיים של שער אחורי (PT-03). */
const SHAAR_BACK_SEGMENTS = ['frame', 'title-box', 'body-box', 'footer-ornament'];

/** 3 סוגי העמודים לרקעים (REQ-ORN-08). */
const BACKGROUND_PAGE_CLASSES = ['regular', 'preface-open', 'sign-open'];

/** **D-13 (G-4 / R-33 / פניות V20):** 6 תפקידי עמוד לרקעים. */
const BACKGROUND_ROLES = ['regular', 'toc-first', 'toc-last', 'toc-regular', 'h0-open', 'h2-open'];

/** **D-13:** תפקיד הרקע של עמוד — מקור יחיד: עמודי תוכן-העניינים (toc-*) לפי
 * גבולות הרצף (ראשון/אחרון/רגיל — ראשון גובר כשהתוכן עמוד אחד); פתיחת H0
 * ‏(preface+chapterOpening); פתיחת H2 ‏(sign-open); כל השאר — טקסט רגיל.
 * עמודי שער נפסלים בחותמת עצמם (כמו הרקע הוותיק). */
function backgroundRoleForPage(page, index, firstToc, lastToc) {
  const t = (page && page.type) || '';
  if (page && page.toc && page.toc.index) return 'regular'; // מפתח בסוף הספר
  if (/^toc-/.test(t)) {
    if (firstToc >= 0 && index === firstToc) return 'toc-first';
    if (lastToc >= 0 && index === lastToc) return 'toc-last';
    return 'toc-regular';
  }
  if (t === 'preface' && page.chapterOpening) return 'h0-open';
  if (t === 'sign-open') return 'h2-open';
  return 'regular';
}

/** **D-13:** תכנון רקע לפי תפקיד — 4 מצבים (none/color/texture/image).
 * ‏color: הצבע מעורבב מעל לבן (בסיס העמוד) לפי האטימות עוד בתכנון — דיו
 * אחיד וזהה בדיוק בתצוגה וב-PDF (אין צורך בערוץ אלפא נפרד). texture/image:
 * הנכס עם אטימות (ערבוב בהרכבת הרסטר ב-PDF; ‏CSS opacity ב-DOM — שווי־ערך
 * מעל לבן) והתאמה (fit): ‏tile למרקם (ריצוף בגודל הטבעי) ‏/ fill לתמונה.
 * @returns {{mode:string,color:number[]|null,image:string|null,opacity:number,fit:string|null}|null}
 * ‏null = אין רקע (כולל mode=none — ברירת המחדל שומרת את הפלט). */
function planRoleBackground(role, settings) {
  const mode = settings[`page-bg-${role}-mode`];
  if (mode !== 'color' && mode !== 'texture' && mode !== 'image') return null;
  const pct = Number(settings[`page-bg-${role}-opacity`]);
  const a = Math.max(0, Math.min(1, (Number.isFinite(pct) ? pct : 15) / 100));
  if (mode === 'color') {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(String(settings[`page-bg-${role}-color`] || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    const blend = (v) => 1 - (1 - v) * a; // ערבוב מעל לבן — אותו דיו בשני המקרינים
    return {
      mode, color: [blend(((n >> 16) & 255) / 255), blend(((n >> 8) & 255) / 255), blend((n & 255) / 255)],
      image: null, opacity: a, fit: null
    };
  }
  const image = settings[`page-bg-${role}-image`] || '';
  if (!image) return null;
  return { mode, color: null, image, opacity: a, fit: mode === 'texture' ? 'tile' : 'fill' };
}

const { MM_TO_PX } = require('../layout/page-templates');

/** תנאי התאמת סוג־עמוד למחלקת רקע. */
function backgroundClassForPage(page) {
  if (page.type === 'preface' && page.chapterOpening) return 'preface-open';
  if (page.type === 'sign-open') return 'sign-open';
  return 'regular';
}

/**
 * החלטת רקע לפי מחלקת העמוד (REQ-ORN-08): הרקע שהוגדר למחלקה שאליה
 * העמוד שייך בלבד. inset במ"מ מומר לפיקסלים כאן — מקור יחיד.
 * @returns {{image:string|null, texture:string|null, insetPx:number}|null}
 */
function planBackground(page, settings) {
  const cls = backgroundClassForPage(page);
  const target = settings['background-page-type'] || 'regular';
  if (cls !== target) return null; // הרקע שייך למחלקה אחרת
  const image = settings['background-image'] || null;
  const texture = settings['background-texture'] || null;
  if (!image && !texture) return null;
  const insetMm = Math.max(0, Number(settings['background-inset-mm']) || 0);
  return { image, texture, insetPx: Math.round(insetMm * MM_TO_PX) };
}

/**
 * החלטת מלוי לעימוד דף — פונקציה טהורה (ללא DOM), דטרמיניסטית.
 * @param {object} page - { type: 'regular'|'shaar-main'|'shaar-sub'|'shaar-back'|... , index }
 * @param {object} settings - registry defaults+user
 * @returns {{ slots: Array<{slot:string, asset:string|null, cssClass:string}>, themeSetId:string, background:object|null }}
 */
function planDecorations(page, settings) {
  const themeSetId = settings['theme-set-id'] || 'default';
  const slots = [];

  // **S4.5/EXT-14 (03.11):** הפניות עיצובי IMUD — מזהי הספרייה גוברים על השדות
  // הישנים (הפניה imud:<collection>:<id> נפתרת ברינדור דרך asset-registry).
  // צריכה מפורשת כאן — גם ערכת נושא נחשבת פעילה כשנבחר עיצוב ספרייה.
  const imudMain = settings['imud-shaar-main'] || '';
  const imudSub = settings['imud-shaar-sub'] || '';
  const imudBack = settings['imud-shaar-back'] || '';

  const push = (slot, asset, modifier) => {
    // הגנה D-11: slot תפוס כבר → לא מוסיפים שוב
    if (slots.some(s => s.slot === slot)) return;
    slots.push({
      slot,
      asset: asset || null,
      cssClass: `deco deco--${slot}${modifier ? ` ${modifier}` : ''}${asset ? '' : ' deco--empty'}`
    });
  };

  switch (page.type) {
    case 'shaar-main': {
      const img = imudMain || settings['shaar-main-image'];
      push('shaar-main', img, 'deco--themed');
      break;
    }
    case 'shaar-sub': {
      push('shaar-sub', imudSub || settings['shaar-sub-image'] || null, 'deco--themed');
      break;
    }
    case 'shaar-back': {
      // PT-03: אם הכבה ראשית — אף מקטע לא מוצב; אחרת 4 מקטעים עצמאיים.
      // **03.11 (EXT-14):** מקטע המסגרת מקבל את תמונת השער האחורי (עיצוב IMUD) —
      // שאר המקטעים נשארים ריקים (ממולאים ע"י העיצוב עצמו, לא בנפרד).
      if (settings['shaar-back-enabled'] !== false) {
        const backImg = imudBack || settings['shaar-back-image'] || null;
        for (const seg of SHAAR_BACK_SEGMENTS) push(`shaar-back-${seg}`, seg === 'frame' ? backImg : null, 'deco--segment');
      }
      break;
    }
    default: {
      // regular / preface / sign-open …: רקע לפי מחלקת העמוד (REQ-ORN-08)
      const bg = planBackground(page, settings);
      if (bg && bg.image) push('page-background', bg.image, 'deco--background');
      if (bg && bg.texture) push('page-texture', bg.texture, 'deco--texture');
      break;
    }
  }

  return { slots, themeSetId, background: planBackground(page, settings) };
}

/**
 * החלת התוכנית על דם־DOM (אלמנט השורש של הדף). נקי: מוחק קודם, מציב פעם אחת.
 * @param {object} rootEl - article.page
 * @param {object} doc - document
 * @param {Array} slots - מתוצר planDecorations
 */
function applyDecorationSlots(rootEl, doc, slots) {
  // ניקוי מקומי — מונע כפילויות בין ריצות (rollback-aware)
  for (const old of Array.from(rootEl.querySelectorAll('.deco'))) old.remove();
  for (const s of slots) {
    if (!s.asset) continue; // deco--empty נשמר לתיעוד בלבד, לא יוצר node
    const el = doc.createElement('div');
    el.className = s.cssClass;
    el.dataset.slot = s.slot;
    el.style.backgroundImage = `url("${s.asset}")`;
    rootEl.appendChild(el);
  }
}

module.exports = {
  planDecorations, applyDecorationSlots, planBackground, backgroundClassForPage,
  backgroundRoleForPage, planRoleBackground,
  SHAAR_BACK_SEGMENTS, BACKGROUND_PAGE_CLASSES, BACKGROUND_ROLES
};
