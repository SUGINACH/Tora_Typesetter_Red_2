// node editor-marks.test.js <APP> <R2> — הערות העורך על שני הספרים (17.12.2026): סמן עילי, הערות רציפות, קו הטורים, איזון, עיטורים, תוכן, מפתח, תמונות, סגנונות
const fs = require('fs'), path = require('path'), assert = require('assert');
const [, , APP, R2] = process.argv;
const INK = 1; let n = 0;
const ok = (c, name) => { assert(c, name); n++; };
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const corpus = (f) => fs.readFileSync(path.join(R2, 'audits', f + '_test_text.txt'), 'utf8').replace(/\r\n?/g, '\n');
  const run = (t, s) => { const r = H.typeset(t, { ...H.settings, ...s }, {}); assert(r.contentPreserved, 'התוכן נשמר'); return r; };
  const right = (w) => w.x + w.w, rtl = (ws) => [...ws].sort((a, b) => right(b) - right(a));
  const mid = corpus('mid_long'), r = run(mid), P = r.pageModel.pages;

  // סמן עילי: בלי נקודת המספור, ברוחב המודפס, וסימן פיסוק אחריו צמוד אליו
  const marks = P.flatMap((p) => p.lines.flatMap((l) => l.words.filter((w) => w.mk).map((w) => ({ w, l }))));
  ok(marks.length > 50 && marks.every(({ w }) => !/[^.*]\.$/.test(w.text)), 'סמן עילי בלי נקודה');
  const full = new Map(run(mid, { 'footnote-marker-superscript': false }).pageModel.pages.flatMap((p) => p.lines.flatMap((l) => l.words.filter((w) => w.mk))).map((w) => [w.text.replace(/\.$/, ''), w.w]));
  ok(marks.every(({ w }) => !full.has(w.text) || w.w < full.get(w.text)), 'אין מקום ריק אחרי הסמן');
  ok(marks.every(({ w, l }) => w.baselineY < l.baselineY - 2), 'הסמן מוגבה');
  const punct = run('כותרת 2 - א\n' + 'מילים של פסקה ארוכה דיה [א] . ועוד כמה מילים שממשיכות אותה עד השורה הבאה '.repeat(6) + '\n[א] הערה קצרה.').pageModel.pages.flatMap((p) => p.lines)
    .flatMap((l) => { const ws = rtl(l.words), out = []; ws.forEach((w, i) => { if (w.mk && ws[i + 1] && ws[i + 1].text === '.') out.push(w.x - right(ws[i + 1])); }); return out; });
  ok(punct.every((g) => g < INK), 'נקודה אחרי סמן צמודה אליו');

  // הערות רציפות: הערה נפתחת בשורה שבה נגמרה הקודמת, והשורה האחרונה מתמלאת כשאפשר
  let shared = 0, filled = 0, last = 0, close = 0, ruled = 0;
  for (const p of P) {
    const fn = p.footnotes || []; if (!fn.length) continue;
    const ws = fn.flatMap((x, i) => x.words.map((w) => ({ ...w, i }))), ys = [...new Set(ws.map((w) => Math.round(w.baselineY)))].sort((a, b) => a - b), row = (y) => ws.filter((w) => Math.abs(w.baselineY - y) < 1.5);
    if (ys.some((y) => new Set(row(y).map((w) => w.i)).size > 1)) shared++;
    const L = row(ys[ys.length - 1]), R = p.decorations.find((d) => d.kind === 'fn-rule'); last++;
    const wide = (q) => Math.max(...q.map(right)) - Math.min(...q.map((w) => w.x));
    if (ys.length > 1 && Math.abs(wide(L) - Math.max(...ys.slice(0, -1).map((y) => wide(row(y))))) < 2) filled++;
    if (R) { ruled++; const top = ys[0] - 11; if (top - R.y < 4) close++; }
  }
  ok(shared > 3, 'הערות רציפות: ' + shared); ok(filled > 3, `שורה אחרונה מלאה: ${filled} מ-${last}`); ok(close <= ruled * 0.2, `הקו צמוד להערות ב-${close} מ-${ruled} עמודים`);
  const tight = run(mid, { 'footnote-rule-gap-px': 0 }).pageModel.pages.length; ok(P.length <= tight * 1.02, `הרווח שמעל ההערות מוסיף לכל היותר 2% עמודים: ${P.length} מול ${tight}`);

  // אותו רווח קיים גם כשאין קו מפריד: בין סוף הטקסט להערות. העמוד מוותר עליו רק כשאין לו מקום
  {
    const air = (gap) => { const pages = run(mid, { 'footnote-separator-rule': 'none', 'footnote-rule-gap-px': gap }).pageModel.pages;
      ok(!pages.some((p) => p.decorations.some((d) => d.kind === 'fn-rule')), 'אין קו');
      return { n: pages.length, gaps: pages.filter((p) => (p.footnotes || []).length).map((p) => { const top = Math.min(...p.footnotes.map((f) => f.y)); return top - Math.max(...p.lines.filter((l) => l.area === 'column' && l.y < top).map((l) => l.y + l.h)); }) }; };
    const on = air(8), off = air(0), open = (a) => a.gaps.filter((g) => g >= 8 - INK).length; if (process.env.SHOW) console.log('רווח מעל ההערות', on.n, off.n, open(on), open(off), on.gaps.length);
    ok(on.gaps.length > 20 && open(on) >= on.gaps.length * 0.8 && open(off) < on.gaps.length * 0.6, `רווח מעל ההערות בלי קו: ${open(on)} מ-${on.gaps.length} עמודים, ובלעדיו ${open(off)}`);
  }

  // קו הטורים: אינו נכנס לשורה ברוחב מלא ואינו חורג מהטורים
  const book = 'כותרת 2 - סימן\n' + ('דברי פסקה שנכתבה כדי למלא את הטור במילים רגילות ולבדוק את הגבולות שלו '.repeat(9) + '\n').repeat(3)
    + 'כותרת 3 - כותרת ביניים\n' + ('דברי פסקה אחרת שבאה אחרי הכותרת וממשיכה את העניין עוד כמה שורות '.repeat(8) + '\n').repeat(4);
  const styled = { 'h3-side-orn': 'lance', 'h2-orn-side': 'lance', 'heading-dividers-h3-h6': true, 'column-divider-style': 'solid' };
  const q = run(book.repeat(3), styled).pageModel.pages; let rules = 0;
  for (const p of q) for (const d of p.decorations.filter((x) => x.kind === 'col-divider')) {
    rules++;
    const cross = p.lines.filter((l) => l.words.some((w) => w.x < d.x - 2 && right(w) > d.x + 2) || (Math.min(...l.words.map((w) => w.x)) < d.x - 2 && Math.max(...l.words.map(right)) > d.x + 2));
    ok(cross.every((l) => l.baselineY < d.y + 2 || l.baselineY - 8 > d.y + d.h), 'קו הטורים חוצה שורה רחבה');
    const own = p.lines.filter((l) => l.area === 'column' && l.baselineY > d.y - 2 && l.baselineY < d.y + d.h + 12);
    ok(own.length && Math.max(...own.map((l) => l.baselineY)) <= d.y + d.h + 8, 'הקו מגיע עד סוף הטורים');
  }
  ok(rules > 0, 'יש קו טורים');

  // עיטורי צד: המרכז מול מרכז האותיות, ובכותרת 3 צמודים למילים
  let sides = 0;
  for (const p of q) for (const d of p.decorations.filter((x) => x.source === 'h3-side-orn' || x.source === 'h2-orn-side')) {
    const l = p.lines.filter((x) => /^heading/.test(x.kind)).sort((a, b) => Math.abs(a.baselineY - d.y - d.h / 2) - Math.abs(b.baselineY - d.y - d.h / 2))[0];
    assert(l, 'עיטור ליד כותרת'); sides++;
    const px = l.sizePt * 96 / 72; ok(Math.abs(d.y + d.h / 2 - (l.baselineY - 0.3 * px)) < 0.16 * px, 'עיטור מול מרכז הכותרת: ' + (d.y + d.h / 2 - l.baselineY) / px);
    const gap = Math.max(d.x - Math.max(...l.words.map(right)), Math.min(...l.words.map((w) => w.x)) - d.x - d.w); ok(gap > -1 && gap < 40, 'עיטור צמוד למילים: ' + gap);
  }
  ok(sides > 3, 'יש עיטורי צד');

  // תוכן עניינים: סדר הספר, גבול אחד, ומספרים בצבע משלהם
  const no = run(corpus('no_long')).pageModel, by = {}; for (const l of no.document.tocLinks) (by[l.page] ??= []).push(l.targetPage);
  ok(Object.values(by).every((a) => a.every((t, i) => !i || t >= a[i - 1])), 'התוכן לפי סדר העמודים');
  const tp = no.pages[+Object.keys(by)[0]], flow = tp.lines.filter((l) => /toc/.test(l.kind) && l.words.length > 5).map((l) => [Math.max(...l.words.map(right)), Math.min(...l.words.map((w) => w.x))]);
  ok(flow.length > 5 && Math.max(...flow.map((x) => x[0])) - Math.min(...flow.map((x) => x[0])) < 1.5, 'ימין אחד לכל השורות');
  ok(new Set(tp.lines.flatMap((l) => l.words).filter((w) => w.color).map((w) => w.color.join())).size > 0, 'צבע נפרד למספרים');

  // איזון: מעל כותרת רחבה שני הטורים נגמרים באותו גובה. נמדד לפי קו הבסיס המודפס, כולל מתיחת השורות
  const bands = (s) => {
    let all = 0, bad = 0;
    for (const p of run(mid, s).pageModel.pages) {
      const L = p.lines.filter((l) => l.words.length && /^(paragraph|heading)/.test(l.kind));
      const cuts = [0, ...L.filter((l) => l.w > 400).map((l) => l.baselineY).sort((x, y) => x - y)], col = L.filter((l) => l.w < 400 && l.area === 'column');
      for (let i = 1; i < cuts.length; i++) {
        const end = [0, 0]; for (const l of col) if (l.baselineY > cuts[i - 1] && l.baselineY < cuts[i]) { const k = l.x + l.w / 2 > 397 ? 0 : 1; end[k] = Math.max(end[k], l.baselineY); }
        if (end[0] && end[1]) { all++; if (Math.abs(end[0] - end[1]) > 4) bad++; }
      }
    }
    return { all, bad };
  };
  const a = bands({}), b = bands({ 'band-balance': false }); ok(a.all > 30 && a.bad < b.bad / 2, `איזון: לא מאוזנים ${a.bad}, בלי האיזון ${b.bad}, מתוך ${a.all}`);

  // מראי מקומות: מחוץ לסוגריים, הערת מקור, ומשנה
  const { findSourceRefs, CATEGORIES } = H.R('index/source-refs');
  const refs = (t, source) => findSourceRefs(t, source).refs.map((x) => { const k = CATEGORIES.find((q) => q.id === x.cat); return k.title + ' ' + k.books[x.book][0] + ' ' + x.label; }).join('; ');
  for (const [t, source, want] of [
    ['איתא במסכת ברכות ב. וכן הוא', false, 'תלמוד בבלי ברכות ב.'], ['נתן לו ברכות ב. ואחר כך הלך', false, ''], ['ברכות ב.', true, 'תלמוד בבלי ברכות ב.'],
    ['אבות א, א', true, 'משנה אבות א, א'], ['אבות א, א', false, ''], ['(אבות א, א)', false, 'משנה אבות א, א'], ['שנינו בפרקי אבות ג, יד', false, 'משנה אבות ג, יד'],
    ['ברכות פרק א משנה ב', false, 'משנה ברכות א, ב'], ['(ברכות ב, א)', false, ''], ['(ירושלמי פאה א, א)', false, ''], ['(הלכות שבת א, א)', false, ''], ['(כלים לא, ד)', false, '']
  ]) ok(refs(t, source) === want, `«${t}» ⇐ ${refs(t, source)}`);
  for (const fn2 of [true, false]) {
    const idx = run('כותרת 2 - א\nפסקה ובה הפניה [מקור: ברכות ב.] ועוד אחת [מקור: אבות א, א] וסוף.', { 'index-sources-enabled': true, 'fn2-enabled': fn2 }).pageModel.pages.filter((p) => p.type === 'toc-detail').flatMap((p) => p.lines.map((l) => l.words.map((w) => w.text).join(' ')));
    ok(idx.includes('אבות') && idx.includes('ברכות'), 'הערות מקור במפתח: ' + idx.join(' | '));
  }

  // עיטור מעל הכותרת: המקום שנשמר לו הוא מעל האותיות, גם בכותרת של שתי שורות
  for (const title of ['שם הסימן', 'שם ארוך מאוד של סימן שאינו נכנס בשום אופן בשורה אחת ולכן הוא נשבר לשתי שורות מלאות בראש העמוד']) {
    const p = run('כותרת 2 - ' + title + '\nכותרת 3 - ראשונה\n' + 'מילים של פסקה. '.repeat(30), { 'h2-orn-top': 'lance' }).pageModel.pages.find((q) => q.decorations.some((d) => d.slot === 'h2-top'));
    const d = p.decorations.find((x) => x.slot === 'h2-top'), T = p.lines.filter((l) => l.kind === 'heading' && l.level === 2).sort((x, y) => x.baselineY - y.baselineY), px = T[0].sizePt * 96 / 72;
    ok(T[0].baselineY - 0.72 * px - (d.y + d.h) > 3, 'העיטור נוגע בכותרת: ' + (T[0].baselineY - 0.72 * px - d.y - d.h)); ok(T.every((l, i) => !i || l.baselineY - T[i - 1].baselineY > px), 'שורות הכותרת עולות זו על זו');
  }

  // המדידה של התוכנה עצמה (HarfBuzz): פיסוק אחרי סמן בסוף פסקה, תמונות, והדגשה בתוך שורה
  const S = await require('./engine-harness')(APP, R2, { 'measure-impl': 'shaped' });
  const shaped = (t, s, env) => { const x = S.typeset(t, { ...S.settings, ...s }, { ...S.env, ...env }); assert(x.contentPreserved, 'התוכן נשמר'); assert.deepStrictEqual(x.pageModelValidation.violations, [], 'אין הפרות'); return x.pageModel.pages; };
  const tail = shaped('כותרת 2 - א\nוכל אחת נמנית לעצמה [הערה].\nמילה (סוגר [הערה שנייה]).').flatMap((p) => p.lines).filter((l) => l.kind === 'paragraph' && l.words.some((w) => w.mk));
  ok(tail.length === 2 && tail.every((l) => { const ws = rtl(l.words), i = ws.findIndex((w) => w.mk); return ws[i + 1] && ws[i + 1].w > 2 && right(ws[i + 1]) <= ws[i].x + INK; }), 'נקודה מתחת לסמן ההערה');

  const { deflateSync, crc32 } = require('zlib'), chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(8 + body.length); o.writeUInt32BE(data.length); body.copy(o, 4); o.writeUInt32BE(crc32(body), 4 + body.length); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(100, 0); head.writeUInt32BE(100, 4); head[8] = 8; // 100×100, אפור, 8 סיביות
  const png = new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.alloc(101 * 100))), chunk('IEND', Buffer.alloc(0))]));
  for (const tag of ['b34', 'b60', 'r45', 'l30']) {
    const assets = new (S.R('assets/asset-resolver').AssetResolver)(); assets.addBytes('images/a.png', png);
    const p = shaped('כותרת 2 - א\nפסקה ראשונה לפני התמונה.\n#images/a.png.' + tag + '# ' + 'כאן הטקסט זורם ליד התמונה וממשיך גם מתחתיה בלי הפסקה ובלי רווחים גדולים מדי בין המילים, '.repeat(5) + 'סוף.', {}, { assets }).find((q) => (q.images || []).length), m = p.images[0];
    const near = p.lines.filter((l) => l.kind === 'paragraph' && l.y + l.h * 0.8 > m.y + 1 && l.y < m.y + m.h - 1).flatMap((l) => l.words.filter((w) => w.text && !/images/.test(w.text)));
    const gaps = near.map((w) => Math.max(m.x - right(w), w.x - m.x - m.w));
    ok(near.length > 4 && Math.min(...gaps) > 9, `${tag}: הטקסט במרחק ${Math.min(...gaps).toFixed(1)} מהתמונה`);
    if (tag === 'b34') { ok(near.some((w) => w.x > m.x) && near.some((w) => w.x < m.x), 'טקסט משני צדי התמונה'); ok(p.lines.filter((l) => l.kind === 'paragraph' && l.y > m.y + m.h).slice(0, 2).every((l) => l.words.length > 4), 'מתחת לתמונה השורות חוזרות לרוחב המלא'); }
  }

  const emph = (style) => shaped('כותרת 2 - א\nאפשר להדגיש *שלוש מילים כאן* ואחריהן הטקסט חוזר לשחור.', { _customStyles: [{ id: 'e', name: 'הדגשה', trigger: { inlineMarker: { open: '*', close: '*' } }, layoutMode: 'regular', style }] }).flatMap((p) => p.lines).filter((l) => l.kind === 'paragraph').flatMap((l) => l.words);
  const red = emph({ bold: true, color: '#9c2f1c' }), isRed = (w) => !!w.color && w.color[0] > 0.6 && w.color[1] < 0.2;
  ok(red.filter((w) => isRed(w) && w.bold).map((w) => w.text).join(' ') === 'שלוש מילים כאן', 'הדגשה וצבע במילים המסומנות'); ok(!emph({ fontSizePt: 16 }).some(isRed), 'סגנון של גודל בלבד אינו צובע');

  // סגנון לפי תחילת שורה: הסתרת מילת הפתיחה, והערה שבתוך הפסקה נשמרת בכל צורת פריסה
  for (const layoutMode of ['regular', 'full-width', 'info-box', 'side-note', 'new-location']) for (const hidePrefix of [false, true]) {
    const pages = shaped('כותרת 2 - א\nפסקה ראשונה ורגילה בספר.\nציטוט: דברי החכם בשם רבו [הערה על הדברים] וסוף הציטוט.\nציטוט:\nפסקה אחרונה.', { _customStyles: [{ id: 'q', name: 'ציטוט', trigger: { linePrefix: 'ציטוט:', hidePrefix }, layoutMode, style: { color: '#0000aa' } }] });
    const all = pages.flatMap((p) => p.lines.flatMap((l) => l.words)), at = pages.find((p) => p.lines.some((l) => l.words.some((w) => w.text === 'החכם')));
    ok(all.filter((w) => w.text === 'ציטוט:').length === (hidePrefix ? 1 : 2), `${layoutMode}: סימן הפתיחה ${hidePrefix ? 'אינו מודפס' : 'מודפס'}, ושורה שיש בה רק סימן נשארת`);
    ok((at.footnotes || []).some((x) => x.words.some((w) => w.text === 'הדברים')), layoutMode + ': ההערה עומדת בעמוד של הסמן שלה');
  }

  // המילה הפותחת נכתבת בגופן שנבחר לה, וצמודה לקצה הטור. קודם היא נמדדה בו ונכתבה תמיד ב-FrankReal
  const anyFont = new Uint8Array(fs.readFileSync(path.join(R2, 'red-build/ui/assets/imud/fonts/FrankReal-Bold.ttf')));
  for (const [font, key] of [['FrankReal', 'window'], ['DavidLibre-Bold', 'DavidLibre-Bold'], ['', undefined]]) {
    const s = { ...S.settings, 'first-word-font': font }, x = S.typeset('כותרת 2 - א\n' + 'התמונה הבאה ממלאת את כל רוחב הטור ונמשכת הלאה עוד כמה מילים. '.repeat(6), s, S.env);
    const l = x.pageModel.pages.flatMap((p) => p.lines).find((q) => q.words.some((w) => w.sizePt > 14 && w.text === 'התמונה')), w = l.words.find((q) => q.text === 'התמונה' && q.sizePt > 14);
    ok(w.fontKey === key && (w.win === true) === (key !== 'window'), `הגופן של המילה הפותחת: ${font || 'גוף'} ⇐ ${w.fontKey}`); ok(Math.abs(right(w) - right(l)) < 1 || right(w) > right(l) - 1, 'המילה הפותחת בקצה הטור');
    const pdf = Buffer.from(S.R('output/export-api').exportPdfFromModel(x.pageModel, s, anyFont, 'T').bytes).toString('latin1'); ok(pdf.includes('ToraWin') === (key === 'window'), 'הגופן ב-PDF: ' + (font || 'גוף'));
  }

  // קו מפריד בעמודי השער: כל סגנון מצויר, והקו אינו ממלא את התיבה הגבוהה של שער המשנה. קודם מקווקו וכפול לא צוירו כלל
  for (const v of ['thin', 'dashed', 'double']) {
    const D = H.typeset('שם הספר - ספר\nנושא - נושא הספר\nכותרת 1 - חלק ראשון - הוצאה\nכותרת 2 - א\nפסקה בגוף הספר.', { ...H.settings, 'shaar-main-divider': v, 'shaar-sub-divider': v }, {}).pageModel.pages
      .flatMap((p) => (p.decorations || []).filter((d) => d.kind === 'shaar-divider' || /^shaar-div/.test(d.slot || '')));
    ok(D.length === 2 && D.every((d) => d.pdfOps && d.pdfOps.length && !d.inkMissing), `מפריד ${v}: ${D.length} קווים, ${D.filter((d) => d.inkMissing).length} בלי ציור`);
    const tall = D.find((d) => d.h > 2), lines = tall.vector || [];
    ok(lines.length === (v === 'double' ? 2 : 1) && lines.every((l) => Math.abs(l.y1 - tall.y - tall.h / 2) <= 4) && !tall.pdfOps.some((o) => / re f$/.test(o)), `מפריד ${v} בשער המשנה: קו באמצע התיבה`);
    ok(lines.every((l) => Array.isArray(l.dash) === (v === 'dashed')), 'קו מקווקו רק כשביקשו');
  }

  const streams = (bytes) => { const b = Buffer.from(bytes), out = [];
    for (let i = b.indexOf('stream\n'); i >= 0; i = b.indexOf('stream\n', i + 7)) { const e = b.indexOf('endstream', i); if (e < 0) break; let t = b.subarray(i + 7, e); try { t = require('zlib').inflateSync(t); } catch (err) {} out.push(t.toString('latin1')); i = e; }
    return out; };

  // צבע של ציטוט ושל תיבת מידע מצויר לפני הטקסט. קודם הוא כיסה את מילות התיבה ב-PDF, ובקרת השלמות לא ראתה זאת כי המילים היו בקובץ.
  // בנוסף: כל אות שתוכננה לשוליים ולהערות מודפסת
  {
    const box = (id, layoutMode, background) => ({ id, name: id, trigger: { linePrefix: id + ':', hidePrefix: true }, layoutMode, style: { background, border: '1px solid #3a5f8a' } });
    const s = { ...S.settings, _customStyles: [box('לזכור', 'info-box', '#dde9f5'), box('ציטוט', 'regular', '#fdf3d0')] };
    const x = S.typeset('כותרת 2 - א\nכותרת 7 - ראש הפסקה\nפסקה ראשונה ורגילה בספר [הערה על הדברים].\nלזכור: תיבת מידע בשוליים\nפסקה שנייה בספר.\nציטוט: בראשית ברא אלהים את השמים.\nפסקה אחרונה.', s, S.env);
    const C = streams(S.R('output/export-api').exportPdfFromModel(x.pageModel, s, anyFont, 'T').bytes).filter((t) => /\bBT\b/.test(t));
    for (const [name, rgb] of [['תיבת המידע', '0.87 0.91 0.96 rg'], ['הציטוט', '0.99 0.95 0.82 rg']]) { const t = C.find((c) => c.includes(rgb)); ok(t && t.lastIndexOf(rgb) < t.search(/\bBT\b/), 'הצבע של ' + name + ' מצויר לפני הטקסט'); }
    const L = (v) => String(v || '').replace(/[^\p{L}\p{N}]/gu, '').length, sum = (a) => a.reduce((p, q) => p + q, 0);
    for (const p of x.pageModel.pages) {
      const side = p.lines.filter((l) => l.kind === 'side-note' || l.kind === 'info-box').flatMap((l) => l.words);
      ok(sum((p.sideNotes || []).filter((n) => n.yTop != null).map((n) => L(n.text))) === sum(side.map((w) => L(w.text))), 'כל אות בשוליים מודפסת');
      for (const f of p.footnotes || []) ok(sum((f.words || []).map((w) => L(w.text))) === L(f.text) + L(f.words[0].text), 'כל אות בהערה מודפסת, ולפניה הסימן');
    }
    ok(x.pageModel.pages.some((p) => p.lines.some((l) => l.kind === 'info-box')) && x.pageModel.pages.some((p) => (p.footnotes || []).length), 'יש בדוגמה תיבה והערה');
  }

  // ספר שנשמר לפני שברירות המחדל השתנו נפתח באותו עימוד; ספר שנשמר היום שומר על הערכים שלו; קובץ בלי הגדרות מקבל את ברירות המחדל
  {
    const io = S.R('output/project-io'), open = (settings) => io.importProject(JSON.stringify({ format: 'tora-typesetter-project', settings })).settings;
    const added = { 'footnote-last-line': 'right', 'footnote-rule-gap-px': 0, 'band-balance': false, 'image-text-gap-px': 0, 'toc-layout': 'stair', 'toc-number-color': '' };
    const before = { ...S.settings, 'footnote-run-on': false, 'footnote-marker-superscript': false }, saved = { ...before }; for (const k of Object.keys(added)) delete saved[k];
    const opened = open(saved); ok(Object.entries(added).every(([k, v]) => opened[k] === v) && opened['footnote-run-on'] === false, 'ספר ישן שומר על המראה שלו');
    const now = open(S.settings), fresh = open({}); ok(Object.keys(added).every((k) => now[k] === S.settings[k] && fresh[k] === S.settings[k] && S.settings[k] !== added[k]), 'ספר חדש מקבל את ברירות המחדל');
    const hash = (settings) => S.typeset(mid.slice(0, 60000), settings, S.env).layoutHash;
    const a = hash(opened); ok(a === hash({ ...before, ...added }) && a !== hash(now), 'העימוד של הספר הישן אינו משתנה');
    // הגופן של ההערות ושל גב השער: בעובי של גוף הספר בספר חדש, ומה שנשמר בספר קיים
    const names = new Set(JSON.parse(fs.readFileSync(path.resolve(APP, 'ui/public/assets/imud/imud-fonts.json'), 'utf8')).map((f) => f.family)), defs = S.R('core/settings-registry').getDefaultSettings();
    for (const k of ['f-note-body-font', 'shaar-back-text-font']) ok(names.has(defs[k]) && !/קל/.test(defs[k]) && open({})[k] === defs[k] && open({ ...defs, [k]: 'אסיסטנט קל מאוד' })[k] === 'אסיסטנט קל מאוד', 'גופן כהה בספר חדש, והגופן השמור בספר קיים: ' + k);
  }

  // רקע שנוגע בקצה העמוד נמשך אל מעבר לקו החיתוך, ורק בצד שבו הוא נוגע: רקע של עמוד שלם, והפס האפור של השערים המובנים
  {
    const s = { ...S.settings, 'export-bleed-mm': 3, 'page-bg-h2-open-mode': 'color', 'page-bg-h2-open-color': '#f3e2bd', 'page-bg-h2-open-opacity': 100 };
    const x = S.typeset('שם הספר - ספר\nנושא - נושא\nשמירת זכויות - הכל שמור\nכותרת 1 - חלק ראשון - הוצאה\nכותרת 2 - א\n' + 'פסקה בגוף הספר. '.repeat(30), s, S.env);
    const rects = (bleed) => streams(S.R('output/export-api').exportPdfFromModel(x.pageModel, { ...s, 'export-bleed-mm': bleed }, anyFont, 'T').bytes)
      .flatMap((t) => [...t.matchAll(/(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+) re f/g)].map((m) => m.slice(1).map(Number)));
    const A = rects(3), B = rects(0), has = (L, q) => L.some((r) => r.every((v, i) => Math.abs(v - q[i]) < 0.4)), W = 595.3, HH = 841.9, b = 8.5;
    ok(has(A, [-b, -b, W + 2 * b, HH + 2 * b]) && has(B, [0, 0, W, HH]), 'רקע של עמוד שלם נמשך בארבעת הצדדים');
    ok(has(A, [-b, -b, W * 0.45 + b, HH + 2 * b]) && has(B, [0, 0, W * 0.45, HH]), 'הפס של גב השער נמשך לשמאל, למעלה ולמטה, ולא לתוך העמוד');
    ok(has(A, [W * 0.55, -b, W * 0.45 + b, HH + 2 * b]) && has(B, [W * 0.55, 0, W * 0.45, HH]), 'הפס של שער המשנה נמשך לימין, למעלה ולמטה, ולא לתוך העמוד');
  }

  const { parseCustomStyles } = H.R('extensions/style-schema'), valid = (trigger) => parseCustomStyles([{ id: 'a', trigger }]).ok;
  ok(valid({ linePrefix: 'ציטוט:', hidePrefix: true }) && !valid({ linePrefix: 'ציטוט:', hidePrefix: 'כן' }) && !valid({ pattern: 'א', hidePrefix: true }), 'בדיקת hidePrefix');

  console.log(`עבר: ${n} בדיקות, ${marks.length} סמנים, ${sides} עיטורים, הערות רציפות ב-${shared} עמודים, ${filled}/${last} שורות אחרונות מלאות, פסים מאוזנים ${a.all - a.bad}/${a.all} (בלי האיזון ${b.all - b.bad})`);
})().catch((e) => { console.error(e.stack.slice(0, 600)); process.exit(1); });
