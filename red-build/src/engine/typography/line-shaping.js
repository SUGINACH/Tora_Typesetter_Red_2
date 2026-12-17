// red-build/src/engine/typography/line-shaping.js
// TYP-SHAPING-01 — Stage D: עיצוב-מחדש שפת-שורה (BOT/EOT של השורה) + סדר
// חזותי (UAX#9 L2) + סכום-שורה סופי + שיקול-מחדש דטרמיניסטי חסום.
//
// חוזה (PRODUCTION_SHAPEDRUN_INTEGRATION_CONTRACT_2026-11-25, שלב D): אחרי
// בחירת שבירת השורה — (1) סדר חזותי מרמות ה-Bidi של הפסקה (מימוש UAX#9
// משותף; אין היפוך מקומי במקרן); (2) עיצוב מחדש של הריצות הראשונה/האחרונה
// של השורה בהקשר BOT/EOT של השורה; ריצות פנימיות שומרות את עיצוב הפסקה
// (ההקשר שלהן בשורה זהה להקשרן בפריט — הריצות מעוצבות ממילא בנפרד);
// (3) רוחב השורה הסופי מחושב מתוצאת העיצוב בהקשר השורה; (4) אימות התאמה
// לרוחב — אין גלישה שקטה ואין טלאי-מרווח מקומי; שיקול-מחדש דטרמיניסטי
// (מעבר אחד של שבירה מחדש עם הרוחבים הסופיים; אם עדיין אין התאמה —
// אבחון מפורש והתוצאה נשמרת — התכנסות חסומה מתועדת); (5) רשומות
// ה-shaping הסופיות נשמרות על ה-LineModel — המקרינים אינם חוזרים על העבודה.
//
// אופט-אין בלבד: המודול פועל רק כשה-pipeline הזרים shapingProvider
// (measure-impl='shaped'). ברירת המחדל — הפונקציות אינן נקראות כלל.
'use strict';

const { glyphIndicesForRange, graphemeIndicesWithin, glyphRangeLoHi, graphemeRangeLoHi } = require('./run-glyph-index');

const LINE_SHAPED_VERSION = 'line-shaped-v1';

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

/** UAX#9 L2 על רצף ריצות (רמות Bidi): מהרמה הגבוהה ועד האי-זוגית הנמוכה,
 * היפוך כל רצף-רצוף רציף ברמה זו ומעלה. מחזיר סדר אינדקסים חזותי
 * (שמאל→ימין). ריצה בודדת אינה מתהפכת (היפוך של איבר אחד — זהות). */
function visualOrderOfLevels(levels) {
  const n = levels.length;
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  if (n < 2) return order;
  let maxLevel = 0;
  for (let i = 0; i < n; i++) if (levels[i] > maxLevel) maxLevel = levels[i];
  for (let level = maxLevel; level >= 1; level--) {
    let i = 0;
    while (i < n) {
      if (levels[order[i]] >= level) {
        let j = i;
        while (j < n && levels[order[j]] >= level) j++;
        for (let a = i, b = j - 1; a < b; a++, b--) {
          const t = order[a]; order[a] = order[b]; order[b] = t;
        }
        i = j;
      } else i++;
    }
  }
  return order;
}

/** גליפים של טווח מסמך מתוך ריצה מעוצבת (cluster בטווח). */
function glyphsOfRange(run, start, end) {
  const out = [];
  for (const g of run.glyphs) {
    if (g.cluster >= start && g.cluster < end) out.push(g);
  }
  return out;
}

/** סכום התקדמויות (units) של גליפים. */
function advanceUnitsOf(glyphs) {
  let sum = 0;
  for (const g of glyphs) sum += g.xAdvance;
  return sum;
}

/** פורטיית ריצה לשורה: [ps,pe) בתוך הריצה + דגלי BOT/EOT של השורה.
 * bot — אין גרפמה מעוצבת של הפריט על השורה לפני ps; eot — אין אחרי pe. */
function portionOf(run, ls, le, itemRuns) {
  const rs = run.sourceRange.start;
  const re = run.sourceRange.end;
  const ps = Math.max(rs, ls);
  const pe = Math.min(re, le);
  let shapeableBefore = false;
  let shapeableAfter = false;
  for (const other of itemRuns) {
    const os = other.sourceRange.start;
    const oe = other.sourceRange.end;
    if (oe > ls && os < ps) shapeableBefore = true;
    if (os < le && oe > pe) shapeableAfter = true;
  }
  return {
    run, ps, pe,
    bot: !shapeableBefore,
    eot: !shapeableAfter,
    isSlice: ps > rs || pe < re
  };
}

/** האם נדרש עיצוב-מחדש: הפרוסה איננה הריצה כולה, או דגל שהשתנה. */
function reshapeNeeded(portion) {
  const r = portion.run;
  return portion.isSlice ||
    portion.bot !== r.shaping.bot ||
    portion.eot !== r.shaping.eot;
}

/**
 * applyLineShaping — מעבר שלב D על שורות מקטע זרימה אחד.
 * @param {Array} lines — LineModel[] של המקטע (מותאמות במקום: fragments/
 *   measuredAdvance/naturalWidthPx/glue + שדה shaped חדש).
 * @param {object} provider — shapingProvider פעיל.
 * @param {object} ctx — { diagnostics: Array (יעד), effMaxOf?: (lm)=>px }
 * @returns {{overflow: Array<{lineIndex, overflowPx, capacityPx}>,
 *            adjusted: Map<itemId, number>} } — לשיקול-המחדש החסום.
 */
function applyLineShaping(lines, provider, ctx = {}) {
  const diagnostics = ctx.diagnostics || [];
  const overflow = [];
  const adjusted = new Map();
  if (!Array.isArray(lines) || !lines.length) return { overflow, adjusted };
  const fromIndex = Number.isInteger(ctx.fromIndex) && ctx.fromIndex > 0 ? ctx.fromIndex : 0;
  for (let li = fromIndex; li < lines.length; li++) {
    const lm = lines[li];
    if (!lm || !Array.isArray(lm.fragments) || !Array.isArray(lm.flow)) continue;
    // **D-143:** איסוף תיבות הטקסט לפי פריט-מקור — נתיב מהיר ל-99.9% מהשורות (פריט מקור יחיד בשורה, בלי Map).
    const frags = lm.fragments;
    const fLen = frags.length;
    let firstItemId = null;
    let firstEntry = null;
    let byItem = null;
    for (let fi = 0; fi < fLen; fi++) {
      const fr = frags[fi];
      if (!fr || fr.kind !== 'text' || !fr.sourceItemId || !fr.sourceRange) continue;
      const sid = fr.sourceItemId;
      const fs = fr.sourceRange.start;
      const fe = fr.sourceRange.end;
      if (byItem === null) {
        if (firstItemId === null) {
          firstItemId = sid;
          firstEntry = { ls: fs, le: fe };
          continue;
        }
        if (sid === firstItemId) {
          if (fs < firstEntry.ls) firstEntry.ls = fs;
          if (fe > firstEntry.le) firstEntry.le = fe;
          continue;
        }
        byItem = new Map();
        byItem.set(firstItemId, firstEntry);
      }
      let entry = byItem.get(sid);
      if (!entry) {
        entry = { ls: fs, le: fe };
        byItem.set(sid, entry);
      } else {
        if (fs < entry.ls) entry.ls = fs;
        if (fe > entry.le) entry.le = fe;
      }
    }
    if (firstItemId === null) continue;

    const runsOut = [];       // ריצות השורה (לוגיות; עם דגל reshaped)
    const itemStats = { reshaped: 0, kept: 0 };
    let singleShapedId = null;
    let singleShapedItem = null;
    let shapedItems = null; // נוצר רק אם יש יותר מפריט מקור אחד בשורה

    const processSourceItem = (sourceItemId, entry) => {
      const record = provider.shapedRecordById(sourceItemId);
      if (!record || !record.shaped || !Array.isArray(record.shaped.shapedRuns)) {
        diagnostics.push({
          code: 'shaped-line-item-record-missing',
          message: `לפריט ${sourceItemId} אין רשומת shaping — השורה שומרת את מדידת הפסקה (אין פילבק שקט, האבחון מתועד)`
        });
        return;
      }
      const itemRuns = record.shaped.shapedRuns;
      const nItemRuns = itemRuns.length;
      if (nItemRuns === 1) {
        // **D-143:** נתיב מהיר ל-99.5% מהפסקאות (ריצת shaping יחידה) — אפס .filter() ואפס Map.
        const r = itemRuns[0];
        if (!(r.sourceRange.end > entry.ls && r.sourceRange.start < entry.le)) {
          diagnostics.push({
            code: 'shaped-line-item-no-runs',
            message: `לפריט ${sourceItemId} אין ריצות מעוצבות בטווח השורה [${entry.ls},${entry.le})`
          });
          return;
        }
        const rs = r.sourceRange.start;
        const re = r.sourceRange.end;
        const ps = entry.ls > rs ? entry.ls : rs;
        const pe = entry.le < re ? entry.le : re;
        const isSlice = ps > rs || pe < re;
        let lineRun = r;
        let wasReshaped = false;
        if (isSlice || r.shaping.bot !== true || r.shaping.eot !== true) {
          lineRun = provider.reshapeRun(r, { start: ps, end: pe, bot: true, eot: true });
          wasReshaped = true;
          itemStats.reshaped++;
        } else {
          itemStats.kept++;
        }
        const itemRec = { record, singleRun: r, singleSlice: lineRun, slices: null };
        if (byItem === null) {
          singleShapedId = sourceItemId;
          singleShapedItem = itemRec;
        } else {
          if (shapedItems === null) shapedItems = new Map();
          shapedItems.set(sourceItemId, itemRec);
        }
        runsOut.push({
          runId: r.id,
          sourceItemId,
          sourceRange: { start: rs, end: re },
          script: r.shaping.script,
          direction: r.shaping.direction,
          bidiLevel: r.shaping.bidiLevel,
          reshaped: wasReshaped
        });
        return;
      }

      const slices = new Map();
      const affected = [];
      for (let ri = 0; ri < nItemRuns; ri++) {
        const r = itemRuns[ri];
        if (r.sourceRange.end > entry.ls && r.sourceRange.start < entry.le) affected.push(r);
      }
      if (!affected.length) {
        diagnostics.push({
          code: 'shaped-line-item-no-runs',
          message: `לפריט ${sourceItemId} אין ריצות מעוצבות בטווח השורה [${entry.ls},${entry.le})`
        });
        return;
      }
      const firstRun = affected[0];
      const lastRun = affected[affected.length - 1];
      const reshapedIds = new Set();
      for (let ai = 0; ai < affected.length; ai++) {
        const r = affected[ai];
        const isFirst = r === firstRun;
        const isLast = r === lastRun;
        if (!isFirst && !isLast) {
          slices.set(r.id, r);
          itemStats.kept++;
          continue;
        }
        const portion = portionOf(r, entry.ls, entry.le, itemRuns);
        if (isFirst && isLast && !portion.isSlice &&
            portion.bot === r.shaping.bot && portion.eot === r.shaping.eot) {
          slices.set(r.id, r);
          itemStats.kept++;
          continue;
        }
        if (!reshapeNeeded(portion)) {
          slices.set(r.id, r);
          itemStats.kept++;
          continue;
        }
        const reshaped = provider.reshapeRun(r, {
          start: portion.ps, end: portion.pe,
          bot: portion.bot, eot: portion.eot
        });
        slices.set(r.id, reshaped);
        reshapedIds.add(r.id);
        itemStats.reshaped++;
      }
      const itemRec = { record, singleRun: null, singleSlice: null, slices };
      if (byItem === null) {
        singleShapedId = sourceItemId;
        singleShapedItem = itemRec;
      } else {
        if (shapedItems === null) shapedItems = new Map();
        shapedItems.set(sourceItemId, itemRec);
      }
      for (let ai = 0; ai < affected.length; ai++) {
        const r = affected[ai];
        runsOut.push({
          runId: r.id,
          sourceItemId,
          sourceRange: { start: r.sourceRange.start, end: r.sourceRange.end },
          script: r.shaping.script,
          direction: r.shaping.direction,
          bidiLevel: r.shaping.bidiLevel,
          reshaped: reshapedIds.has(r.id)
        });
      }
    };

    if (byItem === null) {
      processSourceItem(firstItemId, firstEntry);
    } else {
      for (const [sourceItemId, entry] of byItem) processSourceItem(sourceItemId, entry);
    }
    if (singleShapedItem === null && (shapedItems === null || !shapedItems.size)) continue;

    // ── חישוב רוחבים סופיים ורשומות גליפים פר-תיבה ─────────────────────
    let naturalDelta = 0;
    const wordRecords = new Array(fLen); // פר-תיבת טקסט (מוצמדות ל-fragments לפי אינדקס)
    for (let fi = 0; fi < fLen; fi++) {
      const fr = frags[fi];
      if (!fr || fr.kind !== 'text') { wordRecords[fi] = null; continue; }
      const item = shapedItems !== null
        ? shapedItems.get(fr.sourceItemId)
        : (fr.sourceItemId === singleShapedId ? singleShapedItem : null);
      if (!item) { wordRecords[fi] = null; continue; }
      const segsOut = [];
      let newAdvance = 0;
      let haveScale = false;
      const fs = fr.sourceRange.start;
      const fe = fr.sourceRange.end;
      const wFrags = fr.fragments;
      const wfLen = wFrags ? wFrags.length : 0;
      const sRun = item.singleRun;
      const sSlice = item.singleSlice;

      for (let wfi = 0; wfi < wfLen; wfi++) {
        const wf = wFrags[wfi];
        const ds = wf.docStart, de = wf.docEnd;
        if (!Number.isFinite(ds) || !Number.isFinite(de) || de <= ds) continue;
        let paraUnits = 0;
        let lineUnits = 0;
        let segRun = null;
        const lineTuples = [];
        let paraRuns = null;

        if (sRun !== null) {
          // **D-143:** נתיב מהיר לריצה יחידה (99.5% מהמילים) — אפס .filter() ואפס Map.get.
          if (sRun.sourceRange.end > ds && sRun.sourceRange.start < de) {
            const paraRange = glyphRangeLoHi(sRun, ds, de);
            const rXAdv = sRun.xAdv;
            for (let i = paraRange[0]; i < paraRange[1]; i++) paraUnits += rXAdv[i];
            const lr = sSlice;
            const lineRange = (lr === sRun) ? paraRange : glyphRangeLoHi(lr, ds, de);
            const lo = lineRange[0], hi = lineRange[1];
            if (hi > lo) {
              const lXAdv = lr.xAdv;
              const lGids = lr.gids;
              const lClusters = lr.clustersArr;
              const lYAdv = lr.yAdv;
              const lXOff = lr.xOff;
              const lYOff = lr.yOff;
              for (let i = lo; i < hi; i++) {
                lineUnits += lXAdv[i];
                lineTuples.push([lGids[i], lClusters[i], lXAdv[i], lYAdv[i], lXOff[i], lYOff[i]]);
              }
              segRun = lr;
            }
          }
        } else {
          // ריצות הפסקה שנוגעות בפריסה — הגליפים בהקשר הפסקה (לגזירת הסקאלה)
          // ובהקשר השורה (לציור) נאספים פר-ריצה; פריסה חוצת-ריצות נתמכת כשהגופן זהה
          const allRuns = item.record.shaped.shapedRuns;
          paraRuns = [];
          for (let ri = 0; ri < allRuns.length; ri++) {
            const r = allRuns[ri];
            if (r.sourceRange.end > ds && r.sourceRange.start < de) paraRuns.push(r);
          }
          let font = null;
          for (let pri = 0; pri < paraRuns.length; pri++) {
            const r = paraRuns[pri];
            const paraRange = glyphRangeLoHi(r, ds, de);
            const rXAdv = r.xAdv;
            for (let i = paraRange[0]; i < paraRange[1]; i++) paraUnits += rXAdv[i];
            const lr = item.slices.get(r.id) || r;
            const lineRange = (lr === r) ? paraRange : glyphRangeLoHi(lr, ds, de);
            const lo = lineRange[0], hi = lineRange[1];
            if (hi > lo) {
              const lXAdv = lr.xAdv;
              const lGids = lr.gids;
              const lClusters = lr.clustersArr;
              const lYAdv = lr.yAdv;
              const lXOff = lr.xOff;
              const lYOff = lr.yOff;
              for (let i = lo; i < hi; i++) {
                lineUnits += lXAdv[i];
                lineTuples.push([lGids[i], lClusters[i], lXAdv[i], lYAdv[i], lXOff[i], lYOff[i]]);
              }
              if (segRun === null) segRun = lr;
            }
            if (font === null) font = r.font;
            else if (font.fontId !== r.font.fontId || font.sourceHash !== r.font.sourceHash) {
              diagnostics.push({
                code: 'shaped-word-fragment-font-mixed',
                message: `פריסה [${ds},${de}) מערבבת גופנים מעוצבים — פילבק פר-גליף אינו מיושם (שלב F)`
              });
            }
          }
        }

        const oldPx = Number(wf.advancePx) || 0;
        let scale = paraUnits !== 0 ? oldPx / paraUnits : null;
        if (scale === null && lineUnits !== 0) {
          // פריסה שקיבלה גליפים רק בהקשר השורה (חלוקת-ליגטורה מחדש): סקאלת
          // התיבה מפריסות אחרות של אותו הגופן, אחרת המדידה נשמרת כלא-מותאמת
          let boxUnits = 0;
          let boxPx = 0;
          const runsForBox = paraRuns !== null ? paraRuns : (sRun && sRun.sourceRange.end > ds && sRun.sourceRange.start < de ? [sRun] : []);
          for (let wf2i = 0; wf2i < wfLen; wf2i++) {
            const wf2 = wFrags[wf2i];
            if (wf2 === wf) continue;
            const d2s = wf2.docStart, d2e = wf2.docEnd;
            if (!Number.isFinite(d2s) || !Number.isFinite(d2e) || d2e <= d2s) continue;
            for (let ri = 0; ri < runsForBox.length; ri++) {
              const r = runsForBox[ri];
              const idx2 = glyphRangeLoHi(r, d2s, d2e);
              const rXAdv2 = r.xAdv;
              const wf2Px = Number(wf2.advancePx) || 0;
              for (let k = idx2[0]; k < idx2[1]; k++) {
                boxUnits += rXAdv2[k]; boxPx += wf2Px;
              }
            }
          }
          if (boxUnits > 0) scale = boxPx / boxUnits;
        }
        let segAdvance = oldPx;
        if (scale !== null) {
          segAdvance = lineUnits * scale;
          haveScale = true;
        } else if (lineUnits === 0 && paraUnits !== 0) {
          segAdvance = 0;
          haveScale = true;
        }
        newAdvance += segAdvance;
        if (lineTuples.length) {
          // רשימת הגרפמות של הפריסה (מהריצה בהקשר השורה) — למיפוי
          // cluster→טקסט-מקור ב-ToUnicode (חוזה שלב F).
          const gRange = graphemeRangeLoHi(segRun.gStarts, segRun.gEnds, ds, de);
          const gLo = gRange[0], gHi = gRange[1];
          const clusters = new Array(gHi - gLo);
          const gStarts = segRun.gStarts, gEnds = segRun.gEnds, gTexts = segRun.gTexts;
          for (let gi = gLo, ci = 0; gi < gHi; gi++, ci++) {
            clusters[ci] = [gStarts[gi], gEnds[gi], gTexts[gi]];
          }
          segsOut.push({
            runId: segRun.id,
            fontId: segRun.font.fontId,
            sourceHash: segRun.font.sourceHash,
            unitsPerEm: segRun.font.unitsPerEm,
            direction: segRun.shaping.direction,
            bidiLevel: segRun.shaping.bidiLevel,
            docStart: ds, docEnd: de,
            advancePx: segAdvance,
            // סדר לוגי (פלט HarfBuzz); המקרנים הופכים לציור שמאל→ימין ב-RTL
            glyphs: lineTuples,
            clusters
          });
        }
      }
      const oldBoxAdvance = Number(fr.measuredAdvance) || 0;
      if (haveScale && Math.abs(newAdvance - oldBoxAdvance) > 0.001) {
        naturalDelta += newAdvance - oldBoxAdvance;
        fr.measuredAdvance = newAdvance;
        // עדכון פר-פריסה יחסי — שימור הפרופורציה של המדידה המקורית
        const k = oldBoxAdvance > 0 ? newAdvance / oldBoxAdvance : 1;
        for (let wfi = 0; wfi < wfLen; wfi++) {
          const wf = wFrags[wfi];
          if (Number.isFinite(wf.advancePx)) wf.advancePx *= k;
        }
        adjusted.set(fr.itemId, newAdvance);
        provider.noteWordAdjusted();
      }
      wordRecords[fi] = {
        itemId: fr.itemId,
        docStart: fs, docEnd: fe,
        advancePx: fr.measuredAdvance,
        segments: segsOut
      };
    }

    // ── סדר חזותי של ריצות השורה (UAX#9 L2) ──────────────────────────────
    let visualRunOrder;
    if (runsOut.length === 1) {
      visualRunOrder = [0];
    } else {
      runsOut.sort((a, b) => a.sourceRange.start - b.sourceRange.start);
      visualRunOrder = visualOrderOfLevels(runsOut.map((r) => r.bidiLevel));
    }

    // ── רוחב שורה סופי + אימות התאמה ────────────────────────────────────
    const newNatural = lm.naturalWidthPx + naturalDelta;
    const effMax = Number(lm.effectiveMaxWidthPx) || Infinity;
    let capacity = 0;
    const lmGlue = lm.glue;
    if (lmGlue) {
      for (let gi = 0; gi < lmGlue.length; gi++) {
        const g = lmGlue[gi];
        const cap = (Number(g.naturalPx) || 0) - (Number(g.shrinkPx) || 0);
        if (cap > 0) capacity += cap;
      }
    }
    if (naturalDelta !== 0) {
      lm.naturalWidthPx = Math.round(newNatural * 1000) / 1000;
      // הקצאת glue מחדש (מתיחה בלבד — כמו assembleLine; כיווץ נספר בקיבולת)
      reallocateStretch(lm);
    }
    if (newNatural > effMax + 0.01) {
      const over = newNatural - effMax;
      if (over > capacity + 0.01) {
        overflow.push({ lineIndex: li, overflowPx: Math.round((over - capacity) * 1000) / 1000, capacityPx: Math.round(capacity * 1000) / 1000 });
      }
    }

    lm.shaped = {
      version: LINE_SHAPED_VERSION,
      runs: runsOut,
      visualRunOrder,
      words: wordRecords,
      summary: {
        reshapedRuns: itemStats.reshaped,
        keptRuns: itemStats.kept,
        naturalWidthPx: lm.naturalWidthPx
      }
    };
    provider.noteLineShaped();
  }
  return { overflow, adjusted };
}

/** הקצאת מתיחה מחדש אחרי שינוי רוחבים — אותה אריתמטיקה כמו assembleLine
 * (חלוקה דטרמיניסטית לפי משקלים + השלמת שארית; ה-renderer צורך ואינו מותח). */
function reallocateStretch(lm) {
  const glue = lm.glue || [];
  if (!glue.length) return;
  const natural = (Number(lm.naturalWidthPx) || 0);
  const effMax = Number(lm.effectiveMaxWidthPx);
  if (!Number.isFinite(effMax)) return;
  const stretchThisLine = lm.constraints && lm.constraints.justify === 'stretch' &&
    (!lm.isLast || lm.constraints.justifyLastLine === 'stretch');
  for (const g of glue) g.allocationPx = g.naturalPx;
  const slack = effMax - natural;
  if (stretchThisLine && slack > 0) {
    const totalStretch = glue.reduce((s, g) => s + g.stretchPx, 0);
    if (totalStretch > 0) {
      const exact = glue.map((g) => (g.stretchPx / totalStretch) * slack);
      const base = exact.map((x) => Math.floor(x));
      let rem = Math.round(slack - base.reduce((s, x) => s + x, 0));
      const order = glue.map((g, i) => i).sort((a, b) => (exact[b] - exact[a]) || (a - b));
      for (let k = 0; rem > 0 && k < order.length; k++, rem--) base[order[k]] += 1;
      for (let i = 0; i < glue.length; i++) glue[i].allocationPx = glue[i].naturalPx + base[i];
    }
  }
}

module.exports = {
  LINE_SHAPED_VERSION,
  applyLineShaping,
  visualOrderOfLevels
};
