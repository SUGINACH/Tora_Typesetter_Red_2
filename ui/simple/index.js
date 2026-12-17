// ui/simple/index.js — לשונית ההגדרות: סרגל הפרופיל, ומתחתיו הממשק הפשוט או המדויק
'use strict';

const i18n = require('../precise/i18n');
const { buildProfileBar } = require('./profile-bar');
const { buildSimplePanel } = require('./simple-panel');

const MODE_KEY = 'imudify-settings-mode';
const MODES = [{ id: 'simple', label: 'פשוט' }, { id: 'precise', label: 'מדויק' }];

/**
 * שני הממשקים נמצאים באותה לשונית, ורק אחד מהם גלוי. שניהם קוראים וכותבים באותו
 * מאגר, ולכן המעבר ביניהם אינו משנה דבר בספר. הלוח הפשוט נבנה בפתיחה הראשונה שלו.
 *
 * @param {Document} doc
 * @param {{settingsRoot:HTMLElement, storage?:Storage|null, onMore:(group:string)=>void}} o
 *   settingsRoot = השורש של הממשק המדויק; storage = היכן נשמרת הבחירה; שאר השדות: buildProfileBar ו-buildSimplePanel
 */
function attachSimpleSettings(doc, o) {
  const root = o.settingsRoot;
  const bar = buildProfileBar(doc, o);
  const head = doc.createElement('div');
  head.className = 'settings-head';
  const group = doc.createElement('div');
  group.className = 'proof-modes';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', i18n.t('ממשק ההגדרות'));
  const buttons = MODES.map((m) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'proof-mode';
    b.textContent = i18n.t(m.label);
    b.addEventListener('click', () => setMode(m.id));
    group.appendChild(b);
    return b;
  });
  head.appendChild(group);
  head.appendChild(bar.root);
  root.insertBefore(head, root.firstChild);

  let panel = null;
  function setMode(mode) {
    if (mode === 'simple' && !panel) {
      panel = buildSimplePanel(doc, { ...o, onMore: (key) => { setMode('precise'); o.onMore(key); } });
      root.appendChild(panel.root);
    }
    root.dataset.settingsMode = mode;
    MODES.forEach((m, i) => buttons[i].setAttribute('aria-pressed', m.id === mode ? 'true' : 'false'));
    try { if (o.storage) o.storage.setItem(MODE_KEY, mode); } catch (e) { /* הבחירה נשמרת עד סגירת התוכנה */ }
  }
  let saved = null;
  try { saved = o.storage && o.storage.getItem(MODE_KEY); } catch (e) { /* אין אחסון: הממשק המדויק */ }
  setMode(saved === 'simple' ? 'simple' : 'precise');

  return {
    setMode,
    refresh(keys) { bar.refresh(); if (panel) panel.refresh(keys); },
    refreshFonts() { if (panel) panel.refreshFonts(); }
  };
}

module.exports = { attachSimpleSettings };
