// node screen-view.test.js <APP> <R2> — מה שרואים על המסך הוא מה שנדפס: גופן ההערות, והצבעים של ההערות, הכותרות, התוכן והכותרת העליונה
const fs = require('fs'), path = require('path'), assert = require('assert'), { createDocument } = require('./dom-shim');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3];
(async () => {
  const H = await require('./engine-harness')(APP, R2, {}), { renderModelPage } = H.R('output/pagemodel-dom-renderer');
  const text = fs.readFileSync(path.join(R2, 'audits/no_long_test_text.txt'), 'utf8').replace(/\r\n?/g, '\n');
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  const all = (l, f, v) => l.length > 5 && l.every((w) => w[f] === v);

  /** כל המילים שעל המסך, עם הגופן הראשון ברשימה ועם הצבע (ריק: בירושה, כלומר שחור) */
  function screen(set) {
    const s = { ...H.settings, ...set }, words = [];
    for (const p of H.typeset(text, s, H.env).pageModel.pages) {
      for (const el of renderModelPage(p, s, createDocument(), {}).querySelectorAll('span')) {
        if (el.childNodes.some((c) => !c.tagName)) words.push({ el, font: (el.style.fontFamily || '').split(',')[0].replace(/'/g, ''), color: el.style.color || '' });
      }
    }
    const inside = (sel) => words.filter((w) => w.el.closest(sel));
    return { s, notes: inside('.fn-row'), end: inside('.endnote-note'), toc: inside('.page--toc').filter((w) => !w.el.matches('.rh')), heads: inside('.line--heading'), center: words.filter((w) => w.el.matches('.rh--center')) };
  }

  const a = screen({});
  ok(all(a.notes, 'font', a.s['f-note-body-font']), 'ההערות מוצגות בגופן ההערות: ' + [...new Set(a.notes.map((w) => w.font))]);
  ok(all(a.notes, 'color', '') && all(a.heads, 'color', ''), 'שחור נשאר בירושה');
  ok(a.toc.some((w) => w.color === 'rgb(112, 112, 112)') && a.toc.some((w) => !w.color), 'מספרי העמודים בתוכן אפורים, והכותרות שחורות');

  const b = screen({ 'f-note-body-font': 'David Libre', 'f-note-body-color': '#aa0000', 'heading-3-color': '#0055aa', 'heading-3-font': 'Frank Ruhl Libre', 'header-recto-center-color': '#aa00aa' });
  ok(all(b.notes, 'font', 'David Libre') && all(b.notes, 'color', 'rgb(170, 0, 0)'), 'גופן וצבע שנבחרו להערות');
  const h3 = b.heads.filter((w) => w.color === 'rgb(0, 85, 170)');
  ok(all(h3, 'font', 'Frank Ruhl Libre'), 'כותרת בצבע שנבחר, ובפרנק־ריהל ולא בגופן ההערות: ' + [...new Set(h3.map((w) => w.font))]);
  ok(a.center.every((w) => !w.color) && b.center.some((w) => w.color) && b.center.some((w) => !w.color), 'צבע הכותרת העליונה, רק בצד שבו נבחר');

  const c = screen({ 'note-placement-mode': 'endnotes' });
  ok(all(c.end.filter((w) => !w.el.closest('.endnote-title')), 'font', c.s['f-note-body-font']), 'הערות סיום בגופן ההערות');

  console.log(`עבר: ${n} בדיקות, ${a.notes.length} מילים בהערות`);
})().catch((e) => { console.error(e.stack.slice(0, 600)); process.exit(1); });
