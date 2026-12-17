// docx-import.test.js <תיקיית התוכנה> [תיקיית קובצי DOCX] [תיקיית תוכנה קודמת להשוואה]
// ייבוא Word: שום מילה לא נדבקת ולא נעלמת, הערות סיום נכנסות, ונוסח שנמחק במעקב שינויים לא חוזר.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const [APP, DIR, OLD] = process.argv.slice(2);
const load = (a) => require(path.resolve(a, 'engine/import/docx-import.js'));
const { convert, importDocx, promoteBoldLines } = load(APP);
let bad = 0;
const ok = (name, cond, got) => { if (!cond) { bad++; console.log('נכשל:', name, '\n   ', JSON.stringify(got)); } else console.log('עבר:', name); };

const R = (t, b) => `<w:r>${b ? '<w:rPr><w:b/><w:bCs/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const P = (x, st) => `<w:p>${st ? `<w:pPr><w:pStyle w:val="${st}"/></w:pPr>` : ''}${x}</w:p>`;
const BR = '<w:r><w:br/></w:r>', TAB = '<w:r><w:tab/></w:r>';
const doc = (...p) => `<w:document><w:body>${p.join('')}</w:body></w:document>`;
const notes = (tag, m) => `<w:${tag}s><w:${tag} w:type="separator" w:id="-1"><w:p/></w:${tag}>${Object.entries(m).map(([id, x]) => `<w:${tag} w:id="${id}">${x}</w:${tag}>`).join('')}</w:${tag}s>`;
const ref = (k, id) => `<w:r><w:${k}Reference w:id="${id}"/></w:r>`;
const run = (d, fn, opts) => convert(d, fn || null, { styles: new Map(), ...(opts || {}) });
const eq = (name, got, want) => ok(name, got === want, { got, want });

eq('מעבר שורה אחד הוא רווח', run(doc(P(R('אבג') + BR + R('דהו')))).text, 'אבג דהו');
eq('שני מעברי שורה הם פסקה חדשה', run(doc(P(R('אבג') + BR + BR + R('דהו')))).text, 'אבג\nדהו');
eq('רווח בין שני המעברים', run(doc(P(R('אבג') + BR + R(' ') + BR + R('דהו')))).text, 'אבג\nדהו');
eq('בכותרת תמיד רווח', run(doc(P(R('אבג') + BR + BR + R('דהו'), 'Heading2'))).text, 'כותרת 2 - אבג דהו');
eq('מעבר עמוד', run(doc(P(R('אבג') + '<w:r><w:br w:type="page"/></w:r>' + R('דהו')))).text, 'אבג\nדהו');
eq('טאב', run(doc(P(R('אבג') + TAB + R('דהו')))).text, 'אבג דהו');
eq('טאב בהגדרות הפסקה אינו תו', run(doc('<w:p><w:pPr><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr>' + R('אבג') + '</w:p>')).text, 'אבג');
eq('מקף קשיח', run(doc(P(R('בית') + '<w:r><w:noBreakHyphen/></w:r>' + R('דין')))).text, 'בית-דין');
eq('הערת שוליים והערת סיום עם אותו מספר', run(doc(P(R('אבג') + ref('footnote', 1) + R(' דהו') + ref('endnote', 1))),
  notes('footnote', { 1: P(R('שוליים')) }), { endXml: notes('endnote', { 1: P(R('סיום')) }) }).text, 'אבג [שוליים] דהו [סיום]');
eq('כמה פסקאות בהערה', run(doc(P(R('אבג') + ref('footnote', 2))), notes('footnote', { 2: P(R('ראשונה')) + P(R('שנייה') + BR + R('שלישית')) })).text, 'אבג [ראשונה שנייה שלישית]');
{
  const r = run(doc(P(R('אבג') + ref('footnote', 1) + R(' סוף'))), notes('footnote', { 1: P(R('א] ב [ג] ד [ה')) }));
  eq('סוגריים בודדים בהערה', r.text, 'אבג [א) ב [ג] ד (ה] סוף'); ok('ונספרו', r.stats.fixedBrackets === 2, r.stats);
}
eq('נוסח שנמחק או הועבר', run(doc(P(R('אבג ') + '<w:del>' + ref('footnote', 1) + '<w:r><w:delText>מחוק</w:delText></w:r></w:del><w:moveFrom>' + R('הוזז') + '</w:moveFrom>' + R('דהו'))), notes('footnote', { 1: P(R('הערה')) })).text, 'אבג דהו');
eq('תיבת טקסט פעם אחת', run(doc(P('<mc:AlternateContent><mc:Choice><w:drawing><wps:txbx><w:txbxContent>' + P(R('בתיבה')) + '</w:txbxContent></wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:textbox><w:txbxContent>' + P(R('בתיבה')) + '</w:txbxContent></v:textbox></w:pict></mc:Fallback></mc:AlternateContent>' + R('גוף')))).text, 'גוף\nבתיבה');
{
  const r = run(doc(P(R('פרק'), 'Heading2'), P(R('כותרת משנה', 1)), P(R('גוף')), P(R('מודגש', 1) + R(' ולא')), P(R('גוף')), P(R('גוף')), P(R('א', 1) + BR + BR + R('המשך'))));
  ok('שורות מודגשות', JSON.stringify(r.boldLines) === '[1,6]', r);
  eq('והפיכתן לכותרות', promoteBoldLines(r.text, r.boldLines).split('\n').filter((l) => /^כותרת 3/.test(l)).join('|'), 'כותרת 3 - כותרת משנה|כותרת 3 - א');
  ok('ספר שכולו מודגש', run(doc(P(R('א', 1)), P(R('ב', 1)), P(R('ג')))).boldLines.length === 0);
}
{
  const many = {}; for (let i = 1; i <= 30000; i++) many[i] = P(R('הערה ' + i));
  const r = run(doc(P(R('סוף') + ref('footnote', 30000))), notes('footnote', many));
  eq('30,000 הערות', r.text, 'סוף [הערה 30000]');
}

if (DIR) {
  const words = (s) => s.normalize('NFC').replace(/[\u0591-\u05C7\[\]]/g, '').replace(/כותרת \d - /g, '').split(/\s+/).filter(Boolean);
  const entry = (b, name) => { // קריאה נפרדת של ה-ZIP, שלא דרך הקוד הנבדק
    let p = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')), q = b.readUInt32LE(p + 16);
    for (let n = b.readUInt16LE(p + 10); n--;) {
      const [m, c, , nl, xl, cl] = [b.readUInt16LE(q + 10), b.readUInt32LE(q + 20), 0, b.readUInt16LE(q + 28), b.readUInt16LE(q + 30), b.readUInt16LE(q + 32)], o = b.readUInt32LE(q + 42);
      if (b.toString('utf8', q + 46, q + 46 + nl) === name) { const s = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28), d = b.subarray(s, s + c); return (m ? zlib.inflateRawSync(d) : d).toString('utf8'); }
      q += 46 + nl + xl + cl;
    }
    return null;
  };
  const dec = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e]);
  let same = 0, fixed = 0, bolds = 0; const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.docx') && !f.startsWith('~'));
  for (const f of files) {
    const b = fs.readFileSync(path.join(DIR, f)), r = importDocx(b, f);
    const plain = dec(entry(b, 'word/document.xml').replace(/<w:(?:br|tab|cr)\b[^>]*>|<\/w:p>/g, ' ').replace(/<[^>]+>/g, ''));
    const a = words(plain), c = words(r.text);
    if (a.join(' ') !== c.join(' ')) { bad++; const i = a.findIndex((w, k) => w !== c[k]); console.log('נכשל:', f, a.length, c.length, a.slice(i, i + 4), c.slice(i, i + 4)); } else same++;
    if (OLD) { const o = load(OLD).importDocx(b, f); const n = words(o.text).length; if (n !== c.length) { fixed++; console.log(`  ${f}: קודם ${n} מילים, עכשיו ${c.length}`); } }
    bolds += r.boldLines.length;
  }
  console.log(`קבצים: ${same} מתוך ${files.length} מילה במילה; ${fixed} קבצים תוקנו לעומת הקודם; ${bolds} שורות מודגשות`);
}
console.log(bad ? `נכשלו ${bad}` : 'עבר'); process.exit(bad ? 1 : 0);
