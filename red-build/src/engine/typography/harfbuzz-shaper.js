// red-build/src/engine/typography/harfbuzz-shaper.js
// Production HarfBuzz adapter. It consumes a canonical TextItemShapingPlan;
// it never resolves Bidi/Script/graphemes or measures Unicode independently.
'use strict';

const { sha256Hex } = require('../assets/hash256');
const { createShapedRun, createShapedRunFromTyped, SHAPED_RUN_CONTRACT_VERSION, getVerifyImmutability } = require('./shaped-run');
const { createShapeMemo, canSplitRunOnSpace } = require('./shape-memo');
const { glyphRangeLoHi } = require('./run-glyph-index');
const { isCanonicalPlan } = require('./text-item-shaping-plan');

const SHAPED_TEXT_ITEM_VERSION = 'shaped-text-item-v1';
const MAX_HARFBUZZ_CLUSTER = 0xFFFFFFFF;

/** **T6.1 (01.12, Q-3/D-124):** מזכרוּר SHA-256 של בתי הגופן — בתי הגופן
 * הם נכסים מְמודים-תוכן שהוקפאו בהרשמה (font-resolver); ההַשׁ מחדש לכל
 * shapeRun (‎~50 אלף קריאות לספר, ‎2.4GB נטחנו) נמדד כעלות טהורה ללא ערך
 * אבחנתי. המזכרוֹר מוּכָּל-זהות-אובייקט: בתים חדשים (אפילו זהים) נטחנים
 * פעם אחת. הבטחת השלמות נשמרת לכל מופע בתים. */
const _fontBytesHashMemo = new WeakMap();

/** **T6.1 (01.12):** אבחון קבוע משותף — לכל ריצה ללא inkBoundsProvider נדחף
 * אותו אובייקט קפוא (הערכים זהים; createShapedRun ממפה לאובייקט חדש
 * בכל קריאה — הפלט זהה-ביטים). */
const NO_INK_BOUNDS_DIAGNOSTIC = Object.freeze({
  code: 'tight-ink-bounds-not-computed',
  message: 'No validated ink-bounds provider was supplied; control bounds are preserved separately',
  severity: 'warning'
});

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
  if (typeof value !== 'string' || !value.length) fail(code, label + ' must be a non-empty string');
  return value;
}

function requireFinite(value, code, label) {
  if (!Number.isFinite(value)) fail(code, label + ' must be finite');
  return value;
}

function requireInteger(value, min, code, label) {
  if (!Number.isSafeInteger(value) || value < min) fail(code, label + ' must be an integer >= ' + min);
  return value;
}

/** **T6.1 (01.12, Q-3/D-124) + B-04:** הקפאה עמוקה רק במצב אימות (`verifyImmutability`);
 * אחרת `Object.freeze` לרמה העליונה בלבד. */
const _shaperFreezeSeen = new Set();
function deepFreeze(value, seen) {
  if (!value || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  if (!getVerifyImmutability()) return Object.freeze(value);
  if (!seen) { _shaperFreezeSeen.clear(); seen = _shaperFreezeSeen; }
  if (seen.has(value)) return value;
  seen.add(value);
  for (const key of Object.keys(value)) deepFreeze(value[key], seen);
  return Object.freeze(value);
}

function normalizeExtents(raw, gid) {
  if (raw == null) return null;
  const xBearing = requireFinite(Number(raw.xBearing), 'invalid-glyph-extents', 'glyph ' + gid + ' xBearing');
  const yBearing = requireFinite(Number(raw.yBearing), 'invalid-glyph-extents', 'glyph ' + gid + ' yBearing');
  const width = requireFinite(Number(raw.width), 'invalid-glyph-extents', 'glyph ' + gid + ' width');
  const height = requireFinite(Number(raw.height), 'invalid-glyph-extents', 'glyph ' + gid + ' height');
  const xOther = xBearing + width;
  const yOther = yBearing + height;
  return {
    xMin: Math.min(xBearing, xOther),
    yMin: Math.min(yBearing, yOther),
    xMax: Math.max(xBearing, xOther),
    yMax: Math.max(yBearing, yOther)
  };
}

function validateCoverageCodePoints(value, label) {
  if (!Array.isArray(value) || value.some((codePoint) =>
    !Number.isSafeInteger(codePoint) || codePoint < 0 || codePoint > 0x10FFFF ||
    (codePoint >= 0xD800 && codePoint <= 0xDFFF))) {
    fail('invalid-planned-grapheme-coverage',
      label + ' must retain the Unicode itemizer coverageCodePoints for the complete EGC');
  }
}

function validatePlan(plan) {
  requireRecord(plan, 'invalid-text-item-shaping-plan', 'TextItemShapingPlan');
  if (plan.kind !== 'TextItemShapingPlan' || plan.version !== 'text-item-shaping-plan-v3-source-map') {
    fail('invalid-text-item-shaping-plan', 'Unsupported TextItemShapingPlan kind/version');
  }
  const text = requireString(plan.text, 'invalid-text-item-shaping-plan', 'plan.text');
  requireString(plan.itemId, 'invalid-text-item-shaping-plan', 'plan.itemId');
  requireString(plan.unicodeVersion, 'invalid-text-item-shaping-plan', 'plan.unicodeVersion');
  const sourceRange = requireRecord(plan.sourceRange, 'invalid-text-item-source-range', 'plan.sourceRange');
  const sourceStart = requireInteger(sourceRange.start, 0, 'invalid-text-item-source-range', 'plan.sourceRange.start');
  const sourceEnd = requireInteger(sourceRange.end, sourceStart + 1, 'invalid-text-item-source-range', 'plan.sourceRange.end');
  if (!Array.isArray(plan.sourceSegments) || !plan.sourceSegments.length) {
    fail('invalid-text-item-source-map', 'Plan must provide explicit local-to-document sourceSegments');
  }
  let expectedLocal = 0;
  let previousSourceEnd = sourceStart;
  const normalizedSegments = plan.sourceSegments.map((segment, index) => {
    requireRecord(segment, 'invalid-text-item-source-map', 'sourceSegments[' + index + ']');
    const local = requireRecord(segment.localRange, 'invalid-text-item-source-map', 'sourceSegments[' + index + '].localRange');
    const source = requireRecord(segment.sourceRange, 'invalid-text-item-source-map', 'sourceSegments[' + index + '].sourceRange');
    const localStart = requireInteger(local.start, 0, 'invalid-text-item-source-map', 'sourceSegments[' + index + '].localRange.start');
    const localEnd = requireInteger(local.end, localStart + 1, 'invalid-text-item-source-map', 'sourceSegments[' + index + '].localRange.end');
    const absoluteStart = requireInteger(source.start, sourceStart, 'invalid-text-item-source-map', 'sourceSegments[' + index + '].sourceRange.start');
    const absoluteEnd = requireInteger(source.end, absoluteStart + 1, 'invalid-text-item-source-map', 'sourceSegments[' + index + '].sourceRange.end');
    if (localStart !== expectedLocal || localEnd > text.length ||
        localEnd - localStart !== absoluteEnd - absoluteStart ||
        absoluteStart < previousSourceEnd || absoluteEnd > sourceEnd) {
      fail('invalid-text-item-source-map',
        'sourceSegments must partition local UTF-16 text and map monotonically to non-overlapping document ranges at index ' + index);
    }
    if (segment.styleRunIndexes != null &&
        (!Array.isArray(segment.styleRunIndexes) || segment.styleRunIndexes.some((value) => !Number.isSafeInteger(value) || value < 0))) {
      fail('invalid-text-item-source-map', 'sourceSegments styleRunIndexes must be non-negative integer arrays');
    }
    expectedLocal = localEnd;
    previousSourceEnd = absoluteEnd;
    return {
      localRange: { start: localStart, end: localEnd },
      sourceRange: { start: absoluteStart, end: absoluteEnd }
    };
  });
  if (expectedLocal !== text.length) {
    fail('incomplete-text-item-source-map', 'sourceSegments do not cover the complete local TextItem text');
  }

  function mapLocalRange(localStart, localEnd) {
    if (!Number.isSafeInteger(localStart) || !Number.isSafeInteger(localEnd) ||
        localStart < 0 || localEnd <= localStart || localEnd > text.length) {
      fail('invalid-local-source-map-range', 'A local range is outside TextItem UTF-16 text');
    }
    const mapped = [];
    let cursor = localStart;
    for (const segment of normalizedSegments) {
      const start = Math.max(localStart, segment.localRange.start);
      const end = Math.min(localEnd, segment.localRange.end);
      if (end <= start) continue;
      if (start !== cursor) fail('incomplete-local-source-map', 'A local range contains an unmapped UTF-16 interval');
      const sourcePartStart = segment.sourceRange.start + (start - segment.localRange.start);
      const sourcePartEnd = sourcePartStart + (end - start);
      const previous = mapped[mapped.length - 1];
      if (previous && previous.localRange.end === start && previous.sourceRange.end === sourcePartStart) {
        previous.localRange.end = end;
        previous.sourceRange.end = sourcePartEnd;
      } else {
        mapped.push({
          localRange: { start, end },
          sourceRange: { start: sourcePartStart, end: sourcePartEnd }
        });
      }
      cursor = end;
    }
    if (cursor !== localEnd) fail('incomplete-local-source-map', 'A local range is not fully mapped to document source');
    return mapped;
  }

  function validateSourceRanges(actual, expected, label) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      fail('source-map-projection-mismatch', label + ' sourceRanges do not match the canonical source map');
    }
    for (let index = 0; index < expected.length; index++) {
      const item = actual[index];
      if (!item || !item.localRange || !item.sourceRange ||
          item.localRange.start !== expected[index].localRange.start ||
          item.localRange.end !== expected[index].localRange.end ||
          item.sourceRange.start !== expected[index].sourceRange.start ||
          item.sourceRange.end !== expected[index].sourceRange.end) {
        fail('source-map-projection-mismatch', label + ' sourceRanges differ from sourceSegments at index ' + index);
      }
    }
  }

  if (!Array.isArray(plan.scriptRuns) || !Array.isArray(plan.sourceRuns) ||
      !Array.isArray(plan.nonShapingRuns) || !Array.isArray(plan.graphemes)) {
    fail('invalid-text-item-shaping-plan', 'Plan must provide ScriptRuns, graphemes and lossless source projections');
  }
  if (plan.graphemes.length === 0) fail('invalid-plan-graphemes', 'Plan must preserve the complete canonical EGC sequence');
  let graphemeLocalExpected = 0;
  const shapeableGraphemes = new Set();
  for (let index = 0; index < plan.graphemes.length; index++) {
    const grapheme = plan.graphemes[index];
    requireRecord(grapheme, 'invalid-plan-grapheme', 'plan.graphemes[' + index + ']');
    validateCoverageCodePoints(grapheme.coverageCodePoints, 'plan.graphemes[' + index + '].coverageCodePoints');
    const local = requireRecord(grapheme.localRange, 'invalid-plan-grapheme', 'grapheme.localRange');
    const localStart = requireInteger(local.start, 0, 'invalid-plan-grapheme', 'grapheme.localRange.start');
    const localEnd = requireInteger(local.end, localStart + 1, 'invalid-plan-grapheme', 'grapheme.localRange.end');
    const mapped = mapLocalRange(localStart, localEnd);
    if (localStart !== graphemeLocalExpected || localEnd > text.length ||
        localEnd - localStart !== grapheme.text.length || text.slice(localStart, localEnd) !== grapheme.text ||
        mapped.length !== 1 || grapheme.start !== mapped[0].sourceRange.start ||
        grapheme.end !== mapped[0].sourceRange.end ||
        typeof grapheme.shapeable !== 'boolean') {
      fail('invalid-plan-grapheme-source-map',
        'Plan graphemes must be exact local EGCs with one matching contiguous document source range at index ' + index);
    }
    if (grapheme.shapeable) shapeableGraphemes.add(localStart);
    graphemeLocalExpected = localEnd;
  }
  if (graphemeLocalExpected !== text.length) fail('incomplete-plan-graphemes', 'Plan graphemes do not cover TextItem.text');

  let sourceExpected = 0;
  const shapeSourceRuns = [];
  const projectedNonShaping = [];
  for (let index = 0; index < plan.sourceRuns.length; index++) {
    const run = plan.sourceRuns[index];
    requireRecord(run, 'invalid-plan-source-run', 'plan.sourceRuns[' + index + ']');
    const start = requireInteger(run.start, 0, 'invalid-plan-source-run', 'sourceRun.start');
    const end = requireInteger(run.end, start + 1, 'invalid-plan-source-run', 'sourceRun.end');
    if (start !== sourceExpected || end > text.length || run.text !== text.slice(start, end)) {
      fail('invalid-plan-source-partition', 'sourceRuns must form an exact local UTF-16 partition at index ' + index);
    }
    validateSourceRanges(run.sourceRanges, mapLocalRange(start, end), 'sourceRuns[' + index + ']');
    if (run.kind === 'shape') {
      if (!/^[A-Za-z]{4}$/.test(run.script || '') || !['ltr', 'rtl'].includes(run.direction) ||
          !Number.isSafeInteger(run.bidiLevel) || run.bidiLevel < 0 ||
          ((run.bidiLevel % 2 === 1) !== (run.direction === 'rtl'))) {
        fail('invalid-plan-source-shape-run', 'Shape source run has invalid Script/direction/Bidi metadata');
      }
      shapeSourceRuns.push(run);
    } else {
      if (!['bidi-control', 'non-shaping-bidi-mixed', 'unresolved'].includes(run.kind)) {
        fail('invalid-plan-source-run-kind', 'Unknown source run kind: ' + run.kind);
      }
      projectedNonShaping.push(run);
    }
    sourceExpected = end;
  }
  if (sourceExpected !== text.length) fail('incomplete-plan-source-coverage', 'sourceRuns do not cover the complete local TextItem text');
  if (projectedNonShaping.length !== plan.nonShapingRuns.length) {
    fail('non-shaping-run-projection-mismatch', 'nonShapingRuns must be the non-shape projection of sourceRuns');
  }
  for (let index = 0; index < projectedNonShaping.length; index++) {
    const expected = projectedNonShaping[index];
    const actual = plan.nonShapingRuns[index];
    if (!actual || actual.kind !== expected.kind || actual.start !== expected.start ||
        actual.end !== expected.end || actual.text !== expected.text) {
      fail('non-shaping-run-projection-mismatch', 'nonShapingRuns differ from sourceRuns at index ' + index);
    }
    validateSourceRanges(actual.sourceRanges, expected.sourceRanges, 'nonShapingRuns[' + index + ']');
  }

  let previousLocalEnd = 0;
  let previousScriptSourceEnd = sourceStart;
  const shapedGraphemeStarts = new Set();
  for (let index = 0; index < plan.scriptRuns.length; index++) {
    const run = plan.scriptRuns[index];
    requireRecord(run, 'invalid-planned-script-run', 'plan.scriptRuns[' + index + ']');
    requireString(run.id, 'invalid-planned-script-run', 'run.id');
    const local = requireRecord(run.localRange, 'invalid-planned-script-run', 'run.localRange');
    const localStart = requireInteger(local.start, 0, 'invalid-planned-script-run', 'run.localRange.start');
    const localEnd = requireInteger(local.end, localStart + 1, 'invalid-planned-script-run', 'run.localRange.end');
    const mapped = mapLocalRange(localStart, localEnd);
    const range = requireRecord(run.sourceRange, 'invalid-planned-script-run', 'run.sourceRange');
    const start = requireInteger(range.start, sourceStart, 'invalid-planned-script-run', 'run.sourceRange.start');
    const end = requireInteger(range.end, start + 1, 'invalid-planned-script-run', 'run.sourceRange.end');
    if (localStart < previousLocalEnd || localEnd > text.length || end - start !== localEnd - localStart ||
        run.text !== text.slice(localStart, localEnd) || mapped.length !== 1 ||
        mapped[0].sourceRange.start !== start || mapped[0].sourceRange.end !== end ||
        start < previousScriptSourceEnd) {
      fail('invalid-planned-script-run-range',
        'Planned ScriptRuns must be non-overlapping local ranges with one length-preserving contiguous source range at index ' + index);
    }
    if ((run.bot !== true && run.bot !== false) || (run.eot !== true && run.eot !== false) ||
        run.bot !== (localStart === 0) || run.eot !== (localEnd === text.length)) {
      fail('invalid-planned-run-boundary-flags', 'BOT/EOT must describe actual local TextItem boundaries at ScriptRun ' + index);
    }
    if (!shapeSourceRuns.some((sourceRun) =>
        sourceRun.start <= localStart && sourceRun.end >= localEnd &&
        sourceRun.script === run.script && sourceRun.direction === run.direction &&
        sourceRun.bidiLevel === run.bidiLevel)) {
      fail('planned-run-not-in-itemizer-shape-source',
        'Planned ScriptRun does not derive from a matching canonical itemizer shape source run at index ' + index);
    }
    if (!Array.isArray(run.graphemes) || !run.graphemes.length) {
      fail('invalid-planned-run-graphemes', 'Every shaping run must contain its canonical EGC slice');
    }
    let graphemeLocal = localStart;
    let sourceGraphemeEnd = start;
    for (let gi = 0; gi < run.graphemes.length; gi++) {
      const grapheme = run.graphemes[gi];
      requireRecord(grapheme, 'invalid-planned-run-grapheme', 'run.graphemes[' + gi + ']');
      validateCoverageCodePoints(grapheme.coverageCodePoints, 'run.graphemes[' + gi + '].coverageCodePoints');
      const localRange = requireRecord(grapheme.localRange, 'invalid-planned-run-grapheme', 'grapheme.localRange');
      const gs = requireInteger(localRange.start, localStart, 'invalid-planned-run-grapheme', 'grapheme.localRange.start');
      const ge = requireInteger(localRange.end, gs + 1, 'invalid-planned-run-grapheme', 'grapheme.localRange.end');
      const gMapped = mapLocalRange(gs, ge);
      if (gs !== graphemeLocal || ge > localEnd || ge - gs !== grapheme.text.length ||
          run.text.slice(gs - localStart, ge - localStart) !== grapheme.text ||
          gMapped.length !== 1 || grapheme.start !== gMapped[0].sourceRange.start ||
          grapheme.end !== gMapped[0].sourceRange.end || grapheme.start !== sourceGraphemeEnd) {
        fail('invalid-planned-run-graphemes',
          'ScriptRun EGCs must form a local partition with matching contiguous source coordinates and coverage metadata at index ' + gi);
      }
      if (!shapeableGraphemes.has(gs) || shapedGraphemeStarts.has(gs)) {
        fail('planned-script-run-grapheme-coverage-mismatch', 'ScriptRuns contain a non-shapeable or duplicate EGC');
      }
      shapedGraphemeStarts.add(gs);
      graphemeLocal = ge;
      sourceGraphemeEnd = grapheme.end;
    }
    if (graphemeLocal !== localEnd || sourceGraphemeEnd !== end) {
      fail('incomplete-planned-run-graphemes', 'ScriptRun EGCs do not cover the complete local and document source ranges');
    }
    requireRecord(run.font, 'invalid-planned-font', 'run.font');
    requireString(run.font.fontId, 'invalid-planned-font', 'run.font.fontId');
    if (!/^[0-9a-f]{64}$/i.test(run.font.sourceHash || '')) {
      fail('invalid-planned-font-hash', 'run.font.sourceHash must be a full SHA-256');
    }
    requireInteger(run.font.faceIndex, 0, 'invalid-planned-font', 'run.font.faceIndex');
    requireInteger(run.font.unitsPerEm, 1, 'invalid-planned-font', 'run.font.unitsPerEm');
    if (!Array.isArray(run.font.variationAxes) || !Array.isArray(run.features)) {
      fail('invalid-planned-font-policy', 'Variation axes and OpenType features must be explicit arrays');
    }
    if (!/^[A-Za-z]{4}$/.test(run.script || '') ||
        !['ltr', 'rtl'].includes(run.direction) ||
        !Number.isSafeInteger(run.bidiLevel) || run.bidiLevel < 0 ||
        ((run.bidiLevel % 2 === 1) !== (run.direction === 'rtl'))) {
      fail('invalid-planned-shaping-context', 'Script/direction/Bidi-level policy is invalid');
    }
    requireString(run.language, 'invalid-planned-shaping-context', 'run.language');
    previousLocalEnd = localEnd;
    previousScriptSourceEnd = end;
  }
  for (const start of shapeableGraphemes) {
    if (!shapedGraphemeStarts.has(start)) {
      fail('planned-script-run-grapheme-coverage-mismatch', 'A shapeable EGC is missing from all planned ScriptRuns');
    }
  }
  return { text, sourceRange, sourceStart, sourceEnd, sourceSegments: normalizedSegments };
}
function createHarfBuzzShaper(options = {}) {
  const hb = options.hb;
  const fontResolver = options.fontResolver;
  const engineVersion = options.engineVersion;
  const inkBoundsProvider = options.inkBoundsProvider || null;
  const requireInkBounds = options.requireInkBounds === true;
  if (!hb || typeof hb.shape !== 'function' || !hb.Blob || !hb.Face || !hb.Font ||
      !hb.Buffer || !hb.Feature || !hb.Variation || !hb.ClusterLevel || !hb.BufferFlag || !hb.Direction) {
    fail('harfbuzz-runtime-not-ready', 'A fully initialized HarfBuzzJS runtime is required');
  }
  if (!fontResolver || typeof fontResolver.resolveFontById !== 'function') {
    fail('font-resolver-not-ready', 'Canonical FontResolver with resolveFontById is required');
  }
  requireString(engineVersion, 'missing-harfbuzz-version', 'engineVersion');
  if (requireInkBounds && typeof inkBoundsProvider !== 'function') {
    fail('ink-bounds-provider-required', 'Exact ink bounds were requested but no validated bounds provider was supplied');
  }

  const fontCache = new Map();

  function resolveFontInstance(fontSpec) {
    const resolution = fontResolver.resolveFontById(fontSpec.fontId);
    if (!resolution || !resolution.ok || !resolution.record || !resolution.record.font) {
      fail('font-id-not-resolved', 'FontResolver cannot resolve planned fontId ' + fontSpec.fontId);
    }
    const record = resolution.record;
    if (record.sourceHash !== fontSpec.sourceHash) {
      fail('font-source-hash-mismatch', 'FontResolver content hash changed after TextItem shaping plan creation');
    }
    const bytes = record.font.bytes;
    if (!bytes || !bytes.length) {
      fail('font-bytes-integrity-failure', 'Font bytes no longer match their canonical SHA-256 identity');
    }
    // **T6.1 (01.12):** הַשׁ אחד לכל מופע בתים (ראה _fontBytesHashMemo למעלה).
    let bytesHash = _fontBytesHashMemo.get(bytes);
    if (bytesHash === undefined) {
      bytesHash = sha256Hex(bytes);
      _fontBytesHashMemo.set(bytes, bytesHash);
    }
    if (bytesHash !== fontSpec.sourceHash) {
      fail('font-bytes-integrity-failure', 'Font bytes no longer match their canonical SHA-256 identity');
    }
    if (record.unitsPerEm !== fontSpec.unitsPerEm || record.font.unitsPerEm !== fontSpec.unitsPerEm) {
      fail('font-units-per-em-mismatch', 'Planned font UPEM differs from FontResolver parsed metrics');
    }

    const cacheKey = fontSpec.variationAxes.length
      ? JSON.stringify([fontSpec.fontId, fontSpec.sourceHash, fontSpec.faceIndex, fontSpec.variationAxes])
      : fontSpec.fontId + '|' + fontSpec.sourceHash + '|' + fontSpec.faceIndex;
    const cached = fontCache.get(cacheKey);
    if (cached) return cached;

    const blob = new hb.Blob(bytes);
    const face = new hb.Face(blob, fontSpec.faceIndex);
    if (!Number.isSafeInteger(face.upem) || face.upem !== fontSpec.unitsPerEm) {
      fail('harfbuzz-face-upem-mismatch', 'HarfBuzz Face UPEM differs from FontResolver parsed UPEM');
    }
    if (typeof face.getAxisInfos !== 'function') {
      fail('harfbuzz-variation-api-missing', 'HarfBuzzJS Face.getAxisInfos is required for explicit axis validation');
    }
    const axisInfos = face.getAxisInfos();
    const variations = fontSpec.variationAxes.map((axis) => {
      const info = axisInfos && axisInfos[axis.tag];
      if (!info) fail('unsupported-font-variation-axis', 'Font ' + fontSpec.fontId + ' has no variation axis ' + axis.tag);
      if (!Number.isFinite(info.min) || !Number.isFinite(info.max) ||
          axis.value < info.min || axis.value > info.max) {
        fail('font-variation-axis-out-of-range',
          'Variation axis ' + axis.tag + ' value ' + axis.value + ' is outside [' + info.min + ',' + info.max + ']');
      }
      return new hb.Variation(axis.tag, axis.value);
    });
    const font = new hb.Font(face);
    // HarfBuzz positions are kept in font units; pixel scaling happens only at
    // the layout boundary after the line-breaker has consumed these advances.
    font.setScale(face.upem, face.upem);
    if (variations.length) font.setVariations(variations);
    const instance = {
      blob, face, font, bytes,
      sourceHash: fontSpec.sourceHash,
      faceIndex: fontSpec.faceIndex,
      upem: face.upem,
      extentsByGid: new Map(),
      // טבלה שטוחה ממופה לפי GID (0=לא נמדד, 1=קיים, 2=null) — O(1) בלי Map.get ובלי אחסון פר-מילה
      cbCap: 0,
      cbState: new Uint8Array(0),
      cbX0: new Float64Array(0),
      cbY0: new Float64Array(0),
      cbX1: new Float64Array(0),
      cbY1: new Float64Array(0),
      splitByScript: new Map()
    };
    fontCache.set(cacheKey, instance);
    return instance;
  }

  function ensureCbCapacity(instance, gid) {
    if (gid < instance.cbCap) return;
    let next = instance.cbCap || 1024;
    while (next <= gid) next *= 2;
    const st = new Uint8Array(next); st.set(instance.cbState); instance.cbState = st;
    const x0 = new Float64Array(next); x0.set(instance.cbX0); instance.cbX0 = x0;
    const y0 = new Float64Array(next); y0.set(instance.cbY0); instance.cbY0 = y0;
    const x1 = new Float64Array(next); x1.set(instance.cbX1); instance.cbX1 = x1;
    const y1 = new Float64Array(next); y1.set(instance.cbY1); instance.cbY1 = y1;
    instance.cbCap = next;
  }

  /** **B-05:** מטמון פר-גופן להכרעה האם מותר לפצל על רווח ASCII (' ') עבור כתב נתון. */
  function canSplitFor(instance, script) {
    let ok = instance.splitByScript.get(script);
    if (ok === undefined) {
      ok = canSplitRunOnSpace(instance.bytes, script);
      instance.splitByScript.set(script, ok);
    }
    return ok;
  }

  /** **T6.1 (01.12) + B-05:** controlBounds ממוזכר לכל (גופן, GID) במערכים שטוחים לפי GID. */
  function controlBoundsForGid(instance, gid) {
    if (gid < instance.cbCap && instance.cbState[gid] !== 0) {
      return instance.cbState[gid] === 1;
    }
    ensureCbCapacity(instance, gid);
    const bounds = normalizeExtents(instance.font.glyphExtents(gid), gid);
    if (bounds != null) {
      instance.cbState[gid] = 1;
      instance.cbX0[gid] = bounds.xMin;
      instance.cbY0[gid] = bounds.yMin;
      instance.cbX1[gid] = bounds.xMax;
      instance.cbY1[gid] = bounds.yMax;
      return true;
    }
    instance.cbState[gid] = 2;
    return false;
  }

  // **T6.1 (01.12):** Buffer משומש בין ריצות — reset() לפני כל שימוש מחזיר
  // אותו למצב ההִתחלה; כל מאפייני הקלט (כיוון/כתב/שפה/רמת-cluster/דגלים)
  // נקבעים מחדש בכל קריאה, כך שמצב הקלט ל-hb.shape זהה ליצירת Buffer
  // חדש (‎~50 אלף הקצאות wasm נחסכות). דטרמיניזם נשמר — אומת ב-hash
  // זהה לפני/אחרי על very_long (סוללת T-04).
  let _reusableBuffer = null;

  // **B-05:** מטמון עיצוב ברמת המילה פר-shaper (פר-typeset) עם תעודת שקילות דטרמיניסטית.
  const shapeMemo = options.disableMemo === true
    ? null
    : createShapeMemo({
        seed: options.memoSeed,
        sampleRate: options.memoSampleRate,
        runSampleRate: options.memoRunSampleRate
      });

  function formatTagValues(list) {
    if (!list || !list.length) return '';
    let s = list[0].tag + '=' + list[0].value;
    for (let i = 1; i < list.length; i++) s += ',' + list[i].tag + '=' + list[i].value;
    return s;
  }

  function hasGraphemeStart(gStarts, gLo, gHi, target) {
    let lo = gLo;
    let hi = gHi - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const v = gStarts[mid];
      if (v === target) return true;
      if (v < target) lo = mid + 1;
      else hi = mid - 1;
    }
    return false;
  }

  function lowerBoundStarts(gStarts, target) {
    let lo = 0;
    let hi = gStarts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (gStarts[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  // מערכי טיוטה משותפים לפיצול ריצה — מתאפסים מיד אחרי ההרכבה כדי לא להחזיק מצביעים ב-GC
  const _pieceLo = [];
  const _pieceHi = [];
  const _pieceStart = [];
  const _pieceText = [];
  const _pieceHits = [];

  /**
   * עיצוב HarfBuzz חי של פרוסת טקסט [gLo, gHi) (מילה או ריצה שלמה) ביחידות הגופן,
   * עם clusters יחסיים לתחילת הפרוסה (`sliceStart`) כדי לאפשר אחסון ושימוש-חוזר
   * בלתי-תלוי במיקום ובגודל גופן. משמר את כל בדיקות השלמות וקודי הכשל המקוריים.
   */
  function shapeSliceFresh(instance, sliceText, sliceStart, gStarts, gEnds, gLo, gHi, direction, script, language, bot, eot, featuresSpec, upem) {
    const inputCodepoints = [];
    const inputAbsClusters = [];
    let offset = 0;
    let gi = gLo;
    while (offset < sliceText.length) {
      const absoluteOffset = sliceStart + offset;
      while (gi + 1 < gHi && absoluteOffset >= gEnds[gi]) gi++;
      const codePoint = sliceText.codePointAt(offset);
      if (codePoint >= 0xD800 && codePoint <= 0xDFFF) {
        fail('invalid-plan-utf16', 'TextItemShapingPlan contains an unpaired surrogate in a shaping run');
      }
      const absCluster = gStarts[gi];
      if (absCluster > MAX_HARFBUZZ_CLUSTER) {
        fail('harfbuzz-cluster-domain-overflow', 'Document UTF-16 offset exceeds HarfBuzz uint32 cluster domain');
      }
      inputCodepoints.push(codePoint);
      inputAbsClusters.push(absCluster);
      offset += codePoint > 0xFFFF ? 2 : 1;
    }
    if (!inputCodepoints.length || inputAbsClusters[0] !== sliceStart) {
      fail('invalid-plan-codepoint-map', 'Shaping run does not begin with its first canonical grapheme cluster');
    }

    // **T6.1 (01.12):** שימוש-חוזר רק כש-reset() קיים ב-runtime.
    if (_reusableBuffer && typeof _reusableBuffer.reset === 'function') {
      _reusableBuffer.reset();
    } else {
      _reusableBuffer = new hb.Buffer();
    }
    const buffer = _reusableBuffer;
    for (let i = 0; i < inputCodepoints.length; i++) buffer.add(inputCodepoints[i], inputAbsClusters[i]);
    const isRtl = direction === 'rtl';
    buffer.setDirection(isRtl ? hb.Direction.RTL : hb.Direction.LTR);
    buffer.setScript(script);
    buffer.setLanguage(language);
    buffer.setClusterLevel(hb.ClusterLevel.MONOTONE_CHARACTERS);
    let flags = hb.BufferFlag.DEFAULT;
    if (bot) flags |= hb.BufferFlag.BOT;
    if (eot) flags |= hb.BufferFlag.EOT;
    buffer.setFlags(flags);

    const hbFeatures = featuresSpec.map((feature) => new hb.Feature(feature.tag, feature.value));
    hb.shape(instance.font, buffer, hbFeatures);
    const infos = buffer.getGlyphInfos();
    const positions = buffer.getGlyphPositions();
    if (!Array.isArray(infos) || !Array.isArray(positions) || !infos.length || infos.length !== positions.length) {
      fail('invalid-harfbuzz-output', 'HarfBuzz returned an empty or inconsistent glyph/position sequence');
    }

    const n = infos.length;
    const relCl = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const absCl = Number(infos[i].cluster);
      if (!Number.isSafeInteger(absCl) || absCl < sliceStart || !hasGraphemeStart(gStarts, gLo, gHi, absCl)) {
        fail('invalid-output-cluster', 'HarfBuzz output cluster is not a canonical EGC start: ' + absCl);
      }
      relCl[i] = absCl - sliceStart;
    }
    for (let i = 1; i < n; i++) {
      const monotone = isRtl ? relCl[i] <= relCl[i - 1] : relCl[i] >= relCl[i - 1];
      if (!monotone) fail('non-monotone-glyph-clusters', 'HarfBuzz output clusters violate MONOTONE_CHARACTERS');
    }
    const minRelCl = isRtl ? relCl[n - 1] : relCl[0];
    if (minRelCl !== 0) {
      fail('incomplete-shaped-source-prefix',
        'HarfBuzz emitted no cluster for the beginning of the shaping run; source mapping cannot be inferred safely');
    }

    let maxGid = 0;
    let allIntPos = true;
    let hasYA = false, hasXO = false, hasYO = false, hasFl = false;
    const tmpGids = new Array(n);
    const tmpXA = new Array(n);
    const tmpYA = new Array(n);
    const tmpXO = new Array(n);
    const tmpYO = new Array(n);
    const tmpFl = new Array(n);
    for (let i = 0; i < n; i++) {
      const info = infos[i];
      const pos = positions[i];
      const gid = requireInteger(Number(info.codepoint), 1, 'missing-glyph-coverage', 'HarfBuzz GID (.notdef is not valid coverage)');
      const xa = requireFinite(Number(pos.xAdvance), 'invalid-harfbuzz-position', 'xAdvance');
      const ya = requireFinite(Number(pos.yAdvance), 'invalid-harfbuzz-position', 'yAdvance');
      const xo = requireFinite(Number(pos.xOffset), 'invalid-harfbuzz-position', 'xOffset');
      const yo = requireFinite(Number(pos.yOffset), 'invalid-harfbuzz-position', 'yOffset');
      const fl = requireInteger(Number(info.flags || 0), 0, 'invalid-harfbuzz-glyph-flags', 'glyph flags');
      if (gid > maxGid) maxGid = gid;
      if (ya !== 0) hasYA = true;
      if (xo !== 0) hasXO = true;
      if (yo !== 0) hasYO = true;
      if (fl !== 0) hasFl = true;
      if (allIntPos && ((xa | 0) !== xa || (ya | 0) !== ya || (xo | 0) !== xo || (yo | 0) !== yo)) {
        allIntPos = false;
      }
      tmpGids[i] = gid;
      tmpXA[i] = xa;
      tmpYA[i] = ya;
      tmpXO[i] = xo;
      tmpYO[i] = yo;
      tmpFl[i] = fl;
      // חימום מטמון controlBounds שטוח לפי GID פעם אחת (ללא שמירת מערכי cb במטמון המילים)
      controlBoundsForGid(instance, gid);
    }

    const gids = maxGid <= 0xFFFF ? new Uint16Array(n) : new Uint32Array(n);
    const PosArr = allIntPos ? Int32Array : Float64Array;
    const adv = new PosArr(n);
    const yAdv = hasYA ? new PosArr(n) : null;
    const dx = hasXO ? new PosArr(n) : null;
    const dy = hasYO ? new PosArr(n) : null;
    const outFlags = hasFl ? new Int32Array(n) : null;
    for (let i = 0; i < n; i++) {
      gids[i] = tmpGids[i];
      adv[i] = tmpXA[i];
      if (hasYA) yAdv[i] = tmpYA[i];
      if (hasXO) dx[i] = tmpXO[i];
      if (hasYO) dy[i] = tmpYO[i];
      if (hasFl) outFlags[i] = tmpFl[i];
    }
    return { gids, adv, yAdv, dx, dy, flags: outFlags, cl: relCl, upem };
  }

  function fillInkBounds(instance, planRun, outGids, ibValid, ibXMin, ibYMin, ibXMax, ibYMax) {
    const n = outGids.length;
    for (let index = 0; index < n; index++) {
      const gid = outGids[index];
      const inkBounds = inkBoundsProvider({
        font: instance.font, face: instance.face, fontId: planRun.font.fontId,
        sourceHash: planRun.font.sourceHash, faceIndex: planRun.font.faceIndex,
        variationAxes: planRun.font.variationAxes, gid
      });
      if (requireInkBounds && inkBounds == null) {
        fail('ink-bounds-unavailable',
          'A required tight ink-bounds provider returned no bounds for font ' + planRun.font.fontId + ', GID ' + gid);
      }
      if (inkBounds != null) {
        ibValid[index] = 1;
        ibXMin[index] = inkBounds.xMin;
        ibYMin[index] = inkBounds.yMin;
        ibXMax[index] = inkBounds.xMax;
        ibYMax[index] = inkBounds.yMax;
      }
    }
  }

  function shapeRun(planRun, plan) {
    const instance = resolveFontInstance(planRun.font);
    // **T6.1 phase-2 + B-05:** הגרפמות מועברות כ-SoA (gStarts/gEnds/gTexts);
    // מילות הריצה נשלפות מ-shapeMemo ביחידות הגופן ומורכבות ישירות ל-SoA
    // של createShapedRunFromTyped.
    let gStarts, gEnds, gTexts, graphemeCount;
    if (planRun._typedGraphemes) {
      gStarts = planRun._typedGraphemes.gStarts;
      gEnds = planRun._typedGraphemes.gEnds;
      gTexts = planRun._typedGraphemes.gTexts;
      graphemeCount = gStarts.length;
    } else {
      graphemeCount = planRun.graphemes.length;
      gStarts = new Int32Array(graphemeCount);
      gEnds = new Int32Array(graphemeCount);
      gTexts = new Array(graphemeCount);
      for (let gi = 0; gi < graphemeCount; gi++) {
        const grapheme = planRun.graphemes[gi];
        gStarts[gi] = grapheme.start;
        gEnds[gi] = grapheme.end;
        gTexts[gi] = grapheme.text;
      }
    }

    const runStart = planRun.sourceRange.start;
    const isRtl = planRun.direction === 'rtl';
    const upem = planRun.font.unitsPerEm;
    const featStr = formatTagValues(planRun.features);
    const varStr = formatTagValues(planRun.font.variationAxes);

    // **B-05:** פיצול על רווח ASCII (' ') מותר רק כשטבלאות הגופן לכתב הפעיל
    // נקיות מאינטראקציה סביב גליף הרווח (canSplitFor). אחרת מעצבים וממזכרים
    // את הריצה כיחידה שלמה (שומר קרנינג סביב רווח, כגון Sgula-Regular).
    const allowSplit = shapeMemo !== null &&
      graphemeCount > 1 &&
      planRun.text.indexOf(' ') !== -1 &&
      canSplitFor(instance, planRun.script);

    let outGids, outClustersArr, outXAdv, outYAdv, outXOff, outYOff, outFlags;
    let cbValid, cbXMin, cbYMin, cbXMax, cbYMax;

    if (allowSplit) {
      // פיצול בגבולות גרפמה מדויקים של רווח ASCII יחיד (' ') על מערכי טיוטה משותפים
      _pieceLo.length = 0;
      _pieceHi.length = 0;
      _pieceStart.length = 0;
      _pieceText.length = 0;
      _pieceHits.length = 0;
      const runText = planRun.text;
      let i = 0;
      while (i < graphemeCount) {
        if (gTexts[i] === ' ') {
          _pieceLo.push(i);
          _pieceHi.push(i + 1);
          _pieceStart.push(gStarts[i]);
          _pieceText.push(' ');
          i++;
        } else {
          const lo = i;
          while (i < graphemeCount && gTexts[i] !== ' ') i++;
          const st = gStarts[lo];
          const en = gEnds[i - 1];
          _pieceLo.push(lo);
          _pieceHi.push(i);
          _pieceStart.push(st);
          _pieceText.push(runText.slice(st - runStart, en - runStart));
        }
      }

      const m = _pieceLo.length;
      if (m > 1) {
        const fontHash = planRun.font.sourceHash;
        const faceIndex = planRun.font.faceIndex;
        const dir = planRun.direction;
        const script = planRun.script;
        const lang = planRun.language;
        const verifier = shapeMemo.verifier;
        // דליים לפי הקשר נשלפים פעם אחת לריצה — אפס חיבורי מחרוזות ואפס הקצאות לכל מילה
        const midBucket = shapeMemo.getBucket(fontHash, faceIndex, varStr, featStr, dir, script, lang, '--');
        const firstBucket = planRun.bot
          ? shapeMemo.getBucket(fontHash, faceIndex, varStr, featStr, dir, script, lang, 'B-')
          : midBucket;
        const lastBucket = planRun.eot
          ? shapeMemo.getBucket(fontHash, faceIndex, varStr, featStr, dir, script, lang, '-E')
          : midBucket;
        let midSpaceHit = midBucket.get(' ');

        let totalGlyphs = 0;
        for (let k = 0; k < m; k++) {
          const isFirst = k === 0;
          const isLast = k === m - 1;
          const pText = _pieceText[k];
          let hit;
          if (!isFirst && !isLast && pText === ' ' && midSpaceHit !== undefined) {
            hit = midSpaceHit;
            shapeMemo.noteHit();
            if (verifier && verifier.sample()) {
              verifier.compare(hit, shapeSliceFresh(
                instance, pText, _pieceStart[k], gStarts, gEnds, _pieceLo[k], _pieceHi[k],
                dir, script, lang, false, false, planRun.features, upem
              ), { fontHash: fontHash.slice(0, 16), script, dir, edge: '--', text: pText });
            }
          } else {
            const bucket = isFirst ? firstBucket : (isLast ? lastBucket : midBucket);
            hit = bucket.get(pText);
            if (hit !== undefined) {
              shapeMemo.noteHit();
              if (verifier && verifier.sample()) {
                const pBot = isFirst ? planRun.bot : false;
                const pEot = isLast ? planRun.eot : false;
                verifier.compare(hit, shapeSliceFresh(
                  instance, pText, _pieceStart[k], gStarts, gEnds, _pieceLo[k], _pieceHi[k],
                  dir, script, lang, pBot, pEot, planRun.features, upem
                ), { fontHash: fontHash.slice(0, 16), script, dir, edge: (pBot ? 'B' : '-') + (pEot ? 'E' : '-'), text: pText });
              }
            } else {
              const pBot = isFirst ? planRun.bot : false;
              const pEot = isLast ? planRun.eot : false;
              hit = shapeSliceFresh(
                instance, pText, _pieceStart[k], gStarts, gEnds, _pieceLo[k], _pieceHi[k],
                dir, script, lang, pBot, pEot, planRun.features, upem
              );
              shapeMemo.noteMiss(bucket, pText, hit);
              if (bucket === midBucket && pText === ' ') midSpaceHit = hit;
            }
          }
          _pieceHits.push(hit);
          totalGlyphs += hit.gids.length;
        }

        outGids = new Int32Array(totalGlyphs);
        outClustersArr = new Int32Array(totalGlyphs);
        outXAdv = new Float64Array(totalGlyphs);
        outYAdv = new Float64Array(totalGlyphs);
        outXOff = new Float64Array(totalGlyphs);
        outYOff = new Float64Array(totalGlyphs);
        outFlags = new Int32Array(totalGlyphs);
        cbValid = new Uint8Array(totalGlyphs);
        cbXMin = new Float64Array(totalGlyphs);
        cbYMin = new Float64Array(totalGlyphs);
        cbXMax = new Float64Array(totalGlyphs);
        cbYMax = new Float64Array(totalGlyphs);

        const instCbState = instance.cbState;
        const instCbX0 = instance.cbX0;
        const instCbY0 = instance.cbY0;
        const instCbX1 = instance.cbX1;
        const instCbY1 = instance.cbY1;

        let outIdx = 0;
        for (let step = 0; step < m; step++) {
          const k = isRtl ? (m - 1 - step) : step;
          const hit = _pieceHits[k];
          const baseStart = _pieceStart[k];
          const hn = hit.gids.length;
          const hGids = hit.gids;
          const hCl = hit.cl;
          const hAdv = hit.adv;
          const hYAdv = hit.yAdv;
          const hDx = hit.dx;
          const hDy = hit.dy;
          const hFl = hit.flags;
          for (let j = 0; j < hn; j++, outIdx++) {
            const gid = hGids[j];
            outGids[outIdx] = gid;
            outClustersArr[outIdx] = baseStart + hCl[j];
            outXAdv[outIdx] = hAdv[j];
            if (hYAdv !== null) outYAdv[outIdx] = hYAdv[j];
            if (hDx !== null) outXOff[outIdx] = hDx[j];
            if (hDy !== null) outYOff[outIdx] = hDy[j];
            if (hFl !== null) outFlags[outIdx] = hFl[j];
            if (instCbState[gid] === 1) {
              cbValid[outIdx] = 1;
              cbXMin[outIdx] = instCbX0[gid];
              cbYMin[outIdx] = instCbY0[gid];
              cbXMax[outIdx] = instCbX1[gid];
              cbYMax[outIdx] = instCbY1[gid];
            }
          }
        }
        _pieceLo.length = 0;
        _pieceHi.length = 0;
        _pieceStart.length = 0;
        _pieceText.length = 0;
        _pieceHits.length = 0;
        shapeMemo.noteSplitRun();

        // **תעודת שקילות ברמת הריצה:** דגימה דטרמיניסטית משווה את ההרכבה
        // המפוצלת ישירות מול עיצוב HarfBuzz מלא (לא מפוצל) של הריצה כולה.
        if (verifier && verifier.sampleRun()) {
          const whole = shapeSliceFresh(
            instance, planRun.text, runStart, gStarts, gEnds, 0, graphemeCount,
            dir, script, lang, planRun.bot, planRun.eot, planRun.features, upem
          );
          const wn = whole.gids.length;
          const wCl = new Int32Array(wn);
          for (let j = 0; j < wn; j++) wCl[j] = runStart + whole.cl[j];
          verifier.compareRun(
            { gids: outGids, clustersArr: outClustersArr, xAdv: outXAdv, yAdv: outYAdv, xOff: outXOff, yOff: outYOff, flags: outFlags },
            { gids: whole.gids, clustersArr: wCl, xAdv: whole.adv, yAdv: whole.yAdv, xOff: whole.dx, yOff: whole.dy, flags: whole.flags },
            { fontId: planRun.font.fontId, script, dir, runId: planRun.id, pieceCount: m }
          );
        }
      } else {
        _pieceLo.length = 0;
        _pieceHi.length = 0;
        _pieceStart.length = 0;
        _pieceText.length = 0;
        _pieceHits.length = 0;
      }
    }

    if (!outGids) {
      const edge = (planRun.bot ? 'B' : '-') + (planRun.eot ? 'E' : '-');
      let hit;
      if (shapeMemo !== null) {
        const bucket = shapeMemo.getBucket(
          planRun.font.sourceHash, planRun.font.faceIndex, varStr, featStr,
          planRun.direction, planRun.script, planRun.language, edge
        );
        hit = bucket.get(planRun.text);
        if (hit !== undefined) {
          shapeMemo.noteHit();
          if (shapeMemo.verifier && shapeMemo.verifier.sample()) {
            shapeMemo.verifier.compare(hit, shapeSliceFresh(
              instance, planRun.text, runStart, gStarts, gEnds, 0, graphemeCount,
              planRun.direction, planRun.script, planRun.language,
              planRun.bot, planRun.eot, planRun.features, upem
            ), { fontHash: planRun.font.sourceHash.slice(0, 16), script: planRun.script, dir: planRun.direction, edge, text: planRun.text });
          }
        } else {
          hit = shapeSliceFresh(
            instance, planRun.text, runStart, gStarts, gEnds, 0, graphemeCount,
            planRun.direction, planRun.script, planRun.language,
            planRun.bot, planRun.eot, planRun.features, upem
          );
          shapeMemo.noteMiss(bucket, planRun.text, hit);
        }
        shapeMemo.noteWholeRun();
      } else {
        hit = shapeSliceFresh(
          instance, planRun.text, runStart, gStarts, gEnds, 0, graphemeCount,
          planRun.direction, planRun.script, planRun.language,
          planRun.bot, planRun.eot, planRun.features, upem
        );
      }

      const n = hit.gids.length;
      outGids = new Int32Array(n);
      outClustersArr = new Int32Array(n);
      outXAdv = new Float64Array(n);
      outYAdv = new Float64Array(n);
      outXOff = new Float64Array(n);
      outYOff = new Float64Array(n);
      outFlags = new Int32Array(n);
      cbValid = new Uint8Array(n);
      cbXMin = new Float64Array(n);
      cbYMin = new Float64Array(n);
      cbXMax = new Float64Array(n);
      cbYMax = new Float64Array(n);
      const hYAdv = hit.yAdv;
      const hDx = hit.dx;
      const hDy = hit.dy;
      const hFl = hit.flags;
      const instCbState = instance.cbState;
      const instCbX0 = instance.cbX0;
      const instCbY0 = instance.cbY0;
      const instCbX1 = instance.cbX1;
      const instCbY1 = instance.cbY1;
      for (let i = 0; i < n; i++) {
        const gid = hit.gids[i];
        outGids[i] = gid;
        outClustersArr[i] = runStart + hit.cl[i];
        outXAdv[i] = hit.adv[i];
        if (hYAdv !== null) outYAdv[i] = hYAdv[i];
        if (hDx !== null) outXOff[i] = hDx[i];
        if (hDy !== null) outYOff[i] = hDy[i];
        if (hFl !== null) outFlags[i] = hFl[i];
        if (instCbState[gid] === 1) {
          cbValid[i] = 1;
          cbXMin[i] = instCbX0[gid];
          cbYMin[i] = instCbY0[gid];
          cbXMax[i] = instCbX1[gid];
          cbYMax[i] = instCbY1[gid];
        }
      }
    }

    const n = outGids.length;
    let ibValid = null, ibXMin = null, ibYMin = null, ibXMax = null, ibYMax = null;
    if (typeof inkBoundsProvider === 'function') {
      ibValid = new Uint8Array(n);
      ibXMin = new Float64Array(n); ibYMin = new Float64Array(n); ibXMax = new Float64Array(n); ibYMax = new Float64Array(n);
      fillInkBounds(instance, planRun, outGids, ibValid, ibXMin, ibYMin, ibXMax, ibYMax);
    }

    const diagnostics = [];
    if (!inkBoundsProvider) {
      diagnostics.push(NO_INK_BOUNDS_DIAGNOSTIC);
    }

    return createShapedRunFromTyped({
      id: planRun.id,
      text: planRun.text,
      sourceRange: planRun.sourceRange,
      font: planRun.font,
      shaping: {
        engine: 'harfbuzz',
        engineVersion,
        unicodeVersion: plan.unicodeVersion,
        script: planRun.script,
        language: planRun.language,
        direction: planRun.direction,
        bidiLevel: planRun.bidiLevel,
        bot: planRun.bot,
        eot: planRun.eot,
        clusterLevel: 'monotone-characters',
        variationAxes: planRun.font.variationAxes,
        features: planRun.features
      },
      gStarts,
      gEnds,
      gTexts,
      gids: outGids,
      clustersArr: outClustersArr,
      xAdv: outXAdv,
      yAdv: outYAdv,
      xOff: outXOff,
      yOff: outYOff,
      flags: outFlags,
      cbValid, cbXMin, cbYMin, cbXMax, cbYMax,
      ibValid, ibXMin, ibYMin, ibXMax, ibYMax,
      diagnostics
    });
  }

  function shapeTextItemPlan(plan) {
    const validated = isCanonicalPlan(plan)
      ? { text: plan.text, sourceRange: plan.sourceRange }
      : validatePlan(plan);
    const shapedRuns = plan.scriptRuns.map((run) => shapeRun(run, plan));
    const diagnostics = (Array.isArray(plan.diagnostics) ? plan.diagnostics.slice() : [])
      .concat(...shapedRuns.map((run) => run.diagnostics));
    return deepFreeze({
      kind: 'ShapedTextItem',
      version: SHAPED_TEXT_ITEM_VERSION,
      itemId: plan.itemId,
      text: validated.text,
      sourceRange: { ...validated.sourceRange },
      sourceSegments: plan.sourceSegments,
      unicodeVersion: plan.unicodeVersion,
      sourceRuns: plan.sourceRuns,
      nonShapingRuns: plan.nonShapingRuns,
      shapedRuns,
      diagnostics
    });
  }

  /** **TYP-SHAPING-01 שלב D (29.11):** עיצוב מחדש שפת-שורה — פרוסה [start,end)
   * של ShapedRun קיים מעוצבת מחדש כהקשר שורה (BOT/EOT של השורה, לא של
   * הפריט). הפרוסה חייבת להתחיל/להסתיים בגבולות גרפמה של הריצה. מחזיר
   * ShapedRun חדש (אותו חוזה) עם id '#reshape' — הריצה המקורית אינה נפגעת. */
  function reshapeRun(run, opts = {}) {
    requireRecord(run, 'invalid-shaped-run', 'run');
    if (run.kind !== 'ShapedRun' || run.contractVersion !== SHAPED_RUN_CONTRACT_VERSION) {
      fail('invalid-shaped-run', 'reshapeRun accepts a canonical ShapedRun');
    }
    const start = requireInteger(opts.start, 0, 'invalid-reshape-range', 'opts.start');
    const end = requireInteger(opts.end, start + 1, 'invalid-reshape-range', 'opts.end');
    if (start < run.sourceRange.start || end > run.sourceRange.end) {
      fail('reshape-range-outside-run', 'Reshape range [' + start + ',' + end + ') is outside the run range');
    }
    const bot = opts.bot === true;
    const eot = opts.eot === true;
    // **T6.1 phase-2 + B-05:** חיפוש בינארי O(log N) על ה-SoA + העברת פרוסת SoA
    // ישירות ל-shapeRun בלי לבנות אובייקטי ביניים לכל גרפמה.
    const gStarts = run.gStarts;
    const gEnds = run.gEnds;
    const gTexts = run.gTexts;
    const gLo = lowerBoundStarts(gStarts, start);
    let gLast = lowerBoundStarts(gStarts, end);
    while (gLast < gStarts.length && gEnds[gLast] <= end) gLast++;
    const graphemeCount = gLast - gLo;
    if (graphemeCount <= 0 || gStarts[gLo] !== start || gEnds[gLast - 1] !== end) {
      fail('reshape-boundary-not-grapheme',
        'Reshape range [' + start + ',' + end + ') must begin and end at grapheme boundaries of the run');
    }
    const localStart = start - run.sourceRange.start;
    const localEnd = end - run.sourceRange.start;
    const sliceText = run.text.slice(localStart, localEnd);
    const reshapedId = run.id + '#reshape:' + start + '-' + end + ':' + (bot ? 'B' : '-') + (eot ? 'E' : '-');
    const fontSpec = {
      fontId: run.font.fontId, sourceHash: run.font.sourceHash,
      faceIndex: run.font.faceIndex, unitsPerEm: run.font.unitsPerEm,
      // החוזה של ShapedRun שומר את צירי הווריאציה ב-shaping (normalizeFont
      // אינו מעביר אותם מזהות הגופן) — הריצה המחודשת מקבלת אותם משם.
      variationAxes: (run.shaping.variationAxes || []).map((v) => ({ tag: v.tag, value: v.value }))
    };
    const featuresSpec = run.shaping.features.map((f) => ({ tag: f.tag, value: f.value }));

    // **B-05 נתיב מהיר ל-reshapeRun:** כאשר גופן הכתב נקי מקרנינג/הקשר סביב
    // רווח (`canSplitFor`) וגבולות הפרוסה יושבים על גבולות מילה/רווח, רק מילת
    // הקצה הראשונה (אם bot השתנה) והאחרונה (אם eot השתנה) עשויות להשתנות.
    // אם שתיהן זהות-ביטים ב-shapeMemo לגליפים שכבר קיימים ב-run, כל הגליפים של
    // הפרוסה נמצאים רצופים ב-run — שולפים subarray אפס-העתקה (ומאמתים בתעודת השקילות).
    if (shapeMemo !== null &&
        (gLo === 0 || gTexts[gLo - 1] === ' ' || gTexts[gLo] === ' ') &&
        (gLast === gStarts.length || gTexts[gLast] === ' ' || gTexts[gLast - 1] === ' ')) {
      const instance = resolveFontInstance(fontSpec);
      if (canSplitFor(instance, run.shaping.script)) {
        const featStr = formatTagValues(featuresSpec);
        const varStr = formatTagValues(fontSpec.variationAxes);
        const dir = run.shaping.direction;
        const script = run.shaping.script;
        const lang = run.shaping.language;
        const upem = fontSpec.unitsPerEm;
        const verifier = shapeMemo.verifier;

        const pieceMatchesParent = (pLo, pHi, pBot, pEot) => {
          const pStart = gStarts[pLo];
          const pEnd = gEnds[pHi - 1];
          const pText = run.text.slice(pStart - run.sourceRange.start, pEnd - run.sourceRange.start);
          const pEdge = (pBot ? 'B' : '-') + (pEot ? 'E' : '-');
          const bucket = shapeMemo.getBucket(fontSpec.sourceHash, fontSpec.faceIndex, varStr, featStr, dir, script, lang, pEdge);
          let hit = bucket.get(pText);
          if (hit !== undefined) {
            shapeMemo.noteHit();
            if (verifier && verifier.sample()) {
              verifier.compare(hit, shapeSliceFresh(
                instance, pText, pStart, gStarts, gEnds, pLo, pHi,
                dir, script, lang, pBot, pEot, featuresSpec, upem
              ), { fontHash: fontSpec.sourceHash.slice(0, 16), script, dir, edge: pEdge, text: pText });
            }
          } else {
            hit = shapeSliceFresh(
              instance, pText, pStart, gStarts, gEnds, pLo, pHi,
              dir, script, lang, pBot, pEot, featuresSpec, upem
            );
            shapeMemo.noteMiss(bucket, pText, hit);
          }
          const pr = glyphRangeLoHi(run, pStart, pEnd);
          const rLo = pr[0], rHi = pr[1];
          const hn = hit.gids.length;
          if (rHi - rLo !== hn) return false;
          const rGids = run.gids, rCl = run.clustersArr, rXA = run.xAdv, rYA = run.yAdv, rXO = run.xOff, rYO = run.yOff, rFl = run.glyphFlags;
          const hGids = hit.gids, hCl = hit.cl, hAdv = hit.adv, hYA = hit.yAdv, hXO = hit.dx, hYO = hit.dy, hFl = hit.flags;
          for (let j = 0; j < hn; j++) {
            const ri = rLo + j;
            if (rGids[ri] !== hGids[j] ||
                rCl[ri] !== pStart + hCl[j] ||
                rXA[ri] !== hAdv[j] ||
                rYA[ri] !== (hYA !== null ? hYA[j] : 0) ||
                rXO[ri] !== (hXO !== null ? hXO[j] : 0) ||
                rYO[ri] !== (hYO !== null ? hYO[j] : 0) ||
                rFl[ri] !== (hFl !== null ? hFl[j] : 0)) {
              return false;
            }
          }
          return true;
        };

        let firstHi = gTexts[gLo] === ' ' ? gLo + 1 : gLo + 1;
        if (gTexts[gLo] !== ' ') {
          while (firstHi < gLast && gTexts[firstHi] !== ' ') firstHi++;
        }
        let edgesMatch = false;
        if (firstHi === gLast) {
          // פרוסה של מילה/רווח בודד
          const oldBot = gLo === 0 ? run.shaping.bot : false;
          const oldEot = gLast === gStarts.length ? run.shaping.eot : false;
          edgesMatch = (bot === oldBot && eot === oldEot) || pieceMatchesParent(gLo, gLast, bot, eot);
        } else {
          let lastLo = gLast - 1;
          if (gTexts[lastLo] !== ' ') {
            while (lastLo > gLo && gTexts[lastLo - 1] !== ' ') lastLo--;
          }
          const oldFirstBot = gLo === 0 ? run.shaping.bot : false;
          const oldLastEot = gLast === gStarts.length ? run.shaping.eot : false;
          const firstOk = (bot === oldFirstBot) || pieceMatchesParent(gLo, firstHi, bot, false);
          if (firstOk) {
            edgesMatch = (eot === oldLastEot) || pieceMatchesParent(lastLo, gLast, false, eot);
          }
        }

        if (edgesMatch) {
          const gr = glyphRangeLoHi(run, start, end);
          const glLo = gr[0], glHi = gr[1];
          if (glHi > glLo) {
            const subGids = run.gids.subarray(glLo, glHi);
            const subCl = run.clustersArr.subarray(glLo, glHi);
            const subXA = run.xAdv.subarray(glLo, glHi);
            const subYA = run.yAdv.subarray(glLo, glHi);
            const subXO = run.xOff.subarray(glLo, glHi);
            const subYO = run.yOff.subarray(glLo, glHi);
            const subFl = run.glyphFlags.subarray(glLo, glHi);
            shapeMemo.noteSplitRun();

            if (verifier && verifier.sampleRun()) {
              const whole = shapeSliceFresh(
                instance, sliceText, start, gStarts, gEnds, gLo, gLast,
                dir, script, lang, bot, eot, featuresSpec, upem
              );
              const wn = whole.gids.length;
              const wCl = new Int32Array(wn);
              for (let j = 0; j < wn; j++) wCl[j] = start + whole.cl[j];
              verifier.compareRun(
                { gids: subGids, clustersArr: subCl, xAdv: subXA, yAdv: subYA, xOff: subXO, yOff: subYO, flags: subFl },
                { gids: whole.gids, clustersArr: wCl, xAdv: whole.adv, yAdv: whole.yAdv, xOff: whole.dx, yOff: whole.dy, flags: whole.flags },
                { fontId: fontSpec.fontId, script, dir, runId: reshapedId, fastReshape: true }
              );
            }

            const diagnostics = [];
            if (!inkBoundsProvider) diagnostics.push(NO_INK_BOUNDS_DIAGNOSTIC);
            return createShapedRunFromTyped({
              id: reshapedId,
              text: sliceText,
              sourceRange: { ...run.sourceRange, start, end },
              font: fontSpec,
              shaping: {
                engine: 'harfbuzz',
                engineVersion,
                unicodeVersion: run.shaping.unicodeVersion,
                script,
                language: lang,
                direction: dir,
                bidiLevel: run.shaping.bidiLevel,
                bot,
                eot,
                clusterLevel: 'monotone-characters',
                variationAxes: fontSpec.variationAxes,
                features: featuresSpec
              },
              gStarts: gStarts.subarray(gLo, gLast),
              gEnds: gEnds.subarray(gLo, gLast),
              gTexts: gTexts.slice(gLo, gLast),
              gids: subGids,
              clustersArr: subCl,
              xAdv: subXA,
              yAdv: subYA,
              xOff: subXO,
              yOff: subYO,
              flags: subFl,
              cbValid: run.cbValid.subarray(glLo, glHi),
              cbXMin: run.cbXMin.subarray(glLo, glHi),
              cbYMin: run.cbYMin.subarray(glLo, glHi),
              cbXMax: run.cbXMax.subarray(glLo, glHi),
              cbYMax: run.cbYMax.subarray(glLo, glHi),
              ibValid: run.ibValid ? run.ibValid.subarray(glLo, glHi) : null,
              ibXMin: run.ibXMin ? run.ibXMin.subarray(glLo, glHi) : null,
              ibYMin: run.ibYMin ? run.ibYMin.subarray(glLo, glHi) : null,
              ibXMax: run.ibXMax ? run.ibXMax.subarray(glLo, glHi) : null,
              ibYMax: run.ibYMax ? run.ibYMax.subarray(glLo, glHi) : null,
              diagnostics
            });
          }
        }
      }
    }

    const planRun = {
      id: reshapedId,
      sourceRange: { ...run.sourceRange, start, end },
      localRange: { start: localStart, end: localEnd },
      text: sliceText,
      script: run.shaping.script,
      language: run.shaping.language,
      direction: run.shaping.direction,
      bidiLevel: run.shaping.bidiLevel,
      bot,
      eot,
      _typedGraphemes: {
        gStarts: gStarts.subarray(gLo, gLast),
        gEnds: gEnds.subarray(gLo, gLast),
        gTexts: gTexts.slice(gLo, gLast)
      },
      font: fontSpec,
      features: featuresSpec
    };
    return shapeRun(planRun, {
      unicodeVersion: run.shaping.unicodeVersion,
      itemId: null
    });
  }

  function clearFontCache() {
    fontCache.clear();
  }

  function clearMemo() {
    if (shapeMemo) shapeMemo.clear();
  }

  function getMemoStats() {
    return shapeMemo ? shapeMemo.stats() : null;
  }

  return Object.freeze({
    shapeTextItemPlan,
    reshapeRun,
    clearFontCache,
    clearMemo,
    getMemoStats,
    getFontCacheSize: () => fontCache.size
  });
}

module.exports = { SHAPED_TEXT_ITEM_VERSION, createHarfBuzzShaper };
