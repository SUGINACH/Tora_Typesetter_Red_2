// ui.js <url> <outDir> — אותה בדיקה, דרך הממשק: כל פקד בלוח משתנה כמו שמשתמש משנה אותו (לחיצה, בחירה
// ברשימה, הקלדה), לוחצים ⚡, ובודקים שהערך הגיע להגדרות ושהרכיב הנכון בעמודים השתנה. צריך את engine.json
// מ-engine.js באותה תיקייה (הערך שנבחר, ההורה של הגדרה תלויה, והרכיבים שהמנוע שינה).
// הפלט: <outDir>/ui.json, וצילומי מסך ב-<outDir>/ui/.
'use strict';
const fs = require('fs'), path = require('path');
const { fingerprint, diffKinds, kindLabel } = require('./fp');
const [URL, OUT] = process.argv.slice(2);
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s]`, ...a);
const UG = path.join(__dirname, '..', 'user-guide');
const E = JSON.parse(fs.readFileSync(path.join(OUT, 'engine.json'), 'utf8'));
const SHOTS_PER_PANEL = 3;

(async () => {
  fs.mkdirSync(path.join(OUT, 'ui'), { recursive: true });
  const B = await require(path.join(__dirname, '..', 'tools', 'user-guide', 'cdp'))({ width: 1600, height: 1000, port: 9341 });
  const J = JSON.stringify;
  await B.go(URL);
  if (!(await B.waitFor("!!(window.__toraApp && window.__toraApp.getState && document.querySelectorAll('.field-row[data-key]').length > 100)", 120000))) throw new Error('the app did not load');
  await B.sleep(4000); // ברירות המחדל של העלייה וספריית העיצובים
  const text = fs.readFileSync(path.join(UG, 'sample-chapter.txt'), 'utf8').split('\n').map((l) => l.replace(/#images\/\S+#\s*/g, '')).filter((l) => l.trim() !== '').join('\n');
  const ext = fs.readFileSync(path.join(UG, 'sample-extensions.json'), 'utf8');
  await B.eval(`(async () => { const a = window.__toraApp; a.clearPersistedSettings && a.clearPersistedSettings(); await a.extensions.importFromText(${J(ext)}, 'sample-extensions.json'); a.setText(${J(text)}); return true; })()`);

  const state = () => B.eval('(() => { const s = window.__toraApp.getState(); return { gen: s.gen, heavy: s.heavyDirty, pages: s.pages }; })()');
  async function retypeset() {
    const g0 = (await state()).gen;
    const clicked = await B.eval(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') || '').startsWith('עדכן ועמד מחדש')); if (b) b.click(); return !!b; })()`);
    if (!clicked) await B.eval('window.__toraApp.onExplicitRetypeset()');
    const ok = await B.waitFor(`(() => { const s = window.__toraApp.getState(); return s.gen > ${g0} && !s.heavyDirty; })()`, 90000);
    await B.sleep(150);
    return ok;
  }
  const pageModel = async () => JSON.parse(await B.eval(`JSON.stringify(window.__toraApp.pageModel(), (k, v) => (k === 'lineModel' || k === 'shapedFonts' || k === 'projected' ? undefined : v))`));
  const value = (k) => B.eval(`window.__toraApp.getSettings()[${J(k)}]`);
  const same = (a, b) => String(a) === String(b);
  /** שינוי פקד כמו משתמש. מחזיר null אם הצליח, אחרת סיבה */
  async function setControl(k, v) {
    return B.eval(`(() => {
      const row = document.querySelector('.field-row[data-key=' + ${J(J(k))} + ']');
      if (!row) return 'אין שורה ללחצן בלוח';
      const el = row.querySelector('[data-key=' + ${J(J(k))} + ']');
      if (!el) return 'אין פקד בשורה';
      const v = ${J(v)};
      if (el.type === 'checkbox') { if (el.checked !== (v === true)) el.click(); return null; }
      if (el.tagName === 'SELECT') {
        if (![...el.options].some((o) => o.value === String(v))) return 'הערך ' + v + ' אינו ברשימה שבמסך';
        el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return null;
      }
      el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true })); return null;
    })()`);
  }
  async function showFor(k, panel, page) {
    await B.eval(`(() => {
      const tab = [...document.querySelectorAll('[role=tab]')][1]; if (tab) tab.click();
      const rail = [...document.querySelectorAll('.settings-rail-btn')].find((b) => (b.textContent || b.title || '').includes(${J(panel)})); if (rail) rail.click();
      const row = document.querySelector('.field-row[data-key=' + ${J(J(k))} + ']'); if (row) { const d = row.closest('details'); if (d) d.open = true; row.scrollIntoView({ block: 'center' }); row.style.outline = '3px solid #c0392b'; setTimeout(() => { row.style.outline = ''; }, 4000); }
      const pages = document.querySelectorAll('[aria-label="תצוגה מקדימה של העמודים"] article'); if (pages[${page}]) pages[${page}].scrollIntoView({ block: 'start' });
      return true;
    })()`);
    await B.sleep(900);
  }

  // בסיס
  if (!(await retypeset())) throw new Error('first typeset did not finish');
  const basePm = await pageModel();
  const base = fingerprint(basePm);
  log('base', basePm.pages.length, 'pages');
  // השוואה לעימוד במנוע: אותם רכיבים ואותו מספר עמודים? (הגופנים בדפדפן נמדדים אחרת, ולכן לא נדרשת זהות)
  const out = { when: new Date().toISOString(), url: URL, basePages: basePm.pages.length, engineBasePages: E.base.pages, settings: {} };
  let shotsPerPanel = {}, n = 0;
  const list = Object.values(E.settings);
  for (const r of list) {
    n++;
    const rec = out.settings[r.key] = { key: r.key, panel: r.panel };
    const patch = r.shot ? r.shot.patch : (r.singles && r.singles[0] ? { [r.key]: r.singles[0].v } : null);
    if (!patch) { rec.result = 'skip'; rec.reason = 'אין ערך לבדוק'; continue; }
    const keys = Object.keys(patch), parents = keys.filter((k) => k !== r.key);
    const orig = {}; for (const k of keys) orig[k] = await value(k);
    try {
      let A = base;
      if (parents.length) {
        for (const k of parents) { const why = await setControl(k, patch[k]); if (why) throw new Error('ההורה «' + k + '»: ' + why); }
        await retypeset(); A = fingerprint(await pageModel());
      }
      const why = await setControl(r.key, patch[r.key]);
      if (why) { rec.result = 'fail'; rec.reason = why; }
      else {
        const got = await value(r.key);
        rec.reached = same(got, patch[r.key]);
        if (!rec.reached) { rec.result = 'fail'; rec.reason = 'הפקד שונה, אבל ההגדרה נשארה ' + got + ' (ציפינו ל-' + patch[r.key] + ')'; }
        else {
          if (!(await retypeset())) { rec.result = 'fail'; rec.reason = 'העימוד אחרי השינוי לא הסתיים'; }
          else {
            const pm = await pageModel(), x = fingerprint(pm);
            rec.kinds = diffKinds(A.fp, x.fp);
            const want = r.changed ? (r.kinds || []) : [];
            // הערך נקלט בהגדרה (החיבור מהפקד הוכח), והמנוע הוכיח את ההשפעה; בטקסט של הממשק (בלי תמונות, גופנים חלופיים) המקרה שההגדרה פועלת בו לא נוצר
            if (r.changed && !rec.kinds.length) { rec.result = 'same'; rec.engineOnly = true; rec.reason = 'הערך נקלט מהפקד. במנוע ההגדרה שינתה את ' + want.map(kindLabel).slice(0, 3).join(', ') + '; בטקסט של הממשק (בלי תמונות ובגופנים חלופיים) לא נוצר המקרה שהיא פועלת בו'; }
            else if (r.changed) { rec.result = 'ok'; rec.overlap = rec.kinds.filter((k) => want.includes(k)).length; rec.reason = 'השתנו: ' + rec.kinds.map(kindLabel).slice(0, 4).join('; '); }
            else if (rec.kinds.length) { rec.result = 'ok'; rec.reason = 'בממשק השתנו ' + rec.kinds.map(kindLabel).slice(0, 3).join(', ') + ' (במנוע לא נראה שינוי)'; }
            else { rec.result = 'same'; rec.reason = 'גם דרך הממשק לא נראה שינוי'; }
            // צילום: מהראשונות בכל קבוצה, ומכל כשל
            const pageIx = r.shot && r.shot.kinds && r.shot.kinds[0] && r.shot.kinds[0].at ? r.shot.kinds[0].at.page : 0;
            shotsPerPanel[r.panel] = shotsPerPanel[r.panel] || 0;
            if (rec.result !== 'same' && (shotsPerPanel[r.panel] < SHOTS_PER_PANEL || rec.result === 'fail')) {
              shotsPerPanel[r.panel]++;
              await showFor(r.key, r.panel, pageIx);
              await B.shot(path.join(OUT, 'ui', r.key + '.png'));
              rec.shot = 'ui/' + r.key + '.png';
            }
          }
        }
      }
      // לחצן האיפוס שליד ההגדרה: מחזיר לברירת המחדל של התוכנה (נבדק בראשונה של כל קבוצה)
      if (!out.resetChecked) out.resetChecked = {};
      if (!out.resetChecked[r.panel] && rec.reached) {
        const res = await B.eval(`(() => { const b = document.querySelector('.field-row[data-key=' + ${J(J(r.key))} + '] .field-reset'); if (!b) return { none: true }; b.click(); return { v: window.__toraApp.getSettings()[${J(r.key)}], d: window.__toraApp.store.defaultOf(${J(r.key)}) }; })()`);
        out.resetChecked[r.panel] = { key: r.key, ok: !!res && !res.none && same(res.v, res.d), value: res && res.v, def: res && res.d };
      }
    } catch (e) { rec.result = 'fail'; rec.reason = String(e.message || e).slice(0, 200); }
    // החזרה למצב הקודם, דרך הפקדים
    for (const k of keys.slice().reverse()) {
      if (same(await value(k), orig[k])) continue;
      const why = await setControl(k, orig[k]);
      if (why || !same(await value(k), orig[k])) { await B.eval(`window.__toraApp.store.set(${J(k)}, ${J(orig[k])})`); rec.restoreProblem = why || 'הפקד לא החזיר את הערך'; }
    }
    if (n % 20 === 0) { log(n + '/' + list.length); fs.writeFileSync(path.join(OUT, 'ui.json'), JSON.stringify(out, null, 1)); }
  }
  // בסוף: המצב חזר לבסיס?
  await retypeset();
  out.backToBase = diffKinds(base.fp, fingerprint(await pageModel()).fp);
  out.seconds = Math.round((Date.now() - T0) / 1000);
  fs.writeFileSync(path.join(OUT, 'ui.json'), JSON.stringify(out, null, 1));
  const cnt = {}; for (const r of Object.values(out.settings)) cnt[r.result] = (cnt[r.result] || 0) + 1;
  log('done', JSON.stringify(cnt), 'back to base:', out.backToBase.length ? out.backToBase.join(',') : 'yes');
  B.close();
})().catch((e) => { console.error(e); process.exit(1); });
