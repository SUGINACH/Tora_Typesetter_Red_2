// node settings-store.test.js <APP> — מאגר ההגדרות והפרופילים: אימות, הרשמה, שייכות, הלוך-חזור, וכלל «אין כתיבה להגדרות מחוץ למאגר»
'use strict';
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.resolve(process.argv[2]), R = (m) => require(path.join(APP, m));
const { getSettingDefs, getDefaultSettings, findKey } = R('engine/core/settings-registry');
const { createSettingsStore, scopeOf, isLegal } = R('ui/store/settings-store');
const { createProfiles, createProfileStorage } = R('ui/store/profiles');
const { createStorage } = require('./dom-shim');
const defs = getSettingDefs(), D = getDefaultSettings();
let n = 0; const test = (name, f) => { try { f(); n++; } catch (e) { console.error('נכשל:', name, '\n', e.message); process.exitCode = 1; } };
const make = (o = {}) => { const store = createSettingsStore({ defs, initial: getDefaultSettings(), ...o }), events = []; store.subscribe((e) => events.push(e)); return { store, events }; };
const eq = assert.deepStrictEqual;

test('כל ברירת מחדל חוקית', () => eq(defs.filter((d) => !isLegal(d, d.default)).map((d) => d.id), []));
test('שינוי מדווח פעם אחת, וערך זהה אינו מדווח', () => {
  const { store, events } = make();
  store.set('body-font-size-pt', 13); store.set('body-font-size-pt', 13);
  eq(events.length, 1); eq(events[0].keys, ['body-font-size-pt']); eq(events[0].changes['body-font-size-pt'], { from: D['body-font-size-pt'], to: 13 }); eq(events[0].source, 'user');
});
test('ערך לא חוקי, מפתח לא רשום והגדרה נעולה אינם נכנסים', () => {
  const { store, events } = make({ locked: (d) => d.id === 'page-size' });
  for (const [k, v, why] of [['body-font-size-pt', 'גדול', 'illegal'], ['body-font-size-pt', 999, 'illegal'], ['first-word-mode', 'אין', 'illegal'], ['header-enabled', 'true', 'illegal'], ['אין-כזה', 1, 'unregistered'], ['page-size', 'A4', 'locked'], ['footnote-columns', 5, 'illegal']]) {
    const e = store.set(k, v); eq(e.keys, []); eq(e.rejected[0].reason, why, k);
  }
  eq(store.all(), D); eq(events.length, 7);
});
test('כמה הגדרות יחד הן אירוע אחד, ומה שנדחה אינו עוצר את השאר', () => {
  const { store, events } = make(), e = store.setMany({ 'body-font-size-pt': 14, 'page-size': 'שגוי', 'header-enabled': false }, 'restore');
  eq(e.keys, ['body-font-size-pt', 'header-enabled']); eq(e.rejected.map((r) => r.key), ['page-size']); eq(events.length, 1);
});
test('בחירה שממלאת הגדרות אחרות', () => {
  const { store } = make(), src = (s) => ['right', 'center', 'left'].map((p) => store.get(`header-${s}-${p}-source`));
  const was = [src('recto'), src('verso')];
  store.set('header-preset', 'two-headings'); eq(src('recto'), ['h1', 'none', 'h2']); eq(src('verso'), ['h1', 'none', 'h2']);
  store.set('header-preset', 'split-title'); eq([src('recto'), src('verso')], was);
  store.set('balance-profile', 'spec-85-120'); assert.notStrictEqual(store.get('aq-word-spacing-max'), D['aq-word-spacing-max']);
  store.set('balance-profile', 'current'); eq(store.all(), D);
  eq(store.filledBy('header-preset').length, 6); eq(store.filledBy('body-font'), []);
});
test('קובץ ספר: מפתח לא מוכר נשמר, ערך פגום חוזר לברירת המחדל ולא לספר הקודם', () => {
  const { store } = make();
  store.set('body-font-size-pt', 16);
  const e = store.load({ 'body-font-size-pt': 'פגום', 'מפתח-עתידי': 7, _edition: '{}' }, 'project');
  eq(store.get('body-font-size-pt'), D['body-font-size-pt']); eq(store.get('מפתח-עתידי'), 7); eq(store.get('_edition'), '{}'); eq(e.rejected.length, 1);
  store.load({ _edition: undefined }, 'project'); assert(!('_edition' in store.all()));
});
test('ביטול הרשמה', () => { const { store } = make(); let c = 0; const off = store.subscribe(() => c++); store.set('header-enabled', false); off(); store.set('header-enabled', true); eq(c, 1); });
test('למי כל הגדרה שייכת', () => {
  for (const [k, s] of [['imud-book-title', 'book'], ['header-recto-right-custom-text', 'book'], ['_tocSummaries', 'book'], ['_profile', 'book'], ['_customStyles', 'internal'], ['fn2-prefix', 'text'], ['apply-mode', 'app'], ['body-font', 'design'], ['imud-shaar-main', 'design'], ['imud-theme-set', 'design']]) eq(scopeOf(k), s, k);
});

// ---- פרופילים
const prof = (storage = createStorage()) => { const { store, events } = make(); return { store, events, storage, p: createProfiles({ store, base: getDefaultSettings(), storage: createProfileStorage(storage) }) }; };
test('הפרופילים שבאים עם התוכנה: רק הגדרות עיצוב רשומות, חוקיות ושונות מברירת המחדל', () => {
  const all = R('profiles'); eq(all[0].id, 'red'); eq(all[0].settings, {}); eq(new Set(all.map((x) => x.id)).size, all.length);
  for (const x of all) { assert(x.name && x.description); for (const [k, v] of Object.entries(x.settings)) { const d = findKey(k); assert(d, k); assert(isLegal(d, v), `${k}=${v}`); eq(scopeOf(k), 'design', k); assert.notDeepStrictEqual(v, d.default, `${k} זהה לברירת המחדל`); } }
});
test('טעינת פרופיל וחזרה: ההגדרות זהות לברירת המחדל, ופרטי הספר לא השתנו', () => {
  const { store, p } = prof();
  store.set('imud-book-title', 'ספר'); store.set('fn2-prefix', 'עיין:'); store.set('apply-mode', findKey('apply-mode').enum.find((v) => v !== D['apply-mode']));
  const kept = { ...store.all() };
  eq(p.active().id, 'red'); eq(p.changes(), []);
  p.apply('tt-look'); eq(p.active().id, 'tt-look'); eq(p.changes(), []); eq(store.get('body-font'), 'Livorna'); eq(store.get('imud-book-title'), 'ספר');
  p.apply('red'); eq(store.all(), kept); assert(!('_profile' in store.all()));
});
test('מה יוחלף: רק שינויים של המשתמש שהפרופיל החדש קובע אחרת', () => {
  const { store, p } = prof();
  p.apply('tt-look'); store.set('body-font', 'David'); store.set('body-font-size-pt', 15);
  eq(p.changes().sort(), ['body-font', 'body-font-size-pt']);
  eq(p.plan('red').replaces.sort(), ['body-font', 'body-font-size-pt']);
  store.set('body-font', D['body-font']); eq(p.plan('red').replaces, ['body-font-size-pt']); // כבר כמו בפרופיל החדש
});
test('שמירה, עדכון, שינוי שם ומחיקה', () => {
  const { store, p, storage } = prof();
  store.set('body-font-size-pt', 15); const mine = p.saveAs('שלי'); eq(p.active().id, mine.id); eq(p.changes(), []); eq(mine.settings, { 'body-font-size-pt': 15 });
  store.set('header-enabled', false); eq(p.changes(), ['header-enabled']); p.update(mine.id); eq(p.changes(), []);
  p.rename(mine.id, 'אחר'); eq(p.active().name, 'אחר'); eq(JSON.parse(store.get('_profile')).name, 'אחר');
  // הפעלה מחדש: אותה רשימה, ואותו פרופיל בספר
  const b = make().store; b.load({ ...store.all() }, 'project'); const again = createProfiles({ store: b, base: getDefaultSettings(), storage: createProfileStorage(storage) });
  eq(again.active().name, 'אחר'); eq(again.changes(), []); again.apply('red'); again.apply(mine.id); eq(b.get('body-font-size-pt'), 15); eq(b.get('header-enabled'), false);
  p.remove(mine.id); eq(p.active().id, 'red'); eq(store.get('body-font-size-pt'), 15); eq(p.list().length, R('profiles').length);
});
test('ספר שעוצב בפרופיל שאינו במחשב', () => {
  const { store, p } = prof(); store.load({ _profile: JSON.stringify({ id: 'my-x', name: 'של אחר' }), 'body-font-size-pt': 15 }, 'project');
  const a = p.active(); eq([a.known, a.name, a.id], [false, 'של אחר', 'my-x']); eq(p.changes(), ['body-font-size-pt']);
  const s = p.saveAs(a.name); eq(p.active().id, s.id); eq(p.changes(), []);
});
test('אחסון מלא או רשימה פגומה: השגיאה עולה, הרשימה אינה נדרסת', () => {
  const { store, p, storage } = prof(); store.set('body-font-size-pt', 15); storage.full = true;
  assert.throws(() => p.saveAs('לא נשמר')); eq(p.active().id, 'red'); storage.full = false;
  storage.setItem('imudify-profiles', '{"format":"imudify-profiles","version":9,"profiles":[]}');
  eq(p.list().length, R('profiles').length); assert.throws(() => p.saveAs('לא דורס')); assert(storage.getItem('imudify-profiles').includes('"version":9'));
});
test('ערך בפרופיל ישן שאינו חוקי עוד נשאר בברירת המחדל', () => {
  const s = createStorage(); s.setItem('imudify-profiles', JSON.stringify({ format: 'imudify-profiles', version: 1, profiles: [{ id: 'my-1', name: 'ישן', settings: { 'page-size': 'B4', 'מפתח-שהוסר': 1, 'body-font-size-pt': 14 } }] }));
  const { store, p } = prof(s); p.apply('my-1'); eq(store.get('page-size'), D['page-size']); eq(store.get('body-font-size-pt'), 14); assert(!('מפתח-שהוסר' in store.all())); eq(p.changes(), []);
});
test('הפרופיל שנבחר נשמר בקובץ הספר', () => {
  const { exportProjectZip, importProjectZip } = R('engine/output/export-api'), ref = JSON.stringify({ id: 'tt-look', name: 'מראה' });
  const r = importProjectZip(exportProjectZip('טקסט', { ...D, _profile: ref })); eq(r.settings._profile, ref);
});
test('העיצוב בלי פרופיל הוא ברירות המחדל של הרישום', () => { const { p } = prof(); p.apply('red'); eq(p.values(), Object.fromEntries(Object.entries(D).filter(([k]) => findKey(k) && scopeOf(k) === 'design'))); });

// ---- כללים על הקוד
const files = ['precise', 'simple', 'store'].flatMap((d) => fs.readdirSync(path.join(APP, 'ui', d)).filter((f) => f.endsWith('.js')).map((f) => path.join('ui', d, f)));
test('אין כתיבה להגדרות מחוץ למאגר', () => {
  const bad = [];
  for (const f of files) fs.readFileSync(path.join(APP, f), 'utf8').split('\n').forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '');
    if (/(^|[^.\w])settings(\[[^\]]+\]|\.[\w$]+)\s*=(?!=)|delete settings[.[]|Object\.assign\(settings\b|getSettings\(\)(\[[^\]]+\]|\.[\w$]+)\s*=(?!=)/.test(code)) bad.push(`${f}:${i + 1}`);
  });
  eq(bad, []);
});
test('שום פקד אינו מריץ את המנוע (F-06)', () => {
  const { scanControlTriggers } = R('ui/precise/callgraph-scan');
  // lang-en.js הוא טקסט בלבד, ו-«typeset (⚡)» במשפט באנגלית נראה לסורק כקריאה
  for (const d of ['precise', 'simple', 'store']) eq(scanControlTriggers(path.join(APP, 'ui', d)).violations.filter((v) => v.file !== 'lang-en.js'), [], d);
});
console.log(`${n} בדיקות עברו`);
