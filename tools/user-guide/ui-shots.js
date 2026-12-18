// ui-shots.js <url> <sample.txt> <outDir> — צילומי הממשק בשביל מדריך המשתמש
'use strict';
const fs = require('fs'), path = require('path');
const [URL, SAMPLE, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const text = fs.readFileSync(SAMPLE, 'utf8').split('\n').filter((l) => !/^#images\//.test(l) && !/^תיבת מידע:/.test(l)).join('\n').replace(/#images\/\S+#\s*/g, '').replace(/~/g, '');

(async () => {
  const B = await require('./cdp')({ width: 1600, height: 1000, port: 9336 });
  const shot = (n, clip) => B.shot(path.join(OUT, n + '.png'), clip);
  const click = (sel, i = 0) => B.eval(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})][${i}]; if (e) e.click(); return !!e; })()`);
  const clickText = (sel, t) => B.eval(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => (x.getAttribute('aria-label') || x.textContent || '').includes(${JSON.stringify(t)})); if (e) e.click(); return !!e; })()`);
  await B.go(URL);
  await B.waitFor("document.querySelectorAll('[role=tab]').length >= 4");
  // טקסט הדוגמה לעורך, ועימוד
  await B.eval(`(() => { const t = document.querySelector('textarea'); t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await clickText('button', 'עדכן ועמד מחדש');
  await B.waitFor("/^[1-9]\\d* עמודים/.test([...document.querySelectorAll('[role=status] *')].map(e=>e.textContent).join(' ').match(/\\d+ עמודים/)?.[0] || '')", 120000);
  await B.sleep(2500);
  await shot('ui-editor');
  // תצוגה כפולה
  await clickText('button', 'תצוגת כפולה'); await B.sleep(1500); await shot('ui-preview-spread'); await clickText('button', 'תצוגת כפולה'); await B.sleep(800);
  // הגדרות
  await click('[role=tab]', 1); await B.sleep(1200); await shot('ui-settings');
  await clickText('.settings-rail-btn', 'טיפוגרפיה'); await B.sleep(1200); await shot('ui-settings-typo');
  await B.eval(`(() => { const h = document.querySelector('.tab-panel.active .field-row[data-key="body-font-size-pt"] .field-help'); if (h) h.click(); return !!h; })()`); await B.sleep(900); await shot('ui-settings-help');
  await B.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await B.sleep(500);
  await clickText('.settings-rail-btn', 'הרחבות מסמך'); await B.sleep(1200); await shot('ui-extensions');
  await clickText('.settings-rail-btn', 'גופנים מקומיים'); await B.sleep(1200); await shot('ui-fonts');
  await clickText('.settings-rail-btn', 'ספריית העיצובים'); await B.sleep(1500); await shot('ui-library');
  // הגהה ובדיקה
  await click('[role=tab]', 2); await B.sleep(2500); await shot('ui-proof');
  await click('[role=tab]', 3); await B.sleep(2500); await shot('ui-testing');
  // מראה
  await click('[role=tab]', 4); await B.sleep(1500); await shot('ui-appearance');
  await B.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await B.sleep(500);
  // ממשק פשוט
  await click('[role=tab]', 1); await B.sleep(800);
  if (await clickText('button', 'פשוט')) { await B.sleep(4000); await shot('ui-simple'); }
  B.close();
  console.log(fs.readdirSync(OUT).join(' '));
})().catch((e) => { console.error(e); process.exit(1); });
