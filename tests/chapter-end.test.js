'use strict';
// עיטור סוף פרק: בתוך העמוד, בלי חפיפה, ובלי עיטור כשאין מקום. node chapter-end.test.js <תוכנה> <R2> <קורפוס> [overrides]
const fs = require('fs');
const [APP, R2, TXT, OV] = process.argv.slice(2);
(async () => {
  const { settings, typeset } = await require('./engine-harness')(APP, R2, {});
  const s = { ...settings, 'chapter-end-ornament': 'scroll', ...(OV ? JSON.parse(OV) : {}) };
  const r = typeset(fs.readFileSync(TXT, 'utf8').replace(/\r\n?/g, '\n'), s, {});
  let n = 0, bad = 0, minAbove = 1e9, minBelow = 1e9, minH = 1e9;
  for (const p of r.pageModel.pages) for (const o of p.decorations.filter((d) => d.kind === 'chapter-end-ornament')) {
    n++;
    const near = p.lines.filter((l) => l.words && l.words.length && l.x < o.x + o.w && l.x + l.w > o.x);
    const up = near.filter((l) => l.y + l.h / 2 <= o.y + o.h / 2), dn = near.filter((l) => l.y + l.h / 2 > o.y + o.h / 2);
    const above = o.y - Math.max(0, ...up.map((l) => l.y + l.h)), below = Math.min(p.geometry.height || 1e9, ...dn.map((l) => l.y)) - (o.y + o.h);
    minAbove = Math.min(minAbove, above); minBelow = Math.min(minBelow, below); minH = Math.min(minH, o.h);
    if (above < -0.5 || below < -0.5) { bad++; if (bad < 8) console.log('עמ׳', p.index, p.type, { y: o.y, h: o.h, above, below }); }
  }
  console.log(`עיטורים ${n}, חופפים ${bad}, רווח מזערי מעל ${minAbove.toFixed(1)} מתחת ${minBelow.toFixed(1)}, גובה מזערי ${minH}`);
  process.exitCode = bad ? 1 : 0;
})();
// דף בלי עיטור חייב להיות מלא: השטח שנותר קטן מגובה העיטור והרווח שמעליו
(async () => {
  const { settings, typeset } = await require('./engine-harness')(APP, R2, {});
  const s = { ...settings, 'chapter-end-ornament': 'scroll' };
  const r = typeset(fs.readFileSync(TXT, 'utf8').replace(/\r\n?/g, '\n'), s, {});
  const P = r.pages, M = r.pageModel.pages, out = [];
  P.forEach((p, i) => {
    if (!(i === P.length - 1 || P[i + 1].chapterOpening || /^shaar-sub|blank/.test(P[i + 1].type)) || !p.columns || /shaar|toc|blank/.test(p.type)) return;
    if ((p.decorations || []).some((d) => d.kind === 'chapter-end-ornament')) return;
    const bot = Math.max(...M[i].lines.filter((l) => l.area === 'column' && l.words.length).map((l) => l.y + l.h));
    out.push(`${i}:${Math.round(p.template.contentBox.bottom - (p.fnReservedHeightPx || 0) - bot)}`);
  });
  console.log(`בלי עיטור: ${out.length} — פיקסלים פנויים: ${out.join(' ')}`);
})();
