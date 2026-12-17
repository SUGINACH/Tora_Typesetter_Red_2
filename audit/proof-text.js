// audit/proof-text.js — בדיקות הטקסט של מצב ההגהה (שלב 1). מודול טהור: בלי עימוד, בלי DOM.
//
// הבדיקות רצות על טקסט המקור כפי שהוא בעורך. המנוע אינו רץ ואינו מושפע: הדקדוק
// (כותרות, הערות סיום, הדבקת הערה פתוחה) נלקח מהמפענח עצמו כדי שלא ייווצר כאן
// דקדוק שני. כל ממצא נושא מיקום מדויק בטקסט, ומפתח שתלוי בפסקה ולא במספר השורה,
// כך שסימון «בסדר כך» נשאר תקף גם כשמקומות אחרים בספר משתנים.
'use strict';

const { lexDocument, HEADING_RE, ENDNOTE_CLASS_RE, compileEndnotePrefix, DEFAULT_ENDNOTE_PREFIX } = require('../engine/parser/dfa-lexer');
const { hasUnclosedNote } = require('../engine/parser/block-tokenizer');
const { scanBrackets } = require('../engine/parser/bracket-scanner');
const { checkRefs, strayMarks, MARK } = require('../engine/core/cross-refs');
const { gematria001999, gematriaBare } = require('../engine/core/gematria');

/** סוג → שם לתצוגה וחומרה. stop = עוצר את העימוד כולו. */
const PROOF_KINDS = {
  'bracket-stops': { he: 'הערה פתוחה שעוצרת את העימוד', severity: 'stop' },
  'bracket-swallows': { he: 'הערה פתוחה שבולעת כותרת', severity: 'severe' },
  'bracket-open': { he: 'הערה שלא נסגרה', severity: 'severe' },
  'bracket-close': { he: 'סוגר הערה מיותר', severity: 'severe' },
  'paren-open': { he: 'סוגריים שלא נסגרו', severity: 'severe' },
  'paren-close': { he: 'סוגר מיותר', severity: 'severe' },
  'ref-missing': { he: 'הפניה לסימן שלא קיים', severity: 'severe' },
  'xref-missing': { he: 'הפניה ליעד שלא נמצא', severity: 'severe' },
  'xref-many': { he: 'הפניה לשם שחוזר בספר', severity: 'severe' },
  'xref-form': { he: 'סימון הפניה שאינו מוכר', severity: 'severe' },
  'seq-missing': { he: 'חסר ברצף', severity: 'severe' },
  'seq-duplicate': { he: 'כפול ברצף', severity: 'severe' },
  'seq-order': { he: 'סדר הפוך', severity: 'medium' },
  'seq-sparse': { he: 'מספור לא רציף', severity: 'light' },
  'note-empty': { he: 'הערה ריקה', severity: 'medium' },
  'word-double': { he: 'מילה כפולה', severity: 'light' },
  'space-double': { he: 'רווח כפול', severity: 'light' },
  'space-punct': { he: 'רווח לפני סימן פיסוק', severity: 'light' }
};
const SEVERITY_ORDER = { stop: 0, severe: 1, medium: 2, light: 3 };

/** כפל לשון מקובל — אינו נחשב טעות הקלדה. */
const DOUBLE_OK = new Set(('אמן מאד מאוד מעט יום שנה איש דור עיר לאט פעם צדק חד תרי תלת אחד אחת שנים שניים שתים שתיים ' +
  'שלשה שלושה ארבעה חמשה חמישה ששה שישה שבעה שמונה תשעה עשרה לבד כת זוג טיפין קמא פורתא אלי הוא היא הם הן').split(' '));

const QUOTES = /["'\u05F3\u05F4\u2018\u2019\u201C\u201D]/g;
const NUM_TOKEN = '[א-ת0-9"\'\\u05F3\\u05F4\\u2018\\u2019\\u201C\\u201D]+';
const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const LETTER = {};
'אבגדהוזחט'.split('').forEach((c, i) => { LETTER[c] = i + 1; });
'יכלמנסעפצ'.split('').forEach((c, i) => { LETTER[c] = (i + 1) * 10; });
'קרשת'.split('').forEach((c, i) => { LETTER[c] = (i + 1) * 100; });

/** «ל"ז» / «לז» / «37» → 37; מילה שאינה מספר → null. בלי גרשיים נדרש כתיב תקני,
 *  כדי ש«סימן זה» או «סימן טוב» לא ייחשבו מספר; עם גרשיים מותר כל סדר (ער"ה, רע"ה). */
function parseHebrewNumber(token) {
  const bare = String(token).replace(QUOTES, '');
  if (!bare) return null;
  if (/^\d+$/.test(bare)) return Number(bare) || null;
  if (/\d/.test(bare)) return null;
  const quoted = bare.length !== String(token).length;
  let sum = 0;
  for (const ch of bare) {
    const v = LETTER[quoted ? (FINALS[ch] || ch) : ch];
    if (!v) return null;
    sum += v;
  }
  if (sum > 999) return null;
  return quoted || gematria001999(sum) === bare ? sum : null;
}

/** חתימה קצרה ויציבה לטקסט (שני FNV-1a) — למפתח «בסדר כך» בלבד. */
function shortHash(s) {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

const blank = (s) => ' '.repeat(s.length);
/** מה שלא נדפס כטקסט (הערת עורך ##…##, תמונה #images/…#, סימון הפניה) מוחלף בתו אטום באותו אורך. */
const mask = (s) => s.replace(/##.+?##|#images\/[^#\n]*#/g, (m) => '\uE001'.repeat(m.length)).replace(MARK, (m) => '\uE001'.repeat(m.length));

/**
 * @param {string} source טקסט העורך
 * @param {{fnOpen?:string, fnClose?:string, endnotePrefix?:string}} [opts]
 * @returns {{findings:Array, counts:Object}} ממוין לפי מיקום. start/end — היסט ב-source.
 */
function checkText(source, opts = {}) {
  const src = String(source == null ? '' : source);
  const open = String(opts.fnOpen != null ? opts.fnOpen : '[').trim();
  const close = String(opts.fnClose != null ? opts.fnClose : ']').trim();
  const notesOn = !!(open && close);
  const endnotePrefix = opts.endnotePrefix != null ? opts.endnotePrefix : DEFAULT_ENDNOTE_PREFIX;
  const endnoteRe = compileEndnotePrefix(endnotePrefix);

  // שורות עם היסטים מדויקים (גם ב-CRLF)
  const lines = [];
  for (let at = 0; at <= src.length;) {
    let nl = src.indexOf('\n', at);
    if (nl < 0) nl = src.length;
    const end = nl > at && src[nl - 1] === '\r' ? nl - 1 : nl;
    lines.push({ start: at, end, text: src.slice(at, end) });
    at = nl + 1;
  }
  const firstBody = lexDocument(src, { endnotePrefix }).bodyLineStart;

  const findings = [];
  const ordinals = new Map();
  let unitKey = '';
  function add(kind, start, end, message, extra = {}) {
    const base = kind + ':' + shortHash(extra.keyText != null ? extra.keyText : unitKey);
    const n = (ordinals.get(base) || 0) + 1;
    ordinals.set(base, n);
    const from = Math.max(src.lastIndexOf('\n', start - 1) + 1, start - 28);
    let to = src.indexOf('\n', end);
    if (to < 0) to = src.length;
    to = Math.min(to, end + 28);
    const before = src.slice(from, start), hit = src.slice(start, end), after = src.slice(end, to).replace(/\r$/, '');
    findings.push({
      kind, kindHe: PROOF_KINDS[kind].he, severity: PROOF_KINDS[kind].severity, message,
      start, end, line: 0, before, hit, after, excerpt: before + hit + after,
      key: n > 1 ? `${base}#${n}` : base, ...(extra.fix ? { fix: extra.fix } : {})
    });
  }

  const headings = [];   // {level, title, start, end}
  const openParens = []; // סוגריים עגולים פתוחים בקטע הנוכחי (מכותרת לכותרת)
  const proseUnits = []; // {text (ממוסך), start, key}

  const isStructural = (t) => HEADING_RE.test(t) || ENDNOTE_CLASS_RE.test(t) || !!(endnoteRe && endnoteRe.test(t)) || /^הערת\s*סיום\s*[-–—]?\s*\d{1,4}\s*[-–—]/.test(t);

  for (let li = Math.max(0, firstBody); li < lines.length; li++) {
    const ln = lines[li];
    const trimmed = ln.text.trim();
    if (!trimmed) continue;
    const heading = trimmed.match(HEADING_RE);
    const structural = !!heading || isStructural(trimmed);

    // הדבקת הערה פתוחה — אותו כלל של block-tokenizer: עד שיש סוגר או שורה ריקה
    let last = li, swallowed = false;
    if (notesOn && hasUnclosedNote(trimmed, open, close)) {
      let acc = trimmed;
      while (hasUnclosedNote(acc, open, close) && last + 1 < lines.length && lines[last + 1].text.trim()) {
        const next = lines[++last].text.trim();
        if (isStructural(next)) swallowed = true;
        acc += ' ' + next;
      }
    }
    const start = ln.start, end = lines[last].end;
    const raw = src.slice(start, end);
    unitKey = raw.trim();

    if (heading) {
      flushParens(openParens, 'הקטע');
      const titleAt = start + ln.text.lastIndexOf(heading[6]);
      headings.push({ level: heading[2] !== undefined ? Number(heading[2]) : (heading[1] === 'הקדמה' ? 0 : 1), title: heading[6], num: heading[3] ? Number(heading[3]) : null, start: titleAt, end: titleAt + heading[6].length });
    }

    if (last > li && (structural || swallowed)) {
      const p = start + raw.indexOf(open);
      if (structural) add('bracket-stops', p, p + open.length, `«${open}» נפתח ${heading ? 'בכותרת' : 'בהערת סיום'} ולא נסגר באותה שורה. העימוד כולו ייעצר. יש לסגור ב-«${close}» או להסיר.`);
      else add('bracket-swallows', p, p + open.length, `«${open}» לא נסגר, והכותרת שאחריו תיכנס לתוך ההערה. חסר «${close}».`);
      li = last;
      continue;
    }

    const skip = heading ? ln.text.lastIndexOf(heading[6]) : 0;
    const text = blank(raw.slice(0, skip)) + mask(raw.slice(skip));
    checkBrackets(text, start, !!heading);
    checkSpacing(text, start, skip);
    if (!heading) proseUnits.push({ text, start, key: unitKey });
    li = last;
  }

  flushParens(openParens, 'הקטע');
  checkSequences();
  checkReferences();
  for (const r of checkRefs(src, { 'fn-delim-open': open, 'fn-delim-close': close, 'en-line-prefix': endnotePrefix })) {
    add(r.problem === 'many' ? 'xref-many' : 'xref-missing', r.start, r.end, r.problem === 'many'
      ? `יש בספר כמה כותרות בשם «${r.name}». יש לסמן עוגן במקום הנכון.`
      : `אין בספר כותרת או עוגן בשם «${r.name}».`, { keyText: r.raw });
  }
  for (const s of strayMarks(src)) add('xref-form', s.start, s.end, 'הסימון אינו מוכר ויודפס כמות שהוא. הצורה הנכונה: {{לקמן סימן: שם הכותרת}}.', { keyText: src.slice(s.start, s.end) });

  findings.sort((a, b) => a.start - b.start || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  let row = 0;
  for (const f of findings) {
    while (row + 1 < lines.length && lines[row + 1].start <= f.start) row++;
    f.line = row + 1;
  }
  const counts = { stop: 0, severe: 0, medium: 0, light: 0 };
  for (const f of findings) counts[f.severity]++;
  return { findings, counts };

  // ---------- סוגריים והערות ----------
  function checkBrackets(text, base, isHeading) {
    let body = text;
    if (notesOn) {
      const scan = scanBrackets([{ text, paraIndex: 0 }], { open, close });
      for (const u of scan.unmatchedOpeners) { const p = u.pos != null ? u.pos : u.openPos; add('bracket-open', base + p, base + p + open.length, `ההערה נפתחת ב-«${open}» ואינה נסגרת. חסר «${close}».`); }
      for (const u of scan.unmatchedClosers) add('bracket-close', base + u.pos, base + u.end + 1, `«${close}» בלי «${open}» לפניו.`);
      // כשההערות עצמן שבורות, בדיקת הסוגריים העגולים תוסיף רק רעש
      if (scan.unmatchedOpeners.length || scan.unmatchedClosers.length) return;
      for (const pr of scan.pairs) {
        const inner = text.slice(pr.open + open.length, pr.closeStart != null ? pr.closeStart : pr.close);
        if (!inner.trim()) add('note-empty', base + pr.open, base + pr.close + 1, 'הערה בלי תוכן. יודפס סימן הערה וההערה תהיה ריקה.');
        if (pr.depth === 1) {
          checkParens(inner, base + pr.open + open.length);
          body = body.slice(0, pr.open) + blank(text.slice(pr.open, pr.close + 1)) + body.slice(pr.close + 1);
        }
      }
    }
    if (isHeading) checkParens(body, base);
    else checkParens(body, base, openParens);
  }

  /** carry — פותחים מפסקאות קודמות באותו קטע: מאמר מוסגר רשאי להימשך על פני כמה
   *  פסקאות, ולכן פותח שלא נסגר מדווח רק בכותרת הבאה. בתוך הערה הבדיקה סגורה בעצמה. */
  function checkParens(text, base, carry) {
    if (open === '(' || close === ')') return; // העגולים משמשים כאן תוחמי הערה ונבדקו כבר
    const stack = carry || [];
    let softPops = 0;
    const re = /[()]/g;
    for (let m; (m = re.exec(text));) {
      if (m[0] === '(') { stack.push({ at: base + m.index, unitKey }); continue; }
      const near = text.slice(Math.max(0, m.index - 8), m.index);
      const item = /(^|\s)([א-ת0-9]{1,4}["'\u05F3\u05F4]?)$/.exec(near);
      const isNumber = !!item && parseHebrewNumber(item[2]) != null;
      if (stack.length) {
        stack.pop();
        // «(יש בזה: א) …, ב) …)» — סעיף בתוך סוגריים סגר אותם בטעות; הסוגר שיישאר בסוף נסלח
        if (isNumber && /(?:^|[:,;.(])\s*$/.test(near.slice(0, item.index + item[1].length))) softPops++;
      } else if (isNumber) { /* «א)» — מניין, לא סוגר */ }
      else if (softPops > 0) softPops--;
      else {
        add('paren-close', base + m.index, base + m.index + 1, '«)» בלי «(» לפניו.');
      }
    }
    if (!carry) flushParens(stack, 'ההערה');
  }

  function flushParens(stack, where) {
    const back = unitKey;
    for (const p of stack.splice(0)) { unitKey = p.unitKey; add('paren-open', p.at, p.at + 1, `«(» נפתח ואינו נסגר עד סוף ${where}.`); }
    unitKey = back;
  }

  // ---------- רווחים ומילים כפולות ----------
  function checkSpacing(text, base, from) {
    const punct = /(\S)([ \t]+)(?=[,;:!?)\]]|\.(?!\.))/g;
    const taken = new Set();
    punct.lastIndex = from;
    for (let m; (m = punct.exec(text));) {
      if (m[1] === '[' || m[1] === '(' || m[1] === open) continue;
      const s = base + m.index + 1, e = s + m[2].length;
      taken.add(s);
      add('space-punct', s, e + 1, 'רווח מיותר לפני סימן הפיסוק.', { fix: { start: s, end: e, text: '' } });
    }
    const dbl = /(\S)([ \t]{2,})(?=\S)/g;
    dbl.lastIndex = from;
    for (let m; (m = dbl.exec(text));) {
      const s = base + m.index + 1, e = s + m[2].length;
      if (!taken.has(s)) add('space-double', s, e, 'יותר מרווח אחד בין המילים.', { fix: { start: s, end: e, text: ' ' } });
    }
    const word = /(^|[^א-ת\u0591-\u05C7"'\u05F3\u05F4])([א-ת\u0591-\u05C7]{2,})([ \t]+)\2(?![א-ת\u0591-\u05C7"'\u05F3\u05F4])/g;
    word.lastIndex = from;
    for (let m; (m = word.exec(text));) {
      if (DOUBLE_OK.has(m[2].replace(/[\u0591-\u05C7]/g, ''))) continue;
      const s = base + m.index + m[1].length, e = base + m.index + m[0].length;
      add('word-double', s, e, `«${m[2]}» כתובה פעמיים.`, { fix: { start: s + m[2].length, end: e, text: '' } });
    }
  }

  // ---------- רצף סימנים ----------
  function numberedHeadings() {
    const re = new RegExp('^(סימן|סי[\'\\u05F3\\u2019]|פרק|סעיף|שאלה)\\s+(' + NUM_TOKEN + ')(?:[-–—](' + NUM_TOKEN + '))?(?=$|[\\s:.,;)(\\[\\-–—])');
    return headings.map((h) => {
      const m = h.title.match(re);
      const n = m ? parseHebrewNumber(m[2]) : null;
      if (n == null) return { ...h, unit: null };
      const to = m[3] ? parseHebrewNumber(m[3]) : null;
      return { ...h, unit: m[1].startsWith('סי') ? 'סימן' : m[1], n, to: to != null && to > n ? to : n };
    });
  }

  function checkSequences() {
    const tracks = new Map(); // «יחידה|רמה» → {prev, steps, issues}
    for (const h of numberedHeadings()) {
      for (const t of tracks.values()) if (h.level < t.level) t.prev = null; // חלק חדש פותח מניין חדש
      if (h.unit == null) continue;
      const id = h.unit + '|' + h.level;
      if (!tracks.has(id)) tracks.set(id, { level: h.level, unit: h.unit, prev: null, steps: 0, issues: [] });
      const t = tracks.get(id);
      if (t.prev != null) {
        t.steps++;
        const a = t.prev, b = h.n;
        if (b === a) t.issues.push({ kind: 'seq-duplicate', h, a, b });
        else if (b > a + 1) t.issues.push({ kind: 'seq-missing', h, a, b });
        else if (b < a && b !== 1) t.issues.push({ kind: 'seq-order', h, a, b });
      }
      t.prev = h.to;
    }
    for (const t of tracks.values()) {
      const gaps = t.issues.filter((i) => i.kind === 'seq-missing');
      const sparse = gaps.length > 3 && gaps.length > t.steps * 0.2; // ספר שאינו על כל הסימנים
      if (sparse) {
        const g = gaps[0];
        add('seq-sparse', g.h.start, g.h.end, `המספור של «${t.unit}» מדלג ב-${gaps.length} מקומות, ולכן הדילוגים אינם מסומנים אחד אחד.`, { keyText: `${t.unit}|${t.level}` });
      }
      for (const { kind, h, a, b } of t.issues) {
        if (sparse && kind === 'seq-missing') continue;
        const name = (n) => `${t.unit} ${gematriaBare(n)}`;
        const miss = b - a - 1;
        const msg = kind === 'seq-duplicate' ? `${name(b)} מופיע פעמיים ברצף.`
          : kind === 'seq-order' ? `${name(b)} בא אחרי ${name(a)}.`
            : miss === 1 ? `חסר ${name(a + 1)}: אחרי ${name(a)} בא ${name(b)}.`
              : `חסרים ${miss}, מ${name(a + 1)} עד ${name(b - 1)}: אחרי ${name(a)} בא ${name(b)}.`;
        add(kind, h.start, h.end, msg, { keyText: `${t.unit}|${t.level}|${a}|${b}|${h.title}` });
      }
    }
  }

  // ---------- הפניות פנימיות ----------
  function checkReferences() {
    const known = new Set();
    let any = false;
    for (const h of numberedHeadings()) {
      if (h.num != null) known.add(h.num);
      if (h.unit !== 'סימן') continue;
      any = true;
      for (let n = h.n; n <= h.to; n++) known.add(n);
    }
    if (!any) return; // אין בספר כותרות «סימן» — אין מול מה לבדוק
    const re = new RegExp('(?:לעיל|לקמן|להלן)\\s+ב?(?:סימן|סי[\'\\u05F3\\u2019])\\s+(' + NUM_TOKEN + ')', 'g');
    for (const u of proseUnits) {
      unitKey = u.key;
      re.lastIndex = 0;
      for (let m; (m = re.exec(u.text));) {
        const n = parseHebrewNumber(m[1]);
        if (n == null || known.has(n)) continue;
        add('ref-missing', u.start + m.index, u.start + m.index + m[0].length, `אין בספר כותרת «סימן ${gematriaBare(n)}».`);
      }
    }
  }
}

/** החלת התיקונים של הממצאים (רק אלה שיש להם fix) על הטקסט שעליו חושבו. */
function applyFixes(source, findings) {
  let out = String(source);
  let limit = Infinity;
  const fixes = findings.map((f) => f && f.fix).filter(Boolean).sort((a, b) => b.start - a.start);
  for (const x of fixes) {
    if (x.end > limit) continue; // חופף לתיקון שכבר הוחל
    out = out.slice(0, x.start) + x.text + out.slice(x.end);
    limit = x.start;
  }
  return out;
}

module.exports = { checkText, applyFixes, parseHebrewNumber, PROOF_KINDS, SEVERITY_ORDER };
