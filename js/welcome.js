/* Crease Cam website: first-visit sign-up, remembered on this device only.
   Nothing here is sent anywhere. It lives in this browser's localStorage. */
(function () {
  var KEY = 'cc-profile', SKIP = 'cc-signup-skipped';
  var ROLES = { bat: 'Batter', bowl: 'Bowler', all: 'All-rounder' };
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }
  function clear() { try { localStorage.removeItem(KEY); localStorage.removeItem(SKIP); } catch (e) {} }
  function skipped() { try { return localStorage.getItem(SKIP) === '1'; } catch (e) { return true; } }

  var dlg = document.createElement('dialog');
  dlg.className = 'signup';
  dlg.setAttribute('aria-labelledby', 'suTitle');
  dlg.innerHTML =
    '<form method="dialog" class="su-form" id="suForm" novalidate>' +
      '<button type="button" class="su-x" data-close aria-label="Close">×</button>' +
      '<p class="kicker">Welcome to Crease Cam</p>' +
      '<h2 id="suTitle">Sign up in 10 seconds</h2>' +
      '<p class="su-text">Tell us what to call you and we\'ll remember you next time you visit on this device.</p>' +
      '<label class="su-label" for="suName">First name</label>' +
      '<input class="su-input" id="suName" name="name" autocomplete="given-name" maxlength="30" required placeholder="e.g. Sam">' +
      '<p class="su-err" id="suErr" hidden>Add your first name to sign up, or skip for now.</p>' +
      '<fieldset class="su-roles"><legend class="su-label">What do you do most?</legend>' +
        '<label><input type="radio" name="role" value="bat" checked><span>Batter</span></label>' +
        '<label><input type="radio" name="role" value="bowl"><span>Bowler</span></label>' +
        '<label><input type="radio" name="role" value="all"><span>All-rounder</span></label>' +
      '</fieldset>' +
      '<button type="submit" class="btn btn-yellow su-go">Sign up</button>' +
      '<button type="button" class="su-skip" data-skip>Skip for now</button>' +
      '<p class="su-private">🔒 Saved only in this browser on this device. It isn\'t sent to us or anyone else. No email or password needed.</p>' +
    '</form>' +
    '<div class="su-form" id="suMe" hidden>' +
      '<button type="button" class="su-x" data-close aria-label="Close">×</button>' +
      '<p class="kicker">Signed in on this device</p>' +
      '<h2 id="suMeName"></h2>' +
      '<p class="su-text" id="suMeRole"></p>' +
      '<a class="btn btn-yellow su-go" href="app/">Open the app</a>' +
      '<button type="button" class="su-skip" data-edit>Change my details</button>' +
      '<button type="button" class="su-skip su-out" data-out>Sign out</button>' +
      '<p class="su-private">🔒 Your details are only in this browser. Signing out removes them.</p>' +
    '</div>';
  document.body.appendChild(dlg);

  var form = dlg.querySelector('#suForm'), me = dlg.querySelector('#suMe');
  var nameIn = dlg.querySelector('#suName'), err = dlg.querySelector('#suErr');
  var slot = document.getElementById('hello');

  function open(mode) {
    var p = load();
    if (mode === 'me' && p) {
      form.hidden = true; me.hidden = false;
      dlg.querySelector('#suMeName').textContent = 'Hi, ' + p.name;
      dlg.querySelector('#suMeRole').textContent = ROLES[p.role] || '';
    } else {
      me.hidden = true; form.hidden = false; err.hidden = true;
      nameIn.value = p ? p.name : '';
      var r = form.querySelector('input[name=role][value="' + ((p && p.role) || 'bat') + '"]');
      if (r) r.checked = true;
    }
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    if (!form.hidden) setTimeout(function () { nameIn.focus(); }, 50);
  }
  function close() { if (dlg.open) dlg.close(); dlg.removeAttribute('open'); }

  function render() {
    var p = load();
    if (slot) {
      slot.hidden = false;
      slot.textContent = '';
      var full = document.createElement('span'); full.className = 'h-full'; full.textContent = p ? 'Hi, ' + p.name : 'Sign up';
      slot.appendChild(full);
      if (p) { var ini = document.createElement('span'); ini.className = 'h-ini'; ini.textContent = p.name.charAt(0).toUpperCase(); slot.appendChild(ini); }
      slot.classList.toggle('is-in', !!p);
      slot.setAttribute('aria-label', p ? 'Signed in as ' + p.name + '. Open your details' : 'Sign up');
    }
    var k = document.getElementById('heroKicker');
    if (k) k.textContent = p ? 'Welcome back, ' + p.name : k.dataset.default;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var n = nameIn.value.replace(/\s+/g, ' ').trim().slice(0, 30);
    if (!n) { err.hidden = false; nameIn.focus(); return; }
    var role = (form.querySelector('input[name=role]:checked') || {}).value || 'bat';
    save({ name: n, role: role, since: new Date().toISOString().slice(0, 10) });
    close(); render();
  });
  dlg.addEventListener('click', function (e) {
    var t = e.target;
    if (t === dlg || t.closest('[data-close]')) close();
    else if (t.closest('[data-skip]')) { try { localStorage.setItem(SKIP, '1'); } catch (x) {} close(); render(); }
    else if (t.closest('[data-edit]')) open('form');
    else if (t.closest('[data-out]')) { clear(); close(); render(); }
  });
  if (slot) slot.addEventListener('click', function () { open(load() ? 'me' : 'form'); });

  var k = document.getElementById('heroKicker');
  if (k) k.dataset.default = k.textContent;
  render();
  // First visit: ask once, on the home page only.
  if (document.body.dataset.page === 'home' && !load() && !skipped()) setTimeout(function () { open('form'); }, 700);
})();
