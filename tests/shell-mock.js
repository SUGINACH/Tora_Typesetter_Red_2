// node shell-mock.js <APP> <DATA> [port] [web] — shell/app כמו ב-Tauri (CSP, index.html במקום קובץ חסר), עם פקודות מדומות וגופני Windows אמיתיים.
// web: הממשק מ-ui/public כמו בדפדפן רגיל, ומהמעטפת רק הגופנים של Windows
const http = require('http'), fs = require('fs'), path = require('path');
const [, , APP, DATA, port = 8124, mode] = process.argv, web = mode === 'web';
const ROOT = path.join(APP, web ? 'ui/public' : 'shell/app'), CSP = JSON.parse(fs.readFileSync(path.join(APP, 'shell/src-tauri/tauri.conf.json'), 'utf8')).app.security.csp;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.ttf': 'font/ttf' };
fs.mkdirSync(DATA, { recursive: true });
function face(p) {
  const b = fs.readFileSync(p), tag = b.readUInt32BE(0);
  if (tag !== 0x00010000 && tag !== 0x74727565) return null;
  const T = {}; for (let i = 0; i < b.readUInt16BE(4); i++) T[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  if (!T['glyf'] || !T['name']) return null;
  const n = T['name'], s = n + b.readUInt16BE(n + 4);
  for (let i = 0; i < b.readUInt16BE(n + 2); i++) {
    const r = n + 6 + i * 12; if (b.readUInt16BE(r) !== 3 || b.readUInt16BE(r + 6) !== 1) continue;
    const o = s + b.readUInt16BE(r + 10), family = Buffer.from(b.subarray(o, o + b.readUInt16BE(r + 8))).swap16().toString('utf16le').trim();
    const st = T['OS/2'] ? b.readUInt16BE(T['OS/2'] + 62) : 0;
    return { family, bold: !!(st & 32), italic: !!(st & 1), fsType: T['OS/2'] ? b.readUInt16BE(T['OS/2'] + 8) : 0, path: p };
  }
  return null;
}
const faces = [path.join(process.env.WINDIR, 'Fonts'), path.join(process.env.LOCALAPPDATA, 'Microsoft/Windows/Fonts')].filter(fs.existsSync)
  .flatMap((d) => fs.readdirSync(d).filter((f) => /\.ttf$/i.test(f)).sort().map((f) => path.join(d, f))).map((p) => { try { return face(p); } catch (e) { return null; } }).filter(Boolean);
const pick = (f, b) => faces.find((x) => x.family === f && x.bold === b && !x.italic) || faces.find((x) => x.family === f && !x.bold && !x.italic) || faces.find((x) => x.family === f);
let key = null; const log = [];
const CMD = {
  system_fonts: () => ({ fonts: faces.map(({ path: _, ...f }) => f), table: JSON.parse(fs.readFileSync(path.join(APP, 'shell/font-replacements.json'), 'utf8')) }),
  font_bytes: (a) => { const f = pick(a.family, a.bold); if (!f) throw new Error('not installed'); return fs.readFileSync(f.path); },
  data_read: (a) => (/\.\.|[\\/:]/.test(a.path) ? (() => { throw new Error('נתיב אסור'); })() : fs.existsSync(path.join(DATA, a.path)) ? fs.readFileSync(path.join(DATA, a.path)) : Buffer.alloc(0)),
  data_write: (a, h, body) => { fs.writeFileSync(path.join(DATA, decodeURIComponent(h.path)), body); return null; },
  data_remove: (a) => { fs.rmSync(path.join(DATA, a.path), { force: true }); return null; },
  save_as: (a, h, body) => { const p = path.join(DATA, 'saved-' + decodeURIComponent(h.name)); fs.writeFileSync(p, body); return p; },
  ai_key_status: () => key !== null, ai_key_set: (a) => { if (!/^\S+$/.test(a.key)) throw new Error('המפתח אינו תקין'); key = a.key; return null; }, ai_key_clear: () => { key = null; return null; },
  ai_generate: (a) => { if (!key) throw new Error('לא נשמר מפתח Gemini'); if (key === 'not-a-real-key') throw new Error('Gemini (400)'); log.push(a.prompt.length); return JSON.stringify({ summary: 'תקציר לדוגמה מספר ' + log.length }); }
};
const SHIM = `<script>window.__TAURI__={core:{invoke:async(c,a,o)=>{const raw=a instanceof ArrayBuffer||ArrayBuffer.isView(a);const h=raw?Object.fromEntries(Object.entries(o.headers).map(([k,v])=>['x-'+k,v])):{};const r=await fetch('/__ipc/'+c,{method:'POST',headers:{...h,'x-raw':raw?'1':''},body:raw?a:JSON.stringify(a||{})});if(r.status===500)throw await r.text();return /octet/.test(r.headers.get('content-type'))?r.arrayBuffer():r.json();}}}</script>`;
const FONTS = `<script>window.__toraFonts={getFonts:()=>fetch('/__ipc/system_fonts',{method:'POST',body:'{}'}).then((r)=>r.json()),readFont:(family,bold)=>fetch('/__ipc/font_bytes',{method:'POST',body:JSON.stringify({family,bold:!!bold})}).then((r)=>{if(!r.ok)throw new Error(family);return r.arrayBuffer();})}</script>`;
http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u.startsWith('/__ipc/')) {
    const c = []; q.on('data', (d) => c.push(d)).on('end', () => {
      const b = Buffer.concat(c), raw = q.headers['x-raw'] === '1';
      try {
        const r = CMD[u.slice(7)](raw ? null : JSON.parse(b.toString() || '{}'), { path: q.headers['x-path'], name: q.headers['x-name'] }, b);
        if (Buffer.isBuffer(r)) { s.writeHead(200, { 'content-type': 'application/octet-stream' }); s.end(r); } else { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify(r)); }
      } catch (e) { s.writeHead(500); s.end(e.message); }
    });
    return;
  }
  let f = path.join(ROOT, u); const missing = !path.resolve(f).startsWith(path.resolve(ROOT)) || !fs.existsSync(f);
  if (missing && web) { s.writeHead(404); s.end(); return; }
  if (missing || fs.statSync(f).isDirectory()) f = path.join(ROOT, 'index.html');
  s.writeHead(200, { 'content-type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream', ...(web ? {} : { 'content-security-policy': CSP }), 'cache-control': 'no-store' });
  const b = fs.readFileSync(f); s.end(f.endsWith('index.html') ? b.toString('utf8').replace(web ? '</head>' : '<script src="tauri-bridge.js">', (web ? FONTS : SHIM) + '$&') : b);
}).listen(Number(port), '127.0.0.1', () => console.log(faces.length, 'פנים של גופנים; http://localhost:' + port));
