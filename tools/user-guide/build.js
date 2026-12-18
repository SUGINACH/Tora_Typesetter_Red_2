// build.js <APP> <workDir> <distDir> — הרכבת מדריך המשתמש: פרקים + לוח ההגדרות (עם תמונות לפני/אחרי) + פרק לדוגמה.
// workDir: התוצרים של inventory.js, settings-shots.js+shots.py, ui-shots.js ו-render.js (inventory.json, settings/index.json, img/, ui/, sample.pdf).
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const [APP, WORK, DIST] = process.argv.slice(2);
const UG = path.join(__dirname, '..', '..', 'user-guide');
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

fs.mkdirSync(path.join(DIST, 'img', 'settings'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'img', 'ui'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'img', 'sample'), { recursive: true });

// ---- המרת צילומי הממשק ועמודי הדוגמה ל-JPEG ----
execFileSync('python', ['-c', `
import os, sys, pymupdf
from PIL import Image
W, D = sys.argv[1], sys.argv[2]
for f in os.listdir(os.path.join(W, 'ui')):
    if f.endswith('.png'):
        Image.open(os.path.join(W, 'ui', f)).convert('RGB').save(os.path.join(D, 'img', 'ui', f[:-4] + '.jpg'), quality=78, optimize=True)
doc = pymupdf.open(os.path.join(W, 'sample.pdf'))
for i, p in enumerate(doc):
    pm = p.get_pixmap(dpi=110)
    Image.frombytes('RGB', (pm.width, pm.height), pm.samples).save(os.path.join(D, 'img', 'sample', 'p%02d.jpg' % (i + 1)), quality=80, optimize=True)
print(len(doc))
`, WORK, DIST]);
for (const f of fs.readdirSync(path.join(WORK, 'img'))) fs.copyFileSync(path.join(WORK, 'img', f), path.join(DIST, 'img', 'settings', f));
const samplePages = fs.readdirSync(path.join(DIST, 'img', 'sample')).sort();

// ---- הפרקים הכתובים ----
let chapters = fs.readFileSync(path.join(UG, 'chapters.html'), 'utf8');
chapters = chapters.replace(/\{\{ui:([\w-]+)\|([^}]*)\}\}/g, (m, n, cap) => `<figure class="ui"><img src="img/ui/${n}.jpg" alt="${esc(cap)}"><figcaption>${esc(cap)}</figcaption></figure>`);
chapters = chapters.replace(/\{\{file:([\w.-]+)\}\}/g, (m, f) => esc(fs.readFileSync(path.join(UG, f), 'utf8')));

// ---- לוח ההגדרות ----
const inv = JSON.parse(fs.readFileSync(path.join(WORK, 'inventory.json'), 'utf8'));
const shots = JSON.parse(fs.readFileSync(path.join(WORK, 'settings', 'index.json'), 'utf8'));
const { HELP, OPT_HELP } = require(path.join(APP, 'ui/precise/help-registry.js'));
const { BINDINGS } = require(path.join(APP, 'ui/precise/bindings.generated.js'));
const B = new Map(BINDINGS.map((b) => [b.id, b]));
const fields = inv.tabs.find((t) => t.name === 'הגדרות').fields.filter((f) => f.key);
const sections = [];
for (const f of fields) {
  const name = (f.section || 'כללי').replace(/\s*\(\d+\)\s*$/, '');
  let s = sections.find((x) => x.name === name);
  if (!s) sections.push(s = { name, fields: [] });
  if (!s.fields.some((x) => x.key === f.key)) s.fields.push(f);
}
const optText = (f, v) => { const o = (f.opts || []).find((x) => x.v === String(v)); return o ? o.t : null; };
const valText = (f, v) => {
  if (v === true) return 'דלוק'; if (v === false) return 'כבוי';
  if (v === '' || v == null) return 'ריק';
  return optText(f, v) || String(v);
};
const optHelp = (key, v) => { const h = OPT_HELP[v + '@' + key] || OPT_HELP[v]; return h ? (h.he || '') : ''; };
let stats = { changed: 0, same: 0 };
let settingsHtml = `<section id="settings"><h1>15. לוח ההגדרות: כל הגדרה</h1>
<p>הפרק נבנה מהתוכנה עצמה: שמות ההגדרות והקבוצות כמו שהם במסך, וההסבר מתוך לחצן העזרה של כל הגדרה.</p>
<p><b>התמונות.</b> לכל הגדרה עומד פרק הדוגמה (פרק 16) פעמיים: פעם בברירת המחדל, ופעם עם ערך אחר. התמונה מציגה את העמוד שבו השינוי הגדול ביותר, חתוך סביב השינוי. <b>מימין: ברירת המחדל. משמאל: הערך האחר.</b></p>
<p>כשכתוב «לא נראה שינוי בפרק הדוגמה», ההגדרה פועלת על משהו שאין בפרק, תלויה בהגדרה אחרת, או משנה רק את התצוגה במסך.</p>
<nav class="mini"><ul>${'%SECTIONS%'}</ul></nav>`;
const secLinks = [];
sections.forEach((s, si) => {
  const sid = 'set-' + si;
  secLinks.push(`<li><a href="#${sid}">${esc(s.name)}</a> (${s.fields.length})</li>`);
  settingsHtml += `<h2 id="${sid}">${esc(s.name)}</h2>`;
  for (const f of s.fields) {
    const h = HELP[f.key] && HELP[f.key].he;
    const b = B.get(f.key);
    const r = shots[f.key] || {};
    const def = r.def !== undefined ? r.def : b ? b.def : undefined;
    let x = `<div class="setting" id="s-${esc(f.key)}"><h4>${esc(f.label || f.key)}</h4>`;
    if (h && h.what) x += `<p>${esc(h.what)}${h.body ? ' ' + esc(h.body) : ''}</p>`;
    else if (b && b.note && !/[a-z]{4,}/i.test(b.note)) x += `<p>${esc(b.note)}</p>`;
    const meta = [];
    if (def !== undefined && f.kind !== 'file') meta.push(`ברירת מחדל: <b>${f.kind === 'color' ? `<span class="sw" style="background:${esc(def)}"></span>` : ''}${esc(valText(f, def))}</b>`);
    if (f.kind === 'range' || f.kind === 'number') { if (f.min !== '' && f.max !== '') meta.push(`טווח: ${esc(f.min)} עד ${esc(f.max)}`); }
    if (meta.length) x += `<p class="meta">${meta.join(' · ')}</p>`;
    if (f.opts && f.opts.length > 1 && f.opts.length <= 40) {
      x += '<ul class="opts">' + f.opts.map((o) => { const oh = optHelp(f.key, o.v); return `<li><b>${esc(o.t || o.v)}</b>${oh ? ': ' + esc(oh) : ''}</li>`; }).join('') + '</ul>';
    } else if (f.opts && f.opts.length > 40) x += `<p class="meta">${f.opts.length} אפשרויות לבחירה ברשימה.</p>`;
    if (r.result === 'changed' && r.img) {
      stats.changed++;
      x += `<figure class="cmp"><img src="img/settings/${esc(r.img)}" alt=""><figcaption>מימין: ברירת המחדל (${esc(valText(f, def))}). משמאל: ${esc(r.altLabel)}. עמוד ${r.page} בפרק הדוגמה${r.pagesAfter !== r.pagesBefore ? `; מספר העמודים בפרק השתנה מ-${r.pagesBefore} ל-${r.pagesAfter}` : ''}.</figcaption></figure>`;
    } else if (r.result === 'same') {
      stats.same++;
      x += `<p class="same">לא נראה שינוי בפרק הדוגמה כשהערך הוא ${esc(r.altLabel)}.</p>`;
    }
    settingsHtml += x + '</div>';
  }
});
settingsHtml = settingsHtml.replace("'%SECTIONS%'", '').replace('%SECTIONS%', secLinks.join('')) + '</section>';

// ---- פרק לדוגמה ----
const sampleText = fs.readFileSync(path.join(UG, 'sample-chapter.txt'), 'utf8');
const sampleHtml = `<section id="sample"><h1>16. פרק לדוגמה</h1>
<p>בפרק הזה כל סוג טקסט כתוב בשמו: בכותרת 1 כתוב «כותרת 1», בהערת שוליים כתוב «הערת שוליים», ובתמונה בתוך הטקסט כתוב מה היא. כך אפשר לראות בעמודים מה יצא מכל שורה.</p>
<p>הטקסט עומד בהגדרות ברירת המחדל. נוסף עליהן רק קובץ ההרחבות שבפרק 9: סגנון בתוך השורה, תיבת מידע ועמוד הקדשה. את הטקסט אפשר להעתיק לעורך כמו שהוא. התמונות והרחבות צריך להוסיף בנפרד: התמונות בלחצן «הוספת תמונה למסמך», וההרחבות ב«ייבוא חבילת הרחבות».</p>
<h2>הטקסט</h2><pre class="src">${esc(sampleText)}</pre>
<h2>העמודים אחרי העימוד</h2>
<p>${samplePages.length} עמודים: שער ראשי, גב השער, עמוד ההקדשה המותאם, תוכן עניינים כללי, הקדמה, שער חלק, תוכן מפורט, ועמודי הטקסט.</p>
<div class="pages">${samplePages.map((p, i) => `<figure><img src="img/sample/${p}" alt="עמוד ${i + 1}"><figcaption>עמוד ${i + 1}</figcaption></figure>`).join('')}</div></section>`;

// ---- תוכן העניינים של המדריך ----
const all = chapters + settingsHtml + sampleHtml;
const toc = [...all.matchAll(/<section id="([\w-]+)">\s*<h1>([^<]+)<\/h1>/g)].map((m) => `<li><a href="#${m[1]}">${esc(m[2])}</a></li>`).join('');
const date = '18.12.2026';
const html = `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Imudify — מדריך למשתמש</title>
<style>
body{font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.65;color:#1d1d1f;max-width:1080px;margin:0 auto;padding:24px 28px 80px;text-align:right;background:#fff}
h1{font-size:26px;border-bottom:2px solid #8b1a1a;padding-bottom:6px;margin-top:48px;color:#5a1010;page-break-before:always}
section:first-of-type h1{page-break-before:auto}
h2{font-size:20px;margin-top:30px;color:#333}
h4{font-size:16px;margin:0 0 4px;color:#5a1010}
code{font-family:Tahoma,Consolas,monospace;background:#f3efe4;border:1px solid #e2dccb;border-radius:3px;padding:0 4px;direction:rtl;unicode-bidi:plaintext}
pre{background:#faf8f2;border:1px solid #e2dccb;padding:12px;white-space:pre-wrap;font-family:Tahoma,Consolas,monospace;font-size:13px}
pre[dir=ltr]{text-align:left}
table{border-collapse:collapse;width:100%;margin:10px 0}
th,td{border:1px solid #d9d3c3;padding:6px 9px;vertical-align:top}
th{background:#f3efe4}
figure{margin:14px 0;page-break-inside:avoid}
figure img{max-width:100%;border:1px solid #ccc;display:block}
figcaption{font-size:13px;color:#555;margin-top:4px}
.setting{border-top:1px solid #e7e2d6;padding:12px 0 6px;page-break-inside:avoid}
.meta{color:#444;font-size:14px;margin:2px 0}
.opts{margin:4px 0 4px;font-size:14px}
.same{color:#777;font-size:13px;font-style:italic}
.sw{display:inline-block;width:12px;height:12px;border:1px solid #999;margin-left:4px;vertical-align:middle}
.pages{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
.pages figure{margin:0}
.cover{text-align:center;padding:80px 0 40px}
.cover h1{border:none;font-size:40px;page-break-before:auto}
nav ul{columns:2}
@media print{body{max-width:none;padding:0} a{color:inherit;text-decoration:none} .pages{grid-template-columns:repeat(2,1fr)}}
</style></head><body>
<div class="cover"><h1>Imudify — מדריך למשתמש</h1><p>תוכנת עימוד לספרי קודש</p><p>גרסה d54 · ${date}</p></div>
<nav><h2>תוכן העניינים</h2><ul>${toc}</ul></nav>
${all}
</body></html>`;
fs.writeFileSync(path.join(DIST, 'index.html'), html);
console.log('settings:', fields.length, 'with image:', stats.changed, 'no visible change:', stats.same, 'sample pages:', samplePages.length);
