# מדריך המשתמש: איך בונים אותו מחדש

התוצר: `user-guide/dist/index.html` (עם התמונות שב-`dist/img`) ו-`user-guide/dist/Imudify-מדריך-למשתמש.pdf`.

המקורות:
- `user-guide/chapters.html`: הפרקים הכתובים (1–14). `{{ui:שם|כיתוב}}` מכניס צילום מסך, `{{file:שם}}` מכניס קובץ.
- `user-guide/sample-chapter.txt`, `sample-extensions.json`, `images/`: פרק הדוגמה (פרק 16).
- פרק 15 (כל ההגדרות) נבנה מהתוכנה: שמות ההגדרות מהמסך, ההסבר מ-`ui/precise/help-registry.js`.

מריצים מתיקיית התוכנה, כשהשרת `app` (פורט 8123, `.claude/launch.json`) פועל:

```
node .work/docs/tools/user-guide/inventory.js http://localhost:8123/ .work/out/ug/inventory.json
node .work/docs/tools/user-guide/render.js "$(pwd -W)" "$(cd .work/deps/R2 && pwd -W)" .work/out/ug/sample.pdf
node --max-old-space-size=6144 .work/docs/tools/user-guide/settings-shots.js "$(pwd -W)" "$(cd .work/deps/R2 && pwd -W)" .work/out/ug/inventory.json .work/out/ug/settings
python .work/docs/tools/user-guide/shots.py .work/out/ug/settings .work/out/ug/img
node .work/docs/tools/user-guide/ui-shots.js http://localhost:8123/ .work/docs/user-guide/sample-chapter.txt .work/out/ug/ui
node .work/docs/tools/user-guide/build.js "$(pwd -W)" .work/out/ug .work/docs/user-guide/dist
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --no-pdf-header-footer --print-to-pdf="<dist>/Imudify-מדריך-למשתמש.pdf" "file:///<dist>/index.html"
```

- `settings-shots.js` מעמד את פרק הדוגמה לכל הגדרה עם ערך אחר (בוליאני הפוך, האפשרות הבאה ברשימה, מספר באמצע הדרך לקצה) ושומר PDF. `shots.py` משווה כל עמוד לעמוד המקורי, בוחר את העמוד עם השינוי הגדול ביותר, וחותך סביבו. בתמונה: מימין ברירת המחדל, משמאל הערך האחר.
- `cdp.js` מפעיל Chrome בלי חלון (Node 22 ומעלה, בשביל WebSocket).
- הגדרה חדשה נכנסת למדריך כשבונים אותו מחדש. אם יש לה הסבר ב-`gen-ui-help.js`, הוא מופיע.
