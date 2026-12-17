# מדריך הפעלה ותפעול (OPERATIONS)

## קורפוסים קנוניים (B-03, CHECKLIST שלב 0, 30.11.2026)

מקור האמת לקלטי בדיקה: **`audits/*_test_text.txt` בלבד** (אין להשתמש בעותקים שב-`tests/fixtures` — תוכן שונה; ראו P-04 במסמך המטרה V2). `ui/_vl.txt` זהה-ביטים ל-`very_long` (md5 להלן). כל דוח/אימות מצטט **SHA קוד + SHA/‏md5 קלט**:

| קובץ | md5 | בתים |
|---|---|---:|
| `audits/very_long_test_text.txt` | `1d944dcfe00114f65b26416729dd021f` | 3,403,990 |
| `audits/mid_long_test_text.txt` | `44c3ec5ab7b258a21314e1b776d69943` | 667,220 |
| `audits/no_long_test_text.txt` | `9ceb50b4d55682dd7cb8b1f5daa1f8b8` | 233,739 |
| `audits/long_test_text.txt` | `161d0e4ce43da31ec2b494d5aba84135` | 2,718,900 |

## חתימות, רתמת ייחוס וטבלת בסיס מלאה (A-03, 01.12.2026)

### שלוש החתימות המחייבות (כל ערך מדווח תמיד בשם החתימה שלו)

| שם החתימה | הגדרה ומקור בקוד | מה היא מכסה |
|---|---|---|
| **`layoutHash`** | `r.layoutHash` (`red-build/src/engine/layout/dp-planner.js:531–546`, SHA-256, 64 תווי hex) | חלוקת המילים לטורים ומספר ההערות (`index`, `type`, `columns` words, `footnotes.length`, `sideNotes.length`). אינה מכסה מיקומי `x/y`, גדלים, גופנים, פוליו, כותרות או קישורים. |
| **`modelSha`** | `r.modelSha` (`red-build/src/engine/core/pipeline.js:1676–1703`, B-07; ברתמה `run.js` עם גיבוי לגרסאות קודמות) — SHA-256 מצטבר על `JSON.stringify(p)` של כל עמוד ב-`r.pageModel.pages`, ברצף (64 תווי hex) | כל עמודי ה-`PageModel` כולל גאומטריה, מיקומים, גופנים, כותרות עליונות ופוליו. אינה מכסה את `pageModel.document`. |
| **`modelHash`** | `r.modelHash` (`red-build/src/engine/core/pipeline.js:1676–1703`, SHA-256, 64 תווי hex; מוצג בסטטוס החי `🧬`) | כל עמודי `pageModel.pages` ואחריהם `JSON.stringify(pageModel.document)` (תיבות קישורי תוכן עניינים וסימניות). החתימה המקיפה ביותר להשוואת Node ↔ דפדפן (D-113). |

### רתמת הייחוס (`verify-kit-v2`, D-142)

- **מקור:** `verify-scripts-v2.zip` בשורש ענף התכניות `origin/docs/unified-final-goal-and-plan-20261129` (קומיט `fb2d7b2`, sha256 `6d0250c90e85c3b2c3ac89c1b7808e7e38a2824f1222fb568a6c4ac2f0fbaf90`; עדכון מ-`48abf05`: `run.js` צורך `r.modelSha` מהמנוע בלי סריאליזציה כפולה לפי B-07). **אין למזג ענף זה לענף הביצוע** (מיזוגו מוחק את `audits/*`).
- **שימוש (מחוץ לריפו בלבד):**
  ```bash
  REPO=$(git rev-parse --show-toplevel)
  mkdir -p ~/imud-verify-v2 && cd ~/imud-verify-v2
  git -C "$REPO" show origin/docs/unified-final-goal-and-plan-20261129:verify-scripts-v2.zip > verify-scripts-v2.zip
  unzip -o verify-scripts-v2.zip
  ./perf.sh "$REPO" 2 --no-rec
  ```
- **כלים בערכה:** `run.js` (`--no-rec`, `--rec`, `--pages a-b`, `--pdf`, `--png`, `--geo`, שלוש החתימות ב-64 תווים), `rss-hook.js`, `pdfcheck.py` (V-4), `letters.py` (V-5), `tokens.py` (V-11), `textlayer.py` (V-12), `perf.sh` (V-13).

### טבלת הבסיס המלאה (64 תווים; בסיס מנוע `6fb94084`, V-2 ×2 מאומת)

- **תנאי מדידה:** קוד מנוע `6fb94084` (ללא שינוי ב-`red-build/src/**`), Node `v22.23.5`, מכונה `2 vCPU / 7,959 MiB RAM`, דגל heap `--max-old-space-size=6144`, רתמה `verify-kit-v2` (`--no-rec`; אומת ש-`no_long shaped` זהה-ביטים גם בלי `--no-rec`), `contentPreserved=true` ודטרמיניזם ×2 (`OK`) בכל 6 הצירופים.

| קורפוס (`audits/*_test_text.txt`) | מדידה | עמודים | `layoutHash` (64 תווים) | `modelSha` (64 תווים) | `modelHash` (64 תווים) |
|---|---|---:|---|---|---|
| `no_long` | `shaped` (ברירת מחדל) | 50 | `dc1810c09c46df2013a55e4088fa19689e8bb6d37577628b7a45a99ddfcf62cd` | `1ee8c981c6f4869f1cb03810dc5725a1860b02bbc7eca2687a6fd6ae072b6897` | `6d5d4a938296af55095d36a38ca1aac9ca199f3263937610e30951fa1ad2a696` |
| `no_long` | `table` | 50 | `dc1810c09c46df2013a55e4088fa19689e8bb6d37577628b7a45a99ddfcf62cd` | `aae6db7612fc2ba5e43beaca584fff5c91152fd9921744f553b567614e34a2c2` | `891932e96985afae105850487258093a6b42d65d6b4e957efae33bc3621cf542` |
| `mid_long` | `shaped` (ברירת מחדל) | 129 | `bf498be16a4b901034bfd4ad0e40536f9eac0876b6732743ffb9c196f2f81d34` | `19a13caa9b6725187ece76ff8e867609f5bdf7467e2ab2bd2a50b31b4865a73f` | `24adec57f75c3857a0daff1c3ee84874f5b6821f8c207060fd85636b4ad9025f` |
| `mid_long` | `table` | 129 | `4863d78487e9fee6c765f08151c210a4f48fbf89022290ed6d1fedd3df50d29c` | `8c11a8b110d86a75d500bd92fe11084ed0ad89be6aeb58ab3f52576c4de6c567` | `ea448b10194879991b9c8b4e2b915c802a70173ff2bef513869b9c9bc9ccab8a` |
| `very_long` | `shaped` (ברירת מחדל) | 658 | `b4f5159faf435eb630cab481fa358d4e55b2ac12de6afdb43895d9585d3c47a1` | `2e0b29b843758a5af71efc00e9cf82c21c9818982dc4a0282a424dc7c1afe27e` | `815d4c01346f1adf0cb58658aa747200872fcf3e90c16a0e89ec9fe488c89692` |
| `very_long` | `table` | 658 | `bf890192c84ab99f83598df571226a6e473192806174dc3fc1737e7672c9d6cb` | `bd924f11ebb40b846063a3bb75ade78dd17d84eb496f80efb729459afd3109b8` | `5ea08cbce8f3dea6188d7090b40b6884b78035a353c321383ca5137ec8c4ac68` |

### טבלת בסיס נוכחית — אחרי D-174 (שלב 2 של D-161 ו-D-162; 02.12.2026; הבסיס להשוואת V-3 מכאן והלאה)
> **D-196 (13.12):** הפעלת איזון השאריות (`residual-balance-mode=tighten-then-loosen`) אינה משנה אף אחת משש החתימות — הטבלה שלהלן נשארת בסיס ההשוואה גם אחרי D-196 (0 שאריות לא מאוזנות בקורפוסים; המנגנון כרשת ביטחון).

שינוי מכוון בהכרעת המשתמש (D-174 — השלמת שלב 2 של `WIDOW-ORPHAN-01` ו-`EMPTY-COL-RULE-01`):
- בדיקת מקום של 2+2 שורות ותקציב הערות לפני הצבת פס H3 באמצע עמוד (`dp-planner.js`) + זיהוי פס H3 יתום בגלאי הפלט (`output-findings.js`), ביטול `blockGapPx` רפאים (`candidate-generator.js`), הדמיית התאמה מכומתת-טורים (`simulatePageFit`) ואימות-מחדש של נקודת הפיצול אחרי `reserveNotes`, ותיקון העברת שורה בודדת בתפר טורים (`pushLines`) ולפני סמן הערה (`reserveAtMarker`).
- הרחבת `chapterEndPushForward` לחיפוש גבול נקי רב-שורתי (`minNeed..minNeed+4`) ולסדר ההרחבה המלא על העמוד הקודם: (1) ריווח פסקאות וכותרות ← (2) ריווח מילים עם פתיחת שורה (`+1` שורה ב-DP שמכבד חלון פתיחה ודיו=מדידה) ← (3) ריווח שורות (עד `1.05`).
- **תוצאות על כל 6 הצירופים (837 עמודים):** `no_long` **50 עמ׳** (−1 מול D-161 שלב 1), `mid_long` **129 עמ׳**, `very_long` **658 עמ׳**; **`cp=true`, `geometryNeutralVerified=true`, `droppedEvents=0`, `0` שורות בודדות (`widow-top`/`orphan-bottom`), `0` טורים ריקים (`empty-column`/`empty-column-seg`), `0` פסי H3 יתומים (`heading-escort`), `0` `chapter-end-residual`, `0` ממצאי פלט (`analyzeOutputFindings=0`) ו-`0` ממצאי `containment`/`fn-tail-overflow`/`fn-anchor-compromise` חמורים** (ושורות `line-engine` ב-`shaped` — `6/5` קיימות כב-E-01, ללא רגרסיה); דטרמיניזם V-2 ×2 (`verify-kit-v2`) מאומת 64/64 ו-V-4/V-5 נקיים (`0` שגיאות, `missing=0`).

| קורפוס | מדידה | עמודים | `layoutHash` | `modelSha` | `modelHash` |
| --- | --- | --- | --- | --- | --- |
| no_long | shaped | 50 | `2fb3a46aa71ae1b81077bbf843da55e975139eb32ced01d47f75db13effe795c` | `77d493deb041e8a1650fc5b9136a40a8e21f4623a29fe3b716cdf6fb0d39dcf5` | `9359bfd9cf7f371e5f742829aee4b2bdb8b6ef7b49ea96a9e71a49e0ca55da19` |
| no_long | table | 50 | `c94f0356c640797b08b57ce3e34b085269abdacff7e5daef19e9d8d1fbc61c01` | `02f2309d3b98006cb3262c73f9147e380fdcb7010ee1348b9f2de0d01d49b09b` | `3461ba06ad5a72bda5dba877bc807de4514f2527234fc023ff516ba33c98331c` |
| mid_long | shaped | 129 | `76a68771dec6a3419ff4b70f64a32d9a0ab6a77ba71b5b8cf24aff0172ced708` | `0ca0c66bd30afab88bd543afa0bbf8df09aa6ad44f75d4c51b8195a19b5c3949` | `a3573ede6615a1ef8a03b0f15a8724ea94e01c1ad5785d698523eb17f67b143c` |
| mid_long | table | 129 | `0de95d2b9cfd2ad635fb1badd77cc5e326ce3d48de6e7deca49080ec4cac19a3` | `e67024457ced957d4bec447bf32ba077e45a3b3302965e26f92c8611b43f6f3d` | `c03d8dc89f24e31a4e21e09cb25a35a289d802ed51b816142f67e08017ad44d4` |
| very_long | shaped | 658 | `fe0e0a0fa7ce2f1a535226808e84dfe883b3a6972b200e80a982fa47b12e358b` | `97499eb241210608b8502dee232a9bd7eac91dc0a0604de56dd804d235eb5061` | `d7b1d340fa812302cb613b22b81d58b3100a1f500a1dc7b3b6c5385b015d64b0` |
| very_long | table | 658 | `d2a87cdbf969e44f153f6798470485fe3bf3d684ec93e7662b07345a60fd9c00` | `d72162113d6f4155f49048fe2c8ec76b7cd934335672c28e91b3dfe274be3978` | `07817a82e7bffe895595f9b8afbd9081d1dddfac26fb2dd0f9118a0521e2d2f0` |

### טבלת בסיס קודמת — אחרי D-161 שלב 1 (01.12.2026; אושרה ב-D-178)

שינוי מכוון: D-161 — אין שורה בודדת של פסקה בתחילת/סוף טור (מעבר עמוד: 2 שורות לפחות בכל צד, לפי המתגים prevent-orphans-bottom / prevent-widows-top; תפר טורים בתוך העמוד ומעבר עמוד בתוך ההצבה — העברת השורה/השורות לטור/לעמוד הבא). **no_long: 51 עמודים (+1)**; mid_long ו-very_long — מספר העמודים ללא שינוי; ‏cp=true. שורות בודדות (ספירה עצמאית): no_long 13→0, ‏mid_long 20→3, ‏very_long 101→10. **אושר ב-D-178** (`work/v7/d161/`).

| קורפוס | מדידה | עמודים | `layoutHash` | `modelSha` | `modelHash` |
| --- | --- | --- | --- | --- | --- |
| no_long | shaped | 51 | `c02969c73a61acd13df7280845527eb1189b82e7802365a2fb463f3951af7048` | `50bb6255dbf077484dad79d9a41ff4b86813d4a261b205bb931c7552b8437bbc` | `d7f5e619316dd7f92b3a040f29a830cc346969d3a3edf6946f51a710d433d98b` |
| no_long | table | 51 | `f8f87a14c14980c57cbe504f4fa7f1906383f17d467bafb07a38cd72fbf3d624` | `45c9bf55c43dfedd7562f27ef7ed4e1e1480af9e9df3cfbf9e4ed7246e5540dc` | `a0e1020fb23bf5f0decf9c47453288bc21a69fd69196f4119278972748fb1d7b` |
| mid_long | shaped | 129 | `1be1a4eeb434a3071f8ca18bd576e5002f8b1287fab05e7bc018cd593873dec3` | `fe598af725803ef1917902f374f0a6fc7cee205f7ce597290b02ca585b69fb91` | `72efb6e73ff22cd038af3f4daaceb5bf1408a614935e317ffecc796655d41774` |
| mid_long | table | 129 | `f4e86b01bfda270117df086823e28bf57757c9c28f8a468a11402c247013a8d9` | `3b1cdcc92798dc25531e5f83201028374ffebeaf48c255e669514a0e882da494` | `5c86f032cdfafbbafcc0627aa795b9083d881136b34e07feeb321476396662cb` |
| very_long | shaped | 658 | `d841a63d0ea712a98441af20c7f91c9bcc327c26be6ceb6bd742fd68f8807efc` | `7e998cc09ac87678edbf295f7180b04bc2533d2b43b7ca3154ce8214742ca8e3` | `08ad29aeb3f3e00304af90223fa7d33ba3f30c002254d305c9b73d53ab2f6400` |
| very_long | table | 658 | `3db670b1d6af9107a708f850d3570f42345a3bf3a95091851e435cc053db5fe7` | `ce033c50557a5ffcccf8ef1821c909f4a5893dd40b3cad7a84e1118af0508c05` | `44152d4ba7ef8f133ddefeea9b85225fe6fabe3954d30038c35423da2a6eb517` |

### טבלת בסיס קודמת — אחרי D-163 (01.12.2026; הבסיס להשוואת V-3 מכאן והלאה)

שינוי מכוון: D-163 — שורה חתוכה של הערה שממשיכה לעמוד הבא מיושרת לשני הצדדים. layoutHash ומספר העמודים זהים לטבלת D-162; modelSha/modelHash משתנים (מיקומי מילים בהערות). **ממתין לאישור V-7** (`work/v7/d163/`).

| קורפוס | מדידה | עמודים | `layoutHash` | `modelSha` | `modelHash` |
| --- | --- | --- | --- | --- | --- |
| no_long | shaped | 50 | `078fc8796c07d49b843fdb76f76c7b8d5d70fb98657f850ed7114054ca7939e8` | `34379f820b2f4662fc7570d22a52487cb302365bab7f305f5757197908f458bc` | `6ad8c92539b9355755dcae479d99689d1980227dd1d55d3896b75c2faa65a197` |
| no_long | table | 50 | `66d2c6acefa37fec4cb9806a8b88902b84d5bf86c8ff86756195ed1dc8259e5b` | `149da06041cda5de72a1676cfc14a88cf149413e28601a288d8ce9cc413ed0e0` | `08c344db39f85080a29f527b3e780260c7c389c6e45420df866c6e74499fbcd8` |
| mid_long | shaped | 129 | `5ad0e662dd68a59700325f0619adfff21e4ac1ce8ffff0bb0b899cfb9f067e27` | `22ac873455834380913a80b0f30f7e4b3b4c4f307eeaa12da6fbfdd1dd6f55b8` | `daaca3434df9c8436a9a57573be23d7f2ae739ad99bd64eeefcfb9838f7525b6` |
| mid_long | table | 129 | `b306dc1d4b97b58a3cd6edaeec643ce0fb859c163e4d71f7533c90cfa17393f2` | `50fa03c391f347a8a3f38bf0a90b4b1cf246b6e1edd63d5ad2301054b91b484c` | `3489ad503dbc084774a16ebab52410958538394f3b0bc3131698655b0e2993a8` |
| very_long | shaped | 658 | `2fa18e5ea209c447bf4d272aab89dbc1deab2432db92254fa4a5a543994ebe75` | `c0ca926ed180c90f05345dd1fad75d556690581cb32005b8d1ae12ab9b6922cc` | `e19926cbbbc3b6ad86a01e3ddfbb1360ebb5dc7cd0068205ca89745de5a87620` |
| very_long | table | 658 | `b92af21a94e531134eeb997d783102f6b1a42fbab9deb03c7560d89ae5c4cb56` | `8de9faf915921396962450f1f5c0c479ace29a7b0915e152649c88629c11d8ce` | `7db8fe3f2797a48871773bd271575f041d1528371d294373aabb2e4956d94591` |

### טבלת בסיס קודמת — אחרי D-162 שלב 1 (01.12.2026; הבסיס להשוואת V-3 מכאן והלאה)

שינוי מכוון נוסף בהוראת המשתמש (D-162, שלב 1): כשמעל כותרת באמצע עמוד נשארות 1–3 שורות בטור אחד — הידוק לעמוד הקודם, ואחרת הרחבה ל-2+2 (סולם סוף הפרק C-05). ‏no_long: שני מקרים (משיכה 1, דחיפה 1); ‏mid_long: אין מקרים (זהה ל-D-160); ‏very_long: 11 → 1 (משיכה 9, דחיפה 2; נשאר פלח אחד מתחת לפס בתחתית עמוד — שלב 2). מספר העמודים לא השתנה; ‏cp=true. **סטטוס: ממתין לאישור V-7** (`work/v7/d162/`).

| קורפוס | מדידה | עמודים | `layoutHash` | `modelSha` | `modelHash` |
| --- | --- | --- | --- | --- | --- |
| no_long | shaped | 50 | `078fc8796c07d49b843fdb76f76c7b8d5d70fb98657f850ed7114054ca7939e8` | `a998cca171e414778c1af91dfbb704324a4ced84c86e963b260919589e1e72fd` | `da1f150017bf5fc676ef888271c3862c3666f36991af3472787e54cdc574537d` |
| no_long | table | 50 | `66d2c6acefa37fec4cb9806a8b88902b84d5bf86c8ff86756195ed1dc8259e5b` | `d90e8d17954b949230b626d8a3ab230387ad278db8ed40f788c596671accf7c5` | `3c32a8afab8e544fcfb34980b685380cff2af35f9e4b8f8068c5aa17280e7bfc` |
| mid_long | shaped | 129 | `5ad0e662dd68a59700325f0619adfff21e4ac1ce8ffff0bb0b899cfb9f067e27` | `c69d73d733921def13083c26b6ae7ff8bd631e03261b844c1215542e82dd92f5` | `3721d2d9f1a9e05057e1fe3324eec79d2505ea5cc83ca08fc7c66f0935435ccf` |
| mid_long | table | 129 | `b306dc1d4b97b58a3cd6edaeec643ce0fb859c163e4d71f7533c90cfa17393f2` | `7857a27ad4ed30e946f3fa7ffd870a0af0434ebb2ea012825ddf3127df210721` | `e201cb0bd9b4308475ba166f9d9cd04a57bda6084f7b04e57704f99bb2f98539` |
| very_long | shaped | 658 | `2fa18e5ea209c447bf4d272aab89dbc1deab2432db92254fa4a5a543994ebe75` | `594cc6286ed5d3219c4baad8bfa0b65016570932bd4d66f76eaecd53a03b83e1` | `0ef43c8913bd1b6f10de2bba4798d267669c4dce6c6b6d6153e3fb01f10e1b5a` |
| very_long | table | 658 | `b92af21a94e531134eeb997d783102f6b1a42fbab9deb03c7560d89ae5c4cb56` | `00368fbdd940f73d48964ef32595110c518102798f25f6989b00481d35f9984f` | `6bbd21a997e4188f32439edbbbff0ce68dd20182414603a8367b80c998042231` |

### טבלת בסיס קודמת — אחרי D-160 (01.12.2026; הבסיס להשוואת V-3 מכאן והלאה)

שינוי מכוון אחד מאז סוף שלב D, בהוראת המשתמש (D-160): חלון מילה ראשונה רק לפסקה של 4 שורות ומעלה (נספר בלי החלון). מספר העמודים לא השתנה; ‏cp=true בכל השורות. **סטטוס: ממתין לאישור V-7 של המשתמש** (`work/v7/d160/`). ערך הלוח 2 (`first-word-threshold-lines=2`) מחזיר בדיוק את הטבלה הקודמת (D-155).

| קורפוס | מדידה | עמודים | `layoutHash` | `modelSha` | `modelHash` |
| --- | --- | --- | --- | --- | --- |
| no_long | shaped | 50 | `8132066164bad763d82c42552be7a680e3ea994609ed9364efb9a194fd3768ad` | `c92fd70f474fbbc31a7425778b39cf836078f694c7d88f39dfcbbd33878587f9` | `b6b85c0d0ded01f0baeb25007ee55a53b58b365537932e3e6e63eb07ac9969e0` |
| no_long | table | 50 | `81807237fa01d69367a99515364bb02ca0322d740955a262f1690aeb4e215792` | `62d608f93ed4fc26d7b8cbb98ec1b9830424733188fcc540fd9fabf9860d3b4c` | `1e1f237c368220d248dbc04252b871be7df83d1fc81f74b293f020612a0de298` |
| mid_long | shaped | 129 | `5ad0e662dd68a59700325f0619adfff21e4ac1ce8ffff0bb0b899cfb9f067e27` | `c69d73d733921def13083c26b6ae7ff8bd631e03261b844c1215542e82dd92f5` | `3721d2d9f1a9e05057e1fe3324eec79d2505ea5cc83ca08fc7c66f0935435ccf` |
| mid_long | table | 129 | `b306dc1d4b97b58a3cd6edaeec643ce0fb859c163e4d71f7533c90cfa17393f2` | `7857a27ad4ed30e946f3fa7ffd870a0af0434ebb2ea012825ddf3127df210721` | `e201cb0bd9b4308475ba166f9d9cd04a57bda6084f7b04e57704f99bb2f98539` |
| very_long | shaped | 658 | `72cd19218d12ae7f9f27c40002f519f9feeac4b9e6711ceb9838ff4e5106163f` | `d20653738bb4968b77e244f7d1059e37c906a7515a38c78e244007ff74bcc0a7` | `7ff04c30f8fd68eda27bfb13cfc506ea3cac95c7c988e76cbdf6c405b8a69a08` |
| very_long | table | 658 | `6797a7e1c80af65b042467ce5afc4527fa77eca5b69be2cde61423cdbeaed11a` | `dee2edd14b6f78b5bc0eef149d974d5446ee49b7c66c2e7218bb457e3ead2a1c` | `6c1de51a09c321ebbdf3fa8264bee6d27272e6e219723fdce5f58d285bbc4ac5` |

### טבלת בסיס קודמת — שלב D אחרי D-155 (01.12.2026; קוד `1559aa1`, פריסה `2026-12-01-d2`) — הבסיס להשוואת V-3 בהמשך שלב D

שינויים מכוונים מאז סוף שלב C, שאושרו בידי המשתמש (D-155): הקדמה תמיד בעמוד אי-זוגי (D-153) וכותרת התוכן כמו H2 (D-154). כל שאר משימות שלב D עד כאן זהות-פלט.

| קורפוס | מדידה | עמודים | `layoutHash` | `modelSha` | `modelHash` |
| --- | --- | --- | --- | --- | --- |
| no_long | shaped | 50 | `3157b574…` | `f34bcb92…` | `a6b7343e…` |
| no_long | table | 50 | `eaea9d13…` | `e8c5f746…` | `41ff6b81…` |
| mid_long | shaped | 129 | `790e49a5…` | `17311be9…` | `ee7e0a58…` |
| mid_long | table | 129 | `068b2576…` | `c27938db…` | `4d91f5b1…` |
| very_long | shaped | 658 | `64b3951d…` | `46cf4a5f…` | `b45cf9f0…` |
| very_long | table | 658 | `1cfc3e87…` | `0824efea…` | `2f4b096c…` |

הערכים המלאים (64 תווים): `~/imud-verify-v2/out/d06/*.log` בסביבת הסוכן; חתימת no_long shaped מלאה: layoutHash `3157b574a3b17f91ae206bed4a67f4399f4c77b413ac4daaaf8d0e5f71df669e` (נבדקה גם באתר החי, D-155).

### סוף שלב D (01.12.2026 — הסוכן רשם בטעות 02.12; קוד `7eff06b`, פריסות d4–d14) — טבלת D-155 ללא שינוי

כל משימות המימוש של שלב D הושלמו בברירות מחדל זהות-פלט: ‏D-12 (מפרידים/קישורים/run-on), ‏D-10 ‏(X-06..X-20), ‏D-05 (גופנים מקומים), ‏D-03 (עורך תיבות שער), ‏D-04 (כפולה), ‏D-13 (רקעים לפי תפקיד), ‏D-14 (עורך התוספים). ‏V-3 ‏נבדק במלואו אחרי כל משימת מנוע (6/6 זהים לטבלה; ‏cp=true) ושוב בסוף השלב על `7eff06b` (`sig6.sh … d14_batch`). ערך לא-ברירת-מחדל יחיד שאושר בהחלטה: ‏`pdf-note-links=true` ‏(D-156; אינו משנה מודל/חתימות — PDF בלבד). ערך ‏`footnote-run-on=true` ממתין לאישור V-7 של המשתמש.

### טבלת בסיס — סוף שלב C (01.12.2026; קוד `83af42d`, פריסה `2026-12-01-c09`) — הבסיס להשוואת V-3 בשלבים D–G

השינויים המכוונים של שלב C אושרו בידי המשתמש: C-03 (D-139), ‏C-06 (D-147/D-148), ‏C-07 + D-149, ‏C-05 (D-133/D-150). ‏C-09 (D-131) — זהות מלאה.

| קורפוס | מדידה | עמודים | `layoutHash` | `modelSha` | `modelHash` |
| --- | --- | --- | --- | --- | --- |
| no_long | shaped | 49 | `6923b5fd1f8aa668daabc13508195c80c6d38463c0a23daa3b10eb5ed83930bf` | `5cf708bb12b143eab68ebe4523407dad515a040cb540ce3d549b10e0e6dcbb49` | `5a3178803dadf2cef1acb1a55cba33b383d365700c5029be1d305904feed842b` |
| no_long | table | 49 | `763ce65f8a5781b072e4902e4deb724197d0a1bc006e70c270e152ae7d3f420b` | `a5a897dfadc0385cfb733b432d3abd945b5e4a9e7a439cf55e753c90485ce140` | `5de8e4908aae4ee48383d6b8a13a92aafdd1039691047720d74ca9876407ee4f` |
| mid_long | shaped | 129 | `790e49a554d6280ef289fb47756bee8a6e0b20d2a76bd07daf41cf594b08c27b` | `2edb573efb097f0b2e0973c9d4cdb27ad83e5ca6b23a9cf4f56181502f23e7d4` | `d74e419670b411c4cd121ebc0922dc93ab1d7bf6d8cdc226c488a2bc78b220b5` |
| mid_long | table | 129 | `068b2576735e8f2217860d98848846b8397b5a2593db8bb431331058c35a902b` | `19c5f5973b091ff1ab7ffa26baadc8fb491057f2dfef90f9ed5323e829a0489c` | `fdb8774b862c9ebec0db60365acd81815e669fab49329c48b673e50b3e9dc4dd` |
| very_long | shaped | 658 | `3a12162586bb2212208e72d0b48cdbeeb12397a1f5a4067122208d672b01d68f` | `19936f5a0dd4138c7be473a7f33430cb39ae8ea34c86fb4db7e9038885f8cfd7` | `f2f29e90bd720a29ceffc9712e913cd9bae2b311070e61d55a4535bdcbf282cf` |
| very_long | table | 658 | `ad0bfb4c0c3c7d2693203a982ca33fa347cab46a3ecaa1562c8f0e5cc9d3f334` | `31072ab5ec7680530c1e4ef08738a56758add1ffe8a5a7fe89da7b51939e001f` | `3043f77df8cd1d9b10df17cf7a2cd338cce54afd60649352a7010a8d0aedaac7` |

אחרי C-09 החתימות זהות בשני נתיבי ההגדרות: עם ייבוא `default_settings.json` (כמו `run.js` של ערכה v2) ובלעדיו (ברירות המחדל של הרישום בלבד — כמו העלייה באתר מ-`c09`).

### יישוב פער החתימות מול רישומי T6.1 (`dd6bb30` / `5ce48d7`) — הוכח מלא

הפער בין חתימות T6.1 לבין טבלת הבסיס **אינו** אי-דטרמיניזם ואינו פער Node 24/22 — הוא נגרם מ**קובצי קלט שונים**: סוכן T6.1 הריץ עותקים היסטוריים מ-`red-build/tests/fixtures/real/` (כיום ב-`archive/tests-historical/fixtures/real/`) במקום הקורפוסים הקנוניים שב-`audits/*_test_text.txt` (בניגוד לכלל B-03 לעיל):

- **`no_long`:** העותק `fixtures/real/no_long_test_text.txt` (`233,006B`, md5 `fd6a23fa04d636abf2b72f3bb0565f31`) שונה מ-`audits/no_long_test_text.txt` (`233,739B`, md5 `9ceb50b4…`). הרצת `verify-kit-v2` עליו ב-Node 22 משחזרת ביט-לביט את תוצאת T6.1: **49 עמ׳**, `layoutHash=d369180aea08c84a…`.
- **`mid_long`:** העותק `fixtures/real/mid_long_test_text.txt` זהה-בתים ל-`audits/mid_long_test_text.txt` (`667,220B`, md5 `44c3ec5a…`), ולכן התאים בשני המקורות (`129` עמ׳, `bf498be16a4b…` / `19a13caa9b672518`).
- **`very_long`:** העותק `fixtures/real/orange_very_long_test_text.txt` (`3,386,061B`, md5 `d961a8cad4e31df592d80828b36a490d`) שונה מ-`audits/very_long_test_text.txt` (`3,403,990B`, md5 `1d944dcf…`). הרצת `verify-kit-v2` עליו ב-Node 22 משחזרת ביט-לביט את תוצאות T6.1 (`658` עמ׳; `table`: `layoutHash=b63a7d0e97625210…` ו-`modelSha=3916e53e300f0d90…`; `shaped`: `layoutHash=29f0f3cd28e67012…` ו-`modelSha=6e996084f13ca953…`).

**כלל מחייב:** כל אימות עתידי רץ אך ורק על `audits/{no_long,mid_long,very_long}_test_text.txt` עם `verify-kit-v2` מול הטבלה לעיל.

## הרצה מקומית (אופליין מלא)

```bash
cd red-build
npm install --no-save   # לא נדרשות תלויות זמן־ריצה — רק להרצת בדיקות
node ui/index.html      # פתיחת היישום (file:// — אין שרת, אין רשת)
```

היישום נפתח ישירות ממערכת הקבצים; כל הנכסים מקומיים (חבילות מופרדות: המנוע ב־Worker).


## בנייה, פריסה ו-provenance — הנוהל המחייב (T0.4, 30.11.2026; AC-D1/AC-D2)

> סעיף זה מתעד את הנוהל שבוצע בפועל מאז 29.11 (פריסות D-117..GEM-1). סעיף "בדיקות" למטה — **היסטורי** (בטל עם התכנית המאוחדת: אין הרצת בדיקות/CI).

**שרשרת הזהות המחייבת (AC-D1):** build ‏→ ‏ASSET_VERSION ‏→ ‏באנדלים ‏→ ‏build-info ‏→ ‏gh-pages ‏→ ‏אתר חי — הכל מאותו מקור.

1. **בנייה ידנית:** ‏`node tools/build-worker-bundle.js` (באנדלים: ‏`app.bundle.js` + `engine-worker.bundle.js`; מודולים נספרים ומתועדים ב-WORKLOG).
2. **ASSET_VERSION:** מחרוזת מהתאריך האמיתי של הפריסה (למשל `2026-11-30-gem1`) — מוחלפת **ביחד** ב-`browser-entry.js`‏ וב-`ui/index.html` (כלל 59ca03d; cache-buster).
3. **build-info.json:** נוצר בבנייה ממקור אמיתי (`mode: manual`, ‏`builtAt` בפועל); ‏SHA הקומיט **מושלם בקומיט עוקב (backfill)** — סדר ידוע ומתועד: קומיט הקוד ‏→ ‏בנייה ‏→ ‏קומיט deploy עם build-info שמצביע על קומיט הקוד. אין placeholder.
4. **פריסה (ידנית, בלי workflows):** ‏worktree מ-`origin/gh-pages` ‏→ ‏העתקת הקבצים שהשתנו בלבד (`index.html`, ‏`app.bundle.js`, ‏`engine-worker.bundle.js`, ‏`build-info.json`; קבצים זהים-ביטים לא נוגעים — נבדקים ב-md5 לפני) ‏→ ‏קומיט `deploy: … [skip ci]` ‏→ ‏push.
5. **אימות חי (AC-D2):** מהאתר החי — sha256/md5 של שני הבאנדלים **זהים-ביטים לבנייה המקומית** (BUNDLE_BYTES_VERIFIED); ‏build-info מהאתר = קומיט המקור; ‏`_vl.txt` זהה; שימוש חי בדפדפן (עימוד, ייצוא, אימות תוכן) — מתועד ב-WORKLOG עם ראיות E3/E4.
6. **דוח:** כל פריסה נרשמת ב-WORKLOG (ענף+SHA · מה נבנה · מה נפתח ידנית · אימות בייטים · פתוח).


## בדיקות
## בדיקות — **[היסטורי: בטל תחת התכנית המאוחדת — אין הרצת בדיקות/CI]**
```bash
npm test                # השרשרת המלאה — 305 בדיקות ב־15 קבצים
npm run test:unit       # parser + typography
npm run test:settings   # חוזה הרישום + סורקים (dead-control=0)
npm run test:e2e        # צינור + S7 + S8 + S9
npm run test:ui         # שער S10 (37)
npm run test:extensions # שער S11 (50)
npm run test:export     # שער S12 (24)
npm run test:acceptance # שער S13 (מטריצה/דטרמיניזם/ביצועים + אבטחה/נגישות)
npm run test:determinism# hash ברירת מחדל נעול (75b8c605…)
npm run test:scan       # סריקת F-06 (עימוד אוטומטי מבקרות) — artifact בtests/artifacts
```

## דוחות וארטיפקטים

כל הארטיפקטים נשמרים ב־`red-build/tests/artifacts/`:
`s10-callgraph.json` (סריקת F-06) · `s12-parity.json` (parity מודל↔רסטר) ·
`s12-linebreak-equality.json` (שקילות שבירות A↔B) · `s12-font-subset.json` (מצמום) ·
`s12-pdf-outline.json` (סימניות) · `s12-canonical.pdf` (ה־PDF הקנוני) ·
`s13-matrix-report.json` (מטריצת 6×3) · `s13-trigger-accounting.json` · `s13-perf.json`.

## CI

`.github/workflows/ci.yml` מריץ את השרשרת בכל push. מדיניות: להפעיל, למסור קישורים,
לא להמתין — המשתמש יודיע על סיום; אז סוקרים logs+artifacts (כלל 0.1.5).

## הצלבה שיטתית מקומי↔CI↔חי (**S71**)

`node tools/cross-check.js` — אותה פקודה מקומית וב-CI (step ייעודי ב-ci.yml):

- **קורפוסים מול נעילות** (`tools/cross-check-locks.json`): קנוני DP (80f9ed6c),
  very_long DP (77d5d5d3 — נעילת S72), very_long מורשת — דרך הפעלת run-ours הזהה
  ל-workflow corpus-invariants. חריגה מנעילה = יציאה 1 (שער, לא תיעוד).
- **באנדלים**: sha256 של app/engine-worker — בסיס להשוואת החי.
- `--live <URL>`: מושך את הבאנדלים הפרוסים מהאתר ומשווה מול המקומי
  (משלים את gh-pages-audit שמריץ אודיט חי מלא).
- `--with-causality`: מצלם stage-snapshots + gold_causality ומשווה מול
  הארטיפקט הקודם (`audits/crosscheck/causality-*.json`) — השוואת
  סיווג סיבתי בין קומיטים.
- הדוח: `audits/crosscheck/cross-check-report.json` (commit, Node, hash-ים, זמנים).
- **עדכון נעילה** = commit מפורש עם הצדקה (שינוי מנוע מכוון שאושר בבדיקות) —
  לא תופעת לוואי של ריצה.

## ייצוא

מה־UI (לשונית תצוגה): HTML עצמאי / PDF / חבילת ZIP. PDF מלא דורש סביבת Node
(הודעה מפורשת בדפדפן); בדפדפן — HTML עצמאי והדפסה ממנו (@page מרישום גדלי העמוד).

## ניטור ותחקיר

- שגיאות מקומיות: יומן האירועים (EventLog, trace-v2) בכל תוצאה; droppedEvents חייב 0.
- שחזור תקלה: חבילת הפרויקט (ZIP) כוללת מסמך+הגדרות+הרחבות — מעגל סגור מוכח.
