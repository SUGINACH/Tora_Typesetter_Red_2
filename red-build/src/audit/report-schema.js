// src/audit/report-schema.js — Diagnostics report v2 (REQ-GOV-01/02, D-15; GEOM_KIND_NAMES נספח 1)
'use strict';

/**
 * 30+ סוגי ממצאים (canonical Hebrew kind names). כל kind חייב: הגדרה, חריג, מדידה.
 * false positives (B4) מסומנים non-finding כדי לא לשלוף אותם כבעיה.
 */
const GEOM_KIND_NAMES = {
  // שורות/פסקאות
  'sparse-line': 'שורה דלילה (קיצוץ)',
  'runt-line': 'שורת שדון',
  'widow-top': 'אלמנה תחילת עמוד',
  'widow-bottom': 'אלמנה סוף עמוד',
  'orphan-top': 'יתום תחילת עמוד',
  'orphan-bottom': 'יתום סוף עמוד',
  'note-marker-line-break': 'סמן הערה בסוף שורה',
  'drop-word': 'מילה נופלת',
  // איזון וגובה
  'column-imbalance': 'אי־איזון טורים',
  'page-underfill': 'עמוד חסר מילוי',
  'terminal-residual': 'שארית סופית (allowed)',
  'chapter-end-residual': 'שארית סוף פרק — טור ריק (C-05 / D-133)',
  'stretch-overshoot': 'מתיחה מעבר לעמוד',
  'containment-rounding': 'חריגת עיגול 10px (non-finding)',
  'containment': 'חריגת מיכל אמיתית',
  // הערות
  'fn-split-column': 'הערה שנקרעה בין טורים',
  'fn-split-page': 'הערה שנקרעה בין עמודים',
  'fn-overlap': 'חפיפת הערות',
  'fn-out-of-order': 'הערות לא לפי סדר',
  'h7-conversion-missing': 'הערת צד אבודה',
  'endnote-pagination': 'תקלה בעמודי הערות סיום',
  'side-note-overflow': 'גלישת הערת צד (S7)',
  'reading-order-break': 'שבירת סדר קריאה (P0-3)',
  // טיפוגרפיה ותווים
  'puat-leak': 'תו PUA החוצה',
  'text-completeness': 'אובדן טקסט',
  'paren-cross-boundary': 'סוגריים חוצי גבול',
  'unmatched-closer': 'סוגר ללא פותח (מדווח, לא מתוקן)',
  'first-word-cap-align': 'מילה ראשונה לא מיושרת cap-height',
  // כותרות ומבנה
  'heading-escort': 'כותרת ללא ליווי',
  'pn-sequence': 'רצף מספור שבור',
  'pn-duplicate': 'מספר כפול',
  'pn-overflow': 'חריגת רוחב מספור',
  'hdr-stale': 'כותרת עליונה מיושנת אחרי refresh',
  // גרפיקה
  'ornament-overflow': 'עיטור חורג',
  'ornament-overlap': 'עיטור חופף',
  'ornament-asymmetry': 'עיטור לא סימטרי',
  'divider-height': 'גובה מפריד שגוי',
  'shaar-not-shown': 'שער לא הוצג (F-10)',
  'metadata-missing': 'חסר מטא-דאטה לספר (שערים וכותרות)',
  // ייצוא/סביבה
  'offline-request': 'בקשה חיצונית (exit 7)',
  'export-pagebreak-marker': 'סימן ⏎ בייצוא (F-01)',
  // governance
  'dead-control': 'פקד ללא צורך',
  'phantom-key': 'מפתח ללא צורך/פקד',
  'orphan-mechanism': 'מנגנון ללא דלת',
  'rollback-compromise': 'פשרת נסיגה (ledger)',
  // **E-02 (01.12, על בסיס E-01):** 18 סוגי ledger שנפלטו ולא היה להם שם עברי — עד עכשיו הוצג מזהה הקוד בלבד.
  'binding-parity-shift': 'הפרש כריכה בין מסלולים',
  'candidate-rejected': 'מועמד שנדחה (אבחון מתכנן)',
  'endnote-duplicate-marker': 'סמן endnote כפול',
  'fn-anchor-compromise': 'פשרת עיגון הערה',
  'fn-degenerate': 'הערה מנוונת (גודל עמוד)',
  'fn-tail-overflow': 'גלישת זנב הערות מהמרזב',
  'h7-host-not-placed': 'מארח H7 לא הוצב',
  'h7-without-host': 'H7 ללא מארח',
  'line-engine': 'כשל מנוע שורות',
  'margin-item-without-host': 'פריט שוליים ללא מארח',
  'ornament-ink-missing': 'דיו עיטור חסר',
  'ornament-rejected': 'עיטור שנדחה (אבחון)',
  'page-item-contract': 'הפרת חוזה פריט-עמוד',
  'page-model-invalid': 'מודל עמוד לא חוקי',
  'page-plan-invalid': 'אבחון חוזה תוכנית (4px)',
  'settings-verification': 'אימות הגדרות נכשל',
  'toc-budget-exceeded': 'תקציב תוכן-עניינים חורג',
  'toc-overflow': 'גלישת שורות תוכן-עניינים',
  // **E-02 — ממצאי פלט עצמאיים** (audit/output-findings.js; חוזרים על חתימות הסוגים הקיימים מעלה במידת הצורך)
  'empty-column-seg': 'טור ריק בפלח (מהפלט)',
  'leftover-brackets': 'סוגריים מרובעים [] שנותרו (מהפלט)'
};

const NON_FINDINGS = new Set(['terminal-residual', 'containment-rounding']);

/** **E-02 / E-01 (01.12):** מודל חומרה אחיד לכל סוגי הממצא — על בסיס מסמך
 * ‏`audits/E01_FINDINGS_MODEL_MAPPING_2026-12-01.md` (§4): עוגני התכנית (חמור:
 * טור ריק, מילה שאבדה, [] שנותרו, טקסט באזור הערות/פוליו, הפרת חוזה,
 * chapter-end-residual; בינוני: עמוד דליל, שורה דלילה, metadata-missing) +
 * השלמה מוצעת שאושרה להצגה בסטטוס «דווח». אבחון = פלט ספר-דחיות שאינו ממצא פלט. */
const SEVERITY_ORDER = { severe: 0, medium: 1, diagnostic: 2 };
const SEVERITY_HE = { severe: 'חמור', medium: 'בינוני', diagnostic: 'אבחון' };
const SEVERITY_OF = {
  // חמור — נכונות תוכן וחוזה
  'text-completeness': 'severe', 'page-model-invalid': 'severe', 'page-item-contract': 'severe',
  'line-engine': 'severe', 'settings-verification': 'severe', 'containment': 'severe',
  'fn-tail-overflow': 'severe', 'pn-overflow': 'severe', 'reading-order-break': 'severe',
  'chapter-end-residual': 'severe', 'h7-conversion-missing': 'severe', 'h7-without-host': 'severe',
  'h7-host-not-placed': 'severe', 'fn-anchor-compromise': 'severe', 'fn-degenerate': 'severe',
  'fn-out-of-order': 'severe', 'endnote-duplicate-marker': 'severe', 'endnote-pagination': 'severe',
  'margin-item-without-host': 'severe', 'ornament-ink-missing': 'severe',
  'empty-column-seg': 'severe', 'leftover-brackets': 'severe', 'empty-column': 'severe',
  'structural-fallback': 'severe', 'fn-overflow': 'severe', 'fn-page-overflow': 'severe',
  'fn-pn-overflow': 'severe', 'fn-containment': 'severe', 'fn-line-overflow': 'severe',
  'square-bracket-unmatched': 'severe', 'square-bracket-scope': 'severe',
  'chain-broken': 'severe', 'container-overlap': 'severe', 'page-overflow': 'severe',
  'overlap': 'severe', 'puat-leak': 'severe',
  // בינוני — מראה וטיפוגרפיה
  'page-underfill': 'medium', 'sparse-line': 'medium', 'sparse-page': 'medium',
  'widow-top': 'medium', 'widow-bottom': 'medium', 'orphan-top': 'medium', 'orphan-bottom': 'medium',
  'column-imbalance': 'medium', 'imbalance': 'medium', 'runt-line': 'medium',
  'note-marker-line-break': 'medium', 'heading-escort': 'medium', 'heading-at-bottom': 'medium',
  'side-note-overflow': 'medium', 'paren-cross-boundary': 'medium', 'pn-sequence': 'medium',
  'ornament-asymmetry': 'medium', 'ornament-overflow': 'medium', 'ornament-overlap': 'medium',
  'metadata-missing': 'medium', 'toc-overflow': 'medium', 'toc-budget-exceeded': 'medium',
  'binding-parity-shift': 'medium', 'page-plan-invalid': 'medium', 'rollback-compromise': 'medium',
  'container-gap': 'medium', 'block-gap': 'medium', 'divider-height': 'medium',
  'hdr-stale': 'medium', 'pn-duplicate': 'medium', 'unmatched-closer': 'medium',
  'first-word-cap-align': 'medium', 'stretch-overshoot': 'medium',
  // אבחון בלבד — אינו ממצא פלט
  'candidate-rejected': 'diagnostic', 'ornament-rejected': 'diagnostic',
  'terminal-residual': 'diagnostic', 'containment-rounding': 'diagnostic',
  'tolerated-containment-rounding': 'diagnostic'
};
function severityOf(kind) { return SEVERITY_OF[kind] || 'medium'; }

/** buildReport(resultTypeset, ledgerSummary) → JSON ע"פ schema v2.
 * תיקון P1-6: deterministic נמדד (hash שחזור) — לא קבוע מחרוזתי.
 * D-43: diagnostics-enabled=false ⇒ compact (בלי פירוט מעברים) — אף פעם לא הסתרת ממצאים. */
function buildReport(result, opts = {}) {
  const diagnosticsOn = result && result.settings ? result.settings['diagnostics-enabled'] !== false : true;
  const compact = opts.compact || !diagnosticsOn;
  // **דטרמיניזם נמדד (P1-6):** hash מחושב מחדש מהפלט ומושווה לתוצאה — לא קבוע.
  // **S4.10:** תוצאת מנוע-מורשת מקבלת hash מחדש בשיטת המורשת עצמה — hash של DP
  // על עמודי מורשת אינו מוגדר (שדות שונים) והיה מסמן אקראיות שקרית.
  const { layoutHash } = require('../engine/layout/dp-planner');
  let recomputed = null;
  if (result.pages) {
    recomputed = layoutHash(result.pages);
  }
  const deterministic = recomputed === result.layoutHash;
  const findings = [];
  // **S1-ח (§2.4):** הקשר-עמוד לכל ממצא — רק כשצילומי-המצב פעילים (opt-in).
  // ההקשר מתעד את מצבם של הרכיבים ה**אחרים** בעמוד הממצא מאז הופעתו —
  // נדרש במפורש בתוכנית האב §2.4; במצב compact (diagnostics-enabled=false)
  // מצומצם למונים בלבד כדי לשמר נפח.
  // **D-171 (E-06-STALE-SEVERE):** רשומות persists של שלבי ביניים במתכנן
  // (containment / fn-tail-overflow / fn-anchor-compromise) שנפתרו בפועל
  // ב-PageModel הסופי (אימות גאומטרי עצמאי, סובלנות 1.5px) מועברות ל«אבחון»
  // בלבד — אינן מדווחות כ«חמור» שקרי, ועדיין נשמרות ב-ledger לשקיפות מלאה.
  const PLANNER_GEOM_STALE_KINDS = new Set(['containment', 'fn-tail-overflow', 'fn-anchor-compromise']);
  let activeFinalGeomKinds = null;
  if (result && result.pageModel && Array.isArray(result.pageModel.pages)) {
    const { analyzePageModelGeometry } = require('./output-findings');
    const geomFindings = analyzePageModelGeometry(result.pageModel.pages);
    activeFinalGeomKinds = new Set(geomFindings.map(g => g.kind));
  }
  const snapCtx = result.stageSnapshots && result.stageSnapshots.findingsContext ? result.stageSnapshots.findingsContext : null;
  for (const rec of result.ledger.issues.values()) {
    if (NON_FINDINGS.has(rec.kind)) continue;
    // **E-02:** נרמול חומרת ה-predicate (high/medium/info במנוע) לאוצר-המילים של מודל E-01;
    // בלי predicate — חומרת המודל. info (מוסבר, D-148) = אבחון.
    const PRED_SEV = { high: 'severe', medium: 'medium', low: 'medium', info: 'diagnostic' };
    const sevRaw = rec.predicate_before && rec.predicate_before.severity;
    let sev = sevRaw ? (PRED_SEV[sevRaw] || sevRaw) : severityOf(rec.kind);
    let stale = false;
    if (activeFinalGeomKinds && PLANNER_GEOM_STALE_KINDS.has(rec.kind) && sev === 'severe' && !activeFinalGeomKinds.has(rec.kind)) {
      sev = 'diagnostic';
      stale = true;
    }
    const f = {
      id: rec.issue_id, kind: rec.kind, kindHe: GEOM_KIND_NAMES[rec.kind] || rec.kind,
      severity: sev,
      ...(stale ? { stale: true, staleReason: 'verified-clean-on-final-pagemodel' } : {}),
      target: rec.target, page: rec.page, status: rec.status,
      predicate_before: rec.predicate_before, predicate_after: rec.predicate_after,
      capacity_before: rec.capacity_before, capacity_after: rec.capacity_after,
      transitions: compact ? undefined : rec.transitions.map(t => ({ state: t.state, stage: t.stage, note: t.note }))
    };
    if (snapCtx && snapCtx[rec.issue_id]) {
      const c = snapCtx[rec.issue_id];
      f.page_context = compact
        ? { page: c.page, since_checkpoint: c.since_checkpoint, others_changed_count: c.others_changed.length, truncated: c.truncated }
        : c;
    }
    findings.push(f);
  }
  return {
    schema: 'diagnostics-v2',
    generated_by: 'red-unified',
    deterministic,
    layout_hash: result.layoutHash,
    content_hash_in: result.contentHashIn,
    geometry_neutral_verified: result.geometryNeutralVerified,
    dropped_events: result.events.droppedEvents, // חייב 0
    retreat: result.retreat,
    // **S1-ח:** אבחון צילומי-המצב — מטא בלבד בראש הדוח (ה-deltas המלאים ב-result.stageSnapshots)
    stage_snapshots: result.stageSnapshots ? {
      checkpoints: result.stageSnapshots.checkpoints,
      totals: result.stageSnapshots.deltas.map(d => ({ from: d.from, to: d.to, ...d.totals })),
      final_stable: result.stageSnapshots.final_stable,
      gold_causality: result.stageSnapshots.gold_causality
    } : null,
    counts: tally(findings),
    findings: compact ? findings.filter(f => f.status !== 'resolved') : findings
  };
}

function tally(findings) {
  const t = {};
  for (const f of findings) t[f.kind] = (t[f.kind] || 0) + 1;
  return t;
}

module.exports = { GEOM_KIND_NAMES, NON_FINDINGS, SEVERITY_OF, SEVERITY_ORDER, SEVERITY_HE, severityOf, buildReport, tally };
