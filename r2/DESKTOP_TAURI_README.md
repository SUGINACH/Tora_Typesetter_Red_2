# Imudify — Tauri (Windows, בנוסף ל-Electron)

גרסת Tauri לצד גרסת ה-Electron (`desktop/`). שתיהן משתמשות באותו דף אינטרנט ובאותה טבלת החלפת גופנים (`desktop/font-replacements.json`).

- **frontend:** `desktop/app` נבנה ע"י `tools/build-tauri.js` (מעתיק את `red-build/ui` בלי `assets/imud/fonts` ובלי שום קובץ גופן) ומזריק את `tauri-bridge.js`.
- **גופנים:** ה-Rust סורק את `%WINDIR%\Fonts` ואת `%LOCALAPPDATA%\Microsoft\Windows\Fonts`, קורא את טבלת השמות (כולל TTC) ומחזיר משפחות + החלפות לפי הטבלה הדו-שלבית (MS Word → Windows).
- **CSP:** ללא רשת; Worker/WASM דרך `http://tauri.localhost` (פרוטוקול מאובטח).
- **בנייה:** `npm install` ב-`desktop-tauri`, ואז `npm run tauri:build`. ב-GitHub Actions: `Tauri build` (workflow_dispatch).
- **מגבלה:** לא נבדקה על Windows בסביבת הפיתוח; ההרצה בפועל ב-workflow/אצל המשתמש.
