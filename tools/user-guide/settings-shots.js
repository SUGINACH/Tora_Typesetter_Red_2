// settings-shots.js <APP> <R2> <inventory.json> <outDir> [key...]
// לכל הגדרה בלוח: מעמד את פרק הדוגמה עם ערך אחר, מוצא את העמוד הראשון שהשתנה, ושומר PDF של
// העמוד הזה לפני ואחרי. התמונות עצמן נחתכות ב-shots.py. התוצאה: <outDir>/index.json.
'use strict';
const fs = require('fs'), path = require('path');
const [APP, R2, INV, OUT, ...ONLY] = process.argv.slice(2);

const FONT_ALT = ['David Libre', 'Frank Ruhl Libre', 'Guttman Rashi', 'Noto Serif Hebrew'];

function altValue(f, b, def) {
  const t = b ? b.type : null;
  if (f.kind === 'checkbox' || t === 'bool') return { v: !(def === true), label: def === true ? 'כבוי' : 'דלוק' };
  if (f.opts && f.opts.length) {
    const o = f.opts.find((x) => x.v !== String(def) && x.v !== '' && !(FONT_ALT.includes(String(def)) && !FONT_ALT.includes(x.v) && f.opts.some((y) => FONT_ALT.includes(y.v) && y.v !== String(def))))
      || f.opts.find((x) => x.v !== String(def));
    if (!o) return null;
    const v = t === 'number' ? Number(o.v) : o.v;
    return { v, label: o.t };
  }
  if (f.kind === 'color') return { v: '#b00020', label: 'אדום' };
  if (t === 'number' || f.kind === 'range' || f.kind === 'number') {
    const d = Number(def), mn = Number(f.min !== '' && f.min != null ? f.min : b && b.min), mx = Number(f.max !== '' && f.max != null ? f.max : b && b.max);
    if (!Number.isFinite(d)) return null;
    let v = Number.isFinite(mx) && mx > d ? d + (mx - d) * 0.5 : Number.isFinite(mn) && mn < d ? d - (d - mn) * 0.5 : d * 1.5 || 1;
    v = Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
    if (v === d) return null;
    return { v, label: String(v) };
  }
  if (f.kind === 'text' || t === 'string') return { v: 'טקסט לדוגמה', label: '«טקסט לדוגמה»' };
  return null;
}

// טביעה של עמוד: מה שמצויר בו, בלי מזהים פנימיים
function sig(p) {
  const r = (x) => Math.round(Number(x) || 0);
  const words = (ls) => (ls || []).map((l) => (l.words || []).map((w) => w.text + '@' + r(w.x) + ',' + r(l.y != null ? l.y : w.y) + ',' + (w.fontKey || '') + (w.color ? w.color.join('') : '')).join(' ')).join('|');
  return JSON.stringify([p.type, words(p.lines), (p.footnotes || []).map((f) => words(f.lines || [f])), (p.decorations || []).length, (p.images || []).length, p.header ? JSON.stringify(p.header).length : 0, p.folio ? p.folio.text : '', JSON.stringify(p.decorations || []).length, JSON.stringify(p.geometry || {}).length]);
}

(async () => {
  const S = await require('./render').setup(APP, R2);
  const inv = JSON.parse(fs.readFileSync(INV, 'utf8'));
  const { BINDINGS } = require(path.join(APP, 'ui/precise/bindings.generated.js'));
  const B = new Map(BINDINGS.map((b) => [b.id, b]));
  const fields = inv.tabs.find((t) => t.name === 'הגדרות').fields.filter((f) => !ONLY.length || ONLY.includes(f.key));
  fs.mkdirSync(OUT, { recursive: true });
  const idxFile = path.join(OUT, 'index.json');
  const index = fs.existsSync(idxFile) && !ONLY.length ? JSON.parse(fs.readFileSync(idxFile, 'utf8')) : {};
  const base = S.typeset({});
  if (!fs.existsSync(path.join(OUT, '_base.pdf'))) fs.writeFileSync(path.join(OUT, '_base.pdf'), S.pdf(base));
  let n = 0;
  for (const f of fields) {
    n++;
    if (index[f.key] && !ONLY.length) continue;
    const b = B.get(f.key);
    const def = S.base[f.key] !== undefined ? S.base[f.key] : b ? b.def : undefined;
    const alt = altValue(f, b, def);
    const rec = { key: f.key, label: f.label, section: f.section, def, alt: alt && alt.v, altLabel: alt && alt.label };
    if (!alt) { rec.result = 'no-alt'; index[f.key] = rec; continue; }
    try {
      const r = S.typeset({ [f.key]: alt.v });
      rec.pagesBefore = base.pageModel.pages.length; rec.pagesAfter = r.pageModel.pages.length; rec.preserved = r.contentPreserved;
      rec.result = 'pdf'; // העמוד שהשתנה נקבע בהשוואת התמונות (shots.py)
      fs.writeFileSync(path.join(OUT, f.key + '.pdf'), S.pdf(r));
    } catch (e) { rec.result = 'error'; rec.error = String(e.message).slice(0, 200); }
    index[f.key] = rec;
    if (n % 10 === 0) { fs.writeFileSync(idxFile, JSON.stringify(index, null, 1)); console.log(n + '/' + fields.length); }
  }
  fs.writeFileSync(idxFile, JSON.stringify(index, null, 1));
  const cnt = {}; for (const r of Object.values(index)) cnt[r.result] = (cnt[r.result] || 0) + 1;
  console.log('done', JSON.stringify(cnt));
})().catch((e) => { console.error(e); process.exit(1); });
