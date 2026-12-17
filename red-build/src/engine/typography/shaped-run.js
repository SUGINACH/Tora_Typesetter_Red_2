// red-build/src/engine/typography/shaped-run.js
// Canonical immutable ShapedRun/ShapedGlyph contract — production model layer.
//
// **T6.1 phase-2 (01.12, Q-3/D-128):** the internal storage of ShapedRun moved
// to parallel typed arrays (SoA). The v1 OBJECT facade (`glyphs`, `clusters`,
// `graphemes`) is preserved EXACTLY — materialized lazily on first access and
// cached (tests + any external consumer see bit-identical structures). The
// engine's hot paths consume the typed arrays directly (run-glyph-index,
// shaping-provider, line-shaping, harfbuzz-shaper). Motivation (CPU profile,
// 2-core 4GB, very_long 658pp): 39.5% wall in GC driven by ~15M live frozen
// objects for 3.44M glyphs + 13% in deepFreeze traversal. SoA cuts live heap
// ~3x and removes the per-object freeze entirely. Output is bit-identical:
// every numeric value, ordering of float summations, string content, fail
// code and validation precedence are preserved (see D-128).
'use strict';

const SHAPED_RUN_CONTRACT_VERSION = 'shaped-run-v2';
const CLUSTER_LEVEL = 'monotone-characters';

function fail(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function isRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function requireRecord(value, code, label) {
  if (!isRecord(value)) fail(code, label + ' must be a plain object');
  return value;
}

function requireString(value, code, label) {
  if (typeof value !== 'string' || value.length === 0) {
    fail(code, label + ' must be a non-empty string');
  }
  return value;
}

function requireInteger(value, min, code, label) {
  if (!Number.isSafeInteger(value) || value < min) {
    fail(code, label + ' must be an integer >= ' + min);
  }
  return value;
}

function requireFinite(value, code, label) {
  if (!Number.isFinite(value)) fail(code, label + ' must be finite');
  return value;
}

function assertWellFormedUtf16(text, label) {
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 0xD800 && unit <= 0xDBFF) {
      if (i + 1 >= text.length) fail('invalid-utf16', label + ' ends with an unpaired high surrogate');
      const next = text.charCodeAt(i + 1);
      if (next < 0xDC00 || next > 0xDFFF) {
        fail('invalid-utf16', label + ' contains an unpaired high surrogate at UTF-16 offset ' + i);
      }
      i++;
    } else if (unit >= 0xDC00 && unit <= 0xDFFF) {
      fail('invalid-utf16', label + ' contains an unpaired low surrogate at UTF-16 offset ' + i);
    }
  }
}

function normalizeSourceRange(input, text) {
  const range = requireRecord(input, 'invalid-source-range', 'sourceRange');
  const start = requireInteger(range.start, 0, 'invalid-source-range', 'sourceRange.start');
  const end = requireInteger(range.end, 1, 'invalid-source-range', 'sourceRange.end');
  if (end <= start || end - start !== text.length) {
    fail('source-range-length-mismatch', 'sourceRange must cover the text exactly in UTF-16 code units');
  }
  const out = { coordinateSpace: 'document-utf16', start, end };
  for (const key of ['docId', 'blockId', 'itemId']) {
    if (range[key] != null) out[key] = requireString(range[key], 'invalid-source-range', 'sourceRange.' + key);
  }
  if (range.runIndex != null) {
    out.runIndex = requireInteger(range.runIndex, 0, 'invalid-source-range', 'sourceRange.runIndex');
  }
  return out;
}

function normalizeFont(input) {
  const font = requireRecord(input, 'invalid-font-identity', 'font');
  const fontId = requireString(font.fontId, 'invalid-font-identity', 'font.fontId');
  const faceIndex = font.faceIndex == null
    ? 0
    : requireInteger(font.faceIndex, 0, 'invalid-font-identity', 'font.faceIndex');
  const unitsPerEm = requireInteger(font.unitsPerEm, 1, 'invalid-font-identity', 'font.unitsPerEm');

  if (typeof font.sourceHash !== 'string' || !/^[0-9a-f]{64}$/i.test(font.sourceHash)) {
    fail('invalid-font-hash', 'font.sourceHash must be a 64-character hexadecimal SHA-256');
  }
  const out = { fontId, faceIndex, unitsPerEm, sourceHash: font.sourceHash.toLowerCase() };
  if (font.normalizedHash != null) {
    if (typeof font.normalizedHash !== 'string' || !/^[0-9a-f]{64}$/i.test(font.normalizedHash)) {
      fail('invalid-font-hash', 'font.normalizedHash must be a 64-character hexadecimal SHA-256');
    }
    out.normalizedHash = font.normalizedHash.toLowerCase();
  }
  return out;
}

function normalizeTagValueList(input, code, label) {
  if (!Array.isArray(input)) fail(code, label + ' must be an array (use [] when empty)');
  const seen = new Set();
  return input.map((item, index) => {
    const rec = requireRecord(item, code, label + '[' + index + ']');
    const tag = requireString(rec.tag, code, label + '[' + index + '].tag');
    if (!/^[A-Za-z0-9]{4}$/.test(tag)) {
      fail(code, label + '[' + index + '].tag must be a four-character OpenType tag');
    }
    if (seen.has(tag)) fail(code, label + ' contains duplicate tag ' + tag);
    seen.add(tag);
    return { tag, value: requireFinite(rec.value, code, label + '[' + index + '].value') };
  });
}

function normalizeShaping(input) {
  const shaping = requireRecord(input, 'invalid-shaping-context', 'shaping');
  const script = requireString(shaping.script, 'invalid-shaping-context', 'shaping.script');
  if (!/^[A-Za-z]{4}$/.test(script)) {
    fail('invalid-shaping-context', 'shaping.script must be a four-letter ISO 15924 tag');
  }
  const language = requireString(shaping.language, 'invalid-shaping-context', 'shaping.language');
  const direction = shaping.direction;
  if (direction !== 'ltr' && direction !== 'rtl') {
    fail('invalid-shaping-context', 'shaping.direction must be ltr or rtl');
  }
  const bidiLevel = requireInteger(shaping.bidiLevel, 0, 'invalid-shaping-context', 'shaping.bidiLevel');
  if ((bidiLevel % 2 === 1) !== (direction === 'rtl')) {
    fail('bidi-level-direction-mismatch', 'Bidi level parity does not match shaping direction');
  }
  const engine = requireString(shaping.engine, 'invalid-shaping-context', 'shaping.engine');
  const engineVersion = requireString(shaping.engineVersion, 'invalid-shaping-context', 'shaping.engineVersion');
  const unicodeVersion = requireString(shaping.unicodeVersion, 'invalid-shaping-context', 'shaping.unicodeVersion');
  if (shaping.bot !== true && shaping.bot !== false) {
    fail('invalid-shaping-context', 'shaping.bot must be explicit boolean');
  }
  if (shaping.eot !== true && shaping.eot !== false) {
    fail('invalid-shaping-context', 'shaping.eot must be explicit boolean');
  }
  if (shaping.clusterLevel !== CLUSTER_LEVEL) {
    fail('invalid-cluster-level', 'ShapedRun requires MONOTONE_CHARACTERS cluster semantics');
  }

  const variationAxes = normalizeTagValueList(
    shaping.variationAxes,
    'invalid-variation-axes',
    'shaping.variationAxes'
  );
  const features = normalizeTagValueList(
    shaping.features,
    'invalid-open-type-features',
    'shaping.features'
  );

  return {
    engine,
    engineVersion,
    unicodeVersion,
    script,
    language,
    direction,
    bidiLevel,
    bot: shaping.bot,
    eot: shaping.eot,
    clusterLevel: CLUSTER_LEVEL,
    variationAxes,
    features
  };
}

function normalizeGraphemes(input, sourceRange, text) {
  if (!Array.isArray(input) || input.length === 0) {
    fail('invalid-graphemes', 'graphemes must be a non-empty array from the canonical itemizer');
  }
  let expectedStart = sourceRange.start;
  return input.map((item, index) => {
    const grapheme = requireRecord(item, 'invalid-graphemes', 'graphemes[' + index + ']');
    const start = requireInteger(grapheme.start, sourceRange.start, 'invalid-graphemes', 'graphemes[' + index + '].start');
    const end = requireInteger(grapheme.end, sourceRange.start + 1, 'invalid-graphemes', 'graphemes[' + index + '].end');
    const value = requireString(grapheme.text, 'invalid-graphemes', 'graphemes[' + index + '].text');
    if (start !== expectedStart || end <= start || end > sourceRange.end ||
        end - start !== value.length ||
        value !== text.slice(start - sourceRange.start, end - sourceRange.start)) {
      fail('invalid-grapheme-partition', 'graphemes must be an exact contiguous UTF-16 partition of the ShapedRun source');
    }
    assertWellFormedUtf16(value, 'graphemes[' + index + '].text');
    expectedStart = end;
    return { start, end, text: value };
  }).map((grapheme, index, all) => {
    if (index === all.length - 1 && grapheme.end !== sourceRange.end) {
      fail('incomplete-grapheme-coverage', 'graphemes do not cover the complete ShapedRun source range');
    }
    return grapheme;
  });
}

function normalizeBounds(input, code, label) {
  if (input == null) return null;
  const bounds = requireRecord(input, code, label);
  const out = {
    xMin: requireFinite(bounds.xMin, code, label + '.xMin'),
    yMin: requireFinite(bounds.yMin, code, label + '.yMin'),
    xMax: requireFinite(bounds.xMax, code, label + '.xMax'),
    yMax: requireFinite(bounds.yMax, code, label + '.yMax')
  };
  if (out.xMax < out.xMin || out.yMax < out.yMin) {
    fail(code, label + ' has inverted bounds');
  }
  return out;
}

/** **T6.1 phase-2:** מזכרור מחרוזות-גרפמה (אינטרנינג) — טקסט תורה חוזר
 * על אותן גרפמות אלפי פעמים; הערכים זהים (מחרוזות הן ערכים), רק
 * ההפניות משותפות — חיסכון חי ב-heap ללא כל השפעה על פלט. */
const _stringIntern = new Map();
function internString(value) {
  const existing = _stringIntern.get(value);
  if (existing !== undefined) return existing;
  _stringIntern.set(value, value);
  return value;
}

// ─── SoA core ─────────────────────────────────────────────────────────────
// All glyph/grapheme/cluster data lives in parallel typed arrays; the v1
// object facade materializes on demand (see makeV1Facade).

/** binary search: first index in [0,n) with arr[i] >= v (arr ascending) */
function lowerBoundAsc(arr, n, v) {
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** [lo,hi) glyph-index range with cluster in [start,end) — identical
 * semantics to run-glyph-index.glyphIndicesForRange, on typed arrays. */
function glyphRangeLoHi(clustersArr, n, start, end, ascending) {
  if (!n || end <= start) return EMPTY_RANGE;
  let lo, hi;
  if (ascending) {
    lo = lowerBoundAsc(clustersArr, n, start);
    hi = lowerBoundAsc(clustersArr, n, end);
  } else {
    // descending: first index with arr[i] < end, then < start
    lo = lowerBoundDesc(clustersArr, n, end);
    hi = lowerBoundDesc(clustersArr, n, start);
  }
  return lo <= hi ? [lo, hi] : EMPTY_RANGE;
}

function lowerBoundDesc(arr, n, v) {
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] >= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const EMPTY_RANGE = [0, 0];

/**
 * Shared construction from validated/typed inputs. Performs the same
 * cluster-derivation validations (same codes, same precedence) as the old
 * normalizeGlyphs cluster stage: incomplete-shaped-source-prefix,
 * invalid-shaped-cluster-range, empty-shaped-cluster.
 */
function buildTypedRun(core) {
  const gids = core.gids;
  const clustersArr = core.clustersArr;
  const n = gids.length;
  const sourceRange = core.sourceRange;
  const direction = core.shaping.direction;
  const ascending = direction !== 'rtl';

  // **D-143:** clustersArr מאומת מראש כמונוטוני (עולה ב-LTR, יורד ב-RTL) —
  // חילוץ אשכולות ייחודיים, טווחי גליפים וגבולות גרפמות במעבר לינארי אחד בלי Set/sort/חיפוש בינארי.
  const firstClusterStart = ascending ? clustersArr[0] : clustersArr[n - 1];
  if (firstClusterStart !== sourceRange.start) {
    fail('incomplete-shaped-source-prefix', 'first shaped cluster must begin at the ShapedRun source start');
  }

  let clusterCount = 1;
  for (let i = 1; i < n; i++) {
    if (clustersArr[i] !== clustersArr[i - 1]) clusterCount++;
  }

  const gStarts = core.gStarts;
  const gEnds = core.gEnds;
  const graphemeCount = gStarts.length;
  const clusterStarts = new Int32Array(clusterCount);
  const clusterEnds = new Int32Array(clusterCount);
  const clusterGraphemeLo = new Int32Array(clusterCount);
  const clusterGraphemeHi = new Int32Array(clusterCount);
  const clusterGlyphLo = new Int32Array(clusterCount);
  const clusterGlyphHi = new Int32Array(clusterCount);

  if (ascending) {
    let ci = 0;
    let i = 0;
    while (i < n) {
      const start = clustersArr[i];
      const lo = i;
      i++;
      while (i < n && clustersArr[i] === start) i++;
      clusterStarts[ci] = start;
      clusterGlyphLo[ci] = lo;
      clusterGlyphHi[ci] = i;
      ci++;
    }
  } else {
    let ci = 0;
    let i = n - 1;
    while (i >= 0) {
      const start = clustersArr[i];
      const hi = i + 1;
      i--;
      while (i >= 0 && clustersArr[i] === start) i--;
      clusterStarts[ci] = start;
      clusterGlyphLo[ci] = i + 1;
      clusterGlyphHi[ci] = hi;
      ci++;
    }
  }

  let gCursor = 0;
  for (let index = 0; index < clusterCount; index++) {
    const start = clusterStarts[index];
    const end = index + 1 < clusterCount ? clusterStarts[index + 1] : sourceRange.end;
    while (gCursor < graphemeCount && gStarts[gCursor] < start) gCursor++;
    const graphemeStart = (gCursor < graphemeCount && gStarts[gCursor] === start) ? gCursor : -1;
    let graphemeEnd;
    if (end === sourceRange.end) {
      graphemeEnd = graphemeCount;
    } else {
      let gNext = gCursor;
      while (gNext < graphemeCount && gStarts[gNext] < end) gNext++;
      graphemeEnd = (gNext < graphemeCount && gStarts[gNext] === end) ? gNext : -1;
      gCursor = gNext;
    }
    if (graphemeStart < 0 || graphemeEnd < 0 || graphemeEnd <= graphemeStart) {
      fail('invalid-shaped-cluster-range', 'shaped cluster boundaries must align to canonical grapheme boundaries');
    }
    if (clusterGlyphHi[index] <= clusterGlyphLo[index]) {
      fail('empty-shaped-cluster', 'every shaped cluster must reference at least one glyph');
    }
    clusterEnds[index] = end;
    clusterGraphemeLo[index] = graphemeStart;
    clusterGraphemeHi[index] = graphemeEnd;
  }

  // advance sums — same sequential order as the old reduce
  let advanceX = 0;
  let advanceY = 0;
  const xAdv = core.xAdv;
  const yAdv = core.yAdv;
  for (let i = 0; i < n; i++) {
    advanceX += xAdv[i];
    advanceY += yAdv[i];
  }
  if (!Number.isFinite(advanceX) || !Number.isFinite(advanceY)) {
    fail('invalid-run-advance', 'sum of shaped glyph advances must remain finite');
  }

  const gTexts = core.gTexts;
  for (let i = 0; i < gTexts.length; i++) gTexts[i] = internString(gTexts[i]);

  const run = {
    kind: 'ShapedRun',
    contractVersion: SHAPED_RUN_CONTRACT_VERSION,
    id: core.id,
    sourceRange: core.sourceRange,
    text: core.text,
    font: core.font,
    shaping: core.shaping,
    advance: { x: advanceX, y: advanceY },
    diagnostics: core.diagnostics
  };
  // typed storage — non-enumerable: invisible to Object.keys / JSON /
  // deepFreeze traversal; the v1 facade accessors below are enumerable.
  defineHidden(run, 'glyphCount', n);
  defineHidden(run, 'gids', gids);
  defineHidden(run, 'clustersArr', clustersArr);
  defineHidden(run, 'xAdv', xAdv);
  defineHidden(run, 'yAdv', yAdv);
  defineHidden(run, 'xOff', core.xOff);
  defineHidden(run, 'yOff', core.yOff);
  defineHidden(run, 'glyphFlags', core.flags);
  defineHidden(run, 'cbValid', core.cbValid);
  defineHidden(run, 'cbXMin', core.cbXMin);
  defineHidden(run, 'cbYMin', core.cbYMin);
  defineHidden(run, 'cbXMax', core.cbXMax);
  defineHidden(run, 'cbYMax', core.cbYMax);
  defineHidden(run, 'ibValid', core.ibValid);
  defineHidden(run, 'ibXMin', core.ibXMin);
  defineHidden(run, 'ibYMin', core.ibYMin);
  defineHidden(run, 'ibXMax', core.ibXMax);
  defineHidden(run, 'ibYMax', core.ibYMax);
  defineHidden(run, 'clusterStarts', clusterStarts);
  defineHidden(run, 'clusterEnds', clusterEnds);
  defineHidden(run, 'clusterGraphemeLo', clusterGraphemeLo);
  defineHidden(run, 'clusterGraphemeHi', clusterGraphemeHi);
  defineHidden(run, 'clusterGlyphLo', clusterGlyphLo);
  defineHidden(run, 'clusterGlyphHi', clusterGlyphHi);
  defineHidden(run, 'gStarts', gStarts);
  defineHidden(run, 'gEnds', gEnds);
  defineHidden(run, 'gTexts', gTexts);

  installV1Facade(run);

  // nested metadata is frozen the way the old v1 deepFreeze did (small
  // object trees — font/shaping/sourceRange/advance/diagnostics); the glyph
  // facades freeze lazily at materialization.
  deepFreeze(run.sourceRange);
  deepFreeze(run.font);
  deepFreeze(run.shaping);
  deepFreeze(run.diagnostics);
  deepFreeze(run.advance);

  return Object.freeze(run);
}

function defineHidden(obj, name, value) {
  Object.defineProperty(obj, name, {
    value,
    writable: false,
    enumerable: false,
    configurable: false
  });
}

// ─── v1 object facade (lazy, cached, frozen) ──────────────────────────────
const _facadeCache = new WeakMap();

function facadeState(run) {
  let state = _facadeCache.get(run);
  if (!state) {
    state = {};
    _facadeCache.set(run, state);
  }
  return state;
}

function getGraphemes() {
  /* eslint-disable no-invalid-this */
  return facadeOf(this, 'graphemes');
}

function getClusters() {
  /* eslint-disable no-invalid-this */
  return facadeOf(this, 'clusters');
}

function getGlyphs() {
  /* eslint-disable no-invalid-this */
  return facadeOf(this, 'glyphs');
}

function facadeOf(run, key) {
  const state = facadeState(run);
  let value = state[key];
  if (value === undefined) {
    value = key === 'glyphs' ? materializeGlyphs(run)
      : key === 'clusters' ? materializeClusters(run)
        : materializeGraphemes(run);
    state[key] = value;
  }
  return value;
}

function materializeGraphemes(run) {
  const n = run.gStarts.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = Object.freeze({ start: run.gStarts[i], end: run.gEnds[i], text: run.gTexts[i] });
  }
  return Object.freeze(out);
}

function materializeClusters(run) {
  const m = run.clusterStarts.length;
  const out = new Array(m);
  for (let i = 0; i < m; i++) {
    const lo = run.clusterGlyphLo[i];
    const hi = run.clusterGlyphHi[i];
    const glyphIndices = new Array(hi - lo);
    for (let k = 0; k < glyphIndices.length; k++) glyphIndices[k] = lo + k;
    out[i] = Object.freeze({
      start: run.clusterStarts[i],
      end: run.clusterEnds[i],
      text: run.gTexts.slice(run.clusterGraphemeLo[i], run.clusterGraphemeHi[i]).join(''),
      graphemeStart: run.clusterGraphemeLo[i],
      graphemeEnd: run.clusterGraphemeHi[i],
      glyphIndices: Object.freeze(glyphIndices)
    });
  }
  return Object.freeze(out);
}

function materializeGlyphs(run) {
  const n = run.gids.length;
  const out = new Array(n);
  // shared sourceRange per cluster (as in the old normalizeGlyphs)
  const m = run.clusterStarts.length;
  const sharedRanges = new Array(m);
  const clusterIndexByStart = new Map();
  for (let i = 0; i < m; i++) {
    sharedRanges[i] = Object.freeze({ start: run.clusterStarts[i], end: run.clusterEnds[i] });
    clusterIndexByStart.set(run.clusterStarts[i], i);
  }
  for (let i = 0; i < n; i++) {
    const cluster = run.clustersArr[i];
    const clusterIndex = clusterIndexByStart.get(cluster);
    out[i] = Object.freeze({
      gid: run.gids[i],
      cluster,
      xAdvance: run.xAdv[i],
      yAdvance: run.yAdv[i],
      xOffset: run.xOff[i],
      yOffset: run.yOff[i],
      flags: run.glyphFlags[i],
      controlBounds: boundsAt(run, 'cb', i),
      inkBounds: boundsAt(run, 'ib', i),
      sourceRange: sharedRanges[clusterIndex],
      clusterIndex
    });
  }
  return Object.freeze(out);
}

function boundsAt(run, prefix, i) {
  const valid = run[prefix + 'Valid'];
  if (!valid || !valid[i]) return null;
  return Object.freeze({
    xMin: run[prefix + 'XMin'][i],
    yMin: run[prefix + 'YMin'][i],
    xMax: run[prefix + 'XMax'][i],
    yMax: run[prefix + 'YMax'][i]
  });
}

function installV1Facade(run) {
  Object.defineProperty(run, 'graphemes', {
    enumerable: true,
    configurable: false,
    get: getGraphemes
  });
  Object.defineProperty(run, 'clusters', {
    enumerable: true,
    configurable: false,
    get: getClusters
  });
  Object.defineProperty(run, 'glyphs', {
    enumerable: true,
    configurable: false,
    get: getGlyphs
  });
}

// ─── deepFreeze (B-04: deep only when verifyImmutability === true) ────────
/** **T6.1 (01.12) + B-04:** הקפאה עמוקה רק במצב אימות (`env.verifyImmutability === true`);
 * אחרת `Object.freeze` לרמה העליונה בלבד. */
let _verifyImmutability = false;
function setVerifyImmutability(flag) { _verifyImmutability = flag === true; }
function getVerifyImmutability() { return _verifyImmutability; }

const _deepFreezeSeen = new Set();
function deepFreeze(value, seen) {
  if (!value || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  if (!_verifyImmutability) return Object.freeze(value);
  if (!seen) { _deepFreezeSeen.clear(); seen = _deepFreezeSeen; }
  if (seen.has(value)) return value;
  seen.add(value);
  for (const key of Object.keys(value)) deepFreeze(value[key], seen);
  return Object.freeze(value);
}

// ─── object entry (full v1 validation — tests + external callers) ─────────

function normalizeGlyphs(input, sourceRange, graphemes, direction) {
  if (!Array.isArray(input) || input.length === 0) {
    fail('empty-glyph-output', 'A non-shaping or empty run cannot be represented as ShapedRun');
  }
  const graphemeStarts = new Set(graphemes.map((item) => item.start));
  const glyphs = input.map((item, index) => {
    const glyph = requireRecord(item, 'invalid-glyph', 'glyphs[' + index + ']');
    const gid = requireInteger(glyph.gid, 1, 'missing-glyph-coverage', 'glyphs[' + index + '].gid');
    const cluster = requireInteger(glyph.cluster, sourceRange.start, 'invalid-glyph-cluster', 'glyphs[' + index + '].cluster');
    if (cluster >= sourceRange.end || !graphemeStarts.has(cluster)) {
      fail('invalid-glyph-cluster', 'glyph cluster must be an absolute UTF-16 start of an input grapheme');
    }
    const xAdvance = requireFinite(glyph.xAdvance, 'invalid-glyph-position', 'glyphs[' + index + '].xAdvance');
    const yAdvance = requireFinite(glyph.yAdvance, 'invalid-glyph-position', 'glyphs[' + index + '].yAdvance');
    const xOffset = requireFinite(glyph.xOffset, 'invalid-glyph-position', 'glyphs[' + index + '].xOffset');
    const yOffset = requireFinite(glyph.yOffset, 'invalid-glyph-position', 'glyphs[' + index + '].yOffset');
    const flags = glyph.flags == null ? 0 : requireInteger(glyph.flags, 0, 'invalid-glyph', 'glyphs[' + index + '].flags');
    return {
      gid, cluster, xAdvance, yAdvance, xOffset, yOffset, flags,
      controlBounds: normalizeBounds(glyph.controlBounds, 'invalid-glyph-bounds', 'glyphs[' + index + '].controlBounds'),
      inkBounds: normalizeBounds(glyph.inkBounds, 'invalid-glyph-bounds', 'glyphs[' + index + '].inkBounds')
    };
  });

  for (let index = 1; index < glyphs.length; index++) {
    const previous = glyphs[index - 1].cluster;
    const current = glyphs[index].cluster;
    const monotone = direction === 'rtl' ? current <= previous : current >= previous;
    if (!monotone) {
      fail('non-monotone-glyph-clusters',
        'HarfBuzz MONOTONE_CHARACTERS output clusters must follow the visual run direction');
    }
  }
  return glyphs;
}

/**
 * Create an immutable ShapedRun from actual HarfBuzz output plus canonical
 * itemizer graphemes. Offsets and clusters use absolute document UTF-16 units;
 * advances and bounds remain in font units.
 */
function createShapedRun(input) {
  const data = requireRecord(input, 'invalid-shaped-run', 'ShapedRun input');
  const id = requireString(data.id, 'invalid-shaped-run', 'ShapedRun.id');
  const text = requireString(data.text, 'invalid-shaped-run', 'ShapedRun.text');
  assertWellFormedUtf16(text, 'ShapedRun.text');
  const sourceRange = normalizeSourceRange(data.sourceRange, text);
  const font = normalizeFont(data.font);
  const shaping = normalizeShaping(data.shaping);
  const graphemes = normalizeGraphemes(data.graphemes, sourceRange, text);
  const glyphs = normalizeGlyphs(data.glyphs, sourceRange, graphemes, shaping.direction);

  if (data.diagnostics != null && !Array.isArray(data.diagnostics)) {
    fail('invalid-shaped-run-diagnostic', 'diagnostics must be an array when supplied');
  }
  const diagnostics = (data.diagnostics || []).map((item, index) => {
    const diagnostic = requireRecord(item, 'invalid-shaped-run-diagnostic', 'diagnostics[' + index + ']');
    return {
      code: requireString(diagnostic.code, 'invalid-shaped-run-diagnostic', 'diagnostics[' + index + '].code'),
      message: requireString(diagnostic.message, 'invalid-shaped-run-diagnostic', 'diagnostics[' + index + '].message'),
      ...(diagnostic.severity != null ? { severity: requireString(diagnostic.severity, 'invalid-shaped-run-diagnostic', 'diagnostics[' + index + '].severity') } : {})
    };
  });

  // SoA storage from the validated v1 input
  const n = glyphs.length;
  const gids = new Int32Array(n);
  const clustersArr = new Int32Array(n);
  const xAdv = new Float64Array(n);
  const yAdv = new Float64Array(n);
  const xOff = new Float64Array(n);
  const yOff = new Float64Array(n);
  const flags = new Int32Array(n);
  const cbValid = new Uint8Array(n);
  const cbXMin = new Float64Array(n), cbYMin = new Float64Array(n), cbXMax = new Float64Array(n), cbYMax = new Float64Array(n);
  let hasIb = false;
  for (let i = 0; i < n; i++) {
    if (glyphs[i].inkBounds != null) { hasIb = true; break; }
  }
  const ibValid = hasIb ? new Uint8Array(n) : null;
  const ibXMin = hasIb ? new Float64Array(n) : null;
  const ibYMin = hasIb ? new Float64Array(n) : null;
  const ibXMax = hasIb ? new Float64Array(n) : null;
  const ibYMax = hasIb ? new Float64Array(n) : null;
  for (let i = 0; i < n; i++) {
    const glyph = glyphs[i];
    gids[i] = glyph.gid;
    clustersArr[i] = glyph.cluster;
    xAdv[i] = glyph.xAdvance;
    yAdv[i] = glyph.yAdvance;
    xOff[i] = glyph.xOffset;
    yOff[i] = glyph.yOffset;
    flags[i] = glyph.flags;
    if (glyph.controlBounds != null) {
      cbValid[i] = 1;
      cbXMin[i] = glyph.controlBounds.xMin;
      cbYMin[i] = glyph.controlBounds.yMin;
      cbXMax[i] = glyph.controlBounds.xMax;
      cbYMax[i] = glyph.controlBounds.yMax;
    }
    if (hasIb && glyph.inkBounds != null) {
      ibValid[i] = 1;
      ibXMin[i] = glyph.inkBounds.xMin;
      ibYMin[i] = glyph.inkBounds.yMin;
      ibXMax[i] = glyph.inkBounds.xMax;
      ibYMax[i] = glyph.inkBounds.yMax;
    }
  }
  const m = graphemes.length;
  const gStarts = new Int32Array(m);
  const gEnds = new Int32Array(m);
  const gTexts = new Array(m);
  for (let i = 0; i < m; i++) {
    gStarts[i] = graphemes[i].start;
    gEnds[i] = graphemes[i].end;
    gTexts[i] = graphemes[i].text;
  }

  return buildTypedRun({
    id, text, sourceRange, font, shaping, diagnostics,
    gids, clustersArr, xAdv, yAdv, xOff, yOff, flags,
    cbValid, cbXMin, cbYMin, cbXMax, cbYMax,
    ibValid, ibXMin, ibYMin, ibXMax, ibYMax,
    gStarts, gEnds, gTexts
  });
}

/**
 * **T6.1 phase-2:** typed entry point for the production shaper path.
 * Inputs are structurally validated at marshalling (integers in Int32Array,
 * finite font-unit positions in Float64Array) — this entry re-checks the
 * run-level invariants with the SAME fail codes and precedence as the object
 * entry: empty-glyph-output, missing-glyph-coverage, invalid-glyph-cluster,
 * non-monotone-glyph-clusters, invalid-glyph-bounds.
 */
function createShapedRunFromTyped(input) {
  const data = requireRecord(input, 'invalid-shaped-run', 'ShapedRun typed input');
  const id = requireString(data.id, 'invalid-shaped-run', 'ShapedRun.id');
  const text = requireString(data.text, 'invalid-shaped-run', 'ShapedRun.text');
  const sourceRange = normalizeSourceRange(data.sourceRange, text);
  const font = normalizeFont(data.font);
  const shaping = normalizeShaping(data.shaping);

  const gStarts = requireTypedArray(data.gStarts, 'invalid-graphemes');
  const gEnds = requireTypedArray(data.gEnds, 'invalid-graphemes');
  const gTexts = data.gTexts;
  if (!Array.isArray(gTexts) || gTexts.length !== gStarts.length) {
    fail('invalid-graphemes', 'gTexts must be a string array aligned to gStarts');
  }
  if (gStarts.length === 0) {
    fail('invalid-graphemes', 'graphemes must be a non-empty array from the canonical itemizer');
  }
  // contiguous ascending partition (same as normalizeGraphemes' contract)
  if (gStarts[0] !== sourceRange.start) {
    fail('invalid-grapheme-partition', 'graphemes must be an exact contiguous UTF-16 partition of the ShapedRun source');
  }
  for (let i = 0; i < gStarts.length; i++) {
    if (typeof gTexts[i] !== 'string' || gEnds[i] <= gStarts[i] ||
        gStarts[i] < sourceRange.start || gEnds[i] > sourceRange.end ||
        (i > 0 && gStarts[i] !== gEnds[i - 1])) {
      fail('invalid-grapheme-partition', 'graphemes must be an exact contiguous UTF-16 partition of the ShapedRun source');
    }
  }

  const gids = requireTypedArray(data.gids, 'invalid-glyph');
  const clustersArr = requireTypedArray(data.clustersArr, 'invalid-glyph');
  const xAdv = requireTypedArrayFloat(data.xAdv, 'invalid-glyph-position');
  const yAdv = requireTypedArrayFloat(data.yAdv, 'invalid-glyph-position');
  const xOff = requireTypedArrayFloat(data.xOff, 'invalid-glyph-position');
  const yOff = requireTypedArrayFloat(data.yOff, 'invalid-glyph-position');
  const flags = requireTypedArray(data.flags, 'invalid-glyph');
  const n = gids.length;
  if (n === 0) {
    fail('empty-glyph-output', 'A non-shaping or empty run cannot be represented as ShapedRun');
  }
  if (clustersArr.length !== n || xAdv.length !== n || yAdv.length !== n ||
      xOff.length !== n || yOff.length !== n || flags.length !== n) {
    fail('invalid-glyph', 'glyph typed arrays must be parallel');
  }

  const ascending = shaping.direction !== 'rtl';
  for (let i = 0; i < n; i++) {
    if (gids[i] < 1) {
      fail('missing-glyph-coverage', 'HarfBuzz GID (.notdef is not valid coverage)');
    }
  }
  // cluster ∈ grapheme starts (binary search — same membership as the old Set)
  for (let i = 0; i < n; i++) {
    const cluster = clustersArr[i];
    if (cluster < sourceRange.start || cluster >= sourceRange.end) {
      fail('invalid-glyph-cluster', 'glyph cluster must be an absolute UTF-16 start of an input grapheme');
    }
    const idx = lowerBoundAsc(gStarts, gStarts.length, cluster);
    if (idx >= gStarts.length || gStarts[idx] !== cluster) {
      fail('invalid-glyph-cluster', 'glyph cluster must be an absolute UTF-16 start of an input grapheme');
    }
  }
  // monotonicity in the run direction
  for (let i = 1; i < n; i++) {
    const previous = clustersArr[i - 1];
    const current = clustersArr[i];
    const monotone = ascending ? current >= previous : current <= previous;
    if (!monotone) {
      fail('non-monotone-glyph-clusters',
        'HarfBuzz MONOTONE_CHARACTERS output clusters must follow the visual run direction');
    }
  }

  const diagnostics = (data.diagnostics || []).map((item, index) => {
    const diagnostic = requireRecord(item, 'invalid-shaped-run-diagnostic', 'diagnostics[' + index + ']');
    return {
      code: requireString(diagnostic.code, 'invalid-shaped-run-diagnostic', 'diagnostics[' + index + '].code'),
      message: requireString(diagnostic.message, 'invalid-shaped-run-diagnostic', 'diagnostics[' + index + '].message'),
      ...(diagnostic.severity != null ? { severity: requireString(diagnostic.severity, 'invalid-shaped-run-diagnostic', 'diagnostics[' + index + '].severity') } : {})
    };
  });

  return buildTypedRun({
    id, text, sourceRange, font, shaping, diagnostics,
    gids, clustersArr, xAdv, yAdv, xOff, yOff, flags,
    cbValid: data.cbValid, cbXMin: data.cbXMin, cbYMin: data.cbYMin, cbXMax: data.cbXMax, cbYMax: data.cbYMax,
    ibValid: data.ibValid, ibXMin: data.ibXMin, ibYMin: data.ibYMin, ibXMax: data.ibXMax, ibYMax: data.ibYMax,
    gStarts, gEnds, gTexts
  });
}

function requireTypedArray(value, code) {
  if (!(value instanceof Int32Array)) fail(code, 'typed Int32Array storage is required');
  return value;
}

function requireTypedArrayFloat(value, code) {
  if (!(value instanceof Float64Array)) fail(code, 'typed Float64Array storage is required');
  return value;
}

/**
 * Slice an already-shaped run without reshaping. Both edges must be output
 * cluster boundaries, not merely EGC boundaries: a ligature may own several
 * adjacent EGCs and may not be divided between line/word items.
 *
 * BOT/EOT remain those of the original shaping context. A later line-break
 * decision must call the shaper again with line-specific BOT/EOT.
 */
function sliceShapedRun(shapedRun, start, end, sliceId) {
  if (!isShapedRun(shapedRun)) {
    fail('not-shaped-run', 'sliceShapedRun requires an immutable ShapedRun');
  }
  requireInteger(start, shapedRun.sourceRange.start, 'invalid-shaped-slice', 'slice.start');
  requireInteger(end, shapedRun.sourceRange.start + 1, 'invalid-shaped-slice', 'slice.end');
  if (end <= start || start < shapedRun.sourceRange.start || end > shapedRun.sourceRange.end) {
    fail('invalid-shaped-slice', 'slice range must be a non-empty subrange of the source ShapedRun');
  }
  if (!isShapedClusterBoundary(shapedRun, start) || !isShapedClusterBoundary(shapedRun, end)) {
    fail('slice-splits-shaped-cluster',
      'ShapedRun slices are legal only at output cluster boundaries; an EGC boundary inside a ligature is insufficient');
  }

  // **T6.1 phase-2:** the v1 object path is preserved verbatim (test/exapath;
  // the engine's hot paths slice via typed ranges or reshapeRun instead).
  const clusters = shapedRun.clusters.filter((cluster) =>
    cluster.start >= start && cluster.end <= end);
  if (!clusters.length || clusters[0].start !== start || clusters[clusters.length - 1].end !== end) {
    fail('incomplete-shaped-slice', 'selected clusters do not cover the complete requested slice');
  }
  const graphemeStart = clusters[0].graphemeStart;
  const graphemeEnd = clusters[clusters.length - 1].graphemeEnd;
  const graphemes = shapedRun.graphemes.slice(graphemeStart, graphemeEnd);
  const glyphs = shapedRun.glyphs.filter((glyph) => glyph.cluster >= start && glyph.cluster < end);
  if (!glyphs.length) fail('empty-shaped-slice', 'selected shaped clusters contain no glyphs');

  const sourceOffset = start - shapedRun.sourceRange.start;
  const text = shapedRun.text.slice(sourceOffset, end - shapedRun.sourceRange.start);
  return createShapedRun({
    id: sliceId == null
      ? shapedRun.id + '#slice:' + start + '-' + end
      : requireString(sliceId, 'invalid-shaped-slice', 'sliceId'),
    text,
    sourceRange: { ...shapedRun.sourceRange, start, end },
    font: shapedRun.font,
    shaping: shapedRun.shaping,
    graphemes,
    glyphs,
    diagnostics: shapedRun.diagnostics
  });
}

function isDeepFrozen(value, seen = new Set()) {
  if (!value || typeof value !== 'object') return true;
  if (seen.has(value)) return true;
  seen.add(value);
  if (!Object.isFrozen(value)) return false;
  return Object.keys(value).every((key) => isDeepFrozen(value[key], seen));
}

function isShapedRun(value) {
  return !!(value && value.kind === 'ShapedRun' &&
    value.contractVersion === SHAPED_RUN_CONTRACT_VERSION &&
    (_verifyImmutability ? isDeepFrozen(value) : Object.isFrozen(value)) &&
    Array.isArray(value.glyphs) &&
    Array.isArray(value.clusters));
}

/** Only output-cluster boundaries are legal shaping/line-break slice points. */
function isShapedClusterBoundary(shapedRun, absoluteOffset) {
  if (!isShapedRun(shapedRun) || !Number.isSafeInteger(absoluteOffset)) return false;
  if (absoluteOffset === shapedRun.sourceRange.start || absoluteOffset === shapedRun.sourceRange.end) return true;
  return shapedRun.clusters.some((cluster) =>
    cluster.start === absoluteOffset || cluster.end === absoluteOffset);
}

module.exports = {
  SHAPED_RUN_CONTRACT_VERSION,
  CLUSTER_LEVEL,
  createShapedRun,
  createShapedRunFromTyped,
  sliceShapedRun,
  isShapedRun,
  isShapedClusterBoundary,
  setVerifyImmutability,
  getVerifyImmutability
};
