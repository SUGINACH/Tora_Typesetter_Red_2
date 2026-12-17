// ui/precise/proof-layout.js — «הגהת העימוד»: מפת המתיחות, והצעות להוספה, למחיקה ולראשי תיבות
//
// המפה והניסיונות מחושבים ב-Worker על העימוד האחרון (audit/proof-runner). כאן תצוגה בלבד:
// שום דבר בספר אינו משתנה בלי לחיצה, והחלה משנה את הטקסט ולא מעמדת.
'use strict';

const i18n = require('./i18n');

const KINDS = {
  widow: { he: 'שורה יתומה', sev: 'sev-severe' },
  hole: { he: 'חלל בתחתית העמוד', sev: 'sev-severe' },
  columns: { he: 'טורים לא שווים', sev: 'sev-medium' },
  bottom: { he: 'מתיחה לתחתית העמוד', sev: 'sev-medium' },
  short: { he: 'שורה אחרונה קצרה', sev: 'sev-diagnostic' },
  sparse: { he: 'שורות דלילות', sev: 'sev-diagnostic' }
};
const LAYOUT = ['widow', 'hole', 'columns', 'bottom'];
const PAGE = 60;
const WORD = 5.2; // אותיות למילה, כולל הרווח — להערכה במילים בלבד

const mm = (px) => Math.max(1, Math.round(px * 25.4 / 96));

/**
 * @param {Document} doc
 * @param {{el:Function, button:Function, state:()=>{ready:boolean,fresh:boolean},
 *   requestMap:()=>Promise<object>, requestSuggest:(item:object, o:object)=>{promise:Promise<object>, cancel:()=>void},
 *   pageLabel:(i:number)=>string, onPage:(i:number)=>void, onParagraph:(s:object)=>void, onApply:(s:object)=>void,
 *   onProofPdf:()=>void, getAbbreviations:()=>{on:boolean,text:string}, setAbbreviations:(a:object)=>void}} o
 */
function buildProofLayout(doc, o) {
  const { el, button } = o;
  const root = el('div', 'proof-layout');
  const summary = el('div', 'proof-summary');
  summary.setAttribute('role', 'status');
  root.appendChild(summary);

  const bar = el('div', 'testing-filter-row');
  const sel = el('select');
  sel.setAttribute('aria-label', i18n.t('סינון לפי סוג ממצא'));
  for (const [v, he] of [['layout', 'בעיות עימוד'], ['short', KINDS.short.he], ['sparse', KINDS.sparse.he]]) {
    const op = el('option', null, i18n.t(he)); op.value = v; sel.appendChild(op);
  }
  sel.addEventListener('change', () => { shown = PAGE; render(); });
  const allBtn = button('', 'proof-suggest-all', () => (running ? stop() : suggestAll()), 'check');
  const pdfBtn = button(i18n.t('PDF למגיה'), 'proof-pdf', () => o.onProofPdf(), 'pdf');
  pdfBtn.title = i18n.t('עותק להגהה: מספר ליד כל שורה חמישית, וסימון המקומות שדורשים מבט. ה-PDF להדפסה אינו משתנה.');
  bar.appendChild(sel); bar.appendChild(allBtn); bar.appendChild(pdfBtn);
  root.appendChild(bar);

  const list = el('div', 'proof-list');
  root.appendChild(list);
  const moreBtn = button('', 'proof-more', () => { shown += PAGE; render(); });
  root.appendChild(moreBtn);

  // רשימת ראשי התיבות — לעריכת הכותב
  const abbr = el('details', 'proof-abbr');
  abbr.appendChild(el('summary', null, i18n.t('הצעות מראשי תיבות')));
  const useLabel = el('label', 'proof-check');
  const use = el('input'); use.type = 'checkbox';
  useLabel.appendChild(use);
  useLabel.appendChild(el('span', null, i18n.t('להציע גם פתיחה וקיצור של ראשי תיבות מהרשימה')));
  abbr.appendChild(useLabel);
  abbr.appendChild(el('p', 'proof-item__msg', i18n.t('זו טיוטה: כדאי לעבור עליה לפני ההפעלה. בכל שורה ראשי התיבות, סימן שווה והנוסח המלא. ראשי תיבות שיש להם כמה פירושים כדאי להשאיר בחוץ.')));
  const area = el('textarea');
  area.rows = 8; area.dir = 'rtl';
  area.setAttribute('aria-label', i18n.t('רשימת ראשי התיבות להחלפה'));
  const saveAbbr = () => { o.setAbbreviations({ on: use.checked, text: area.value }); found.clear(); render(); };
  area.addEventListener('change', saveAbbr);
  use.addEventListener('change', saveAbbr);
  abbr.appendChild(area);
  root.appendChild(abbr);

  let map = null, loading = false, error = '';
  let shown = PAGE;
  let found = new Map();   // מפתח ממצא → תוצאת הניסיונות
  let running = null;      // {key, cancel, trials, all}

  const keyOf = (it) => `${it.page}|${LAYOUT.includes(it.kind) ? 'layout' : it.kind + '|' + (it.text || '')}`;

  /** עימוד חדש — המפה וההצעות הקודמות אינן תקפות. */
  function reset() { stop(); map = null; error = ''; found = new Map(); shown = PAGE; if (visible()) refresh(); }
  const visible = () => !!root.parentNode && !root.parentNode.hidden && root.parentNode.parentNode.classList.contains('active');

  function refresh() {
    const a = o.getAbbreviations();
    area.value = a.text; use.checked = a.on;
    const st = o.state();
    if (st.ready && st.fresh && !map && !loading) {
      loading = true;
      o.requestMap().then((m) => { map = m; error = ''; }, (e) => { error = e && e.message ? e.message : String(e); })
        .then(() => { loading = false; render(); });
    }
    render();
  }

  /** כרטיסים: עמוד אחד לכל בעיות העימוד שבו; בשורות קצרות — כרטיס לכל שורה. */
  function cards() {
    if (!map) return [];
    const mode = sel.value;
    const out = [];
    for (const p of map.pages) {
      if (mode === 'layout') {
        const items = p.items.filter((x) => LAYOUT.includes(x.kind));
        if (items.length) out.push({ page: p.page, items, weight: items.reduce((s, x) => s + x.weight, 0), can: true });
      } else for (const x of p.items) if (x.kind === mode) out.push({ page: p.page, items: [x], weight: x.weight, can: mode === 'short' });
    }
    return out.sort((a, b) => (mode === 'short' ? a.page - b.page : b.weight - a.weight || a.page - b.page));
  }

  function describe(x) {
    const side = x.col == null ? '' : x.col === 0 ? i18n.t('בטור הימני') : i18n.t('בטור השמאלי');
    const where = side ? side + ': ' : '';
    switch (x.kind) {
      case 'hole': return where + i18n.tF('נשאר מקום ריק של {n} מ״מ.', { n: mm(x.px) });
      case 'columns': return x.left > 5 ? i18n.tF('הטור הקצר נמתח, ועדיין נשאר הפרש של {n} מ״מ בין הטורים.', { n: mm(x.left) })
        : i18n.t('הטורים יושרו, אבל במתיחה שקרובה לגבול המותר.');
      case 'bottom': return where + (x.left > 5 ? i18n.tF('השורות האחרונות נמתחו עד הגבול, ועדיין חסרים {n} מ״מ עד התחתית.', { n: mm(x.left) })
        : i18n.t('השורות האחרונות נמתחו כמעט עד הגבול כדי להגיע לתחתית.'));
      case 'widow': return where + (x.where === 'top' ? i18n.tF('סוף הפסקה «{t}» נמצא לבדו בראש הטור.', { t: x.text }) : i18n.tF('תחילת הפסקה «{t}» נמצאת לבדה בתחתית הטור.', { t: x.text }));
      case 'short': return where + i18n.tF('השורה האחרונה של הפסקה היא רק «{t}».', { t: x.text });
      default: return i18n.tF('{n} שורות עם רווחים גדולים בין המילים.', { n: x.n });
    }
  }

  const words = (n) => Math.max(1, Math.round(n / WORD));
  function amountText(s) {
    const p = { a: s.from, b: s.to, wa: words(s.from), wb: words(s.to), h: s.head };
    const same = s.from === s.to, wSame = p.wa === p.wb;
    const range = same ? i18n.tF('כ-{a} אותיות', p) : i18n.tF('{a} עד {b} אותיות', p);
    const w = p.wb === 1 ? i18n.t('כמילה אחת') : wSame ? i18n.tF('כ-{wa} מילים', p) : i18n.tF('כ-{wa} עד {wb} מילים', p);
    return `${s.kind === 'add' ? i18n.t('להוסיף') : i18n.t('למחוק')} ${range} (${w}) ${i18n.tF('בפסקה «{h}…»', p)}`;
  }

  function fail(reason) {
    if (reason === 'cancelled') return i18n.t('הבדיקה נעצרה.');
    if (reason === 'chapter' || reason === 'mapping' || reason === 'differs') return i18n.t('אי אפשר לבדוק את הפרק הזה לבדו, ולכן אין הצעה.');
    return i18n.t('לא נמצא שינוי קטן שפותר את הבעיה בלי ליצור אחרת.');
  }

  function suggestionEl(s) {
    const row = el('div', 'proof-sug');
    const txt = s.kind === 'abbr'
      ? i18n.tF('בלי לשנות תוכן, בפסקה «{h}…»: {c}', { h: s.head, c: s.changes.map(([a, b]) => `${a} ← ${b}`).join(', ') })
      : amountText(s);
    row.appendChild(el('span', 'proof-sug__text', txt + (s.pagesDelta ? ' ' + (s.pagesDelta > 0 ? i18n.t('הפרק יתארך בעמוד.') : i18n.t('הפרק יתקצר בעמוד.')) : '')));
    const fresh = o.state().fresh;
    const b = s.kind === 'abbr'
      ? button(i18n.t('החל'), 'proof-apply', () => o.onApply(s), 'check')
      : button(i18n.t('לפסקה'), 'proof-paragraph', () => o.onParagraph(s));
    b.disabled = !fresh;
    row.appendChild(b);
    return row;
  }

  function card(c) {
    const art = el('article', 'proof-item');
    art.dataset.page = String(c.page);
    const head = el('div', 'proof-item__head');
    const worst = c.items.slice().sort((a, b) => Object.keys(KINDS).indexOf(a.kind) - Object.keys(KINDS).indexOf(b.kind))[0];
    head.appendChild(el('span', 'sev-badge ' + KINDS[worst.kind].sev, i18n.t(KINDS[worst.kind].he)));
    const go = el('button', 'proof-page', i18n.tF('עמוד {p}', { p: o.pageLabel(c.page) }));
    go.type = 'button'; go.dataset.action = 'proof-page'; go.title = i18n.t('הצגת העמוד');
    go.addEventListener('click', () => o.onPage(c.page));
    head.appendChild(go);
    art.appendChild(head);
    for (const x of c.items) art.appendChild(el('div', 'proof-item__msg', describe(x)));
    if (!c.can) return art;
    const key = keyOf(c.items[0]);
    const r = found.get(key);
    if (r) {
      if (!r.suggestions.length) art.appendChild(el('div', 'proof-item__msg proof-sug--none', fail(r.reason)));
      r.suggestions.forEach((s) => art.appendChild(suggestionEl(s)));
    } else if (running && running.key === key) {
      art.appendChild(el('div', 'proof-item__msg proof-sug--none', i18n.tF('בודק הצעות… ({n} ניסיונות)', { n: running.trials })));
    } else {
      const actions = el('div', 'proof-item__actions');
      const b = button(i18n.t('מצא הצעה'), 'proof-suggest', () => suggest(c.items[0]));
      b.disabled = !!running || !o.state().fresh;
      actions.appendChild(b);
      art.appendChild(actions);
    }
    return art;
  }

  async function suggest(item, all) {
    const key = keyOf(item);
    const req = o.requestSuggest(item, { onProgress: (m) => { if (running && running.key === key) { running.trials = m.trials; progress(); } } });
    const me = running = { key, cancel: req.cancel, trials: 0, all: !!all };
    render();
    let r;
    try { r = await req.promise; } catch (e) { r = { suggestions: [], reason: 'error' }; }
    if (running !== me) return false;
    running = null;
    if (r.reason !== 'cancelled') found.set(key, r);
    render();
    return r.reason !== 'cancelled';
  }

  async function suggestAll() {
    const todo = cards().filter((c) => c.can && !found.has(keyOf(c.items[0])));
    for (const c of todo) if (!(await suggest(c.items[0], true)) || !o.state().fresh) return;
  }

  function stop() {
    if (!running) return;
    const r = running; running = null;
    r.cancel();
    render();
  }

  /** עדכון המונה בלבד, בלי לבנות את הרשימה מחדש. */
  function progress() {
    const n = list.querySelector ? list.querySelector('.proof-sug--none.is-run') : null;
    if (n) n.textContent = i18n.tF('בודק הצעות… ({n} ניסיונות)', { n: running.trials });
    else render();
  }

  function render() {
    const st = o.state();
    summary.textContent = '';
    list.textContent = '';
    const cs = cards();
    if (!st.ready) summary.textContent = i18n.t('מפת המתיחות מוצגת אחרי עימוד הספר (⚡).');
    else if (!map && error) summary.textContent = i18n.tF('בניית המפה נכשלה: {e}', { e: error });
    else if (!map) summary.textContent = st.fresh ? i18n.t('בונה את מפת המתיחות…') : i18n.t('הספר השתנה מאז העימוד. יש לעמד מחדש (⚡) כדי לראות את המפה.');
    else {
      if (!st.fresh) summary.appendChild(el('span', 'proof-stale', i18n.t('הספר השתנה מאז העימוד. המפה תתעדכן אחרי עימוד מחדש (⚡).')));
      const bad = map.pages.filter((p) => p.items.some((x) => LAYOUT.includes(x.kind))).length;
      if (!bad) summary.appendChild(el('span', null, i18n.tF('בכל {n} עמודי הספר אין בעיות עימוד.', { n: map.bodyPages })));
      else summary.appendChild(el('span', null, i18n.tF('{n} עמודים מתוך {m} דורשים מבט.', { n: bad, m: map.bodyPages })));
      for (const k of LAYOUT) if (map.counts[k]) summary.appendChild(el('span', 'sev-badge ' + KINDS[k].sev, `${i18n.t(KINDS[k].he)}: ${map.counts[k]}`));
    }
    bar.hidden = !map;
    for (const op of Array.from(sel.childNodes)) { // כמה יש מכל סוג
      const n = !map ? 0 : op.value === 'layout' ? map.pages.filter((p) => p.items.some((x) => LAYOUT.includes(x.kind))).length : map.counts[op.value] || 0;
      op.textContent = `${i18n.t(op.value === 'layout' ? 'בעיות עימוד' : KINDS[op.value].he)} (${n})`;
    }
    const left = cs.filter((c) => c.can && !found.has(keyOf(c.items[0]))).length;
    allBtn.hidden = !map || (!running && left < 2);
    allBtn.disabled = !running && !st.fresh;
    pdfBtn.disabled = !st.fresh;
    allBtn.lastChild.textContent = running ? i18n.t('עצירה') : i18n.tF('מצא הצעות לכל {n}', { n: left });
    for (const c of cs.slice(0, shown)) list.appendChild(card(c));
    if (running) for (const n of Array.from(list.querySelectorAll ? list.querySelectorAll('.proof-sug--none') : [])) if (n.parentNode && !found.has(running.key) && n.textContent.indexOf('…') > 0) n.className += ' is-run';
    moreBtn.hidden = cs.length <= shown;
    moreBtn.lastChild.textContent = i18n.tF('להציג עוד (נשארו {n})', { n: cs.length - shown });
  }

  return { root, refresh, reset, getMap: () => map };
}

module.exports = { buildProofLayout };
