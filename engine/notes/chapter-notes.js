// engine/notes/chapter-notes.js — הערות סיום בסוף כל פרק (endnote-scope = chapter)
'use strict';

/**
 * במצב הזה ההערות של כל פרק נדפסות בגוף, מיד אחרי הטקסט שלו ולפני הכותרת הבאה ברמה 0–2:
 * שורת כותרת («הערות») ואחריה פסקה לכל הערה, באותו טור ובאותה זרימה של הגוף.
 * הפסקאות נבנות באותו מנוע שורות של הגוף, בגופן ובגודל של ההערות, והמתכנן מציב אותן כמו כל פסקה.
 * עמודי ההערות שבסוף הספר (layout/endnote-pages.js) אינם נבנים במצב הזה.
 *
 * הכרעות (ENGINE_GUIDE.md, «הערות סיום בסוף כל פרק»):
 *  - הכותרת היא השורה הראשונה של בלוק ההערה הראשונה, ולא בלוק משלה: כך כללי הפתיחה של
 *    המתכנן (שתי שורות לפחות בתחתית טור) אינם משאירים אותה לבד, ואין לה רישום «שורה קצרה».
 *    היא מסומנת window כדי שעימוד מחדש של פסקה (dp-planner, rewrapParagraphPlusOneLine) לא יבלע אותה.
 *  - לכל שורה מזהה נפרד (tN~nK, tN~n), כדי שאף מספר טוקן אמיתי לא יודפס הרחק ממקומו במקור
 *    (מפת העמודים בעורך, ui/precise/chapter-map.js, מחשבת את תחילת העמוד מהמספר הקטן בו).
 *  - אות בתחילת ההערה להערה שיש לה סימן בגוף, ולפסקה בסגנון «הערת סיום» שיש לסגנון שלה מונה.
 *    שורת «הערת סיום» נדפסת בלי אות, כמו היום בעמודי ההערות (endnote-pages.js חותם את ההערה לפני שהסמן מוקצה).
 *  - הגופן נמסר על ריצת הטקסט עצמה: במדידה המעוצבת (shaped) המשפחה נלקחת מהריצה, לא מ-baseStyle.
 */

const { layoutModelBlock } = require('../line/pipeline-bridge');
const { baseStyleOf } = require('../line/line-items');
const { itemId } = require('../model/identity');
const { MeasureAPI } = require('../typography/measure-api');
const { familyFontKeyOf, familyOfFontKey } = require('../typography/font-keys');

/** ההערות נדפסות בסוף כל פרק, ולא בעמודי הערות בסוף הספר */
const chapterNotesOn = (settings) => settings['note-placement-mode'] === 'endnotes' && settings['endnote-scope'] === 'chapter';

/** גודל ההערה וגודל הכותרת: כמו בעמודי ההערות (layout/notes-model.js; materialize.js, projectEndnotePage) */
const noteSizePt = (settings) => (Number(settings['body-font-size-pt']) || 12) * 0.8;
const titleSizePt = (settings) => (Number(settings['body-font-size-pt']) || 12) * 1.2;
/** גופן הכותרת: כמו כותרת עמודי ההערות (structural-stamps.js), כבר מודגש — בלי הדגשה מלאכותית נוספת */
const titleFamilyOf = (settings) => familyOfFontKey(familyFontKeyOf(settings['endnote-title-font']) || 'heading') || settings['endnote-title-font'] || 'David Libre';

/** האות שבתחילת ההערה, כפי שהיא נדפסת: עם נקודה, אלא אם הסמן כבר מסתיים בסימן (כמו materialize.js) */
const labelOf = (marker) => (marker ? `${marker}${/[.)׳']$/.test(String(marker)) ? '' : '.'}` : '');

/** מזהה השורות של הערה: נגזר מהפסקה שבה היא נכתבה */
const noteTokenId = (n) => (n.noteIndex != null ? `${n.tokenId}~n${n.noteIndex}` : `${n.tokenId}~n`);

/** פריט טקסט אחד, במבנה של model/document-model.js (runsToItems), עם המשפחה על הריצה */
function textBlock(id, text, family) {
  return {
    id, kind: 'paragraph',
    items: [{
      id: itemId(id, 'text', 0, 0, text.length), kind: 'text', parentId: id, order: 0,
      sourceRange: { start: 0, end: text.length }, sourceText: text,
      payload: { text, runs: [{ text, fontFamily: family || null, sourceStart: 0, sourceEnd: text.length, role: family ? 'fontRange' : null }] },
      styleRef: family ? { family: null, resolvedBy: 'per-run', inherits: false, multiFamily: true } : { family: null, resolvedBy: 'body-default', inherits: true },
      constraints: { atomic: false, participates: 'inline', splittable: 'line' },
      diagnostics: []
    }]
  };
}

/**
 * הבלוקים של הערות פרק אחד.
 * @param {Array<{tokenId:string, noteIndex:?number, text:string, marker:?string, fromInline:?boolean, fromCustomEndnote:?boolean}>} notes לפי סדר ההופעה
 * @param {object} ctx { settings, widthPx, api, measureCtx, title, part }
 * @returns {{blocks:Array, tokens:Array}} tokens = המזהים החדשים, למודל העמודים
 */
function buildChapterNoteBlocks(notes, ctx) {
  const { settings, widthPx, api, measureCtx } = ctx;
  if (!notes.length) return { blocks: [], tokens: [] };
  const blocks = [], tokens = [];
  const family = String(settings['f-note-body-font'] || '').trim() || null, notePt = noteSizePt(settings);
  const color = settings['f-note-body-color'] && String(settings['f-note-body-color']).toLowerCase() !== '#000000' ? settings['f-note-body-color'] : null;
  const noteApi = (family && MeasureAPI.forFamily(family, settings)) || api;
  const build = (id, text, sizePt, fam, extra) => layoutModelBlock(textBlock(`cn-${id}`, text, fam), {
    settings, kind: 'paragraph', widthPx,
    lineHeightPx: api.lineHeightPx(sizePt),
    baseStyle: baseStyleOf({ ...settings, 'body-font-size-pt': sizePt }, 'paragraph'), // המשפחה על הריצה (textBlock)
    wordOverlay: () => null, // בלי הגודל המיוחד של סוגריים בגוף: ההערה כולה בגודל אחד
    runts: settings['runt-min-width-pct'],
    compactLineModel: true,
    measureCtx,
    ...extra
  }).view;

  const titleFamily = titleFamilyOf(settings);
  // הערה ריקה נדפסת כאות לבדה, כמו בעמודי ההערות; הערה ריקה בלי אות אינה נדפסת
  notes.filter((n) => String(n.text || '').trim() || n.marker).forEach((n, k) => {
    // אות: הסמן שבגוף, או המונה של פסקה בסגנון «הערת סיום» (כמו בעמודי ההערות). שורה גלויה — בלי אות
    const id = noteTokenId(n), label = n.marker ? labelOf(n.marker) : '';
    // הרווח שאחרי האות נמדד כמו שהאות נדפסת (materialize.js: גופן ההערה, בגודל ההערה)
    const labelW = label ? noteApi.measureTextWidth(label, notePt, 0) : 0, lead = label ? labelW + noteApi.measureTextWidth(' ', notePt, 0) : 0;
    const text = String(n.text || '').trim() ? n.text : '\u00a0'; // אות לבדה: שורה בלי מילים
    const lines = build(id, text, notePt, family, label ? { window: { widthPx: lead, indent: true } } : {});
    for (const ln of lines) {
      ln.sizePt = notePt; if (family) ln.font = family;
      ln.chapterNote = 'note';
      ln.customStyle = { id: 'chapter-note', name: 'הערת פרק', layoutMode: 'regular', styleSpec: { align: 'right', ...(color ? { color } : {}) } };
    }
    if (label && lines.length) {
      lines[0].csCounterMark = label; lines[0].csCounterMarkW = labelW;
      // הסמן כפי שהוקצה, לבדיקת התאמת הסמנים (pipeline.js): רק להערה מתוך פסקה רגילה, כמו בעמודי ההערות
      if (n.fromInline && !n.fromCustomEndnote) lines[0].chapterNoteMarker = String(n.marker);
    }
    if (k === 0) {
      // הכותרת: שורה ממורכזת בראש הבלוק של ההערה הראשונה
      const titleLines = build(`${id}~t`, ctx.title, titleSizePt(settings), titleFamily);
      for (const ln of titleLines) {
        ln.sizePt = titleSizePt(settings); ln.font = titleFamily;
        ln.chapterNote = 'title'; ln.window = true; ln.isLast = false;
        delete ln.windowW; delete ln.windowWords; delete ln.fillLast; delete ln.openLast;
        ln.customStyle = { id: 'chapter-notes-title', name: 'כותרת הערות הפרק', layoutMode: 'regular', styleSpec: { align: 'center' } };
      }
      lines.unshift(...titleLines);
    }
    blocks.push({ kind: 'paragraph', tokenId: id, parts: [{ kind: 'text', value: n.text }], notes: [], bodyMarkers: [], lines, part: ctx.part, dh: null, chapterNote: true });
    tokens.push({ id, type: 'chapter-note', host: n.tokenId });
  });
  return { blocks, tokens };
}

module.exports = { chapterNotesOn, buildChapterNoteBlocks, noteSizePt, labelOf };
