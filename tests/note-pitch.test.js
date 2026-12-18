// note-pitch.test.js <תיקיית התוכנה> <שכפול R2> — המרחק בין שורות הערת שוליים לפי גודל ההערה
// בגודל ההערות הרגיל (9) הפיץ' נשאר 16; בהערות שהוגדלו (12, 14) הוא גדל לפי הגודל,
// בלי מילים חופפות ובלי חריגה מרוחב הנתיב, והתוכן כולו נשמר.
'use strict';
const [APP, R2] = process.argv.slice(2);
(async () => {
  const H = await require('./engine-harness')(APP, R2);
  const note = '[ ' + 'זו הערה ארוכה למדי שנכתבה כדי לבדוק את המרווח בין השורות של ההערות כשהן גדולות. '.repeat(4) + ']';
  const text = 'כותרת 1 - פרק\n' + ('פסקה רגילה עם הערה ' + note + ' והמשך הפסקה עד סופה. ').repeat(3);
  let bad = 0;
  for (const [size, want] of [[null, 16], [12, 20], [14, 23]]) {
    const o = { ...H.settings };
    if (size) o['footnote-body-size-pt'] = size;
    const r = H.typeset(text, o, {});
    const pg = r.pageModel.pages.find((p) => (p.footnotes || []).length);
    const fn = pg && pg.footnotes[0];
    const ys = fn ? [...new Set(fn.words.map((w) => Math.round(w.baselineY * 10) / 10))].sort((a, b) => a - b) : [];
    const pitch = ys.length > 1 ? Math.round((ys[1] - ys[0]) * 10) / 10 : null;
    let overlap = 0, out = 0;
    const rows = new Map();
    for (const w of (fn ? fn.words : [])) { const k = Math.round(w.baselineY); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(w); }
    for (const ws of rows.values()) {
      ws.sort((a, b) => a.x - b.x);
      for (let i = 1; i < ws.length; i++) if (ws[i - 1].x + ws[i - 1].w > ws[i].x + 0.5) overlap++;
      for (const w of ws) if (w.x < fn.x - 0.5 || w.x + w.w > fn.x + fn.w + 0.5) out++;
    }
    const ok = pitch === want && !overlap && !out && r.contentPreserved;
    console.log(`${ok ? 'עבר ' : 'נכשל'} גודל ${size || 'רגיל'}: מרחק ${pitch} (צריך ${want}), חפיפות ${overlap}, חריגות ${out}, תוכן ${r.contentPreserved ? 'נשמר' : 'חסר'}`);
    if (!ok) bad++;
  }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
