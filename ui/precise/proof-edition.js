// ui/precise/proof-edition.js — «מהדורה»: מה זז בספר מאז המהדורה שסומנה (audit/edition.js)
'use strict';

const i18n = require('./i18n');
const { toBareGematria } = require('../../engine/decoration/folio');
const { editionStamp, compareEdition, validStamp } = require('../../audit/edition');

const SHOW_HEADS = 100;

function dateText(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return '';
  if (i18n.getLang() === 'en') return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const part = {};
  for (const p of new Intl.DateTimeFormat('he-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(d)) part[p.type] = p.value;
  return `${toBareGematria(Number(part.day))} ב${part.month} ${toBareGematria(Number(part.year) % 1000).replace(/(.)$/, '״$1')}`;
}

/**
 * @param {Document} doc
 * @param {{el:Function, button:Function, state:()=>{ready:boolean,fresh:boolean}, getModel:()=>object|null,
 *   getEdition:()=>object|null, setEdition:(s:object)=>void, onPage:(i:number)=>void}} o
 */
function buildProofEdition(doc, o) {
  const { el, button } = o;
  const root = el('div', 'proof-layout');
  root.appendChild(el('p', 'proof-item__msg', i18n.t('ספרים אחרים מפנים למספרי העמודים. אם תסמן את המהדורה שנדפסה, תוכל לראות אחרי כל תיקון אילו עמודים זזו ואיפה זה התחיל.')));
  const info = el('div', 'proof-summary');
  info.setAttribute('role', 'status');
  root.appendChild(info);
  const bar = el('div', 'testing-filter-row');
  const markBtn = button('', 'edition-mark', mark, 'check');
  const keepBtn = button(i18n.t('להשאיר את הקודמת'), 'edition-keep', () => { asking = false; render(); });
  bar.appendChild(markBtn); bar.appendChild(keepBtn);
  root.appendChild(bar);
  const list = el('div', 'proof-list');
  root.appendChild(list);

  let model = null, stamp = null, cmp = null; // ההשוואה האחרונה, ועל מה נעשתה
  let asking = false;                          // סימון חדש מחליף את הקודם — רק אחרי לחיצה שנייה

  const saved = () => { const s = o.getEdition(); return validStamp(s) ? s : null; };

  function mark() {
    const st = o.state();
    if (!st.ready || !st.fresh) return;
    if (saved() && !asking) { asking = true; render(); return; }
    asking = false;
    o.setEdition(editionStamp(o.getModel(), new Date().toISOString()));
    render();
  }

  function shiftText(r) {
    if (r.shiftMin == null) return '';
    const a = Math.min(Math.abs(r.shiftMin), Math.abs(r.shiftMax)), b = Math.max(Math.abs(r.shiftMin), Math.abs(r.shiftMax));
    if (!b || r.shiftMin * r.shiftMax < 0) return '';
    const p = { a, b };
    const n = b === 1 ? i18n.t(a === 1 ? 'בעמוד אחד' : 'בעמוד אחד לכל היותר') : a === b ? i18n.tF('ב-{b} עמודים', p) : a > 0 ? i18n.tF('ב-{a} עד {b} עמודים', p) : i18n.tF('ב-{b} עמודים לכל היותר', p);
    return ' ' + (r.shiftMax > 0 ? i18n.tF('הטקסט נדחה {n}.', { n }) : i18n.tF('הטקסט הוקדם {n}.', { n }));
  }

  const pageButton = (label, index) => {
    const b = el('button', 'proof-page', i18n.tF('עמוד {p}', { p: label }));
    b.type = 'button'; b.dataset.action = 'edition-page'; b.title = i18n.t('הצגת העמוד');
    b.disabled = index == null;
    b.addEventListener('click', () => o.onPage(index));
    return b;
  };

  function rangeCard(r) {
    const art = el('article', 'proof-item');
    const head = el('div', 'proof-item__head');
    head.appendChild(el('span', 'sev-badge ' + (r.stay < 0.5 ? 'sev-severe' : 'sev-medium'), i18n.t(r.stay < 0.5 ? 'עבר עמוד' : 'זז מעט')));
    head.appendChild(pageButton(r.first, r.index));
    art.appendChild(head);
    const where = r.count === 1 ? i18n.tF('השינוי הוא בעמוד {a} בלבד.', { a: r.first })
      : r.toEnd ? i18n.tF('מעמוד {a} ועד סוף הספר: {n} עמודים. השינוי מתחיל בעמוד {a}.', { a: r.first, n: r.count })
        : i18n.tF('מעמוד {a} עד עמוד {b}: {n} עמודים. השינוי מתחיל בעמוד {a}, ואחרי עמוד {b} הכול חוזר למקומו.', { a: r.first, b: r.last, n: r.count });
    const stay = r.stay >= 0.5 ? ' ' + i18n.tF('בכל עמוד נשאר לפחות {p}% מהטקסט.', { p: Math.floor(r.stay * 100) }) : '';
    art.appendChild(el('div', 'proof-item__msg', where + shiftText(r) + stay));
    return art;
  }

  function headsCard(heads) {
    const box = el('details', 'proof-abbr');
    box.appendChild(el('summary', null, i18n.tF('כותרות שמקומן השתנה ({n})', { n: heads.length })));
    for (const h of heads.slice(0, SHOW_HEADS)) {
      const row = el('div', 'proof-sug');
      const p = { t: h.text, a: h.from, b: h.to };
      row.appendChild(el('span', 'proof-sug__text', h.kind === 'moved' ? i18n.tF('«{t}»: היה בעמוד {a}, עכשיו בעמוד {b}', p)
        : h.kind === 'new' ? i18n.tF('«{t}»: כותרת חדשה, בעמוד {b}', p) : i18n.tF('«{t}»: היה בעמוד {a}, ואיננו עוד', p)));
      if (h.index != null) row.appendChild(pageButton(h.to, h.index));
      box.appendChild(row);
    }
    if (heads.length > SHOW_HEADS) box.appendChild(el('p', 'proof-item__msg', i18n.tF('מוצגות {n} הראשונות.', { n: SHOW_HEADS })));
    return box;
  }

  function render() {
    const st = o.state(), old = saved();
    info.textContent = ''; list.textContent = '';
    const can = st.ready && st.fresh;
    markBtn.disabled = !can;
    markBtn.lastChild.textContent = !old ? i18n.t('לסמן את העימוד הזה כמהדורה שנדפסה') : asking ? i18n.t('כן, להחליף את הסימון הקודם') : i18n.t('לסמן מהדורה חדשה');
    keepBtn.hidden = !asking;
    if (!old) { info.textContent = can ? i18n.t('עוד לא סומנה מהדורה.') : i18n.t('הסימון וההשוואה אפשריים אחרי עימוד הספר (⚡).'); return; }
    info.appendChild(el('span', null, i18n.tF('המהדורה המסומנת: {d}, {n} עמודים ממוספרים.', { d: dateText(old.at), n: old.pages.length })));
    if (!can) { info.appendChild(el('span', 'proof-stale', i18n.t('ההשוואה תוצג אחרי עימוד הספר (⚡).'))); return; }
    const m = o.getModel();
    if (m !== model || JSON.stringify(old) !== stamp) { model = m; stamp = JSON.stringify(old); cmp = compareEdition(old, m); }
    if (cmp.otherBook) { info.appendChild(el('span', 'proof-stale', i18n.t('המהדורה המסומנת היא כנראה של ספר אחר: רוב העמודים שלה אינם נמצאים בטקסט.'))); return; }
    if (!cmp.ranges.length && cmp.before === cmp.now && !cmp.heads.length) { info.appendChild(el('span', null, i18n.t('כל העמודים זהים: כל עמוד מתחיל ונגמר באותו מקום.'))); return; }
    info.appendChild(el('span', null, i18n.tF('{a} עמודים מתוך {b} נשארו במקומם.', { a: cmp.same, b: cmp.before })));
    if (cmp.moved) info.appendChild(el('span', 'sev-badge sev-severe', i18n.tF('רוב הטקסט עבר לעמוד אחר: {n}', { n: cmp.moved })));
    if (cmp.before !== cmp.now) info.appendChild(el('span', null, i18n.tF('בספר יש עכשיו {n} עמודים ממוספרים.', { n: cmp.now })));
    for (const r of cmp.ranges) list.appendChild(rangeCard(r));
    if (cmp.heads.length) list.appendChild(headsCard(cmp.heads));
  }

  return { root, refresh: () => { asking = false; render(); } };
}

module.exports = { buildProofEdition };
