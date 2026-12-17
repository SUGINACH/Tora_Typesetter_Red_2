// red-build/src/engine/typography/shaping-provider.js
// TYP-SHAPING-01 — Stage C (חלקי): shaping לפני שבירת השורות.
// הגשר בין ה-runtime הנעול (Unicode 18 + HarfBuzz) לבין מסלול העימוד
// החי: itemization+shaping ברמת הפריט (לפני splitTextItem), ואז פרוסות
// advance קומפקטיות לכל fragment של מילה — measureItem הוא הצרכן הקנוני
// (מקור מדידה אחד; אין מדידה שנייה אחרי ה-shaping).
//
// חוזה: כשmeasure-impl='shaped' הרוחב לשבירה הוא סכום התקדמויות הגליפים
// (unitsPerEm של הגופן שפענח את ה-cluster). שלבים D–F (re-shape שפת שורה,
// גליפים ב-PageModel, הקרנות GID) עדיין פתוחים ומתועדים ב-ISSUE_REGISTRY.
'use strict';

const { createTextItemShapingPlan } = require('./text-item-shaping-plan');
const fontResolver = require('./font-resolver');
const { glyphIndicesForRange, graphemeIndicesWithin, glyphRangeLoHi } = require('./run-glyph-index');

const SHAPED_REF_IMPL = 'shaped-v1';

/** מדיניות שפה/פיצ'רים מפורשת לכל כתב (חוזה התוכנית: אין ניחוש; כתב
 * שאין לו מדיניות נכשל במפורש ב-createTextItemShapingPlan). עברית ולטינית
 * מכסות את קורפוס המוצר; כתב נוסף ייכשל עם missing-script-language מאובחן. */
const DEFAULT_LANGUAGE_BY_SCRIPT = Object.freeze({ Hebr: 'he', Latn: 'en' });
// **T3.1 (30.11):** קודי כישלון-תוכנית שמתורגמים לפולבק מפורש ברמת המילה
// (הפריט יוצא ממסלול ה-shaping ומוקרן כטקסט גלוי + אבחון). כל קוד אחר —
// הפרת חוזה — עולה כשל מפורש כמקודם (אין השתקה של באגים).
const SHAPE_POLICY_FALLBACK_CODES = Object.freeze(new Set([
  'font-unavailable-for-grapheme',
  'missing-script-language',
  'missing-script-features'
]));
const DEFAULT_FEATURES_BY_SCRIPT = Object.freeze({
  Hebr: Object.freeze([
    Object.freeze({ tag: 'kern', value: 1 }),
    Object.freeze({ tag: 'mark', value: 1 }),
    Object.freeze({ tag: 'mkmk', value: 1 }),
    Object.freeze({ tag: 'rlig', value: 1 })
  ]),
  Latn: Object.freeze([
    Object.freeze({ tag: 'kern', value: 1 }),
    Object.freeze({ tag: 'liga', value: 1 }),
    Object.freeze({ tag: 'clig', value: 1 })
  ])
});

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

/** גבול חוקי לפרוסת fragment: אסור שיחתוך EGC (בסיס+ניקוד). גבול חוקי =
 * לא בתוך אף גרפמה באופן מחמיר (ראשית גרפמה, סוף גרפמה, או מחוץ לטווח).
 * **T6.1 phase-2:** מעל SoA — gStarts עולה-רצוף (חיפוש בינארי), בלי מימוש
 * חזית. זהה-ביטים לגרסה האובייקטית. */
function boundarySplitsGrapheme(boundary, gStartsSorted, gEndsSorted) {
  // הגרפמה האחרונה שמתחילה בגבול או לפניו: אם היא מסתיימת אחריו — הגבול חותך אותה.
  let lo = 0, hi = gStartsSorted.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (gStartsSorted[mid] <= boundary) { idx = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  if (idx < 0) return false; // לפני הגרפמה הראשונה — חוקי (רווחים מובילים וכד')
  return boundary > gStartsSorted[idx] && boundary < gEndsSorted[idx];
}

/**
 * createShapingProvider — יוצר ספק shaping לפריטי טקסט.
 * @param {object} options
 *   runtime      — פלט loadProductionTypographyRuntime (חובה; נעול ומאומת)
 *   direction    — 'rtl' | 'ltr' (בסיס הפסקה; ברירת מחדל 'rtl' — המוצר)
 *   defaultFamily — משפחת ברירת המחדל לריצות ללא fontFamily (גוף הטקסט)
 *   languageByScript / featuresByScript / variationAxesByFontId — מדיניות מפורשת
 */
function createShapingProvider(options = {}) {
  const runtime = options.runtime;
  if (!runtime || !runtime.unicode || typeof runtime.unicode.resolve !== 'function' ||
      typeof runtime.createShaper !== 'function') {
    fail('invalid-shaping-runtime', 'A pinned, verified typography runtime is required to create a shaping provider');
  }
  const direction = options.direction === 'ltr' ? 'ltr' : 'rtl';
  if (options.direction != null && options.direction !== 'ltr' && options.direction !== 'rtl') {
    fail('invalid-base-direction', 'Base direction must be ltr or rtl');
  }
  const defaultFamily = options.defaultFamily == null ? null : String(options.defaultFamily);
  const languageByScript = options.languageByScript || DEFAULT_LANGUAGE_BY_SCRIPT;
  const featuresByScript = options.featuresByScript || DEFAULT_FEATURES_BY_SCRIPT;
  // צירי וריאציה: ברירת המחדל הדטרמיניסטית לכל גופן היא "אין צירים מופעלים"
  // (האינסטנס הסטטי/ברירת המחדל של הפנים). החוזה של התוכנית דורש מערך מפורש
  // לכל fontId — ה-Proxy מספק אותו בלי למנות רישומים; מי שמפעיל וריאציות
  // יספק מפה מפורשת (עדכניות הצירים תיבדק מול getAxisInfos בחוזה).
  const variationAxesByFontId = options.variationAxesByFontId || new Proxy(Object.create(null), {
    get(target, key) {
      return key in target ? target[key] : [];
    }
  });

  const shaperOptions = {};
  if (options.memoSeed !== undefined) shaperOptions.memoSeed = options.memoSeed;
  if (options.memoSampleRate !== undefined) shaperOptions.memoSampleRate = options.memoSampleRate;
  if (options.memoRunSampleRate !== undefined) shaperOptions.memoRunSampleRate = options.memoRunSampleRate;
  if (options.disableMemo !== undefined) shaperOptions.disableMemo = options.disableMemo;
  const shaper = runtime.createShaper(fontResolver, shaperOptions);
  if (!shaper || typeof shaper.shapeTextItemPlan !== 'function') {
    fail('invalid-shaper', 'runtime.createShaper did not return a usable shaper');
  }

  const stats = {
    items: 0, scriptRuns: 0, glyphs: 0, fragments: 0,
    fragmentGlyphs: 0, fragmentAdvanceUnits: 0,
    // **שלב D:** סטטיסטיקת עיצוב-מחדש שפת-שורה (מדווח ב-pipeline)
    linesShaped: 0, runsReshaped: 0, linesRebroken: 0, wordsAdjusted: 0,
    // **T3.1 (30.11 — כלל grapheme-מעורב):** פריטים שהוצאו ממסלול ה-shaping
    // בגלל גרפמה שאף גופן רשום אינו מכסה (פולבק מפורש ברמת המילה — ראה למטה).
    itemsUnshapable: 0,
    uncoveredDiagnostics: [],
    // **T3.1:** גרפמות שנפתרו בגופן אחר מהמבוקש (סריקת-רישום/מחסנית) —
    // פעולה תקינה (כמו רשת ה-F1→F4 הקלאסית), מדווחת לצפייה בלבד.
    graphemeFallbacks: 0
  };
  const shapedByItem = new Map();
  const shapedById = new Map();
  const unshapableIds = new Set();
  const fontResolutionCache = new Map();

  /** מעצב פריט טקסט שלם (לפני הפיצול למילים) ומחזיר רשומה קפואה לשימוש
   *  boxItemFor. כישלון — exception עם קוד (אין פילבק שקט; הפריט לא נמדד
   *  במקור אחר). styleHints.familyOverride — כותרות (familyOverridesRuns):
   *  כל הגרפמות נפענחות בגופן הרמה, כמו המדידה והתצוגה (S4.26).
   *
   *  **T3.1 (30.11) — הכלל היחיד לגרפמה בגופן מעורב (AC-T3; משלים את
   *  D-119 ברמת הגרפמה):** (1) תפקיד — גופן הריצה של הגרפמה, אם הוא
   *  מכסה את ה-EGC כולו; (2) רשום — סריקת-רישום דטרמיניסטית לכיסוי מלא
   *  (font-resolver, עם אבחון גלוי grapheme-coverage-registered-sweep);
   *  (3) פולבק מפורש ברמת המילה — גרפמה שאף גופן רשום אינו מכסה: הפריט
   *  כולו מוצא ממסלול ה-shaping ומילותיו נמדדות ומוקרנות כטקסט גלוי בכל
   *  שלושת היעדים (המסלול הרגיל — מדידה פר-גופן, DOM/HTML טקסט, PDF
   *  בנתיב הטקסט הקלאסי) עם אבחון גלוי font-unavailable-for-grapheme
   *  (לדוח הממצאים ולפס המצב דרך ה-ledger). אין כשל עימוד שלם, אין
   *  נפילה שקטה, אין פיצול EGC ואין גליף בלתי-נראה — המילה נשארת גלויה. */
  function shapeTextItem(item, styleHints = {}) {
    if (!item || item.kind !== 'text' || !item.payload || !Array.isArray(item.payload.runs) ||
        !item.payload.runs.length) {
      fail('shaping-item-invalid', 'shapeTextItem accepts a non-empty canonical TextItem');
    }
    const cached = shapedByItem.get(item);
    if (cached) return cached;

    const familyOverride = styleHints.familyOverride == null
      ? null : String(styleHints.familyOverride);
    // **T3.1:** התוכנית נשארת קפדנית — גרפמה בלתי-מכוסה היא כשל מקודד של
    // התוכנית; הכלל (תפקיד→רשום→פולבק-מילה) מיושם כאן, בספק: הפריט
    // מסומן unshapable וממשיך במסלול הטקסט הגלוי. כל קוד אחר — עולה כמו שהוא.
    let plan;
    try {
      plan = createTextItemShapingPlan(item, {
        bidiRuntime: runtime.unicode,
        fontResolver,
        direction,
        defaultFamily: styleHints.defaultFamily || defaultFamily || null,
        familyOverride,
        languageByScript,
        featuresByScript,
        variationAxesByFontId,
        _compactForShaper: true,
        _fontResolutionCache: fontResolutionCache
      });
    } catch (error) {
      // **T3.1 — השלב השלישי של הכלל (פולבק מפורש ברמת המילה):** הפריט
      // לא יימדד/יוקרן דרך ה-shaping; מילותיו נשארות גלויות כטקסט בכל
      // היעדים, והסיבה מדווחת כממצא גלוי (ledger→דוח→פס מצב). שתי סיבות
      // מכוסות — שתיהן "הפריט מחוץ למדיניות ה-shaping המפורשת":
      // (1) font-unavailable-for-grapheme — גרפמה שאף גופן רשום אינו מכסה;
      // (2) missing-script-language / missing-script-features — כתב ללא
      // מדיניות עיצוב מפורשת (שפה/פיצ'רים). כל קוד אחר — עולה כמו שהוא
      // (הפרות חוזה הן באגים וחייבות להיכשל בקול). האבחון נאסף פעם אחת
      // לכל פריט (הרשומה במטמון — דה-דופליקציה טבעית).
      if (error && SHAPE_POLICY_FALLBACK_CODES.has(error.code)) {
        const reason = error.code === 'font-unavailable-for-grapheme'
          ? 'גרפמה שאף גופן רשום אינו מכסה'
          : 'כתב ללא מדיניות עיצוב מפורשת (שפה/פיצ׳רים)';
        const rec = Object.freeze({
          unshapable: true,
          code: error.code,
          itemId: item.id,
          message: String(error.message || '')
        });
        shapedByItem.set(item, rec);
        shapedById.set(item.id, rec);
        if (!unshapableIds.has(item.id)) {
          unshapableIds.add(item.id);
          stats.itemsUnshapable++;
          stats.uncoveredDiagnostics.push({
            code: error.code,
            itemId: item.id,
            message: `${reason} — המילה מוקרנת כטקסט גלוי (פולבק מפורש T3.1): ` +
              String(error.message || '').slice(0, 200)
          });
        }
        return rec;
      }
      throw error;
    }
    // **T3.1:** הפולבקים ברמת-הגרפמה נספרים לאירוע הסיכום (צפיות; פעולה תקינה —
    // לא ממצא). דוגמה: תו לטיני בגוף גוטמן-רש"י שנפתר בסריקת-רישום.
    if (Array.isArray(plan.diagnostics) && plan.diagnostics.length) {
      stats.graphemeFallbacks += plan.diagnostics.length;
    }
    const shaped = shaper.shapeTextItemPlan(plan);

    // אינדקס גרפמות לבדיקת חוקיות גבולות פרוסות (איסור חיתוך EGC).
    // **T6.1 phase-2:** מיזוג SoA של גרפמות הריצות — הריצות מחלקות את הפריט
    // לטווחים עולים זרים (validatePlan: previousLocalEnd) ⇒ השרשור ממוין
    // ממילא; מאומת בסריקת עלייה זולה (fail גלוי אם ההנחה מופרת). אותו
    // סדר ואותם ערכים כמו המיון הישן.
    let graphemeTotal = 0;
    for (const run of shaped.shapedRuns) graphemeTotal += run.gStarts.length;
    const gStartsSorted = new Int32Array(graphemeTotal);
    const gEndsSorted = new Int32Array(graphemeTotal);
    let mergedIdx = 0;
    for (const run of shaped.shapedRuns) {
      gStartsSorted.set(run.gStarts, mergedIdx);
      gEndsSorted.set(run.gEnds, mergedIdx);
      mergedIdx += run.gStarts.length;
    }
    for (let i = 1; i < graphemeTotal; i++) {
      if (gStartsSorted[i] < gStartsSorted[i - 1]) {
        fail('shaped-item-graphemes-unordered',
          'ShapedRun graphemes are not ascending across the item runs — SoA merge assumption violated');
      }
    }

    let glyphTotal = 0;
    for (const run of shaped.shapedRuns) glyphTotal += run.glyphCount;
    stats.items++;
    stats.scriptRuns += shaped.shapedRuns.length;
    stats.glyphs += glyphTotal;

    const record = Object.freeze({
      shaped,
      gStartsSorted,
      gEndsSorted
    });
    shapedByItem.set(item, record);
    shapedById.set(item.id, record);
    return record;
  }

  /** פרוסות advance לכל fragment של מילה: רוחב הגליפים שה-cluster שלהם בטווח
   *  ה-doc של ה-fragment. הפלט קומפקטי בכוונה (מספרים + זהויות גופן) —
   *  הוא נכנס ל-payload של פריט-המילה ולכן למפתח מטמון המדידה. */
  function shapedRefForFragments(record, fragments) {
    if (!record || !record.shaped || !Array.isArray(fragments) || !fragments.length) {
      fail('shaped-ref-input-invalid', 'A shaped item record and a non-empty fragment list are required');
    }
    const runsOut = new Array(fragments.length);
    for (let k = 0; k < fragments.length; k++) {
      const f = fragments[k];
      if (!Number.isFinite(f.docStart) || !Number.isFinite(f.docEnd) || f.docEnd < f.docStart) {
        fail('shaped-fragment-range-invalid', 'Fragment document range is invalid');
      }
      // חוקיות: אף גבול אינו חותך גרפמה (base/mark נשארים יחד באותה פרוסה).
      if (boundarySplitsGrapheme(f.docStart, record.gStartsSorted, record.gEndsSorted) ||
          boundarySplitsGrapheme(f.docEnd, record.gStartsSorted, record.gEndsSorted)) {
        fail('shaped-fragment-splits-grapheme',
          'Fragment boundary [' + f.docStart + ',' + f.docEnd + ') splits an extended grapheme cluster');
      }
      let advanceUnits = 0;
      let glyphCount = 0;
      let font = null;
      for (const run of record.shaped.shapedRuns) {
        // **T6.1 phase-2 (01.12):** חיפוש בינארי על ה-SoA — אותם גליפים,
        // באותו סדר ובאותו סדר חיבורים (עולה בתוך הריצה, ריצות בסדר
        // המערך): פלט זהה-ביטים לסריקת האינדקסים הקודמת.
        const range = glyphRangeLoHi(run, f.docStart, f.docEnd);
        const lo = range[0];
        const hi = range[1];
        if (hi > lo) {
          const xAdv = run.xAdv;
          for (let i = lo; i < hi; i++) advanceUnits += xAdv[i];
          glyphCount += hi - lo;
          if (font === null) font = run.font;
          else if (font.fontId !== run.font.fontId || font.sourceHash !== run.font.sourceHash) {
            fail('shaped-fragment-font-mixed',
              'Fragment [' + f.docStart + ',' + f.docEnd + ') mixes shaped fonts (' +
              font.fontId + ' + ' + run.font.fontId + ') — per-glyph font fallback is not implemented');
          }
        }
      }
      runsOut[k] = {
        fontId: font ? font.fontId : null,
        sourceHash: font ? font.sourceHash : null,
        unitsPerEm: font ? font.unitsPerEm : null,
        advanceUnits,
        glyphCount
      };
      stats.fragmentGlyphs += glyphCount;
      stats.fragmentAdvanceUnits += advanceUnits;
    }
    stats.fragments += fragments.length;
    return { impl: SHAPED_REF_IMPL, runs: runsOut };
  }

  /** **F-08 (מילה בשני גופנים — «ב-PDF», «abc—1»):** מיקומי המסמך שבהם הגליפים
   *  בטווח [docStart, docEnd) עוברים מגופן לגופן (ממוינים; תמיד גבול גרפמה —
   *  ריצות ה-shaping נחתכות רק בין EGC-ים). ריק ⇒ הטווח בגופן אחד — המקרה הכללי,
   *  ואז שום דבר לא משתנה. הצרכן (line-items) מפצל את פרגמנטי המילה בנקודות
   *  האלה, כך שכל פרגמנט נמדד ומוקרן בגופן אחד (חוזה shapedRefForFragments). */
  function fontSplitPoints(record, docStart, docEnd) {
    const out = [];
    if (!record || !record.shaped || !Array.isArray(record.shaped.shapedRuns)) return out;
    let prevKey = null;
    for (const run of record.shaped.shapedRuns) {
      const gs = run.gStarts, ge = run.gEnds;
      if (!gs || !gs.length) continue;
      const runStart = gs[0], runEnd = ge[ge.length - 1];
      if (runEnd <= docStart || runStart >= docEnd) continue;
      const key = run.font.fontId + '|' + run.font.sourceHash;
      if (prevKey !== null && key !== prevKey && runStart > docStart && runStart < docEnd) out.push(runStart);
      prevKey = key;
    }
    return out;
  }

  /** רשומת ה-shaping שכבר חושבה לפריט (null אם לא עוצב — **T3.1:** גם
   *  אם הפריט הוצא ממסלול ה-shaping בגלל גרפמה בלתי-מכוסה) — לשימוש
   *  boxItemFor: בלי רשומה לא מוצמד shapedRef והמילה נשארת במסלול הטקסט. */
  function shapedRecordFor(item) {
    const rec = shapedByItem.get(item) || null;
    return rec && rec.unshapable ? null : rec;
  }

  /** **שלב D:** רשומת ה-shaping לפי מזהה פריט (מסלול מנוע השורות — לפי
   * sourceItemId שעל השורות; אין אחיזת אובייקט-פריט שם). */
  function shapedRecordById(itemId) {
    const rec = shapedById.get(String(itemId)) || null;
    return rec && rec.unshapable ? null : rec;
  }

  /** **שלב D:** עיצוב מחדש של פרוסת ריצה בהקשר שורה (BOT/EOT של השורה). */
  function reshapeRun(run, opts) {
    const out = shaper.reshapeRun(run, opts);
    stats.runsReshaped++;
    return out;
  }

  /** **שלב D:** מוני מעבר השורות (מדווחים באירוע הסיכום של ה-pipeline). */
  function noteLineShaped() { stats.linesShaped++; }
  function noteWordAdjusted() { stats.wordsAdjusted++; }
  function noteLinesRebroken(n) { stats.linesRebroken += n; }

  /** **D-144 (B-06 RSS):** שחרור רשומות ShapedRun של בלוק יחיד מיד לאחר סיום
   * layoutSequence (applyLineShaping כבר העתיק את הנתונים לשורות) — משאיר את
   * shapeMemo ברמת המילה פעיל בין פסקאות. */
  function evictItems(items) {
    if (!Array.isArray(items)) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) continue;
      shapedByItem.delete(it);
      if (it.id != null) shapedById.delete(String(it.id));
    }
  }

  /** **D-144 (B-06 RSS):** שחרור מטמוני ה-ShapedRun ומטמון המילים מיד בתום
   * שלב המדידה — לפני dp-planner ו-buildPageModel — תוך שימור stats לצורך הדיווח. */
  function releaseCaches() {
    shapedByItem.clear();
    shapedById.clear();
    fontResolutionCache.clear();
    if (typeof shaper.clearMemo === 'function') shaper.clearMemo();
    if (typeof shaper.clearFontCache === 'function') shaper.clearFontCache();
  }

  return Object.freeze({
    SHAPED_REF_IMPL,
    shapeTextItem,
    shapedRecordFor,
    shapedRecordById,
    shapedRefForFragments,
    fontSplitPoints, // **F-08**
    reshapeRun,
    noteLineShaped,
    noteWordAdjusted,
    noteLinesRebroken,
    evictItems,
    releaseCaches,
    stats: () => Object.freeze({
      ...stats,
      memo: typeof shaper.getMemoStats === 'function' ? shaper.getMemoStats() : null
    })
  });
}

module.exports = {
  SHAPED_REF_IMPL,
  DEFAULT_LANGUAGE_BY_SCRIPT,
  DEFAULT_FEATURES_BY_SCRIPT,
  createShapingProvider
};
