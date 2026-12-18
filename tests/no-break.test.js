// node no-break.test.js <APP> <R2> [ספר] — ביטוי תורני אינו נשבר בין שורות: «רבי עקיבא», «סימן לז», «דף כ"ב ע"א». בגוף, בכותרות ובהערות
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3];
const { noBreakAfter: tie } = require(path.join(APP, 'engine/line/breaks'));
assert.strictEqual(typeof tie, 'function', 'breaks.noBreakAfter');

// ── הכללים ──
const yes = [
  ['רבי', 'עקיבא'], ['ורבי', 'יוחנן'], ['דרבי', 'מאיר'], ["ר'", 'יהודה'], ['ר׳', 'יהודה'], ['רבן', 'גמליאל'], ['רבינו', 'יונה'], ['רבנו', 'תם'], ['מרן', 'הב"י'], ['הרב', 'קוק'], ['רב', 'אשי'], ['(רבי', 'עקיבא)'],
  ['סימן', 'לז'], ['סימן', 'ל"ז'], ['סימן', 'ל״ז,'], ['(סימן', 'לז)'], ['בסימן', 'קכ"ג.'], ['ובסימן', 'א'], ['סימן', '37'], ["סי'", 'לז'], ['סי׳', 'לז'],
  ['סעיף', 'ג'], ["סע'", 'ג'], ['ס"ק', 'ה'], ['ס״ק', 'ה׳'], ['דף', 'ב'], ['דף', 'כ"ב'], ['בדף', 'ב.'], ['עמוד', 'קכ"ג'], ["עמ'", 'יב'], ['פרק', 'ד'], ['פרק', 'קמא'], ['אות', 'ו'],
  ['הלכה', 'ה'], ['משנה', 'ב'], ['פסוק', 'טו'], ['חלק', 'א'], ['כרך', 'ב'], ['שער', 'ג'], ['כלל', 'ד'], ['סימן', 'ער'], ['סימן', 'שדמ'],
  ['ב', 'ע"א'], ['כ"ב', 'ע״ב.'], ['קכג', 'ע"א)'], ['סימן', 'לז-לח'], ['סימן', 'לא'], ['בדף', 'לו'], ['חלק', 'ל"א'], ['כלל', 'ד'],
  ['ור׳', 'יוסי'], ['בס"ק', 'ג'], ['ס׳ק', 'ה'], ['"רבי', 'עקיבא'], ['כ׳ב', 'ע׳א'], ['סימן', 'ל׳ז'],
  // מספר באות סופית, ושני גרשים במקום גרשיים (ביקורת 18.12)
  ['סימן', 'ק"ן'], ['סימן', 'ק׳ן'], ['דף', 'ש"ך'], ['סימן', 'ת"ץ'], ['ק"ך', 'ע"א'], ["כ''ב", "ע''א"], ["ס''ק", 'ה'], ["ר''", 'יוחנן'], ["סי''", 'ה']
];
const no = [
  ['סימן', 'טוב'], ['דף', 'חדש'], ['פרק', 'זה'], ['אות', 'היא'], ['סעיף', 'קטן'], ['אמר', 'רבי'], ['לז', 'סעיף'], ['רבי:', 'עקיבא'], ['רבי,', 'ואמר'], ['סימן.', 'לז'],
  ['הרבה', 'מאוד'], ['מרבים', 'בשמחה'], ['דפים', 'ב'], ['אמר', 'ע"א'], ['רבי', ''], ['', 'עקיבא'], ['סימן', '.'], ['והנה', 'יש'], ['בזמן', 'הערב'],
  ['בכלל', 'לא'], ['מכלל', 'של'], ['חלק', 'לו'], ['ר"ב', 'אמר'], ['קרבן', 'פסח'], ['ושו"ר', 'בשיטמ"ק'], ['ושו׳ר', 'כתב'], ['מהר"ר', 'יוסף'], ['בס"ע', 'ג'], ['ב', 'עא'],
  ['סימן', 'שם'], ['סימן', 'קן'], ['פרק', 'רם'], ["כ'''ב", "ע'''א"]
];
for (const [a, b] of yes) assert(tie(a, b), `אמור להיצמד: «${a} ${b}»`);
for (const [a, b] of no) assert(!tie(a, b), `אינו אמור להיצמד: «${a} ${b}»`);

(async () => {
  let checks = 0; const ok = (c, m) => { assert(c, m); checks++; };
  const W = 'והנה יש לדקדק בלשון המשנה מדוע פתח דווקא בזמן הערב ולא בזמן הבוקר ונראה לבאר בזה טעם נכון'.split(' ');
  const P = ['רבי עקיבא', 'סימן לז', 'דף כ"ב ע"א', 'סעיף ג', 'ורבי יוחנן', 'בסימן קכ"ג', 'פרק ד', 'רבן גמליאל', 'ס"ק ה', 'הרב קוק', 'עמוד יב'];
  // ביטוי אחרי 2 עד 8 מילים רגילות, כך שהביטויים נופלים בכל מקום בשורה
  const run = (i, n) => Array.from({ length: n }, (_, j) => `${W.slice(0, 2 + (i * 5 + j * 3) % 7).join(' ')} ${P[(i * 3 + j) % P.length]}`).join(' ');
  const paras = Array.from({ length: 54 }, (_, i) => ({ body: `${run(i, 10)} ${W.slice(0, 5).join(' ')}.`, note: i % 2 ? `${run(i + 7, 3 + i % 6)} ${W.slice(0, 3).join(' ')}.` : '' }));
  const lines = ['שם הספר - בדיקה', '', 'כותרת 1 - חלק ראשון'];
  paras.forEach((p, i) => {
    if (i % 9 === 0) lines.push(`כותרת 2 - בענין מה שאמר רבי עקיבא בסימן לז סעיף ג ובדף כ"ב ע"א ועוד ענינים שונים ${'אבגדהו'[i / 9]}`);
    if (i % 9 === 4) lines.push('כותרת 3 - מה שכתב רבן גמליאל בסימן קכ"ג סעיף ג');
    const w = p.body.split(' ');
    lines.push(p.note ? `${w.slice(0, 9).join(' ')} [${p.note}] ${w.slice(9).join(' ')}` : p.body);
  });
  const text = lines.join('\n');
  const bodies = new Set(paras.map((p) => p.body));

  /** ביטויים שנשברו בין שורות, מילים שחורגות מהשורה, והטקסט של כל פסקה כפי שהוא נקרא בעמודים */
  function look(r) {
    const split = [], over = [], byTok = new Map();
    const rtl = (a, b) => b.x - a.x; // סדר הקריאה: מימין לשמאל. המילה הראשונה המוגדלת נשמרת אחרונה ברשימה
    for (const p of r.pageModel.pages) {
      for (const l of p.lines) {
        if (l.area !== 'column' && l.area !== 'spanning') continue;
        // המילה הראשונה המוגדלת עומדת מימין לשורות שהוצרו בשבילה, ולכן אינה נמדדת מול רוחב השורה
        for (const w of l.words) if (w.fontKey !== 'window' && (w.x < l.x - 0.6 || w.x + w.w > l.x + l.w + 0.6)) over.push(`${l.kind}: ${w.text}`);
        const words = l.words.filter((w) => !w.mk).sort(rtl);
        if (l.sourceTokenId == null || !words.length) continue;
        const prev = byTok.get(l.sourceTokenId);
        if (prev && tie(prev.last, words[0].text)) split.push(`${l.kind}: ${prev.last} | ${words[0].text}`);
        byTok.set(l.sourceTokenId, { kind: l.kind, last: words[words.length - 1].text, all: (prev ? prev.all + ' ' : '') + words.map((w) => w.text).join(' ') });
      }
      for (const f of p.footnotes || []) {
        let row = null, last = null;
        for (const w of f.words.filter((x) => !x.mk).sort((a, b) => a.baselineY - b.baselineY || rtl(a, b))) {
          if (w.x < f.x - 0.6 || w.x + w.w > f.x + f.w + 0.6) over.push(`הערה: ${w.text}`);
          if (last && w.baselineY !== row && tie(last, w.text)) split.push(`הערה: ${last} | ${w.text}`);
          row = w.baselineY; last = w.text;
        }
      }
    }
    return { split, over, paragraphs: [...byTok.values()].filter((v) => v.kind === 'paragraph').map((v) => v.all) };
  }

  for (const impl of ['table', 'shaped']) {
    const H = await require('./engine-harness')(APP, R2, { 'measure-impl': impl });
    const go = (s) => H.typeset(text, { ...H.settings, ...s }, H.env);
    const off = go({}), on = go({ 'no-break-phrases': true }), A = look(off), Bk = look(on);
    ok(off.contentPreserved && on.contentPreserved, impl + ': התוכן נשמר');
    ok(go({ 'no-break-phrases': false }).modelSha === off.modelSha, impl + ': כבוי = כמו בלי ההגדרה');
    ok(A.paragraphs.length === paras.length && A.paragraphs.every((t) => bodies.has(t)), impl + ': סדר המילים בבדיקה עצמה');
    ok(Bk.paragraphs.length === paras.length && Bk.paragraphs.every((t) => bodies.has(t)), impl + ': סדר המילים לא השתנה');
    ok(A.split.length >= 10, `${impl}: בלי ההגדרה ביטויים נשברים (${A.split.length}), אחרת הבדיקה אינה בודקת דבר`);
    ok(A.split.some((s) => s.startsWith('הערה')) && A.split.some((s) => s.startsWith('paragraph')), impl + ': גם בגוף וגם בהערות');
    assert.deepStrictEqual(Bk.split, [], impl + ': עם ההגדרה אף ביטוי אינו נשבר'); checks++;
    assert.deepStrictEqual([A.over, Bk.over], [[], []], impl + ': אף מילה אינה חורגת מהשורה'); checks++;
    ok(Math.abs(on.pageModel.pages.length - off.pageModel.pages.length) <= 1, impl + ': מספר העמודים כמעט אינו משתנה');
    console.log(`${impl}: נשברו ${A.split.length} ביטויים בלי ההגדרה, 0 איתה; עמודים ${off.pageModel.pages.length} → ${on.pageModel.pages.length}`);
    // כותרות צד והערות סיום נשברות באותו קוד של ההערות, וגם בהן ביטוי אינו נפרד
    const P7 = 'והנה יש לדקדק בלשון המשנה מדוע פתח דווקא בזמן הערב ולא בזמן הבוקר ונראה לבאר בזה טעם נכון. ';
    const sideTitles = ['דעת רבי עקיבא בסימן לז ודעת רבי יהודה בסעיף ה', 'עיין סימן קכג ובדף כ״ב ע״א דברי רבי מאיר', 'שיטת רבן גמליאל ורבי יהושע בפרק ג משנה ד', 'ביאור דברי רבי שמעון בסימן רלה סעיף יב'];
    const sideText = ['שם הספר - בדיקה', '', 'כותרת 2 - סימן ראשון'];
    for (let i = 0; i < 24; i++) sideText.push('כותרת 7 - ' + sideTitles[i % 4], P7.repeat(5 + (i % 4)) + '[עיין בדברי רבי עקיבא בסימן לז סעיף ה ובדברי רבי יהודה בדף כ״ב ע״א ובסימן קכג ס״ק ה ' + 'מילה '.repeat(i % 7) + 'ועיין עוד רבי מאיר בפרק ג]');
    const margins = (r) => {
      const c = { 'side-note': 0, 'endnote-note': 0 }; let prev = null;
      for (const p of r.pageModel.pages) for (const l of p.lines) {
        if (!(l.kind in c)) { prev = null; continue; }
        const ws = l.words.filter((w) => !w.mk).sort((a, b) => b.x - a.x); if (!ws.length) continue;
        const key = l.kind + '|' + (l.sourceTokenId || '');
        if (prev && prev.key === key && tie(prev.last, ws[0].text)) c[l.kind]++;
        prev = { key, last: ws[ws.length - 1].text };
      }
      return c;
    };
    const sgo = (s) => H.typeset(sideText.join('\n'), { ...H.settings, 'note-placement-mode': 'endnotes', 'endnote-scope': 'book', ...s }, H.env);
    const s0 = sgo({}), s1 = sgo({ 'no-break-phrases': true }), M0 = margins(s0), M1 = margins(s1);
    ok(s0.contentPreserved && s1.contentPreserved, impl + ': התוכן של כותרות הצד והערות הסיום נשמר');
    ok(M0['side-note'] >= 5 && M0['endnote-note'] >= 1, `${impl}: בלי ההגדרה ביטויים נשברים בכותרות צד (${M0['side-note']}) ובהערות סיום (${M0['endnote-note']})`);
    assert.deepStrictEqual(M1, { 'side-note': 0, 'endnote-note': 0 }, impl + ': בכותרות צד ובהערות סיום אף ביטוי אינו נשבר'); checks++;
    if (!process.argv[4]) continue;
    // ספר אמיתי: שם המתכנן פותח פסקאות לעוד שורה ומאזן טורים, וגם אז ביטוי אינו נפרד
    const book = fs.readFileSync(process.argv[4], 'utf8'), b0 = H.typeset(book, { ...H.settings }, H.env), b1 = H.typeset(book, { ...H.settings, 'no-break-phrases': true }, H.env);
    const B0 = look(b0), B1 = look(b1);
    ok(b1.contentPreserved, impl + ': התוכן של הספר נשמר');
    ok(B0.split.length >= 5, `${impl}: בספר נשברים ביטויים בלי ההגדרה (${B0.split.length})`);
    assert.deepStrictEqual(B1.split, [], impl + ': בספר אף ביטוי אינו נשבר'); checks++;
    assert.deepStrictEqual(B1.over, B0.over, impl + ': בספר אין חריגה חדשה מהשורה'); checks++;
    ok(Math.abs(b1.pageModel.pages.length - b0.pageModel.pages.length) <= 2, impl + ': מספר העמודים בספר כמעט אינו משתנה');
    console.log(`${impl}, ספר: נשברו ${B0.split.length} ביטויים בלי ההגדרה, 0 איתה; עמודים ${b0.pageModel.pages.length} → ${b1.pageModel.pages.length}`);
    // שם חלק ששער החלק צורך: ביטוי בשמו אינו דוחף את פתיחת החלק לעמוד רגיל (ביקורת 18.12, אותיות 20)
    const gate = book.replace('כותרת 1 מספר 2 - שמן ראשי - על מצות תפילין', 'כותרת 1 מספר 2 - שמן ראשי - רבן על מצות תפילין');
    const g0 = H.typeset(gate, { ...H.settings, 'body-font-size-pt': 20 }, H.env), g1 = H.typeset(gate, { ...H.settings, 'body-font-size-pt': 20, 'no-break-phrases': true }, H.env);
    const gates = (r) => r.pageModel.pages.filter((p) => p.type === 'shaar-sub').length;
    ok(g1.contentPreserved && gates(g1) === gates(g0), `${impl}: שם חלק עם ביטוי נשאר בשער שלו (${gates(g0)} → ${gates(g1)})`);
  }
  console.log(`עבר: ${yes.length + no.length} כללים, ${checks} בדיקות`);
})().catch((e) => { console.error(e.stack ? e.stack.slice(0, 900) : e); process.exit(1); });
