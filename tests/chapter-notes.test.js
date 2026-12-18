// node chapter-notes.test.js <APP> <R2> — הערות סיום בסוף כל פרק (endnote-scope = chapter): מקום, סדר, מראה, מספור ושימור התוכן
const path = require('path'), assert = require('assert');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3];
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  const W = 'מאימתי קורין את שמע בערבין משעה שהכהנים נכנסים לאכול בתרומתן עד סוף האשמורה הראשונה דברי רבי אליעזר. ';
  const note = (id) => `[ביאור ${id} על הדברים האלה (עיין שם היטב) ועוד כמה מילים, כדי שההערה תהיה ארוכה משורה אחת.] `;
  const para = (ids) => W.repeat(2) + ids.map(note).join(W) + W.repeat(3);
  // ארבעה פרקים בשני חלקים: בפרק השני יש גם שורת «הערת סיום», ובשלישי אין הערות כלל
  const CH = [
    { head: 'כותרת 2 - סימן ראשון', paras: [['ציוןאא'], ['ציוןאב'], ['ציוןאג', 'ציוןאד']] },
    { head: 'כותרת 2 - סימן שני', paras: [['ציוןבא'], [], ['ציוןבב']], visible: 'גלויהבג הערה שנכתבה בשורה משלה.' },
    { head: 'כותרת 2 - סימן שלישי', paras: [[], []] },
    { part: 'כותרת 1 - חלק שני', head: 'כותרת 2 - סימן רביעי', paras: [['ציוןדא'], ['ציוןדב']] }
  ];
  const text = 'כותרת 1 - חלק ראשון\n' + CH.map((c) => (c.part ? c.part + '\n' : '') + c.head + '\n' + c.paras.map(para).join('\n') + '\n' + (c.visible ? 'הערת סיום - ' + c.visible + '\n' : '')).join('');
  const ids = CH.map((c) => [...c.paras.flat(), ...(c.visible ? [c.visible.split(' ')[0]] : [])]);

  const END = { 'note-placement-mode': 'endnotes', 'endnote-scope': 'book' }, CHAP = { ...END, 'endnote-scope': 'chapter' };
  const run = (set) => H.typeset(text, { ...H.settings, ...set }, H.env);
  /** שורות הגוף של הספר בסדר הקריאה */
  const flow = (r) => r.pageModel.pages.flatMap((p) => p.lines.filter((l) => (l.area === 'column' || l.area === 'spanning') && l.words.length)
    .sort((a, b) => (a.area === 'spanning' ? -1 : a.col) - (b.area === 'spanning' ? -1 : b.col) || a.y - b.y).map((l) => ({ ...l, pageType: p.type, geo: p.geometry })));
  const textOf = (l) => l.words.map((w) => w.text).join(' ');
  const count = (lines, word) => lines.reduce((s, l) => s + l.words.filter((w) => String(w.text).includes(word)).length, 0);

  // ── בלי האפשרות דבר אינו משתנה ──
  // ברירת המחדל: בסוף כל פרק (הכרעת מוטי, 18.12.2026). «בסוף הספר» — כמו קודם
  const book = run(END), byDefault = H.typeset(text, { ...H.settings, 'note-placement-mode': 'endnotes' }, H.env), chap = run(CHAP);
  ok(book.pageModel.pages.some((p) => p.type === 'endnotes'), 'בסוף הספר: עמודי הערות בסוף הספר');
  ok(H.R('core/settings-registry').getDefaultSettings()['endnote-scope'] === 'chapter', 'ברירת המחדל: בסוף כל פרק');
  const io = H.R('output/project-io'), saved = { ...H.R('core/settings-registry').getDefaultSettings() }; delete saved['endnote-scope'];
  ok(io.mergeWithDefaults(io.migrate(saved)).merged['endnote-scope'] === 'book', 'ספר שנשמר לפני ההגדרה נפתח עם ההערות בסוף הספר, כמו שנשמר');
  ok(byDefault.modelSha === chap.modelSha && !byDefault.pageModel.pages.some((p) => p.type === 'endnotes'), 'בלי בחירה: ההערות בסוף כל פרק');
  const foot = run({}), footChap = run({ 'endnote-scope': 'chapter' });
  ok(foot.modelSha === footChap.modelSha, 'בהערות שוליים ההגדרה אינה משפיעה');
  const inl = run({ 'note-placement-mode': 'inline' }), inlChap = run({ 'note-placement-mode': 'inline', 'endnote-scope': 'chapter' });
  ok(inl.modelSha === inlChap.modelSha, 'בהערות בתוך הטקסט ההגדרה אינה משפיעה');

  // ── הערות בסוף כל פרק ──
  const r = run(CHAP), lines = flow(r), notes = lines.filter((l) => l.chapterNote === 'note'), titles = lines.filter((l) => l.chapterNote === 'title');
  ok(r.contentPreserved === true, 'התוכן נשמר');
  ok(r.pageModelValidation.violations.length === 0, 'מודל העמודים תקין: ' + JSON.stringify(r.pageModelValidation.violations.slice(0, 3)));
  ok(r.pageItemValidation.violations.length === 0, 'פריטי העמוד תקינים: ' + JSON.stringify(r.pageItemValidation.violations.slice(0, 3)));
  ok(!r.pageModel.pages.some((p) => p.type === 'endnotes') && !(r.endnotePagesInfo.pages || []).length, 'אין עמודי הערות בסוף הספר');
  for (const id of ids.flat()) ok(count(lines, id) === 1 && count(notes, id) === 1, `ההערה ${id} נדפסת פעם אחת, בין הערות הפרק: ${count(lines, id)} / ${count(notes, id)}`);
  ok(titles.length === 3 && titles.every((l) => textOf(l) === 'הערות'), `כותרת «הערות» לכל פרק שיש בו הערות: ${titles.map(textOf)}`);

  // המקום: אחרי הטקסט של הפרק ולפני הכותרת של הפרק הבא
  const heads = lines.map((l, i) => (l.kind === 'heading' && l.level === 2 ? i : -1)).filter((i) => i >= 0);
  const firstOf = (word) => lines.findIndex((l) => l.words.some((w) => String(w.text).includes(word)));
  CH.forEach((c, k) => {
    const from = firstOf(c.head.split(' ').pop()), next = k + 1 < CH.length ? firstOf(CH[k + 1].head.split(' ').pop()) : lines.length;
    ok(from >= 0 && heads.includes(from) && next > from, `הפרק ${k + 1} נמצא`);
    const inside = lines.slice(from, next), mine = inside.filter((l) => l.chapterNote), body = inside.filter((l) => !l.chapterNote);
    if (!ids[k].length) { ok(!mine.length, `בפרק ${k + 1} אין הערות, ולכן אין בו כותרת «הערות»`); return; }
    ok(ids[k].every((id) => count(mine, id) === 1), `הערות הפרק ${k + 1} נדפסות בתוך הפרק שלהן`);
    ok(inside.indexOf(mine[0]) > inside.indexOf(body[body.length - 1]), `הערות הפרק ${k + 1} באות אחרי כל הטקסט שלו`);
    ok(mine[0].chapterNote === 'title' && mine.slice(1).every((l) => l.chapterNote === 'note'), `בפרק ${k + 1}: כותרת אחת ואחריה ההערות`);
    const order = ids[k].map((id) => mine.findIndex((l) => count([l], id)));
    ok(order.every((v, i) => !i || v > order[i - 1]), `בפרק ${k + 1} ההערות לפי סדר הופעתן: ${order}`);
  });

  // המראה: כמו הערות הסיום הרגילות (גופן, גודל וצבע), בתוך הטור, והאות בתחילת ההערה
  const bookNote = book.pageModel.pages.flatMap((p) => p.lines).find((l) => l.kind === 'endnote-note').words.find((w) => !/^[א-ת]{1,3}\.$/.test(w.text));
  // בעמודי ההערות הגופן נקרא בתפקידו (fnbody = f-note-body-font); כאן בשם המשפחה עצמה — אותו גופן
  const noteFamily = H.settings['f-note-body-font'], sizeOf = (w, l) => (w.sizePt != null ? w.sizePt : l.sizePt);
  ok(bookNote.fontKey === 'fnbody', 'בעמודי ההערות: גופן ההערות');
  ok(notes.every((l) => l.words.every((w) => w.fontKey === noteFamily && Math.abs(sizeOf(w, l) - bookNote.sizePt) < 1e-6)), `גופן וגודל כמו בעמודי ההערות: ${noteFamily} ${bookNote.sizePt}`);
  ok(notes.every((l) => l.words.every((w) => w.x >= l.geo.columns[l.col].x - 0.6 && w.x + w.w <= l.geo.columns[l.col].x + l.geo.columns[l.col].w + 0.6)), 'ההערות אינן יוצאות מהטור');
  ok(notes.every((l) => l.h < lines.find((b) => b.kind === 'paragraph' && !b.chapterNote).h), 'שורת הערה נמוכה משורת גוף');
  const starts = notes.filter((l) => l.words.some((w) => w.label));
  ok(starts.length === ids.flat().length - 1, `לכל הערה שיש לה סמן בגוף יש אות בתחילתה: ${starts.length}`);
  ok(starts.every((l) => { const w = l.words.find((x) => x.label), c = l.geo.columns[l.col]; return Math.abs(w.x + w.w - (c.x + c.w)) < 0.6 && l.words.every((x) => x === w || x.x + x.w <= w.x + 0.01); }), 'האות עומדת בשפה הימנית של הטור, לפני הטקסט');
  const anchors = lines.filter((l) => !l.chapterNote).flatMap((l) => l.words.filter((w) => w.mk).map((w) => String(w.text)));
  const labels = starts.map((l) => String(l.words.find((w) => w.label).text).replace(/\.$/, ''));
  ok(anchors.length === labels.length && anchors.every((a, i) => a === labels[i]), `האותיות שבגוף הן האותיות שבהערות: ${anchors} | ${labels}`);
  ok(String(labels) === 'א,ב,ג,ד,ה,ו,א,ב', `המספור לפי חלק, כמו תמיד: ${labels}`);

  const red = run({ ...CHAP, 'f-note-body-color': '#aa0000' }), redLines = flow(red);
  const isRed = (w) => Array.isArray(w.color) && Math.abs(w.color[0] - 2 / 3) < 0.01 && !w.color[1] && !w.color[2];
  ok(redLines.filter((l) => l.chapterNote === 'note').every((l) => l.words.every(isRed)), 'הצבע שנבחר להערות חל על הערות הפרק');
  ok(redLines.filter((l) => !l.chapterNote).every((l) => !l.words.some(isRed)), 'ורק עליהן');
  ok(JSON.stringify(lines.map((l) => [l.x, l.y, l.w])) === JSON.stringify(redLines.map((l) => [l.x, l.y, l.w])), 'צבע אינו מזיז דבר');

  // ── מספור מחדש בכל פרק ──
  const per = flow(run({ ...CHAP, 'footnote-reset-policy': 'chapter' }));
  const perLabels = per.filter((l) => l.chapterNote === 'note').flatMap((l) => l.words.filter((w) => w.label).map((w) => String(w.text).replace(/\.$/, '')));
  ok(String(perLabels) === 'א,ב,ג,ד,א,ב,א,ב', `footnote-reset-policy = chapter: המספור מתחיל מחדש בכל פרק: ${perLabels}`);

  // ── מקרי קצה (ביקורת) ──
  const e1 = H.typeset('כותרת 2 - סימן א\n' + W + '[] ' + W + '[ריקהבדיקה רגילה] ' + W, { ...H.settings, ...CHAP }, H.env), e1n = flow(e1).filter((l) => l.chapterNote === 'note');
  ok(e1.contentPreserved === true && e1n.some((l) => l.words[0].label && l.words.slice(1).every((w) => !String(w.text).trim())), 'הערה ריקה: התוכן נשמר, והאות נדפסת לבדה כמו בעמודי ההערות');
  const cs = [{ id: 'en', trigger: { linePrefix: 'סיום:', hidePrefix: true }, layoutMode: 'endnote', style: {}, counter: { enabled: true, format: 'decimal' } }];
  const c1 = H.typeset('כותרת 2 - סימן א\n' + W + '\nסיום: הערהמונה בסגנון מותאם.\n' + W, { ...H.settings, ...CHAP, _customStyles: cs }, H.env);
  const c1n = flow(c1).filter((l) => l.chapterNote === 'note' && l.words.some((w) => w.label));
  ok(c1.contentPreserved === true && c1n.length === 1 && String(c1n[0].words.find((w) => w.label).text) === '1.', 'פסקה בסגנון «הערת סיום» עם מונה: המונה נדפס בתחילתה');
  const { typesetChapter } = H.R('core/chapter-typeset');
  const ttl = 'כותרת 1 - חלק\nהערות סיום - ביאורים\n' + ['א', 'ב', 'ג'].map((k) => 'כותרת 2 - סימן ' + k + '\n' + W + '[ביאור ' + k + '] ' + W + '\n').join('');
  const full = H.typeset(ttl, { ...H.settings, ...CHAP }, H.env);
  const titlesOf = (r) => r.pageModel.pages.flatMap((p) => p.lines.filter((l) => l.chapterNote === 'title').map(textOf));
  ok(String(titlesOf(full)) === 'ביאורים,ביאורים,ביאורים', 'הוראת «הערות סיום - כותרת» חלה על כל פרקי החלק');
  if (typeof typesetChapter === 'function') {
    const st = full.chapterStates.find((x) => x.level === 2 && x.noteTitle);
    ok(!!st && st.noteTitle === 'ביאורים', 'מצב הפרק שומר את כותרת ההערות של החלק');
  }

  console.log(`עבר: ${n} בדיקות`);
})().catch((e) => { console.error(e.stack.slice(0, 900)); process.exit(1); });
