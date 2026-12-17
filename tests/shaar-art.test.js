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
  console.log('shaar-art: הכול עבר');
})().catch((e) => { console.error(e); process.exit(1); });
