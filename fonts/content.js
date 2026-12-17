// מקור אחד למסמך הגופנים: build-doc.js בונה ממנו MD ו-HTML
// מדידות: H גובה האות ב-em, leg עובי רגל, roof עובי גג, lam ל מעל הגג, desc ן מתחת לשורה, tag תג מעל הגג, sb מרווח בין אותיות (יחסית ל-H), avg רוחב אות ממוצע ב-em, sp רווח מילה ב-em
const W=(s)=>s;
exports.fonts=[
{key:'rashi',name:'רש״י לגוף הספר',en:'Rashi book text face',now:'Guttman Rashi',file:'Guttman-Rashi-Normal.ttf',must:1,
 m:{H:.60,leg:.11,legR:'.09–.15',roof:.22,base:.20,lam:.45,desc:.21,tag:.09,sb:.09,avg:.439,sp:.324},w:'א.79 ב.67 ג.50 ד.64 ה.78 ו.36 ח.79 י.36 ל.62 מ.85 ם.84 נ.44 ס.84 ע.88 פ.71 ק.77 ר.67 ש.78 ת.78',
 roles:'גוף הספר 12pt, הקדמה 11.5, סוגריים 10, סימון הערה 8',
 lic:'קנייני: Shmuel Guttman, 1992–2000',
 basis:'אותיות רש״י של דפוסים ישנים: גמרות, מקראות גדולות ושו״ת. לבחור סריקה של גוף 10–14pt ולא של כותרת.',
 he:[
 ['הרושם הכללי','אות רש״י זקופה, עגולה וקומפקטית, לקריאה רצופה של מאות עמודים. זו האות הספרדית החצי-רהוטה של דפוס הספרים, ולא כתב יד. השורה נראית כפס אפור אחיד, והאותיות צפופות זו לזו בלי לגעת.'],
 ['קווים וניגודיות','האופקיים עבים פי שניים מהאנכיים. הגג הוא קו עבה עם תחתית כמעט ישרה. הרגל הימנית יוצאת ממנו בכתף רחבה ומעוגלת, מתקמרת החוצה, ומתכנסת למטה שמאלה אל סיום דמוי טיפה. הרגל השמאלית דקה, בקו S עדין, ומתחדדת למטה.'],
 ['ראשים וקצוות','בקצה השמאלי של כל גג קרן קטנה, זקופה ומחודדת מעט, שעולה מעל הגג. אין תגים ואין עיטורים. קצות הבסיסים חתוכים באלכסון קצר. הפינות מעט רכות, כמו דיו שנספג בנייר.'],
 ['אותיות מפתח','א: גוף דמוי ח רחבה, ומעל הגג קו אלכסוני שעולה ימינה ומתעבה בקצהו. ב: צוואר מותניים מימין, בסיס כבד שפונה שמאלה. ג: קו מתקמר, ומשמאלו רגל קצרה דמוית מקבילית. ד: רגל אלכסונית שיורדת שמאלה ונגמרת בעיגול. ה: רגל ימנית מתקמרת, ובתוכה קו שמאלי נפרד בצורת סהר. ט: רגל שמאלית זקופה שיורדת מעט מתחת לשורה, וקשת ימנית שנסגרת אליה. ל: ראש קצר עם דגלון, ומתחתיו גוף עגול דמוי כ. מ: חריץ V עמוק בין הרגל השמאלית לקשת. ע: שתי זרועות מעוגלות שנפגשות בבסיס כבד. צ: גוף דמוי כ, ומעליו אותו קו אלכסוני של א. ץ: שתי זרועות פתוחות כמו Y על רגל יורדת. ק: רגל שמאלית נפרדת שיורדת מתחת לשורה. ש: קו שמאלי זקוף שיורד מעט מתחת לשורה, וממנו יוצאות ימינה שתי זרועות, העליונה נגמרת בקרן והתחתונה בעוקץ שעולה. ת: רגל ימנית של ח, ורגל שמאלית בקו S עם כף שפונה שמאלה.'],
 ['זוגות שאסור לבלבל','ס מול ם: שתיהן עגולות וסגורות, ול-ס זנב קצר מתחת לשורה בצד שמאל. א מול ח. צ מול כ. ד מול ר: ל-ד רגל ישרה באלכסון, ל-ר רגל מתקמרת. ב מול כ: ל-ב צוואר צר. ה מול ת.'],
 ['ספרות ופיסוק','ספרות פשוטות בניגודיות נמוכה, בגובה האות. נקודה, נקודתיים ופסיק בצורת מעוין. סוגריים דקים, גבוהים מעט מהאות.'],
 ['מה לא לעשות','לא כתב נטוי, לא קליגרפיה חגיגית, לא אותיות מרובעות עם רמז לרש״י, לא ניגודיות קיצונית, לא קצוות מעוטרים.']],
 eng:`Overall: an upright, round, compact Rashi-script (semi-cursive Sephardic) BOOK face for continuous reading at 10-12 pt. It must read as printed type, not handwriting. Even grey colour; letters sit close together without touching.
Strokes: horizontals are twice as thick as verticals. Each roof is a thick bar with a nearly straight underside. The right leg leaves it through a wide rounded shoulder, bows outward, then curls in to the lower left and ends in a teardrop. The left leg is thin, a gentle S-curve that tapers toward the foot.
Heads and terminals: a small upright, slightly pointed horn at the LEFT end of every roof. No tagin, no ornament. Base strokes end in a short diagonal cut. Corners are slightly soft, as if ink had spread in paper.
Key letters: alef = a wide het-like body with a diagonal stroke rising to the right above the roof, thicker at its tip. bet = pinched waist on the right, heavy base pointing left. gimel = a bowed stroke with a short parallelogram foot on its left. dalet = a diagonal leg falling to the lower left, rounded end. he = bowed right leg with a separate crescent stroke inside on the left. tet = upright left stem dropping slightly below the baseline, right arc closing into it. lamed = short ascender with a small flag over a round kaf-like body. mem = deep V notch between left stroke and arch. ayin = two rounded arms meeting in a heavy base. tsadi = kaf-like body carrying the same rising diagonal as alef. final tsadi = open Y arms on a descending stem. qof = separate left leg below the baseline. shin = an upright left stem dropping slightly below the baseline, with two arms going right: the upper ends in a horn, the lower in a small upward tick. tav = het-like right leg, S-shaped left leg with a foot turned left.
Must stay distinct: samekh vs final mem (both round and closed; samekh has a short tail below the baseline on the left); alef vs het; tsadi vs kaf; dalet (straight diagonal leg) vs resh (bowed leg); bet (pinched waist) vs kaf; he vs tav.
Figures and punctuation: plain low-contrast lining figures at letter height; diamond-shaped dots; thin parentheses slightly taller than the letters.
Avoid: slant, ceremonial calligraphy, square Hebrew with a Rashi accent, extreme contrast, decorated terminals.`},

{key:'liv',name:'מרובע ספרים, רגיל',en:'Square book face, regular',now:'Livorna',file:'Livorna-Regular.ttf',must:1,
 m:{H:.51,leg:.10,legR:'.07–.12',roof:.215,base:.20,lam:.53,desc:.31,tag:.09,sb:.10,avg:.399,sp:.170},w:'א.84 ב.81 ג.50 ד.71 ה.76 ו.32 ח.82 י.33 ל.70 מ.88 ם.80 נ.42 ס.81 ע.74 פ.82 ק.77 ר.66 ש1.08 ת.93',
 roles:'כותרת עליונה 15pt (מרכז 11), כותרת משנה בשער 21, תיאור בשער 12',
 lic:'קנייני: FontBit',
 basis:'אות מרובעת של ספרי קודש מהמאה ה-19 ומתחילת המאה ה-20, בניגודיות גבוהה. גם פרנק-ריהל המקורי (1908–1910) מתאים כשלד.',
 he:[
 ['הרושם הכללי','אות מרובעת קלאסית של ספרי קודש: צרה, אלגנטית ומנוגדת. נראית חגיגית בגודל 15 ונקייה גם ב-11. האותיות צרות, ורווח המילה קטן.'],
 ['קווים וניגודיות','הגג עבה פי שניים מהרגל. הרגל מתחילה מתחת לגג כקו דק מאוד, מתעבה כלפי מטה כמו להב או עלה תלוי, ונגמרת בחוד אלכסוני. הצד השמאלי שלה ישר והימני קמור.'],
 ['ראשים וקצוות','בקצה השמאלי של הגג תג קטן שעולה ומסתלסל, כמו להבת נר. הקצה הימני של הגג מעוגל ובולט מעט מעבר לרגל. הבסיסים נמשכים שמאלה ונגמרים בחוד שפונה מעט למטה.'],
 ['אותיות מפתח','א: אלכסון עבה, זרוע ימנית עם ראש דמוי מעוין שמחוברת אליו בקו שיער, ורגל שמאלית דמוית עלה עם כף. ב: עקב קטן שבולט מימין לרגל, וחוד בקצה הבסיס משמאל. ג: ראש מעוין, גוף מתקמר, וכף שמאלית עם חוד. ה: רגל שמאלית נפרדת, דקה למעלה ועבה למטה. ל: צוואר קצר עם ראש להבה, ורגל שיורדת שמאלה בקו S ונגמרת בטיפה. מ: רגל שמאלית דקה ונפרדת מהבסיס. ע, צ, ש: ראשי להבה, וקווי החיבור דקים כשערה. ע יורדת בשיפוע מתחת לשורה. ת: רגל שמאלית מתפתלת עם כף מחודדת.'],
 ['זוגות שאסור לבלבל','ם מרובעת עם פינה ימנית מעוגלת, ו-ס מתחדדת למטה. ד עם עקב מימין, ר מעוגלת. ב עם עקב, כ מעוגלת. ו, ז ו-ן: ל-ז ראש שבולט לשני הצדדים.'],
 ['ספרות ופיסוק','ספרות מנוגדות בגובה האות, ברוח הספרות של דפוס רומי קלאסי. נקודות בצורת מעוין. סוגריים דקים.'],
 ['מה לא לעשות','לא לעבות את הרגליים כדי להקל על הקריאה, לא לעגל את החודים, לא להרחיב את האותיות.']],
 eng:`Overall: a classic square Hebrew face for religious books: narrow, elegant, high contrast. Festive at 15 pt, still clean at 11 pt. Narrow letters, small word space.
Strokes: roofs are twice as thick as legs. Each leg starts under the roof as a very thin stroke, swells downward like a blade or a hanging leaf, and ends in a diagonal point. Its left side is straight, its right side convex.
Heads and terminals: at the LEFT end of the roof a small tag rises and curls like a candle flame. The right end of the roof is rounded and slightly overhangs the leg. Base strokes run left and end in a sharp point turned slightly downward.
Key letters: alef = thick diagonal; right arm with a diamond-like head joined by a hairline; leaf-shaped left leg with a foot. bet = small heel projecting right of the stem, pointed toe at the left of the base. gimel = diamond head, bowed body, pointed foot to the left. he = detached left leg, thin at the top and thick at the bottom. lamed = short neck with a flame head; the leg falls to the lower left in an S and ends in a drop. mem = thin left leg detached from the base. ayin, tsadi, shin = flame heads joined by hairlines; ayin slopes below the baseline. tav = winding left leg with a pointed foot.
Must stay distinct: final mem (square, rounded right corner) vs samekh (tapers at the bottom); dalet (heel on the right) vs resh (rounded); bet (heel) vs kaf (rounded); vav / zayin / final nun (zayin's head projects on both sides).
Figures and punctuation: high-contrast lining figures at letter height, in the spirit of classic roman book type; diamond-shaped dots; thin parentheses.
Avoid: thickening the legs, blunting the points, widening the letters.`},

{key:'livb',name:'מרובע ספרים, מודגש',en:'Square book face, bold',now:'Livorna Bold («ליבורנה מודגש»)',file:'Livorna-Bold.ttf',must:1,
 m:{H:.51,leg:.13,legR:'.09–.16',roof:.295,base:.28,lam:.57,desc:.31,tag:.09,sb:.07,avg:.386,sp:.180},w:'א.86 ב.78 ג.50 ד.71 ה.78 ו.32 ח.82 י.33 ל.72 מ.89 ם.80 נ.44 ס.83 ע.71 פ.78 ק.78 ר.63 ש1.06 ת.90',
 roles:'מספר העמוד 11pt (אותיות עבריות)',
 lic:'קנייני: FontBit',
 basis:'אותה סריקה של המרובע הרגיל. אפשר לגזור ממנו.',
 he:[
 ['הרושם הכללי','המשקל הכבד של המרובע הרגיל, באותו שלד ובאותו רוחב. הוא מוסיף כהות לשורה בלי להאריך אותה.'],
 ['מה משתנה','כמעט כל העיבוי באופקיים: הגג והבסיס עבים ב-40% מהרגיל, והרגליים רק ב-30%. החללים הפנימיים נשארים פתוחים. המרווח בין האותיות מצטמצם מעט.'],
 ['מה נשאר','התג המסתלסל, הרגל שמתחדדת לחוד, החוד בקצה הבסיס, קווי השיער בש, בע ובא, והספרות הקלאסיות.'],
 ['הבדיקה החשובה','מספרי עמודים בגודל 11pt: אותיות בודדות ומספרים כמו קכ״ג ורל״ה חייבים להיקרא מיד. להקפיד על גרשיים ברורים ועל הבדל בין ד ל-ר ובין ה ל-ח.'],
 ['מה לא לעשות','לא עיבוי אחיד של כל המתאר, כמו הדגשה מלאכותית.']],
 eng:`Overall: the bold weight of the square book face: same skeleton, same widths. It adds colour without making the line longer.
What changes: almost all added weight goes into the horizontals (roofs and bases about 40% thicker than regular, legs about 30%). Counters stay open. Letter spacing tightens slightly.
What stays: the curled flame tag, legs swelling to a diagonal point, the pointed toe of the base, hairlines in shin, ayin and alef, classic figures.
Critical test: page numbers at 11 pt. Single letters and numerals such as קכ״ג and רל״ה must be read at once, with a clear gershayim and an obvious difference between dalet and resh, he and het.
Avoid: uniform outline thickening (synthetic bold).`},

{key:'frank',name:'מרובע כבד למילה ראשונה',en:'Heavy square face for opening words',now:'FrankReal Bold',file:'FrankReal-Bold.ttf',must:1,
 m:{H:.52,leg:.13,legR:'.10–.16',roof:.35,base:.33,lam:.45,desc:.25,tag:.11,sb:.10,avg:.425,sp:.190},w:'א.88 ב.77 ג.58 ד.75 ה.80 ו.42 ח.83 י.42 ל.72 מ.89 ם.83 נ.46 ס.83 ע.83 פ.77 ק.80 ר.67 ש1.10 ת.90',
 roles:'המילה הראשונה בסימן וה«חלון» 18pt (17.25 בהקדמה)',
 lic:'קנייני: Fontbit 2002, Nadav Ezra',
 basis:'המשקל הכבד של פרנק-ריהל בדפוסים מתחילת המאה ה-20. האות המקורית תוכננה ב-1908–1910 בידי רפאל פרנק, שנפטר ב-1920.',
 he:[
 ['הרושם הכללי','מרובע כבד ומסורתי, לפתיחת סימן. כתם שחור בולט ליד גוף של רש״י, ועדיין אות של ספר קודש ולא של כרזה. מופיע כמילה אחת או שתיים.'],
 ['קווים וניגודיות','אופקיים כבדים מאוד, שליש מגובה האות. הרגליים דקות מתחת לגג ומתרחבות כלפי מטה, והסיום שלהן חתוך באלכסון. ככל שהרגל יורדת הצד הימני מתקמר.'],
 ['ראשים וקצוות','תג דמוי להבה בקצה השמאלי של הגג, רחב בבסיסו. הפינה הימנית של הגג מעוגלת ברכות. הבסיסים הם מקביליות כבדות בחיתוך אלכסוני משמאל.'],
 ['אותיות מפתח','א: אלכסון עבה מאוד, וזרועות קצרות וכבדות. ב: עקב ברור מימין. ג: כף דמוית מקבילית. ל: צוואר קצר עם להבה, והרגל נגמרת בגולה. מ: רגל שמאלית דקה ומתקמרת. ע: בסיס שיורד בשיפוע מתחת לשורה. פ: נקודה פנימית כבדה. צ: שני ראשי להבה על בסיס שטוח. ש: שלושה ראשי להבה, וקו אמצעי דק באלכסון. ת: כף שמאלית דמוית מקבילית.'],
 ['ספרות ופיסוק','ספרות כבדות ומנוגדות בגובה האות. נקודות מעוין גדולות.'],
 ['דרישה מיוחדת','ראש האות מיושר לראש השורה הראשונה של הפסקה. לכן הגג חייב להיות באותו גובה בכל האותיות, והתג לבדו עולה מעליו.'],
 ['מה לא לעשות','לא אות מרובעת-שמנה אחידה. בלי הרגליים הדקות האות מאבדת את האופי.']],
 eng:`Overall: a heavy traditional square face for the opening word of a section. A strong black spot beside Rashi body text, yet still a religious-book letter and not a poster letter. Used for one or two words.
Strokes: very heavy horizontals, a third of the letter height. Legs are thin under the roof and widen downward, ending in a diagonal cut, with the right side bowing outward.
Heads and terminals: a flame-like tag at the LEFT end of the roof, broad at its root. The right corner of the roof is softly rounded. Bases are heavy parallelograms cut diagonally on the left.
Key letters: alef = very thick diagonal with short heavy arms. bet = clear heel on the right. gimel = parallelogram foot. lamed = short neck with a flame; the leg ends in a ball. mem = thin bowed left leg. ayin = base sloping below the baseline. pe = heavy inner drop. tsadi = two flame heads on a flat base. shin = three flame heads with a thin diagonal middle stroke. tav = parallelogram foot on the left.
Figures and punctuation: heavy, contrasted lining figures at letter height; large diamond dots.
Special requirement: the top of the letter is aligned with the top of the paragraph's first line, so every roof must sit at exactly the same height; only the tag rises above it.
Avoid: a uniformly fat square letter. Without the thin legs the character is lost.`},

{key:'black',name:'כותרות, כבד',en:'Heading face, black',now:'Alpha Black',file:'Alpha-Black.ttf',must:1,
 m:{H:.50,leg:.36,legR:'.36',roof:.28,base:.24,lam:.33,desc:.32,tag:.03,sb:.09,avg:.517,sp:.220},w:'א1.12 ב1.00 ג.77 ד.99 ה1.04 ו.49 ח1.14 י.43 ל.94 מ1.23 ם1.15 נ.69 ס1.14 ע1.11 פ1.03 ק1.11 ר.87 ש1.39 ת1.19',
 roles:'כותרת-על 26pt, «סימן» 20, כותרת 2 ב-17, כותרת התוכן 17, רמה 2 בתוכן 11',
 lic:'קנייני: FontBit',
 basis:'הסגנון מודרני, ואין לו מקור בדפוס ישן. בסיס אפשרי: אות ללא ניגודיות מתחילת המאה ה-20, כמו מרים של רפאל פרנק (1908). את ההתרחבות בקצוות מוסיפים בעיצוב חדש.',
 he:[
 ['הרושם הכללי','אות כותרת כבדה, רחבה ובטוחה, נקייה ממסורת של תגים אבל לא קרה. סנס-סריף הומניסטי, שהקווים בו מתרחבים מעט לקראת הקצוות.'],
 ['קווים וניגודיות','הניגודיות הפוכה מהמרובע המסורתי: האנכיים עבים יותר מהאופקיים. הרגליים ישרות ואחידות בעובין.'],
 ['ראשים וקצוות','במקום תג, דורבן זעיר בפינה השמאלית העליונה של הגג, ודורבן דומה בפינה הימנית התחתונה של הרגל. הם כמעט לא נראים בגודל קטן, ונותנים חדות בגודל גדול.'],
 ['צורה','כתפיים ימניות גדולות ומעוגלות. אותיות רחבות, חלקן רחבות מגובהן. חללים פנימיים מלבניים-מעוגלים, פתוחים ככל שהמשקל מרשה.'],
 ['אותיות מפתח','א: אלכסון רחב וישר, זרוע ורגל קצרות. ב: בסיס ישר שבולט מעט מימין. ג: רגל שמאלית אלכסונית. ל: ראש קצר, זקוף ושטוח, רק שליש מגובה האות. ע: בסיס שיורד מעט שמאלה. צ: בסיס שטוח. ץ: קו אלכסוני אחד ארוך. ק: רגל שמאלית נפרדת, עם חיתוך אלכסוני בתחתית. ש: שלושה ענפים על קערה מעוגלת. ת: כף שמאלית קצרה ומעוגלת.'],
 ['ספרות ופיסוק','ספרות סנס כבדות בגובה האות. נקודות עגולות או מרובעות-רכות, לא מעוין.'],
 ['מה לא לעשות','לא אות גאומטרית אחידה, לא פינות חדות לגמרי, לא תגים.']],
 eng:`Overall: a heavy, wide, confident heading face, free of traditional tags yet not cold. A humanist flared sans: strokes widen slightly toward their ends.
Strokes: contrast is the reverse of traditional square Hebrew: verticals are thicker than horizontals. Legs are straight and even in weight.
Heads and terminals: instead of a tag, a tiny spur at the upper-left corner of the roof and a matching spur at the lower-right corner of the leg. Almost invisible when small, crisp when large.
Shape: large rounded right shoulders. Wide letters, several wider than they are tall. Rounded-rectangular counters, as open as the weight allows.
Key letters: alef = broad straight diagonal with short arm and leg. bet = flat base projecting slightly on the right. gimel = diagonal left foot. lamed = short, upright, flat-topped ascender, only a third of the letter height. ayin = base falling slightly to the left. tsadi = flat base. final tsadi = one long diagonal. qof = detached left leg cut diagonally at the bottom. shin = three branches on a rounded bowl. tav = short rounded foot on the left.
Figures and punctuation: heavy sans lining figures at letter height; round or soft-square dots, not diamonds.
Avoid: uniform geometric letters, perfectly sharp corners, tags.`},

{key:'alpha',name:'כותרות, רגיל',en:'Heading face, regular',now:'Alpha',file:'Alpha-Regular.ttf',must:1,
 m:{H:.50,leg:.20,legR:'.20',roof:.12,base:.125,lam:.38,desc:.36,tag:.03,sb:.15,avg:.473,sp:.246},w:'א.96 ב.90 ג.63 ד.84 ה.89 ו.30 ח.99 י.26 ל.85 מ1.10 ם.99 נ.50 ס1.01 ע.89 פ.89 ק.98 ר.78 ש1.24 ת1.07',
 roles:'כותרת 3 ב-13.5pt, כותרת 4 ב-12.5, רמות 3–4 בתוכן 10.5, ערכי המפתח 10.5',
 lic:'קנייני: FontBit',basis:'אותו שלד של הכותרות הכבדות.',
 he:[
 ['הרושם הכללי','המשקל הרגיל של משפחת הכותרות. נקי, פתוח וקריא ב-10.5pt, ובולט בסגנון ולא בכובד.'],
 ['קווים','הרגל עבה מהגג ביחס של 5 ל-3. הקווים ישרים ונקיים.'],
 ['מה נשאר מהמשקל הכבד','הדורבנים הזעירים, הכתפיים המעוגלות, ה-ל הנמוכה עם הראש השטוח, והרגל הנפרדת של ק עם החיתוך האלכסוני.'],
 ['מה משתנה','האותיות צרות מעט מהכבד, והמרווח ביניהן גדול יותר. החללים הפנימיים פתוחים לגמרי.'],
 ['מה לא לעשות','לא להפוך לקו אחיד. ההבדל בין רגל לגג הוא האופי של המשפחה.']],
 eng:`Overall: the regular weight of the heading family. Clean, open, readable at 10.5 pt; it stands out by style, not by weight.
Strokes: legs are thicker than roofs, about 5 to 3. Straight, clean strokes.
Kept from the black weight: tiny spurs, rounded shoulders, low lamed with a flat top, detached qof leg with a diagonal cut.
What changes: letters slightly narrower, spacing looser, counters fully open.
Avoid: monoline strokes. The difference between leg and roof is the family's character.`},

{key:'light',name:'כותרות, קל',en:'Heading face, light',now:'Alpha Light',file:'Alpha-Light.ttf',must:1,
 m:{H:.50,leg:.135,legR:'.135',roof:.085,base:.09,lam:.37,desc:.36,tag:.03,sb:.19,avg:.469,sp:.256},w:'א.94 ב.89 ג.56 ד.82 ה.83 ו.26 ח.95 י.22 ל.79 מ1.06 ם.99 נ.45 ס.99 ע.88 פ.89 ק.94 ר.75 ש1.18 ת1.09',
 roles:'כותרת 5 ב-11.5pt, רמה 5 בתוכן',
 lic:'קנייני: FontBit',basis:'אותו שלד של הכותרות הכבדות.',
 he:[
 ['הרושם הכללי','המשקל הקל של אותה משפחה, לכותרות המשנה הנמוכות. עדין אבל לא קו שיער: חייב להישאר יציב בהדפסה ב-10pt.'],
 ['קווים','אותו יחס של 5 ל-3 בין רגל לגג, והכול דק בשליש מהרגיל.'],
 ['מרווחים','המרווח הגדול ביותר במשפחה, כחמישית מגובה האות.'],
 ['מה נשאר','כל סימני המשפחה: דורבנים, כתפיים עגולות, ל נמוכה, ק עם רגל נפרדת.']],
 eng:`Overall: the light weight of the same family, for the lowest subheadings. Delicate but not hairline: it must hold up in print at 10 pt.
Strokes: the same 5 to 3 ratio of leg to roof, everything about a third thinner than regular.
Spacing: the loosest of the family, about a fifth of the letter height.
Kept: all family marks: spurs, round shoulders, low lamed, qof with a detached leg.`},

{key:'sgula',name:'קליגרפי לשערים',en:'Calligraphic title face',now:'Lia Sgula',file:'Sgula-Regular.ttf',must:1,
 m:{H:.63,leg:.21,legR:'.20–.21',roof:.255,base:.22,lam:.66,desc:.61,tag:.12,sb:.02,avg:.582,sp:.323},w:'א.98 ב1.08 ג.66 ד1.00 ה.89 ו.41 ח.92 י.42 ל1.10 מ1.09 ם1.10 נ.75 ס1.06 ע.98 פ1.00 ק.97 ר.86 ש1.19 ת1.40',
 roles:'שם הספר בשער 46pt, שער חלק 50, רמה 1 בתוכן 12, כותרת קבוצה במפתח 13.5',
 lic:'לא נמצאו בקובץ פרטי בעלות',
 basis:'כתב מרובע אשכנזי בקולמוס רחב: שערי דפוס ישנים, מחזורים וכתבי יד מצולמים.',
 he:[
 ['הרושם הכללי','כתיבה חגיגית בקולמוס רחב, לשם הספר בשער. כהה, אחידה וצפופה, עם תנועה ברורה שמאלה. נראית כתובה ביד של סופר מיומן, אבל חוזרת על עצמה בדיוק כמו אות דפוס.'],
 ['הכלי','קולמוס רחב בזווית קבועה של כ-40 מעלות. כל שינוי בעובי נובע מכיוון התנועה. זו הסיבה שהאנכי והאופקי קרובים בעובין.'],
 ['ראשים וקצוות','ראשי מעוין מחודדים, כשהתג הוא פינה חדה שעולה משמאל. הרגליים אנכיות וישרות, ונגמרות בחיתוך אלכסוני ארוך שיוצר חוד משמאל.'],
 ['הסימן המובהק','בסיסי האותיות ב, כ, נ, ע, פ, צ ו-ת אינם שטוחים. הם גולשים למטה ושמאלה אל מתחת לשורה, מתחדדים, ונגמרים כמו קצה של חרב.'],
 ['אותיות מפתח','א: אלכסון מתפתל וזרוע עם ראש מעוין. ה: רגל שמאלית נפרדת שמתחילה בחוד. ט: תחתית מחודדת. ל: צוואר גבוה מאוד עם דגל שמסתלסל שמאלה, שני שלישים מגובה האות מעל הגג. ם: מרובעת עם עקב בולט מימין למטה. ס: מתכנסת לחוד למטה. ש: שלושה ראשי מעוין על בסיס אלכסוני. ת: כף שמאלית ארוכה שיוצאת אל מתחת לשורה. ך, ן, ף, ץ: יורדות מאוד, כמעט שני שלישים מגובה האות.'],
 ['ריווח','האותיות כמעט נוגעות. הקצוות הגולשים נכנסים אל מתחת לאות הבאה, ולכן נדרש קרנינג לזוגות עם ב, כ, נ, ת ו-ל.'],
 ['ספרות ופיסוק','ספרות בכתיבת קולמוס, בגובה האות. נקודות מעוין.'],
 ['מה לא לעשות','לא סת״ם מלא עם תגים, לא כתב רהוט, לא ניגודיות של עט מחודד, לא מרקם של מכחול.']],
 eng:`Overall: festive broad-nib lettering for the book title on the title page. Dark, even and tight, with a clear movement to the left. It looks written by a trained scribe yet repeats as exactly as type.
Tool: a broad nib held at a constant angle of about 40 degrees. All thick-thin variation comes from stroke direction, which is why verticals and horizontals are close in weight.
Heads and terminals: pointed diamond heads; the tag is a sharp corner rising on the left. Legs are vertical and straight and end in a long diagonal cut that leaves a point on the left.
Signature feature: the bases of bet, kaf, nun, ayin, pe, tsadi and tav are not flat. They sweep down and left below the baseline, taper, and end like the tip of a sword.
Key letters: alef = winding diagonal, arm with a diamond head. he = detached left leg starting in a point. tet = pointed bottom. lamed = very tall neck with a flag curling left, rising two thirds of the letter height above the roof. final mem = square with a heel projecting at the lower right. samekh = narrows to a point at the bottom. shin = three diamond heads on a diagonal base. tav = long left foot running below the baseline. final kaf, nun, pe, tsadi = very long descenders, almost two thirds of the letter height.
Spacing: letters almost touch. The sweeping ends slide under the next letter, so kerning is needed for pairs with bet, kaf, nun, tav and lamed.
Figures and punctuation: broad-nib lining figures at letter height; diamond dots.
Avoid: full STaM script with tagin, cursive, pointed-pen contrast, brush texture.`},

{key:'had',name:'מרובע פתוח לאותיות קטנות',en:'Open square face for very small sizes',now:'Hadassah Friedlaender',file:'Hadassah-Friedlaender-Regular.ttf',must:2,
 m:{H:.525,leg:.12,legR:'.11–.13',roof:.19,base:.20,lam:.43,desc:.46,tag:.09,sb:.16,avg:.516,sp:.215},w:'א1.05 ב.87 ג.64 ד.88 ה.98 ו.46 ח.95 י.42 ל.85 מ.99 ם.97 נ.55 ס.90 ע.95 פ.86 ק.85 ר.85 ש1.22 ת1.06',
 roles:'כותרת צד והערת צד 6pt',
 lic:'קנייני: Henri Friedlaender 1958, Yanek Iontef, Microsoft',
 basis:'לא לבסס על הדסה עצמה: המעצב נפטר ב-1996. לצורך הזה עדיף לפתח גרסה לגודל קטן מתוך המרובע הרגיל.',
 he:[
 ['הרושם הכללי','אות מרובעת, רחבה ורגועה, שנשארת קריאה ב-6pt. כל ההחלטות משרתות גודל קטן.'],
 ['קווים','ניגודיות מתונה. הקו הדק ביותר אינו יורד מ-11% מגובה האות, אחרת הוא ייעלם בהדפסה. הרגל מתרחבת מעט כלפי מטה.'],
 ['קצוות','חתוכים ישר, באלכסון קל. בשמאל הגג דורבן קצר וזקוף, בלי סלסול.'],
 ['צורה','חללים פנימיים גדולים, כמעט מלבניים. אותיות רחבות, מרווח נדיב בין האותיות, יורדות ארוכות וברורות.'],
 ['אותיות מפתח','ב: עקב חד מימין. ה: רווח גדול בין הרגל השמאלית לגג. ל: צוואר ישר עם דגל שטוח. ם מרובעת, ס עגולה. פ: נקודה פנימית מלבנית. ש: שלושה ראשים נפרדים היטב.'],
 ['בדיקה','להדפיס ב-6pt על נייר ספר. לבדוק ה/ח/ת, ד/ר, ו/ז/ן, ב/כ, ם/ס.'],
 ['מה לא לעשות','לא קווי שיער, לא תגים מסולסלים, לא ריווח צפוף.']],
 eng:`Overall: a wide, calm square face that stays readable at 6 pt. Every decision serves small size.
Strokes: moderate contrast. The thinnest stroke never drops below 11% of the letter height, or it will vanish in print. Legs widen slightly downward.
Terminals: cut straight with a slight diagonal. A short upright spur at the left of the roof, without a curl.
Shape: large, nearly rectangular counters; wide letters; generous spacing; long clear descenders.
Key letters: bet = crisp heel on the right. he = large gap between left leg and roof. lamed = straight neck with a flat flag. final mem square, samekh round. pe = rectangular inner stroke. shin = three clearly separated heads.
Test: print at 6 pt on book paper and check he/het/tav, dalet/resh, vav/zayin/final nun, bet/kaf, final mem/samekh.
Avoid: hairlines, curled tags, tight spacing.`},

{key:'frl',name:'פרנק-ריהל עכשווי',en:'Contemporary Frank-Rühl',now:'Frank Ruhl Libre',file:'FrankRuhlLibre-VF.ttf',must:0,
 m:{H:.55,leg:.086,legR:'.08–.09',roof:.196,base:.18,lam:.46,desc:.28,tag:.07,sb:.17,avg:.454,sp:.239},w:'א.81 ב.75 ג.51 ד.70 ה.73 ו.32 ח.75 י.39 ל.76 מ.81 ם.76 נ.47 ס.74 ע.73 פ.75 ק.73 ר.70 ש.98 ת.86',
 roles:'ברירת המחדל של הקדמה (בפועל ההקדמה יורשת את גופן הגוף), וגופן החלפה כללי',
 lic:'חופשי: OFL',basis:'אין צורך להכין.',
 he:[['הרושם הכללי','פרנק-ריהל נקי לקריאה ממושכת. גג עבה, רגליים דקות ואחידות בעובין, מרווח נדיב בין האותיות.'],
 ['קצוות','תג קצר שעולה משמאל בצורת לשון. סוף הרגל מעוגל מעט. הבסיסים שטוחים, עם חיתוך אלכסוני משמאל.'],
 ['הבדל מהמרובע הרגיל שלמעלה','הרגל אינה מתעבה כלפי מטה, ואין חודים. לכן הוא נראה חדש ורגוע יותר.']],
 eng:`Overall: a clean Frank-Rühl for long reading. Thick roofs, thin legs of even weight, generous spacing.
Terminals: a short tongue-like tag rising on the left; leg ends slightly rounded; flat bases with a diagonal cut on the left.
Versus the square book face above: legs do not swell downward and there are no sharp points, so it feels newer and calmer.`},

{key:'dl',name:'קליגרפי קל לקריאה',en:'Light calligraphic text face',now:'David Libre (רגיל ומודגש)',file:'DavidLibre-Regular.ttf',must:0,
 m:{H:.51,leg:.127,legR:'.12–.13',roof:.164,base:.16,lam:.37,desc:.36,tag:.09,sb:.21,avg:.519,sp:.205},w:'א1.06 ב.85 ג.51 ד.80 ה.98 ו.46 ח.97 י.51 ל.80 מ1.01 ם1.05 נ.51 ס1.06 ע.80 פ.77 ק1.03 ר.79 ש1.04 ת1.02',
 roles:'מחבר בשער 15pt, מהדורה 11.5, המשך שער חלק 21; מודגש: כותרת עמודי ההערות 14.4',
 lic:'חופשי: OFL',basis:'אין צורך להכין.',
 he:[['הרושם הכללי','אות קלה ופתוחה עם זכר של כתיבה בקולמוס. ניגודיות נמוכה, אותיות רחבות ומרווח גדול.'],
 ['קצוות','כל הקצוות חתוכים באותה זווית קולמוס אלכסונית. הראש הוא חיתוך שעולה ימינה, בלי תג. סוף הרגל מתחדד באלכסון.'],
 ['אותיות מפתח','ע, ץ ו-ש בקווים זורמים, ל עם ראש נטוי, ם רחבה ומעוגלת בפינות.'],
 ['המודגש','אותו שלד ואותו רוחב. הרגל 20% מגובה האות, והגג 28%.']],
 eng:`Overall: a light, open face with a memory of broad-nib writing. Low contrast, wide letters, loose spacing.
Terminals: every end is cut at the same diagonal nib angle. Heads are a cut rising to the right, with no tag; legs taper diagonally.
Key letters: flowing ayin, final tsadi and shin; lamed with a slanted head; wide final mem with rounded corners.
Bold: same skeleton and widths, legs 20% and roofs 28% of the letter height.`},

{key:'noto',name:'מרובע יציב',en:'Sturdy square face',now:'Noto Serif Hebrew',file:'NotoSerifHebrew-VF.ttf',must:0,
 m:{H:.60,leg:.106,legR:'.10–.11',roof:.185,base:.18,lam:.47,desc:.39,tag:.09,sb:.17,avg:.513,sp:.260},w:'א.83 ב.77 ג.58 ד.72 ה.78 ו.35 ח.82 י.39 ל.72 מ.88 ם.75 נ.46 ס.79 ע.78 פ.76 ק.73 ר.68 ש1.06 ת.86',
 roles:'כותרת 6 ב-10.5pt, רמה 6 בתוכן',
 lic:'חופשי: OFL',basis:'אין צורך להכין.',
 he:[['הרושם הכללי','מבנה של פרנק-ריהל, גדול ויציב. האות גבוהה יחסית לגודל הגופן, ולכן נראית גדולה ב-10.5pt.'],
 ['קצוות','תג קצר וחתוך משמאל, רגליים ישרות עם חיתוך אלכסוני בתחתית, בסיסים שטוחים.']],
 eng:`Overall: Frank-Rühl structure, large and sturdy. Letters are tall relative to the point size, so it looks big at 10.5 pt.
Terminals: short clipped tag on the left, straight legs with a diagonal cut at the foot, flat bases.`},

{key:'ass',name:'סנס דק להערות',en:'Thin sans for notes',now:'Assistant ExtraLight («אסיסטנט קל מאוד»)',file:'Assistant-Extra-Light.ttf',must:0,
 m:{H:.545,leg:.059,legR:'.06',roof:.055,base:.055,lam:.32,desc:.37,tag:0,sb:.22,avg:.446,sp:.200},w:'א.81 ב.75 ג.47 ד.74 ה.70 ו.08 ח.72 י.08 ל.66 מ.84 ם.74 נ.41 ס.79 ע.74 פ.72 ק.74 ר.61 ש.88 ת.89',
 roles:'הערות שוליים והערות סיום 9pt, שער אחורי 9.5–13.5',
 lic:'חופשי: OFL',basis:'אין צורך להכין.',
 he:[['הרושם הכללי','קו דק ואחיד, בלי תגים ובלי ניגודיות. מודרני ושקט, ונבדל היטב מגוף של רש״י.'],
 ['צורה','פינות ימניות מעוגלות, קצוות ישרים, מרווח גדול בין האותיות.'],
 ['הערה','ב-9pt הקו דק מאוד, כחמישית המילימטר ופחות. בהדפסה כדאי לבדוק משקל Light או Regular של אותה משפחה.']],
 eng:`Overall: thin monoline strokes, no tags, no contrast. Modern and quiet, clearly different from Rashi body text.
Shape: rounded right corners, straight terminals, loose spacing.
Note: at 9 pt the stroke is very thin; test a Light or Regular weight of the same family in print.`},
];
exports.types=[
['גוף','גוף הספר','Guttman Rashi','12','rashi'],['גוף','הקדמה','Guttman Rashi','11.5','rashi'],['גוף','טקסט בסוגריים','Guttman Rashi','10','rashi'],['גוף','סימון הערה בתוך הגוף','Guttman Rashi','8','rashi'],
['גוף','מילה ראשונה וחלון','FrankReal Bold','18','frank'],['גוף','דיבור המתחיל (כבוי כברירת מחדל)','מוגדר David HB, ואין קובץ כזה. מצויר בגופן הגוף','כגוף','liv'],
['כותרות','כותרת-על (רמה 0)','Alpha Black','26','black'],['כותרות','כותרת 1, שער חלק','Lia Sgula','50','sgula'],['כותרות','המשך הכותרת בשער חלק','David Libre','21','dl'],['כותרות','כותרת 2','Alpha Black','17','black'],['כותרות','«סימן»','Alpha Black','20','black'],['כותרות','כותרת 3','Alpha','13.5','alpha'],['כותרות','כותרת 4','Alpha','12.5','alpha'],['כותרות','כותרת 5','Alpha Light','11.5','light'],['כותרות','כותרת 6','Noto Serif Hebrew','10.5','noto'],['כותרות','כותרת 7, כותרת צד','Hadassah Friedlaender','6','had'],
['הערות','הערות שוליים והערות סיום','Assistant ExtraLight','9','ass'],['הערות','כותרת עמודי ההערות','David Libre Bold','14.4','dl'],['הערות','הערת צד','Hadassah Friedlaender','6','had'],
['עמוד','כותרת עליונה','Livorna','15, במרכז 11','liv'],['עמוד','מספר עמוד','Livorna Bold','11','livb'],
['שערים','שם הספר','Lia Sgula','46','sgula'],['שערים','נושא (כותרת משנה)','Livorna','21','liv'],['שערים','נושא מפורט','Livorna','12','liv'],['שערים','מחבר','David Libre','15','dl'],['שערים','מהדורה, מקום ושנה','David Libre','11.5','dl'],['שערים','שער אחורי','Assistant ExtraLight','9.5–13.5','ass'],
['תוכן ומפתחות','כותרת התוכן','Alpha Black','17','black'],['תוכן ומפתחות','תוכן רמה 1, קבוצה במפתח','Lia Sgula','12, 13.5','sgula'],['תוכן ומפתחות','תוכן רמה 2, ספר במפתח','Alpha Black','11, 11.5','black'],['תוכן ומפתחות','תוכן רמות 3–4, ערך במפתח','Alpha','10.5','alpha'],['תוכן ומפתחות','תוכן רמה 5','Alpha Light','לפי הרמה','light'],['תוכן ומפתחות','תוכן רמה 6','Noto Serif Hebrew','לפי הרמה','noto']];
exports.sharedHe=`דרישות משותפות לכל הגופנים
תווים: 27 אותיות עבריות כולל סופיות; ספרות 0–9; פיסוק . , : ; ! ? ' " - – — ( ) [ ] * | …; גרש ׳, גרשיים ״, מקף עברי ־; מירכאות « » “ ” ‘ ’; נקודה אמצעית ·; רווח רגיל ורווח קשיח.
ניקוד: U+05B0 עד U+05BC, נקודות השין U+05C1 ו-U+05C2, וקמץ קטן U+05C7. לכל אות עוגנים (GPOS mark) מתחת לאות, מעליה ובתוכה לדגש. ברש״י ובמרובע הספרים זו חובה, ובשאר הגופנים רצוי.
אחידות: כל הגגות באותו גובה וכל הבסיסים על אותה שורה, חוץ מקצוות שיורדים בכוונה. עובי הגג זהה בכל האותיות, וכך גם עובי הרגל. אותו תג ואותו סיום בכל האותיות.
מקור: השלד מסריקה של דפוס ישן. לנקות את כתמי הדיו ולקבוע צורה אחת לכל אות מתוך כמה הופעות שלה. לא להעתיק קווי מתאר מגופן דיגיטלי קיים.
קובץ: TrueType ‏(‎.ttf) עם קווי מתאר בטבלת glyf, לא OTF/CFF, לא WOFF ולא TTC. סטטי, לא variable. ‏unitsPerEm של 1000 או 2048.
שם: שם משפחה נפרד לכל משקל (למשל «X» ו-«X Bold»), ב-nameID 1 בפלטפורמה 3 (Windows).
טבלת OS/2: גרסה 2 ומעלה, fsType = 0, ‏sCapHeight = גובה האות העברית בלי התג. בגופן המודגש להדליק את סיבית Bold ב-fsSelection.
טבלת hhea: ה-ascender מכסה את ראש ה-ל, וה-descender את תחתית הסופיות והניקוד.
קרנינג: GPOS (זוגות) לצירופים שבהם נוצר חור או מגע.
מתארים: סגורים, בלי חיתוך עצמי, כיוון קווים תקין, נקודות בקיצונים, בלי נקודות מיותרות.
בדיקה: להדפיס בגודל היעד את השורה «בראשית ברא אלקים את השמים ואת הארץ», את כל האותיות, ואת הזוגות ב/כ, ג/נ, ד/ר, ה/ח/ת, ו/ז/ן, ם/ס, ט/מ, ע/צ.`;
exports.sharedEn=`Requirements shared by all fonts
Characters: 27 Hebrew letters including finals; digits 0-9; . , : ; ! ? ' " - – — ( ) [ ] * | …; geresh ׳, gershayim ״, maqaf ־; « » “ ” ‘ ’; middle dot ·; space and no-break space.
Niqqud: U+05B0 to U+05BC, shin/sin dots U+05C1 and U+05C2, qamats qatan U+05C7. Every letter needs GPOS mark anchors below, above, and inside for dagesh. Mandatory for the Rashi and square book faces, desirable for the others.
Consistency: all roofs at one height and all bases on one baseline, except strokes that descend on purpose. One roof thickness, one leg thickness, one tag and one terminal across the alphabet.
Source: take the skeleton from a scan of old printed type. Remove ink spread and settle one form per letter from several occurrences. Do not copy outlines from an existing digital font.
File: static TrueType (.ttf) with glyf outlines. Not OTF/CFF, WOFF, TTC or variable. unitsPerEm 1000 or 2048.
Naming: a separate family name for each weight (e.g. "X" and "X Bold") in nameID 1, platform 3 (Windows).
OS/2: version 2 or later, fsType = 0, sCapHeight = Hebrew letter height without the tag. Set the Bold bit in fsSelection for bold fonts.
hhea: ascender covers the top of lamed, descender covers finals and niqqud.
Kerning: GPOS pairs wherever a gap or collision appears.
Outlines: closed, no self-intersections, correct winding, points at extremes, no redundant points.
Test: print at the target size the line «בראשית ברא אלקים את השמים ואת הארץ», the full alphabet, and the pairs ב/כ, ג/נ, ד/ר, ה/ח/ת, ו/ז/ן, ם/ס, ט/מ, ע/צ.`;

// סריקה לעקיבה לכל גופן שמכינים: book = מפתח ב-BOOKS, pages = [מספר עמוד בכתובת, מה יש בו], img = קטע לדוגמה ב-samples/scan-<img>.jpg
const BOOKS = {
  berthold: { he: 'קטלוג האותיות העבריות של בית היציקה ברטהולד, ברלין 1924', en: 'H. Berthold AG, Hebrew type specimen, Berlin 1924', id: 'nybc210956', rights: 'פורסם לפני יותר מ-70 שנה, ולכן הזכות באותיות שבו פקעה בישראל. לסריקה עצמה (Yiddish Book Center) לא מצוין רישיון.', quality: '600 נקודות לאינץ׳' },
  prague: { he: 'הגדת פראג, מהדורת 1590', en: 'Prague Haggadah, 1590 edition', id: 'PragueHaggadah1590', rights: 'מסומנת באתר נחלת הכלל (Public Domain Mark). הסריקה של הספרייה הלאומית.', quality: '300 נקודות לאינץ׳, נייר כהה ופגום בשוליים' }
};
const miriam = { book: 'berthold', img: 'alpha', pages: [[47, 'מרים, 6 עד 12 נק׳']], he: 'לקחת את 12 נק׳ (מס׳ 33754), ורק את השלד: אות דקה ואחידה. את העובי ואת ההתרחבות בקצוות מעצבים מחדש. האות ץ לא נמצאה בדוגמה של 12 נק׳; לחפש אותה בגדלים הקטנים באותו עמוד.', en: 'Trace the 12 pt sample (No. 33754) for the skeleton only: a light, even-stroke face. Weight and flared terminals are new design. Final tsadi was not found in the 12 pt sample; look in the smaller sizes on the same page.' };
const SCANS = {
  rashi: { book: 'berthold', img: 'rashi', pages: [[55, 'רש״י 10 ו-12 נק׳'], [54, 'רש״י 5 עד 8 נק׳']], he: 'לקחת את 12 נק׳ (מס׳ 82587, ולידו 82588 הכבד יותר). האות ף לא נמצאה בעמוד הזה; לחפש אותה בעמוד הגדלים הקטנים.', en: 'Trace the 12 pt sample No. 82587 (No. 82588 beside it is heavier). Final pe was not found on this page; look for it on the small-size page.' },
  liv: { book: 'berthold', img: 'liv', pages: [[53, 'מרובע 14 עד 28 נק׳'], [52, 'מרובע בגדלים קטנים, כל 27 האותיות'], [58, 'אותה אות עם ניקוד']], he: 'לקחת את 28 נק׳ (מס׳ 82582), ואות שחסרה בו מ-20 נק׳ (82581). האות ף לא נמצאה בעמוד הזה; לקחת אותה מעמוד הגדלים הקטנים. הניגודיות שם חזקה יותר מהיעד, ולכן מעבים את הקווים הדקים לפי המידות.', en: 'Trace the 28 pt sample No. 82582, taking missing letters from 20 pt No. 82581. Final pe was not found on this page; take it from the small-size page. Its contrast is stronger than the target, so thicken the hairlines to the measurements below.' },
  livb: { book: 'berthold', img: 'frank', pages: [[49, 'פרנק-ריהל 12 עד 72 נק׳'], [53, 'מרובע, לשלד של המשקל הרגיל']], he: 'השלד מהמרובע הרגיל, והעובי לפי פרנק-ריהל באותו קטלוג.', en: 'Take the skeleton from the regular weight and the stroke weight from the Frank-Rühl pages of the same catalogue.' },
  frank: { book: 'berthold', img: 'frank', pages: [[49, 'פרנק-ריהל 12 עד 72 נק׳'], [50, 'אותיות עץ גדולות'], [48, 'גדלים קטנים, כל 27 האותיות'], [57, 'עם ניקוד']], he: 'לקחת את 36 עד 72 נק׳, שהם הגדולים והנקיים ביותר. האות ף לא נמצאה בגדלים הגדולים; לקחת אותה מעמוד הגדלים הקטנים.', en: 'Trace the 36 to 72 pt samples, the largest and cleanest. Final pe was not found in the large sizes; take it from the small-size page.' },
  black: miriam, alpha: miriam, light: miriam,
  sgula: { book: 'prague', img: 'sgula', pages: [[16, 'טקסט גדול ומילת פתיחה'], [12, 'טקסט גדול ומילות פתיחה'], [20, 'טקסט גדול ומילת פתיחה'], [24, 'טקסט גדול ומילת פתיחה']], he: 'לקחת את האותיות הבינוניות של גוף ההגדה, ואת מילות הפתיחה לפרטי הקולמוס. הדפוס גס ומרוח, ולכן לקבוע כל אות מכמה הופעות. לא נבדק שכל 27 האותיות מופיעות בארבעת העמודים; להמשיך לעמודים הבאים לפי הצורך.', en: 'Trace the medium-size letters of the main text, and use the large opening words for pen details. The printing is rough, so settle each letter from several occurrences. Full coverage of the 27 letters on these four pages was not checked; continue to further pages as needed.' },
  had: { book: 'berthold', img: 'had', pages: [[48, 'פרנק-ריהל 6 עד 10 נק׳'], [52, 'מרובע בגדלים קטנים']], he: 'לקחת את 6 ו-8 נק׳, שנחתכו לקריאה בגודל קטן. אין לעקוב אחרי הדסה עצמה: היא פורסמה ב-1958, ולפי מניין 70 השנה היא מוגנת בישראל עד סוף 2028.', en: 'Trace the 6 and 8 pt samples, which were cut for small sizes. Do not trace Hadassah itself: it was published in 1958 and is still protected.' }
};
for (const f of exports.fonts) f.scan = SCANS[f.key];
exports.BOOKS = BOOKS;
