// src/ui/extensions-panel.js — סקציית הרחבות מסמך (S11.1-1, §8.3 import/export/share)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * פאנל הרחבות ברמת המסמך (מנותק מ־12 פאנלי הרישום — אלו נכסי מסמך, לא הגדרות מנוע).
 * ייבוא חבילה (JSON) / ייצוא / שיתוף — כולל הצגת שגיאות האימות העבריות של המנוע.
 * אין עימוד אוטומטי משינוי הרחבות (F-06): השינוי מסומן ככבד — ⚡ בלבד.
 */

const { importExtensions, exportExtensions, shareSummary } = require('../../engine/extensions/extensions-io');
// **D-191 (04.12 — אימוץ החלפות הסמלים):** ⬆→import, ⬇→exportAll, 🔗→link,
// 🗑→trash — סמלי SVG מקומיים (שפה אחידה, לא-צבעוניים).
const { createUiIcon } = require('./appearance-manager');

function buildExtensionsPanel(doc, opts) {
  const root = doc.createElement('section');
  root.className = 'extensions-panel';
  root.setAttribute('aria-label', i18n.t('הרחבות מסמך — סגנונות מותאמים, עמודים ותמונות'));

  const title = doc.createElement('h3');
  title.className = 'extensions-title';
  title.textContent = i18n.t('הרחבות מסמך (סגנונות מותאמים · עמודים · תמונות)');
  root.appendChild(title);

  const desc = doc.createElement('p');
  desc.className = 'extensions-desc';
  desc.textContent = i18n.t('חבילת JSON: סגנונות טקסט מותאמים (טריגר, מצב פריסה, מונה, עיטורים מקושרים), עמודים מותאמים ותמונות מוטמעות. שינוי הרחבות דורש ⚡ — אין עימוד אוטומטי.');
  root.appendChild(desc);

  // ---- סרגל פעולות ----
  const bar = doc.createElement('div');
  bar.className = 'extensions-bar';
  const btnImport = doc.createElement('button');
  btnImport.type = 'button'; btnImport.className = 'btn btn--icon-label';
  btnImport.appendChild(createUiIcon(doc, 'import', 14)); btnImport.appendChild(doc.createTextNode(i18n.t(' ייבוא חבילה')));
  btnImport.setAttribute('aria-label', i18n.t('ייבוא חבילת הרחבות מקובץ JSON'));
  btnImport.addEventListener('click', () => opts.onRequestImport && opts.onRequestImport());
  const btnExport = doc.createElement('button');
  btnExport.type = 'button'; btnExport.className = 'btn btn--icon-label';
  btnExport.appendChild(createUiIcon(doc, 'exportAll', 14)); btnExport.appendChild(doc.createTextNode(i18n.t(' ייצוא חבילה')));
  btnExport.setAttribute('aria-label', i18n.t('ייצוא חבילת ההרחבות הפעילה'));
  btnExport.addEventListener('click', () => opts.onExport && opts.onExport());
  const btnShare = doc.createElement('button');
  btnShare.type = 'button'; btnShare.className = 'btn btn--ghost btn--icon-label';
  btnShare.appendChild(createUiIcon(doc, 'link', 14)); btnShare.appendChild(doc.createTextNode(i18n.t(' תקציר לשיתוף')));
  btnShare.setAttribute('aria-label', i18n.t('תקציר קריא של החבילה הפעילה'));
  btnShare.addEventListener('click', () => opts.onShare && opts.onShare());
  const btnClear = doc.createElement('button');
  btnClear.type = 'button'; btnClear.className = 'btn btn--ghost btn--icon-label';
  btnClear.appendChild(createUiIcon(doc, 'trash', 14)); btnClear.appendChild(doc.createTextNode(i18n.t(' נקה הרחבות')));
  btnClear.addEventListener('click', () => setBundle(null, i18n.t('ההרחבות הוסרו. עימוד מחדש דורש ⚡.')));
  bar.appendChild(btnImport); bar.appendChild(btnExport); bar.appendChild(btnShare); bar.appendChild(btnClear);
  root.appendChild(bar);

  // ---- הודעות (הצלחה/שגיאות אימות עבריות) ----
  const msg = doc.createElement('div');
  msg.className = 'extensions-msg';
  msg.setAttribute('role', 'status');
  msg.setAttribute('aria-live', 'polite');
  root.appendChild(msg);

  const errList = doc.createElement('ul');
  errList.className = 'extensions-errors';
  errList.setAttribute('role', 'alert');
  root.appendChild(errList);

  // ---- רשימת סגנונות פעילים ----
  const active = doc.createElement('div');
  active.className = 'extensions-active';
  root.appendChild(active);

  let current = null; // {styles, pages, images} מנורמלים או null

  /** קביעת חבילה פעילה (מייבוא או ניקוי) + עדכון תצוגה + הודעה למאזין. */
  function setBundle(bundle, message, errors) {
    current = bundle;
    // הודעה ראשית
    msg.textContent = message || '';
    msg.classList.toggle('extensions-msg--error', !!(errors && errors.length));
    // שגיאות אימות (עברית, מפורטות)
    errList.textContent = '';
    for (const e of errors || []) {
      const li = doc.createElement('li');
      li.className = 'extensions-error-item';
      li.textContent = e && e.message ? e.message : String(e);
      errList.appendChild(li);
    }
    // רשימת סגנונות פעילים
    active.textContent = '';
    if (bundle) {
      const head = doc.createElement('div');
      head.className = 'extensions-active-head';
      head.textContent = i18n.tF('פעיל: {bundle.styles.length} סגנונות · {bundle.pages.length} עמודים · {bundle.images.length} תמונות', { 'bundle.styles.length': bundle.styles.length, 'bundle.pages.length': bundle.pages.length, 'bundle.images.length': bundle.images.length });
      active.appendChild(head);
      for (const st of bundle.styles) {
        const row = doc.createElement('div');
        row.className = 'extensions-style-row';
        const modeHe = {
          'regular': i18n.t('רגיל'), 'full-width': i18n.t('רוחב מלא'), 'side-note': i18n.t('הערת צד'),
          'footnote': i18n.t('הערת שוליים'), 'endnote': i18n.t('הערת סיום'), 'new-location': i18n.t('מיקום חדש')
        }[st.layoutMode] || st.layoutMode;
        row.textContent = i18n.tF('«{name}» — {mode}{counter}{ornaments}', { name: st.name, mode: modeHe, counter: st.counter && st.counter.enabled ? i18n.t(' · מונה') : '', ornaments: st.linkedOrnaments ? i18n.t(' · עיטורים') : '' });
        active.appendChild(row);
      }
    } else {
      const none = doc.createElement('div');
      none.className = 'extensions-active-head';
      none.textContent = i18n.t('אין הרחבות פעילות.');
      active.appendChild(none);
    }
    opts.onBundleChange && opts.onBundleChange(current);
  }

  /** ייבוא מתוכן קובץ (טקסט JSON) — ההמרה עצמה ב־extensions-io (מקור יחיד). */
  function importFromText(jsonText, fileNameForMessage) {
    const res = importExtensions(jsonText);
    if (res.ok) {
      setBundle(res, i18n.tF('החבילה נטענה{file}: {summary} עימוד מחדש דורש ⚡.', { file: fileNameForMessage ? ` («${fileNameForMessage}»)` : '', summary: res.summary }));
    } else {
      setBundle(null, i18n.tF('הייבוא נכשל — הקובץ לא נטען. {res.summary}', { 'res.summary': res.summary }), res.errors);
    }
    return res.ok;
  }

  /** ייצוא לטקסט JSON (דטרמיניסטי). */
  function exportText() {
    return exportExtensions(current || { styles: [], pages: [], images: [] });
  }

  /** תקציר קריא לשיתוף. */
  function shareText() {
    return shareSummary(current || { styles: [], pages: [], images: [] });
  }

  setBundle(null, '');

  return { root, importFromText, exportText, shareText, setBundle, getBundle: () => current };
}

module.exports = { buildExtensionsPanel };
