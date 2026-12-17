// desktop-tauri/tauri-bridge.js — גשר Tauri → window.__toraDesktop (M6, 13.12)
// האפליקציה הוובית בודקת window.__toraDesktop; כאן ממומש אותו API באמצעות invoke.
(function () {
  'use strict';
  var inv = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
  if (typeof inv !== 'function') return;
  window.__toraDesktop = {
    isDesktop: true,
    getFonts: function () { return inv('system_fonts'); },
    readFont: function (family) { return inv('font_bytes', { family: family }); },
    getReplacements: function () { return inv('system_fonts').then(function (r) { return r && r.replacements; }); }
  };
})();
