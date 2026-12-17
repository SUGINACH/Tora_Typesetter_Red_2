// src/ui/shaar-box-editor.js — עורך תיבות השער בתצוגה (D-03 / G-3 / D-124ד / Q-N9)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * **D-03 — גרירת תיבות השער, 8 ידיות, שמירה בהגדרות ואיפוס:**
 *  - על כל עמוד שער בתצוגה (כש`enable-shaar-box-editor` פעיל) נבנה מסגרת
 *    עריכה על תיבת הטקסט של השער (mp.shaar.box) עם 8 ידיות (n/s/e/w/ne/nw/se/sw)
 *    וכפתור איפוס פר-תיבה (↺).
 *  - הגרירה מזיזה את המסגרת בלבד (שכבת-על זמנית — אין תיקון DOM של התוכן);
 *    בסיום הגרירה המיקום נשמר להגדרה `shaar-box-positions` (מזהה שער פרטני)
 *    והעימוד ממתין ל⚡ כמו כל שינוי כבד (F-06). אחרי ⚡ המודל — והתצוגה —
 *    מוקרנים מאותו מקור (תצוגה = PDF).
 *  - המיקום שבוצע וטרם ⚡ נשמר בזיכרון העורך לפי מזהה השער (לא אינדקס עמוד)
 *    — כך המסגרת אינה "קופצת" חזרה ברינדור חלון וירטואלי לפני העימוד.
 *  - גיאומטריה טהורה מהמנוע (decoration/shaar-boxes) — מקור יחיד; מזהה השער
 *    מ-shaar-content (shaarIdOf) — מקור יחיד.
 */
const { clampShaarBox, normalizeBox } = require('../../engine/decoration/shaar-boxes');
const { shaarIdOf } = require('../../engine/output/shaar-content');

const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

/**
 * @param {object} opts — {
 *   doc, isEnabled(): bool,
 *   getPage(i): PageModelPage|null, getPipelinePage(i): pipelinePage|null,
 *   getPositions(): string, onCommit(json): void, onNotice(msg): void
 * }
 */
function createShaarBoxEditor(opts = {}) {
  const doc = opts.doc;
  const get = {
    enabled: typeof opts.isEnabled === 'function' ? opts.isEnabled : () => true,
    page: typeof opts.getPage === 'function' ? opts.getPage : () => null,
    pipelinePage: typeof opts.getPipelinePage === 'function' ? opts.getPipelinePage : () => null,
    positions: typeof opts.getPositions === 'function' ? opts.getPositions : () => '',
    commit: typeof opts.onCommit === 'function' ? opts.onCommit : (() => {}),
    notice: typeof opts.onNotice === 'function' ? opts.onNotice : (() => {})
  };
  /** pageIndex → { host, frame } — המארחים שנראו (גם כשהעורך כבוי) */
  const hosts = new Map();
  /** מזהה שער → תיבה שבוצעה בגרירה וטרם נכנסה למודל (ממתין ל⚡) */
  const pendingById = new Map();

  function parsePositions() {
    try {
      const d = JSON.parse(get.positions() || '');
      return (d && typeof d === 'object' && !Array.isArray(d)) ? d : {};
    } catch (e) { return {}; }
  }

  function keyOf(pageIndex) {
    const mp = get.page(pageIndex);
    const pp = get.pipelinePage(pageIndex);
    if (!mp || !mp.shaar) return null;
    const category = mp.shaar.variant || 'main';
    const id = shaarIdOf(pp && /^shaar-/.test(pp.type || '') ? pp : { type: 'shaar-' + (category === 'main' ? 'main' : category === 'sub' ? 'sub' : 'back'), shaarInfo: null });
    // תיבת ה-PageModel היא {x,y,w,h} — העורך עובד בשוליים (insets) כמו המנוע
    const pageW = (mp.geometry && mp.geometry.width) || 794;
    const pageH = (mp.geometry && mp.geometry.height) || 1123;
    const b = mp.shaar.box || {};
    const box = {
      top: Math.round(b.y || 0),
      left: Math.round(b.x || 0),
      right: Math.max(0, Math.round(pageW - (b.x || 0) - (b.w || 0))),
      bottom: Math.max(0, Math.round(pageH - (b.y || 0) - (b.h || 0)))
    };
    return { category, id: String(id), box, pageW, pageH };
  }

  function removeFrame(entry) {
    if (entry && entry.frame && entry.frame.parentNode) entry.frame.parentNode.removeChild(entry.frame);
    if (entry) entry.frame = null;
  }

  /** מסגרת-על אחת על תיבת השער של העמוד (נקרא מ-onPageElement בכל רינדור).
   *  ‏**הערה:** ה-hook נקרא בעוד העמוד לא הוצמד לעץ (buildPageEl לפני ההצמדה) —
 *  לכן אין בדיקת isConnected כאן; המסגרת נבנית על האלמנט ונכנסת איתו לעץ. */
  function attach(host, pageIndex) {
    const prev = hosts.get(pageIndex);
    if (prev && prev.host !== host && prev.frame) removeFrame(prev);
    if (!host) return;
    hosts.set(pageIndex, { host, frame: null });
    const entry = hosts.get(pageIndex);
    const key = keyOf(pageIndex);
    if (!key) return;
    const mp = get.page(pageIndex);
    const pageW = (mp && mp.geometry && mp.geometry.width) || key.pageW;
    const pageH = (mp && mp.geometry && mp.geometry.height) || key.pageH;
    if (!get.enabled()) return;

    const pending = pendingById.get(key.category + '/' + key.id);
    let box = key.box;
    if (pending) {
      // אחרי ⚡ המודל כבר משקף את המיקום — הרשומה הזמנית מיותרת; אחרת — גרירה
      // שבוצעה וממתינה ל⚡ (המסגרת אינה קופצת חזרה ברינדור חלון וירטואלי)
      if (pending.top === box.top && pending.bottom === box.bottom && pending.right === box.right && pending.left === box.left) {
        pendingById.delete(key.category + '/' + key.id);
      } else {
        box = pending;
      }
    }

    const frame = doc.createElement('div');
    frame.className = 'shaar-box-edit';
    frame.dir = 'ltr';
    frame.title = i18n.t('תיבת השער — גרר להזזה, ידיות לשינוי גודל');
    const applyBox = (b) => {
      frame.style.left = `${b.left}px`;
      frame.style.top = `${b.top}px`;
      frame.style.width = `${Math.max(12, pageW - b.left - b.right)}px`;
      frame.style.height = `${Math.max(12, pageH - b.top - b.bottom)}px`;
    };
    applyBox(box);
    for (const h of HANDLES) {
      const hd = doc.createElement('div');
      hd.className = 'shaar-box-handle shaar-box-handle--' + h;
      hd.dataset.handle = h;
      frame.appendChild(hd);
    }
    const reset = doc.createElement('button');
    reset.type = 'button';
    reset.className = 'shaar-box-reset';
    reset.textContent = '↺';
    reset.title = i18n.t('איפס מיקום תיבה זו');
    reset.setAttribute('aria-label', i18n.t('איפוס מיקום תיבת השער'));
    frame.appendChild(reset);
    host.appendChild(frame);
    entry.frame = frame;

    reset.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); });
    reset.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const k = keyOf(pageIndex);
      if (!k) return;
      const pos = parsePositions();
      let removed = false;
      if (pos[k.category] && pos[k.category][k.id]) { delete pos[k.category][k.id]; removed = true; }
      if (pos[k.category] && !Object.keys(pos[k.category]).length) delete pos[k.category];
      pendingById.delete(k.category + '/' + k.id);
      if (removed) {
        get.commit(JSON.stringify(pos));
        get.notice('מיקום תיבת השער אופס לברירת המחדל — הפעילו עימוד (⚡) להחלה.');
      } else {
        get.notice('תיבה זו כבר במיקום ברירת המחדל.');
      }
    });

    // ---- גרירה/שינוי גודל (מסגרת בלבד; התוכן אינו נגעל) ----
    let drag = null;
    frame.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      const handle = ev.target && ev.target.dataset ? ev.target.dataset.handle : null;
      const mode = handle ? 'resize:' + handle : 'move';
      const hostRect = host.getBoundingClientRect();
      const scale = hostRect.width > 0 ? hostRect.width / pageW : 1;
      drag = {
        mode, scale,
        px0: ev.clientX, py0: ev.clientY,
        x: frame.offsetLeft, y: frame.offsetTop, w: frame.offsetWidth, h: frame.offsetHeight,
        pageW, pageH, key: keyOf(pageIndex)
      };
      if (frame.setPointerCapture) { try { frame.setPointerCapture(ev.pointerId); } catch (e) { /* לא קריטי */ } }
      frame.classList.add('shaar-box-edit--active');
      ev.preventDefault();
    });
    frame.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const dx = (ev.clientX - drag.px0) / drag.scale;
      const dy = (ev.clientY - drag.py0) / drag.scale;
      let { x, y, w, h } = drag;
      const m = drag.mode;
      if (m === 'move') { x += dx; y += dy; }
      else {
        const hh = m.slice(7);
        if (hh.includes('n')) { y += dy; h -= dy; }
        if (hh.includes('s')) { h += dy; }
        if (hh.includes('w')) { x += dx; w -= dx; }
        if (hh.includes('e')) { w += dx; }
      }
      // הצמדה זמנית לעמוד בזמן הגרירה (הנרמול הסופי בשחרור)
      if (x < 0) { w += x; x = 0; }
      if (y < 0) { h += y; y = 0; }
      if (x + w > drag.pageW) w = drag.pageW - x;
      if (y + h > drag.pageH) h = drag.pageH - y;
      w = Math.max(12, w); h = Math.max(12, h);
      frame.style.left = `${Math.round(x)}px`;
      frame.style.top = `${Math.round(y)}px`;
      frame.style.width = `${Math.round(w)}px`;
      frame.style.height = `${Math.round(h)}px`;
    });
    const finish = (ev) => {
      if (!drag) return;
      const d = drag; drag = null;
      frame.classList.remove('shaar-box-edit--active');
      const k = d.key || keyOf(pageIndex);
      if (!k) return;
      const raw = {
        top: frame.offsetTop,
        bottom: d.pageH - frame.offsetTop - frame.offsetHeight,
        right: d.pageW - frame.offsetLeft - frame.offsetWidth,
        left: frame.offsetLeft
      };
      const box2 = clampShaarBox(normalizeBox(raw), d.pageW, d.pageH);
      const pos = parsePositions();
      pos[k.category] = pos[k.category] || {};
      pos[k.category][k.id] = box2;
      pendingById.set(k.category + '/' + k.id, box2);
      get.commit(JSON.stringify(pos));
      get.notice(i18n.t('מיקום תיבת השער נשמר — הפעילו עימוד (⚡) להחלה.'));
      if (ev && ev.type === 'pointerup' && frame.releasePointerCapture) {
        try { frame.releasePointerCapture(ev.pointerId); } catch (e) { /* כבר שוחרר */ }
      }
    };
    frame.addEventListener('pointerup', finish);
    frame.addEventListener('pointercancel', finish);
  }

  /** הפעלה/כיבוי ללא עימוד מחדש (מתג הממשק): מסיר/מוסיף מסגרות על העמודים שנראו. */
  function setEnabled(on) {
    for (const [pageIndex, entry] of hosts) {
      if (!entry.host || !entry.host.isConnected) { hosts.delete(pageIndex); continue; }
      if (!on) { removeFrame(entry); }
      else if (!entry.frame) { attach(entry.host, pageIndex); }
    }
  }

  function state() {
    return { hosts: hosts.size, pending: Array.from(pendingById.keys()) };
  }

  return { attach, setEnabled, state };
}

module.exports = { createShaarBoxEditor };
