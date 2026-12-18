// inventory.js <url> <out.json> — רשימת כל הלשוניות, הלחצנים והפקדים של הממשק המדויק, כפי שהם במסך.
'use strict';
const fs = require('fs');
const [URL, OUT] = process.argv.slice(2);
(async () => {
  const B = await require('./cdp')({ width: 1500, height: 950, port: 9334 });
  await B.go(URL);
  await B.waitFor("document.querySelectorAll('[role=tab]').length >= 4");
  const data = await B.eval(`(async () => {
    const txt = (e) => (e ? (e.getAttribute('aria-label') || e.title || e.textContent || '').replace(/\\s+/g, ' ').trim() : '');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const tabs = [...document.querySelectorAll('[role=tab]')];
    const out = { tabs: [] };
    for (const t of tabs) {
      t.click(); await sleep(900);
      const panel = document.querySelector('.tab-panel.active') || document.querySelector('[role=tabpanel]:not([hidden])');
      const entry = { name: t.textContent.trim(), title: t.title || t.getAttribute('aria-label') || '', buttons: [], fields: [], headings: [] };
      if (panel) {
        panel.querySelectorAll('h1,h2,h3,h4,legend,.acc-title,.settings-tab,.settings-rail-btn').forEach((h) => entry.headings.push({ cls: h.className.split(' ')[0] || h.tagName, text: txt(h) }));
        panel.querySelectorAll('button:not(.field-help):not(.field-reset):not(.acc-header), input[type=file]').forEach((b) => { const s = txt(b); if (s) entry.buttons.push({ text: (b.textContent || '').replace(/\\s+/g, ' ').trim(), label: s, tip: b.title || '' }); });
        panel.querySelectorAll('.field-row').forEach((r) => {
          const ctl = r.querySelector('.ctl');
          const acc = r.closest('.acc-panel');
          const opts = ctl && ctl.tagName === 'SELECT' ? [...ctl.options].map((o) => ({ v: o.value, t: o.textContent.trim() })) : null;
          entry.fields.push({ key: r.dataset.key, label: txt(r.querySelector('.field-label')), section: acc ? txt(acc.querySelector('.acc-title')) : '', kind: ctl ? (ctl.tagName === 'SELECT' ? 'select' : ctl.type || ctl.tagName) : '', min: ctl && ctl.min, max: ctl && ctl.max, opts, note: txt(r.querySelector('.field-note')) });
        });
      }
      out.tabs.push(entry);
    }
    return out;
  })()`);
  fs.writeFileSync(OUT, JSON.stringify(data, null, 1));
  console.log(data.tabs.map((t) => t.name + ': ' + t.buttons.length + ' לחצנים, ' + t.fields.length + ' הגדרות, ' + t.headings.length + ' כותרות').join('\n'));
  B.close();
})().catch((e) => { console.error(e); process.exit(1); });
