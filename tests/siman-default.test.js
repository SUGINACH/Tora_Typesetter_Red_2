// siman-default.test.js <APP> — «סימן» מעל כותרת 2: כבוי בספר חדש, ונשאר דלוק בספר שנשמר לפני d55
'use strict';
const path = require('path');
const APP = process.argv[2];
const { getDefaultSettings } = require(path.join(APP, 'engine/core/settings-registry'));
const { migrate, mergeWithDefaults } = require(path.join(APP, 'engine/output/project-io'));
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
ok(getDefaultSettings()['siman-enabled'] === false, 'ספר חדש: הסימן כבוי');
const old = mergeWithDefaults(migrate({ "footnote-run-on": false, settings_version: 2 })).merged;
ok(old['siman-enabled'] === true, 'ספר שמור ישן בלי המפתח: הסימן דלוק כמו שהיה');
const savedOff = mergeWithDefaults(migrate({ 'footnote-run-on': false, 'siman-enabled': false, settings_version: 2 }));
ok(savedOff.merged['siman-enabled'] === false, 'ספר שמור עם סימן כבוי נשאר כבוי');
process.exit(fail ? 1 : 0);
