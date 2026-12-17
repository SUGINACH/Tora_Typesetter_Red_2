// node shell-ui.test.js <APP> — צד הממשק של המעטפת: תחליפי גופנים, שחזור הספר, תשובת ה-AI
const path = require('path'), assert = require('assert'); const APP = path.resolve(process.argv[2]), U = (m) => require(path.join(APP, 'ui/precise', m));
(async () => {
  const { createDesktopFonts } = U('desktop-fonts'), table = require(path.join(APP, 'shell/font-replacements.json')), asked = [];
  const mk = (names) => createDesktopFonts({ getFonts: async () => ({ fonts: names.map(([family, fsType = 0]) => ({ family, bold: false, italic: false, fsType })), table }), readFont: async (f, b) => { asked.push(f + (b ? '+' : '')); return new ArrayBuffer(4); } });
  const f = mk([['David'], ['FrankRuehl'], ['Frank Ruhl Libre'], ['Arial', 8], ['Locked', 2]]);
  for (const w of ['Frank Ruhl Libre', 'DavidLibre-Bold', 'AlphaBlack', 'ליבורנה מודגש', 'Locked']) assert(await f.load(w));
  await f.load('FrankReal', true);
  assert.deepStrictEqual(asked, ['Frank Ruhl Libre', 'David+', 'David+', 'David+', 'David', 'FrankRuehl+']);
  assert(!f.replaced.has('Frank Ruhl Libre') && f.replaced.get('FrankReal') === 'FrankRuehl'); assert(!(await f.families()).includes('Locked'));
  const none = mk([['Wingdings']]); assert.strictEqual(await none.load('X'), null); assert.strictEqual(none.replaced.get('X'), null);
  const own = mk([['David Libre'], ['David']]); await own.load('DavidLibre-Bold'); assert.strictEqual(asked.pop(), 'David Libre+'); assert.strictEqual(own.replaced.size, 0);

  const { createRecovery } = U('recovery'); const disk = new Map(); let text = 'ספר', stamp = '1', busy = false, fail = false, errs = 0, zips = 0;
  const r = createRecovery({ readData: async (p) => disk.get(p) || new ArrayBuffer(0), writeData: async (p, b) => { if (fail) throw new Error('דיסק מלא'); disk.set(p, b); }, removeData: async (p) => disk.delete(p) }, { getState: () => ({ text, stamp }), isBusy: () => busy, buildZip: async () => { zips++; return new Uint8Array([zips]); }, isSample: (t) => t === 'דוגמה', onError: () => errs++ });
  assert.strictEqual(await r.load(), null); assert(await r.tick()); assert(!(await r.tick())); stamp = '2'; busy = true; assert(!(await r.tick())); busy = false; assert(await r.tick()); assert.deepStrictEqual([...(await r.load())], [2]);
  fail = true; text = 'ספר אחר'; await r.tick(); await r.tick(); assert.strictEqual(errs, 1); fail = false; assert(await r.tick()); text = 'דוגמה'; assert(await r.tick()); assert.strictEqual(await r.load(), null);

  const { parseAnswer, promptFor } = U('summary-ai'); assert.strictEqual(parseAnswer('```json\n{"summary":" א \\n ב "}\n```'), 'א ב');
  for (const bad of ['', 'טקסט', '{}', '{"summary":5}', '{"summary":" "}']) assert.throws(() => parseAnswer(bad)); assert(promptFor({ title: 'ש', text: 'ט' }).includes('שם הסימן: ש'));
  console.log('צד הממשק של המעטפת: תקין');
})().catch((e) => { console.error(e); process.exit(1); });
