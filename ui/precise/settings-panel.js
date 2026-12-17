// src/ui/settings-panel.js — פאנל ההגדרות: פאנלים מהרישום (Z2; הספירה דינמית מ-PANELS), אקורדיון, חיפוש, איפוס, תבניות (REQ-UI-01/07)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * נבנה מ־bindings.generated.js בלבד (מקור יחיד — הרישום). DOM-agnostic:
 * מקבל doc דמוי־document (האותו חוזה כמו dom-renderer) ולכן נבדק גם ב־Node.
 *
 * **F-06 (כלל ברזל):** אף מאזין של בקרה לא קורא למנוע. שינוי ⇒ onSettingChanged
 * בלבד; המדיניות (קל/כבד) נקבעת ב־app-shell דרך retypeset-policy. סריקת
 * call-graph (callgraph-scan.js) אוכפת זאת סטטית.
 */

const { BINDINGS, PANELS } = require('./bindings.generated');
// **D-189:** סמלי SVG מקומיים לכפתורי טור הסמלים (דומיין-אגנוסטי — כמו המעטפת)
const { createUiIcon } = require('./appearance-manager');
// **D-192 (04.12 — בקשת משתמש):** רישום הסברי-העזרה (what/body דו-לשוני +
// פירוט אפשרויות enum) — נוצר ע"י tools/gen-ui-help.js מהרישום.
const { HELP } = require('./help-registry');
const { attachVisualSelect, enumPreview, hasEnumPreview, enumLabel, optHelp } = require('./visual-select');

/** **S6.2:** בוררי העיצובים החיים (מיוזרשים ב-refreshValues — כך הבחירה
 * הפעילה אחרי אתחול/טעינת ערכה מוצגת בבוררים גם כשנבנו מוקדם יותר). */
let imudPickerSelects = []; // [{ pick, sel }]

/** גופני בסיס (לפני טעינת הקטלוג) — preserve-missing-value (IMUD port). */
const KNOWN_FONTS = ['Frank Ruhl Libre', 'David HB', 'David', 'Narkisim', 'Nachlieli', 'Alef', 'Rubin'];
let fontCatalogFamilies = null; // **03.11:** קטלוג 439 הפונטים של IMUD (ברגע שנטען)

/** תג סוג ההגדרה לטוליפ (D-192) — עברית/אנגלית לפי השפה הפעילה. */
const TYPE_BADGE = {
  bool: { he: 'מתג פעיל/כבוי', en: 'On/off switch' },
  enum: { he: 'בחירה מרובת אפשרויות', en: 'Multiple-choice' },
  number: { he: 'ערך מספרי', en: 'Numeric value' },
  font: { he: 'בחירת גופן', en: 'Font choice' },
  color: { he: 'בחירת צבע', en: 'Color choice' },
  string: { he: 'טקסט חופשי', en: 'Free text' }
};

/** **D-192:** בניית גוף הטוליפ (עצלה — בהצגה ראשונה) להגדרה אחת.
 * מבנה: כותרת (תווית+תג סוג) ← שורת "מה זה" ← הסבר נרחב ← רשימת
 * אפשרויות enum עם משמעות כ"א (הפעילה מסומנת) ← שורת עובדות
 * (ברירת מחדל / טווח / מזהה פקד). הכל בשפה הפעילה. */
function buildHelpTipContent(doc, b, currentValue) {
  const lang = i18n.getLang();
  const h = (HELP[b.id] && HELP[b.id][lang]) || (HELP[b.id] && HELP[b.id].he) || { what: '', body: '' };
  const tip = doc.createElement('div');
  tip.className = 'help-tip';
  tip.setAttribute('role', 'tooltip');
  const title = doc.createElement('div');
  title.className = 'help-tip-title';
  const tname = doc.createElement('strong');
  tname.textContent = i18n.t(b.labelHe);
  const badge = doc.createElement('span');
  badge.className = 'help-tip-badge';
  const tb = TYPE_BADGE[b.type] || TYPE_BADGE.string;
  badge.textContent = tb[lang] || tb.he;
  title.appendChild(tname); title.appendChild(badge);
  tip.appendChild(title);
  if (h.what) {
    const what = doc.createElement('div');
    what.className = 'help-tip-what';
    what.textContent = h.what;
    tip.appendChild(what);
  }
  if (h.body) {
    const body = doc.createElement('div');
    body.className = 'help-tip-body';
    body.textContent = h.body;
    tip.appendChild(body);
  }
  if (Array.isArray(b.enum) && b.enum.length) {
    const opts = doc.createElement('div');
    opts.className = 'help-tip-opts';
    const optsTitle = doc.createElement('div');
    optsTitle.className = 'help-tip-opts-title';
    optsTitle.textContent = i18n.t('אפשרויות הבחירה:');
    opts.appendChild(optsTitle);
    for (const v of b.enum) {
      const row = doc.createElement('div');
      row.className = 'help-tip-opt' + (String(v) === String(currentValue) ? ' active' : '');
      const val = doc.createElement('code');
      val.textContent = String(v);
      const desc = doc.createElement('span');
      const oh = optHelp(b.id, v);
      desc.textContent = oh ? (oh[lang] || oh.he) : '';
      row.appendChild(val); row.appendChild(desc);
      opts.appendChild(row);
    }
    tip.appendChild(opts);
  }
  const facts = doc.createElement('div');
  facts.className = 'help-tip-facts';
  const defTxt = b.type === 'bool' ? (b.def ? i18n.t('פעיל') : i18n.t('כבוי')) : (b.def === '' ? i18n.t('ריק (ירושה)') : String(b.def));
  facts.textContent = (b.min != null && b.max != null)
    ? i18n.tF('ברירת מחדל: {v} · טווח: {a}–{z} · פקד: {c}', { v: defTxt, a: String(b.min), z: String(b.max), c: b.control })
    : i18n.tF('ברירת מחדל: {v} · פקד: {c}', { v: defTxt, c: b.control });
  tip.appendChild(facts);
  return tip;
}

/** **D-192:** הצמדת כפתור-עזרה (?) לשורת הגדרה — טוליפ עשיר בריחוף/במיקוד.
 * בניית התוכן עצלה (בהצגה ראשונה) — אפס עבודה בבניית הלוח (לקח D-188).
 * DOM-agnostic: הכל דרך addEventListener. */
function attachFieldHelp(doc, row, b, getValue) {
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'field-help';
  btn.appendChild(createUiIcon(doc, 'help', 13));
  btn.setAttribute('aria-label', i18n.tF('עזרה: {label}', { label: i18n.t(b.labelHe) }));
  let tip = null;
  function ensureTip() {
    if (tip) return tip;
    tip = buildHelpTipContent(doc, b, getValue());
    row.appendChild(tip);
    return tip;
  }
  function show() {
    const t = ensureTip();
    if (t.classList) t.classList.add('open');
  }
  function hide() {
    if (tip && tip.classList) tip.classList.remove('open');
  }
  btn.addEventListener('mouseenter', show);
  btn.addEventListener('mouseleave', hide);
  btn.addEventListener('focus', show);
  btn.addEventListener('blur', hide);
  btn.addEventListener('keydown', (ev) => {
    if (ev && ev.key === 'Escape') { hide(); if (btn.blur) try { btn.blur(); } catch (e) { /* shim */ } }
  });
  // מגע: הקשה מחזיקה פתוח עד לחיצה חוזרת/Escape (מגע אין hover)
  btn.addEventListener('click', () => {
    const t = ensureTip();
    const open = t.classList && t.classList.contains('open');
    open ? hide() : show();
  });
  row.appendChild(btn);
  return btn;
}

/** שם של אפשרות ברשימה. labels = שמות של הממשק הפשוט לערכים האלה. */
const optionText = (b, v) => (b.labels && b.labels[v] ? i18n.t(b.labels[v]) : b.enum ? enumLabel(b.id, v) : v || (b.emptyLabel && i18n.t(b.emptyLabel)) || '');

/** הצגת ערך בפקד קיים. ערך שאינו ברשימה (גופן שאינו במחשב הזה) נוסף אליה, כדי שהפקד לא ייראה ריק. */
function showValue(doc, ctl, b, value) {
  if (b.type === 'bool') { ctl.checked = !!value; return; }
  const v = String(value != null ? value : '');
  ctl.value = v;
  if (ctl.tagName !== 'SELECT' || ctl.selectedIndex >= 0) return;
  const o = doc.createElement('option');
  o.setAttribute('value', v);
  o.textContent = optionText(b, v);
  ctl.insertBefore(o, ctl.firstChild);
  ctl.value = v;
}

/** בניית בקרה אחת לפי סוג ההגדרה. מחזיר את אלמנט הבקרה (בלי שורת התווית). @param {()=>*} read הערך שבתוקף */
function buildControl(doc, b, read, onChange, previewFont) {
  let el;
  const value = read();
  if (b.type === 'bool') {
    el = doc.createElement('input');
    el.setAttribute('type', 'checkbox');
    el.checked = !!value;
    el.addEventListener('change', () => onChange(el.checked));
  } else if (b.enum) { // גם מספר עם ערכים קבועים, כמו מספר הטורים
    el = doc.createElement('select');
    for (const opt of b.enum) {
      const o = doc.createElement('option');
      o.setAttribute('value', String(opt));
      o.textContent = optionText(b, String(opt));
      el.appendChild(o);
    }
    showValue(doc, el, b, value);
    el.addEventListener('change', () => onChange(b.type === 'number' ? Number(el.value) : el.value));
    if (hasEnumPreview(b)) attachVisualSelect(doc, el, { kind: 'graphic', image: (v) => enumPreview(b.id, v) });
  } else if (b.type === 'number') {
    el = doc.createElement('input');
    el.setAttribute('type', 'number');
    if (b.min != null) el.setAttribute('min', String(b.min));
    if (b.max != null) el.setAttribute('max', String(b.max));
    if (b.step != null) el.setAttribute('step', String(b.step));
    el.value = String(value);
    el.addEventListener('change', () => {
      // **S6.0 (R8-M3):** שדה מרוקן = ביטול (לא 0! — Number('')===0 שלח
      // 0 למנוע ⇒ גופן-0 = ספר ריק "מוצלח"); ערכים מוצמדים לטווח
      // min/max של ההגדרה (בעבר -5 עבר כמו שהוא).
      if (el.value === '') { el.value = String(read()); return; }
      let n = Number(el.value);
      if (!Number.isFinite(n)) { el.value = String(read()); return; }
      if (b.min != null && n < b.min) { n = b.min; el.value = String(n); }
      if (b.max != null && n > b.max) { n = b.max; el.value = String(n); }
      onChange(n);
    });
  } else if (b.type === 'color') {
    el = doc.createElement('input');
    el.setAttribute('type', 'color');
    el.value = String(value || '#ffffff');
    el.addEventListener('change', () => onChange(el.value));
  } else if (b.type === 'font') {
    // font-picker preserve-missing-value (IMUD port): ערך שאינו ברשימה נשמר כאפשרות.
    // **03.11:** כשקטלוג IMUD נטען — 443 המשפחות המוטמעות בכל בוררי הגופנים.
    // **EXT-14 (05.11):** הקטלוג המורחב (1,315 משפחות המקור) מוצג אף הוא — עם
    // סימון ברור "(קטלוג — לא מוטמע)": בחירתו תדווח במפורש ותיפול לגופן מערכת.
    const raw = fontCatalogFamilies || KNOWN_FONTS;
    const entries = raw.map((f) => (typeof f === 'string' ? { value: f, label: f } : f));
    el = doc.createElement('select');
    let opts = entries;
    // **D-11 (D-119):** הגדרת גופן שברירת המחדל שלה ריקה = ירושה מכוונת. האפשרות
    // הריקה נשארת בבורר תמיד, כדי שאפשר יהיה לחזור לירושה גם אחרי בחירת גופן.
    if (b.def === '') {
      opts = opts.filter((e) => e.value !== '');
      opts.unshift({ value: '', label: '— ירושה (ריק) —' });
    }
    for (const e of opts) {
      const o = doc.createElement('option');
      o.setAttribute('value', e.value);
      o.textContent = e.label || e.value;
      el.appendChild(o);
    }
    showValue(doc, el, b, value);
    el.addEventListener('change', () => onChange(el.value));
    if (previewFont) attachVisualSelect(doc, el, { kind: 'font', search: true, fontFace: previewFont });
  } else { // string / asset / ornament
    el = doc.createElement(b.multiline ? 'textarea' : 'input');
    if (b.multiline) el.setAttribute('rows', '4'); else el.setAttribute('type', 'text');
    el.value = String(value != null ? value : '');
    el.addEventListener('change', () => onChange(el.value));
  }
  el.dataset.key = b.id;
  el.dataset.control = b.control; // מזהה הפקד — חוזה הרישום (three-layer)
  el.setAttribute('aria-label', i18n.t(b.labelHe));
  el.className = 'ctl';
  return el;
}

/**
 * בניית לשונית ההגדרות.
 * @param {object} opts - { getSettings, onSettingChanged(key,value), onResetField(key),
 *   onSaveTemplate(), onLoadTemplate(), onOpenBuilder(), onOpenImports() }
 */
function buildSettingsTab(doc, opts) {
  const getSettings = opts.getSettings;
  const root = doc.createElement('section');
  root.className = 'tab-panel';
  root.setAttribute('role', 'tabpanel');
  root.dataset.tab = 'settings';

  // ---- סרגל עליון: חיפוש + תבניות ----
  // **D-189 (04.12 — בקשת משתמש):** שורה אחת בלבד (בלי מעבר שורה — CSS
  // nowrap); כפתורי «שמור/טען תבנית» — אייקון בלבד + טוליפ (title) + aria-label.
  const bar = doc.createElement('div');
  bar.className = 'settings-bar';
  const search = doc.createElement('input');
  search.setAttribute('type', 'search');
  search.setAttribute('placeholder', i18n.t('חיפוש הגדרה לפי שם עברי, מזהה או פקד…'));
  search.setAttribute('aria-label', i18n.t('חיפוש הגדרות'));
  search.className = 'settings-search';
  const saveBtn = doc.createElement('button');
  // **D-191:** 💾 → save (דיסקטה קווית) — אייקון-בלבד+טוליפ (D-189).
  saveBtn.type = 'button'; saveBtn.className = 'btn btn--ghost btn--icon'; saveBtn.appendChild(createUiIcon(doc, 'save', 15));
  saveBtn.title = i18n.t('שמור תבנית — הורדת כל ההגדרות הנוכחיות כקובץ JSON');
  saveBtn.setAttribute('aria-label', i18n.t('שמור תבנית הגדרות'));
  saveBtn.addEventListener('click', () => opts.onSaveTemplate && opts.onSaveTemplate());
  const loadBtn = doc.createElement('button');
  // **D-191:** 📂 → folderOpen (תיקייה פתוחה) — אייקון-בלבד+טוליפ (D-189).
  loadBtn.type = 'button'; loadBtn.className = 'btn btn--ghost btn--icon'; loadBtn.appendChild(createUiIcon(doc, 'folderOpen', 15));
  loadBtn.title = i18n.t('טען תבנית — פתיחת קובץ JSON של הגדרות שיוצא בעבר');
  loadBtn.setAttribute('aria-label', i18n.t('טען תבנית הגדרות'));
  loadBtn.addEventListener('click', () => opts.onLoadTemplate && opts.onLoadTemplate());
  bar.appendChild(search); bar.appendChild(saveBtn); bar.appendChild(loadBtn);
  root.appendChild(bar);

  // ---- **D-05 (U-9): גופנים מקומיים** — קובץ מהדיסק / גופני מערכת (queryLocalFonts),
  // שמירה ב-IndexedDB בלבד (לעולם לא לרשת), רישום דו-צדדי (מדידה D-119 + FontFace).
  let localFontsSection = null; // **D-189:** קבוצת הגופנים המקומיים לטור הסמלים
  if (opts.localFonts) {
    const lf = doc.createElement('details');
    lf.className = 'acc-panel local-fonts-panel';
    lf.setAttribute('dir', 'rtl');
    const lfHead = doc.createElement('summary');
    lfHead.className = 'acc-header';
    // **D-191:** 📁 הוחלף בסמל folder הקווי לפני הכותרת.
    lfHead.appendChild(createUiIcon(doc, 'folder', 14));
    lfHead.appendChild(doc.createTextNode(i18n.t(' גופנים מקומיים (דיסק / מערכת — נשמרים בדפדפן, לא עולים לרשת)')));
    lf.appendChild(lfHead);
    const lfBody = doc.createElement('div');
    lfBody.className = 'acc-body local-fonts-body';

    // פעולות
    const actions = doc.createElement('div');
    actions.className = 'local-fonts-actions';
    const fileInput = doc.createElement('input');
    fileInput.setAttribute('type', 'file');
    fileInput.setAttribute('accept', '.ttf,.otf');
    fileInput.style.display = 'none';
    const fileBtn = doc.createElement('button');
    // **D-191:** 📁 → folder (סמל+כיתוב).
    fileBtn.type = 'button'; fileBtn.className = 'btn btn--ghost btn--icon-label';
    fileBtn.appendChild(createUiIcon(doc, 'folder', 14));
    fileBtn.appendChild(doc.createTextNode(i18n.t(' בחר קובץ גופן (TTF)…')));
    fileBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (f) { await opts.localFonts.addFromFile(f); renderList(); }
    });
    actions.appendChild(fileBtn); actions.appendChild(fileInput);

    // גופני מערכת — Local Font Access API (בהרשאת המשתמש)
    // **D-194 (04.12 — בקשת משתמש, עדכון):** «לחיצה על טעינת גופנים מקומיים
    // תטען אוטומטית את כל הגופנים» — במקום בורר-אחד-אחד: לחיצה אחת ⇒
    // איתור כל גופני המערכת וקליטתם אוטומטית (משפחה אחת לכל פנים —
    // הפנים הראשון לכל משפחה), עם שורת התקדמות חיה וסיכום בסיום.
    const sysBtn = doc.createElement('button');
    sysBtn.type = 'button'; sysBtn.className = 'btn btn--ghost btn--icon-label';
    sysBtn.appendChild(createUiIcon(doc, 'monitor', 14));
    const sysBtnTxt = doc.createElement('span');
    sysBtnTxt.textContent = i18n.t(' טען את כל גופני המערכת');
    sysBtn.appendChild(sysBtnTxt);
    const sysProgress = doc.createElement('div');
    sysProgress.className = 'local-fonts-progress';
    sysProgress.setAttribute('role', 'status');
    sysProgress.setAttribute('aria-live', 'polite');
    sysBtn.addEventListener('click', async () => {
      if (sysBtn.disabled) return;
      sysBtn.disabled = true;
      sysBtnTxt.textContent = i18n.t(' מאתר וטוען את כל גופני המערכת…');
      sysProgress.textContent = i18n.t('מאתר גופנים מותקנים (בהרשאת הדפדפן)…');
      let r = null;
      try {
        r = await opts.localFonts.addAllSystemFonts((done, total, family) => {
          sysProgress.textContent = i18n.tF('טוען גופנים: {done}/{total} — כעת: {family}', { done: String(done), total: String(total), family: family || '…' });
        });
      } catch (e) { r = null; }
      sysBtn.disabled = false;
      sysBtnTxt.textContent = i18n.t(' טען את כל גופני המערכת');
      if (!r || r.ok !== true) {
        sysProgress.textContent = (r && r.message) || i18n.t('איתור גופני המערכת נכשל.');
        return;
      }
      sysProgress.textContent = i18n.tF('נטענו {added} גופני מערכת (דולגו {skipped} כפולים/קיימים, {failed} נדחו — רישוי/פורמט). הרשימה המלאה בבוררי הגופנים.',
        { added: String(r.added), skipped: String(r.skipped), failed: String(r.failed) });
      renderList();
    });
    if (opts.localFonts.windowsFonts) {
      sysProgress.textContent = i18n.t('הגופנים המותקנים ב-Windows כבר זמינים בכל רשימות הגופנים.');
      actions.appendChild(sysProgress);
    } else if (opts.localFonts.canQuerySystem) {
      actions.appendChild(sysBtn); actions.appendChild(sysProgress);
    }

    // רשימת הגופנים המקומיים
    const listBox = doc.createElement('div');
    listBox.className = 'local-fonts-list';
    function renderList() {
      listBox.innerHTML = '';
      const items = opts.localFonts.list();
      if (!items.length) {
        listBox.appendChild(Object.assign(doc.createElement('div'), {
          className: 'field-note',
          textContent: i18n.t('אין גופנים מקומיים. גופן שייקלט יופיע בכל בוררי הגופנים (בסימון «מקומי»), יימדד במדידת אמת ויוטמע בייצוא ה-PDF.')
        }));
        return;
      }
      for (const it of items) {
        const row = doc.createElement('div');
        row.className = 'local-font-row';
        const name = doc.createElement('span');
        name.textContent = `${it.family}${it.subfamily ? ' ' + it.subfamily : ''}${i18n.tF(' ({kb} ק״ב, fsType {fs})', { kb: (it.sizeBytes / 1024).toFixed(0), fs: it.fsType })}`;
        const del = doc.createElement('button');
        del.type = 'button'; del.className = 'btn btn--icon';
        // **D-191:** ✕ → close (הקיים) — אחידות.
        del.appendChild(createUiIcon(doc, 'close', 13));
        del.title = 'הסר את «' + it.family + '» מהרשימה המקומית';
        del.addEventListener('click', async () => { await opts.localFonts.remove(it.family); renderList(); });
        row.appendChild(name); row.appendChild(del);
        listBox.appendChild(row);
      }
    }
    renderList();

    const lfNote = doc.createElement('div');
    lfNote.className = 'field-note local-fonts-note';
    lfNote.textContent = i18n.t('הגופנים נשמרים ב-IndexedDB של הדפדפן בלבד, שורדים רענון, ולעולם לא נשלחים לרשת. פרויקט ZIP שומר הפניה בשם המשפחה בלבד (לא את הקובץ); ייצוא HTML עצמאי אינו מטמיע גופן מקומי (מגבלה מתועדת).');
    lfBody.appendChild(actions);
    lfBody.appendChild(listBox);
    lfBody.appendChild(lfNote);
    lf.appendChild(lfBody);
    // **D-189 (04.12):** לא נצמד ל-root — יירשם כקבוצה בטור הסמלים (addRailGroup)
    localFontsSection = lf;
  }

  // ---- אקורדיון הפאנלים (מ-PANELS; לא מספר קבוע — S0) ----
  const accordion = doc.createElement('div');
  accordion.className = 'accordion';
  const fieldRows = []; // לסינון חיפוש: {row, label, id, control, panelBody, header}
  // **D-189 (04.12 — בקשת משתמש):** rail (טור סמלים בצד ימין) | accordion | tabs | window
  // (rail — ברירת המחדל ממנהל המראה; מוגדר משם דרך setPanelForm)
  let panelForm = 'accordion';
  const panelSections = []; // סדר המדורים לניווט הכרטיסיות ולפתיחה הבלעדית (D-185)

  const byPanel = new Map();
  for (const b of BINDINGS) {
    if (!byPanel.has(b.panel)) byPanel.set(b.panel, []);
    byPanel.get(b.panel).push(b);
  }

  for (const p of PANELS) {
    const section = doc.createElement('div');
    section.className = 'acc-panel';
    section.dataset.panelKey = p.key;

    const header = doc.createElement('button');
    header.type = 'button';
    header.className = 'acc-header';
    header.setAttribute('aria-expanded', 'false');
    const items = p.kind === 'settings' ? (byPanel.get(p.label) || []) : [];
    const title = doc.createElement('span');
    title.className = 'acc-title';
    title.textContent = i18n.t(p.label) + (items.length ? ' (' + items.length + ')' : '');
    const chev = doc.createElement('span');
    // **D-191:** ▾ → chevron (סמל SVG קווי; מסתובב בפתיחה — CSS קיים).
    chev.className = 'acc-chevron'; chev.appendChild(createUiIcon(doc, 'chevron', 13));
    header.appendChild(title); header.appendChild(chev);

    const body = doc.createElement('div');
    body.className = 'acc-body';
    body.setAttribute('role', 'group');
    body.setAttribute('aria-label', i18n.t(p.label));

    if (p.kind === 'action') {
      // פאנלי־פעולה (Z2): בורר עיצובים (BUILDER) / ייבוא תוספים (IMPORTS)
      // **03.11 (EXT-14):** הבורר פונקציונלי — עיצובי שערים ועיטורים מספריית IMUD
      // + כפתור ברירות המחדל המקוריות (default_settings.json מלא 264 מפתחות).
      const info = doc.createElement('p');
      info.className = 'action-info';
      info.textContent = i18n.t(p.key === 'BUILDER'
        ? 'ספריית הפרויקט המקורי: 32 שערים ראשיים, 27 משנה, 27 אחוריים, 302 עיטורי למעלה-למטה, 302 עיטורי צד, 323 מפרידים וערכות סגנון (תלמוד/פרשנות/קונטרס). הגופנים (427 משפחות מוטמעות) נגישים בבוררי הגופנים בפאנלים "טיפוגרפיה" ו"כותרות 0–7". הבחירה נשמרת כהפניית imud: ומופעלת בעימוד.'
        : 'ייבוא תוספים — עמודים מותאמים, סגנונות טקסט ותמונות (JSON). מנוע ההרחבות המלא נבנה ב־S11; הכניסה נעולה בהתאם.');
      body.appendChild(info);
      if (p.key === 'BUILDER' && opts.imudLibrary) {
        body.appendChild(buildImudPicker(doc, opts));
      } else {
        const act = doc.createElement('button');
        // **D-191:** 🛠 → library; 📦 → zip (סמל+כיתוב).
        act.type = 'button'; act.className = 'btn btn--icon-label';
        act.appendChild(createUiIcon(doc, p.key === 'BUILDER' ? 'library' : 'zip', 14));
        act.appendChild(doc.createTextNode(p.key === 'BUILDER' ? ' פתח את הבונה' : ' פתח את הייבוא'));
        act.disabled = p.key === 'IMPORTS' || p.key === 'BUILDER'; // בורר IMUD חי לעיל; ייבוא — מוזרק חיצונית
        act.setAttribute('aria-label', p.label);
        act.addEventListener('click', () => {
          if (p.key === 'BUILDER' && opts.onOpenBuilder) opts.onOpenBuilder();
          if (p.key === 'IMPORTS' && opts.onOpenImports) opts.onOpenImports();
        });
        body.appendChild(act);
      }
    } else {
      for (const b of items) {
        const settings = getSettings();
        const value = settings[b.id];
        const row = doc.createElement('div');
        row.className = 'field-row';
        row.dataset.key = b.id;
        const lbl = doc.createElement('label');
        lbl.className = 'field-label';
        // **D-193:** התווית מתורגמת בזמן רינדור — הרישום בעברית הוא המפתח
        lbl.textContent = i18n.t(b.labelHe);
        lbl.setAttribute('for', `ctl-${b.control}`);
        const ctl = buildControl(doc, b, () => getSettings()[b.id], (v) => opts.onSettingChanged(b.id, v), opts.previewFont);
        ctl.setAttribute('id', `ctl-${b.control}`);
        const reset = doc.createElement('button');
        reset.type = 'button';
        reset.className = 'btn btn--icon field-reset';
        // **D-191:** ↺ → reset (הקיים) — התו הגולמי הוחלף בסמל SVG.
        reset.appendChild(createUiIcon(doc, 'reset', 13));
        reset.title = i18n.tF('איפוס לברירת המחדל ({v})', { v: b.def === '' ? i18n.t('ריק') : String(b.def) });
        reset.setAttribute('aria-label', i18n.tF('אפס {label} לברירת המחדל', { label: i18n.t(b.labelHe) }));
        reset.addEventListener('click', () => opts.onResetField && opts.onResetField(b.id));
        row.appendChild(lbl); row.appendChild(ctl); row.appendChild(reset);
        // **D-192 (04.12 — בקשת משתמש):** סמל עזרה לכל הגדרה — בריחוף מופיע
        // הסבר נרחב להגדרה ולאפשרויות הבחירה. הפתק שהיה מתחת לשורה הוסר
        // (התוכן עבר לטוליפ בניסוח משתמש-פנים, מקור הנתונים נשאר הרישום).
        attachFieldHelp(doc, row, b, () => {
          const c = row.querySelector('.ctl');
          return c ? (c.type === 'checkbox' ? c.checked : c.value) : value;
        });
        body.appendChild(row);
        fieldRows.push({ row, label: b.labelHe, id: b.id, control: b.control, binding: b, body, header, section });
      }
    }

    header.addEventListener('click', () => {
      // **D-185 (panelForm="tabs"):** מצב כרטיסיות — פתיחה בלעדית: לחיצה על
      // כותרת מדור פותחת אותו וסוגרת את השאר (כותרות המדורים עצמן נשארות
      // גלויות תמיד — שום פאנל לא מוסתר; אין שינוי בחוזה החיפוש/בפקדים).
      if (panelForm === 'tabs') { openPanelExclusive(section); return; }
      const open = section.classList.toggle('open');
      header.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    section.appendChild(header);
    section.appendChild(body);
    accordion.appendChild(section);
    panelSections.push(section);
  }

  // **D-189 (04.12 — בקשת משתמש): טור הסמלים במקום האקורדיון.**
  // מבנה חדש: .settings-shell = [טור צר בצד ימין (.settings-rail) עם סמל
  // לכל קבוצת הגדרות | אזור התוכן (.settings-main)]. לחיצה על סמל בטור ⇒
  // קבוצת ההגדרות שלו מופיעה **פרוסה** (גלויה ופתוחה) באזור התוכן; שאר
  // הקבוצות נסתרות. האקורדיון ההיסטורי נשמר כאפשרות מנהל-המראה בלבד
  // (panelForm=accordion) — ברירת המחדל החל מ-04.12 היא rail, על כל 7 הסטים.
  // סדר הקבוצות (מימין): גופנים מקומיים, 12 מדורי הרישום, מגבלות ידועות,
  // הרחבות מסמך (מוצמדות חיצונית דרך attachRailSection — app-shell).
  // אפס שינוי בחוזה הפקדים: כל 328 הפקדים, .ctl, ctl-*, data-key, חיפוש
  // ופתיחת מדורים — אותם אלמנטים בדיוק, רק המיכל החיצוני השתנה.
  const shell = doc.createElement('div');
  shell.className = 'settings-shell';
  const rail = doc.createElement('nav');
  rail.className = 'settings-rail';
  rail.setAttribute('aria-label', i18n.t('קבוצות ההגדרות — טור סמלים'));
  const railMain = doc.createElement('div');
  railMain.className = 'settings-main';
  shell.appendChild(rail);
  shell.appendChild(railMain);
  root.appendChild(shell);

  const railGroups = []; // {key, label, el, btn}
  const RAIL_ICONS = {
    LOCAL_FONTS: 'font',
    THEMES: 'palette',
    BUILDER: 'library',
    IMPORTS: 'import',
    NOTES: 'notes',
    QUALITY: 'gauge',
    TYPO: 'typography',
    HEADINGS: 'headings',
    ORNAMENTS: 'ornament',
    HEADERS: 'headerTop',
    TOC: 'toc',
    GRID: 'gridPage',
    EXPORT: 'exportAll',
    ADVANCED: 'cpu',
    LIMITS: 'info',
    EXTENSIONS: 'puzzle'
  };
  /** רישום קבוצה בטור: מוצמדת לאזור התוכן + כפתור סמל עם טוליפ ו-aria. */
  function addRailGroup(key, label, el, iconName) {
    if (!el) return null;
    // הצמדה לאזור התוכן רק לאלמנטים שעוד לא בעץ (גופנים/מגבלות/הרחבות);
    // מדורי האקורדיון נשארים בתוכו — הרישום בטור מתייחס אליהם במקום (move=לא).
    if (!el.parentNode) railMain.appendChild(el);
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'settings-rail-btn';
    btn.title = label;
    btn.setAttribute('aria-label', i18n.tF('קבוצת הגדרות: {label}', { label: label }));
    btn.setAttribute('aria-pressed', 'false');
    const ico = createUiIcon(doc, iconName, 17);
    btn.appendChild(ico);
    btn.addEventListener('click', () => setRailActive(key));
    rail.appendChild(btn);
    const g = { key, label, el, btn };
    railGroups.push(g);
    return g;
  }
  /** הפעלת קבוצה אחת בלעדית — היא «פרוסה» (גלויה+פתוחה), השאר נסתרות (CSS). */
  function setRailActive(key) {
    let found = false;
    for (const g of railGroups) {
      const on = g.key === key;
      if (on) found = true;
      g.btn.classList.toggle('active', on);
      g.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      g.el.classList.toggle('rail-active', on);
      if (on) {
        // פריסה: הגוף גלוי (מדור div ⇒ class open; details ⇒ attribute open)
        if (typeof g.el.setAttribute === 'function' && g.el.tagName === 'DETAILS') g.el.setAttribute('open', '');
        else g.el.classList.add('open');
        const h = g.el.querySelector('.acc-header');
        if (h) h.setAttribute('aria-expanded', 'true');
      }
    }
    if (!found && railGroups.length) { setRailActive(railGroups[0].key); return true; }
    shell.removeAttribute('data-rail-search'); // יציאה ממצב חיפוש
    return found;
  }
  if (localFontsSection) addRailGroup('LOCAL_FONTS', i18n.t('גופנים מקומיים (דיסק / מערכת)'), localFontsSection, RAIL_ICONS.LOCAL_FONTS);
  railMain.appendChild(accordion); // סדר המדורים נשמר בתוך האקורדיון
  for (const p of PANELS) {
    const sec = panelSections.find((s) => s.dataset.panelKey === p.key);
    if (!sec) continue;
    // התווית כוללת את מספר הפקדים — כמו כותרת המדור («הערות שוליים וסיום (27)»)
    const titleEl = sec.querySelector('.acc-title');
    addRailGroup(p.key, titleEl && titleEl.textContent ? String(titleEl.textContent).trim() : p.label, sec, RAIL_ICONS[p.key] || 'settings');
  }

  // ---- **D-185 (panelForm):** סרגל כרטיסיות ניווט מהיר למדורי ההגדרות ----
  // נבנה תמיד (מוצג ב-CSS רק במצב data-ui-panel-form="tabs"); לחיצה פותחת
  // את המדור המבוקש בלעדי. אין כאן role=tablist — הלשוניות הראשיות של
  // האפליקציה כבר משתמשות בתפקיד הזה; זהו סרגל ניווט פנימי (toolbar).
  const tabsStrip = doc.createElement('nav');
  tabsStrip.className = 'settings-tabs';
  tabsStrip.setAttribute('aria-label', i18n.t('מדורי ההגדרות — ניווט מהיר'));
  const tabStripBtns = new Map();
  for (const p of PANELS) {
    const tb = doc.createElement('button');
    tb.type = 'button';
    tb.className = 'settings-tab';
    tb.textContent = p.label;
    tb.setAttribute('aria-pressed', 'false');
    tb.addEventListener('click', () => {
      const sec = panelSections.find((s) => s.dataset.panelKey === p.key);
      if (sec) openPanelExclusive(sec, true);
    });
    tabsStrip.appendChild(tb);
    tabStripBtns.set(p.key, tb);
  }
  railMain.insertBefore(tabsStrip, accordion); // **D-189:** בתוך אזור התוכן (מוצג רק במצב tabs)

  /** פתיחת מדור אחד בלעדית + סנכרון סרגל הכרטיסיות (D-185). */
  function openPanelExclusive(target, scrollIntoView) {
    for (const sec of panelSections) {
      const on = sec === target;
      sec.classList.toggle('open', on);
      const h = sec.querySelector('.acc-header');
      if (h) h.setAttribute('aria-expanded', on ? 'true' : 'false');
    }
    for (const [key, tb] of tabStripBtns) {
      const on = target && target.dataset.panelKey === key;
      tb.classList.toggle('active', on);
      tb.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (scrollIntoView && target && typeof target.scrollIntoView === 'function') {
      try { target.scrollIntoView({ block: 'start' }); } catch (e) { /* Node shim */ }
    }
  }

  /** **D-185/D-189:** החלפת צורת הלוח ממנהל המראה (rail | accordion | tabs | window). */
  function setPanelForm(mode) {
    const prev = panelForm;
    panelForm = (mode === 'tabs' || mode === 'window' || mode === 'rail') ? mode : 'accordion';
    if (panelForm === 'rail') {
      // **D-189:** כניסה לטור הסמלים — הקבוצה האחרונה שנבחרה (או הראשונה) פרוסה;
      // סימוני tabs מתנקים; מצב החיפוש מתאפס
      const cur = railGroups.find((g) => g.el.classList.contains('rail-active'));
      setRailActive(cur ? cur.key : (railGroups[0] && railGroups[0].key));
      for (const tb of tabStripBtns.values()) {
        tb.classList.remove('active');
        tb.setAttribute('aria-pressed', 'false');
      }
    } else if (prev === 'rail') {
      // יציאה מטור הסמלים — כל הקבוצות חוזרות לזרימה הרגילה (אקורדיון/כרטיסיות/חלון)
      for (const g of railGroups) {
        g.el.classList.remove('rail-active');
        g.btn.classList.remove('active');
        g.btn.setAttribute('aria-pressed', 'false');
      }
      shell.removeAttribute('data-rail-search');
    }
    if (panelForm === 'tabs' && prev !== 'tabs') {
      // כניסה למצב כרטיסיות: פותחים את המדור הראשון כדי שהמצב ייראה מיידי
      const firstOpen = panelSections.find((s) => s.classList.contains('open')) || panelSections[0];
      if (firstOpen) openPanelExclusive(firstOpen);
    } else if (panelForm !== 'tabs' && prev === 'tabs') {
      // יציאה ממצב כרטיסיות: מנקים את הסימון בסרגל; מצב המדורים נשאר כפי שהוא
      for (const tb of tabStripBtns.values()) {
        tb.classList.remove('active');
        tb.setAttribute('aria-pressed', 'false');
      }
    }
  }

  /** פתיחת קבוצה מבחוץ (מהממשק הפשוט), בכל צורה של הלוח. */
  function openGroup(key) {
    if (panelForm === 'rail') setRailActive(key);
    else openPanelExclusive(panelSections.find((s) => s.dataset.panelKey === key), true);
  }

  /** **D-189:** הצמדת קבוצה חיצונית לטור הסמלים (הרחבות מסמך — מ-app-shell):
   *  האלמנט עובר לאזור התוכן + נוסף סמל בטור. במצב שאינו rail הקבוצה נשארת
   *  בזרימה הרגילה בתחתית אזור התוכן (כמו שהייתה ב-root) — וזמינה לטור מיד
   *  עם המעבר ל-rail. */
  function attachRailSection(el, meta) {
    if (!el) return null;
    const m = meta || {};
    return addRailGroup(m.key || 'EXTENSIONS', m.label || 'קבוצה נוספת', el, m.icon || 'puzzle');
  }

  let panelsDefaultLast = null;
  function applyPanelsDefault() {
    const v = String(getSettings()['ui-panels-default'] || 'collapsed');
    if (v === panelsDefaultLast) return; // לא השתנה — לא נוגעים במצב הידני של המשתמש
    panelsDefaultLast = v;
    const open = v === 'open';
    for (const sec of accordion.querySelectorAll('.acc-panel')) {
      sec.classList.toggle('open', open);
      const h = sec.querySelector('.acc-header');
      if (h) h.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  }

  // **D-10 / X-19:** מצב הפאנלים בעלייה — collapsed (ברירת המחדל, כמו היום:
  // .acc-body{display:none}) או open. מופעל בעלייה וכשהערך משתנה בלבד —
  // ריענון שגרת שינוי הגדרה אינו סוגר פאנלים שהמשתמש פתח בעצמו.
  applyPanelsDefault();

  // ---- חיפוש: לפי תווית עברית / מזהה / פקד; פותח את הפאנלים הרלוונטיים ----
  let searchHits = 0;
  search.addEventListener('input', () => {
    const q = (search.value || '').trim().toLowerCase();
    searchHits = 0;
    const openedPanels = new Set();
    for (const fr of fieldRows) {
      const hit = !q || fr.label.toLowerCase().includes(q) || fr.id.toLowerCase().includes(q) || fr.control.toLowerCase().includes(q);
      fr.row.classList.toggle('hidden', !hit);
      if (hit && q) { searchHits++; openedPanels.add(fr.section); }
    }
    // פתיחת פאנלים עם תוצאות (כשמחפשים); סגירה כשהחיפוש מתרוקן
    for (const sec of Array.from(accordion.children)) {
      const isHit = openedPanels.has(sec);
      if (q) {
        sec.classList.toggle('open', isHit);
        const h = sec.children[0];
        if (h && h.setAttribute) h.setAttribute('aria-expanded', isHit ? 'true' : 'false');
        sec.classList.toggle('dimmed', !isHit);
        sec.classList.toggle('rail-hit', isHit); // **D-189:** מצב חיפוש בטור הסמלים
      } else {
        sec.classList.remove('dimmed');
        sec.classList.remove('rail-hit');
      }
    }
    // **D-189:** בטור הסמלים — חיפוש פעיל מציג את כל המדורים עם התוצאות
    // «פרוסים» (הסתרת השאר ב-CSS דרך data-rail-search); פינוי החיפוש מחזיר
    // את הקבוצה הפעילה. החיפוש עצמו — אותו חוזה בדיוק (שורות hidden + פתיחה).
    if (panelForm === 'rail') {
      if (q) shell.setAttribute('data-rail-search', 'on');
      else shell.removeAttribute('data-rail-search');
    }
  });

  /** ריענון הפקדים אחרי שינוי במאגר. @param {string[]} [keys] רק ההגדרות האלה; בלי רשימה — כולן */
  function refreshValues(keys) {
    const settings = getSettings();
    const only = keys ? new Set(keys) : null;
    applyPanelsDefault(); // **D-10 / X-19:** ערך חדש (למשל שוחזר מהסשן) — יושם פעם אחת
    for (const fr of fieldRows) {
      const ctl = only && !only.has(fr.id) ? null : fr.row.querySelector('.ctl');
      if (ctl) showValue(doc, ctl, fr.binding, settings[fr.id]);
    }
    // **S6.2:** סנכרון בוררי העיצובים — ההפניה הפעילה (imud:<collection>:<id>)
    // מוצגת בבורר המתאים; מזהה לא מוכר (למשל "" = ללא) מחזיר "— ללא —".
    for (const { pick, sel } of imudPickerSelects) {
      if (only && !only.has(pick.setting)) continue;
      const ref = String(settings[pick.setting] || '');
      if (pick.themeSet) { sel.value = themeSetId(sel, ref); continue; }
      const id = ref.startsWith(`imud:${pick.collection}:`) ? ref.split(':')[2] : '';
      const known = Array.from(sel.options).some((o) => o.getAttribute('value') === id);
      sel.value = known ? id : '';
    }
  }

  /** **03.11 (EXT-14):** עדכון קטלוג הפונטים (439 משפחות IMUD) — בוררי הגופנים
   * נבנים מחדש עם הקטלוג המלא, בשימור הערך הנוכחי. */
  function refreshFontCatalog(families) {
    if (!Array.isArray(families) || !families.length) return;
    fontCatalogFamilies = families.slice();
    for (const { row, binding: b } of fieldRows) {
      if (b.type !== 'font') continue;
      const old = row.querySelector('.ctl');
      if (!old) continue;
      const fresh = buildControl(doc, b, () => getSettings()[b.id], (v) => opts.onSettingChanged(b.id, v), opts.previewFont);
      fresh.setAttribute('id', `ctl-${b.control}`);
      old.parentNode.replaceChild(fresh, old);
    }
  }

  // **D-189:** שורת הספירה — באזור התוכן (מתחת למדורים), גלויה בכל הצורות
  railMain.appendChild(Object.assign(doc.createElement('div'), { className: 'settings-count', textContent: i18n.tF('{BINDINGS.length} הגדרות ב־{PANELS.length} פאנלים', { 'BINDINGS.length': BINDINGS.length, 'PANELS.length': PANELS.length }) }));

  // ---- **T8.3 (30.11 — AC-U4):** פאנל מגבלות ידועות — מוצג בממשק לפני כל
  // השמטה/נפילה (מסמך המטרה §8: מגבלה מותרת רק אם מוצגת ומתועדת). מקור
  // הרשימה: ISSUE_REGISTRY (שורות מגבלה מתועדות) — עדכון הרשימה מחייב עדכון
  // הרישום באותו קומיט (כלל הגבולות §0).
  const lim = doc.createElement('details');
  lim.className = 'acc-panel limitations-panel';
  lim.setAttribute('dir', 'rtl');
  const limHead = doc.createElement('summary');
  limHead.className = 'acc-header';
  // **D-191:** ℹ → info (הקיים — כמו בטור הסמלים).
  limHead.appendChild(createUiIcon(doc, 'info', 14));
  limHead.appendChild(doc.createTextNode(i18n.t(' מגבלות ידועות (מוצהרות — שום דבר לא נופל בשקט)')));
  lim.appendChild(limHead);
  const limBody = doc.createElement('div');
  limBody.className = 'acc-body limitations-list';
  const LIMITATIONS = [
    ['גופני CFF/OTF (sfnt OTTO)', 'המדידה והעיצוב (shaping) עובדים; ציור הקווים בתצוגה/HTML והטמעה ב-PDF אינם נתמכים — נפילה מאובחנת גלויה (לא ציור שקוי).'],
    ['גופני WOFF2', 'תצוגה בלבד (FontFace של הדפדפן); המדידה נופלת בשקיפות לטבלה המכוילת.'],
    ['גופנים מקומיים בפרויקט/ב-HTML (D-05)', 'גופן מקומי (TTF, fsType מתיר) נמדד ומוטמע ב-PDF; אך פרויקט ZIP שומר הפניה בשם המשפחה בלבד (לא את הקובץ), וייצוא HTML עצמאי אינו מטמיע אותו. גופן מוגבל (fsType) נדחה בקליטה בהודעה גלויה.'],
    ['סמן הערה ככתב-עילי + סוג/גודל מספר', 'לא מומש בגרסה זו (מספור ההערות נפרד נתמך במלואו — D-02).'],
    ['גרירת תיבות שער בעכבר', 'לא מומשה בגרסה זו; הגיאומטריה נקבעת מערכת הנושא/ההגדרות.'],
    ['תצוגה דו-עמודית (spread)', 'לא מומשה בגרסה זו; התצוגה חד-עמודית עם התאמה לרוחב (A4 מדויק).'],
    ['גלישה דו-צדדית (.bNN) חוצת עמודים', 'שורות ה-band שומרות את תיבותיהן גם בהמשך עמוד; דחיקת ה-band השלם לעמוד הבא — עתידית.'],
    ['תו שאף גופן רשום אינו מכסה', 'מוצג כטקסט גלוי בתצוגה/HTML + ממצא בדוח; בנתיב הטקסט של ה-PDF התו מושמט (מתועד עם ממצא — לא בשקט).'],
    ['תמונות בהערות-צד/סיום', 'מחוץ לתחולת D-107ג — סמן התמונה נשאר טקסט; הערות שוליים תחתונות נתמכות.'],
    ['SVG כתמונת מסמך', 'רקעי SVG של העמוד נתמכים (דרך רסטר); קובץ SVG כתמונה inline אינו נתמך.'],
    ['תמונות DOCX חריגות', 'EMF/תמונות חיצוניות/הערות-וורד — אזהרה מפורשת לפני ההשמטה (לעולם לא השמטה שקטה).']
  ];
  for (const [title, body] of LIMITATIONS) {
    const row = doc.createElement('div');
    row.className = 'limitation-row';
    const t = doc.createElement('strong');
    t.textContent = title + ' — ';
    row.appendChild(t);
    row.appendChild(doc.createTextNode(body));
    limBody.appendChild(row);
  }
  lim.appendChild(limBody);
  // **D-189:** המגבלות — קבוצה בטור הסמלים (מסדר הקבוצות המלא של המשתמש)
  addRailGroup('LIMITS', 'מגבלות ידועות (מוצהרות)', lim, 'info');

  return { root, refreshValues, refreshFontCatalog, searchInput: search, getSearchHits: () => searchHits, setPanelForm, attachRailSection, setRailActive, openGroup, railGroupCount: () => railGroups.length };
}

/** **03.11 (EXT-14):** בורר עיצובי IMUD — שערים/עיטורים/מפרידים + ברירות המקור.
 * בחירה ⇒ רישום העיצוב בשני הצדדים (UI+Worker) ואז onSettingChanged עם ההפניה
 * המלאה. הפעלת מצב תמונה לעיטורים אוטומטית (h2-orn-*=image). */
const setNoOf = (id) => Number((/^ext_(\d+)_/.exec(id) || [])[1] || 0);
const themeSetId = (sel, n) => (Array.from(sel.options).find((o) => o.value && setNoOf(o.value) === Number(n)) || { value: '' }).value;

function buildImudPicker(doc, opts) {
  const wrap = doc.createElement('div');
  wrap.className = 'imud-picker';
  const note = doc.createElement('div');
  note.className = 'action-info';
  note.textContent = i18n.t('טוען את רשימות העיצוב מהספרייה המוטמעת…');
  wrap.appendChild(note);

  const PICKS = [
    { label: 'ערכת שערים (שלושת השערים יחד)', collection: 'shaar-main', setting: 'imud-theme-set', themeSet: true },
    { label: 'שער ראשי', collection: 'shaar-main', setting: 'imud-shaar-main' },
    { label: 'שער משנה', collection: 'shaar-sub', setting: 'imud-shaar-sub' },
    { label: 'שער אחורי', collection: 'shaar-back', setting: 'imud-shaar-back' },
    { label: 'עיטור עליון (H2)', collection: 'orn-ud', setting: 'imud-orn-top', imageMode: 'h2-orn-top' },
    { label: 'עיטור תחתון (H2)', collection: 'orn-ud', setting: 'imud-orn-bottom', imageMode: 'h2-orn-bottom' },
    { label: 'עיטור צדדי', collection: 'orn-lr', setting: 'imud-orn-side' },
    { label: 'עיטור סיום פרק', collection: 'orn-ud', setting: 'imud-chapter-end', imageMode: 'chapter-end-ornament' },
    { label: 'מפריד מעוצב', collection: 'divider', setting: 'imud-divider' }
  ];

  const selects = [];
  imudPickerSelects = selects; // **S6.2:** חשיפה ל-refreshValues (אותו מערך — פריטים מתווספים בהמשך)
  for (const pick of PICKS) {
    const row = doc.createElement('div');
    row.className = 'field-row';
    const lbl = doc.createElement('label');
    lbl.className = 'field-label';
    lbl.textContent = i18n.t(pick.label); // **D-193**
    const sel = doc.createElement('select');
    sel.className = 'ctl';
    sel.setAttribute('aria-label', i18n.t(pick.label));
    sel.appendChild(Object.assign(doc.createElement('option'), { textContent: i18n.t('— ללא —'), value: '' }));
    sel.addEventListener('change', async () => {
      const id = sel.value;
      if (pick.themeSet) { opts.onSettingChanged(pick.setting, setNoOf(id)); return; }
      // ערך ריק של שער הוא העיצוב המובנה של RED, ולכן «ללא» נשמר במפורש
      if (!id) { opts.onSettingChanged(pick.setting, pick.collection.startsWith('shaar') ? 'none' : ''); return; }
      try {
        const ref = await opts.imudLibrary.ensureDesign(pick.collection, id);
        if (!ref) throw new Error('העיצוב לא נמצא בספרייה');
        if (pick.imageMode) opts.onSettingChanged(pick.imageMode, 'image');
        opts.onSettingChanged(pick.setting, ref);
      } catch (e) {
        sel.value = '';
        if (opts.onNotice) opts.onNotice('בחירת העיצוב נכשלה: ' + (e && e.message ? e.message : e));
      }
    });
    attachVisualSelect(doc, sel, {
      kind: pick.collection.startsWith('shaar') ? 'page' : 'graphic', search: true,
      image: (id) => opts.imudLibrary.designImage(pick.collection, id)
    });
    row.appendChild(lbl); row.appendChild(sel);
    wrap.appendChild(row);
    selects.push({ pick, sel });
  }

  // בורר סגנון-ספר מהמקור (setting_sets/) — **EXT-14:** תלמוד/פרשנות/קונטרס,
  // תצורות מלאות (249 מפתחות) שהמקור החליף ביניהן דרך הדרופדאון style-set-select.
  // אותה טבלת disposition כמו ברירות המחדל — אין מסלול מיוחד; ההחלפה מעמדת
  // את ההגדרות וטוענת את הגופנים שהערכה דורשת (onApplyLegacyDefaults — נתיב יחיד).
  const setsWrap = doc.createElement('div');
  setsWrap.className = 'row';
  const setsLbl = doc.createElement('label');
  setsLbl.textContent = i18n.t('סגנון ספר (מהמקור):');
  setsWrap.appendChild(setsLbl);
  const setsSel = doc.createElement('select');
  setsSel.className = 'ctl';
  setsSel.setAttribute('aria-label', i18n.t('בחירת ערכת סגנון ספר מהמקור'));
  setsSel.appendChild(Object.assign(doc.createElement('option'), { textContent: i18n.t('— ברירת המחדל המלאה —'), value: '' }));
  setsSel.addEventListener('change', async () => {
    const name = setsSel.value;
    if (!name) return; // ברירת המחדל המלאה — דרך הכפתור הייעודי למעלה
    try {
      const { settings, report } = await opts.imudLibrary.loadSettingSet(name);
      // **F-07:** ההחלה עשויה להיבטל באישור (הגדרות של המשתמש שיוחלפו) — ההודעה רק אם הוחלה
      const r = opts.onApplyLegacyDefaults ? await opts.onApplyLegacyDefaults(settings) : null;
      if (r && r.applied === false) { setsSel.value = ''; return; }
      if (opts.onNotice) opts.onNotice(i18n.tF('ערכת «{name}» הוחלה — {report.mapped} הגדרות מופו, {report.uiState} ערכי UI נשמרו.', { name: name, 'report.mapped': report.mapped, 'report.uiState': report.uiState }));
    } catch (e) {
      setsSel.value = '';
      if (opts.onNotice) opts.onNotice('טעינת הערכה נכשלה: ' + (e && e.message ? e.message : e));
    }
  });
  setsWrap.appendChild(setsSel);
  wrap.appendChild(setsWrap);

  // כפתור ברירות המחדל המקוריות — ייבוא 264 המפתחות דרך טבלת ה-disposition
  const defaultsBtn = doc.createElement('button');
  // **D-191:** 📖 → book (ספר פתוח קווי).
  defaultsBtn.type = 'button'; defaultsBtn.className = 'btn btn--icon-label';
  defaultsBtn.appendChild(createUiIcon(doc, 'book', 14));
  defaultsBtn.appendChild(doc.createTextNode(i18n.t(' החל ברירות מחדל מקוריות (IMUD)')));
  defaultsBtn.setAttribute('aria-label', i18n.t('החלת ברירות המחדל של הפרויקט המקורי'));
  defaultsBtn.addEventListener('click', async () => {
    try {
      const { settings, report } = await opts.imudLibrary.loadLegacyDefaults();
      const r = opts.onApplyLegacyDefaults ? await opts.onApplyLegacyDefaults(settings) : null; // **F-07**
      if (r && r.applied === false) return;
      if (opts.onNotice) opts.onNotice(i18n.tF('ברירות המקור הוחלו — {report.mapped} הגדרות מופו, {report.merged} אוחדו, {report.removed} במעקב מתועד.', { 'report.mapped': report.mapped, 'report.merged': report.merged, 'report.removed': report.removed }));
    } catch (e) {
      if (opts.onNotice) opts.onNotice('טעינת ברירות המקור נכשלה: ' + (e && e.message ? e.message : e));
    }
  });
  wrap.appendChild(defaultsBtn);

  // טעינת רשימות העיצובים (עצלה — לפי אוסף) + אוכלוס ערכות הסגנון
  // **S6.2:** גם סינכרון הערך הנוכחי מההגדרות — אחרי האתחול (ערכת הנושא
  // של המקור נטענת אוטומטית) הבוררים מציגים את העיצוב הפעיל במקום "— ללא —"
  // (בלי זה המשתמש רואה בורר ריק וסבור שאין אפשרות לבחור עיצובים).
  (async () => {
    try {
      const settingsNow = opts.getSettings ? opts.getSettings() : {};
      // ערכות סגנון-ספר (setting_sets) — אוכלוס הבורר
      try {
        for (const name of opts.imudLibrary.listSettingSets()) {
          setsSel.appendChild(Object.assign(doc.createElement('option'), { textContent: name, value: name }));
        }
      } catch (e) { /* אין ספריית ערכות — הבורר נשאר עם ברירת המחדל */ }
      const byCollection = new Map();
      for (const { pick, sel } of selects) {
        if (!byCollection.has(pick.collection)) {
          byCollection.set(pick.collection, await opts.imudLibrary.listDesigns(pick.collection));
        }
        const items = byCollection.get(pick.collection);
        const shown = pick.themeSet ? items.filter((it, i) => items.findIndex((x) => setNoOf(x.id) === setNoOf(it.id)) === i) : items;
        for (const it of shown) {
          const o = doc.createElement('option');
          o.setAttribute('value', it.id);
          o.textContent = pick.themeSet ? it.name.replace(/\s*\(\d+\)$/, '') : it.name;
          sel.appendChild(o);
        }
        // **S6.2:** הצגת הערך הפעיל — ההגדרה מחזיקה הפניה מלאה imud:<collection>:<id>
        const activeRef = String(settingsNow[pick.setting] || '');
        const activeId = activeRef.startsWith(`imud:${pick.collection}:`) ? activeRef.split(':')[2] : '';
        if (pick.themeSet) { sel.value = themeSetId(sel, activeRef); continue; }
        if (activeId && items.some((it) => it.id === activeId)) sel.value = activeId;
      }
      note.textContent = i18n.tF('{selects.length} בוררי עיצוב מהספרייה המוטמעת.', { 'selects.length': selects.length });
    } catch (e) {
      note.textContent = 'ספריית העיצובים לא נטענה: ' + (e && e.message ? e.message : e);
    }
  })();

  return wrap;
}

module.exports = { buildSettingsTab, buildControl, showValue, BINDINGS, PANELS };
