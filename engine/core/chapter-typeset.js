// engine/core/chapter-typeset.js — עימוד פרק יחיד לעריכה מיידית
'use strict';

/**
 * מריץ את המנוע הרגיל על פרק אחד בלבד, כשהמונים (סימן, הערות, מספר עמוד, כותרת רצה)
 * ממשיכים מהנקודה שבה הפרק מתחיל בספר. אין כאן לוגיקת עימוד: אותו typeset, אותן
 * הגדרות. זוגיות העמוד הראשון נשמרת בעזרת פסקת מילוי שלפני הפרק, שאינה מוחזרת.
 */

const { typeset: defaultTypeset } = require('./pipeline');

const { rebasePage, chapterPageRange, carriesFromPrevious } = require('./chapter-pages');

/**
 * @param {{meta:string, text:string, tail?:string, settings:object, state:object, firstPage:number, gatePage?:number}} req
 *   meta = שורות הפתיח; text = פרק אחד או כמה רצופים; tail = הכותרת שפותחת את הפרק שאחריהם
 *   (סוף פרק נסגר אחרת מסוף ספר); state = הרשומה מ-chapterStates של העימוד המלא
 * @returns {{pages:Array, gate:object|null, states:Array, tokenBase:number, parityKept:boolean, spills:boolean}}
 *   spills = הערה גולשת לפרק הבא, ויש לעמד גם אותו
 */
function typesetChapter(req, env = {}, typeset = defaultTypeset) {
  const tail = req.tail ? `\n${req.tail}\nא` : '';
  const tailHeads = req.tail ? req.tail.split('\n').filter((x) => x.trim()).length : 0;
  const num = (st) => Number(st.tokenId.slice(1));
  // התוכן המפורט נכנס תמיד אחרי השער הראשון ומסיט את הזוגיות; בספר עצמו הוא רק בחלק הראשון.
  const noDetail = { ...req.settings, 'toc-detail-enabled': false };
  const tries = [];
  if (req.settings['toc-general-enabled'] !== false) tries.push(['', noDetail], ['א\n', noDetail]);
  tries.push(['', req.settings], ['א\n', req.settings]);
  let best = null;
  for (const [filler, settings] of tries) {
    const tokenBase = filler ? 1 : 0;
    const r = typeset(`${req.meta ? req.meta + '\n' : ''}\n${filler}${req.text}${tail}`, settings, {
      ...env,
      chapterContext: { ...req.state, firstToken: tokenBase }
    });
    const pages = r.pageModel.pages;
    const own = r.chapterStates.find((s) => num(s) === tokenBase + 1);
    const nextToken = r.tokens.length - tailHeads;
    const next = tail ? r.chapterStates.find((s) => num(s) === nextToken) : null;
    if (!own || own.page == null || (tail && (!next || next.page == null))) throw new Error('chapter-typeset: chapter has no pages');
    const { first, last, gate } = chapterPageRange(pages, own.page, next ? next.page : pages.length);
    if (first < 0) throw new Error('chapter-typeset: chapter has no body pages');
    const cand = {
      pages: pages.slice(first, last + 1).map((p, i) => rebasePage(p, req.firstPage + i)),
      gate: gate >= 0 && req.gatePage >= 0 ? rebasePage(pages[gate], req.gatePage) : null,
      states: r.chapterStates.filter((s) => num(s) > tokenBase && (!next || num(s) < nextToken))
        .map((s) => ({ ...s, page: s.page == null ? null : Math.max(0, s.page - first) + req.firstPage })),
      tokenBase,
      parityKept: pages[first].isRecto === (req.firstPage % 2 === 0),
      spills: !!next && carriesFromPrevious(pages, next, pages.length)
    };
    if (env.keepRaw) cand.raw = { result: r, first, last }; // להגהה (audit/proof-runner.js): עמודי המנוע עצמם
    if (!best || cand.parityKept) best = cand;
    if (cand.parityKept) break;
  }
  return best;
}

module.exports = { typesetChapter, rebasePage, chapterPageRange, carriesFromPrevious };
