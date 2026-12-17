// ui/simple/simple-panel.js — הלוח הפשוט: הסעיפים של controls.js כשורות וככרטיסי תמונה
'use strict';

const i18n = require('../precise/i18n');
const { BINDINGS } = require('../precise/bindings.generated');
const { buildControl, showValue } = require('../precise/settings-panel');
const { enumPreview, enumLabel } = require('../precise/visual-select');
const { createUiIcon } = require('../precise/appearance-manager');
const { same } = require('../store/settings-store');
const { SECTIONS } = require('./controls');

/**
 * @param {Document} doc
 * @param {{getSettings:()=>object, getBaseline:()=>object, getTextMeta:()=>object,
 *   onChange:(keys:string[], value:*)=>void, onReset:(keys:string[])=>void, onMore:(group:string)=>void, onChooseFonts?:()=>void, previewFont?:Function}} o
 *   getBaseline = הערכים שהפרופיל קובע, ואליהם האיפוס חוזר; getTextMeta = פרטי הספר שכתובים בראש הטקסט
 */
function buildSimplePanel(doc, o) {
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
  const root = el('div', 'simple-panel');
  const rows = [];

  /** ההגדרה כפי שהיא מוצגת כאן: שם קצר, רשימת ערכים משלה, ואחוזים במקום יחס. */
  function bindingOf(c, keys) {
    const b = BINDINGS.find((x) => x.id === keys[0]), scale = c.percent ? 100 : 1;
    const num = (v) => (v == null ? null : v * scale);
    return {
      ...b, labelHe: c.label, labels: c.options, emptyLabel: 'גופנים שונים', step: c.step || b.step,
      min: num(b.min), max: num(b.max), enum: c.options ? Object.keys(c.options) : b.enum
    };
  }

  function buildCards(b, change) {
    const box = el('div', 'choice-cards');
    box.setAttribute('role', 'radiogroup');
    const radios = b.enum.map((v) => {
      const card = el('label', 'choice-card'), radio = el('input');
      radio.type = 'radio';
      radio.name = `smp-${b.id}`;
      radio.value = v;
      radio.addEventListener('change', () => { if (radio.checked) change(v); });
      const img = el('img');
      img.alt = '';
      img.src = enumPreview(b.id, v);
      card.appendChild(radio); card.appendChild(img); card.appendChild(el('span', '', enumLabel(b.id, v)));
      box.appendChild(card);
      return radio;
    });
    return { box, show: (v) => { for (const r of radios) r.checked = r.value === String(v); } };
  }

  function buildRow(c) {
    const keys = c.keys || [c.key], b = bindingOf(c, keys);
    /** הערך להצגה. כשההגדרות שמשתנות יחד שונות זו מזו: ריק. */
    const read = () => {
      const s = o.getSettings(), v = s[keys[0]];
      if (keys.some((k) => !same(s[k], v))) return '';
      return c.percent ? Math.round(v * 100) : v;
    };
    const change = (v) => {
      if (keys.length > 1 && v === '') { r.show(); return; } // «גופנים שונים» אינו ערך לבחירה
      o.onChange(keys, c.percent ? v / 100 : v);
    };
    const line = el('div', `field-row${c.cards ? ' field-row--cards' : ''}`);
    const name = i18n.t(c.label) + (c.unit ? ` (${i18n.t(c.unit)})` : c.percent ? ' (%)' : '');
    const label = el('label', 'field-label', name);
    line.appendChild(label);
    const r = { c, keys, line, note: el('div', 'field-note'), reset: button('btn btn--icon field-reset') };
    r.reset.appendChild(createUiIcon(doc, 'reset', 13));
    r.reset.title = i18n.t('חזרה לערך של הפרופיל');
    r.reset.setAttribute('aria-label', i18n.tF('{label}: חזרה לערך של הפרופיל', { label: name }));
    r.reset.addEventListener('click', () => o.onReset(keys));
    if (c.cards) {
      const cards = buildCards(b, change);
      label.id = `smp-${b.id}`;
      cards.box.setAttribute('aria-labelledby', label.id);
      r.show = () => cards.show(read());
      line.appendChild(r.reset);
      line.appendChild(cards.box);
    } else {
      r.build = () => {
        const ctl = buildControl(doc, b, read, change, o.previewFont);
        ctl.id = `smp-${b.id}`;
        ctl.setAttribute('aria-label', name);
        if (r.ctl) line.replaceChild(ctl, r.ctl); else line.appendChild(ctl);
        r.ctl = ctl;
      };
      r.build();
      label.htmlFor = r.ctl.id;
      r.show = () => showValue(doc, r.ctl, b, read());
      line.appendChild(r.reset);
    }
    line.appendChild(r.note);
    rows.push(r);
    return line;
  }

  const nav = el('nav', 'simple-nav');
  nav.setAttribute('aria-label', i18n.t('סעיפי העיצוב'));
  root.appendChild(nav);
  for (const s of SECTIONS) {
    const section = el('section', 'simple-section'), go = button('simple-nav__btn', i18n.t(s.title));
    section.setAttribute('aria-label', i18n.t(s.title));
    go.addEventListener('click', () => section.scrollIntoView({ block: 'start' }));
    nav.appendChild(go);
    section.appendChild(el('h2', 'simple-section__title', i18n.t(s.title)));
    for (const c of s.controls) section.appendChild(buildRow(c));
    if (s.fonts && o.onChooseFonts) {
      const pick = button('btn btn--ghost simple-more', i18n.t('הוספת גופנים מהמחשב או מתיקייה…'));
      pick.addEventListener('click', () => o.onChooseFonts());
      section.appendChild(pick);
    }
    const more = button('btn btn--ghost simple-more', i18n.t('עוד הגדרות בממשק המדויק'));
    more.addEventListener('click', () => o.onMore(s.more));
    section.appendChild(more);
    root.appendChild(section);
  }

  /** @param {string[]} [keys] ההגדרות שהשתנו; בלי רשימה — הכול */
  function refresh(keys) {
    const s = o.getSettings(), base = o.getBaseline(), meta = o.getTextMeta();
    for (const r of rows) {
      const { c } = r;
      r.line.hidden = !!(c.when && !c.when(s));
      if (!keys || r.keys.some((k) => keys.includes(k))) r.show();
      r.reset.hidden = r.keys.every((k) => same(s[k], base[k]));
      // מה שכתוב בראש הטקסט גובר על השדה, ולכן אין טעם לערוך אותו כאן
      const line = c.meta && c.meta.find((m) => meta[m]);
      if (c.meta) {
        r.ctl.disabled = !!line;
        if (line) { r.ctl.value = meta[line]; r.reset.hidden = true; } else if (r.fromText) r.show();
        r.fromText = !!line;
      }
      r.note.textContent = line ? i18n.tF('נלקח מהשורה «{line}» שבראש הטקסט. משנים אותו שם.', { line })
        : c.hint ? i18n.tF(c.hint, { v: s[c.hintValue] }) : '';
      r.note.hidden = !r.note.textContent;
    }
  }
  refresh();

  return {
    root, refresh,
    /** רשימת הגופנים השתנתה: הבוררים נבנים מחדש עם הערך שבתוקף. */
    refreshFonts() { for (const r of rows) if (r.build && BINDINGS.find((b) => b.id === r.keys[0]).type === 'font') r.build(); }
  };
}

module.exports = { buildSimplePanel };
