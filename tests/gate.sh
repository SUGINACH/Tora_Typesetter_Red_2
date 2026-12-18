#!/usr/bin/env bash
# השער הרשמי (verify-kit-v2) על הקוד שבריפו הזה.
#   gate.sh <תיקיית התוכנה> <שכפול R2> <תיקיית הערכה> <תיקיית פלט> [קורפוסים]
# מעתיק את engine/ ו-audit/ למבנה red-build/src שהערכה מכירה. גופנים, קורפוסים
# וטבלת הייחוס (OPERATIONS.md, אחרי D-174) נקראים מ-R2 בלבד ואינם נכנסים לריפו.
set -euo pipefail
APP="$(cd "$1" && pwd)"; R2="$(cd "$2" && pwd)"; KIT="$(cd "$3" && pwd)"; mkdir -p "$4"; OUT="$(cd "$4" && pwd)"
CORP="${5:-no_long mid_long very_long}"
T="$OUT/tree/red-build"; rm -rf "$OUT/tree/red-build/src"; mkdir -p "$T/src"
cp -r "$APP/engine" "$APP/audit" "$T/src/"
# תיקון מכוון ב-RED: כותרות של אותו עמוד נכנסות לתוכן לפי סדרן בספר. RED מיין את המזהים כטקסט (t10 לפני t9),
# וכך תת-כותרות הופיעו מעל הכותרת שלהן (no_long, תוכן כללי). בעותק של השער בלבד חוזר המיון הקודם, כדי שכל השאר יושווה בית בבית.
node -e '
const fs=require("fs"),f=process.argv[1],s=fs.readFileSync(f,"utf8"),a="(orderOf.get(a) - orderOf.get(b))";
if(s.split(a).length!==2){console.error("gate: שורת המיון לא נמצאה ב-pipeline.js");process.exit(1)}
fs.writeFileSync(f,s.replace(a,"(String(a.tokenId) < String(b.tokenId) ? -1 : String(a.tokenId) > String(b.tokenId) ? 1 : 0)"))' "$T/src/engine/core/pipeline.js"
[ -d "$T/ui" ] || { mkdir -p "$T/ui"; cp -r "$R2/red-build/ui/assets" "$T/ui/"; }
cp -r "$APP/ui/public/assets/." "$T/ui/assets/"
# טבלת הייחוס נמדדה בברירת המחדל של RED להצבת הערות. ברירת המחדל של התוכנה היא same-page מ-17.12.2026,
# ומאותו יום כותרות הצד עומדות מול ראש הפסקה; line-box הוא המיקום שנמדד בטבלה.
# גם ברירות המחדל שהשתנו לפי הערות העורך (סמן עילי, הערות רציפות, איזון מעל כותרת, רווח הקו, תוכן מיושר, רווח תמונה)
# והגופן הדק של ההערות ושל גב השער מוחזרים כאן לערך הקודם: השער בודק שהמנוע של RED לא זז, ולא את ברירות המחדל של התוכנה.
REF='"fn-placement-mode":"body-first","side-note-anchor":"line-box","footnote-marker-superscript":false,"footnote-run-on":false,"footnote-last-line":"right","footnote-rule-gap-px":0,"band-balance":false,"image-text-gap-px":0,"toc-layout":"stair","toc-number-color":"","page-num-clean-language":false,"endnote-scope":"book","f-note-body-font":"אסיסטנט קל מאוד","shaar-back-text-font":"אסיסטנט קל מאוד","shaar-dash-keep":false'
echo "{$REF}" > "$OUT/shaped.json"; echo "{\"measure-impl\":\"table\",$REF}" > "$OUT/table.json"; fail=0
for c in $CORP; do for i in shaped table; do
  ov=("$OUT/$i.json"); rm -rf "$OUT/${c}_$i" # תוצאה של הרצה קודמת אינה נקראת אם ההרצה הזאת נפלה
  node --max-old-space-size=6144 "$KIT/run.js" "$T" "$R2/audits/${c}_test_text.txt" "$OUT/${c}_$i" "${ov[@]}" --no-rec --pdf > "$OUT/${c}_$i.log" 2>&1 || true
  node -e '
const fs=require("fs");const [o,c,i,ops]=process.argv.slice(1);
if(!fs.existsSync(`${o}/${c}_${i}/summary.json`)){console.log("FAIL",c,i,"ההרצה נפלה:",fs.readFileSync(`${o}/${c}_${i}.log`,"utf8").slice(0,200));process.exit(1)}
const s=JSON.parse(fs.readFileSync(`${o}/${c}_${i}/summary.json`));
const row=fs.readFileSync(ops,"utf8").split("אחרי D-174")[1].split("\n").find(l=>l.startsWith(`| ${c} | ${i} |`));
const h=[...row.matchAll(/`([0-9a-f]{64})`/g)].map(m=>m[1]);
const ok=[s.layoutHash===h[0],s.modelSha===h[1],s.modelHash===h[2],s.contentPreserved===true];
const pdf=require("crypto").createHash("sha256").update(fs.readFileSync(`${o}/${c}_${i}/out.pdf`)).digest("hex").slice(0,16);
console.log(ok.every(Boolean)?"PASS":"FAIL",c,i,"pages="+s.pages,"ms="+s.ms,"layout/sha/hash/cp="+ok.join("/"),"pdf="+pdf);
process.exit(ok.every(Boolean)?0:1)' "$OUT" $c $i "$R2/OPERATIONS.md" || fail=1
done; done; exit $fail
