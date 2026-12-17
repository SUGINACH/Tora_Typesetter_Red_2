// src/engine/layout/side-notes.js — H7 side-notes / marginalia full contract (REQ-FN-05/06, S7.1.2)
// **שלב 6 פרוסה 2 (§8 בהוראה): הקצאה אנכית משותפת מהחותמות + trace דטרמיניסטי.**
'use strict';
const { isImudProfile } = require('./page-templates'); // **C-09 / D-131:** מקור יחיד לפרופיל (במקום בדיקת _layout-profile/_imudRaw)

/**
 * הערות צד (H7) ופריטי עוגן מורחבים (תיבות מידע — דרך registry):
 *  - עיגון לטוקן-אנקור, מיקום **בראש הפסקה המארחת** (לא בראש העמוד);
 *  - **מקצה אנכי אחד לכל הפריטים בשוליים של העמוד** (§8): כולם משתתפים באותו
 *    חישוב, לפי העוגנים וסדר הקריאה; מפל-דחיפה מונע חפיפה; מרווח מינימלי
 *    STACK_GAP_PX; גבולות העמוד במיכל CONTAINMENT_PX; המשך-עמוד לפי מדיניות
 *    מפורשת (no-room ⇒ דחייה מתועדת; זנב ⇒ עמוד נושא, BRZ-15);
 *  - **הגובה מהחותמת בלבד** (notes-model.stampNote — מדידה אחת, §10): ההקצאה
 *    והמקרינים (DOM ו-PDF) צורכים את אותן שורות/גובה — אין אומדן עצמאי
 *    ואין הזזה לאחר ההחלטה;
 *  - **trace של החלטות מהותיות** (hooks.trace — רשם שלב 5): עוגן, דחיפה,
 *    דחייה, זנב — דטרמיניסטי וקומפקטי.
 */

const { stampNote, stampIsValid, NOTE_KINDS } = require('./notes-model');
// **G4/RC-4 (i004):** גיאומטריית טורי-השוליים המכוילת — מקור יחיד (imud-geometry).
const { GEO } = require('../core/imud-geometry'); // **G4/RC-4b:** GEO.MARGIN_NOTE_CENTER_INSET_PX — מרכז מכויל

const CONTAINMENT_PX = 20; // חריגה מזערית מעבר למיכל — לא נחשב overlap אמיתי (ספרד קטלוג D3)
const STACK_GAP_PX = 8;    // מרווח בין הערות צד סמוכות בשוליים

/** פרופילי רוחב גופן להערות צד (s-note-body-font) — SSOT ב-notes-model (פרוסה 2). */
const SIDE_NOTE_FONT_FACTORS = require('./notes-model').SIDE_NOTE_FONT_FACTORS;

/**
 * אומדן גובה הערת-צד (תאימות לאחור; צרכנים קיימים — בדיקות S69):
 * כעת חותמת מדידה מלאה דרך notes-model ומחזירה את הגובה — **אותן שורות
 * בדיוק שההקצאה והמקרינים יצרכו** (בעבר: אומדן נפרד שיכול היה לסטות
 * מההקרנה בפועל ⇒ SIDE_NOTE_OVERLAP בעמוד 107).
 */
function estimateSideNoteHeight(text, settings, measureFn) {
  const probe = { text };
  stampNote(probe, settings, measureFn || ((t, s) => String(t).length * 0.55 * (s || 12) * (96 / 72)), NOTE_KINDS.SIDE_NOTE);
  return probe.heightPx;
}

/** מיקום Y של שורה בטור: גובה מצטבר מראש התוכן.
 * **S6.0 (R3-M1):** מיושר למודל המרנדרים — מתחיל מתחת לפס החוצה-טורים
 * (spanning) וכולל את מקדם ה-AQ (aqStretch).
 * **FX-6 (פרוסה 2):** כולל גם את פערי הבלוקים (gapBeforePx) — אותה
 * סמנטיקה כמו הקרנת הטור ב-PDF והרינדור ב-DOM (עוגן מדויק). */
function lineYTop(page, colIdx, lineIdx) {
  let y = page.template.contentBox.top
    + (page.spanning && page.spanning.heightPx ? page.spanning.heightPx : 0);
  const col = page.columns[colIdx] || [];
  for (let i = 0; i < lineIdx && i < col.length; i++) {
    y += (col[i].gapBeforePx || 0) + (col[i].heightPx || 0) * (col[i].aqStretch || 1);
  }
  return y;
}

const LETTER_EM = 0.55; // גובה אות עברית כשאין גופן רשום (בגופני הספר: 0.53–0.60)

/** גובה האותיות של משפחה, ב-em */
function letterEm(family) {
  const { registeredFonts } = require('../typography/measure-api');
  const { hebrewHeightEmOf } = require('../typography/font-metrics');
  const font = family ? registeredFonts.get(family) : null;
  return (font && hebrewHeightEmOf(font)) || LETTER_EM;
}

/** קו הבסיס של שורה בגובה h, כמו בציור (attachBaselines). */
const baselineIn = (measure, h, px) => Math.max(0, (h - (measure.ascentEm() + measure.descentEm()) * px) / 2) + measure.ascentEm() * px;

/** גבולות האותיות של שורה: ראש האותיות של שורה שראשה ב-yTop, וקו הבסיס שלה. */
function headingInk(ln, yTop, settings, measure) {
  const px = (ln.sizePt || settings['body-font-size-pt']) * 96 / 72;
  const padTop = ln.h2OrnPadTop || 0;
  const base = yTop + padTop + baselineIn(measure, (ln.heightPx || 0) * (ln.aqStretch || 1) - padTop - (ln.h2OrnPadBottom || 0), px);
  const family = ln.kind === 'heading' ? settings[`heading-${ln.level}-font`] : settings['body-font'];
  return { top: base - letterEm(family) * px, base };
}

/**
 * קטעי הקו שבין הטורים. כותרת רחבה (פס עליון או פס באמצע העמוד) עוצרת את הקו, והוא מתחיל
 * שוב מתחתיה: מראש האותיות של השורה הראשונה ועד קו הבסיס של האחרונה, לפי הטור הארוך.
 * קטע שיש בו טקסט רק בטור אחד נשאר בלי קו.
 */
function columnDividerSpans(page, settings, measure) {
  const segs = [];
  page.columns.forEach((col, c) => {
    let y = lineYTop(page, c, 0), k = 0;
    col.forEach((ln) => {
      y += ln.gapBeforePx || 0;
      if (ln.h3BandTail) k++;
      if (!ln.synthetic && !ln.h3Band) {
        const ink = headingInk(ln, y, settings, measure);
        const seg = (segs[k] = segs[k] || { cols: new Set(), top: Infinity, bottom: 0 });
        seg.cols.add(c); seg.top = Math.min(seg.top, ink.top); seg.bottom = Math.max(seg.bottom, ink.base);
      }
      y += (ln.heightPx || 0) * (ln.aqStretch || 1);
    });
  });
  return segs.filter((s) => s && s.cols.size > 1 && s.bottom - s.top > 8).map((s) => ({ y: s.top, h: s.bottom - s.top }));
}

/**
 * הגובה שבו כותרת הצד עומדת מול הפסקה שלה (side-note-anchor): ראש מול ראש, מרכז מול מרכז
 * או תחתית מול תחתית. הגבולות הם האותיות שרואים ולא תיבת השורה: ראש האותיות הרגילות בשורה
 * הראשונה, וקו הבסיס של האחרונה. פסקה שממשיכה לטור או לעמוד הבא נמדדת לפי
 * החלק שבטור שבו היא נפתחת.
 * @returns {{yTop:number, inset:number}} — inset: המרחק מראש התיבה של הכותרת עד ראש האותיות שלה
 */
function anchoredTop(page, anchor, sn, settings, measure) {
  const PT = 96 / 72, asc = measure.ascentEm(), desc = measure.descentEm();
  // אותו קו בסיס כמו בציור (attachBaselines, projectStampedRows)
  const base = (h, px) => Math.max(0, (h - (asc + desc) * px) / 2) + asc * px;
  const bodyPt = settings['body-font-size-pt'];
  const col = page.columns[anchor.colIdx], tokOf = (l) => (l.tokenId != null ? l.tokenId : (l.meta && l.meta.tokenId));
  let end = anchor.lineIdx;
  while (end + 1 < col.length && tokOf(col[end + 1]) === tokOf(col[anchor.lineIdx])) end++;
  const baseOf = (i) => lineYTop(page, anchor.colIdx, i) + (col[i].gapBeforePx || 0)
    + base((col[i].heightPx || 0) * (col[i].aqStretch || 1), (col[i].sizePt || bodyPt) * PT);
  const first = col[anchor.lineIdx], firstBase = baseOf(anchor.lineIdx), firstPt = first.sizePt || bodyPt;
  // ראש הפסקה הוא ראש האותיות של השורה עצמה, גם כשהמילה הראשונה מוגדלת ובולטת מעליה
  const top = firstBase - letterEm(settings['body-font']) * firstPt * PT;
  const bottom = baseOf(end);
  const notePx = ((sn.stampCtx && Number(sn.stampCtx.sizePt)) || bodyPt * 0.75) * PT, noteBase = base(sn.lineH, notePx);
  const inset = noteBase - letterEm(sn.stampCtx && sn.stampCtx.fontName) * notePx;
  const last = sn.heightPx - sn.lineH + noteBase; // קו הבסיס של השורה האחרונה בכותרת
  const mode = settings['side-note-anchor'];
  const y = mode === 'bottom' ? bottom - last : mode === 'middle' ? (top + bottom - inset - last) / 2 : top - inset;
  return { yTop: y + (Number(settings['side-note-offset-mm']) || 0) * 96 / 25.4, inset };
}

/** מציאת שורת האנקור הראשונה בעמוד → (colIdx, lineIdx) או null. */
function findAnchorLine(page, anchorToken) {
  for (let c = 0; c < page.columns.length; c++) {
    for (let i = 0; i < page.columns[c].length; i++) {
      const ln = page.columns[c][i];
      const tok = ln.tokenId != null ? ln.tokenId : (ln.meta && ln.meta.tokenId);
      if (tok === anchorToken) return { colIdx: c, lineIdx: i };
    }
  }
  return null;
}

/** רוחב העמודה בשוליים עבור פריט — מההקשר של החותמת (או ברירת המחדל). */
function marginColWidth(settings, sn) {
  // תיבת מידע: הרוחב החיצוני המוגדר שלה (stampCtx מכיל את הרוחב הפנימי)
  if (sn && sn.boxSpec && Number(sn.boxSpec.widthPx) > 0) return sn.boxSpec.widthPx;
  return (sn && sn.stampCtx && sn.stampCtx.widthPx) || settings._sideNoteColWidthPx || 60;
}

/**
 * מיקום הערות הצד על עמודי התוצר — **המקצה האנכי המשותף** (§8).
 * @param {Array} pages - עמודי התוצר (עם columns + sideNotes)
 * @param {object} settings
 * @param {(text:string,sizePt:number)=>number} [measureFn] — רק להטבעת-חותמות מגניבה
 *   (פריט שלא נחתם ביצירתו; במסלול המוצר כולם חתומים — המדידה היחידה שלהם)
 * @param {object} [hooks] — {ledger, eventLog, trace} לרישום הזזות/דחיות/trace
 * @returns {{placed:Array, deferred:Array, overflow:Array}}
 */
function placeSideNotes(pages, settings, measureFn, hooks = {}) {
  const ledger = hooks.ledger || null;
  const eventLog = hooks.eventLog || null;
  const trace = hooks.trace || null;
  const placed = [];
  const deferred = [];
  const pending = []; // pagePendingNotes — נשארות מועברות לעמוד הבא
  const overflowEvents = [];

  // **G4/RC-4b (i004 — תיבת ההערה היא עמודת-השוליים עצמה):** בפרופיל IMUD
  // שורות ההערה ממורכזות בעמודת margin-col הגיאומטרית — x=MARGIN_R_X/L_X,
  // רוחב MARGIN_W — בדיוק כמו המקרין המורשת (placeWords 'center'). הוכח
  // מהייחוס בהמרה הנכונה (MediaBox כולל 3מ״מ bleed: pt→px דרך (pt−8.5)/0.75):
  // מרכזי כל 11,840 השורות = 711.55/81.95px — מרכזי העמודות בדיוק (סטייה 0.00;
  // הערכת הביניים של "היסס פנימי 8.85px" נבעה מהמרת סקאלה שגויה ונסוגה).
  const imudProf = isImudProfile(settings);
  const marginNoteX = (page, side, colW) => {
    if (imudProf) return side === 'right' ? GEO.MARGIN_R_X : GEO.MARGIN_L_X;
    // recto: שוליים חיצוניים בצד שמאל (RTL); verso: בצד ימין
    return page.isRecto !== false
      ? page.template.margins.side * 0.15
      : page.template.width - page.template.margins.side * 0.15 - colW;
  };

  for (const page of pages) {
    const queue = [...pending.splice(0), ...(page.sideNotes || [])];
    page.sideNotes = []; // ייבנה מחדש לפי מה שבאמת מוקם בעמוד זה
    // **G4/RC-4a (i004 — הצד לפי טור העוגן, כמו המורשת):** emitUnit של
    // המקור מפריש את הערת-הצד לשוליים **הסמוכים לטור שבו הפסקה נמצאת**
    // (colR ⇒ ימין, colL ⇒ שמאל) — לא לשוליים החיצוניים של העמוד. בייחוס
    // 514/596 עמודי-הערות משתמשים בשני השוליים גם יחד. מפל הדחיקה
    // (push-down) נשאר פר-צד — שני השוליים זורמים בלתי-תלויים.
    const lastBottomBySide = { right: -1, left: -1 };
    const limit = page.template.contentBox.bottom + CONTAINMENT_PX;
    const onSide = { right: [], left: [] }; // הכותרות שכבר הוצבו, לפי צד

    for (let i = 0; i < queue.length; i++) {
      const sn = queue[i];
      // **מדידה אחת (§10):** הגובה מהחותמת. פריט לא-חתום (מסלול חריג) מוטבע
      // כאן פעם אחת — ומרגע זה ההקצאה, ה-DOM וה-PDF קוראים את אותה חותמת.
      if (!stampIsValid(sn)) {
        stampNote(sn, settings, measureFn, NOTE_KINDS.SIDE_NOTE, {
          widthPx: sn.boxSpec && sn.boxSpec.widthPx ? sn.boxSpec.widthPx : undefined
        });
      }
      const h = sn.heightPx;
      // **מיקום בראש הפסקה המארחת** (S7.1.2): עוגן לשורה הראשונה של האנקור בעמוד
      const anchor = findAnchorLine(page, sn.anchorToken);
      const anchorY = anchor
        ? lineYTop(page, anchor.colIdx, anchor.lineIdx)
        : page.template.contentBox.top; // אנקור לא בעמוד זה ⇒ ראש תוכן
      // **G4/RC-4a:** הצד לפי טור העוגן (עמודה 0 = ימין ב-RTL) — חוזה המורשת
      // (פרופיל IMUD); נדחקת בלי עוגן בעמוד ⇒ השוליים החיצוניים של העמוד
      // (שארית מתועדת — במקור ההערה אינה נדחקת לעולם; היא חיה עם הפסקה שלה).
      // במנוע הגנרי (לא-IMUD) החוזה נשאר שוליים-חיצוניים-לפי-זוגיות — המפל
      // הפר-צד מתנהג שם כמפל יחיד (כל ההערות באותו הצד).
      const side = (imudProf && anchor)
        ? (anchor.colIdx === 0 ? 'right' : 'left')
        : (page.isRecto !== false ? 'left' : 'right');
      sn.side = side;
      let yTop = anchorY;
      if (hooks.measure && anchor && sn.itemKind !== 'info-box' && settings['side-note-anchor'] !== 'line-box') {
        const at = anchoredTop(page, anchor, sn, settings, hooks.measure);
        yTop = Math.max(page.template.contentBox.top - CONTAINMENT_PX, at.yTop);
        // אין מקום עד תחתית העמוד: הכותרת וקודמותיה עולות, ולא עוברות לעמוד שהפסקה אינה בו
        const prev = onSide[side], makeRoom = (top) => {
          let t = Math.min(top, limit - h);
          const moved = [];
          for (let k = prev.length - 1; k >= 0 && prev[k].yTop + prev[k].heightPx + STACK_GAP_PX > t; k--) {
            if (prev[k].itemKind === 'info-box') return null;
            t = t - STACK_GAP_PX - prev[k].heightPx; moved.push([prev[k], t]);
          }
          return t >= page.template.contentBox.top - at.inset - 0.01 ? moved : null;
        };
        const pushed = lastBottomBySide[side] >= 0 ? Math.max(yTop, lastBottomBySide[side] + STACK_GAP_PX) : yTop;
        if (pushed + h > limit) {
          const moved = makeRoom(pushed);
          if (moved) {
            for (const [r, t] of moved) r.yTop = t;
            yTop = limit - h;
            if (prev.length) lastBottomBySide[side] = prev[prev.length - 1].yTop + prev[prev.length - 1].heightPx;
          }
        }
      }
      // push-down cascade (פר-צד): אין לחפוף את ההערה הקודמת באותו השוליים
      if (lastBottomBySide[side] >= 0 && yTop < lastBottomBySide[side] + STACK_GAP_PX) yTop = lastBottomBySide[side] + STACK_GAP_PX;
      if (trace) trace.emit(page.index, 'side-note-allocated', {
        note: sn.noteId || sn.ownToken || sn.anchorToken,
        anchorY: Math.round(anchorY * 10) / 10,
        yTop: Math.round(yTop * 10) / 10,
        pushedDown: Math.round((yTop - anchorY) * 10) / 10,
        heightPx: h
      });
      // מיכל 20px: אין חריגה מסוף אזור התוכן — אחרת דחייה מפורשת (diagnostic)
      if (yTop + h > page.template.contentBox.bottom + CONTAINMENT_PX) {
        deferred.push({ ...sn, reason: 'no-room', page: page.index });
        pending.push({ ...sn, deferredFrom: page.index });
        if (trace) trace.emit(page.index, 'side-note-deferred', {
          note: sn.noteId || sn.ownToken || sn.anchorToken,
          reason: 'no-room', wouldEndAt: Math.round((yTop + h) * 10) / 10,
          limit: page.template.contentBox.bottom + CONTAINMENT_PX
        });
        continue;
      }
      const colW = marginColWidth(settings, sn);
      const rec = {
        ...sn, page: page.index,
        x: marginNoteX(page, side, colW), yTop,
        heightPx: h,
        batchGroup: sn.batchId || (anchor ? `${sn.anchorToken}` : `p${page.index}i${i}`),
        colWidth: colW
      };
      placed.push(rec);
      page.sideNotes.push(rec); // מה שמוקם בפועל בעמוד זה (נרנדר)
      onSide[side].push(rec);
      lastBottomBySide[side] = yTop + h;
    }
  }

  // **BRZ-15 — לא גניזה:** הערות שנותרו בתור אחרי העמוד האחרון — מוסיפים עמוד נוסף
  // שנושא אותן (אירוע מתועד; אינו מזיז עמודי גוף קיימים — הצפה בזנב).
  if (pending.length && pages.length) {
    const last = pages[pages.length - 1];
    const tpl = last.template;
    const tail = {
      index: pages.length ? pages[pages.length - 1].index + 1 : 0,
      type: 'regular', isRecto: pages.length % 2 === 0,
      template: { ...tpl, columns: tpl.columns.map(c => ({ ...c })) },
      columns: tpl.columns.map(() => []),
      footnotes: [], sideNotes: [], headingsOnPage: [], balanceInfo: null,
      fnReservedHeightPx: 0, chapterOpening: false, tailForSideNotes: true
    };
    pages.push(tail);
    let yTop = tail.template.contentBox.top;
    for (const sn of pending.splice(0)) {
      if (!stampIsValid(sn)) stampNote(sn, settings, measureFn, NOTE_KINDS.SIDE_NOTE);
      const h = sn.heightPx;
      if (yTop + h > tail.template.contentBox.bottom + CONTAINMENT_PX) {
        // פתולוגי: הערה גבוהה מעמוד — נרשם כממצא, לא נגנז (מוקם בחריגת מיכל מתועדת)
        overflowEvents.push({ anchor: sn.anchorToken, heightPx: h, reason: 'taller-than-page' });
        if (ledger) {
          const rec = ledger.create('side-note-overflow', `sn@${sn.anchorToken}`, tail.index, { heightPx: h }, 'decorations');
          ledger.transition(rec.issue_id, 'persists', 'decorations', 'note taller than a page — placed with documented containment breach');
        }
      }
      // **G4/RC-4a (עמוד-זנב):** אין עוגן בעמוד — השוליים החיצוניים לפי הזוגיות
      // (במקור הערה לא נדחקת לעולם; שארית מתועדת). הרוחב והמרכז — אותם כללים.
      const sideT = tail.isRecto !== false ? 'left' : 'right';
      sn.side = sideT;
      const rec = { ...sn, page: tail.index, x: marginNoteX(tail, sideT, marginColWidth(settings, sn)), yTop, heightPx: h, colWidth: marginColWidth(settings, sn) };
      placed.push(rec);
      tail.sideNotes.push(rec);
      if (trace) trace.emit(tail.index, 'side-note-tail-placed', {
        note: sn.noteId || sn.ownToken || sn.anchorToken, yTop: Math.round(yTop * 10) / 10, heightPx: h
      });
      yTop += h + STACK_GAP_PX;
    }
    if (eventLog) eventLog.emit('decorations', 'side-notes-tail-page', { page: tail.index, count: tail.sideNotes.length }, tail.index);
  }

  return { placed, deferred, overflow: overflowEvents };
}

/**
 * אימות המרת H7 → הערת צד (S7.1.3 + **9b.3 §3.3 — הרחבה מלאה**).
 * בדיקות על בסיס **זהות טוקן** (לא חיפוש טקסט — כפילות טקסט בגוף אינה
 * false-positive), עם הפרדה קפדנית בין ownToken (הטוקן של ההערה עצמה)
 * ל-anchorToken (הפסקה המארחת) — שני מזהים בעלי תפקידים שונים:
 *  1. לכל טוקן H7 — פריט אחד בדיוק (אין חסר, אין כפילות);
 *  2. טקסט הביאור נשמר במלואו (מילה-במילה מול טוקן המקור);
 *  3. anchorToken מצביע לפסקה המארחת הצפויה (הפסקה הבאה במקור);
 *  4. אין פריט חסר-מקור (ללא ownToken של H7/סגנון-צד אמיתי);
 *  5. אין פריט שהוצב בעמוד לפני עוגנו החזותי (firstPageByToken);
 *  6. deferred/pending נסגרו בהצבה או בממצא מפורש.
 * @param {Array} sourceTokens - טוקני המקור
 * @param {Array} pages - עמודי התוצר
 * @param {{placed:Array, deferred:Array}} placement - פלט placeSideNotes
 * @param {object} [ctx] - { hostByH7: Map<ownToken,String>, sourceBlocks: Array }
 *   (אופציונלי — מאפשר אימות anchorToken מול המארחת הצפויה שנקבעה בתכנון)
 */
function verifyH7Conversion(sourceTokens, pages, placement, ctx = {}) {
  const mismatches = [];
  const placed = placement ? placement.placed : [];
  const deferred = placement ? placement.deferred : [];
  const placedByOwn = new Map();
  for (const p of placed) {
    const own = p.ownToken != null ? String(p.ownToken) : null;
    if (own == null) {
      mismatches.push({ kind: 'side-item-without-source', anchor: p.anchorToken, text: String(p.text || '').slice(0, 40) });
      continue;
    }
    if (!placedByOwn.has(own)) placedByOwn.set(own, []);
    placedByOwn.get(own).push(p);
  }
  // (5) עמוד הופעה ראשון של כל טוקן — לבדיקת "לפני העוגן"
  const firstPageByToken = new Map();
  for (const page of pages) {
    const pageLinesList = [...(page.spanning ? page.spanning.lines : []), ...(page.columns || []).flat()];
    for (const ln of pageLinesList) {
      const tok = ln.tokenId != null ? String(ln.tokenId) : (ln.meta && ln.meta.tokenId != null ? String(ln.meta.tokenId) : null);
      if (tok != null && !firstPageByToken.has(tok)) firstPageByToken.set(tok, page.index);
    }
  }
  const { headingLayoutDecision } = require('./headings-escort');
  const settingsCtx = ctx && ctx.settings ? ctx.settings : null;
  const sourceH7 = new Map(); // ownToken -> token
  for (const t of sourceTokens) {
    if (t.type !== 'heading') continue;
    const isSide = settingsCtx
      ? headingLayoutDecision(t.level, settingsCtx).asSideNote
      : (t.level === 7 || t.mode === 'side-note');
    if (isSide) sourceH7.set(String(t.id), t);
  }
  // (1)+(2)+(3): כיסוי, יחידות, טקסט, עוגן
  const normCmp = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  for (const [own, t] of sourceH7) {
    const items = placedByOwn.get(own) || [];
    if (items.length === 0) {
      mismatches.push({ token: t.id, text: t.text, kind: 'h7-conversion-missing' });
      continue;
    }
    if (items.length > 1) {
      mismatches.push({ token: t.id, kind: 'h7-conversion-duplicate', count: items.length });
    }
    for (const it of items) {
      if (normCmp(it.text) !== normCmp(t.text)) {
        mismatches.push({ token: t.id, kind: 'h7-text-not-preserved', expected: normCmp(t.text).slice(0, 40), actual: normCmp(it.text).slice(0, 40) });
      }
      if (ctx.hostByH7 && ctx.hostByH7.has(own)) {
        const expectedHost = String(ctx.hostByH7.get(own));
        if (String(it.anchorToken) !== expectedHost) {
          mismatches.push({ token: t.id, kind: 'h7-anchor-mismatch', expectedHost, actualAnchor: String(it.anchorToken) });
        }
      }
      // (5) הפריט אחרי עוגנו (או באותו עמוד) — לעולם לא לפניו
      const anchorPage = firstPageByToken.get(String(it.anchorToken));
      if (anchorPage != null && it.page < anchorPage) {
        mismatches.push({ token: t.id, kind: 'h7-placed-before-anchor', itemPage: it.page, anchorPage });
      }
    }
  }
  // (4) פריטים חסרי מקור H7 (ownToken שאינו טוקן H7 — יכולים להיות סגנונות-צד
  // לגיטימיים; מדווח רק כשאין מקור כלל ואין isCustomStyle)
  for (const [own, items] of placedByOwn) {
    if (sourceH7.has(own)) continue;
    if (items.some(it => it.isCustomStyle)) continue;
    mismatches.push({ token: own, kind: 'side-item-without-h7-source', count: items.length });
  }
  // (6) דחויים שלא נסגרו בהצבה — זרימה תקינה (עמוד נושא/המשך) רק אם הפריט
  // בסופו של דבר מוקם; מדווח רק מי שהופיע ב-deferred אך לא ב-placed.
  const placedOwns = new Set(placedByOwn.keys());
  for (const d of deferred) {
    const own = d.ownToken != null ? String(d.ownToken) : (d.tokenId != null ? String(d.tokenId) : null);
    if (own != null && !placedOwns.has(own)) {
      mismatches.push({ token: own, kind: 'h7-deferred-never-placed', reason: d.reason, page: d.page });
    }
  }
  void pages;
  return mismatches;
}

module.exports = { lineYTop, headingInk, columnDividerSpans, placeSideNotes, verifyH7Conversion, estimateSideNoteHeight, CONTAINMENT_PX, STACK_GAP_PX, SIDE_NOTE_FONT_FACTORS };
