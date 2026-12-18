// engine.js <APP> <R2> <outDir> — בדיקת לוח ההגדרות במנוע, על פרק הדוגמה (user-guide/sample-chapter.txt).
//
// לכל הגדרה בלוח (BINDINGS) נבדק אם היא משנה את מה שהיא אמורה, ורק אותו. בלי כל הצירופים:
//  1. בודדת: ההגדרה לבדה עם ערך אחר. כך נמדדת «טביעת הרגל» שלה: אילו רכיבים בעמודים השתנו
//     (גוף, כל רמת כותרת, הערות, שער, תוכן, כותרות עליונות, מספרי עמוד, עיטורים...).
//  2. תלויה: הגדרה שלא שינתה דבר נבדקת שוב כשהגדרה קשורה (מתג, אופן) במצב אחר. «עובדת כש-X».
//  3. משולבת: הגדרות שטביעות הרגל שלהן זרות זו לזו, ושאינן מזיזות את הטקסט בין עמודים, משתנות
//     יחד. כל רכיב חייב לצאת בדיוק כמו בריצה הבודדת של ההגדרה שלו, ורכיב שאף אחת מהן לא נוגעת
//     בו חייב להישאר כמו בבסיס. סטייה = השפעה הדדית, והקבוצה מפורקת לזוגות כדי למצוא את האשמה.
//  4. זוגות ידועים: הגדרות שמשפיעות זו על זו נבדקות בכל צירוף ערכים, ולא יותר.
//  5. סטטי: הגדרה שלא נמצאה לה השפעה נבדקת בקוד: האם מישהו בכלל קורא אותה.
// הפלט: <outDir>/engine.json, ו-PDF לכל ריצה שצריך ממנה תמונה (<outDir>/pdf).
// מנוע העיצוב (HarfBuzz) מתמלא בזיכרון אחרי ~2000 עימודים באותו תהליך, ולכן כל שלב, וכל מנה של הגדרות בשלב,
// רץ בתהליך נפרד (node engine.js ... --phase=<שלב> --from=<i> --to=<j>). המצב בין התהליכים: <outDir>/engine-state.json.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const H = (x) => crypto.createHash('sha1').update(x).digest('hex').slice(0, 12);
const ARGS = process.argv.slice(2), [APP, R2, OUT] = ARGS.filter((a) => !a.startsWith('--'));
const opt = (n) => { const a = ARGS.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const PHASE = opt('phase'), FROM = Number(opt('from') || 0), TO = Number(opt('to') || 1e9);
const STATE = () => path.join(OUT, 'engine-state.json');
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s]`, ...a);

const FONT_ALT = ['David Libre', 'Frank Ruhl Libre', 'Guttman Rashi', 'Noto Serif Hebrew'];

// ---------- ערכים ----------
function altValues(b, def) {
  const t = b.type;
  if (t === 'bool') return [{ v: !(def === true), label: def === true ? 'כבוי' : 'דלוק' }];
  if (b.enum && b.enum.length) {
    return b.enum.filter((v) => String(v) !== String(def)).map((v) => ({ v: t === 'number' ? Number(v) : v, label: String(v) }));
  }
  if (t === 'font') { const v = FONT_ALT.find((f) => f !== def); return [{ v, label: v }]; }
  if (t === 'color') return [{ v: '#b00020', label: 'אדום (#b00020)' }];
  if (t === 'number') {
    const d = Number(def), out = [];
    if (!Number.isFinite(d)) return [];
    const mn = Number(b.min), mx = Number(b.max);
    const r = (v) => (Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 100) / 100);
    if (Number.isFinite(mx) && mx > d) out.push({ v: r(d + (mx - d) * 0.5), label: 'אמצע הדרך למקסימום' }, { v: mx, label: 'מקסימום' });
    if (Number.isFinite(mn) && mn < d) out.push({ v: mn, label: 'מינימום' });
    if (!out.length) out.push({ v: r(d ? d * 1.5 : 1), label: 'פי 1.5' });
    return out.filter((o, i, a) => o.v !== d && a.findIndex((x) => x.v === o.v) === i).map((o) => ({ ...o, label: o.label + ' (' + o.v + ')' }));
  }
  if (t === 'string') return [{ v: 'טקסט לדוגמה', label: '«טקסט לדוגמה»' }];
  return [];
}

const { fingerprint: fpOf, diffKinds, kindLabel, KIND_NAMES, where: whereEl } = require('./fp');
const fingerprint = (r) => fpOf(r.pageModel);

// ---------- תלויות ----------
const SIMPLE_WHEN = { // מ-ui/simple/controls.js ומהערות הרישום: ההורה ומצבו שמפעיל
  'siman-': { 'siman-enabled': true }, 'en-': { 'note-placement-mode': 'endnotes' }, 'endnote-': { 'note-placement-mode': 'endnotes' },
  'first-word-': { 'first-word-mode': 'inline' }, 'page-num-': { 'show-page-numbers': true }
};

/** כל שלב, וכל מנה של הגדרות, בתהליך משלו (ראו למעלה) */
function coordinate() {
  const { spawnSync } = require('child_process');
  const n = require(path.join(APP, 'ui/precise/bindings.generated.js')).BINDINGS.length;
  if (fs.existsSync(STATE())) fs.unlinkSync(STATE());
  const t0 = Date.now();
  const go = (phase, from = 0, to = n) => {
    const r = spawnSync(process.execPath, ['--max-old-space-size=6144', __filename, APP, R2, OUT, '--phase=' + phase, '--from=' + from, '--to=' + to], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`phase ${phase} ${from}-${to} failed (${r.status})`);
  };
  for (let i = 0; i < n; i += 120) go('singles', i, i + 120);
  for (let i = 0; i < n; i += 25) go('deps', i, i + 25);
  go('combined'); go('pairs');
  const st = JSON.parse(fs.readFileSync(STATE(), 'utf8')); st.seconds = Math.round((Date.now() - t0) / 1000); fs.writeFileSync(STATE(), JSON.stringify(st));
  go('final');
}

(async () => {
  if (!PHASE) return coordinate();
  const S = await require(path.join(__dirname, '..', 'tools', 'user-guide', 'render.js')).setup(APP, R2);
  const { BINDINGS } = require(path.join(APP, 'ui/precise/bindings.generated.js'));
  const { getSettingDefs } = require(path.join(APP, 'engine/core/settings-registry'));
  const { scopeOf } = require(path.join(APP, 'ui/store/settings-store'));
  const DEFS = new Map(getSettingDefs().map((d) => [d.id, d]));
  fs.mkdirSync(path.join(OUT, 'pdf'), { recursive: true });

  let runs = 0;
  const cache = new Map();
  function run(patch, src) {
    const key = JSON.stringify(Object.keys(patch).sort().map((k) => [k, patch[k]])) + (src ? H(src) : '');
    if (cache.has(key)) return cache.get(key);
    runs++;
    let out;
    try {
      const r = src ? S.typeset(patch, src) : S.typeset(patch);
      const { fp, el } = fingerprint(r);
      out = { ok: true, r, fp, el, pages: r.pageModel.pages.length, preserved: r.contentPreserved === true };
    } catch (e) { out = { ok: false, error: String(e && e.message || e).slice(0, 300) }; }
    cache.set(key, out);
    if (cache.size > 60) { const first = cache.keys().next().value; if (first !== '[]') cache.delete(first); }
    return out;
  }
  let pdfN = 0;
  function savePdf(res, name) { const f = path.join(OUT, 'pdf', name + '.pdf'); if (!fs.existsSync(f)) fs.writeFileSync(f, S.pdf(res.r)); pdfN++; return path.relative(OUT, f).replace(/\\/g, '/'); }
  const where = (A, B, kind) => whereEl(A.el, B.el, A.r.pageModel, B.r.pageModel, kind);

  const base = run({});
  if (!base.ok) throw new Error('base failed: ' + base.error);
  const basePdf = savePdf(base, '_base');
  const ST = fs.existsSync(STATE()) ? JSON.parse(fs.readFileSync(STATE(), 'utf8')) : { res: {}, combined: [], pairs: [], runs: 0, pdfs: 0 };
  const save = () => { ST.runs += runs; ST.pdfs += pdfN; fs.writeFileSync(STATE(), JSON.stringify(ST)); };
  const settings = BINDINGS.map((b) => ({ key: b.id, label: b.labelHe, panel: b.panel, type: b.type, control: b.control, def: S.base[b.id] !== undefined ? S.base[b.id] : b.def, b }));
  const slice = settings.slice(FROM, TO);
  const res = ST.res;
  // לפי מפתח: רק הגדרות שבמנה הזאת נבדקות בשלב
  const inSlice = (s) => slice.includes(s);

  if (PHASE === 'singles' && FROM === 0) {
    log('base', base.pages, 'pages, preserved', base.preserved, 'kinds', Object.keys(base.fp).length);
    // שתי ריצות של הבסיס חייבות לצאת זהות, אחרת ההשוואות חסרות משמעות
    cache.clear(); const base2 = run({}); cache.set('[]', base);
    ST.stableBase = diffKinds(base.fp, base2.fp).length === 0;
  }

  // ---------- 1. בודדות ----------
  if (PHASE === 'singles') for (const s of slice) {
    const alts = altValues(s.b, s.def);
    const rec = res[s.key] = { key: s.key, label: s.label, panel: s.panel, type: s.type, control: s.control, def: s.def, scope: scopeOf(s.key), singles: [] };
    if (!alts.length) { rec.status = 'no-alt'; continue; }
    for (const a of alts.slice(0, s.b.enum ? 6 : 3)) {
      const x = run({ [s.key]: a.v });
      const one = { v: a.v, label: a.label, ok: x.ok, error: x.error };
      if (x.ok) { one.kinds = diffKinds(base.fp, x.fp); one.flow = x.fp._flow !== base.fp._flow || x.pages !== base.pages; one.moves = one.flow || x.fp._bodyGeom !== base.fp._bodyGeom; one.preserved = x.preserved; one.pages = x.pages; }
      rec.singles.push(one);
      if (x.ok && one.kinds.length && !rec.shot) {
        rec.shot = { patch: { [s.key]: a.v }, label: a.label, pdf: savePdf(x, 's-' + s.key), basePdf, kinds: one.kinds.map((k) => ({ kind: k, name: kindLabel(k), at: where(base, x, k) })).filter((k) => k.at) };
      }
    }
    // סימנים שכותבים בטקסט עצמו: משנים גם את הטקסט, ומצפים לאותה תוצאה בדיוק
    const TEXT_ALT = { 'fn-delim-open': ['((', /\[/g], 'fn-delim-close': ['))', /\]/g], 'dh-mark-open': ['⟨', /(?<!\{)\{(?!\{)/g], 'dh-mark-close': ['⟩', /(?<!\})\}(?!\})/g], 'fn2-prefix': ['מקור אחר:', /מקור:/g], 'en-line-prefix': ['סוף -', /^הערת סיום -/gm] };
    if (TEXT_ALT[s.key]) {
      const [v, re] = TEXT_ALT[s.key];
      const src = S.text.replace(re, s.key === 'en-line-prefix' ? 'סוף -' : v);
      const hits = (S.text.match(re) || []).length;
      if (hits) {
        const x = run({ [s.key]: v }, src);
        // אותן הערות זוהו, וגוף הטקסט עומד באותם מקומות (סוגריים שבתוך הערה הם טקסט, ולכן הם עצמם משתנים)
        rec.textAdapted = { v, hits, ok: x.ok, same: x.ok && x.preserved && x.fp._notes === base.fp._notes && x.fp._flow === base.fp._flow && x.fp._bodyGeom === base.fp._bodyGeom && x.pages === base.pages, preserved: x.ok && x.preserved, error: x.error };
      } else rec.textAdapted = { v, hits: 0 };
    }
    rec.changed = rec.singles.some((o) => o.kinds && o.kinds.length);
    rec.flow = rec.singles.some((o) => o.flow);
    rec.moves = rec.singles.some((o) => o.moves);
    rec.kinds = [...new Set(rec.singles.flatMap((o) => o.kinds || []))];
  }
  if (PHASE === 'singles') { log('singles', FROM + '-' + Math.min(TO, settings.length), 'runs', runs); save(); return; }

  // ---------- 2. תלויות ----------
  const tok = (k) => k.split('-').filter((t) => !/^(pt|px|em|pct|size|color|font|enabled|mode|show|use)$/.test(t));
  const switches = settings.filter((s) => s.type === 'bool' || (s.b.enum && s.b.enum.length && s.b.enum.length <= 6));
  if (PHASE === 'deps') for (const s of slice) {
    const rec = res[s.key];
    if (rec.changed || rec.status === 'no-alt') continue;
    const mine = tok(s.key);
    const cands = [];
    for (const [pre, patch] of Object.entries(SIMPLE_WHEN)) if (s.key.startsWith(pre)) cands.push(patch);
    for (const p of switches) {
      if (p.key === s.key) continue;
      const theirs = tok(p.key);
      const share = mine.filter((t) => t.length > 2 && theirs.includes(t)).length;
      if (!share || (p.panel !== s.panel && share < 2)) continue;
      for (const a of altValues(p.b, p.def).slice(0, 5)) cands.push({ [p.key]: a.v });
    }
    cands.push({ 'note-placement-mode': 'endnotes' }, { 'heading-1-mode': 'regular' }, { 'heading-2-mode': 'new-page' });
    rec.tried = 0;
    const seen = new Set();
    for (const patch of cands) {
      const pk = JSON.stringify(patch); if (seen.has(pk)) continue; seen.add(pk);
      if (rec.tried >= 16) break;
      rec.tried++;
      const A = run(patch);
      if (!A.ok) continue;
      for (const a of altValues(s.b, s.def).slice(0, 2)) {
        const x = run({ ...patch, [s.key]: a.v });
        if (!x.ok) { rec.depError = x.error; continue; }
        const kinds = diffKinds(A.fp, x.fp);
        if (kinds.length) {
          rec.dependsOn = { patch, labels: Object.entries(patch).map(([k, v]) => ({ key: k, label: (settings.find((q) => q.key === k) || {}).label || k, v })) };
          rec.kinds = kinds; rec.changed = true; rec.dependent = true;
          rec.shot = { patch: { ...patch, [s.key]: a.v }, label: a.label, pdf: savePdf(x, 's-' + s.key), basePdf: savePdf(A, 'dep-' + H(pk)), kinds: kinds.map((k) => ({ kind: k, name: kindLabel(k), at: where(A, x, k) })).filter((k) => k.at) };
          // ובלי ההורה במצב הזה, ההגדרה באמת לא משפיעה (נבדק בשלב 1)
          break;
        }
      }
      if (rec.dependsOn) break;
    }
  }
  if (PHASE === 'deps') { log('dependencies', FROM + '-' + Math.min(TO, settings.length), 'runs', runs); save(); return; }

  if (PHASE === 'combined') {
  // ---------- 5. סטטי: מי קורא את ההגדרה ----------
  const SRC = [];
  const walkSrc = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walkSrc(p); else if (/\.js$/.test(f.name) && !/generated|settings-registry|help-registry|lang-en|bundle/.test(f.name)) SRC.push([path.relative(APP, p).replace(/\\/g, '/'), fs.readFileSync(p, 'utf8')]); } };
  for (const d of ['engine', 'ui/precise', 'ui/simple', 'ui/store']) walkSrc(path.join(APP, d));
  const TEMPLATES = [];
  for (const [f, t] of SRC) for (const m of t.matchAll(/`([a-z0-9-]*\$\{[^}`]+\}[a-z0-9${}-]*)`/g)) {
    const src = m[1];
    if (!/^[a-z0-9-]*\$\{/.test(src) && !/-/.test(src)) continue;
    const re = new RegExp('^' + src.split(/\$\{[^}]+\}/).map((x) => x.replace(/[-]/g, '\\-')).join('[a-z0-9-]+') + '$');
    if (src.replace(/\$\{[^}]+\}/g, '').length >= 4) TEMPLATES.push([f, re, src]);
  }
  for (const s of settings) {
    const rec = res[s.key];
    if (rec.changed) continue;
    const def = DEFS.get(s.key) || {};
    const q = new RegExp("['\"`]" + s.key.replace(/[-]/g, '\\-') + "['\"`]");
    rec.readBy = SRC.filter(([, t]) => q.test(t)).map(([f]) => f);
    // גם שם שנבנה מחלקים: settings[`page-bg-${role}-mode`]
    if (!rec.readBy.length) rec.readBy = TEMPLATES.filter(([, re]) => re.test(s.key)).map(([f, , t]) => f + ' (' + t + ')');
    rec.consumers = def.consumers || [];
  }

  // ---------- 3. משולבות ----------
  // לא משלבים הגדרה שמזיזה את שורות הגוף (גם בין טורים): כל מה שתלוי במיקום הטקסט זז איתה. היא נבדקה לבדה.
  const eligible = settings.map((s) => res[s.key]).filter((r) => r.changed && !r.dependent && !r.moves && r.kinds.length && r.shot && r.singles.every((o) => o.ok && o.preserved !== false));
  // מפתחות התנגשות: עמוד מורכב (שער, תוכן, עמוד מותאם) הוא יחידה אחת, כי כל מה שבו מסודר יחד;
  // והגדרה שמשנה רכיב בשני סוגי עמודים ויותר היא סגנון כללי שלו (למשל מסגרת לכל מספרי העמודים), ותופסת אותו בכל העמודים
  const COMPOSITE = /^(shaar-|toc-|custom|preface|blank)/;
  const conflictKeys = (r) => {
    const fam = new Map();
    for (const k of r.kinds) { const [a, t] = k.split('@'); if (!fam.has(a)) fam.set(a, new Set()); fam.get(a).add(t); }
    const out = new Set();
    for (const k of r.kinds) {
      const [a, t] = k.split('@');
      if (t && COMPOSITE.test(t)) out.add('page@' + t);
      out.add(fam.get(a).size >= 2 ? a.replace(/^decor:.*/, 'decor') + '@*' : k);
    }
    return out;
  };
  const clash = (keys, taken) => [...keys].some((k) => taken.has(k) || (k.endsWith('@*') ? [...taken].some((t) => t.split('@')[0] === k.split('@')[0]) : taken.has(k.split('@')[0] + '@*')));
  const groups = [];
  for (const r of eligible.sort((a, b) => b.kinds.length - a.kinds.length)) {
    const keys = conflictKeys(r);
    const g = groups.find((x) => x.members.length < 12 && !clash(keys, x.keys));
    if (g) { g.members.push(r); keys.forEach((k) => g.keys.add(k)); } else groups.push({ members: [r], keys: new Set(keys) });
  }
  const combined = [];
  for (const [gi, g] of groups.entries()) {
    if (g.members.length < 2) continue;
    const patch = Object.assign({}, ...g.members.map((m) => m.shot.patch));
    const x = run(patch);
    const c = { n: combined.length + 1, members: g.members.map((m) => m.key), patch, ok: x.ok, error: x.error, problems: [] };
    if (x.ok) {
      c.preserved = x.preserved;
      for (const k of diffKinds(base.fp, x.fp)) {
        const owner = g.members.find((m) => m.kinds.includes(k));
        if (!owner) { c.problems.push({ kind: k, name: kindLabel(k), why: 'השתנה רכיב שאף אחת מההגדרות בקבוצה לא שינתה לבדה' }); continue; }
        const single = run(owner.shot.patch);
        if (single.fp[k] !== x.fp[k]) c.problems.push({ kind: k, name: kindLabel(k), owner: owner.key, why: 'הרכיב יצא אחרת מאשר כשההגדרה שינתה אותו לבדה' });
      }
      for (const m of g.members) for (const k of m.kinds) if (base.fp[k] === x.fp[k]) c.problems.push({ kind: k, name: kindLabel(k), owner: m.key, why: 'ההגדרה שינתה את הרכיב לבדה, אבל לא ביחד עם האחרות' });
      // פירוק: מי מפריע למי
      c.culprits = [];
      for (const p of c.problems.filter((q) => q.owner)) {
        const owner = res[p.owner];
        for (const m of g.members) {
          if (m.key === owner.key) continue;
          const y = run({ ...owner.shot.patch, ...m.shot.patch }), single = run(owner.shot.patch);
          if (y.ok && single.ok && y.fp[p.kind] !== single.fp[p.kind]) c.culprits.push({ a: owner.key, b: m.key, kind: p.kind, name: kindLabel(p.kind) });
        }
      }
      c.pdf = savePdf(x, 'c-' + c.n);
      c.marks = g.members.map((m) => ({ key: m.key, label: m.label, kinds: m.kinds.map((k) => ({ kind: k, name: kindLabel(k), at: where(base, x, k) })).filter((k) => k.at) }));
      for (const m of g.members) { res[m.key].combinedIn = c.n; if (c.problems.some((p) => p.owner === m.key) || c.culprits.some((q) => q.a === m.key || q.b === m.key)) res[m.key].interference = true; }
    }
    combined.push(c);
  }
  ST.combined = combined;
  log('combined runs', combined.length, 'covering', combined.reduce((n, c) => n + c.members.length, 0), 'settings; runs', runs);
  save(); return;
  }
  const combined = ST.combined;

  if (PHASE === 'pairs') {
  // ---------- 4. זוגות ידועים ----------
  const PAIRS = [
    ['note-placement-mode', 'footnote-reset-policy', 'endnote-scope'],
    ['footnote-columns', 'fn-layout-mode'],
    ['balance-chapter-end', 'residual-balance-mode'],
    ['page-size', 'margin-top-px'],
    ['page-size', 'grid-margin-side-pct'],
    ['heading-1-mode', 'shaar-sub-enabled'],
    ['heading-2-mode', 'siman-enabled'],
    ['heading-3-mode', 'heading-4-mode'],
    ['siman-enabled', 'part-intro-align'],
    ['first-word-mode', 'body-last-line-align']
  ];
  const valuesOf = (k) => { const s = settings.find((q) => q.key === k); if (!s) return null; return [{ v: s.def, label: 'ברירת מחדל (' + s.def + ')' }, ...altValues(s.b, s.def).slice(0, s.b.enum ? 6 : 2)]; };
  const pairs = [];
  for (const keys of PAIRS) {
    const vals = keys.map(valuesOf);
    if (vals.some((v) => !v)) { pairs.push({ keys, missing: true }); continue; }
    let combos = [{}];
    keys.forEach((k, i) => { combos = combos.flatMap((c) => vals[i].map((v) => ({ ...c, [k]: v.v }))); });
    const p = { keys, labels: keys.map((k) => res[k] && res[k].label), combos: combos.length, failed: [], lost: [], distinct: 0 };
    const seen = new Set();
    for (const c of combos) {
      const x = run(c);
      if (!x.ok) { p.failed.push({ patch: c, error: x.error }); continue; }
      if (!x.preserved) p.lost.push({ patch: c });
      seen.add(H(JSON.stringify(x.fp)));
    }
    p.distinct = seen.size;
    // דף מגע: הצירוף הראשון והאחרון מול הבסיס
    const last = run(combos[combos.length - 1]);
    if (last.ok) { p.pdf = savePdf(last, 'p-' + keys.join('+')); const k = diffKinds(base.fp, last.fp)[0]; p.at = k ? { kind: k, name: kindLabel(k), at: where(base, last, k) } : null; }
    pairs.push(p);
  }
  ST.pairs = pairs;
  log('pairs done, runs', runs);
  save(); return;
  }
  const pairs = ST.pairs;

  // ---------- תוצאה לכל הגדרה ----------
  for (const s of settings) {
    const r = res[s.key];
    const lost = r.singles.filter((o) => o.ok && o.preserved === false);
    const errs = r.singles.filter((o) => !o.ok);
    if (errs.length) { r.result = 'fail'; r.reason = 'העימוד נכשל עם הערך ' + errs[0].label + ': ' + errs[0].error; }
    else if (r.textAdapted && r.textAdapted.same) { r.result = 'ok'; r.reason = 'סימן שכותבים בטקסט: כשגם הטקסט נכתב עם «' + r.textAdapted.v + '» (' + r.textAdapted.hits + ' מקומות), העימוד יצא זהה בדיוק. כשרק ההגדרה משתנה, הטקסט כבר אינו מזוהה כך' + (lost.length ? ' וחלקו נבלע (צפוי)' : ''); }
    else if (lost.length) { r.result = 'fail'; r.reason = 'טקסט נעלם מהעמודים עם הערך ' + lost.map((o) => o.label).join(', '); }
    else if (r.interference && !r.changed) { r.result = 'fail'; r.reason = 'משפיעה על הגדרה אחרת או מושפעת ממנה בריצה המשולבת ' + r.combinedIn; }
    else if (r.interference) {
      // ההגדרה עובדת לבדה; בריצה המשולבת היא נוגעת באותו רכיב כמו הגדרה אחרת, או שהעמוד כולו זז (שרשרת צפויה). לא תקלה, אבל מסומן לעיון
      const c = (ST.combined || []).find((q) => q.n === r.combinedIn) || {};
      const partners = [...new Set((c.culprits || []).filter((q) => q.a === r.key || q.b === r.key).map((q) => (q.a === r.key ? q.b : q.a)))];
      r.result = 'ok'; r.note = 'interplay';
      r.reason = 'עובדת לבדה. ' + (partners.length ? 'ביחד עם «' + partners.map((k) => (res[k] && res[k].label) || k).join('», «') + '» שתיהן משנות את אותו רכיב, וזה צפוי' : 'בריצה המשולבת ' + r.combinedIn + ' הזיזו ההגדרות יחד גם את העימוד סביבן (שרשרת צפויה)');
    }
    else if (r.changed) { r.result = 'ok'; r.reason = r.dependent ? 'עובדת כש' + r.dependsOn.labels.map((l) => '«' + l.label + '» = ' + l.v).join(' ו') : 'משנה: ' + r.kinds.map(kindLabel).slice(0, 4).join('; ') + (r.kinds.length > 4 ? ' ועוד' : ''); }
    else if (r.status === 'no-alt') { r.result = 'unknown'; r.reason = 'אין ערך אחר לבדוק (שדה קובץ או רשימה ריקה)'; }
    else if (r.scope === 'app') { r.result = 'unknown'; r.reason = 'הגדרה של התוכנה עצמה (התנהגות, אבחון, תצוגה), לא של העימוד'; }
    else if (!r.readBy.length) { r.result = 'fail'; r.reason = 'אף חלק בתוכנה לא קורא את ההגדרה: היא לא מחוברת'; }
    else { r.result = 'unknown'; r.reason = 'לא נראה שינוי בפרק הדוגמה, גם כשהגדרות קשורות שונו (' + r.tried + ' ניסיונות). היא נקראת ב: ' + r.readBy.slice(0, 3).join(', '); }
  }
  const out = { when: new Date().toISOString(), runs: ST.runs + runs, pdfs: ST.pdfs + pdfN, seconds: ST.seconds, stableBase: ST.stableBase, base: { pages: base.pages, preserved: base.preserved, pdf: basePdf, types: base.r.pageModel.pages.map((p) => p.type) }, kindNames: KIND_NAMES, settings: res, combined, pairs };
  fs.writeFileSync(path.join(OUT, 'engine.json'), JSON.stringify(out, null, 1));
  const cnt = {}; for (const r of Object.values(res)) cnt[r.result] = (cnt[r.result] || 0) + 1;
  log('done', JSON.stringify(cnt), 'runs', out.runs, 'pdfs', out.pdfs);
})().catch((e) => { console.error(e); process.exit(1); });
