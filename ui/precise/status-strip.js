// src/ui/status-strip.js — פס מצב ואזהרות (S10.1-6: המתנה, שומר־נתק, גופנים, מנוע)
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * **D-186 (04.12 — פירוק השורה העליונה):** פס המצב ירד מהבר העליון והפך
 * לשורה דקה בתחתית חלונית התצוגה (DOM: .preview-pane-wrap > .status-strip).
 * כפתור ⚡ «עדקן ועמד מחדש» אינו חלק מהפס עוד — הוא נבנה כאן (אותו API:
 * bolt/setBlink/getBlink) אך מוצג בשורה המרחפת של התצוגה (preview-bar)
 * ומתווסף אליה דרך buildPreviewTab({retypesetButton}). צ'יפ פרופיל הענף
 * (⚙ מנוע: unified) ועזרת המדיניות (קל/כבד) נמחקו מהממשק כליל.
 * רצועת מצב: מצב מנוע + התקדמות ("עמוד X מתוך Y"), מחוון שינויים
 * ממתינים (קלים/כבדים), כפתור ⏹ ביטול העבודה הפעילה (אודיט תפעולי
 * S1-ה/U-1), צ'יפ מידע ריצה (S1-ה/U-2: hash פריסה/קלט, מזהה ריצה,
 * זמן ריצה — תכנית אב §7.1), שומר נתק־מהרשת, מצב טעינת גופנים.
 * נגישות: aria-live להתקדמות; הכפתורים עם תווית מלאה.
 */

function buildStatusStrip(doc, opts) {
  // **D-191:** סמלי SVG מקומיים במקום אימוג'י — מ-appearance-manager
  // (אותה שפה כמו 34+21 הסמלים; stroke=currentColor, לא-צבעוניים).
  const { createUiIcon } = require('./appearance-manager');
  /** צ'יפ = סמל + span טקסט; העדכונים נוגעים לטקסט-בן בלבד (הסמל קבוע). */
  const mkChip = (cls, iconName, text) => {
    const chip = doc.createElement('span');
    chip.className = 'chip ' + cls;
    if (iconName) chip.appendChild(createUiIcon(doc, iconName, 13));
    const t = doc.createElement('span');
    t.className = 'chip-txt';
    t.textContent = text || '';
    chip.appendChild(t);
    return { chip, txt: t };
  };
  const root = doc.createElement('div');
  root.className = 'status-strip';
  root.setAttribute('role', 'status');

  // ---- מצב מנוע + התקדמות ----
  // **D-191 (04.12 — אימוץ החלפות הסמלים):** כל האימוג'י בפס המצב הוחלפו
  // בסמלי SVG מקומיים (stroke=currentColor — מותאמים למצב כהה/בהיר
  // ולאפשרות 9). צ'יפ = סמל + טקסט; הטקסט מתעדכן בטקסט-בן בלבד — הסמל
  // נשאר (אין ריצוד). מצבי מנוע: פנוי=cpu קווי; עמל=cpu+פעימה; שגיאה=cpu
  // אדום (accent סמנטי בלבד, כהחלטת מלאי-הסמלים).
  const engine = mkChip('chip--engine', 'cpu', i18n.t('מנוע: פנוי'));
  const setEngine = (state, text) => {
    engine.txt.textContent = text;
    engine.chip.dataset.state = state; // CSS: עמל=פעימה; שגיאה=accent אדום
  };

  const progress = doc.createElement('span');
  progress.className = 'chip chip--progress';
  progress.setAttribute('aria-live', 'polite');
  progress.textContent = '';

  // ---- שינויים ממתינים + ⚡ ----
  // **D-191:** ⏳ הוחלף בסמל שעון (clock) — סמל חדש באותה שפת SVG.
  const pending = mkChip('chip--pending', 'clock', i18n.t('אין שינויים ממתינים'));

  // **D-186:** ⚡ אייקון-בלבד; אינו נצמד לפס המצב — הוא מוצג בשורה המרחפת
  // של התצוגה (buildPreviewTab מקבל אותו דרך retypesetButton ב-app-shell).
  const bolt = doc.createElement('button');
  bolt.type = 'button';
  bolt.className = 'btn btn--bolt btn--icon';
  // **D-191:** האימוג'י ⚡ הוחלף בסמל bolt הקווי (currentColor — יורש את
  // צבע הכפתור בכל 3 סגנונות ה-⚡ ובשני מצבי התאורה).
  bolt.appendChild(createUiIcon(doc, 'bolt', 16));
  bolt.setAttribute('aria-label', i18n.t('עדכן ועמד מחדש — נתיב מיידי בלי השהיה'));
  bolt.title = i18n.t('עדכן ועמד מחדש — שינויים כבדים ממתינים; לחיצה מריצה עימוד מלא מיידי (בלי debounce)');
  bolt.addEventListener('click', () => opts.onExplicitRetypeset && opts.onExplicitRetypeset());
  let blinking = false;

  // ---- כפתור ביטול העבודה הפעילה (S1-ה/U-1 — אודיט תפעולי סוכן 1) ----
  // גלוי רק כשהמנוע עמל (setEngineState מסתיר/מציג). הביטול עצמו חי ב-app-shell
  // (engine.cancel — terminate+respawn בדפדפן; סימון+הודעה ב-inline) — כאן רק UI.
  // **D-191:** ⏹ הוחלף בסמל stop הקווי.
  const cancelBtn = doc.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn btn--cancel btn--icon-label';
  cancelBtn.appendChild(createUiIcon(doc, 'stop', 13));
  cancelBtn.appendChild(doc.createTextNode(i18n.t('בטל')));
  cancelBtn.setAttribute('aria-label', i18n.t('ביטול העימוד הפעיל'));
  cancelBtn.title = i18n.t('קטיעת העימוד הרץ — המנוע יופעל מחדש אוטומטית בפעולה הבאה');
  cancelBtn.style.display = 'none';
  cancelBtn.addEventListener('click', () => opts.onCancel && opts.onCancel());

  // ---- שומר נתק־מהרשת ----
  // **D-191:** 🔌 → plug; כבוי/אזהרה → warning (החלפת סמל לפי מצב).
  const offline = mkChip('chip--offline', 'plug', i18n.t('שומר נתק: פעיל'));
  const setOfflineIcon = (active) => {
    const old = offline.chip.querySelector('.ui-ico');
    const ico = createUiIcon(doc, active ? 'plug' : 'warning', 13);
    if (old && old.replaceWith) old.replaceWith(ico); else offline.chip.insertBefore(ico, offline.txt);
  };

  // ---- גופנים ----
  // **D-191:** 🔤 → font (הקיים).
  const fonts = mkChip('chip--fonts', 'font', i18n.t('גופנים: מוכנים'));

  // ---- עמודים ----
  // **D-191:** 📄 → pages (שני עמודים מוסתרים).
  const pages = mkChip('chip--pages', 'pages', i18n.t('0 עמודים'));

  // ---- מידע ריצה (S1-ה/U-2 — תכנית אב §7.1: "כל תוצאת עימוד מציגה hash,
  // סטטוס שימור תוכן, מספר עמודים, זמן ריצה") ----
  // גלוי לאחר כל עימוד שהושלם; הפרטים המלאים (מזהה ריצה, hash קלט/פריסה
  // במלואם, גרסת נכסים) ב-tooltip (title). מתרוקן בניקוי המסמך.
  // **D-191:** 🔒 → hash; 🧬 → model — סמלים קוויים מקומיים.
  const runInfo = doc.createElement('span');
  runInfo.className = 'chip chip--runinfo';
  runInfo.setAttribute('role', 'status');
  runInfo.setAttribute('aria-live', 'polite');
  runInfo.textContent = '';
  /** מרוקן את הצ'יפ ובונה אותו מחדש: סמל hash + hash קצר (+ סמל model +
   *  hash מודל) + יתר החלקים כטקסט. */
  const setRunInfoContent = (parts, modelHash) => {
    runInfo.textContent = '';
    runInfo.appendChild(createUiIcon(doc, 'hash', 13));
    runInfo.appendChild(doc.createTextNode(' ' + parts[0]));
    if (modelHash) {
      runInfo.appendChild(doc.createTextNode(' · '));
      runInfo.appendChild(createUiIcon(doc, 'model', 13));
      runInfo.appendChild(doc.createTextNode(' ' + modelHash));
    }
    for (let i = 1; i < parts.length; i++) {
      runInfo.appendChild(doc.createTextNode(' · ' + parts[i]));
    }
  };

  // ---- **T1.2 (30.11 — Stage G/AC-T5):** מונה אבחוני הקרנה (pmr-*) ----
  // גלוי רק כשיש אבחונים; מתאפס בכל עימוד חדש. הפירוט המלא ב-tooltip.
  // **D-191:** ⚠️ הוחלף בסמל warning הקווי.
  const diag = mkChip('chip--diag', 'warning', '');
  diag.chip.setAttribute('role', 'status');
  diag.chip.setAttribute('aria-live', 'polite');
  diag.chip.style.display = 'none';

  // ---- הודעות חולפות (S11: ייבוא/סירוב פורמט/החלת המלצה — חוק 14 בלי חלונות) ----
  const notice = doc.createElement('span');
  notice.className = 'chip chip--notice';
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  notice.textContent = '';
  let noticeTimer = null;

  // **D-186:** ה-bolt אינו חלק מהפס — app-shell מעביר אותו לשורה המרחפת.
  for (const el of [engine.chip, progress, pending.chip, cancelBtn, offline.chip, fonts.chip, pages.chip, runInfo, diag.chip, notice]) root.appendChild(el);

  return {
    root, bolt, cancelBtn,
    setEngineState(state, info) {
      if (state === 'working') {
        setEngine('working', i18n.t('מנוע: עמל…'));
        progress.textContent = info && info.label ? info.label : '';
        cancelBtn.style.display = ''; // **S1-ה/U-1:** הביטול נגיש רק בזמן עבודה
      } else if (state === 'error') {
        setEngine('error', i18n.t('מנוע: שגיאה'));
        progress.textContent = (info && info.message) || '';
        cancelBtn.style.display = 'none';
      } else {
        setEngine('idle', i18n.t('מנוע: פנוי'));
        progress.textContent = '';
        cancelBtn.style.display = 'none';
      }
    },
    setPending({ light, heavy }) {
      const parts = [];
      if (light) parts.push(i18n.t('קלים (רינדור בקרוב)'));
      if (heavy) parts.push(i18n.t('כבדים — נדרש ⚡'));
      pending.txt.textContent = parts.length ? i18n.tF('שינויים ממתינים: {parts}', { parts: parts.join(' · ') }) : i18n.t('אין שינויים ממתינים');
      this.setBlink(!!heavy);
    },
    setBlink(on) {
      blinking = on;
      bolt.classList.toggle('blink', on);
      bolt.setAttribute('aria-live', on ? 'assertive' : 'off');
    },
    getBlink() { return blinking; },
    setOffline(active) {
      setOfflineIcon(active);
      offline.txt.textContent = active ? i18n.t('שומר נתק: פעיל') : i18n.t('שומר נתק: כבוי');
      offline.chip.classList.toggle('chip--warn', !active);
    },
    setFonts(fstate) {
      if (fstate === 'ready' && fonts.chip.title) return; // דיווח על תחליפים נשאר
      const map = { loading: i18n.t('גופנים: נטענים…'), ready: i18n.t('גופנים: מוכנים'), error: i18n.t('גופנים: שגיאת טעינה') };
      fonts.txt.textContent = map[fstate] || map.ready;
    },
    /** גופנים שאינם מותקנים במחשב, והתחליף של כל אחד (במעטפת). @param {Map<string,string|null>} replaced */
    setFontsReplaced(replaced) {
      if (!replaced.size) return;
      fonts.txt.textContent = i18n.tF('גופנים: {n} הוחלפו', { n: replaced.size });
      fonts.chip.title = i18n.t('גופנים שאינם מותקנים במחשב זה, והתחליף שלהם:') + '\n' + [...replaced].map(([a, b]) => `${a} ← ${b || i18n.t('אין תחליף')}`).join('\n');
      fonts.chip.classList.add('chip--warn');
    },
    setPages(n) { pages.txt.textContent = i18n.tF('{n} עמודים', { n: n }); },
    /** **S1-ה/U-2:** מידע הריצה שהושלמה — hash מקוצר + שימור + עמודים + זמן בצ'יפ;
     * הפרטים המלאים ב-tooltip. אובייקט ריק/בלי layoutHash ⇒ פינוי הצ'יפ. */
    setRunInfo(info) {
      info = info || {};
      if (!info.layoutHash) {
        runInfo.textContent = '';
        runInfo.title = '';
        runInfo.classList.remove('chip--warn');
        return;
      }
      const short = String(info.layoutHash).slice(0, 8);
      // **B-05 (30.11):** חתימת המודל המלאה לצד ה-layoutHash — מכסה גם גאומטריה/
      // גופנים/כותרות/קישורים (להשוואות A/B ו-Node↔דפדפן); null בתוצאות ישנות.
      // **D-191:** 🔒/🧬 הוחלפו בסמלי hash/model הקוויים (setRunInfoContent).
      const mShort = info.modelHash ? String(info.modelHash).slice(0, 8) : '';
      const parts = [short];
      if (info.contentPreserved != null) parts.push(info.contentPreserved ? i18n.t('שימור ✓') : 'שימור ✗');
      if (info.pages != null) parts.push(i18n.tF('{info.pages} עמ׳', { 'info.pages': info.pages }));
      if (info.ms != null && Number.isFinite(info.ms)) {
        parts.push(info.ms < 1000 ? i18n.tF('{ms} מ״ש', { ms: Math.max(1, Math.round(info.ms)) }) : i18n.tF('{s} שנ׳', { s: (info.ms / 1000).toFixed(1) }));
      }
      setRunInfoContent(parts, mShort);
      runInfo.classList.toggle('chip--warn', info.contentPreserved === false);
      const tip = [];
      if (info.jobId) tip.push(i18n.tF('מזהה ריצה: {info.jobId}', { 'info.jobId': info.jobId }));
      tip.push(i18n.tF('hash פריסה: {info.layoutHash}', { 'info.layoutHash': info.layoutHash }));
      if (info.modelHash) tip.push(i18n.tF('hash מודל (B-05): {info.modelHash}', { 'info.modelHash': info.modelHash }));
      if (info.contentHashIn) tip.push(i18n.tF('hash קלט: {info.contentHashIn}', { 'info.contentHashIn': info.contentHashIn }));
      if (info.engineVersion) tip.push(i18n.tF('גרסת נכסים: {info.engineVersion}', { 'info.engineVersion': info.engineVersion }));
      runInfo.title = tip.join('\n');
    },
    /** **T1.2 (30.11):** מונה אבחוני הקרנה גלוי — pmr-* מהעמודים שרוכמו
     * בעימוד הנוכחי (דה-דופליקציה לפי kind+זהות). count=0 ⇒ הצ'יפ מוסתר.
     * detail — סיכום ל-tooltip (סוגים ופירוט מקוצר). */
    setDiagnostics(count, detail) {
      const n = Math.max(0, Number(count) || 0);
      if (!n) { diag.chip.style.display = 'none'; diag.txt.textContent = ''; diag.chip.title = ''; diag.chip.classList.remove('chip--warn'); return; }
      diag.chip.style.display = '';
      diag.txt.textContent = i18n.tF('אבחוני הקרנה: {n}', { n: n });
      diag.chip.title = String(detail || i18n.t('אבחוני pmr-* מהמקרין — ראה דוח בדיקה/ייצוא'));
      diag.chip.classList.add('chip--warn');
    },
    /** הודעה חולפת — סירוב פורמט, החלת המלצה; סיכום ייבוא נשאר יותר, כי יש בו אזהרות. */
    setNotice(text, ms = 8000) {
      notice.textContent = String(text != null ? text : '');
      notice.classList.toggle('chip--notice-on', !!text);
      if (noticeTimer != null) clearTimeout(noticeTimer);
      if (text) noticeTimer = setTimeout(() => { notice.textContent = ''; notice.classList.remove('chip--notice-on'); noticeTimer = null; }, ms);
    }
  };
}

module.exports = { buildStatusStrip };
