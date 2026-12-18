// node screen-view.test.js <APP> <R2> — מה שרואים על המסך הוא מה שנדפס: הגופן של ההערות, והצבעים של כל חלקי העמוד. אותו דבר ב-PDF: pdf-view.test.js
const fs = require('fs'), path = require('path'), assert = require('assert'), { createDocument } = require('./dom-shim');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3];
(async () => {
  const H = await require('./engine-harness')(APP, R2, {}), { renderModelPage } = H.R('output/pagemodel-dom-renderer');
  const text = fs.readFileSync(path.join(R2, 'audits/no_long_test_text.txt'), 'utf8').replace(/\r\n?/g, '\n');
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  const all = (l, f, v) => l.length > 5 && l.every((w) => w[f] === v);

  /** כל המילים שעל המסך, עם הגופן הראשון ברשימה ועם הצבע (ריק: בירושה, כלומר שחור) */
  function screen(set) {
    const s = { ...H.settings, ...set }, words = [], folios = [];
    for (const p of H.typeset(text, s, H.env).pageModel.pages) {
      const page = renderModelPage(p, s, createDocument(), {});
      folios.push(...page.querySelectorAll('.folio').map((el) => el.style.color || ''));
      for (const el of page.querySelectorAll('span')) {
        if (el.childNodes.some((c) => !c.tagName)) words.push({ el, font: (el.style.fontFamily || '').split(',')[0].replace(/'/g, ''), color: el.style.color || '' });
      }
    }
    const inside = (sel) => words.filter((w) => w.el.closest(sel));
    return { s, notes: inside('.fn-row'), end: inside('.endnote-note'), toc: inside('.page--toc').filter((w) => !w.el.matches('.rh')), heads: inside('.line--heading'), center: words.filter((w) => w.el.matches('.rh--center')), all: words, folios };
  }

  const a = screen({});
  ok(all(a.notes, 'font', a.s['f-note-body-font']), 'ההערות מוצגות בגופן ההערות: ' + [...new Set(a.notes.map((w) => w.font))]);
  ok(all(a.notes, 'color', '') && all(a.heads, 'color', ''), 'שחור נשאר בירושה');
  ok(a.toc.some((w) => w.color === 'rgb(112, 112, 112)') && a.toc.some((w) => !w.color), 'מספרי העמודים בתוכן אפורים, והכותרות שחורות');

  const b = screen({ 'f-note-body-font': 'David Libre', 'f-note-body-color': '#aa0000', 'heading-3-color': '#0055aa', 'heading-3-font': 'Frank Ruhl Libre', 'header-recto-center-color': '#aa00aa', 'page-num-color': '#00aa00', 'shaar-title-color': '#aa5500' });
  ok(all(b.notes, 'font', 'David Libre') && all(b.notes, 'color', 'rgb(170, 0, 0)'), 'גופן וצבע שנבחרו להערות');
  const h3 = b.heads.filter((w) => w.color === 'rgb(0, 85, 170)');
  ok(all(h3, 'font', 'Frank Ruhl Libre'), 'כותרת בצבע שנבחר, ובפרנק־ריהל ולא בגופן ההערות: ' + [...new Set(h3.map((w) => w.font))]);
  ok(a.center.every((w) => !w.color) && b.center.some((w) => w.color) && b.center.some((w) => !w.color), 'צבע הכותרת העליונה, רק בצד שבו נבחר');

  ok(b.folios.length > 10 && b.folios.every((c) => c === 'rgb(0, 170, 0)') && a.folios.every((c) => !c), 'צבע מספר העמוד: ' + [...new Set(b.folios)]);
  ok(b.all.some((w) => w.color === 'rgb(170, 85, 0)'), 'צבע שם הספר בשער');

  const c = screen({ 'note-placement-mode': 'endnotes', 'endnote-scope': 'book' });
  ok(c.end.length > 5 && !c.notes.length, `הערות הסיום מוצגות פעם אחת: ${c.end.length} מילים, ועוד ${c.notes.length} כפולות`);
  ok(all(c.end.filter((w) => !w.el.closest('.endnote-title')), 'font', c.s['f-note-body-font']), 'הערות סיום בגופן ההערות');
  const d = screen({ 'note-placement-mode': 'endnotes', 'endnote-scope': 'book', 'f-note-body-color': '#aa0000' });
  ok(all(d.end, 'color', 'rgb(170, 0, 0)') && all(c.end, 'color', ''), 'הצבע שנבחר להערות חל גם בסוף הספר: ' + [...new Set(d.end.map((w) => w.color))]);
  const e = screen({ 'note-placement-mode': 'endnotes', 'endnote-scope': 'chapter', 'f-note-body-color': '#aa0000' }), red = e.all.filter((w) => w.color === 'rgb(170, 0, 0)');
  ok(!e.end.length && all(red, 'font', e.s['f-note-body-font']), `הערות בסוף כל פרק: בגוף, בגופן ההערות ובצבע שנבחר: ${red.length} מילים, ${[...new Set(red.map((w) => w.font))]}`);

  console.log(`עבר: ${n} בדיקות, ${a.notes.length} מילים בהערות`);
})().catch((e) => { console.error(e.stack.slice(0, 600)); process.exit(1); });
