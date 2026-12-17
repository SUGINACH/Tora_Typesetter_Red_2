// node shell-smoke.js <imudify.exe> <OUT> — מפעיל את התוכנה שנבנתה ובודק אותה מבפנים, דרך ממשק הבדיקה של WebView2
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), assert = require('assert');
const [, , EXE, OUT] = process.argv, PORT = 9333, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DATA = path.resolve(OUT); fs.rmSync(DATA, { recursive: true, force: true }); fs.mkdirSync(DATA, { recursive: true });
const note = (kind, title, o) => console.log(`::${kind} title=${title}::${(typeof o === 'string' ? o : JSON.stringify(o)).slice(0, 3500).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
// כשהחלון לא עונה: מה רץ, באילו ארגומנטים, באיזו גרסת WebView2 ומה כתוב בחלון
function diagnose() {
  const ps = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $o=@(); $o+='elevated='+([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators');
Get-Process imudify -EA 0 | % { $o+='imudify pid='+$_.Id+' session='+$_.SessionId+' hwnd='+$_.MainWindowHandle+' title='+$_.MainWindowTitle+' responding='+$_.Responding };
Get-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}' -EA 0 | % { $o+='webview2='+$_.pv };
Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | % { $o+='wv pid='+$_.ProcessId+' parent='+$_.ParentProcessId+' '+(($_.CommandLine -split ' --') -match 'type=|remote|user-data|disable-features|embedded' -join ' --') };
Get-NetTCPConnection -State Listen -EA 0 | ? { $_.LocalPort -ge 9000 -and $_.LocalPort -lt 9999 } | % { $o+='listen '+$_.LocalPort+' pid='+$_.OwningProcess };
Get-WinEvent -FilterHashtable @{LogName='Application';Level=2;StartTime=(Get-Date).AddMinutes(-3)} -MaxEvents 3 -EA 0 | % { $o+='event '+$_.Message.Substring(0,[Math]::Min(300,$_.Message.Length)) };
$o -join [char]10`;
  try { return execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 60000 }); } catch (e) { return String(e.stdout || e); }
}
async function start() {
  const child = spawn(...(EXE.endsWith('.js') ? [process.execPath, [path.resolve(EXE)]] : [path.resolve(EXE), []]), { env: { ...process.env, IMUDIFY_DATA_DIR: DATA, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` }, stdio: 'inherit' });
  let page = null;
  for (let i = 0; i < 60 && !page; i++) { await wait(1000); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch (e) { /* עוד לא עלה */ } }
  if (!page) { const d = diagnose(); for (let i = 0; i < d.length && i < 9900; i += 3300) note('warning', 'diagnose', d.slice(i, i + 3300)); throw new Error(`החלון לא עלה (exit ${child.exitCode})`); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const waiting = new Map(), errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { waiting.get(d.id)(d); waiting.delete(d.id); } else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text.slice(0, 200)); };
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Log.enable');
  for (let i = 0; i < 60; i++) { const d = await send('Runtime.evaluate', { expression: 'location.href + " " + document.readyState', returnByValue: true }); if (!d.error && /(tauri|smoke).*complete$/.test(d.result.result.value)) break; await wait(500); }
  const run = async (f, ...args) => {
    let d = null;
    for (let i = 0; i < 40; i++) { // הדף עוד נטען ⇒ אין הקשר להרצה, או שההקשר התחלף באמצע
      d = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
      if (!d.error) break;
      await wait(500);
    }
    if (d.error) throw new Error(d.error.message);
    const r = d.result;
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { child, page, run, errors, stop: async () => { ws.close(); try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) { child.kill(); } await wait(3000); } };
}
const ready = async () => { const t = Date.now(); while (!(window.__toraApp && __toraApp.getState().hasResult) && Date.now() - t < 90000) await new Promise((r) => setTimeout(r, 300)); return { ms: Date.now() - t, state: window.__toraApp && __toraApp.getState(), strip: document.querySelector('.status-strip')?.innerText, fonts: document.querySelector('.chip--fonts')?.title, text: window.__toraApp?.getText().slice(0, 80) }; };
let a = null;
(async () => {
  a = await start();
  const boot = await a.run(ready);
  note('notice', 'boot', { url: await a.run(() => location.href), ...boot, errors: a.errors.slice(0, 5) });
  assert(boot.state && boot.state.hasResult, 'לא הושלם עימוד');
  const shell = await a.run(async () => {
    const d = window.__toraDesktop, out = { fonts: (await d.getFonts()).fonts.length };
    await d.writeData('בדיקה.bin', new Uint8Array([1, 2, 255])); out.read = [...new Uint8Array(await d.readData('בדיקה.bin'))]; await d.removeData('בדיקה.bin'); out.gone = new Uint8Array(await d.readData('בדיקה.bin')).length;
    out.outside = await d.readData('../x').then(() => 'נקרא', () => 'נחסם');
    out.missing = (await fetch('assets/no-such-file.json')).status;
    out.noKey = await d.ai.generate('x', ['gemini-3.5-flash-lite']).catch(String);
    await d.ai.setKey('not-a-real-key'); out.hasKey = await d.ai.hasKey();
    out.google = await d.ai.generate('ping', ['gemini-3.5-flash-lite']).catch(String); // מפתח שגוי: בודק שהפנייה עצמה יוצאת ונענית
    await d.ai.clearKey(); out.cleared = !(await d.ai.hasKey());
    return out;
  });
  note('notice', 'shell', shell);
  assert.deepStrictEqual([shell.read, shell.gone, shell.outside, shell.missing, shell.hasKey, shell.cleared], [[1, 2, 255], 0, 'נחסם', 404, true, true]);
  assert(/\(40[013]\)/.test(shell.google), shell.google);
  const pdf = await a.run(async () => {
    const saved = new Promise((r) => { window.__toraDesktop.saveAs = async (n, b) => { r([n, new TextDecoder('latin1').decode(b.slice(0, 5)), b.byteLength]); return n; }; });
    [...document.querySelectorAll('[role=tab]')].find((b) => b.textContent.includes('הגדרות') && !b.textContent.includes('מראה')).click(); await new Promise((r) => setTimeout(r, 1500));
    [...document.querySelectorAll('button')].find((x) => /ייצוא PDF עם טקסט/.test(x.title)).click();
    return Promise.race([saved, new Promise((r) => setTimeout(() => r(['לא נשמר', document.querySelector('.status-strip').innerText]), 60000))]);
  });
  note('notice', 'pdf', pdf); assert.strictEqual(pdf[1], '%PDF-');
  const before = await a.run(async () => {
    const t = document.querySelector('textarea'); t.value = 'כותרת 1 - חלק ראשון\nכותרת 2 - סימן א\n' + 'הנה בענין זה יש לעיין טובא, וצריך ביאור. '.repeat(60); t.dispatchEvent(new Event('input', { bubbles: true }));
    [...document.querySelectorAll('button')].find((b) => b.title.includes('עמד')).click(); await new Promise((r) => setTimeout(r, 22000)); return __toraApp.getState();
  });
  assert(fs.existsSync(path.join(DATA, 'recovery.zip')), 'הספר לא נשמר לשחזור');
  await a.stop(); a = await start();
  const again = await a.run(ready); note('notice', 'recovery', { before: before.layoutHash, after: again.state.layoutHash, text: again.text });
  assert.strictEqual(again.state.layoutHash, before.layoutHash); assert(again.text.startsWith('כותרת 1 - חלק ראשון'));
  await a.stop(); process.exit(0);
})().catch(async (e) => { note('error', 'smoke', e.stack || String(e)); if (a) await a.stop(); process.exit(1); });
