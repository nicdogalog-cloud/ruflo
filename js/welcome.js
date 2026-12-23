/* Crease Cam website: first-visit sign-up, remembered on this device only.
   Nothing here is sent anywhere. It lives in this browser's localStorage. */
(function () {
  // Online sign-up: set this to the Zapier catch-hook address of the
  // "Crease Cam website sign-ups" workflow to collect email and phone.
  // Left empty, sign-up stays on this device only.
  var ENDPOINT = '';
  var ONLINE = /^https:\/\/hooks\.zapier\.com\/hooks\/catch\/\d+\/[A-Za-z0-9]+\/$/.test(ENDPOINT);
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
      (ONLINE ?
      '<fieldset class="su-roles su-age"><legend class="su-label">Are you 18 or over?</legend>' +
        '<label><input type="radio" name="age" value="adult" checked><span>Yes</span></label>' +
        '<label><input type="radio" name="age" value="junior"><span>No, I\'m under 18</span></label>' +
      '</fieldset>' +
      '<p class="su-parent" id="suParent" hidden>Under 18? Ask a parent or guardian to put in <b>their</b> email and phone, and to tick the box below.</p>' +
      '<label class="su-label" for="suEmail" id="suEmailLab">Email</label>' +
      '<input class="su-input" id="suEmail" name="email" type="email" autocomplete="email" maxlength="120" required placeholder="you@example.com">' +
      '<label class="su-label" for="suPhone" id="suPhoneLab">Mobile number <span class="su-opt">(optional)</span></label>' +
      '<input class="su-input" id="suPhone" name="phone" type="tel" autocomplete="tel" maxlength="20" placeholder="07123 456789">' +
      '<input type="text" name="_gotcha" tabindex="-1" autocomplete="off" class="su-hp" aria-hidden="true">' : '') +
      '<fieldset class="su-roles"><legend class="su-label">What do you do most?</legend>' +
        '<label><input type="radio" name="role" value="bat" checked><span>Batter</span></label>' +
        '<label><input type="radio" name="role" value="bowl"><span>Bowler</span></label>' +
        '<label><input type="radio" name="role" value="all"><span>All-rounder</span></label>' +
      '</fieldset>' +
      (ONLINE ?
      '<label class="su-check"><input type="checkbox" name="consent" id="suConsent"><span id="suConsentTxt">I agree to Crease Cam keeping these details to send me launch news and app updates. See the <a href="privacy.html" target="_blank">privacy policy</a>.</span></label>' : '') +
      '<p class="su-err" id="suErr" role="alert" hidden>Add your first name to sign up, or skip for now.</p>' +
      '<button type="submit" class="btn btn-yellow su-go">Sign up</button>' +
      '<button type="button" class="su-skip" data-skip>Skip for now</button>' +
      (ONLINE ?
      '<p class="su-private">🔒 We only use your details to tell you about Crease Cam. We never share or sell them. Your name is also remembered on this device so the site can greet you.</p>' :
      '<p class="su-private">🔒 Saved only in this browser on this device. It isn\'t sent to us or anyone else. No email or password needed.</p>') +
    '</form>' +
    '<div class="su-form" id="suMe" hidden>' +
      '<button type="button" class="su-x" data-close aria-label="Close">×</button>' +
      '<p class="kicker">Signed in on this device</p>' +
      '<h2 id="suMeName"></h2>' +
      '<p class="su-text" id="suMeRole"></p>' +
      '<a class="btn btn-yellow su-go" href="app/">Open the app</a>' +
      '<button type="button" class="su-skip" data-edit>Change my details</button>' +
      '<button type="button" class="su-skip su-out" data-out>Sign out</button>' +
      (ONLINE ? '<p class="su-private">🔒 Signing out only forgets you on this device. To have your sign-up details deleted, message us on Instagram.</p>' :
      '<p class="su-private">🔒 Your details are only in this browser. Signing out removes them.</p>') +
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
      syncAge();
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

  function junior() { var a = form.querySelector('input[name=age]:checked'); return !!a && a.value === 'junior'; }
  function syncAge() {
    if (!ONLINE) return;
    var j = junior();
    dlg.querySelector('#suParent').hidden = !j;
    dlg.querySelector('#suEmailLab').textContent = j ? "Parent or guardian's email" : 'Email';
    dlg.querySelector('#suPhoneLab').innerHTML = (j ? "Parent or guardian's mobile" : 'Mobile number') + ' <span class="su-opt">(optional)</span>';
    dlg.querySelector('#suConsentTxt').innerHTML = j
      ? "I'm the parent or guardian. I agree to Crease Cam keeping these details to send me launch news and app updates. See the <a href=\"privacy.html\" target=\"_blank\">privacy policy</a>."
      : 'I agree to Crease Cam keeping these details to send me launch news and app updates. See the <a href="privacy.html" target="_blank">privacy policy</a>.';
  }
  form.addEventListener('change', function (e) { if (e.target.name === 'age') syncAge(); });
  function fail(msg, el) { err.textContent = msg; err.hidden = false; if (el) el.focus(); else err.scrollIntoView({ block: 'center' }); }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var n = nameIn.value.replace(/\s+/g, ' ').trim().slice(0, 30);
    if (!n) { fail('Add your first name to sign up, or skip for now.', nameIn); return; }
    var role = (form.querySelector('input[name=role]:checked') || {}).value || 'bat';
    var prof = { name: n, role: role, since: new Date().toISOString().slice(0, 10) };
    if (!ONLINE) { save(prof); close(); render(); return; }

    var em = dlg.querySelector('#suEmail'), ph = dlg.querySelector('#suPhone'), ok = dlg.querySelector('#suConsent');
    var email = em.value.trim(), phone = ph.value.replace(/[^0-9+ ]/g, '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { fail('Add a working email address.', em); return; }
    if (phone && phone.replace(/\D/g, '').length < 9) { fail('That mobile number looks too short. Fix it, or leave it empty.', ph); return; }
    if (!ok.checked) { fail(junior() ? 'A parent or guardian needs to tick the box to sign up.' : 'Tick the box to sign up.', ok); return; }
    if (form.querySelector('input[name=_gotcha]').value) { close(); return; }

    var btn = form.querySelector('.su-go'); btn.disabled = true; btn.textContent = 'Signing up…'; err.hidden = true;
    // Form-encoded body keeps this a simple request (no CORS preflight).
    fetch(ENDPOINT, {
      method: 'POST',
      body: new URLSearchParams({ first_name: n, role: ROLES[role], under_18: junior() ? 'yes' : 'no',
        email: email, phone: phone, contact_is_parent: junior() ? 'yes' : 'no', consent: 'yes', page: location.pathname, _gotcha: '' })
    }).then(function (r) {
      if (!r.ok) throw new Error('bad');
      prof.online = true; save(prof); close(); render();
    }).catch(function () {
      fail("Sorry, that didn't go through. Check your connection and try again.");
    }).then(function () { btn.disabled = false; btn.textContent = 'Sign up'; });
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
