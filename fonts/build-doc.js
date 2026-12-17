// node build-doc.js — בונה מ-content.js את FONTS_HE.md ואת fonts-prompts.html (דף עצמאי עם כפתורי העתקה)
'use strict';
const fs = require('fs'), path = require('path');
const { fonts, types, sharedHe, sharedEn } = require('./content.js');
const pct = (v) => Math.round(v * 100) + '%', em = (v) => Number(v).toFixed(3).replace(/0$/, '');
const range = (s) => String(s).split('–').map((x) => pct(Number(x))).join('–');
const widths = (w) => w.split(' ').map((x) => x[0] + ' ' + pct(Number(x.slice(1)))).join(', ');
const rolesOf = (f) => types.filter((t) => t[4] === f.key).map((t) => `${t[1]} (${t[3]}${/^\d/.test(t[3]) ? ' נק׳' : ''})`).join('; ');
const STATUS = ['חופשי, אין צורך להכין', 'להכין', 'רשות'];

const measuresHe = ({ m, w }) => [
  `גובה האות (H): ${em(m.H)} מגודל הגופן. כל המידות הבאות הן באחוזים מ-H.`,
  `עובי רגל: ${pct(m.leg)} (טווח ${range(m.legR)}). עובי גג: ${pct(m.roof)}. עובי בסיס: ${pct(m.base)}.`,
  `ה-ל עולה מעל הגג: ${pct(m.lam)}. ן יורדת מתחת לשורה: ${pct(m.desc)}. ${m.tag ? `תג או קרן מעל הגג: ${pct(m.tag)}.` : 'אין תג מעל הגג.'}`,
  `רווח בין אותיות: ${pct(m.sb)}. רווח בין מילים: ${em(m.sp)} מגודל הגופן. רוחב אות ממוצע: ${em(m.avg)} מגודל הגופן.`,
  `רוחב כל אות: ${widths(w)}.`];
const measuresEn = ({ m, w }) => [
  `Letter height H = ${em(m.H)} em. All values below are percentages of H.`,
  `Leg thickness ${pct(m.leg)} (range ${range(m.legR)}); roof ${pct(m.roof)}; base ${pct(m.base)}.`,
  `Lamed rises ${pct(m.lam)} above the roof; final nun drops ${pct(m.desc)} below the baseline; ${m.tag ? `tag or horn ${pct(m.tag)} above the roof` : 'no tag above the roof'}.`,
  `Gap between letters ${pct(m.sb)}; word space ${em(m.sp)} em; average advance width ${em(m.avg)} em.`,
  `Letter widths: ${widths(w)}.`];
// הדרישה המרכזית: דמיון מרבי לגופן שבתמונה, בלי להעתיק אותו. גופן חופשי מותר גם לשנות ישירות.
const LIKE_HE = [
  'מצורפת תמונה של הגופן הנוכחי, והיא הייחוס המחייב.',
  'המטרה העיקרית: גופן חדש שדומה ככל האפשר לגופן שבתמונה, עד הגבול שהחוק מתיר. כשמחליפים ביניהם בספר, העמוד צריך לשמור על אותו אופי, אותה כהות ואותו אורך שורה.', '',
  'להידמות ככל האפשר: הרושם הכללי, הכהות, עובי הקווים והניגודיות, רוחב כל אות, הגבהים, הריווח, סוג הראשים והקצוות וזווית החיתוך. כשהתיאור והתמונה אינם מתיישבים, התמונה קובעת.',
  'לצייר מחדש: כל קו מתאר נבנה מאפס. לא להריץ עקיבה אוטומטית על התמונה, לא להניח את האותיות מעליה ולהעתיק את קו ההיקף, ולא לפתוח, להמיר או לשנות את קובץ הגופן הקיים. לא להעתיק ממנו טבלת קרנינג.',
  'להבדיל בפרטים: לתת פתרון מקורי, באותה רוח, לצורת התג, לסיומי הרגליים ולאותיות המזהות א, ל, ע, צ, ש. ההבדל ניכר בהגדלה ובהנחת אות על אות, ואינו בולט בקריאה רגילה.',
  'שם: לתת שם חדש, שאינו מזכיר את שם הגופן הקיים.',
  'לסיום: לצרף השוואה של כל אות ליד האות שבתמונה, ולרשום מה נשאר דומה ומה שונה.'];
const LIKE_EN = [
  'The attached image shows the current typeface. It is the binding visual reference.',
  'Main goal: a new typeface that resembles the one in the image as closely as the law allows. When one replaces the other in a book, the page must keep the same character, colour and line length.', '',
  'Match as closely as possible: overall impression, colour, stroke weights and contrast, the width of every letter, heights, spacing, the type of heads and terminals, and the cutting angle. Where the description and the image disagree, follow the image.',
  'Draw from scratch: build every outline new. Do not auto-trace the image, do not overlay it and copy the contour, and do not open, convert or modify the existing font file. Do not copy its kerning table.',
  'Differ in the details: give an original solution, in the same spirit, for the tag, the leg terminals and the identifying letters alef, lamed, ayin, tsadi and shin. The difference shows when enlarged or overlaid, and does not stand out in normal reading.',
  'Name: give it a new name that does not recall the existing one.',
  'Finally: attach a letter-by-letter comparison with the image, listing what stayed similar and what differs.'];
const FREE_HE = ['מצורפת תמונה של הגופן הנוכחי, והיא הייחוס המחייב. התוצאה צריכה להיות דומה לו ככל האפשר.', 'הגופן חופשי (רישיון OFL), ולכן מותר להתחיל מהקובץ שלו ולשנות אותו. התוצאה נשארת ברישיון OFL, ואסור להשתמש בשם שנשמר ברישיון המקורי.'];
const FREE_EN = ['The attached image shows the current typeface. It is the binding visual reference; match it as closely as possible.', 'The typeface is free (OFL), so you may start from its file and modify it. The result stays under the OFL, and any reserved font name must not be used.'];
const promptHe = (f) => [`עצב גופן עברי חדש: ${f.name}.`, `שימוש: ${rolesOf(f)}.`, '', ...(f.must ? LIKE_HE : FREE_HE), '', 'תיאור הגופן שבתמונה:', ...f.he.map(([h, t]) => `${h}: ${t}`), '', 'מידות יעד:', ...measuresHe(f).map((x) => '- ' + x)].join('\n');
const promptEn = (f) => [`Design a new Hebrew typeface: ${f.en}.`, '', ...(f.must ? LIKE_EN : FREE_EN), '', 'Description of the typeface in the image:', f.eng, '', 'Target proportions:', ...measuresEn(f).map((x) => '- ' + x)].join('\n');

const INTRO = [
  'סט מינימלי: שמונה גופנים מסומנים «להכין». הם מחליפים את כל הגופנים הקנייניים שבברירת המחדל.',
  'ארבעה גופנים כבר חופשיים (רישיון OFL) ואפשר להטמיע אותם היום: Frank Ruhl Libre, David Libre, Noto Serif Hebrew, Assistant. לצד הקובץ מצרפים את נוסח הרישיון.',
  'לכל גופן יש תמונה של הגופן הנוכחי ופרומט. שולחים ל-AI את שניהם יחד: מעתיקים את התמונה ומדביקים, ואחר כך את הפרומט.',
  'הפרומט דורש דמיון מרבי לגופן הנוכחי, עם ציור חדש של כל אות.',
  'המידות נמדדו מקובצי הגופנים שהתוכנה משתמשת בהם כיום. התיאורים נכתבו מהתבוננות בדוגמאות שלהם.',
  'פרטי הרישיון נקראו מתוך הקבצים ואינם ייעוץ משפטי. לפני הפצה מסחרית כדאי שמי שמתמצא בזכויות יוצרים יאשר את המקור של כל גופן.'];
const SRC = [['חוק זכות יוצרים, סעיפים 41א ו-47', 'https://he.wikisource.org/wiki/חוק_זכות_יוצרים'], ['פרנק-ריהל', 'https://fontsinuse.com/typefaces/45807/frank-ruehl'], ['רפאל פרנק', 'https://alefalefalef.co.il/en/%D7%A8%D7%A4%D7%90%D7%9C-%D7%A4%D7%A8%D7%A0%D7%A7/'], ['מרים', 'https://www.fontsinuse.com/typefaces/23932/mirjam'], ['הדסה פרידלנדר', 'https://learn.microsoft.com/en-us/typography/font-list/hadassah-friedlaender'], ['כתב רש״י', 'https://en.wikipedia.org/wiki/Rashi_script'], ['Noto Rashi Hebrew, חלופה חופשית לרש״י', 'https://fontsource.org/fonts/noto-rashi-hebrew/about']];
const LIMITS = [
  'בישראל גופן מוגן בזכות יוצרים 70 שנה מהפרסום (סעיף 41א). כל הגופנים הקנייניים שברשימה עדיין מוגנים.',
  'החוק אינו קובע אחוז דמיון מותר. בתביעה על העתקת גופן נשקל, בין השאר, כמה אפשרויות עיצוב היו למעצב (סעיף 47(ב)).',
  'לכן הסיכון עולה ככל שהדמיון גדול. סגנון כללי, כמו רש״י או מרובע של ספרי קודש, אינו שייך לאיש; קווי המתאר והפרטים הייחודיים של גופן מסוים כן מוגנים.',
  'הפרומט מצמצם את הסיכון ואינו מבטל אותו. לפני הפצה, עורך דין צריך להשוות את הגופן המוגמר למקור.',
  'מי שרוצה את הגופן הקיים בדיוק, הדרך היא לרכוש רישיון הטמעה מבעליו.'];
const fontName = (f) => f ? f.name : '';
const byKey = Object.fromEntries(fonts.map((f) => [f.key, f]));
const order = [...fonts].sort((a, b) => ((a.must || 3) - (b.must || 3)));

// ---------- MD ----------
const md = ['# סוגי הטקסט בספר והגופנים שלהם', '', ...INTRO.map((x) => '- ' + x), '', '## עד כמה מותר להידמות', '', ...LIMITS.map((x) => '- ' + x), '', '## כל סוגי הטקסט', '', '| קבוצה | סוג הטקסט | גופן ברירת המחדל | גודל (נק׳) | הסגנון |', '| --- | --- | --- | --- | --- |',
  ...types.map((t) => `| ${t[0]} | ${t[1]} | ${t[2]} | ${t[3]} | ${fontName(byKey[t[4]])} |`), '', '## הגופנים'];
for (const f of order) md.push('', `### ${f.name}`, '', `![הגופן הנוכחי, לצירוף לפרומט](samples/${f.key}.png)`, '', `היום: ${f.now} · ${f.lic} · **${STATUS[f.must]}**`, '', '```', promptHe(f), '```', '', '```', promptEn(f), '```');
md.push('', '## דרישות לכל הגופנים', '', '```', sharedHe, '```', '', '```', sharedEn, '```', '', '## מקורות', '', ...SRC.map(([n, u]) => `- [${n}](${u})`), '');
fs.writeFileSync(path.join(__dirname, 'FONTS_HE.md'), md.join('\n'));

// ---------- HTML ----------
const h = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const img = (k) => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'samples', k + '.png')).toString('base64');
const card = (f) => `<section id="${f.key}"><h2>${h(f.name)} <small class="s${f.must}">${STATUS[f.must]}</small></h2>
<p>היום: <b dir="auto">${h(f.now)}</b> · ${h(f.lic)}<br>משמש ל: ${h(rolesOf(f))}</p>
<img src="${img(f.key)}" alt="האותיות של ${h(f.now)}" loading="lazy">
<dl>${f.he.map(([t, x]) => `<dt>${h(t)}</dt><dd>${h(x)}</dd>`).join('')}<dt>מידות</dt><dd>${measuresHe(f).map(h).join('<br>')}</dd></dl>
<div class="b"><button data-img="${f.key}">העתקת התמונה</button><a class="dl" href="${img(f.key)}" download="${f.key}.png">הורדת התמונה</a><button data-k="${f.key}" data-l="he">העתקת הפרומט בעברית</button><button data-k="${f.key}" data-l="en">העתקת הפרומט באנגלית</button></div></section>`;
const data = { prompts: Object.fromEntries(fonts.map((f) => [f.key, { he: promptHe(f), en: promptEn(f) }])), shared: { he: sharedHe, en: sharedEn } };
fs.writeFileSync(path.join(__dirname, 'fonts-prompts.html'), `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>גופנים לספר: סגנונות ופרומטים</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.65 Tahoma,Arial,sans-serif;background:#f3f1ec;color:#22262e}
main{max-width:920px;margin:auto;padding:20px 16px 60px}h1{font-size:24px;margin:8px 0}h2{font-size:19px;margin:0 0 6px}h2 small{font-size:13px;padding:2px 9px;border-radius:10px;margin-inline-start:6px;background:#dfe3ea}h2 small.s1{background:#8a2f24;color:#fff}h2 small.s2{background:#e6c894}
section{background:#fff;border:1px solid #ddd8cd;border-radius:6px;padding:16px 18px;margin:16px 0}section img{display:block;width:100%;max-width:640px;margin:10px auto;border:1px solid #eee;padding:8px;background:#fff}
dl{margin:0}dt{font-weight:bold;margin-top:8px}dd{margin:0}
.t{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #ddd8cd;padding:5px 9px;text-align:right;vertical-align:top}th{background:#ece7db}a{color:#8a2f24}
#bar{position:sticky;top:0;background:#22262e;color:#fff;padding:9px 16px;z-index:2}#bar label{cursor:pointer}#msg{margin-inline-start:14px;color:#f1cf98}
.b{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}button{font:inherit;padding:6px 14px;border:1px solid #8a2f24;background:#8a2f24;color:#fff;border-radius:5px;cursor:pointer}.dl{padding:6px 14px;border:1px solid #8a2f24;border-radius:5px;text-decoration:none}button:hover{background:#6f241b}:focus-visible{outline:2px solid #d98b2b;outline-offset:2px}
pre{white-space:pre-wrap;font:13px/1.6 Tahoma,Arial,sans-serif;background:#f8f6f1;padding:10px;border-radius:5px}
</style></head><body><div id="bar"><label><input type="checkbox" id="tech" checked> לצרף לכל העתקה את הדרישות הטכניות</label><span id="msg" role="status"></span></div><main>
<h1>גופנים לספר: סגנונות ופרומטים</h1><ul>${INTRO.map((x) => `<li>${h(x)}</li>`).join('')}</ul>
<section><h2>עד כמה מותר להידמות</h2><ul>${LIMITS.map((x) => `<li>${h(x)}</li>`).join('')}</ul></section>
<section><h2>כל סוגי הטקסט בספר</h2><div class="t"><table><tr><th>קבוצה</th><th>סוג הטקסט</th><th>גופן ברירת המחדל</th><th>גודל (נק׳)</th><th>הסגנון</th></tr>${types.map((t) => `<tr><td>${h(t[0])}</td><td>${h(t[1])}</td><td dir="auto">${h(t[2])}</td><td>${h(t[3])}</td><td><a href="#${t[4]}">${h(fontName(byKey[t[4]]))}</a></td></tr>`).join('')}</table></div></section>
${order.map(card).join('\n')}
<section><h2>דרישות טכניות לכל הגופנים</h2><pre>${h(sharedHe)}</pre></section><section><h2>מקורות</h2><ul>${SRC.map(([n, u]) => `<li><a href="${u}">${h(n)}</a></li>`).join('')}</ul></section>
</main><script>const D=${JSON.stringify(data).replace(/</g, '\\u003c')};
const say=(t)=>{document.getElementById('msg').textContent=t};
document.addEventListener('click',async(e)=>{const p=e.target.closest('button[data-img]');if(p){const s=p.closest('section');
try{const b=await(await fetch(s.querySelector('img').src)).blob();await navigator.clipboard.write([new ClipboardItem({'image/png':b})]);say('התמונה הועתקה. מדביקים אותה לפני הפרומט')}catch(_){say('ההעתקה נחסמה בדפדפן. אפשר להוריד את התמונה ולצרף אותה')}return}
const b=e.target.closest('button[data-k]');if(!b)return;const l=b.dataset.l,t=D.prompts[b.dataset.k][l]+(document.getElementById('tech').checked?'\\n\\n'+D.shared[l]:'');let ok=true;
try{await navigator.clipboard.writeText(t)}catch(_){const a=document.createElement('textarea');a.value=t;document.body.append(a);a.select();ok=document.execCommand('copy');a.remove()}
document.getElementById('msg').textContent=ok?'הועתק: '+b.closest('section').querySelector('h2').firstChild.textContent.trim():'ההעתקה נחסמה בדפדפן';});</script></body></html>`);
