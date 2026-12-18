// keep-gershayim.test.js <תיקיית התוכנה> <שכפול R2> — גרשיים נדפסים כגרשיים כשההגדרה דלוקה
'use strict';
const [APP, R2] = process.argv.slice(2);
(async () => {
  const H = await require('./engine-harness')(APP, R2);
  const text = 'כותרת 2 - סימן כ״ב\nפסקה עם ס״ק ה ועם רמב״ם ועוד מילים רבות כאן בפסקה [הערה על כ״ב ע״א] ועוד מילים.\n';
  const all = (r) => r.pageModel.pages.flatMap((p) => [...(p.lines || []), ...(p.footnotes || []).flatMap((f) => f.lines || [f])]).flatMap((l) => (l.words || []).map((w) => w.text)).join(' ');
  let bad = 0; const ok = (c, m) => { console.log((c ? 'עבר  ' : 'נכשל ') + m); if (!c) bad++; };
  const off = H.typeset(text, H.settings, {}), on = H.typeset(text, { ...H.settings, 'keep-gershayim': true }, {});
  ok(!all(off).includes('\u05F4') && all(off).includes('ס\u05F3ק'), 'כבוי: גרשיים מוחלפים בגרש, כמו קודם');
  ok(all(on).includes('ס\u05F4ק') && all(on).includes('רמב\u05F4ם') && !all(on).includes('ס\u05F3ק'), 'דלוק: גרשיים נשמרים');
  ok(on.contentPreserved && off.contentPreserved, 'התוכן נשמר בשני המצבים');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
