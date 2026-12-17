// ui/precise/summaries-panel.js — «תקצירים לתוכן»: כתיבה, ניסוח ואישור של התקציר לכל סימן בתוכן המורחב
'use strict';

const i18n = require('./i18n');
const { sectionsOf, reconcile } = require('../../engine/decoration/toc-summaries');

const STATES = { none: 'בלי תקציר', draft: 'טיוטה — לא יודפס', approved: 'מאושר', changed: 'הסימן השתנה — לבדוק שוב', lost: 'הסימן לא נמצא' };

/**
 * @param {Document} doc
 * @param {{getText:()=>string, read:()=>{saved:object, drafts:object, print:boolean}, write:(saved:object, drafts:object)=>void,
 *   setPrint:(on:boolean)=>void, ai?:{note:string, summarize:(section:{title:string,text:string})=>Promise<string>,
 *     key?:{has:()=>Promise<boolean>, set:(k:string)=>Promise<void>, clear:()=>Promise<void>}}|null}} o
 *   saved = התקצירים שאושרו; drafts = נוסחים שעדיין לא אושרו, ואינם מגיעים למנוע
 */
function buildSummariesPanel(doc, o) {
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (text, cls, onClick, title) => { const b = el('button', cls, i18n.t(text)); b.type = 'button'; if (title) b.title = i18n.t(title); b.addEventListener('click', onClick); return b; };
  const root = el('div', 'ref-picker summaries');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', i18n.t('תקצירים לתוכן'));
  const row = el('div', 'ref-picker-row');
  const printLabel = el('label', 'summaries-print'), print = doc.createElement('input');
  print.type = 'checkbox';
  printLabel.append(print, doc.createTextNode(' ' + i18n.t('להדפיס תוכן מורחב בספר')));
  const all = button('ניסוח לכל הסימנים החסרים', 'btn', () => draftAll());
  const count = el('span', 'ref-picker-note summaries-count');
  row.append(printLabel, all, count, button('סגירה', 'btn btn--ghost', () => close()));
  const note = el('div', 'ref-picker-note');
  note.setAttribute('aria-live', 'polite');
  const list = el('div', 'summaries-list');
  const keyRow = o.ai && o.ai.key ? buildKeyRow(o.ai.key) : null;
  root.append(row, ...(keyRow ? [keyRow.root] : []), note, list);

  let sections = [], saved = {}, drafts = {}, rows = new Map(), run = null, armed = null;

  /** המפתח נשלח למעטפת ונשמר במנהל האישורים של Windows; אחרי השמירה אין דרך לקרוא אותו מכאן. */
  function buildKeyRow(key) {
    const box = el('div', 'ref-picker-row summaries-key'), state = el('span', 'ref-picker-note'), input = doc.createElement('input');
    input.type = 'password'; input.autocomplete = 'off'; input.dir = 'ltr';
    input.placeholder = i18n.t('מפתח Gemini');
    input.setAttribute('aria-label', i18n.t('מפתח Gemini'));
    const act = async (fn) => { try { await fn(); await show(); } catch (e) { state.textContent = (e && e.message) || String(e); } };
    const save = button('שמירת המפתח', 'btn', () => act(async () => { await key.set(input.value); input.value = ''; }));
    const drop = button('מחיקת המפתח', 'btn btn--ghost', () => act(() => key.clear()));
    async function show() {
      const has = await key.has();
      input.hidden = save.hidden = has; drop.hidden = !has;
      state.textContent = i18n.t(has ? 'מפתח Gemini שמור במנהל האישורים של Windows.' : 'לניסוח ב-AI נדרש מפתח Gemini. הוא יישמר במנהל האישורים של Windows, ולא בקובץ הספר.');
    }
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save.click(); });
    box.append(input, save, drop, state);
    return { root: box, show: () => act(async () => {}) };
  }

  const stateOf = (s) => (drafts[s.key] != null ? 'draft' : !saved[s.key] ? 'none' : saved[s.key].hash !== s.hash ? 'changed' : 'approved');
  const commit = () => { o.write(saved, drafts); counts(); };
  function counts() {
    const n = sections.filter((s) => saved[s.key]).length;
    count.textContent = i18n.tF('{n} מתוך {total} מאושרים', { n, total: sections.length });
  }
  function setDraft(s, text) {
    const t = text.trim();
    if (!t || (saved[s.key] && saved[s.key].text === t && saved[s.key].hash === s.hash)) delete drafts[s.key]; else drafts[s.key] = t;
    commit(); paint(s);
  }
  function approve(s) {
    const t = rows.get(s.key).area.value.trim();
    delete drafts[s.key];
    if (t) saved[s.key] = { text: t, hash: s.hash }; else delete saved[s.key];
    commit(); paint(s);
  }
  function paint(s) {
    const r = rows.get(s.key), st = stateOf(s);
    r.badge.textContent = i18n.t(STATES[st]);
    r.badge.dataset.state = st;
    r.ok.disabled = st === 'approved' || (st === 'none' && !r.area.value.trim());
    if (r.ai) r.ai.disabled = !!run || !s.text;
  }
  function sectionRow(s) {
    const box = el('section', 'summaries-item'), head = el('div', 'summaries-head');
    const badge = el('span', 'summaries-state');
    head.append(el('strong', null, s.title), el('span', 'summaries-part', s.part), badge);
    const area = doc.createElement('textarea');
    area.dir = 'rtl'; area.rows = 3;
    area.value = drafts[s.key] != null ? drafts[s.key] : saved[s.key] ? saved[s.key].text : '';
    area.setAttribute('aria-label', i18n.tF('התקציר של {title}', { title: s.title }));
    const tools = el('div', 'summaries-tools'), ok = button('אישור', 'btn', () => approve(s), 'רק תקציר שאושר נכנס לספר');
    tools.append(ok);
    const ai = o.ai ? button('ניסוח ב-AI', 'btn btn--ghost', () => draft([s])) : null;
    if (ai) tools.append(ai);
    area.addEventListener('input', () => setDraft(s, area.value));
    box.append(head, area, tools);
    rows.set(s.key, { area, badge, ok, ai });
    list.appendChild(box);
    paint(s);
  }
  function lostRow(key) {
    const box = el('section', 'summaries-item'), head = el('div', 'summaries-head'), badge = el('span', 'summaries-state', i18n.t(STATES.lost));
    badge.dataset.state = 'lost';
    head.append(el('strong', null, key), badge);
    const tools = el('div', 'summaries-tools');
    tools.append(button('מחיקת התקציר', 'btn btn--ghost', () => { delete saved[key]; commit(); box.remove(); }));
    box.append(head, el('p', null, saved[key].text), tools);
    list.appendChild(box);
  }

  /** שליחה ל-AI רק אחרי שהכותב ראה מה נשלח ולחץ שוב. */
  async function draft(wanted) {
    if (run) return;
    const todo = wanted.filter((s) => s.text), id = todo.map((s) => s.key).join('|');
    if (!todo.length) return;
    if (armed !== id) {
      armed = id;
      note.textContent = i18n.tF('{note} יישלח הטקסט של {n} סימנים, {chars} תווים. לאישור השליחה יש ללחוץ שוב.', { note: i18n.t(o.ai.note), n: todo.length, chars: todo.reduce((a, s) => a + s.text.length, 0).toLocaleString('he') });
      return;
    }
    armed = null; run = { stop: false };
    all.textContent = i18n.t('עצירה'); sections.forEach(paint);
    let done = 0, error = null;
    for (const s of todo) {
      if (run.stop) break;
      note.textContent = i18n.tF('מנסח: {title} ({i} מתוך {n})', { title: s.title, i: done + 1, n: todo.length });
      try {
        const t = String(await o.ai.summarize({ title: s.title, text: s.text }) || '').replace(/\s+/g, ' ').trim();
        if (!t) throw new Error(i18n.t('התקבל תקציר ריק'));
        drafts[s.key] = t;
        if (rows.has(s.key)) rows.get(s.key).area.value = t;
        commit(); done++;
      } catch (e) { error = (e && e.message) || String(e); break; }
    }
    run = null;
    all.textContent = i18n.t('ניסוח לכל הסימנים החסרים'); sections.forEach(paint);
    note.textContent = (done ? i18n.tF('נוסחו {n} תקצירים. כל אחד מחכה לקריאה ולאישור.', { n: done }) : '') + (error ? ' ' + i18n.tF('הניסוח נעצר: {error}', { error }) : '');
  }
  function draftAll() { if (run) { run.stop = true; return; } draft(sections.filter((s) => stateOf(s) === 'none')); }

  function render() {
    const now = o.read();
    sections = sectionsOf(o.getText());
    const r = reconcile(sections, now.saved);
    saved = r.saved; drafts = { ...now.drafts };
    print.checked = now.print;
    if (r.moved) commit();
    rows = new Map(); list.textContent = ''; armed = null;
    all.hidden = !o.ai;
    if (keyRow) keyRow.show();
    for (const s of sections) sectionRow(s);
    for (const k of r.lost) lostRow(k);
    counts();
    note.textContent = !sections.length ? i18n.t('אין בטקסט סימנים (כותרת 2).')
      : r.changed.length ? i18n.tF('{n} סימנים השתנו מאז שהתקציר שלהם אושר. כדאי לקרוא אותם ולאשר שוב.', { n: r.changed.length })
        : i18n.t('בספר מודפס רק תקציר שאושר. סימן בלי תקציר מופיע בשמו בלבד.');
  }
  print.addEventListener('change', () => o.setPrint(print.checked));
  const close = () => { root.hidden = true; if (run) run.stop = true; };
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  return { root, close, toggle() { if (!root.hidden) { close(); return; } root.hidden = false; render(); print.focus(); } };
}

module.exports = { buildSummariesPanel };
