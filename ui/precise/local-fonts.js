// src/ui/local-fonts.js — גופני מערכת/קבצים מקומיים (D-05 / U-9 / D-124ד)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * **D-05 — גופני מערכת ובחירת קובץ, ללא רשת:**
 *  - מקורות: (א) בחירת קובץ גופן מהדיסק (‏<input type=file>); ‏(ב) Local Font Access
 *    API ‏(‏window.queryLocalFonts — Chrome; בהרשאת המשתמש) — פענוח ה-blob מקומית.
 *  - אחסון: ‏IndexedDB בלבד (‏imud-local-fonts) — הקובץ לעולם לא עולה לרשת ולא
 *    נשמר בפרויקט ZIP (הפרויקט שומר הפניה בשם המשפחה בלבד).
 *  - רישום דו-צדדי כמו שאר הגופנים: ‏engine.registerFont ל-Worker (מדידה אמיתית
 *    לפני העימוד — D-119 — והטמעה בייצוא PDF) ‏+ FontFace לתצוגה.
 *  - **בדיקת fsType (‏C-08, בטעינה):** גופן שהטמעתו אסורה (Restricted/Bitmap-only) נדחה
 *    **לפני המדידה** בהודעה עברית מפורשת; ‏Installable (‏0), ‏Editable (‏8) ו-Preview & Print
 *    (‏4) מתקבלים; ‏No-subsetting (‏0x0100) מתקבל באזהרה. מדיניות רישוי מלאה במנוע —
 *    מחוץ להיקף (‏D-130); כאן שער הקליטה של גופן המשתמש.
 *  - מגבלות מתועדות: ‏CFF/OTF (OTTO) ‏ו-WOFF/WOFF2 אינם מתקבלים (ציור/הטמעה
 *    או פענוח אינם נתמכים במנוע — רשימת המגבלות); ‏HTML עצמאי אינו מטמיע גופן מקומי.
 */

const DB_NAME = 'imud-local-fonts';
const DB_VERSION = 1;
const STORE = 'fonts';
const REGULAR = /^(regular|normal|book|roman|רגיל)$/i;

/** פרסור sfnt מינימלי — משפחה (name ID 1/2) ‏+ fsType (‏OS/2+8). אין תלות במנוע. */
function readSfntMeta(u8) {
  if (!(u8 && u8.length > 12)) return { ok: false, code: 'empty', message: i18n.t('קובץ ריק או קצר מדי') };
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = dv.getUint32(0);
  if (tag === 0x774F4632) return { ok: false, code: 'woff2', message: i18n.t('WOFF2 אינו נתמך לגופן מקומי (מדידה/הטמעה — מגבלה מתועדת); ניתן להמיר ל-TTF') };
  if (tag === 0x774F4646) return { ok: false, code: 'woff', message: i18n.t('WOFF אינו נתמך לגופן מקומי; ניתן להמיר ל-TTF') };
  if (tag === 0x4F54544F) return { ok: false, code: 'cff', message: i18n.t('גופן CFF/OTF אינו נתמך להטמעה ב-PDF (מגבלה מתועדת); ניתן להמיר ל-TTF (glyf)') };
  if (tag !== 0x00010000 && tag !== 0x74727565) return { ok: false, code: 'not-sfnt', message: i18n.t('פורמט גופן לא מזוהה (sfnt/TrueType בלבד)') };
  const numTables = dv.getUint16(4);
  let nameOff = 0, os2Off = 0;
  for (let i = 0; i < numTables; i++) {
    const p = 12 + i * 16;
    if (p + 16 > u8.length) break;
    const t = dv.getUint32(p);
    if (t === 0x6E616D65) nameOff = dv.getUint32(p + 8); // 'name'
    else if (t === 0x4F532F32) os2Off = dv.getUint32(p + 8); // 'OS/2'
  }
  // שם משפחה — מועדף Windows Unicode (פלטפורמה 3), נפילה ל-Mac (פלטפורמה 1)
  let family = null, subfamily = null, familyMac = null, subfamilyMac = null;
  if (nameOff && nameOff + 6 < u8.length) {
    const count = dv.getUint16(nameOff + 2);
    const strOff = nameOff + dv.getUint16(nameOff + 4);
    for (let i = 0; i < count; i++) {
      const rec = nameOff + 6 + i * 12;
      if (rec + 12 > u8.length) break;
      const platform = dv.getUint16(rec);
      const nameId = dv.getUint16(rec + 6);
      const len = dv.getUint16(rec + 8);
      const off = dv.getUint16(rec + 10);
      if (nameId !== 1 && nameId !== 2) continue;
      const from = strOff + off;
      if (from + len > u8.length) continue;
      let txt = '';
      if (platform === 3) { // UTF-16BE
        for (let j = 0; j + 1 < len; j += 2) txt += String.fromCharCode(dv.getUint16(from + j));
      } else if (platform === 1) { // Mac Roman — בתים בודדים (קירוב לטיני)
        for (let j = 0; j < len; j++) txt += String.fromCharCode(u8[from + j]);
      } else continue;
      txt = txt.replace(/\0/g, '').trim();
      if (!txt) continue;
      if (platform === 3) {
        if (nameId === 1 && !family) family = txt;
        if (nameId === 2 && (!subfamily || dv.getUint16(rec + 4) === 0x0409)) subfamily = txt; // הסגנון באנגלית, ולא בשפה הראשונה שברשימה
      } else {
        if (nameId === 1 && !familyMac) familyMac = txt;
        if (nameId === 2 && !subfamilyMac) subfamilyMac = txt;
      }
    }
  }
  family = family || familyMac;
  subfamily = subfamily || subfamilyMac || '';
  if (!family) return { ok: false, code: 'no-family-name', message: i18n.t('לא נמצא שם משפחה בטבלת השמות של הגופן') };
  const fsType = os2Off && os2Off + 10 <= u8.length ? dv.getUint16(os2Off + 8) : 0;
  return { ok: true, family, subfamily, fsType: fsType & 0x0F0F, noSubsetting: !!(fsType & 0x0100) };
}

/** האם יש בגופן אותיות עבריות: א׳ בטבלת התווים (cmap, תבניות 4 ו-12). */
function hasHebrew(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), want = 0x05D0;
  try {
    let cmap = 0;
    for (let i = 0; i < dv.getUint16(4); i++) if (dv.getUint32(12 + i * 16) === 0x636D6170) cmap = dv.getUint32(20 + i * 16);
    if (!cmap) return false;
    for (let i = 0; i < dv.getUint16(cmap + 2); i++) {
      const t = cmap + dv.getUint32(cmap + 8 + i * 8), format = dv.getUint16(t);
      if (format === 12) {
        for (let g = 0; g < dv.getUint32(t + 12); g++) if (dv.getUint32(t + 16 + g * 12) <= want && dv.getUint32(t + 20 + g * 12) >= want) return true;
      } else if (format === 4) {
        const n = dv.getUint16(t + 6) / 2;
        for (let s = 0; s < n; s++) {
          const end = dv.getUint16(t + 14 + s * 2);
          if (end < want) continue;
          const at = t + 16 + n * 2 + s * 2, start = dv.getUint16(at);
          if (start > want) break;
          const delta = dv.getUint16(at + n * 2), ro = dv.getUint16(at + n * 4);
          const gid = ro ? dv.getUint16(at + n * 4 + ro + (want - start) * 2) : want;
          if (gid && ((gid + delta) & 0xFFFF)) return true;
          break;
        }
      }
    }
  } catch (e) { /* טבלה פגומה */ }
  return false;
}

/** שם לבחירה: הפנים הרגילות בשם המשפחה, והאחרות בתוספת הסגנון, כדי ש-David ו-David Bold יישמרו שניהם. */
const faceName = (family, style) => (!style || REGULAR.test(style) ? family : `${family} ${style}`);

/**
 * מדיניות fsType (‏C-08 בשער הקליטה), לפי מפרט OS/2 של OpenType: ‏Restricted אוסר רק כשהוא לבדו (2),
 * וכשדולקות כמה סיביות קובעת המקלה שבהן. ‏Preview & Print (‏4) מתיר הטמעה במסמך לצפייה ולהדפסה, וזה
 * ה-PDF. קובץ הגופן עצמו אינו נכנס לייצוא ה-HTML ולא לפרויקט.
 */
function fsTypeVerdict(meta) {
  const t = meta.fsType, use = t & 0x0F;
  if (use === 0x02) return { allowed: false, message: i18n.tF('הגופן «{family}» מוגבל (fsType: Restricted License) — הטמעה אסורה; הגופן לא נקלט.', { family: meta.family }) };
  if (t & 0x0200) return { allowed: false, message: i18n.tF('הגופן «{family}» מוגבל (fsType: Bitmap embedding only) — אין הטמעת קווים; הגופן לא נקלט.', { family: meta.family }) };
  if ((t & ~0x0100) && !(use & 0x0C)) return { allowed: false, message: i18n.tF('הגופן «{family}» מסמן fsType לא מוכר ({t}) — מתוך זהירות הוא לא נקלט.', { family: meta.family, t: String(t) }) };
  return { allowed: true, warn: meta.noSubsetting ? i18n.tF('הערה: הגופן «{family}» מסמן No-subsetting — הייצוא יטמיע את הגופן המלא (ללא צמצום).', { family: meta.family }) : null };
}

/** פתיחת IndexedDB (‏promise) — יצירה עצלה של המחסן. */
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error(i18n.t('IndexedDB אינו זמין בסביבה זו'))); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'family' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error(i18n.t('פתיחת IndexedDB נכשלה')));
  });
}

function idbAll(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
function idbPut(db, rec) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(rec);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}
function idbDelete(db, family) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(family);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * יצירת מנהל הגופנים המקומיים.
 * @param {object} opts — { engine, onNotice(msg), isFamilyTaken(family) → Promise<bool> }
 *   engine — לקוח ה-Worker (‏registerFont); ‏onNotice — הודעות למשתמש;
 *   isFamilyTaken — בדיקת התנגשות מול הספרייה המוטמעת.
 */
function createLocalFonts(opts = {}) {
  const engine = opts.engine;
  const onNotice = typeof opts.onNotice === 'function' ? opts.onNotice : (() => {});
  const listeners = new Set();
  const state = {
    db: null,
    fonts: new Map(),       // family → { family, subfamily, fsType, sizeBytes, addedAt, bytes }
    registered: new Set(),  // family ⇒ נרשם ב-Worker + FontFace במופע הנוכחי
    faces: new Set()
  };

  function onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); }
  function emitChange() { for (const cb of listeners) { try { cb(); } catch (e) { /* מאזין לא חוסם */ } } }

  /** רישום דו-צדדי: ‏Worker (מדידה D-119 + הטמעה ב-PDF) ‏+ FontFace לתצוגה. */
  async function registerOne(family) {
    const rec = state.fonts.get(family);
    if (!rec || !engine) return false;
    if (!state.registered.has(family)) {
      const res = await engine.registerFont({ name: family, bytes: rec.bytes.slice(0) });
      if (!res || res.ok === false) {
        onNotice(i18n.tF('רישום הגופן «{family}» במנוע נכשל{msg} — המדידה תיפול לטבלה.', { family, msg: res && res.message ? ': ' + res.message : '' }));
      } else {
        state.registered.add(family);
      }
    }
    if (!state.faces.has(family) && typeof FontFace !== 'undefined') {
      try {
        const face = new FontFace(family, rec.bytes);
        await face.load();
        document.fonts.add(face);
        state.faces.add(family);
      } catch (e) { /* תצוגה נכשלה — המדידה/הייצוג עדיין תקינים */ }
    }
    return true;
  }

  /** קליטת בתים: פרסור → fsType → בדיקת התנגשות → IndexedDB → רישום.
   * **D-194:** מצב שקט (bulkOpts.quiet) לטעינה המרובה — ההודעות הפר-גופן
   * מוחלפות בסיכום אחד; הסינון עצמו זהה לקליטה בודדת (שקיפות נשמרת). */
  async function addBytes(buf, sourceLabel, bulkOpts) {
    const quiet = !!(bulkOpts && bulkOpts.quiet);
    const say = (msg) => { if (!quiet) onNotice(msg); };
    try {
      const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      const meta = readSfntMeta(u8);
      if (!meta.ok) { say(i18n.tF('הגופן לא נקלט: {msg}{src}', { msg: meta.message, src: sourceLabel ? ' (' + sourceLabel + ')' : '' })); return { ok: false, code: meta.code, message: meta.message }; }
      const name = (bulkOpts && bulkOpts.as) || meta.family;
      if (state.fonts.has(name)) {
        say(i18n.tF('הגופן «{family}» כבר קיים ברשימה המקומית — כדי להחליפו יש להסירו קודם.', { family: name }));
        return { ok: false, code: 'duplicate', family: name };
      }
      if (!(bulkOpts && bulkOpts.as) && typeof opts.isFamilyTaken === 'function' && await opts.isFamilyTaken(meta.family)) {
        say(i18n.tF('המשפחה «{family}» קיימת כבר בספרייה המוטמעת — לא ניתן להוסיפה כגופן מקומי.', { family: meta.family }));
        return { ok: false, code: 'taken', family: meta.family };
      }
      const verdict = fsTypeVerdict(meta);
      if (!verdict.allowed) { say(i18n.t(verdict.message)); return { ok: false, code: 'fstype', family: meta.family, message: i18n.t(verdict.message) }; }
      const bytes = u8.slice().buffer; // העתק בעלות מקומית
      const rec = { family: name, subfamily: meta.subfamily, fsType: meta.fsType, sizeBytes: bytes.byteLength, addedAt: Date.now(), bytes };
      state.fonts.set(rec.family, rec);
      let stored = !!state.db;
      if (state.db) { try { await idbPut(state.db, rec); } catch (e) { stored = false; say(i18n.tF('שמירת הגופן «{family}» ב-IndexedDB נכשלה — הוא יישמר להפעלה זו בלבד.', { family: rec.family })); } }
      await registerOne(rec.family);
      say(i18n.tF('הגופן «{family}» נקלט ונרשם (מדידה, תצוגה וייצוא){warn}', { family: rec.family, warn: verdict.warn ? '. ' + verdict.warn : '.' }));
      if (!quiet) emitChange();
      return { ok: true, family: rec.family, stored };
    } catch (e) {
      say(i18n.tF('קליטת הגופן נכשלה: {err}', { err: e && e.message ? e.message : String(e) }));
      return { ok: false, code: 'error' };
    }
  }

  /** בחירת קובץ (‏<input type=file>) — קריאה מקומית בלבד. */
  async function addFromFile(file) {
    if (!file) return { ok: false, code: 'no-file' };
    const buf = await file.arrayBuffer();
    return addBytes(buf, file.name);
  }

  /** ‏Local Font Access API — גופני המערכת, בהרשאת המשתמש. */
  async function querySystemFonts() {
    if (typeof window === 'undefined' || typeof window.queryLocalFonts !== 'function') return { ok: false, code: 'unavailable', message: i18n.t('‏Local Font Access אינו זמין בדפדפן זה (‏Chrome, בהרשאה).') };
    try {
      const fonts = (await window.queryLocalFonts()).filter((fd) => fd.family); // ה-FontData המקורי — נדרש ל-blob (D-194)
      // דפדפן שחוסם את הגישה מחזיר רשימה ריקה, בלי שגיאה
      if (!fonts.length) return { ok: false, code: 'empty', message: i18n.t('הדפדפן לא מסר אף גופן: הגישה לגופני המערכת חסומה בו, ולכן שום גופן לא נטען. אפשר לבחור קובץ גופן, לאשר לאתר גישה לגופנים ולנסות שוב, או לעבוד בתוכנה המותקנת, שבה גופני Windows זמינים מעצמם.') };
      return { ok: true, fonts };
    } catch (e) {
      return { ok: false, code: 'denied', message: i18n.tF('הגישה לגופני המערכת נדחתה או נכשלה: {err}', { err: e && e.message ? e.message : String(e) }) };
    }
  }

  /** הגופנים שבמחשב, לבחירה: מהמעטפת (Windows) או מהדפדפן, בהרשאתו. */
  async function systemChoices() {
    if (opts.systemFonts) {
      const { fonts } = await opts.systemFonts.getFonts(), byName = new Map();
      for (const f of fonts) {
        const style = [f.bold && 'Bold', f.italic && 'Italic'].filter(Boolean).join(' ');
        if (f.italic || byName.has(faceName(f.family, style))) continue; // המעטפת קוראת רגיל או מודגש בלבד
        const v = fsTypeVerdict({ family: f.family, fsType: f.fsType & 0x0F0F });
        byName.set(faceName(f.family, style), { name: faceName(f.family, style), problem: v.allowed ? '' : i18n.t('הרישיון של הגופן אוסר להטמיע אותו'), read: async () => {
          const b = await opts.systemFonts.readFont(f.family, f.bold);
          return b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer;
        } });
      }
      return { ok: true, fonts: [...byName.values()] };
    }
    const found = await querySystemFonts();
    if (!found.ok) return found;
    return { ok: true, fonts: found.fonts.map((fd) => ({ name: faceName(fd.family, fd.style), problem: '', read: async () => (await fd.blob()).arrayBuffer() })) };
  }

  /** קובצי הגופן שבתיקייה, לבחירה. קובץ שאי אפשר להטמיע מוצג עם הסיבה. */
  async function folderChoices(files) {
    const byName = new Map();
    for (const file of files) {
      if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) continue;
      let meta;
      try { meta = readSfntMeta(new Uint8Array(await file.arrayBuffer())); } catch (e) { meta = { ok: false, message: i18n.t('הקובץ לא נקרא') }; }
      const name = meta.ok ? faceName(meta.family, meta.subfamily) : file.name;
      if (byName.has(name)) continue;
      const v = meta.ok ? fsTypeVerdict(meta) : { allowed: false };
      byName.set(name, { name, problem: !meta.ok ? meta.message : v.allowed ? '' : i18n.t('הרישיון של הגופן אוסר להטמיע אותו'), read: () => file.arrayBuffer() });
    }
    return [...byName.values()];
  }

  /** שמירת עותק של הגופנים שנבחרו. @returns {Promise<{saved:string[], failed:Array<{name:string,message:string}>}>} */
  async function saveChosen(items, onProgress) {
    if (ready) await ready;
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      try { await navigator.storage.persist(); } catch (e) { /* בלי התחייבות של הדפדפן הגופנים עדיין נשמרים */ }
    }
    const saved = [], failed = [];
    for (let i = 0; i < items.length; i++) {
      const { name, read } = items[i];
      let r;
      try { r = await addBytes(await read(), name, { quiet: true, as: name }); } catch (e) { r = { ok: false, message: e && e.message }; }
      if (r.ok && r.stored === false) failed.push({ name, message: i18n.t('אין מקום לשמירה, והגופן זמין רק עד הסגירה') });
      else if (r.ok) saved.push(name);
      else if (r.code !== 'duplicate') failed.push({ name, message: r.message || i18n.t('הקובץ לא נקרא') });
      if (onProgress) onProgress(i + 1, items.length);
    }
    if (items.length) emitChange();
    return { saved, failed };
  }

  /** הסרה: מחיקה מ-IndexedDB (הרישום ב-Worker נשאר עד רענון — ללא השפעה). */
  async function remove(family) {
    state.fonts.delete(family);
    if (state.db) { try { await idbDelete(state.db, family); } catch (e) { /* כבר דווח */ } }
    onNotice(i18n.tF('הגופן «{family}» הוסר מהרשימה המקומית.', { family }));
    emitChange();
    return true;
  }

  /** שחזור בעלייה — כל הגופנים השמורים נרשמים מחדש (‏0 בקשות רשת). */
  let ready = null;
  function restore() { ready = restoreAll(); return ready; }
  async function restoreAll() {
    try {
      state.db = await openDb();
      const all = await idbAll(state.db);
      for (const rec of all) {
        if (!rec || !rec.family || !rec.bytes) continue;
        state.fonts.set(rec.family, rec);
      }
      let okCount = 0;
      for (const family of state.fonts.keys()) {
        try { await registerOne(family); okCount++; } catch (e) { /* רישום בודד נכשל — ממשיכים */ }
      }
      if (okCount > 0) emitChange();
      return { ok: true, count: okCount };
    } catch (e) {
      return { ok: false, count: 0, message: e && e.message ? e.message : String(e) };
    }
  }

  function has(family) { return state.fonts.has(String(family || '').trim()); }
  function list() {
    return Array.from(state.fonts.values()).map(r => ({ family: r.family, subfamily: r.subfamily, fsType: r.fsType, sizeBytes: r.sizeBytes, addedAt: r.addedAt }));
  }
  function entries() {
    return list().map(r => ({ value: r.family, label: i18n.tF('{family} (מקומי)', { family: r.family }), local: true }));
  }
  /** הבטחת רישום לפני שימוש בהגדרה (עמיד לרענון Worker). */
  async function ensureRegistered(family) {
    const f = String(family || '').trim();
    if (!state.fonts.has(f)) return null;
    await registerOne(f);
    return state.fonts.get(f).bytes;
  }

  return { systemChoices, folderChoices, saveChosen, addFromFile, addBytes, remove, restore, has, list, entries, ensureRegistered, onChange, registerOne };
}

module.exports = { createLocalFonts, hasHebrew, readSfntMeta, fsTypeVerdict };
