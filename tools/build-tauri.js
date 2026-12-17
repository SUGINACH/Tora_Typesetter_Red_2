#!/usr/bin/env node
// tools/build-tauri.js — בונה את עץ ה-frontend ל-Tauri (בלי גופנים) + מזריק את הגשר (M6, 13.12)
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
// 1) בנה מחדש את שני ה-bundles מקוד המקור הנוכחי לפני העתקת ה-frontend.
//    בלי השלב הזה Tauri עלול לארוז app/Worker ישנים לצד נכסי shaping מעודכנים,
//    וליצור חוסר התאמה בין גדלי/חתימות HarfBuzz המוצמדים לבין הקבצים שבחבילה.
execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-worker-bundle.js')], { stdio: 'inherit' });

// 2) עץ האפליקציה המשותף (גם ל-Electron) — בלי assets/imud/fonts ובלי *.ttf/otf/ttc/woff*
execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-desktop.js')], { stdio: 'inherit' });

// 3) גשר Tauri + הזרקה לפני הבאנדל
const appDir = path.join(ROOT, 'desktop', 'app');
fs.copyFileSync(path.join(ROOT, 'desktop-tauri', 'tauri-bridge.js'), path.join(appDir, 'tauri-bridge.js'));
const idx = path.join(appDir, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
if (!html.includes('tauri-bridge.js')) {
  html = html.replace(/<script src="app\.bundle\.js[^"]*"><\/script>/, '<script src="tauri-bridge.js"></script>\n<script src="app.bundle.js?v=2026-12-13-d29"></script>');
  fs.writeFileSync(idx, html);
}
console.log('tauri frontend ready (bridge injected)');
