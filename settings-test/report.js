// report.js <outDir> — הדוח: <outDir>/visual/report.html ו-summary.json, וסיכום קצר לדף הריצה ב-GitHub.
'use strict';
const fs = require('fs'), path = require('path');
const { kindLabel } = require('./fp');
const OUT = process.argv[2], V = path.join(OUT, 'visual');
const E = JSON.parse(fs.readFileSync(path.join(OUT, 'engine.json'), 'utf8'));
const U = fs.existsSync(path.join(OUT, 'ui.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'ui.json'), 'utf8')) : null;
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ICON = { ok: '✔', fail: '✘', unknown: '?' };

const rows = [];
for (const [key, r] of Object.entries(E.settings)) {
  const u = U && U.settings[key];
  let final = r.result, why = r.reason;
  if (u && u.result === 'fail') { final = 'fail'; why = 'בממשק: ' + u.reason + (r.result === 'ok' ? ' (במנוע: ' + r.reason + ')' : ''); }
  else if (r.result === 'unknown' && u && u.result === 'ok') { final = 'ok'; why = u.reason; }
  rows.push({ key, label: r.label, panel: r.panel, def: r.def, final, why, engine: r.result, engineWhy: r.reason, ui: u ? u.result : 'לא נבדק', uiWhy: u ? u.reason : '', img: r.img, uiImg: u && u.img, dependsOn: r.dependsOn, combinedIn: r.combinedIn, kinds: r.kinds || [] });
}
const count = (f) => rows.filter((x) => x.final === f).length;
const sum = { when: E.when, settings: rows.length, ok: count('ok'), fail: count('fail'), unknown: count('unknown'), engineRuns: E.runs, combinedRuns: E.combined.length, combinedSettings: E.combined.reduce((n, c) => n + c.members.length, 0), combinedProblems: E.combined.filter((c) => c.problems && c.problems.length).length, pairs: E.pairs.length, uiChecked: U ? Object.values(U.settings).filter((x) => x.result !== 'skip').length : 0, stableBase: E.stableBase, uiBackToBase: U ? !U.backToBase.length : null };
fs.writeFileSync(path.join(V, 'summary.json'), JSON.stringify({ summary: sum, settings: rows.map((x) => ({ key: x.key, label: x.label, panel: x.panel, result: x.final, reason: x.why, engine: x.engine, ui: x.ui, img: x.img || null, uiImg: x.uiImg || null })) }, null, 1));

const panels = [...new Set(rows.map((x) => x.panel))];
const img = (src, alt) => (src ? `<a href="${esc(src)}" target="_blank"><img loading="lazy" src="${esc(src)}" alt="${esc(alt)}"></a>` : '');
let html = `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>בדיקת לוח ההגדרות</title><style>
body{font-family:Tahoma,Arial,sans-serif;font-size:14px;line-height:1.55;margin:0 auto;max-width:1400px;padding:20px 26px;color:#1d1d1f;text-align:right}
h1{font-size:24px;color:#5a1010;margin:0 0 6px} h2{font-size:19px;margin-top:34px;border-bottom:2px solid #8b1a1a;padding-bottom:4px}
.cards{display:flex;gap:12px;flex-wrap:wrap;margin:14px 0}.card{border:1px solid #ddd;border-radius:6px;padding:10px 16px;min-width:120px}.card b{font-size:24px;display:block}
.ok b{color:#1e7b34}.fail b{color:#b00020}.unknown b{color:#8a6d00}
table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #e1dccf;padding:5px 7px;vertical-align:top}th{background:#f3efe4;position:sticky;top:0}
td.r{font-size:20px;text-align:center;width:34px} tr.fail td{background:#fff3f3} tr.unknown td{background:#fffbea}
td img{max-width:430px;max-height:240px;border:1px solid #ccc;display:block} .k{font-family:Consolas,monospace;font-size:12px;color:#666;direction:ltr;unicode-bidi:embed}
.small{font-size:12px;color:#555} nav a{margin-left:10px}
</style></head><body>
<h1>בדיקת לוח ההגדרות</h1>
<p class="small">${esc(E.when)} · פרק הדוגמה של מדריך המשתמש (${E.base.pages} עמודים) · ${sum.settings} הגדרות</p>
<div class="cards"><div class="card ok"><b>${sum.ok}</b>✔ עובדות</div><div class="card fail"><b>${sum.fail}</b>✘ לא עובדות</div><div class="card unknown"><b>${sum.unknown}</b>? לא ניתן לבדוק בפרק הזה</div>
<div class="card"><b>${E.runs}</b>עימודים במנוע</div><div class="card"><b>${sum.combinedRuns}</b>ריצות משולבות (${sum.combinedSettings} הגדרות)</div><div class="card"><b>${sum.uiChecked}</b>נבדקו דרך הממשק</div></div>
<p><b>איך נבדק.</b> כל הגדרה שונתה לבדה וזוהו הרכיבים בעמודים שהשתנו בגללה (גוף, כל רמת כותרת, הערות, שערים, תוכן, כותרות עליונות, מספרי עמוד, עיטורים). הגדרה שלא שינתה דבר נבדקה שוב כשהגדרה קשורה (מתג או אופן) במצב אחר. הגדרות שנוגעות ברכיבים שונים שונו יחד, ${sum.combinedRuns} ריצות במקום ${sum.combinedSettings}: כל רכיב היה צריך לצאת בדיוק כמו כשההגדרה שלו שונתה לבדה. ${E.pairs.length} זוגות של הגדרות שמשפיעות זו על זו נבדקו בכל צירוף ערכים. לבסוף כל פקד שונה בממשק כמו שמשתמש משנה אותו, נלחץ ⚡, ונבדק שהערך הגיע ושהרכיב הנכון השתנה.</p>
<p><b>בתמונות:</b> מימין ברירת המחדל, משמאל הערך האחר. מסגרת אדומה סביב מה שהשתנה.</p>
<p class="small">בסיס יציב (שתי ריצות זהות): ${E.stableBase ? 'כן' : '<b>לא</b>'} · בממשק: ${U ? U.basePages + ' עמודים; אחרי כל השינויים וההחזרות המצב חזר לבסיס: ' + (U.backToBase.length ? '<b>לא</b> (' + esc(U.backToBase.map(kindLabel).join(', ')) + ')' : 'כן') : 'לא הורץ'}</p>
<nav>${panels.map((p, i) => `<a href="#p${i}">${esc(p)}</a>`).join('')} <a href="#combined">ריצות משולבות</a> <a href="#pairs">זוגות</a></nav>`;
const fails = rows.filter((x) => x.final === 'fail');
if (fails.length) html += `<h2>✘ לא עובדות (${fails.length})</h2><table><tr><th>הגדרה</th><th>מה קרה</th></tr>${fails.map((x) => `<tr class="fail"><td>${esc(x.label)}<div class="k">${esc(x.key)}</div></td><td>${esc(x.why)}</td></tr>`).join('')}</table>`;
panels.forEach((p, i) => {
  const rs = rows.filter((x) => x.panel === p);
  html += `<h2 id="p${i}">${esc(p)} <span class="small">(${rs.filter((x) => x.final === 'ok').length} ✔ · ${rs.filter((x) => x.final === 'fail').length} ✘ · ${rs.filter((x) => x.final === 'unknown').length} ?)</span></h2>
<table><tr><th></th><th>הגדרה</th><th>מה השתנה / למה</th><th>במנוע</th><th>בממשק</th><th>לפני ואחרי</th><th>צילום הממשק</th></tr>`;
  for (const x of rs) html += `<tr class="${x.final}"><td class="r">${ICON[x.final]}</td><td>${esc(x.label)}<div class="k">${esc(x.key)}</div><div class="small">ברירת מחדל: ${esc(x.def)}</div></td><td>${esc(x.why)}${x.combinedIn ? `<div class="small">נבדקה גם בריצה המשולבת ${x.combinedIn}</div>` : ''}</td><td>${ICON[x.engine] || ''}</td><td>${esc(x.ui === 'ok' ? '✔' : x.ui === 'fail' ? '✘' : x.ui === 'same' ? 'אין שינוי' : x.ui)}</td><td>${img(x.img, x.label)}</td><td>${img(x.uiImg, x.label)}</td></tr>`;
  html += '</table>';
});
html += `<h2 id="combined">ריצות משולבות</h2><table><tr><th>#</th><th>ההגדרות שהשתנו יחד</th><th>תוצאה</th><th>תמונה</th></tr>${E.combined.map((c) => `<tr class="${c.problems && c.problems.length ? 'fail' : ''}"><td>${c.n}</td><td>${c.members.map((k) => esc(E.settings[k].label)).join('<br>')}</td><td>${!c.ok ? esc(c.error) : c.problems.length ? c.problems.map((q) => esc(q.name + ': ' + q.why + (q.owner ? ' (' + E.settings[q.owner].label + ')' : ''))).join('<br>') + (c.culprits.length ? '<br><b>מי מפריע:</b> ' + c.culprits.map((q) => esc(E.settings[q.a].label + ' ← ' + E.settings[q.b].label)).join('; ') : '') : '✔ כל רכיב יצא כמו בריצה הבודדת' + (c.preserved ? '' : '; <b>טקסט חסר</b>')}</td><td>${img(c.img, 'ריצה ' + c.n)}</td></tr>`).join('')}</table>`;
html += `<h2 id="pairs">זוגות שמשפיעים זה על זה</h2><table><tr><th>ההגדרות</th><th>צירופים</th><th>תוצאה</th><th>הצירוף האחרון מול הבסיס</th></tr>${E.pairs.map((p) => `<tr class="${p.failed && (p.failed.length || p.lost.length) ? 'fail' : ''}"><td>${(p.labels || p.keys).map(esc).join('<br>')}</td><td>${p.combos || ''}</td><td>${p.missing ? 'חסרה הגדרה' : (p.failed.length ? p.failed.length + ' צירופים נכשלו: ' + esc(p.failed[0].error) + '<br>' : '') + (p.lost.length ? p.lost.length + ' צירופים איבדו טקסט: ' + esc(JSON.stringify(p.lost[0].patch)) + '<br>' : '') + `${p.distinct} תוצאות שונות מתוך ${p.combos} צירופים` + (!p.failed.length && !p.lost.length ? ' ✔' : '')}</td><td>${img(p.img, p.keys.join('+'))}</td></tr>`).join('')}</table>`;
if (U && U.resetChecked) html += `<h2>לחצן האיפוס שליד ההגדרה</h2><table><tr><th>קבוצה</th><th>הגדרה</th><th>תוצאה</th></tr>${Object.entries(U.resetChecked).map(([p, r]) => `<tr class="${r.ok ? '' : 'fail'}"><td>${esc(p)}</td><td>${esc(E.settings[r.key].label)}</td><td>${r.ok ? '✔ חזר לברירת המחדל' : '✘ אחרי איפוס: ' + esc(r.value) + ', ברירת המחדל: ' + esc(r.def)}</td></tr>`).join('')}</table>`;
html += '</body></html>';
fs.writeFileSync(path.join(V, 'report.html'), html);

const md = `## בדיקת לוח ההגדרות\n\n| ✔ עובדות | ✘ לא עובדות | ? לא ניתן לבדוק | עימודים במנוע | ריצות משולבות | נבדקו בממשק |\n|---|---|---|---|---|---|\n| ${sum.ok} | ${sum.fail} | ${sum.unknown} | ${E.runs} | ${sum.combinedRuns} (${sum.combinedSettings} הגדרות) | ${sum.uiChecked} |\n\n` +
  (fails.length ? '### ✘ לא עובדות\n\n' + fails.map((x) => `- **${x.label}** (\`${x.key}\`): ${x.why}`).join('\n') + '\n\n' : '') +
  'התמונות והדוח המלא: ה-artifact בשם `settings-test-visual`, הקובץ `report.html`.\n';
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
fs.writeFileSync(path.join(OUT, 'summary.md'), md);
console.log(JSON.stringify(sum));
