// node shell-ui.test.js <APP> — צד הממשק של המעטפת: תחליפי גופנים, שחזור הספר, תשובת ה-AI
const fs = require('fs'), path = require('path'), assert = require('assert'); const APP = path.resolve(process.argv[2]), U = (m) => require(path.join(APP, 'ui/precise', m));
(async () => {
  const { createDesktopFonts } = U('desktop-fonts'), table = require(path.join(APP, 'shell/font-replacements.json')), asked = [];
  const mk = (names) => createDesktopFonts({ getFonts: async () => ({ fonts: names.map(([family, fsType = 0]) => ({ family, bold: false, italic: false, fsType })), table }), readFont: async (f, b) => { asked.push(f + (b ? '+' : '')); return new ArrayBuffer(4); } });
  const f = mk([['David'], ['FrankRuehl'], ['Frank Ruhl Libre'], ['Arial', 8], ['Locked', 2]]);
  for (const w of ['Frank Ruhl Libre', 'DavidLibre-Bold', 'AlphaBlack', 'ליבורנה מודגש', 'Locked']) assert(await f.load(w));
  await f.load('FrankReal', 'FrankReal-Bold.ttf', true);
  assert.deepStrictEqual(asked, ['Frank Ruhl Libre', 'David+', 'David+', 'David+', 'David', 'FrankRuehl+']);
  assert(!f.replaced.has('Frank Ruhl Libre') && f.replaced.get('FrankReal') === 'FrankRuehl'); assert(!(await f.families()).includes('Locked'));
  const none = mk([['Wingdings']]); assert.strictEqual(await none.load('X'), null); assert.strictEqual(none.replaced.get('X'), null);
  const own = mk([['David Libre'], ['David']]); await own.load('DavidLibre-Bold'); assert.strictEqual(asked.pop(), 'David Libre+'); assert.strictEqual(own.replaced.size, 0);
  // שם עברי של הקטלוג הוא אותו גופן שב-Windows נקרא בשם הקובץ: אינו החלפה, ואינו מדווח ככזו
  const heb = mk([['Livorna', 6], ['Assistant ExtraLight'], ['David', 8]]), files = [['ליבורנה מודגש', 'Livorna-Bold.ttf', 'Livorna+'], ['אסיסטנט קל מאוד', 'Assistant-Extra-Light.ttf', 'Assistant ExtraLight'], ['ליבורנה רגיל', 'Livorna-Regular.ttf', 'Livorna']];
  for (const [name, file, want] of files) { assert(await heb.has(name, file)); await heb.load(name, file); assert.strictEqual(asked.pop(), want); } assert.strictEqual(heb.replaced.size, 0);
  assert(!(await heb.has('AlphaBlack', 'AlphaBlack.ttf'))); await heb.load('AlphaBlack', 'AlphaBlack.ttf'); assert.strictEqual(heb.replaced.get('AlphaBlack'), 'David');

  // הרשאת הטמעה (OS/2 fsType): Restricted רק כשהוא לבדו; Preview & Print מותר, כי ה-PDF הוא מסמך לצפייה ולהדפסה
  const { fsTypeVerdict, createLocalFonts } = U('local-fonts'), may = (fsType) => fsTypeVerdict({ family: 'X', fsType, noSubsetting: !!(fsType & 0x100) });
  assert.deepStrictEqual([0, 4, 6, 8, 12, 0x100, 0x104].map((t) => may(t).allowed), Array(7).fill(true)); assert.deepStrictEqual([1, 2, 3, 0x102, 0x200, 0x204, 0x400].map((t) => may(t).allowed), Array(7).fill(false)); assert(may(0x100).warn);
  // גופני המערכת בדפדפן: רשימה ריקה היא חסימה ולא «נמצאו 0», וכל פנים מוצעות בשם משלהן
  const lf = createLocalFonts({ engine: {} }); global.window = { queryLocalFonts: async () => [] }; assert.strictEqual((await lf.systemChoices()).code, 'empty');
  window.queryLocalFonts = async () => [['David', 'Bold'], ['David', 'Regular'], ['Alpha', 'Black'], ['', 'Regular']].map(([family, style]) => ({ family, style })); assert.deepStrictEqual((await lf.systemChoices()).fonts.map((x) => x.name), ['David Bold', 'David', 'Alpha Black']);
  // שמירת עותק מתיקייה: רגיל ומודגש נשמרים שניהם, וקובץ פגום מוצג עם סיבה
  if (process.platform === 'win32') {
    const { hasHebrew } = U('local-fonts'), F = (n) => { const b = fs.readFileSync(path.join(process.env.WINDIR, 'Fonts', n)); return { name: n, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
    const kept = createLocalFonts({ engine: { registerFont: async () => ({ ok: true }) }, isFamilyTaken: async () => true }), bad = { name: 'bad.ttf', arrayBuffer: async () => new ArrayBuffer(20) };
    const found = await kept.folderChoices([F('david.ttf'), F('davidbd.ttf'), bad, { name: 'readme.txt' }]); assert.deepStrictEqual(found.map((x) => [x.name, !!x.problem]), [['David', false], ['David Bold', false], ['bad.ttf', true]]);
    const r = await kept.saveChosen(found.slice(0, 2)); assert.strictEqual(r.failed.length, 2); assert(kept.has('David') && kept.has('David Bold')); // בלי IndexedDB: זמין, ומדווח שלא נשמר
    assert(hasHebrew(new Uint8Array(await F('david.ttf').arrayBuffer()))); assert(!hasHebrew(new Uint8Array(await F('symbol.ttf').arrayBuffer())));
  }
  delete global.window;

  const { createRecovery } = U('recovery'); const disk = new Map(); let text = 'ספר', stamp = '1', busy = false, fail = false, errs = 0, zips = 0;
  const r = createRecovery({ readData: async (p) => disk.get(p) || new ArrayBuffer(0), writeData: async (p, b) => { if (fail) throw new Error('דיסק מלא'); disk.set(p, b); }, removeData: async (p) => disk.delete(p) }, { getState: () => ({ text, stamp }), isBusy: () => busy, buildZip: async () => { zips++; return new Uint8Array([zips]); }, isSample: (t) => t === 'דוגמה', onError: () => errs++ });
  assert.strictEqual(await r.load(), null); assert(await r.tick()); assert(!(await r.tick())); stamp = '2'; busy = true; assert(!(await r.tick())); busy = false; assert(await r.tick()); assert.deepStrictEqual([...(await r.load())], [2]);
  fail = true; text = 'ספר אחר'; await r.tick(); await r.tick(); assert.strictEqual(errs, 1); fail = false; assert(await r.tick()); text = 'דוגמה'; assert(await r.tick()); assert.strictEqual(await r.load(), null);

  const { parseAnswer, promptFor } = U('summary-ai'); assert.strictEqual(parseAnswer('```json\n{"summary":" א \\n ב "}\n```'), 'א ב');
  for (const bad of ['', 'טקסט', '{}', '{"summary":5}', '{"summary":" "}']) assert.throws(() => parseAnswer(bad)); assert(promptFor({ title: 'ש', text: 'ט' }).includes('שם הסימן: ש'));
  console.log('צד הממשק של המעטפת: תקין');
})().catch((e) => { console.error(e); process.exit(1); });
