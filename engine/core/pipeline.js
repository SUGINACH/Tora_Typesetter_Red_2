// src/engine/core/pipeline.js — Canonical engine order + checkpoints CP1..CP5 (T1, נספח ג)
'use strict';

/**
 * סדר הפעולות המחויב (enforced here, mirrored in module headers):
 * CP1 parse → scope-map → style-prepass (parens BEFORE measure — שורש הסיבתיות) →
 * CP2 fonts-ready → measure/line-plan (KP) → CP3 page-plan (DP) + protections + retreat →
 * balance/AQ → notes-budget → re-fit pass → CP4 decorations (geometry-neutral!) →
 * headers/folio/toc → ledger-finalize → CP5 render.
 *
 * **S1-ח (gap-Gold-V21):** צילומי-מצב אופציונליים ב-4 נקודות הביקורת
 * (‏audit/stage-snapshots — opt-in בלבד, טהור ודטרמיניסטי): cp3-dp ← אחרי
 * ה-DP; cp3-structural ← בסיס CP4; cp4-decorations ← אחרי העיטורים;
 * cp5-final ← המצב שממנו נגזר layoutHash. ה-deltas והקשר-העמוד לממצאים
 * מוחזרים ב-result.stageSnapshots (ראה שם).
 *
 * **תיקוני סגירת S7 (ראו audits/02_S7_CLOSURE_REPORT.md):**
 *  - P0-1/P0-2: חשבונאות שימור תוכן identity-by-construction (D-30) — צד src וצד out
 *    נספרים מאותו ייצוג מחושב; ההערות נספרות ממקום הצגתן בפועל.
 *  - P0-6: CP4==CP5 הוכחה אמיתית (bodyGeometryHash — D-47), לא משתנה לעצמו.
 *  - P1-2: קדם־פאס סוגריים לפני מדידה + אכלוס parenRanges (משפחת V23).
 *  - P1-3: סמני הערות מאוחדים (notes/markers) + הדבקה למילה הקודמת (BRZ-11).
 *  - P1-1: AQ/מצבי סוף־פרק/מילה־נופלת מחוברים לצינור בפועל.
 */

const { getDefaultSettings, getSettingDefs, derivePlacementFlags } = require('./settings-registry');
// **חוזה H3 (D-S2H3/CSS parity):** line-height 1.22 של ה-CSS המקורי — מקור
// יחיד המשותף למדידת הכותרות כאן, לפס ה-H3 ב-planner ולמנוע המורשת.
const { h3LineHeightPx } = require('./h3-contract');
const { lexDocument } = require('../parser/dfa-lexer');
const { tokenizeDetailed, contentHash } = require('../parser/block-tokenizer');
// **שלב 2 (מודל תוכן אחיד):** המודל הקנוני הוא מקור הסמכות של שלב הפענוח;
// זרם הטוקנים נגזר ממנו דרך adapter יציאה זמני (תנאי הסרה ב-model/adapter.js).
// הוכחת שקילות מלאה לעומת הטוקניזר הישיר: בדיקות round-trip ב-suite של שלב 2.
const { buildDocumentModel } = require('../model/document-model');
const { modelToTokens } = require('../model/adapter');
const { scanBrackets } = require('../parser/bracket-scanner');
const { MeasureAPI, resolveMeasureImpl, itemCacheStats, clearItemMeasureCache } = require('../typography/measure-api');
const { createShapingProvider } = require('../typography/shaping-provider');
const { applyDropWord } = require('../typography/dropword');
const { lastLineFillOf } = require('../typography/last-line-fill');
const { findMissingMarks } = require('../typography/missing-marks');
// **שלב 4 מקטע ב׳ (הוראה §§9-10):** מסלול השורות הקנוני — הגשר המרכזי היחיד
// (DocumentModel → LineItems → מדידה יחידה → LineModel → תצוגה נגזרת). ארבע
// נקודות השבירה של ה-pipeline (כותרות/הערות-סיום בגוף/פסקאות-הערה מוסגנות/
// פסקאות) עוברות כולן דרכו; אין עוד words[] שמחליט שבירה במסלול ה-DP.
const { layoutModelBlock, flatTextOf, withParenFamily, withInlineRangeFamily } = require('../line/pipeline-bridge');
const { baseStyleOf } = require('../line/line-items');
const { planPages, layoutHash, bodyGeometryHash } = require('../layout/dp-planner');
const { buildPageTemplate, PAGE_TYPES, isImudProfile } = require('../layout/page-templates');
const { GEO, H23_TITLE_W, H2_AREA_H, H0_AREA_H, H0_TITLE_Y, SZ_CORE } = require('../core/imud-geometry');
// **שלב 5 פרוסה 2 (§§2.3/2.5/2.7 בביקורת):** מדדי הערה חד-פעמיים (חותמת CP2),
// חוזי ColumnModel/PagePlan + validation + immutability, ורשם ה-trace.
const { stampNoteMetrics } = require('../layout/footnote-budget');
const { makeNoteRecord, NOTE_KINDS, stampIsValid } = require('../layout/notes-model'); // **שלב 6 פרוסה 2:** מודל ההערות המאוחד — זהות/עוגן + תקינות חותמות
const { finalizePagePlans } = require('../layout/plan-model');
const { createTraceRecorder } = require('../layout/decision-trace');
const { assignNumbers } = require('../decoration/folio');
const { buildHeader } = require('../decoration/headers-builder');

/** האם כותרת ברמה הזאת נצרכת לשער (שער חלק או שער משנה) בפרופיל IMUD — מקור יחיד לבדיקת התוכן ולמדידה. */
function headingGoesToGate(level, settings) {
  if (!isImudProfile(settings)) return false;
  const lvl = Number(level);
  const { subShaarActive } = require('../decoration/shaar-pages');
  return lvl === 1 ? (subShaarActive(settings) || settings['heading-1-mode'] === 'sub-shaar') : settings[`heading-${lvl}-mode`] === 'sub-shaar';
}
const { autoQualityPass, applyChapterEndMode, alignColumnBottoms } = require('../layout/balancing');
const { applyHeadingModes } = require('../layout/headings-escort');
// **S5.2 (תיקון 11):** splitPlaceholder הוסר מ-markers — קוד מת מלכודתי
// (פיצול על ':' היה מבתק שעות כמו 12:30; ה-placeholder האמיתי משתמש ב-U+E000).
const { markerFor, markerForSettings, makeCounter, MARK_TAG } = require('../notes/markers');
const { chapterNotesOn, buildChapterNoteBlocks } = require('../notes/chapter-notes');
const { twoSeries, tagSecondSeries, secondSettings } = require('../notes/series');
// **מקטע ב׳:** רווח אטומי (E000) — מפריד placeholder סמן טקסט בחשבונאות שימור התוכן (D-30). במנוע השורות הקינוני ה-placeholder
// סונזז בגשר עם אותו מפריד — התוכן זהה לביט.
const ATOMIC = '\uE000';
/** **D-160:** מרווח הביטחון של האומדן — יחס רוחב-טקסט/רוחב-טור מעל (N−1)×1.05 ודאי ≥ N שורות גם בכיווץ רווחים/אותיות. */
const WIN_SURE_FACTOR = 1.05;
const Ledger = require('./ledger').Ledger;
const EventLog = require('./events').EventLog;
const { computeEditingRecommendations } = require('../audit/editing-recommendations');


const DH_STYLE = '_dibur';

/** זיהוי דיבור המתחיל: עד נקודה/מקף (REQ-PAR-ST-03; dh-auto-detect). */
function detectDh(text, enabled) {
  if (!enabled) return null;
  const m = String(text).match(/^(.+?[.׃])\s+(.*)$/) || String(text).match(/^(.+?\s*[-–—])\s+(.*)$/);
  return m ? { dh: m[1].trim(), rest: m[2] } : null;
}

/** רוחב טור ייעודי לסוג בלוק (מקור: page-templates; column-flow מספק את ההפשטה). */
function columnWidthFor(block, settings) {
  if (block.kind === 'heading' && block.level <= 1) {
    const tpl0 = buildPageTemplate(PAGE_TYPES.PREFACE, settings, true);
    return tpl0.columns[0].w;
  }
  const tpl = buildPageTemplate(PAGE_TYPES.REGULAR, settings, true);
  return Math.max(...tpl.columns.map(c => c.w));
}

function fullWidthWidth(settings) {
  const tpl = buildPageTemplate(PAGE_TYPES.PREFACE, settings, true);
  return tpl.columns[0].w;
}

/** האם מיקום מילה בתוך טווח סוגריים (פתיחה אחרי ה'(' ולפני ה')'). */
function offsetInSpans(at, spans) {
  for (const s of spans) if (at > s.from && at < s.to) return true;
  return false;
}

/**
 * @param {string} rawText - מקור הטקסט
 * @param {object} settings - merged settings (registry defaults + user)
 * @param {{doc?:object, onProgress?:(info:object)=>void}} env - optional DOM for oracle rendering;
 *   onProgress — **S10:** מזליף התקדמות שלבית ל‑Worker ("עמוד X מתוך Y"). מכשור בלבד:
 *   אסור לו לגעת בפריסה — no-op proof נאכף בבדיקה (hash זהה עם ובלי המזליף).
 */
function typeset(rawText, settingsIn, env = {}) {
  // הפניות בתוך הספר: הסימונים מוחלפים במספרים, והספר מתעמד עד שהם מתייצבים.
  if (!(env && env._refsDone) && typeof rawText === 'string' && rawText.includes('{{')) {
    const refs = require('./cross-refs');
    if (refs.hasMarks(rawText)) return refs.typesetWithRefs(typeset, rawText, settingsIn, env || {});
  }
  const { setVerifyImmutability: setMeasureVerifyImm, getVerifyImmutability: getMeasureVerifyImm } = require('../typography/measure-api');
  const { setVerifyImmutability: setShapedVerifyImm, getVerifyImmutability: getShapedVerifyImm } = require('../typography/shaped-run');
  const { setVerifyImmutability: setPmVerifyImm, getVerifyImmutability: getPmVerifyImm } = require('./page-model');
  const prevMeasureImm = getMeasureVerifyImm();
  const prevShapedImm = getShapedVerifyImm();
  const prevPmImm = getPmVerifyImm();
  const nextImm = !!(env && env.verifyImmutability === true);
  setMeasureVerifyImm(nextImm);
  setShapedVerifyImm(nextImm);
  setPmVerifyImm(nextImm);
  try {
    return _typesetCore(rawText, settingsIn, env);
  } finally {
    setMeasureVerifyImm(prevMeasureImm);
    setShapedVerifyImm(prevShapedImm);
    setPmVerifyImm(prevPmImm);
  }
}

function _typesetCore(rawText, settingsIn, env = {}) {
  // **S4.9 (פרופיל העימוד המקורי — הוסר):** המנוע היחיד כעת הוא המנוע המאוחד.
  // נתיב המורשת (legacy-imud-flow / legacy-projector / legacy-ornaments) ודגלי
  // הכניסה הכפולה RED_UNIFIED_IMUD ו-_engine-force-unified — הוסרו מהקוד.
  // **אין למחוק את `_layout-profile='imud'` / `_imudRaw` (F-2.1, audits/SPLIT/2.md):**
  // אלה אינם דגלי בחירת-מנוע אלא נתוני מקור IMUD גולמיים ש-legacy-settings-map
  // (::importImudSettings, שורות 496-497) מציב בקצה הקלט; הם נצרכים כתנאי תרגום
  // בלבד ב-structural-stamps (עוגן RC-HDR2), folio, toc-builder, shaar-content/
  // shaar-pages, gate-design, balancing, side-notes, notes-model, export-api —
  // התרגום מסתיים במודל המאוחד. ה-unified engine הוא מקור האמת הבלעדי
  // לגיאומטריה, טיפוגרפיה ופגינציה.
  // **W-3 (27.11) — שחזור שומר-האמת (הוסר בטעות ב-2ae45b9 עם המנוע הישן):**
  // הגדרה המסומנת unifiedSupport=false ברישום ושונה מברירת המחדל חייבת כשל
  // מפורש ולא אי-הפעלה שקטה (עקרון אין-פילבק-שקט; החוזה נבדק ב-s10-ui/D-64).
  // מופעל תחת דגל הכפייה בלבד — כפי שהיה קודם 2ae45b9 — כדי שלא לשנות את
  // התנהגות צרכני המנוע שאינם מבקשים להוכיח את החוזה.
  const forceUnifiedContract = (!!(typeof process !== 'undefined' && process.env
    && String(process.env.RED_UNIFIED_IMUD) === '1'))
    || !!(settingsIn && settingsIn['_engine-force-unified'] === true);
  if (forceUnifiedContract && settingsIn) {
    const unsupported = getSettingDefs()
      .filter((definition) => definition.unifiedSupport === false
        && Object.prototype.hasOwnProperty.call(settingsIn, definition.id)
        && JSON.stringify(settingsIn[definition.id]) !== JSON.stringify(definition.default))
      .map((definition) => definition.id);
    if (unsupported.length) {
      const error = new Error('unified-unsupported-settings: הגדרות אלו עדיין אינן מחוברות ל-PageModel המאוחד: ' + unsupported.join(', '));
      error.code = 'unified-unsupported-settings';
      error.settingKeys = unsupported;
      throw error;
    }
  }
  const settings = derivePlacementFlags({ ...getDefaultSettings(), ...(settingsIn || {}) });
  // **S10 (REQ-UI-03):** מזליף התקדמות — null כשלא סופק (אפס תקורה במסלול הרגיל).
  const onProgress = typeof env.onProgress === 'function' ? env.onProgress : null;
  const prog = (stage, pct, label, extra) => {
    if (onProgress) onProgress(Object.assign({ stage, pct, label }, extra || {}));
  };
  // **Iteration-006 (RC-M4 — חוזה הצבת סימנים משולבים במנוע המאוחד):** המאוחד
  // מקרין מילים ממוקמות-מוחלט (PageModel) והדפדפן מציב ניקוד ב-GPOS
  // mark-to-base (advance 0 בפועל) — המדידה חייבת להאמין לרינדרר הזה.
  // הפורט (legacy-imud-flow) מודד hmtx בהפרדה — כמו מנוע המקור שייצר את
  // הייחוס (הוכחה: הצרינת חלון «וְהָיָה» בייחוס 52.4px = hmtx 47.06+רווח;
  // תיבת הדיו ב-PDF 47.09px = סימנים מופרדים). ראו measure-api::_isMappedMark.
  settings['_marks-advance'] = 'combined';
  const eventLog = new EventLog(settings['trace-verbosity'] || 'standard'); // נצרך בפועל (P0-5)
  const ledger = new Ledger();
  // **D-119 (30.11 — הכרעת משתמש #2: "קודם תהיה בחירה ברורה של הגופן (או נפילה
  // לברירת מחדל), והמדידות יעשו רק אחרי זה!"):** שלב החלטת-הגופן מקדים את כל
  // מדידה. כל תפקיד-גופן נפתר למשפחה קונקרטית רשומה; גופן שאינו רשום נופל
  // לברירת המחדל בשרשרת מפורשת — ולא בשקט לטבלאות קירוב. ההחלטה מוחלת על
  // מדידה+תצוגה+ייצוא כאחד (תצוגה=ייצוא מאותה בחירה), ומתועדת באירוע גלוי
  // fonts-resolved (כולל כל נפילה). טהור — לא רושם גופנים ולא מודד כלום.
  const fontDecision = require('../typography/font-resolution').resolveTypographyFonts(settings);
  for (const _k of Object.keys(fontDecision.settings)) settings[_k] = fontDecision.settings[_k];
  eventLog.emit('measure', 'fonts-resolved', {
    rule: 'resolve-before-measure (D-119)',
    roles: fontDecision.report.roles,
    resolvedInline: fontDecision.report.resolvedInline,
    resolvedCount: fontDecision.report.resolvedCount,
    fallbackCount: fontDecision.report.fallbacks.length,
    unresolvedCount: fontDecision.report.unresolved.length,
    anyRegistered: fontDecision.report.anyRegistered,
    fallbacks: fontDecision.report.fallbacks,
    unresolved: fontDecision.report.unresolved.map(u => ({ key: u.key, reason: u.reason }))
  });
  const notesMode = settings['note-placement-mode'];
  const parenScale = Number(settings['paren-style-scale']) || 1;
  // **S75 (בקשה 1) + פורט 29.11 (משימה 5, 7f580ac):** מצב הצבת ההערות מתועד
  // בכל ריצה. **הפורט הושלם** — המנוע המאוחד מריץ את שני המנגנונים:
  // 'body-first' (ברירת המחדל — הכרעת S75: הגוף ממלא, ההערות מתחת עד
  // תקרה 50%, רצפת פתיחה, המשכים במקביל) ו-'legacy' (שער תקציב-ההערות
  // של S74 — נתיב קפוא). ההערות הישנות שאמרו שהמנוע מפעיל את השער בלבד
  // ומתעלם מ-body-first הוסרו (29.11 — ניקוי לפי נספח ביקורת §4.1; אין
  // להחזירן). האירוע המפורש הזה מונע שקר-שקט: המשתמש רואה בטרייס/בדוח
  // איזה מנגנון פעל בפועל.
  const fnPlacement = settings['fn-placement-mode'];
  eventLog.emit('notes-budget', 'fn-placement-mode', {
    requested: fnPlacement != null ? String(fnPlacement) : 'body-first',
    active: (settings['footnotes-enabled'] && String(fnPlacement) === 'body-first')
      ? 'body-first (גוף-תחילה)' : 'legacy (תקציב-הערות)',
    ported: true
  });

  // **S11 (REQ-PAR-06):** סגנונות מותאמים — פענוח + רישום שגיאות אימות (כמו _customPages).
  // הפקד הזה אינו ברישום ההגדרות (נכס מסמך, לא הגדרת מנוע) — דפוס _customPages של S8.
  const customStylesRes = settings._customStyles
    ? require('../extensions/style-schema').parseCustomStyles(settings._customStyles)
    : { ok: true, styles: [], errors: [] };
  const {
    CustomStyleCounters, matchBlockStyle, hideLinePrefix, matchInlineStyles, inlineSizeFactor,
    isPureInlineMarkerStyle, findNonOverlappingInlineMarkers
  } = require('../extensions/apply-styles');
  const { styleFace, inlineStyleRanges } = require('../extensions/style-ink');
  // **D-169 (EXT-ENDNOTE-CP-01):** סגנון מותאם במצב endnote אינו נתמך כאשר
  // מצב מיקום ההערות בספר אינו 'endnotes' — נדחה בהודעה עברית ברורה והתוכן
  // נשאר במקומו בגוף (0 אובדן תוכן).
  const lastLineFill = lastLineFillOf(settings); // null = כבוי (ברירת המחדל)
  const customStyles = [];
  for (const st of (customStylesRes.styles || [])) {
    if (st && st.layoutMode === 'endnote' && notesMode !== 'endnotes') {
      const modeHeb = notesMode === 'inline' ? 'בגוף הטקסט' : 'הערות שוליים';
      customStylesRes.errors.push({
        code: 'endnote-style-requires-endnotes-mode',
        path: st.id || 'custom-style',
        message: `סגנון מותאם «${st.name || st.id}» במצב הערת סיום (endnote) אינו נתמך כאשר מצב מיקום ההערות בספר הוא «${modeHeb}» — יש להעביר את מצב ההערות ל«סיום» או לשנות את מצב הפריסה של הסגנון.`
      });
      customStylesRes.ok = false;
      continue;
    }
    customStyles.push(st);
  }
  // דיבור המתחיל בסימון: סגנון פנימי, כך שהסימנים מוסרים באותו מסלול כמו סימוני הסגנונות.
  const dhMarks = settings['dh-marks'] === true && settings['dh-mark-open'] && settings['dh-mark-close'];
  if (dhMarks) customStyles.push({ id: DH_STYLE, name: 'דיבור המתחיל', trigger: { inlineMarker: { open: settings['dh-mark-open'], close: settings['dh-mark-close'] } }, layoutMode: 'regular', style: {} });
  const pureInlineMarkerStyles = customStyles.filter(st =>
    isPureInlineMarkerStyle(st) &&
    (st.layoutMode === 'regular' || st.layoutMode === 'footnote' || st.layoutMode === 'endnote')
  );
  const counters = new CustomStyleCounters();
  for (const err of customStylesRes.errors) {
    const rec = ledger.create('settings-verification', `custom-styles:${err.code}`, null, { path: err.path, message: err.message }, 'parse');
    ledger.transition(rec.issue_id, 'persists', 'parse', err.message || `custom style rejected: ${err.code}`);
  }
  // **S11:** עוגני תוכן לפסקאות — לזיהוי ממצאים בין הרצות (בפרט הוכחות המלצות־עריכה):
  // tail = 40 התווים האחרונים של שורת המקור; head = 40 הראשונים. העברת מילה בין
  // פסקאות משנה את הזנב של הנותן/המקבל בלבד — ולכן זהות שאר הפסקאות נשמרת.
  settings._tokenTexts = new Map();

  // ---- CP1: parse ----
  // **S4.5 (03.11):** מזהי הטקסט מוגדרים — קידומת הערת סיום ותוחמי הערות מגיעים
  // מההגדרות (ברירת מחדל = המקור: 'הערת סיום -', '[', ']'). ערך ריק מבטל זיהוי.
  const parseOpts = {
    endnotePrefix: settings['en-line-prefix'],
    fnOpen: settings['fn-delim-open'],
    fnClose: settings['fn-delim-close'],
    keepGershayim: settings['keep-gershayim'] === true // גרשיים נדפסים כגרשיים (״), לא כגרש
  };
  // **שלב 2 — פענוח דרך המודל הקנוני:** lexer+tokenizer (הפרסר הקיים, לא חדש)
  // → buildDocumentModel (מבנה + זהות + מקור) → modelToTokens (תחזית נגזרת).
  // הטוקנים זהים במלואם לישירים (בדיקות adapter-equality על הקורפוסים);
  // המודל נבנה טרום-מדידה ואינו מכיל שום החלטה גאומטרית.
  let lexResult = lexDocument(rawText, parseOpts);
  let detail = tokenizeDetailed(lexResult.bodyLines, parseOpts);
  const inlineOptions = {
    fontMarkers: settings['_inline-font-markers'] || settings._inlineFontStyles || settings._inlineFontMarkers || [],
    knownFamilies: settings['_inline-font-families'] || settings._inlineFontFamilies || []
  };
  // **שלב 4 מקטע ב׳ (הוראה §6 — חיבור נכסים):** ה-AssetResolver המאומת שהגיע מה-Worker
  // מוזרם לבניית המודל (תמונות מזוהות כפריטי תוכן עם assetId + מידות
  // מהבתים), ובהמשך למנגנון המדידה דרך ctx.assetResolver של הגשר —
  // אותו resolver, אותן זהויות, בלי נתיבי קבצים מקומיים. נכס שלא נפתר — אבחון
  // מפורש (image-unresolved-text-fallback), לא פלובק שקט.
  const docAssets = (env && env.assets) || null;
  let documentModel = buildDocumentModel(rawText, { lexResult, detail, parseOpts, inlineOptions, assets: docAssets });
  const tokens = modelToTokens(documentModel);
  // מיפוי טוקן ← בלוק מודל (blockId נגזר ב-adapter) — פריטי המודל הם הקלט
  // למנוע השורות הקנוני (הוראה §10: DocumentModel → LineItems ישירות).
  const blockById = new Map(documentModel.blocks.map(b => [b.id, b]));
  // טקסט שטוח של בלוקי המודל — לחשבונאות שימור התוכן (מקטע ב׳):
  // אותו מקור של הגוף ושל הפלט — טקסט קנוני בלי תחביר.
  const modelFlatByToken = new Map();
  for (const b of documentModel.blocks) modelFlatByToken.set(b.id, flatTextOf(b).flat);
  const metadata = lexResult.metadata;
  // **C-03 (META-PH-01 / D-139):** כשאין שורות מטא-דאטה בפתיח המסמך — רישום ממצא
  // `metadata-missing` (חומרה בינונית) עם רשימת השדות החסרים בלשונית הבדיקה.
  if (!lexResult.metadataLines || lexResult.metadataLines.length === 0) {
    const metaFieldChecks = [
      ['שם הספר', 'imud-book-title'],
      ['נושא', 'imud-book-subtitle'],
      ['נושא מפורט', 'imud-book-desc'],
      ['פרטי מהדורא', 'imud-book-sections'],
      ['שם המחבר', 'imud-book-author'],
      ['מקום ושנת הוצאה', 'imud-book-year'],
      ['שמירת זכויות', 'imud-book-back-copyright'],
      ['פרטי הוצאה לאור', 'imud-book-back-publishing'],
      ['פרטי קשר', 'imud-book-back-contact'],
      ['פרטים נוספים', 'imud-book-back-extra']
    ];
    const missingFields = metaFieldChecks
      .filter(([, sk]) => !String(settings[sk] || '').trim())
      .map(([label]) => label);
    if (missingFields.length > 0) {
      const rec = ledger.create('metadata-missing', 'preamble', null, {
        severity: 'medium',
        missing: missingFields
      }, 'parse');
      ledger.transition(rec.issue_id, 'persists', 'parse', `חסר מטא-דאטה בפתיח: ${missingFields.join(', ')}`);
    }
  }
  // **D-144 (B-06 RSS):** שחרור מבני הפענוח הביניים מיד לאחר חילוץ tokens/blockById/metadata.
  lexResult = null;
  detail = null;
  documentModel = null;
  for (const t of tokens) {
    const rawLine = String(t.raw != null ? t.raw : (t.text != null ? t.text : ''));
    settings._tokenTexts.set(t.id, {
      head: rawLine.slice(0, 40),
      tail: rawLine.slice(-40)
    });
  }
  const hashIn = contentHash(tokens);
  eventLog.emit('parse', 'cp1-parsed', { tokens: tokens.length, contentHash: hashIn });
  prog('parse', 5, 'פענוח המסמך', { tokens: tokens.length });

  // ---- scope-map (S2.1.3: BEFORE measuring) ----
  let segments = tokens.filter(t => t.type === 'paragraph').map((t, i) => ({ text: t.raw, paraIndex: i }));
  const scope = scanBrackets(segments, { open: parseOpts.fnOpen, close: parseOpts.fnClose });
  segments = null;
  eventLog.emit('scope-map', 'cp2-scope', { pairs: scope.pairs.length, crossParagraph: scope.scopeMap.crossParagraphCount, unmatchedClosers: scope.unmatchedClosers.length });
  prog('scope-map', 10, 'מיפוי סוגריים והערות', { pairs: scope.pairs.length });

  // ---- measure + line-plan (L2) ----
  // **S12 (REQ-LB-01 impl B):** measure-impl = table (ברירת מחדל — רציפות S1–S11) | font-metrics
  // (טבלאות אמת מגופן רשום — hmtx/cmap/kern/GPOS; registerFont מפורש, אין רשת).
  const api = new MeasureAPI(settings, resolveMeasureImpl(settings));
  // **B-02 (MEASUREAPI-01):** רישום מדידה אחד לכל typeset (מופע MeasureAPI אחד
  // לכל זוג משפחה+מימוש — מחליף יצירה חוזרת ב-measureWithImpl, בתוכן העניינים,
  // בחותמות המבניות וב-materialize בלי מטמון גלובלי בין עימודים).
  const { createMeasureRegistry } = require('./measure-registry');
  const measureFor = createMeasureRegistry(settings);
  const _registeredFamilies = require('../typography/measure-api').registeredFonts;
  // **S70 (R7-M4):** עטיפת מדידה משותפת עם סימון המימוש. פקטורי הגופן
  // (NOTE_FONT_FACTORS וכו') הם תיקון לטבלה של impl A ('table'); ב-impl B
  // ('font-metrics') המטריקות מדויקות והכפלה הייתה מנפחת רוחבים ומסיטה
  // תקציבי הערות. הצרכנים (footnote-budget/endnote-pages/projector)
  // בודקים את measure.impl ומדלגים על הפקטור ב-impl B.
  // **TYP-SHAPING-01 (Stage C, 29.11) — shaping לפני שבירת השורות (אופט-אין):**
  // measure-impl='shaped' מפעיל את ה-runtime הנעול (Unicode 18 + HarfBuzz)
  // לחידת כל פריט טקסט לפני הפיצול למילים; רוחב השבירה הוא סכום התקדמויות
  // הגליפים (shapedRef דרך measureItem — מקור מדידה אחד). ברירת המחדל
  // ('table') אינה מושפעת כלל: אין ספק, אין shapedRef, פלט זהה-ביטים.
  let shapingProvider = null;
  if (api.impl === 'shaped') {
    const shapedRuntime = env.typographyRuntime;
    if (!shapedRuntime || !shapedRuntime.unicode || typeof shapedRuntime.createShaper !== 'function') {
      const error = new Error("measure-impl='shaped' דורש את ה-runtime הנעול (Unicode 18 + HarfBuzz) — אתחול דרך typography-runtime-init או ב-Worker החי");
      error.code = 'typography-runtime-not-initialized';
      throw error;
    }
    shapingProvider = createShapingProvider({
      runtime: shapedRuntime,
      direction: 'rtl',
      defaultFamily: settings['body-font'] || null,
      ...(env.shapeMemoSeed !== undefined ? { memoSeed: env.shapeMemoSeed } : {}),
      ...(env.shapeMemoSampleRate !== undefined ? { memoSampleRate: env.shapeMemoSampleRate } : {}),
      ...(env.shapeMemoRunSampleRate !== undefined ? { memoRunSampleRate: env.shapeMemoRunSampleRate } : {})
    });
    eventLog.emit('measure', 'shaped-measurement-active', {
      impl: 'shaped-v1', direction: 'rtl', defaultFamily: settings['body-font'] || null
    });
  }
  const measureWithImpl = (t, s, fam) => {
    // **תיקון H7/side-heading (29.11, פריסת-על P1 — מדידה=דיו) + B-02:** מדידה
    // פר-משפחה לחותמות ההערות דרך רישום המדידה (measureFor).
    if (fam && String(fam).trim() && String(fam).trim() !== String(settings['body-font'] || '')) {
      const f = String(fam).trim();
      if (_registeredFamilies.has(f)) {
        const m = measureFor(f, 'font-metrics');
        return m.measureTextWidth(t, s);
      }
    }
    return api.measureTextWidth(t, s);
  };
  measureWithImpl.impl = api.impl;
  // גישה לצרכני החותמות (notes-model): אילו משפחות רשומות בפועל — משפחה
  // רשומה מנטרלת את פקטור הקירוב (המדידה היא מטריקות אמת).
  measureWithImpl.registeredFamilies = _registeredFamilies;
  // **P1 (29.11 — D-107ג, תמונות בהערות שוליים תחתונות):** מטא-נתוני נכס
  // (מידות טבעיות/aspect/assetId) מה-resolver היחיד — stampNote צורך אותם
  // לפריסת שורת-התמונה בהערה (אותם בתים שמודדים ומטמיעים בגוף; אין מקור שני).
  measureWithImpl.imageMeta = docAssets && typeof docAssets.measure === 'function'
    ? (ref) => {
        try { return docAssets.measure(ref); } catch (e) { return null; }
      }
    : null;
  // **שלב 3 (§3.1-2) → מקטע ב׳ (הוראה §6):** נכסי המסמך שהגיעו מה-Worker
  // כבר חוברו לבניית המודל וזורמים למדידה דרך ctx.assetResolver של הגשר
  // (אותן זהויות בדיוק). האירוע מתעד את הקליטה; אין עוד צריכה תלוית-סביבה.
  if (docAssets) {
    const st = typeof docAssets.stats === 'function' ? docAssets.stats() : null;
    eventLog.emit('measure', 'doc-assets-received', { assets: st ? st.assets : null, consumption: 'model+measure (stage4b)' });
  }

  // ---- תקציבי גיאומטריה נגזרים לפני ה‑DP (מקור יחיד; ה‑DP והצינור קוראים אותם) ----
  const regTpl = buildPageTemplate(PAGE_TYPES.REGULAR, settings, true);
  // **S5.2 (P-4 — גזירה אחידה של רוחב התוכן):** רוחב תיבת התוכן המלא =
  // max(col.x+col.w) − min(col.x) — זהה לנוסחה שב-page-templates.js:43
  // (size.w − 2·marginSide − binding; 674.90px בברירת המחדל) ולרוחב שבו
  // מוקרן מרזב ההערות (geometry-projector: x=colLeftOf, w=colWidthOf).
  // הערך הישן — "סכום הטורים + המרזב" (2·40%+2% = 555.80px) — לא תאם אף
  // גיאומטריה מרונדרת: הטורים נצמדים לשולי תיבת התוכן והמרווח ביניהם הוא
  // contentW−2·cw (134.98px), לא ה-gutter (15.88px).
  const contentW = regTpl.columns.length
    ? Math.max(...regTpl.columns.map(c => c.x + c.w)) - Math.min(...regTpl.columns.map(c => c.x))
    : regTpl.width - 2 * (regTpl.margins.side || 0);
  // נתיב הערות במרזב התחתון: 1 ⇒ רוחב תיבת התוכן המלא (כמו שמוקרן/מרונדר);
  // 2 ⇒ שני נתיבים בפריסת תיבת התוכן עם המרזב של התבנית ביניהם.
  settings._fnColWidthPx = settings['footnote-columns'] === 2
    ? Math.round((contentW - regTpl.gutter) / 2)
    : Math.round(contentW);
  settings._outerMarginPx = Math.max(regTpl.margins.outer != null ? regTpl.margins.outer : 0, regTpl.margins.side * 0.8);
  // **S6.0 (R3-M5):** רצפת 60px חרגה מרוחב השוליים החיצוניים בברירת המחדל
  // (A4: תיבת ההערה [8.93,68.93] חפפה את טור הגוף ב-9.4px). כעת הרוחב
  // נתפס לשטח הפנוי בפועל בשוליים (side − 15% עוגן − 2px ביטחון).
  const snSideM = regTpl.margins && regTpl.margins.side != null ? regTpl.margins.side : (settings._outerMarginPx || 120);
  // **Iteration-003 (legacy parity):** בפרופיל IMUD טור השוליים המכויל —
  // GEO.MARGIN_W (50.5px, margin-col של המקור). עד כאן ~101px — חרג מהשטח
  // הזמין ודרס את שולי העמוד (נמדד: אזור 76pt מול 37pt בייחוס).
  if (isImudProfile(settings)) {
    settings._sideNoteColWidthPx = GEO.MARGIN_W; // **G4/RC-4c:** מדויק (50.5) — כמו wrapText של המקור; עיגול ל-51 שינה נקודות שבירה
  } else {
    settings._sideNoteColWidthPx = Math.max(24, Math.min(
      Math.round(settings._outerMarginPx) - 12,
      Math.round(snSideM * 0.85) - 2
    ));
  }
  // **S5.2 (P-3/P-4):** רוחב **טור בודד** בעמודי ההערות — מתבנית PT-07 עצמה
  // (עמוד דו-טורי; 269.96px בברירת המחדל). הצרכן (endnote-pages) קורא אותו
  // ישירות כרוחב טור כשendnote-columns=2; במצב טור-אחד הוא משתמש ברוחב
  // המלא מהתבנית שלו (רשימה חד-טורית כמו ברינדור). בעבר הוזרם כאן 556px
  // ("סכום טורים+מרזב") וחולק ב-2 ⇒ 278px — ניחוש שאינו הגיאומטריה.
  {
    const enTpl = buildPageTemplate(PAGE_TYPES.ENDNOTES, settings, true);
    settings._endnoteColWidthPx = Math.round(enTpl.columns[0].w);
    // **פרוסה 2 (§9 — הקשר מדידה אחיד לעמודי ההערות):** רוחב הרשימה במצב
    // טור-אחד (רוחב תיבת התוכן המלא של PT-07) — אותה נוסחה כמו בבונה
    // עמודי-ההערות; מקור אחד, שני צרכנים.
    settings._endnoteFullWidthPx = Math.round(enTpl.columns.length
      ? Math.max(...enTpl.columns.map(c => c.x + c.w)) - Math.min(...enTpl.columns.map(c => c.x))
      : (settings._endnoteColWidthPx || 300));
  }

  const blocks = [];
  const endnoteTokens = [];        // טוקני הערת־סיום גלויים (endnotes mode)
  const endnoteTitleByPart = new Map(); // D-40: הוראות כותרת־מחלקה per-part
  const markersByToken = new Map(); // tokenId → [{noteIndex, marker}] (סמן אחיד — D-30)
  // **S11:** חשבונאות שימור תוכן לסגנונות שמסיטים פסקה שלמה מהגוף —
  // הסמן נספר במקור פעם אחת, בדיוק כמו note-ref רגיל (D-30).
  const ownCounterMarks = new Set(); // סמנים ממונה של סגנון מותאם — אינם משתתפים באיפוס לפי עמוד
  const customFootnoteMarkers = new Map(); // tokenId → סמן (מוצג בגוף, הטקסט במרזב)
  const customEndnoteTokens = new Set();   // tokenIds שזרמו לעמודי ההערות (הסמן מודפס שם)
  // **עימוד פרק יחיד (עריכה מיידית):** env.chapterContext ממשיך את המונים מהנקודה
  // שבה הפרק מתחיל בספר השלם. בלעדיו כל הערכים הם ערכי ההתחלה הרגילים.
  const chapterCtx = (env && env.chapterContext) || null;
  const chapterStates = []; // מצב המונים לפני כל פתיחת פרק (H0–H2) — נתון פלט בלבד
  let currentPart = chapterCtx ? (chapterCtx.part || 0) : 0;
  let fwCount = 0;
  const markerStyle = settings['footnote-marker-style'];
  const resetPolicy = settings['footnote-reset-policy'];
  // מספר הפרק (כותרת ברמה 0–2) — למספור שמתחיל מחדש בכל פרק (footnote-reset-policy = chapter)
  let chapterNo = chapterCtx ? (chapterCtx.chapter || 0) : 0;
  const noteCtx = () => ({ page: null, part: currentPart || 1, chapter: chapterNo });
  // **הערות סיום בסוף כל פרק (endnote-scope = chapter, notes/chapter-notes.js):** ההערות נאספות לפי סדר
  // ההופעה ונשפכות כבלוקי פסקה לפני כל כותרת ברמה 0–2 ובסוף הספר. עמודי ההערות אינם נבנים.
  const chapterNotes = chapterNotesOn(settings);
  const pendingChapterNotes = [], chapterNoteTokens = [];
  const enSink = chapterNotes ? pendingChapterNotes : endnoteTokens;
  const chapterNoteTitleByPart = new Map(); // כמו endnoteTitleByPart, אבל ידוע מראש: הוראה שנכתבה אחרי הפרק הראשון של החלק חלה גם עליו
  if (chapterNotes) {
    let p = currentPart;
    for (const t of tokens) { if (t.type === 'heading' && t.level === 1) p++; else if (t.type === 'endnote-class') chapterNoteTitleByPart.set(p || 1, t.title); }
    // עימוד פרק יחיד: הכותרת של החלק כפי שנקבעה בספר השלם (הוראה שנכתבה בפרק אחר)
    if (chapterCtx && chapterCtx.noteTitle) chapterNoteTitleByPart.set(currentPart || 1, chapterCtx.noteTitle);
  }
  const nextMarkerNum = chapterCtx && chapterCtx.note
    ? makeCounter(resetPolicy, chapterCtx.note.counter, chapterCtx.note.lastKey)
    : makeCounter(resetPolicy); // מדיניות איפוס (D-41)
  // מערכת הערות שנייה («מקור: …») — מונה וסימון משלה
  const twoNotes = twoSeries(settings), settings2 = twoNotes ? secondSettings(settings) : null;
  const nextMarkerNum2 = twoNotes
    ? (chapterCtx && chapterCtx.note2 ? makeCounter(resetPolicy, chapterCtx.note2.counter, chapterCtx.note2.lastKey) : makeCounter(resetPolicy)) : null;
  const refMarkerOf = (t, p) => {
    const ctx = noteCtx();
    return nextMarkerNum2 && t.noteSeries && t.noteSeries[p.noteIndex]
      ? markerForSettings(nextMarkerNum2(ctx), settings2) : markerForSettings(nextMarkerNum(ctx), settings);
  };
  if (chapterCtx) for (const [k, v] of (chapterCtx.custom || [])) counters.state.set(k, { ...v });

  // **שלב ההעברה — מקטע 1 (גאומטריית עמוד וטורים):** מעקב אחרי הכותרת
  // הפותחת האחרונה — גוף של סעיף H0 (הקדמה) נמדד ומוזרם ברוחב הטור
  // הרחב של תבנית ההקדמה (SINGLE_W=552.3 בפרופיל IMUD), כמו flowSection
  // של המורשת (isH0Body ⇒ SINGLE_W). עד כאן נמדד ברוחב טור רגיל (269px)
  // ⇒ שורות הקדמה קצרות וגלישת עמודים. הגופן של גוף ההקדמה — מקטע 2.
  let lastHeadingLevel = null;
  /** הערות הפרק שנאסף עד כאן — בלוקי פסקה בסוף הפרק (notes/chapter-notes.js). בהקדמה (כותרת 0) ברוחב ההקדמה. */
  function flushChapterNotes() {
    if (!pendingChapterNotes.length) return;
    const part = currentPart || 1;
    const widthPx = lastHeadingLevel === 0 && isImudProfile(settings) ? fullWidthWidth(settings) : columnWidthFor({ kind: 'paragraph' }, settings);
    const built = buildChapterNoteBlocks(pendingChapterNotes.splice(0), {
      settings, widthPx, api, part,
      title: chapterNoteTitleByPart.get(part) || settings['endnote-title-text'] || 'הערות',
      measureCtx: { assetResolver: docAssets, measure: api, shapingProvider }
    });
    for (const b of built.blocks) blocks.push(b);
    for (const tk of built.tokens) chapterNoteTokens.push(tk);
  }
  for (const t of tokens) {
    if (t.type === 'editorial') continue;
    if (twoNotes) tagSecondSeries(t, settings);
    if (!chapterStates.length || (t.type === 'heading' && t.level <= 2)) {
      chapterStates.push({
        tokenId: t.id, level: t.type === 'heading' ? t.level : null, part: currentPart, chapter: chapterNo,
        ...(chapterNotes && chapterNoteTitleByPart.has((t.type === 'heading' && t.level === 1 ? currentPart + 1 : currentPart) || 1) ? { noteTitle: chapterNoteTitleByPart.get((t.type === 'heading' && t.level === 1 ? currentPart + 1 : currentPart) || 1) } : {}),
        note: nextMarkerNum.state(), ...(nextMarkerNum2 ? { note2: nextMarkerNum2.state() } : {}), custom: [...counters.state].map(([k, v]) => [k, { ...v }])
      });
    }

    // **D-40 (P1-5): הוראת כותרת־מחלקה** — לא תוכן, לא גוף; מגדירה את כותרת
    // עמודי ההערות של החלק הנוכחי. בעבר פוענחה כהערת תוכן פיקטיבית.
    if (t.type === 'endnote-class') {
      endnoteTitleByPart.set(currentPart || 1, t.title);
      eventLog.emit('parse', 'endnote-class-directive', { part: currentPart || 1, title: t.title });
      continue;
    }

    if (t.type === 'heading') {
      if (t.level <= 2) { if (chapterNotes) flushChapterNotes(); chapterNo++; }
      if (t.level === 1) currentPart++;
      const hSize = settings[`heading-${t.level}-size-pt`];
      const hFont = settings[`heading-${t.level}-font`];
      const hMode = settings[`heading-${t.level}-mode`];
      // **Iteration-003 (legacy parity — H2 בעמוד פתיחת סימן):** כותרת ה-H2
      // נמדדת ברוחב תיבת הכותרת של המקור (H23_TITLE_W — 60% מרוחב הפס;
      // wrapText במורשת §1350) ומוצגת כפס ממורכז — לא ברוחב טור/עמוד.
      // **RC-F1b (i005 — legacy parity — שבירת שורות פסי H3):** גם כותרת 3
      // (span_1col — HEADING_MODES[3] של המקור) נעטפת במקור ברוחב תיבת
      // הכותרה H23_TITLE_W (legacy-imud-flow §2019), לא ברוחב מלא: בייחוס
      // 252 פסים חד-שורתיים (רוחב דיו מקסימלי 330.3px ≤ 331.38) ו-83
      // דו-שורתיים; המנוע המאוחד מדד ברוחב מלא ⇒ פסים ארוכים נשארו שורה
      // אחת (דוח v4/F1: «ד. בשם הוצאה…» — שתי שורות בישן, אחת בחדש) ⇒
      // גובה פס שגוי והסחת עימוד. אותו רוחב תיבה כמו H2 — מקור יחיד.
      const h23TitleW = isImudProfile(settings) && (t.level === 2 || t.level === 3)
        ? H23_TITLE_W
        : null;
      const wLimit = h23TitleW != null ? h23TitleW
        : (t.level <= 1 || hMode === 'full-width')
          ? fullWidthWidth(settings)
          : columnWidthFor({ kind: 'heading', level: t.level }, settings);
      // **שלב 4 מקטע ב׳:** שבירה קנונית — פריטי המודל → מדידה יחידה → LineModel →
      // תצוגה נגזרת. הסגנון: גוף/גודל/משפחה לפי רמת הכותרת (הוראה §7) בגופן
      // הרמה שלה — כמו שהמוצר מציג ומודד את שורת הכותרת כולה (S4.26).
      // אין עוד words[] עצמאי שמחליט שבירה.
      // **חוזה H3 (core/h3-contract.js, D-S2H3/CSS parity):** שורות כותרת 3
      // ב-line-height 1.22 של ה-CSS המקורי — לא body-line-height הכללי.
      // אותו חוזה כמו המנוע המורשת (legacy-imud-flow) — מקור יחיד.
      const isH3 = t.level === 3;
      // For h4, h5, h6 use 1.45 pitch (headingItemH) instead of body line-height (1.34)
      // This matches the legacy engine and the mathematical audit expectations.
      const headingLineHeightPx = (t.level >= 4) ? hSize * (96 / 72) * 1.45
        : (isH3 ? h3LineHeightPx(hSize) : api.lineHeightPx(hSize));
      // no-break-phrases: כותרת ששער החלק צורך נמדדת בלי ביטויים צמודים. השורות שלה אינן
      // מודפסות (השער מציג את השם בעצמו), ושורה נוספת עלולה לדחוף את פתיחת החלק לעמוד רגיל.
      const hSettings = settings['no-break-phrases'] === true && headingGoesToGate(t.level, settings)
        ? { ...settings, 'no-break-phrases': false } : settings;
      let hBuilt = layoutModelBlock(blockById.get(t.blockId), {
        settings: hSettings, kind: 'heading', level: t.level, widthPx: wLimit,
        lineHeightPx: headingLineHeightPx,
        compactLineModel: true,
        measureCtx: { assetResolver: docAssets, measure: api, shapingProvider }
      });
      // כותרת חלק ששער החלק צורך: אם היא גבוהה מכדי להיכנס לעמוד הפתיחה עם שורות הליווי,
      // היא נמדדת מחדש בגודל קטן יותר עד שתיכנס. אחרת המתכנן דוחף אותה לעמוד רגיל ושער
      // החלק אובד (הכרעת מוטי, 18.12.2026). כותרת שנכנסת אינה משתנה.
      if (t.level === 1 && headingGoesToGate(1, settings)) {
        const openTpl = buildPageTemplate(PAGE_TYPES.PREFACE, settings, true);
        const bodyLH = api.lineHeightPx(settings['body-font-size-pt']);
        const limitPx = openTpl && openTpl.contentBox ? openTpl.contentBox.height - 4 * bodyLH : Infinity;
        const heightOf = (b) => b.view.reduce((sum, ln) => sum + (Number(ln.heightPx) || 0), 0);
        let fitSize = hSize;
        while (heightOf(hBuilt) > limitPx && fitSize > 8) {
          fitSize = Math.max(8, Math.round(fitSize * 0.9 * 10) / 10);
          const fitLH = api.lineHeightPx(fitSize);
          hBuilt = layoutModelBlock(blockById.get(t.blockId), {
            settings: { ...hSettings, 'heading-1-size-pt': fitSize }, kind: 'heading', level: 1, widthPx: wLimit,
            lineHeightPx: fitLH, compactLineModel: true,
            measureCtx: { assetResolver: docAssets, measure: api, shapingProvider }
          });
        }
        if (fitSize !== hSize) eventLog.emit('measure', 'gate-heading-shrunk', { token: t.id, fromPt: hSize, toPt: fitSize });
      }
      const lines = hBuilt.view;
      for (const d of (hBuilt.diagnostics || [])) {
        ledger.create('line-engine', `heading:${t.id}`, null, d, 'measure');
      }
 // **S4.21:** המידה שבה השורה נשברה בפועל (runt-check אמת)
      blocks.push({
        kind: 'heading', level: t.level, tokenId: t.id, part: currentPart, mode: hMode, font: hFont,
        forceNewPage: hMode === 'new-page', sideNote: hMode === 'side-note',
        lines: lines.map(ln => ({ ...ln, kind: 'heading', tokenId: t.id, level: t.level }))
      });
      // **מקטע 1:** עדכון ההקשר — הפסקאות הבאות שייכות לסעיף הכותרת הזה.
      lastHeadingLevel = t.level;
      // **S8 (F-08 — שיעור הלב):** עיטורי H2 שצורכים גובה מוזמנים כאן — בגודלם
      // הסופי, לפני הפריסה. H2 במודל regular (בטור): השורות מתנפחות בהזמנה;
      // H2 full-width: ההזמנה נכנסת לפס החוצה־טורים ב‑dp-planner. המידע נוסע על
      // השורה (h2Orn) — מקור יחיד למידות (F-09).
      if (t.level === 2) {
        const { h2OrnamentReservedHeight } = require('../decoration/ornament-fit');
        const h2FontPx = Math.round(hSize * 96 / 72 * 100) / 100;
        // **מקטע ב׳:** רוחב הכותרת מה-LineModel שכבר נמדד (טובע טבעי) —
        // אין מדידה חוררת של מחרוזת מוחרגת.
        const titleW = Math.max(1, ...lines.map(ln => ln.widthPx || 0));
        const reserved = h2OrnamentReservedHeight(titleW, settings, h2FontPx);
        if (reserved.scope.any) {
          const blk = blocks[blocks.length - 1];
          if (hMode !== 'full-width') {
            // בטור: תיבת השורה כוללת את ההזמנה — הטקסט יורד ב‑padding (רנדרר)
            if (reserved.topPx) {
              blk.lines[0].heightPx += reserved.topPx;
              blk.lines[0].h2OrnPadTop = reserved.topPx;
            }
            if (reserved.bottomPx) {
              const last = blk.lines[blk.lines.length - 1];
              last.heightPx += reserved.bottomPx;
              last.h2OrnPadBottom = reserved.bottomPx;
            }
          }
          blk.lines[0].h2Orn = {
            ...reserved,
            kindTop: settings['h2-orn-top'], kindBottom: settings['h2-orn-bottom'], kindSide: settings['h2-orn-side'],
            fitToText: settings['h2-orn-fit-to-text'] !== false
          };
        }
      }
      continue;
    }

    if (t.type === 'endnote') {
      // **D-40:** הערת־סיום גלויה. endnotes-mode ⇒ עמודי ההערות (עם סמן
      // markerFor(num, style)); מצבים אחרים ⇒ בלוק פסקה בגוף (הטקסט בלבד;
      // המספר במקור הוא עוגן סמן — פריט קישור, לא תוכן — D-30).
      if (notesMode === 'endnotes') {
        (t.book === true ? endnoteTokens : enSink).push({ tokenId: t.id, text: t.text, part: currentPart || 1, num: t.num != null ? t.num : null, lines: [] });
        continue;
      }
      const w = columnWidthFor({ kind: 'paragraph' }, settings);
      // **שלב 4 מקטע ב׳:** הערת-סיום גלויה בגוף — שבירה קנונית מפריטי המודל
      // (המספרון של המקור אינו תוכן — עוגן סמן, D-30) בסגנון הגוף.
      const enBuilt = layoutModelBlock(blockById.get(t.blockId), {
        settings, kind: 'paragraph', widthPx: w,
        lineHeightPx: api.lineHeightPx(null),
        runts: settings['runt-min-width-pct'],
        compactLineModel: true,
        measureCtx: { assetResolver: docAssets, measure: api, shapingProvider }
      });
      const lines = enBuilt.view;
      for (const d of (enBuilt.diagnostics || [])) {
        ledger.create('line-engine', `endnote-body:${t.id}`, null, d, 'measure');
      }
 // **S4.21:** המידה שבה השורה נשברה בפועל (runt-check אמת)
      blocks.push({
        kind: 'paragraph', tokenId: t.id, parts: [{ kind: 'text', value: t.text }],
        notes: [], bodyMarkers: [], lines, part: currentPart, dh: null, isEndnoteSource: true
      });
      continue;
    }

    // ---- paragraph ----
    // (colW נקבע לאחר התאמת הסגנון המותאם — full-width נמדד ברוחב מלא; S11)
    let mBlk = blockById.get(t.blockId);
    const prefixed = customStyles.length && mBlk ? hideLinePrefix(mBlk, flatTextOf(mBlk).flat, customStyles) : null;
    if (prefixed) {
      mBlk = prefixed.blk;
      blockById.set(t.blockId, mBlk);
      modelFlatByToken.set(t.blockId, flatTextOf(mBlk).flat);
    }
    // **D-184 (E-07-MARKER-LEAK):** עיבוד סגנונות בין-סימונים טהורים (inlineMarker,
    // כגון {{ }}) לפני המדידה: הסרת התוחמים מהפלט; ובמצבי footnote/endnote —
    // בידוד הטקסט שבין הסימנים בלבד להערה (במקום הפסקה המקיפה כולה).
    if (pureInlineMarkerStyles.length && mBlk && Array.isArray(mBlk.items)) {
      let hasAnyMarkerMatch = false;
      for (const it of mBlk.items) {
        if (it.kind === 'text' && it.payload && Array.isArray(it.payload.runs)) {
          for (const r of it.payload.runs) {
            if (findNonOverlappingInlineMarkers(String(r.text || ''), pureInlineMarkerStyles).length) {
              hasAnyMarkerMatch = true; break;
            }
          }
          if (hasAnyMarkerMatch) break;
        }
      }
      if (hasAnyMarkerMatch) {
        const newItems = [];
        const newNotes = Array.isArray(t.notes) ? [...t.notes] : [];
        const origNoteRefs = (t.parts || []).filter(p => p.kind === 'note-ref');
        let origRefCursor = 0;
        const newParts = [];
        const strippedSpans = []; // { from, to, styleId, styleSpec } בקואורדינטות flat החדשות
        let flatCursor = 0;
        let docCursor = 0;
        let csNoteSeq = 0;
        let extractedAnyNote = false;
        const pushTextItem = (runsAcc, origIt) => {
          if (!runsAcc.length) return;
          const base = docCursor;
          let rel = 0;
          const builtRuns = runsAcc.map((ra) => {
            const txt = String(ra.text || '');
            const start = rel;
            rel += txt.length;
            return { ...ra.run, text: txt, sourceStart: start, sourceEnd: rel };
          });
          docCursor += rel + 1;
          newItems.push({
            ...origIt,
            id: `${origIt.id}#cs${newItems.length}`,
            payload: { ...origIt.payload, runs: builtRuns },
            sourceRange: { start: base, end: base + rel }
          });
        };
        for (const it of mBlk.items) {
          if (it.kind === 'noteMarker') {
            newItems.push(it);
            if (origRefCursor < origNoteRefs.length) newParts.push(origNoteRefs[origRefCursor++]);
            continue;
          }
          if (it.kind !== 'text' || !it.payload || !Array.isArray(it.payload.runs)) {
            if ((it.kind === 'image' || (it.kind && it.kind.startsWith('custom:'))) && it.sourceText != null) {
              if (flatCursor > 0) flatCursor += 1;
              const sr = it.sourceRange;
              const len = it.sourceText.length;
              const base = docCursor;
              docCursor += len + 1;
              flatCursor += len;
              newItems.push({ ...it, sourceRange: sr ? { start: base, end: base + len } : it.sourceRange });
            } else {
              newItems.push(it);
            }
            continue;
          }
          let runsAcc = [];
          const flushRuns = () => {
            if (!runsAcc.length) return;
            pushTextItem(runsAcc, it);
            runsAcc = [];
          };
          for (const r of it.payload.runs) {
            const rawStr = String(r.text == null ? '' : r.text);
            const matches = findNonOverlappingInlineMarkers(rawStr, pureInlineMarkerStyles);
            if (!matches.length) {
              if (rawStr.length) {
                if (runsAcc.length === 0 && flatCursor > 0) flatCursor += 1;
                flatCursor += rawStr.length;
                runsAcc.push({ run: r, text: rawStr });
              }
              continue;
            }
            let pos = 0;
            for (const m of matches) {
              const before = rawStr.slice(pos, m.outerFrom);
              if (before.length) {
                if (runsAcc.length === 0 && flatCursor > 0) flatCursor += 1;
                flatCursor += before.length;
                runsAcc.push({ run: r, text: before });
              }
              const st = m.style;
              const asFn = st.layoutMode === 'footnote' && notesMode === 'footnotes' && settings['footnotes-enabled'];
              const asEn = st.layoutMode === 'endnote' && notesMode === 'endnotes';
              if (asFn || asEn) {
                flushRuns();
                const noteIdx = newNotes.length;
                newNotes.push(m.innerText);
                const noteRefId = `csinline:${t.id}:${csNoteSeq++}`;
                newItems.push({
                  id: `${it.id}#csm${csNoteSeq}`,
                  kind: 'noteMarker',
                  payload: { noteRef: noteRefId },
                  constraints: { atomic: true, participates: 'inline', splittable: 'never', bindToNeighbor: true }
                });
                newParts.push({ kind: 'note-ref', noteIndex: noteIdx, _csStyle: st });
                extractedAnyNote = true;
              } else {
                // מצב regular (או גיבוי כשאין מרזב פעיל — לעולם לא מאבדים תוכן):
                // הסרת התוחמים בלבד ושמירת טווח הסגנון בקואורדינטות שאחרי ההסרה.
                if (m.innerText.length) {
                  if (runsAcc.length === 0 && flatCursor > 0) flatCursor += 1;
                  const spanFrom = flatCursor;
                  flatCursor += m.innerText.length;
                  const spanTo = flatCursor;
                  runsAcc.push({ run: r, text: m.innerText });
                  strippedSpans.push({ from: spanFrom, to: spanTo, styleId: st.id, styleSpec: st.style });
                }
              }
              pos = m.outerTo;
            }
            const tail = rawStr.slice(pos);
            if (tail.length) {
              if (runsAcc.length === 0 && flatCursor > 0) flatCursor += 1;
              flatCursor += tail.length;
              runsAcc.push({ run: r, text: tail });
            }
          }
          flushRuns();
        }
        while (origRefCursor < origNoteRefs.length) newParts.push(origNoteRefs[origRefCursor++]);
        mBlk = { ...mBlk, items: newItems, _strippedInlineCustomSpans: strippedSpans };
        blockById.set(t.blockId, mBlk);
        const newFlat = flatTextOf(mBlk).flat;
        modelFlatByToken.set(t.blockId, newFlat);
        if (extractedAnyNote) {
          t.notes = newNotes;
          t.parts = [{ kind: 'text', value: newFlat }, ...newParts];
        }
      }
    }
    let dh = null;
    // **מקטע ב׳:** הטקסט השטוח להחלטות ברמת הבלוק (dh, סגנונות מותאמים) — מהמודל
    // הקנוני: פריטי הטקסט שלו (תחביר סמנים/תמונות אינו תוכן — המודל כבר הסיר אותו).
    // המפרידים והטווחים של סוגריים/סגנון inline מחושבים בגשר
    // (pipeline-bridge.wordOverlayFactory) על אותו טקסט — מקור אחד, אותן כללי החברות.
    const flatBody = mBlk
      ? flatTextOf(mBlk).flat
      : t.parts.filter(p => p.kind === 'text').map(p => p.value).join(' ');
    const dhSpans = dhMarks && mBlk && mBlk._strippedInlineCustomSpans ? mBlk._strippedInlineCustomSpans.filter((s) => s.styleId === DH_STYLE) : [];
    if (dhSpans.length) dh = { dh: flatBody.slice(dhSpans[0].from, dhSpans[0].to).trim(), rest: '', spans: dhSpans };
    else if (settings['dh-auto-detect']) {
      dh = detectDh(flatBody, true);
    }
    // **S73 (צבע פר-גופן):** צבע דיבור-המתחיל מההגדרות — מוצמד למודל
    // (כמו dh.font; שחור ברירת מחדל — null ⇒ ירושת ברירת מחדל ברינדר).
    if (dh) { dh.font = settings['dh-font']; dh.color = settings['dh-color'] || null; }

    const allWords = [];
    const notes = [];
    const bodyMarkers = [];
    const assignedMarkers = new Set();
    const noteAssignments = [];

    // **S11 (REQ-PAR-06): התאמת סגנונות מותאמים — לפני המדידה** (שורש הסיבתיות:
    // הסגנון נקבע לפני שבירת השורות, לא אחרי — דפוס D-42).
    const csBlock = prefixed ? { style: prefixed.style } : customStyles.length ? matchBlockStyle(flatBody, customStyles) : null;
    const csInlineSpans = [];
    if (mBlk && Array.isArray(mBlk._strippedInlineCustomSpans)) {
      for (const sp of mBlk._strippedInlineCustomSpans) {
        csInlineSpans.push({ from: sp.from, to: sp.to, styleId: sp.styleId, factor: inlineSizeFactor(sp.styleSpec, settings['body-font-size-pt']) });
      }
    } else if (customStyles.length) {
      for (const im of matchInlineStyles(flatBody, customStyles)) {
        for (const r of im.ranges) {
          csInlineSpans.push({ from: r.from, to: r.to, styleId: im.styleId, factor: inlineSizeFactor(im.style.style, settings['body-font-size-pt']) });
        }
      }
    }
    // endnote-mode: הפסקה כולה זורמת לעמודי ההערות של החלק (סמן הסגנון אם הוגדר מונה).
    // **D-169 (EXT-ENDNOTE-CP-01):** נשמרות גם הערות inline ([...]) שהיו בתוך הפסקה —
    // הסמן שלהן מוטמע בטקסט הערת הסיום והן מצורפות כהערות סיום עוקבות (0 אובדן תוכן).
    if (csBlock && csBlock.style.layoutMode === 'endnote' && notesMode === 'endnotes') {
      const mark = counters.nextMark(csBlock.style, { part: currentPart || 1, page: null });
      const embeddedRefs = (t.parts || []).filter(p => p.kind === 'note-ref');
      if (embeddedRefs.length === 0) {
        enSink.push({ tokenId: t.id, text: flatBody, part: currentPart || 1, customStyle: csBlock.style.id, ...(mark ? { marker: mark } : {}), lines: [] });
      } else {
        const inlineAssigns = [];
        const companionNotes = [];
        let refIdx = 0;
        const pieces = [];
        if (mBlk && Array.isArray(mBlk.items)) {
          for (const it of mBlk.items) {
            if (it.kind === 'text' && it.payload && Array.isArray(it.payload.runs)) {
              const txt = it.payload.runs.map(r => String(r.text == null ? '' : r.text)).join('');
              if (txt) pieces.push(txt);
            } else if ((it.kind === 'image' || (it.kind && it.kind.startsWith('custom:'))) && it.sourceText != null) {
              pieces.push(it.sourceText);
            } else if (it.kind === 'noteMarker' && refIdx < embeddedRefs.length) {
              const p = embeddedRefs[refIdx++];
              const refMark = markerForSettings(nextMarkerNum(noteCtx()), settings);
              inlineAssigns.push({ noteIndex: p.noteIndex, marker: refMark });
              pieces.push(refMark);
              companionNotes.push({
                tokenId: t.id, noteIndex: p.noteIndex,
                text: String(t.notes[p.noteIndex] || '').replace(/\uE000/g, ' '),
                part: currentPart || 1, marker: refMark, fromInline: true, fromCustomEndnote: true, lines: []
              });
            }
          }
        }
        while (refIdx < embeddedRefs.length) {
          const p = embeddedRefs[refIdx++];
          const refMark = markerForSettings(nextMarkerNum(noteCtx()), settings);
          inlineAssigns.push({ noteIndex: p.noteIndex, marker: refMark });
          pieces.push(refMark);
          companionNotes.push({
            tokenId: t.id, noteIndex: p.noteIndex,
            text: String(t.notes[p.noteIndex] || '').replace(/\uE000/g, ' '),
            part: currentPart || 1, marker: refMark, fromInline: true, fromCustomEndnote: true, lines: []
          });
        }
        markersByToken.set(t.id, inlineAssigns);
        enSink.push({ tokenId: t.id, text: pieces.join(' '), part: currentPart || 1, customStyle: csBlock.style.id, ...(mark ? { marker: mark } : {}), lines: [] });
        for (const cn of companionNotes) enSink.push(cn);
      }
      customEndnoteTokens.add(t.id); // הסמן (מוקצה בבניית עמודי ההערות) נספר במקור
      continue;
    }
    // footnote-mode: הפסקה כולה הופכת הערת שוליים — בגוף נשאר הסמן בלבד (מקום הפסקה = מקום העיגון).
    // נתיב זה דורש מרזב פעיל; בלי מרזב — הסגנון חוזר להיות חזותי בלבד (BRZ-15: לא מאבדים תוכן).
    if (csBlock && csBlock.style.layoutMode === 'footnote' && notesMode === 'footnotes' && settings['footnotes-enabled']) {
      const mark = counters.nextMark(csBlock.style, { part: currentPart || 1, page: null });
      if (mark) ownCounterMarks.add(String(mark));
      const fnMark = mark || markerForSettings(nextMarkerNum(noteCtx()), settings);
      const embeddedRefs = (t.parts || []).filter(p => p.kind === 'note-ref');
      const fnNotes = [{ text: flatBody, marker: fnMark, tokenId: t.id, part: currentPart || 1, customStyle: csBlock.style.id }];
      const fnBodyMarkers = [fnMark];
      const fnNoteAssigns = [{ noteIndex: 0, marker: fnMark }];
      if (embeddedRefs.length > 0) {
        const inlineAssigns = [];
        for (const p of embeddedRefs) {
          const refMark = refMarkerOf(t, p);
          inlineAssigns.push({ noteIndex: p.noteIndex, marker: refMark });
          fnNotes[0].text += ' ' + refMark;
          fnNotes.push({ text: String(t.notes[p.noteIndex] || '').replace(/\uE000/g, ' '), marker: refMark, tokenId: t.id, noteIndex: p.noteIndex, part: currentPart || 1, ...(t.noteSeries && t.noteSeries[p.noteIndex] ? { series: t.noteSeries[p.noteIndex] } : {}) });
        }
        markersByToken.set(t.id, inlineAssigns);
      }
      // הסמן בגוף מתויג (D-53) — תיבת סמן של מנוע השורות הקנוני (מקטע ב׳)
      // **מקטע ב׳:** הסמן בגוף — תיבת סמן יחידה במנוע השורות הקנוני:
      // מודד בגודל הרישום (חוזה שלב 3) — הרחבה מתועדפת בדוח ההשוואה.
      const fnWLimit = columnWidthFor({ kind: 'paragraph' }, settings);
      const fnBuilt = layoutModelBlock(blockById.get(t.blockId), {
        settings, kind: 'paragraph', widthPx: fnWLimit,
        lineHeightPx: api.lineHeightPx(null),
        runts: settings['runt-min-width-pct'],
        compactLineModel: true,
        items: [{
          id: `t-${t.id}#fnmark`, kind: 'noteMarker',
          payload: { markerText: fnMark, noteRef: `fnstyle:${t.id}` },
          constraints: { atomic: true, participates: 'inline', splittable: 'never', bindToNeighbor: true }
        }],
        measureCtx: { assetResolver: docAssets, measure: api, shapingProvider }
      });
      const fnLines = fnBuilt.view;
      const fnBlk = {
        kind: 'paragraph', tokenId: t.id, parts: t.parts, notes: fnNotes, bodyMarkers: fnBodyMarkers,
        lines: fnLines, unmatchedClosers: t.unmatchedClosers || [], part: currentPart, dh: null,
        // **S11:** הקצאת הסמן נרשמת כמו note-ref — עקביות סמנים גוף/מרזב (P1-3, D-30)
        noteAssignments: fnNoteAssigns,
        customStyle: { id: csBlock.style.id, name: csBlock.style.name, layoutMode: 'footnote', styleSpec: csBlock.style.style, counterMark: fnMark, linkedOrnaments: csBlock.style.linkedOrnaments }
      };
      for (const ln of fnBlk.lines) ln.customStyle = fnBlk.customStyle;
      customFootnoteMarkers.set(t.id, fnMark); // חשבונאות שימור תוכן: הסמן במקור
      blocks.push(fnBlk);
      continue;
    }

    // full-width-mode: המדידה ברוחב מלא (כמו H1) — לפני הפריסה, לא אחריה
    // **מקטע 1 (העברה):** פסקה בסעיף H0 (הקדמה) בפרופיל IMUD — נמדדת ברוחב
    // הטור הרחב של תבנית ההקדמה (SINGLE_W=552.3), כמו flowSection של המורשת
    // (isH0Body ⇒ SINGLE_W). עד כאן נמדדה ברוחב טור רגיל (269px) ⇒ שורות
    // הקדמה קצרות וגלישת עמודים. **היקף מוגבל לפרופיל IMUD בלבד** — קורפוס
    // ה-DP הקנוני (הנתיב הלא-IMUD) שמור על נעילת D-107 שלו ללא שינוי;
    // עקביות הרוחב שם היא הכרעה מוצרית נפרדת. הגופן של גוף ההקדמה — מקטע 2.
    const inH0Section = lastHeadingLevel === 0 && isImudProfile(settings);
    const colW = (csBlock && csBlock.style.layoutMode === 'full-width')
      ? fullWidthWidth(settings)
      : (inH0Section ? fullWidthWidth(settings) : columnWidthFor({ kind: 'paragraph' }, settings));
    // **RC-2a (i004) — מקטע 2, סגנון גוף ההקדמה:** גוף ה-h0 בגוף הספר ב-11.5pt
    // בפיץ' H0_LINE_H (SZ.h0Body — הוכח מה-PDF הישן: p43-45 גוף 11.5pt, פיץ'
    // ~15.5pt, ומילות-החלון 17.25=11.5×1.5). עד כאן זרם ההקדמה כגוף 12pt —
    // שורות ארוכות מהייחוס, פיץ' 16.1 במקום 15.5, ומילות-חלון 18pt. הסגנון
    // נבנה כאן פעם אחת (מקור יחיד) וזורם: מדידה (baseStyle), פיץ' (lineHeightPx),
    // מילת-חלון (winSizePt), ורינדור (ln.sizePt — נקרא ב-line-font.js S6.3).
    // **Iteration-006 (RC-M2 — גופן גוף ההקדמה = גופן הגוף, כמו הייחוס):**
    // עד כאן הוזרם גם הגופן מ-heading-0-body-font (ברירת המחדל מהמקור:
    // f-h0-body='Frank Ruhl Libre') — הן למדידת הרצות והן ל-ln.font. הייחוס
    // מכריע שהמקור לא מימש הגדרה זו בפלט: 9 מילים מגוף ההקדמה ב-PDF הישן
    // (p43, ToraBook@11.5 — אותו גופן מוטמע כמו גוף הספר) נמדדו מול שני
    // המועמדים: Guttman Rashi סטייה כוללת 0.03pt (התאמה מדויקת פר-מילה —
    // 'לדיני' 19.83=19.83, 'הוצאה' 25.27=25.27, 'רשויות' 26.56=26.56),
    // Frank Ruhl Libre סטייה 8.58pt. בנתיב המאוחד הפער יצר מדידה≠רינדור:
    // הרצות נמדדו ב-FRL (בלי גופן רשום באפליקציה החיה ⇒ קירוב טבלה, רחב
    // ב-18–42%) בעוד המילים רונדרו במחסנית הגוף (Guttman) — רווחי דיו
    // 4–15px בשפה הימנית של 19 שורות הקדמה (אודיט חי p42/p411). הקביעה
    // כאן: גוף ההקדמה בגופן הגוף — ההיבט היחיד שהמקור מימש מ-f-h0-body
    // הוא הגודל (11.5pt).
    const h0BodySizePt = Number(settings['heading-0-body-size-pt']) || 11.5;
    const h0FontSetting = String(settings['heading-0-body-font'] || '').trim();
    // **D-173:** ברירת המחדל 'Frank Ruhl Libre' משמרת את גופן הגוף כמו הייחוס (RC-M2);
    // שינוי מפורש לכל גופן אחר מופעל במדידה וברינדור של גוף ההקדמה.
    const h0BodyFamily = (inH0Section && h0FontSetting && h0FontSetting !== 'Frank Ruhl Libre' && h0FontSetting !== settings['body-font'])
      ? h0FontSetting : null;
    // סגנון מותאם עם גופן או גודל משלו: הפסקה נמדדת ונשברת בהם
    const csFace = !inH0Section && csBlock ? styleFace(csBlock.style.style, Number(settings['body-font-size-pt']) || 12) : null;
    const paraPt = inH0Section ? h0BodySizePt : csFace ? csFace.sizePt : settings['body-font-size-pt'];
    const h0BaseStyle = csFace
      ? baseStyleOf({ ...settings, 'body-font-size-pt': csFace.sizePt, ...(csFace.family ? { 'body-font': csFace.family } : {}) }, 'paragraph')
      : inH0Section
      ? baseStyleOf({ ...settings, 'body-font-size-pt': h0BodySizePt, ...(h0BodyFamily ? { 'body-font': h0BodyFamily } : {}) }, 'paragraph')
      : null;
    const paraLineHeightPx = inH0Section ? api.lineHeightPx(h0BodySizePt) : csFace && csFace.sizePt !== settings['body-font-size-pt'] ? api.lineHeightPx(csFace.sizePt) : api.lineHeightPx(null);
    const customFactorById = new Map(csInlineSpans.map(s => [s.styleId, s.factor]));
    let csInfo = null; // **S11:** סגנון הבלוק שיוצמד לשורות ולבלוק (מדלג על ערכי איטרציות קודמות)

    // **שלב 4 מקטע ב׳:** הקצאת סמנים לפי זהות העוגן (noteRef) — סדר
    // החלקים = סדר פריטי הסמן של המודל; הסמן זורם למנוע כ-markerText
    // על פריט הסמן של המודל — הזהות והעוגן מן המקור (D-30/D-41).
    const notesByRef = new Map();
    const markerItems = mBlk ? (mBlk.items || []).filter(i => i.kind === 'noteMarker') : [];
    let markerItemIdx = 0;
    const inlineNoteMode = notesMode === 'inline' || (!settings['footnotes-enabled'] && notesMode !== 'endnotes');
    for (const p of t.parts) {
      if (p.kind !== 'note-ref') continue;
      const noteRaw = t.notes[p.noteIndex];
      const csMark = (p._csStyle && p._csStyle.counter && p._csStyle.counter.enabled)
        ? counters.nextMark(p._csStyle, { part: currentPart || 1, page: null })
        : null;
      if (csMark) ownCounterMarks.add(String(csMark));
      const marker = csMark || refMarkerOf(t, p);
      noteAssignments.push({ noteIndex: p.noteIndex, marker });
      const mItem = markerItems[markerItemIdx++];
      if (mItem && mItem.payload && mItem.payload.noteRef) {
        notesByRef.set(mItem.payload.noteRef, inlineNoteMode
          ? { marker, inlineText: noteRaw } // placeholder אטומי בגוף (D-30) — סונזז בגשר
          : { marker }); // רק הסמן בגוף; הטקסט זורם למקום ההצגה
      }
      if (!inlineNoteMode) {
        const noteRec = makeNoteRecord(
          {
            text: String(noteRaw).replace(/\uE000/g, ' '), marker, tokenId: t.id,
            noteIndex: p.noteIndex, part: currentPart || 1,
            ...(p._csStyle ? { customStyle: p._csStyle.id } : {}),
            ...(t.noteSeries && t.noteSeries[p.noteIndex] ? { series: t.noteSeries[p.noteIndex] } : {})
          },
          {
            kind: notesMode === 'endnotes' ? NOTE_KINDS.ENDNOTE : NOTE_KINDS.FOOTNOTE,
            numberingScope: resetPolicy,
            splitPolicy: settings['long-footnote-policy'] || null,
            continuationPolicy: settings['long-footnote-policy'] || null
          }
        );
        if (notesMode !== 'endnotes') stampNoteMetrics(noteRec, settings, measureWithImpl);
        notes.push(noteRec);
        bodyMarkers.push(marker);
        if (chapterNotes) pendingChapterNotes.push({ tokenId: t.id, noteIndex: p.noteIndex, text: noteRec.text, part: currentPart || 1, marker, fromInline: true });
      }
    }
    markersByToken.set(t.id, noteAssignments);

    // **שלב 4 מקטע ב׳ (הוראה §10) + D-182 + D-173:** מילה ראשונה (drop / inline / bold,
    // 1–2 מילים) ודיבור-המתחיל (dh-auto-detect) — עוברים דרך שכבות ה-inline הקנוניות
    // לפני המדידה (מדידה = דיו). ברירת המחדל (drop, length=1, dh=false) זהה-ביטים.
    const fwMode = String(settings['first-word-mode'] || '');
    const fwLen = Math.min(2, Math.max(1, Number(settings['first-word-length']) || 1));
    const imudWin = isImudProfile(settings) && fwMode === 'drop';
    const fwInlineOrBold = (fwMode === 'inline' || fwMode === 'bold');
    let winSpec = null;
    let winCountMin = 0; // D-160: >0 ⇒ החלון מותנה בספירת השורות בפועל (בלי חלון)
    let fwInlineSpan = null;
    let fwInlineCountMin = 0;
    if (imudWin || fwInlineOrBold) {
      const flatPara = flatTextOf(mBlk);
      const rawFlat = String((flatPara && flatPara.flat) || '');
      const txt = rawFlat.trim();
      const minLines = Math.max(1, Number(settings['first-word-threshold-lines']) || 4);
      const firstWordsList = txt.split(/\s+/).filter(Boolean).slice(0, fwLen);
      const firstWord = firstWordsList.join(' ');
      const startsWithParen = txt.startsWith('(');
      const firstHasNote = !!(mBlk.items && mBlk.items[0] && mBlk.items[0].kind === 'noteMarker')
        || firstWord.includes(String(settings['fn-delim-open'] || '['));
      const bodySzForWin = paraPt;
      const estW = txt ? api.measureTextWidth(txt, bodySzForWin) : 0;
      const ratio = colW > 0 ? estW / colW : 0;
      const maxLen = fwLen > 1 ? 48 : 24;
      const winOk = Boolean(txt && firstWord && !startsWithParen && !firstHasNote && firstWord.length <= maxLen);
      if (imudWin) {
        const winSure = winOk && ratio > (minLines - 1) * WIN_SURE_FACTOR;
        const winBorder = winOk && !winSure && ratio > minLines - 2;
        if (winSure || winBorder) {
          const winFam = settings['first-word-font'] || null;
          const MeasureAPICls = require('../typography/measure-api').MeasureAPI;
          const wApi = (winFam && MeasureAPICls.forFamily(winFam, settings)) || api;
          const winSizePt = bodySzForWin * (Number(settings['first-word-size-em']) || 1.5);
          const wW = wApi.measureTextWidth(firstWord, winSizePt)
            + wApi.measureTextWidth(' ', winSizePt) + 0.5; // D-92: רווח החלון + ביטחון
          if (wW < colW * 0.5) winSpec = { widthPx: wW, ...(fwLen > 1 ? { count: fwLen } : {}) };
          if (winSpec && winBorder) winCountMin = minLines; // D-160: ספירה מדויקת לפני ההחלטה
        }
      } else if (fwInlineOrBold && winOk) {
        // **D-182 (E-07-FWMODES):** חישוב טווח התווים של 1–2 המילים הראשונות ב-flat
        const reW = /\S+/g;
        let mW, seenW = 0, fwFrom = 0, fwTo = 0;
        while ((mW = reW.exec(rawFlat)) && seenW < fwLen) {
          if (seenW === 0) fwFrom = mW.index;
          fwTo = mW.index + mW[0].length;
          seenW++;
        }
        if (fwTo > fwFrom) {
          const fwFam = String(settings['first-word-font'] || '').trim() || null;
          const fwColor = (settings['first-word-color'] && settings['first-word-color'] !== '#000000')
            ? settings['first-word-color'] : null;
          const fwFactor = fwMode === 'inline' ? (Number(settings['first-word-size-em']) || 1.5) : 1;
          fwInlineSpan = {
            from: fwFrom, to: fwTo,
            fontFamily: fwFam, color: fwColor,
            advanceFactor: fwFactor,
            bold: fwMode === 'bold'
          };
          fwInlineCountMin = minLines;
        }
      }
    }
    // הזחת שורה ראשונה: אותו אילוץ רוחב של חלון הפתיחה, על שורה אחת ובלי להוציא מילה.
    // חל על כל פסקה, גם קצרה (אין סף שורות).
    if (fwMode === 'indent') {
      const sz = paraPt;
      const px = (Number(settings['first-line-indent-em']) || 1) * sz * 96 / 72;
      winSpec = { widthPx: Math.min(px, colW * 0.5), indent: true };
    }
    // למספר של סגנון מותאם נשמר מקום בתחילת השורה הראשונה (הוא מצויר ב-materialize)
    if (csBlock && csBlock.style.counter && csBlock.style.counter.enabled && ['regular', 'new-location'].includes(csBlock.style.layoutMode)) {
      winSpec = { widthPx: api.measureTextWidth('00. ', paraPt), indent: true }; winCountMin = 0; fwInlineSpan = null;
    }
    // **D-173 (dh-auto-detect / dh-font / dh-color):** הצמדת שכבת דיבור-המתחיל
    // לטווח [0..dhEnd) לפני המדידה — מדידה = דיו ב-table וב-shaped כאחד.
    let dhInlineSpan = null;
    const dhExtra = (from, to, flat) => ({
      bold: settings['dh-bold'] === true,
      ...(Number(settings['dh-gap-em']) > 0 ? { gapEm: Number(settings['dh-gap-em']) } : {}),
      dh: { text: flat.slice(from, to).trim() }
    });
    let dhMarkedSpans = null;
    if (dh && dh.spans) {
      dhMarkedSpans = dh.spans.map((s) => ({
        from: s.from, to: s.to, fontFamily: String(dh.font || '').trim() || null,
        color: (dh.color && dh.color !== '#000000') ? dh.color : null, advanceFactor: 1,
        ...dhExtra(s.from, s.to, flatBody)
      }));
    } else if (dh && dh.dh) {
      const flatParaDh = flatTextOf(mBlk);
      const rawDh = String((flatParaDh && flatParaDh.flat) || '');
      const idxDh = rawDh.indexOf(dh.dh);
      if (idxDh >= 0) {
        dhInlineSpan = {
          from: idxDh, to: idxDh + dh.dh.length,
          fontFamily: String(dh.font || '').trim() || null,
          color: (dh.color && dh.color !== '#000000') ? dh.color : null,
          advanceFactor: 1,
          ...dhExtra(idxDh, idxDh + dh.dh.length, rawDh)
        };
      }
    }
    const inlineRanges = [
      ...(dhMarkedSpans || (dhInlineSpan ? [dhInlineSpan] : [])),
      ...inlineStyleRanges(mBlk && mBlk._strippedInlineCustomSpans, (spec) => inlineSizeFactor(spec, settings['body-font-size-pt']))
    ];
    const baseInlineStyles = inlineRanges.length ? inlineRanges : null;
    const applyBlockFamilies = (blkIn, extraStyles) => {
      const b1 = extraStyles && extraStyles.length ? withInlineRangeFamily(blkIn, extraStyles) : blkIn;
      return withParenFamily(b1, settings);
    };
    // **D-08 (F-4):** משפחת הסוגריים מפוצלת לריצות לפני המדידה (עותק; ריק ⇒ אותו בלוק).
    const paraSpec = {
      settings, kind: 'paragraph', widthPx: colW,
      lineHeightPx: paraLineHeightPx,
      ...(h0BaseStyle ? { baseStyle: h0BaseStyle, parenContextSizePt: paraPt } : {}),
      runts: settings['runt-min-width-pct'],
      notesByRef, customStyles,
      ...(baseInlineStyles ? { inlineStyles: baseInlineStyles } : {}),
      compactLineModel: true,
      measureCtx: { assetResolver: docAssets, measure: api, shapingProvider }
    };
    // **מילוי השורה האחרונה** (כבוי כברירת מחדל): סף השורות של חלון הפתיחה נספר תמיד בלי המילוי,
    // והמילוי אינו מוריד פסקה עם חלון אל מתחת לסף. כך ההחלטה אם יש חלון נשארת כפי שהיא.
    const withFill = (minLines) => (lastLineFill ? { lastLineFill: { ...lastLineFill, minLines } } : {});
    const fwMinLines = Math.max(1, Number(settings['first-word-threshold-lines']) || 4);
    let built;
    if (winSpec && winCountMin > 0) {
      // **D-160:** פסקה גבולית — עימוד בלי חלון; פחות מ-minLines שורות ⇒ זה
      // העימוד הסופי (אין חלון); אחרת עימוד מחדש עם החלון.
      const plainBlk = applyBlockFamilies(mBlk, baseInlineStyles);
      const plain = layoutModelBlock(plainBlk, paraSpec);
      const plainLines = (plain.view || []).length;
      built = plainLines >= winCountMin
        ? layoutModelBlock(plainBlk, { ...paraSpec, window: winSpec, ...withFill(fwMinLines) })
        : (lastLineFill ? layoutModelBlock(plainBlk, { ...paraSpec, ...withFill(1) }) : plain);
    } else if (fwInlineSpan) {
      // **D-182 (E-07-FWMODES):** בדיקת סף השורות בפועל (D-160) ואז מדידה עם
      // first-word-mode='inline'|'bold' (מדידה = דיו).
      const plainBlk = applyBlockFamilies(mBlk, baseInlineStyles);
      const plain = layoutModelBlock(plainBlk, paraSpec);
      const plainLines = (plain.view || []).length;
      if (plainLines >= fwInlineCountMin) {
        const allInline = baseInlineStyles ? [fwInlineSpan, ...baseInlineStyles] : [fwInlineSpan];
        built = layoutModelBlock(applyBlockFamilies(mBlk, allInline), { ...paraSpec, inlineStyles: allInline, ...withFill(fwMinLines) });
      } else {
        built = lastLineFill ? layoutModelBlock(plainBlk, { ...paraSpec, ...withFill(1) }) : plain;
      }
    } else {
      built = layoutModelBlock(applyBlockFamilies(mBlk, baseInlineStyles), { ...paraSpec, ...(winSpec ? { window: winSpec } : {}), ...withFill(winSpec && !winSpec.indent ? fwMinLines : 1) });
    }
    const lines = built.view;
    // **RC-2a (i004):** התצוגה נושאת את גודל/גופן גוף ההקדמה — line-font.js
    // (S6.3) קורא ln.sizePt/ln.font בהקרנת PDF וב-DOM כאחד; בלי זה נפלו
    // ל-body-font-size-pt/body-font (12pt גוף הספר) בניגוד למדידה.
    if (inH0Section) {
      for (const ln of lines) {
        ln.sizePt = h0BodySizePt;
        if (h0BodyFamily) ln.font = h0BodyFamily;
      }
    }
    if (csFace) for (const ln of lines) { ln.sizePt = csFace.sizePt; if (csFace.family) ln.font = csFace.family; }
    for (const d of (built.diagnostics || [])) {
      ledger.create('line-engine', `para:${t.id}`, null, d, 'measure');
    }
    // **S11:** הסגנון ברמת הבלוק על הפסקה (לא-footnote): דגלי פריסה + מונה + עיטורים מקושרים
    if (csBlock && csBlock.style.layoutMode !== 'footnote' && csBlock.style.layoutMode !== 'endnote') {
      const counterMark = counters.nextMark(csBlock.style, { part: currentPart || 1, page: null });
      csInfo = {
        id: csBlock.style.id, name: csBlock.style.name, layoutMode: csBlock.style.layoutMode,
        styleSpec: csBlock.style.style, counterMark, linkedOrnaments: csBlock.style.linkedOrnaments,
        ...(csBlock.style.infoBox ? { infoBox: csBlock.style.infoBox } : {})
      };
      const ORN_PAD_PX = 18; // הזמנת גובה לעיטור מקושר — דפוס h2Orn (F-08): גיאומטריה מוזמנת בזמן אמת
      if (csInfo.linkedOrnaments && csInfo.linkedOrnaments.top && lines.length) {
        lines[0].heightPx = (lines[0].heightPx || 0) + ORN_PAD_PX;
        lines[0].csOrnPadTop = ORN_PAD_PX;
      }
      if (csInfo.linkedOrnaments && csInfo.linkedOrnaments.bottom && lines.length) {
        const lastLn = lines[lines.length - 1];
        lastLn.heightPx = (lastLn.heightPx || 0) + ORN_PAD_PX;
        lastLn.csOrnPadBottom = ORN_PAD_PX;
      }
      for (const ln of lines) ln.customStyle = csInfo;
      // המונה מוצג בשורה הראשונה של הבלוק (הפס של full-width מטופל ברנדרר מהמידע על הפס)
      if (csInfo.counterMark && lines.length) lines[0].csCounterMark = csInfo.counterMark;
    }
    const blk = {
      kind: 'paragraph', tokenId: t.id, parts: t.parts, notes, bodyMarkers, lines,
      unmatchedClosers: t.unmatchedClosers || [], part: currentPart, dh,
      noteAssignments,
      customStyle: csInfo
    };
    if (blk.customStyle) {
      blk.fullWidth = blk.customStyle.layoutMode === 'full-width';
      blk.forcePageBreakBefore = blk.customStyle.layoutMode === 'new-location';
      blk.asSideNote = blk.customStyle.layoutMode === 'side-note';
      // **שלב 6 פרוסה 2 (§11 — פריט הרחבה):** תיבת מידע בשוליים — אותו דפוס
      // דגלים (D-09) כמו side-note; הגאומטריה המוגדרת של התיבה (רוחב/ריפוד/
      // מסגרת) נגזרת כאן פעם אחת וזורמת לחוזה (registry) ולמקצה העוגן.
      blk.asInfoBox = blk.customStyle.layoutMode === 'info-box';
      if (blk.asInfoBox) {
        const ib = blk.customStyle.infoBox || {};
        const bodyPx = (Number(settings['body-font-size-pt']) || 14) * (96 / 72);
        const maxW = settings._sideNoteColWidthPx || 84;
        // **D-14:** גודל הסגנון — מוחלט או יחסי (sizeDeltaPt מעל גודל הגוף)
        const specSize = blk.customStyle.styleSpec || {};
        const stylePt = Number(specSize.fontSizePt) > 0
          ? Number(specSize.fontSizePt)
          : (Number.isFinite(Number(specSize.sizeDeltaPt)) && Number(specSize.sizeDeltaPt) !== 0
            ? Math.max(6, (Number(settings['body-font-size-pt']) || 14) + Number(specSize.sizeDeltaPt))
            : null);
        blk.infoBoxSpec = {
          widthPx: Math.max(24, Math.min(Math.round((Number(ib.widthEm) || 4.5) * bodyPx), maxW)),
          padPx: Math.max(0, Math.round((ib.padEm != null ? Number(ib.padEm) : 0.3) * bodyPx)),
          borderPx: (blk.customStyle.styleSpec && blk.customStyle.styleSpec.border) ? 1 : 0,
          ...(stylePt ? { sizePt: stylePt } : {}) // גודל הגוף של התיבה מהסגנון — אותו מדד החותמת
        };
      }
    }
    const fwRes = applyDropWord(blk, settings, api);
    if (fwRes.applied) fwCount++;
    blocks.push(blk);
    // **D-144 (B-06 RSS):** בספרים ארוכים כל מילה נושאת item.id ייחודי ולכן _itemMeasureCache
    // מגיע ל-65,536 רשומות (~120MB) ללא פגיעות; איפוס תקופתי כל 256 בלוקים מונע צמיחת שיא.
    if ((blocks.length & 255) === 0 && itemCacheStats().entries >= 8192) {
      clearItemMeasureCache();
    }
  }
  if (chapterNotes) flushChapterNotes(); // הערות הפרק האחרון

  // תבנית ההחלטה המאוחדת של כותרות (D-09) — לפני ה‑DP; ה‑DP קורא דגלים בלבד
  applyHeadingModes(blocks, settings);
  // **D-144 (B-06 RSS):** שחרור מטמוני ה-shaping (ShapedRun של כל הפסקאות + מטמון המילים)
  // מיד בתום שלב המדידה — לפני dp-planner ו-buildPageModel — תוך שימור צילום הסטטיסטיקות לדיווח.
  const finalShapedStats = shapingProvider ? shapingProvider.stats() : null;
  if (shapingProvider && typeof shapingProvider.releaseCaches === 'function') {
    shapingProvider.releaseCaches();
  }
  shapingProvider = null;
  blockById.clear();
  if (itemCacheStats().entries >= 8192) {
    clearItemMeasureCache();
  }
  eventLog.emit('measure', 'cp2-measured', { blocks: blocks.length, cache: api.cacheStats(), firstWordDecorated: fwCount, parenScale });
  prog('measure', 25, 'מדידה ושבירת שורות', { blocks: blocks.length });

  // **S1-ח (gap-Gold-V21):** עוקב צילומי-מצב — opt-in בלבד (settings['audit-stage-snapshots']).
  // טהור: קריאה בלבד; הוכחת no-op בבדיקה (hash זהה עם/בלי). ראה src/audit/stage-snapshots.js.
  const { createSnapshotTracker } = require('../../audit/stage-snapshots');
  const snapTracker = settings['audit-stage-snapshots'] === true ? createSnapshotTracker() : null;

  // ---- CP3: page plan (DP) + protections + retreat loop ----
  // **פרוסה 2 (§2.7):** רשם ה-trace — opt-in (env.plannerTrace או settings._plannerTrace);
  // כבוי בברירת המחדל. הספירות תמיד זמינות (stats) גם כשהרשומות כבויות.
  const plannerTrace = (env && env.plannerTrace) || createTraceRecorder({ enabled: settings['_plannerTrace'] === true });
  const planned = planPages(blocks, settings, eventLog, ledger, { measure: measureWithImpl, onProgress, trace: plannerTrace });
  let { pages } = planned;
  prog('page-plan', 70, 'הפריסה הושלמה', { totalPages: pages.length, pageIndex: pages.length });

  // **S67 (R2-M4 — סגירת no-op):** מדיניות איפוס פר-עמוד — הסמנים הוקצו בפענוח
  // (בטרם נודעו העמודים), ולכן מחדש-מספור לפי עמוד ההופעה הראשון מתבצע כאן,
  // אחרי התכנון ולפני כל צילום-מצב/עיטור/מדידה של CP4. הסמנים רק מתקצרים
  // (מספר פר-עמוד ≤ הרציף) ⇒ אין סיכון עטיפה מחדש. ברירת המחדל (section) —
  // המעבר אינו פועל כלל; במצב endnotes אין מרזב פר-עמוד ואין טעם באיפוס.
  if (resetPolicy === 'page' && notesMode === 'footnotes') {
    const customMarks = ownCounterMarks;
    const { renumbered, skipped } = require('../notes/markers').renumberPageScopedMarkers(pages, {
      markerStyle, secondStyle: settings['fn2-marker-style'], markerSeparator: settings['note-num-separator'] != null ? settings['note-num-separator']
        : (settings._imudRaw && settings._imudRaw['note-num-separator'] != null ? settings._imudRaw['note-num-separator'] : '.'), markersByToken, customFootnoteMarkers, customMarks, blocks, eventLog,
    });
    if (renumbered > 0) {
      eventLog.emit('notes', 'fn-reset-page-applied', { renumbered, skipped: skipped || null });
    }
  }

  if (snapTracker) {
    snapTracker.capture(pages, 'cp3-dp', 'page-plan');
    eventLog.emit('page-plan', 'stage-snapshot-captured', { checkpoint: 'cp3-dp', pageCount: pages.length });
  }

  // **S8 — עמודי שער + עמודים מותאמים (PT-01/02/03/09):** הכנסה מבנית
  // מיד אחרי ה‑DP ולפני צילום ה‑hash של CP4 — השערים חלק מהבסיס שנמדד
  // (לא ״תוספת מאוחרת״ שמזיזה אינדקסים מתחת להוכחת הניטרליות).
  {
    const { insertShaarPages } = require('../decoration/shaar-pages');
    const { parseCustomPageTypes } = require('../decoration/custom-pages');
    let customDefs = [];
    if (settings._customPages) {
      const parsed = parseCustomPageTypes(settings._customPages);
      customDefs = parsed.pages;
      for (const err of parsed.errors) {
        const rec = ledger.create('settings-verification', 'custom-pages', null, { error: err }, 'decorations');
        ledger.transition(rec.issue_id, 'persists', 'decorations', `custom page def rejected: ${err}`);
      }
    }
    const shaarResult = insertShaarPages(pages, blocks, settings, customDefs);
    pages = shaarResult.pages;
    eventLog.emit('page-plan', 'shaar-pages-inserted', {
      inserted: shaarResult.inserted.map(x => x.why),
      custom: shaarResult.customPlaced.length
    });
  }

  // **P1-1 (connection of dead mechanisms):** end-of-part modes + AutoQuality
  // are activated from the pipeline: balance-chapter-end is applied on the last page
  // of each section; AQ is activated when aq-enabled.
  // **S8:** עמודי שער/מותאמים הם chapterOpening אך אינם ״סוף פרק״ — הם מפנים
  // אל העמוד שלפניהם (עמוד התוכן האחרון של החלק), והם עצמם לא מטופלים.
  {
    const isStructural = (p) => Boolean(p.isShaar) || p.type === 'custom';
    const endsAt = new Set();
    for (let i = 0; i < pages.length; i++) {
      if (pages[i].chapterOpening && i > 0) {
        // גבול פרק מצביע אחורה על העמוד האחרון שאינו מבני (מדלג על שערים/מותאמים)
        for (let j = i - 1; j >= 0; j--) { if (!isStructural(pages[j])) { endsAt.add(j); break; } }
      }
    }
    for (let j = pages.length - 1; j >= 0; j--) { if (!isStructural(pages[j])) { endsAt.add(j); break; } }
    for (const pi of [...endsAt].sort((a, b) => a - b)) {
      applyChapterEndMode(pages[pi], settings['balance-chapter-end'], settings, eventLog);
    }
    // **S72 (שיפור 3 — סדר החלה נכון):** יישור תחתיות הטורים אחרי שכל
    // הזזות השורות הסתיימו (planPages+retreat ← שערים ← chapter-end
    // ‏[איזון/כיסוי]) ולפני הכל — AQ האופציונלי (מילוי עד התחתית),
    // תוכן-העניינים, פאס העיטורים וה-hash: המתיחה היא הגיאומטריה הסופית
    // ואסור ששלב מאוחר יותר יזיז שורות מתחתיה. עמודי סוף-פרק במצב
    // natural מדולגים (K-4 — הוראת המשתמש המפורשת היא על הברירה הרגילה).
    const naturalEnds = settings['balance-chapter-end'] === 'natural'
      ? new Set([...endsAt].map((pi) => pages[pi])) : null;
    const alignInfo = alignColumnBottoms(pages, settings, eventLog, { skipPages: naturalEnds });
    eventLog.emit('balance', 'bottom-align-pass', { aligned: alignInfo.aligned, skipped: alignInfo.skipped });
    if (settings['aq-enabled']) autoQualityPass(pages, settings, eventLog);
  }

  // **S9 — עמודי תוכן־העניינים (REQ-HDR-05):** הכנסה מבנית לפני צילום ה‑hash של CP4
  // (כמו שערי S8) — העמודים חלק מהבסיס שנמדד; תקציב איטרציה מונע תליה (F: TOC hanging).
  let tocPagesAll = [];
  let bookIndex = null;
  let indexHeadings = [];
  let tocInsertInfo = { inserted: 0, at: 0 };
  {
    const {
      buildTocModel, numberRows, buildTocPages, insertTocPages
    } = require('../decoration/toc-builder');
    const pageLinesEarly = (pg) => [
      ...(pg.spanning ? pg.spanning.lines : []),
      ...pg.columns.flatMap(c => c)
    ];
    const firstPageByToken = new Map(); // tokenId -> עצם העמוד (עוגן למיפוי סופי)
    for (const pg of pages) {
      for (const ln of pageLinesEarly(pg)) {
        const tok = ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId);
        if (tok != null && !firstPageByToken.has(tok)) firstPageByToken.set(tok, pg);
      }
      // **Iteration-003:** h1 שנצרך לשער-משנה — עמוד השער הוא מקום הופעתו
      // (בלי זה שורות ה-TOC של החלקים נעלמו אחרי צריכת הכותרת).
      for (const tok of (pg._consumedH1Tokens || [])) {
        if (!firstPageByToken.has(tok)) firstPageByToken.set(tok, pg);
      }
    }
    const headingsAll = [];
    for (const b of blocks) {
      if (b.kind !== 'heading') continue;
      const pageRef = firstPageByToken.has(b.tokenId) ? firstPageByToken.get(b.tokenId) : null;
      if (!pageRef) continue;
      headingsAll.push({
        level: b.level,
        text: b.lines.map(l => l.words.join(' ')).join(' ').trim(),
        tokenId: b.tokenId, pageRef,
      });
    }
    // כותרות של אותו עמוד: לפי סדרן בספר (השוואת המזהים כטקסט שמה את t10 לפני t9)
    const orderOf = new Map(headingsAll.map((h, i) => [h, i]));
    headingsAll.sort((a, b) => (a.pageRef.index - b.pageRef.index) || (orderOf.get(a) - orderOf.get(b)));

    indexHeadings = headingsAll;

    const measureToc = (t, sz) => api.measureTextWidth(t, sz);
    const lineHToc = (sz) => api.lineHeightPx(sz);
    // **Iteration-003 (מדידה=רינדור) + B-02 (MEASUREAPI-01):** מודד לפי משפחה רשומה
    // דרך רישום המדידה פר-typeset — מופע MeasureAPI אחד למשפחה (במקום יצירה לכל מדידה).
    const { registeredFonts: registeredFontsToc } = require('../typography/measure-api');
    const famMeasureCache = new Map();
    const measureOfFamilyToc = (fam) => {
      if (!fam || !registeredFontsToc.has(fam)) return null;
      let fn = famMeasureCache.get(fam);
      if (!fn) {
        const m = measureFor(fam, 'font-metrics');
        fn = (t, sz) => m.measureTextWidth(t, sz);
        famMeasureCache.set(fam, fn);
      }
      return fn;
    };
    // **D-107 (9b.2):** תוכן כללי — רמות 1–6; תוכן מפורט — רמות 2–6; רמה 7 מוסתרת
    // בשניהם; שניהם פעילים בברירת המחדל. הסינון הקודם (כללי ≤2, מפורט = הכול)
    // סתר את החלטת המשתמש — במקומו טווח מפורש לכל תוכן; דגלי toc-level-N-show
    // נותרים הסינון העדין מעל הטווח (ברירת המחדל הנגזרת מהייבוא: [1..6]/[2..6]).
    // **Iteration-003 (legacy parity):** כותרות התוכן כמו במקור; מספור סידורי
    // לשורות — כבוי (המקור מציג תווית גימטריה בלבד; המפתחות הכלליים
    // general/detailed-toc-count-numbering פירושם מניית עמודי התוכן בפוליו —
    // לא מספרי שורות. נצרך ב-legacy-settings-map ל-count-toc-pages).
    const { buildStyledToc } = require('../decoration/toc-styles');
    const styledIo = { measureOf: (fam) => (fam && registeredFontsToc.has(fam) ? measureFor(fam, 'font-metrics') : { measureTextWidth: (t, s, l) => api.measureTextWidth(t, s, l || 0) }), ledger, eventLog };
    const tocStyleOf = (k) => (settings[`toc-${k}-style`] && settings[`toc-${k}-style`] !== 'classic' ? settings[`toc-${k}-style`] : null);
    if (settings['toc-general-enabled'] !== false && tocStyleOf('general')) {
      tocPagesAll = tocPagesAll.concat(buildStyledToc(headingsAll.filter((h) => h.level >= 1 && h.level <= 6), tocStyleOf('general'), 'toc-general', 'תוכן העניינים', settings, styledIo).pages);
    } else if (settings['toc-general-enabled'] !== false) {
      const model = buildTocModel(headingsAll.filter(h => h.level >= 1 && h.level <= 6), settings);
      const imudTocProf = isImudProfile(settings);
      numberRows(model.rows, imudTocProf ? (settings['toc-count-row-numbers'] === true) : (settings['general-toc-count-numbering'] !== false));
      const built = buildTocPages(model, 'toc-general', imudTocProf ? 'תוכן עניינים כללי' : 'תוכן העניינים', settings, measureToc, lineHToc, { ledger, eventLog, measureOfFamily: measureOfFamilyToc });
      tocPagesAll = tocPagesAll.concat(built.pages);
    }
    if (settings['toc-extended-enabled'] === true && !chapterCtx) {
      const { summaryKeys, readSummaries } = require('../decoration/toc-summaries');
      const simanim = tokens.filter((t) => t.type === 'heading' && t.level === 2), keys = summaryKeys(simanim.map((t) => t.text)), saved = readSummaries(settings);
      const textOf = new Map(simanim.map((t, i) => [t.id, saved[keys[i]] ? String(saved[keys[i]].text || '') : '']));
      tocPagesAll = tocPagesAll.concat(buildStyledToc(headingsAll.filter((h) => h.level === 1 || h.level === 2).map((h) => ({ ...h, summary: textOf.get(h.tokenId) || '' })), 'summary', 'toc-general', 'תוכן העניינים המורחב', settings, styledIo).pages);
    }
    if (settings['toc-detail-enabled'] !== false && tocStyleOf('detail')) {
      tocPagesAll = tocPagesAll.concat(buildStyledToc(headingsAll.filter((h) => h.level >= 2 && h.level <= 6), tocStyleOf('detail'), 'toc-detail', 'תוכן העניינים המפורט', settings, styledIo).pages);
    } else if (settings['toc-detail-enabled'] !== false) {
      const model = buildTocModel(headingsAll.filter(h => h.level >= 2 && h.level <= 6), settings);
      const imudTocProf2 = isImudProfile(settings);
      numberRows(model.rows, imudTocProf2 ? (settings['toc-count-row-numbers'] === true) : (settings['detailed-toc-count-numbering'] !== false));
      const built = buildTocPages(model, 'toc-detail', imudTocProf2 ? 'תוכן עניינים מפורט' : 'תוכן העניינים המפורט', settings, measureToc, lineHToc, { ledger, eventLog, measureOfFamily: measureOfFamilyToc });
      tocPagesAll = tocPagesAll.concat(built.pages);
    }
    if (tocPagesAll.length) {
      const res = insertTocPages(pages, tocPagesAll, settings, { ledger, eventLog });
      pages = res.pages;
      tocInsertInfo = { inserted: res.inserted, at: res.at };
      eventLog.emit('toc', 'toc-pages-inserted', { ...tocInsertInfo, total: tocPagesAll.length });
    }
    prog('toc', 78, 'תוכן העניינים', { totalPages: pages.length, tocPages: tocPagesAll.length });
  }

  // **S1-ח:** צילום cp3-structural — בסיס הוכחת הניטרליות של CP4 (cp4BodyBefore נלקח מיד).
  if (snapTracker) {
    snapTracker.capture(pages, 'cp3-structural', 'toc');
    eventLog.emit('toc', 'stage-snapshot-captured', { checkpoint: 'cp3-structural', pageCount: pages.length });
  }

  // ---- CP4: decorations pass — geometry-neutral (invariant T1; D-47) ----
  const cp4PageCount = pages.length;
  const cp4BodyBefore = bodyGeometryHash(pages);

  // S7.1.2: הערות צד — עיגון לפסקה, cascade, מיכל 20px, מעבר לעמוד הבא
  // **שלב 6 פרוסה 2 (§8):** המקצה האנכי המשותף מהחותמות + trace של החלטות
  // (רשם שלב 5 — אותו רשם של ה-Planner; ספירות תמיד זמינות).
  const { placeSideNotes, verifyH7Conversion } = require('../layout/side-notes');
  for (const pg of pages) pg.isRecto = pg.index % 2 === 0;
  const sideNotePlacement = placeSideNotes(pages, settings, measureWithImpl, { ledger, eventLog, trace: plannerTrace, measure: api });

  // **S8 — פאס העיטורים (L5):** כל העיטורים overlay-rects על העמודים;
  // אסור לגעת בשורות (invariant T1 — מוכח מיד לאחר מכן ב‑bodyGeometryHash).
  // סוגר: REQ-ORN-01..04 + אודיט ornament-* במייצרים אמיתיים.
  const { planPageOrnaments } = require('../decoration/ornament-plan');
  const ornamentPass = planPageOrnaments(pages, settings, measureWithImpl, { ledger, eventLog, measure: api });

  // S7.1.1: עמודי הערות per-part — טוקנים גלויים + inline-refs (endnotes mode)
  settings._endnoteTitleByPart = endnoteTitleByPart;
  settings._endnoteColCapPx = regTpl.contentBox.height;
  const endnoteBlocks = [...endnoteTokens];
  // מספור הערות שמתחיל מחדש בכל פרק, והערות בסוף הספר: לכל הערה נרשם שם הפרק שלה, ועמודי
  // ההערות מדפיסים אותו מעל ההערות של הפרק (הכרעת מוטי, 18.12.2026). במצב אחר אין שינוי.
  const enChapterTitles = notesMode === 'endnotes' && settings['footnote-reset-policy'] === 'chapter';
  const chapterTitleOf = new Map(); // tokenId של פסקה או הערה גלויה → שם הפרק (כותרת 0–2 האחרונה לפניה)
  if (enChapterTitles) {
    let title = null;
    for (const t of tokens) {
      if (t.type === 'heading' && t.level <= 2) title = String(t.text || '').trim() || null;
      else if (title) chapterTitleOf.set(t.id, title);
    }
    for (const e of endnoteBlocks) if (chapterTitleOf.has(e.tokenId)) e.chapterTitle = chapterTitleOf.get(e.tokenId);
  }
  if (notesMode === 'endnotes' && !chapterNotes) {
    for (const b of blocks) {
      if (b.kind !== 'paragraph' || !b.notes || !b.notes.length) continue;
      for (const n of b.notes) {
        endnoteBlocks.push({ tokenId: b.tokenId, noteIndex: n.noteIndex, text: n.text, part: b.part || 1, marker: n.marker, fromInline: true, noteId: n.noteId || null, lines: [], ...(enChapterTitles && chapterTitleOf.has(b.tokenId) ? { chapterTitle: chapterTitleOf.get(b.tokenId) } : {}) });
      }
    }
  }
  let endnotePagesInfo = { count: 0, pages: [] };
  // בהערות בסוף כל פרק endnoteTokens מכיל רק «הערת סיום ספר», ולכן עמודי ההערות נבנים רק כשיש כאלה
  if (notesMode === 'endnotes' && endnoteBlocks.length) {
    const { buildEndnotePages } = require('../layout/endnote-pages');
    endnotePagesInfo = { count: 0, pages: buildEndnotePages(endnoteBlocks, settings, measureWithImpl, (s2) => api.lineHeightPx(s2), { ledger, eventLog }) };
    endnotePagesInfo.count = endnotePagesInfo.pages.length;
  }

  // **S5.4 (P-5 — עמודי endnotes ריקים/חסרים):** עמודי הערות-הסיום מצטרפים
  // לרצף העמודים תמיד — בעבר הצטרפו רק כש-count-endnote-pages=true, ואז
  // בברירת המחדל הם לא הופיעו כלל לא בתצוגה ולא בייצוא (אובדן תוכן בפרופיל
  // DP). המספור/הגיליון נותר מותנה ב-count-endnote-pages — assignNumbers כבר
  // מטפל בזה ממילא (endnotes לא נספרים כשהדגל כבוי).
  if (endnotePagesInfo.pages.length) {
    let idx = pages.length ? pages[pages.length - 1].index + 1 : 0;
    for (const ep of endnotePagesInfo.pages) {
      ep.index = idx++;
      ep.template = buildPageTemplate(PAGE_TYPES.ENDNOTES, settings, ep.index % 2 === 0);
      pages.push(ep);
    }
    eventLog.emit('folio', 'endnote-pages-appended', {
      count: endnotePagesInfo.pages.length,
      numbered: settings['count-endnote-pages'] === true
    });
  }

  // המפתחות שבסוף הספר — אחרי שכל העמודים במקומם. עימוד פרק יחיד אינו בונה אותם.
  if (!chapterCtx) {
    const { appendBookIndexes } = require('../index/book-index');
    bookIndex = appendBookIndexes(pages, settings, {
      headings: indexHeadings.map((h) => ({ level: h.level, text: h.text, page: h.pageRef.index })),
      sideNotes: sideNotePlacement.placed, measure: api, measureFor, eventLog
    });
  }

  // **P0-6 (D-47): הוכחת ניטרליות אמיתית** — hash גיאומטריה מחושב מחדש אחרי
  // פאס העיטורים ומושווה. הוספת עמודים מותרת (מסמן תוספת, לא מוטציה);
  // כל שינוי בשורות קיימות או הסרת עמוד ⇒ הבדיקה נכשלת.
  const cp5BodyAfter = pages.length >= cp4PageCount ? bodyGeometryHash(pages.slice(0, cp4PageCount)) : '<shrunk>';
  const geometryNeutralVerified = cp5BodyAfter === cp4BodyBefore;
  eventLog.emit('decorations', 'cp4-decoration-pass', {
    geometryNeutral: geometryNeutralVerified,
    sideNotesPlaced: sideNotePlacement.placed.length,
    sideNotesDeferred: sideNotePlacement.deferred.length,
    endnotePages: endnotePagesInfo.count
  });

  // **S1-ח:** צילום cp4-decorations — אחרי פאס העיטורים ועמודי ההערות (הפעם עם כל
  // התוספות המבניות שהוכחו ניטרליות לשורות הקיימות).
  if (snapTracker) {
    snapTracker.capture(pages, 'cp4-decorations', 'decorations');
    eventLog.emit('decorations', 'stage-snapshot-captured', { checkpoint: 'cp4-decorations', pageCount: pages.length });
  }

  // S7.1.3 + **9b.3 §3.3:** אימות H7 מורחב — זהות ownToken, יחידות פריט,
  // שימור טקסט, עוגן מארחת צפוי (hostByH7 מהמתכנן), אין הצבה לפני עוגן,
  // אין פריט חסר-מקור, דחויים נסגרו. מחובר לצינור (בעבר פונקציה יתומה).
  const h7Mismatches = verifyH7Conversion(tokens, pages, sideNotePlacement, { hostByH7: planned.hostByH7, settings });
  for (const m of h7Mismatches) {
    const rec = ledger.create(m.kind || 'h7-conversion-missing', m.token, null, m, 'decorations');
    ledger.transition(rec.issue_id, 'persists', 'decorations',
      `H7 conversion verification: ${m.kind || 'h7-conversion-missing'}${m.expectedHost ? ` (expected host ${m.expectedHost}, anchor ${m.actualAnchor})` : ''}`);
  }

  // ---- folio numbering (D-36: פתיחות אינן מציגות גיליון; S9: נוסחת V1 start-idx+initial) ----
  let numbers = assignNumbers(pages, settings);
  // מצב כל פתיחת פרק ← העמוד הראשון שלה (כולל שער משנה שבלע את הכותרת)
  const chapterPageOf = new Map();
  for (const pg of pages) {
    for (const ln of [...(pg.spanning ? pg.spanning.lines : []), ...pg.columns.flat()]) {
      const tok = ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId);
      if (tok != null && !chapterPageOf.has(tok)) chapterPageOf.set(tok, pg);
    }
    for (const tok of (pg._consumedH1Tokens || [])) if (!chapterPageOf.has(tok)) chapterPageOf.set(tok, pg);
  }
  // העמוד הראשון של גוף הפרק — אחרי השער, התוכן והעמודים הריקים שביניהם
  const bodyFrom = (pg) => {
    let i = pages.indexOf(pg);
    while (i >= 0 && i < pages.length - 1 && /^(shaar|toc|blank|custom)/.test(pages[i].type)) i++;
    return i;
  };
  if (chapterCtx && chapterCtx.ordinalBefore != null) {
    const at = bodyFrom(chapterPageOf.get(tokens[chapterCtx.firstToken || 0].id));
    const before = at > 0 ? pages.slice(0, at).filter((_, i) => numbers[i].counted).length : 0;
    numbers = assignNumbers(pages, settings, chapterCtx.ordinalBefore - before);
  }
  prog('folio', 82, 'מספור עמודים', { totalPages: pages.length });
  pages.forEach((pg, i) => {
    pg.pageNumber = numbers[i].page;
    pg.folioDisplay = numbers[i].shown ? numbers[i].display : '';
    pg.pageNumberDisplay = numbers[i].display; // מקור page-num לכותרות עליונות (P1-1)
  });

  // **S9.1.6 — בודק אינווריאנטים מספור (pn-sequence / pn-overflow → ledger):**
  // סדרה מונוטונית, בלי כפילות/דילוגים פרט ל"חסרים מוצהרים"; גיליון בתקציב רוחב.
  const { auditNumbering } = require('../decoration/numbering-audit');
  const numberingAudit = auditNumbering(pages, numbers, settings, (t) => api.measureTextWidth(t), { ledger, eventLog });

  // **S9 (D-62): פענוח עוגנים + תוויות גיליון בשורות ה‑TOC — לפי המספור הסופי.**
  if (tocPagesAll.length) {
    const { resolveTocTargets } = require('../decoration/toc-builder');
    const { tocPageLabel } = require('../decoration/folio');
    resolveTocTargets(pages, tocPagesAll, numbers, settings, { formatLabel: (v) => tocPageLabel(v, settings) });
  }

  // ---- headers ----
  // **S4.5 / Iteration-003 (legacy parity — מקור השם):** המורשת (legacy-imud-flow
  // §1042) גוזרת את שם הספר לכותרת מ**המטא-דאטה של המסמך** (meta.bookTitle) —
  // לא מהגדרת השער. הגדרת imud-book-title היא שדה טופס בתוכנה המקורית שברירת
  // המחדל שלו (default_settings.json) היא שם מקום ("ספר מלכי המלוכה"); כשלמסמך
  // יש מטא-דאטה אמיתי — המקור מציג אותו. עדכני כאן: מטא קודם, הגדרה כגיבוי.
  const bookName = metadata['שם הספר'] || metadata['ספר'] || metadata['title'] || settings['imud-book-title'] || '';
  const { trimEdgePunctuation } = require('../decoration/headers-builder');
  // **FWD-1:** הפס חוצה־טורים נסרק גם הוא — כותרת H2 חיה שם עכשיו (S8)
  const pageLines = (pg) => [
    ...(pg.spanning ? pg.spanning.lines : []),
    ...pg.columns.flatMap(c => c)
  ];
  // **Iteration-003 (legacy parity — הקשר רץ):** המורשת מנהלת currentH1/currentH2
  // לאורך הספר (setHeader בזמן יצירת העמוד) — המרכז מציג את הפרק/ההקדמה
  // הנוכחיים גם בעמודים בלי כותרת על העמוד עצמו. כאן: סריקה אחת בסדר העמודים;
  // h0/h2 מעדכנים את currentH2 (כמו המורשת — h3 אינו משנה את המרכז), h1 מעדכן
  // את currentH1 בלבד. עמודי TOC — מרכזם כותרת התוכן (S77 במורשת).
  const stripSimanPrefix = (t) => String(t || '').replace(/^סימן\s+[א-ת]+[:\-–—\s]*/i, '').trim();
  let runningH1 = (chapterCtx && chapterCtx.h1) || '', runningH2 = (chapterCtx && chapterCtx.h2) || '';
  const { usesRanges, createHeaderRanges, placeOf } = require('../decoration/header-ranges');
  const ranges = usesRanges(settings) ? createHeaderRanges(settings, chapterCtx && chapterCtx.ranges, pages.some((pg) => pageLines(pg).some((ln) => ln.kind === 'heading' && (placeOf((ln.words || []).join(' ')) || {}).daf))) : null;
  const simans = ranges ? require('../layout/structural-stamps').simanOfPages(pages, settings, (chapterCtx && chapterCtx.siman) || 0) : null;
  pages.forEach((pg, i) => {
    let h1 = '', h2 = '';
    pg._runBefore = { h1: runningH1, h2: runningH2, ...(ranges ? { ranges: ranges.state() } : {}) };
    pg._metadata = metadata; // S8: תיבות שער ראשי קוראות שם ספר/נושא (REQ-ORN-05)
    if (pg.type === 'toc-general' || pg.type === 'toc-detail') {
      // **S77 (כמו המורשת):** עמוד תוכן-עניינים — מרכזו הענייני = כותרת התוכן
      h2 = (pg.toc && (pg.toc.headerTitle || pg.toc.title)) || 'תוכן העניינים';
      pg.headerCtx = { bookName, h1: '', h2 };
    } else {
      // **Iteration-003 (תיקון המשך — כותרת רבת-שורות):** ההקשר הרץ נקבע מהכותרת
      // השלמה, לא משורתה האחרונה. עד כאן כל שורת heading דרסה את ההקשר —
      // כותרת H2 שנעטפה לשתי שורות השאירה במרכז את ההמשך בלבד (נמדד:
      // 'בעניין מי ששכח...' איבד את 'בעניין'). כאן: קיבוץ שורות הכותרת לפי
      // tokenId ואיחוי הטקסט המלא של הכותרת האחרונה בעמוד — כמו setHeader
      // של המורשת שקורא את כותרת הבלוק ולא שורה בודדת.
      const byTok = new Map();
      for (const ln of pageLines(pg)) {
        if (ln.kind !== 'heading') continue;
        const key = ln.tokenId != null ? ln.tokenId : `anon-${ln.level}`;
        if (!byTok.has(key)) byTok.set(key, []);
        byTok.get(key).push(ln);
      }
      for (const [, lns] of byTok) {
        const lvl = lns[0].level;
        const full = lns.map(ln => ln.words.join(' ')).join(' ').replace(/\s+/g, ' ').trim();
        if (lvl <= 1) { runningH1 = full; }
        else if (lvl === 0 || lvl === 2) { runningH2 = stripSimanPrefix(full); }
      }
      // **D-07:** כותרת H2 שנצרכה לשער משנה (sub-shaar) — ההקשר הרץ מתעדכן מהשער.
      if (pg.type === 'shaar-sub' && pg._gateLevel === 2 && pg.shaarInfo && pg.shaarInfo.title) {
        runningH2 = stripSimanPrefix(pg.shaarInfo.title);
      }
      h1 = runningH1; h2 = runningH2;
      pg.headerCtx = { bookName, h1, h2 };
    }
    const firstCol = pg.columns[0] && pg.columns[0][0];
    const lastCol = pg.columns[pg.columns.length - 1];
    const lastLine = lastCol && lastCol[lastCol.length - 1];
    // **S9 (פורט IMUD fillHeaderFirstLastWords):** מילה ראשונה/אחרונה — בלי פיסוק קצה
    // (הכותרת עצמה לא נחשבת כתוכן העמוד לעניין זה; מילים מנוקות מסימני פיסוק בקצוות).
    const bodyLines = pageLines(pg).filter(ln => ln.kind !== 'heading');
    const firstBody = bodyLines[0];
    const lastBody = bodyLines[bodyLines.length - 1];
    pg.firstWord = firstBody && firstBody.words ? trimEdgePunctuation(firstBody.words[0]) : '';
    pg.lastWord = lastBody && lastBody.words ? trimEdgePunctuation(lastBody.words[lastBody.words.length - 1]) : '';
    pg.isRecto = pg.index % 2 === 0;
    // **S9 (REQ-HDR-02):** האם העמוד נפתח בכותרת H2/H3 (שורת התוכן הראשונה בסדר קריאה)
    const firstLine = pageLines(pg)[0];
    pg.opensWithHeadingLevel = firstLine && firstLine.kind === 'heading' ? firstLine.level : null;
    // D-36 + REQ-HDR-02: עמודי פתיחה ללא כותרת עליונה — אלא אם הופעלה הכותרת הייעודית
    // לפותחות H2/H3 (הבדיקה בתוך buildHeader — מקור יחיד)
    if (ranges) pg.headerCtx = { ...pg.headerCtx, ...ranges.page(pageLines(pg), simans ? simans[i].num : 0) };
    pg.header = buildHeader(pg, settings, pg.headerCtx);
    // **S10 (REQ-UI-03):** התקדמות מדויקת לפי עמוד — "עמוד X מתוך Y" כאן Y סופי.
    prog('headers', 82 + Math.round(10 * ((i + 1) / pages.length)),
      `כותרות עליונות — עמוד ${i + 1} מתוך ${pages.length}`,
      { pageIndex: i + 1, totalPages: pages.length });
  });

  // ---- TOC (מודל לגרסאות ≤S8 — תאימות לאחור; עמודי ה‑TOC האמיתיים נבנו לעיל) ----
  const { buildTocEntries, splitGeneralDetail } = require('../decoration/toc-builder');
  const firstPageByToken = new Map();
  for (const pg of pages) {
    for (const ln of pageLines(pg)) { // **FWD-1:** כולל שורות הפס החוצה־טורים
      const tok = ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId);
      if (tok != null && !firstPageByToken.has(tok)) firstPageByToken.set(tok, pg.index);
    }
  }
  const headingsForToc = [];
  for (const b of blocks) {
    if (b.kind !== 'heading') continue;
    const page = firstPageByToken.has(b.tokenId) ? firstPageByToken.get(b.tokenId) : -1;
    if (page < 0) continue;
    headingsForToc.push({ level: b.level, text: b.lines.map(l => l.words.join(' ')).join(' ').trim(), page, tokenId: b.tokenId });
  }
  headingsForToc.sort((a, b) => a.page - b.page);
  const tocEntries = buildTocEntries(headingsForToc, settings, numbers);
  const toc = splitGeneralDetail(tocEntries, settings);

  // ---- אינטגריטיית שימור תוכן (BRZ-15) — identity-by-construction (D-30) ----
  // צד src: גוף + סמן + טקסט־הערה (לכל note-ref); הערות־סיום גלויות:
  //   endnotes-mode ⇒ סמן (מה שהודפס בעמודי ההערות) + טקסט; אחרת ⇒ הטקסט בגוף.
  // צד out: נספר ממקום ההצגה בפועל — שורות הגוף (כולל סמנים/placeholder),
  // מרזב (טקסט בלבד — הסמן נספר בגוף), עמודי הערות (טקסט ל-inline-refs;
  // סמן+טקסט לטוקנים גלויים), הערות צד.
  const scrubForCompare = (s0) => String(s0)
    .replace(/[\u00A0\uE000\uE101\uE102]/g, ' ')
    .replace(/\uFF9F/g, '\u05F3')
    .replace(/\uFF93/g, '\u05F4')
    .replace(/[\u27E6\u27E7]/g, '')
    .replace(/\s+/g, ' ').trim();

  /** פיצול placeholder: `${marker}\uE000${text}` → מרקר + מילות הטקסט (D-30). */
  function explodePlaceholderWord(w) {
    const s = String(w);
    // Handle ATOMIC (U+E000) placeholders
    const atAtomic = s.indexOf(ATOMIC);
    if (atAtomic > 0) {
      const marker = s.slice(0, atAtomic);
      const rest = s.slice(atAtomic + 1);
      return [...wordSeq(marker), ...wordSeq(rest)];
    }
    // Handle MARK_TAG (U+E102) tagged words — extract all markers in the word
    const atMark = s.indexOf(MARK_TAG);
    if (atMark >= 0) {
      const result = [];
      let from = 0;
      while (true) {
        const at = s.indexOf(MARK_TAG, from);
        if (at < 0) break;
        // Text before the MARK_TAG (if first segment)
        if (at > from) {
          result.push(...wordSeq(s.slice(from, at)));
        }
        // Extract marker after MARK_TAG (until NBSP or space)
        const frag = s.slice(at + 1).split(/[  ]/)[0];
        if (frag) result.push(...wordSeq(frag));
        from = at + 1 + (frag ? frag.length : 1);
      }
      // Any remaining text after last MARK_TAG
      if (from < s.length) {
        result.push(...wordSeq(s.slice(from)));
      }
      return result;
    }
    return wordSeq(s);
  }
  const wordSeq = (s0) => scrubForCompare(s0).split(' ').filter(Boolean);

  /** מפת סמנים מודפסים של טוקני הערות־סיום גלויים (מה שהודפס בפועל). */
  const printedEndnoteMarker = new Map(); // tokenId -> marker
  for (const ep of (endnotePagesInfo.pages || [])) {
    for (const n of ep.notes) {
      if (n.tokenId != null && !n.fromInline) printedEndnoteMarker.set(n.tokenId, n.marker);
    }
  }

  function srcWordsOf(t) {
    if (t.type === 'heading' || t.type === 'side-note') {
      // **Iteration-003 (legacy parity — סימטריית ההשוואה):** ה-h1 נצרך לשער-המשנה
      // ומפוצל במקף (splitPartTitle: main + ' - ' + rest) — אותה טרנספורמציה
      // בצד המקור (כמו F11 במורשת §3561) כדי שהשוואת הרב-קבוצה תהיה הוגנת.
      // **היקף (Iteration-003):** טרנספורמציית הפיצול רלוונטית רק כשה-h1 נצרך
      // לשער (פרופיל IMUD); ב-DP הכותרת זורמת כמות שהיא ושני הצדדים זהים.
      // **D-07:** אותה טרנספורמציה לכל כותרת שנצרכת לשער משנה — H1 כשהשער מוצג, וכל
      // רמה במצב sub-shaar. H1 שאינו נצרך (שער כבוי) זורם עם המקף — בלי פיצול (עד כאן
      // פוצל תמיד, ולכן כיבוי שער המשנה דיווח בטעות על אובדן תוכן).
      const consumedToGate = t.type === 'heading' && headingGoesToGate(t.level, settings);
      if (consumedToGate) {
        const parts = String(t.text || '').split(/[-–—]/).map(x => x.trim()).filter(Boolean);
        if (parts.length >= 2) return wordSeq(parts[0] + ' ' + parts.slice(1).join(' - '));
      }
      return wordSeq(t.text);
    }
    if (t.type === 'endnote-class') return []; // directive (D-40) — לא תוכן
    if (t.type === 'editorial') return [];
    if (t.type === 'endnote') {
      if (notesMode === 'endnotes') {
        const marker = printedEndnoteMarker.get(t.id) || '';
        return [...wordSeq(marker), ...wordSeq(t.text)];
      }
      return wordSeq(t.text); // גוף: הטקסט בלבד (המספר במקור = עוגן סמן, לא תוכן — D-30)
    }
    // paragraph: גוף + לכל note-ref: סמן (בעוגן שבגוף) + טקסט ההערה
    // (ממקום הצגתו). הסמן אחד לכל המצטרים — הוקצה אחדת
    // בשלב הבלוק (מדיניות + סגנון) — identity-by-construction (D-30).
    // **מקטע ב׳:** הגוף מסידת המקור של הפסקה — טקסט המודל הקנוני
    // (ריצות טקסט + טקסט-מקור של תמונות; תחביר סמני-גופן/תמונה אינו תוכן
    // אלא תחביר — המודל כבר פרק אותו לריצות/פריטים). הצד הפלט
    // מציג את אותו טקסט מהפרגמנטים — ההשוואה חד-משמעית.
    const body = (t.blockId && modelFlatByToken.has(t.blockId))
      ? modelFlatByToken.get(t.blockId)
      : t.parts.filter(p => p.kind === 'text').map(p => p.value).join(' ');
    const refs = t.parts.filter(p => p.kind === 'note-ref');
    const assigns = markersByToken.get(t.id) || [];
    const out = [...wordSeq(body)];
    // **S11:** פסקה שהוסבה כולה להערה בסגנון מותאם — הסמן נספר במקור פעם אחת:
    // footnote ⇒ הוקצה בבלוק; endnote ⇒ מה שהודפס בעמודי ההערות (printedEndnoteMarker)
    if (customFootnoteMarkers.has(t.id)) out.push(...wordSeq(customFootnoteMarkers.get(t.id)));
    if (customEndnoteTokens.has(t.id)) out.push(...wordSeq(printedEndnoteMarker.get(t.id) || ''));
    for (let i = 0; i < refs.length; i++) {
      const p = refs[i];
      const marker = assigns[i] ? assigns[i].marker : '';
      const noteText = String(t.notes[p.noteIndex]).replace(/\uE000/g, ' ');
      // סמן אחד (בגוף, בעוגן) + טקסט אחד (ממקום ההצגה) — בכל מצב
      out.push(...wordSeq(marker), ...wordSeq(noteText));
    }
    return out;
  }

  /** חילוץ מילים מהפלט המרונדר בפועל (בדיקת אמת של המבקר — לא הסכמה פנימית). */
  function outWordsOfAll() {
    const out = [];
    // 1) שורות הגוף של כל העמודים — כפי שמרונדרות (placeholder מפוצל).
    //    **FWD-1 (S8):** כולל שורות הפס החוצה־טורים — כותרות H2 חיות שם.
    for (const pg of pages) {
      for (const ln of pageLines(pg)) {
        if (ln.chapterNote === 'title') continue; // כותרת «הערות» של פרק: אין לה מקור, כמו כותרת עמודי ההערות
        for (const w of (ln.words || [])) {
          if (w.includes(ATOMIC) || w.includes(MARK_TAG)) out.push(...explodePlaceholderWord(w));
          else out.push(...wordSeq(w));
        }
        // **Iteration-003 (מילת-חלון):** המילה הראשונה הוצאה מהזרימה אך
        // היא תוכן מרונדר (בשפה הימנית) — נספרת כאן כדי שחשבונאות השימור
        // תישאר מדויקת (בלי זה: כל פסקת-חלון הייתה נחשבת כחסרת מילה).
        if (ln.windowWords && ln.windowWords.length) {
          for (const w of ln.windowWords) out.push(...wordSeq(w));
        }
      }
      // **Iteration-003 (legacy parity):** תוכן שער-המשנה — ה-h1 נצרך לשער
      // (חוזה sub_shaar) ונרנדר מהחותמת (shaarLayout; בשלב הבדיקה היא עוד
      // לא הוטבעה — המקור הוא shaarInfo.title, אותה טרנספורמציית פיצול
      // כמו בצד המקור). שער ראשי/אחורי — תוכן מטא (לא טוקני מקור) ואינו
      // נספר, כמו תוכן-העניינים והגיליון (העתקות/מספור של המנוע).
      if (pg.type === 'shaar-sub' && Array.isArray(pg._consumedH1Tokens) && pg._consumedH1Tokens.length && pg.shaarInfo && pg.shaarInfo.title) {
        const parts = String(pg.shaarInfo.title).split(/[-–—]/).map(x => x.trim()).filter(Boolean);
        out.push(...wordSeq(parts.length >= 2 ? parts[0] + ' ' + parts.slice(1).join(' - ') : String(pg.shaarInfo.title)));
      }
    }
    // 2) מרזב footnotes — טקסט בלבד (הסמן נספר פעם אחת בגוף — D-30)
    if (settings['footnotes-enabled'] && notesMode !== 'endnotes') {
      for (const pg of pages) {
        for (const n of pg.footnotes) {
          if (n.isContinuation || n.mode === 'split-rest') out.push(...wordSeq(n.text));
          else if (n.mode === 'split-first') out.push(...wordSeq(n.text));
          else if (n.rejected) { /* הוחזר לגוף — נספר שם */ }
          else out.push(...wordSeq(n.text));
        }
      }
    }
    // 3) עמודי הערות — inline-refs: טקסט בלבד; טוקנים גלויים: סמן + טקסט
    if (notesMode === 'endnotes') {
      for (const ep of (endnotePagesInfo.pages || [])) {
        for (const n of ep.notes) {
          if (n.fromInline) out.push(...wordSeq(n.text));            // הסמן נספר בגוף
          else out.push(...wordSeq(n.marker), ...wordSeq(n.text));   // אין עוגן בגוף
        }
      }
    }
    // 4) הערות צד — טקסט מהמיקום שהוצג
    for (const p of sideNotePlacement.placed) out.push(...wordSeq(p.text));
    return out;
  }

  const srcTokens = tokens.filter(t => t.type !== 'editorial' && t.type !== 'endnote-class');
  let contentPreserved = true;
  const mismatchDetail = [];
  const gSrc = [], gOut = [];
    // **D-83 (תיקון קריסת ספר‑אמת 03.11):** תוקן: נוצל count-based comparison במקום
  // sort+join שגרם "Maximum call stack size exceeded" על >125,154 מילים.
  // לולאת for אינה תלויה בגודל המחסנית.
  const pushAll = (dst, src) => { for (let i = 0; i < src.length; i++) dst.push(src[i]); };
  for (const t of srcTokens) pushAll(gSrc, srcWordsOf(t));
  pushAll(gOut, outWordsOfAll());

  const cnt = (a) => a.reduce((m, w) => (m[w] = (m[w] || 0) + 1, m), {});
  const cs = cnt(gSrc), co = cnt(gOut);
  // Compare multisets in a key-order-independent way
  const allKeys = new Set([...Object.keys(cs), ...Object.keys(co)]);
  let multisetsEqual = true;
  const diff = {};
  for (const w of allKeys) {
    const dd = (cs[w] || 0) - (co[w] || 0);
    if (dd !== 0) {
      multisetsEqual = false;
      diff[w] = dd;
    }
  }
  if (!multisetsEqual) {
    contentPreserved = false;
    mismatchDetail.push({ kind: 'multiset-mismatch', diff });
  }

  // כל טוקן מיוצג (נמצא בפלט או הומר להערת צד / עמודי הערות)
  const blocksByToken = new Map();
  for (const b of blocks) if (!blocksByToken.has(b.tokenId)) blocksByToken.set(b.tokenId, b);
  const placedSideAnchors = new Set(sideNotePlacement.placed.map(p => p.anchorToken));
  const endnoteRepresented = new Set(endnoteBlocks.map(e => e.tokenId));
  for (const tk of chapterNoteTokens) if (blocksByToken.has(tk.id)) endnoteRepresented.add(tk.host); // שורת «הערת סיום» ופסקת סגנון שהודפסו בסוף הפרק
  for (const t of srcTokens) {
    const placedAsSide = placedSideAnchors.has(t.id);
    const representedElsewhere = endnoteRepresented.has(t.id);
    if (!blocksByToken.has(t.id) && !placedAsSide && !representedElsewhere) {
      contentPreserved = false; mismatchDetail.push({ token: t.id, kind: 'token-not-placed' });
    }
  }

  // **עקביות סמנים (P1-3):** סמן הגוף == סמן מקום ההצגה, לכל הערה — בדיקת אמת.
  {
    // סמנים ידועים של המסמך (מדוקים בלבד — ללד חיווים) + סמני הערות סיום גלויות
    const knownMarkers = new Set();
    for (const b of blocks) for (const a of (b.noteAssignments || [])) knownMarkers.add(a.marker);
    for (const ep of (endnotePagesInfo.pages || [])) for (const n of ep.notes) if (!n.fromInline) knownMarkers.add(n.marker);
    const countKnown = (w) => {
      // מדויק (D-53): סמן מזוהה רק לפי תג (E102) או placeholder (E000).
      // מילה רגילה (ספרה 1 בטקסט, סגנון decimal) אינה סמן (NC-10).
      // **מקטע ב׳ (תיקון נלווה ל-P-1):** הצמדה מבנית של המנוע המאוחד יוצרת
      // יחידות מרובות-סמנים (שני סמנים עוקבים בפתיחת פסקה: סמן₁‏NBSP‏סמן₂) —
      // החשבונאות מונה את כל הסמנים המתויגים במילה, לא רק את הראשון. בנתיב
      // הישן זה עבד רק מפני ש-protectWords פירק את ההצמדות (הבאג P-1).
      const sw = String(w);
      if (sw.includes(ATOMIC)) {
        // placeholder עם E000 (reject-to-body; נוצר אחרי תכנון השורות):
        // הסמן הוא הפרגמנט המוכר שלפני ה‑E000 (עשוי להיות ממוזג לעוגן ב‑NBSP).
        // **S5.1:** ה-NBSP מנורמל לרווח לפני הפיצול — בעבר protectWords פירק
        // את ההדבקה בטעות (\s תופס NBSP) והסתיר את העיוורון הזה; כעת
        // ההדבקה נשמרת (BRZ-11) והחשבונאות חייבת לפצל אותה בעצמה.
        const at = sw.indexOf(ATOMIC);
        const frags = wordSeq(sw.slice(0, at).replace(/\u00A0/g, ' '));
        const last = frags.slice().reverse().find(f => knownMarkers.has(f)) || null;
        return last ? [last] : [];
      }
      if (!sw.includes(MARK_TAG)) return [];
      const found = [];
      let from = 0;
      while (true) {
        const at = sw.indexOf(MARK_TAG, from);
        if (at < 0) break;
        const frag = sw.slice(at + 1).split(/[\u00A0 ]/)[0];
        if (frag && knownMarkers.has(frag)) found.push(frag);
        from = at + 1 + (frag ? frag.length : 1);
      }
      return found;
    };


    const bodyMarkers = [];
    for (const pg of pages) for (const ln of pageLines(pg)) { // FWD-1: כולל פס חוצה־טורים
      for (const w of (ln.words || [])) {
        for (const km of countKnown(w)) bodyMarkers.push(km); // תג/E000 בלבד — D-53; יחידה מרובת-סמנים מפורקת לכל סמניה
      }
    }
    // פסקה שהפכה להערת צד או לתיבת מידע מודפסת בשוליים, והסמנים שבתוכה נספרים שם
    for (const p of sideNotePlacement.placed) for (const w of String(p.text || '').split(/\s+/)) for (const km of countKnown(w)) bodyMarkers.push(km);
    // \u05d4\u05d0\u05de\u05ea: \u05d4\u05e1\u05de\u05e0\u05d9\u05dd \u05e9\u05d4\u05d5\u05e7\u05e6\u05d5 \u05dc\u05de\u05e1\u05de\u05da (\u05de\u05d5\u05e0\u05d9\u05dd \u05de\u05d5\u05d1\u05df \u05d0\u05d7\u05d3) \u2014 \u05de\u05d5\u05db\u05d7\u05d9\u05dd \u05de\u05d5\u05dc \u05d4\u05e1\u05de\u05da
    const assignedAll = [];
    for (const b of blocks) for (const a of (b.noteAssignments || [])) assignedAll.push(a.marker);
    // \u05de\u05e7\u05d5\u05dd \u05d4\u05e6\u05d2\u05d4 \u05e0\u05e4\u05e8\u05d3 (\u05de\u05e8\u05d6\u05d1 / \u05e2\u05de\u05d5\u05d3\u05d9 \u05d4\u05e2\u05e8\u05d5\u05ea) — \u05d1\u05de\u05e6\u05d1\u05d9\u05dd \u05d0\u05dc\u05d5 \u05d1\u05dc\u05d1\u05d3
    // rejected-to-body: displayed in the body (body count covers it) - excluded from separate-display compare
    const rejectedMarkers = new Set();
    for (const b of blocks) for (const rn of (b.rejectedNotes || [])) rejectedMarkers.add(rn.marker);
    const displayMarkers = [];
    if (settings['footnotes-enabled'] && notesMode !== 'endnotes') {
      for (const pg of pages) for (const n of pg.footnotes) if (n.marker && !n.isContinuation && n.mode !== 'split-rest') displayMarkers.push(n.marker); // continuation = repeat, not a separate anchor
    }
    if (chapterNotes) {
      for (const pg of pages) for (const ln of pageLines(pg)) if (ln.chapterNoteMarker) displayMarkers.push(ln.chapterNoteMarker);
    }
    if (notesMode === 'endnotes') {
      for (const ep of (endnotePagesInfo.pages || [])) for (const n of ep.notes) {
        if (n.fromInline && !n.fromCustomEndnote && n.marker) displayMarkers.push(n.marker);
      }
    }
    const cnt = (a) => a.reduce((m, w) => (m[w] = (m[w] || 0) + 1, m), {});
    const cb = cnt(bodyMarkers.filter(Boolean));
    const ca = cnt(assignedAll);
    const cd = cnt(displayMarkers.filter(Boolean));
    // \u05d2\u05d5\u05e3: \u05db\u05dc \u05e1\u05de\u05df \u05de\u05d5\u05e7\u05e6\u05d4 \u05de\u05d5\u05e4\u05d9\u05e2 \u05d1\u05d3\u05d5\u05e7 \u05e4\u05e2\u05dd \u05d0\u05d7\u05ea
    for (const k of new Set([...Object.keys(cb), ...Object.keys(ca)])) {
      if ((cb[k] || 0) !== (ca[k] || 0)) {
        contentPreserved = false;
        mismatchDetail.push({ kind: 'marker-mismatch', where: 'body', marker: k, body: cb[k] || 0, assigned: ca[k] || 0 });
      }
    }
    // \u05de\u05e7\u05d5\u05dd \u05d4\u05e6\u05d2\u05d4 \u05e0\u05e4\u05e8\u05d3: \u05d0\u05d5\u05ea\u05d5 \u05e1\u05de\u05df \u05d1\u05d3\u05d5\u05e7 (\u05e8\u05e7 \uu05d1\u05de\u05e6\u05d1\u05d9\u05dd \u05e2\u05dd \u05d4\u05e6\u05d2\u05d4 \u05e0\u05e4\u05e8\u05d3\u05ea — \u05dc\u05d0 placeholder)
    if (displayMarkers.length || chapterNotes || (notesMode !== 'inline' && settings['footnotes-enabled'])) {
      const cdd = cnt(displayMarkers);
      const cad = cnt(assignedAll.filter(m => !rejectedMarkers.has(m)));
      for (const k of new Set([...Object.keys(cdd), ...Object.keys(cad)])) {
        if ((cdd[k] || 0) !== (cad[k] || 0)) {
          contentPreserved = false;
          mismatchDetail.push({ kind: 'marker-mismatch', where: 'display', marker: k, display: cdd[k] || 0, assigned: cad[k] || 0 });
        }
      }
    }
  }



  if (!contentPreserved) {
    const rec = ledger.create('text-completeness', 'document', null, { hashIn, mismatches: mismatchDetail }, 'render');
    ledger.transition(rec.issue_id, 'persists', 'render', 'word-multiset mismatch \u2014 token loss/duplication detected');
    // **Iteration-003 (אבחון):** פירוט הפער גם ביומן האירועים — ה-ledger מציג
    // את הרשומה אך לא את ה-diff; בלי זה אין דרך לראות מה חסר/עודף בלי דיבאגר.
    eventLog.emit('render', 'content-preservation-failed', {
      mismatches: mismatchDetail.slice(0, 6),
      total: mismatchDetail.length
    });
  }

  // **P1-2: \u05d0\u05db\u05dc\u05d5\u05e1 parenRanges \u05de\u05de\u05e4\u05ea \u05d4\u05d4\u05d9\u05e7\u05e3** \u2014 \u05d4\u05d2\u05e0\u05ea paren-cross-boundary \u05d7\u05d9\u05d4
  {
    let spanId = 0;
    for (const b of blocks) {
      if (b.kind !== 'paragraph' || !b.parenCharSpans || !b.parenCharSpans.length) continue;
      if (!b.flatWordOffsets || !b.flatWordOffsets.length) continue;
      // \u05de\u05d9\u05e4\u05d5\u05d9 \u05d8\u05d5\u05d5\u05d7\u05d9 (...) \u05dc\u05de\u05d3\u05d3\u05d9 \u05de\u05d9\u05dc\u05d9\u05dd \u05d1\u05e8\u05e6\u05e3 \u05d4\u05d1\u05dc\u05d5\u05e7 (\u05e1\u05d3\u05e8 \u05de\u05e1\u05de\u05da, \u05dc\u05d0 \u05d7\u05d9\u05e4\u05d5\u05e9\u05d9\u05dd)
      const ranges = [];
      for (const sp of b.parenCharSpans) {
        const startW = b.flatWordOffsets.find(x => x.at > sp.from && x.at < sp.to);
        // **S6.0 (R2-M5):** find החזיר את המילה הראשונה בטווח (שהיא startW
        // עצמו) ⇒ כל טווח סוגריים רב-מילים קרס למילה אחת והגנת
        // paren-cross-boundary הייתה מתה. כעת נלקחת המילה ה**אחרונה** בטווח.
        let endW = null;
        for (const off of b.flatWordOffsets) {
          if (off.at > sp.from && off.at < sp.to && off.at >= (startW ? startW.at : 0)) endW = off;
        }
        if (startW && endW) ranges.push({ startWi: b.flatWordOffsets.indexOf(startW), endWi: b.flatWordOffsets.indexOf(endW) });
      }
      for (const r of ranges) {
        // \u05de\u05d9\u05e4\u05d5\u05d9 \u05de\u05d3\u05d3\u05d9 \u05de\u05d9\u05dc\u05d4 \u05dc\u05e9\u05d5\u05e8\u05d5\u05ea \u05d4\u05d1\u05dc\u05d5\u05e7 \u2014 \u05d5\u05de\u05e9\u05dd \u05dc\u05de\u05e7\u05d5\u05dd \u05d1\u05e4\u05e8\u05d9\u05e1\u05d4
        let acc = 0, startLine = -1, endLine = -1;
        for (let li = 0; li < b.lines.length; li++) {
          const len = (b.lines[li].words || []).length;
          if (startLine < 0 && acc + len > r.startWi) startLine = li;
          if (endLine < 0 && acc + len > r.endWi) endLine = li;
          acc += len;
        }
        if (startLine < 0 || endLine < 0) continue;
        const found = { start: null, end: null };
        for (const pg of pages) {
          for (let c = 0; c < pg.columns.length; c++) {
            for (const ln of pg.columns[c]) {
              const tok = ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId);
              if (tok !== b.tokenId) continue;
              const lIdx = ln.meta && ln.meta.lineIdx != null ? ln.meta.lineIdx : null;
              if (lIdx === null) continue;
              if (lIdx === startLine) found.start = { page: pg.index, col: c };
              if (lIdx === endLine) found.end = { page: pg.index, col: c };
            }
          }
        }
        if (found.start && found.end) {
          spanId++;
          const host = pages.find(pg => pg.index === found.start.page);
          if (host) {
            host.parenRanges = host.parenRanges || [];
            host.parenRanges.push({
              id: `p${spanId}@${b.tokenId}`,
              startPage: found.start.page, startCol: found.start.col,
              endPage: found.end.page, endCol: found.end.col
            });
          }
        }
      }
    }
    if (spanId) eventLog.emit('scope-map', 'paren-ranges-populated', { count: spanId });
  }

  // ---- ledger finalize + CP5 ----
  // **S1-ח:** צילום cp5-final — המצב שממנו נגזר layoutHash; delta ריק מול
  // cp4-decorations הוא הוכחה פר-שורה שאף שלב מאוחר לא הזיז שורות.
  if (snapTracker) {
    snapTracker.capture(pages, 'cp5-final', 'render');
    eventLog.emit('render', 'stage-snapshot-captured', { checkpoint: 'cp5-final', pageCount: pages.length });
  }
  eventLog.emit('ledger-finalize', 'summary', ledger.summary());
  const finalHash = layoutHash(pages); // hash \u05e9\u05dc \u05d4\u05de\u05e6\u05d1 \u05d4\u05e1\u05d5\u05e4\u05d9 (\u05d3\u05d8\u05e8\u05de\u05d9\u05e0\u05d9\u05d6\u05dd \u05d1\u05d9\u05df\u05be\u05e8\u05d9\u05e6\u05d5\u05ea)
  eventLog.emit('render', 'cp5-render-ready', { layoutHash: finalHash });
  prog('render', 100, 'מוכן לתצוגה', { totalPages: pages.length, layoutHash: finalHash });

  // **B-01 (D-134 / REC-AUTO-01):** המלצות עריכה רק לפי בקשה מפורשת (opt-in:
  // env.wantRecommendations === true) — אינן רצות אוטומטית בתוך העימוד (מאיץ פי
  // 7–9 בספרים עד 200 עמ׳). ה-Worker והממשק מפעילים אותן בנפרד על התוצאה האחרונה
  // (הודעת recommendations), כולל ביטול שיתופי (shouldCancel) ורקע ב-requestIdleCallback.
  let recommendations = null;
  if (env && env.wantRecommendations === true) {
    recommendations = computeEditingRecommendations(
      rawText, settingsIn || {},
      { pages, ledger, layoutHash: finalHash },
      {
        force: env.forceRecommendations === true,
        shouldCancel: typeof env.shouldCancel === 'function' ? env.shouldCancel : null,
        env: {
          typographyRuntime: env.typographyRuntime || null,
          assets: env.assets || null
        }
      }
    );
  }

  // **S1-ח:** אסוף צילומי-המצב לאובייקט אבחוני קומפקטי (deltas + הקשר-עמוד
  // + סיכום סיבתי Gold) — או null כשהמנגנון כבוי (ברירת מחדל).
  const stageSnapshots = snapTracker ? snapTracker.finalize(ledger) : null;

  // **שלב 5 פרוסה 2 (§2.5 — חוזי ColumnModel/PagePlan):** השלמת התכנון —
  // כאן, בסוף הזרימה (אחרי ה-DP, הנסיגות, שערים/TOC שמאנדקסים עמודים,
  // איזון-סוף-פרק, AQ, הערות-צד ועיטורים), נבנים חוזי העמודים, מאומתים
  // וקופאים: אין לזיזת שורה/הערה אחרי נקודה זו — תצוגה וייצוא קוראים בלבד.
  // דיאגנוסטיקות חוזה נרשמות ל-ledger (page-plan-invalid) — לא מוסתרות.
  const planContracts = finalizePagePlans(pages, {
    settings, lineH: Math.round(settings['body-font-size-pt'] * (96 / 72) * settings['body-line-height']),
    ledger, eventLog, trace: plannerTrace
  });
  eventLog.emit('page-plan', 'contracts-finalized', { ...planContracts, trace: plannerTrace.stats() });

  // **שלב 6 פרוסה 2 (§5 — הרישום כסמכות תפעולית):** מעבר אימות החוזים —
  // כל פריט שהוצב בפועל נבדק מול ה-descriptor של סוגו ב-registry, והערות
  // גם מול תקינות החותמת. הפרות נרשמות ל-ledger (page-item-contract) —
  // הרישום מאמת את מה שהבונים מייצרים; הוא אינו מקבילי להם.
  const { validatePageItems } = require('../layout/page-items');
  const pageItemValidation = validatePageItems(pages);
  for (const v of pageItemValidation.violations) {
    const rec = ledger.create('page-item-contract', `${v.kind}:${v.code}:${v.page != null ? 'p' + v.page : 'x'}`, v.page, v, 'page-plan');
    ledger.transition(rec.issue_id, 'persists', 'page-plan', `placed item violates its registry contract: ${v.kind}/${v.code}`);
  }
  eventLog.emit('page-plan', 'page-items-validated', {
    checked: pageItemValidation.checked,
    violations: pageItemValidation.violations.length
  });

  // ---- **שלב 8 (§4.1): הטבעת גיאומטריית התוכן המבני — לפני המודל** ----
  // מדידה אחת לשורות TOC/שערים/סלוטי כותרת/גיליון/נתיבי מרזב, אחרי כל
  // ההחלטות (הצבות, איזונים, פיוס הערות, עיטורים ומספור) ולפני בניית
  // ה-PageModel: ה-materialization צורך חותמות ואינו מודד (מונה הנפילות 0).
  const { stampStructuralGeometry } = require('../layout/structural-stamps');
  const structuralStamps = stampStructuralGeometry(pages, settings, api, { measureFor, simanStart: (chapterCtx && chapterCtx.siman) || 0 });
  for (const st of chapterStates) {
    const pg = chapterPageOf.get(st.tokenId);
    if (!pg) continue;
    const at = pages.indexOf(pg);
    st.page = at;
    st.ordinalBefore = (chapterCtx ? 0 : pages.slice(0, bodyFrom(pg)).filter((_, i) => numbers[i].counted).length);
    st.siman = pg._simanBefore || 0;
    st.h1 = pg._runBefore.h1; st.h2 = pg._runBefore.h2;
    if (pg._runBefore.ranges) st.ranges = pg._runBefore.ranges;
  }
  eventLog.emit('page-model', 'structural-stamps', { ...structuralStamps.stamped, pages: structuralStamps.pagesStamped });

  // **D-144 (B-06 RSS):** שחרור מערכי ביניים שכבר סיימו את תפקידם לפני בניית PageModel.
  blocks.length = 0;
  blocksByToken.clear();
  blockById.clear();
  modelFlatByToken.clear();

  // ---- **שלב 7 (§§18–22): PageModel יחיד, סופי ו-immutable** ----
  // הבונה היחיד: מאמת את התוכנית, מוכיח כיסוי מלא (אין יתומים/כפילויות),
  // משמר עוגנים, מקרין fragments פעם אחת, מאמת גיאומטריה/הזמנות/נכסים,
  // מפיק אבחונים ומקפיא עמוק. מכאן ואילך אין החלטות עימוד חדשות — המקרינים
  // (שלב 8) יקראו בלבד. נבנה בסוף הזרימה, אחרי כל ההחלטות (DP, נסיגות,
  // שערים/TOC, איזון, AQ, הערות, עיטורים, ריהוט ומספור).
  const { buildPageModel } = require('./page-model');
  // אינטגריטי נכסים (§21-10): מזהי הנכסים שנפתרו בפועל — לאימות שכל הפניה
  // ב-LineModel נפתרה (resolvedAssetIds — API קריאה של ה-resolver).
  const resolvedAssetIds = (docAssets && typeof docAssets.resolvedAssetIds === 'function')
    ? new Set(docAssets.resolvedAssetIds()) : null;
  const pageModelResult = buildPageModel({
    pages, tokens: chapterNoteTokens.length ? tokens.concat(chapterNoteTokens) : tokens, settings, contentHashIn: hashIn, refPlan: (env && env.refPlan) || null
  }, {
    measure: api,
    measureFor,
    releaseTransient: true,
    ...(resolvedAssetIds && resolvedAssetIds.size ? { assets: { ids: resolvedAssetIds } } : {})
  });
  for (const v of pageModelResult.validation.violations) {
    const rec = ledger.create('page-model-invalid', `${v.code}:${(v.detail || '').slice(0, 40)}`, null, v, 'page-model');
    ledger.transition(rec.issue_id, 'persists', 'page-model', `PageModel invariant violated: ${v.code}`);
  }
  // **C-06 (L-5 — זיהוי, בלי שינוי עימוד):** שורה באמצע פסקה שהרווח בין
  // מילותיה גדול מ-150% מחציון הרווחים בעמוד — ממצא `sparse-line`.
  // נקרא מה-PageModel הסופי (מדידה = דיו) ואינו משנה אותו (E-2).
  // **D-148:** אחרי הפיזור בתוך הפסקה (D-147) השארית מוסברת — מידע בלבד
  // (`severity:'info'`, `explained:'D-148'`): אין כיווץ רווחים ואין שורה נוספת.
  const { detectSparseLines } = require('../audit/sparse-lines');
  const sparseLines = detectSparseLines(pageModelResult.model.pages);
  for (const f of sparseLines.findings) {
    const rec = ledger.create('sparse-line', `line:${f.lineId}`, f.page, { severity: 'info', explained: 'D-148', ...f }, 'page-model');
    ledger.transition(rec.issue_id, 'persists', 'page-model', `שורה דלילה (מידע — שארית מוסברת, D-148): רווח ${f.lineGapPx}px מול חציון ${f.pageMedianPx}px בעמוד (×${f.ratio})`);
  }
  eventLog.emit('page-model', 'sparse-lines-detected', { checked: sparseLines.checked, found: sparseLines.findings.length, ratio: sparseLines.ratio });
  eventLog.emit('page-model', 'page-model-built', {
    schema: pageModelResult.model.schema,
    pages: pageModelResult.model.pages.length,
    geometryHash: pageModelResult.model.geometryHash.slice(0, 16),
    contentHash: pageModelResult.model.contentHash.slice(0, 16),
    validation: pageModelResult.validation.summary
  });

  // **TYP-SHAPING-01 (Stage C):** סיכום ה-shaping בפועל — אירוע מפורש
  // (אין שקר-שקט): אפס פריטים מעוצבים תחת impl='shaped' היא תקלה.
  if (finalShapedStats) {
    eventLog.emit('measure', 'shaped-measurement-summary', finalShapedStats);
    // **T3.1 (30.11 — AC-T3):** גרפמות שאף גופן רשום אינו מכסה — הפריט
    // הוצא ממסלול ה-shaping והוקרן כטקסט גלוי בכל היעדים (פולבק מפורש
    // ברמת המילה). האבחון חייב להיות גלוי: הוא נרשם כממצא בדוח
    // (ledger→findings→לשונית הבדיקה) — אין נפילה שקטה ואין כישלון עימוד
    // שלם בגלל תו בודד. דה-דופליקציה לפי itemId (הספק אוסף פעם לכל פריט).
    for (const d of (finalShapedStats.uncoveredDiagnostics || [])) {
      ledger.create('line-engine', `shaped-uncovered:${d.itemId}`, null, d, 'measure');
    }
  }

  // **B-05 (CHECKLIST שלב 0, 30.11) + B-07 (שלב B, 01.12):** חישוב modelSha (עמודים בלבד)
  // ו-modelHash (עמודים ואחריהם model.document) במעבר JSON.stringify אחד על כל עמוד.
  // כש-crypto.Hash תומך ב-.copy() (Node ושימת הדפדפן הזורמת) גם דחיסת ה-SHA-256 רצה פעם אחת בלבד.
  let modelSha = null;
  let modelHash = null;
  {
    const cryptoMod = require('crypto');
    const hPages = cryptoMod.createHash('sha256');
    const canCopy = typeof hPages.copy === 'function';
    const hFull = canCopy ? null : cryptoMod.createHash('sha256');
    for (const p of pageModelResult.model.pages) {
      const s = JSON.stringify(p);
      hPages.update(s);
      if (hFull) hFull.update(s);
    }
    const doc = pageModelResult.model.document;
    if (canCopy) {
      const hDoc = doc ? hPages.copy() : null;
      modelSha = hPages.digest('hex');
      if (hDoc) {
        hDoc.update(JSON.stringify(doc));
        modelHash = hDoc.digest('hex');
      } else {
        modelHash = modelSha;
      }
    } else {
      modelSha = hPages.digest('hex');
      if (doc) hFull.update(JSON.stringify(doc));
      modelHash = hFull.digest('hex');
    }
  }

  return {
    metadata, tokens, pages, ledger, events: eventLog,
    toc, numbers,
    tocPages: tocPagesAll,          // **S9:** עמודי תוכן־העניינים האמיתיים (אובייקטים בתוך pages)
    tocInsert: tocInsertInfo,       // **S9:** היכן הוכנסו וכמה
    bookIndex,                      // המפתחות שבסוף הספר, ומה לא זוהה
    numberingAudit,                 // **S9:** ממצאי pn-sequence/pn-overflow
    settings,
    contentHashIn: hashIn,
    contentPreserved,
    layoutHash: finalHash,
    modelSha,
    modelHash,
    plannedLayoutHash: planned.hash,
    chapterStates,                  // עימוד פרק יחיד: מצב המונים בכל פתיחת פרק
    geometryNeutralVerified,
    ornaments: ornamentPass,
    retreat: planned.retreat,
    sideNotes: sideNotePlacement,
    endnotePages: endnotePagesInfo,
    endnotePagesInfo,
    scope,
    customStyles: customStylesRes,  // **S11:** הסגנונות שהופעלו בפועל (כולל שגיאות אימות)
    stageSnapshots,                 // **S1-ח:** צילומי-מצב/deltas/הקשר-עמוד (או null)
    recommendations,                // **S11:** המלצות עריכה עם הוכחות (או null אם כובו)
    // **פרוסה 2:** חוזי התכנון + ה-trace
    planContracts,
    pageItemValidation,               // **שלב 6 פרוסה 2:** אימות החוזים מול ה-registry
    // **שלב 7:** מודל העמוד הסופי — immutable; המקרינים (שלב 8) יקראו בלבד.
    // לא עובר בסריאליזציה של ה-Worker (ui-result-v1) — ה-UI אינו צריך עדין
    // את המודל המלא; הייצוא והבדיקות צורכים אותו ישירות מהתוצאה.
    pageModel: pageModelResult.model,
    pageModelValidation: pageModelResult.validation,
    // טעם או ניקוד שהגופן של המילה אינו מכיל — דיווח בלבד, אינו משנה את העימוד
    missingMarks: findMissingMarks(pageModelResult.model, settings),
    plannerTrace: plannerTrace.enabled ? plannerTrace.toJSON() : plannerTrace.stats()
  };
}

module.exports = { typeset };
