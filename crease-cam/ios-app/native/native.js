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
