// src/ui/testing-tab.js — לשונית הבדיקה (REQ-UI-06: ממצאים, trace, כיסוי, highlightIssue)
// **E-02 (01.12, V18/U-7):** סינון לפי סוג, מיון בלחיצה על כותרות העמודות
// (עמוד/סוג/חומרה/מצב), עמודת חומרה עם צבע, מקור ממצא (מנוע/פלט), מעקב לפי פרק
// וייצוא HTML ממורקר של הדוח. ממצאי הפלט מחושבים מה-PageModel/עמודי התוצאה
// ב-audit/output-findings.js — בלי להסתמך על ה-ledger בלבד.

'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * כלל 2 (Working_rules): **כל** נתיב שמציג ממצא — טבלה, מסלול, לוח כיסוי —
 * מפעיל את אותה פונקציה activateFinding אחת (jump + highlightIssue). שמות
 * הממצאים בעברית מ־GEOM_KIND_NAMES (כלל 1 — מקור יחיד).
 */

const { GEOM_KIND_NAMES, SEVERITY_HE, SEVERITY_ORDER, severityOf } = require('../../audit/report-schema');
const { analyzeOutputFindings } = require('../../audit/output-findings');
const { LIFECYCLE_STATES } = require('../../engine/core/ledger');
// **D-191 (04.12 — אימוץ החלפות הסמלים):** ⬇→html, ✔→check — סמלי SVG
// מקומיים (שפה אחידה, לא-צבעוניים).
const { createUiIcon } = require('./appearance-manager');

const STATUS_HE = {
  created: 'נוצר', 'correction-blocked': 'תיקון נחסם', 'correction-reverted': 'תיקון שוחזר',
  'became-observable-later': 'נגלה מאוחר', 'competing-repair-side-effect': 'תופעת לוואי מתחרה',
  persists: 'נותר', resolved: 'נפתר', reintroduced: 'הוחזר', 'not-comparable': 'בלתי־ניתן־להשוואה',
  unresolved: 'לא פתור'
};

const STRUCTURAL_TYPES = new Set(['shaar-main', 'shaar-sub', 'shaar-back', 'toc-general', 'toc-detail', 'custom', 'filler', 'endnotes']);

const SEV_ORDER = { severe: 0, medium: 1, diagnostic: 2 };
const sevRank = (s) => (s in SEV_ORDER ? SEV_ORDER[s] : 1);
const sevLabel = (s) => SEVERITY_HE[s] || String(s || '');

function buildTestingTab(doc, opts) {
  const root = doc.createElement('section');
  root.className = 'tab-panel';
  root.setAttribute('role', 'tabpanel');
  root.dataset.tab = 'testing';

  let lastResult = null;
  let pmPages = null;          // עמודי ה-PageModel (אינדקסים סופיים) — למעקב לפי פרק
  let chapters = [];           // [{title, startPage, endPage}] — מ-E-02

  // ============ סעיף 1: טבלת ממצאים (E-02: מיון בכותרות + חומרה + מקור) ============
  const findingsSec = doc.createElement('div');
  findingsSec.className = 'testing-section';
  const findingsHead = doc.createElement('h3');
  findingsHead.textContent = i18n.t('ממצאים');
  findingsSec.appendChild(findingsHead);

  const filterRow = doc.createElement('div');
  filterRow.className = 'testing-filter-row';
  const filterInput = doc.createElement('input');
  filterInput.setAttribute('type', 'search');
  filterInput.setAttribute('placeholder', i18n.t('סינון חופשי לפי סוג/עמוד/מזהה…'));
  filterInput.setAttribute('aria-label', i18n.t('סינון ממצאים'));
  // **E-02 (V18):** סינון לפי סוג — רשימת כל הסוגים עם ספירות
  const kindSel = doc.createElement('select');
  kindSel.setAttribute('aria-label', i18n.t('סינון לפי סוג ממצא'));
  filterRow.appendChild(kindSel);
  filterRow.appendChild(filterInput);
  findingsSec.appendChild(filterRow);
  kindSel.addEventListener('change', renderFindings);

  const findingsTable = doc.createElement('table');
  findingsTable.className = 'findings-table';
  findingsTable.setAttribute('aria-label', i18n.t('טבלת ממצאים'));
  const thead = doc.createElement('thead');
  const headRow = doc.createElement('tr');
  // **E-02 (V18):** מיון בלחיצה על כותרת העמודה — עמוד/סוג/חומרה/מצב (מתחלף בין עולה ליורד)
  let sortKey = 'page', sortDir = 1;
  const sortState = () => ({ key: sortKey, dir: sortDir });
  for (const [k, h] of [['kind', 'סוג'], ['severity', 'חומרה'], ['page', 'עמוד'], ['status', 'מצב'], ['source', 'מקור'], ['id', 'מזהה']]) {
    const th = doc.createElement('th');
    th.textContent = h; th.scope = 'col';
    th.dataset.sortKey = k;
    th.setAttribute('aria-sort', (k === sortKey) ? (sortDir > 0 ? 'ascending' : 'descending') : 'none');
    if (k !== 'source' && k !== 'id') {
      th.className = 'th-sortable';
      th.setAttribute('tabindex', '0');
      th.setAttribute('role', 'button');
      th.setAttribute('aria-label', i18n.tF('מיון לפי {h}', { h: h }));
      const applySort = () => {
        if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; }
        renderFindings();
      };
      th.addEventListener('click', applySort);
      th.addEventListener('keydown', (ev) => { if (ev && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); applySort(); } });
    }
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  findingsTable.appendChild(thead);
  const tbody = doc.createElement('tbody');
  findingsTable.appendChild(tbody);
  findingsSec.appendChild(findingsTable);
  const findingsSummary = doc.createElement('div');
  findingsSummary.className = 'testing-summary';
  findingsSummary.setAttribute('aria-live', 'polite');
  findingsSec.appendChild(findingsSummary);
  const sourceNote = doc.createElement('div');
  sourceNote.className = 'testing-summary source-note';
  sourceNote.textContent = i18n.t('מקור «מנוע» — מה-ledger (עמודי מתכנן; עשויים לחרוק מעט מהאינדקס הסופי אחרי הכנסת שערים ותוכן-עניינים). מקור «פלט» — ניתוח עצמאי של הפלט הסופי (אינדקסים מדויקים).');
  findingsSec.appendChild(sourceNote);
  root.appendChild(findingsSec);

  // **E-02 (V18):** ייצוא HTML ממורקר של הדוח
  const exportBtn = doc.createElement('button');
  // **D-191:** ⬇ → html (סוגריים זוויתיים עם קו — מדויק מהחץ).
  exportBtn.type = 'button';
  exportBtn.className = 'btn btn--ghost btn--icon-label';
  exportBtn.dataset.action = 'export-findings-report';
  exportBtn.appendChild(createUiIcon(doc, 'html', 14));
  exportBtn.appendChild(doc.createTextNode(i18n.t(' ייצוא דוח HTML')));
  exportBtn.setAttribute('aria-label', i18n.t('ייצוא דוח הממצאים כקובץ HTML מסומן'));
  exportBtn.addEventListener('click', exportHtmlReport);
  findingsSec.appendChild(exportBtn);

  let findings = [];
  function currentFindings() {
    const kind = kindSel.value;
    const q = (filterInput.value || '').trim().toLowerCase();
    const out = [];
    for (const f of findings) {
      if (kind && f.kind !== kind) continue;
      if (q) {
        const hay = `${f.kindHe || ''} ${f.kind} ${f.page != null ? f.page + 1 : ''} ${f.id}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      out.push(f);
    }
    return out;
  }
  function cmpFindings(a, b) {
    let d = 0;
    if (sortKey === 'kind') d = String(a.kindHe || a.kind).localeCompare(String(b.kindHe || b.kind), 'he');
    else if (sortKey === 'severity') d = sevRank(a.severity) - sevRank(b.severity);
    else if (sortKey === 'status') d = String(a.status).localeCompare(String(b.status));
    else if (sortKey === 'id') d = String(a.id).localeCompare(String(b.id));
    else d = (a.page != null ? a.page : -1) - (b.page != null ? b.page : -1);
    if (d === 0) d = String(a.id).localeCompare(String(b.id));
    return d * sortDir;
  }
  function renderFindings() {
    // מחוון כיוון המיון בכותרות
    for (const th of headRow.children) {
      const k = th.dataset.sortKey;
      th.setAttribute('aria-sort', (k === sortKey) ? (sortDir > 0 ? 'ascending' : 'descending') : 'none');
      th.textContent = th.textContent.replace(/\s*[▲▼]$/, '') + (k === sortKey ? (sortDir > 0 ? ' ▲' : ' ▼') : '');
    }
    const shown = currentFindings().sort(cmpFindings);
    tbody.textContent = '';
    for (const f of shown) {
      const tr = doc.createElement('tr');
      tr.className = 'finding-row';
      tr.dataset.issueId = f.id;
      tr.setAttribute('tabindex', '0');
      const tdKind = doc.createElement('td');
      tdKind.textContent = f.kindHe || GEOM_KIND_NAMES[f.kind] || f.kind;
      tr.appendChild(tdKind);
      // **E-02:** חומרה עם צבע (חומור/בינוני/אבחון — מודל E-01)
      const tdSev = doc.createElement('td');
      const sevBadge = doc.createElement('span');
      const sevCls = f.severity === 'severe' ? 'sev-severe' : (f.severity === 'diagnostic' ? 'sev-diagnostic' : 'sev-medium');
      sevBadge.className = `sev-badge ${sevCls}`;
      sevBadge.textContent = sevLabel(f.severity);
      tdSev.appendChild(sevBadge);
      tr.appendChild(tdSev);
      const tdPage = doc.createElement('td');
      tdPage.textContent = f.page != null ? String(f.page + 1) : '—'; // **S5.2 (8):** תצוגה 1-based — כמו שאר הממשק
      tr.appendChild(tdPage);
      const tdStatus = doc.createElement('td');
      tdStatus.textContent = STATUS_HE[f.status] || f.status || '—';
      tr.appendChild(tdStatus);
      const tdSrc = doc.createElement('td');
      tdSrc.textContent = f.source === 'output' ? 'פלט' : 'מנוע';
      tr.appendChild(tdSrc);
      const tdId = doc.createElement('td');
      tdId.textContent = f.id;
      tr.appendChild(tdId);
      // **כלל 2:** כל נתיב פעלה → אותה פונקציית הפעלה אחידה
      tr.addEventListener('click', () => opts.onActivateFinding && opts.onActivateFinding(f));
      tr.addEventListener('keydown', (ev) => {
        if (ev && (ev.key === 'Enter' || ev.key === ' ')) opts.onActivateFinding && opts.onActivateFinding(f);
      });
      tbody.appendChild(tr);
    }
    findingsSummary.textContent = i18n.tF('{shown.length} ממצאים מוצגים מתוך {findings.length}', { 'shown.length': shown.length, 'findings.length': findings.length });
  }
  filterInput.addEventListener('input', renderFindings);

  function rebuildKindFilter() {
    const counts = new Map();
    for (const f of findings) counts.set(f.kind, (counts.get(f.kind) || 0) + 1);
    const sortedKinds = [...counts.entries()].sort((a, b) => String(GEOM_KIND_NAMES[a[0]] || a[0]).localeCompare(String(GEOM_KIND_NAMES[b[0]] || b[0]), 'he'));
    const prev = kindSel.value || '';
    kindSel.textContent = '';
    const all = doc.createElement('option');
    all.setAttribute('value', ''); all.textContent = i18n.tF('כל הסוגים ({findings.length})', { 'findings.length': findings.length });
    kindSel.appendChild(all);
    for (const [k, c] of sortedKinds) {
      const o = doc.createElement('option');
      o.setAttribute('value', k); o.textContent = `${GEOM_KIND_NAMES[k] || k} (${c})`;
      kindSel.appendChild(o);
    }
    if (prev && counts.has(prev)) kindSel.value = prev; else kindSel.value = '';
  }

  // ============ סעיף 1ב: מעקב לפי פרק (E-02, V18) ============
  const chaptersSec = doc.createElement('div');
  chaptersSec.className = 'testing-section';
  const chaptersHead = doc.createElement('h3');
  chaptersHead.textContent = i18n.t('מעקב לפי פרק');
  chaptersSec.appendChild(chaptersHead);
  const chaptersTable = doc.createElement('table');
  chaptersTable.className = 'findings-table';
  chaptersTable.setAttribute('aria-label', i18n.t('מעקב ממצאים לפי פרק'));
  const chHeadRow = doc.createElement('tr');
  for (const h of ['פרק', 'עמודים', 'חמור (פלט)', 'בינוני (פלט)']) {
    const th = doc.createElement('th'); th.textContent = h; th.scope = 'col';
    chHeadRow.appendChild(th);
  }
  const chThead = doc.createElement('thead');
  chThead.appendChild(chHeadRow);
  chaptersTable.appendChild(chThead);
  const chTbody = doc.createElement('tbody');
  chaptersTable.appendChild(chTbody);
  chaptersSec.appendChild(chaptersTable);
  const chaptersNote = doc.createElement('div');
  chaptersNote.className = 'testing-summary';
  chaptersNote.textContent = i18n.t('הספירה לפי פרק מבוססת על ממצאי הפלט העצמאיים (אינדקסים סופיים מדויקים).');
  chaptersSec.appendChild(chaptersNote);
  root.appendChild(chaptersSec);

  function renderChapters() {
    chTbody.textContent = '';
    const outFindings = findings.filter(f => f.source === 'output' && f.page != null);
    for (const ch of chapters) {
      const inRange = outFindings.filter(f => f.page >= ch.startPage && f.page <= ch.endPage);
      const severe = inRange.filter(f => f.severity === 'severe').length;
      const medium = inRange.filter(f => f.severity === 'medium').length;
      const tr = doc.createElement('tr');
      tr.className = 'chapter-row';
      tr.setAttribute('tabindex', '0');
      tr.dataset.startPage = ch.startPage;
      const cells = [
        ch.title || '—',
        `${ch.startPage + 1}–${ch.endPage + 1}`,
        String(severe), String(medium)
      ];
      for (const c of cells) {
        const td = doc.createElement('td'); td.textContent = c; tr.appendChild(td);
      }
      const jump = () => opts.onJumpPage && opts.onJumpPage(ch.startPage);
      tr.addEventListener('click', jump);
      tr.addEventListener('keydown', (ev) => { if (ev && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); jump(); } });
      chTbody.appendChild(tr);
    }
  }

  // ============ סעיף 2: מציג המסלול (trace viewer) ============
  const traceSec = doc.createElement('div');
  traceSec.className = 'testing-section';
  const traceHead = doc.createElement('h3');
  traceHead.textContent = i18n.t('מסלול המנוע (trace)');
  traceSec.appendChild(traceHead);
  const stageSel = doc.createElement('select');
  stageSel.setAttribute('aria-label', i18n.t('סינון שלבי מסלול'));
  {
    const o = doc.createElement('option');
    o.setAttribute('value', ''); o.textContent = i18n.t('כל השלבים');
    stageSel.appendChild(o);
  }
  traceSec.appendChild(stageSel);
  const traceTable = doc.createElement('table');
  traceTable.className = 'trace-table';
  traceTable.setAttribute('aria-label', i18n.t('אירועי מסלול המנוע'));
  const ttHead = doc.createElement('thead');
  const ttRow = doc.createElement('tr');
  for (const h of ['#', 'שלב', 'תווית', 'עמוד', 'נתונים']) {
    const th = doc.createElement('th'); th.textContent = h; th.scope = 'col';
    ttRow.appendChild(th);
  }
  ttHead.appendChild(ttRow);
  traceTable.appendChild(ttHead);
  const ttBody = doc.createElement('tbody');
  traceTable.appendChild(ttBody);
  const traceMeta = doc.createElement('div');
  traceMeta.className = 'testing-summary';
  traceSec.appendChild(traceMeta);
  root.appendChild(traceSec);

  let traceEvents = [];
  function renderTrace() {
    const stage = stageSel.value;
    ttBody.textContent = '';
    let shown = 0;
    for (const ev of traceEvents) {
      if (stage && ev.stage !== stage) continue;
      shown++;
      const tr = doc.createElement('tr');
      const cells = [
        String(ev.seq), ev.stage, ev.label,
        ev.pageIndex != null ? String(ev.pageIndex) : '—',
        JSON.stringify(ev.payload || {})
      ];
      for (const c of cells) {
        const td = doc.createElement('td');
        td.textContent = c.length > 120 ? c.slice(0, 117) + '…' : c;
        tr.appendChild(td);
      }
      ttBody.appendChild(tr);
    }
    traceMeta.textContent = i18n.tF('{shown} אירועים מוצגים מתוך {traceEvents.length}', { shown: shown, 'traceEvents.length': traceEvents.length });
  }
  stageSel.addEventListener('change', renderTrace);

  // ============ סעיף 3: לוח הכיסוי (חשבונאות S1 — REQ-GOV-06) ============
  const covSec = doc.createElement('div');
  covSec.className = 'testing-section';
  const covHead = doc.createElement('h3');
  covHead.textContent = i18n.t('לוח כיסוי ואבחון');
  covSec.appendChild(covHead);
  const covGrid = doc.createElement('div');
  covGrid.className = 'coverage-grid';
  covSec.appendChild(covGrid);
  root.appendChild(covSec);

  function setResult(serializedResult, options) {
    lastResult = serializedResult;
    const report = serializedResult.report;
    // **E-02:** ממצאי המנוע (ledger) + ממצאי פלט עצמאיים (מנותחים מהמודל הסופי)
    const unifiedPages = (options && options.profile === 'unified' && options.pageModel && Array.isArray(options.pageModel.pages)) ? options.pageModel.pages : null;
    pmPages = unifiedPages || (serializedResult.pageModel && Array.isArray(serializedResult.pageModel.pages) ? serializedResult.pageModel.pages : null) || serializedResult.pages || [];
    const ledgerFindings = ((report && report.findings) || []).map(f => ({
      ...f, source: 'ledger',
      severity: f.severity || severityOf(f.kind),
      kindHe: f.kindHe || GEOM_KIND_NAMES[f.kind] || f.kind
    }));
    const outputFindings = analyzeOutputFindings(serializedResult.pages || [], pmPages);
    findings = [...ledgerFindings, ...outputFindings];
    rebuildKindFilter();
    renderFindings();

    // **E-02 (V18):** מעקב לפי פרק — גבולות פרקים מכותרות המודל (H0/H1; אם אין — H2)
    chapters = deriveChapters(pmPages);
    renderChapters();

    // שלבי המסלול הקיימים → בורר
    traceEvents = (serializedResult.trace && serializedResult.trace.events) || [];
    const stages = [...new Set(traceEvents.map(e => e.stage))];
    stageSel.textContent = '';
    {
      const o = doc.createElement('option');
      o.setAttribute('value', ''); o.textContent = i18n.t('כל השלבים');
      stageSel.appendChild(o);
    }
    for (const s of stages) {
      const o = doc.createElement('option');
      o.setAttribute('value', s); o.textContent = s;
      stageSel.appendChild(o);
    }
    renderTrace();

    // ---- לוח הכיסוי: סיווג מפורש לכל עמוד (evaluated / excluded+reason) ----
    // **9c.3:** המקור הקנוני לפי הפרופיל — עמודי ה-PageModel במאוחד
    // (type/index בכל עמוד מודל), עמודי התוצאה במורשת. אין תלות ב-result.pages
    // כשהפרופיל המאוחד פעיל.
    const pages = unifiedPages || serializedResult.pages || [];
    const byType = {};
    let inScope = 0, structural = 0;
    const structuralReasons = [];
    for (const pg of pages) {
      byType[pg.type] = (byType[pg.type] || 0) + 1;
      if (STRUCTURAL_TYPES.has(pg.type)) {
        structural++;
        structuralReasons.push({ page: pg.index, type: pg.type, reason: 'עמוד מבני — מחוץ לזרימת הגוף (שער/תוכן/הערות/מילוי)' });
      } else {
        inScope++;
      }
    }
    const findingsByPage = new Map();
    for (const f of findings) if (f.page != null) findingsByPage.set(f.page, (findingsByPage.get(f.page) || 0) + 1);
    const cleanInScope = inScope - [...findingsByPage.keys()].filter(p => p < pages.length && !STRUCTURAL_TYPES.has(pages[p] && pages[p].type)).length;

    const lifecycle = serializedResult.ledgerSummary || {};
    covGrid.textContent = '';
    const addCard = (label, value, cls) => {
      const card = doc.createElement('div');
      card.className = `coverage-card ${cls || ''}`;
      const v = doc.createElement('div'); v.className = 'coverage-value'; v.textContent = value;
      const l = doc.createElement('div'); l.className = 'coverage-label'; l.textContent = label;
      card.appendChild(v); card.appendChild(l);
      covGrid.appendChild(card);
    };
    addCard('סה"כ עמודים', String(pages.length));
    addCard('עמודי גוף נבדקו', String(inScope), 'ok');
    addCard('עמודים מבניים (פטורים בסיבה)', String(structural), 'muted');
    addCard('עמודי גוף נקיים ממצאים', String(Math.max(0, cleanInScope)), 'ok');
    const severeCount = findings.filter(f => f.severity === 'severe').length;
    addCard('ממצאים (מתוכם חמורים)', `${findings.length} (${severeCount})`, severeCount ? 'err' : 'ok');
    addCard('אירועי מסלול שנשמטו', String(serializedResult.droppedEvents != null ? serializedResult.droppedEvents : 0),
      serializedResult.droppedEvents === 0 ? 'ok' : 'err');
    addCard('דטרמיניסטיות (hash)', serializedResult.deterministic ? 'אומת' : 'נכשל!', serializedResult.deterministic ? 'ok' : 'err');
    addCard('שימור תוכן', serializedResult.contentPreserved ? 'שלם' : 'חריגה!', serializedResult.contentPreserved ? 'ok' : 'err');
    addCard('ניטרליות גיאומטריה (CP4==CP5)', serializedResult.geometryNeutralVerified ? 'אומתה' : 'נכשלה!', serializedResult.geometryNeutralVerified ? 'ok' : 'err');

    // מחזור חיים (lifecycle) — ספירה לפי מצב
    const life = doc.createElement('div');
    life.className = 'coverage-lifecycle';
    life.textContent = 'מחזור חיים: ' + (Object.entries(lifecycle).map(([k, v]) => `${STATUS_HE[k] || k}: ${v}`).join(' · ') || 'אין ממצאים');
    covGrid.appendChild(life);

    // פירוט פטורים — שקיפות מלאה (שיעור 17/18: אין "כיסוי מלא" בלי הסבר)
    if (structuralReasons.length) {
      const det = doc.createElement('details');
      det.className = 'coverage-details';
      const sum = doc.createElement('summary');
      sum.textContent = i18n.tF('פירוט {structuralReasons.length} עמודים פטורים מבדיקת זרימת גוף', { 'structuralReasons.length': structuralReasons.length });
      det.appendChild(sum);
      for (const r of structuralReasons) {
        const d = doc.createElement('div');
        d.className = 'coverage-reason';
        d.textContent = i18n.tF('עמוד {page} ({type}): {reason}', { page: r.page + 1, type: r.type, reason: r.reason });
        det.appendChild(d);
      }
      covGrid.appendChild(det);
    }
  }

  /** **E-02 (V18):** גבולות פרקים מכותרות המודל — H0/H1 (ספר/פרק); אם אין כאלה — H2 (סימן). */
  function deriveChapters(pages) {
    if (!pages || !pages.length) return [];
    let h01 = 0, h2 = 0;
    for (const p of pages) {
      for (const ln of (p.lines || [])) {
        if (ln.kind !== 'heading') continue;
        if ((ln.level != null && ln.level <= 1)) h01++;
        else if (ln.level === 2) h2++;
      }
    }
    const useH01 = h01 > 0;
    const out = [];
    for (const p of pages) {
      for (const ln of (p.lines || [])) {
        if (ln.kind !== 'heading') continue;
        const lvl = ln.level != null ? ln.level : 9;
        if (useH01 ? (lvl <= 1) : (lvl === 2)) {
          out.push({
            title: ((ln.words || []).map(w => w.text).join(' ') || '').trim().slice(0, 60) || ('עמוד ' + (p.index + 1)),
            startPage: p.index
          });
        }
      }
    }
    const last = pages.length - 1;
    if (!out.length) return [{ title: 'הספר כולו', startPage: 0, endPage: last }];
    for (let i = 0; i < out.length; i++) out[i].endPage = (i + 1 < out.length) ? out[i + 1].startPage : last;
    return out;
  }

  // ============ **E-02 (V18):** ייצוא דוח HTML ממורקר ============
  function exportHtmlReport() {
    const esc = (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const all = currentFindings().slice().sort(cmpFindings);
    const severe = all.filter(f => f.severity === 'severe').length;
    const medium = all.filter(f => f.severity === 'medium').length;
    const gen = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const rows = all.map(f => `<tr><td>${esc(f.kindHe || f.kind)}</td>` +
      `<td><span class="sev ${esc(f.severity)}">${esc(sevLabel(f.severity))}</span></td>` +
      `<td>${f.page != null ? f.page + 1 : '—'}</td><td>${esc(STATUS_HE[f.status] || f.status || '—')}</td>` +
      `<td>${esc(f.source === 'output' ? 'פלט' : 'מנוע')}</td><td dir="ltr">${esc(f.id)}</td></tr>`).join('\n');
    const chRows = chapters.map(ch => {
      const inRange = findings.filter(f => f.source === 'output' && f.page != null && f.page >= ch.startPage && f.page <= ch.endPage);
      return `<tr><td>${esc(ch.title)}</td><td>${ch.startPage + 1}–${ch.endPage + 1}</td>` +
        `<td>${inRange.filter(f => f.severity === 'severe').length}</td><td>${inRange.filter(f => f.severity === 'medium').length}</td></tr>`;
    }).join('\n');
    const html = `<!DOCTYPE html>
<html lang="he" dir="rtl"><head><meta charset="utf-8">
<title>דוח ממצאי בדיקה — מעמד ${esc(lastResult && lastResult.layoutHash ? lastResult.layoutHash.slice(0, 8) : '')}</title>
<style>
body{font-family:'Segoe UI',Arial,sans-serif;direction:rtl;margin:24px;color:#222;background:#fdfcf9}
h1{font-size:1.2rem} h2{font-size:1rem;margin-top:24px}
table{border-collapse:collapse;width:100%;font-size:.85rem;margin-top:8px}
th,td{border:1px solid #ddd;padding:4px 8px;text-align:right}
th{background:#f2efe9}
.sev{padding:1px 8px;border-radius:10px;font-size:.75rem}
.sev.severe{background:#ffd9d9;color:#a00;font-weight:700}
.sev.medium{background:#fff1cc;color:#7a5200}
.sev.diagnostic{background:#eee;color:#666}
.meta{color:#666;font-size:.8rem}
</style></head><body>
<h1>דוח ממצאי בדיקה</h1>
<p class="meta">נוצר: ${esc(gen)} · עמודים: ${esc(String((lastResult && lastResult.pages ? lastResult.pages.length : (pmPages ? pmPages.length : 0))))} ·
שימור תוכן: ${esc(lastResult && lastResult.contentPreserved ? 'שלם' : 'חריגה')} ·
ממצאים מוצגים: ${all.length} (חמור ${severe}, בינוני ${medium})</p>
<h2>מעקב לפי פרק</h2>
<table><thead><tr><th>פרק</th><th>עמודים</th><th>חמור (פלט)</th><th>בינוני (פלט)</th></tr></thead><tbody>${chRows}</tbody></table>
<h2>ממצאים</h2>
<table><thead><tr><th>סוג</th><th>חומרה</th><th>עמוד</th><th>מצב</th><th>מקור</th><th>מזהה</th></tr></thead><tbody>${rows}</tbody></table>
<p class="meta">מקור «מנוע» — מה-ledger (עמודי מתכנן). מקור «פלט» — ניתוח עצמאי של הפלט הסופי (אינדקסים מדויקים).</p>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = 'דוח-ממצאי-בדיקה.html';
    doc.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 0);
  }

  // ================= S11 + B-01 (D-134): המלצות עריכה עם הוכחה =================
  const recsWrap = doc.createElement('section');
  recsWrap.className = 'recommendations';
  recsWrap.setAttribute('aria-label', i18n.t('המלצות עריכה עם הוכחה'));
  const recsTitle = doc.createElement('h3');
  recsTitle.textContent = i18n.t('המלצות עריכה (עם הוכחת reflow חיה — בלי הוכחה לא מוצג)');
  recsWrap.appendChild(recsTitle);

  const recsControls = doc.createElement('div');
  recsControls.className = 'testing-filter-row recommendations-controls';
  const recsComputeBtn = doc.createElement('button');
  recsComputeBtn.type = 'button';
  recsComputeBtn.className = 'btn';
  recsComputeBtn.dataset.action = 'compute-recommendations';
  recsComputeBtn.textContent = i18n.t('חשב המלצות');
  recsComputeBtn.setAttribute('aria-label', i18n.t('חשב המלצות עריכה על התוצאה האחרונה'));
  recsComputeBtn.addEventListener('click', () => opts.onComputeRecommendations && opts.onComputeRecommendations({ force: false }));

  const recsCancelBtn = doc.createElement('button');
  recsCancelBtn.type = 'button';
  recsCancelBtn.className = 'btn btn--cancel';
  recsCancelBtn.dataset.action = 'cancel-recommendations';
  recsCancelBtn.textContent = i18n.t('בטל');
  recsCancelBtn.setAttribute('aria-label', i18n.t('בטל חישוב המלצות עריכה'));
  recsCancelBtn.hidden = true;
  recsCancelBtn.disabled = true;
  recsCancelBtn.addEventListener('click', () => opts.onCancelRecommendations && opts.onCancelRecommendations());

  const recsStatus = doc.createElement('span');
  recsStatus.className = 'testing-summary recommendations-status';
  recsStatus.setAttribute('role', 'status');

  recsControls.appendChild(recsComputeBtn);
  recsControls.appendChild(recsCancelBtn);
  recsControls.appendChild(recsStatus);
  recsWrap.appendChild(recsControls);

  const recsList = doc.createElement('div');
  recsList.className = 'recommendations-list';
  recsWrap.appendChild(recsList);
  root.appendChild(recsWrap);

  function setRecommendationsState(state, detail) {
    if (state === 'running') {
      recsComputeBtn.disabled = true;
      recsCancelBtn.hidden = false;
      recsCancelBtn.disabled = false;
      recsStatus.textContent = detail || 'מחשב המלצות עריכה…';
    } else if (state === 'scheduled') {
      recsComputeBtn.disabled = false;
      recsCancelBtn.hidden = false;
      recsCancelBtn.disabled = false;
      recsStatus.textContent = detail || 'מתוזמן חישוב המלצות שקט ברקע…';
    } else if (state === 'error') {
      recsComputeBtn.disabled = !lastResult;
      recsCancelBtn.hidden = true;
      recsCancelBtn.disabled = true;
      recsStatus.textContent = detail || 'שגיאה בחישוב המלצות.';
    } else {
      recsComputeBtn.disabled = !lastResult;
      recsCancelBtn.hidden = true;
      recsCancelBtn.disabled = true;
      recsStatus.textContent = detail || '';
    }
  }

  function formatNonComputedReasonHe(recsResult) {
    const r = String((recsResult && recsResult.reason) || '');
    const m = /^doc-size-guard:(\d+)>(\d+)$/.exec(r);
    if (m) {
      return {
        isGuard: true,
        limit: Number(m[2]),
        text: i18n.tF('המלצות אינן מחושבות אוטומטית מעל {limit} עמודים (מסמך זה: {pages} עמודים) — שומר ביצועים.', { limit: m[2], pages: m[1] })
      };
    }
    if (r === 'cancelled') return { isGuard: false, text: 'חישוב ההמלצות בוטל.' };
    if (r === 'no-result') return { isGuard: false, text: 'אין תוצאת עימוד בזיכרון — הפעילו עימוד לפני חישוב המלצות.' };
    return { isGuard: false, text: i18n.tF('המלצות לא חושבו ({reason}). ניתן ללחוץ «חשב המלצות».', { reason: r || i18n.t('לא ידוע') }) };
  }

  function setRecommendations(recsResult) {
    recsList.textContent = '';
    if (!recsResult) {
      const d = doc.createElement('div');
      d.className = 'recommendations-none';
      d.textContent = i18n.t('המלצות עריכה אינן רצות בזמן העימוד לשמירת מהירות. לחצו «חשב המלצות» לחישוב על התוצאה הנוכחית.');
      recsList.appendChild(d);
      return;
    }
    const head = doc.createElement('div');
    head.className = 'recommendations-head';
    head.setAttribute('role', 'status');
    let guardInfo = null;
    if (recsResult.computed && recsResult.recommendations.length) {
      head.textContent = i18n.tF('חושבו {recsResult.recommendations.length} המלצות מוכחות ({recsResult.dryRuns} הרצות בדיקה; {recsResult.rejected} מועמדות נפסלו בהיעדר הוכחה).', { 'recsResult.recommendations.length': recsResult.recommendations.length, 'recsResult.dryRuns': recsResult.dryRuns, 'recsResult.rejected': recsResult.rejected });
    } else if (recsResult.computed) {
      head.textContent = i18n.t('אין המלצות עריכה כרגע — אין ממצאים המקבלים המלצה, או שאף עריכה לא עברה את מבחן ההוכחה.');
    } else {
      guardInfo = formatNonComputedReasonHe(recsResult);
      head.textContent = guardInfo.text;
    }
    recsList.appendChild(head);
    if (guardInfo && guardInfo.isGuard && opts.onComputeRecommendations) {
      const forceBtn = doc.createElement('button');
      forceBtn.type = 'button';
      forceBtn.className = 'btn btn--ghost';
      forceBtn.dataset.action = 'force-recommendations';
      forceBtn.textContent = i18n.tF('חשב בכל זאת (עקיפת שומר {guardInfo.limit} עמ׳)', { 'guardInfo.limit': guardInfo.limit });
      forceBtn.addEventListener('click', () => opts.onComputeRecommendations({ force: true }));
      recsList.appendChild(forceBtn);
    }
    for (const rec of recsResult.recommendations || []) {
      const card = doc.createElement('article');
      card.className = 'recommendation-card';
      card.dataset.recId = rec.id;

      const what = doc.createElement('div');
      what.className = 'recommendation-what';
      const kindHe = rec.finding.kind === 'runt-line' ? 'שורת שדון' : rec.finding.kind === 'column-imbalance' ? 'אי־איזון טורים' : 'הכלה';
      what.textContent = i18n.tF('{kind} בעמוד {page} → הצעה: {desc}', { kind: kindHe, page: (rec.finding.page || 0) + 1, desc: rec.edit.description });
      card.appendChild(what);

      const diff = doc.createElement('div');
      diff.className = 'recommendation-diff';
      const before = doc.createElement('div');
      before.className = 'recommendation-diff-side recommendation-diff-before';
      before.textContent = i18n.tF('לפני: {rec.edit.before}', { 'rec.edit.before': rec.edit.before });
      const after = doc.createElement('div');
      after.className = 'recommendation-diff-side recommendation-diff-after';
      after.textContent = i18n.tF('אחרי: {rec.edit.after}', { 'rec.edit.after': rec.edit.after });
      diff.appendChild(before); diff.appendChild(after);
      card.appendChild(diff);

      const proof = doc.createElement('div');
      proof.className = 'recommendation-proof';
      proof.textContent = `✓ הוכחה: ${rec.proof.beforeHash.slice(0, 12)}… → ${rec.proof.afterHash.slice(0, 12)}… · הממצא ${rec.proof.removedFinding} הוסר · ממצאים חדשים: 0 · עמודים ${rec.proof.pagesBefore}→${rec.proof.pagesAfter}`;
      card.appendChild(proof);

      const apply = doc.createElement('button');
      // **D-191:** ✔ → check (וי קווי בעיגול).
      apply.type = 'button'; apply.className = 'btn btn--ghost btn--icon-label';
      apply.appendChild(createUiIcon(doc, 'check', 14));
      apply.appendChild(doc.createTextNode(i18n.t(' החל עריכה במקור')));
      apply.setAttribute('aria-label', i18n.t('החלת ההמלצה על טקסט המקור'));
      apply.addEventListener('click', () => opts.onApplyRecommendation && opts.onApplyRecommendation(rec));
      card.appendChild(apply);
      recsList.appendChild(card);
    }
  }

  return { root, setResult, setRecommendations, setRecommendationsState };
}

module.exports = { buildTestingTab, STATUS_HE };
