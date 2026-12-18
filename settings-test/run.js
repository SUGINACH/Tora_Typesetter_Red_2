// run.js <APP> <R2> <outDir> [--no-ui] — בדיקת לוח ההגדרות מההתחלה עד הדוח.
//   1. engine.js  — כל ההגדרות במנוע: בודדות, תלויות, משולבות, זוגות
//   2. ui.js      — אותן הגדרות דרך הממשק (שרת התוכנה shell-mock.js ו-Chrome בלי חלון). דורש Windows.
//   3. images.py  — התמונות לבדיקה בעין
//   4. report.js  — הדוח: <outDir>/visual/report.html
// קוד היציאה 0 אם כל השלבים רצו עד הסוף; ההגדרות שאינן עובדות מופיעות בדוח ובסיכום, ולא מפילות את הריצה.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path'), net = require('net');
const args = process.argv.slice(2);
const [APP, R2, OUT] = args.filter((a) => !a.startsWith('--')).map((p) => path.resolve(p));
const noUi = args.includes('--no-ui');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
fs.mkdirSync(OUT, { recursive: true });
const step = (name, cmd, a) => {
  console.log(`\n=== ${name} ===`);
  const r = spawnSync(cmd, a, { stdio: 'inherit', cwd: APP, env: process.env });
  if (r.status !== 0) { console.error(`${name} failed (${r.status})`); process.exit(1); }
};
const free = (port) => new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); res(false); }); s.on('error', () => res(true)); });

(async () => {
  step('engine', process.execPath, ['--max-old-space-size=6144', path.join(__dirname, 'engine.js'), APP, R2, OUT]);
  if (!noUi) {
    const port = 8151;
    const data = path.join(OUT, 'shell-data');
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'tests', 'shell-mock.js'), APP, data, String(port), 'web'], { cwd: APP, stdio: 'ignore' });
    for (let i = 0; i < 80 && (await free(port)); i++) await new Promise((r) => setTimeout(r, 250));
    try { step('ui', process.execPath, [path.join(__dirname, 'ui.js'), `http://127.0.0.1:${port}/`, OUT]); } finally { srv.kill(); }
  }
  step('images', PY, [path.join(__dirname, 'images.py'), OUT]);
  step('report', process.execPath, [path.join(__dirname, 'report.js'), OUT]);
  console.log('\nreport:', path.join(OUT, 'visual', 'report.html'));
})();
