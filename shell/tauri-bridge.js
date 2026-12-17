// shell/tauri-bridge.js — window.__toraDesktop: מה שהממשק מקבל מהמעטפת, מעל פקודות ה-Rust
(function () {
  'use strict';
  var core = window.__TAURI__ && window.__TAURI__.core;
  if (!core) return;
  var call = core.invoke;
  var send = function (cmd, header, value, bytes) {
    var headers = {};
    headers[header] = encodeURIComponent(value);
    return call(cmd, bytes, { headers: headers });
  };
  window.__toraDesktop = {
    getFonts: function () { return call('system_fonts'); },
    readFont: function (family, bold) { return call('font_bytes', { family: family, bold: !!bold }); },
    readData: function (path) { return call('data_read', { path: path }); },
    writeData: function (path, bytes) { return send('data_write', 'path', path, bytes); },
    removeData: function (path) { return call('data_remove', { path: path }); },
    saveAs: function (name, bytes) { return send('save_as', 'name', name, bytes); },
    revealSaved: function () { return call('reveal_saved'); },
    ai: {
      hasKey: function () { return call('ai_key_status'); },
      setKey: function (key) { return call('ai_key_set', { key: key }); },
      clearKey: function () { return call('ai_key_clear'); },
      generate: function (prompt, models) { return call('ai_generate', { prompt: prompt, models: models }); }
    }
  };
  // Tauri מחזיר את index.html במקום קובץ חסר. הממשק מצפה ל-404.
  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    return nativeFetch(input, init).then(function (r) {
      var html = /text\/html/i.test(r.headers.get('content-type') || ''), path = new URL(r.url || location.href, location.href).pathname;
      return html && !/(\/|\.html?)$/i.test(path) ? new Response(null, { status: 404 }) : r;
    });
  };
})();
