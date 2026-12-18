// mkimages.js <outDir> — תמונות הדוגמה: כל תמונה כתוב בה מה היא. אחר כך ממירים ל-JPEG (PIL), כי בייצוא ב-Node התמונות נכנסות כ-JPEG
'use strict';
const path = require('path');
const OUT = process.argv[2];
const items = [
  ['center.png', 'תמונה ממורכזת בתוך הטקסט', 900, 360, '#dbe7f3'],
  ['right.png', 'תמונה בצד ימין, הטקסט זורם לצידה', 600, 480, '#e8f0dc'],
  ['left.png', 'תמונה בצד שמאל, הטקסט זורם לצידה', 600, 480, '#e3dcf0'],
  ['band.png', 'תמונה באמצע הטור, הטקסט משני צדדיה', 600, 480, '#f3e3d3']
];
(async () => {
  const B = await require('./cdp')({ width: 1000, height: 600, port: 9335 });
  for (const [f, label, w, h, bg] of items) {
    const html = `<html dir=rtl><body style="margin:0"><div style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;background:${bg};border:6px solid #555;box-sizing:border-box;display:flex;align-items:center;justify-content:center;font:bold 46px Tahoma;text-align:center;padding:30px;color:#222">${label}</div></body></html>`;
    await B.go('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await B.shot(path.join(OUT, f), { x: 0, y: 0, width: w, height: h });
  }
  B.close();
})().catch((e) => { console.error(e); process.exit(1); });
