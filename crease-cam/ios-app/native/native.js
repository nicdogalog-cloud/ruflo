// Crease Cam: changes that only apply inside the App Store (iPhone) app.
// Loaded before app.js by scripts/prepare-www.mjs. The website version never sees this file.
(function () {
  var Cap = window.Capacitor;
  if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform()) return;
  document.documentElement.classList.add('native');

  // Keep the screen on while recording (iPhone auto-lock would stop the clip).
  // app.js already asks navigator.wakeLock; give it a native one.
  try {
    var KeepAwake = Cap.registerPlugin('KeepAwake');
    var held = 0;
    var api = {
      request: function () {
        held++;
        return KeepAwake.keepAwake().then(function () {
          var released = false, s = {
            type: 'screen',
            get released() { return released; },
            onrelease: null,
            addEventListener: function () {}, removeEventListener: function () {},
            release: function () {
              if (released) return Promise.resolve();
              released = true; held = Math.max(0, held - 1);
              return held ? Promise.resolve() : KeepAwake.allowSleep();
            }
          };
          return s;
        });
      }
    };
    Object.defineProperty(navigator, 'wakeLock', { value: api, configurable: true });
  } catch (e) { /* plugin missing: app.js falls back to its tip */ }

  // Save or send a clip: use the iPhone's own share sheet (Save Video, AirDrop, WhatsApp...).
  // app.js calls navigator.canShare / navigator.share with a video File; send it through the
  // Share plugin, writing the file to the app's cache first (in chunks, to keep memory low).
  try {
    var Share = Cap.registerPlugin('Share');
    var Filesystem = Cap.registerPlugin('Filesystem');
    var CHUNK = 3 * 1024 * 1024; // multiple of 3, so each piece base64-encodes on its own
    var toB64 = function (blob) {
      return new Promise(function (res, rej) {
        var r = new FileReader();
        r.onload = function () { res(String(r.result).split(',')[1] || ''); };
        r.onerror = function () { rej(r.error); };
        r.readAsDataURL(blob);
      });
    };
    var writeFile = function (file) {
      var path = 'share/' + (file.name || 'crease-cam.mp4').replace(/[^\w.-]/g, '_');
      var at = 0;
      var next = function (first) {
        var part = file.slice(at, at + CHUNK);
        at += CHUNK;
        return toB64(part).then(function (data) {
          var opts = { path: path, data: data, directory: 'CACHE', recursive: true };
          return (first ? Filesystem.writeFile(opts) : Filesystem.appendFile(opts));
        }).then(function (r) { return at < file.size ? next(false) : (r && r.uri) || null; });
      };
      return next(true).then(function (uri) {
        return uri || Filesystem.getUri({ path: path, directory: 'CACHE' }).then(function (r) { return r.uri; });
      });
    };
    var hasFiles = function (d) { return d && d.files && d.files.length; };
    var webShare = navigator.share && navigator.share.bind(navigator);
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: function (d) { return !!hasFiles(d) || !!(d && (d.url || d.text)); } });
    Object.defineProperty(navigator, 'share', { configurable: true, value: function (d) {
      if (!hasFiles(d)) return webShare ? webShare(d) : Share.share({ title: d.title, text: d.text, url: d.url });
      return Promise.all(Array.prototype.map.call(d.files, writeFile)).then(function (uris) {
        return Share.share({ title: d.title, text: d.text, files: uris });
      }).then(function () {}, function (e) {
        if (/cancel/i.test(String(e && (e.message || e)))) { var a = new Error('Share canceled'); a.name = 'AbortError'; throw a; }
        throw e;
      });
    } });
  } catch (e) { /* plugins missing: app.js falls back to its own way */ }

  // The web app's offline cache is not used inside the native app.
  if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
    navigator.serviceWorker.getRegistrations().then(function (r) { r.forEach(function (x) { x.unregister(); }); }).catch(function () {});
  }

  document.addEventListener('DOMContentLoaded', function () {
    // Version 1.0 launches free: hide every Pro button, sheet and price (no in-app purchase yet).
    document.querySelectorAll('h2.group-label').forEach(function (h) {
      if (/Crease Cam Pro/.test(h.textContent)) {
        h.hidden = true;
        var g = h.nextElementSibling;
        if (g && g.classList.contains('group')) g.hidden = true;
      }
    });
    // App wording, not Safari wording.
    document.querySelectorAll('.vf-idle-text').forEach(function (p) {
      if (/Safari/.test(p.textContent)) p.textContent = 'Turn it on in your phone\u2019s Settings: Settings \u203a Crease Cam \u203a Camera.';
    });
  });
})();
