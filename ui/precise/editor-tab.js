// src/ui/editor-tab.js — לשונית העורך (REQ-UI-04: הדבקה, מונים, ⏎ לא מיוצא, ייבוא, ניקוי)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * F-01 (שיעור היצוא): מפרידי העמודים הם אלמנטים חיצוניים ל־textarea —
 * לעולם לא חלק מהטקסט. getText() מחזיר את תוכן ה־textarea כמו שהוא; הבדיקה
 * מוכיחה שזהה־בתים למקור שהודבק (proof: markers never exported).
 *
 * DOCX: מנוע הייבוא נבנה ב־S11 — הכפתור קיים אך נעול (UI stub guarded, §9.4:
 * בלי חלונות שגיאה אוטומטיים — הודעה עברית ברורה בלבד).
 */

// **D-191 (04.12 — אימוץ החלפות הסמלים):** האימוג'י של סרגל הפעולות הוחלף
// בסמלי SVG מקומיים (שפה אחידה, לא-צבעוניים, stroke=currentColor).
const { createUiIcon } = require('./appearance-manager');
const { buildRefPicker } = require('./ref-picker');
const { buildSummariesPanel } = require('./summaries-panel');

function buildEditorTab(doc, opts) {
  const root = doc.createElement('section');
  root.className = 'tab-panel';
  root.setAttribute('role', 'tabpanel');
  root.dataset.tab = 'editor';

  // **D-186 (04.12 — בקשת משתמש):** סרגל מסמכי הבדיקה (🧪 קבוע / 🎲 רנדומלי /
  // 📚 הקובץ הגדול) הוסר מהממשק כליל. הפונקציות נותרו ב-app-shell — מסמך
  // הבדיקה הקבוע עדיין נטען בעלייה כש-editor-startup=sample (browser-entry),
  // ונתיב onDocumentAction('open') לא נפגע.

  // ---- אזור ההדבקה ----
  const area = doc.createElement('textarea');
  area.className = 'editor-area';
  area.setAttribute('aria-label', i18n.t('אזור הדבקת טקסט פשוט'));
  area.setAttribute('placeholder', i18n.t('הדבק כאן טקסט פשוט… (כותרת N - טקסט, [הערות בסוגריים], הערת סיום - טקסט)'));
  root.appendChild(area);

  // ---- סרגל פעולות ----
  const bar = doc.createElement('div');
  bar.className = 'editor-bar';
  // **D-186:** כפתורי הפעולות — אייקון בלבד; הכיתוב עבר לטוליפ (title) ול-aria-label.
  const btnTxt = doc.createElement('button');
  btnTxt.type = 'button'; btnTxt.className = 'btn btn--icon'; btnTxt.appendChild(createUiIcon(doc, 'textFile', 16)); // **D-191:** 📄 → textFile
  btnTxt.title = i18n.t('ייבוא TXT — פתיחת קובץ טקסט לעורך');
  btnTxt.setAttribute('aria-label', i18n.t('ייבוא קובץ טקסט'));
  btnTxt.addEventListener('click', () => opts.onImportTxt && opts.onImportTxt());
  const btnDocx = doc.createElement('button');
  btnDocx.type = 'button'; btnDocx.className = 'btn btn--icon'; btnDocx.appendChild(createUiIcon(doc, 'docx', 16)); // **D-191:** 📝 → docx
  btnDocx.setAttribute('aria-label', i18n.t('ייבוא מסמך וורד'));
  btnDocx.title = i18n.t('ייבוא DOCX: כותרות וורד → כותרות המנוע; הערות וורד → הערות סוגריים; פסקאות → טקסט');
  btnDocx.addEventListener('click', () => opts.onImportDocx && opts.onImportDocx()); // **S11:** נפתח — המנוע נבנה
  // **M6.1 (13.12 — בקשת משתמש):** הורדת הטקסט כקובץ TXT — הטקסט כפי שהוא
  // בעורך, כולל כל התחיליות שנוספו בייבוא Word (כותרת N, הערות סוגריים וכו').
  const btnDownloadTxt = doc.createElement('button');
  btnDownloadTxt.type = 'button'; btnDownloadTxt.className = 'btn btn--icon';
  btnDownloadTxt.appendChild(createUiIcon(doc, 'exportAll', 16));
  btnDownloadTxt.title = i18n.t('הורד את הטקסט כקובץ TXT — הטקסט כפי שהוא בעורך, כולל התחיליות שנוספו בייבוא Word');
  btnDownloadTxt.setAttribute('aria-label', i18n.t('הורדת הטקסט כקובץ TXT'));
  btnDownloadTxt.addEventListener('click', () => opts.onDownloadTxt && opts.onDownloadTxt());
  // **D-121 (הכרעה #5 — יכולת הוספת תמונות למסמך):** כפתור בחירת תמונה
  // (PNG/JPG/JPEG). F-06: הכפתור קורא ל-callback בלבד; הלוגיקה — קריאת
  // הבתים, נתיב בטוח, רישום נכס והזרקת התחביר `#images/<name>.c50#` — ב-app-shell.
  const btnImg = doc.createElement('button');
  btnImg.type = 'button'; btnImg.className = 'btn btn--icon'; btnImg.appendChild(createUiIcon(doc, 'image', 16)); // **D-191:** 🖼 → image
  btnImg.title = i18n.t('הוסף תמונה — הוספת תמונה למסמך (PNG/JPG) במקום הסמן: ממורכזת ברוחב 50% מרוחב הטור. תחביר ידני: #images/שם.r80# (צד ימין, 80%), .l/.c/.r = שמאל/מרכז/ימין');
  btnImg.setAttribute('aria-label', i18n.t('הוספת תמונה למסמך'));
  const fileImg = doc.createElement('input');
  fileImg.type = 'file'; fileImg.accept = 'image/png,image/jpeg';
  fileImg.style.display = 'none';
  fileImg.addEventListener('change', () => {
    const f = fileImg.files && fileImg.files[0] ? fileImg.files[0] : null;
    if (f && opts.onRequestImageImport) opts.onRequestImageImport(f);
    fileImg.value = ''; // איפוס — בחירת אותו קובץ שוב תירשם שוב
  });
  btnImg.addEventListener('click', () => fileImg.click());
  btnImg.appendChild(fileImg);
  const btnRef = doc.createElement('button');
  btnRef.type = 'button'; btnRef.className = 'btn btn--icon'; btnRef.appendChild(createUiIcon(doc, 'link', 16));
  btnRef.title = i18n.t('הוספת הפניה — «לקמן סימן לז» או «לעיל עמוד קכג»: בוחרים כותרת, והמספר נקבע בעימוד');
  btnRef.setAttribute('aria-label', i18n.t('הוספת הפניה'));
  const picker = buildRefPicker(doc, { getText: () => area.value || '', insert: (s) => insertInline(s) });
  btnRef.addEventListener('click', () => { if (summaries) summaries.close(); picker.toggle(); });
  const summaries = opts.summaries ? buildSummariesPanel(doc, { getText: () => area.value || '', ...opts.summaries }) : null;
  const btnSum = doc.createElement('button');
  btnSum.type = 'button'; btnSum.className = 'btn btn--icon'; btnSum.appendChild(createUiIcon(doc, 'book', 16));
  btnSum.title = i18n.t('תקצירים לתוכן — תקציר קצר לכל סימן, שמודפס בתוכן העניינים המורחב');
  btnSum.setAttribute('aria-label', i18n.t('תקצירים לתוכן'));
  btnSum.addEventListener('click', () => { picker.close(); if (summaries) summaries.toggle(); });
  // **29.11 (השלמת D-121 — §7.4.1):** פתיחת פרויקט ZIP — חבילה מלאה
  // (מסמך+הגדרות+הרחבות+ערכה+תמונות המסמך). F-06: הכפתור קורא callback
  // בלבד; בחירת הקובץ ב-boot, הפענוח ב-Worker וההחלה ב-app-shell.
  const btnProj = doc.createElement('button');
  btnProj.type = 'button'; btnProj.className = 'btn btn--icon'; btnProj.appendChild(createUiIcon(doc, 'zip', 16)); // **D-191:** 📦 → zip (קיים)
  btnProj.title = i18n.t('פתח פרויקט — פתיחת חבילת ZIP שיוצאה מהאפליקציה: משוחזרים המסמך, ההגדרות, ההרחבות, הערכה ותמונות המסמך');
  btnProj.setAttribute('aria-label', i18n.t('פתיחת פרויקט ZIP'));
  btnProj.addEventListener('click', () => opts.onImportProject && opts.onImportProject());
  const btnClear = doc.createElement('button');
  btnClear.type = 'button'; btnClear.className = 'btn btn--ghost btn--icon'; btnClear.appendChild(createUiIcon(doc, 'trash', 16)); // **D-191:** 🗑 → trash
  btnClear.title = i18n.t('נקה — ניקוי העורך');
  btnClear.setAttribute('aria-label', i18n.t('ניקוי העורך'));
  btnClear.addEventListener('click', () => opts.onClearDocument && opts.onClearDocument());
  bar.appendChild(btnTxt); bar.appendChild(btnDocx); bar.appendChild(btnDownloadTxt); bar.appendChild(btnImg); bar.appendChild(btnRef); if (summaries) bar.appendChild(btnSum); bar.appendChild(btnProj); bar.appendChild(btnClear);
  root.appendChild(bar);
  root.appendChild(picker.root);
  if (summaries) root.appendChild(summaries.root);

  // ---- מונים (תווים/מילים/שורות/פסקאות) — חי ----
  const counters = doc.createElement('div');
  counters.className = 'editor-counters';
  counters.setAttribute('aria-live', 'polite');
  root.appendChild(counters);

  function updateCounters() {
    const t = area.value || '';
    const words = t.split(/\s+/).filter(Boolean).length;
    const lines = t === '' ? 0 : t.split('\n').length;
    const paras = t.split(/\n\s*\n/).filter(p => p.trim() !== '').length;
    counters.textContent = i18n.tF('תווים: {t.length} · מילים: {words} · שורות: {lines} · פסקאות: {paras}', { 't.length': t.length, words: words, lines: lines, paras: paras });
  }

  // ---- מפרידי עמודים — תצוגה בלבד, מחוץ לטקסט (F-01) ----
  const markers = doc.createElement('div');
  markers.className = 'editor-markers';
  markers.setAttribute('aria-label', i18n.t('מפת שבירת עמודים'));
  const markersTitle = doc.createElement('div');
  markersTitle.className = 'editor-markers-title';
  markersTitle.textContent = i18n.t('מפת העמודים (לתצוגה בלבד, לא חלק מהטקסט)');
  markers.appendChild(markersTitle);
  const markersList = doc.createElement('ul');
  markersList.className = 'editor-markers-list';
  markers.appendChild(markersList);
  root.appendChild(markers);

  // שכבה שקופה מעל ה-textarea. המיקום נמדד במראה באותה טיפוגרפיה ובאותו רוחב:
  // כל פרק הוא גוש נפרד, כל המדידות בקריאה אחת, והמראה מתרוקנת מיד אחריה.
  // אחרי עריכה נמדד רק הפרק שהשתנה, והפרקים שאחריו זזים כיחידה אחת.
  const host = doc.createElement('div');
  host.className = 'editor-area-host';
  const parent = area.parentNode || root;
  if (parent.replaceChild) parent.replaceChild(host, area);
  host.appendChild(area);
  const overlay = doc.createElement('div');
  overlay.className = 'editor-break-overlay';
  const overlayInner = doc.createElement('div');
  overlayInner.className = 'editor-break-inner';
  overlay.appendChild(overlayInner);
  host.appendChild(overlay);

  let segments = [];  // [{start, end, marks:[{caret, pageIndex, label}]}]
  let groups = [];    // לכל פרק: {el, height}
  let measuredWidth = 0;

  /** מדידת הפרקים from..to: גובה כל פרק ומיקום המילה שפותחת כל עמוד. */
  function measure(from, to) {
    const text = area.value || '';
    const mirror = doc.createElement('div');
    mirror.className = 'editor-break-mirror';
    mirror.style.width = `${area.clientWidth}px`;
    const blocks = [];
    for (let k = from; k <= to; k++) {
      const seg = segments[k];
      const end = segments[k + 1] ? segments[k + 1].start : text.length;
      let pos = k === 0 ? 0 : seg.start;
      const block = doc.createElement('div');
      const words = [];
      for (const m of seg.marks) {
        const at = Math.max(pos, Math.min(m.caret, end));
        if (at > pos) block.appendChild(doc.createTextNode(text.slice(pos, at)));
        const w = /^\S*/.exec(text.slice(at, Math.min(end, at + 80)))[0] || text.slice(at, Math.min(end, at + 1));
        const span = doc.createElement('span');
        span.textContent = w;
        block.appendChild(span);
        words.push(span);
        pos = at + w.length;
      }
      if (end > pos) block.appendChild(doc.createTextNode(text.slice(pos, end)));
      mirror.appendChild(block);
      blocks.push({ block, words });
    }
    overlayInner.appendChild(mirror);
    const left = mirror.getBoundingClientRect().left;
    const out = blocks.map(({ block, words }) => {
      const b = block.getBoundingClientRect();
      return {
        height: b.height,
        at: words.map((w) => {
          const r = w.getClientRects()[0];
          return r ? { x: r.right - left, top: r.top - b.top, h: r.height } : null;
        })
      };
    });
    const cs = getComputedStyle(mirror);
    const lh = parseFloat(cs.lineHeight) || 0, pad = parseFloat(cs.paddingRight) || 0, width = mirror.clientWidth;
    mirror.remove();
    return { out, lh, startX: width - pad - 2 };
  }

  function drawGroup(k, m, lh, startX) {
    const el = doc.createElement('div');
    el.className = 'page-sep-group';
    m.at.forEach((p, i) => {
      if (!p) return;
      const top = Math.round(p.top - (lh - p.h) / 2); // ראש השורה, לא ראש הגופן
      const mid = p.x < startX; // העמוד מתחלף באמצע שורה: הקו יורד במדרגה לפני המילה
      const a = doc.createElement('div');
      a.className = 'page-sep';
      a.style.top = `${top}px`;
      if (mid) {
        a.style.width = `${Math.round(p.x + 2)}px`;
        a.style.height = `${Math.round(lh)}px`;
        a.classList.add('page-sep--step');
        const b = doc.createElement('div');
        b.className = 'page-sep page-sep--rest';
        b.style.top = `${top + Math.round(lh)}px`;
        b.style.left = `${Math.round(p.x + 2)}px`;
        el.appendChild(b);
      }
      el.appendChild(a);
      const tag = doc.createElement('button');
      tag.type = 'button';
      tag.className = 'page-sep-tag';
      tag.tabIndex = -1;
      tag.style.top = `${top}px`;
      tag.textContent = segments[k].marks[i].label;
      const mark = () => segments[k] && segments[k].marks[i]; // אחרי עריכה האינדקס זז
      tag.addEventListener('mouseenter', () => {
        const x = mark();
        if (x) tag.title = i18n.tF('כאן מתחיל עמוד {label} (עמוד {page} בקובץ). לחיצה: מעבר לעמוד', { label: x.label, page: x.pageIndex + 1 });
      });
      tag.addEventListener('mousedown', (ev) => ev.preventDefault()); // הסמן נשאר במקומו
      tag.addEventListener('click', () => { const x = mark(); if (x && opts.onJumpToPage) opts.onJumpToPage(x.pageIndex); });
      el.appendChild(tag);
    });
    return el;
  }

  let sliceTimer = null;
  const SLICE_CHARS = 40000; // מנת מדידה אחת — ספר ארוך נמדד במנות בלי להקפיא את הממשק

  function renderSeparators(changed) {
    if (!area.clientWidth || typeof getComputedStyle !== 'function') return; // לשונית מוסתרת — ResizeObserver יחזור לכאן
    const partial = changed && groups.length === segments.length && measuredWidth === area.clientWidth;
    if (sliceTimer != null) { clearTimeout(sliceTimer); sliceTimer = null; }
    if (!partial) { for (const g of groups) g.el.remove(); groups = []; }
    overlayInner.style.left = `${area.clientLeft}px`; // פס הגלילה בצד שמאל
    overlayInner.style.width = `${area.clientWidth}px`;
    measuredWidth = area.clientWidth;
    syncScroll();
    if (partial) { drawRange(changed.from, changed.to); return; }
    const step = () => {
      sliceTimer = null;
      const from = groups.length;
      if (from >= segments.length) return;
      let to = from;
      while (to + 1 < segments.length && segments[to + 1].end - segments[from].start < SLICE_CHARS) to++;
      drawRange(from, to);
      if (to + 1 < segments.length) sliceTimer = setTimeout(step, 0);
    };
    step();
  }

  function drawRange(from, to) {
    const { out, lh, startX } = measure(from, to);
    for (let k = from; k <= to; k++) {
      const el = drawGroup(k, out[k - from], lh, startX);
      if (groups[k]) groups[k].el.replaceWith(el); else overlayInner.appendChild(el);
      groups[k] = { el, height: out[k - from].height };
    }
    let y = from ? groups[from - 1].top + groups[from - 1].height : parseFloat(getComputedStyle(area).paddingTop) || 0;
    for (let k = from; k < groups.length; k++) {
      groups[k].top = y;
      groups[k].el.style.top = `${y}px`;
      y += groups[k].height;
    }
  }

  function syncScroll() { overlayInner.style.transform = `translateY(${-area.scrollTop}px)`; }
  area.addEventListener('scroll', syncScroll);
  let overlayTimer = null;
  const scheduleOverlayRender = () => {
    if (overlayTimer != null) clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => { overlayTimer = null; renderSeparators(null); }, 200);
  };
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => { if (area.clientWidth && area.clientWidth !== measuredWidth) scheduleOverlayRender(); }).observe(area);
  } else if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', scheduleOverlayRender);
  }

  /**
   * מפרידי העמודים: [{start, end, marks:[{caret, pageIndex, label}]}] לפי פרקים.
   * changed = {from,to} כשרק הפרקים האלה השתנו; moving = הזזה תוך כדי הקלדה (בלי רענון הרשימה).
   */
  function setPageMarks(next, changed, moving) {
    segments = next || [];
    renderSeparators(changed || null);
    if (moving) return;
    markersList.textContent = '';
    const text = area.value || '';
    const frag = doc.createDocumentFragment ? doc.createDocumentFragment() : markersList;
    for (const seg of segments) {
      for (const m of seg.marks) {
        const li = doc.createElement('li');
        li.className = 'marker-item';
        li.dataset.pageIndex = String(m.pageIndex);
        const first = text.slice(m.caret, m.caret + 60).replace(/^\s*כותרת\s*\d(\s+מספר\s+\d+)?\s*[-–—]\s*/, '').split(/\s+/).slice(0, 3).join(' ');
        li.textContent = i18n.tF('עמוד {page}{word}', { page: m.label, word: first ? ` — «${first}»` : '' });
        li.addEventListener('click', () => opts.onJumpToPage && opts.onJumpToPage(m.pageIndex));
        frag.appendChild(li);
      }
    }
    if (frag !== markersList) markersList.appendChild(frag);
  }

  // ---- אירועי טקסט ----
  // הקלדה ⇒ סימון המתנה בלבד (⚡ יהבהב) — אין עימוד אוטומטי (F-06).
  area.addEventListener('input', () => {
    updateCounters();
    opts.onTextChange && opts.onTextChange(area.value);
  });
  // הדבקה = פעולת מסמך מפורשת ⇒ נתיב מיידי (REQ-UI-03: progress מוצג)
  area.addEventListener('paste', (ev) => {
    const data = ev && ev.clipboardData && typeof ev.clipboardData.getData === 'function'
      ? ev.clipboardData.getData('text/plain')
      : (ev && ev.text != null ? ev.text : null);
    // **S5.2 (11):** הדבקה ריקה (רווחים בלבד) עברה את השומה data != null ומחקה
    // את המסמך כולו ללא אישור. פעולת ניקוי מכוונת קיימת (🗑) — הדבקה ריקה אינה נכשלת בשקט.
    if (data != null && String(data).trim() !== '') {
      if (ev && ev.preventDefault) ev.preventDefault();
      opts.onDocumentAction && opts.onDocumentAction('paste', String(data));
    }
  });
  // מעקב סמן — כיוון א׳ של הסנכרון (REQ-UI-05)
  const fireCaret = () => opts.onCaretMove && opts.onCaretMove(area.selectionStart != null ? area.selectionStart : 0);
  area.addEventListener('click', fireCaret);
  area.addEventListener('keyup', fireCaret);
  area.addEventListener('select', fireCaret);

  /** כיוון ב׳ של הסנכרון: מיקום הסמן מהעמוד שנלחץ (בלי החלפת טאב) */
  function setCaret(charIndex) {
    if (area.setSelectionRange) area.setSelectionRange(charIndex, charIndex);
    else area.selectionStart = area.selectionEnd = charIndex;
    fireCaret();
  }

  /** סימון קטע בעורך וגלילה אליו (מצב הגהה). הדפדפן אינו גולל textarea אל בחירה
   *  שנקבעה בקוד, ולכן גובה הטקסט שלפניה נמדד במראה באותה טיפוגרפיה ובאותו רוחב. */
  function selectRange(start, end) {
    if (area.focus) area.focus();
    if (area.setSelectionRange) area.setSelectionRange(start, end);
    if (area.clientWidth && area.parentNode) {
      const probe = doc.createElement('div');
      probe.className = 'editor-break-mirror';
      probe.style.cssText = `position:absolute;visibility:hidden;top:0;width:${area.clientWidth}px;height:auto;`;
      probe.textContent = area.value.slice(0, start) + '\u2060';
      area.parentNode.appendChild(probe);
      const y = probe.offsetHeight;
      probe.remove();
      area.scrollTop = Math.max(0, y - area.clientHeight / 2);
    }
    fireCaret();
  }

  function setText(text) {
    area.value = String(text != null ? text : '');
    updateCounters();
  }
  function getText() { return area.value; } // מקור נקי — סמנים אינם חלק ממנו (F-01)

  /** הכנסת סימון באמצע שורה, עם רווח משני צדדיו לפי הצורך. בחירה קיימת אינה נמחקת. */
  function insertInline(s) {
    const v = area.value || '';
    let at = Number.isFinite(area.selectionEnd) ? area.selectionEnd : v.length;
    if (at > 0 && /\S/.test(v[at - 1])) while (at < v.length && /[א-ת"'״׳]/.test(v[at])) at++; // לא באמצע מילה
    const body = (at > 0 && !/[\s([]/.test(v[at - 1]) ? ' ' : '') + s + (at < v.length && !/[\s.,:;)\]]/.test(v[at]) ? ' ' : '');
    area.value = v.slice(0, at) + body + v.slice(at);
    const caret = at + body.length;
    if (area.focus) area.focus();
    area.setSelectionRange(caret, caret);
    updateCounters();
    opts.onTextChange && opts.onTextChange(area.value);
    fireCaret();
  }

  /** **D-121 (הכרעה #5):** הזרקת טקסט במקום הסמן (תמונות) — בסוף אם אין סמן.
   *  מדלג על בחירה קיימת (החלפה תמורת הוספה) ומקפיץ את הסמן אחרי הטקסט
   *  המוזרק; מדליק את אירועי הטקסט (onTextChange) — העורך נשאר מקור-אמת. */
  function insertAtCursor(insertText) {
    const t = String(insertText == null ? '' : insertText);
    if (!t) return;
    const start = Number.isFinite(area.selectionStart) ? area.selectionStart : (area.value || '').length;
    const end = Number.isFinite(area.selectionEnd) ? area.selectionEnd : start;
    const before = (area.value || '').slice(0, start);
    const after = (area.value || '').slice(end);
    // הזרקה בשורה משלה כשהסמן באמצע שורה — מקום בטוח לתחביר התמונה
    const needsNlBefore = before !== '' && !/\n$/.test(before);
    const body = (needsNlBefore ? '\n' : '') + t + '\n';
    area.value = before + body + after;
    const caret = (before + body).length;
    try { area.setSelectionRange(caret, caret); } catch (e) { area.selectionStart = area.selectionEnd = caret; }
    updateCounters();
    opts.onTextChange && opts.onTextChange(area.value);
    fireCaret();
  }

  setText('');
  return { root, countersRow: counters, setText, getText, setPageMarks, updateCounters, setCaret, selectRange, insertAtCursor, refreshBreakOverlay: scheduleOverlayRender, textarea: area, docxButton: btnDocx, downloadTxtButton: btnDownloadTxt }; // **D-186:** generateFixed/RandomButton הוסרו עם סרגל מסמכי הבדיקה
}

module.exports = { buildEditorTab };
