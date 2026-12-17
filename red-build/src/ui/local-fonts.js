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
 *  - **בדיקת fsType (‏C-08, בטעינה):** גופן שהטמעתו אסורה (Restricted/Preview-Print/
 *    Bitmap-only) נדחה **לפני המדידה** בהודעה עברית מפורשת; ‏Installable (‏0) ‏ו-Editable
 *    (‏8) מתקבלים; ‏No-subsetting (‏0x0100) מתקבל באזהרה. מדיניות רישוי מלאה במנוע —
 *    מחוץ להיקף (‏D-130); כאן שער הקליטה של גופן המשתמש.
 *  - מגבלות מתועדות: ‏CFF/OTF (OTTO) ‏ו-WOFF/WOFF2 אינם מתקבלים (ציור/הטמעה
 *    או פענוח אינם נתמכים במנוע — רשימת המגבלות); ‏HTML עצמאי אינו מטמיע גופן מקומי.
 */

const DB_NAME = 'imud-local-fonts';
const DB_VERSION = 1;
const STORE = 'fonts';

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
        if (nameId === 2 && !subfamily) subfamily = txt;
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

/** מדיניות fsType (‏C-08 בשער הקליטה): 0=מותקן, ‏8=ניתן לעריכה ⇒ מותר. */
function fsTypeVerdict(meta) {
  const t = meta.fsType;
  if (t & 0x02) return { allowed: false, message: i18n.tF('הגופן «{family}» מוגבל (fsType: Restricted License) — הטמעה אסורה; הגופן לא נקלט.', { family: meta.family }) };
  if (t & 0x04) return { allowed: false, message: i18n.tF('הגופן «{family}» מוגבל (fsType: Preview & Print) — הטמעה לצורך עריכה אסורה; הגופן לא נקלט.', { family: meta.family }) };
  if (t & 0x0200) return { allowed: false, message: i18n.tF('הגופן «{family}» מוגבל (fsType: Bitmap embedding only) — אין הטמעת קווים; הגופן לא נקלט.', { family: meta.family }) };
  if (t !== 0 && !(t & 0x08)) return { allowed: false, message: i18n.tF('הגופן «{family}» מסמן fsType לא מוכר ({t}) — מתוך זהירות הוא לא נקלט.', { family: meta.family, t: String(t) }) };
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
 * @param {object} opts — { engine, onNotice(msg), isFamilyTaken(family) → bool }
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
      if (!meta.ok) { say(i18n.tF('הגופן לא נקלט: {msg}{src}', { msg: meta.message, src: sourceLabel ? ' (' + sourceLabel + ')' : '' })); return { ok: false, code: meta.code }; }
      if (state.fonts.has(meta.family)) {
        say(i18n.tF('הגופן «{family}» כבר קיים ברשימה המקומית — כדי להחליפו יש להסירו קודם.', { family: meta.family }));
        return { ok: false, code: 'duplicate', family: meta.family };
      }
      if (typeof opts.isFamilyTaken === 'function' && opts.isFamilyTaken(meta.family)) {
        say(i18n.tF('המשפחה «{family}» קיימת כבר בספרייה המוטמעת — לא ניתן להוסיפה כגופן מקומי.', { family: meta.family }));
        return { ok: false, code: 'taken', family: meta.family };
      }
      const verdict = fsTypeVerdict(meta);
      if (!verdict.allowed) { say(i18n.t(verdict.message)); return { ok: false, code: 'fstype', family: meta.family }; }
      const bytes = u8.slice().buffer; // העתק בעלות מקומית
      const rec = { family: meta.family, subfamily: meta.subfamily, fsType: meta.fsType, sizeBytes: bytes.byteLength, addedAt: Date.now(), bytes };
      state.fonts.set(rec.family, rec);
      if (state.db) { try { await idbPut(state.db, rec); } catch (e) { say(i18n.tF('שמירת הגופן «{family}» ב-IndexedDB נכשלה — הוא יישמר להפעלה זו בלבד.', { family: rec.family })); } }
      await registerOne(rec.family);
      say(i18n.tF('הגופן «{family}» נקלט ונרשם (מדידה, תצוגה וייצוא){warn}', { family: rec.family, warn: verdict.warn ? '. ' + verdict.warn : '.' }));
      emitChange();
      return { ok: true, family: rec.family };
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

  /** ‏Local Font Access API — רשימת גופני המערכת (בהרשאת המשתמש). */
  async function querySystemFonts() {
    if (typeof window === 'undefined' || typeof window.queryLocalFonts !== 'function') return { ok: false, code: 'unavailable', message: i18n.t('‏Local Font Access אינו זמין בדפדפן זה (‏Chrome, בהרשאה).') };
    try {
      const fonts = await window.queryLocalFonts();
      const seen = new Map();
      for (const fd of fonts || []) {
        const key = String(fd.family || '');
        if (!key || seen.has(key)) continue;
        seen.set(key, fd); // ה-FontData המקורי — נדרש ל-blob (D-194)
      }
      return { ok: true, fonts: Array.from(seen.values()) };
    } catch (e) {
      return { ok: false, code: 'denied', message: i18n.tF('הגישה לגופני המערכת נדחתה או נכשלה: {err}', { err: e && e.message ? e.message : String(e) }) };
    }
  }

  /** קליטת גופן מערכת לפי פריט מהרשימה (‏FontData.blob ⇒ בתים מקומיים). */
  async function addSystemFont(fontData) {
    if (!fontData || typeof fontData.blob !== 'function') return { ok: false, code: 'bad-fontdata' };
    const blob = await fontData.blob();
    return addBytes(await blob.arrayBuffer(), fontData.fullName || fontData.family);
  }

  /** **D-194 (04.12 — בקשת משתמש):** טעינה אוטומטית של **כל** גופני המערכת
   * בלחיצה אחת — לכל משפחה נקלט הפנים הראשון שמופיע ברשימת הדפדפן
   * (הרישום במחסן ממילא לפי משפחה). קליטה שקטה (סיכום אחד בסוף)
   * עם התקדמות חיה דרך onProgress(done, total, family). הסינון זהה
   * לקליטה בודדת: פורמט (CFF/WOFF נדחים), רישוי (fsType), כפילוּת
   * מקומית והתנגשות עם הספרייה המוטמעת — כל דחייה נספרת ומדווחת. */
  async function addAllSystemFonts(onProgress) {
    if (typeof window === 'undefined' || typeof window.queryLocalFonts !== 'function') {
      return { ok: false, code: 'unavailable', message: i18n.t('‏Local Font Access אינו זמין בדפדפן זה (‏Chrome, בהרשאה).') };
    }
    let fonts;
    try { fonts = await window.queryLocalFonts(); }
    catch (e) {
      return { ok: false, code: 'denied', message: i18n.tF('הגישה לגופני המערכת נדחתה או נכשלה: {err}', { err: e && e.message ? e.message : String(e) }) };
    }
    const seen = new Set(); // משפחות שכבר נקלטו/נוסו בריצה זו
    let added = 0, skipped = 0, failed = 0;
    const total = (fonts || []).length;
    for (let i = 0; i < total; i++) {
      const fd = fonts[i];
      const fam = fd && fd.family ? String(fd.family) : '';
      if (!fam || seen.has(fam)) { skipped++; continue; }
      seen.add(fam);
      try {
        if (typeof fd.blob !== 'function') { failed++; continue; }
        const blob = await fd.blob();
        const res = await addBytes(await blob.arrayBuffer(), fd.fullName || fam, { quiet: true });
        if (res && res.ok) added++;
        else if (res && (res.code === 'duplicate' || res.code === 'taken')) skipped++;
        else failed++;
      } catch (e) { failed++; }
      if (typeof onProgress === 'function') {
        try { onProgress(i + 1, total, fam); } catch (e) { /* מאזין לא חוסם */ }
      }
    }
    onNotice(i18n.tF('נטענו אוטומטית {added} גופני מערכת (דולגו {skipped}, נדחו {failed} — רישוי/פורמט). כולם זמינים בבוררי הגופנים.', { added: String(added), skipped: String(skipped), failed: String(failed) }));
    if (added > 0) emitChange();
    return { ok: true, added, skipped, failed, total };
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
  async function restore() {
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

  return { addFromFile, addBytes, querySystemFonts, addSystemFont, addAllSystemFonts, remove, restore, has, list, entries, ensureRegistered, onChange, registerOne };
}

module.exports = { createLocalFonts, readSfntMeta, fsTypeVerdict };
