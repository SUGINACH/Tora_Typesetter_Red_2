'use strict';
// סנכרון המפרידים: הטקסט שבין שני מפרידים חייב להיות הטקסט שמודפס באותו עמוד.
// node page-sync.test.js <תוכנה> <R2> <קורפוס.txt>
const path = require('path'), fs = require('fs');
const [APP, R2, TXT, OV = '{}'] = process.argv.slice(2);
(async () => {
  const { settings, typeset } = await require('./engine-harness')(APP, R2, JSON.parse(OV));
  const M = require(path.resolve(APP, 'ui/precise/chapter-map'));
  const text = fs.readFileSync(TXT, 'utf8').replace(/\r\n?/g, '\n');
  const full = typeset(text, settings, {});
  const { spans } = M.chapterSpans(text);
  const from = spans[0].start, body = text.slice(from), pages = full.pageModel.pages;
  const t0 = Date.now();
  const st = M.pageStarts(body, pages, 0, {});
  const ms = Date.now() - t0;
  const at = pages.map((p, i) => ({ p, s: st[i] })).filter((x) => x.s != null);
  let ok = 0, mid = 0; const bad = [];
  at.forEach((x, i) => {
    const end = at[i + 1] ? at[i + 1].s : body.length;
    const firstLine = x.p.lines.filter((l) => (l.area === 'column' || l.area === 'spanning') && l.words.length && l.kind !== 'h3band-shadow');
    const pageText = firstLine.map((l) => M.lettersOf(l.words.map((w) => w.text).join(''))).join('');
    // בלי כותרות צד (7) וקידומות «כותרת N - » שאינן מודפסות בגוף
    const gate = x.p.index > 0 && pages.slice(0, x.p.index).reverse().find((q) => q.type !== 'blank' && !/^toc/.test(q.type)).type === 'shaar-sub';
    const seg = body.slice(x.s, end).split('\n').filter((l) => !/^\s*כותרת\s*7/.test(l) && !(gate && /^\s*כותרת\s*1/.test(l))).map((l) => l.replace(/^\s*כותרת\s*\d(\s+מספר\s+\d+)?(\s*\([^)]*\))*\s*[-–—]\s*/, '')).join('\n');
    const src = M.bodyLetters(seg, 0, seg.length, '[', ']').letters;
    const boundary = x.s === 0 || /\s/.test(body[x.s - 1]);
    if (x.s > 0 && body[x.s - 1] !== '\n') mid++;
    // סמני הערה מוסיפים אותיות בודדות לדף; טעות במקום המפריד משנה הרבה יותר
    const marks = x.p.footnotes.length * 3 + 4;
    const diff = pageText.length - src.length;
    const tail = pageText.slice(-6) === src.slice(-6) || src.endsWith(pageText.slice(-9, -3)) || Math.abs(diff) <= marks;
    if (boundary && x.s < end && Math.abs(diff) <= marks + 8 && tail) ok++;
    else bad.push(`עמוד ${x.p.index} ${x.p.type} הפרש ${diff} (הערות ${x.p.footnotes.length}) boundary=${boundary}\n  מקור: ${body.slice(x.s, x.s + 60).replace(/\n/g, '⏎')}\n  עמוד: ${firstLine[0].words.map((w) => w.text).join(' ')}`);
  });
  console.log(`${path.basename(TXT)}: ${ok}/${at.length} עמודים מסונכרנים (${mid} מתחלפים באמצע פסקה), ${ms} מ״ש`);
  console.log(bad.slice(0, 8).join('\n'));
  process.exit(bad.length ? 1 : 0);
})();
