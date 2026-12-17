'use strict';
// מפת מתיחות וכמויות. node tension.test.js <תוכנה> <R2> <קורפוס> [כמה ממצאים]
const fs = require('fs'), path = require('path'), assert = require('assert');
const [APP, R2, TXT, MAX = '8'] = process.argv.slice(2);
(async () => {
  const { settings, typeset } = await require('./engine-harness')(APP, R2, {});
  const { createProofRunner, bookTension } = require(path.resolve(APP, 'audit/proof-runner'));
  const text = fs.readFileSync(TXT, 'utf8').replace(/\r\n?/g, '\n');
  const result = typeset(text, settings, {});
  const map = bookTension(result);
  console.log('עמודים', result.pages.length, 'ממצאים', JSON.stringify(map.counts), 'ציון', map.total);
  // מול יומן האירועים של המנוע
  const ev = result.events.events.filter((e) => e.label === 'bottom-align' && e.payload.deltaAfter > 5).map((e) => result.pages[e.payload.page] ? e.payload.page : -1);
  console.log('הפרשי טורים לפי היומן', ev.length, 'לפי המפה', map.pages.filter((p) => p.items.some((x) => x.kind === 'columns' && x.left > 5)).length);
  const runner = createProofRunner({ text, result, settings, env: {}, typeset });
  const kinds = {};
  const items = map.pages.flatMap((p) => p.items).filter((x) => x.kind !== 'sparse' && (process.env.SHORT || x.kind !== 'short')).sort((a, b) => b.weight - a.weight).filter((x, i, a) => x.kind === 'short' || a.findIndex((y) => y.page === x.page) === i).slice(0, +MAX);
  let ok = 0, full = 0;
  for (const it of items) {
    const t0 = Date.now();
    const r = await runner.suggest(it);
    if (r.suggestions.length) ok++;
    for (const s of r.suggestions) kinds[s.kind] = (kinds[s.kind] || 0) + 1;
    console.log(`${it.kind} עמ׳ ${it.page} (${it.px || it.left || ''}) → ${r.reason || ''} ${r.suggestions.map((s) => `${s.kind} ${s.changes ? s.changes.map((x) => x.join('→')).join(', ') : s.from + '-' + s.to} «${s.head}» עמ׳ ${s.page} Δ${s.pagesDelta}`).join(' | ')} [${r.trials} ניסיונות, ${Date.now() - t0}ms]`);
    for (const s of r.suggestions) assert(text.slice(s.start, s.end).replace(/\s+/g, ' ').startsWith(s.head), 'מיקום הפסקה');
    // הוכחה בספר השלם לכמות באמצע הטווח
    if (process.env.FULL && r.suggestions[0]) {
      const s = r.suggestions[0], { trialText } = require(path.resolve(APP, 'audit/edit-amounts'));
      const mid = Math.round((s.from + s.to) / 2), tr = s.kind === 'abbr' ? { text: s.text } : trialText(text.slice(s.start, s.end), s.kind === 'add' ? mid : -mid, 'middle');
      if (tr) { const a = bookTension(typeset(text.slice(0, s.start) + tr.text + text.slice(s.end), settings, {})); const gone = !(a.pages.find((p) => p.page === it.page) || { items: [] }).items.some((x) => x.kind === it.kind && (it.kind !== 'short' || x.text === it.text)); console.log('   בספר השלם:', gone ? 'נפתר' : 'לא נפתר', `ציון ${map.total}→${a.total}`); if (gone) full++; }
    }
  }
  console.log(`הצעה ל-${ok} מתוך ${items.length}${process.env.FULL ? `, אומתו בספר השלם ${full}` : ''}`, JSON.stringify(kinds));
})().catch((e) => { console.error(e); process.exit(1); });
