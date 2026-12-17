// red-build/src/engine/typography/text-item-shaping-plan.js
// Paragraph-level itemization + font/style run projection, before word splitting.
'use strict';

const PLAN_VERSION = 'text-item-shaping-plan-v3-source-map';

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

function requireRange(value, label, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) fail('invalid-source-range', label + ' is invalid');
  return value;
}

function normalizeFeatures(value, script) {
  if (!Array.isArray(value)) {
    fail('missing-script-features', 'An explicit feature array (possibly []) is required for Script ' + script);
  }
  const seen = new Set();
  return value.map((feature, index) => {
    requireRecord(feature, 'invalid-open-type-feature', 'featuresByScript.' + script + '[' + index + ']');
    const tag = requireString(feature.tag, 'invalid-open-type-feature', 'feature.tag');
    if (!/^[A-Za-z0-9]{4}$/.test(tag) || seen.has(tag)) {
      fail('invalid-open-type-feature', 'OpenType feature tag must be unique and exactly four ASCII characters');
    }
    seen.add(tag);
    if (!Number.isFinite(feature.value)) {
      fail('invalid-open-type-feature', 'OpenType feature value must be finite');
    }
    return { tag, value: feature.value };
  });
}

function normalizeAxes(value, fontId) {
  if (!Array.isArray(value)) {
    fail('missing-variation-axes', 'An explicit variation-axis array (possibly []) is required for font ' + fontId);
  }
  const seen = new Set();
  return value.map((axis, index) => {
    requireRecord(axis, 'invalid-variation-axis', 'variationAxesByFontId.' + fontId + '[' + index + ']');
    const tag = requireString(axis.tag, 'invalid-variation-axis', 'variation axis tag');
    if (!/^[A-Za-z0-9]{4}$/.test(tag) || seen.has(tag) || !Number.isFinite(axis.value)) {
      fail('invalid-variation-axis', 'Variation axes require unique four-character tags and finite values');
    }
    seen.add(tag);
    return { tag, value: axis.value };
  });
}

function normalizeStyleRuns(item, text, sourceRange) {
  const input = item.payload && item.payload.runs;
  if (!Array.isArray(input) || !input.length) {
    fail('text-item-no-style-runs', 'TextItem must contain one or more inline style/font runs');
  }
  if (!isRecord(input[0])) fail('invalid-inline-style-run', 'payload.runs[0] must be a plain object');
  const firstSourceStart = input[0].sourceStart == null
    ? 0 : requireRange(input[0].sourceStart, 'run.sourceStart');
  const documentBase = sourceRange.start - firstSourceStart;
  let localCursor = 0;
  let previousSourceEnd = firstSourceStart;
  const normalized = input.map((entry, index) => {
    const run = requireRecord(entry, 'invalid-inline-style-run', 'payload.runs[' + index + ']');
    if (typeof run.text !== 'string') fail('invalid-inline-style-run-text', 'Inline style run text must be a string');
    const runText = run.text;
    if (!runText.length) fail('empty-inline-style-run', 'Empty inline style runs are not valid in a TextItem');
    const sourceStart = run.sourceStart == null
      ? previousSourceEnd : requireRange(run.sourceStart, 'run.sourceStart');
    const sourceEnd = run.sourceEnd == null
      ? sourceStart + runText.length : requireRange(run.sourceEnd, 'run.sourceEnd', 1);
    if (sourceStart < previousSourceEnd || sourceEnd - sourceStart !== runText.length ||
        text.slice(localCursor, localCursor + runText.length) !== runText) {
      fail('inline-style-source-partition',
        'Inline style runs must form an ordered local-text partition with monotone, length-preserving source ranges');
    }
    const localStart = localCursor;
    const localEnd = localStart + runText.length;
    const absoluteStart = documentBase + sourceStart;
    const absoluteEnd = documentBase + sourceEnd;
    if (absoluteStart < sourceRange.start || absoluteEnd > sourceRange.end) {
      fail('inline-style-source-outside-item',
        'Inline style source range falls outside the TextItem source envelope at run ' + index);
    }
    localCursor = localEnd;
    previousSourceEnd = sourceEnd;
    return {
      index, localStart, localEnd,
      sourceRange: { start: absoluteStart, end: absoluteEnd },
      text: runText,
      fontFamily: run.fontFamily == null ? null : requireString(run.fontFamily, 'invalid-font-family', 'fontFamily')
    };
  });
  if (localCursor !== text.length) {
    fail('inline-style-incomplete-coverage', 'Inline style runs do not cover TextItem.text');
  }
  return normalized;
}

function mapLocalRangeToSourceSegments(styleRuns, localStart, localEnd) {
  if (!Number.isSafeInteger(localStart) || !Number.isSafeInteger(localEnd) ||
      localStart < 0 || localEnd <= localStart) {
    fail('invalid-local-source-map-range', 'Local source-map range must be a non-empty UTF-16 range');
  }
  const mapped = [];
  let expectedLocal = localStart;
  for (const run of styleRuns) {
    const start = Math.max(localStart, run.localStart);
    const end = Math.min(localEnd, run.localEnd);
    if (end <= start) continue;
    if (start !== expectedLocal) {
      fail('incomplete-local-source-map', 'Inline style runs leave a local source-map gap at ' + expectedLocal);
    }
    const sourceStart = run.sourceRange.start + (start - run.localStart);
    const sourceEnd = run.sourceRange.start + (end - run.localStart);
    const previous = mapped[mapped.length - 1];
    if (previous && previous.localRange.end === start && previous.sourceRange.end === sourceStart) {
      previous.localRange.end = end;
      previous.sourceRange.end = sourceEnd;
      previous.styleRunIndexes.push(run.index);
    } else {
      mapped.push({
        localRange: { start, end },
        sourceRange: { start: sourceStart, end: sourceEnd },
        styleRunIndexes: [run.index]
      });
    }
    expectedLocal = end;
  }
  if (expectedLocal !== localEnd) {
    fail('incomplete-local-source-map', 'Inline style runs do not map the complete local range');
  }
  return mapped;
}

const EMPTY_ARR = Object.freeze([]);
const _canonicalPlans = new WeakSet();
const HEX64_RE = /^[0-9a-f]{64}$/i;
const SCRIPT4_RE = /^[A-Za-z]{4}$/;

/** **D-143:** בודק האם התוכנית נבנתה, אומתה והוקפאה ב-createTextItemShapingPlan
 * (מאפשר ל-harfbuzz-shaper לדלג על סריקת validatePlan החוזרת על 3.6M גרפמות). */
function isCanonicalPlan(plan) {
  return Boolean(plan && typeof plan === 'object' && _canonicalPlans.has(plan));
}

function variationAxesEqual(a, b) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].tag !== b[i].tag || a[i].value !== b[i].value) return false;
  }
  return true;
}

function codePointForScalarRange(text, start, end, label) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 0 || end <= start || end > text.length) {
    fail('invalid-grapheme-scalar-partition', label + ' has an invalid UTF-16 scalar range');
  }
  const c0 = text.charCodeAt(start);
  const span = end - start;
  if (c0 < 0xD800 || c0 > 0xDFFF) {
    if (span !== 1) {
      fail('invalid-grapheme-scalar-partition', label + ' does not describe exactly one Unicode scalar');
    }
    return c0;
  }
  if (c0 <= 0xDBFF && span === 2) {
    const c1 = text.charCodeAt(start + 1);
    if (c1 >= 0xDC00 && c1 <= 0xDFFF) {
      return ((c0 - 0xD800) << 10) + (c1 - 0xDC00) + 0x10000;
    }
    fail('invalid-grapheme-scalar-partition', label + ' contains an invalid or split UTF-16 scalar');
  }
  const codePoint = text.codePointAt(start);
  const expectedWidth = codePoint > 0xFFFF ? 2 : 1;
  if (span !== expectedWidth) {
    fail('invalid-grapheme-scalar-partition', label + ' does not describe exactly one Unicode scalar');
  }
  fail('invalid-grapheme-scalar-partition', label + ' contains an invalid or split UTF-16 scalar');
}

function requiredCodePointsForGrapheme(text, grapheme, graphemeIndex) {
  const scalars = grapheme.scalars;
  if (!Array.isArray(scalars) || !scalars.length) {
    fail('missing-grapheme-scalars',
      'Unicode itemizer must provide scalar-level Default_Ignorable_Code_Point data for EGC ' + graphemeIndex);
  }
  const required = [];
  let expected = grapheme.start;
  for (let scalarIndex = 0; scalarIndex < scalars.length; scalarIndex++) {
    const scalar = scalars[scalarIndex];
    if (!scalar || scalar.start !== expected || !Number.isSafeInteger(scalar.end) ||
        scalar.end <= scalar.start || scalar.end > grapheme.end ||
        typeof scalar.isDefaultIgnorable !== 'boolean') {
      fail('invalid-grapheme-scalar-partition',
        'Unicode scalar records are not an exact contiguous partition of EGC ' + graphemeIndex +
        ' at scalar ' + scalarIndex);
    }
    const codePoint = codePointForScalarRange(
      text, scalar.start, scalar.end, 'EGC ' + graphemeIndex + ' scalar ' + scalarIndex
    );
    if (scalar.isDefaultIgnorable !== true) required.push(codePoint);
    expected = scalar.end;
  }
  if (expected !== grapheme.end) {
    fail('invalid-grapheme-scalar-partition',
      'Unicode scalar records do not cover the complete EGC ' + graphemeIndex);
  }
  return required;
}

function validateItemization(text, result) {
  if (!result || result.text !== text || result.utf16Length !== text.length ||
      !Array.isArray(result.graphemes) || !Array.isArray(result.scriptRuns) ||
      !Array.isArray(result.sourceRuns) || !Array.isArray(result.nonShapingRuns)) {
    fail('invalid-itemizer-result', 'Canonical Unicode itemizer returned an incomplete or mismatched result');
  }
  const graphemes = result.graphemes;
  const gLen = graphemes.length;
  const reqCps = new Array(gLen);
  let expected = 0;
  for (let index = 0; index < gLen; index++) {
    const g = graphemes[index];
    if (!g || g.start !== expected || !Number.isSafeInteger(g.end) || g.end <= g.start ||
        g.end > text.length || typeof g.shapeable !== 'boolean' || typeof g.text !== 'string') {
      fail('invalid-grapheme-partition', 'Itemizer graphemes are not an exact contiguous UTF-16 partition at index ' + index);
    }
    const gSpan = g.end - g.start;
    if (gSpan === 1) {
      if (g.text.length !== 1 || g.text.charCodeAt(0) !== text.charCodeAt(g.start)) {
        fail('invalid-grapheme-partition', 'Itemizer graphemes are not an exact contiguous UTF-16 partition at index ' + index);
      }
    } else if (g.text !== text.slice(g.start, g.end)) {
      fail('invalid-grapheme-partition', 'Itemizer graphemes are not an exact contiguous UTF-16 partition at index ' + index);
    }
    reqCps[index] = requiredCodePointsForGrapheme(text, g, index);
    if (g.shapeable && (g.containsBidiControl || g.isBidiControl)) {
      fail('invalid-shapeable-bidi-control', 'Bidi_Control grapheme cannot be shapeable');
    }
    expected = g.end;
  }
  if (!gLen || expected !== text.length) {
    fail('incomplete-grapheme-coverage', 'Itemizer graphemes do not cover the complete TextItem');
  }
  expected = 0;
  const projectedShape = [], projectedNonShaping = [];
  for (let index = 0; index < result.sourceRuns.length; index++) {
    const run = result.sourceRuns[index];
    if (!run || run.start !== expected || !Number.isSafeInteger(run.end) ||
        run.end <= run.start || run.end > text.length || run.text !== text.slice(run.start, run.end)) {
      fail('invalid-source-partition', 'Itemizer sourceRuns are not a lossless contiguous partition at index ' + index);
    }
    if (run.kind === 'shape') projectedShape.push(run);
    else if (run.kind === 'bidi-control' || run.kind === 'non-shaping-bidi-mixed' || run.kind === 'unresolved') projectedNonShaping.push(run);
    else fail('invalid-source-run-kind', 'Itemizer returned an unknown source run kind: ' + run.kind);
    expected = run.end;
  }
  if (expected !== text.length) fail('incomplete-source-coverage', 'Itemizer sourceRuns do not cover the complete TextItem');
  if (projectedNonShaping.length !== result.nonShapingRuns.length) {
    fail('non-shaping-run-projection-mismatch', 'nonShapingRuns must be the non-shape projection of sourceRuns');
  }
  for (let i = 0; i < projectedNonShaping.length; i++) {
    const a = projectedNonShaping[i], b = result.nonShapingRuns[i];
    if (!b || a.start !== b.start || a.end !== b.end || a.kind !== b.kind || a.text !== b.text) {
      fail('non-shaping-run-projection-mismatch', 'nonShapingRuns differ from sourceRuns at index ' + i);
    }
  }
  const covered = new Uint8Array(gLen);
  let previousEnd = 0;
  for (let index = 0; index < result.scriptRuns.length; index++) {
    const r = result.scriptRuns[index];
    if (!r || !Number.isSafeInteger(r.start) || !Number.isSafeInteger(r.end) ||
       r.start < previousEnd || r.end <= r.start || r.end > text.length ||
       !SCRIPT4_RE.test(r.script || '') ||
       (r.direction !== 'ltr' && r.direction !== 'rtl') ||
       !Number.isSafeInteger(r.bidiLevel) || r.bidiLevel < 0 ||
       ((r.bidiLevel % 2 === 1) !== (r.direction === 'rtl')) ||
       !Number.isSafeInteger(r.graphemeStart) || !Number.isSafeInteger(r.graphemeEnd) ||
       r.graphemeStart < 0 || r.graphemeEnd <= r.graphemeStart || r.graphemeEnd > gLen ||
       r.text !== text.slice(r.start, r.end) ||
       graphemes[r.graphemeStart].start !== r.start ||
       graphemes[r.graphemeEnd - 1].end !== r.end) {
      fail('invalid-script-run', 'Itemizer ScriptRun has an invalid source, Script, direction or Bidi range at index ' + index);
    }
    for (let gi = r.graphemeStart; gi < r.graphemeEnd; gi++) {
      const g = graphemes[gi];
      if (!g.shapeable || g.containsBidiControl || g.isBidiControl || covered[gi] !== 0) {
        fail('non-shapeable-in-script-run', 'Non-shapeable or duplicate grapheme entered ScriptRun ' + index);
      }
      covered[gi] = 1;
    }
    previousEnd = r.end;
  }
  for (let i = 0; i < gLen; i++) {
    if (graphemes[i].shapeable !== (covered[i] === 1)) {
      fail('script-run-coverage-mismatch', 'ScriptRuns do not cover exactly the shapeable EGCs; grapheme ' + i);
    }
  }
  if (projectedShape.length !== result.scriptRuns.length) {
    fail('script-run-projection-mismatch', 'scriptRuns must be the shape projection of sourceRuns');
  }
  for (let i = 0; i < projectedShape.length; i++) {
    const a = projectedShape[i], b = result.scriptRuns[i];
    if (a.start !== b.start || a.end !== b.end || a.text !== b.text ||
       a.script !== b.script || a.direction !== b.direction || a.bidiLevel !== b.bidiLevel ||
       a.graphemeStart !== b.graphemeStart || a.graphemeEnd !== b.graphemeEnd) {
      fail('script-run-projection-mismatch', 'scriptRuns differ from sourceRuns at index ' + i);
    }
  }
  return reqCps;
}

/** **T6.1 (01.12, Q-3/D-124):** Set משותף להקפאות ברמת-על (ראה shaped-run.js)
 * — אותה סמנטיקה, בלי הקצאת Set חדש לכל תוכנית. פלט זהה-ביטים. */
const _planDeepFreezeSeen = new Set();
function deepFreeze(value, seen) {
  if (!seen) { _planDeepFreezeSeen.clear(); seen = _planDeepFreezeSeen; }
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const key of Object.keys(value)) deepFreeze(value[key], seen);
  return Object.freeze(value);
}

/** **T6.1 phase-2 (01.12, Q-3/D-128):** הקפאת מעטפת לתוכנית — המעטפת
 * עצמה והמערכים ברמה העליונה קפואים; הרשומות בתוך המערכים (גרפמות,
 * ריצות, sourceSegments) נשארות קפואות-ערך-בלבד. התוכנית היא נתון
 * חולף (נבנת, נצרכה ב-same-tick על-ידי validatePlan/shapeRun ואינה
 * נשמרת בחיים לאחר מכן); אין מוטציה בין הבנייה לצריכה (חד-חוטי,
 * סינכרוני) ושום צרכן אינו בודק הקפאה של הרשומות. חוסך את מעבר
 * ההקפאה על ~15M רשומות-גרפמה לספר (נמדד ~3.3 שנ׳ בפרופיל). הערכים,
 * הסדר וכל הפלט — זהים-ביטים. */
function freezePlanShell(value) {
  if (!value || typeof value !== 'object') return value;
  for (const key of Object.keys(value)) {
    const child = value[key];
    if (Array.isArray(child)) Object.freeze(child);
  }
  return Object.freeze(value);
}

/**
 * Build the paragraph-level shaping plan before splitTextItem.
 * No glyph metrics are generated here. The output is the deterministic,
 * source-mapped plan consumed by the initialized HarfBuzz runtime.
 */
function createTextItemShapingPlan(item, options = {}) {
  requireRecord(item, 'invalid-text-item', 'TextItem');
  if (item.kind !== 'text') fail('invalid-text-item-kind', 'Shaping plan accepts only TextItem');
  const bidiRuntime = options.bidiRuntime;
  if (!bidiRuntime || typeof bidiRuntime.resolve !== 'function' ||
      typeof bidiRuntime.itemizeScripts !== 'function') {
    fail('missing-unicode-runtime', 'Pinned Bidi/Grapheme runtime is required');
  }
  const fontResolver = options.fontResolver;
  if (!fontResolver || typeof fontResolver.resolveFontForGrapheme !== 'function') {
    fail('missing-font-resolver', 'Canonical fontResolver with whole-grapheme coverage resolution is required');
  }

  const runs = item.payload && item.payload.runs;
  let text = '';
  if (Array.isArray(runs)) {
    if (runs.length === 1) text = String(runs[0].text == null ? '' : runs[0].text);
    else text = runs.map((run) => String(run.text == null ? '' : run.text)).join('');
  }
  if (!text.length) fail('empty-text-item', 'TextItem has no shaping text');
  const source = requireRecord(item.sourceRange, 'invalid-text-item-source-range', 'TextItem.sourceRange');
  const sourceStart = requireRange(source.start, 'TextItem.sourceRange.start');
  const sourceEnd = requireRange(source.end, 'TextItem.sourceRange.end', 1);
  if (sourceEnd <= sourceStart) {
    fail('text-item-source-length-mismatch', 'TextItem sourceRange must be a non-empty document UTF-16 envelope');
  }

  const styleRuns = normalizeStyleRuns(item, text, source);
  const sourceSegments = styleRuns.map((run) => ({
    localRange: { start: run.localStart, end: run.localEnd },
    sourceRange: { ...run.sourceRange },
    styleRunIndexes: [run.index]
  }));
  const mapLocalRange = (start, end) => mapLocalRangeToSourceSegments(styleRuns, start, end);
  const direction = options.direction;
  if (direction !== 'ltr' && direction !== 'rtl') {
    fail('missing-base-direction', 'Base paragraph direction must be explicit (ltr or rtl)');
  }
  // **TYP-SHAPING-01 (Stage C, 29.11):** familyOverride — כותרות המוצר נמדדות
  // ומוצגות בגופן הרמה (S4.26; line-items wordStyleFor/familyOverridesRuns).
  // כשהאפשרות ניתנת, כל גרפמה נפענחת במשפחה זו — ה-shaping, המדידה והתצוגה
  // באותו גופן (מקור אחד; אין מדידה בגופן אחד ועיצוב באחר).
  const familyOverride = options.familyOverride == null
    ? null
    : requireString(options.familyOverride, 'invalid-family-override', 'options.familyOverride');
  const languageByScript = requireRecord(options.languageByScript, 'missing-script-languages', 'languageByScript');
  const featuresByScript = requireRecord(options.featuresByScript, 'missing-script-features', 'featuresByScript');
  const variationAxesByFontId = requireRecord(options.variationAxesByFontId, 'missing-variation-axes', 'variationAxesByFontId');
  const faceIndexByFontId = options.faceIndexByFontId == null
    ? Object.create(null)
    : requireRecord(options.faceIndexByFontId, 'invalid-face-index-map', 'faceIndexByFontId');
  const fallbacksByFamily = options.fallbacksByFamily == null
    ? Object.create(null)
    : requireRecord(options.fallbacksByFamily, 'invalid-font-fallback-map', 'fallbacksByFamily');
  const compactForShaper = options._compactForShaper === true;
  const resolved = bidiRuntime.resolve(text, direction);
  const itemization = bidiRuntime.itemizeScripts(text, resolved);
  const reqCpsByGrapheme = validateItemization(text, itemization);

  // Validate all shaping policies before resolving or opening font faces.
  // A malformed/missing language/feature policy must fail independently of
  // whether the requested font is installed in this runtime.
  const shapingConfigByScript = new Map();
  for (const scriptRun of itemization.scriptRuns) {
    if (!shapingConfigByScript.has(scriptRun.script)) {
      const language = languageByScript[scriptRun.script];
      if (typeof language !== 'string' || !language.trim()) {
        fail('missing-script-language', 'No explicit language provided for Script ' + scriptRun.script);
      }
      shapingConfigByScript.set(scriptRun.script, {
        language,
        features: normalizeFeatures(featuresByScript[scriptRun.script], scriptRun.script)
      });
    }
  }

  // **D-143:** מצביע מונוטוני O(N) מעל styleRuns למיפוי כל גרפמה ל-styleRun ולטווח מסמך
  // (מחליף styleRuns.filter + mapLocalRange × 1.8M גרפמות).
  const graphemes = itemization.graphemes;
  const gLen = graphemes.length;
  const srLen = styleRuns.length;
  const gStyleIdx = new Int32Array(gLen);
  const gAbsStart = new Int32Array(gLen);
  const gAbsEnd = new Int32Array(gLen);
  let srCursor = 0;
  for (let gi = 0; gi < gLen; gi++) {
    const g = graphemes[gi];
    while (srCursor < srLen && styleRuns[srCursor].localEnd <= g.start) srCursor++;
    const sr = srCursor < srLen ? styleRuns[srCursor] : null;
    if (sr && sr.localStart <= g.start && g.end <= sr.localEnd) {
      gStyleIdx[gi] = sr.index;
      const absS = sr.sourceRange.start + (g.start - sr.localStart);
      gAbsStart[gi] = absS;
      gAbsEnd[gi] = absS + (g.end - g.start);
    } else {
      const overlaps = styleRuns.filter((run) => run.localStart < g.end && g.start < run.localEnd);
      if (overlaps.length > 1) {
        fail('style-boundary-splits-grapheme',
          'Inline font/style boundary falls inside extended grapheme ' + gi +
          ' [' + g.start + ',' + g.end + ')');
      }
      fail('grapheme-without-font-run', 'Extended grapheme ' + gi + ' is not covered by exactly one inline style run');
    }
  }

  // Resolve each shapeable EGC independently. A font transition may occur only
  // between EGCs; no base/mark/ZWJ sequence is ever split to satisfy cmap.
  // **D-143:** מטמון פענוח גופן לגרפמה חד-סקלארית (בלי fallbacks מותאמים) — חוסך ~21M הקצאות ב-font-resolver.
  const canUseExternalCache = options._fontResolutionCache instanceof Map &&
    options.fallbacksByFamily == null && options.faceIndexByFontId == null;
  const singleCpCache = canUseExternalCache ? options._fontResolutionCache : new Map();
  const optDefaultFamily = options.defaultFamily || null;
  const resolvedGraphemeFonts = new Array(gLen);
  let hasAnyFallback = false;

  for (let graphemeIndex = 0; graphemeIndex < gLen; graphemeIndex++) {
    const grapheme = graphemes[graphemeIndex];
    if (!grapheme.shapeable) {
      resolvedGraphemeFonts[graphemeIndex] = null;
      continue;
    }
    const styleRunIndex = gStyleIdx[graphemeIndex];
    const styleRun = styleRuns[styleRunIndex];
    const requestedFamily = familyOverride || styleRun.fontFamily || optDefaultFamily;
    const configuredFallbacks = requestedFamily == null ? null : fallbacksByFamily[requestedFamily];
    if (configuredFallbacks != null && !Array.isArray(configuredFallbacks)) {
      fail('invalid-font-fallback-map', 'Fallbacks for family ' + requestedFamily + ' must be an ordered array');
    }
    const fallbacks = configuredFallbacks || EMPTY_ARR;
    const coverageCodePoints = reqCpsByGrapheme[graphemeIndex];

    let entry = null;
    let cpMap = null;
    let cacheCp = -1;
    if (coverageCodePoints.length === 1 && fallbacks.length === 0) {
      const famKey = (requestedFamily || '') + '\u0000' + (optDefaultFamily || '');
      cpMap = singleCpCache.get(famKey);
      if (!cpMap) {
        cpMap = new Map();
        singleCpCache.set(famKey, cpMap);
      }
      cacheCp = coverageCodePoints[0];
      entry = cpMap.get(cacheCp) || null;
    }

    if (entry === null) {
      const resolution = fontResolver.resolveFontForGrapheme(requestedFamily, coverageCodePoints, {
        defaultFamily: optDefaultFamily,
        fallbacks
      });
      if (!resolution.ok || !resolution.record || !resolution.record.font ||
          !resolution.record.font.bytes || !resolution.record.font.bytes.length) {
        if (cpMap !== null) {
          cpMap.set(cacheCp, { ok: false, message: resolution.message || 'font bytes are unavailable' });
        }
        fail('font-unavailable-for-grapheme',
          'No registered font covers every required scalar in EGC ' + graphemeIndex +
          ' [' + gAbsStart[graphemeIndex] + ',' + gAbsEnd[graphemeIndex] + '): ' +
          (resolution.message || 'font bytes are unavailable'));
      }
      const fontId = requireString(resolution.fontId, 'invalid-resolved-font', 'resolved fontId');
      const sourceHash = requireString(resolution.record.sourceHash, 'missing-font-source-hash', 'resolved font SHA-256');
      if (!HEX64_RE.test(sourceHash)) {
        fail('invalid-font-source-hash', 'Resolved font sourceHash must be a 64-character SHA-256');
      }
      const unitsPerEm = requireRange(resolution.record.unitsPerEm, 'resolved font unitsPerEm', 1);
      if (resolution.record.font.unitsPerEm !== unitsPerEm) {
        fail('font-units-per-em-mismatch', 'FontResolver record and parsed font UPEM disagree for ' + fontId);
      }
      const variationAxes = normalizeAxes(variationAxesByFontId[fontId], fontId);
      const faceIndex = faceIndexByFontId[fontId] == null
        ? 0 : requireRange(faceIndexByFontId[fontId], 'faceIndexByFontId.' + fontId);
      entry = {
        ok: true,
        requestedFamily,
        fontId,
        sourceHash: sourceHash.toLowerCase(),
        faceIndex,
        unitsPerEm,
        variationAxes,
        fallbackUsed: resolution.fallbackUsed === true,
        fallbackChain: resolution.fallbackChain || EMPTY_ARR,
        diagnostics: resolution.diagnostics || EMPTY_ARR
      };
      if (cpMap !== null) cpMap.set(cacheCp, entry);
    } else if (!entry.ok) {
      fail('font-unavailable-for-grapheme',
        'No registered font covers every required scalar in EGC ' + graphemeIndex +
        ' [' + gAbsStart[graphemeIndex] + ',' + gAbsEnd[graphemeIndex] + '): ' + entry.message);
    }

    if (entry.fallbackUsed) hasAnyFallback = true;
    resolvedGraphemeFonts[graphemeIndex] = entry;
  }

  // **F-08 (קריסת «mixes shaped fonts», 02.12 — אושר בידי המשתמש):** גרפמה ניטרלית
  // (Common/Inherited בלבד — ספרה, פיסוק, סמל) נפתרה בגופן המבוקש גם כשאותיות המילה
  // סביבה נפתרו בגופן נפילה (לטיני בגוף עברי). מילה כמו www.site.co.il או abc1 קיבלה
  // שני גופנים בתוך פרגמנט אחד ⇒ shaped-fragment-font-mixed ⇒ העימוד כולו נכשל.
  // התיקון (כמו בדפדפנים, UAX #24 §5.1 — עדיפות לכתב שקודם): בתוך מילה (רצף בלי
  // רווח), גרפמה ניטרלית מקבלת את גופן הגרפמה החזקה הקרובה משמאל לוגית (אחרת —
  // מימין), אם אותו גופן מכסה אותה במלואה ושתיהן באותה ריצת סגנון. רץ רק כשיש
  // נפילת גופן כלשהי בפריט — טקסט בלי נפילה (כל הקורפוסים) לא נוגע בקוד הזה כלל.
  if (hasAnyFallback) {
    const isStrong = (g) => g.shapeable === true && Array.isArray(g.primaryScripts) && g.primaryScripts.length > 0;
    const coversAll = (fontId, codePoints) => {
      if (typeof fontResolver.resolveFontById !== 'function') return false;
      const r = fontResolver.resolveFontById(fontId);
      const rec = r && r.ok ? r.record : null;
      const cmap = rec && rec.font ? rec.font.charToGlyph : null;
      if (!cmap || typeof cmap.get !== 'function') return false;
      for (let k = 0; k < codePoints.length; k++) {
        const gid = cmap.get(codePoints[k]);
        if (!Number.isSafeInteger(gid) || gid <= 0 || gid >= rec.numGlyphs) return false;
      }
      return true;
    };
    const unifyWord = (a, b) => {
      let mixed = false;
      for (let k = a + 1; k < b && !mixed; k++) {
        if (resolvedGraphemeFonts[k].fontId !== resolvedGraphemeFonts[a].fontId) mixed = true;
      }
      if (!mixed) return;
      const nextStrong = new Int32Array(b - a);
      let nxt = -1;
      for (let k = b - 1; k >= a; k--) { nextStrong[k - a] = nxt; if (isStrong(graphemes[k])) nxt = k; }
      let prevStrong = -1;
      for (let k = a; k < b; k++) {
        if (isStrong(graphemes[k])) { prevStrong = k; continue; }
        const j = prevStrong >= 0 ? prevStrong : nextStrong[k - a];
        if (j < 0 || gStyleIdx[j] !== gStyleIdx[k]) continue;
        const target = resolvedGraphemeFonts[j];
        if (target.fontId === resolvedGraphemeFonts[k].fontId) continue;
        if (!coversAll(target.fontId, reqCpsByGrapheme[k])) continue;
        resolvedGraphemeFonts[k] = target;
      }
    };
    let wordStart = 0;
    for (let gi = 0; gi <= gLen; gi++) {
      const boundary = gi === gLen || !resolvedGraphemeFonts[gi] || /\s/.test(graphemes[gi].text);
      if (!boundary) continue;
      if (gi - wordStart > 1) unifyWord(wordStart, gi);
      wordStart = gi + 1;
    }
  }

  const plannedRuns = [];
  for (let scriptRunIndex = 0; scriptRunIndex < itemization.scriptRuns.length; scriptRunIndex++) {
    const scriptRun = itemization.scriptRuns[scriptRunIndex];
    const shapingConfig = shapingConfigByScript.get(scriptRun.script);
    const language = shapingConfig.language;
    const features = shapingConfig.features;
    let group = null;
    const flush = () => {
      if (!group) return;
      const gStart = group.graphemeStart;
      const gEnd = group.graphemeEnd;
      const localStart = graphemes[gStart].start;
      const localEnd = graphemes[gEnd - 1].end;
      const absoluteStart = gAbsStart[gStart];
      const absoluteEnd = gAbsEnd[gEnd - 1];
      const runLen = gEnd - gStart;
      const runObj = {
        id: item.id + '#shape:' + absoluteStart + '-' + absoluteEnd + ':' + group.fontId,
        sourceRange: {
          coordinateSpace: 'document-utf16',
          start: absoluteStart,
          end: absoluteEnd,
          ...(source.docId != null ? { docId: source.docId } : {}),
          ...(source.blockId != null ? { blockId: source.blockId } : {}),
          itemId: item.id
        },
        styleRunIndexes: group.styleRunIndexes.slice(),
        localRange: { start: localStart, end: localEnd },
        text: text.slice(localStart, localEnd),
        script: scriptRun.script,
        language,
        direction: scriptRun.direction,
        bidiLevel: scriptRun.bidiLevel,
        bot: localStart === 0,
        eot: localEnd === text.length,
        graphemeStart: gStart,
        graphemeEnd: gEnd,
        font: {
          fontId: group.fontId,
          sourceHash: group.sourceHash,
          faceIndex: group.faceIndex,
          unitsPerEm: group.unitsPerEm,
          variationAxes: group.variationAxes
        },
        features,
        fallbackUsed: group.fallbackUsed,
        fallbackChains: group.fallbackChains
      };
      if (compactForShaper) {
        // **D-143:** בנתיב הפנימי ל-harfbuzz-shaper — מעבירים SoA ישיר במקום 1.8M אובייקטי גרפמה זמניים.
        const typedStarts = new Int32Array(runLen);
        const typedEnds = new Int32Array(runLen);
        const typedTexts = new Array(runLen);
        for (let idx = 0; idx < runLen; idx++) {
          const gi = gStart + idx;
          typedStarts[idx] = gAbsStart[gi];
          typedEnds[idx] = gAbsEnd[gi];
          typedTexts[idx] = graphemes[gi].text;
        }
        runObj._typedGraphemes = { gStarts: typedStarts, gEnds: typedEnds, gTexts: typedTexts };
        runObj.graphemes = EMPTY_ARR;
      } else {
        const runGraphemes = new Array(runLen);
        for (let idx = 0; idx < runLen; idx++) {
          const gi = gStart + idx;
          const g = graphemes[gi];
          runGraphemes[idx] = {
            start: gAbsStart[gi],
            end: gAbsEnd[gi],
            localRange: { start: g.start, end: g.end },
            text: g.text,
            coverageCodePoints: reqCpsByGrapheme[gi].slice()
          };
        }
        runObj.graphemes = runGraphemes;
      }
      plannedRuns.push(runObj);
      group = null;
    };
    for (let graphemeIndex = scriptRun.graphemeStart; graphemeIndex < scriptRun.graphemeEnd; graphemeIndex++) {
      const resolvedFont = resolvedGraphemeFonts[graphemeIndex];
      if (!resolvedFont) {
        fail('missing-font-for-shapeable-grapheme',
          'A shapeable grapheme has no resolved font identity at index ' + graphemeIndex);
      }
      const absStart = gAbsStart[graphemeIndex];
      const absEnd = gAbsEnd[graphemeIndex];
      const stIdx = gStyleIdx[graphemeIndex];
      const canMerge = group !== null &&
        group.graphemeEnd === graphemeIndex &&
        group.lastSourceEnd === absStart &&
        group.fontId === resolvedFont.fontId &&
        group.sourceHash === resolvedFont.sourceHash &&
        group.faceIndex === resolvedFont.faceIndex &&
        variationAxesEqual(group.variationAxes, resolvedFont.variationAxes);
      if (!canMerge) {
        flush();
        group = {
          styleRunIndexes: [stIdx],
          fontId: resolvedFont.fontId,
          sourceHash: resolvedFont.sourceHash,
          faceIndex: resolvedFont.faceIndex,
          unitsPerEm: resolvedFont.unitsPerEm,
          variationAxes: resolvedFont.variationAxes,
          fallbackUsed: resolvedFont.fallbackUsed,
          fallbackChains: resolvedFont.fallbackUsed ? [resolvedFont.fallbackChain] : [],
          graphemeStart: graphemeIndex,
          graphemeEnd: graphemeIndex + 1,
          lastSourceEnd: absEnd
        };
      } else {
        group.graphemeEnd = graphemeIndex + 1;
        group.lastSourceEnd = absEnd;
        if (!group.styleRunIndexes.includes(stIdx)) {
          group.styleRunIndexes.push(stIdx);
        }
        if (resolvedFont.fallbackUsed) {
          group.fallbackUsed = true;
          if (!group.fallbackChains.some((chain) => JSON.stringify(chain) === JSON.stringify(resolvedFont.fallbackChain))) {
            group.fallbackChains.push(resolvedFont.fallbackChain);
          }
        }
      }
    }
    flush();
  }

  const diagnostics = [];
  if (hasAnyFallback) {
    for (let graphemeIndex = 0; graphemeIndex < gLen; graphemeIndex++) {
      const resolvedFont = resolvedGraphemeFonts[graphemeIndex];
      if (resolvedFont && resolvedFont.fallbackUsed) {
        const grapheme = graphemes[graphemeIndex];
        diagnostics.push({
          code: 'font-fallback',
          itemId: item.id,
          styleRunIndex: gStyleIdx[graphemeIndex],
          graphemeRange: { start: gAbsStart[graphemeIndex], end: gAbsEnd[graphemeIndex] },
          graphemeText: grapheme.text,
          requiredCodePoints: reqCpsByGrapheme[graphemeIndex],
          requestedFamily: resolvedFont.requestedFamily,
          fontId: resolvedFont.fontId,
          fallbackChain: resolvedFont.fallbackChain
        });
      }
    }
  }
  const projectSourceRun = (run) => ({
    ...run,
    sourceRanges: mapLocalRange(run.start, run.end).map((segment) => ({
      localRange: { ...segment.localRange },
      sourceRange: { ...segment.sourceRange }
    }))
  });
  const nonShapingRuns = itemization.nonShapingRuns.length ? itemization.nonShapingRuns.map(projectSourceRun) : EMPTY_ARR;
  const sourceRuns = itemization.sourceRuns.map(projectSourceRun);

  let outGraphemes;
  if (compactForShaper) {
    outGraphemes = EMPTY_ARR;
  } else {
    outGraphemes = new Array(gLen);
    for (let index = 0; index < gLen; index++) {
      const grapheme = graphemes[index];
      const rf = resolvedGraphemeFonts[index];
      outGraphemes[index] = {
        start: gAbsStart[index],
        end: gAbsEnd[index],
        localRange: { start: grapheme.start, end: grapheme.end },
        text: grapheme.text,
        script: grapheme.script || null,
        status: grapheme.status,
        direction: grapheme.direction || null,
        bidiLevel: grapheme.bidiLevel,
        shapeable: grapheme.shapeable === true,
        containsBidiControl: !!grapheme.containsBidiControl,
        isBidiControl: !!grapheme.isBidiControl,
        coverageCodePoints: reqCpsByGrapheme[index],
        font: rf
          ? {
              fontId: rf.fontId,
              sourceHash: rf.sourceHash,
              faceIndex: rf.faceIndex,
              variationAxes: rf.variationAxes
            }
          : null
      };
    }
  }

  const plan = freezePlanShell({
    kind: 'TextItemShapingPlan',
    version: PLAN_VERSION,
    itemId: item.id,
    text,
    sourceRange: { ...source, coordinateSpace: 'document-utf16' },
    sourceSegments,
    unicodeVersion: itemization.unicodeVersion,
    direction,
    graphemes: outGraphemes,
    scriptRuns: plannedRuns,
    nonShapingRuns,
    sourceRuns,
    diagnostics
  });
  _canonicalPlans.add(plan);
  return plan;
}

module.exports = { PLAN_VERSION, createTextItemShapingPlan, isCanonicalPlan };
