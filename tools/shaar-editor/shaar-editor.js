// עורך ברירות המחדל של השערים: תיבת הטקסט בכל ציור, ושם כל סט ברשימת הבחירה.
//   node shaar-editor.js <תיקיית התוכנה> [פורט]           פותח את הדף; «שמירה» כותבת ישר לספרייה
//   node shaar-editor.js <תיקיית התוכנה> --export דף.html  דף עצמאי; «שמירה» מורידה קובץ
//   node shaar-editor.js <תיקיית התוכנה> --apply קובץ.json  מחיל את הקובץ שהדף העצמאי הוריד
'use strict';
const fs = require('fs'), path = require('path');
const [app = '', mode = '8126', file] = process.argv.slice(2);
const LIB = path.join(app, 'ui/public/assets/imud');
const ROLES = ['main', 'sub', 'back'];
const read = (r) => JSON.parse(fs.readFileSync(path.join(LIB, `shaar_${r}.json`), 'utf8'));
const setOf = (id) => Number(/^ext_(\d+)_/.exec(id)[1]);
const variantOf = (name) => (/\(\d+\)\s*$/.exec(name) || [''])[0].trim();
const OLD_NAME = /^סט \d+$/; // דף שנפתח לפני שניתנו שמות שולח אותם בחזרה, ואסור שידרסו את החדשים
const SIDES = ['top', 'bottom', 'right', 'left'];

function page() {
  const items = ROLES.flatMap((role) => read(role).map((d) => ({ role, id: d.id, set: setOf(d.id), variant: variantOf(d.name), name: d.name, box: d.box, svg: d.svg })));
  return fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8').replace('/*DATA*/null', () => JSON.stringify(items).replace(/</g, '\\u003c'));
}

/** {names:{"1":"שם"}, boxes:{"main":{id:{top,bottom,right,left}}}} → הספרייה והאינדקס שלה. */
function apply({ names = {}, boxes = {} }) {
  let changed = 0;
  for (const role of ROLES) {
    const items = read(role);
    for (const d of items) {
      const before = JSON.stringify([d.name, d.box]), n = String(names[setOf(d.id)] || '').trim().slice(0, 60), b = (boxes[role] || {})[d.id];
      if (n && !OLD_NAME.test(n)) d.name = [n, variantOf(d.name)].filter(Boolean).join(' ');
      if (b) {
        if (!SIDES.every((s) => Number.isFinite(Number(b[s])) && b[s] >= 0) || +b.right + +b.left > 200 || +b.top + +b.bottom > 287) throw new Error(`תיבה לא תקינה: ${role} ${d.id}`);
        d.box = Object.fromEntries(SIDES.map((s) => [s, Number(b[s]).toFixed(1)]));
        if (setOf(d.id) === 40) d.box.custom = true; // ערכה 40 היא העיצוב המובנה; תיבה משלה מעבירה אותה לציור מהספרייה
      }
      if (JSON.stringify([d.name, d.box]) !== before) changed++;
    }
    fs.writeFileSync(path.join(LIB, `shaar_${role}.json`), JSON.stringify(items, null, 2));
    fs.writeFileSync(path.join(LIB, `shaar_${role}.index.json`), JSON.stringify(items.map(({ id, name, box }) => ({ id, name, box }))));
  }
  return changed;
}

if (require.main !== module) module.exports = { apply };
else if (mode === '--export') { fs.writeFileSync(file, page()); console.log(file); }
else if (mode === '--apply') console.log(apply(JSON.parse(fs.readFileSync(file, 'utf8'))), 'שערים עודכנו');
else {
  const port = Number(mode);
  require('http').createServer((q, s) => {
    const own = [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
    if (q.method === 'POST' && q.url === '/save' && own.includes(q.headers.origin)) {
      const c = [];
      q.on('data', (d) => c.push(d)).on('end', () => {
        try { const changed = apply(JSON.parse(Buffer.concat(c).toString('utf8'))); s.end(JSON.stringify({ ok: true, changed })); }
        catch (e) { s.statusCode = 400; s.end(JSON.stringify({ ok: false, error: e.message })); }
      });
      return;
    }
    if (q.url.split('?')[0] !== '/') { s.statusCode = 404; s.end(); return; }
    s.setHeader('Content-Type', 'text/html; charset=utf-8'); s.setHeader('Cache-Control', 'no-store'); s.end(page());
  }).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
}
