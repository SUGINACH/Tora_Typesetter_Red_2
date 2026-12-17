// ui/precise/ref-picker.js — «הוספת הפניה»: בוחרים כותרת ונוסח, והסימון נכנס במקום הסמן בעורך
'use strict';

const i18n = require('./i18n');
const { lexDocument, HEADING_RE } = require('../../engine/parser/dfa-lexer');
const { parseMarks, keyOf } = require('../../engine/core/cross-refs');

const MAX_ROWS = 200;
const FORMS = [
  ['לקמן סימן', 'לקמן סימן לז'], ['לקמן עמוד', 'לקמן עמוד קכג'], ['לקמן סימן עמוד', 'לקמן סימן לז עמוד קכג'],
  ['לקמן פרק', 'לקמן פרק ב'], ['לקמן סעיף', 'לקמן סעיף ד'], ['לקמן דף', 'לקמן דף ב ע"א'], ['לקמן כותרת', 'לקמן ושם הכותרת']
];

/** היעדים שבטקסט: כותרות ועוגנים, לפי הסדר. */
function targetsOf(text) {
  const lines = text.split('\n'), out = [];
  for (let i = lexDocument(text).bodyLineStart; i < lines.length; i++) {
    const t = lines[i].trim(), m = HEADING_RE.exec(t);
    if (m) out.push({ name: m[m.length - 1].trim(), level: m[2] != null ? Number(m[2]) : /^חלק/.test(t) ? 1 : 0, line: i });
  }
  for (const a of parseMarks(text)) if (a.kind === 'anchor') out.push({ name: a.name, anchor: true, line: a.line });
  return out.sort((x, y) => x.line - y.line);
}

function buildRefPicker(doc, { getText, insert }) {
  const root = doc.createElement('div');
  root.className = 'ref-picker';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', i18n.t('הוספת הפניה'));
  const row = doc.createElement('div'); row.className = 'ref-picker-row';
  const form = doc.createElement('select');
  form.setAttribute('aria-label', i18n.t('נוסח ההפניה'));
  for (const [v, sample] of FORMS) { const o = doc.createElement('option'); o.value = v; o.textContent = i18n.t(sample); form.appendChild(o); }
  const search = doc.createElement('input');
  search.type = 'search';
  search.placeholder = i18n.t('חיפוש כותרת או עוגן');
  search.setAttribute('aria-label', i18n.t('חיפוש כותרת או עוגן'));
  const anchorBtn = doc.createElement('button');
  anchorBtn.type = 'button'; anchorBtn.className = 'btn';
  anchorBtn.textContent = i18n.t('סימון עוגן כאן');
  anchorBtn.title = i18n.t('מסמן את מקום הסמן בשם, כדי להפנות אליו. השם אינו מודפס');
  const closeBtn = doc.createElement('button');
  closeBtn.type = 'button'; closeBtn.className = 'btn btn--ghost';
  closeBtn.textContent = i18n.t('סגירה');
  row.append(form, search, anchorBtn, closeBtn);
  const list = doc.createElement('ul'); list.className = 'ref-picker-list';
  const note = doc.createElement('div'); note.className = 'ref-picker-note';
  root.append(row, list, note);

  let targets = [];
  function render() {
    const q = keyOf(search.value);
    const hits = targets.filter((t) => !q || keyOf(t.name).includes(q));
    list.textContent = '';
    for (const t of hits.slice(0, MAX_ROWS)) {
      const li = doc.createElement('li');
      const b = doc.createElement('button');
      b.type = 'button'; b.className = 'ref-picker-item';
      b.style.paddingInlineStart = `${8 + (t.anchor ? 0 : Math.max(0, t.level - 1)) * 12}px`;
      b.textContent = t.anchor ? i18n.tF('עוגן: {name}', { name: t.name }) : t.name;
      b.addEventListener('click', () => choose(t));
      li.appendChild(b); list.appendChild(li);
    }
    note.textContent = !targets.length ? i18n.t('אין בטקסט כותרות או עוגנים.')
      : !hits.length ? i18n.t('אין כותרת או עוגן בשם הזה.')
        : hits.length > MAX_ROWS ? i18n.tF('מוצגים {n} מתוך {total}. חיפוש יצמצם את הרשימה.', { n: MAX_ROWS, total: hits.length })
          : i18n.t('«לקמן» נעשה «לעיל» כשהיעד קודם. המספר נקבע בעימוד.');
  }
  function choose(t) {
    const same = targets.filter((x) => keyOf(x.name) === keyOf(t.name));
    const wins = t.anchor ? same.filter((x) => x.anchor).length === 1 : !same.some((x) => x !== t && (x.anchor || x.level <= t.level));
    if (!wins) { note.textContent = i18n.t('יש בספר כמה מקומות בשם הזה. כדי להפנות לכאן, יש לסמן עוגן ליד הכותרת.'); return; }
    if (/[{}]/.test(t.name)) { note.textContent = i18n.t('בשם הכותרת יש סוגריים מסולסלים. יש לסמן עוגן במקומה.'); return; }
    insert(`{{${form.value}: ${t.name}}}`);
    close();
  }
  anchorBtn.addEventListener('click', () => {
    const name = search.value.trim().replace(/[{}\n]/g, '');
    if (!name) { note.textContent = i18n.t('יש לכתוב שם לעוגן בשדה החיפוש.'); search.focus(); return; }
    if (targets.some((t) => t.anchor && keyOf(t.name) === keyOf(name))) { note.textContent = i18n.t('כבר יש עוגן בשם הזה.'); return; }
    insert(`{{עוגן: ${name}}}`);
    close();
  });
  const close = () => { root.hidden = true; };
  closeBtn.addEventListener('click', close);
  search.addEventListener('input', render);
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  return {
    root, close, isOpen: () => !root.hidden,
    toggle() { if (!root.hidden) { close(); return; } targets = targetsOf(getText()); search.value = ''; root.hidden = false; render(); search.focus(); }
  };
}

module.exports = { buildRefPicker, targetsOf };
