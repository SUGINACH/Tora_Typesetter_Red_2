// red-build/src/engine/typography/shape-memo.js
// B-05 — מטמון עיצוב ברמת המילה (ביחידות גופן, בלתי-תלוי בגודל) עם תעודת שקילות דטרמיניסטית.
//
// חוזה:
// - מפתח: fontHash | faceIndex | variationAxes | features | dir | script | lang | edge | text
// - ערך:  { gids: Uint16Array|Uint32Array, adv: Int32Array|Float64Array, yAdv: Int32Array|Float64Array,
//           dx: Int32Array|Float64Array, dy: Int32Array|Float64Array, flags: Int32Array, cl: Uint32Array, upem }
// - פיצול ריצה על רווח ASCII (' ', U+0020) מותר רק כאשר טבלאות הגופן (kern/GPOS/GSUB/GDEF)
//   לכתב הפעיל אינן מכילות שום אינטראקציה (קרנינג, חיבור, הקשר או התעלמות) עם גליף הרווח.
//   בגופן שיש בו אינטראקציה סביב הרווח (כגון Sgula-Regular או Hadassah), הריצה מעוצבת ונשמרת
//   במטמון כיחידה אחת שלמה — אפס שינוי קרנינג ואפס אי-התאמות.
// - תעודת שקילות: דגימה דטרמיניסטית (seed קבוע ומודפס) שמשווה הן פגיעות מטמון למילה והן
//   ריצות מפוצלות מול עיצוב מחדש מלא ב-HarfBuzz (גליפים, advances, offsets, clusters, flags).
//   כל אי-התאמה נזרקת מיד בשגיאה מקודדת `shape-memo-equivalence-mismatch`.
'use strict';

const { parseFont, glyphIdOf } = require('./font-metrics');

const DEFAULT_VERIFY_SEED = 0xB0520261; // 2958164577 — seed דטרמיניסטי קבוע לתעודת השקילות
const DEFAULT_SAMPLE_RATE = 1 / 256;    // דגימה של ~1 מכל 256 פגיעות מילה + ~1 מכל 256 ריצות מפוצלות

function fail(code, message, details) {
  const err = new Error(message);
  err.code = code;
  if (details !== undefined) err.details = details;
  throw err;
}

// ─── PRNG דטרמיניסטי (Mulberry32) לתעודת השקילות ─────────────────────────
function createMulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function nextUnit() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function arraysEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function optZeroArraysEqual(a, b, expectedLen) {
  if (a === b) return true;
  if (a == null) {
    if (!b || b.length !== expectedLen) return false;
    for (let i = 0; i < expectedLen; i++) if (b[i] !== 0) return false;
    return true;
  }
  if (b == null) {
    if (a.length !== expectedLen) return false;
    for (let i = 0; i < expectedLen; i++) if (a[i] !== 0) return false;
    return true;
  }
  return arraysEqual(a, b);
}

/**
 * יצירת מאמת תעודת שקילות דטרמיניסטי (seed קבוע).
 * בודק: gids, adv, yAdv, dx, dy, flags, cl, upem — אפס סבילות לאי-התאמות.
 */
function createEquivalenceVerifier(options = {}) {
  const seed = Number.isInteger(options.seed) ? (options.seed >>> 0) : DEFAULT_VERIFY_SEED;
  const sampleRate = (typeof options.sampleRate === 'number' && options.sampleRate >= 0 && options.sampleRate <= 1)
    ? options.sampleRate
    : DEFAULT_SAMPLE_RATE;
  const runSampleRate = (typeof options.runSampleRate === 'number' && options.runSampleRate >= 0 && options.runSampleRate <= 1)
    ? options.runSampleRate
    : sampleRate;
  const rngWord = createMulberry32(seed);
  const rngRun = createMulberry32((seed ^ 0x9E3779B9) >>> 0);

  const cert = {
    seed,
    sampleRate,
    runSampleRate,
    wordSampled: 0,
    wordVerified: 0,
    runSampled: 0,
    runVerified: 0,
    mismatches: 0,
    firstMismatch: null
  };

  function sample() {
    if (sampleRate <= 0) return false;
    if (sampleRate >= 1) { cert.wordSampled++; return true; }
    if (rngWord() < sampleRate) { cert.wordSampled++; return true; }
    return false;
  }

  function sampleRun() {
    if (runSampleRate <= 0) return false;
    if (runSampleRate >= 1) { cert.runSampled++; return true; }
    if (rngRun() < runSampleRate) { cert.runSampled++; return true; }
    return false;
  }

  function compare(cached, fresh, context) {
    const len = cached && cached.gids ? cached.gids.length : -1;
    const ok = !!(cached && fresh &&
      cached.upem === fresh.upem &&
      arraysEqual(cached.gids, fresh.gids) &&
      arraysEqual(cached.adv, fresh.adv) &&
      optZeroArraysEqual(cached.yAdv, fresh.yAdv, len) &&
      optZeroArraysEqual(cached.dx, fresh.dx, len) &&
      optZeroArraysEqual(cached.dy, fresh.dy, len) &&
      optZeroArraysEqual(cached.flags, fresh.flags, len) &&
      arraysEqual(cached.cl, fresh.cl));
    if (!ok) {
      cert.mismatches++;
      const info = {
        kind: 'word-hit',
        seed: cert.seed,
        context: context || null,
        cachedLen: cached && cached.gids ? cached.gids.length : -1,
        freshLen: fresh && fresh.gids ? fresh.gids.length : -1
      };
      if (!cert.firstMismatch) cert.firstMismatch = info;
      fail('shape-memo-equivalence-mismatch',
        'Shape memo equivalence certificate mismatch on cached word (seed=' + cert.seed + ')',
        info);
    }
    cert.wordVerified++;
    return true;
  }

  function compareRun(assembled, fresh, context) {
    const len = assembled && assembled.gids ? assembled.gids.length : -1;
    const ok = !!(assembled && fresh &&
      arraysEqual(assembled.gids, fresh.gids) &&
      arraysEqual(assembled.clustersArr, fresh.clustersArr) &&
      arraysEqual(assembled.xAdv, fresh.xAdv) &&
      optZeroArraysEqual(assembled.yAdv, fresh.yAdv, len) &&
      optZeroArraysEqual(assembled.xOff, fresh.xOff, len) &&
      optZeroArraysEqual(assembled.yOff, fresh.yOff, len) &&
      optZeroArraysEqual(assembled.flags, fresh.flags, len));
    if (!ok) {
      cert.mismatches++;
      const info = {
        kind: 'split-run',
        seed: cert.seed,
        context: context || null,
        assembledLen: assembled && assembled.gids ? assembled.gids.length : -1,
        freshLen: fresh && fresh.gids ? fresh.gids.length : -1
      };
      if (!cert.firstMismatch) cert.firstMismatch = info;
      fail('shape-memo-equivalence-mismatch',
        'Shape memo equivalence certificate mismatch on space-split run (seed=' + cert.seed + ')',
        info);
    }
    cert.runVerified++;
    return true;
  }

  function stats() {
    return Object.freeze({ ...cert });
  }

  return Object.freeze({ sample, sampleRun, compare, compareRun, stats, seed });
}

// ─── בניית מפתח ומטמון למילה ──────────────────────────────────────────────
function buildWordKey(req) {
  const face = req.faceIndex == null ? 0 : req.faceIndex;
  const vars = req.vars || '';
  return `${req.fontHash}|${face}|${vars}|${req.features}|${req.dir}|${req.script}|${req.lang}|${req.edge}|${req.text}`;
}

const _defaultMemo = new Map();

/**
 * חתימת ה-API הקנונית של B-05:
 * שולף מהמטמון (או מעצב מחדש ושומר) ביחידות הגופן; אם verify.sample() מוחזר true,
 * מעצב מחדש ומאמת שקילות ביט-לביט.
 */
function shapeWord(req, shapeFresh, verify, memoMap) {
  const map = memoMap || _defaultMemo;
  const key = buildWordKey(req);
  let hit = map.get(key);
  if (!hit) {
    hit = shapeFresh(req);
    map.set(key, hit);
  } else if (verify && verify.sample()) {
    verify.compare(hit, shapeFresh(req), { keyPrefix: key.slice(0, 96), text: req.text });
  }
  return hit;
}

/**
 * יצירת מופע מטמון פר-shaper (פר-typeset) עם מונים ותעודת שקילות דטרמיניסטית.
 * מחזור חיים פר-typeset מונע דליפת זיכרון בין עימודים ומדווח תעודת שקילות נקייה לכל עימוד.
 */
function createShapeMemo(options = {}) {
  const buckets = new Map(); // ctxKey -> Map<text, entry>
  const verifier = options.verifier === null
    ? null
    : (options.verifier || createEquivalenceVerifier({
        seed: options.seed,
        sampleRate: options.sampleRate,
        runSampleRate: options.runSampleRate
      }));
  let entries = 0;
  let hits = 0;
  let misses = 0;
  let splitRuns = 0;
  let wholeRuns = 0;

  function getBucket(fontHash, faceIndex, vars, features, dir, script, lang, edge) {
    const face = faceIndex == null ? 0 : faceIndex;
    const ctxKey = `${fontHash}|${face}|${vars || ''}|${features}|${dir}|${script}|${lang}|${edge}`;
    let b = buckets.get(ctxKey);
    if (b === undefined) {
      b = new Map();
      buckets.set(ctxKey, b);
    }
    return b;
  }

  function lookupOrShape(req, shapeFresh) {
    const b = getBucket(req.fontHash, req.faceIndex, req.vars, req.features, req.dir, req.script, req.lang, req.edge);
    let hit = b.get(req.text);
    if (hit !== undefined) {
      hits++;
      if (verifier && verifier.sample()) {
        verifier.compare(hit, shapeFresh(req), {
          fontHash: String(req.fontHash || '').slice(0, 16),
          script: req.script,
          dir: req.dir,
          edge: req.edge,
          text: req.text
        });
      }
      return hit;
    }
    misses++;
    hit = shapeFresh(req);
    b.set(req.text, hit);
    entries++;
    return hit;
  }

  function noteHit() { hits++; }
  function noteMiss(bucket, text, entry) {
    misses++;
    bucket.set(text, entry);
    entries++;
  }
  function noteSplitRun() { splitRuns++; }
  function noteWholeRun() { wholeRuns++; }

  function stats() {
    const total = hits + misses;
    return Object.freeze({
      entries,
      hits,
      misses,
      hitRatePct: total > 0 ? Number((100 * hits / total).toFixed(2)) : 0,
      splitRuns,
      wholeRuns,
      certificate: verifier ? verifier.stats() : null
    });
  }

  function clear() {
    buckets.clear();
    entries = 0;
  }

  return Object.freeze({
    getBucket,
    lookupOrShape,
    noteHit,
    noteMiss,
    verifier,
    noteSplitRun,
    noteWholeRun,
    stats,
    clear
  });
}

// ─── בדיקת טבלאות OpenType: האם מותר לפצל ריצה על רווח (' ', U+0020) ─────
// אם לכתב הפעיל בגופן אין שום כלל kern/GPOS/GSUB/GDEF שמזכיר או מתעלם מגליף
// הרווח, פיצול על רווח שומר שקילות מתמטית מלאה (כולל קרנינג ודגלי HarfBuzz).
// בכל ספק או פורמט לא מוכר — מחזיר false (שמרני: עיצוב ריצה שלמה בלי פיצול).

const _spaceSplitCache = new WeakMap(); // bytes -> Map<script, { ok, reason }>

// רק כתבים עם מיפוי OpenType חד-ערכי 1-ל-1 (lowercase) מאושרים לפיצול.
const KNOWN_OT_SCRIPT_TAGS = Object.freeze({
  Hebr: 'hebr',
  Latn: 'latn',
  Cyrl: 'cyrl',
  Grek: 'grek'
});

function u16(b, o) { return (b[o] << 8) | b[o + 1]; }
function s16(b, o) { const v = (b[o] << 8) | b[o + 1]; return v >= 0x8000 ? v - 0x10000 : v; }
function u32(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
function tagAt(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }

function coverageHas(b, off, gid) {
  if (off < 0 || off + 4 > b.length) return true;
  const fmt = u16(b, off);
  if (fmt === 1) {
    const cnt = u16(b, off + 2);
    if (off + 4 + cnt * 2 > b.length) return true;
    for (let i = 0; i < cnt; i++) if (u16(b, off + 4 + i * 2) === gid) return true;
    return false;
  }
  if (fmt === 2) {
    const cnt = u16(b, off + 2);
    if (off + 4 + cnt * 6 > b.length) return true;
    for (let i = 0; i < cnt; i++) {
      if (gid >= u16(b, off + 4 + i * 6) && gid <= u16(b, off + 6 + i * 6)) return true;
    }
    return false;
  }
  return true;
}

function classDefOf(b, off, gid) {
  if (off < 0 || off + 4 > b.length) return -1;
  const fmt = u16(b, off);
  if (fmt === 1) {
    if (off + 6 > b.length) return -1;
    const start = u16(b, off + 2);
    const cnt = u16(b, off + 4);
    if (off + 6 + cnt * 2 > b.length) return -1;
    return (gid >= start && gid < start + cnt) ? u16(b, off + 6 + (gid - start) * 2) : 0;
  }
  if (fmt === 2) {
    const cnt = u16(b, off + 2);
    if (off + 4 + cnt * 6 > b.length) return -1;
    for (let i = 0; i < cnt; i++) {
      if (gid >= u16(b, off + 4 + i * 6) && gid <= u16(b, off + 6 + i * 6)) return u16(b, off + 8 + i * 6);
    }
    return 0;
  }
  return -1;
}

function valueRecordSize(vf) {
  let c = 0;
  for (let bit = 0; bit < 8; bit++) if (vf & (1 << bit)) c += 2;
  return c;
}

function valueRecordNonZero(b, off, vf) {
  const sz = valueRecordSize(vf);
  if (off + sz > b.length) return true;
  for (let i = 0; i < sz; i += 2) if (u16(b, off + i) !== 0) return true;
  return false;
}

function contextSubtableTouchesGid(b, stOff, isChaining, gid) {
  const fmt = u16(b, stOff);
  if (fmt === 1) {
    if (coverageHas(b, stOff + u16(b, stOff + 2), gid)) return true;
    const setCnt = u16(b, stOff + 4);
    for (let i = 0; i < setCnt; i++) {
      const setRel = u16(b, stOff + 6 + i * 2);
      if (!setRel) continue;
      const setOff = stOff + setRel;
      const rCnt = u16(b, setOff);
      for (let r = 0; r < rCnt; r++) {
        let p = setOff + u16(b, setOff + 2 + r * 2);
        if (!isChaining) {
          const gCnt = u16(b, p); p += 4;
          for (let k = 0; k < gCnt - 1; k++, p += 2) if (u16(b, p) === gid) return true;
        } else {
          const bCnt = u16(b, p); p += 2;
          for (let k = 0; k < bCnt; k++, p += 2) if (u16(b, p) === gid) return true;
          const iCnt = u16(b, p); p += 2;
          for (let k = 0; k < iCnt - 1; k++, p += 2) if (u16(b, p) === gid) return true;
          const lCnt = u16(b, p); p += 2;
          for (let k = 0; k < lCnt; k++, p += 2) if (u16(b, p) === gid) return true;
        }
      }
    }
    return false;
  }
  if (fmt === 2) {
    if (coverageHas(b, stOff + u16(b, stOff + 2), gid)) return true;
    if (!isChaining) {
      const spCls = classDefOf(b, stOff + u16(b, stOff + 4), gid);
      if (spCls < 0) return true;
      const setCnt = u16(b, stOff + 6);
      for (let i = 0; i < setCnt; i++) {
        const setRel = u16(b, stOff + 8 + i * 2);
        if (!setRel) continue;
        const setOff = stOff + setRel;
        const rCnt = u16(b, setOff);
        for (let r = 0; r < rCnt; r++) {
          let p = setOff + u16(b, setOff + 2 + r * 2);
          const gCnt = u16(b, p); p += 4;
          for (let k = 0; k < gCnt - 1; k++, p += 2) if (u16(b, p) === spCls) return true;
        }
      }
      return false;
    }
    const bCls = classDefOf(b, stOff + u16(b, stOff + 4), gid);
    const iCls = classDefOf(b, stOff + u16(b, stOff + 6), gid);
    const lCls = classDefOf(b, stOff + u16(b, stOff + 8), gid);
    if (bCls < 0 || iCls < 0 || lCls < 0) return true;
    const setCnt = u16(b, stOff + 10);
    for (let i = 0; i < setCnt; i++) {
      const setRel = u16(b, stOff + 12 + i * 2);
      if (!setRel) continue;
      const setOff = stOff + setRel;
      const rCnt = u16(b, setOff);
      for (let r = 0; r < rCnt; r++) {
        let p = setOff + u16(b, setOff + 2 + r * 2);
        const bCnt = u16(b, p); p += 2;
        for (let k = 0; k < bCnt; k++, p += 2) if (u16(b, p) === bCls) return true;
        const iCnt = u16(b, p); p += 2;
        for (let k = 0; k < iCnt - 1; k++, p += 2) if (u16(b, p) === iCls) return true;
        const lCnt = u16(b, p); p += 2;
        for (let k = 0; k < lCnt; k++, p += 2) if (u16(b, p) === lCls) return true;
      }
    }
    return false;
  }
  if (fmt === 3) {
    let p = stOff + 2;
    const groups = isChaining ? 3 : 1;
    for (let g = 0; g < groups; g++) {
      const cnt = u16(b, p); p += 2;
      for (let ci = 0; ci < cnt; ci++, p += 2) {
        if (coverageHas(b, stOff + u16(b, p), gid)) return true;
      }
    }
    return false;
  }
  return true;
}

function getScriptLookupIndices(b, tableOff, scriptTag) {
  const scList = tableOff + u16(b, tableOff + 4);
  const ftList = tableOff + u16(b, tableOff + 6);
  const sCnt = u16(b, scList);
  let chosenOff = 0;
  let dfltOff = 0;
  for (let i = 0; i < sCnt; i++) {
    const t = tagAt(b, scList + 2 + i * 6);
    const o = scList + u16(b, scList + 6 + i * 6);
    if (t === scriptTag) chosenOff = o;
    else if (t === 'DFLT') dfltOff = o;
  }
  const sOff = chosenOff || dfltOff;
  if (!sOff) return new Set();
  const lookupIds = new Set();
  const collectLang = (lOff) => {
    const reqFeat = u16(b, lOff + 2);
    const addFeat = (fi) => {
      const fOff = ftList + u16(b, ftList + 6 + fi * 6);
      const lCnt = u16(b, fOff + 2);
      for (let k = 0; k < lCnt; k++) lookupIds.add(u16(b, fOff + 4 + k * 2));
    };
    if (reqFeat !== 0xFFFF) addFeat(reqFeat);
    const fiCnt = u16(b, lOff + 4);
    for (let k = 0; k < fiCnt; k++) addFeat(u16(b, lOff + 6 + k * 2));
  };
  const defLang = u16(b, sOff);
  if (defLang) collectLang(sOff + defLang);
  const lCnt = u16(b, sOff + 2);
  for (let i = 0; i < lCnt; i++) collectLang(sOff + u16(b, sOff + 8 + i * 6));
  return lookupIds;
}

function computeCanSplitOnSpace(bytes, scriptIso) {
  const otTag = KNOWN_OT_SCRIPT_TAGS[scriptIso];
  if (!otTag) return { ok: false, reason: 'script-not-whitelisted' };
  if (!bytes || bytes.length < 12) return { ok: false, reason: 'empty-bytes' };
  const parsed = parseFont(bytes);
  if (!parsed || !parsed.ok || !parsed.font) return { ok: false, reason: 'parse-failed' };
  const spGid = glyphIdOf(parsed.font, 0x20);
  if (!spGid) return { ok: false, reason: 'no-space-gid' };

  try {
    const nTables = u16(bytes, 4);
    const tables = new Map();
    for (let i = 0; i < nTables; i++) {
      const o = 12 + i * 16;
      if (o + 16 > bytes.length) return { ok: false, reason: 'table-dir-truncated' };
      tables.set(tagAt(bytes, o), { off: u32(bytes, o + 8), len: u32(bytes, o + 12) });
    }
    // טבלאות AAT (מורפולוגיה/קרנינג) — נמנעים מפיצול באופן שמרני
    if (tables.has('morx') || tables.has('mort') || tables.has('kerx')) {
      return { ok: false, reason: 'aat-table' };
    }

    // מחלקת GDEF של גליף הרווח (לזיהוי lookup שמתעלם ממנו)
    let spGdefClass = 0;
    if (tables.has('GDEF')) {
      const gdefOff = tables.get('GDEF').off;
      const gClassRel = u16(bytes, gdefOff + 4);
      if (gClassRel) {
        spGdefClass = classDefOf(bytes, gdefOff + gClassRel, spGid);
        if (spGdefClass < 0 || spGdefClass === 3) return { ok: false, reason: 'gdef-space-mark' };
      }
    }

    // טבלת kern קלאסית
    if (tables.has('kern')) {
      const { off } = tables.get('kern');
      if (u16(bytes, off) !== 0) return { ok: false, reason: 'kern-ver' };
      const nSub = u16(bytes, off + 2);
      let pos = off + 4;
      for (let s = 0; s < nSub; s++) {
        const len = u16(bytes, pos + 2);
        const fmt = u16(bytes, pos + 4) >> 8;
        if (fmt !== 0) return { ok: false, reason: 'kern-fmt-' + fmt };
        const nPairs = u16(bytes, pos + 6);
        for (let p = 0, po = pos + 14; p < nPairs; p++, po += 6) {
          if (s16(bytes, po + 4) !== 0 && (u16(bytes, po) === spGid || u16(bytes, po + 2) === spGid)) {
            return { ok: false, reason: 'kern-pair' };
          }
        }
        pos += len;
      }
    }

    for (const tTag of ['GPOS', 'GSUB']) {
      if (!tables.has(tTag)) continue;
      const off = tables.get(tTag).off;
      const active = getScriptLookupIndices(bytes, off, otTag);
      const luListOff = off + u16(bytes, off + 8);
      for (const li of active) {
        const luOff = luListOff + u16(bytes, luListOff + 2 + li * 2);
        const luType = u16(bytes, luOff);
        const luFlag = u16(bytes, luOff + 2);
        if ((spGdefClass === 1 && (luFlag & 0x0002)) ||
            (spGdefClass === 2 && (luFlag & 0x0004))) {
          return { ok: false, reason: `${tTag}:gdef-ignored-space:lu${li}` };
        }
        const subCount = u16(bytes, luOff + 4);
        for (let si = 0; si < subCount; si++) {
          let stOff = luOff + u16(bytes, luOff + 6 + si * 2);
          let eff = luType;
          if ((tTag === 'GPOS' && luType === 9) || (tTag === 'GSUB' && luType === 7)) {
            eff = u16(bytes, stOff + 2);
            stOff = stOff + u32(bytes, stOff + 4);
          }
          const fmt = u16(bytes, stOff);
          if (tTag === 'GPOS') {
            if (eff === 1) {
              if (coverageHas(bytes, stOff + u16(bytes, stOff + 2), spGid)) return { ok: false, reason: `GPOS:Single:lu${li}` };
            } else if (eff === 2) {
              if (coverageHas(bytes, stOff + u16(bytes, stOff + 2), spGid)) return { ok: false, reason: `GPOS:PairCov:lu${li}` };
              const vf1 = u16(bytes, stOff + 4);
              const vf2 = u16(bytes, stOff + 6);
              const sz1 = valueRecordSize(vf1);
              const sz2 = valueRecordSize(vf2);
              if (fmt === 1) {
                const psCnt = u16(bytes, stOff + 8);
                for (let pi = 0; pi < psCnt; pi++) {
                  const psOff = stOff + u16(bytes, stOff + 10 + pi * 2);
                  const pvCnt = u16(bytes, psOff);
                  for (let k = 0, pvo = psOff + 2; k < pvCnt; k++, pvo += 2 + sz1 + sz2) {
                    if (u16(bytes, pvo) === spGid) return { ok: false, reason: `GPOS:Pair1:lu${li}` };
                  }
                }
              } else if (fmt === 2) {
                const spCls = classDefOf(bytes, stOff + u16(bytes, stOff + 10), spGid);
                const c1Cnt = u16(bytes, stOff + 12);
                const c2Cnt = u16(bytes, stOff + 14);
                if (spCls < 0) return { ok: false, reason: `GPOS:Pair2Unk:lu${li}` };
                if (spCls < c2Cnt) {
                  const recSz = sz1 + sz2;
                  for (let c1 = 0; c1 < c1Cnt; c1++) {
                    const ro = stOff + 16 + (c1 * c2Cnt + spCls) * recSz;
                    if (valueRecordNonZero(bytes, ro, vf1) || valueRecordNonZero(bytes, ro + sz1, vf2)) {
                      return { ok: false, reason: `GPOS:Pair2Cls${spCls}:lu${li}` };
                    }
                  }
                }
              } else {
                return { ok: false, reason: `GPOS:PairFmt${fmt}:lu${li}` };
              }
            } else if (eff >= 3 && eff <= 6) {
              if (coverageHas(bytes, stOff + u16(bytes, stOff + 2), spGid)) return { ok: false, reason: `GPOS:T${eff}C1:lu${li}` };
              if (eff >= 4 && coverageHas(bytes, stOff + u16(bytes, stOff + 4), spGid)) return { ok: false, reason: `GPOS:T${eff}C2:lu${li}` };
            } else if (eff === 7 || eff === 8) {
              if (contextSubtableTouchesGid(bytes, stOff, eff === 8, spGid)) return { ok: false, reason: `GPOS:Ctx${eff}:lu${li}` };
            } else {
              return { ok: false, reason: `GPOS:Unk${eff}:lu${li}` };
            }
          } else {
            if (eff >= 1 && eff <= 3) {
              if (coverageHas(bytes, stOff + u16(bytes, stOff + 2), spGid)) return { ok: false, reason: `GSUB:T${eff}:lu${li}` };
            } else if (eff === 4) {
              if (coverageHas(bytes, stOff + u16(bytes, stOff + 2), spGid)) return { ok: false, reason: `GSUB:LigCov:lu${li}` };
              const lsCnt = u16(bytes, stOff + 4);
              for (let lsi = 0; lsi < lsCnt; lsi++) {
                const lsOff = stOff + u16(bytes, stOff + 6 + lsi * 2);
                const lCnt = u16(bytes, lsOff);
                for (let k = 0; k < lCnt; k++) {
                  const lOff = lsOff + u16(bytes, lsOff + 2 + k * 2);
                  const compCnt = u16(bytes, lOff + 2);
                  for (let ci = 0; ci < compCnt - 1; ci++) {
                    if (u16(bytes, lOff + 4 + ci * 2) === spGid) return { ok: false, reason: `GSUB:LigComp:lu${li}` };
                  }
                }
              }
            } else if (eff === 5 || eff === 6) {
              if (contextSubtableTouchesGid(bytes, stOff, eff === 6, spGid)) return { ok: false, reason: `GSUB:Ctx${eff}:lu${li}` };
            } else {
              return { ok: false, reason: `GSUB:Unk${eff}:lu${li}` };
            }
          }
        }
      }
    }
    return { ok: true, reason: 'clean' };
  } catch (_) {
    return { ok: false, reason: 'inspect-exception' };
  }
}

/**
 * בודק (עם מטמון לפי זהות בתי הגופן וכתב) האם מותר לפצל ריצה על רווח ASCII (' ')
 * בלי סיכון לשינוי קרנינג, חיבורים או דגלי HarfBuzz.
 */
function canSplitRunOnSpace(fontBytes, scriptIso) {
  if (!fontBytes || typeof scriptIso !== 'string') return false;
  let byScript = _spaceSplitCache.get(fontBytes);
  if (!byScript) {
    byScript = new Map();
    _spaceSplitCache.set(fontBytes, byScript);
  }
  let res = byScript.get(scriptIso);
  if (res === undefined) {
    res = computeCanSplitOnSpace(fontBytes, scriptIso);
    byScript.set(scriptIso, res);
  }
  return res.ok === true;
}

module.exports = {
  DEFAULT_VERIFY_SEED,
  DEFAULT_SAMPLE_RATE,
  buildWordKey,
  shapeWord,
  createShapeMemo,
  createEquivalenceVerifier,
  canSplitRunOnSpace
};
