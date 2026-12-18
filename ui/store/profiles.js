// ui/store/profiles.js — פרופילי עיצוב: פרופיל הוא רשימת ההפרשים מברירת המחדל של RED
'use strict';

const { scopeOf, same } = require('./settings-store');
const BUILTIN = require('../../profiles');

/**
 * פרופיל נוגע רק בעיצוב (scopeOf = 'design'): פרטי הספר, הסימנים שבהם כתוב הטקסט
 * והעדפות התוכנה אינם משתנים כשהוא נטען. שם הפרופיל שנבחר נשמר עם הספר במפתח
 * _profile. בלי המפתח הזה העיצוב נמדד מול ברירת המחדל של RED.
 */

const DEFAULT_ID = 'red';
const STORAGE_KEY = 'imudify-profiles';
const DEFAULT_KEY = 'imudify-default-profile'; // הפרופיל שספר חדש נפתח בו. בלי המפתח: ברירת המחדל של RED
const MY_DEFAULT_ID = 'my-default';
const FORMAT = 'imudify-profiles';
const VERSION = 1;

/** הפרופילים של המשתמש. רשימה שאי אפשר לקרוא (פגומה או מגרסה חדשה יותר) זורקת, ולכן אינה נדרסת. */
function createProfileStorage(storage) {
  return {
    read() {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const o = JSON.parse(raw);
      if (!o || o.format !== FORMAT || o.version !== VERSION || !Array.isArray(o.profiles)) throw new Error('profiles: unknown format');
      return o.profiles.filter((p) => p && p.id && p.name && p.settings && typeof p.settings === 'object');
    },
    write(profiles) { storage.setItem(STORAGE_KEY, JSON.stringify({ format: FORMAT, version: VERSION, profiles })); },
    readDefault() { const v = storage.getItem(DEFAULT_KEY); return v ? String(v) : null; },
    writeDefault(id) { if (id) storage.setItem(DEFAULT_KEY, String(id)); else storage.removeItem(DEFAULT_KEY); }
  };
}

/**
 * @param {{store:object, base:object, storage?:object|null}} o base = כל ההגדרות בברירת המחדל של RED;
 *   storage = createProfileStorage, או null כשאין היכן לשמור
 */
function createProfiles({ store, base, storage }) {
  const designKeys = Object.keys(base).filter((k) => store.defaultOf(k) !== undefined && scopeOf(k) === 'design');

  function mine() { try { return storage ? storage.read() : []; } catch (e) { return []; } }
  const list = () => [...BUILTIN.map((p) => ({ ...p, builtin: true })), ...mine()];
  const find = (id) => list().find((p) => p.id === id) || null;

  /** הפרופיל שהמשתמש שמר כברירת מחדל, אם עדיין קיים; אחרת null (ברירת המחדל של RED). */
  function defaultId() {
    let id = null;
    try { id = storage && storage.readDefault ? storage.readDefault() : null; } catch (e) { id = null; }
    return id && id !== DEFAULT_ID && mine().some((p) => p.id === id) ? id : null;
  }
  /** known=false: הספר עוצב בפרופיל שאינו שמור במחשב הזה. ההגדרות עצמן נמצאות בספר. */
  function active() {
    let ref = null;
    try { ref = JSON.parse(store.get('_profile') || 'null'); } catch (e) { /* נמדד מול ברירת המחדל */ }
    const found = find((ref && ref.id) || defaultId() || DEFAULT_ID);
    return found ? { ...found, known: true } : { id: ref.id, name: String(ref.name || ''), settings: {}, known: false };
  }

  /** כל הגדרות העיצוב כפי שהפרופיל קובע אותן. הגדרה שאינה חוקית עוד נשארת בברירת המחדל. */
  function designOf(profile) {
    const out = {};
    for (const k of designKeys) out[k] = k in profile.settings && !store.check(k, profile.settings[k]) ? profile.settings[k] : base[k];
    return out;
  }
  const differs = (from) => { const now = store.all(); return designKeys.filter((k) => !same(now[k], from[k])); };
  /** ההגדרות שהמשתמש שינה מאז שנטען הפרופיל. */
  const changes = () => differs(designOf(active()));

  /** מה ישתנה אם הפרופיל ייטען: patch, ואילו מהשינויים של המשתמש יוחלפו: replaces. */
  function plan(id) {
    const want = designOf(find(id)), patch = {};
    for (const k of differs(want)) patch[k] = want[k];
    return { patch, replaces: changes().filter((k) => k in patch) };
  }

  // כשיש ברירת מחדל של המשתמש, גם בחירה מפורשת ב-RED נרשמת בספר, אחרת היא הייתה נקראת כברירת המחדל של המשתמש
  const mark = (p) => ({ _profile: p && (p.id !== DEFAULT_ID || defaultId()) ? JSON.stringify({ id: p.id, name: p.name }) : undefined });
  const current = () => { const now = store.all(); return Object.fromEntries(differs(base).map((k) => [k, now[k]])); };
  function write(change) {
    if (!storage) throw new Error('profiles: no storage');
    storage.write(change(storage.read()));
  }

  return {
    list, active, changes, plan, defaultId,
    /** קביעת פרופיל קיים כברירת המחדל לספר חדש; null = חזרה לברירת המחדל של RED. */
    setDefault(id) {
      if (!storage || !storage.writeDefault) throw new Error('profiles: no storage');
      if (id && (id === DEFAULT_ID || !mine().some((p) => p.id === id))) throw new Error('profiles: unknown profile');
      storage.writeDefault(id || null);
    },
    /** ההגדרות הנוכחיות נשמרות בפרופיל «ברירת המחדל שלי» (נוצר או מתעדכן), והוא נקבע כברירת המחדל. */
    saveAsDefault(name) {
      const p = { id: MY_DEFAULT_ID, name, settings: current() };
      write((all) => (all.some((x) => x.id === MY_DEFAULT_ID) ? all.map((x) => (x.id === MY_DEFAULT_ID ? { ...x, settings: p.settings } : x)) : [...all, p]));
      storage.writeDefault(MY_DEFAULT_ID);
      store.setMany(mark(find(MY_DEFAULT_ID)), 'profile');
      return find(MY_DEFAULT_ID);
    },
    /** כל הגדרות העיצוב כפי שהפרופיל הפעיל קובע אותן. */
    values: () => designOf(active()),
    /** ברירת המחדל של RED כוללת את שערי הערכה, שנטענים אחרי העלייה. */
    setBase(next) { base = next; },
    apply: (id) => store.setMany({ ...plan(id).patch, ...mark(find(id)) }, 'profile'),
    // הפעולות הבאות זורקות כשאי אפשר לשמור, ואז דבר לא השתנה
    saveAs(name) {
      const p = { id: `my-${Date.now().toString(36)}`, name, settings: current() };
      write((all) => [...all, p]);
      store.setMany(mark(p), 'profile');
      return p;
    },
    update(id) {
      const settings = current();
      write((all) => all.map((p) => (p.id === id ? { ...p, settings } : p)));
      store.setMany(mark(find(id)), 'profile');
    },
    rename(id, name) {
      write((all) => all.map((p) => (p.id === id ? { ...p, name } : p)));
      if (active().id === id) store.setMany(mark(find(id)), 'profile');
    },
    remove(id) {
      const wasActive = active().id === id;
      write((all) => all.filter((p) => p.id !== id));
      if (storage.readDefault && storage.readDefault() === id) storage.writeDefault(null);
      if (wasActive) store.setMany(mark(null), 'profile');
    }
  };
}

module.exports = { createProfiles, createProfileStorage, DEFAULT_ID, MY_DEFAULT_ID };
