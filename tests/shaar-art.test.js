// node shaar-art.test.js <APP> <R2> — שער שנבחר מצויר והטקסט בתיבה שלו; ברירת המחדל לא זזה; הניקוי לא פוגע בציור
const fs = require('fs'), path = require('path'), assert = require('assert');
const [, , APP, R2] = process.argv;
(async () => {
  const H = await require('./engine-harness')(APP, R2, {});
  const { registerAssets } = H.R('decoration/asset-registry'), { sanitizeSvg } = H.R('decoration/svg-sanitize');
  const load = (f) => JSON.parse(fs.readFileSync(path.join(APP, 'ui/public/assets/imud', f), 'utf8'));
  const text = ['שם הספר - מקום בינה', 'נושא - הוצאה - רשויות', 'שם המחבר - פלוני', 'שמירת זכויות - הכל שמור', '', 'כותרת 1 - חלק ראשון - הוצאה', 'כותרת 2 - סימן ראשון', 'והנה אף על פי שנתבאר הדבר. '.repeat(20)].join('\n');
  const run = (s) => H.typeset(text, { ...H.settings, ...s }, {}).pageModel.pages.filter((p) => p.shaar);
  const libs = {};
  for (const r of ['main', 'sub', 'back']) {
    libs[r] = load(`shaar_${r}.json`);
    assert.deepStrictEqual(load(`shaar_${r}.index.json`), JSON.parse(JSON.stringify(libs[r].map(({ id, name, box }) => ({ id, name, box })))), 'האינדקס אינו תואם לספרייה: ' + r);
    // סט 40 הוא העיצוב המובנה, כל עוד לא הוגדרה לו תיבה בדף העורך
    for (const d of libs[r]) if (/^ext_40_/.test(d.id)) delete d.box;
    registerAssets('shaar-' + r, libs[r]);
    for (const d of libs[r]) {
      assert(d.box || /^ext_40_/.test(d.id), 'שער בלי תיבת טקסט: ' + d.id);
      // הרקע של הציור מכסה את כל העמוד. ב-18 ציורים נשמר הגודל של עורך הציורים (788×600) במקום 100%, והרקע כיסה חצי עמוד
      const [, , W, HH] = /viewBox="([^"]+)"/.exec(d.svg)[1].split(/\s+/).map(Number), bg = (/<rect\b[^>]*\/>/.exec(d.svg.slice(Math.max(0, d.svg.lastIndexOf('</defs>')))) || [''])[0];
      const size = (k) => Number((new RegExp(`\\s${k}="([\\d.]+)"`).exec(bg) || [])[1]);
      assert(!(/fill="#f[0-9a-f]f[0-9a-f]f[0-9a-f]"/i.test(bg) && !/rx=|stroke=/.test(bg) && size('height') < HH * 0.6 && size('height') > HH * 0.4 && size('width') > W * 0.4), 'רקע על חצי עמוד: ' + d.name + ' ' + r);
      const { svg } = sanitizeSvg(d.svg);
      for (const k of ['viewBox', 'preserveAspectRatio', 'linearGradient', 'clipPath', '<filter', 'href=']) assert.strictEqual(svg.split(k).length, d.svg.split(k).length, `${k} נמחק מ-${d.id}`);
    }
  }
  const bad = sanitizeSvg('<svg viewBox="0 0 1 1" onload="x()"><script>1</script><feImage href="http://a/b"/><use href="http://a/b#c"/><image href="javascript:1"/></svg>').svg;
  assert(!/script|onload|http|feImage/i.test(bad), bad);

  const plain = JSON.stringify(run({})), ref = (r, n) => `imud:shaar-${r}:${libs[r].find((d) => d.id.startsWith(`ext_${n}_`)).id}`;
  const set = (n) => Object.fromEntries(['main', 'sub', 'back'].map((r) => ['imud-shaar-' + r, ref(r, n)]));
  assert(!/shaar-art/.test(plain));
  assert.strictEqual(JSON.stringify(run(set(40))), plain, 'ערכת ברירת המחדל שינתה את הפלט');
  const pages = run(set(12));
  assert.strictEqual(pages.length, 3);
  for (const p of pages) {
    const d = p.decorations.filter((x) => /^shaar/.test(x.slot || ''));
    assert(p.decorations.length === 1 && d[0].slot === 'shaar-art' && d[0].zOrder < 0 && d[0].w === p.geometry.width, 'רק הציור, על כל העמוד ומתחת לטקסט');
    const r = p.shaar.variant, b = libs[r].find((x) => ref(r, 12).endsWith(x.id)).box, k = 96 / 25.4, at = p.shaar.box;
    for (const [got, mm] of [[at.x, b.left], [at.y, b.top], [p.geometry.width - at.x - at.w, b.right], [p.geometry.height - at.y - at.h, b.bottom]]) assert(Math.abs(got - mm * k) <= 1.5, `${r}: ${got} מול ${mm} מ״מ`);
  }
  assert(run({ ...set(12), 'imud-shaar-main': 'none' })[0].decorations.length === 0, '«ללא» אינו מצייר דבר');
  // השער האחורי: ארבעת המקטעים נפרסים לכל גובה התיבה, ברווח שווה מעל הראשון, ביניהם ומתחת לאחרון, כמו בעיצוב המובנה
  const { scaleOf, rescale } = require(path.join(path.resolve(APP), 'ui/store/shaar-text-scale.js')), defOf = (k) => H.R('core/settings-registry').registry.find((d) => d.id === k);
  const back = (d, sections) => {
    const r = `imud:shaar-back:${d.id}`, s = { ...H.settings, 'imud-shaar-back': r };
    const p = H.typeset(['שם הספר - מקום בינה', ...sections, '', 'כותרת 2 - סימן ראשון', 'והנה אף על פי שנתבאר הדבר. '.repeat(20)].join('\n'), { ...s, ...rescale('back', s, 1, scaleOf(libs.back, r), defOf) }, {}).pageModel.pages.find((x) => x.shaar && x.shaar.variant === 'back');
    const b = p.shaar.box, gaps = []; let y = b.y;
    for (const l of p.lines.filter((x) => x.kind === 'shaar-content')) { if (l.y - y > 1) gaps.push(l.y - y); y = l.y + l.h; }
    return { p, gaps: [...gaps, b.y + b.h - y] };
  };
  const four = ['שמירת זכויות - אין להעתיק, לשכפל, לצלם, לתרגם או לאחסן במאגר מידע כל חלק שהוא מן החומר שבספר זה', 'פרטי הוצאה לאור - הוצאת הספרים מקום בינה, ירושלים', 'פרטי קשר - לתגובות ולהערות: רחוב הדוגמה 1, ירושלים', 'פרטים נוספים - נסדר ועומד בתוכנה'];
  for (const d of libs.back.filter((x) => x.box)) for (const n of [4, 1]) {
    const { p, gaps } = back(d, four.slice(0, n));
    // עד 2px: בגודל 11 ההטבעה שומרת לשורה פיקסל יותר ממה שהיא תופסת בציור (פי 1.3 מול פי 1.25)
    assert(gaps.length === n + 1 && Math.max(...gaps) - Math.min(...gaps) < 2.5, `${d.name}: ${n} מקטעים, רווחים ${gaps.map(Math.round)}`);
    // מסגרת אליפטית (גפן): גם שורה מלאה נשארת בתוכה
    const oval = [...d.svg.matchAll(/<ellipse cx="([\d.]+)" cy="([\d.]+)" rx="([\d.]+)" ry="([\d.]+)"[^>]*matrix\(-1, 0, [\d.]+, 1, ([\d.]+), (-?[\d.]+)\)/g)].map((m) => m.slice(1).map(Number)).sort((a, b) => a[2] - b[2])[0];
    if (oval && oval[2] > 100) for (const l of p.lines.filter((x) => x.kind === 'shaar-content')) for (const x of [p.shaar.box.x, p.shaar.box.x + p.shaar.box.w]) for (const y of [l.y + 3, l.y + l.h - 3]) {
      const [cx, cy, rx, ry, dx, dy] = oval, u = (x * 800 / p.geometry.width - (dx - cx)) / rx, v = (y * 1200 / p.geometry.height - (cy + dy)) / ry;
      assert(u * u + v * v <= 1, `${d.name}: שורה חוצה את המסגרת (${(u * u + v * v).toFixed(2)})`);
    }
  }

  // קו מפריד: בתוך תיבת הטקסט ובמרכזה, ואינו חוצה מילים. קודם הוא נפל על מסגרת הציור
  for (const d of libs.main) {
    const s = { 'shaar-main-divider': 'double', 'shaar-sub-divider': 'thin' };
    for (const r of ['main', 'sub']) { const art = libs[r].find((x) => x.id.split('_')[1] === d.id.split('_')[1]); if (art) s['imud-shaar-' + r] = `imud:shaar-${r}:${art.id}`; }
    for (const p of run(s).filter((x) => x.shaar.variant !== 'back')) {
      const L = p.decorations.filter((x) => x.kind === 'shaar-divider'), b = p.shaar.box, [l] = L, builtIn = !p.decorations.some((x) => x.slot === 'shaar-art');
      assert.strictEqual(L.length, 1, `${d.id} ${p.shaar.variant}: ${L.length} קווים`);
      if (builtIn) continue; // העיצוב המובנה: המקום נבדק ב-editor-marks
      assert(l.y >= b.y && l.y + l.h <= b.y + b.h && Math.abs(l.x + l.w / 2 - b.x - b.w / 2) <= 1, `${d.id}: הקו מחוץ לתיבת הטקסט`);
      for (const n of p.lines) for (const w of n.words || []) { const px = (w.sizePt || n.sizePt) * 96 / 72; assert(l.y > n.baselineY + 0.2 * px || l.y + 3 < n.baselineY - 0.72 * px, `${d.id}: הקו חוצה את «${w.text}»`); }
    }
  }
  console.log('shaar-art: הכול עבר');
})().catch((e) => { console.error(e); process.exit(1); });
