// src/ui/worker-client.js — לקוח מנוע־Worker: single-flight, progress, cancel (REQ-UI-03, D-65)
'use strict';

// הערה ארכיטקטונית: צד ה־Worker (engine-worker-main) אינו נדרש כאן — התעבורה
// ה-inline חיה ב־inline-transport.js (לבדיקות/Node). כך bundle הדפדפן של ה־UI
// אינו גורר את המנוע פעמיים (המנוע נטען רק ב־engine-worker.bundle.js — D-65).

let jobSeq = 0;

/** **S5.2:** קוד שגיאה קבוע לעבודות שמתו עם terminate של ה־Worker (ביטול/החלפה).
 * חוזה יציב: המאזינים (app-shell/imud-library) מזהים אותו במחרוזת ההודעה. */
const RESTART_ERROR = 'worker-restarted';

/** **S5.2:** קידומת לשגיאות worker.onerror (קריסה/כשל טעינה) — שונה מ-RESTART_ERROR:
 * הפעלה מחדש ביוזמתנו = שקט; כשל אמיתי של המנוע = מדווח למשתמש. */
const WORKER_ERROR_PREFIX = 'worker-error: ';

class WorkerEngineClient {
  /**
   * @param {{post:(m:object)=>void, setHandler:(cb:(m:object)=>void)=>void, terminate?:()=>void, setOnError?:(cb:(e:object)=>void)=>void}} transport
   */
  constructor(transport) {
    if (!transport || typeof transport.post !== 'function' || typeof transport.setHandler !== 'function') {
      throw new Error('WorkerEngineClient: transport {post, setHandler} required');
    }
    this.transport = transport;
    this.activeJob = null;      // {jobId, resolve, reject, onProgress, cancelled}
    this.activeRecJob = null;   // **B-01:** חישוב המלצות עריכה — מבוטל שיתופית בלי terminate ל-Worker
    this.pending = new Map();   // **03.11:** עבודות צד (ייצוא/רישום גופן) — מקבילות לעימוד
    this._errorCbs = [];       // **S5.2:** מאזיני כשל של התעבורה (worker.onerror)
    // **S70 (R8-M2):** רישומים שהועברו ל-Worker לאורך החיים — לניגון חוזר אחרי
    // respawn (terminate/קריסה): המופע החדש מתחיל עם זיכרון ריק, ובלי רישום
    // מחדש המדידה היתה נופלת בשקט לגופני fallback (סחף מדידה שקט).
    this._registeredFonts = new Map();   // name → bytes
    this._registeredAssets = new Map(); // collection → items
    this._workerGeneration = typeof transport.getGeneration === 'function' ? transport.getGeneration() : null;
    transport.setHandler((m) => this._onMessage(m));
    if (typeof transport.setOnError === 'function') transport.setOnError((e) => this._onTransportError(e));
  }

  /** **S70 (R8-M2):** ניגון רישומים אחרי respawn. קודם מוודאים שהמופע חי
   *  (ensureAlive מקים מופע חדש אם הקודם מת — ה-respawn קורה כאן, לפני
   *  קריאת הדור), ואז — אם הדור השתנה — מפרסמים את הרישומים מחדש. סדר
   *  ההודעות ב-Worker טורי ⇒ הרישום מקדים בפועל את הבקשה שאחריו.
   *  בתעבורה בלי דור (inline) — אין respawn והפונקציה דוממת. */
  _maybeReplayRegistrations() {
    if (typeof this.transport.ensureAlive !== 'function') return;
    const gen = this.transport.ensureAlive();
    if (gen === this._workerGeneration) return;
    this._workerGeneration = gen;
    for (const [name, bytes] of this._registeredFonts) {
      const { jobId, promise } = this._newPendingJob('font-replay');
      this.transport.post({ type: 'register-font', jobId, name, bytes });
      promise.catch(() => {}); // כשל רישום-חוזר יצוף בתוצאת הריצה הבאה — לא תולה את הלקוח
    }
    for (const [collection, items] of this._registeredAssets) {
      const { jobId, promise } = this._newPendingJob('assets-replay');
      this.transport.post({ type: 'register-assets', jobId, collection, items });
      promise.catch(() => {});
    }
  }

  /** **S5.2:** רישום מאזין לכשל/קריסה של ה־Worker (למשל דפדפן: הודעת מצב עברית).
   * @returns {()=>void} ביטול רישום. */
  onError(cb) {
    if (typeof cb !== 'function') return () => {};
    this._errorCbs.push(cb);
    return () => {
      const i = this._errorCbs.indexOf(cb);
      if (i >= 0) this._errorCbs.splice(i, 1);
    };
  }

  _notifyError(err) {
    for (const cb of this._errorCbs.slice()) {
      try { cb(err); } catch (e) { /* מאזין קולקני — לא חוסם */ }
    }
  }

  /** **S5.2:** worker.onerror — המנוע מת/לא נטען: דחיית כל הבטחות בטיסה + הודעה
   * למאזינים. התעבורה כבר סימנה את עצמה ל-respawn בפוסט הבא — בקשה חדשה
   * תעבוד על מופע טרי (זה תיקון התלייה: לפני כן הפוסט היה מגיע ל-Worker מת). */
  _onTransportError(ev) {
    const detail = (ev && (ev.message || (ev.error && ev.error.message))) || 'worker failed to load';
    const reason = WORKER_ERROR_PREFIX + detail;
    const job = this.activeJob;
    if (job) {
      this.activeJob = null;
      const rej = job.reject; job.resolve = null; job.reject = null;
      if (rej) try { rej(new Error(reason)); } catch (e) { /* נקי כבר */ }
    }
    const recJob = this.activeRecJob;
    if (recJob) {
      this.activeRecJob = null;
      const rej = recJob.reject; recJob.resolve = null; recJob.reject = null;
      if (rej) try { rej(new Error(reason)); } catch (e) { /* נקי כבר */ }
    }
    this._rejectPending(reason);
    this._notifyError(new Error(reason));
  }

  /** **S5.2:** דחיית כל עבודות הצד הממתינות (ייצוא/רישום גופן) — הן לעולם לא
   * ייענו על Worker שמת; בלי זה ההבטחות נתלות לנצח ("הייצוא נתקע"). */
  _rejectPending(reason) {
    for (const [jid, p] of Array.from(this.pending)) {
      this.pending.delete(jid);
      try { p.reject(new Error(reason)); } catch (e) { /* נקי כבר */ }
    }
  }

  _onMessage(m) {
    // **03.11:** הודעות עבודות צד — לפי מזהה במפת ההמתנה
    if (m && m.jobId && this.pending.has(m.jobId)) {
      const p = this.pending.get(m.jobId);
      if (m.type === 'proof-progress') { if (p.onProgress) p.onProgress(m); return; }
      this.pending.delete(m.jobId);
      if (m.type === 'export-error') p.reject(new Error(`export: ${m.message}`));
      else if (m.type === 'export-result' && m.ok === false) p.reject(new Error(`export: ${m.error || 'failed'}`));
      // **S6.0 (R8-L1):** כשל של עבודת צד (register-font-result וכו') נדחה
      // כעת — בעבר נפתר בהצלחה עם {ok:false} ואיש לא בדק (רישום גופן
      // שנכשל נחשב "הצלחה" ⇒ מדידה בפולבק בלי דיווח).
      else if (m.ok === false) {
        // **F-04:** ההודעה העברית של העובד (message) מוצמדת לשגיאה — הצרכן מציג
        // אותה במקום הקוד הטכני; הקוד נשאר ב-message/code לאבחון (תאימות).
        const err = new Error(`side-job: ${m.error || m.message || 'failed'}`);
        if (m.message) err.userMessage = String(m.message);
        if (m.error) err.code = String(m.error);
        p.reject(err);
      }
      else p.resolve(m);
      return;
    }
    // **B-01:** הודעות המלצות עריכה — לפי מזהה activeRecJob
    const recJob = this.activeRecJob;
    if (recJob && m && m.jobId === recJob.jobId) {
      if (m.type === 'recommendations-progress') {
        if (!recJob.cancelled && recJob.onProgress) recJob.onProgress(m);
        return;
      }
      if (m.type === 'recommendations-result') {
        this.activeRecJob = null;
        if (!recJob.cancelled && recJob.resolve) recJob.resolve(m.recommendations);
        return;
      }
      if (m.type === 'recommendations-error') {
        this.activeRecJob = null;
        if (!recJob.cancelled && recJob.reject) recJob.reject(new Error(`recommendations: ${m.message || 'failed'}`));
        return;
      }
    }
    const job = this.activeJob;
    if (!job || !m || m.jobId !== job.jobId) return; // הודעה מעבודה ישנה/זרה — נזרקת
    if (m.type === 'progress') {
      if (!job.cancelled && job.onProgress) job.onProgress(m);
      return;
    }
    if (m.type === 'typeset-result') {
      this.activeJob = null;
      if (!job.cancelled) job.resolve(m.result);
      return;
    }
    if (m.type === 'typeset-error') {
      this.activeJob = null;
      if (!job.cancelled) job.reject(new Error(`engine: ${m.message}`));
    }
  }

  /** רישום עבודת צד במפת ההמתנה. */
  _newPendingJob(prefix) {
    const jobId = `${prefix}-${Date.now().toString(36)}-${++jobSeq}`;
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    this.pending.set(jobId, { resolve, reject });
    return { jobId, promise };
  }

  /** **03.11:** רישום גופן TTF במנוע (למדידת גופן אמיתי בעימוד הבא).
   *  **S70 (R8-M2):** רישום מוצלח נשמר לניגון חוזר אחרי respawn של ה-Worker. */
  registerFont({ name, bytes }) {
    const { jobId, promise } = this._newPendingJob('font');
    this.transport.post({ type: 'register-font', jobId, name, bytes });
    return promise.then((res) => {
      this._registeredFonts.set(name, bytes);
      return res;
    });
  }

  /** **03.11:** רישום אוסף נכסי עיצוב ברישום שבמנוע (שני הצדדים פותרים imud:...).
   *  **S70 (R8-M2):** נשמר לניגון חוזר אחרי respawn. */
  registerAssets({ collection, items }) {
    const { jobId, promise } = this._newPendingJob('assets');
    this.transport.post({ type: 'register-assets', jobId, collection, items });
    return promise.then((res) => {
      // העיצובים נרשמים אחד אחד, וה-Worker שומר את כולם. כך גם הרישום החוזר אחרי הפעלה מחדש.
      const fresh = new Set(items.map((i) => i.id));
      const before = this._registeredAssets.get(collection) || [];
      this._registeredAssets.set(collection, before.filter((i) => !fresh.has(i.id)).concat(items));
      return res;
    });
  }

  /** **03.11:** בקשת ייצוא PDF/ZIP במנוע המלא שב־Worker. bytes חוזר כ-Uint8Array.
   * **W-8 (29.11):** svgRasters — מפת רסטרים 'p<page>#<deco>' שחושבה בתהליך
   * הראשי (רקעי SVG — ה-Worker אינו יכול לפענח SVG ב-Chromium).
   * **29.11 (השלמת D-121 — §7.4.1):** docAssets — מערך {path,bytes} של
   * נכסי תמונות המסמך, לשמירה בחבילת הפרויקט (ZIP בלבד; PDF מוסיף
   * לשלם דרך המודל+resolver). */
  requestExport({ kind, text, settings, fontBytes, fontName, extensions, svgRasters, docAssets, localFonts, proof }) {
    this._maybeReplayRegistrations(); // **S70 (R8-M2):** הייצוא מודד כמו העימוד — גופנים חייבים להיות רשומים
    const { jobId, promise } = this._newPendingJob('export');
    this.transport.post({ type: 'export-request', jobId, kind, text, settings, fontBytes: fontBytes || null, fontName: fontName || null, extensions: extensions || null, svgRasters: svgRasters || null, docAssets: docAssets || null, localFonts: localFonts || null, ...(proof ? { proof: true } : {}) });
    return promise;
  }

  /** **עריכה מיידית:** עימוד פרק אחד (chapter-typeset) — עבודת צד, אינה מבטלת עימוד מלא. */
  requestChapter(req, assets) {
    this._maybeReplayRegistrations();
    const ser = assets && typeof assets.serializeForTransport === 'function' ? assets.serializeForTransport() : null;
    const { jobId, promise } = this._newPendingJob('chapter');
    this.transport.post({ type: 'typeset-chapter', jobId, req, assets: ser && ser.ok === true ? ser : null });
    return promise.then((m) => m.result);
  }

  /** הגהת העימוד: מפת המתיחות של העימוד האחרון. */
  requestProofMap() {
    const { jobId, promise } = this._newPendingJob('proof-map');
    this.transport.post({ type: 'proof-map', jobId });
    return promise.then((m) => m.result);
  }

  /** הגהת העימוד: חיפוש הצעה לממצא אחד. cancel עוצר אחרי הניסיון שרץ כעת, בלי להרוג את ה-Worker. */
  requestProofSuggest(item, { abbreviations = null, onProgress = null } = {}) {
    const { jobId, promise } = this._newPendingJob('proof');
    this.pending.get(jobId).onProgress = onProgress;
    this.transport.post({ type: 'proof-suggest', jobId, item, abbreviations });
    return { promise: promise.then((m) => m.result), cancel: () => this.transport.post({ type: 'cancel', jobId }) };
  }

  /** **29.11 (השלמת D-121 — §7.4.1):** פתיחת חבילת פרויקט ZIP במנוע ה-Worker
   * (מסמך+הגדרות+הרחבות+ערכה+נכסי תמונה). עבודת צד — כמו registerFont.
   * @param {{bytes:(ArrayBuffer|Uint8Array)}} req
   * @returns {Promise<{ok:boolean,text?:string,settings?:object,extensions?:object,theme?:object,docAssets?:Array,assetIssues?:Array,unknownKeys?:Array,issues?:Array}>} */
  requestImportProject({ bytes }) {
    const { jobId, promise } = this._newPendingJob('import');
    this.transport.post({ type: 'import-project-zip', jobId, bytes: bytes || null });
    return promise;
  }

  /** **B-01 (D-134):** בקשת המלצות עריכה על התוצאה האחרונה ב-Worker בלי עימוד בסיס נוסף.
   * בקשה חדשה מבטלת את הקודמת שיתופית (בלי terminate — _lastTypesetResult ו-WASM נשארים חיים). */
  requestRecommendations({ force = false, onProgress = null } = {}) {
    if (this.activeRecJob) this.cancelRecommendations();
    const jobId = `rec-${Date.now().toString(36)}-${++jobSeq}`;
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    const recJob = { jobId, resolve, reject, onProgress: onProgress || null, cancelled: false };
    this.activeRecJob = recJob;
    this.transport.post({ type: 'recommendations', jobId, force: force === true });
    return { promise, jobId, cancel: () => this.cancelRecommendations() };
  }

  /** **B-01:** ביטול שיתופי של חישוב ההמלצות — שולח cancel בלי להרוג את ה-Worker. */
  cancelRecommendations() {
    const recJob = this.activeRecJob;
    if (!recJob) return;
    recJob.cancelled = true;
    this.activeRecJob = null;
    try { this.transport.post({ type: 'cancel', jobId: recJob.jobId }); } catch (_) { /* best-effort */ }
    const resolve = recJob.resolve;
    recJob.resolve = null; recJob.reject = null;
    if (resolve) resolve({ computed: false, reason: 'cancelled', recommendations: [], rejected: 0, dryRuns: 0 });
  }

  /**
   * בקשת עימוד. בקשה חדשה בזמן עבודה פעילה מבטלת את הקודמת (single-flight).
   * **שלב 3 (§3.1-2 — תיקון ביקורת PR #22, חיבור אמיתי לזרימה):** נכסי המסמך
   * עוברים כאן ל-transport מוגדר (serializeForTransport — מזהים כתובות-תוכן
   * + בתים בלבד, בלי נתיבים מקומיים). מקובל AssetResolver חי, או אובייקט
   * transport מוכן ({schema:'asset-transport-v1', assets}). חריגת תקרת העברה
   * (ברירת מחדל 64MB ב-resolver) או transport פגום — דחייה מפורשת לפני המשלוח.
   * @param {{text:string, settings:object, onProgress?:Function, assets?:(object|AssetResolver|null)}} req
   * @returns {{promise:Promise<object>, jobId:string|null, cancel:()=>void}}
   */
  requestTypeset({ text, settings, onProgress, assets }) {
    if (this.activeRecJob) this.cancelRecommendations();
    if (this.activeJob) this.cancel();
    this._maybeReplayRegistrations(); // **S70 (R8-M2):** רישום חוזר לפני העימוד אחרי respawn
    let assetsTransport = null;
    if (assets) {
      if (typeof assets.serializeForTransport === 'function') {
        const ser = assets.serializeForTransport();
        if (!ser || ser.ok !== true) {
          const err = new Error(`typeset: asset transport rejected: ${(ser && (ser.code || ser.message)) || 'serialization-failed'}`);
          return { promise: Promise.reject(err), jobId: null, cancel: () => {} };
        }
        assetsTransport = ser;
      } else if (assets.schema === 'asset-transport-v1' && Array.isArray(assets.assets)) {
        assetsTransport = assets; // transport מוכן — ה-Worker יאמת אינטגרציה בקבלה
      } else {
        const err = new Error('typeset: assets must be an AssetResolver or an asset-transport-v1 object');
        return { promise: Promise.reject(err), jobId: null, cancel: () => {} };
      }
    }
    const jobId = `job-${Date.now().toString(36)}-${++jobSeq}`;
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    const job = { jobId, resolve, reject, onProgress: onProgress || null, cancelled: false };
    this.activeJob = job;
    this.transport.post({ type: 'typeset-request', jobId, text, settings, assets: assetsTransport });
    return { promise, jobId, cancel: () => this.cancel() };
  }

  /** **S5.2:** ביטול העבודה הפעילה: סימון + הודעת cancel + terminate (המנוע סינכרוני —
   * זו הדרך היחידה לקטוע ריצה ארוכה ב־Worker). ה-respawn ממומש כעת בתעבורה
   * (workerTransport): הפוסט הבא בונה מופע חדש — בעבר ההערה "respawn בעת הבקשה
   * הבאה" לא מומשה בשום מקום ⇒ כל בקשה אחרי ביטול נשלחה ל־Worker מת ⇒ האפליקציה
   * נתקעה לנצח ב"מנוע: עמל…".
   * כשהתעבורה מסוגלת להרוג (terminate): העבודה הפעילה ועבודות הצד שבטיסה
   * נדחות ב־RESTART_ERROR — הן לעולם לא ייענו; בלי זה ההבטחות נתלות (bug S5.2).
   * תעבורה בלי terminate (תיאורטי): המנוע חי — הפרדה {cancelled:true} המקורית. */
  cancel() {
    if (this.activeRecJob) this.cancelRecommendations();
    const job = this.activeJob;
    if (!job) return;
    job.cancelled = true;
    this.transport.post({ type: 'cancel', jobId: job.jobId });
    const killed = typeof this.transport.terminate === 'function';
    if (killed) this.transport.terminate(); // ה-respawn: בפוסט הבא (workerTransport)
    this.activeJob = null;
    const resolve = job.resolve, reject = job.reject;
    job.resolve = null; job.reject = null;
    if (killed) {
      // **S5.2:** המנוע מת — התוצאה לעולם לא תחזור: דחייה מפורשת, לא הבטחה תלויה.
      if (reject) reject(new Error(RESTART_ERROR));
      this._rejectPending(RESTART_ERROR); // עבודות צד (ייצוא/רישום) מתות עמו
    } else if (resolve) {
      resolve({ cancelled: true }); // ההבטחה נפרדת במפורש — לא נתלית לנצח
    }
  }

  get busy() { return this.activeJob != null; }
  get recommendationsBusy() { return this.activeRecJob != null; }
}

/** **S5.2:** מתאם Worker אמיתי (דפדפן) — עם respawn.
 * בעבר קיבל מופע קיים; עכשיו מפעל () => new Worker(url): ה־terminate (ביטול/
 * קריסה) מסמן דגל terminated, וה-post הבא בונה מופע חדש מאותו URL
 * (כולל ?v= — אותו cache-busting גם אחרי respawn) ומחדש את המאזינים.
 * כך בקשה אחרי cancel/קריסה לא נשלחת ל־Worker מת. */
function workerTransport(factory) {
  if (typeof factory !== 'function') throw new Error('workerTransport: factory () => Worker required');
  let worker = null;      // המופע החי (null ⇒ עדיין לא נוצר)
  let terminated = false; // **S5.2:** דגל מוות — true עד respawn בפוסט הבא
  let handler = null;     // פונקציית ההודעות של הלקוח
  let errorSink = null;   // **S5.2:** worker.onerror → הלקוח (דחיית בטיסה + הודעה)
  let generation = 0;     // **S70 (R8-M2):** דור המופע — עולה בכל respawn; הלקוח מנגן מחדש רישומים בהחלפת דור

  function attach(w) {
    w.onmessage = (ev) => { if (handler) handler(ev.data); };
    w.onerror = (e) => {
      // המופע שבדק כשל (כולל כשל טעינה) — נסגר ויבוא חדש בפוסט הבא
      try { w.terminate(); } catch (e2) { /* כבר מת */ }
      terminated = true;
      if (errorSink) { try { errorSink(e); } catch (e2) { /* מאזין קולקני */ } }
    };
  }

  function ensure() {
    if (worker && !terminated) return worker;
    worker = factory();       // respawn — אותו URL (?v=) כמו בעלייה הראשונה
    terminated = false;
    generation++;             // **S70:** דור חדש — הלקוח יזהה וירשום מחדש גופנים/נכסים
    attach(worker);
    return worker;
  }

  return {
    post: (m) => { ensure().postMessage(m); },
    setHandler: (cb) => {
      handler = cb;
      if (worker && !terminated) attach(worker); // רישום חוזר — מחדש גם על מופע קיים
    },
    setOnError: (cb) => { errorSink = cb; }, // **S5.2:** אופציונלי — inline אין לו
    // **S70 (R8-M2):** דור המופע הנוכחי — לזיהוי respawn מצד הלקוח
    getGeneration: () => generation,
    // **S70 (R8-M2):** הקמת המופע אם מת (respawn) *כעת* — והחזרת הדור;
    // הלקוח קורא לכך לפני פרסום רישומים חוזרים כדי שהדור ייקרא אחרי ה-respawn.
    ensureAlive: () => { ensure(); return generation; },
    terminate: () => {
      if (worker && !terminated) { try { worker.terminate(); } catch (e) { /* כבר מת */ } }
      terminated = true; // הפוסט הבא יבנה מחדש (respawn)
    }
  };
}

module.exports = { WorkerEngineClient, workerTransport, RESTART_ERROR, WORKER_ERROR_PREFIX };
