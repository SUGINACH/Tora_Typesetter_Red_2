// ui/precise/desktop-fonts.js — גופני Windows במעטפת: גופן מותקן נטען בשמו, וגופן חסר מקבל תחליף מדווח
'use strict';

const { fsTypeVerdict } = require('./local-fonts');

const BOLD = /bold|black|heavy|מודגש|שחור|בולד|עבה/i;
const norm = (s) => String(s).toLowerCase().replace(/[\s_-]+/g, '');

/**
 * ההגדרות של הספר אינן משתנות: הבתים של התחליף נרשמים בשם הגופן שהספר מבקש,
 * ולכן אותו ספר ייראה כמתוכנן במחשב שבו הגופן מותקן.
 * @param {{getFonts:()=>Promise<{fonts:Array<{family:string,bold:boolean,italic:boolean,fsType:number}>, table:{families:object, fallback:string[]}}>,
 *   readFont:(family:string,bold:boolean)=>Promise<ArrayBuffer>}} desktop
 * @param {(replaced:Map<string,string|null>)=>void} [onReplaced] כשגופן קיבל תחליף, או שלא נמצא לו תחליף (null)
 */
function createDesktopFonts(desktop, onReplaced) {
  let listed = null;
  const replaced = new Map();
  function list() {
    if (!listed) {
      listed = desktop.getFonts().then(({ fonts, table }) => {
        const allowed = fonts.filter((f) => fsTypeVerdict({ family: f.family, fsType: f.fsType & 0x0F0F }).allowed);
        const families = [...new Set(allowed.map((f) => f.family))].sort((a, b) => a.localeCompare(b, 'he'));
        return { families, byNorm: new Map(families.map((f) => [norm(f), f])), table };
      });
      listed.catch(() => { listed = null; });
    }
    return listed;
  }
  /** המשפחה המותקנת שתשמש: השם עצמו, השם שבקובץ, אחר כך הטבלה, ואחר כך תחליף כללי. */
  function choose({ byNorm, table }, wanted, file) {
    const base = wanted.replace(/[\s-]*bold$/i, '');
    const installed = (f) => byNorm.get(norm(f));
    // «ליבורנה מודגש» של הקטלוג הוא Livorna-Bold.ttf, וב-Windows אותו גופן נקרא Livorna
    const stem = norm(file.replace(/\.\w+$/, '')).replace(/(regular|normal|vf)$/, '');
    const own = installed(wanted) || installed(base) || installed(stem) || installed(stem.replace(/bold$/, ''));
    if (own) return { family: own, own: true };
    const from = Object.keys(table.families).find((k) => norm(k) === norm(base));
    const family = [...(from ? table.families[from] : []), ...table.fallback].map(installed).find(Boolean);
    return family ? { family, own: false } : null;
  }
  return {
    families: () => list().then((l) => l.families),
    replaced,
    /** הגופן עצמו מותקן, ולא רק תחליף שלו. */
    has: (wanted, file = '') => list().then((l) => !!(choose(l, wanted, file) || {}).own),
    /** @param {string} [file] הקובץ שהקטלוג רושם לשם הזה @param {boolean} [bold] ברירת המחדל לפי השם והקובץ
     * @returns {Promise<ArrayBuffer|null>} */
    async load(wanted, file = '', bold = BOLD.test(wanted) || BOLD.test(file)) {
      const hit = choose(await list(), wanted, file);
      if (!hit || !hit.own) {
        replaced.set(wanted, hit ? hit.family : null);
        if (onReplaced) onReplaced(replaced);
      }
      if (!hit) return null;
      const bytes = await desktop.readFont(hit.family, bold);
      return bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes).buffer;
    }
  };
}

module.exports = { createDesktopFonts };
