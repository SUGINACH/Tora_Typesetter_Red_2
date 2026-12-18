#!/usr/bin/env bash
# כל בדיקות התכונות ברצף (בלי השער הרשמי, שרץ לבדו ב-gate.sh).
#   run-all.sh <תיקיית התוכנה> <שכפול R2> <תיקיית פלט>
# שורה אחת לכל בדיקה; הפלט המלא של כל אחת נשמר ב-<תיקיית פלט>/<שם>.log
set -uo pipefail
APP="$(cd "$1" && (pwd -W 2>/dev/null || pwd))"; R2="$(cd "$2" && (pwd -W 2>/dev/null || pwd))"; mkdir -p "$3"; OUT="$(cd "$3" && (pwd -W 2>/dev/null || pwd))"
cd "$(dirname "$0")"
C="$R2/audits"; F="$R2/red-build/ui/assets/imud/fonts"; fail=0
t() { # שם, ואז הפרמטרים של הבדיקה
  local n="$1"; shift; local s=$SECONDS
  if node --max-old-space-size=6144 "$n.test.js" "$@" > "$OUT/$n.log" 2>&1; then echo "עבר   $n ($((SECONDS - s)) שנ׳)"; else echo "נכשל  $n"; tail -5 "$OUT/$n.log"; fail=1; fi
}
t settings-store "$APP"; t settings-panels "$APP"; t simple-controls "$APP" "$R2"; t profiles "$APP" "$R2"; t shell-ui "$APP"; t proof-text "$APP"; t proof-project "$APP"
t docx-import "$APP"; t open-bracket "$APP" "$R2"; t cross-refs "$APP" "$R2"; t header-ranges "$APP" "$R2"; t toc-styles "$APP" "$R2"; t edition "$APP" "$R2"; t two-series "$APP" "$R2"; t chapter-notes "$APP" "$R2"
t note-page "$APP" "$R2"; t ornament-font "$APP" "$R2" "$OUT"; t pdf-background "$APP" "$R2" "$F/FrankReal-Bold.ttf" "$OUT/background.pdf"; t proof-pdf "$APP" "$C/no_long_test_text.txt" "$F/FrankReal-Bold.ttf" "$OUT/proof.pdf"
t shaar-text-scale "$APP"; t shaar-art "$APP" "$R2"; t screen-view "$APP" "$R2"; t pdf-view "$APP" "$R2"; t last-line-fill "$APP" "$R2" "$OUT/fill.pdf"; t side-note-anchor "$APP" "$R2" "$OUT"; t editor-marks "$APP" "$R2"
for n in book-index chapter-end page-sync paragraph-indent tension chapter-typeset; do t $n "$APP" "$R2" "$C/no_long_test_text.txt"; done
t no-break "$APP" "$R2" "$C/mid_long_test_text.txt"
t header-short "$APP" "$R2" "$C/very_long_test_text.txt"
t clean-language "$APP" "$R2" "$C/very_long_test_text.txt"
t missing-marks "$APP" "$R2"; t shaar-dash "$APP" "$R2"; t note-pitch "$APP" "$R2"; t gate-title-fit "$APP" "$R2"; t book-endnotes "$APP" "$R2"; t keep-gershayim "$APP" "$R2"; t siman-default "$APP" "$R2"; t infobox-window "$APP" "$R2"; t default-profile "$APP" "$R2"
exit $fail
