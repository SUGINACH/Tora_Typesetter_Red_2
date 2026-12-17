'use strict';
// סימוני «בסדר כך» נשמרים בקובץ הפרויקט וחוזרים ממנו
const assert = require('assert'); const path = require('path');
const APP = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '..'));
const { exportProjectZip, importProjectZip } = require(path.join(APP, 'engine/output/export-api'));
const { getDefaultSettings } = require(path.join(APP, 'engine/core/settings-registry'));
const marks = JSON.stringify(['word-double:abc', 'paren-open:def']);
const z = exportProjectZip('טקסט', { ...getDefaultSettings(), _proofAccepted: marks });
const r = importProjectZip(z);
assert.strictEqual(r.ok, true, JSON.stringify(r).slice(0, 200));
assert.strictEqual(r.settings._proofAccepted, marks);
console.log('1/1 עברו');
