// src/ui/app-shell.js — מעטפת האפליקציה (S10.1: לשוניות, ⚡, רינדור־קל, סנכרונים)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * ארבע לשוניות (REQ-UI-01): עורך / הגדרות / בדיקה / תצוגה.
 *
 * **F-06 — היקף הנתיבים למנוע (מאוכף בסריקת callgraph-scan):**
 * בקובץ זה requestTypeset נקרא **רק** מתוך onExplicitRetypeset (כפתור ⚡ —
 * נתיב מיידי בלי debounce) אשר משרת גם את onDocumentAction (הדבקה/ייבוא —
 * פעולות מסמך מפורשות). שינויי הגדרות עוברים דרך onSettingChanged בלבד:
 * קלים ⇒ רינדור־מחדש מרוכז (בלי מנוע); כבדים ⇒ סימון המתנה + ⚡ מהבהב.
 */

const { getDefaultSettings, findKey, getSettingDefs, PANELS: REG_PANELS } = require('../../engine/core/settings-registry');
const { sectionsOf, readSummaries, reconcile } = require('../../engine/decoration/toc-summaries');
const { scaleOf, rescale, untouched } = require('../store/shaar-text-scale');
const { migrate, splitSubtitleSize, mergeWithDefaults } = require('../../engine/output/project-io');
const { buildStatusStrip } = require('./status-strip');
const { createAppearanceManager, createUiIcon } = require('./appearance-manager');
const { generateTestDocument } = require('./test-doc-generator'); // **פער 1 (S6.1):** מסמכי בדיקה קבוע/רנדומלי — נושא 16 + SRS §16.1/§20.1
const { diffSettings } = require('./settings-persistence'); // **פער 2 (S6.1):** השתמרות הגדרות — SRS §17.1
const { buildEditorTab } = require('./editor-tab');
const { buildSettingsTab } = require('./settings-panel');
const { buildExtensionsPanel } = require('./extensions-panel');
const { importDocx, promoteBoldLines } = require('../../engine/import/docx-import');
const { applyEdit } = require('../../engine/audit/text-edits'); // **S11:** מקור יחיד טהור — בלי pipeline
const { buildPreviewTab } = require('./preview-tab');
// **D-03 (G-3/D-124ד):** עורך תיבות השער בתצוגה — גרירה/8 ידיות/איפוס; שמירה בהגדרות
const { createShaarBoxEditor } = require('./shaar-box-editor');
const { buildTestingTab } = require('./testing-tab');
const { buildProofTab } = require('./proof-tab'); // מצב הגהה
const { createSettingsStore, scopeOf, same } = require('../store/settings-store');
const { createProfiles, createProfileStorage } = require('../store/profiles');
const { attachSimpleSettings } = require('../simple');
const { lexDocument } = require('../../engine/parser/dfa-lexer');
const { BINDINGS } = require('./bindings.generated');
const BOOK_KEYS = ['_shaarTextScale', '_proofAccepted', '_tocSummaries', '_tocSummaryDrafts', '_edition', '_profile']; // של ספר אחד: נמחקים כשנפתח ספר אחר ואינם נכנסים לתבנית
const { buildEditGoal } = require('./edit-goal');
const { WorkerEngineClient, RESTART_ERROR } = require('./worker-client');
const { classifyChange, getDebounceMs } = require('./retypeset-policy'); // **D-186:** policyTable ירד — עזרת «מדיניות עדכון» נמחקה מהממשק
const { receivePageModel } = require('./page-model-transport'); // **שלב 8 פרוסה 2 (§4.3):** קליטת PageModel מעבר לגבול ה-Worker
// **D-05 (U-9):** גופנים מקומיים — קבצים/מערכת ← IndexedDB ← רישום דו-צדדי; ללא רשת.
const { createLocalFonts, hasHebrew } = require('./local-fonts');
const { buildFontChooser } = require('./font-chooser');
const { createLiveChapters } = require('./live-chapter');
// **D-121 (הכרעות #4+#5 — תמונות מסמך):** נכסי התמונות שהוסיף המשתמש
// חיים בתהליך הראשי (מקור בתים אחד) ומועברים לעימוד/ייצוא דרך ה-resolver
// הקנוני (transport מאומת זהות-תוכן; זהה נכס = אותו assetId במודל וב-PDF).
const { AssetResolver } = require('../../engine/assets/asset-resolver');
const { admitDocumentImage } = require('../../engine/assets/document-image-admission'); // **F-04:** שער קבלה אחד לתמונות המסמך

const TABS = [
  { id: 'editor', label: 'עורך', icon: 'editor' },
  { id: 'settings', label: 'הגדרות', icon: 'settings' },
  { id: 'proof', label: 'הגהה', icon: 'proof' },
  { id: 'testing', label: 'בדיקה', icon: 'testing' }
];

// **D-190 (04.12 — בקשת משתמש):** D-188 בוטל במלואו (ראה DECISIONS — ביצוע
// עתידי). PAGE_TYPE_LABELS הוסר יחד עם המספור הסופי במפת השבירות.

// **S75 (בקשה 3 — 12.11, פיצול ה-UI 40/60 כמראה GREEN):** התצוגה ירדה ממערכת
// הכרטיסיות והפכה לחלונית קבועה בצד שמאל (60% בברירת המחדל), גלויה תמיד;
// הכרטיסיות עורך/הגדרות/בדיקה בפאנל הימני (40%). מפריד גרירה ביניהם (בחירת
// המשתמש) מאפשר לשנות את החלוקה בעכבר — כמו #resizer של GREEN. מ-GREEN
// נלקח המראה החיצוני בלבד (צבעים/חלוקה) — לא צורת עימוד ההערות וכו'.
const SPLIT_KEY = 'tora-red-workspace-split';
const SPLIT_DEFAULT_PCT = 40; // רוחב הפאנל הימני (הכרטיסיות) באחוזים
const SPLIT_MIN_PCT = 18, SPLIT_MAX_PCT = 72;

function clampSplitPct(v) {
  if (!Number.isFinite(v)) return SPLIT_DEFAULT_PCT;
  return Math.min(SPLIT_MAX_PCT, Math.max(SPLIT_MIN_PCT, v));
}

function readSavedSplitPct() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SPLIT_KEY);
    return raw == null ? null : clampSplitPct(parseFloat(raw));
  } catch (e) { return null; }
}

/** הודעה על טעמים או ניקוד שהגופן אינו מכיל (result.missingMarks). */
function missingMarksNotice(list) {
  const parts = list.map((r) => i18n.tF('הגופן «{family}» אינו מכיל {what}: {n} מילים יודפסו בלי הסימן (למשל «{sample}»)', {
    family: r.family, what: r.taamim ? i18n.t('טעמים') : i18n.t('חלק מסימני הניקוד'), n: r.words, sample: r.sample
  }));
  return parts.join('. ') + '. ' + i18n.t('כדאי לבחור גופן שמכיל אותם, למשל Guttman Rashi או Noto Serif Hebrew.');
}

function createApp(doc, opts = {}) {
  const store = createSettingsStore({
    defs: getSettingDefs(), initial: getDefaultSettings(),
    locked: (def) => branchProfile === 'unified' && def.unifiedSupport === false
  });
  const settings = store.all(); // לקריאה בלבד: כל שינוי עובר דרך store
  const profiles = createProfiles({ store, base: getDefaultSettings(), storage: opts.storage ? createProfileStorage(opts.storage) : null });
  // **ענף preview (engine/legacy-parity-preview-20261119):** הענף מוגדר כסביבת
  // המנוע המאוחד. מרגע הפיכת המאוחד למנוע היחיד (הסרת legacy) אין עוד דגל
  // dispatch — branchProfile נשאר לתצוגה/לשמירת הגדרות לא-מחוברות בלבד.
  const branchProfile = opts.branchEngineProfile === 'unified' ? 'unified' : null;
  const branchBuildInfo = opts.branchBuildInfo || null; // { commit, builtAt } — מוזרק מ־build-info.json בזמן פריסה
  let text = '';
  let typesetInput = null;      // הטקסט וההגדרות של העימוד האחרון
  let result = null;            // תוצאה מסוריאליזת פרוטוקול (D-65)
  let pageModelObj = null;      // **שלב 8 פרוסה 2 (§4.4):** PageModel שהתקבל מה-Worker — מאומת וקפוא מחדש
  // **T1.2 (30.11 — AC-T5):** צבירת אבחוני הקרנה (pmr-*) למונה גלוי בפס המצב;
  // מתאפסת בכל עימוד חדש/ניקוי מסמך. וירטואליזציה: נספרים העמודים שרוכמו
  // בפועל בעימוד הנוכחי — המונה מתעדכן תוך כדי גלילה/רינדור.
  let modelDiagMap = new Map();
  function resetModelDiagnostics() {
    modelDiagMap = new Map();
    status.setDiagnostics(0, '');
  }
  const engineProfile = 'unified'; // **מנוע יחיד (2ae45b9):** אין עוד פרופיל legacy — קבוע לכל התוצאות
  // ==================== D-121 (הכרעות #4+#5 — תמונות מסמך) ====================
  // מאגר נכסי-התמונה של המסמך הנוכחי (resourcePath → bytes). הבתים מועברים
  // עם כל requestTypeset (AssetResolver — אותם בתים מודדים ומוטמעים ב-PDF),
  // והתצוגה/ייצוא ה-HTML פותרים אותם ל-data:URI מאותו מקור — מקור בתים אחד.
  const docAssetBytes = new Map(); // resourcePath → Uint8Array
  let docAssetResolver = new AssetResolver();
  // **F-04:** מטמון data:URI לפי זהות מערך הבתים — בעבר כל הקרנת עמוד קידדה
  // מחדש את התמונה ל-base64 (תמונה של 30MB ⇒ מחרוזת 40MB בכל ציור). WeakMap:
  // בתים שהוחלפו/נמחקו משתחררים יחד עם ה-URI שלהם.
  const docAssetUriCache = new WeakMap();
  /** סוג MIME לפי חתימת התוכן (לא לפי הסיומת) — אותו מקור כמו המדידה. */
  function imageMimeOf(u8, ref) {
    if (u8.length >= 4 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return 'image/png';
    if (u8.length >= 3 && u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return 'image/jpeg';
    if (u8.length >= 4 && u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) return 'image/gif';
    if (u8.length >= 2 && u8[0] === 0x42 && u8[1] === 0x4D) return 'image/bmp';
    if (u8.length >= 12 && u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) return 'image/webp';
    const m = /\.([a-z0-9]+)$/i.exec(String(ref));
    const ext = m ? m[1].toLowerCase() : '';
    return ext === 'png' ? 'image/png' : (ext === 'jpg' || ext === 'jpeg') ? 'image/jpeg' : 'application/octet-stream';
  }
  function resolveDocumentAssetUri(ref) {
    try {
      const b = docAssetBytes.get(String(ref));
      if (!b || !b.length) return null;
      const u8 = b instanceof Uint8Array ? b : new Uint8Array(b);
      const cached = docAssetUriCache.get(b);
      if (cached) return cached;
      let bin = '';
      const CH = 0x8000;
      for (let i = 0; i < u8.length; i += CH) bin += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
      const uri = `data:${imageMimeOf(u8, ref)};base64,${btoa(bin)}`;
      docAssetUriCache.set(b, uri);
      return uri;
    } catch (e) { return null; }
  }
  // **F-02 (D-05):** הפניות לגופנים מקומיים מהפרויקט האחרון שנפתח — נשמרות כל עוד
  // המשפחה בשימוש בהגדרות, גם אם אינה מותקנת בדפדפן הזה (הלוך-חזור זהה בבתים
  // בין מחשבים; הגופן עצמו לעולם לא נכנס לחבילה).
  let projectLocalFontRefs = [];
  /** משפחות הגופן המקומיות שבשימוש ההגדרות הנוכחיות — {family, subfamily?} (ללא בתים). */
  function computeLocalFontRefs() {
    const used = new Set();
    for (const d of getSettingDefs()) {
      const v = d && d.type === 'font' ? settings[d.id] : null;
      if (typeof v === 'string' && v.trim()) used.add(v.trim());
    }
    const out = [];
    for (const r of localFonts.list()) {
      if (used.has(r.family)) out.push(r.subfamily ? { family: r.family, subfamily: r.subfamily } : { family: r.family });
    }
    for (const r of projectLocalFontRefs) {
      if (r && used.has(r.family) && !localFonts.has(r.family)) out.push(r);
    }
    if (opts.imudLibrary && opts.imudLibrary.systemFontRefs) out.push(...opts.imudLibrary.systemFontRefs(used));
    return out; // הנרמול והמיון — במנוע (normalizeLocalFontRefs)
  }
  /** **F-04:** סך הבתים של תמונות המסמך הרשומות (לתקרת ההעברה ל-Worker). */
  function documentAssetBytesTotal() {
    let n = 0;
    for (const b of docAssetBytes.values()) n += (b && b.length) || 0;
    return n;
  }
  /** שם בטוח וייחודי תחת images/ (שימור שם המשתמש; מניעת התנגשות ודריסה). */
  function uniqueImageResourcePath(fileName) {
    const safeBase = String(fileName || 'image')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[\s\\/]+/g, '-')
      .replace(/[^A-Za-z0-9א-ת._-]+/g, '')
      .replace(/^[-.]+|[-.]+$/g, '') || 'image';
    const ext = (/\.([a-z0-9]+)$/i.exec(String(fileName || '')) || [null, 'png'])[1].toLowerCase();
    let candidate = `images/${safeBase}.${ext}`;
    let n = 2;
    while (docAssetBytes.has(candidate)) { candidate = `images/${safeBase}-${n}.${ext}`; n++; }
    return candidate;
  }
  /**
   * **D-121 (הכרעה #5 — יכולת הוספת תמונות):** קליטת קובץ תמונה מהעורך —
   * קריאת בתים, נתיב בטוח, רישום בשני המאגרים (resolver לעימוד/ייצוא +
   * מפת הבתים לתצוגה/HTML) והזרקת התחביר הקנוני `#images/<name>.c50#`
   * (מרכז, 50% מרוחב הטור) במקום הסמן — התמונה מעומדת מיד דרך פעולת
   * המסמך המפורשת (insert-text) בכל הנתיבים הקיימים.
   */
  async function onAddImageFile(file) {
    try {
      const name = file && file.name ? file.name : '';
      const m = /\.(png|jpe?g)$/i.exec(name);
      if (!m) {
        status.setNotice(i18n.t('הוספת תמונה נכשלה: פורמט נתמך הוא PNG או JPG/JPEG בלבד'));
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!bytes.length) { status.setNotice(i18n.t('הוספת תמונה נכשלה: הקובץ ריק')); return; }
      const resourcePath = uniqueImageResourcePath(name);
      // **F-04:** שער הקבלה (פורמט לפי תוכן, ממדים, סך הבתים) — לפני הרישום
      const adm = admitDocumentImage(resourcePath, bytes, documentAssetBytesTotal());
      if (!adm.ok) { status.setNotice(i18n.tF('הוספת תמונה נכשלה: {adm.reason}.', { 'adm.reason': adm.reason })); return; }
      const added = docAssetResolver.addBytes(resourcePath, bytes);
      if (!added || added.ok === false) {
        status.setNotice('הוספת תמונה נכשלה: ' + (added && added.message ? added.message : 'נכס לא חוקי'));
        return;
      }
      docAssetBytes.set(resourcePath, bytes);
      editor.insertAtCursor(`#${resourcePath}.c50#`);
      text = editor.getText();
      status.setNotice(i18n.tF('התמונה נוספה: {path} ({kb}KB) — ממורכזת ברוחב 50%. תחביר: #נתיב.50# = inline ברוחב 50%; #נתיב.r80# = צף 80% ימין; #נתיב.l30# = צף 30% שמאל; #נתיב# = inline בגודל טבעי; .l/.c/.r = צד, המספר = % מרוחב הטור', { path: resourcePath, kb: (bytes.length / 1024).toFixed(1) }));
      onDocumentAction('insert-text', text); // נתיב מסמך מפורש — עימוד מידי
    } catch (e) {
      status.setNotice('הוספת תמונה נכשלה: ' + (e && e.message ? e.message : String(e)));
    }
  }
  /**
   * **29.11 (השלמת D-121 — §7.4.1):** החלפת נכסי התמונות של המסמך ממערך
   * {path,bytes} (מייבוא פרויקט) — ניקוי הקודם ורישום מחדש בשני המאגרים
   * (resolver לעימוד/ייצוא + מפת הבתים לתצוגה/HTML) — מקור בתים אחד,
   * אותם בתים בדיוק שנשמרו בחבילה. נכס שלא נרשם (מסלול בלתי-חוקי) —
   * מדווח ומדולג, לא מפיל את הפרויקט.
   * @returns {{registered:number, skipped:Array<string>}}
   */
  function setDocumentAssets(assets) {
    const skipped = [];
    const rejected = []; // **F-04:** {path, code, message} — נדחו בשער הקבלה (מוצהר למשתמש)
    let registered = 0;
    let usedBytes = 0;
    try { docAssetBytes.clear(); docAssetResolver = new AssetResolver(); } catch (e) { /* best-effort */ }
    for (const a of (Array.isArray(assets) ? assets : [])) {
      try {
        const p = String(a && a.path || '');
        const b = a && a.bytes;
        const u8 = b instanceof Uint8Array ? b : (b && b.byteLength != null ? new Uint8Array(b) : null);
        if (!p || !u8 || !u8.length || !/^images\/[A-Za-z0-9א-ת._-]+$/.test(p)) { skipped.push(p || '(ריק)'); continue; }
        const adm = admitDocumentImage(p, u8, usedBytes);
        if (!adm.ok) { skipped.push(p); rejected.push({ path: p, code: adm.code, message: adm.message }); continue; }
        const added = docAssetResolver.addBytes(p, u8);
        if (!added || added.ok === false) { skipped.push(p); continue; }
        docAssetBytes.set(p, u8);
        usedBytes += u8.length;
        registered++;
      } catch (e) { skipped.push(String(a && a.path || '(שגיאה)')); }
    }
    return { registered, skipped, rejected };
  }
  /** **F-04:** תקציר עברי לתמונות שנדחו — ההודעה המלאה של הראשונה + מספר השאר. */
  function rejectedImagesNote(rejected) {
    if (!rejected || !rejected.length) return '';
    return ` · ${rejected[0].message}${rejected.length > 1 ? i18n.tF(' (ועוד {n} תמונות לא נטענו)', { n: rejected.length - 1 }) : ''}`;
  }

  /**
   * **29.11 (השלמת D-121 — §7.4.1):** פתיחת חבילת פרויקט ZIP מהקובץ —
   * פענוח ב-Worker (אותה נקודת קריאה של DOCX) והחלה כאן: מסמך (נתיב
   * 'open' מפורש), הגדרות (מיזוג ה-migrations/sanitize של project-io —
   * ערך בלתי-חוקי נפל לברירת מחדל ומדווח, לא בשקט), הרחבות, ערכה,
   * ותמונות המסמך (setDocumentAssets). עימוד מיידי בסוף — פרויקט שנפתח
   * מוצג, לא נטען לחצאין.
   */
  async function openProjectZipFile(bytes, fileName) {
    try {
      // **P1 (29.11):** נרמול הגנתי — ArrayBuffer גולמי (קריאות חיצוניות/בדיקות
      // חיות) הופך ל-Uint8Array; המוצר עצמו מעביר Uint8Array מ-pickBinaryFile.
      if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);
      if (!bytes || !bytes.length) { status.setNotice(i18n.t('פתיחת הפרויקט נכשלה: הקובץ ריק')); return false; }
      status.setEngineState('working', { label: 'פותח פרויקט…' });
      const res = await engine.requestImportProject({ bytes });
      if (!res || res.ok !== true) {
        status.setEngineState('idle');
        status.setNotice(i18n.tF('{msg} המסמך הנוכחי לא שונה.', { msg: (res && res.message) || i18n.t('פתיחת הפרויקט נכשלה: החבילה אינה מוכרת.') }));
        return false;
      }
      // נכסי התמונה קודם — העימוד שאחרי ההחלה צריך אותם ב-resolver
      const assetsRes = setDocumentAssets(res.docAssets || []);
      // **D-176 (BOOT-RACE-01):** סימון שפרויקט נפתח במפורש — מונע מברירות האתחול
      // המאוחרות או משחזור localStorage לדרוס את הגדרות הפרויקט שנפתח.
      userOpenedProject = true;
      pendingResetView = true;
      // הגדרות: מיזוג מלא דרך project-io כבר בוצע ב-Worker; כאן החלה ישירה
      // (settings שהתקבלו כבר merged+migrated — mergeWithDefaults רץ שם)
      const opened = { ...(res.settings || {}) };
      if (res.theme && res.theme['theme-set-id'] != null) opened['theme-set-id'] = res.theme['theme-set-id'];
      for (const k of BOOK_KEYS) if (!(k in opened)) opened[k] = undefined; // מה שנכתב לספר הקודם אינו עובר לספר שנפתח
      store.load(opened, 'project');
      // הרחבות: תוצאת importExtensions מה-Worker — אותה צורה ש-importFromText
      // מזין ל-setBundle; אין קריאת קובץ שנייה.
      if (res.extensions && res.extensions.ok) {
        extensions.setBundle(res.extensions, i18n.tF('ההרחבות מהפרויקט נטענו{file}.', { file: fileName ? ` («${fileName}»)` : '' }));
      }
      // **F-02 (D-05):** הפניות הגופנים המקומיים של הפרויקט — חסר בדפדפן הזה ⇒ מוצהר
      projectLocalFontRefs = Array.isArray(res.localFonts) ? res.localFonts.slice() : [];
      // במעטפת רשומה גם טביעת הקובץ של גופני Windows: גרסה אחרת של הגופן עלולה לשנות את העימוד
      const windowsRefs = projectLocalFontRefs.filter(r => r && r.hash);
      projectLocalFontRefs = projectLocalFontRefs.filter(r => r && !r.hash);
      let fontChanges = [];
      if (windowsRefs.length && opts.imudLibrary && opts.imudLibrary.systemFontRefs) {
        await loadAssetsForCurrentSettings();
        const here = new Map(opts.imudLibrary.systemFontRefs(windowsRefs.map(r => r.family)).map(r => [r.family, r.hash]));
        fontChanges = windowsRefs.filter(r => here.get(r.family) !== r.hash).map(r => `«${r.family}»`);
      }
      const missingLocal = projectLocalFontRefs.filter(r => r && r.family && !localFonts.has(r.family)).map(r => `«${r.family}»`);
      const fontNote = missingLocal.length
        ? i18n.tF(' · גופנים מקומיים שאינם מותקנים בדפדפן זה: {list} — יוצגו בגופן חלופי עד שיתווספו (הגדרות ← גופנים מקומיים)', { list: missingLocal.join(', ') })
        : fontChanges.length ? i18n.tF(' · הגופנים במחשב זה אינם אלה שבהם עומד הספר, והעימוד עשוי להשתנות: {list}', { list: fontChanges.join(', ') }) : '';
      // מסמך — נתיב מפורש
      text = String(res.text != null ? res.text : '');
      editor.setText(text);
      const assetNote = assetsRes.registered
        ? ` · ${i18n.tF('תמונות: {n} נטענו', { n: assetsRes.registered })}${assetsRes.skipped.length ? i18n.tF(', {m} דולגו', { m: assetsRes.skipped.length }) : ''}`
        : (assetsRes.skipped.length ? i18n.tF(' · תמונות: {assetsRes.skipped.length} דולגו', { 'assetsRes.skipped.length': assetsRes.skipped.length }) : '');
      const issueNote = (res.assetIssues && res.assetIssues.length) ? i18n.tF(' · אזהרות נכסים: {res.assetIssues.length}', { 'res.assetIssues.length': res.assetIssues.length }) : '';
      // **F-04/F-07:** הרחבות פגומות וערכי הגדרות שהוחזרו לברירת מחדל — מוצהרים, לא שקטים
      const extErr = res.extensions && res.extensions.ok === false
        ? ` · ${i18n.t('ההרחבות שבחבילה לא נטענו')}${res.extensions.errors && res.extensions.errors[0] && res.extensions.errors[0].message ? ` (${res.extensions.errors[0].message})` : ''}`
        : '';
      const reverted = Array.isArray(res.issues) ? res.issues.filter(i => i && i.action === 'reverted-to-default') : [];
      const setIssues = reverted.length
        ? i18n.tF(' · {n} ערכי הגדרות לא חוקיים הוחזרו לברירת המחדל ({keys})', { n: reverted.length, keys: reverted.slice(0, 3).map(i => i.key).join(', ') + (reverted.length > 3 ? '…' : '') })
        : '';
      status.setNotice(i18n.tF('הפרויקט נפתח{file}{rest} — מעומד כעת.', { file: fileName ? ` («${fileName}»)` : '', rest: assetNote + issueNote + rejectedImagesNote(assetsRes.rejected) + extErr + setIssues + fontNote }));
      onExplicitRetypeset(); // הצג מיידית
      return true;
    } catch (e) {
      status.setEngineState('idle');
      // **F-04:** כשל מהעובד מגיע כדחייה עם ההודעה העברית (userMessage) — היא
      // נאמרת לפני כל החלה, ולכן המסמך הנוכחי לא שונה. כשל אחר — הודעה עברית
      // והקוד הטכני בסוגריים (לאבחון).
      status.setNotice(e && e.userMessage
        ? i18n.tF('{e.userMessage} המסמך הנוכחי לא שונה.', { 'e.userMessage': e.userMessage })
        : i18n.tF('פתיחת הפרויקט נכשלה: שגיאה פנימית ({err}).', { err: e && e.message ? e.message : String(e) }));
      return false;
    }
  }
  let userOpenedProject = false; // **D-176 (BOOT-RACE-01)**
  let pendingResetView = true;   // **D-184 (E-07-ZOOM-RESET):** איפוס זום/גלילה רק במסמך חדש באמת
  let lightDirty = false, heavyDirty = false;
  let typesetGen = 0; // **S5.2 (5):** דור עימוד — מונה תוצאות שהושלמו; חוזה: st.gen (אודיט חי בוחן שינוי)
  let lightTimer = null;
  let lastLightRefreshMs = null;
  const perf = (typeof performance !== 'undefined' && performance.now) ? performance : { now: () => Date.now() };

  // ================= פער 2 (S6.1): השתמרות הגדרות — SRS §17.1 =================
  // בסיס = מצב ברירות-המחדל אחרי האתחול (applyLegacyDefaults source:'boot').
  // נשמר רק ההפרש של המשתמש מהבסיס — עדכון ברירות מחדל בגרסה חדשה לא נחסם.
  // בלי opts.settingsPersistence (Node/בדיקות ישנות) — כל המנגנון לא-פעיל.
  const persist = opts.settingsPersistence || null;
  let settingsBaseline = null; // null ⇒ עדיין לא הוחלו ברירות האתחול — אין שמירה
  let persistTimer = null;

  function captureSettingsBaseline() { settingsBaseline = { ...settings }; }

  function schedulePersistSettings() {
    if (!persist || !settingsBaseline) return;
    if (persistTimer != null) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => { persistTimer = null; persistSettingsNow(); }, 250);
  }

  function persistSettingsNow() {
    if (!persist || !settingsBaseline) return { ok: false, reason: 'inactive' };
    const diff = diffSettings(settingsBaseline, settings);
    const res = persist.save(diff);
    if (!res.ok) {
      status.setNotice(i18n.t('שמירת ההגדרות בדפדפן נכשלה — ההגדרות לא ישוחזרו לאחר ריענון.'));
    }
    return res;
  }

  /** שחזור ההפרש השמור מעל ברירות-המחדל (נקרא מה-boot אחרי applyLegacyDefaults).
   * מפתחות לא מוכרים ברישום נדלגים; מפתחות _ פנימיים (הרחבות) עוברים כמו שהם.
   * **T7.1 (30.11 — AC-U2, חיטוי פר-מפתח בשחזור localStorage):** כל ערך מאומת
   * מול הרישום (enum/מספר-טווח/bool/string/font) — ערך בלתי-חוקי (פריצה,
   * גרסה ישנה או פורמט שהשתנה) מושמט **לבדו** ואינו מגיע למנוע; אין דחיית
   * המטען כולו ואין החלה שקטה של ערך פגום. ההשמטות מדווחות בגלוי (פס המצב). */
  function restorePersistedSettings() {
    if (userOpenedProject) return { restored: 0, skipped: [], reason: 'project-already-opened' };
    if (!persist) return { restored: 0, skipped: [] };
    const diff = persist.load();
    if (!diff) return { restored: 0, skipped: [], defaultProfile: applyDefaultProfileAtStart() };
    const { rejected } = store.setMany(splitSubtitleSize(diff), 'restore');
    const invalid = rejected.filter((r) => r.reason !== 'unregistered').map((r) => r.key);
    const skipped = rejected.map((r) => (r.reason === 'unregistered' ? r.key : r.key + ':invalid-value'));
    const applied = Object.keys(diff).length - rejected.length;
    if (invalid.length) {
      // גלוי, לא שקט: המשתמש יודע שערך שמור הושמט ולמה (פס המצב)
      status.setNotice(i18n.tF('הושמטו {n} ערכי הגדרות שמורים שאינם חוקיים עוד ({keys}) — יושמו ברירות המחדל.', { n: invalid.length, keys: invalid.slice(0, 3).join(', ') + (invalid.length > 3 ? i18n.t(' ועוד') : '') }));
    }
    if (applied) {
      // **פער 2 (S6.1):** הגדרה ששוחזרה עשויה לדרוש גופן שטרם נטען (למשל החלפת
      // גוף הספר) — טעינה ברקע; כישלון אינו חוסם (fallback מערכת, מתועד).
      loadAssetsForCurrentSettings().catch(() => { /* fallback מערכת — מתועד */ });
      if (result) markHeavyDirty('הגדרות שמורות הוחלו — נדרש עימוד (⚡)');
    }
    return { restored: applied, skipped, invalid };
  }
  // ================= סוף פער 2 =================

  // בדיקות/Node: תעבורה inline (אותו פרוטוקול) — נטענת בעצלתיים כדי ש־bundle
  // הדפדפן לא יגרור את המנוע (שם רץ Worker אמיתי — ראו inline-transport.js).
  function makeDefaultTransport() {
    const { createInlineTransport } = require('./inline-transport');
    return createInlineTransport();
  }
  // **03.11(ג) (תיקון ייצוא PDF שנתלה):** לקוח יחיד לכל הצרכנים. בעבר נוצרו
  // שני WorkerEngineClient על אותו Worker — השני דרס את worker.onmessage
  // של הראשון, והתשובות ל-register-font של ספריית IMUD לעולם לא הגיעו
  // ⇒ loadFont נתלה ⇒ הייצוא נתקע אחרי "מייצר PDF במנוע…" בלי קובץ ובלי שגיאה.
  const engine = opts.engineClient || new WorkerEngineClient(opts.transport || makeDefaultTransport());

  // ================= חלקי ה־UI =================
  // **S1-ה (אודיט תפעולי סוכן 1):** onCancel — נתיב הביטול המפורש למשתמש (U-1);
  // engineVersion — מזהה גרסת הנכסים המוצג במידע הריצה (U-2).
  const engineVersion = opts.engineVersion || null;
  const status = buildStatusStrip(doc, {
    onExplicitRetypeset: () => onExplicitRetypeset(),
    onCancel: () => onCancelTypeset()
  }); // **D-186:** צ'יפ פרופיל «⚙ מנוע» הוסר; branchProfile נותר לנתיבי המנוע בלבד
  // **D-05 (U-9 / D-124ד) — גופנים מקומיים:** קובץ/גופן-מערכת ← IndexedDB ← רישום
  // דו-צדדי (מדידה אמיתית לפני העימוד — D-119 — והטמעה בייצוא PDF; ‏FontFace לתצוגה).
  // הקובץ לעולם לא עולה לרשת ולא נשמר בפרויקט (הפניה בשם המשפחה בלבד).
  const localFonts = createLocalFonts({
    engine,
    onNotice: (msg) => status.setNotice(msg),
    systemFonts: opts.systemFonts || null,
    isFamilyTaken: async (family) => !!(opts.imudLibrary && opts.imudLibrary.hasFont && await opts.imudLibrary.hasFont(family))
  });
  let fontChooser = null;
  function openFontChooser() {
    if (!fontChooser) {
      const system = opts.systemFonts || (typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function');
      fontChooser = buildFontChooser(doc, { system: system ? () => localFonts.systemChoices() : null, folder: localFonts.folderChoices, save: localFonts.saveChosen, has: localFonts.has, hasHebrew });
    }
    fontChooser.open();
  }
  // רשימת המשפחות המוטמעות (מתעדכנת ב-refreshFontCatalog) — למיזוג עם המקומיות בבוררים
  let catalogFontFamilies = [];
  // **ענף preview:** הצ'יפ מוצג מיד בעליה —   }

  const editor = buildEditorTab(doc, {
    onTextChange: (t) => { text = t; markHeavyDirty('טקסט השתנה'); live.onEdit(t); editGoal.update(t); },
    onDocumentAction: (action, payload) => onDocumentAction(action, payload),
    onImportTxt: () => opts.onRequestTxtImport && opts.onRequestTxtImport(),
    onImportDocx: () => opts.onRequestDocxImport && opts.onRequestDocxImport(),
    onDownloadTxt: () => opts.onDownloadText && opts.onDownloadText(),
    onClearDocument: () => onDocumentAction('clear', ''),
    onCaretMove: (charIndex) => onCaretMove(charIndex),
    summaries: {
      ai: opts.summaryAi || null,
      read: () => ({ saved: { ...readSummaries(settings) }, drafts: parseJson(settings._tocSummaryDrafts, {}), print: settings['toc-extended-enabled'] === true }),
      write: (saved, drafts) => {
        const json = (o) => (Object.keys(o).length ? JSON.stringify(o) : undefined);
        const { changes } = store.setMany({ _tocSummaries: json(saved), _tocSummaryDrafts: json(drafts) }, 'book');
        if (settings['toc-extended-enabled'] === true && changes._tocSummaries) markHeavyDirty('תקציר אושר או השתנה');
      },
      setPrint: (on) => store.set('toc-extended-enabled', on)
    },
    onJumpToPage: (pageIndex) => { switchTab('preview'); preview.scrollToPage(pageIndex); },
    // **פער 1 (S6.1):** מסמכי בדיקה — הזרקה דרך פעולת מסמך מפורשת (F-06)
    onGenerateTestDocument: (mode) => onGenerateTestDocument(mode),
    // **D-117-ב:** הקובץ הגדול — הורדה ופתיחה דרך פעולת מסמך מפורשת ('open')
    onOpenVeryLongDocument: () => onOpenVeryLongDocument(),
    // **D-121 (הכרעה #5 — יכולת הוספת תמונות למסמך):** העורך מציג את הכפתור;
    // הלוגיקה (קריאת בתים, נתיב בטוח, רישום נכס, הזרקת התחביר) ב-app-shell.
    onRequestImageImport: (file) => onAddImageFile(file),
    // **29.11 (השלמת D-121 — §7.4.1):** פתיחת פרויקט ZIP — הכפתור בעורך,
    // בחירת הקובץ ב-boot (F-06), הפענוח ב-Worker וההחלה — openProjectZipFile.
    onImportProject: () => opts.onRequestProjectImport && opts.onRequestProjectImport()
    // **D-190:** getTypeHints (D-188) הוסר — המרקרים הצבעוניים בוטלו עם D-188.
  });

  // ================= עריכה מיידית של פרק ומפרידי העמודים בעורך =================
  // הפרק שנערך מתעמד לבדו ב-Worker ומוחלף בתצוגה. המסמך נשאר «ממתין לעימוד»:
  // מספרי העמודים ותוכן העניינים מתעדכנים רק ב-⚡, והייצוא חסום עד אז.
  const live = createLiveChapters({
    requestChapter: (req) => engine.requestChapter(req, docAssetResolver),
    onPages: (model, changed, delta) => {
      pageModelObj = model;
      preview.updatePages(model, changed, delta !== 0);
      const at = live.caretToPage(editor.textarea.selectionStart || 0);
      if (at != null) {
        // העריכה נראית מיד: אם אף עמוד של הפרק אינו על המסך, התצוגה עוברת לעמוד של הסמן
        if (!changed.some((i) => preview.isPageVisible(i))) preview.scrollToPage(at);
        preview.setCaretHighlight(at);
      }
      status.setPages(model.pages.length);
    },
    onMarks: (segments, changed, moving) => {
      const pages = canonicalPages();
      for (const seg of segments) {
        for (const m of seg.marks) {
          const p = pages[m.pageIndex] || {};
          m.label = String(p.folioDisplay || p.pageNumber || m.pageIndex + 1);
        }
      }
      editor.setPageMarks(segments, changed, moving);
    },
    onNotice: (kind, info) => {
      if (kind === 'done') return;
      status.setNotice(kind === 'pages'
        ? i18n.tF('הפרק עודכן, ומספר העמודים בו השתנה ב-{n}. מספרי העמודים ותוכן העניינים יתוקנו בעימוד מחדש (⚡).', { n: info > 0 ? `+${info}` : String(info) })
        : kind === 'structure' ? i18n.t('הכותרות או פרטי הספר השתנו. התצוגה תתעדכן בעימוד מחדש (⚡).')
          : kind === 'many' ? i18n.t('השתנו פרקים רבים. התצוגה תתעדכן בעימוד מחדש (⚡).')
            : i18n.tF('הפרק עוד לא התעדכן בתצוגה: {err}', { err: info && info.message ? info.message : String(info) }));
    }
  });

  const settingsPanel = buildSettingsTab(doc, {
    getSettings: () => settings,
    onSettingChanged,
    onResetField,
    onSaveTemplate: () => opts.onSaveTemplate && opts.onSaveTemplate(saveTemplateJson()),
    onSaveAsDefault: () => saveCurrentAsDefault(),
    onLoadTemplate: () => opts.onLoadTemplate && opts.onLoadTemplate(),
    onOpenBuilder: () => opts.onOpenBuilder && opts.onOpenBuilder(),
    // **D-05:** ממשק הגופנים המקומיים לחלק הניהול בלוח (קליטה/רשימה/הסרה)
    localFonts: {
      list: () => localFonts.list(),
      addFromFile: (file) => localFonts.addFromFile(file),
      choose: () => openFontChooser(),
      onChange: (cb) => localFonts.onChange(cb),
      remove: (family) => localFonts.remove(family),
      windowsFonts: !!(opts.imudLibrary && opts.imudLibrary.hasSystemFonts) // זמינים גם בלי לשמור אותם
    },
    onOpenImports: () => opts.onOpenImports && opts.onOpenImports(),
    // **03.11 (EXT-14):** ספריית IMUD — בוררי עיצובים + ברירות המקור + הודעות
    imudLibrary: opts.imudLibrary || null,
    previewFont: opts.imudLibrary && opts.imudLibrary.previewFont, // דוגמת הגופן ברשימות הבחירה
    onNotice: (msg) => status.setNotice(msg),
    onApplyLegacyDefaults: (imported) => applyLegacyDefaults(imported, { source: 'panel' })
  });
  // סרגל הפרופיל והממשק הפשוט, באותה לשונית
  const withFilled = (keys) => keys.flatMap((k) => [k, ...store.filledBy(k)]);
  const simple = attachSimpleSettings(doc, {
    settingsRoot: settingsPanel.root, storage: opts.storage || null, profiles,
    onApply: applyProfile, onEdit: editProfiles, confirmAction: opts.confirmAction,
    getSettings: () => settings,
    getBaseline: () => ({ ...getDefaultSettings(), ...profiles.values() }),
    getTextMeta: () => lexDocument(editor.getText().slice(0, 4000)).metadata,
    onChange: (keys, value) => (keys.length === 1 ? store.set(keys[0], value) : store.setMany(Object.fromEntries(keys.map((k) => [k, value])), 'user')),
    onReset: (keys) => {
      const base = { ...getDefaultSettings(), ...profiles.values() };
      store.setMany(Object.fromEntries(withFilled(keys).map((k) => [k, base[k]])), 'user');
    },
    previewFont: opts.imudLibrary && opts.imudLibrary.previewFont,
    onMore: (group) => settingsPanel.openGroup(group),
    onChooseFonts: () => openFontChooser()
  });

  /** טעינת כל הגופנים שההגדרות הנוכחיות דורשות — גם מחסניות (loadFontStack פותר
   * מול הקטלוג). מקור יחיד לשני הצרכנים: applyLegacyDefaults ושחזור ההגדרות
   * השמורות (פער 2 — הגדרה ששוחזרה עשויה לדרוש גופן שטרם נטען). */
  // כל הגדרת גופן שברישום. רשימה ידנית החסירה את גופני הסימן, התוכן, המפתחות וההערות השניות,
  // והם נמדדו בגופן אחר אחרי פתיחה מחדש.
  const FONT_SETTING_KEYS = getSettingDefs().filter((d) => d.type === 'font').map((d) => d.id);
  const DESIGN_REF = /^imud:([^:]+):(.+)$/;
  /** הגופנים והעיצובים שההגדרות הנוכחיות צריכות: אחרי פתיחת ספר, שחזור או פרופיל איש לא בחר אותם ברשימה. */
  async function loadAssetsForCurrentSettings() {
    if (opts.imudLibrary && typeof opts.imudLibrary.ensureDesign === 'function') {
      for (const v of new Set(Object.values(settings))) {
        const ref = typeof v === 'string' && DESIGN_REF.exec(v);
        if (ref) try { await opts.imudLibrary.ensureDesign(ref[1], ref[2]); } catch (e) { /* התצוגה מדווחת על עיצוב שלא נמצא */ }
      }
    }
    if (!opts.imudLibrary || typeof opts.imudLibrary.loadFontStack !== 'function') return;
    const seen = new Set();
    // גם גופנים שנכתבו בתוך הטקסט («<שם הגופן>… </>») או בסגנון מותאם: בלי טעינה הם נמדדים בגופן אחר
    const styleFonts = (String(settings._customStyles || '').match(/"fontName"\s*:\s*"[^"]+"/g) || []).map((m) => m.replace(/^.*:\s*"|"$/g, ''));
    const tagFonts = new Set([...String(text || '').matchAll(/<([^<>/{};\n][^<>{};\n]{0,94})>/g)].map((m) => m[1].trim()));
    for (const v of [...FONT_SETTING_KEYS.map((k) => settings[k]), ...styleFonts, ...tagFonts]) {
      if (!v || seen.has(v)) continue;
      seen.add(v);
      if (localFonts.has(v)) { await localFonts.ensureRegistered(v); continue; } // קובץ שהמשתמש הוסיף קודם לספרייה ולתחליפים
      try { await opts.imudLibrary.loadFontStack(v); } catch (e) { /* גופן חיצוני — fallback מערכת, מתועד */ }
    }
    if (settings['ornaments-as-font'] === true && opts.imudLibrary.loadOrnamentFont) await opts.imudLibrary.loadOrnamentFont();
  }

  /** **03.11(ד):** החלת ברירות המחדל המקוריות — נתיב יחיד לשני הקוראים:
   * כפתור הפאנל והאתחול בעלייה (boot). אחרי ההחלה נטענים כל הגופנים
   * שההגדרות החדשות דורשות (גוף/כותרות/כותרות-עליונות/שערים) — בלי זה
   * הערכים נכונים אבל הדפדפן מציג גופן מערכת ו"החלפת גופן לא עושה כלום".
   * @param {object} imported - הגדרות מיובאות (importImudSettings)
   * @param {{source?:string, retypeset?:boolean}} [opts2] - panel: כן עימוד; boot: עימוד רק אם יש טקסט
   */
  async function applyLegacyDefaults(imported, opts2 = {}) {
    // **D-176 (BOOT-RACE-01):** אם פרויקט נפתח כבר לפני סיום העלייה, אין לדרוס
    // את הגדרותיו בברירות העלייה — נלכד רק בסיס האתחול ונטענים גופני הפרויקט.
    if (opts2.source === 'boot' && userOpenedProject) {
      if (settingsBaseline == null) settingsBaseline = { ...getDefaultSettings(), ...(imported || {}) };
      loadProfileBase();
      await loadAssetsForCurrentSettings();
      return { applied: false, reason: 'project-already-opened' };
    }
    // **F-07 (AC-X8 — «השינוי מוצהר לפני שהוא קורה»):** החלפת ערכת סגנון / ברירות
    // המקור מהלוח דורסת עד ~250 הגדרות. הגדרות שהמשתמש שינה בעצמו (שונות מבסיס
    // האתחול) ושהערכה תחליף — נמנות לפני ההחלה, ונדרש אישור (opts.confirmAction;
    // בדפדפן window.confirm). ביטול ⇒ שום הגדרה לא משתנה. בעלייה אין שאלה.
    if (opts2.source !== 'boot' && settingsBaseline && typeof opts.confirmAction === 'function') {
      const before = { ...settingsBaseline, ...profiles.values() }; // מה שהפרופיל קבע אינו שינוי של המשתמש
      const own = Object.keys(imported || {}).filter(k => !k.startsWith('_')
        && !same(settings[k], before[k]) && !same(imported[k], settings[k]));
      if (own.length) {
        const ok = opts.confirmAction(i18n.tF('החלת הערכה תחליף {what} בעצמך: {names}.\nלהמשיך?', { what: own.length === 1 ? i18n.t('הגדרה אחת ששינית') : i18n.tF('{n} הגדרות ששינית', { n: own.length }), names: namesOf(own) }));
        if (!ok) {
          status.setNotice(i18n.t('החלת הערכה בוטלה — ההגדרות לא שונו.'));
          return { applied: false };
        }
      }
    }
    store.setMany(imported || {}, opts2.source === 'boot' ? 'boot' : 'style-set');
    await loadAssetsForCurrentSettings();
    const wantRetypeset = opts2.retypeset !== undefined ? opts2.retypeset : true;
    if (wantRetypeset) onExplicitRetypeset();
    // **S5.2 (4):** מרוץ אתחול: החלה עם {retypeset:false} כשכבר קיימת תוצאה
    // (המשתמש הדביק במהלך האתחול) — ההגדרות השתנו אך שום דגל לא סומן ⇒
    // פער שקט בין התצוגה לבין מה שייצא. סימון כבד: ⚡ מהבהב עד עימוד.
    else if (result) markHeavyDirty('ברירות המחדל הוחלו — נדרש עימוד (⚡)');
    // **פער 2 (S6.1):** boot ⇒ בסיס ההפרש (ברירות המחדל הן נקודת האפס);
    // panel ⇒ בחירת ערכת/ברירות היא פעולה מפורשת — שמירה מיידית (SRS §17.1
    // "preset toggles"; בלי debounce — המשתמש לחץ והלך).
    if (opts2.source === 'boot') { if (settingsBaseline == null) captureSettingsBaseline(); loadProfileBase(); }
    else persistSettingsNow();
    return { applied: true };
  }

  const namesOf = (keys) => keys.slice(0, 6).map((k) => i18n.t((BINDINGS.find((b) => b.id === k) || { labelHe: k }).labelHe)).join(', ')
    + (keys.length > 6 ? ' ' + i18n.tF('ועוד {n}', { n: keys.length - 6 }) : '');

  // **S11:** סקציית הרחבות מסמך — בתחתית לשונית ההגדרות (מנותק מ־12 פאנלי הרישום).
  // שינוי הרחבות = כבד (F-06): אין עימוד אוטומטי — ⚡ בלבד.
  // **S5.2 (4):** האירוע ההתחלתי של הפאנל (bundle=null בבנייה) אינו "שינוי" —
  // בלי זה כל אפליקציה נולדת "מלוכלכת" (⚡ מהבהב בריק, לפני שאפשר בכלל לייצא
  // משהו) ודגל הכבד מאבד משמעות לחייץ הייצוא ולמרוץ האתחול.
  let extensionsHadBundle = false;
  const extensions = buildExtensionsPanel(doc, {
    onBundleChange: (bundle) => {
      store.setMany({
        _customStyles: bundle && bundle.styles.length ? JSON.stringify(bundle.styles.map(s => ({
          id: s.id, name: s.name, trigger: s.trigger, layoutMode: s.layoutMode,
          style: s.style, counter: s.counter, linkedOrnaments: s.linkedOrnaments, infoBox: s.infoBox
        }))) : undefined,
        _customPages: bundle && bundle.pages.length ? JSON.stringify({ pages: bundle.pages }) : undefined
      }, 'extensions'); // **פער 2 (S6.1):** הרחבות הן חלק מההגדרות — נשמרות גם כן
      if (bundle) { extensionsHadBundle = true; markHeavyDirty('הרחבות השתנו'); }
      else if (extensionsHadBundle) { extensionsHadBundle = false; markHeavyDirty('הרחבות הוסרו'); }
    },
    onRequestImport: () => opts.onRequestExtensionsImport && opts.onRequestExtensionsImport(),
    onExport: () => opts.onSaveExtensions && opts.onSaveExtensions(extensions.exportText()),
    onShare: () => { status.setNotice(extensions.shareText()); }
  });
  // **D-189 (04.12):** ההרחבות — קבוצה בטור הסמלים של לוח ההגדרות (מועברות
  // לאזור התוכן; במצב שאינו rail הן בתחתית הזרימה כמו שהיו). סדר הקבוצות
  // המלא: גופנים מקומיים → 12 מדורי רישום → מגבלות → הרחבות מסמך.
  if (settingsPanel && typeof settingsPanel.attachRailSection === 'function') {
    settingsPanel.attachRailSection(extensions.root, { key: 'EXTENSIONS', label: 'הרחבות מסמך (סגנונות מותאמים · עמודים · תמונות)', icon: 'puzzle' });
  } else {
    settingsPanel.root.appendChild(extensions.root);
  }

  // **D-03 (G-3/D-124ד): עורך תיבות השער** — שכבת-על על תיבת הטקסט של כל שער
  // בתצוגה (8 ידיות + גרירה + איפוס פר-תיבה). המיקום נשמר ל-shaar-box-positions
  // (מזהה שער פרטני) ⇒ localStorage + פרויקט ZIP; החלה ב⚡ כמו כל שינוי כבד (F-06).
  const shaarBoxEditor = createShaarBoxEditor({
    doc,
    isEnabled: () => settings['enable-shaar-box-editor'] !== false,
    getPage: (i) => (pageModelObj && pageModelObj.pages && pageModelObj.pages[i]) || null,
    getPipelinePage: (i) => (result && result.pages && result.pages[i]) || null,
    getPositions: () => String(settings['shaar-box-positions'] || ''),
    onCommit: (json) => store.set('shaar-box-positions', json),
    onNotice: (msg) => status.setNotice(msg)
  });
  const preview = buildPreviewTab(doc, {
    // **D-186 (פירוק השורה העליונה):** כפתור ⚡ «עדקן ועמד מחדש» — ירד
    // מהבר העליון ומוצג בקצה הימני של השורה המרחפת של התצוגה (אייקון בלבד).
    retypesetButton: status.bolt,
    // **D-03:** העורך נקשר לכל עמוד שנרנדר (מלא/וירטואלי כאחד)
    onPageElement: (el, pageIndex) => shaarBoxEditor.attach(el, pageIndex),
    onActivatePage: (pageIndex) => onActivatePage(pageIndex),
    onDebugDownload: (pageIndex) => opts.onDebugDownload && opts.onDebugDownload(buildDebugJson(pageIndex), pageIndex),
    // **S12 (REQ-EXP-01..04):** נתיב הייצוא האחיד — מקור יחיד לטקסט/הגדרות/הרחבות.
    onExport: (kind) => onExportRequest(kind),
    // **שלב G (29.11 — TYP-SHAPING-01):** ספק גופנים מעוצבים למקרין — התצוגה
    // החיה מציירת GID-ים מהמודל (מתארי גליף) במקום shaping של הדפדפן.
    shapedGlyphs: (opts.imudLibrary && typeof opts.imudLibrary.shapedFontProvider === 'function')
      ? opts.imudLibrary.shapedFontProvider() : null,
    // **D-121 (הכרעה #4):** פותר נכסי-תמונה של המסמך (resourcePath → data:URI)
    // למקרין התצוגה — אותם בתים שנשלחים לעימוד/ייצוא (מקור בתים אחד).
    resolveDocumentAsset: (ref) => resolveDocumentAssetUri(ref),
    // **פרוסה 3 (§2.3/§2.6-5):** שגיאת פרופיל ודיאגנוסטיקות מקרין המודל — גלויות
    // בפס המצב (אין השתקה; שום פריט לא נעלם בשקט).
    onProfileError: (msg) => status.setNotice('שגיאת תצוגה: ' + msg),
    onModelDiagnostic: (pageIndex, d) => {
      // **שלב G (29.11):** אבחון גלוי ומפורט — גוף/גליף חסר מדווח עם זהות
      // וסיבה (לא רק סוג) — אחרת אין למשתמש/מאמת דרך לדעת מה נפל ולמה.
      // **T1.2 (30.11):** בנוסף להודעה — צבירה במונה גלוי בפס המצב
      // (דה-דופליקציה לפי kind+זהות; ספירת מופעים) — אין השתקה.
      const detail = [
        d.fontId != null ? i18n.tF('גופן {font}', { font: String(d.fontId).slice(0, 18) }) : null,
        d.gid != null ? `gid ${d.gid}` : null,
        d.reason ? i18n.tF('סיבה: {d.reason}', { 'd.reason': d.reason }) : null,
        d.error ? i18n.tF('שגיאה: {d.error}', { 'd.error': d.error }) : null
      ].filter(Boolean).join(' · ');
      const key = `${d.kind}|${d.fontId != null ? d.fontId : ''}|${d.gid != null ? d.gid : ''}|${d.reason || d.error || ''}`;
      const prev = modelDiagMap.get(key) || { count: 0, sample: null, pages: new Set() };
      prev.count += 1;
      prev.pages.add(pageIndex);
      prev.sample = prev.sample || { kind: d.kind, detail };
      modelDiagMap.set(key, prev);
      const total = Array.from(modelDiagMap.values()).reduce((a, v) => a + v.count, 0);
      const kindsLine = Array.from(modelDiagMap.entries())
        .slice(0, 6).map(([k, v]) => `${k.split('|')[0]} ×${v.count}`).join(' · ');
      status.setDiagnostics(total, `אבחוני pmr-* (דה-דופליקציה לפי סוג+זהות):\n${kindsLine}${modelDiagMap.size > 6 ? ` · +${modelDiagMap.size - 6} סוגים נוספים` : ''}`);
      if (prev.count === 1) {
        status.setNotice(i18n.tF('אבחון תצוגה (עמוד {page}): {kind}{detail}', { page: pageIndex + 1, kind: d.kind, detail: detail ? ' — ' + detail : '' }));
      }
    }
  });

  const testing = buildTestingTab(doc, {
    onActivateFinding: (f) => activateFinding(f), // כלל 2: נתיב ההפעלה האחיד
    onJumpPage: (pageIndex) => { // **E-02 (V18):** מעקב לפי פרק — קפיצה לעמוד פתיחת הפרק
      if (pageIndex == null || !Number.isFinite(Number(pageIndex))) return;
      switchTab('preview');
      preview.scrollToPage(Number(pageIndex));
    },
    onApplyRecommendation: (rec) => applyRecommendation(rec), // **S11:** החלה על המקור
    onComputeRecommendations: (o) => runRecommendations({ force: !!(o && o.force), background: false }), // **B-01:** חישוב ידני
    onCancelRecommendations: () => cancelRecommendations({ userInitiated: true }) // **B-01:** ביטול שיתופי
  });

  // ================= מצב הגהה =================
  const editGoal = buildEditGoal(doc, { getText: () => editor.getText() });
  editor.countersRow.after(editGoal.root);
  // סימוני «בסדר כך» נשמרים במפתח פנימי: עוברים בשמירת הפרויקט, והמנוע אינו קורא אותם.
  const proof = buildProofTab(doc, {
    getText: () => editor.getText(),
    getOptions: () => ({ fnOpen: settings['fn-delim-open'], fnClose: settings['fn-delim-close'], endnotePrefix: settings['en-line-prefix'] }),
    getAccepted: () => {
      try { const a = JSON.parse(settings._proofAccepted || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
    },
    setAccepted: (keys) => {
      store.setMany({ _proofAccepted: keys.length ? JSON.stringify(keys) : undefined }, 'book');
    },
    onGoto: (start, end) => { switchTab('editor'); editor.selectRange(start, end); },
    onReplaceText: (next, message) => {
      text = next;
      editor.setText(next);
      markHeavyDirty('הטקסט תוקן בהגהה'); // F-06: אין עימוד אוטומטי
      live.onEdit(next);
      status.setNotice(message);
    },
    layout: {
      onProofPdf: () => onExportRequest('pdf', true),
      onEditGoal: (s) => editGoal.start(s),
      state: () => ({ ready: !!result, fresh: !!typesetInput && text === typesetInput.text && !heavyDirty && !lightDirty }),
      requestMap: () => engine.requestProofMap(),
      requestSuggest: (item, o) => engine.requestProofSuggest(item, { ...o, abbreviations: proofAbbreviations().on ? proofAbbreviations().text : '' }),
      pageLabel: (i) => { const p = canonicalPages()[i]; return String((p && (p.folioDisplay || p.pageNumber)) || i + 1); },
      onPage: (i) => { onActivatePage(i); preview.scrollToPage(i); },
      getAbbreviations: proofAbbreviations,
      setAbbreviations: (a) => store.setMany({ _proofAbbreviations: JSON.stringify(a) }, 'book'),
      getModel: () => pageModelObj,
      getEdition: () => parseJson(settings._edition, null),
      setEdition: (s) => store.setMany({ _edition: JSON.stringify(s) }, 'book')
    }
  });
  function parseJson(s, fallback) { try { const o = JSON.parse(s || ''); return o && typeof o === 'object' ? o : fallback; } catch (e) { return fallback; } }
  /** לפני עימוד: תקציר של סימן ששמו השתנה עובר לשם החדש. מחזיר כמה תקצירים כדאי לבדוק שוב. */
  function syncSummaries() {
    if (settings['toc-extended-enabled'] !== true || !settings._tocSummaries) return 0;
    const r = reconcile(sectionsOf(text), readSummaries(settings));
    if (r.moved) store.setMany({ _tocSummaries: JSON.stringify(r.saved) }, 'book');
    return r.changed.length + r.lost.length;
  }
  /** רשימת ראשי התיבות להצעות ההגהה. כבויה עד שהכותב עבר עליה והפעיל אותה. */
  function proofAbbreviations() {
    try { const a = JSON.parse(settings._proofAbbreviations || ''); if (a && typeof a.text === 'string') return { on: !!a.on, text: a.text }; } catch (e) { /* עוד לא נשמרה */ }
    return { on: false, text: require('../../audit/abbreviations').DEFAULT_LIST };
  }

  // ================= בניית שלד =================
  const root = doc.createElement('div');
  root.className = 'app';
  root.dir = 'rtl';

  // **D-186 (04.12 — בקשת משתמש, פירוק השורה העליונה):** אין עוד בר עליון.
  // הלוגו עבר לשורת הכרטיסיות (מימין לתוויות הטאבים), כפתור «מראה» הפך
  // לכרטיסייה לצד שלוש הכרטיסיות, כפתור ⚡ עבר לשורה המרחפת של התצוגה,
  // פס המצב ירד לשורה דקה בתחתית חלונית התצוגה, ו«מדיניות עדכון (קל/כבד)»
  // וצ'יפ «⚙ מנוע» נמחקו מהממשק כליל (מזהה הבנייה נותר ב-build-info.json).
  const appearance = createAppearanceManager(doc, {
    appRoot: root,
    // **D-193 (04.12 — בקשת משתמש):** בורר השפה במגירת המראה — החלפה
    // דרך כאן: שמירת המסמך והלשונית ב-handoff של sessionStorage, קביעת
    // השפה ב-localStorage וריענון העמוד — ה-boot משחזר את המסמך ומעמד
    // מחדש (ההגדרות שמורות ממילא ב-localStorage, SRS §17.1).
    onLanguageChange: (lang) => {
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          const txt = (editor && typeof editor.getText === 'function') ? editor.getText() : '';
          if (txt) window.sessionStorage.setItem('imudify-lang-text-handoff', txt);
          window.sessionStorage.setItem('imudify-lang-tab-handoff', activeTab || 'editor');
          window.sessionStorage.setItem('imudify-lang-scroll-handoff', String(splitPct != null ? splitPct : 40));
        }
      } catch (e) { /* אחסון חסום — הריענון יעלה ריק (מתועד) */ }
      try { persistSettingsNow && persistSettingsNow(); } catch (e) { /* כבר נשמר ב-debounce */ }
      i18n.setLang(lang);
      if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
        window.location.reload();
      }
    },
    onChange: (key, cfg) => {
      // סנכרון תגי שבירת העמוד בעורך (AC-X7) בעת שינוי גופן עורך או צפיפות
      if ((!key || key === 'editorFont' || key === 'density' || key === 'editorFrame')
        && editor && typeof editor.refreshBreakOverlay === 'function') {
        editor.refreshBreakOverlay();
      }
      // **D-185 (panelForm):** החלפת צורת לוח ההגדרות — סנכרון הפאנל (מצב
      // כרטיסיות בלעדי) ורענון הפעלת הלשוניות (מצב חלון צף: העורך נשאר
      // גלוי מתחת ללוח ההגדרות).
      if (!key || key === 'panelForm') {
        if (settingsPanel && typeof settingsPanel.setPanelForm === 'function') {
          settingsPanel.setPanelForm(cfg && cfg.panelForm);
        }
        if (activeTab) switchTab(activeTab);
      }
    }
  });

  // **D-186:** הלוגו — נבנה כאן; מוצמד לשורת הכרטיסיות מימין לתוויות (ראה טאבבר).
  const title = doc.createElement('h1');
  title.className = 'app-title app-title--brand';
  title.setAttribute('aria-label', i18n.t('Imudify — תוכנת עימוד תורנית'));
  const brandWord = doc.createElement('span');
  brandWord.className = 'app-brand-wordmark';
  brandWord.setAttribute('aria-hidden', 'true');
  brandWord.textContent = 'Imudify';
  title.appendChild(brandWord);

  // **D-185 (חלון צף):** פס כותרת ללוח ההגדרות במצב חלון — כותרת + כפתור
  // סגירה (חזרה לעורך). מוזרק ראשון בשורש הפאנל; מוצג ב-CSS רק כאשר
  // data-ui-panel-form="window" פעיל. לא נוגע בחוזה הפקדים/החיפוש.
  const settingsWinBar = doc.createElement('div');
  settingsWinBar.className = 'settings-window-bar';
  const settingsWinTitle = doc.createElement('span');
  settingsWinTitle.className = 'settings-window-title';
  settingsWinTitle.textContent = i18n.t('הגדרות — חלון צף');
  const settingsWinClose = doc.createElement('button');
  settingsWinClose.type = 'button';
  settingsWinClose.className = 'btn btn--ghost btn--icon settings-window-close';
  // **D-191:** ✕ → close (הקיים).
  settingsWinClose.appendChild(createUiIcon(doc, 'close', 14));
  settingsWinClose.setAttribute('aria-label', i18n.t('סגור את חלון ההגדרות וחזור לעורך'));
  settingsWinClose.title = i18n.t('סגירת החלון (חזרה לעורך)');
  settingsWinClose.addEventListener('click', () => switchTab('editor'));
  settingsWinBar.appendChild(settingsWinTitle);
  settingsWinBar.appendChild(settingsWinClose);
  if (settingsPanel.root && typeof settingsPanel.root.insertBefore === 'function' && settingsPanel.root.children) {
    settingsPanel.root.insertBefore(settingsWinBar, settingsPanel.root.children[0] || null);
  }

  const tabbar = doc.createElement('nav');
  tabbar.className = 'tabbar';
  tabbar.setAttribute('role', 'tablist');
  tabbar.setAttribute('aria-label', i18n.t('לשוניות ראשיות'));
  const tabBtns = new Map();
  for (const t of TABS) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'tabbtn';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', t.id === 'editor' ? 'true' : 'false');
    b.dataset.tab = t.id;
    const ico = createUiIcon(doc, t.icon || t.id, 15);
    ico.classList.add('tab-icon');
    const lbl = doc.createElement('span');
    lbl.className = 'tab-label';
    lbl.textContent = i18n.t(t.label); // **D-193:** תווית לשונית מתורגמת
    b.appendChild(ico);
    b.appendChild(lbl);
    b.addEventListener('click', () => switchTab(t.id));
    tabbar.appendChild(b);
    tabBtns.set(t.id, b);
  }
  // **D-186:** הלוגו בראש שורת הכרטיסיות (מימין לתוויות — הילד הראשון ב-RTL),
  // וכפתור «מראה» מומר לכרטיסייה לצד שלוש הכרטיסיות (פותח את מגירת המראה).
  tabbar.insertBefore(title, tabbar.firstChild);
  appearance.button.classList.add('tabbtn--appearance');
  tabbar.appendChild(appearance.button);

  // **S75 (בקשה 3):** מבנה חדש — סביבת עבודה מפוצלת: ימין = מערכת הכרטיסיות
  // (עורך/הגדרות/בדיקה, מתחלפות כרגיל); מפריד גרירה; שמאל = התצוגה, חלונית
  // קבועה שגלויה כל הזמן (ירדה ממערכת הכרטיסיות). ברירת המחדל 40% ימין /
  // 60% שמאל; הגרירה משנה את החלוקה (נשמרת ב-localStorage).
  const main = doc.createElement('main');
  main.className = 'app-main';
  const workspace = doc.createElement('div');
  workspace.className = 'workspace';
  const workPane = doc.createElement('section');
  workPane.className = 'work-pane';
  workPane.setAttribute('aria-label', i18n.t('אזור העבודה — עורך, הגדרות ובדיקה'));
  workPane.appendChild(tabbar);
  const workPanels = doc.createElement('div');
  workPanels.className = 'work-panels';
  const panels = new Map([
    ['editor', editor.root], ['settings', settingsPanel.root],
    ['proof', proof.root], ['testing', testing.root]
  ]);
  for (const [id, el] of panels) {
    el.classList.add(id === 'editor' ? 'active' : 'inactive');
    workPanels.appendChild(el);
  }
  workPane.appendChild(workPanels);
  const resizer = doc.createElement('div');
  resizer.className = 'pane-resizer';
  resizer.setAttribute('role', 'separator');
  resizer.setAttribute('aria-orientation', 'vertical');
  resizer.setAttribute('aria-label', i18n.t('שינוי חלוקת האזורים — גרירה או חצים'));
  resizer.tabIndex = 0;
  resizer.title = i18n.t('גרירה משנה את החלוקה בין הכרטיסיות לתצוגה');
  const resizerGrip = doc.createElement('span');
  resizerGrip.className = 'pane-resizer__grip';
  resizerGrip.setAttribute('aria-hidden', 'true');
  resizer.appendChild(resizerGrip);
  const previewPane = doc.createElement('section');
  previewPane.className = 'preview-pane-wrap';
  previewPane.setAttribute('aria-label', i18n.t('תצוגה'));
  preview.root.classList.remove('tab-panel');
  preview.root.classList.add('preview-pane');
  previewPane.appendChild(preview.root);
  // **D-186:** פס המצב — שורה דקה בתחתית תצוגת המסמך (מנוע/ממתינים/שומר-נתק/גופנים).
  previewPane.appendChild(status.root);
  workspace.appendChild(workPane);
  workspace.appendChild(resizer);
  workspace.appendChild(previewPane);
  main.appendChild(workspace);
  root.appendChild(main);
  root.appendChild(appearance.backdrop);
  root.appendChild(appearance.drawer);

  // ---- מפריד הגרירה (S75): עכבר + מקלדת, שמירה ב-localStorage ----
  let splitPct = readSavedSplitPct() != null ? readSavedSplitPct() : SPLIT_DEFAULT_PCT;
  function applySplit() {
    workPane.style.flexBasis = `${splitPct}%`;
  }
  function setSplitPct(v) {
    splitPct = clampSplitPct(v);
    applySplit();
    try {
      if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(SPLIT_KEY, String(splitPct));
    } catch (e) { /* אחסון לא זמין — החלוקה נשארת לסשן זה */ }
    return splitPct;
  }
  applySplit();
  if (typeof doc !== 'undefined') {
    resizer.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      resizer.classList.add('resizing');
      const move = (e) => {
        if (typeof workspace.getBoundingClientRect !== 'function') return;
        const rect = workspace.getBoundingClientRect();
        if (!rect || !rect.width) return;
        // RTL: הפאנל הימני (הכרטיסיות) נמשך מ-x ועד קצה הסביבה הימני
        const pct = ((rect.right - e.clientX) / rect.width) * 100;
        setSplitPct(pct);
      };
      const up = () => {
        resizer.classList.remove('resizing');
        if (typeof doc.removeEventListener === 'function') {
          doc.removeEventListener('mousemove', move);
          doc.removeEventListener('mouseup', up);
        }
      };
      if (typeof doc.addEventListener === 'function') {
        doc.addEventListener('mousemove', move);
        doc.addEventListener('mouseup', up);
      }
    });
    resizer.addEventListener('keydown', (ev) => {
      // RTL: חץ שמאלה מרחיב את הפאנל הימני, ימינה מצמצם
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); setSplitPct(splitPct + 2); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); setSplitPct(splitPct - 2); }
    });
  }

  let activeTab = 'editor'; // **D-185:** הלשונית הפעילה — לרענון פריסת החלון הצף בעת החלפת צורת הלוח
  function switchTab(id) {
    if (id === 'preview') return; // **S75:** התצוגה תמיד גלויה — אין לשונית להחליף
    activeTab = id;
    // **D-185 (panelForm="window"):** במצב חלון צף לוח ההגדרות נפתח מעל
    // העורך — העורך נשאר גלוי מתחתיו (הפאנלים ממשיכים להתחלף כרגיל בשאר המצבים).
    const floating = appearance && appearance.getConfig && appearance.getConfig().panelForm === 'window';
    const winOpen = floating && id === 'settings';
    for (const [pid, el] of panels) {
      let on = pid === id;
      if (winOpen && pid === 'editor') on = true;
      el.classList.toggle('active', on);
    }
    if (workPanels && workPanels.classList) {
      workPanels.classList.toggle('settings-window-open', winOpen); // **D-185:** מסמן שהחלון פתוח (עמעום העורך ב-CSS)
    }
    for (const [bid, b] of tabBtns) b.setAttribute('aria-selected', bid === id ? 'true' : 'false');
    if (id === 'proof') proof.refresh();
    if (id === 'settings') simple.refresh(); // פרטי הספר שבראש הטקסט אולי השתנו
  }

  // **D-185:** החלה ראשונית של צורת הלוח מההגדרה השמורה (אקורדיון/כרטיסיות/חלון)
  if (settingsPanel && typeof settingsPanel.setPanelForm === 'function' && appearance && appearance.getConfig) {
    settingsPanel.setPanelForm(appearance.getConfig().panelForm);
    switchTab(activeTab); // מצב חלון שמור + הגדרות פתוחות בעלייה — הפריסה תואמת מיד
  }

  // ================= נתיבי המנוע המפורשים (F-06) =================

  /** ⚡ — הנתיב המיידי היחיד להרצת המנוע מה־UI (בלי debounce; מנקה המתנות). */
  function onExplicitRetypeset() {
    cancelRecommendations({ userInitiated: false });
    if (lightTimer != null) { clearTimeout(lightTimer); lightTimer = null; }
    lightDirty = false; heavyDirty = false;
    live.pause();
    status.setPending({ light: false, heavy: false });
    status.setEngineState('working', { label: 'מתחיל עימוד…' });
    // **Iteration-006 (RC-M1 — שער גופני-ההגדרות לפני העימוד):** המדידה
    // בפרופיל המאוחד היא הפריסה (מילים ממוקמות-מוחלט מהמודל) — עימוד שרץ
    // לפני שרישום הגופנים שההגדרות דורשות הושלם ב-Worker נופל בשקיפות
    // למדידת הטבלה המקורבת (חוזה _bindProfile) ⇒ שבירות שונות ורווחי-דיו
    // של 4–15px בשפה הימנית של שורות מיושרות (נמדד בייחוס p42: «האיסור,»
    // 51.8px בטבלה מול 43.8px בפועל). המירוץ הוכח בדפדפן החי: הזרקה אחרי
    // 3.5 שנ' ⇒ 12 מילים בשורה (טבלה); המתנה לגופנים ⇒ 13 מילים
    // (font-metrics) = המודל ב-Node והייחוס. השער: loadFontStack אידמפוטנטי
    // (appliedFontsReady משותף עם האתחול — אין טעינה כפולה); תקרת 12 שנ'
    // שומרת תגובתיות גם אם מקור גופן נתקע (אז הנפילה לטבלה — המתנהגות
    // המתועדת). גופן חיצוני/חסר — catch מתועד, לא חסימה.
    Promise.race([
      loadAssetsForCurrentSettings().catch(() => { /* fallback מערכת — מתועד */ }),
      new Promise((resolve) => setTimeout(resolve, 12000))
    ]).then(() => {
      const started = perf.now();
      const staleSummaries = syncSummaries();
      const input = { text, settings: { ...settings } };
      const req = engine.requestTypeset({
        text, settings,
        // **D-121 (הכרעה #4):** נכסי התמונות של המסמך — אותם בתים שהתצוגה
        // מציגה וה-PDF מטמיע (transport מאומת זהות-תוכן בצד ה-Worker).
        assets: docAssetResolver,
        onProgress: (m) => status.setEngineState('working', m) // "עמוד X מתוך Y"
      });
      const jobId = req && req.jobId ? req.jobId : null; // **S1-ה/U-2:** מזהה הריצה לתצוגה
      req.promise.then((res) => {
      if (res && res.cancelled) return;
      result = res;
      // **שלב 8 פרוסה 2 (§4.3-4.4 — חוזה ההעברה):** המודל עבר structured-clone —
      // אימות סכמה/האשים והקפאה מחדש בצד הצרכן. כשל העברה אינו נבלע: הודעה
      // מפורשת (המסלול הגולמי נשאר לתצוגה הקיימת עד פרוסה 3 — אין רינדור
      // ממסמך-גולמי חדש, רק המשך התצוגה הקיימת).
      try {
        const received = receivePageModel(res && res.pageModel);
        pageModelObj = received.ok ? received.model : null;
        if (!received.ok && res && res.pageModel) {
          status.setNotice('העברת מודל העמוד נכשלה: ' + received.error + ' (התצוגה ממשיכת מסלול קיים)');
        }
      } catch (e) {
        pageModelObj = null;
      }
      // **ענף preview (§ג.4 בהוראה):** כשל מפורש כשחסר PageModel — אין fallback
      // שקט ואין המשך תצוגה כאילו הכול תקין. התצוגה הקיימת נשמרת כמו שהיא,
      // אך מצב המנוע הופך לשגיאה. (מנוע היחיד הוא המאוחד — בדיקת ה-fallback
      // ל־legacy בוטלה עמו.)
      if (branchProfile === 'unified') {
        if (!pageModelObj) {
          status.setEngineState('error', { message: 'ענף preview: תוצאת המנוע המאוחד הגיעה ללא PageModel תקין — אין fallback. דווחו זאת.' });
        }
      }
      typesetGen++; // **S5.2 (5):** +1 על כל עימוד שהושלם (בדיוק במקום ההשמה ל-result) — ביטול/החלפה אינם נספרים
      resetModelDiagnostics(); // **T1.2:** מונה אבחוני ההקרנה מתחיל עימוד חדש נקי
      applyResultToViews(input);
      status.setEngineState('idle');
      // **9c.3:** מספר העמודים בסטטוס מהמקור הקנוני — ה-PageModel במאוחד
      // (applyResultToViews כבר קרא ל-setPages מאותו מקור); כאן לצורך סדר
      // ההודעות בלבד.
      status.setPages(canonicalPages().length);
      // **S1-ה/U-2 (תכנית אב §7.1):** כל תוצאת עימוד מציגה hash, שימור, עמודים
      // וזמן ריצה; הפרטים המלאים (מזהה ריצה, hash קלט, גרסה) ב-tooltip של הצ'יפ.
      status.setRunInfo({
        jobId, layoutHash: result.layoutHash, modelHash: result.modelHash || null, contentHashIn: result.contentHashIn || null,
        pages: canonicalPages().length, ms: perf.now() - started,
        contentPreserved: result.contentPreserved, engineVersion
      });
      // **T3.6 (30.11 — D-119 "fonts-resolved מוצג למשתמש ב-no-fonts"):** אירוע
      // החלטת-הגופנים של המנוע נחשף למשתמש: מצב ללא-גופנים-רשומים ⇒ הודעת
      // אזהרה מפורשת (מדידה בטבלאות קירוב); נפילות/בלתי-פתורים גם כשרשומים
      // קיימים ⇒ הודעה. הפירוט המלא (תפקידים/רשימות) נשאר ב-trace של לשונית
      // הבדיקה — כאן התצוגה הגלויה בלבד. אין שינוי פריסה (קריאת אירוע בלבד).
      try {
        const frEv = (result.trace && Array.isArray(result.trace.events)
          ? result.trace.events : []).find((ev) => ev && ev.label === 'fonts-resolved');
        if (frEv && frEv.payload) {
          const fr = frEv.payload;
          if (fr.anyRegistered === false) {
            status.setNotice(i18n.t('מדידה ללא גופנים רשומים (D-119): כל התפקידים נפלו לברירות מחדל — מדידה בטבלאות מכוילות. פירוט ב-trace של לשונית הבדיקה.'));
          } else if (fr.unresolvedCount > 0 || fr.fallbackCount > 0) {
            status.setNotice(i18n.tF('החלטת גופנים (D-119): {fr.resolvedCount} נפתרו · {fr.fallbackCount} בנפילה · {fr.unresolvedCount} בלתי-פתורים — פירוט ב-trace.', { 'fr.resolvedCount': fr.resolvedCount, 'fr.fallbackCount': fr.fallbackCount, 'fr.unresolvedCount': fr.unresolvedCount }));
          }
        }
      } catch (eFr) { /* תצוגה בלבד — אין הפלה */ }
      // טעם או ניקוד שהגופן של המילה אינו מכיל: אזהרה בלבד, בלי החלפת גופן (הכרעת מוטי, 18.12.2026)
      try {
        const mm = Array.isArray(result.missingMarks) ? result.missingMarks : [];
        if (mm.length) status.setNotice(missingMarksNotice(mm), 30000);
      } catch (eMm) { /* תצוגה בלבד — אין הפלה */ }
      if (importNotice) { status.setNotice(importNotice, 30000); importNotice = null; } // סיכום הייבוא חשוב מהודעת הגופנים
      if (staleSummaries) status.setNotice(i18n.tF('{n} תקצירים בתוכן המורחב מחכים לבדיקה: הסימן שלהם השתנה. «תקצירים לתוכן» בעורך.', { n: staleSummaries }));
      const xr = result.crossRefs;
      if (xr && (xr.problems.length || xr.unsettled.length)) {
        status.setNotice(xr.problems.length
          ? i18n.tF('{n} הפניות לא נפתרו ומודפסות כ-??. הפירוט בלשונית ההגהה.', { n: xr.problems.length })
          : i18n.tF('{n} הפניות לא התייצבו, ומספר העמוד שלהן עלול לסטות באחד. ראשונה: {raw}', { n: xr.unsettled.length, raw: xr.unsettled[0].raw }));
      }
    }).catch((e) => {
      const msg = e && e.message ? e.message : String(e);
      // **S5.2:** בקשה שהוחלפה/בוטלה (single-flight) — ה-Worker הוזרם מחדש והבקשה
      // שירשרה אותה כבר בדרך; זו אינה שגיאת מנוע אמיתית ואין להציג "שגיאה" למשתמש.
      if (msg === RESTART_ERROR) return;
      status.setEngineState('error', { message: msg });
      // **שלב G (29.11, בדיקה חיה):** כישלון עימוד השאיר את הדגלים מאופסים
      // (heavyDirty=false) בעוד התוצאה המוצגת ישנה מול ההגדרות — הייצוא היה
      // מוציא בשקט את התוצאה הישנה (פער שקט תצוגה↔ייצוא, בדיוק מה ש-S5.2
      // נועד למנוע). כישלון ⇒ התוצאה מיושנת ⇒ ⚡ חוזר עד עימוד מוצלח.
      if (result) markHeavyDirty('העימוד נכשל — התוצאה המוצגת ישנה (⚡ לניסיון חוזר)');
    });
    });
  }

  /** **S1-ה/U-1:** ביטול מפורש של העימוד הפעיל — כפתור ⏹ בפס המצב (גלוי רק בזמן
   * עבודה). המנגנון ב-worker-client (terminate+respawn בדפדפן; סימון ב-inline)
   * — כאן רק הקריאה והחזרת המצב לפנוי. התוצאה המבוטלת אינה מיושמת (ההבטחה
   * נדחית ב-RESTART_ERROR או נפרדת כ-cancelled — שני הנתיבים שקטים ב-S5.2). */
  function onCancelTypeset() {
    const wasTypesetting = !!(engine && engine.busy);
    cancelRecommendations({ userInitiated: false });
    try { if (engine && typeof engine.cancel === 'function') engine.cancel(); } catch (e) { /* best-effort */ }
    status.setEngineState('idle');
    // **F-05 (אין תוצאה ישנה על המסך):** onExplicitRetypeset איפס את הדגלים בתחילת
    // העימוד; ביטול באמצע השאיר «אין שינויים ממתינים» מול טקסט שלא עומד — והייצוא
    // היה מוציא בשקט את העימוד הקודם. כעת התוצאה המוצגת מסומנת מיושנת (⚡ חוזר,
    // הייצוא נחסם עד עימוד מלא) והמצב מוצהר — כמו בכישלון עימוד.
    if (wasTypesetting) {
      markHeavyDirty();
      status.setNotice(result
        ? 'העימוד בוטל — בתצוגה העימוד הקודם, שאינו תואם את הטקסט וההגדרות הנוכחיים. ⚡ לעימוד מחדש.'
        : 'העימוד בוטל. ⚡ לעימוד.');
    }
  }

  /** פעולות מסמך מפורשות — הדבקה / ייבוא TXT / פתיחה. פעולה שלמה ⇒ עימוד מיידי. */
  function onDocumentAction(action, payload) {
    if (action === 'clear') {
      pendingResetView = true;
      // **S6.0 (R8-M1 — ספר רפאים):** ביטול עימוד ממריץ לפני הניקוי —
      // בעבר תוצאה שהגיעה אחרי הניקוי "החייתה" את המסמך שנמחק (עמודים
      // מוצגים מול עורך ריק; ייצוא רץ על טקסט ריק).
      cancelRecommendations({ userInitiated: false });
      try { if (engine && typeof engine.cancel === 'function') engine.cancel(); } catch (e) { /* best-effort */ }
      text = '';
      editor.setText('');
      // **D-121 (הכרעה #4):** ניקוי המסמך מנקה גם את נכסי התמונות שלו
      // (נכסים ללא מסמך = זיכרון תקוע; ההפרדה לפי מסמך תיעשה בשמירת
      // פרויקט). היעדר ניקוי היה משאיר בתים לנצח בעורך ריק.
      try { docAssetBytes.clear(); docAssetResolver = new AssetResolver(); } catch (e) { /* best-effort */ }
      result = null;
      pageModelObj = null; // **פרוסה 2:** ניקוי המודל עם המסמך (engineProfile קבוע — המנוע היחיד הוא המאוחד)
      live.clear();
      preview.setResult({ pages: [], report: { findings: [], counts: {} }, trace: { events: [] }, tokens: [], droppedEvents: 0 }, settings);
      testing.setResult({ pages: [], report: { findings: [], counts: {} }, trace: { events: [] }, tokens: [], droppedEvents: 0 });
      editor.setPageMarks([]);
      status.setPages(0);
      status.setPending({ light: false, heavy: false });
      status.setEngineState('idle');
      status.setRunInfo({}); // **S1-ה/U-2:** ניקוי המסמך מרוקן גם את מידע הריצה
      resetModelDiagnostics(); // **T1.2:** ניקוי המסמך מאפס גם את מונה האבחונים
      return;
    }
    if (action === 'paste' || action === 'import-txt' || action === 'open' || action === 'insert-text') {
      if (action === 'open' || action === 'import-txt') pendingResetView = true;
      text = String(payload != null ? payload : '');
      // insert-text (D-121): הטקסט כבר הוזרק לעורך במקום הסמן — רק סנכרון.
      if (action !== 'insert-text') {
        editor.setText(text);
        live.clear(); // מסמך אחר: המפרידים הקודמים אינם שייכים לו
        editor.setPageMarks([]);
      }
      onExplicitRetypeset(); // פעולת מסמך מפורשת — נתיב מיידי (progress מוצג)
    }
  }

  // ================= פער 1 (S6.1): מסמכי בדיקה — נושא 16 + SRS §16.1 =================
  /** הזרקת מסמך בדיקה (קבוע/רנדומלי) — דרך פעולת מסמך מפורשת ('open') כדי לעבור
   * בנתיב המיידי המוכח (F-06). המחולל ניתן להחלפה מבחוץ (opts.generateTestDocument)
   * לבדיקות — בדפדפן זה המחולל האמיתי (test-doc-generator.js). */
  const genDoc = opts.generateTestDocument || generateTestDocument;
  function onGenerateTestDocument(mode) {
    const doc2 = genDoc({ mode: mode === 'random' ? 'random' : 'fixed', scale: 'full' });
    onDocumentAction('open', doc2);
    const words = String(doc2).split(/\s+/).filter(Boolean).length;
    status.setNotice(i18n.tF('הוזרק מסמך בדיקה {kind} — {words} מילים. מתבצע עימוד…', { kind: mode === 'random' ? i18n.t('רנדומלי (טקסט חדש)') : i18n.t('קבוע (דטרמיניסטי)'), words: words.toLocaleString('he-IL') }));
  }
  // ================= סוף פער 1 =================

  // ================= D-117-ב: הקובץ הגדול (very_long — D-98) =================
  /** טעינת הקורפוס הראשי בלחיצה: הורדת _vl.txt מהאתר (לצד הבאנדלים) ופתיחתו
   *  דרך פעולת המסמך המפורשת ('open') — נתיב מיידי מוכח (F-06). כשל הורדה
   *  (מקומי/אופליין) ⇒ הודעה ברורה בעברית; לחיצה כפולה נעולה בזמן ההורדה. */
  let vlLoading = false;
  function onOpenVeryLongDocument() {
    if (vlLoading) return;
    if (typeof opts.fetchVeryLongDocument !== 'function') {
      status.setNotice(i18n.t('הקובץ הגדול אינו זמין בסביבה זו.'));
      return;
    }
    vlLoading = true;
    status.setEngineState('busy');
    status.setNotice(i18n.t('מוריד את הקובץ הגדול ("מקום בינה", 3.4MB)…'));
    Promise.resolve()
      .then(() => opts.fetchVeryLongDocument())
      .then((text) => {
        vlLoading = false;
        if (text == null || String(text).trim() === '') {
          status.setEngineState('idle');
          status.setNotice(i18n.t('הורדת הקובץ הגדול נכשלה — הקובץ לא נמצא באתר. נסו לרענן את הדף.'));
          return;
        }
        onDocumentAction('open', String(text));
        const words = String(text).split(/\s+/).filter(Boolean).length;
        status.setNotice(i18n.tF('הקובץ הגדול נטען — "מקום בינה", {words} מילים. מתבצע עימוד…', { words: words.toLocaleString('he-IL') }));
      })
      .catch((e) => {
        vlLoading = false;
        status.setEngineState('idle');
        status.setNotice('הורדת הקובץ הגדול נכשלה: ' + (e && e.message ? e.message : e));
      });
  }

  // ================= מדיניות שינויי הגדרות (D-64) =================

  /** שינוי של המשתמש בהגדרה אחת, מכל ממשק. */
  function onSettingChanged(key, value) { store.set(key, value); }

  store.subscribe((e) => {
    const touched = e.keys.concat(e.rejected.map((r) => r.key)); // ערך שנדחה: הפקד חוזר לערך שבתוקף
    settingsPanel.refreshValues(touched);
    simple.refresh(touched);
    if (e.source === 'user') onUserChange(e);
    if (e.keys.length) schedulePersistSettings(); // **פער 2 (S6.1):** כל שינוי הגדרה נשמר (SRS §17.1)
  });

  /** מה קורה אחרי בחירה בפקד: טעינת גופן או שערים, ואז ציור מחדש (קל) או סימון ⚡ (כבד). */
  function onUserChange({ keys, changes, rejected }) {
    for (const { key, reason } of rejected) {
      status.setNotice(reason === 'locked'
        ? i18n.tF('ההגדרה «{key}» עדיין אינה מחוברת למודל המאוחד; השינוי לא הוחל ולא ישנה את הפלט.', { key })
        : i18n.tF('הערך אינו חוקי להגדרה «{name}», ולכן היא לא השתנתה.', { name: namesOf([key]) }));
    }
    if (!keys.length) return;
    // **F-07b (ערכת שערים — אושר לתיקון 02.12):** הערכה מוחלת מיד — שלושת השערים.
    const roles = ['main', 'sub', 'back'].filter((r) => changes['imud-shaar-' + r]);
    if (roles.length) { forgetShaarBoxes(roles); fitShaarText(roles, Object.fromEntries(roles.map((r) => [r, changes['imud-shaar-' + r].from]))); }
    if (changes['imud-theme-set']) {
      applyThemeSetChange(changes['imud-theme-set'].from, changes['imud-theme-set'].to).catch(() => { /* הודעה בתוך הפונקציה */ });
    }
    // **D-03 — מתג העורך (ממשק בלבד):** הפעלה/כיבוי מיידי של שכבת-העל — בלי
    // עימוד (המפתח אינו נצרך במנוע; ההחלה הכבדה של הרישום היא טכנית בלבד).
    if (changes['enable-shaar-box-editor']) shaarBoxEditor.setEnabled(changes['enable-shaar-box-editor'].to !== false);
    for (const family of new Set(keys.filter((k) => FONT_SETTING_KEYS.includes(k)).map((k) => changes[k].to))) loadChosenFont(family);
    const heavy = keys.filter((k) => classifyChange(k) !== 'light');
    if (heavy.length < keys.length) scheduleLightRefresh();
    if (heavy.length) { markHeavyDirty(); heavy.forEach(scheduleApplyRefresh); }
  }

  function loadChosenFont(value) {
    if (!value) return;
    // **D-05 — גופן מקומי:** הגדרת גופן שמשפחתה מקומית נטענת מ-IndexedDB
    // (רישום דו-צדדי מיד — מדידה אמיתית לפני העימוד, D-119); אין פנייה לספרייה.
    if (localFonts.has(value)) { localFonts.ensureRegistered(value).catch(() => { /* נדווח בהודעה */ }); return; }
    // **03.11 (EXT-14):** בחירת גופן מהספרייה — טעינה חיה (FontFace לתצוגה +
    // registerFont במנוע למדידת font-metrics ולייצוא PDF). כישלון טעינה אינו
    // חוסם: המערכת נופלת לגופן המערכת (מתועד בהודעה).
    // **EXT-14 (05.11):** הודעה מדויקת לפי סיווג האמת — משפחה מהקטלוג המורחב
    // (קובץ WOFF2 במקור, לא מוטמע) מדווחת בשמה הנכון; לא כל "מחוץ לספרייה".
    if (!opts.imudLibrary) return;
    const fontSt = typeof opts.imudLibrary.fontStatus === 'function' ? opts.imudLibrary.fontStatus(value) : null;
    opts.imudLibrary.loadFont(value).then((buf) => {
      if (!buf) {
        const msg = fontSt === 'extended-catalog'
          ? i18n.tF('הגופן «{value}» מהקטלוג המורחב של המקור — קובץ הגופן (WOFF2) אינו מוטמע בריפו; נעשה שימוש בגופן מערכת.', { value: value })
          : i18n.tF('הגופן «{value}» אינו בספרייה המוטמעת — נעשה שימוש בגופן חלופי.', { value: value });
        status.setNotice(msg);
      }
    }).catch(() => { /* כבר דווח בהודעה */ });
  }

  // ================= פרופילים =================

  /** ברירת המחדל של RED כוללת את שערי הערכה שברישום, גם כשהמשתמש עלה עם ערכה אחרת. */
  async function loadProfileBase() {
    const defaults = getDefaultSettings(), n = Number(defaults['imud-theme-set']);
    const lib = opts.imudLibrary;
    if (!lib || typeof lib.ensureThemeSet !== 'function') return;
    try { profiles.setBase({ ...defaults, ...(await lib.ensureThemeSet(n)) }); } catch (e) { return; /* בלי ספריית השערים הבסיס הוא הרישום לבדו */ }
    simple.refresh();
  }

  /** ספר חדש (אין הגדרות שמורות מהפעם הקודמת ואין ספר פתוח) נפתח בפרופיל שהמשתמש שמר כברירת מחדל. */
  function applyDefaultProfileAtStart() {
    const id = profiles.defaultId();
    if (!id || userOpenedProject) return null;
    const { keys } = profiles.apply(id);
    const design = keys.filter((k) => k !== '_profile');
    if (design.length) { loadAssetsForCurrentSettings().catch(() => { /* fallback מערכת */ }); if (result) markHeavyDirty(); }
    simple.refresh();
    return { id, keys: design.length };
  }

  /** «שמירה כברירת מחדל»: ההגדרות הנוכחיות נשמרות בפרופיל «ברירת המחדל שלי», וספר חדש ייפתח בהן. */
  function saveCurrentAsDefault() {
    const name = i18n.t('ברירת המחדל שלי');
    const ok = editProfiles(() => profiles.saveAsDefault(name), i18n.t('ההגדרות הנוכחיות נשמרו כברירת המחדל. ספר חדש ייפתח בהן.'));
    simple.refresh();
    return ok;
  }

  /** טעינת פרופיל. שינויים שלא נשמרו בפרופיל מוצהרים לפני שהם מוחלפים (F-07). */
  async function applyProfile(id) {
    const { replaces } = profiles.plan(id), { name } = profiles.list().find((p) => p.id === id);
    if (replaces.length && typeof opts.confirmAction === 'function'
      && !opts.confirmAction(i18n.tF('הגדרות ששינית ואינן שמורות בפרופיל יוחלפו: {names}.\nלטעון את «{name}»?', { names: namesOf(replaces), name: i18n.t(name) }))) {
      simple.refresh();
      return false;
    }
    const { keys } = profiles.apply(id);
    const design = keys.filter((k) => k !== '_profile');
    if (design.length) { if (result) markHeavyDirty(); design.forEach(scheduleApplyRefresh); }
    status.setNotice(design.length
      ? i18n.tF('נטען הפרופיל «{name}»: {n} הגדרות השתנו. ⚡ לעימוד.', { name: i18n.t(name), n: design.length })
      : i18n.tF('נטען הפרופיל «{name}».', { name: i18n.t(name) }));
    await loadAssetsForCurrentSettings();
    return true;
  }

  /** שמירה, עדכון, שינוי שם ומחיקה. כשל מדווח, ואז הרשימה נשארת כמו שהייתה. */
  function editProfiles(change, done) {
    try { change(); status.setNotice(done); } catch (e) {
      status.setNotice(i18n.tF('רשימת הפרופילים לא נשמרה: {err}', { err: e && e.message ? e.message : String(e) }));
      return false;
    }
    simple.refresh();
    return true;
  }

  /** מיקום שנגרר בשער אחד אינו מתאים לציור אחר: לכל ציור יש מסגרת משלו. */
  function forgetShaarBoxes(roles) {
    let saved;
    try { saved = JSON.parse(settings['shaar-box-positions'] || '{}'); } catch (e) { return; }
    if (!roles.some((r) => saved[r])) return;
    for (const r of roles) delete saved[r];
    store.set('shaar-box-positions', Object.keys(saved).length ? JSON.stringify(saved) : '', 'theme-set');
  }

  /**
   * התאמת גודל הטקסט לתיבה של הציור שנבחר (ui/store/shaar-text-scale.js). הגדלים החדשים נכתבים
   * להגדרות, ולכן הפקדים מראים את הגודל שיודפס. `_shaarTextScale` זוכר באיזה יחס הם עכשיו.
   * @param {string[]} roles  @param {Object<string,string>} before הציור הקודם של כל תפקיד
   * @param {boolean} [quiet] בעלייה: רק תיבה שהשתנתה בספרייה, או בחירה שקדמה ליכולת הזאת
   */
  async function fitShaarText(roles, before, quiet) {
    const lib = opts.imudLibrary;
    if (!lib || typeof lib.listDesigns !== 'function') return;
    const patch = {}, done = [];
    for (const role of roles) {
      let items;
      try { items = await lib.listDesigns('shaar-' + role); } catch (e) { continue; }
      const ref = settings['imud-shaar-' + role] || '', old = before[role] || '', all = settings._shaarTextScale || {};
      const known = all[role] && all[role].ref === old ? all[role].scale : null;
      // השם של החלק מודפס כאן רק כשיש שער משנה; בלעדיו זה גודל של כותרת רגילה
      if (role === 'sub' && settings['shaar-sub-enabled'] === false && settings['heading-1-mode'] !== 'sub-shaar') continue;
      const to = scaleOf(items, ref);
      if (quiet && (known == null ? !untouched(role, settings, findKey) : known === to)) continue;
      Object.assign(patch, rescale(role, settings, known != null ? known : scaleOf(items, old), to, findKey));
      patch._shaarTextScale = { ...all, ...(patch._shaarTextScale || {}), [role]: { ref, scale: to } };
      const item = items.find((i) => ref.endsWith(':' + i.id));
      if (item) done.push({ name: item.name, pct: Math.round(to * 100) });
    }
    if (!Object.keys(patch).length) return;
    const { keys } = store.setMany(patch, 'theme-set');
    if (!keys.some((k) => k !== '_shaarTextScale')) return;
    markHeavyDirty();
    if (!quiet) scheduleApplyRefresh('shaar-title-size-pt');
    if (done.length === 1) status.setNotice(i18n.tF('גודל הטקסט בשער הותאם לתיבה של «{name}»: {pct}% מהגודל בסט המקורי. הגדלים מעודכנים בלוח.', done[0]));
  }

  /** בעלייה: תיבה ששונתה בדף העורך מעדכנת את הגדלים של הציור שכבר נבחר. */
  const refitShaarText = () => fitShaarText(['main', 'sub', 'back'], Object.fromEntries(['main', 'sub', 'back'].map((r) => [r, settings['imud-shaar-' + r]])), true);

  /**
   * **F-07b (ערכת שערים):** החלת ערכת השערים n על שלושת תפקידי השער (ראשי/משנה/
   * אחורי) — אותו ensureThemeSet של העלייה (העיצובים נרשמים לתצוגה ול-Worker).
   * תפקיד שאין בערכה ⇒ בלי עיצוב (לא נשארת שארית מהערכה הקודמת). עיצוב שהמשתמש
   * בחר בעצמו (שונה מעיצוב הערכה הקודמת) — מוצג לאישור לפני ההחלפה (F-07);
   * ביטול ⇒ הערכה הקודמת חוזרת ושום שער לא משתנה.
   */
  async function applyThemeSetChange(prevValue, nextValue) {
    const lib = opts.imudLibrary;
    if (!lib || typeof lib.ensureThemeSet !== 'function') return;
    const ROLE_KEYS = ['imud-shaar-main', 'imud-shaar-sub', 'imud-shaar-back'];
    const ROLE_HE = { 'imud-shaar-main': 'שער ראשי', 'imud-shaar-sub': 'שער משנה', 'imud-shaar-back': 'שער אחורי' };
    const n = Number(nextValue) || 0;
    const p = Number(prevValue) || 0;
    let next = {};
    let prev = {};
    try {
      next = n > 0 ? await lib.ensureThemeSet(n) : {};
      prev = p > 0 ? await lib.ensureThemeSet(p) : {};
    } catch (e) {
      status.setNotice(i18n.tF('טעינת ערכת השערים {n} נכשלה — השערים לא שונו.', { n: n }));
      return;
    }
    if ((Number(settings['imud-theme-set']) || 0) !== n) return; // הוחלפה שוב בינתיים — הבקשה האחרונה קובעת
    const updates = {};
    for (const k of ROLE_KEYS) updates[k] = next[k] || 'none';
    const own = ROLE_KEYS.filter(k => (settings[k] || 'none') !== (prev[k] || 'none') && (settings[k] || 'none') !== updates[k]);
    if (own.length && typeof opts.confirmAction === 'function') {
      const ok = opts.confirmAction(`החלפת ערכת השערים תחליף ${own.length === 1 ? 'עיצוב שער שבחרת' : `${own.length} עיצובי שער שבחרת`} בעצמך: ${own.map(k => ROLE_HE[k]).join(', ')}.\nלהמשיך?`);
      if (!ok) {
        store.setMany({ 'imud-theme-set': prevValue }, 'theme-set');
        status.setNotice(i18n.t('החלפת ערכת השערים בוטלה — השערים לא שונו.'));
        return;
      }
    }
    const before = { main: settings['imud-shaar-main'], sub: settings['imud-shaar-sub'], back: settings['imud-shaar-back'] };
    store.setMany(updates, 'theme-set');
    forgetShaarBoxes(['main', 'sub', 'back']);
    await fitShaarText(['main', 'sub', 'back'], before);
    const setName = n > 0 ? ((await lib.listDesigns('shaar-main')).find((i) => i.id.startsWith(`ext_${n}_`)) || { name: String(n) }).name : '';
    markHeavyDirty();
    scheduleApplyRefresh('imud-shaar-main');
    const missing = n > 0 ? ROLE_KEYS.filter(k => !next[k]).map(k => ROLE_HE[k]) : [];
    status.setNotice(n > 0
      ? i18n.tF('ערכת השערים «{name}» הוחלה{note}. ⚡ לעימוד.', { name: setName, note: missing.length === ROLE_KEYS.length ? i18n.t(' — אך לא נמצאו בה עיצובים (השערים בלי רקע)') : (missing.length ? i18n.tF(' (בערכה אין: {list})', { list: missing.join(', ') }) : '') })
      : 'ערכת השערים הוסרה — השערים בלי רקע מעוצב. ⚡ לעימוד.');
  }

  /** **D-10 / X-18 — אופן החלה (apply-mode):** manual (ברירת המחדל, כמו היום —
   * ‏D-64/F-06): שינוי כבד ממתין ל-⚡. live-light — שערים/רקעים/עיטורים
   * (פאנלים THEMES/ORNAMMENTS + background-*) מתעמדים חי; live-all — כל
   * שינוי כבד מתעמד חי. העימוד מרוכז (אותו debounce של השינויים הקלים). */
  const APPLY_PANEL_KEYS = new Set([REG_PANELS.THEMES, REG_PANELS.ORNAMENTS]);
  const DEFS_BY_ID = new Map(getSettingDefs().map((d) => [d.id, d]));
  let applyTimer = null;
  function isVisualChromeKey(key) {
    if (/^background-/.test(key)) return true;
    const def = DEFS_BY_ID.get(key);
    return !!(def && APPLY_PANEL_KEYS.has(def.panel));
  }
  function scheduleApplyRefresh(key) {
    const mode = settings['apply-mode'];
    if (mode !== 'live-light' && mode !== 'live-all') return;
    if (mode === 'live-light' && !isVisualChromeKey(key)) return;
    if (applyTimer != null) clearTimeout(applyTimer);
    applyTimer = setTimeout(() => { applyTimer = null; onExplicitRetypeset(); }, getDebounceMs(settings));
  }

  /** רינדור־מחדש קל: מרוכז לפי debounce-light-change-ms (D-44) — בלי מנוע. */
  function scheduleLightRefresh() {
    lightDirty = true;
    status.setPending({ light: true, heavy: heavyDirty });
    if (lightTimer != null) clearTimeout(lightTimer);
    const ms = getDebounceMs(settings);
    lightTimer = setTimeout(() => {
      lightTimer = null;
      runLightRefresh();
    }, ms);
  }

  function runLightRefresh() {
    if (!result) { lightDirty = false; status.setPending({ light: false, heavy: heavyDirty }); return; }
    const t0 = perf.now();
    // **S5.2 (7):** רינדור־קל שומר זום ויעד גלילה (עדכון צבע רקע לא אמור לקפוץ
    // לראש המסמך); רק מסמך חדש באמת מאפס תצוגה — הנתיב הזה הוא keepView.
    preview.setResult(result, settings, { keepView: true, pageModel: pageModelObj, profile: engineProfile }); // רינדור בלבד — אותם עמודים, הגדרות חדשות, אותו פרופיל
    lastLightRefreshMs = perf.now() - t0;
    lightDirty = false;
    status.setPending({ light: false, heavy: heavyDirty });
  }

  /** כבד ⇒ אין עימוד אוטומטי (F-06): סימון + ⚡ מהבהב. */
  function markHeavyDirty(why) {
    heavyDirty = true;
    status.setPending({ light: lightDirty, heavy: true });
  }

  function onResetField(key) {
    if (findKey(key)) store.set(key, store.defaultOf(key)); // מסלול המדיניות הרגיל (קל/כבד)
  }

  // ================= S11: ייבוא DOCX + החלת המלצות =================

  /** ייבוא קובץ DOCX (בתים) — המרה במקור היחיד; סירוב פורמט = הודעה עברית בלי קריסה (חוק 14).
   * **P1 (ייבוא תמונות DOCX — D-107ג):** הנכסים שחולצו מה-medialibrary נרשמים בשני
   * המאגרים (resolver לעימוד/ייצוא + מפת בתים לתצוגה/HTML) **לפני** פתיחת הטקסט —
   * העימוד המיידי של 'open' רואה אותם. פתיחת ייבוא חדשה מחליפה את נכסי המסמך
   * (אין השארות מהמסמך הקודם) — אותו דפוס כמו openProjectZipFile. */
  let importNotice = null; // מוצג שוב בסוף העימוד, שהודעותיו מחליפות אותו
  function importDocxFile(bytes, fileName) {
    // **F-04:** קלט עוין שגרם לחריגה לא צפויה — הודעה עברית, והמסמך הנוכחי נשאר
    // (הפענוח קודם לכל החלה).
    let res;
    try { res = importDocx(bytes, fileName); } catch (e) {
      status.setNotice(i18n.tF('ייבוא הקובץ נכשל: שגיאה פנימית ({err}). המסמך הנוכחי לא שונה.', { err: e && e.message ? e.message : String(e) }));
      return false;
    }
    if (res.ok) {
      let rejNote = '';
      if (Array.isArray(res.assets) && res.assets.length) {
        rejNote = rejectedImagesNote(setDocumentAssets(res.assets).rejected); // **F-04:** תמונות שנדחו — מוצהרות
      } else {
        // ייבוא ללא תמונות — ניקוי נכסי המסמך הקודם (המסמך מוחלף כולו)
        try { docAssetBytes.clear(); docAssetResolver = new AssetResolver(); } catch (e) { /* best-effort */ }
      }
      let docText = res.text, boldNote = '';
      const bold = res.boldLines || [];
      if (bold.length && typeof opts.confirmAction === 'function') {
        const names = bold.slice(0, 3).map((i) => `«${docText.split('\n')[i]}»`).join(', ');
        if (opts.confirmAction(i18n.tF('במסמך יש {n} שורות קצרות שכולן מודגשות, למשל: {names}.\nלהפוך אותן לכותרות משנה?', { n: bold.length, names }))) {
          docText = promoteBoldLines(docText, bold);
          boldNote = '  ' + i18n.tF('{n} שורות מודגשות נעשו כותרות משנה.', { n: bold.length });
        }
      }
      importNotice = res.message + boldNote + rejNote;
      onDocumentAction('open', docText); // נתיב מיידי (progress מוצג)
      status.setNotice(res.message + boldNote + rejNote, 30000);
    } else {
      status.setNotice(res.message); // «פורמט לא נתמך» — לא נטען, לא קורס
    }
    return res.ok;
  }

  /** החלת המלצה על טקסט המקור — החלת העריכה באותה פונקציה שהוכיחה אותה (מקור יחיד). */
  function applyRecommendation(rec) {
    if (!rec || !rec.edit || rec.edit.lineFromIdx == null || rec.edit.lineToIdx == null) return false;
    const lines = String(text).split('\n');
    const next = applyEdit(lines, { type: rec.edit.type, fromLine: rec.edit.lineFromIdx, toLine: rec.edit.lineToIdx });
    if (next == null) { status.setNotice(i18n.t('ההמלצה לא הוחלה — השורות במקור השתנו מאז חישובה.')); return false; }
    text = next;
    editor.setText(text);
    onExplicitRetypeset(); // פעולה מפורשת — נתיב מיידי
    status.setNotice(i18n.t('ההמלצה הוחלה והמסמך עומד מחדש.'));
    return true;
  }

  // **B-01 (D-134 / Q-REC):** המלצות עריכה מופרדות מהעימוד — תצוגה מיידית,
  // חישוב שקט ברקע ב-requestIdleCallback רק לפרקים/מסמכים עם ממצאים (עד 200 עמ׳),
  // וכפתור ידני «חשב המלצות» + ביטול שיתופי «בטל» בלשונית הבדיקה.
  const REC_QUALIFYING_KINDS = new Set(['runt-line', 'column-imbalance', 'containment']);
  const REC_MAX_PAGES_GUARD = 200;
  let recIdleHandle = null;
  let recIdleUsesRic = false;
  let recRequestGen = 0;

  function clearScheduledRecommendations() {
    if (recIdleHandle == null) return;
    try {
      if (recIdleUsesRic && typeof globalThis.cancelIdleCallback === 'function') {
        globalThis.cancelIdleCallback(recIdleHandle);
      } else {
        clearTimeout(recIdleHandle);
      }
    } catch (_) { /* best-effort */ }
    recIdleHandle = null;
    recIdleUsesRic = false;
  }

  function cancelRecommendations({ userInitiated = false } = {}) {
    clearScheduledRecommendations();
    recRequestGen++;
    try {
      if (engine && typeof engine.cancelRecommendations === 'function') engine.cancelRecommendations();
    } catch (_) { /* best-effort */ }
    if (testing && typeof testing.setRecommendationsState === 'function') {
      testing.setRecommendationsState('idle');
    }
    if (userInitiated && testing && typeof testing.setRecommendations === 'function') {
      testing.setRecommendations({ computed: false, reason: 'cancelled', recommendations: [], rejected: 0, dryRuns: 0 });
    }
  }

  function hasQualifyingFindings(res) {
    const findings = res && res.report && Array.isArray(res.report.findings) ? res.report.findings : [];
    for (const f of findings) {
      if (f && f.status !== 'resolved' && REC_QUALIFYING_KINDS.has(f.kind)) return true;
    }
    return false;
  }

  function runRecommendations({ force = false, background = false } = {}) {
    clearScheduledRecommendations();
    if (!result || !engine || typeof engine.requestRecommendations !== 'function') return null;
    const myGen = ++recRequestGen;
    const myTypesetGen = typesetGen;
    testing.setRecommendationsState('running', background ? 'מחשב המלצות ברקע…' : 'מחשב המלצות עריכה…');
    const req = engine.requestRecommendations({
      force: force === true,
      onProgress: (info) => {
        if (myGen !== recRequestGen || myTypesetGen !== typesetGen) return;
        testing.setRecommendationsState('running', i18n.tF('מחשב המלצות עריכה (ניסיון {info.dryRun} מתוך {info.maxDryRuns})…', { 'info.dryRun': info.dryRun, 'info.maxDryRuns': info.maxDryRuns }));
      }
    });
    req.promise.then((recs) => {
      if (myGen !== recRequestGen || myTypesetGen !== typesetGen) return;
      testing.setRecommendationsState('idle');
      testing.setRecommendations(recs || null);
    }).catch((e) => {
      if (myGen !== recRequestGen || myTypesetGen !== typesetGen) return;
      const msg = e && e.message ? e.message : String(e);
      if (msg === RESTART_ERROR) { testing.setRecommendationsState('idle'); return; }
      testing.setRecommendationsState('error', 'שגיאה בחישוב המלצות: ' + msg);
    });
    return req;
  }

  function scheduleBackgroundRecommendations() {
    clearScheduledRecommendations();
    if (!result) return;
    // אם המלצות כבר צורפו לתוצאה (קריאה ישירה עם wantRecommendations=true) — מציגים אותן כמות שהן.
    if (result.recommendations) {
      testing.setRecommendations(result.recommendations);
      testing.setRecommendationsState('idle');
      return;
    }
    const pages = canonicalPages();
    if (pages.length > REC_MAX_PAGES_GUARD) {
      // מעל 200 עמ׳ — הצגת סיבת השומר בעברית מיד, בלי שום עימוד ניסיון.
      testing.setRecommendations({
        computed: false,
        reason: `doc-size-guard:${pages.length}>${REC_MAX_PAGES_GUARD}`,
        guardPages: pages.length,
        guardLimit: REC_MAX_PAGES_GUARD,
        recommendations: [],
        rejected: 0,
        dryRuns: 0
      });
      testing.setRecommendationsState('idle');
      return;
    }
    if (!hasQualifyingFindings(result)) {
      testing.setRecommendations({ computed: true, reason: 'no-qualifying-findings', recommendations: [], rejected: 0, dryRuns: 0 });
      testing.setRecommendationsState('idle');
      return;
    }
    testing.setRecommendations(null);
    if (!engine || typeof engine.requestRecommendations !== 'function') {
      testing.setRecommendationsState('idle');
      return;
    }
    // **D-134 (Q-REC):** הספר כבר הוצג מיד — מתזמנים חישוב שקט ברקע רק כשיש ממצאים, עם ביטול.
    const myTypesetGen = typesetGen;
    testing.setRecommendationsState('scheduled', 'מתוזמן חישוב המלצות שקט ברקע…');
    const trigger = () => {
      recIdleHandle = null;
      recIdleUsesRic = false;
      if (myTypesetGen !== typesetGen || !result || (engine && engine.busy)) return;
      runRecommendations({ force: false, background: true });
    };
    if (typeof globalThis.requestIdleCallback === 'function') {
      recIdleUsesRic = true;
      recIdleHandle = globalThis.requestIdleCallback(trigger, { timeout: 1500 });
    } else {
      recIdleUsesRic = false;
      recIdleHandle = setTimeout(trigger, 100);
    }
  }

  // ================= S12: ייצוא (HTML עצמאי / PDF / ZIP) =================

  /** בקשת ייצוא — קריאה בלבד (F-06: אין עימוד/אין שינוי מצב); הפלט דרך opts.onExportFile
   * (בדפדפן: הורדה; בבדיקות: בדיקת הבתים). PDF דורש גופן מוטמע — opts.embeddedFont (בתים)
   * או נתיב הדפדפן: opts.remoteExport + opts.getExportFont (TTF לפי שם משפחה, אסינכרוני)
   * ⇒ הייצוא הכבד רץ ב־Worker (03.11). */
  /** **S5.2 (3):** נעילת כפתורי הייצוא בזמן ייצוא מרוחק — מנע לחיצה כפולה ⇒ ייצוא כפול. */
  function setExportBusy(busy) {
    if (preview && typeof preview.setExportBusy === 'function') preview.setExportBusy(!!busy);
  }

  async function runRemotePdfExport(proof) {
    try {
      const font = await opts.getExportFont(settings['body-font']);
      if (!font || !font.bytes) {
        status.setNotice(i18n.t('ייצוא PDF דורש גופן TTF — לגופן שנבחר לא נמצא קובץ מוטמע. נא לבחור גופן מהסט המוטמע או לטעון TTF.'));
        return { ok: false, reason: 'no-embedded-font' };
      }
      // **W-8 (29.11) + ביקורת 29.11 ממצאים 3.1–3.3:** רקעי העמודים מרוכבים
      // כאן, בתהליך הראשי (HTMLImageElement מפענח גם SVG; ה-Worker אינו
      // יכול) — כל שכבות הרקע בהרכבה אחת עם האלפא האמיתית (בסיס לבן =
      // צבע העמוד ב-PDF), וטעינת נכס מכל URI שהדפדפן טוען. כישלון נכס
      // אינו מושתק עוד ב-info בלבד — נאסף ומוצג למשתמש כאזהרה גלויה
      // (ממצא 3.3).
      let svgRasters = null;
      const bgFailures = [];
      if (pageModelObj) {
        try {
          const { rasterizeSvgBackgroundInks } = require('../../engine/output/svg-raster');
          svgRasters = await rasterizeSvgBackgroundInks(pageModelObj, {
            onFailure: (f) => { if (bgFailures.length < 20) bgFailures.push(f); }
          });
          if (!svgRasters || !Object.keys(svgRasters).length) svgRasters = null;
        } catch (e) { svgRasters = null; }
      }
      const res = await engine.requestExport({ kind: 'pdf', text, settings, fontBytes: font.bytes, fontName: font.name, svgRasters, proof });
      if (opts.onExportFile) opts.onExportFile('pdf', res.bytes, proof ? 'book-proof.pdf' : 'book.pdf');
      const fbNote = font.fallbackFor
        ? i18n.tF(' (הגופן «{font.fallbackFor}» אינו בספרייה — הוטמע «{font.name}» במקומו)', { 'font.fallbackFor': font.fallbackFor, 'font.name': font.name })
        : '';
      // **ממצא 3.3 — אזהרה גלויה:** נכס רקע שלא פוענח ⇒ הייצוא יצא חסר
      // אותו דיו; המשתמש חייב לדעת (לא רק אבחון פנימי ב-info.w8).
      if (bgFailures.length) {
        const pagesList = [...new Set(bgFailures.map((f) => f.page))].slice(0, 5).join(', ');
        const slotsList = [...new Set(bgFailures.map((f) => f.slot))].join('/');
        status.setNotice(i18n.tF('אזהרה: {n} נכסי רקע ({slots}) לא פוענחו ואינם ב-PDF — עמודים {pages}. בדקו את הגדרות הרקע/הטקסטורה (קובץ פגום או כתובת בלתי נגישה).', { n: bgFailures.length, slots: slotsList, pages: pagesList + (bgFailures.length > 5 ? i18n.t(' ועוד') : '') }));
      } else {
        status.setNotice(i18n.tF('יוצא PDF — {pages} עמודים, {outline} סימניות, טקסט נבחר.{note}', { pages: res.info && res.info.pages ? res.info.pages : '?', outline: res.info && res.info.outline ? res.info.outline : 0, note: fbNote }));
      }
      return { ok: true, kind: 'pdf', data: res.bytes, info: res.info, bgFailures };
    } catch (e) {
      status.setNotice('ייצוא PDF נכשל: ' + (e && e.message ? e.message : String(e)));
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  /** חבילת הפרויקט. תמונות המסמך נכנסות אליה באותם בתים שהועברו לעימוד (**29.11 — §7.4.1**). */
  async function buildProjectZip() {
    const docAssets = [];
    for (const [p, b] of docAssetBytes) docAssets.push({ path: p, bytes: b });
    const localFontRefs = computeLocalFontRefs(); // **F-02 (D-05)**
    return (await engine.requestExport({ kind: 'zip', text, settings, extensions: extensions.getBundle ? extensions.getBundle() : null, ...(docAssets.length ? { docAssets } : {}), ...(localFontRefs.length ? { localFonts: localFontRefs } : {}) })).bytes;
  }

  async function runRemoteZipExport() {
    try {
      const bytes = await buildProjectZip();
      if (opts.onExportFile) opts.onExportFile('zip', bytes, 'book-project.zip');
      status.setNotice(docAssetBytes.size
        ? i18n.tF('יוצאה חבילת פרויקט ZIP (מסמך+הגדרות+הרחבות+ערכה+{docAssets.length} תמונות).', { 'docAssets.length': docAssetBytes.size })
        : 'יוצאה חבילת פרויקט ZIP (מסמך+הגדרות+הרחבות+ערכה).');
      return { ok: true, kind: 'zip', data: bytes };
    } catch (e) {
      status.setNotice('ייצוא ZIP נכשל: ' + (e && e.message ? e.message : String(e)));
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  function onExportRequest(kind, proof) {
    if (!result) { status.setNotice(i18n.t('אין תוצאה לייצוא — העמוד עוד לא בוצע.')); return null; }
    // **S5.2 (3):** ייצוא = צילום מצב אחד. בעבר, PDF/ZIP הוזרמו למנוע עם הטקסט/ההגדרות
    // **הנוכחיים** בזמן ש-HTML רינדר את **התוצאה האחרונה** — שני קבצים סותרים
    // מאותו "ייצוא". אם יש שינויים שלא הוחלו (קלים/כבדים) — ייצוא נעצר בהודעה;
    // המשתמש ילחץ ⚡ ואז כל הנתיבים יצאו מאותו מצב בדיוק.
    if (lightDirty || heavyDirty) {
      status.setNotice(i18n.t('קיימים שינויים שלא הוחלו — הפעילו עימוד (⚡) לפני ייצוא'));
      return { ok: false, kind, reason: 'dirty' };
    }
    // **W-2 (השלמת 9c.4):** exportHtml של המורשת הוסר מה-destructure — ה-HTML
    // נוצר מה-PageModel בלבד (exportHtmlFromModel).
    const { exportHtmlFromModel, exportProjectZip } = require('../../engine/output/export-api');
    try {
      if (kind === 'html') {
        const fontCss = (typeof opts.getExportFontCss === 'function' && opts.getExportFontCss()) || '';
        // **פרוסה 4 (§3 — HTML מה-PageModel):** המנוע המאוחד מייצא מהמודל
        // שכבר חושב — אותו מקרין כמו התצוגה החיה; אין typeset נוסף.
        // חסר-מודל = כשל מפורש (אין נפילה לייצוא מהתוצאה הגולמית).
        if (!pageModelObj) {
          status.setNotice(i18n.t('ייצוא HTML דורש PageModel — אין נתיב חלופי (הפעילו עימוד מחדש).'));
          return { ok: false, kind, reason: 'no-page-model' };
        }
        const html = exportHtmlFromModel(pageModelObj, settings, doc, {
          title: (result.metadata && result.metadata['ספר']) || 'ספר',
          // **D-121 (הכרעה #4):** פותר נכסי-תמונה ל-data:URI מוטמע — ה-HTML
          // העצמאי offline שלם (תמונות המסמך מוטמעות בתוך הקובץ).
          resolveDocumentAsset: (ref) => resolveDocumentAssetUri(ref),
          fontCss,
          // **שלב G (29.11 — TYP-SHAPING-01):** אותו ספק גופנים מעוצבים כמו התצוגה
          // החיה — ה-HTML המיוצא מקרין את אותם GID-ים/מיקומים מאותו PageModel.
          shapedGlyphs: (opts.imudLibrary && typeof opts.imudLibrary.shapedFontProvider === 'function')
            ? opts.imudLibrary.shapedFontProvider() : null,
          // **M1.2 (13.12 — very_long):** ייצוא בגושים — כל עמוד משתחרר מיד
          // מה-heap; הקובץ הסופי הוא Blob (לא מחרוזת ענקה אחת).
          chunked: true
        });
        if (opts.onExportFile) opts.onExportFile('html', html, 'book.html');
        status.setNotice(i18n.t('יוצא HTML עצמאי מה-PageModel (חד־קובץ, offline, אין עימוד שני).'));
        return { ok: true, kind, data: html };
      }
      if (kind === 'pdf') {
        // **נתיב הדפדפן (03.11):** המנוע הכבד חי ב־Worker — הייצוא שם עם TTF שנשלף לפי הגופן.
        if (opts.remoteExport && typeof opts.getExportFont === 'function') {
          status.setNotice(i18n.t('מייצא PDF במנוע (Worker)…'));
          setExportBusy(true);
          // fire-and-forget — ההורדה וההודעות בסיום; **S5.2 (3):** שחרור הנעילה בסיום/כשל
          runRemotePdfExport(proof).then(() => setExportBusy(false), () => setExportBusy(false));
          return { ok: true, kind, pending: true };
        }
        if (typeof Buffer === 'undefined') {
          // סביבה ללא מודול בואפרים וללא נתיב מרוחק — הודעה מפורשת (לא כשל שקט)
          status.setNotice(i18n.t('ייצוא PDF דורש גופן מוטמע או נתיב Worker — השתמשו בייצוא ה־HTML העצמאי.'));
          return { ok: false, reason: 'no-buffer-in-browser' };
        }
        if (!opts.embeddedFont) {
          status.setNotice(i18n.t('ייצוא PDF דורש גופן מוטמע — נא לטעון גופן (TTF) בהגדרות המסמך.'));
          return { ok: false, reason: 'no-embedded-font' };
        }
        // **המנוע המאוחד בלבד:** ייצוא מה-PageModel שכבר חושב — כמו הנתיב החי ב-Worker.
        // חסר-מודל (או שאין תוצאת עימוד כלל) = כשל מפורש; אין נפילה שקטה לעימוד מחדש.
        if (!pageModelObj) {
          status.setNotice(i18n.t('ייצוא PDF דורש PageModel — אין נתיב חלופי (הפעילו עימוד קודם).'));
          return { ok: false, kind, reason: 'no-page-model' };
        }
        const { exportPdfFromModel } = require('../../engine/output/export-api');
        const res = exportPdfFromModel(pageModelObj, settings, opts.embeddedFont);
        if (!res.ok) { status.setNotice('ייצוא PDF נכשל: ' + res.error); return res; }
        if (opts.onExportFile) opts.onExportFile('pdf', res.bytes, 'book.pdf');
        // **D-12 (N-5):** הצהרת קישורי ההערות בהודעת הייצוא (השמטה מוצהרת — skipped)
        status.setNotice(i18n.tF('יוצא PDF מה-PageModel — {pages} עמודים, {outline} סימניות, טקסט נבחר{links}{skipped}.', { pages: res.info.pages, outline: res.info.outline, links: Number(res.info.noteLinks) > 0 ? i18n.tF(', {n} קישורי הערות', { n: res.info.noteLinks }) : '', skipped: Number(res.info.noteLinksSkipped) > 0 ? i18n.tF(' ({n} הערות בלי זיווג סמן)', { n: res.info.noteLinksSkipped }) : '' }));
        return { ok: true, kind, data: res.bytes, info: res.info };
      }
      if (kind === 'zip') {
        // **נתיב הדפדפן (03.11):** חבילת הפרויקט נבנית ב־Worker (zip-writer חי שם)
        if (opts.remoteExport) {
          status.setNotice(i18n.t('מייצא חבילת ZIP במנוע (Worker)…'));
          setExportBusy(true);
          runRemoteZipExport().then(() => setExportBusy(false), () => setExportBusy(false)); // **S5.2 (3):** שחרור הנעילה בסיום/כשל
          return { ok: true, kind, pending: true };
        }
        const bytes = exportProjectZip(text, settings, {
          extensions: extensions.getBundle ? extensions.getBundle() : null,
          localFonts: computeLocalFontRefs(), // **F-02 (D-05)**
          // **29.11 (§7.4.1):** נכסי התמונות בחבילה — גם בנתיב ה-Node הישיר
          docAssets: (() => { const out = []; for (const [p, b] of docAssetBytes) out.push({ path: p, bytes: b }); return out; })()
        });
        if (opts.onExportFile) opts.onExportFile('zip', bytes, 'book-project.zip');
        status.setNotice(i18n.t('יוצאה חבילת פרויקט ZIP (מסמך+הגדרות+הרחבות+ערכה).'));
        return { ok: true, kind, data: bytes };
      }
    } catch (e) {
      status.setNotice('הייצוא נכשל: ' + (e && e.message ? e.message : String(e)));
      return { ok: false, error: String(e && e.message || e) };
    }
    return null;
  }


  /** **9c.3 + W-2 (השלמת 9c.4):** מערך העמודים הקנוני של התוצאה הנוכחית —
   * עמודי ה-PageModel בלבד (מקור האמת לגיאומטריה ולתוכן); אין עוד פרופיל
   * legacy. כל צרכן ה-UI (מחוונים, מפת שבירות, סמן↔עמוד) נגזר מכאן — אין
   * תלות סמויה ב-result.pages. */
  function canonicalPages() {
    if (engineProfile === 'unified' && pageModelObj && Array.isArray(pageModelObj.pages)) return pageModelObj.pages;
    return result ? result.pages : [];
  }

  function applyResultToViews(input) {
    const pages = canonicalPages();
    // **פרוסה 3 (§2.1–§2.3) + D-184 (E-07-ZOOM-RESET):** התצוגה מחוברת ל-PageModel;
    // שמירת זום ועוגן גלילה בעימוד חוזר (⚡) של אותו מסמך — איפוס ל-100% רק במסמך חדש באמת.
    const keepView = !pendingResetView;
    pendingResetView = false;
    preview.setResult(result, settings, { keepView, pageModel: pageModelObj, profile: engineProfile });
    testing.setResult(result, { pageModel: pageModelObj, profile: engineProfile });
    scheduleBackgroundRecommendations(); // **B-01 (D-134):** תצוגה מיידית + חישוב ברקע/ידני בלי לחסום עימוד
    // מפרידי העמודים בעורך, לפי הטקסט שנשלח לעימוד (ייתכן שהוקלד עוד בינתיים)
    const src = input || { text, settings };
    typesetInput = src;
    live.setFull(src.text, result, pageModelObj, src.settings);
    if (text !== src.text) live.onEdit(text);
    status.setPages(pages.length);
    status.setPending({ light: lightDirty, heavy: heavyDirty });
    editGoal.clear();
    proof.onTypeset();
  }

  // ================= סנכרונים והפעלות =================

  /** כיוון א׳: סמן בעורך ⇒ הדגשת עמוד בתצוגה. */
  function onCaretMove(charIndex) {
    const page = live.caretToPage(charIndex);
    if (page != null) preview.setCaretHighlight(page);
  }

  /** כיוון ב׳: לחיצה על עמוד / שורת TOC ⇒ מיקום הסמן בעורך. */
  function onActivatePage(pageIndex) {
    const caret = live.pageToCaret(pageIndex);
    if (caret != null) editor.setCaret(caret);
  }

  /** כלל 2 (Working_rules): נתיב ההפעלה האחיד לכל ממצא — קפיצה + הדגשה + סמן. */
  function activateFinding(f) {
    switchTab('preview');
    preview.highlightIssue(f); // כולל scrollToPage
    if (f && f.page != null) {
      const caret = live.pageToCaret(Number(f.page));
      if (caret != null) editor.setCaret(caret);
    }
  }

  // ================= תבניות (REQ-UI-07) =================

  function saveTemplateJson() {
    // תבנית היא עיצוב, בלי תוכן של ספר: שם הספר והמחבר, תקצירים, סימוני הגהה
    const own = Object.fromEntries(Object.entries(settings).filter(([k]) => scopeOf(k) !== 'book'));
    return JSON.stringify({ format: 'tora-typesetter-template', version: 1, settings: own }, null, 2);
  }

  function loadTemplateJson(json) {
    const raw = typeof json === 'string' ? JSON.parse(json) : json;
    if (raw.format !== 'tora-typesetter-template') throw new Error('תבנית לא מוכרת (format שגוי)');
    // **S4.6 (ביקורת 3) — חיבור מיגרציית המדור הקודם למסלול הטעינה בפועל:**
    // מפתחות שאינם ברישום RED עוברים דרך importImudSettings (טבלת ה-disposition)
    // במקום להישאר "לא מוכרים". ערכי ui-state נשמרים ב-_legacy-ui-state (לא אובדם).
    const { getSettingDefs } = require('../../engine/core/settings-registry');
    // **W-3 (27.11) — שחזור החסר מ-2ae45b9:** הסרת המנוע המאוחד (9c.4) מחקה בטעות
    // גם את קריאת ה-adapter הזו; legacy-settings-map.js נשאר כמתאם ייבוא הגדרות
    // בלבד (חוזה התכנית §0.1/§13.4) והסרת הקריאה כאן שברה את טעינת תבניות
    // המדור הקודם — מפתחות IMUD הושמטו בשקט (s10-ui/S4.6 אדום מאז). הוחזר כמו שהיה.
    const { importImudSettings } = require('../../engine/core/legacy-settings-map');
    const migrated = migrate(raw.settings || {});
    const regKeys = new Set(getSettingDefs().map(r => r.id));
    const known = {};
    const legacyKeys = {};
    for (const [k, v] of Object.entries(migrated)) {
      if (k === 'settings_version' || k.startsWith('_')) { known[k] = v; continue; }
      (regKeys.has(k) ? known : legacyKeys)[k] = v;
    }
    let legacySettings = {};
    if (Object.keys(legacyKeys).length) {
      // **EXT-9:** הקטלוג המוטמע (אם נטען) מועבר לפתרון מחסניות הגופן —
      // "Guttman Rashi, Frank Ruhl Libre" ⇒ המשפחה המוטמעת בפועל, כך שהמדידה
      // (font-metrics) והתצוגה משתמשות באותו גופן (מונע סחף live↔ייצוא EXT-13).
      const availableFonts = (opts.imudLibrary && typeof opts.imudLibrary.catalogFamilies === 'function')
        ? opts.imudLibrary.catalogFamilies() : undefined;
      const imp = importImudSettings(legacyKeys, regKeys, {
        contentHeightPx: currentContentHeightPx(),
        ...(availableFonts ? { availableFonts } : {})
      });
      legacySettings = imp.settings; // כולל _legacy-ui-state (ערכי UI נשמרים)
    }
    // **F-J1 (W-5, 27.11):** sanitize בנתיב הייבוא — ערך בלתי-חוקי (enum/טווח)
    // מתורגם דרך ה-disposition (ערך מעידן המקור) או חוזר לברירת המחדל; הפעולה
    // מתועדת ב-issues. הערך הבלתי-חוקי אינו מגיע למנוע בשקט (נתיב אחד לכל קלט).
    const { translateLegacyValue } = require('../../engine/core/legacy-settings-map');
    const given = { ...legacySettings, ...known };
    const { merged, unknownKeys, issues } = mergeWithDefaults(given, { sanitizeIllegal: true, translateValue: translateLegacyValue });
    const unsupportedUnifiedKeys = [];
    if (branchProfile === 'unified') {
      for (const definition of getSettingDefs()) {
        if (definition.unifiedSupport === false
          && Object.prototype.hasOwnProperty.call(merged, definition.id)
          && JSON.stringify(merged[definition.id]) !== JSON.stringify(definition.default)) {
          unsupportedUnifiedKeys.push(definition.id);
          delete merged[definition.id];
        }
      }
    }
    // בתבנית ישנה כתובים גם פרטי הספר. שדה ריק בה אינו מוחק את מה שכתוב בספר הפתוח.
    store.load(Object.fromEntries(Object.entries(merged).filter(([k]) => !BOOK_KEYS.includes(k) && (scopeOf(k) !== 'book' || given[k]))), 'template');
    if (unsupportedUnifiedKeys.length) {
      status.setNotice('התבנית כוללת הגדרות שעדיין אינן נתמכות בפרופיל המאוחד; הן לא הוחלו: ' + unsupportedUnifiedKeys.join(', '));
    }
    markHeavyDirty(); // הגדרות השתנו — המשתמש יחליט מתי לעמד (⚡)
    return { unknownKeys, issues, unsupportedUnifiedKeys };
  }

  /** **S4.6:** גובה תיבת התוכן בפועל של הגדרות העמוד הנוכחיות — להמרות אחוז⇒פיקסל
   * במיפוי מדור קודם (h2-top-distance). נפילה ל-1040 (A4) אם אין גיאומטריה. */
  function currentContentHeightPx() {
    try {
      const { buildPageTemplate } = require('../../engine/layout/page-templates');
      const t = buildPageTemplate('regular', settings, true);
      if (t && t.contentBox && Number(t.contentBox.height) > 0) return Number(t.contentBox.height);
    } catch (e) { /* תבנית לא זמינה — ברירת המחדל בהמשך */ }
    return 1040;
  }

  // ================= דיבאג פר־עמוד (V21) =================

  function buildDebugJson(pageIndex) {
    if (!result) return { error: 'אין תוצאה — עמדו את המסמך תחילה' };
    const ledgerSlice = (result.ledger.issues || []).filter(rec => rec.page === pageIndex || String(rec.target || '').includes(`p${pageIndex}`));
    const traceSlice = (result.trace.events || []).filter(ev => ev.pageIndex === pageIndex);
    const findingsSlice = (result.report.findings || []).filter(f => Number(f.page) === pageIndex);
    // **9c.3 + W-2 (השלמת 9c.4):** בפרופיל המאוחד הגיאומטריה והתוכן של העמוד
    // מה-PageModel — מקור האמת. ענף התוצאה הגולמית שלהלן הוא אבחון הגנתי
    // בלבד (תוצאה ללא מודל לא אמורה להיווצר במנוע היחיד) — לא רנדרר.
    if (engineProfile === 'unified' && pageModelObj && Array.isArray(pageModelObj.pages)) {
      const mp = pageModelObj.pages.find(p => p.index === pageIndex);
      if (!mp) return { error: i18n.tF('עמוד {pageIndex} לא נמצא ב-PageModel', { pageIndex: pageIndex }) };
      return {
        schema: 'page-debug-v1',
        profile: 'unified',
        source: 'PageModel',
        pageIndex,
        type: mp.type,
        geometry: mp.geometry,                      // מידות/שוליים/טורים מהמודל
        ...(mp.spanning ? { spanning: mp.spanning } : {}),
        ...(mp.shaar ? { shaar: mp.shaar } : {}),
        ...(mp.custom ? { custom: { boxes: mp.custom.boxes.length, images: mp.custom.images.length } } : {}),
        lines: (mp.lines || []).map(ln => ({
          id: ln.id, sourceTokenId: ln.sourceTokenId != null ? ln.sourceTokenId : null,
          kind: ln.kind || null, area: ln.area || null,
          x: ln.x, y: ln.y, w: ln.w, h: ln.h,
          words: (ln.words || []).length, projected: ln.projected !== false
        })),
        footnotes: (mp.footnotes || []).map(n => ({ noteId: n.noteId, anchorId: n.anchorId || null, marker: n.marker || null })),
        sideNotes: (mp.sideNotes || []).map(n => ({ noteId: n.noteId, anchorId: n.anchorId || null })),
        images: (mp.images || []).length,
        decorations: (mp.decorations || []).length,
        folioDisplay: mp.folioDisplay || '',
        pageNumber: mp.pageNumber != null ? mp.pageNumber : null,
        findings: findingsSlice,
        ledger: ledgerSlice,                          // פרוסת ledger לעמוד זה
        trace: traceSlice,                            // פרוסת מסלול לעמוד זה
        layoutHash: result.layoutHash
      };
    }
    const pg = result.pages.find(p => p.index === pageIndex);
    if (!pg) return { error: i18n.tF('עמוד {pageIndex} לא נמצא', { pageIndex: pageIndex }) };
    return {
      schema: 'page-debug-v1',
      profile: 'legacy',
      pageIndex,
      type: pg.type,
      template: pg.template,                       // גיאומטריה מלאה: מידות/שוליים/טורים/תיבת תוכן
      contentBox: pg.template && pg.template.contentBox,
      columns: (pg.columns || []).map(c => c.map(ln => ({
        tokenId: ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId),
        heightPx: ln.heightPx, words: (ln.words || []).length, kind: ln.kind || null
      }))),
      footnotes: (pg.footnotes || []).length,
      header: pg.header ? { slots: pg.header.slots ? Object.keys(pg.header.slots) : ['legacy'] } : null,
      folioDisplay: pg.folioDisplay || '',
      findings: findingsSlice,
      ledger: ledgerSlice,                          // פרוסת ledger לעמוד זה
      trace: traceSlice,                            // פרוסת מסלול לעמוד זה
      layoutHash: result.layoutHash
    };
  }

  // ================= **D-05:** שחזור גופנים מקומיים בעלייה + מיזוג לבוררים =================
  // הרשימה המקומית נטענת מ-IndexedDB ונרשמת ב-Worker/FontFace (0 בקשות רשת);
  // כל שינוי (קליטה/הסרה) מרענן את בוררי הגופנים בלוח.
  function refreshFontLists() {
    settingsPanel.refreshFontCatalog(catalogFontFamilies.filter((f) => !localFonts.has(typeof f === 'string' ? f : f.value)).concat(localFonts.entries()));
    simple.refreshFonts();
  }
  localFonts.onChange(refreshFontLists);
  localFonts.restore().then((r) => { if (r && r.count > 0) refreshFontLists(); }).catch(() => { /* כבר דווח בהודעה — המשך בלי גופנים מקומיים */ });

  // ================= מצב התחלתי =================
  status.setOffline(settings['offline-guard'] !== false);
  status.setFonts(opts.fontStatus || 'ready');

  return {
    root, switchTab, editor, settingsPanel, preview, testing, proof, status, engine, extensions, appearance,
    // **שלב 8 פרוסה 2 (§4.4 — המודל בצרכן ה-UI):** גישה ל-PageModel שהתקבל
    // מה-Worker (מאומת + קפוא מחדש). פרוסה 3 תעביר את ה-DOM לצריכתו הבלעדית.
    pageModel: () => pageModelObj,
    // **S75 (בקשה 3):** שליטה/בדיקה של חלוקת סביבת העבודה (המפריד)
    getSplitPct: () => splitPct,
    setSplitPct,
    onExplicitRetypeset, onDocumentAction, onSettingChanged, onResetField,
    onCancelTypeset, // **S1-ה/U-1:** נתיב ביטול מפורש (לבדיקות/אבחון)
    scheduleLightRefresh, activateFinding, saveTemplateJson, loadTemplateJson, buildDebugJson,
    importDocxFile, applyRecommendation, // **S11:** ייבוא DOCX + החלת המלצות
    openProjectZipFile, // **29.11 (§7.4.1):** פתיחת פרויקט ZIP (מסמך+הגדרות+הרחבות+תמונות)
    hasOpenedProject: () => userOpenedProject, // **D-176 (BOOT-RACE-01)**
    exportRequest: onExportRequest, // **S12:** ייצוא (html/pdf/zip) — קריאה בלבד
    buildProjectZip, documentStamp: () => JSON.stringify(settings) + '|' + [...docAssetBytes.keys()].join('|'), // לשחזור הספר אחרי סגירה
    refreshFontCatalog: (families) => { // **03.11 + ‏D-05:** הבוררים מקבלים את הספרייה המוטמעת + הגופנים המקומיים
      catalogFontFamilies = Array.isArray(families) ? families.slice() : [];
      refreshFontLists();
    },
    localFonts, // **D-05:** לבדיקות/אבחון ולשחזור בעלייה
    imudLibrary: opts.imudLibrary || null, // **03.11:** ספריית IMUD לניפוי/הרחבות
    applyLegacyDefaults, // **03.11(ד):** נתיב יחיד להחלת ברירות המקור (פאנל + אתחול)
    getState: () => ({ lightDirty, heavyDirty, lastLightRefreshMs, hasResult: !!result, pages: canonicalPages().length, layoutHash: result ? result.layoutHash : null, gen: typesetGen }),
    setText: (t) => { text = String(t != null ? t : ''); editor.setText(text); },
    getText: () => editor.getText(),
    getSettings: () => settings,
    store, profiles, simple,
    // **S6.1 — פער 1:** הזרקת מסמכי בדיקה (קבוע/רנדומלי) — נתיב מסמך מפורש
    onGenerateTestDocument,
    // **S6.1 — פער 2:** השתמרות הגדרות (SRS §17.1) — נקודות כניסה ל-boot ולבדיקות
    captureSettingsBaseline, restorePersistedSettings, refitShaarText, persistSettingsNow,
    clearPersistedSettings: () => (persist ? persist.clear() : false)
  };
}

module.exports = { createApp, TABS };
