// node header-short.test.js <APP> <R2> [ספר גדול] — כותרת עליונה ארוכה מתקצרת ואינה נוגעת בחלקים האחרים (header-long-title)
const path = require('path'), fs = require('fs'), assert = require('assert');
const APP = path.resolve(process.argv[2] || '.'), R2 = process.argv[3];
let checks = 0;
const ok = (c, m) => { assert(c, m); checks++; };

(async () => {
  const W = 'והנה יש לדקדק בלשון המשנה מדוע פתח דווקא בזמן הערב ולא בזמן הבוקר ונראה לבאר בזה טעם נכון'.split(' ');
  const para = (n) => Array.from({ length: n }, (_, i) => W[i % W.length]).join(' ') + '.';
  const body = (k) => Array.from({ length: k }, (_, i) => para(150 + (i % 4) * 20));
  const LONG = 'בענין הזכרת שבת ור"ח בברהמ"ז של סע"ש בשבת שחל להיות בער"ח'; // שם הסימן מעמודים 587–592 בספר הגדול
  const PHRASE = 'בענין מה שכתבו התוספות בשם רבינו תם ובשם רבי יצחק בסימן לז ובסימן קכג לענין ברכה';
  const SHORT = 'דיני מוקצה';
  const text = ['שם הספר - מקום בינה', '', 'כותרת 1 - חלק ראשון ארוך מאוד שנכתב כדי לבדוק את הכותרת העליונה כשהיא ארוכה',
    'כותרת 2 - ' + SHORT, ...body(14), 'כותרת 2 - ' + LONG + '.', ...body(14), 'כותרת 2 - ' + PHRASE, ...body(14)].join('\n');

  // הרווח הקטן ביותר בין שני חלקים של הכותרת העליונה באותו עמוד, והטקסט שבמרכז
  const heads = (r) => r.pageModel.pages.filter((p) => p.header && p.header.slots.length).map((p) => {
    const s = p.header.slots.slice().sort((a, b) => a.x - b.x);
    let gap = Infinity; for (let i = 0; i + 1 < s.length; i++) gap = Math.min(gap, s[i + 1].x - (s[i].x + s[i].w));
    return { page: p.index, gap, by: Object.fromEntries(s.map((x) => [x.pos, x.text])), left: Math.min(...s.map((x) => x.x)), right: Math.max(...s.map((x) => x.x + x.w)), width: p.geometry && p.geometry.width };
  });
  const bodyOf = (r) => JSON.stringify(r.pageModel.pages.map((p) => [p.lines.map((l) => [l.id, l.x, l.y, l.words.map((w) => [w.text, w.x])]), p.footnotes]));
  const TOUCH = 8; // 6 נקודות: הסף של הכלי hdr.py (הקוד שומר רווח של 1em)

  for (const impl of ['table', 'shaped']) {
    const H = await require('./engine-harness')(APP, R2, { 'measure-impl': impl });
    const go = (s) => H.typeset(text, { ...H.settings, ...s }, H.env);
    const full = go({}), A = heads(full);
    ok(full.contentPreserved, impl + ': התוכן נשמר');
    ok(go({ 'header-long-title': 'full' }).modelSha === full.modelSha, impl + ': «כמו שהיא» = כמו בלי ההגדרה');
    const longPages = A.filter((h) => h.by.center === LONG + '.'), phrasePages = A.filter((h) => h.by.center === PHRASE), shortPages = A.filter((h) => h.by.center === SHORT);
    ok(longPages.length >= 2 && phrasePages.length >= 2 && shortPages.length >= 2, `${impl}: לכל סימן כמה עמודים (${shortPages.length}, ${longPages.length}, ${phrasePages.length})`);
    ok(longPages.every((h) => h.gap < TOUCH), `${impl}: בלי ההגדרה השם הארוך נוגע בשם הספר (${longPages[0].gap.toFixed(1)}), אחרת הבדיקה אינה בודקת דבר`);
    ok(shortPages.every((h) => h.gap >= TOUCH), impl + ': שם קצר אינו נוגע');

    for (const [mode, tail] of [['dots', '...'], ['vechu', ' וכו׳']]) {
      const r = go({ 'header-long-title': mode }), B = heads(r);
      ok(r.contentPreserved, `${impl}/${mode}: התוכן נשמר`);
      ok(bodyOf(r) === bodyOf(full), `${impl}/${mode}: הגוף וההערות לא זזו`);
      ok(B.length === A.length, `${impl}/${mode}: אותם עמודים עם כותרת עליונה`);
      const bad = B.filter((h) => h.gap < TOUCH);
      assert.deepStrictEqual(bad.map((h) => [h.page, Math.round(h.gap), h.by.center]), [], `${impl}/${mode}: אף חלק אינו נוגע בחלק אחר`); checks++;
      for (const [i, h] of B.entries()) {
        const was = A[i].by.center, now = h.by.center;
        ok(h.by.right === A[i].by.right && h.by.left === A[i].by.left, `${impl}/${mode}: שם הספר לא השתנה`);
        if (was === SHORT) { ok(now === SHORT, `${impl}/${mode}: שם קצר נשאר כמו שהוא`); continue; }
        if (was !== LONG + '.' && was !== PHRASE) continue;
        ok(now !== was && now.endsWith(tail), `${impl}/${mode}: השם הארוך קוצר ומסתיים ב«${tail.trim()}» (${now})`);
        const kept = now.slice(0, -tail.length).split(' '), all = was.split(' ');
        ok(kept.length >= 2 && kept.length < all.length && kept.every((w, k) => w === all[k].replace(/[.,:;]+$/, '') || w === all[k]), `${impl}/${mode}: נשארו המילים הראשונות, בשלמותן (${now})`);
        ok(!/[,;:(\-–—]$/.test(kept[kept.length - 1]), `${impl}/${mode}: הקיצור אינו מסתיים בסימן פיסוק`);
        ok(!/^ו?(?:של|את|על|אל|עם|או|כי|אם|מן|בין|כל)$/.test(kept[kept.length - 1]), `${impl}/${mode}: הקיצור אינו מסתיים במילת יחס (${now})`);
        // אין חותכים בתוך ביטוי: לא «…רבינו» בלי «תם», ולא «…בסימן» בלי מספרו
        ok(!/^(?:ו?ב?(?:רבי|רבינו|בסימן|ובסימן|בשם|ובשם))$/.test(kept[kept.length - 1]) || kept[kept.length - 1].startsWith('בשם') || kept[kept.length - 1].startsWith('ובשם'), `${impl}/${mode}: הקיצור אינו נחתך בתוך ביטוי (${now})`);
      }
      if (mode === 'dots') console.log(`${impl}: «${B.find((h) => A[B.indexOf(h)].by.center === LONG + '.').by.center}» · «${B.find((h) => A[B.indexOf(h)].by.center === PHRASE).by.center}»`);
    }

    // שתי כותרות: החלק מימין והסימן משמאל, ושתיהן ארוכות. הן מתקצרות עד שאינן נוגעות
    const two = { 'header-preset': 'two-headings', 'hdr-h1-title-mode': 'full' };
    const t0 = heads(go(two)), t1 = heads(go({ ...two, 'header-long-title': 'dots' }));
    if (t0.some((h) => h.gap < TOUCH)) {
      assert.deepStrictEqual(t1.filter((h) => h.gap < TOUCH).map((h) => [h.page, Math.round(h.gap)]), [], impl + ': בתבנית שתי כותרות אף חלק אינו נוגע'); checks++;
    }
    ok(t1.every((h) => h.left >= 0 && (!h.width || h.right <= h.width)), impl + ': הכותרת העליונה אינה יוצאת מהעמוד');
    // חלק שממורכז על עוגן אינו יוצא משטח הטקסט אחרי הקיצור
    const r1 = go({ ...two, 'header-long-title': 'dots' });
    const out = r1.pageModel.pages.filter((p) => p.header && p.geometry && p.geometry.columns).flatMap((p) => {
      const L = Math.min(...p.geometry.columns.map((c) => c.x)), R = Math.max(...p.geometry.columns.map((c) => c.x + c.w));
      return p.header.slots.filter((s) => s.text.split(' ').length > 1 && (s.x < L - 1 || s.x + s.w > R + 1)).map((s) => [p.index, s.pos, s.text]);
    });
    assert.deepStrictEqual(out, [], impl + ': בתבנית שתי כותרות הכותרת נשארת בשטח הטקסט'); checks++;
  }

  // הספר הגדול: בעמודים 587–592 שם הסימן נגע בשם הספר
  if (process.argv[4]) {
    const H = await require('./engine-harness')(APP, R2, { 'measure-impl': 'shaped' });
    const book = fs.readFileSync(process.argv[4], 'utf8');
    const a = heads(H.typeset(book, { ...H.settings }, H.env)), b = heads(H.typeset(book, { ...H.settings, 'header-long-title': 'dots' }, H.env));
    const before = a.filter((h) => h.gap < TOUCH), after = b.filter((h) => h.gap < TOUCH);
    ok(before.length >= 1, `בספר הגדול יש עמודים שבהם הכותרת נוגעת (${before.length})`);
    assert.deepStrictEqual(after.map((h) => [h.page, Math.round(h.gap), h.by.center]), [], 'בספר הגדול אף כותרת עליונה אינה נוגעת'); checks++;
    const changed = b.filter((h, i) => JSON.stringify(h.by) !== JSON.stringify(a[i].by));
    ok(changed.length === before.length, `בספר הגדול השתנו רק העמודים שבהם הכותרת נגעה (${changed.length} מול ${before.length})`);
    console.log(`ספר גדול: ${a.length} עמודים עם כותרת עליונה, ${before.length} נגעו, ${after.length} אחרי הקיצור · «${changed[0].by.center}»`);
  }
  console.log(`עבר: ${checks} בדיקות`);
})().catch((e) => { console.error(e.stack ? e.stack.slice(0, 1200) : e); process.exit(1); });
