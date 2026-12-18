// render.js — עימוד פרק הדוגמה במנוע ושמירתו כ-PDF, בשביל מדריך המשתמש.
// node render.js <APP> <R2> <out.pdf> [settings.json]
// גם מודול: require('./render').setup(APP, R2) מחזיר { typeset(settingsPatch), pdf(result) }.
'use strict';
const fs = require('fs'), path = require('path');
const UG = path.join(__dirname, '..', '..', 'user-guide');

async function setup(APP, R2) {
  const H = await require(path.join(__dirname, '..', '..', 'tests', 'engine-harness'))(APP, R2, { 'measure-impl': 'shaped' });
  const { AssetResolver } = H.R('assets/asset-resolver');
  const { exportPdfFromModel } = H.R('output/export-api');
  const A = path.resolve(APP, 'ui/public/assets/imud'), J = (f) => JSON.parse(fs.readFileSync(path.join(A, f), 'utf8'));
  const FD = path.join(R2, 'red-build/ui/assets/imud/fonts');
  const cat = new Map(J('imud-fonts.json').map((e) => [e.family, e.file]));
  for (const e of J('fonts-extended.json')) if (!cat.has(e.family)) cat.set(e.family, e.file);
  const text = fs.readFileSync(path.join(UG, 'sample-chapter.txt'), 'utf8');
  const ext = JSON.parse(fs.readFileSync(path.join(UG, 'sample-extensions.json'), 'utf8'));
  const imgs = fs.readdirSync(path.join(UG, 'images')).filter((f) => /\.(png|jpe?g)$/.test(f));
  const mkAssets = () => {
    const a = new AssetResolver();
    for (const f of imgs) a.addBytes('images/' + f, new Uint8Array(fs.readFileSync(path.join(UG, 'images', f))));
    return a;
  };
  // ברירות המחדל של התוכנה (מה שספר חדש מקבל), ולא ההגדרות של הפרויקט המקורי שהשער בודק מולן
  const appDefaults = H.R('core/settings-registry').getDefaultSettings();
  const fr = H.R('typography/font-resolver');
  for (const v of new Set(Object.values(appDefaults))) {
    if (typeof v === 'string' && cat.has(v)) { const f = path.join(FD, cat.get(v)); if (/\.ttf$/i.test(f) && fs.existsSync(f)) fr.registerFont(v, new Uint8Array(fs.readFileSync(f)), { source: 'manual' }); }
  }
  const base = { ...appDefaults, 'measure-impl': 'shaped', _customStyles: ext.styles, _customPages: ext.pages };
  return {
    H, text, base,
    typeset(patch = {}, src = text) { return H.typeset(src, { ...base, ...patch }, { ...H.env, assets: mkAssets() }); },
    pdf(r) {
      const bf = r.settings['body-font'];
      // בדפדפן התמונות עוברות רסטור בקנבס; כאן התמונות הן JPEG ונכנסות כמו שהן
      const docImages = new Map();
      for (const pg of r.pageModel.pages) for (const im of (pg.images || [])) {
        const f = path.join(UG, im.resourcePath || '');
        if (im.assetId != null && /\.jpe?g$/i.test(f) && fs.existsSync(f)) {
          const jpeg = new Uint8Array(fs.readFileSync(f)), d = H.R('output/document-image-raster').jpegDimensions(jpeg);
          docImages.set(String(im.assetId), { jpeg, w: d.w || d.width, h: d.h || d.height });
        }
      }
      const e = exportPdfFromModel(r.pageModel, r.settings, new Uint8Array(fs.readFileSync(path.join(FD, cat.get(bf)))), bf, { docImages });
      const b = e && (e.pdf || e.bytes);
      if (!b) throw new Error('export failed: ' + JSON.stringify(e && (e.error || e)).slice(0, 300));
      return Buffer.from(b);
    }
  };
}
module.exports = { setup };

if (require.main === module) {
  const [APP, R2, OUT, SJ] = process.argv.slice(2);
  (async () => {
    const S = await setup(APP, R2);
    const r = S.typeset(SJ ? JSON.parse(fs.readFileSync(SJ, 'utf8')) : {});
    console.log('pages', r.pageModel.pages.length, 'preserved', r.contentPreserved, r.pageModel.pages.map((p) => p.type).join(','));
    const diag = (r.events && r.events.toTraceV2 ? r.events.toTraceV2().events : []).filter((e) => /error|fail|unresolved|invalid/i.test(e.label)).map((e) => e.label);
    if (diag.length) console.log('diag', [...new Set(diag)].join(' '));
    fs.writeFileSync(OUT, S.pdf(r));
  })().catch((e) => { console.error(e); process.exit(1); });
}
