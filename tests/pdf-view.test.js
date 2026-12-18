// node pdf-view.test.js <APP> <R2> — מה שנבחר בהגדרות הוא מה שנדפס: הצבעים, הערות הסיום ופרנק־ריהל. נבדק ב-PDF עצמו
const fs = require('fs'), path = require('path'), zlib = require('zlib'), assert = require('assert');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3];
(async () => {
  const H = await require('./engine-harness')(APP, R2, {}), { exportPdfFromModel } = H.R('output/export-api');
  const text = fs.readFileSync(path.join(R2, 'audits/no_long_test_text.txt'), 'utf8').replace(/\r\n?/g, '\n').slice(0, 60000);
  const font = new Uint8Array(fs.readFileSync(path.join(R2, 'red-build/ui/assets/imud/fonts/FrankReal-Bold.ttf')));
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };

  /** כל קטעי הטקסט שב-PDF, לפי עמודים: הגופן (F5 = גופן ההערות), הצבע והשורה שבה נכתבו */
  function printed(set) {
    const s = { ...H.settings, 'imud-book-back-contact': 'פרטים לדוגמה', ...set }, model = H.typeset(text, s, H.env).pageModel;
    const pdf = Buffer.from(exportPdfFromModel(model, s, font, 'T').bytes), pages = [];
    for (let i = 0; (i = pdf.indexOf('stream\n', i)) >= 0;) {
      const from = i + 7, to = pdf.indexOf('endstream', from); let d = pdf.subarray(from, to); i = to;
      try { d = zlib.inflateSync(d); } catch (e) { /* לא דחוס */ }
      const ops = d.toString('latin1'); if (!/ Tf /.test(ops)) continue;
      let fill = '0 0 0'; const words = [];
      for (const line of ops.split('\n')) {
        const c = /^([\d.-]+ [\d.-]+ [\d.-]+) rg$/.exec(line); if (c) fill = c[1];
        else if (line.startsWith('BT')) words.push({ fill, line, note: line.includes('/F5 ') });
      }
      pages.push(words);
    }
    return { model, pages, all: pages.flat(), of: (fill) => pages.flat().filter((w) => w.fill === fill) };
  }
  const wordsOf = (list) => list.flatMap((x) => x.words || []).filter((w) => String(w.text).trim()).length;
  const notesOf = (m) => wordsOf(m.pages.flatMap((p) => p.footnotes.filter((f) => f.area !== 'endnote-page'))) + wordsOf(m.pages.flatMap((p) => p.lines.filter((l) => l.kind === 'endnote-note')));

  const a = printed({});
  const full = a.model.pages.filter((p) => p.lines.length).length;
  ok(a.pages.length === full && a.all.length > 5000, `כל העמודים שיש בהם טקסט נקראו מה-PDF: ${a.pages.length} מתוך ${full}`);
  ok(a.all.every((w) => w.fill === '0 0 0' || w.fill === '0.44 0.44 0.44'), 'בלי צבעים שנבחרו הכול שחור, חוץ ממספרי התוכן האפורים');
  ok(a.all.filter((w) => w.note).length === notesOf(a.model), 'גופן ההערות משמש רק את ההערות');

  // צבעים
  const c = printed({ 'page-num-color': '#00aa00', 'shaar-title-color': '#0055aa', 'shaar-back-text-color': '#aa5500', 'header-recto-center-color': '#aa00aa' });
  const folios = c.model.pages.filter((p) => p.folio && p.folio.text).length, heads = c.model.pages.filter((p) => p.header && p.header.slots.some((s) => s.pos === 'center' && s.color && s.color !== '#000000')).length;
  ok(folios > 10 && c.of('0 0.67 0').length === folios, `מספר העמוד בצבע שנבחר: ${c.of('0 0.67 0').length} מתוך ${folios}`);
  ok(c.of('0 0.33 0.67').length > 0, 'שם הספר בשער בצבע שנבחר');
  ok(c.of('0.67 0.33 0').length > 0, 'גב השער בצבע שנבחר');
  ok(heads > 5 && c.of('0.67 0 0.67').length === heads, `הכותרת העליונה בצבע שנבחר: ${c.of('0.67 0 0.67').length} מתוך ${heads}`);
  ok(c.all.every((w) => w.fill.split(' ').every((v) => v >= 0 && v <= 1)), 'כל הצבעים בין 0 ל-1');
  const same = (m) => JSON.stringify(m.pages.map((p) => p.lines.map((l) => [l.x, l.y, l.w])));
  ok(same(a.model) === same(c.model), 'צבע אינו מזיז דבר');

  // הערות בסוף הספר
  const e = printed({ 'note-placement-mode': 'endnotes', 'endnote-scope': 'book' });
  ok(e.model.pages.some((p) => p.type === 'endnotes'), 'יש עמודי הערות סיום');
  ok(!e.all.some((w) => /NaN|undefined/.test(w.line)), 'אין טקסט בלי מקום בעמוד: ' + e.all.filter((w) => /NaN|undefined/.test(w.line)).length);
  ok(e.all.filter((w) => w.note).length === notesOf(e.model), 'כל הערת סיום נדפסת פעם אחת');
  const ec = printed({ 'note-placement-mode': 'endnotes', 'endnote-scope': 'book', 'f-note-body-color': '#aa0000' }), red = ec.all.filter((w) => w.note);
  ok(red.length === notesOf(ec.model) && red.every((w) => w.fill === '0.67 0 0'), `הצבע שנבחר להערות חל גם בסוף הספר: ${red.filter((w) => w.fill === '0.67 0 0').length} מתוך ${red.length}`);
  ok(same(e.model) === same(ec.model) && ec.all.every((w) => w.note || w.fill !== '0.67 0 0'), 'רק ההערות נצבעות, ודבר אינו זז');

  // הערות בסוף כל פרק (endnote-scope = chapter): בגוף, בגופן ההערות לפי שמו, בצבע שנבחר
  const CH = { 'note-placement-mode': 'endnotes', 'endnote-scope': 'chapter', 'f-note-body-color': '#aa0000' };
  const ch = printed(CH), chWords = wordsOf(ch.model.pages.flatMap((p) => p.lines.filter((l) => l.chapterNote === 'note')));
  ok(!ch.model.pages.some((p) => p.type === 'endnotes') && chWords > 50, `ההערות בסוף כל פרק, בלי עמודי הערות: ${chWords} מילים`);
  ok(!ch.all.some((w) => /NaN|undefined/.test(w.line)), 'הערות הפרק: אין טקסט בלי מקום בעמוד');
  ok(ch.of('0.67 0 0').length === chWords, `כל מילה של הערות הפרק נדפסת פעם אחת, בצבע שנבחר: ${ch.of('0.67 0 0').length} מתוך ${chWords}`);
  const chFonts = new Set(ch.of('0.67 0 0').map((w) => (/\/(F\d+) /.exec(w.line) || [])[1]));
  ok(chFonts.size === 1 && !ch.all.some((w) => w.fill !== '0.67 0 0' && chFonts.has((/\/(F\d+) /.exec(w.line) || [])[1]) && !w.note), 'הערות הפרק בגופן אחד, שאינו משמש את הגוף: ' + [...chFonts]);

  // פרנק־ריהל לכל רכיב, ולהערות גופן אחר
  const F = 'Frank Ruhl Libre', roles = ['page-num-font', 'toc-title-font', 'toc-number-font', 'siman-font', 'heading-7-font', 'header-recto-center-font', 'heading-2-font'];
  for (const k of roles) {
    const f = printed({ [k]: F }), extra = f.all.filter((w) => w.note).length - notesOf(f.model);
    ok(extra === 0, `${k}: ${extra} מילים נדפסו בגופן ההערות במקום בפרנק־ריהל`);
  }
  console.log(`עבר: ${n} בדיקות, ${a.all.length} מילים ב-PDF`);
})().catch((e) => { console.error(e.stack.slice(0, 600)); process.exit(1); });
