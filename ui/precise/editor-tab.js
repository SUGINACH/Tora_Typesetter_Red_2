// src/ui/editor-tab.js — לשונית העורך (REQ-UI-04: הדבקה, מונים, ⏎ לא מיוצא, ייבוא, ניקוי)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * F-01 (שיעור היצוא): סמני שבירת־עמוד ⏎ הם אלמנטים חיצוניים ל־textarea —
 * לעולם לא חלק מהטקסט. getText() מחזיר את תוכן ה־textarea כמו שהוא; הבדיקה
 * מוכיחה שזהה־בתים למקור שהודבק (proof: markers never exported).
 *
 * DOCX: מנוע הייבוא נבנה ב־S11 — הכפתור קיים אך נעול (UI stub guarded, §9.4:
 * בלי חלונות שגיאה אוטומטיים — הודעה עברית ברורה בלבד).
 */

const { toHebrewNumber } = require('../../engine/decoration/folio');
// **D-191 (04.12 — אימוץ החלפות הסמלים):** האימוג'י של סרגל הפעולות הוחלף
// בסמלי SVG מקומיים (שפה אחידה, לא-צבעוניים, stroke=currentColor).
const { createUiIcon } = require('./appearance-manager');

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
  bar.appendChild(btnTxt); bar.appendChild(btnDocx); bar.appendChild(btnDownloadTxt); bar.appendChild(btnImg); bar.appendChild(btnProj); bar.appendChild(btnClear);
  root.appendChild(bar);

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

  // ---- סמני שבירת עמודים (⏎) — תצוגה בלבד, מחוץ לטקסט (F-01) ----
  const markers = doc.createElement('div');
  markers.className = 'editor-markers';
  markers.setAttribute('aria-label', i18n.t('מפת שבירת עמודים'));
  const markersTitle = doc.createElement('div');
  markersTitle.className = 'editor-markers-title';
  markersTitle.textContent = i18n.t('מפת שבירות עמודים (⏎ — לתצוגה בלבד, לעולם לא מיוצא)');
  markers.appendChild(markersTitle);
  const markersList = doc.createElement('ul');
  markersList.className = 'editor-markers-list';
  markers.appendChild(markersList);
  root.appendChild(markers);

  let lastBreaks = [];

  // ---- AC-X7 / T8.6 (30.11): שכבת-על מוטמעת של מיקומי השבירה בתוך הטקסט ----
  // מראה שקופה (אותו גופן/רוחב/ריווח/white-space כמו ה-textarea ⇒ אותן נקודות
  // שבירת-גלישה) + תגי ⏎ ממוקמים ב-Range של מיקום ה-caret של כל שבירה.
  // F-01 מובטח פיזית: pointer-events:none, הטקסט במראה שקוף, ו-getText()
  // מחזיר תמיד את ערך ה-textarea המקורי — הבייטים לעולם אינם משתנים.
  const overlay = doc.createElement('div');
  overlay.className = 'editor-break-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  const overlayInner = doc.createElement('div');
  overlayInner.className = 'editor-break-inner';
  const mirror = doc.createElement('div');
  mirror.className = 'editor-break-mirror';
  const badgeLayer = doc.createElement('div');
  badgeLayer.className = 'editor-break-badges';
  overlayInner.appendChild(mirror);
  overlayInner.appendChild(badgeLayer);
  overlay.appendChild(overlayInner);
  // מסגרת: ה-textarea והשכבה באותו תא גלישה ממוצע (wrap)
  const areaPositioned = (typeof getComputedStyle === 'function')
    ? getComputedStyle(area).position !== 'static'
    : false;
  if (areaPositioned) {
    // ה-textarea כבר ממוקם — השכבה נצמדת אליו ישירות
    area.insertAdjacentElement('afterend', overlay);
  } else {
    // עוטף יחסי חדש סביב ה-textarea; הרוחב נשמר (block)
    const host = doc.createElement('div');
    host.className = 'editor-area-host';
    area.parentElement.replaceChild(host, area);
    host.appendChild(area);
    host.appendChild(overlay);
  }

  /** מדידת מיקום כל שבירה ב-Range של צומת הטקסט של המראה → תגים מוחלטים. */
  function renderBreakOverlay() {
    const text = area.value || '';
    mirror.textContent = text;
    badgeLayer.textContent = '';
    const node = mirror.firstChild;
    if (!node || node.nodeType !== 3 || !text.length) return;
    const base = mirror.getBoundingClientRect();
    for (const b of lastBreaks) {
      if (b == null || b.caret == null) continue;
      const off = Math.max(0, Math.min(Number(b.caret), node.length));
      try {
        const r = doc.createRange();
        r.setStart(node, off); r.setEnd(node, off);
        const rect = r.getBoundingClientRect();
        if (!rect || (rect.top === 0 && rect.left === 0)) continue;
        const badge = doc.createElement('span');
        badge.className = 'brk-badge';
        badge.textContent = '⏎' + toHebrewNumber(b.pageIndex + 1);
        badge.title = i18n.t('שבירת עמוד — מיקום תצוגה בלבד (לא חלק מהטקסט)');
        badge.style.left = Math.round(rect.left - base.left) + 'px';
        badge.style.top = Math.round(rect.top - base.top - 2) + 'px';
        badgeLayer.appendChild(badge);
      } catch (e) { /* מיקום חורג — תג מדולג; המפה הצדדית נותרת */ }
    }
  }

  // סנכרון גלילה — השכבה עוקבת אחרי ה-textarea (בלי להאט: transform בלבד)
  area.addEventListener('scroll', () => {
    overlayInner.style.transform = `translateY(${-area.scrollTop}px)`;
  });
  // שינוי טקסט/רוחב ⇒ התגים פגי-תוקף עד עימוד חדש (אין סימון מטעה)
  area.addEventListener('input', () => { badgeLayer.textContent = ''; });
  let overlayResizeTimer = null;
  const scheduleOverlayRender = () => {
    if (overlayResizeTimer != null) clearTimeout(overlayResizeTimer);
    overlayResizeTimer = setTimeout(() => { overlayResizeTimer = null; renderBreakOverlay(); }, 200);
  };
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(scheduleOverlayRender);
    ro.observe(area);
  } else if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', scheduleOverlayRender);
  }

  /** עדכון מפת השבירות מתוצאת העימוד: [{tokenIndex, pageIndex, firstWord, caret}] */
  function setPageBreaks(breaks) {
    lastBreaks = breaks || [];
    markersList.textContent = '';
    for (const b of lastBreaks) {
      const li = doc.createElement('li');
      li.className = 'marker-item';
      li.dataset.pageIndex = String(b.pageIndex);
      li.textContent = i18n.tF('⏎ → עמוד {page}{word}', { page: toHebrewNumber(b.pageIndex + 1), word: b.firstWord ? ` — «${b.firstWord}»` : '' });
      li.addEventListener('click', () => opts.onJumpToPage && opts.onJumpToPage(b.pageIndex));
      markersList.appendChild(li);
    }
    // AC-X7: השכבה המוטמעת — מיקומי השבירה בתוך הטקסט (פריסה אחרי צבירת ה-DOM)
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(renderBreakOverlay);
    else renderBreakOverlay();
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
  return { root, setText, getText, setPageBreaks, updateCounters, setCaret, selectRange, insertAtCursor, refreshBreakOverlay: scheduleOverlayRender, textarea: area, docxButton: btnDocx, downloadTxtButton: btnDownloadTxt }; // **D-186:** generateFixed/RandomButton הוסרו עם סרגל מסמכי הבדיקה
}

module.exports = { buildEditorTab };
