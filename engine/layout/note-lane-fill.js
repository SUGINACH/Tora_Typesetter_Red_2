// engine/layout/note-lane-fill.js — הערות רציפות: יישור השורות המשותפות ומילוי השורה האחרונה
'use strict';

/*
 * הערות שרצות זו אחר זו הן פסקה אחת. repackNoteLane קבע כמה שורות הן תופסות, ולפיו נשמר להן מקום.
 * כאן, בציור בלבד, נבחרות מחדש נקודות השבירה כך שכל שורה, וגם האחרונה, מגיעה לשני הצדדים ברווח
 * שווה לכל אורכה. לעולם לא נוספת שורה; אם נחסכה אחת, savedPx אומר בכמה המרזב נמוך ממה שנשמר.
 * אם אין חלוקה בתוך הגבולות נשארות השורות של repackNoteLane, והאחרונה לימין.
 * אלה אותם גבולות ואותה שיטה של מילוי השורה האחרונה בגוף (typography/last-line-fill.js).
 */

const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * @param {{items:Array, totalHeightPx:number}} rep — הפלט של repackNoteLane
 * @param {number} widthPx — רוחב הנתיב
 * @param {{min:number, max:number, fillLast:boolean, gapSpaces:number}} opts — הגבולות ביחס לרווח הרגיל
 * @param {(note:object)=>Array<number>} prefixOf — רוחבי הסמן ומה שלפני המילה הראשונה, כפי שיצוירו
 * @param {(text:string)=>boolean} isLive — האם המילה מצוירת
 * @returns {{items:Array, savedPx:number}} — אותם פריטים; לשורות נוספו offsetPx ו-gapPx
 */
function fillNoteLane(rep, widthPx, opts, prefixOf, isLive) {
  const out = [];
  let up = 0; // כמה עלו השורות, אחרי שורות שנחסכו
  for (let i = 0; i < rep.items.length;) {
    const chain = [];
    const first = rep.items[i];
    const open = (it) => it.rows && it.rows.every((r) => !r.image) && it.note.lineH === first.note.lineH;
    for (let j = i; j < rep.items.length && open(rep.items[j]) && (j === i || rep.items[j].joined || !startsAlone(rep.items[j].note)); j++) chain.push(rep.items[j]);
    if (!chain.length) { out.push({ ...first, yTop: r3(first.yTop - up) }); i++; continue; }
    i += chain.length;
    const res = fillChain(chain, widthPx, opts, prefixOf, isLive);
    out.push(...res.items.map((it) => ({ ...it, yTop: r3(it.yTop - up) })));
    up += res.savedPx;
  }
  return { items: out, savedPx: r3(up) };
}

const startsAlone = (n) => n.isContinuation === true || n.mode === 'split-rest' || n.continuationOf != null;

function fillChain(chain, widthPx, opts, prefixOf, isLive) {
  // יחידות: מילה של הערה; הסמן מחובר למילה הראשונה. lead = הרווח שלפניה, ביחידות של רווח רגיל
  const units = [];
  let space = 0;
  chain.forEach((it, ni) => {
    space = space || Number(it.note.spaceW) || 0;
    const pre = prefixOf(it.note);
    let opened = false;
    for (const row of it.rows) {
      for (let w = row.wFrom; w < row.wTo; w++) {
        const live = isLive(it.note.noteWords[w]);
        const own = opened ? [] : pre;
        const ink = own.reduce((s, v) => s + v, 0) + (live ? row.wordW[w - row.wFrom] : 0);
        units.push({ ni, w, ink, inner: own.length - (live ? 0 : 1), width: row.wordW[w - row.wFrom], lead: live || own.length ? (opened || !ni ? 1 : opts.gapSpaces) : 0, tied: !!(it.note.noBreakAt && it.note.noBreakAt[w]) });
        opened = true;
      }
    }
  });
  const N = units.length, base = chain[0].yTop, lineH = Number(chain[0].note.lineH);
  const last = chain[chain.length - 1];
  const rowsNow = Math.round((last.yTop + last.rows[last.rows.length - 1].dy - base) / lineH) + 1;
  if (!N || !(space > 0)) return { items: chain, savedPx: 0 };

  // המקומות שבהם נשבר היום
  const cutsNow = [];
  let u = 0, line = 0;
  for (const it of chain) {
    for (const row of it.rows) {
      const at = Math.round((it.yTop + row.dy - base) / lineH);
      while (line < at) { cutsNow.push(u); line++; }
      u += row.wTo - row.wFrom;
    }
  }
  cutsNow.push(N);

  const ink = new Float64Array(N + 1), gaps = new Float64Array(N + 1);
  units.forEach((x, k) => { ink[k + 1] = ink[k] + x.ink; gaps[k + 1] = gaps[k] + x.inner + x.lead; });
  // מילה שפותחת שורה אינה נושאת את הרווח שלפניה
  const spanOf = (a, b) => ({ ink: ink[b] - ink[a], gaps: gaps[b] - gaps[a] - units[a].lead });
  const ratioOf = (a, b) => { const s = spanOf(a, b); return s.gaps > 0 ? (widthPx - s.ink) / s.gaps / space : Infinity; };

  // שורה שכבר היום רחבה מהגבול אינה פוסלת את השאר
  let cap = opts.max;
  for (let k = 0; k < cutsNow.length - 1; k++) {
    const r = ratioOf(k ? cutsNow[k - 1] : 0, cutsNow[k]);
    if (Number.isFinite(r) && r > cap) cap = r;
  }
  const solve = (m) => {
    if (m < 1) return null;
    let layer = new Map([[0, 0]]);
    const back = [];
    for (let k = 0; k < m; k++) {
      const next = new Map(), prev = new Map(), end = k === m - 1;
      for (const [a, sofar] of layer) {
        for (let b = a + 1; b <= N; b++) {
          const r = ratioOf(a, b);
          if (r < opts.min - 1e-9) break;
          if (b < N && units[b].tied) continue; // אין שוברים שורה בתוך ביטוי (no-break-phrases)
          if (end ? (b !== N || r > opts.max + 1e-9) : (b === N || r > cap + 1e-9)) continue;
          const d = r >= 1 ? (r - 1) / (opts.max - 1) : (1 - r) / (1 - opts.min), c = sofar + d * d;
          if (!next.has(b) || c < next.get(b) - 1e-12) { next.set(b, c); prev.set(b, a); }
        }
      }
      if (!next.size) return null;
      layer = next; back.push(prev);
    }
    const cuts = new Array(m);
    for (let k = m - 1, b = N; k >= 0; k--) { cuts[k] = b; b = back[k].get(b); }
    return { cuts, mean: layer.get(N) / m };
  };
  let best = null;
  if (opts.fillLast) {
    const same = solve(rowsNow), shorter = solve(rowsNow - 1);
    best = shorter && (!same || shorter.mean < same.mean) ? shorter : same;
  }
  const cuts = best ? best.cuts : cutsNow;

  const items = chain.map((it) => ({ ...it, rows: [], joined: false }));
  cuts.forEach((b, k) => {
    const a = k ? cuts[k - 1] : 0, s = spanOf(a, b), end = k === cuts.length - 1;
    const full = s.gaps > 0 ? (widthPx - s.ink) / s.gaps : space;
    // שורה אחרונה שלא התמלאה נשארת ברווח רגיל, אלא אם ההערה נמשכת בעמוד הבא
    const gapPx = end && !best && last.note.mode !== 'split-first' ? Math.min(space, Math.max(0, full)) : Math.max(0, full);
    let pen = 0;
    for (let x = a; x < b;) {
      let y = x;
      while (y < b && units[y].ni === units[x].ni) y++;
      const part = spanOf(x, y), it = items[units[x].ni];
      if (x > a) pen += units[x].lead * gapPx;
      if (!it.rows.length) { it.yTop = r3(base + k * lineH); it.joined = x > a; }
      it.rows.push({
        wFrom: units[x].w, wTo: units[y - 1].w + 1, widthPx: r3(part.ink + part.gaps * space),
        wordW: units.slice(x, y).map((v) => v.width), dy: r3(base + k * lineH - it.yTop), offsetPx: r3(pen), gapPx
      });
      pen += part.ink + part.gaps * gapPx;
      x = y;
    }
  });
  for (const it of items) { it.offsetPx = it.rows[0].offsetPx; it.heightPx = r3(it.rows.length * lineH); }
  return { items, savedPx: (cutsNow.length - cuts.length) * lineH };
}

module.exports = { fillNoteLane };
