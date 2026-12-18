// ui/precise/visual-select.js — רשימת בחירה עם תצוגה מקדימה: גופנים, עיטורים, מפרידים ושערים
'use strict';

const i18n = require('./i18n');
const { OPT_HELP } = require('./help-registry');
const { ornamentInk } = require('../../engine/decoration/ornament-ink');
const { framePath } = require('../../engine/decoration/dividers');

/**
 * ה-select המקורי נשאר בעל הערך (refreshValues, נגישות, אירוע change); כאן רק
 * מוחלפת הרשימה הנפתחת. התמונות והגופנים נטענים רק לשורות שנראות בפועל.
 */

const FONT_SAMPLE = 'בראשית ברא';

/** שם קצר של ערך enum. ערכים שמשמעותם תלויה בהגדרה — לפי ההגדרה. */
const OWN_LABELS = {
  'index-subjects-headings': {
    he: { none: 'בלי כותרות', h2: 'כותרת 2', h3: 'כותרת 3', 'h2-h3': 'כותרות 2 ו-3' },
    en: { none: 'No headings', h2: 'Heading 2', h3: 'Heading 3', 'h2-h3': 'Headings 2 and 3' }
  },
  'part-intro-align': {
    he: { justify: 'יישור לשני הצדדים', center: 'ממורכז', right: 'צמוד לימין' },
    en: { justify: 'Justified', center: 'Centered', right: 'Right-aligned' }
  },
  'first-word-mode': {
    he: { drop: 'חלון פתיחה', inline: 'מילה מוגדלת בשורה', bold: 'מילה מודגשת', indent: 'שורה ראשונה מוזחת', none: 'פסקה רגילה' },
    en: { drop: 'Drop window', inline: 'Enlarged in line', bold: 'Bold word', indent: 'First-line indent', none: 'Plain' }
  }
};
const optHelp = (id, value) => OPT_HELP[value + '@' + id] || OPT_HELP[value + '@' + String(id).replace(/\d/, '*')] || OPT_HELP[value];
function enumLabel(settingId, value) {
  const lang = i18n.getLang() === 'en' ? 'en' : 'he';
  const own = OWN_LABELS[settingId];
  if (own && own[lang][value]) return own[lang][value];
  const h = optHelp(settingId, value);
  const text = h && (h[lang] || h.he);
  return text ? text.split(' — ')[0].replace(/\s*\([^)]*\)/g, '').replace(/\.$/, '') : String(value);
}

const svgUri = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
const svg = (w, h, body) => svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`);
const bar = (x, y, w, h = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="#8a8a8a"/>`;
const word = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="#1d1d1d"/>`;
const LINES = {
  thin: '<line x1="4" y1="12" x2="116" y2="12" stroke="#222" stroke-width="1"/>',
  dashed: '<line x1="4" y1="12" x2="116" y2="12" stroke="#222" stroke-width="1.4" stroke-dasharray="6 4"/>',
  double: '<line x1="4" y1="10" x2="116" y2="10" stroke="#222"/><line x1="4" y1="14" x2="116" y2="14" stroke="#222"/>'
};
const OPENINGS = {
  drop: word(92, 3, 26, 12) + bar(2, 5, 86) + bar(2, 14, 86) + bar(2, 23, 116) + bar(2, 32, 116),
  inline: word(92, 2, 26, 8) + bar(2, 6, 86) + bar(2, 15, 116) + bar(2, 24, 116) + bar(2, 33, 116),
  bold: word(98, 4, 20, 5) + bar(2, 5, 92) + bar(2, 14, 116) + bar(2, 23, 116) + bar(2, 32, 116),
  indent: bar(2, 5, 98) + bar(2, 14, 116) + bar(2, 23, 116) + bar(2, 32, 116),
  none: bar(2, 5, 116) + bar(2, 14, 116) + bar(2, 23, 116) + bar(2, 32, 116)
};

const entry = (x, y, w, n = 8) => `<rect x="${x + w - n * 2}" y="${y}" width="${n * 2}" height="3" rx="1" fill="#1d1d1d"/><line x1="${x + 9}" y1="${y + 2.5}" x2="${x + w - n * 2 - 3}" y2="${y + 2.5}" stroke="#999" stroke-width="1" stroke-dasharray="1 2"/><rect x="${x}" y="${y}" width="6" height="3" rx="1" fill="#1d1d1d"/>`;
const CONTENTS = {
  classic: word(88, 3, 30, 4) + word(2, 3, 6, 4) + bar(14, 12, 98) + bar(40, 18, 72) + word(88, 27, 30, 4) + word(2, 27, 6, 4) + bar(22, 36, 90),
  dotted: word(86, 2, 32, 4) + word(2, 2, 7, 4) + entry(2, 11, 108, 16) + entry(2, 19, 108, 12) + entry(2, 27, 108, 19) + entry(2, 35, 108, 14),
  columns: word(76, 2, 26, 4) + word(18, 2, 24, 4) + [11, 19, 27, 35].map((y, i) => entry(64, y, 54, 8 + i * 2) + entry(2, y, 54, 14 - i * 2)).join('') + '<line x1="60" y1="2" x2="60" y2="38" stroke="#777" stroke-width=".7"/>',
  numbers: word(70, 2, 32, 4) + word(109, 2, 8, 4) + '<line x1="2" y1="8.5" x2="118" y2="8.5" stroke="#777" stroke-width=".7"/><line x1="106" y1="1" x2="106" y2="39" stroke="#777" stroke-width=".7"/>' + [12, 20, 28, 35].map((y, i) => bar(44 + i * 7, y, 56 - i * 7) + word(110, y, 6, 3)).join('')
};

/** כתובת תמונה לערך של הגדרה גרפית, או null כשאין מה לצייר. */
function enumPreview(settingId, value) {
  if (settingId === 'first-word-mode') return OPENINGS[value] ? svg(120, 38, OPENINGS[value]) : null;
  if (settingId === 'toc-general-style' || settingId === 'toc-detail-style') return CONTENTS[value] ? svg(120, 40, CONTENTS[value]) : null;
  if (settingId === 'page-num-frame') {
    const d = framePath(value);
    if (!d && value !== 'none') return null;
    return svg(24, 24, `${d ? `<path d="${d}" fill="none" stroke="#222" stroke-width="1"/>` : ''}<text x="12" y="15.5" font-size="9" text-anchor="middle" fill="#222">כו</text>`);
  }
  if (!/orn|divider/.test(settingId)) return null;
  if (LINES[value]) return svg(120, 24, LINES[value]);
  const ink = ornamentInk(value);
  return ink && ink.type === 'svg' ? ink.uri : null;
}
const hasEnumPreview = (b) => b.type === 'enum' && (b.enum || []).some((v) => v !== 'none' && enumPreview(b.id, v));

let openPopup = null;
function closePopup() { if (openPopup) openPopup.close(); }

/**
 * @param {Document} doc
 * @param {HTMLSelectElement} sel
 * @param {{kind:'font'|'graphic'|'page', image?:(value:string)=>(string|null|Promise<string|null>),
 *   fontFace?:(family:string)=>Promise<string|null>, search?:boolean}} o
 *   image = כתובת תמונה לערך; fontFace = טוען את הגופן ומחזיר את שם המשפחה לציור, או null כשאינו זמין
 */
function attachVisualSelect(doc, sel, o) {
  if (typeof window === 'undefined' || !sel.getBoundingClientRect) return sel;
  sel.setAttribute('aria-haspopup', 'listbox');
  sel.addEventListener('mousedown', (ev) => {
    if (ev.button) return;
    ev.preventDefault();
    sel.focus();
    if (openPopup && openPopup.sel === sel) closePopup(); else open();
  });
  sel.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'F4' || (ev.altKey && ev.key === 'ArrowDown')) {
      ev.preventDefault();
      open();
    }
  });

  function open() {
    closePopup();
    const pop = doc.createElement('div');
    pop.className = `vsel vsel--${o.kind}`;
    pop.dir = 'rtl';
    const search = doc.createElement('input');
    if (o.search) {
      search.type = 'search';
      search.className = 'vsel-search';
      search.placeholder = i18n.t('חיפוש…');
      search.setAttribute('aria-label', i18n.t('חיפוש ברשימה'));
      pop.appendChild(search);
    }
    const list = doc.createElement('div');
    list.className = 'vsel-list';
    list.setAttribute('role', 'listbox');
    list.tabIndex = -1;
    pop.appendChild(list);

    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); }
    }, { root: list, rootMargin: '120px' });
    const items = Array.from(sel.options).map((opt) => {
      const it = doc.createElement('div');
      it.className = 'vsel-item';
      it.setAttribute('role', 'option');
      it.dataset.value = opt.value;
      const pic = doc.createElement('div');
      pic.className = 'vsel-pic';
      const name = doc.createElement('div');
      name.className = 'vsel-name';
      name.textContent = opt.textContent;
      it.title = opt.textContent;
      it.appendChild(pic); it.appendChild(name);
      list.appendChild(it);
      io.observe(it);
      return it;
    });

    async function fill(it) {
      const v = it.dataset.value, pic = it.firstChild;
      if (o.kind === 'font') {
        if (!v) return;
        const fam = await o.fontFace(v);
        if (fam) { pic.style.fontFamily = `"${fam}"`; pic.textContent = FONT_SAMPLE; }
        else { pic.classList.add('vsel-pic--none'); pic.textContent = i18n.t('הגופן אינו זמין במחשב זה'); }
        return;
      }
      let src = null;
      try { src = v ? await o.image(v) : null; } catch (e) { src = null; }
      if (!src) { pic.classList.add('vsel-pic--none'); pic.textContent = v && v !== 'none' ? i18n.t('אין תצוגה') : '—'; return; }
      const img = doc.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.src = src;
      pic.appendChild(img);
    }

    let active = null;
    const visible = () => items.filter((it) => !it.hidden);
    const setActive = (it) => {
      if (active) active.classList.remove('is-active');
      active = it || null;
      if (active) { active.classList.add('is-active'); active.scrollIntoView({ block: 'nearest' }); }
    };
    const choose = (it) => {
      if (!it) return;
      close();
      sel.focus();
      if (sel.value === it.dataset.value) return;
      sel.value = it.dataset.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    };
    list.addEventListener('click', (ev) => choose(ev.target.closest('.vsel-item')));
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      for (const it of items) it.hidden = !!q && !it.title.toLowerCase().includes(q);
      setActive(visible()[0]);
    });
    pop.addEventListener('keydown', (ev) => {
      const vis = visible();
      const cols = o.kind === 'font' ? 1 : Math.max(1, Math.round(list.clientWidth / ((vis[0] && vis[0].offsetWidth) || list.clientWidth)));
      const step = { ArrowDown: cols, ArrowUp: -cols, ArrowLeft: cols > 1 ? 1 : 0, ArrowRight: cols > 1 ? -1 : 0, PageDown: 8 * cols, PageUp: -8 * cols }[ev.key];
      if (step && !(cols === 1 && /Left|Right/.test(ev.key))) {
        ev.preventDefault();
        setActive(vis[Math.max(0, Math.min(vis.length - 1, vis.indexOf(active) + step))]);
      } else if (ev.key === 'Enter') { ev.preventDefault(); choose(active); }
      else if (ev.key === 'Escape' || ev.key === 'Tab') { ev.preventDefault(); ev.stopPropagation(); close(); sel.focus(); }
    });

    const away = (ev) => { if (!pop.contains(ev.target) && ev.target !== sel) close(); };
    const onScroll = (ev) => { if (!pop.contains(ev.target)) close(); };
    function close() {
      if (!openPopup || openPopup.close !== close) return;
      openPopup = null;
      io.disconnect();
      pop.remove();
      doc.removeEventListener('mousedown', away, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    }
    openPopup = { sel, close };
    (sel.closest('.app') || doc.body).appendChild(pop);
    // מיקום: מתחת לשדה, או מעליו כשאין מקום
    const r = sel.getBoundingClientRect();
    const width = Math.min(window.innerWidth - 16, Math.max(r.width, o.kind === 'font' ? 320 : 360));
    const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
    const up = below < 260 && above > below;
    pop.style.width = `${width}px`;
    pop.style.maxHeight = `${Math.max(160, Math.min(460, up ? above : below))}px`;
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, r.right - width))}px`;
    if (up) pop.style.bottom = `${window.innerHeight - r.top + 4}px`; else pop.style.top = `${r.bottom + 4}px`;
    doc.addEventListener('mousedown', away, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    setActive(items.find((it) => it.dataset.value === sel.value) || items[0]);
    if (active) { active.setAttribute('aria-selected', 'true'); active.scrollIntoView({ block: 'center' }); }
    (o.search ? search : list).focus({ preventScroll: true });
  }
  return sel;
}

/** האם הדפדפן מצייר את המשפחה בפועל, ולא גופן חלופי: רוחב שונה מול שני גופני בסיס. */
function familyRenders(doc, family) {
  const ctx = doc.createElement('canvas').getContext('2d');
  const w = (f) => { ctx.font = `40px ${f}`; return ctx.measureText('בראשית ברא אלהים Wim').width; };
  return ['serif', 'monospace'].some((g) => w(`"${family}", ${g}`) !== w(g));
}

module.exports = { optHelp, attachVisualSelect, enumPreview, hasEnumPreview, enumLabel, familyRenders };
