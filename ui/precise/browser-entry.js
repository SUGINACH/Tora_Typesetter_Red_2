// src/ui/browser-entry.js — כניסת הדפדפן (מרוכז ל־ui/app.bundle.js ע"י הבונה)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * מריץ את createApp עם Worker אמיתי (engine-worker.bundle.js) ומחבר את
 * יכולות הדפדפן בלבד: קובץ־פתוח לייבוא TXT/תבנית, הורדות Blob, מצב גופנים.
 * המנוע עצמו לא נטען כאן — רק ב־Worker (בלי לחסום את ה־UI — REQ-UI-03).
 */

const { createApp } = require('./app-shell');
const { workerTransport } = require('./worker-client');
const { WorkerEngineClient } = require('./worker-client');
const { createImudLibrary } = require('./imud-library');
const { createDesktopFonts } = require('./desktop-fonts');
const { createSummaryAi } = require('./summary-ai');
const { createRecovery } = require('./recovery');
const { createSettingsPersistence } = require('./settings-persistence'); // **S6.1 (פער 2):** SRS §17.1
const { BASE_CSS } = require('../../engine/output/html-export');
const { getDefaultSettings } = require('../../engine/core/settings-registry'); // **C-09 / D-131:** ערכת השערים בעלייה
const { DEMO_DOCUMENT } = require('./demo-document'); // מסמך ההדגמה הקבוע לעלייה

/** **03.11(ג) תיקון קטסטרופת התצוגה:** הזרקת BASE_CSS — מקור הכללים של העמודים
 * (טורים/שורות/פסים/עיטורים/שערים) המשמש את הייצוא העצמאי — גם לתצוגה החיה.
 * בעבר התצוגה הסתמכה על styles.css שהכיל רק חלק מהכללים: בלי .column{position:absolute}
 * הטורים התמסדרו כבלוקים בזרימה (RTL) — הטקסט נדחק לימין ושכבות חפפו.
 * כללי הגלובל (html,body,.book) של המסמך העצמאי מוסרים — הם שייכים לקובץ המיוצא בלבד. */
function injectPageBaseCss() {
  const scoped = BASE_CSS
    .replace(/^html,body\{[^}]*\}\s*/m, '')
    .replace(/^\.book\{[^}]*\}\s*/m, '');
  const st = document.createElement('style');
  st.textContent = scoped;
  document.head.appendChild(st);
}

let onSaved = () => {}; // במעטפת: הודעה אחרי «שמירה בשם» (נקבע ב-boot)
/** מסירת קובץ למשתמש: הורדה בדפדפן; במעטפת — «שמירה בשם» של Windows. @param {Blob|Uint8Array|string} data */
function saveFile(name, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain' });
  const desktop = window.__toraDesktop;
  if (desktop) {
    blob.arrayBuffer().then((b) => desktop.saveAs(name, b)).then((path) => onSaved(path, null), (e) => onSaved(null, e));
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const downloadJson = (name, json) => saveFile(name, json, 'application/json');

function pickFile(accept, cb) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = accept;
  inp.addEventListener('change', () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => cb(String(r.result));
    r.readAsText(f, 'utf-8');
  });
  inp.click();
}

/** קובץ בינארי (DOCX) — קריאה כ־ArrayBuffer → Uint8Array (S11). */
function pickBinaryFile(accept, cb) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = accept;
  inp.addEventListener('change', () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => cb(new Uint8Array(r.result), f.name);
    r.readAsArrayBuffer(f);
  });
  inp.click();
}

// **ענף preview לצורך parity (engine/legacy-parity-preview-20261119):**
// הענף מריץ את המנוע המאוחד בנתיב הַחַן של הַאַפַּלִיקָצִיה בלבד — אותן הגדרות מיובאות (IMUD),
// אותם גופנים, אותן תבניות הערכה 40 — אך במנוע המאוחד. זהו צד הַהַשְוואה של המיילסטון — לא cutover.
// בַּאַתְרורִית: האתר הציבורי ממשיך לעבוד עם המנוע המורשת; הענף הזה אינו מוזג לאחר שערי parity יוכחו.
const BRANCH_ENGINE_PROFILE = 'unified';

/** מידע בריאה עבור צ'יפ הפרופיל: build-info.json נכתב על ידי הַוּוַרְקְפְלוֹ (commit SHA + חותמת זמן). נתיב יחסי — עובד גם מתוך subpath של Pages. */
async function fetchBuildInfo() {
  try {
    const r = await fetch('build-info.json');
    if (!r.ok) return null;
    const j = await r.json();
    return (j && typeof j === 'object') ? j : null;
  } catch (e) { return null; }
}

function boot() {
  // **D-193 (04.12 — בקשת משתמש):** שפת הממשק — עברית (ברירת המחדל) או
  // אנגלית מה-localStorage; חייב לרוץ לפני יצירת האפליקציה.
  i18n.init();
  const mount = document.getElementById('app');
  if (!mount) return;
  injectPageBaseCss();
  const ASSET_VERSION = '2026-12-17-d36'; // cache-busting: מנע גרסה מיושנת מהמטמון אחרי פריסה
  // **S5.2:** התעבורה מקבלת מפעל () => new Worker(url) במקום מופע קיים —
  // cancel/קריסה (terminate) נטרלו בעבר את המנוע לצמיתות; עכשיו הפוסט הבא
  // בונה מופע חדש מאותו URL (כולל ?v=). בלי זה כל בקשה אחרי ביטול הוחברה
  // ל-Worker מת והאפליקציה נתקעה ב"מנוע: עמל…".
  const engine = new WorkerEngineClient(workerTransport(() => new Worker(`engine-worker.bundle.js?v=${ASSET_VERSION}`)));
  const desktop = window.__toraDesktop || null; // המעטפת (shell/tauri-bridge.js)
  const windowsFonts = desktop || window.__toraFonts || null; // שרת מקומי יכול להגיש רק את הגופנים, בלי שאר המעטפת
  let reportFonts = () => {};
  const imud = createImudLibrary(engine, windowsFonts ? createDesktopFonts(windowsFonts, (r) => reportFonts(r)) : null);
  // **S6.1 (פער 2 — SRS §17.1):** השתמרות הגדרות ב-localStorage — מוגש רק כשיש
  // אחסון אמיתי (בדפדפן). בסביבות בלי אחסון המנגנון כבוי לגמרי (null).
  const settingsPersistence = (typeof window !== 'undefined' && window.localStorage)
    ? createSettingsPersistence(window.localStorage)
    : null;
  const buildInfoPromise = fetchBuildInfo();
  // **D-05 (השלמת השער — תצוגה = PDF):** גישה מאוחרת למנהל הגופנים המקומיים
  // (נקשר אחרי יצירת האפליקציה — המנהל חוזר ב-API שלה). דרוש לייצוא PDF:
  // גופן גוף מקומי חייב להיות מוטמע בבתים שלו ולא ליפול לברירת המחדל.
  let localFontsApi = null;
  const app = createApp(document, {
    engineClient: engine,
    systemFonts: windowsFonts,
    engineVersion: ASSET_VERSION,
    branchEngineProfile: BRANCH_ENGINE_PROFILE, // **ענף preview:** unified בנתיב החן; בַּאַתְרוֹ main השורה אינה קיימת
    branchBuildInfoPromise: buildInfoPromise, // **S1-ה/U-2:** מזהה גרסת הנכסים (שתי החבילות נבנות יחד) — מוצג במידע הריצה
    settingsPersistence, // **S6.1 (פער 2):** השתמרות הגדרות (SRS §17.1)
    storage: window.localStorage || null, // הפרופילים, והבחירה בין הממשק הפשוט למדויק
    // **F-07 (AC-X8):** אישור לפני החלפת ערכה שתדרוס הגדרות שהמשתמש שינה בעצמו
    confirmAction: (msg) => (typeof window !== 'undefined' && typeof window.confirm === 'function') ? window.confirm(msg) : true,
    fontStatus: (typeof document !== 'undefined' && document.fonts) ? 'loading' : 'ready',
    // **03.11:** ייצוא PDF/ZIP במנוע ה־Worker + הורדה בפועל בדפדפן
    remoteExport: true,
    onExportFile: (kind, data, name) => {
      if (kind === 'html') saveFile(name || 'book.html', data, 'text/html');
      else if (kind === 'pdf') saveFile(name || 'book.pdf', data, 'application/pdf');
      else if (kind === 'zip') saveFile(name || 'book-project.zip', data, 'application/zip');
    },
    getExportFont: async (family) => {
      // **D-05 (השלמת השער):** גופן מקומי (IndexedDB) — הבתים מהמנהל המקומי
      // ולא מהספרייה המוטמעת; המדידה (Worker) וההטמעה בייצוא באותה משפחה —
      // תצוגה = PDF. בלי זה גוף הטקסט בגופן מקומי נמדד במנוע נכון אך ה-PDF
      // מוטמע בגופן ברירת המחדל (נמצא בבדיקה החיה של d9).
      if (localFontsApi && typeof localFontsApi.has === 'function' && localFontsApi.has(family)) {
        const bytes = await localFontsApi.ensureRegistered(family);
        if (bytes && bytes.byteLength) return { name: family, bytes };
      }
      // **03.11(ג):** הגוף המבוקש לא בספרייה (למשל שם אנגלי כשהקטלוג בעברית) —
      // נפילה מפורשת לגופן יציב מהסט המוטמע (ברירות מחדל בעברית של IMUD),
      // כך שייצוא PDF עובד מהקופסה גם בלי בחירת גופן מהספרייה. ההודעה מדווחת.
      // **S5.2:** מחסנית גופן ("David Libre, serif") — loadFont היה נכשל בשקט
      // לפני שהיה בקטלוג; loadFontStack פותר את המחסנית למשפחה המוטמעת
      // הראשונה, והשם שמוחזר הוא המשפחה שפועלה בפועל (מדידה/ייצוא עקביים).
      const buf = await imud.loadFontStack(family);
      if (buf) {
        const resolved = (typeof imud.resolveFamily === 'function' && imud.resolveFamily(family)) || String(family).split(',')[0].trim();
        return { name: resolved, bytes: buf };
      }
      const fb = await imud.loadDefaultExportFont();
      return fb ? { name: fb.family, bytes: fb.bytes, fallbackFor: family } : null;
    },
    getExportFontCss: () => imud.exportFontCss(),
    // **03.11:** ספריית העיצובים — לפיקרים בפאנל הבורר
    imudLibrary: imud,
    summaryAi: desktop ? createSummaryAi(desktop.ai) : null,
    onRequestTxtImport: () => pickFile('.txt,text/plain', (text) => app.onDocumentAction('import-txt', text)),
    onRequestDocxImport: () => pickBinaryFile('.docx', (bytes, name) => app.importDocxFile(bytes, name)), // **S11**
    // **M6.1 (13.12):** הורדת הטקסט כפי שהוא בעורך (כולל תחיליות ייבוא Word) כקובץ TXT.
    onDownloadText: () => saveFile('book.txt', '\uFEFF' + app.getText(), 'text/plain;charset=utf-8'),
    // **29.11 (השלמת D-121 — §7.4.1):** פתיחת פרויקט ZIP — חבילה מלאה כולל
    // תמונות המסמך; הפענוח ב-Worker, ההחלה ב-app-shell.
    onRequestProjectImport: () => pickBinaryFile('.zip,application/zip', (bytes, name) => app.openProjectZipFile(bytes, name)),
    onRequestExtensionsImport: () => pickFile('.json,application/json', (json) => app.extensions.importFromText(json, 'הרחבות.json')), // **S11**
    onSaveExtensions: (json) => downloadJson('tora-extensions.json', json), // **S11**
    onSaveTemplate: (json) => downloadJson('settings-template.json', json),
    onLoadTemplate: () => pickFile('.json,application/json', (json) => {
      try {
        app.loadTemplateJson(json);
      } catch (e) {
        alert('טעינת התבנית נכשלה: ' + (e && e.message ? e.message : e));
      }
    }),
    // **D-117-ב:** הקובץ הגדול — הורדת _vl.txt מהאתר (לצד הבאנדלים; cache-buster
    // כמו כל נכסי הגרסה). כשל רשת/404 נדחה בהודעה עברית ברורה ב-app-shell.
    fetchVeryLongDocument: async () => {
      const r = await fetch(`_vl.txt?v=${ASSET_VERSION}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    },
    onDebugDownload: (json, pageIndex) => downloadJson(`page-debug-${pageIndex + 1}.json`, JSON.stringify(json, null, 2)),
    onOpenBuilder: () => { /* הבורר חי בפאנל ההגדרות (settings-panel) מאז 03.11 */ }
  });
  localFontsApi = app.localFonts || null; // **D-05:** לייצוא PDF בגופן גוף מקומי
  let recovery = null;
  reportFonts = (replaced) => app.status.setFontsReplaced(replaced);
  if (desktop) {
    onSaved = (path, e) => app.status.setNotice(e ? i18n.tF('השמירה נכשלה: {err}', { err: (e && e.message) || String(e) }) : path ? i18n.tF('נשמר: {path}', { path }) : i18n.t('השמירה בוטלה.'));
    recovery = createRecovery(desktop, {
      getState: () => ({ text: app.getText() || '', stamp: app.documentStamp() }),
      isBusy: () => engine.busy,
      buildZip: () => app.buildProjectZip(),
      isSample: (t) => t === DEMO_DOCUMENT,
      onError: (e) => app.status.setNotice(i18n.tF('השמירה האוטומטית לשחזור נכשלה: {err}', { err: (e && e.message) || String(e) }))
    });
  }
  mount.appendChild(app.root);
  // **S5.2:** נתיב כשל טעינה של ה-Worker — בעבר לא היה כלל: הסטטוס היה תקוע
  // ב"עמל…" לנצח בלי הודעה. הלקוח כבר דחה את ההבטחות שבטיסה (reject in-flight);
  // כאן נדווח למשתמש בעברית בפס המצב. ה-respawn מאחורי הקלעים: הפוסט הבא יבנה מופע חדש.
  engine.onError(() => {
    app.status.setEngineState('error', {
      message: 'טעינת מנוע העימוד נכשלה — תבוצע הפעלה מחדש בפעולה הבאה. אם הבעיה חוזרת, רעננו את הדף (F5).'
    });
  });
  // **S5.2 (4):** עימוד האתחול אחרי החלת ברירות המחדל — לא לדרוס עימוד פעיל
  // של המשתמש (הדבקה במהלך האתחול): נמתין לפנוי, ואז נעמוד עם ההגדרות הטריות.
  // חסם עליון (~10 שניות) — אחריו ממשיכים בכל זאת; ה-single-flight בטוח מ-S5.2.
  function retypesetWhenIdle(attempt = 0) {
    if (engine.busy && attempt < 200) { setTimeout(() => retypesetWhenIdle(attempt + 1), 50); return; }
    app.onExplicitRetypeset();
  }
  // אחרי ההרכבה: קטלוג הפונטים מתעדכן בפיקרים ברגע שהספרייה נטענת (TDZ-safe)
  imud.loadFontCatalog().then((families) => {
    app.refreshFontCatalog && app.refreshFontCatalog(families);
  }).catch(() => { /* ספרייה לא זמינה (למשל מקומי בלי assets) — ממשק בסיסי */ });
  // **03.11(ד) — "שום דבר מהגדרות ברירת המחדל אינו קיים" (דיווח משתמש 3):**
  // האפליקציה עולה עם ברירות המחדל הגנריות של RED. ברירות המחדל של הפרויקט
  // המקורי (264 מפתחות: גופני עיצוב, שערים, כותרות עליונות, יישורים) מוטמעות
  // בנכסים — ועתה מוחלות אוטומטית בעלייה, כך שספר חדש נראה כמו המקור מהשנייה
  // הראשונה (David Libre/Frank Ruhl Libre/Bellefair, שער ראשי+אחורי+משנה,
  // כותרות עליונות בכל עמוד). כשל טעינה (למשל פתיחה מקומית בלי assets) —
  // נשארות ברירות RED, האפליקציה עובדת; ההודעה מתועדת במצב.
  // **פרוסה 3 (§7 בהוראה — ביקורת מסלול unified לפני שלב 9):** דגל ביקורת
  // מפורש ?engine=unified — מדלג על יישום ברירות המחדל של IMUD בעלייה ומריץ
  // את האפליקציה בפרופיל המאוחד (PageModel renderer). זהו מתג ביקורת בלבד:
  // ברירת המחדל של המשתמש אינה משתנה (עמוד רגיל = legacy, כמו קודם).
  const auditUnified = /[?&]engine=unified\b/.test(String((typeof location !== 'undefined' && location && location.search) || ''));
  // **C-09 / D-131 (שכבת ברירות מחדל אחת):** בעלייה אין עוד ייבוא IMUD — ברירות
  // המחדל הן הרישום (settings-registry), זהות לערכי האתר. נטענים רק הגופנים
  // (קטלוג, גופן החלון, גופן הכותרות) וערכת השערים שברישום (imud-theme-set =
  // ערכה 40 של המקור — S6.2: שערים עם רקע מעוצב). ייבוא IMUD נשאר כמייבא
  // לקבצי הגדרות ישנים ולכפתור «ברירות המקור» בלוח בלבד.
  const bootDefaults = !auditUnified && imud.loadFontCatalog().then(() => imud.loadBootFonts());
  (auditUnified ? Promise.resolve() : bootDefaults).then(async () => {
    const imported = {};
    try {
      // **F-07b:** ערכת השערים שהמשתמש בחר (נשמרה) — לא תמיד ברירת המחדל 40.
      // הבסיס (ברירות העלייה) נלכד עם שערי הערכה שנבחרה, וההפרש השמור יושב מעליו.
      const persistedTheme = (() => {
        try { const d = settingsPersistence && settingsPersistence.load(); return d && d['imud-theme-set'] != null ? Number(d['imud-theme-set']) : null; }
        catch (e) { return null; }
      })();
      const setNo = auditUnified ? 0 : (Number.isFinite(persistedTheme) ? persistedTheme : Number(getDefaultSettings()['imud-theme-set']));
      if (setNo > 0 && typeof imud.ensureThemeSet === 'function') {
        const refs = await imud.ensureThemeSet(setNo);
        if (refs && Object.keys(refs).length) Object.assign(imported, refs);
      }
    } catch (e) { /* ספריית השערים לא זמינה — שערים טקסטואליים, מתועד */ }
    return app.applyLegacyDefaults(imported, { source: 'boot', retypeset: false })
      .then((res) => {
        if (res && res.applied === false && res.reason === 'project-already-opened') return;
        // אישור גלוי שהאתחול הושלם (S6.2 תיקון D).
        app.status.setNotice(i18n.t('ברירות המחדל הוחלו — גופנים, שערים וכותרות.'));
      });
  }).then(() => {
    // **D-176 (BOOT-RACE-01):** אם המשתמש כבר פתח פרויקט ZIP לפני סיום העלייה,
    // אין לדרוס את הגדרות הפרויקט בשחזור localStorage או בעימוד כפול.
    if (typeof app.hasOpenedProject === 'function' && app.hasOpenedProject()) return;
    // **S6.1 (פער 2 — SRS §17.1):** אחרי החלת ברירות המחדל (הבסיס) — שחזור
    // ההפרש השמור של המשתמש (אם קיים) לפני עימוד האתחול. כך ברירות המחדל
    // מוחלות תמיד (כלל הברזל) ובחירות המשתמש שורדות ריענון (SRS §17.1).
    const restored = app.restorePersistedSettings();
    app.refitShaarText().catch(() => { /* ספריית השערים לא זמינה: הגדלים נשארים */ });
    if (restored && restored.restored > 0) {
      app.status.setNotice(i18n.tF('הוחלו {restored.restored} הגדרות שמורות מהסשן הקודם.', { 'restored.restored': restored.restored }));
    }
  }).then(async () => {
    if (typeof app.hasOpenedProject === 'function' && app.hasOpenedProject()) return;
    // **D-193 (04.12):** שחזור handoff החלפת שפה — המסמך שהיה בעורך בעת
    // ההחלפה מוחזר ומתעמד מחדש (ההגדרות שוחזרו כבר מה-localStorage).
    // רץ לפני בדיקת editor-startup: handoff חי חד-פעמי גובר על מסמך לדוגמה.
    try {
      if (window.sessionStorage) {
        const handoffText = window.sessionStorage.getItem('imudify-lang-text-handoff');
        const handoffTab = window.sessionStorage.getItem('imudify-lang-tab-handoff');
        const handoffSplit = window.sessionStorage.getItem('imudify-lang-scroll-handoff');
        window.sessionStorage.removeItem('imudify-lang-text-handoff');
        window.sessionStorage.removeItem('imudify-lang-tab-handoff');
        window.sessionStorage.removeItem('imudify-lang-scroll-handoff');
        if (handoffText && handoffText.trim()) {
          app.setText(handoffText);
          if (handoffTab && typeof app.switchTab === 'function') {
            try { app.switchTab(handoffTab); } catch (e) { /* לשונית לא נמצאה — עורך */ }
          }
          if (handoffSplit && typeof app.setSplitPct === 'function') {
            const pct = parseFloat(handoffSplit);
            if (Number.isFinite(pct)) { try { app.setSplitPct(pct); } catch (e) { /* ברירת מחדל */ } }
          }
          app.status.setNotice(i18n.t('השפה הוחלפה — המסמך שוחזר והוגדש מחדש.'));
          retypesetWhenIdle();
          return;
        }
      }
    } catch (e) { /* sessionStorage חסום — עלייה רגילה (מתועד) */ }
    // במעטפת: הספר שהיה פתוח כשהתוכנה נסגרה
    if (recovery) {
      const bytes = await recovery.load().catch(() => null);
      if (bytes && !(app.getText() || '').trim() && await app.openProjectZipFile(bytes, i18n.t('הספר מהפעם הקודמת'))) return;
    }
    // **D-10 / X-20:** פתיחת העורך — empty (ברירת המחדל, כמו היום) או sample:
    // מסמך הבדיקה הקבוע נטען ומתעמד מיד בעלייה (פעולת מסמך מפורשת — נתיב F-06).
    if (String(app.getSettings()['editor-startup']) === 'sample' && !(app.getText() || '').trim()) {
      app.onDocumentAction('open', DEMO_DOCUMENT);
      app.status.setNotice(i18n.t('מסמך ההדגמה נטען. אפשר לערוך אותו או להחליפו במסמך משלך.'));
      return;
    }
    // עימוד מפורש רק אם כבר יש טקסט בעורך (עלייה עם מסמך שמור)
    if (app.getText && app.getText().trim()) retypesetWhenIdle();
  }).catch(() => { /* נכסים לא זמינים — ברירות RED, מתועד */ }).then(() => { if (recovery) recovery.start(); });
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => app.status.setFonts('ready'));
  }
  if (typeof window !== 'undefined') window.__toraApp = app; // לניפוי ידני
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}

module.exports = { createApp, workerTransport };
