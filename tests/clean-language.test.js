// node clean-language.test.js <APP> <R2> <ספר ארוך> — לשון נקייה במספרי העמודים (page-num-clean-language)
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3];
let checks = 0;
const ok = (c, m) => { assert(c, m); checks++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };

(async () => {
  const H = await require('./engine-harness')(APP, R2, { 'measure-impl': 'table' });
  const F = H.R('decoration/folio'), reg = H.R('core/settings-registry');
  const def = reg.getDefaultSettings();

  // ההגדרה: דלוקה כברירת מחדל (בקשת מוטי), ובלוח
  const K = reg.registry ? reg.registry.find((k) => k.id === 'page-num-clean-language') : null;
  ok(def['page-num-clean-language'] === true, 'ברירת המחדל: דלוקה');
  ok(!K || K.control, 'ההגדרה מופיעה בלוח');

  // הטבלה שאושרה: שמונה חילופים, באות אחרונה רגילה
  const CLEAN = { 270: 'ער', 272: 'ערב', 275: 'ערה', 298: 'רחצ', 304: 'דש', 344: 'שדמ', 698: 'תרחצ', 744: 'תשדמ' };
  const OLD = { 270: 'רע', 272: 'רעב', 275: 'רעה', 298: 'רצח', 304: 'שד', 344: 'שמד', 698: 'תרצח', 744: 'תשמד' };
  const on = { ...def, 'page-num-clean-language': true }, off = { ...def, 'page-num-clean-language': false };
  for (const [n, t] of Object.entries(CLEAN)) {
    eq(F.formatPageNumber(+n, on), t, `${n}: ${t}`);
    eq(F.formatPageNumber(+n, off), OLD[n], `${n} בלי ההגדרה: ${OLD[n]}`);
    eq(F.formatPageNumber(+n, { ...on, 'page-num-format': 'daf-hebrew' }), 'דף ' + t, `${n} בדף: דף ${t}`);
    eq(F.formatPageNumber(+n, { ...on, 'gematria-geresh': 'geresh' }), t.slice(0, -1) + '\u05F4' + t.slice(-1), `${n} עם גרשיים`);
    eq(F.formatPageNumber(+n, { ...on, 'page-num-format': 'decimal' }), String(n), `${n} בספרות אינו משתנה`);
    eq(F.formatPageNumber(1000 + +n, on), 'א' + t, `${1000 + +n}: א${t}`);
    eq(F.toBareGematria(+n), OLD[n], `${n}: toBareGematria אינו משתנה`);
  }
  // ארבעת המספרים שנשארים כמו שהם («חוץ מה-4»), ומספרים רגילים
  for (const [n, t] of [[670, 'תרע'], [672, 'תרעב'], [675, 'תרעה'], [704, 'תשד'], [271, 'רעא'], [15, 'טו'], [16, 'טז'], [300, 'ש'], [999, 'תתקצט']]) {
    eq(F.formatPageNumber(n, on), t, `${n} נשאר ${t}`);
  }
  // הגדרות חסרות (קורא ישן שאינו מעביר את המפתח) = כמו קודם
  eq(F.formatPageNumber(270, { 'page-num-format': 'hebrew' }), 'רע', 'בלי המפתח: כמו קודם');

  // ספר שנשמר לפני ההגדרה נפתח כמו שנשמר
  const io = H.R('output/project-io');
  const saved = { ...def }; delete saved['page-num-clean-language'];
  const merged = io.mergeWithDefaults(io.migrate(saved));
  eq(merged.merged['page-num-clean-language'], false, 'ספר שמור: ההגדרה כבויה');

  // בספר ארוך: הגיליון, תוכן העניינים
  if (process.argv[4]) {
    const text = fs.readFileSync(process.argv[4], 'utf8');
    const go = (v) => H.typeset(text, { ...H.settings, 'page-num-clean-language': v }, H.env);
    const a = go(false), b = go(true);
    const folios = (r) => r.pageModel.pages.map((p) => p.folioDisplay || '');
    const fa = folios(a), fb = folios(b);
    ok(a.pages.length === b.pages.length, 'אותו מספר עמודים');
    const changed = fa.map((t, i) => [t, fb[i]]).filter(([x, y]) => x !== y);
    ok(changed.length >= 1, `יש עמודים שהמספר שלהם השתנה (${changed.length})`);
    for (const [x, y] of changed) ok(Object.values(OLD).some((o) => x.includes(o)) && Object.values(CLEAN).some((c) => y.includes(c)), `${x} → ${y}`);
    ok(!fb.some((t) => /(^|[^ת])רע$|^רעב$|^רעה$|^רצח$|^שד$|^שמד$/.test(t)), 'אין מספר עמוד שאינו נאה');
    const words = (r) => r.pageModel.pages.map((p) => p.lines.map((l) => l.words.map((w) => w.text).join(' ')).join('\n'));
    const wa = words(a), wb = words(b);
    const diff = wa.map((t, i) => t !== wb[i] ? i : -1).filter((i) => i >= 0);
    ok(diff.every((i) => /^toc/.test(b.pageModel.pages[i].type || '')), `רק עמודי תוכן העניינים השתנו (${diff.map((i) => b.pageModel.pages[i].type)})`);
    ok(wb.join('').includes('ער') && fb.some((t) => t === 'ער'), 'בתוכן העניינים ובגיליון: ער');
    console.log(`ספר: ${a.pages.length} עמודים · השתנו ${changed.map(([x, y]) => x + '→' + y).join(', ')} · עמודים שהשורות שלהם השתנו: ${diff.length}`);
    ok(b.contentPreserved, 'התוכן נשמר');
  }
  console.log(`עבר: ${checks} בדיקות`);
})().catch((e) => { console.error(e.stack ? e.stack.slice(0, 1200) : e); process.exit(1); });
