'use strict';
// עבודת הכותב נשמרת בקובץ הפרויקט וחוזרת ממנו: «בסדר כך», ראשי תיבות, תקצירים וטיוטות
const assert = require('assert'); const path = require('path');
const APP = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '..'));
const { exportProjectZip, importProjectZip } = require(path.join(APP, 'engine/output/export-api'));
const { getDefaultSettings } = require(path.join(APP, 'engine/core/settings-registry'));
const marks = JSON.stringify(['word-double:abc', 'paren-open:def']);
const own = { _proofAccepted: marks, _proofAbbreviations: JSON.stringify({ on: true, text: 'ע"כ = על כן' }), _tocSummaries: JSON.stringify({ 'סימן א': { text: 'תקציר' } }), _edition: JSON.stringify({ v: 1, pages: [['א', 3, 'א ב ג']], heads: [] }), _tocSummaryDrafts: JSON.stringify({ 'סימן ב': 'טיוטה' }) };
const z = exportProjectZip('טקסט', { ...getDefaultSettings(), ...own, _tokenTexts: 'לא נשמר' });
const r = importProjectZip(z);
assert.strictEqual(r.ok, true, JSON.stringify(r).slice(0, 200));
for (const k of Object.keys(own)) assert.strictEqual(r.settings[k], own[k], k);
assert(!('_tokenTexts' in r.settings));
console.log('6/6 עברו');
