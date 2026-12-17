// engine/decoration/toc-summaries.js — התקצירים שבתוכן המורחב: זיהוי כל סימן, ובדיקה אם השתנה מאז האישור
'use strict';

const { lexDocument, HEADING_RE } = require('../parser/dfa-lexer');

const keyPart = (s) => String(s == null ? '' : s).replace(/[\u0591-\u05C7]/g, '').replace(/[^א-תA-Za-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

/** מפתח לכל כותרת 2, לפי שמה ומספרה הסידורי בין בעלות אותו שם. */
function summaryKeys(titles) {
  const seen = new Map();
  return titles.map((t) => { const k = keyPart(t), n = (seen.get(k) || 0) + 1; seen.set(k, n); return n > 1 ? `${k}#${n}` : k; });
}

/** חתימה קצרה לטקסט הסימן — לגלות שהוא השתנה אחרי שהתקציר אושר. */
function textHash(s) {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** הסימנים שבטקסט: כל כותרת 2 עם הטקסט שתחתיה, עד הכותרת הבאה ברמה 0–2. */
function sectionsOf(text) {
  const lines = String(text || '').split('\n'), out = [];
  let cur = null, part = '';
  for (let i = lexDocument(text).bodyLineStart; i < lines.length; i++) {
    const m = HEADING_RE.exec(lines[i].trim());
    const level = !m ? null : m[2] != null ? Number(m[2]) : /^חלק/.test(lines[i].trim()) ? 1 : 0;
    if (level != null && level <= 2) {
      const title = m[m.length - 1].trim();
      if (level === 1) part = title;
      cur = level === 2 ? { title, part, body: [] } : null;
      if (cur) out.push(cur);
    } else if (cur) cur.body.push(lines[i]);
  }
  const keys = summaryKeys(out.map((s) => s.title));
  return out.map((s, i) => { const body = s.body.join('\n').trim(); return { key: keys[i], title: s.title, part: s.part, text: body, hash: textHash(body) }; });
}

/** התקצירים שאושרו: { מפתח: {text, hash} } */
function readSummaries(settings) {
  const raw = settings && settings._tocSummaries;
  if (!raw) return {};
  try { const o = typeof raw === 'string' ? JSON.parse(raw) : raw; return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}

/**
 * מצב התקצירים מול הטקסט הנוכחי. שם שהשתנה בלי שהטקסט השתנה — התקציר עובר לשם החדש.
 * @returns {{saved:object, moved:number, changed:string[], lost:string[]}}
 */
function reconcile(sections, saved) {
  const out = { ...saved }, known = new Set(sections.map((s) => s.key));
  let moved = 0;
  for (const k of Object.keys(saved)) {
    if (known.has(k)) continue;
    const to = sections.filter((s) => s.hash === saved[k].hash && !out[s.key]);
    if (to.length === 1) { out[to[0].key] = saved[k]; delete out[k]; moved++; }
  }
  return { saved: out, moved, changed: sections.filter((s) => out[s.key] && out[s.key].hash !== s.hash).map((s) => s.key), lost: Object.keys(out).filter((k) => !known.has(k)) };
}

module.exports = { reconcile, summaryKeys, sectionsOf, readSummaries, textHash };
