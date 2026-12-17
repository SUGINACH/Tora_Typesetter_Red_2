// engine/notes/series.js — מערכת הערות שנייה: «מקורות» בנפרד מ«הערות וביאורים», בתחתית אותו עמוד
'use strict';

/*
 * הערה שנפתחת במילת הפתיחה (fn2-prefix, ברירת מחדל «מקור:») שייכת למערכת השנייה: מספור, גופן
 * וקו משלה. המילה אינה מודפסת. הרשימה של העמוד נשארת בסדר המסמך, ולכן ההצבה, הפיצול
 * וההמשכים של המתכנן אינם משתנים; רק הסידור בתחתית העמוד הוא לפי מערכת.
 */
const SECOND = 2;

const twoSeries = (settings) => settings['fn2-enabled'] === true && settings['footnotes-enabled'] !== false
  && settings['note-placement-mode'] !== 'endnotes' && settings['note-placement-mode'] !== 'inline';

/** מסיר את מילת הפתיחה מהערות המערכת השנייה ומסמן אותן על הטוקן. */
function tagSecondSeries(t, settings) {
  const prefix = String(settings['fn2-prefix'] || '').trim();
  if (!prefix || !Array.isArray(t.notes) || t.noteSeries) return;
  const rx = new RegExp('^[\\s\\uE000]*' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\uE000]*');
  const series = {};
  const notes = t.notes.map((n, i) => {
    const text = String(n).replace(rx, '');
    if (text === String(n) || !text) return n; // הערה ריקה אחרי המילה נשארת כמות שהיא
    series[i] = SECOND;
    return text;
  });
  if (Object.keys(series).length) { t.notes = notes; t.noteSeries = series; }
}

/** ההערות של העמוד לפי מערכת, בסדר ההצגה. מערכת אחת ⇒ קבוצה אחת, בלי שינוי. */
function seriesGroups(notes, settings) {
  if (!settings || settings['fn2-enabled'] !== true) return [notes];
  const first = notes.filter((n) => n && n.series !== SECOND), second = notes.filter((n) => n && n.series === SECOND);
  if (!first.length || !second.length) return [notes];
  return settings['fn2-position'] === 'above-notes' ? [second, first] : [first, second];
}

/** האם ההערות של המערכת הזאת נכתבות ברצף, זו בהמשך זו. */
const runsOn = (note, settings) => (settings['fn2-enabled'] === true && note && note.series === SECOND
  ? settings['fn2-run-on'] === true : settings['footnote-run-on'] === true);

/**
 * סדר ההצבה כשאין מקום לכל ההערות: המערכת הקצרה בעמוד קודם, והארוכה היא שמתפצלת לעמוד הבא —
 * כדי שמקור קצר לא יידחה לעמוד אחר בגלל הערה ארוכה שלפניו. ⇒ { order: אינדקסים, short: כמה מהם הקצרה }
 */
function placingOrder(notes, settings, heightOf) {
  const groups = seriesGroups(notes, settings), at = new Map(notes.map((n, i) => [n, i]));
  if (groups.length < 2) return { order: notes.map((_, i) => i), short: 0 };
  const total = (g) => g.reduce((s, n) => s + heightOf(n), 0);
  const [a, b] = total(groups[0]) <= total(groups[1]) ? groups : [groups[1], groups[0]];
  return { order: [...a, ...b].map((n) => at.get(n)), short: a.length };
}

/** הרווח בין שתי המערכות, ובו קו ההפרדה של התחתונה. */
const seriesGapPx = (lineHeightPx) => Math.round(lineHeightPx * 0.8);

/** ההגדרות שלפיהן ממוספרת המערכת השנייה. */
const secondSettings = (settings) => ({ ...settings, 'footnote-marker-style': settings['fn2-marker-style'] });

module.exports = { SECOND, twoSeries, tagSecondSeries, seriesGroups, runsOn, placingOrder, seriesGapPx, secondSettings };
