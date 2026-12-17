// src/engine/decoration/toc-builder.js — TOC general/detail pages, streams, dots, anchors (REQ-HDR-05, S9)
'use strict';
const { isImudProfile } = require('../layout/page-templates'); // **C-09 / D-131:** מקור יחיד לפרופיל (במקום בדיקת _layout-profile/_imudRaw)

/**
 * **S9 (D-62) — עמודי תוכן־העניינים אמיתיים.** עד S8 נבנו רשומות בלבד (r.toc) בלי
 * עמודים; בכל הגרסאות הישנות ה‑TOC נבנה ב‑DOM לאחר העימוד (renderPaginatedTOC של IMUD)
 * וסבל מגלישות/תליה (F: "TOC hanging" — שורת קטלוג שתקעה את העימוד).
 *
 * מודל: (1) buildTocModel — רשומות לפי רמות + הצמדת רשומות inline לשורת ההורה
 * הקודמת (S77/D-117); (2) buildTocPages — זרימת בלוקים לעמודי toc-general/
 * toc-detail אמיתיים במדידה מראש; (3) insertTocPages — הכנסה מבנית לפני צילום hash
 * ה‑CP4 (כמו שערי S8) + בניית תבניות מחדש לפי הזוגיות הסופית (D-63); (4)
 * resolveTocTargets — עוגן + תווית גיליון לפי המספור הסופי (REQ-HDR-05).
 *
 * **D-117 (29.11 — זרם האינליין, מכויל מ"דוגמא לתוכן עניינים.pdf" שהוגשה ע"י
 * המשתמש):** עד כאן רשומות inline רצופות נאגדו לשורת־קבוצה נפרדת — טקסטים
 * משורשרים ' | ' בלי עמודים, וכל התוויות נדחסו לעמודת המספר. הייחוס מציג מבנה
 * אחר: לכל כותרת הורה (H1/H2) שורה משלה (כותרת מימין, עמוד בעמודת המספר
 * משמאל), ומתחתיה זורם **זרם** של כל תתי־הכותרות (H3+) כפסקה אחת — כל פריט
 * «כותרת – עמוד», מופרד במקצוע «|» (9pt), נעטף על פני שורות בפס 21px (העטיפה
 * יכולה לחתוך גם באמצע פריט — כותרת בסוף שורה ועמודה בראשית הבאה, כמו במקור).
 * הזרם נמדד בשלב הבנייה עם **שמורת תווית** (הגימטריה הרחבה ביותר) — העטיפה
 * הסופית נעשית בהטבעה (stampTocLayout) עם התוויות האמיתיות; ההערכה השמרנית
 * מבטיחה שהעטיפה האמיתית לעולם לא תחרוג מהקיבולת שנקבעה בזרימת העמודים.
 *
 * **תקציב איטרציה (stuck guard):** TOC_MAX_ROWS/TOC_MAX_PAGES — חריגה ⇒ ממצא
 * toc-budget-exceeded ועצירה דטרמיניסטית. אף לולאה לא חסרת חסם.
 */

const { PAGE_TYPES, buildPageTemplate } = require('../layout/page-templates');
const {
  GEO, TOC_FIRST_TOP, TOC_CONT_TOP, TOC_STRETCH_BOTTOM, SZ_CORE, TOC_STREAM_PITCH,
  TOC_STREAM_TITLE_PITCH, TOC_STREAM_PIPE_PT
} = require('../core/imud-geometry');
const { tocGeometry, streamLevel, flowStream, MIN_SPLIT_LINES } = require('./toc-flow');

const TOC_MAX_ROWS = 20000;     // תקציב שורות כולל (general+detail)
const TOC_MAX_PAGES = 500;      // תקציב עמודי TOC כולל
const TOC_MAX_TITLE_LINES = 2;  // כותרת ארוכה: עטיפה עד 2 שורות; מעבר ⇒ קטיעה + ממצא
const DOTS_MIN_PX = 24;         // שטח מינימלי לנקודות מובילות
const LABEL_RESERVE_PX = 48;    // שמורת רוחב לתווית גיליון (נפתרת אחרי המספור)
const ROW_GAP_PX = 4;
const TITLE_SIZE_PT = 16;
const TITLE_MARGIN_PX = 24;
/** שמורת תווית לזרם האינליין בזמן הבנייה — הגימטריה הרחבה ביותר בספרים עד ~1200 עמ'. */
const STREAM_LABEL_RESERVE = 'תתת';

/** גודל גופן לרמה (ברירות מחדל V1/V2: gtoc 12/11/10.5/8.8 — D-62). */
function levelSizePt(level) {
  if (level <= 1) return 12;
  if (level === 2) return 11;
  if (level <= 6) return 10.5;
  return 8.8; // H7 — שורות צד
}
/**
 * **D-11 (T-5) — גופן שורת התוכן לרמה: מקור יחיד לבונה (מדידה/עימוד) ולמחתים (הצבה).**
 * סדר: toc-<general|detail>-level-N-font (הגדרה נפרדת) ← heading-N-font (ירושה, כמו
 * היום) ← f-gtoc-N / f-dtoc-N של המקור (_imudRaw) ← fallback של הקורא. ערך ריק בהגדרה
 * החדשה = ירושה מכוונת (D-119), ולכן ברירת המחדל זהה-פלט.
 * @param {object} settings
 * @param {'gtoc'|'dtoc'} prefix
 * @param {number} level
 * @param {string} [fallback] — משפחה של השורה/הבונה כשאין אף הגדרה
 * @returns {string|null}
 */
function tocLevelFamily(settings, prefix, level, fallback) {
  const s = settings || {};
  const first = (v) => String(v || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  const own = first(s[`toc-${prefix === 'dtoc' ? 'detail' : 'general'}-level-${level}-font`]);
  if (own) return own;
  const fromHeading = first(s[`heading-${level}-font`]);
  if (fromHeading) return fromHeading;
  const raw = s._imudRaw || {};
  return first(raw[`f-${prefix}-${level}`] || fallback) || null;
}

/**
 * **D-11 (T-5) + D-154 — סגנון כותרת עמודי התוכן: «כמו H2».** גופן: toc-title-font, וריק
 * = גופן ה-H2 (heading-2-font); גודל: toc-title-size-pt (17 = גודל ה-H2). בלי דגל bold —
 * כמו שורת H2 (גם מבטל את פער התצוגה/PDF של BOLD-PDF-01 בכותרת הזו).
 * @returns {{family: string|null, sizePt: number, bold: boolean}}
 */
function tocTitleStyle(settings, coreSizePt) {
  const s = settings || {};
  const first = (v) => String(v || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  const fam = first(s['toc-title-font']) || first(s['heading-2-font']);
  const size = Number(s['toc-title-size-pt']);
  return {
    family: fam || null,
    sizePt: Number.isFinite(size) && size > 0 ? size : (Number(coreSizePt) || 17),
    bold: false
  };
}

function levelIndentPx(level) {
  return (Math.max(1, Math.min(7, level)) - 1) * 16;
}

/** עטיפת כותרת: שורות מילים עד ‏2; מעבר ⇒ קטיעה בסימון '…'. מילה בודדת רחבה
 *  מהשורה אינה ניתנת לעטיפה — מסומנת truncated (הממצא נרשם ב‑rowHeightOf). */
function wrapTitle(text, availPx, sizePt, measure) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = [], curW = 0;
  let truncated = false;
  for (let wi = 0; wi < words.length; wi++) {
    const w = words[wi];
    const addW = measure(w, sizePt) + (cur.length ? measure(' ', sizePt) : 0);
    if (cur.length && curW + addW > availPx) {
      lines.push(cur.join(' '));
      cur = [w]; curW = measure(w, sizePt);
      if (lines.length >= TOC_MAX_TITLE_LINES) { truncated = true; break; } // שאר המילים נקצצות
    } else { cur.push(w); curW += addW; }
  }
  if (lines.length < TOC_MAX_TITLE_LINES && cur.length) lines.push(cur.join(' '));
  else if (cur.length) truncated = true; // נותרו מילים שלא נכנסו לתקציב השורות
  // מילה בודדת רחבה מהשורה — אינה עטיפה אפשרית:
  if (!truncated && lines.some(l => measure(l, sizePt) > availPx + 0.5)) truncated = true;
  if (truncated && lines.length) {
    lines[lines.length - 1] = lines[lines.length - 1] + ' …';
  }
  return { lines, truncated, full: !truncated };
}

/** הרכבת טקסט פריט זרם: «כותרת - עמוד» (בלי תווית ⇒ הכותרת לבדה). */
function streamItemText(it, label) {
  const l = label != null ? String(label) : (it.label != null ? String(it.label) : '');
  return l ? `${it.text} - ${l}` : String(it.text || '');
}

/**
 * **D-117 — עטיפת זרם האינליין לשורות (הערכה לקיבולת/פיצול):** פריטים
 * «כותרת - תווית» מופרדים ב-' | ', נעטפים בגבולות מילים על פני שורות ללא
 * הגבלת מספר. מחזיר `lastItemByLine` — אינדקס הפריט האחרון שהשלים מילים בכל
 * שורה — לחלוקת פריטים בין עמודים בפיצול בלוק ענק. פריט שנחתך באמצעו נסגר
 * תחת הפריט הקודם (הפיצול אינו מפריד מילים של אותו פריט בין עמודים).
 * @param {Array} items - רשומות inline
 * @param {number} availPx - רוחב הזרם
 * @param {Function} sizeOfItem - (it) => pt
 * @param {Function} measureOfItem - (it) => (text, sizePt) => px
 */
function wrapStreamItems(items, availPx, sizeOfItem, measureOfItem) {
  const lastItemByLine = [];
  let w = 0;            // רוחב השורה הנוכחית
  let lineOpen = false; // יש תוכן בשורה הנוכחית
  let curLast = -1;     // הפריט האחרון שהשלים מילים בשורה
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const size = sizeOfItem(it);
    const m = measureOfItem(it);
    const words = String(streamItemText(it, STREAM_LABEL_RESERVE)).split(/\s+/).filter(Boolean);
    if (lineOpen) w += m(' ', size) + m('|', TOC_STREAM_PIPE_PT) + m(' ', size);
    for (const word of words) {
      const wordW = m(word, size);
      const spaceW = w > 0 ? m(' ', size) : 0;
      if (w > 0 && availPx > 0 && w + spaceW + wordW > availPx) {
        // המילה לא נכנסת — סוגרים את השורה; הפריט ממשיך בשורה הבאה (בלי מקצוע)
        lastItemByLine.push(curLast);
        w = wordW; lineOpen = true;
      } else {
        w += spaceW + wordW;
      }
    }
    lineOpen = true;
    curLast = i;
  }
  lastItemByLine.push(curLast);
  return { lineCount: lastItemByLine.length, lastItemByLine };
}

/**
 * מודל TOC מרשימת כותרות. **D-117:** רשומת inline מוצמדת לשורת ההורה הקודמת
 * (כל רמה שהיא — כמו בייחוס: כל תתי-הכותרות זורמות מתחת להורה שלהן בסדר
 * המסמך). קבוצה עצמאית נוצרת רק כשהזרם נפתח לפני כל הורה (מסמך שנפתח ב-H3).
 * @param {Array} headings - [{level, text, tokenId, pageRef}]
 */
function buildTocModel(headings, settings) {
  const rows = [];
  let pendingGroup = null;
  const flushGroup = () => { if (pendingGroup && pendingGroup.items.length) { rows.push(pendingGroup); } pendingGroup = null; };
  for (const h of headings) {
    if (!settings[`toc-level-${h.level}-show`]) continue;
    const entry = {
      kind: 'entry', level: h.level, text: h.text,
      tokenId: h.tokenId, pageRef: h.pageRef,
      anchorId: `heading-tok-${h.tokenId}`,
      targetPage: null, label: '', rowNum: null, inline: false,
    };
    if (settings[`toc-level-${h.level}-inline`] === true) {
      entry.inline = true;
      const prev = rows.length ? rows[rows.length - 1] : null;
      if (prev && prev.kind === 'entry') {
        // **D-117:** הצמדה להורה — זרם אחד מעורב-רמות בסדר המסמך (כמו הייחוס)
        (prev.inlineItems = prev.inlineItems || []).push(entry);
      } else {
        (pendingGroup = pendingGroup || { kind: 'group', items: [], level: h.level }).items.push(entry);
      }
    } else {
      flushGroup();
      rows.push(entry);
    }
  }
  flushGroup();
  return { rows };
}

/** מספור שורות (count-numbering): מספר סידורי לכל רשומה — כולל פריטי זרם. */
function numberRows(rows, enabled) {
  if (!enabled) return;
  let n = 0;
  for (const r of rows) {
    if (r.kind === 'entry') {
      r.rowNum = ++n;
      for (const it of (r.inlineItems || [])) it.rowNum = ++n;
    } else if (r.kind === 'group' || r.kind === 'stream-cont') {
      for (const it of r.items) it.rowNum = ++n;
    }
  }
}

/**
 * בניית עמודי TOC עצמם (זרימת בלוקים במדידה מראש — ללא DOM, ללא scrollHeight).
 * @param {object} model - תוצר buildTocModel
 * @param {string} pageType - 'toc-general' | 'toc-detail'
 * @param {string} title
 * @param {object} settings
 * @param {Function} measure - (text, sizePt?) => px
 * @param {Function} lineHeight - (sizePt?) => px
 * @param {object} io - { ledger, eventLog, measureOfFamily }
 */
function buildTocPages(model, pageType, title, settings, measure, lineHeight, io = {}) {
  const { ledger, eventLog } = io;
  const pages = [];
  const geo = tocGeometry(settings);
  const overflowFindings = [];
  let rowsConsumed = 0;
  let budgetExceeded = false;

  // תוכן כללי/מפורט ללא רשומות אינו עמוד (חוזה PageModel: עמוד TOC חייב תוכן אמיתי)
  if (!model || !Array.isArray(model.rows)) {
    throw new TypeError('buildTocPages: model.rows must be an array');
  }
  if (model.rows.length === 0) {
    if (eventLog) eventLog.emit('toc', 'toc-pages-built', {
      type: pageType, pages: 0, rows: 0, overflow: 0, budgetExceeded: false, empty: true
    });
    return { pages, overflow: overflowFindings, budgetExceeded: false };
  }

  const prefix = pageType === 'toc-detail' ? 'dtoc' : 'gtoc';
  // **C-09 / D-131:** גודל שורת התוכן מהרישום (toc-general/detail-level-N-size-pt;
  // מיובא מ-s-gtoc-N / s-dtoc-N של המקור) — לא מ-_imudRaw.
  const sizeKey = (level) => `toc-${prefix === 'dtoc' ? 'detail' : 'general'}-level-${level}-size-pt`;
  const sizeOf = (level, imud) => {
    const regSize = Number(settings && settings[sizeKey(level)]);
    if (imud && Number.isFinite(regSize) && regSize > 0) return regSize;
    const coreSize = SZ_CORE.tocLevel[level];
    return imud && Number.isFinite(coreSize) ? coreSize : levelSizePt(level);
  };
  // **Iteration-003 (legacy parity — גופן שורות ה-TOC):** המקור (legacy-projector
  // §599) מצייר ומודד שורת TOC ב-heading-N-font של הרמה — לא ב-f-gtoc-N (מת
  // במקור). הייחוס: רמה 1 ⇒ Lia Sgula, רמה 2 ⇒ AlphaBlack, רמה 3+ ⇒ Alpha.
  // **D-11 (T-5):** גופן הרמה — tocLevelFamily (הגדרה נפרדת ← heading-N-font ← raw).
  const familyOf = (level, imud) => {
    if (!imud) return null;
    return tocLevelFamily(settings, prefix, level);
  };
  const mkPage = (isFirst) => {
    const tpl = buildPageTemplate(pageType, settings, (pages.length % 2) === 0);
    const pg = {
      index: -1, type: pageType, template: tpl,
      columns: Array.from({ length: tpl.columns.length }, () => []),
      footnotes: [], sideNotes: [], headingsOnPage: [], balanceInfo: null,
      fnReservedHeightPx: 0, chapterOpening: false,
      // **Iteration-003:** headerTitle בכל עמודי התוכן — המרכז של הכותרת העליונה
      // הוא כותרת התוכן (כמו setHeader של המורשת בכל עמודי ה-TOC, לא רק בראשון)
      toc: { title: isFirst ? title : '', headerTitle: title, rows: [], isFirst, isLast: false },
    };
    pages.push(pg);
    return pg;
  };

  let cur = mkPage(true);
  const imudToc = !!(cur.template && cur.template.imud);
  const colsTpl = (cur.template && cur.template.columns) || [];
  const tplW = colsTpl.length
    ? Math.max.apply(null, colsTpl.map(c => c.x + c.w)) - Math.min.apply(null, colsTpl.map(c => c.x))
    : ((cur.template.contentBox && cur.template.contentBox.right != null
      ? (cur.template.contentBox.right - cur.template.contentBox.left) || cur.template.width
      : cur.template.width));
  const capacityOf = (isFirst, tpl) => tpl.imud
    ? TOC_STRETCH_BOTTOM - (isFirst ? TOC_FIRST_TOP : TOC_CONT_TOP) + (geo.aligned ? geo.blockMargin : 0) // הרווח שאחרי החלק האחרון בעמוד אינו נספר
    : tpl.contentBox.height - (isFirst ? (TITLE_SIZE_PT * (96 / 72) + TITLE_MARGIN_PX) : 0);

  // **D-117:** מודד לפי משפחת הגופן של רמת הפריט (נפילה שקופה למדידת הגוף)
  const famMeasureCache = new Map();
  const measureOfItem = (it) => {
    const fam = it && it.level != null ? familyOf(geo.aligned ? streamLevel(settings, prefix, it.level) : it.level, imudToc) : null;
    if (!fam || !io.measureOfFamily) return measure;
    if (!famMeasureCache.has(fam)) {
      const fm = io.measureOfFamily(fam);
      famMeasureCache.set(fam, fm || measure);
    }
    return famMeasureCache.get(fam);
  };

  /** הערכת השורות בפריסה המיושרת, עם מקום למספר העמוד הרחב ביותר (המספרים עוד לא ידועים). */
  const alignedEstimate = (items, width) => {
    const lines = flowStream(items, width, (it) => {
      const m = measureOfItem(it), size = sizeOf(it.level, imudToc), w = (t, pt) => ({ text: t, w: m(t, pt || size) });
      return { words: String(it.text || '').split(/\s+/).filter(Boolean).map((t) => w(t)), dash: w('-'), label: w(STREAM_LABEL_RESERVE), pipe: w('|', TOC_STREAM_PIPE_PT), space: m(' ', size), sizePt: size };
    });
    return { lineCount: lines.length, lastItemByLine: lines.map((l) => l.lastDone) };
  };

  /** גובה בלוק (רשומה): תיבת ההורה (+שורות כותרת עטופות) + שורות הזרם + מרווח בלוק. */
  const rowHeightOf = (r) => {
    const level = r.kind === 'group'
      ? Math.max(...r.items.map(it => it.level))
      : r.level;
    const size = sizeOf(level, imudToc);
    const family = familyOf(level, imudToc);
    const items = r.kind === 'entry' ? (r.inlineItems || []) : (r.items || []);
    if (imudToc) {
      const famMeasure = (family && io.measureOfFamily && io.measureOfFamily(family)) || measure;
      const rightEdge = GEO.TOC_TITLE_X1 - (level - 1) * geo.stair;
      const avail = Math.max(60, Math.min(tplW - (geo.aligned ? 0 : levelIndentPx(level)) - LABEL_RESERVE_PX - DOTS_MIN_PX,
          (rightEdge - GEO.TOC_NUM_X - 64) * 0.92));
      const text = r.kind === 'group'
        ? r.items.map(it => it.text).join(' | ')
        : r.text;
      const wrapped = wrapTitle(text, avail, size, famMeasure);
      r.wrapped = wrapped.lines;
      r.sizePt = size;
      if (family) r.fontFamily = family;
      if (wrapped.truncated) {
        overflowFindings.push({ why: 'title-truncated', text: String(text).slice(0, 40), level });
      }
      // **D-117:** תיבת ההורה לפי הרמה (H1=70/H2=60, כולל המרווח עד הזרם) +
      // שורות עטיפה; זרם — 21px לשורה + מרווח בלוק (49px) אחרי השורה האחרונה.
      // הערכת השורות שמרנית (שמורת תווית 'תתת') — העטיפה האמיתית בהטבעה.
      const baseH = (geo.rowH[level] != null ? geo.rowH[level]
        : size * (96 / 72) * 1.3 + 8);
      const titleH = baseH + Math.max(0, wrapped.lines.length - 1) * TOC_STREAM_TITLE_PITCH;
      if (items.length) {
        const streamAvail = Math.max(60, geo.streamX1 - GEO.TOC_NUM_X);
        const est = geo.aligned ? alignedEstimate(items, streamAvail) : wrapStreamItems(items, streamAvail,
          (it) => sizeOf(it.level, imudToc),
          measureOfItem);
        r.estStreamLines = est.lineCount;
        r.estStreamSplit = est.lastItemByLine;
        const h = titleH + est.lineCount * TOC_STREAM_PITCH + geo.blockMargin;
        r.lineHeightPx = TOC_STREAM_PITCH;
        r.heightPx = h;
        return { h, lines: wrapped.lines.length + est.lineCount, size, family, streamLines: est.lineCount };
      }
      r.estStreamLines = 0;
      r.estStreamSplit = [];
      r.lineHeightPx = TOC_STREAM_PITCH;
      r.heightPx = titleH;
      return { h: titleH, lines: wrapped.lines.length, size, family, streamLines: 0 };
    }
    // פרופיל DP: כותרת + פריטי זרם כשורות נפרדות (24px כל אחת — כמו שהוטבעו בעבר)
    const text = r.kind === 'group'
      ? r.items.map(it => it.text).join(' | ')
      : r.text;
    const wrapped = wrapTitle(text, Math.max(60, tplW - levelIndentPx(level) - LABEL_RESERVE_PX - DOTS_MIN_PX), size, measure);
    r.wrapped = wrapped.lines;
    r.sizePt = size;
    if (wrapped.truncated) {
      overflowFindings.push({ why: 'title-truncated', text: String(text).slice(0, 40), level });
    }
    const h = (wrapped.lines.length + items.length) * lineHeight(size) + ROW_GAP_PX;
    r.lineHeightPx = lineHeight(size);
    r.heightPx = h;
    return { h, lines: wrapped.lines.length + items.length, size, family: null, streamLines: items.length };
  };

  let availH = capacityOf(true, cur.template);
  let usedH = 0;

  // **Iteration-003 (יחידות אטומיות, S4.9) + D-117:** h1 בודד; h2 + תתי-הרשומות
  // שאחריו. במודל הזרם ההורה+הזרם הם רשומה אחת — היחידות נותרות למקרה הלא-אינליין.
  const levelOf = (r) => r.kind === 'group' ? Math.max(...r.items.map(it => it.level)) : r.level;
  const rowHeightCache = new Map();
  for (const r of model.rows) {
    rowHeightCache.set(r, rowHeightOf(r).h);
  }

  /** **D-117 — פיצול בלוק גבוה מעמוד שלם:** ההורה + שורות הזרם שנכנסות נשארות
   *  בעמוד; הפריטים שלא נכנסו — רשומת המשך ('stream-cont') בעמוד הבא (וכן הלאה
   *  עד שכל חלק נכנס בעמוד). החלוקה לפי lastItemByLine של ההערכה — אין פריט
   *  אחד בשני עמודים. */
  const splitOversized = (r, fullAvailH, firstAvailH = fullAvailH) => {
    const parts = [];
    let remaining = r;
    for (let guard = 0; guard < 1000; guard++) { // stuck guard — חסם עליון מפורש
      const h = rowHeightCache.get(remaining) || 0;
      const items = remaining.kind === 'entry' ? (remaining.inlineItems || []) : (remaining.items || []);
      const split = Array.isArray(remaining.estStreamSplit) ? remaining.estStreamSplit : [];
      const here = guard ? fullAvailH : firstAvailH;
      if (h <= here || !items.length || split.length < 2) {
        parts.push(remaining);
        return parts;
      }
      const level = remaining.kind === 'group' ? Math.max(...items.map(it => it.level)) : remaining.level;
      const size = remaining.sizePt != null ? remaining.sizePt : sizeOf(level, imudToc);
      const baseH = (geo.aligned && remaining.kind !== 'entry' ? 0 : geo.rowH[level] != null ? geo.rowH[level] : size * (96 / 72) * 1.3 + 8)
        + Math.max(0, (remaining.wrapped || []).length - 1) * TOC_STREAM_TITLE_PITCH;
      const capForPage = here - baseH - geo.blockMargin;
      const linesFit = Math.max(0, Math.floor(capForPage / TOC_STREAM_PITCH));
      if (linesFit < 1) { parts.push(remaining); return parts; }
      const cutLine = Math.min(linesFit, split.length - (geo.aligned ? MIN_SPLIT_LINES : 1));
      if (geo.aligned && cutLine < MIN_SPLIT_LINES) { parts.push(remaining); return parts; }
      const lastItem = split[cutLine - 1];
      if (lastItem == null || lastItem >= items.length - 1) { parts.push(remaining); return parts; }
      const head = items.slice(0, lastItem + 1);
      const tail = items.slice(lastItem + 1);
      const headRow = remaining.kind === 'entry'
        ? { ...remaining, inlineItems: head }
        : { ...remaining, items: head };
      if (geo.aligned) headRow.continues = true; // השורה האחרונה שלו נמשכת בעמוד הבא
      const headH = baseH + cutLine * TOC_STREAM_PITCH + geo.blockMargin;
      headRow.estStreamLines = cutLine;
      headRow.estStreamSplit = split.slice(0, cutLine);
      headRow.heightPx = headH;
      rowHeightCache.set(headRow, headH);
      const contLines = split.length - cutLine;
      const cont = {
        kind: 'stream-cont', items: tail, level,
        parentTokenId: remaining.tokenId != null ? remaining.tokenId : null,
        sizePt: remaining.sizePt != null ? remaining.sizePt : size,
        fontFamily: remaining.fontFamily || null,
        wrapped: [],
        estStreamLines: contLines,
        estStreamSplit: split.slice(cutLine).map(idx => idx - (lastItem + 1)),
        heightPx: contLines * TOC_STREAM_PITCH + geo.blockMargin,
        lineHeightPx: TOC_STREAM_PITCH,
      };
      rowHeightCache.set(cont, cont.heightPx);
      parts.push(headRow);
      remaining = cont;
    }
    parts.push(remaining); // חסם עליון — לא אמור להיתפס (תקציב השורות עוצר לפניו)
    return parts;
  };

  const newPage = () => {
    cur = mkPage(false);
    availH = capacityOf(false, cur.template);
    usedH = 0;
  };
  const pushRow = (r) => {
    cur.toc.rows.push(r);
    usedH += Math.min(rowHeightCache.get(r) || 0, availH);
  };

  const units = [];
  for (const r of model.rows) {
    if (levelOf(r) <= 2 || !units.length) units.push([r]);
    else units[units.length - 1].push(r);
  }

  for (const u of units) {
    if (budgetExceeded) break;
    for (const r of u) {
      rowsConsumed++;
      if (rowsConsumed > TOC_MAX_ROWS || pages.length > TOC_MAX_PAGES) { budgetExceeded = true; break; }
      let h = rowHeightCache.get(r) || 0;
      // אין מקום לכל החלק: מה שנכנס נשאר כאן, והזרם נמשך בעמוד הבא
      if (geo.aligned && imudToc && usedH + h > availH && cur.toc.rows.length) {
        const parts = splitOversized(r, capacityOf(false, cur.template), availH - usedH);
        if (parts.length > 1) {
          parts.forEach((p, i) => { if (i) newPage(); pushRow(p); });
          continue;
        }
      }
      if (usedH + h > availH && cur.toc.rows.length) {
        if (pages.length >= TOC_MAX_PAGES) { budgetExceeded = true; break; }
        newPage();
      }
      // בלוק ענק על עמוד ריק — פיצול בגבולות שורות הזרם (D-117)
      let parts = [r];
      if (imudToc && h > availH && cur.toc.rows.length === 0) {
        parts = splitOversized(r, availH);
      }
      for (const p of parts) {
        h = rowHeightCache.get(p) || 0;
        if (usedH + h > availH && cur.toc.rows.length) {
          if (pages.length >= TOC_MAX_PAGES) { budgetExceeded = true; break; }
          newPage();
        }
        if (h > availH) overflowFindings.push({ why: 'row-taller-than-page', level: r.level || (r.items && r.items[0] && r.items[0].level) });
        pushRow(p);
      }
      if (budgetExceeded) break;
    }
  }

  pages.forEach((p, i) => { p.toc.isLast = i === pages.length - 1; });

  if (budgetExceeded && ledger) {
    const rec = ledger.create('toc-budget-exceeded', pageType, null,
      { rowsConsumed, pages: pages.length, maxRows: TOC_MAX_ROWS, maxPages: TOC_MAX_PAGES }, 'toc');
    ledger.transition(rec.issue_id, 'persists', 'toc', 'TOC iteration budget exceeded — deterministic stop (stuck guard)');
  }
  if (overflowFindings.length && ledger) {
    for (const o of overflowFindings) {
      const rec = ledger.create('toc-overflow', pageType, null, o, 'toc');
      ledger.transition(rec.issue_id, 'persists', 'toc', `TOC overflow (${o.why})`);
    }
  }
  if (eventLog) {
    eventLog.emit('toc', 'toc-pages-built', { type: pageType, pages: pages.length, rows: rowsConsumed, overflow: overflowFindings.length, budgetExceeded, imudGeometry: imudToc });
  }
  return { pages, overflow: overflowFindings, budgetExceeded };
}

/**
 * הכנסת עמודי TOC לרצף: אחרי הרצף המבני הפותח (שער ראשי/עמודים מותאמים בראש),
 * לפני כל דבר אחר. לאחר ההכנסה: אינדוקס מחדש + בניית תבניות לפי הזוגיות הסופית
 * (**D-63 — תיקון חבוי:** binding-offset חושב לפי אינדקס לפני הכנסות; כל הכנסה
 * משנה זוגיות והשאירה שוליים הפוכים. חל גם על שערי S8 שהוכנסו קודם).
 * כאשר binding≠0 וזוגיות עמוד השתנתה — השורות נמדדו לרוחב הישן; גלישה אפשרית
 * נבדקת ונרשמת כממצא binding-parity-shift (לא מוסתר).
 */
function insertTocPages(pages, tocPages, settings, io = {}) {
  if (!tocPages.length) return { pages, inserted: 0, at: 0 };
  // **Iteration-003 (legacy parity — סדר ההרכבה של המקור, §3343):**
  // שערים (ראשי+אחורי) → תוכן כללי → גוף עד שער-המשנה הראשון (כולל) →
  // תוכן מפורט → שאר הגוף.
  const imudAssembly = isImudProfile(settings);
  const gtoc = tocPages.filter(p => p.type === 'toc-general');
  const dtoc = tocPages.filter(p => p.type === 'toc-detail');
  let at = 0;
  while (at < pages.length && (pages[at]._frontMatter === true)) at++;
  const firstSub = imudAssembly ? pages.findIndex(p => p.type === 'shaar-sub') : -1;
  const atDet = firstSub >= 0 ? firstSub + 1 : at;
  const out = []
    .concat(pages.slice(0, at), gtoc, pages.slice(at, atDet), dtoc, pages.slice(atDet));
  // **D-01 (H-6):** «התחלה בעמוד אי-זוגי» לכל פריט פותח — מפתחות רשומים (odd-start-*);
  // ברירות המחדל = המקור (H0 ו-H1 כן; H2 ותוכן העניינים לא) ⇒ זהה-פלט.
  const s = settings || {};
  const oddOn = (k, d) => (s[k] === undefined || s[k] === null || s[k] === '') ? d : (s[k] === true || s[k] === 'true');
  const odd = { 0: oddOn('odd-start-h0', true), 1: oddOn('odd-start-h1', true), 2: oddOn('odd-start-h2', false), toc: oddOn('odd-start-toc', false) };
  const hasHeading = (p, level) => (p.columns || []).some(c => c.some(ln => ln.kind === 'heading' && ln.level === level))
    || !!(p.spanning && p.spanning.lines && p.spanning.lines.some(ln => ln.kind === 'heading' && ln.level === level));
  /** רמת הפריט הפותח של העמוד (או null). עמוד פתיחת-החלק שאחרי שער המשנה שלו הוא
   *  גב השער — אינו פתיחה נפרדת. */
  const openerOf = (p, prevOut) => {
    if (p._secStartLevel != null) return p._secStartLevel;
    if (p.type === 'shaar-sub') return p._gateLevel != null ? p._gateLevel : 1;
    // **D-153 (ODD-H0-01):** H0 מזוהה גם בפס הרוחבי (שם הוא חי בפרופיל IMUD). עד כאן
    // נבדקו רק הטורים, ולכן odd-h0 לא פעל מעולם וההקדמה נחתה גם בעמוד זוגי.
    if (p.type === 'preface' && hasHeading(p, 0)) return 0;
    if (p.type === 'preface' && p.chapterOpening && hasHeading(p, 1)) return (prevOut && prevOut.type === 'shaar-sub') ? null : 1;
    if (p.type === 'sign-open') return 2;
    if ((p.type === 'toc-general' || p.type === 'toc-detail') && !(prevOut && prevOut.type === p.type)) return 'toc';
    return null;
  };
  const final = [];
  const mkBlank = () => {
    const tpl = buildPageTemplate(PAGE_TYPES.REGULAR, settings, final.length % 2 === 0);
    return {
      index: -1, type: 'blank', template: tpl,
      columns: Array.from({ length: tpl.columns.length }, () => []),
      footnotes: [], sideNotes: [], headingsOnPage: [], balanceInfo: null,
      fnReservedHeightPx: 0, chapterOpening: true, decorations: []
    };
  };
  let prevOut = null;
  for (const p of out) {
    const lvl = openerOf(p, prevOut);
    const need = imudAssembly && lvl != null && odd[lvl] === true;
    if (need && final.length % 2 === 1) final.push(mkBlank());
    final.push(p);
    prevOut = p;
  }
  final.forEach((p, i) => { p.index = i; });
  // בניית תבניות מחדש לפי הזוגיות הסופית (D-63) — אותו סוג, אותן הגדרות, זוגיות נכונה
  // **G3/RC-3 (i004) + Iteration-006 (G3/RC-C1):** spanExempt ו-h2ExtraLines
  // מועברים הלאה בבנייה החוזרת.
  const binding = settings['binding-offset-px'] || 0;
  const parityShifted = [];
  for (const p of final) {
    const newIsRecto = p.index % 2 === 0;
    const shifted = binding !== 0 && p.isRecto !== undefined && p.isRecto !== newIsRecto;
    if (p.type !== 'blank') p.template = buildPageTemplate(p.type, settings, newIsRecto, { h2SpanExempt: p._h2SpanExempt === true, h2ExtraLines: p._h2ExtraLines || 0 });
    p.isRecto = newIsRecto;
    if (shifted) parityShifted.push(p);
  }
  // גלישה מטופלת בכנות: שורה שנמדדה לטור רחב וכעת צר יותר ⇒ ממצא (לא השתקה)
  if (parityShifted.length && io.ledger) {
    let overflowCount = 0;
    for (const p of parityShifted) {
      p.columns.forEach((col, ci) => {
        const cw = p.template.columns[ci] ? p.template.columns[ci].w : Infinity;
        for (const ln of col) {
          if ((ln.widthPx || 0) > cw + 0.5) overflowCount++;
        }
      });
    }
    if (overflowCount) {
      const rec = io.ledger.create('binding-parity-shift', 'toc-insertion', null,
        { pages: parityShifted.length, overflowLines: overflowCount, binding }, 'toc');
      io.ledger.transition(rec.issue_id, 'persists', 'toc',
        `binding≠0 + parity flip: ${overflowCount} line(s) exceed narrowed column after template rebuild`);
    }
    if (io.eventLog) io.eventLog.emit('toc', 'binding-parity-rebuild', { pages: parityShifted.length, overflowLines: overflowCount });
  }
  const blanks = final.length - out.length;
  if (io.eventLog) io.eventLog.emit('toc', 'toc-order-assembled', {
    gtoc: gtoc.length, dtoc: dtoc.length, dtocAfterFirstSub: firstSub >= 0, blanksInserted: blanks
  });
  return { pages: final, inserted: tocPages.length, at };
}

function resolveTocTargets(pages, tocPages, numbers, settings, { formatLabel }) {
  let resolved = 0;
  const resolveEntry = (e) => {
    e.targetPage = e.pageRef ? e.pageRef.index : null;
    const n = e.targetPage != null ? numbers[e.targetPage] : null;
    e.label = n && n.counted && n.page != null ? formatLabel(n.page) : '';
    resolved++;
  };
  for (const tp of tocPages) {
    for (const r of tp.toc.rows) {
      if (r.kind === 'entry') {
        resolveEntry(r);
        for (const it of (r.inlineItems || [])) resolveEntry(it);
      } else if (r.kind === 'group' || r.kind === 'stream-cont') {
        for (const it of r.items) resolveEntry(it);
      }
    }
  }
  return { resolved };
}

/**
 * רשומות TOC "ישנות" (תאימות לאחור — r.toc של ≤S8).
 * **D-107 (9b.2):** כללי — רמות 1–6; מפורט — רמות 2–6; H7 מוסתר בשניהם.
 */
function buildTocEntries(headings, settings, numbersByIndex) {
  const entries = [];
  let numbered = 0;
  for (const h of headings) {
    if (!settings[`toc-level-${h.level}-show`]) continue;
    const idx = h.pageRef ? h.pageRef.index : h.page;
    const num = numbersByIndex ? numbersByIndex[idx] : null;
    numbered++;
    entries.push({
      level: h.level,
      text: h.text,
      pageLabel: num && num.display ? num.display : '',
      rowNum: settings['general-toc-count-numbering'] ? numbered : null,
      inline: !!settings[`toc-level-${h.level}-inline`],
      targetPage: idx,
      leaderDots: true,
    });
  }
  return entries;
}

function splitGeneralDetail(entries, settings = {}) {
  // **D-107 (9b.2):** כללי 1–6, מפורט 2–6 — טווחים מפורשים וזהים לעמודי ה-TOC
  // האמיתיים ב-pipeline.
  const genOn = settings['toc-general-enabled'] !== false;
  const detOn = settings['toc-detail-enabled'] !== false;
  return {
    generalEnabled: genOn,
    detailEnabled: detOn,
    general: genOn ? entries.filter(e => e.level >= 1 && e.level <= 6) : [],
    detail: detOn ? entries.filter(e => e.level >= 2 && e.level <= 6) : [],
  };
}

module.exports = {
  buildTocModel, numberRows, buildTocPages, insertTocPages, resolveTocTargets,
  buildTocEntries, splitGeneralDetail, wrapTitle, wrapStreamItems, streamItemText,
  levelSizePt, levelIndentPx, tocLevelFamily, tocTitleStyle,
  TOC_MAX_ROWS, TOC_MAX_PAGES, TOC_MAX_TITLE_LINES,
};
