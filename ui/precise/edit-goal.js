// ui/precise/edit-goal.js — שורת מונה מתחת לעורך: כמה אותיות נוספו או נמחקו בפסקה מול הצעת ההגהה.
'use strict';

const i18n = require('./i18n');

function buildEditGoal(doc, { getText }) {
  const root = doc.createElement('div');
  root.className = 'edit-goal';
  root.hidden = true;
  root.setAttribute('role', 'status');
  const txt = doc.createElement('span');
  const close = doc.createElement('button');
  close.type = 'button'; close.className = 'btn btn--ghost'; close.textContent = i18n.t('סגירה');
  close.addEventListener('click', clear);
  root.appendChild(txt); root.appendChild(close);

  let goal = null;
  function clear() { goal = null; root.hidden = true; }

  /** s = הצעה מסוג add או del, עם start ו-end בטקסט הנוכחי. */
  function start(s) {
    const t = String(getText() || '');
    goal = { before: t.slice(0, s.start), after: t.slice(s.end), len: s.end - s.start, s };
    root.hidden = false;
    update(t);
  }

  function update(t) {
    if (!goal) return;
    const { before, after, len, s } = goal;
    if (t.length < before.length + after.length || !t.startsWith(before) || !t.endsWith(after)) { clear(); return; } // נערך מקום אחר
    const n = (t.length - before.length - after.length - len) * (s.kind === 'add' ? 1 : -1);
    const state = n < s.from ? 'low' : n > s.to ? 'high' : 'ok';
    root.dataset.state = state;
    const p = { n: Math.max(0, n), a: s.from, b: s.to };
    const done = s.kind === 'add' ? i18n.tF('נוספו {n} אותיות', p) : i18n.tF('נמחקו {n} אותיות', p);
    const range = s.from === s.to ? i18n.tF('היעד: {a}', p) : i18n.tF('היעד: {a} עד {b}', p);
    txt.textContent = `${done} · ${range}${state === 'ok' ? ' · ' + i18n.t('הגעת ליעד. נשאר לעמד מחדש (⚡).') : state === 'high' ? ' · ' + i18n.t('יותר מהיעד') : ''}`;
  }

  return { root, start, update, clear };
}

module.exports = { buildEditGoal };
