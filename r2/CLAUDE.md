# Project Engineering & Architecture Rules

## 0. סמכות ואימות (D-129, D-130, D-140, D-142 — 01.12.2026; Q9)

**סדר הסמכות (מחייב):**
1. `docs/production-v3/FINAL_GOAL_V3_2026-12-01.md` (מסמך המטרה) ו-`docs/production-v3/PRODUCTION_PLAN_V3_2026-12-01.md` (התכנית) — המסמכים העדכניים והמחייבים לביצוע (D-129). פרומפט ביצוע מוכן לכל שלב: `docs/production-v3/prompts/STAGE_<A–G>_PROMPT.md`; מפתח: `docs/production-v3/README.md`. רישוי גופנים מחוץ להיקף פרומפטי הביצוע (D-130).
2. `DECISIONS.md` (W2:D-n; מרחבי מספור — ראה טבלת ההתאמה בסוף הקובץ) — החלטה מפורשת של המשתמש שנרשמה אחרי 01.12.2026 גוברת על המסמכים.
3. `ISSUE_REGISTRY.md` ו-`WORKLOG.md` בענף הביצוע `fix/pdf-header-baseline-20261127` — ראיות בלבד. המעקב נעשה בהם לפי מזהי התכנית (`A-01` עד `G-06`).
4. כל השאר — היסטוריה: `UNIFIED_*`, `FINAL_GOAL_V2_2026-11-30.md`, `CHECKLIST_TO_PRODUCTION_2026-11-30.md` ו-`PRODUCTION_*` (ב-`archive/plans/` ובענף `docs/unified-final-goal-and-plan-20261129`; לא ממזגים ענף זה — מיזוגו מוחק את `audits/*`; את `CHECKLIST_TO_PRODUCTION` לא מעדכנים עוד), התכנית הפורנזית שבשורש, `spec/00_CURRENT_ENGINE_COMPLETION_PLAN.md`, `spec/agent-prompts/*` ו-`spec/UNIFIED_REQUIREMENTS_REGISTER_2026-11-30.md` (לעקיבות בלבד). קטלוג ההגדרות (`spec/קטלוג-רכיבי-מסמך-הגדרות-עימוד.html` ו-`.data.json`) הוא מקור תיעודי; **הרישום בקוד (`red-build/src/engine/core/settings-registry.js`) הוא מקור האמת להגדרות** — 267 מפתחות ב-`6fb94084`.

**אימות ידני מותר (Q9 + D-140 + D-142):** קריאת מקור; הרצת מנוע ידנית ב-Node; הפקת HTML/PDF מהמוצר; ניתוח קריאה-בלבד של PDF/HTML (`PyMuPDF`, `pdfplumber`, `fontTools`, `pdftotext`, `pdftoppm`); שימוש חי בדפדפן במועמד הפרוס; פרופיל CPU ידני (`node --cpu-prof`) לאבחון; ובהתאם ל-**D-140** בלבד — הרצה ידנית של בדיקות יחידה קיימות (מ-`archive/tests-historical/`) בשינויי ליבה פנימיים בלבד. **אסור:** GitHub Actions/CI, `npm test` גורף, סוכני בדיקה, E2E אוטומטי, coverage, benchmark, קובצי בדיקה חדשים, וסקריפטי אימות בתוך הריפו. ערכת האימות v2 (`verify-scripts-v2.zip`) שמורה בשורש ענף `docs/unified-final-goal-and-plan-20261129` (D-142) — מחלצים ומריצים ממנה רק מחוץ לריפו (ראו `OPERATIONS.md`). מחויב: קומיטים `[skip ci]` לענף הביצוע בלבד (לא `main`), בנייה ידנית, וראיות לפי נוהלי V-1 עד V-13 בתכנית.

This project is a JavaScript typesetting engine built from scratch with a large, multi-layered configuration system. Every session MUST follow the engineering discipline and verification workflow below.

## 1. Mandatory Architectural Discipline
אם ה-skills (`decoupled-config-architecture`, `codebase-impact`, `systematic-debugging`, `self-code-review`) אינם זמינים בסשן — מיישמים את העקרונות הכתובים בסעיף זה (D-141).

- **Before modifying code or adding features:** Apply decoupled configuration and impact analysis:
  - Keep **style/layout definitions** strictly separate from **text identifier mappings** (two-file separation).
  - Engine functions MUST remain blind to raw text identifiers (`"כותרת 2 - "`) and style names (`"A1"`); operate strictly on resolved property objects.
  - Support both absolute and relative/contextual properties (e.g., `-2pt` relative font size for inline parenthesized text) through the central resolver.
  - **Never** bypass the settings panel with hardcoded fallbacks during bug fixes.
- **When fixing bugs:** Apply systematic debugging to isolate the root cause before editing (following the user's 27.10 engine-change protocol in `PRODUCTION_PLAN_V3`).
- **Before finishing any task:** Perform a self-code-review to verify end-to-end wiring, dead code removal, E-1..E-9 compliance, and performance.

## 2. Two-Tier Manual PDF Verification Workflow (V-4 / V-6 / V-7, verify-kit-v2)
Never export or visually inspect the entire book during iterative fixes unless required by the milestone. Extract `verify-scripts-v2.zip` from `origin/docs/unified-final-goal-and-plan-20261129` into a directory **outside the repo** (e.g. `~/imud-verify-v2`), and use two verification tiers:

1. **בדיקה ממוקדת (Targeted Page Inspection — V-7):**
   - בעת תיקון המשפיע על סוג פריסה או טווח עמודים מסוים (שער, הערות שוליים, כותרות צד, פתיחת פרק, סוף פרק), מריצים עימוד מלא עם ייצוא PDF ו-PNG לעמודים הנבחרים בלבד (`--pages a-b` ב-`run.js` של ערכה v2):
     ```bash
     node run.js "$REPO/red-build" "$REPO/audits/<corpus>_test_text.txt" out/target --no-rec --pages a-b
     # או מתוך PDF מלא קיים: pdftoppm -png -r 110 -f a -l b out/full/out.pdf out/target/page
     ```
   - פותחים בעין את תמונות ה-PNG (110dpi) של העמודים שנבחרו עד לאפס חפיפות, חריגות או סטיות גאומטריות.
2. **ביקורת ספר מלא (Full-Book Regression Audit — V-4 ו-V-6):**
   - בסוף כל שלב (או לאחר אצוות שינויים מבניים), מריצים על הספר המלא (שלושת הקורפוסים הקנוניים ב-`audits/*_test_text.txt`) את V-4 (`python3 pdfcheck.py out/full/out.pdf`) ואת V-6 (`node run.js ... --pdf --geo`), לצד שאר נוהלי V הרלוונטיים לשלב (V-2, V-3, V-5, V-11 `tokens.py`, V-12 `textlayer.py`, V-13 `perf.sh`).
