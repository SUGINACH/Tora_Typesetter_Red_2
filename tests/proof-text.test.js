'use strict';
// בדיקות הטקסט של מצב ההגהה. הרצה: node proof-text.test.js [תיקיית התוכנה]
const assert = require('assert');
const path = require('path');
const APP = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '..'));
const { checkText, applyFixes } = require(path.join(APP, 'audit/proof-text'));
const { DEMO_DOCUMENT } = require(path.join(APP, 'ui/precise/demo-document'));
let n = 0; const fails = [];
const t = (name, fn) => { n++; try { fn(); } catch (e) { fails.push(name + '\n    ' + e.message); } };
const kinds = (txt, o) => checkText(txt, o).findings.map((f) => f.kind);
const one = (txt, kind, sev, frag) => {
  const fs = checkText(txt).findings;
  assert.deepStrictEqual(fs.map((f) => f.kind), [kind]);
  assert.strictEqual(fs[0].severity, sev);
  if (frag != null) assert.strictEqual(txt.slice(fs[0].start, fs[0].end), frag);
  return fs[0];
};
const H = 'שם הספר - בדיקה\n\nכותרת 2 - סימן א: פתיחה\n';

// ---- תקין: אפס ממצאים ----
t('מסמך ההדגמה נקי', () => assert.deepStrictEqual(checkText(DEMO_DOCUMENT).findings.map((f) => f.kind + '|' + f.excerpt), []));
t('ריק', () => assert.deepStrictEqual(kinds(''), []));
t('הערה תקינה על פני שתי שורות בפסקה', () => assert.deepStrictEqual(kinds(H + 'פסקה [הערה ארוכה\nשנגמרת כאן] והמשך.'), []));
t('מניין א) ב) אינו סוגר חסר', () => assert.deepStrictEqual(kinds(H + 'א) דבר ראשון. ב) דבר שני. 1) שלישי.'), []));
t('סוגריים בתוך הערה ובתוך גוף', () => assert.deepStrictEqual(kinds(H + 'גוף (מקור) ועוד [הערה (מקור) כאן] סוף (עוד [הערה] כאן).'), []));
t('מאמר מוסגר על פני כמה פסקאות', () => assert.deepStrictEqual(kinds(H + '(היינו, דהיה לומר כך.\nוזהו שאמר.)\nסוף.'), []));
t('מראה מקום שמסתיים במספר', () => assert.deepStrictEqual(kinds(H + 'כתב (שבת דף לא) ועוד (יומא ג) וכן (כלים פ"ב, ג) סוף.'), []));
t('מניין בתוך סוגריים', () => assert.deepStrictEqual(kinds(H + 'גוף (א) ועוד (יש בזה: א) דבר, ב) דבר) סוף.'), []));
t('הפניה לסימן קיים', () => assert.deepStrictEqual(kinds('כותרת 2 - סימן א\nעיין לקמן סימן ב\'.\nכותרת 2 - סימן ב\nראה לעיל סי\' א.'), []));
t('הפניה לספר אחר אינה נבדקת', () => assert.deepStrictEqual(kinds('כותרת 2 - סימן א\nעיין שו"ע סימן תקנ"א סעיף ב.\nכותרת 2 - סימן ב\nסוף.'), []));
t('לעיל סימן זה אינו מספר', () => assert.deepStrictEqual(kinds('כותרת 2 - סימן א\nראה לעיל סימן זה ולעיל סימן טוב.\nכותרת 2 - סימן ב\nסוף.'), []));
t('ספר בלי כותרות סימן: אין בדיקת הפניות', () => assert.deepStrictEqual(kinds('כותרת 2 - פתיחה\nעיין לקמן סימן ק.'), []));
t('מספור שמתחיל מחדש בכל חלק', () => assert.deepStrictEqual(kinds('כותרת 1 - חלק א\nכותרת 2 - סימן א\nx\nכותרת 2 - סימן ב\nx\nכותרת 1 - חלק ב\nכותרת 2 - סימן א\nx'), []));
t('טווח סימנים', () => assert.deepStrictEqual(kinds('כותרת 2 - סימן א-ג\nx\nכותרת 2 - סימן ד\nx'), []));
t('טו, טז', () => assert.deepStrictEqual(kinds('כותרת 2 - סימן י"ד\nx\nכותרת 2 - סימן ט"ו\nx\nכותרת 2 - סימן טז\nx\nכותרת 2 - סימן י״ז\nx'), []));
t('כפל לשון מקובל', () => assert.deepStrictEqual(kinds(H + 'ענו אמן אמן, וטוב מאד מאד, ויום יום ידרושון.'), []));
t('הערת עורך ## אינה נבדקת', () => assert.deepStrictEqual(kinds(H + 'טקסט ##לבדוק ( כאן [ שוב שוב## המשך.'), []));
t('שלוש נקודות', () => assert.deepStrictEqual(kinds(H + 'וכו\' ... והמשך.'), []));

// ---- שגיאה אחת ----
t('[ פתוח בכותרת ואחריה שורה', () => one('כותרת 2 - סימן א [הערה\nטקסט.', 'bracket-open', 'severe', '['));
t('[ בכותרת, ] בשורה הבאה: הערה תקינה', () => assert.deepStrictEqual(kinds('כותרת 2 - סימן א [הערה\nטקסט] סוף.'), []));
t('[ פתוח בכותרת, והערה תקינה אחריה', () => one('כותרת 2 - סימן א [הערה\nטקסט [הערה] סוף.', 'bracket-open', 'severe', '['));
t('[ פתוח בהערת סיום', () => one(H + 'הערת סיום - דבר [פתוח\nטקסט.', 'bracket-open', 'severe', '['));
t('[ פתוח בכותרת ואחריה שורה ריקה', () => one('כותרת 2 - סימן א [הערה\n\nטקסט.', 'bracket-open', 'severe', '['));
t('[ פתוח בפסקה', () => one(H + 'פסקה [הערה בלי סוף.\n\nפסקה.', 'bracket-open', 'severe', '['));
t('הערה פתוחה שבולעת כותרת', () => one(H + 'פסקה [הערה בלי סוף.\nכותרת 2 - סימן ב\nטקסט [הערה] סוף.', 'bracket-swallows', 'severe', '['));
t('] מיותר', () => one(H + 'פסקה הערה] סוף.', 'bracket-close', 'severe', ']'));
t('( פתוח', () => one(H + 'פסקה (מקור בלי סוף.', 'paren-open', 'severe', '('));
t(') מיותר', () => one(H + 'פסקה ארוכה מאוד) סוף.', 'paren-close', 'severe', ')'));
t('( פתוח בפסקה, סוגר רק אחרי כותרת', () => assert.deepStrictEqual(kinds('כותרת 2 - סימן א\nגוף (פתוח.\nכותרת 2 - סימן ב\nגוף סגור כאן מאוד) סוף.'), ['paren-open', 'paren-close']));
t('( פתוח בתוך הערה', () => one(H + 'פסקה [הערה (מקור] סוף.', 'paren-open', 'severe', '('));
t('הפניה לסימן שלא קיים', () => one('כותרת 2 - סימן א\nעיין לקמן סימן ל"ז שם.\nכותרת 2 - סימן ב\nסוף.', 'ref-missing', 'severe', 'לקמן סימן ל"ז'));
t('סימן חסר', () => { const f = one('כותרת 2 - סימן א\nx\nכותרת 2 - סימן ב\nx\nכותרת 2 - סימן ד\nx', 'seq-missing', 'severe'); assert.ok(/סימן ג/.test(f.message)); });
t('סימן כפול', () => one('כותרת 2 - סימן א\nx\nכותרת 2 - סימן ב\nx\nכותרת 2 - סימן ב\nx', 'seq-duplicate', 'severe'));
t('ספר לא רציף: ממצא אחד בלבד', () => {
  const s = [1, 4, 9, 12, 20, 31, 40].map((x) => `כותרת 2 - סימן ${x}\nx`).join('\n');
  assert.deepStrictEqual(kinds(s), ['seq-sparse']);
});
t('הערה ריקה', () => one(H + 'פסקה [ ] סוף.', 'note-empty', 'medium', '[ ]'));
t('מילה כפולה ותיקון', () => {
  const s = H + 'הלך הלך לדרכו.'; const f = one(s, 'word-double', 'light', 'הלך הלך');
  assert.strictEqual(applyFixes(s, [f]), H + 'הלך לדרכו.');
});
t('רווח כפול ותיקון', () => { const s = H + 'אחד  שנים.'; const f = one(s, 'space-double', 'light'); assert.strictEqual(applyFixes(s, [f]), H + 'אחד שנים.'); });
t('רווח לפני פיסוק ותיקון', () => { const s = H + 'אחד , שנים.'; const f = one(s, 'space-punct', 'light'); assert.strictEqual(applyFixes(s, [f]), H + 'אחד, שנים.'); });
t('כמה תיקונים יחד', () => {
  const s = H + 'אחד  שנים , שלוש  ארבע.'; const fs = checkText(s).findings;
  assert.strictEqual(applyFixes(s, fs), H + 'אחד שנים, שלוש ארבע.'); assert.deepStrictEqual(kinds(applyFixes(s, fs)), []);
});

// ---- «בסדר כך» ----
t('מפתח נשאר כשמקום אחר משתנה', () => {
  const a = H + 'הלך הלך לדרכו.'; const k = checkText(a).findings[0].key;
  assert.strictEqual(checkText('שם הספר - אחר\n\nשורה חדשה.\n' + a.slice(H.length)).findings[0].key, k);
});
t('מפתח משתנה כשהפסקה משתנה', () => assert.notStrictEqual(checkText(H + 'הלך הלך לדרכו.').findings[0].key, checkText(H + 'הלך הלך לביתו.').findings[0].key));
t('שני מופעים באותה פסקה: מפתחות שונים', () => { const f = checkText(H + 'א  ב  ג').findings; assert.strictEqual(new Set(f.map((x) => x.key)).size, 2); });
t('תוחמי הערה מותאמים', () => assert.deepStrictEqual(kinds(H + 'פסקה {הערה פתוחה.', { fnOpen: '{', fnClose: '}' }), ['bracket-open']));
t('CRLF', () => { const s = (H + 'אחד  שנים.').replace(/\n/g, '\r\n'); const f = checkText(s).findings; assert.strictEqual(s.slice(f[0].start, f[0].end), '  '); });
t('סדר לפי מיקום, שורה מ-1', () => { const f = checkText(H + 'אחד  שנים.').findings[0]; assert.strictEqual(f.line, 4); });

for (const f of fails) console.log('FAIL ' + f);
console.log(`${n - fails.length}/${n} עברו`); process.exit(fails.length ? 1 : 0);
