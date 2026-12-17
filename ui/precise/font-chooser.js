// ui/precise/font-chooser.js — בחירת גופנים מהמחשב או מתיקייה, ושמירת עותק שלהם בתוכנה
'use strict';

const i18n = require('./i18n');

const SAMPLE = 'אבגד הלכה ברורה';

/**
 * חלון הבחירה. הגופנים שמסומנים נשמרים פעם אחת, ומאז הם נטענים מעצמם בכל פתיחה.
 * @param {{system:(()=>Promise<{ok:boolean,fonts?:Array,message?:string}>)|null, folder:(files:FileList)=>Promise<Array>,
 *   save:(items:Array,onProgress:(done:number,total:number)=>void)=>Promise<{saved:string[],failed:Array<{name:string,message:string}>}>,
 *   has:(name:string)=>boolean, hasHebrew:(bytes:Uint8Array)=>boolean}} o  פריט: {name, label, read:()=>Promise<ArrayBuffer>, problem?, hebrew?}
 */
function buildFontChooser(doc, o) {
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
  const root = el('dialog', 'font-chooser');
  root.setAttribute('aria-label', i18n.t('בחירת גופנים ושמירתם'));
  const bar = el('div', 'font-chooser-bar');
  const sys = button('btn', i18n.t('הגופנים שבמחשב'));
  const dir = button('btn', i18n.t('בחירת תיקייה…'));
  const dirInput = el('input');
  dirInput.type = 'file';
  dirInput.multiple = true;
  dirInput.setAttribute('webkitdirectory', '');
  dirInput.hidden = true;
  const search = el('input');
  search.type = 'search';
  search.placeholder = i18n.t('חיפוש גופן');
  search.setAttribute('aria-label', i18n.t('חיפוש גופן'));
  const all = button('btn btn--ghost', i18n.t('סימון כל המוצגים'));
  const none = button('btn btn--ghost', i18n.t('ניקוי הסימון'));
  if (o.system) bar.append(sys);
  bar.append(dir, dirInput, search, all, none);
  const list = el('div', 'font-chooser-list');
  const note = el('div', 'font-chooser-note');
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  const foot = el('div', 'font-chooser-bar');
  const save = button('btn btn--primary', '');
  const close = button('btn btn--ghost', i18n.t('סגירה'));
  foot.append(save, close);
  root.append(bar, list, note, foot);

  let items = [], busy = false, faceNo = 0;
  const marked = new Set(), shown = new Map();
  const say = (t) => { note.textContent = t; };

  const seen = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); preview(shown.get(e.target), e.target); }
  }, { root: list, rootMargin: '200px 0px' });

  /** הדוגמה נכתבת בגופן עצמו. גופן בלי אותיות עבריות מסומן, כדי שלא תוצג במקומו דוגמה בגופן אחר. */
  async function preview(it, row) {
    const out = row.querySelector('.font-chooser-sample');
    try {
      const bytes = await it.read();
      it.hebrew = o.hasHebrew(new Uint8Array(bytes));
      if (!it.hebrew) { out.textContent = i18n.t('אין בו אותיות עבריות'); out.classList.add('is-plain'); return; }
      it.face = it.face || `chooser-${++faceNo}`;
      const face = new FontFace(it.face, bytes);
      await face.load();
      doc.fonts.add(face);
      out.style.fontFamily = `"${it.face}"`;
      out.textContent = SAMPLE;
    } catch (e) { out.textContent = i18n.t('אין תצוגה'); out.classList.add('is-plain'); }
  }

  const visible = () => {
    const q = search.value.trim().toLowerCase();
    return items.filter((it) => !q || it.name.toLowerCase().includes(q));
  };
  const free = (it) => !it.problem && !o.has(it.name);
  function count() {
    save.textContent = marked.size ? i18n.tF('שמירה בתוכנה ({n})', { n: marked.size }) : i18n.t('שמירה בתוכנה');
    save.disabled = busy || !marked.size;
  }
  function render() {
    if (seen) seen.disconnect();
    shown.clear();
    list.textContent = '';
    for (const it of visible()) {
      const row = el('label', 'font-chooser-row'), box = el('input');
      box.type = 'checkbox';
      box.checked = marked.has(it) || o.has(it.name);
      box.disabled = !free(it);
      box.addEventListener('change', () => { if (box.checked) marked.add(it); else marked.delete(it); count(); });
      row.append(box, el('span', 'font-chooser-name', it.name),
        el('span', 'font-chooser-sample', it.problem ? '' : '…'),
        el('span', 'font-chooser-state', it.problem || (o.has(it.name) ? i18n.t('שמור בתוכנה') : '')));
      list.append(row);
      if (!it.problem) { shown.set(row, it); if (seen) seen.observe(row); }
    }
    count();
  }
  function show(found) {
    marked.clear();
    items = found.sort((a, b) => a.name.localeCompare(b.name, 'he'));
    render();
    say(items.length ? i18n.tF('נמצאו {n} גופנים. מסמנים את הרצויים ושומרים.', { n: items.length }) : i18n.t('לא נמצאו כאן קובצי גופן.'));
  }
  async function fromSystem() {
    say(i18n.t('מחפש את הגופנים שבמחשב…'));
    const r = await o.system();
    if (r.ok) show(r.fonts); else { items = []; render(); say(r.message); }
  }

  sys.addEventListener('click', fromSystem);
  dir.addEventListener('click', () => dirInput.click());
  dirInput.addEventListener('change', async () => {
    const files = [...dirInput.files];
    dirInput.value = '';
    if (!files.length) return;
    say(i18n.t('קורא את הקבצים שבתיקייה…'));
    show(await o.folder(files));
  });
  search.addEventListener('input', render);
  all.addEventListener('click', () => { for (const it of visible()) if (free(it) && it.hebrew !== false) marked.add(it); render(); });
  none.addEventListener('click', () => { marked.clear(); render(); });
  close.addEventListener('click', () => root.close());
  root.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); });
  save.addEventListener('click', async () => {
    busy = true; close.disabled = true; count();
    const r = await o.save([...marked], (d, t) => say(i18n.tF('שומר {d} מתוך {t}…', { d, t })));
    busy = false; close.disabled = false;
    marked.clear();
    render();
    const bad = r.failed.map((f) => `${f.name}: ${f.message}`).join(' · ');
    say(i18n.tF('גופנים שנשמרו: {n}. הם יופיעו ברשימות הגופנים גם בפתיחה הבאה.', { n: r.saved.length }) + (bad ? ' ' + i18n.tF('לא נשמרו: {bad}', { bad }) : ''));
  });

  return {
    root,
    open() {
      if (!root.isConnected) doc.body.append(root);
      root.showModal();
      count();
      if (!items.length) { if (o.system) fromSystem(); else say(i18n.t('בוחרים תיקייה שיש בה קובצי גופן (TTF). גם תיקיות פנימיות נסרקות.')); }
    }
  };
}

module.exports = { buildFontChooser };
