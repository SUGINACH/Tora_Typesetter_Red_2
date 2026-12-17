// node settings-panels.test.js <APP> — שני ממשקי ההגדרות על האפליקציה המלאה (הדמיית DOM): שינוי באחד נראה בשני, פרופילים, איפוס ושמירה
'use strict';
const path = require('path'), assert = require('assert');
const APP = path.resolve(process.argv[2]), R = (m) => require(path.join(APP, m));
const { createDocument, createStorage, change } = require('./dom-shim');
const { createApp } = R('ui/precise/app-shell'), { createSettingsPersistence } = R('ui/precise/settings-persistence');
const { BINDINGS } = R('ui/precise/bindings.generated'), { SECTIONS } = R('ui/simple/controls');
const { getDefaultSettings, findKey } = R('engine/core/settings-registry'), { scopeOf } = R('ui/store/settings-store');
const D = getDefaultSettings(), eq = assert.deepStrictEqual;
let n = 0; const test = (name, f) => { try { f(); n++; } catch (e) { console.error('נכשל:', name, '\n', e.stack.split('\n').slice(0, 14).join('\n')); process.exitCode = 1; } };
/** אפליקציה חדשה; answer = תשובת המשתמש לשאלות אישור */
function open(storage = createStorage(), answer = () => true) {
  const doc = createDocument(), asked = [];
  const app = createApp(doc, { storage, settingsPersistence: createSettingsPersistence(storage), confirmAction: (m) => { asked.push(m); return answer(m); } });
  doc.body.appendChild(app.root); app.captureSettingsBaseline(); app.restorePersistedSettings(); app.simple.setMode('simple'); // כמו בעליית התוכנה
  const $ = (id) => { const e = doc.getElementById(id); assert(e, `#${id}`); return e; };
  const root = app.settingsPanel.root, line = (id) => $(id).closest('.field-row');
  return { app, doc, storage, asked, $, root, line, S: () => app.getSettings(), reset: (id) => line(id).querySelector('.field-reset') };
}
const precise = (key) => 'ctl-' + BINDINGS.find((b) => b.id === key).control;

test('כל פקד: שינוי בממשק הפשוט נראה במדויק, ולהפך', () => {
  const { $, S, doc } = open(); let both = 0;
  for (const c of SECTIONS.flatMap((s) => s.controls)) {
    const keys = c.keys || [c.key], key = keys[0], def = findKey(key), now = S()[key];
    const list = c.options ? Object.keys(c.options) : def.enum;
    const pick = (cur) => (list ? list.find((v) => v !== String(cur)) : def.type === 'bool' ? !cur : def.type === 'number' ? (cur === def.min ? def.max : def.min) : def.type === 'font' ? 'David' : 'טקסט ' + key);
    const val = (v) => (def.type === 'number' ? Number(v) : v), scale = c.percent ? 100 : 1;
    const shown = (el, s = 1) => (def.type === 'bool' ? el.checked : def.type === 'number' ? Math.round(Number(el.value) * 1e6 / s) / 1e6 : el.value);
    const simple = () => (c.cards ? doc.querySelectorAll('.choice-card input').find((r) => r.name === `smp-${key}` && r.checked) : $(`smp-${key}`));
    // פשוט ← מדויק
    const a = pick(now);
    if (c.cards) change(doc.querySelectorAll('.choice-card input').find((r) => r.name === `smp-${key}` && r.value === a), true);
    else change($(`smp-${key}`), def.type === 'number' && !list ? String(Math.round(a * scale * 1000) / 1000) : a);
    for (const k of keys) { eq(S()[k], val(a), k); eq(shown($(precise(k))), val(a), `${k} בממשק המדויק`); }
    // מדויק ← פשוט
    if (keys.length === 1) { const b = pick(S()[key]); change($(precise(key)), def.type === 'number' ? String(b) : b); eq(S()[key], val(b), key); eq(shown(simple(), scale), c.percent ? Math.round(b * 100) / 100 : val(b), `${key} בממשק הפשוט`); }
    both++;
  }
  eq(both, 51);
});
test('הגופן של כל הכותרות: שונים זה מזה, ואחרי בחירה אחת זהים', () => {
  const { $, S, reset } = open(), el = $('smp-heading-0-font'), was = [0, 1, 2, 3, 4, 5, 6].map((i) => S()[`heading-${i}-font`]);
  change($(precise('heading-1-font')), 'David'); eq(el.value, ''); eq(el.options[el.selectedIndex].textContent, 'גופנים שונים');
  change(el, ''); eq(S()['heading-1-font'], 'David'); // «גופנים שונים» אינו ערך
  change(el, 'David'); eq(new Set([0, 1, 2, 3, 4, 5, 6].map((i) => S()[`heading-${i}-font`])).size, 1); eq(S()['siman-font'], 'David');
  reset('smp-heading-0-font').click(); eq([0, 1, 2, 3, 4, 5, 6].map((i) => S()[`heading-${i}-font`]), was);
});
test('פקד תלוי מוצג רק כשיש לו השפעה', () => {
  const { $, line, app } = open();
  app.store.set('first-word-mode', 'none'); eq(line('smp-first-word-size-em').hidden, true);
  change($(precise('first-word-mode')), 'drop'); eq(line('smp-first-word-size-em').hidden, false);
  change($('smp-header-enabled'), false); eq(line('smp-header-preset').hidden, true);
});
test('איפוס חוזר לערך של הפרופיל, גם להגדרות שהבחירה מילאה', () => {
  const { $, S, app, reset } = open(); app.profiles.apply('tt-look');
  const tt = { ...S() };
  eq(reset('smp-body-font-size-pt').hidden, true);
  change($('smp-body-font-size-pt'), '20'); eq(reset('smp-body-font-size-pt').hidden, false); reset('smp-body-font-size-pt').click();
  change($('smp-header-preset'), 'two-headings'); change($('smp-header-preset'), 'split-title'); reset('smp-header-preset').click();
  eq(S(), tt); eq(app.profiles.changes(), []);
});
test('ערך שאינו חוקי אינו נכנס, והשדה חוזר', () => {
  const { $, S } = open(), el = $('smp-body-font-size-pt'), was = S()['body-font-size-pt'];
  change(el, ''); eq([S()['body-font-size-pt'], el.value], [was, String(was)]);
  change(el, '999'); eq(S()['body-font-size-pt'], findKey('body-font-size-pt').max); // הפקד מגביל לטווח
});
test('טעינת פרופיל: שאלה רק כשיש מה לאבד, וביטול אינו משנה דבר', () => {
  let yes = false; const { $, S, asked } = open(undefined, () => yes), sel = $('profile-select'), was = { ...S() };
  change(sel, 'tt-look'); eq(asked.length, 0); eq(S()['body-font'], 'Livorna'); eq(sel.value, 'tt-look');
  change($('smp-body-font'), 'David'); change(sel, 'red'); eq(asked.length, 1); assert(asked[0].includes(BINDINGS.find((b) => b.id === 'body-font').labelHe), asked[0]);
  eq(S()['body-font'], 'David'); eq(sel.value, 'tt-look');
  yes = true; change(sel, 'red'); eq(S(), was); eq(sel.value, 'red');
});
test('פרופיל של המשתמש: שמירה, עדכון, שינוי שם, מחיקה, והפעלה מחדש', () => {
  const { $, S, doc, storage, app } = open(), bar = doc.querySelector('.profile-bar'), sel = $('profile-select');
  const btn = (t) => { const b = bar.querySelectorAll('button').find((x) => (x.textContent || x.title) === t); assert(b, t); return b; };
  const submit = (name) => { const f = bar.querySelector('form'); f.querySelector('input').value = name; f.dispatchEvent({ type: 'submit' }); };
  eq(btn('שמירה כפרופיל חדש').closest('.profile-row').hidden, true); eq(btn('מחיקת הפרופיל').hidden, true);
  change($('smp-body-font-size-pt'), '15'); eq(bar.querySelector('.profile-count').textContent, 'הגדרה אחת שונתה'); eq(btn('עדכון הפרופיל').hidden, true);
  btn('שמירה כפרופיל חדש').click(); submit('  '); eq(app.profiles.list().length, 2); submit('הספר שלי');
  eq(sel.options[sel.selectedIndex].textContent, 'הספר שלי'); eq(bar.querySelector('form').hidden, true); eq(btn('מחיקת הפרופיל').hidden, false);
  change($(precise('header-enabled')), false); eq(btn('עדכון הפרופיל').hidden, false); btn('עדכון הפרופיל').click(); eq(app.profiles.changes(), []);
  btn('שינוי שם הפרופיל').click(); submit('שם אחר'); eq(sel.options[sel.selectedIndex].textContent, 'שם אחר');
  app.persistSettingsNow();
  const later = open(storage); eq(later.S()['body-font-size-pt'], 15); eq(later.S()['header-enabled'], false); eq(later.app.profiles.active().name, 'שם אחר'); eq(later.app.profiles.changes(), []);
  btn('מחיקת הפרופיל').click(); eq(sel.value, 'red'); eq(S()['body-font-size-pt'], 15);
});
test('הבחירה בין הממשקים נשמרת, והמעבר אינו משנה הגדרות', () => {
  const { root, storage, S, app, doc } = open(), was = { ...S() };
  eq(root.dataset.settingsMode, 'simple'); const [simple, exact] = root.querySelectorAll('.settings-head .proof-mode');
  eq([simple, exact].map((b) => b.getAttribute('aria-pressed')), ['true', 'false']); exact.click(); eq(root.dataset.settingsMode, 'precise'); eq(S(), was);
  eq(open2(storage), 'precise'); simple.click(); eq(open2(storage), 'simple');
  doc.querySelectorAll('.simple-more')[2].click(); eq(root.dataset.settingsMode, 'precise'); void app;
  function open2(st) { const d = createDocument(), a = createApp(d, { storage: st }); d.body.appendChild(a.root); return a.settingsPanel.root.dataset.settingsMode; }
});
test('בהפעלה ראשונה הממשק המדויק מוצג, והפשוט עוד לא נבנה', () => {
  const doc = createDocument(), app = createApp(doc, {}); doc.body.appendChild(app.root);
  eq(app.settingsPanel.root.dataset.settingsMode, 'precise'); eq(doc.querySelector('.simple-panel'), null); eq(app.getSettings(), open().S());
});
test('פרט שכתוב בראש הטקסט נעול בממשק הפשוט', () => {
  const { app, $, line } = open(); app.editor.setText('שם הספר - ספר לדוגמה\n\nכותרת 1 - חלק א\nטקסט.'); app.switchTab('settings');
  const el = $('smp-imud-book-title'); eq([el.disabled, el.value], [true, 'ספר לדוגמה']); assert(line('smp-imud-book-title').querySelector('.field-note').textContent.includes('«שם הספר»'));
  app.editor.setText('כותרת 1 - חלק א\nטקסט.'); app.switchTab('settings'); eq([el.disabled, el.value], [false, app.getSettings()['imud-book-title']]);
});
test('פרופיל אינו נוגע בפרטי הספר, ופרטי הספר אינם נספרים כשינוי', () => {
  const { $, S, app } = open(); change($('smp-imud-book-author'), 'המחבר'); eq(app.profiles.changes(), []); change($('profile-select'), 'tt-look'); eq(S()['imud-book-author'], 'המחבר');
  eq(Object.keys(app.profiles.values()).filter((k) => scopeOf(k) !== 'design'), []);
});
test('אין שני פקדים עם אותו מזהה', () => { const { doc } = open(), ids = doc.querySelectorAll('[id]').map((e) => e.id); eq(ids.filter((x, i) => ids.indexOf(x) !== i), []); });
test('כל מחרוזת של הממשק הפשוט מתורגמת לאנגלית', () => {
  const EN = R('ui/precise/lang-en'), miss = new Set(), need = (s) => { if (s && /[א-ת]{2}/.test(s) && !(s in EN)) miss.add(s); /* «א. ב. ג.» היא דוגמה, לא מילים */ };
  for (const s of SECTIONS) { need(s.title); for (const c of s.controls) { need(c.label); need(c.hint); need(c.unit); for (const v of Object.values(c.options || {})) need(v); } }
  for (const p of R('profiles')) { need(p.name); need(p.description); }
  for (const f of ['simple/index.js', 'simple/simple-panel.js', 'simple/profile-bar.js']) for (const m of require('fs').readFileSync(path.join(APP, 'ui', f), 'utf8').matchAll(/i18n\.tF?\('((?:[^'\\]|\\.)*)'/g)) need(m[1]);
  eq([...miss], []);
});
void D; console.log(`${n} בדיקות עברו`);
