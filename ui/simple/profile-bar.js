// ui/simple/profile-bar.js — סרגל הפרופיל: בחירה, שמירה וחזרה. משותף לשני הממשקים
'use strict';

const i18n = require('../precise/i18n');
const { createUiIcon } = require('../precise/appearance-manager');

/**
 * @param {Document} doc
 * @param {{profiles:object, onApply:(id:string)=>void, onEdit:(change:()=>void, done:string)=>boolean, confirmAction?:(msg:string)=>boolean}} o
 *   onEdit מריץ שינוי ברשימת הפרופילים ומחזיר אם הצליח
 */
function buildProfileBar(doc, o) {
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (parent, text, onClick, icon) => {
    const b = el('button', icon ? 'btn btn--ghost btn--icon' : 'btn btn--ghost', icon ? null : text);
    b.type = 'button';
    if (icon) { b.appendChild(createUiIcon(doc, icon, 14)); b.title = text; b.setAttribute('aria-label', text); }
    b.addEventListener('click', onClick);
    parent.appendChild(b);
    return b;
  };
  const { profiles } = o;
  const root = el('div', 'profile-bar');

  const pick = el('div', 'profile-row');
  const label = el('label', 'field-label', i18n.t('פרופיל'));
  const sel = el('select', 'ctl');
  sel.id = 'profile-select';
  label.htmlFor = sel.id;
  sel.addEventListener('change', () => o.onApply(sel.value));
  pick.appendChild(label); pick.appendChild(sel);
  const rename = button(pick, i18n.t('שינוי שם הפרופיל'), () => askName('rename', profiles.active().name), 'editor');
  const undef = button(pick, i18n.t('ביטול ברירת המחדל: ספר חדש ייפתח בברירת המחדל של התוכנה'), () => {
    o.onEdit(() => profiles.setDefault(null), i18n.t('ספר חדש ייפתח בברירת המחדל של התוכנה.'));
    refresh();
  }, 'reset');
  const remove = button(pick, i18n.t('מחיקת הפרופיל'), () => {
    const p = profiles.active();
    if (o.confirmAction && !o.confirmAction(i18n.tF('למחוק את הפרופיל «{name}»? העיצוב של הספר הפתוח לא ישתנה.', { name: p.name }))) return;
    o.onEdit(() => profiles.remove(p.id), i18n.tF('הפרופיל «{name}» נמחק.', { name: p.name }));
  }, 'trash');
  root.appendChild(pick);

  const note = el('div', 'field-note');
  root.appendChild(note);

  const changed = el('div', 'profile-row');
  const count = el('span', 'profile-count');
  changed.appendChild(count);
  const back = button(changed, i18n.t('חזרה לפרופיל'), () => o.onApply(profiles.active().id));
  const update = button(changed, i18n.t('עדכון הפרופיל'), () => {
    const p = profiles.active();
    o.onEdit(() => profiles.update(p.id), i18n.tF('הפרופיל «{name}» עודכן.', { name: p.name }));
  });
  const save = button(changed, '', () => { const p = profiles.active(); askName('new', p.known ? '' : p.name); });
  root.appendChild(changed);

  // שם לפרופיל חדש, או שם אחר לפרופיל קיים
  const form = el('form', 'profile-row');
  const input = el('input', 'ctl');
  input.type = 'text';
  input.maxLength = 60;
  input.required = true;
  input.placeholder = i18n.t('שם הפרופיל');
  input.setAttribute('aria-label', i18n.t('שם הפרופיל'));
  const ok = el('button', 'btn', i18n.t('שמירה'));
  ok.type = 'submit';
  form.appendChild(input); form.appendChild(ok);
  button(form, i18n.t('ביטול'), () => { form.hidden = true; });
  form.hidden = true;
  let purpose = 'new';
  function askName(why, name) {
    purpose = why;
    input.value = name;
    form.hidden = false;
    input.focus();
    input.select();
  }
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    const done = purpose === 'rename'
      ? o.onEdit(() => profiles.rename(profiles.active().id, name), i18n.tF('שם הפרופיל שונה ל«{name}».', { name }))
      : o.onEdit(() => profiles.saveAs(name), i18n.tF('הפרופיל «{name}» נשמר.', { name }));
    if (done) form.hidden = true;
  });
  root.appendChild(form);

  function refresh() {
    const p = profiles.active(), n = profiles.changes().length, all = profiles.list();
    sel.innerHTML = '';
    for (const x of p.known ? all : [p, ...all]) {
      const opt = el('option', '', i18n.t(x.name) + (profiles.defaultId && x.id === profiles.defaultId() ? ' ' + i18n.t('(ברירת המחדל)') : ''));
      opt.value = x.id;
      sel.appendChild(opt);
    }
    sel.value = p.id;
    rename.hidden = remove.hidden = !p.known || !!p.builtin;
    undef.hidden = !(profiles.defaultId && profiles.defaultId());
    note.textContent = p.known ? i18n.t(p.description || '') : i18n.tF('הספר עוצב בפרופיל «{name}», שאינו שמור במחשב הזה. העיצוב עצמו שמור בספר.', { name: p.name });
    note.hidden = !note.textContent;
    changed.hidden = !n;
    count.textContent = n === 1 ? i18n.t('הגדרה אחת שונתה') : i18n.tF('{n} הגדרות שונו', { n });
    count.hidden = back.hidden = !p.known;
    update.hidden = !p.known || !!p.builtin;
    save.textContent = p.known ? i18n.t('שמירה כפרופיל חדש') : i18n.t('שמירת הפרופיל במחשב הזה');
  }
  refresh();
  return { root, refresh };
}

module.exports = { buildProfileBar };
