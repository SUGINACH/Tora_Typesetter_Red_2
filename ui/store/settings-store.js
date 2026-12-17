// ui/store/settings-store.js — מאגר ההגדרות: המקום היחיד בממשק שבו הגדרה משתנה
'use strict';

const { SPEC_BOUNDS } = require('../../engine/layout/balancing');
const { HEADER_PRESET_SOURCES } = require('../../engine/decoration/headers-builder');

/**
 * שני הממשקים, פתיחת ספר, תבניות ופרופילים כותבים דרך המאגר בלבד, וכל לוח נרשם
 * לשינויים. לכן שינוי בממשק אחד נראה מיד בשני. המאגר אינו מכיר DOM ואינו מריץ עימוד.
 *
 * all() מחזיר את אובייקט ההגדרות החי, לקריאה בלבד: המנוע והתצוגה קוראים אותו ישירות.
 */

/** למי ההגדרה שייכת. פרופיל נוגע רק ב-'design', ותבנית אינה שומרת 'book'. */
const APP_KEYS = new Set(['apply-mode', 'ui-panels-default', 'debounce-light-change-ms', 'trace-verbosity', 'diagnostics-enabled',
  'audit-stage-snapshots', 'offline-guard', 'enable-shaar-box-editor', 'editor-startup']);
const BOOK_SETTINGS = new Set(['shaar-back-text', 'shaar-box-positions', 'index-subjects-terms',
  '_proofAccepted', '_tocSummaries', '_tocSummaryDrafts', '_edition', '_profile']);
const TEXT_KEYS = new Set(['fn-delim-open', 'fn-delim-close', 'en-line-prefix', 'fn2-prefix', 'dh-mark-open', 'dh-mark-close']);
/**
 * @returns {'book'|'text'|'app'|'design'|'internal'} book = תוכן של ספר אחד; text = הסימנים שבהם כתוב הטקסט;
 *   app = העדפות של התוכנה; internal = נתונים שאין להם פקד, כמו סגנונות מותאמים
 */
function scopeOf(key) {
  if (key.startsWith('imud-book-') || BOOK_SETTINGS.has(key) || /-custom-text$/.test(key)) return 'book';
  if (key.startsWith('_')) return 'internal';
  if (TEXT_KEYS.has(key)) return 'text';
  return APP_KEYS.has(key) ? 'app' : 'design';
}

const inRange = (d, v) => typeof v === 'number' && Number.isFinite(v)
  && (d.min == null || v >= d.min) && (d.max == null || v <= d.max) && (!d.enum || d.enum.includes(v));
/** האם הערך חוקי להגדרה, לפי הרישום. */
function isLegal(def, value) {
  if (def.type === 'enum') return !Array.isArray(def.enum) || def.enum.includes(value);
  if (def.type === 'number') return inRange(def, value);
  if (def.type === 'bool') return typeof value === 'boolean';
  return typeof value === 'string';
}

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * הגדרות שבחירה אחת ממלאת. המנוע קורא את הבחירה עצמה; המילוי קיים כדי שהפקדים
 * יציגו את הערכים שבתוקף. @param {(key:string)=>*} defaultOf ברירת המחדל של מפתח
 */
function derivedSettings(key, value, defaultOf) {
  const out = {};
  if (key === 'balance-profile' && (value === 'spec-85-120' || value === 'current')) {
    for (const stage of ['word-spacing', 'letter-spacing', 'heading-spacing']) {
      const [min, max] = value === 'spec-85-120' ? SPEC_BOUNDS[stage] : [defaultOf(`aq-${stage}-min`), defaultOf(`aq-${stage}-max`)];
      out[`aq-${stage}-min`] = min;
      out[`aq-${stage}-max`] = max;
    }
  }
  if (key === 'header-preset' && (value === 'two-headings' || value === 'split-title')) {
    for (const side of ['recto', 'verso']) {
      for (const pos of ['right', 'center', 'left']) {
        const id = `header-${side}-${pos}-source`;
        out[id] = value === 'two-headings' ? HEADER_PRESET_SOURCES.twoHeadings[pos] : defaultOf(id);
      }
    }
  }
  return out;
}

/**
 * @param {{defs:Array<object>, initial:object, locked?:(def:object)=>boolean}} o
 *   defs = הרישום; initial = ערכי ההתחלה; locked = הגדרה שאי אפשר לשנות כרגע
 * @typedef {{keys:string[], changes:Object<string,{from:*,to:*}>, source:string, rejected:Array<{key:string,value:*,reason:string}>}} StoreEvent
 */
function createSettingsStore({ defs, initial, locked }) {
  const byId = new Map(defs.map((d) => [d.id, d]));
  const defaultOf = (key) => (byId.has(key) ? byId.get(key).default : undefined);
  const values = { ...initial };
  const subscribers = [];

  function reasonToReject(key, value) {
    if (key.startsWith('_')) return null; // נתונים פנימיים: עבודת הכותב, הרחבות, הפרופיל שנבחר
    const def = byId.get(key);
    if (!def) return 'unregistered';
    if (locked && locked(def)) return 'locked';
    return isLegal(def, value) ? null : 'illegal';
  }

  /** @returns {StoreEvent} */
  function commit(patch, source, rejected) {
    const changes = {};
    for (const [key, to] of Object.entries(patch)) {
      const from = values[key];
      if (same(from, to)) continue;
      if (to === undefined) delete values[key]; else values[key] = to;
      changes[key] = { from, to };
    }
    const event = { keys: Object.keys(changes), changes, source, rejected };
    if (event.keys.length || rejected.length) for (const fn of subscribers.slice()) fn(event);
    return event;
  }

  /** כמה הגדרות יחד. ערך לא חוקי או מפתח שאינו רשום אינם נכנסים, ומוחזרים ב-rejected. undefined מוחק מפתח פנימי. */
  function setMany(patch, source) {
    const accepted = {}, rejected = [];
    for (const [key, value] of Object.entries(patch)) {
      const reason = reasonToReject(key, value);
      if (reason) rejected.push({ key, value, reason }); else accepted[key] = value;
    }
    return commit(accepted, source, rejected);
  }

  return {
    all: () => values,
    /** למה הערך לא ייכנס: 'unregistered', 'locked' או 'illegal'. null = ייכנס. */
    check: reasonToReject,
    get: (key) => values[key],
    defaultOf,
    /** בחירה של המשתמש בפקד אחד, עם מה שהיא ממלאת. */
    set(key, value, source = 'user') {
      const reason = reasonToReject(key, value);
      return reason ? commit({}, source, [{ key, value, reason }]) : commit({ ...derivedSettings(key, value, defaultOf), [key]: value }, source, []);
    },
    /** ההגדרות שהבחירה בהגדרה הזאת ממלאת, כדי שאיפוס יחזיר גם אותן. */
    filledBy: (key) => Object.keys(derivedSettings(key, defaultOf(key), defaultOf)),
    setMany,
    /**
     * הגדרות מקובץ ספר. מפתח שאינו רשום נשמר, כדי שספר מגרסה חדשה לא יאבד נתונים.
     * ערך לא חוקי חוזר לברירת המחדל, ולא לערך של הספר הקודם.
     */
    load(settings, source) {
      const patch = {}, rejected = [];
      for (const [key, value] of Object.entries(settings)) {
        const reason = byId.has(key) ? reasonToReject(key, value) : null;
        if (reason) rejected.push({ key, value, reason });
        patch[key] = reason ? defaultOf(key) : value;
      }
      return commit(patch, source, rejected);
    },
    /** @param {(e:StoreEvent)=>void} fn @returns {()=>void} ביטול ההרשמה */
    subscribe(fn) {
      subscribers.push(fn);
      return () => { const i = subscribers.indexOf(fn); if (i >= 0) subscribers.splice(i, 1); };
    }
  };
}

module.exports = { createSettingsStore, scopeOf, isLegal, same };
