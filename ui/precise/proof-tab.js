// ui/precise/proof-tab.js — לשונית «הגהה»: הטקסט, העימוד (proof-layout.js), והשוואת מהדורות (proof-edition.js)
//
// הלשונית מציגה את ממצאי audit/proof-text על הטקסט שבעורך. היא אינה מפעילה את
// המנוע: תיקון משנה את הטקסט בלבד, והעימוד נשאר בלחיצה על ⚡ כמו בכל שינוי טקסט.
'use strict';

const i18n = require('./i18n');
const { createUiIcon } = require('./appearance-manager');
const { buildProofLayout } = require('./proof-layout');
const { buildProofEdition } = require('./proof-edition');
const { checkText, applyFixes, PROOF_KINDS } = require('../../audit/proof-text');

const SEV_LABEL = { stop: 'עוצר', severe: 'חמור', medium: 'בינוני', light: 'קל' };
const SEV_CLASS = { stop: 'sev-severe', severe: 'sev-severe', medium: 'sev-medium', light: 'sev-diagnostic' };
const PAGE = 200; // שורות בכל הצגה

/**
 * @param {Document} doc
 * @param {{getText:()=>string, getOptions:()=>object, getAccepted:()=>string[],
 *   setAccepted:(keys:string[])=>void, onGoto:(start:number,end:number)=>void,
 *   onReplaceText:(next:string, message:string)=>void, layout:object}} opts — layout = הפרמטרים של proof-layout
 */
function buildProofTab(doc, opts) {
  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const button = (label, action, onClick, icon) => {
    const b = el('button', 'btn btn--ghost' + (icon ? ' btn--icon-label' : ''));
    b.type = 'button';
    b.dataset.action = action;
    if (icon) b.appendChild(createUiIcon(doc, icon, 14));
    b.appendChild(doc.createTextNode(label));
    b.addEventListener('click', onClick);
    return b;
  };

  const root = el('section', 'tab-panel');
  root.setAttribute('role', 'tabpanel');
  root.dataset.tab = 'proof';
  const modes = el('div', 'proof-modes');
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', i18n.t('מה להגיה'));
  root.appendChild(modes);
  const sec = el('div', 'testing-section');
  root.appendChild(sec);
  sec.appendChild(el('h3', null, i18n.t('הגהת הטקסט')));

  const summary = el('div', 'proof-summary');
  summary.setAttribute('role', 'status');
  sec.appendChild(summary);

  const bar = el('div', 'testing-filter-row');
  const kindSel = el('select');
  kindSel.setAttribute('aria-label', i18n.t('סינון לפי סוג ממצא'));
  kindSel.addEventListener('change', () => { shown = PAGE; render(); });
  const showOk = el('input');
  showOk.type = 'checkbox';
  showOk.addEventListener('change', () => { shown = PAGE; render(); });
  const showOkLabel = el('label', 'proof-check');
  showOkLabel.appendChild(showOk);
  const showOkText = el('span');
  showOkLabel.appendChild(showOkText);
  const fixAllBtn = button('', 'proof-fix-all', () => {
    const list = visible().filter((f) => f.fix);
    if (list.length) replace(list, i18n.tF('תוקנו {n} מקומות. כדי לראות את הספר אחרי התיקון יש לעמד מחדש.', { n: list.length }));
  }, 'check');
  const undoBtn = button(i18n.t('ביטול התיקון האחרון'), 'proof-undo', undo);
  bar.appendChild(kindSel);
  bar.appendChild(fixAllBtn);
  bar.appendChild(undoBtn);
  bar.appendChild(showOkLabel);
  sec.appendChild(bar);

  const list = el('div', 'proof-list');
  sec.appendChild(list);
  const moreBtn = button('', 'proof-more', () => { shown += PAGE; render(); });
  sec.appendChild(moreBtn);

  const layoutSec = el('div', 'testing-section');
  layoutSec.appendChild(el('h3', null, i18n.t('הגהת העימוד')));
  root.appendChild(layoutSec);
  const layout = buildProofLayout(doc, {
    ...opts.layout, el, button,
    onParagraph: (s) => { opts.onGoto(s.start, s.end); opts.layout.onEditGoal(s); },
    onApply: (s) => {
      const t = String(opts.getText() || '');
      if (t.slice(s.start, s.end) !== s.before) { refresh(); return; } // הטקסט השתנה בינתיים
      swap(t, t.slice(0, s.start) + s.text + t.slice(s.end), i18n.t('הוחלף. כדי לראות את הספר אחרי השינוי יש לעמד מחדש.'));
    }
  });
  layoutSec.appendChild(layout.root);
  const editionSec = el('div', 'testing-section');
  editionSec.appendChild(el('h3', null, i18n.t('השוואה למהדורה קודמת')));
  root.appendChild(editionSec);
  const edition = buildProofEdition(doc, { ...opts.layout, el, button });
  editionSec.appendChild(edition.root);
  const modeBtns = [['text', 'טקסט', sec], ['layout', 'עימוד', layoutSec], ['edition', 'מהדורה', editionSec]].map(([id, he, target]) => {
    const b = el('button', 'proof-mode', i18n.t(he));
    b.type = 'button'; b.dataset.action = 'proof-mode-' + id;
    b.addEventListener('click', () => setMode(target));
    modes.appendChild(b);
    return [b, target];
  });
  function setMode(target) {
    for (const [b, t] of modeBtns) { t.hidden = t !== target; b.setAttribute('aria-pressed', String(t === target)); }
    if (target === layoutSec) layout.refresh();
    if (target === editionSec) edition.refresh();
  }
  setMode(sec);

  let checkedText = null;  // הטקסט שעליו חושבו הממצאים
  let checkedOpts = '';
  let findings = [];
  let shown = PAGE;
  const history = [];      // {before, after} — לביטול
  const accepted = () => new Set(opts.getAccepted());

  function visible() {
    const ok = accepted();
    return findings.filter((f) => (!kindSel.value || f.kind === kindSel.value) && (showOk.checked || !ok.has(f.key)));
  }

  /** בדיקה מחדש רק אם הטקסט או תוחמי ההערות השתנו. */
  function refresh() {
    const text = String(opts.getText() || '');
    const options = opts.getOptions();
    const optKey = JSON.stringify(options);
    if (text !== checkedText || optKey !== checkedOpts) {
      findings = checkText(text, options).findings;
      checkedText = text;
      checkedOpts = optKey;
      shown = PAGE;
    }
    render();
    if (!layoutSec.hidden) layout.refresh();
    if (!editionSec.hidden) edition.refresh();
  }

  function replace(fixes, message) {
    if (String(opts.getText() || '') !== checkedText) { refresh(); return; } // הטקסט השתנה בינתיים
    swap(checkedText, applyFixes(checkedText, fixes), message);
  }

  function swap(before, after, message) {
    if (after === before) return;
    history.push({ before, after });
    if (history.length > 20) history.shift();
    opts.onReplaceText(after, message);
    refresh();
  }

  function undo() {
    const h = history[history.length - 1];
    if (!h || String(opts.getText() || '') !== h.after) { history.length = 0; render(); return; }
    history.pop();
    opts.onReplaceText(h.before, i18n.t('התיקון בוטל.'));
    refresh();
  }

  function setAccepted(f, on) {
    const keys = accepted();
    if (on) keys.add(f.key); else keys.delete(f.key);
    opts.setAccepted(Array.from(keys));
    render();
  }

  function render() {
    const ok = accepted();
    const openF = findings.filter((f) => !ok.has(f.key));
    const okCount = findings.length - openF.length;

    summary.textContent = '';
    if (!checkedText || !checkedText.trim()) summary.textContent = i18n.t('אין טקסט לבדיקה.');
    else if (!openF.length) summary.textContent = i18n.t('לא נמצאו טעויות בבדיקות הטקסט.');
    else {
      for (const s of Object.keys(SEV_LABEL)) {
        const n = openF.filter((f) => f.severity === s).length;
        if (n) summary.appendChild(el('span', 'sev-badge ' + SEV_CLASS[s], `${i18n.t(SEV_LABEL[s])}: ${n}`));
      }
    }

    const chosen = kindSel.value;
    const counts = new Map();
    for (const f of (showOk.checked ? findings : openF)) counts.set(f.kind, (counts.get(f.kind) || 0) + 1);
    kindSel.textContent = '';
    const option = (value, label) => { const o = el('option', null, label); o.value = value; kindSel.appendChild(o); };
    option('', i18n.t('כל הסוגים'));
    for (const k of Object.keys(PROOF_KINDS)) if (counts.has(k)) option(k, `${i18n.t(PROOF_KINDS[k].he)} (${counts.get(k)})`);
    kindSel.value = counts.has(chosen) ? chosen : '';

    const rows = visible();
    const fixable = kindSel.value ? rows.filter((f) => f.fix && !ok.has(f.key)).length : 0;
    fixAllBtn.hidden = fixable < 2; // תיקון כולל — רק אחרי בחירת סוג אחד, כדי שלא יתוקן מה שלא נראה
    fixAllBtn.lastChild.textContent = i18n.tF('תיקון כל {n} המקומות', { n: fixable });
    undoBtn.hidden = !history.length;
    showOkLabel.hidden = !okCount;
    showOkText.textContent = i18n.tF('להציג גם {n} שסומנו «בסדר כך»', { n: okCount });

    list.textContent = '';
    for (const f of rows.slice(0, shown)) list.appendChild(row(f, ok.has(f.key)));
    moreBtn.hidden = rows.length <= shown;
    moreBtn.lastChild.textContent = i18n.tF('להציג עוד (נשארו {n})', { n: rows.length - shown });
  }

  function row(f, isOk) {
    const card = el('article', 'proof-item' + (isOk ? ' is-ok' : ''));
    card.dataset.kind = f.kind;
    const head = el('div', 'proof-item__head');
    head.appendChild(el('span', 'sev-badge ' + SEV_CLASS[f.severity], i18n.t(SEV_LABEL[f.severity])));
    head.appendChild(el('strong', null, i18n.t(f.kindHe)));
    head.appendChild(el('span', 'proof-item__line', i18n.tF('שורה {n}', { n: f.line })));
    card.appendChild(head);

    // הציטוט הוא הכפתור: לחיצה מסמנת את המקום בעורך
    const quote = el('button', 'proof-item__quote');
    quote.type = 'button';
    quote.title = i18n.t('מעבר למקום בעורך');
    quote.dataset.action = 'proof-goto';
    quote.appendChild(doc.createTextNode(f.before));
    quote.appendChild(el('mark', null, f.hit));
    quote.appendChild(doc.createTextNode(f.after));
    quote.addEventListener('click', () => {
      if (String(opts.getText() || '') !== checkedText) { refresh(); return; }
      opts.onGoto(f.start, f.end);
    });
    card.appendChild(quote);
    card.appendChild(el('div', 'proof-item__msg', f.message));

    const actions = el('div', 'proof-item__actions');
    if (f.fix && !isOk) actions.appendChild(button(i18n.t('תיקון'), 'proof-fix', () => replace([f], i18n.t('תוקן. כדי לראות את הספר אחרי התיקון יש לעמד מחדש.')), 'check'));
    if (f.severity !== 'stop') { // ממצא שעוצר את העימוד אי אפשר לאשר
      actions.appendChild(button(isOk ? i18n.t('ביטול הסימון') : i18n.t('בסדר כך'), 'proof-accept', () => setAccepted(f, !isOk)));
    }
    if (actions.childNodes.length) card.appendChild(actions);
    return card;
  }

  return { root, refresh, onTypeset: () => { layout.reset(); if (!editionSec.hidden) edition.refresh(); }, getFindings: () => findings.slice() };
}

module.exports = { buildProofTab };
