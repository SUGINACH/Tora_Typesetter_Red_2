// audit/abbreviations.js — פתיחה וקיצור של ראשי תיבות, כדי לשנות את אורך הפסקה בלי לשנות תוכן.
//
// ברשימה רק ראשי תיבות שיש להם פירוש אחד. מה שיש לו כמה פירושים (ע"ש, כ"כ, צ"ל, ר"ל,
// הנ"ל) או שהוא גם מספר (ק"ו, ס"ד, י"א) אינו נכנס. הכותב יכול לערוך את הרשימה,
// וכל החלפה נעשית רק בלחיצה שלו.
'use strict';

const { editableWords } = require('./edit-amounts');

const DEFAULT_LIST = `אע"פ = אף על פי
אעפ"כ = אף על פי כן
אע"ג = אף על גב
א"כ = אם כן
ג"כ = גם כן
מ"מ = מכל מקום
עכ"פ = על כל פנים
אח"כ = אחר כך
אפי' = אפילו
ע"י = על ידי
עי"ז = על ידי זה
עי"כ = על ידי כן
עפ"י = על פי
עפ"ז = על פי זה
לפ"ז = לפי זה
לפי"ז = לפי זה
עד"ז = על דרך זה
עיי"ש = עיין שם
עי"ש = עיין שם
י"ל = יש לומר
צ"ע = צריך עיון
כש"כ = כל שכן
אא"כ = אלא אם כן
משא"כ = מה שאין כן
קיי"ל = קיימא לן
קמ"ל = קא משמע לן
נפ"מ = נפקא מינה
ממ"נ = ממה נפשך
לענ"ד = לעניות דעתי
עאכו"כ = על אחת כמה וכמה
לכו"ע = לכולי עלמא
כו"ע = כולי עלמא
בד"כ = בדרך כלל
בעה"ב = בעל הבית
יו"ט = יום טוב
חוה"מ = חול המועד
ביהמ"ק = בית המקדש
ביהכ"נ = בית הכנסת
ביהמ"ד = בית המדרש`;

const norm = (w) => w.replace(/[״“”]|''/g, '"').replace(/[׳‘’]/g, "'");
const PUNCT = /[.,:;?!]+$/;

/** «אע"פ = אף על פי» בכל שורה. שורה לא תקינה נדלגת. בלי רשימה שהכותב אישר — אין החלפות. */
function parseAbbreviations(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const i = line.indexOf('=');
    if (i < 0) continue;
    const short = norm(line.slice(0, i).trim()), full = line.slice(i + 1).trim().replace(/\s+/g, ' ');
    if (!short || !full || /\s/.test(short) || full.length <= short.length) continue;
    out.push({ short, full });
  }
  return out;
}

/** כל ההחלפות האפשריות בפסקה. אות שימוש (ו, ד, ש, וד, וש, כש) נשמרת בתחילת המילה. */
function replacementsIn(src, list) {
  const words = editableWords(src);
  const expand = [], contract = [];
  const byShort = new Map(), byFull = new Map();
  for (const x of list) {
    if (!byShort.has(x.short)) byShort.set(x.short, x);
    if (!byFull.has(x.full)) byFull.set(x.full, x);
  }
  const PRE = ['', 'ו', 'ד', 'ש', 'וד', 'וש', 'כש'];
  words.forEach((w, i) => {
    if (!w.ok || i === 0) return; // המילה הראשונה מעוצבת אחרת
    const tail = (PUNCT.exec(w.text) || [''])[0];
    const bare = norm(w.text.slice(0, w.text.length - tail.length));
    for (const p of PRE) {
      const x = bare.startsWith(p) && byShort.get(bare.slice(p.length));
      if (!x) continue;
      const to = p + x.full + tail;
      expand.push({ start: w.start, end: w.end, from: w.text, to, delta: to.length - w.text.length });
      break;
    }
    for (const [full, x] of byFull) {
      const parts = full.split(' ');
      const run = words.slice(i, i + parts.length);
      if (run.length < parts.length || run.some((r) => !r.ok)) continue;
      const lastTail = (PUNCT.exec(run[run.length - 1].text) || [''])[0];
      const said = run.map((r) => r.text).join(' ');
      const body = said.slice(0, said.length - lastTail.length);
      const p = PRE.find((q) => body === q + full);
      if (p == null) continue;
      const end = run[run.length - 1].end, to = p + x.short + lastTail;
      contract.push({ start: w.start, end, from: src.slice(w.start, end), to, delta: to.length - (end - w.start) });
    }
  });
  return { expand, contract };
}

/** בחירת החלפות שסכומן בטווח [lo, hi] אותיות; order קובע מאיזה צד של הפסקה מתחילים. */
function pick(items, lo, hi, order) {
  const list = order === 'end' ? items.slice().reverse() : items;
  const out = [];
  let sum = 0;
  for (const it of list) {
    const d = Math.abs(it.delta);
    if (sum >= lo || sum + d > hi) continue;
    if (out.some((x) => it.start < x.end && x.start < it.end)) continue;
    out.push(it); sum += d;
  }
  return sum >= lo ? { items: out.sort((a, b) => a.start - b.start), sum } : null;
}

function applyReplacements(src, items) {
  let out = src;
  for (const it of items.slice().sort((a, b) => b.start - a.start)) out = out.slice(0, it.start) + it.to + out.slice(it.end);
  return out;
}

module.exports = { DEFAULT_LIST, parseAbbreviations, replacementsIn, pick, applyReplacements };
