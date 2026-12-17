// red-build/src/engine/output/export-api-legacy.js
// **W-2 (מפת צרכנים 27.11 — שארית cutover):** נתיבי הייצוא המורשתיים
// (exportHtml דרך dom-renderer, exportPdf עם העימוד-ההקרנה שלו דרך
// geometry-projector) — אפס קוראי מוצר (app-shell/engine-worker-main צורכים
// את נתיבי FromModel בלבד). המימוש הועבר לכאן כמו שהוא; צרכניו הם הבדיקות
// והכלים בלבד. export-api מייצא עטיפות עצלות (ב-Node — require אמיתי; בבאנדלי
// המוצר המודול מוחרג — קריאה הייתה נכשלת ברעש, ואין לה קוראים).
// העזרים המשותפים (parseSubsetCache/subsetNewCmap/pageMmOf) נצרכים מ-export-api
// (מודול שלם בעת הקריאה — אין מעגל טעינה).
'use strict';

const { renderPage } = require('./dom-renderer');
const { applyCombinedMarkPolicy } = require('./pdf-mark-policy'); // **S74:** מדיניות הניקוד — מקור יחיד

/** טעינה עצלה של נתיבי Node (מוגנת) — מחזירה null בסביבה בלי Buffer. */
function nodeOnly(loader) {
  if (typeof Buffer === 'undefined') return null; // דפדפן — הקריאה מלאכותית נמנעת מראש
  return loader();
}

/** **03.11(ג) תיקון קריסת ייצוא HTML בדפדפן:** ב-DOM האמיתי outerHTML מאפיין
 * (מחרוזת), ב-shim הבדיקות — פונקציה. הפונקציה הזו מטפלת בשניהם + נפילה
 * לסריאליזציה ידנית בסיסית (אף סביבה לא נותרת בלי פלט). */
function elementOuterHtml(el) {
  if (!el) return '';
  if (typeof el.outerHTML === 'function') return el.outerHTML(); // shim הבדיקות
  if (typeof el.outerHTML === 'string') return el.outerHTML;      // DOM אמיתי
  if (typeof el.innerHTML === 'string' && el.tagName) {
    return `<${el.tagName}>${el.innerHTML}</${el.tagName}>`;       // מוצא אחרון
  }
  return '';
}



const { renderModelPage } = require('./pagemodel-dom-renderer');
const { parseSubsetCache, subsetNewCmap, pageMmOf } = require('./export-api');
// עיגול מ״מ משותף (כמו ב-export-api; עזר זעיר — מועתק כדי לא להרחיב חוזה ייצוא)
const { buildStandaloneHtml } = require('./html-export');
const { getDefaultSettings } = require('../core/settings-registry');

function round2mm(v) { return Math.round(v * 100) / 100; }
const { MM_TO_PX } = require('../layout/page-templates');


/**
 * ייצוא HTML עצמאי חד־קובץ. העמודים מרונדרים דרך dom-renderer (אותו מקור
 * כמו התצוגה החיה) אל doc שסופק (document אמיתי בדפדפן / shim בבדיקות).
 * @param {object} result — תוצאת typeset
 * @param {object} settings — הגדרות ממוזגות
 * @param {{createElement:Function}} doc — מפעל DOM
 * @param {object} [meta] — {title}
 */
function exportHtml(result, settings, doc, meta = {}) {
  // **זהות בתים עם הרינדור החי:** כל עמוד מוקרן דרך dom-renderer בדיוק כמו
  // התצוגה — בלי מאפיינים נוספים (השוואת parity נעולה בבדיקות מילה־במילה).
  // **03.11(ד):** בעבר הועבר result.metadata כארגומנט ה-header — טעות סוג:
  // ההעברה הזו לא הציגה כותרת עליונה בייצוא (מטא־נתונים אינם header). מעתה
  // renderPage נופל לברירת המחדל page.header שהצינור מצמיד לכל עמוד.
  const pagesHtml = [];
  for (const pg of result.pages) {
    pagesHtml.push(elementOuterHtml(renderPage(pg, settings, doc)));
  }
  const sizeMm = pageMmOf(settings);
  const pageRules = settings['export-html-page-rules'] !== false
    ? `@page { size: ${round2mm(sizeMm.w)}mm ${round2mm(sizeMm.h)}mm; margin: 0 }\n`
      + `.page{width:${Math.round(sizeMm.w * MM_TO_PX)}px;height:${Math.round(sizeMm.h * MM_TO_PX)}px}\n`
    : '';
  const html = buildStandaloneHtml(pagesHtml, settings, {
    title: meta.title || (result.metadata && (result.metadata['ספר'] || result.metadata.title)) || 'ספר',
    pageRules,
    // **03.11:** הטמעת הגופנים בקובץ העצמאי (@font-face data-URI) — מסופק ע"י ה־UI
    // מהספרייה (imud-library); ללא הגדרה — כמו קודם (fallback מערכת).
    fontCss: meta.fontCss || ''
  });
  return html;
}



/**
 * ייצוא PDF מלא: עימוד במדידת הגופן המוטמע → הקרנה → כתיבה.
 * @param {string} text — מסמך המקור
 * @param {object} settingsIn — הגדרות המשתמש
 * @param {Buffer} fontBytes — קובץ TTF להטמעה (למשל DejaVu)
 * @param {string} [fontName] — שם פרופיל (ברירת מחדל: body-font של ההגדרות)
 * @param {object} [env] — סביבת המנוע (S4.15: windowFontBytes/marginFontBytes — גופני
 *   מילת-החלון/הערות-הצד של המקור; בלעדיהם המדידה נופלת לגופן הגוף)
 * @returns {{ok:boolean, error?:string, bytes?:Buffer, result?:object, projected?:object, info?:object}}
 */
function exportPdf(text, settingsIn, fontBytes, fontName, env) {
  if (typeof Buffer === 'undefined') return { ok: false, error: 'no-buffer' }; // דפדפן — נתיב Node בלבד (מתועד)
  /* node-only */ const { typeset } = require('../core/pipeline');
  /* node-only */ const { registerFont, unregisterFont, restoreFontRegistration, registeredFonts: registeredFontsRef, MeasureAPI, resolveMeasureImpl } = require('../typography/measure-api');
  /* node-only */ const { parseFont, glyphIdOf } = require('../typography/font-metrics');
  /* node-only */ const { buildSubset, charInventory } = require('../typography/font-subset');
  /* node-only */ const { projectDocument } = require('./geometry-projector');
  /* node-only */ const { writePdf } = require('./pdf-writer');
  const profileName = fontName || settingsIn['body-font'] || 'ToraExport';
  // **S6.0 (R2-C1 — דליפת רישום גופן):** profileName עלול להיות שם הגופן
  // של התצוגה החיה (body-font, למשל 'Frank Ruhl Libre' שנרשם ע"י ה-UI).
  // בעבר: הייצוא דרס את הרישום וב-finally מחק אותו ⇒ אחרי ייצוא PDF אחד
  // המדידה החיה נפלה בשקט ל'table' (סטיית עימוד 2–17% לפי EXT-13).
  // כעת: שחזור הרישום הקודם בסוף הייצוא; ובכשל רישום — לא נמחק רישום
  // קיים תקין (בעבר נמחק גם כשה-parse נכשל).
  const hadPrevFont = registeredFontsRef.has(profileName);
  const prevFont = hadPrevFont ? registeredFontsRef.get(profileName) : null;
  const reg = registerFont(profileName, fontBytes);
  if (!reg.ok) { if (!hadPrevFont) unregisterFont(profileName); return { ok: false, error: `font:${reg.error}` }; }
  try {
    const font = reg.profile;
    // **סדר הפעולות (תיקון שורש):** עימוד → הקרנה → מלאי מ**כל הטקסט שמצויר
    // בפועל** (גוף+פסים+TOC+מרזב+גיליון+כותרות) → מצמום → כתיבה.
    // בעבר נבנה המלאי מטקסט המקור בלבד — וגרשיים נגזרים (גיליון כ״ב, תוויות
    // TOC) הושמטו בשקט מהגופן ⇒ אובדן תוכן בייצוא.
    const settings = {
      ...getDefaultSettings(), ...settingsIn,
      'body-font': profileName,
      'measure-impl': 'font-metrics'
    };
    const result = typeset(text, settings, { noRecommendations: true, ...(env || {}) });
    // המנוע המאוחד הוא היחיד — הקרנה דרך projectDocument (אין נתיב legacy-projector).
    const projected = projectDocument(result, settings, new MeasureAPI(settings, resolveMeasureImpl(settings)));
    const drawnParts = [];
    for (const pg of projected.pages) {
      for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.lines]) for (const w of ln.words) drawnParts.push(w.text);
      for (const fn of pg.footnotes) drawnParts.push(fn.marker || '', fn.text || '');
      if (pg.folio && pg.folio.text) drawnParts.push(pg.folio.text);
      if (pg.header) for (const s of pg.header.slots) drawnParts.push(s.text);
    }
    const inventory = charInventory(drawnParts.join(' '));
    // **S5.2 (O1 — קריסת ייצוא על תו זר):** מלאי ה-F1 כלל גם תווים שחסרים
    // בגוף הטקסט (כל אות לטינית — "PDF", ® וכו') ו-buildSubset נכשל
    // (subset:tofu) לפני שרשת ה-fallback הפר-תו הספיקה לפעול: הדפדפן
    // הציג את המילה דרך המחסנית וה-PDF סירב להיווצר — תצוגה≠ייצוא בכלל
    // גרוע. כעת: מלאי ה-F1 = תווים שקיימים בו בפועל; השאר נופלים ל-/F4
    // (הסריקה שלמטה אוספת אותם למלאי ה-F4) או מושמטים אם אינם בשום גופן.
    const f1Inventory = inventory.filter(ch => glyphIdOf(font, ch) !== 0);
    const subset = buildSubset(font, f1Inventory);
    if (!subset.ok) return { ok: false, error: `subset:${subset.error}` };

    // סימניות: H1 → רמה 1; H2 → רמה 2 (עץ מכותרות המודל)
    const outline = [];
    const firstPageByToken = new Map();
    result.pages.forEach((pg) => {
      for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.columns.flat()]) {
        const tok = ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId);
        if (tok != null && !firstPageByToken.has(tok)) firstPageByToken.set(tok, pg.index);
      }
    });
    for (const b of result.tokens) {
      if (b.type !== 'heading' || (b.level !== 1 && b.level !== 2)) continue;
      const pg = firstPageByToken.get(b.id);
      if (pg == null) continue;
      outline.push({ title: b.text, page: pg, level: b.level });
    }

    // קישורי TOC: שורות tocPages עם targetPage נפתר (S9). מיקום השורות — פריסת
    // הרנדרר (toc-rows: top 70, שורה ~24px) — מלבן לחיץ לכל שורה/פריט קבוצה.
    const tocLinks = [];
    for (const tp of result.tocPages || []) {
      let yi = 0;
      for (const row of (tp.toc && tp.toc.rows) || []) {
        if (row.kind === 'group') {
          let xi = 0;
          for (const it of row.items || []) {
            if (it.targetPage != null) tocLinks.push({ page: tp.index, x: 18 + xi, y: 70 + yi * 24, w: 60, h: 22, targetPage: it.targetPage });
            xi += 80;
          }
        } else if (row.targetPage != null) {
          tocLinks.push({ page: tp.index, x: 18, y: 70 + yi * 24, w: 700, h: 22, targetPage: row.targetPage });
        }
        yi++;
      }
    }

    const pageSizeMm = pageMmOf(settings);
    // **S74:** let — המדיניות מוחלת להלן בנתיב המאוחד (רוחבי הניקוד ב-/W מאופסים).
    let fontForWriter = {
      subsetBytes: subset.bytes,
      widthsUnits: subset.widthsUnits,
      unitsPerEm: subset.unitsPerEm,
      cidOf: (ch) => {
        const gNew = glyphIdOf(parseSubsetCache(subset), ch); // gid בתת־הגופן
        return gNew;
      },
      charToGidEntries: () => [...subsetNewCmap(subset).entries()]
    };
    // **S4.15 (גופן משני — מילות-חלון FrankReal-Bold):** המקרן מסמן את
    // מילות-החלון (fontKey='window'); כאן נבנה תת-גופן שלהן ונעביר לכותב
    // ה-PDF (/F2) — ציור בגופן המקור + רוחב אמיתי (מונע חריגה מהשקע).
    // הגופן נרשם ע"י typeset מ-env.windowFontBytes באותו תהליך.
    let fontForWriter2 = null;
    {
      const winProfile = registeredFontsRef.get('FrankReal-Bold') || registeredFontsRef.get('FrankReal');
      if (winProfile) {
        const winParts = [];
        for (const pg of projected.pages) {
          for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.lines]) {
            for (const w of ln.words) if (w.fontKey === 'window') winParts.push(w.text);
          }
        }
        if (winParts.length) {
          const winSubset = buildSubset(winProfile, charInventory(winParts.join(' ')));
          if (winSubset.ok) {
            const winC2g = subsetNewCmap(winSubset);
            fontForWriter2 = {
              subsetBytes: winSubset.bytes,
              widthsUnits: winSubset.widthsUnits,
              unitsPerEm: winSubset.unitsPerEm,
              cidOf: (ch) => {
                const g = winC2g.get(ch);
                return g != null ? g : glyphIdOf(parseSubsetCache(winSubset), ch);
              },
              charToGidEntries: () => [...winC2g.entries()]
            };
          }
        }
      }
    }
    // **S4.26 (גופן שלישי — DavidLibre-Bold, כותרות/TOC):** המקרן מסמן מילות
    // כותרת (fontKey='heading'); כאן נבנה תת-גופן ונעביר לכותב ה-PDF (/F3) —
    // כמו הייחוס (DavidLibre-Bold בכל הכותרות ושורות ה-TOC).
    let fontForWriter3 = null;
    {
      const headProfile = registeredFontsRef.get('DavidLibre-Bold');
      if (headProfile) {
        const headParts = [];
        for (const pg of projected.pages) {
          for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.lines]) {
            for (const w of ln.words) if (w.fontKey === 'heading') headParts.push(w.text);
          }
        }
        if (headParts.length) {
          const headSubset = buildSubset(headProfile, charInventory(headParts.join(' ')));
          if (headSubset.ok) {
            const headC2g = subsetNewCmap(headSubset);
            fontForWriter3 = {
              subsetBytes: headSubset.bytes,
              widthsUnits: headSubset.widthsUnits,
              unitsPerEm: headSubset.unitsPerEm,
              cidOf: (ch) => {
                const g = headC2g.get(ch);
                return g != null ? g : glyphIdOf(parseSubsetCache(headSubset), ch);
              },
              charToGidEntries: () => [...headC2g.entries()]
            };
          }
        }
      }
    }
    // **S4.26 (גופן רביעי — Frank Ruhl Libre, fallback לפיסוק):** תווים שחסרים
    // בגוף הראשי (פיסוק בסיסי בגופנים תורניים — למשל ' . בגוטמן רש"י) מצוירים
    // ב-/F4 — בדיוק כפי שהדפדפן נופל ל-'Frank Ruhl Libre' שבמחסנית, וכפי
    // שהמדידה מודדת אותם (setMissingGlyphFallbackFont). בלי זה הפיסוק היה
    // נעלם מהייצוא.
    let fontForWriter4 = null;
    {
      const frlProfile = registeredFontsRef.get('Frank Ruhl Libre');
      if (frlProfile && fontForWriter) {
        const missingChars = new Set();
        for (const pg of projected.pages) {
          const scan = (lines) => {
            for (const ln of lines) {
              for (const w of (ln.words || [])) {
                for (const ch of String(w.text || '')) {
                  if (fontForWriter.cidOf(ch) === 0 && glyphIdOf(frlProfile, ch) !== 0) missingChars.add(ch);
                }
              }
            }
          };
          scan(pg.spanning ? pg.spanning.lines : []);
          scan(pg.lines || []);
          for (const fn of (pg.footnotes || [])) scan([{ words: fn.words || [] }]);
          // **S5.1 (תיקון C3):** הגיליון וסלוטי הכותרת העליונה לא נסרקו —
          // תו שחסר בגוף ומופיע רק שם היה נעלם מה-PDF (ה-DOM הציג אותו).
          if (pg.folio && pg.folio.text) scan([{ words: [{ text: pg.folio.text }] }]);
          if (pg.header) for (const s of pg.header.slots || []) if (s && s.text) scan([{ words: [{ text: s.text }] }]);
        }
        if (missingChars.size) {
          const punctSubset = buildSubset(frlProfile, charInventory([...missingChars].join('')));
          if (punctSubset.ok) {
            const punctC2g = subsetNewCmap(punctSubset);
            fontForWriter4 = {
              subsetBytes: punctSubset.bytes,
              widthsUnits: punctSubset.widthsUnits,
              unitsPerEm: punctSubset.unitsPerEm,
              cidOf: (ch) => {
                const g = punctC2g.get(ch);
                return g != null ? g : glyphIdOf(parseSubsetCache(punctSubset), ch);
              },
              charToGidEntries: () => [...punctC2g.entries()]
            };
          }
        }
      }
    }
    // **S5.1 (תצוגה=ייצוא בגופנים — תיקון L3):** הגופן החמישי (Frank Ruhl
    // Libre — גוף ההערה, fontKey 'fnbody') והשישי (Hadassah Friedlaender —
    // הערות-צד, fontKey 'margin'). עד כאן צוירו בגוף הטקסט (/F1) בזמן שה-DOM
    // מציג אותם ב-FRL/Hadassah — הייצוא ≠ התצוגה. מילים נאספות גם משורות
    // הגוף (margin-note) וגם מסמני/גוף ההערה (footnotes.words).
    let fontForWriter5 = null;
    {
      const fnProfile = registeredFontsRef.get('Frank Ruhl Libre');
      if (fnProfile) {
        const fnParts = [];
        for (const pg of projected.pages) {
          for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.lines]) {
            for (const w of ln.words) if (w.fontKey === 'fnbody') fnParts.push(w.text);
          }
          for (const fn of (pg.footnotes || [])) for (const w of (fn.words || [])) if (w.fontKey === 'fnbody') fnParts.push(w.text);
        }
        if (fnParts.length) {
          const fnSubset = buildSubset(fnProfile, charInventory(fnParts.join(' ')));
          if (fnSubset.ok) {
            const fnC2g = subsetNewCmap(fnSubset);
            fontForWriter5 = {
              subsetBytes: fnSubset.bytes,
              widthsUnits: fnSubset.widthsUnits,
              unitsPerEm: fnSubset.unitsPerEm,
              cidOf: (ch) => {
                const g = fnC2g.get(ch);
                return g != null ? g : glyphIdOf(parseSubsetCache(fnSubset), ch);
              },
              charToGidEntries: () => [...fnC2g.entries()]
            };
          }
        }
      }
    }
    let fontForWriter6 = null;
    {
      const mnProfile = registeredFontsRef.get('Hadassah Friedlaender');
      if (mnProfile) {
        const mnParts = [];
        for (const pg of projected.pages) {
          for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.lines]) {
            for (const w of ln.words) if (w.fontKey === 'margin') mnParts.push(w.text);
          }
        }
        if (mnParts.length) {
          const mnSubset = buildSubset(mnProfile, charInventory(mnParts.join(' ')));
          if (mnSubset.ok) {
            const mnC2g = subsetNewCmap(mnSubset);
            fontForWriter6 = {
              subsetBytes: mnSubset.bytes,
              widthsUnits: mnSubset.widthsUnits,
              unitsPerEm: mnSubset.unitsPerEm,
              cidOf: (ch) => {
                const g = mnC2g.get(ch);
                return g != null ? g : glyphIdOf(parseSubsetCache(mnSubset), ch);
              },
              charToGidEntries: () => [...mnC2g.entries()]
            };
          }
        }
      }
    }
    // **S73 (תצוגה=ייצוא בגופנים — תיקון שורש):** גופני משפחה דינמיים. המקרנים
    // (legacy+DP) מסמנים מילים ב-fontKey = שם משפחה מההגדרות (כותרות
    // AlphaBlack/Lia Sgula, שורות שער Livorna/David Libre, כותרות עליונות,
    // גיליון וכו') — כמו שה-DOM מציר. כאן נבנה תת-גופן ייעודי לכל משפחה
    // רשומה שבשימוש בפועל (מילים/גיליון/סלוטים), ונעביר לכותב ה-PDF
    // (/F7, /F8… בסדר ממוין — דטרמיניסטי: ייצוא כפול ⇒ בתים זהים).
    // משפחה שאינה רשומה — המילים שלה נופלות לגוף הטקסט (/F1) בכותב (מתועד).
    const ROLE_KEYS = new Set(['window', 'heading', 'fnbody', 'margin']);
    const famWords = new Map(); // family → Set<word>
    const collectFam = (text, fontKey) => {
      if (!fontKey || ROLE_KEYS.has(fontKey) || !registeredFontsRef.has(fontKey)) return;
      if (!famWords.has(fontKey)) famWords.set(fontKey, new Set());
      famWords.get(fontKey).add(String(text));
    };
    for (const pg of projected.pages) {
      for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.lines]) {
        for (const w of ln.words) collectFam(w.text, w.fontKey);
      }
      for (const fn of (pg.footnotes || [])) {
        for (const w of (fn.words || [])) collectFam(w.text, w.fontKey);
        if (fn.marker) collectFam(fn.marker, 'fnbody');
      }
      if (pg.folio && pg.folio.text && pg.folio.fontKey) collectFam(pg.folio.text, pg.folio.fontKey);
      // **Iteration-003:** סלוטי כותרת בנתיב המודל — מילים לפי הטקסט וה-fontKey המוטבע
      if (pg.header) for (const s of (pg.header.slots || [])) {
        for (const w of (s.words || [])) collectFam(w.text, w.fontKey);
        if ((!s.words || !s.words.length) && s.text) collectFam(s.text, s.fontKey);
      }
    }
    const extraFonts = [];
    for (const fam of [...famWords.keys()].sort()) {
      const profile = registeredFontsRef.get(fam);
      if (!profile) continue; // נבדק ב-collectFam — הגנה כפולה
      const words = [...famWords.get(fam)].join(' ');
      // **W-11 (תצוגה=ייצוא, גילוי 27.11 — דפוס S5.2-O1 של F1):** תו שחסר במשפחה
      // (למשל טעם U+05A8 שאינו ב-FrankReal של מילת-החלון) הכשיל את כל
      // ה-subset (tofu) ⇒ הגופן כולו נפל ל-/F1 והמילה נצבעה בגוף בעוד ה-DOM
      // מציג אותה בגופן התפקיד. כעת: המלאי = תווים שקיימים בפועל במשפחה;
      // החסרים נופלים בכותב לרשת הפר-תו (תפקיד→F1→F4) — כמו המחסנית בדפדפן.
      const famInventory = charInventory(words).filter(ch => glyphIdOf(profile, ch) !== 0);
      const sub = buildSubset(profile, famInventory);
      if (!sub.ok) continue; // נפילה שקטה ל-/F1 — מתועם בכותב (משפחה בלי תווי המילה)
      const c2g = subsetNewCmap(sub);
      extraFonts.push({
        key: fam,
        font: {
          subsetBytes: sub.bytes,
          widthsUnits: sub.widthsUnits,
          unitsPerEm: sub.unitsPerEm,
          cidOf: (ch) => {
            const g = c2g.get(ch);
            return g != null ? g : glyphIdOf(parseSubsetCache(sub), ch);
          },
          charToGidEntries: () => [...c2g.entries()]
        },
        // **S73:** מטריקות אמת מפרופיל הגופן הרשום (hhea ascender/descender ÷
        // unitsPerEm — ל-FontDescriptor); נפילה 0.8/0.2 (כמו הגוף) כשחסר.
        ascentEm: Number.isFinite(profile.ascender) && profile.unitsPerEm
          ? profile.ascender / profile.unitsPerEm : 0.8,
        descentEm: Number.isFinite(profile.descender) && profile.unitsPerEm
          ? Math.abs(profile.descender) / profile.unitsPerEm : 0.2
      });
    }
    // **S74 (תיקון שורש — סמכות אחת למדידת ניקוד, 25.11):** המנוע המאוחד מודד
    // סימנים משולבים ב-advance 0 ('_marks-advance=combined' — נקבע בתוך typeset
    // על ההגדרות הפנימיות; RC-M4 ב-measure-api). ה-PDF מקרין את אותה החלטה:
    // גליפי ניקוד ברוחב 0 במערך /W של כל גופן-כותב ⇒ רוחב המילה ב-PDF =
    // רוחב המילה שהמודל תכנן.
    fontForWriter = applyCombinedMarkPolicy(fontForWriter);
    fontForWriter2 = applyCombinedMarkPolicy(fontForWriter2);
    fontForWriter3 = applyCombinedMarkPolicy(fontForWriter3);
    fontForWriter4 = applyCombinedMarkPolicy(fontForWriter4);
    fontForWriter5 = applyCombinedMarkPolicy(fontForWriter5);
    fontForWriter6 = applyCombinedMarkPolicy(fontForWriter6);
    for (let i = 0; i < extraFonts.length; i++) {
      extraFonts[i] = { ...extraFonts[i], font: applyCombinedMarkPolicy(extraFonts[i].font) };
    }
    const bytes = writePdf({
      pages: projected.pages,
      pageSizeMm,
      font: fontForWriter,
      font2: fontForWriter2,
      font3: fontForWriter3,
      font4: fontForWriter4,
      font5: fontForWriter5,
      font6: fontForWriter6,
      extraFonts,
      settings,
      outline,
      tocLinks
    });
    return {
      ok: true, bytes, result, projected,
      info: {
        pages: result.pages.length,
        glyphs: subset.kept,
        fontBytes: subset.bytes.length,
        outline: outline.length,
        tocLinks: tocLinks.length,
        layoutHash: result.layoutHash,
        // **03.11 (חיזוק ביקורת):** נתוני היעדים בפועל — לבדיקת אמת שכל
        // סימנייה/קישור מצביע לעמוד הנכון (לא רק מספרם).
        outlineItems: outline,
        tocLinkTargets: tocLinks.map(l => l.targetPage),
        tocLinkPages: tocLinks.map(l => l.page)
      }
    };
  } finally {
    // **S6.0 (R2-C1):** שחזור הרישום שהיה קיים לפני הייצוא (או הסרה אם לא היה)
    restoreFontRegistration(profileName, prevFont);
  }
}


module.exports = { exportHtml, exportPdf };
