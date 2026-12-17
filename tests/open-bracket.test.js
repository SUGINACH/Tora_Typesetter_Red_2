// open-bracket.test.js <תיקיית התוכנה> <שכפול R2> — סוגר פתוח בכותרת או בהערת סיום לא עוצר את העימוד ולא בולע את הספר
'use strict';
(async () => {
  const H = await require('./engine-harness')(process.argv[2], process.argv[3]); let bad = 0;
  const body = 'גוף הפסקה כאן, ויש בו כמה מילים [הערה רגילה] וסוף. '.repeat(6).trim();
  const run = (name, text, check, o) => {
    let r = null, e = null; try { r = H.typeset(text, { ...H.settings, ...o }, {}); } catch (x) { e = x.message; }
    const lines = r ? r.pageModel.pages.flatMap((p) => p.lines || []) : [], all = r ? JSON.stringify(r.pageModel) : '';
    const ok = r && r.contentPreserved === true && check(r, lines, all);
    if (!ok) bad++; console.log(ok ? 'עבר' : 'נכשל', name, e || (r && `${r.pages.length} עמודים, שימור ${r.contentPreserved}`));
  };
  const blocks = (r) => r.tokens.filter((t) => t.type === 'paragraph' || t.kind === 'paragraph').length;
  const H2 = 'כותרת 1 - חלק\nכותרת 2 - ';
  run('נסגר בשורה הבאה', `${H2}סימן [הערה\nנמשכת] סוף\n${body}\n${body}`, (r) => blocks(r) === 2);
  run('לא נסגר', `${H2}סימן [הערה\n${body}\n${body}`, (r) => blocks(r) === 2);
  run('לא נסגר, שורה ריקה', `${H2}סימן [הערה\n\n${body}`, (r) => blocks(r) === 1);
  run('סוגר בלי פותח', `${H2}סימן הערה]\n${body}`, (r) => blocks(r) === 1);
  run('הערת סיום פתוחה', `${H2}סימן\n${body}\nהערת סיום - טקסט [פתוח\n${body}`, (r) => blocks(r) === 2);
  run('הערת סיום שנסגרת בהמשך', `${H2}סימן\n${body}\nהערת סיום - טקסט [פתוח\nנסגר] כאן\n${body}`, (r) => blocks(r) === 2);
  run('כותרת 3', `${H2}סימן\nכותרת 3 - משנה [פתוח\n${body}`, (r) => blocks(r) === 1);
  console.log(bad ? `נכשלו ${bad}` : 'עבר'); process.exit(bad ? 1 : 0);
})();
