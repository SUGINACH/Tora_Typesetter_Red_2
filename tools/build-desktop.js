#!/usr/bin/env node
// tools/build-desktop.js — בונה את עץ ה-Desktop מ-red-build/ui בלי שום קובץ גופן (M6, 13.12)
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'ui', 'public');
const DEST = path.join(ROOT, 'shell', 'app');
const FONT_EXT = /\.(ttf|otf|ttc|woff2?|eot)$/i;
const OWN_FONT = 'assets/imud/ornaments.ttf'; // גופן העיטורים של התוכנה — אינו גופן טקסט

function isFont(p) {
  const rel = path.relative(SRC, p).split(path.sep).join('/');
  if (rel === 'assets/imud/fonts' || rel.startsWith('assets/imud/fonts/')) return true;
  return rel !== OWN_FONT && FONT_EXT.test(p);
}

fs.rmSync(DEST, { recursive: true, force: true });
fs.cpSync(SRC, DEST, {
  recursive: true,
  filter: (p) => !isFont(p)
});

// אימות: 0 קובצי גופן בעץ
const bad = [];
(function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(fp);
    else if (FONT_EXT.test(ent.name) && path.relative(DEST, fp).split(path.sep).join('/') !== OWN_FONT) bad.push(path.relative(DEST, fp));
  }
})(DEST);
if (bad.length) {
  console.error('FONT FILES FOUND IN DESKTOP TREE:', bad);
  process.exit(1);
}
const count = (function countFiles(dir) {
  let n = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) n += countFiles(dir + path.sep + ent.name); else n++;
  }
  return n;
})(DEST);
console.log('shell/app built:', count, 'files; 0 font files');

// **13.12 — שער שלמות נכסי ה-runtime (טעינת Tauri):** בנייה שנעשתה מעץ שעבר
// המרת LF→CRLF ב-checkout של Windows (core.autocrlf) הפיקה חבילת התקנה שנכשלה
// בזמן ריצה: «Runtime asset byte length differs from its pinned size: … harfbuzz.js
// (expected 32099, received 32101)». הגורם תוקן בשורש (.gitattributes — עץ ה-runtime
// מוגש בתים-כבתים); השער הזה אוסר על המצב לחזור בכל בנייה עתידית.
const RUNTIME_DIR = path.join(DEST, 'assets', 'shaping-runtime');
const manifest = JSON.parse(fs.readFileSync(path.join(RUNTIME_DIR, 'manifest.json'), 'utf8'));
const crypto = require('crypto');
const pinFailures = [];
for (const entry of manifest.files) {
  const fp = path.join(RUNTIME_DIR, entry.path);
  const bytes = fs.readFileSync(fp);
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== entry.bytes || sha !== entry.sha256) {
    pinFailures.push(`${entry.path}: expected ${entry.bytes} bytes / ${entry.sha256.slice(0, 12)}…, received ${bytes.length} bytes / ${sha.slice(0, 12)}…`);
  }
}
if (pinFailures.length) {
  console.error('PINNED RUNTIME ASSETS CORRUPTED IN DESKTOP TREE (CRLF? .gitattributes missing?):');
  for (const f of pinFailures) console.error('  ' + f);
  process.exit(1);
}
console.log('shaping-runtime: all', manifest.files.length, 'pinned assets match bytes+sha256');
