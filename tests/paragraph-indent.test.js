'use strict';
// הזחת שורה ראשונה, והעיטור בשער הראשי. node paragraph-indent.test.js <תוכנה> <R2> <קורפוס>
const fs = require('fs'), assert = require('assert');
const [APP, R2, TXT] = process.argv.slice(2);
(async () => {
  const harness = require('./engine-harness');
  const { settings, typeset } = await harness(APP, R2, {});
  const text = fs.readFileSync(TXT, 'utf8').replace(/\r\n?/g, '\n');
  const em = settings['body-font-size-pt'] * 96 / 72;
  const s = { ...settings, 'first-word-mode': 'indent', 'first-line-indent-em': 1.5 };
  const r = typeset(text, s, {});
  assert.strictEqual(r.contentPreserved, true);
  const seen = new Set(); let firsts = 0, rest = 0, bad = 0, noWin = 0;
  for (const p of r.pageModel.pages) for (const l of p.lines) {
    if (l.area !== 'column' || l.kind !== 'paragraph' || !l.words.length || p.type === 'preface') continue;
    const col = p.geometry.columns ? p.geometry.columns[l.colIndex != null ? l.colIndex : l.col] : null;
    const first = !seen.has(l.sourceTokenId); seen.add(l.sourceTokenId);
    if (l.windowWords) noWin++;
    const right = Math.max(...l.words.map((w) => w.x + w.w));
    const full = l.x + l.w;
    if (!l.isLast && Math.abs(right - full) > 1.5) bad++; // שורה אחרונה ממורכזת
    if (first) { firsts++; if (!l.window || Math.abs(l.windowW - 1.5 * em) > 0.1) bad++; } else { rest++; if (l.window) bad++; }
  }
  console.log(`הזחה: ${firsts} שורות פותחות, ${rest} שורות המשך, חריגים ${bad}, חלונות ${noWin}, ${r.pageModel.pages.length} עמ׳`);
  const orn = (t) => { const pg = typeset(t, settings, {}).pageModel.pages[0]; const d = pg.decorations.find((x) => x.kind === 'shaar-ornament'); return { y: d.y, rows: new Set(pg.lines.filter((l) => l.words.length).map((l) => l.y)).size, bottoms: pg.lines.map((l) => [Math.round(l.y), Math.round(l.y + l.h)]).join(' ') }; };
  const body = '\n\nכותרת 1 - פרק\n' + 'מילה '.repeat(60);
  const a = orn('שם הספר - מקום בינה\nנושא - קצר\nנושא מפורט - תיאור\nשם המחבר - פלוני' + body);
  const b = orn('שם הספר - מקום בינה\nנושא - ' + 'נושא ארוך שנשבר לכמה שורות '.repeat(5) + '\nנושא מפורט - תיאור\nשם המחבר - פלוני' + body);
  const c = orn('שם הספר - ' + 'שם ספר ארוך מאוד '.repeat(5) + '\nנושא - קצר\nנושא מפורט - תיאור\nשם המחבר - פלוני' + body);
  console.log(a, b, c);
  assert.strictEqual(a.y, 346); assert(b.y > 346 && c.y > 346); assert.strictEqual(bad, 0);
})();
