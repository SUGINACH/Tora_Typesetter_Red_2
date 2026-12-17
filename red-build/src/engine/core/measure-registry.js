// src/engine/core/measure-registry.js — רישום מדידה לכל typeset (B-02 / MEASUREAPI-01)
'use strict';

/**
 * **B-02:** מופע `MeasureAPI` אחד לכל זוג (משפחה, מימוש) בתוך typeset יחיד.
 * מחליף בנייה חוזרת של `new MeasureAPI(...)` בתוכן העניינים, בחותמות המבניות
 * וב-materialize — בלי מטמון גלובלי לתהליך (`MeasureAPI.forFamily` אינו מתרוקן
 * כשהגדרות משתנות בין עימודים).
 */
const { MeasureAPI } = require('../typography/measure-api');

function createMeasureRegistry(settings) {
  const byKey = new Map();
  return function measureFor(family, impl = 'font-metrics') {
    if (!family) return null;
    const fam = String(family).trim();
    if (!fam) return null;
    const key = fam + '|' + impl;
    let m = byKey.get(key);
    if (!m) {
      m = new MeasureAPI({ ...settings, 'body-font': fam }, impl);
      byKey.set(key, m);
    }
    return m;
  };
}

module.exports = { createMeasureRegistry };
