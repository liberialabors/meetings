/* LivingSeed Meetings — app (phase 1: single login, team, roles, centers) */
(function () {
  'use strict';
  var APP_VERSION = '2.3.0';
  var CFG = window.LS_CONFIG || {};
  var API_URL = String(CFG.API_URL || '').trim();
  var SESSION_KEY = 'ls_session', LASTWAY_KEY = 'ls_lastWay';

  var S = { session: null, boot: null, cfg: null, si: { step: 'choose' }, cache: {} };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var initials = function (n) { return (String(n || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('') || '?').toUpperCase(); };
  function store(kind) { try { return kind === 'session' ? window.sessionStorage : window.localStorage; } catch (e) { return null; } }
  function sget(k) { var v = null; ['local', 'session'].forEach(function (t) { var st = store(t); try { if (!v && st) v = st.getItem(k); } catch (e) {} }); return v; }
  function sset(k, v, kind) { var st = store(kind || 'local'); try { if (st) st.setItem(k, v); } catch (e) {} }
  function sdel(k) { ['local', 'session'].forEach(function (t) { var st = store(t); try { if (st) st.removeItem(k); } catch (e) {} }); }

  /* ---------------- icons ---------------- */
  var P = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; };
  var I = {
    home: P('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>'),
    team: P('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M17 14.6c2.3.2 4 1.8 4.6 4.4"/>'),
    roles: P('<path d="M12 3 4 6v6c0 4.6 3.4 8 8 9 4.6-1 8-4.4 8-9V6z"/><path d="m9 12 2 2 4-4"/>'),
    centers: P('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    activity: P('<path d="M3 12h4l3-8 4 16 3-8h4"/>'),
    account: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    meetings: P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>'),
    outreach: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    back: P('<path d="m15 18-6-6 6-6"/>'),
    x: P('<path d="M6 6l12 12M18 6 6 18"/>'),
    plus: P('<path d="M12 5v14M5 12h14"/>'),
    phone: P('<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>'),
    google: '<svg viewBox="0 0 24 24"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>',
    lock: P('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    share: P('<path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M12 3v12M7 8l5-5 5 5"/>'),
    search: P('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    chart: P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    upload: P('<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>'),
    merge: P('<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M8.5 6h2a4 4 0 0 1 4 4v0M8.5 18h2a4 4 0 0 0 4-4"/>'),
    download: P('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>'),
    check: P('<path d="M5 12.5 10 17 19 7"/>'),
    user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>')
  };

  /* ---------------- helpers ---------------- */
  function toast(msg, err) { var t = $('toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : ''); clearTimeout(t._h); t._h = setTimeout(function () { t.className = ''; }, 3200); }
  var inflight = 0, progTimer = null;
  function progress(d) {
    inflight = Math.max(0, inflight + d);
    var bar = $('prog'); if (!bar) return;
    clearTimeout(progTimer);
    if (inflight > 0) progTimer = setTimeout(function () { bar.className = 'on'; }, 120);
    else { bar.className = 'done'; progTimer = setTimeout(function () { bar.className = ''; }, 350); }
  }
  function api(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    var quiet = S.quietCall; S.quietCall = false;
    if (!quiet) progress(1);
    var finish = function (x) { if (!quiet) progress(-1); return x; };
    var token = S.session && S.session.token;
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 45000) : null;
    return fetch(API_URL, { method: 'POST', redirect: 'follow', signal: ctl ? ctl.signal : undefined,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: fn, args: args, token: token }) })
      .catch(function () { finish(); var e = new Error('No connection. Check your internet and try again.'); e.code = 'NETWORK'; throw e; })
      .then(function (r) { return r.json().catch(function () { var e = new Error('The server gave an unexpected reply. Check the API URL in config.js.'); e.code = 'NETWORK'; finish(); throw e; }); })
      .then(function (j) {
        if (timer) clearTimeout(timer);
        finish();
        if (!j.ok) {
          var e = new Error(j.error || 'Something went wrong.'); e.code = j.code;
          if (j.code === 'AUTH' && token && fn !== 'signInPin' && fn !== 'signInGoogle') { signOut(j.error); }
          throw e;
        }
        if (j.result && j.result.token && S.session) { S.session.token = j.result.token; saveSession(); }
        return j.result;
      });
  }
  function saveSession() { sdel(SESSION_KEY); sset(SESSION_KEY, JSON.stringify(S.session), S.session.notMine ? 'session' : 'local'); }
  function loadSession() { try { return JSON.parse(sget(SESSION_KEY) || 'null'); } catch (e) { return null; } }
  function has(k) { return S.boot && S.boot.perms.indexOf(k) >= 0; }
  function canAddUsers() { return has('users.top') || has('users.add') || has('users.center'); }
  function phoneForWa(p) { p = String(p || ''); if (/^0\d{9}$/.test(p)) return '231' + p.slice(1); return p.replace(/\D/g, ''); }
  function appUrl() { return location.origin + location.pathname.replace(/index\.html$/, ''); }
  function busy(btn, on, label) {
    if (!btn) return;
    btn.disabled = on;
    if (on) { if (!btn._busy) btn._l = btn.innerHTML; btn._busy = 1; btn.innerHTML = '<span class="spin"></span>' + esc(label || 'Saving…'); }
    else { btn._busy = 0; if (btn._l != null) btn.innerHTML = btn._l; }
  }
  var ACTIONS = { SIGN_IN: 'Signed in', PIN_SET: 'Chose a PIN', PIN_CHANGE: 'Changed PIN', PIN_RESET: 'Reset a PIN', LOCKED: 'Locked (wrong PINs)',
    USER_ADD: 'Added a person', USER_EDIT: 'Changed a person', USER_ON: 'Switched a person on', USER_OFF: 'Switched a person off',
    ROLE_ADD: 'Created a role', ROLE_EDIT: 'Changed a role', ROLE_DELETE: 'Deleted a role', SHARE_INFO: 'Shared sign-in details', CODE_NEW: 'Gave a new setup code', CENTER_ADD: 'Added a center',
    CENTER_EDIT: 'Changed a center', CENTER_ON: 'Switched a center on', CENTER_OFF: 'Switched a center off', SETUP: 'Setup', SIGN_OUT_ALL: 'Signed out on all phones' };
  var SCOPES = { national: 'Nationwide', center: 'Own center(s)', either: 'Nationwide or chosen centers' };

  /* ---------------- start ---------------- */
  function start() {
    if (!API_URL || /PASTE/.test(API_URL)) {
      $('app').innerHTML = '<div class="signin"><img class="logo" src="img/logo.webp" alt=""><h1>Almost ready</h1><div class="panel"><p>Paste the Apps Script web app URL into <b>config.js</b> on GitHub, then open this page again.</p></div></div>';
      return;
    }
    var q = new URLSearchParams(location.search);
    var next = q.get('next') || '';
    // Only a page on this same site, e.g. /outreach-tracker/ (never another site).
    if (/^\/[A-Za-z0-9._~\-\/]*$/.test(next) && next.indexOf('//') < 0) S.next = next;
    if (q.get('msg')) S.si = { step: 'choose', msg: q.get('msg').slice(0, 200) };
    if (q.has('next') || q.has('msg')) history.replaceState(null, '', location.pathname + location.hash);
    S.session = loadSession();
    if (S.session && S.session.token) loadBoot(); else showSignIn();
    window.addEventListener('hashchange', route);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  function loadBoot() {
    return api('bootstrap').then(function (b) {
      S.boot = b;
      var next = S.next; S.next = '';
      // Back to the Outreach Tracker after signing in, or straight there for "Outreach only" people.
      // "Outreach only" people: LivingSeed opens straight on the Outreach Tracker (their Account page stays reachable).
      var onHome = !location.hash || location.hash === '#/' || location.hash === '#/home';
      if (b.me.outreach && b.me.outreachUrl && (next || (!b.perms.length && (S.justSignedIn || onHome)))) {
        S.justSignedIn = false;
        location.href = next || b.me.outreachUrl;
        $('app').innerHTML = '<div class="signin"><img class="logo" src="img/logo.webp" alt=""><h1>LivingSeed</h1><p class="tag"><span class="spin"></span> Opening the Outreach Tracker…</p></div>';
        return;
      }
      S.justSignedIn = false;
      route();
    }).catch(function (e) {
      if (e.code === 'AUTH') return;
      $('app').innerHTML = '<div class="signin"><img class="logo" src="img/logo.webp" alt=""><h1>LivingSeed</h1><div class="panel"><p class="err">' + esc(e.message) + '</p><button class="btn wide" style="margin-top:14px" data-act="retry">Try again</button><button class="linkbtn" data-act="signOut">Sign out</button></div></div>';
    });
  }

  function signOut(msg) {
    sdel(SESSION_KEY); S.session = null; S.boot = null; S.cache = {};
    S.si = { step: 'choose', msg: msg || '' };
    if (location.hash) history.replaceState(null, '', location.pathname);
    showSignIn();
  }

  /* ---------------- sign-in ---------------- */
  function showSignIn() {
    var frame = function (inner) {
      return '<div class="signin"><img class="logo" src="img/logo.webp" alt="LivingSeed"><h1>LivingSeed</h1><p class="tag">Meetings · Outreach</p>' +
        '<div class="panel">' + inner + '</div><p class="ver">Version ' + APP_VERSION + '</p></div>';
    };
    var si = S.si;
    var notMine = '<label class="notmine"><input type="checkbox" id="notMine"' + (si.notMine ? ' checked' : '') + '><span>This is not my phone<small class="sub" style="display:block;font-size:12.5px">Forget me when I close the app</small></span></label>';
    var msg = si.msg ? '<p class="err">' + esc(si.msg) + '</p>' : '';
    var h;
    if (si.step === 'choose') {
      var last = sget(LASTWAY_KEY);
      if (last && !si.choseOther) { si.step = last; return showSignIn(); }
      h = '<h2>How do you sign in?</h2>' + msg +
        '<button class="way" data-act="way" data-way="google"><span class="ic">' + I.google + '</span><span>With my Google email<small>Gmail or another Google account</small></span></button>' +
        '<button class="way" data-act="way" data-way="phone"><span class="ic">' + I.phone + '</span><span>With my phone number<small>Phone number and a 6-digit PIN</small></span></button>';
    } else if (si.step === 'google') {
      h = '<h2>Sign in with Google</h2>' + msg + '<p class="sub" style="margin:6px 0 14px">Use the Google account your coordinator added for you.</p>' +
        '<div id="gbtn" style="min-height:44px;display:flex;justify-content:center"><span class="sub">Loading Google…</span></div>' + notMine +
        '<button class="linkbtn" data-act="other">Choose another way to sign in</button>';
    } else if (si.step === 'phone') {
      h = '<h2>Sign in with your phone</h2>' + msg +
        '<label class="l" for="siPhone">Phone number</label><input id="siPhone" inputmode="tel" autocomplete="tel" placeholder="0777 123 456" value="' + esc(si.phone || '') + '">' +
        '<p class="l" style="margin-top:16px">Have you chosen your PIN before?</p>' +
        '<div style="display:flex;gap:10px"><button class="btn" style="flex:1" data-act="hasPin">Yes</button><button class="btn ghost" style="flex:1" data-act="firstTime">No, first time</button></div>' +
        notMine + '<button class="linkbtn" data-act="other">Choose another way to sign in</button>';
    } else if (si.step === 'pin') {
      h = '<h2>Enter your PIN</h2><p class="sub">' + esc(si.phone) + '</p>' + msg +
        '<input id="siPin" class="pinbox" inputmode="numeric" autocomplete="current-password" type="password" maxlength="6" placeholder="••••••" style="margin-top:14px">' +
        '<button class="btn wide" style="margin-top:14px" data-act="doPin">Sign in</button>' + notMine +
        '<button class="linkbtn" data-act="back">Back</button> <button class="linkbtn" data-act="firstTime">I have a setup code</button>';
    } else if (si.step === 'code') {
      h = '<p class="steps">Step 1 of 2</p><h2>Your setup code</h2>' + msg +
        '<p class="sub" style="margin:6px 0 10px">Your coordinator sent you an 8-letter code, like <b>K7MP-2QX9</b>.</p>' +
        '<input id="siCode" autocapitalize="characters" autocomplete="one-time-code" placeholder="XXXX-XXXX" value="' + esc(si.code || '') + '" style="text-transform:uppercase;font-size:20px;letter-spacing:.12em;text-align:center">' +
        '<button class="btn wide" style="margin-top:14px" data-act="codeNext">Next</button><button class="linkbtn" data-act="back">Back</button>';
    } else if (si.step === 'newpin') {
      h = '<p class="steps">Step 2 of 2</p><h2>Choose your PIN</h2>' + msg +
        '<p class="sub" style="margin:6px 0 10px">6 digits. Not 123456 or the same digit six times.</p>' +
        '<input id="siNew1" class="pinbox" inputmode="numeric" type="password" maxlength="6" placeholder="••••••" autocomplete="new-password">' +
        '<input id="siNew2" class="pinbox" inputmode="numeric" type="password" maxlength="6" placeholder="again" autocomplete="new-password" style="margin-top:10px">' +
        '<button class="btn wide" style="margin-top:14px" data-act="doNewPin">Save PIN and sign in</button>' + notMine +
        '<button class="linkbtn" data-act="backCode">Back</button>';
    }
    $('app').innerHTML = frame(h + (['choose', 'phone', 'google'].indexOf(si.step) >= 0 ? '<div id="installBox" style="margin-top:14px">' + installHTML(true) + '</div>' : ''));
    var f = $('siPin') || $('siCode') || $('siNew1') || $('siPhone');
    if (f) setTimeout(function () { f.focus(); }, 60);
    if (si.step === 'google') setupGoogle();
  }

  function setupGoogle() {
    var go = function (clientId) {
      if (!clientId) { $('gbtn').innerHTML = '<p class="sub">Google sign-in is not set up yet. Use your phone number, or ask the Super Admin.</p>'; return; }
      var render = function () {
        try {
          window.google.accounts.id.initialize({ client_id: clientId, callback: function (r) { doSignIn(api('signInGoogle', r.credential), 'google'); } });
          $('gbtn').innerHTML = '';
          window.google.accounts.id.renderButton($('gbtn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
        } catch (e) { $('gbtn').innerHTML = '<p class="err">Google sign-in could not start.</p>'; }
      };
      if (window.google && window.google.accounts) return render();
      var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = render;
      s.onerror = function () { $('gbtn').innerHTML = '<p class="err">Google could not be reached. Check your internet.</p>'; };
      document.head.appendChild(s);
    };
    if (CFG.GOOGLE_CLIENT_ID) return go(CFG.GOOGLE_CLIENT_ID);
    api('config').then(function (c) { go(c.googleClientId); }).catch(function (e) { $('gbtn').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }

  function doSignIn(promise, way, btn) {
    var notMine = $('notMine') && $('notMine').checked;
    busy(btn, true, 'Signing in…');
    return promise.then(function (r) {
      S.session = { token: r.token, method: r.method, notMine: !!notMine };
      saveSession(); sset(LASTWAY_KEY, way); S.justSignedIn = true;
      S.si = { step: 'choose' };
      location.hash = '#/home';
      return loadBoot();
    }).catch(function (e) {
      busy(btn, false);
      S.si.msg = e.message;
      if (S.si.step === 'newpin' && e.code === 'AUTH') { S.si.step = 'code'; }
      showSignIn();
    });
  }

  function siAction(act, el) {
    var si = S.si;
    if ($('notMine')) si.notMine = $('notMine').checked;
    if ($('siPhone')) si.phone = $('siPhone').value.trim();
    si.msg = '';
    if (act === 'way') { si.step = el.dataset.way; return showSignIn(); }
    if (act === 'other') { sdel(LASTWAY_KEY); si.step = 'choose'; si.choseOther = true; return showSignIn(); }
    if (act === 'back') { si.step = 'phone'; return showSignIn(); }
    if (act === 'backCode') { si.step = 'code'; return showSignIn(); }
    if (act === 'hasPin' || act === 'firstTime') {
      if (!si.phone || si.phone.replace(/\D/g, '').length < 7) { si.msg = 'Enter your phone number.'; return showSignIn(); }
      si.step = act === 'hasPin' ? 'pin' : 'code'; return showSignIn();
    }
    if (act === 'doPin') {
      var pin = $('siPin').value.trim();
      if (!/^\d{6}$/.test(pin)) { si.msg = 'Your PIN has 6 digits.'; return showSignIn(); }
      return doSignIn(api('signInPin', si.phone, pin), 'phone', el);
    }
    if (act === 'codeNext') {
      var code = $('siCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 8) { si.msg = 'The setup code has 8 letters and numbers.'; return showSignIn(); }
      si.code = code.slice(0, 4) + '-' + code.slice(4); si.step = 'newpin'; return showSignIn();
    }
    if (act === 'doNewPin') {
      var a = $('siNew1').value.trim(), b = $('siNew2').value.trim();
      if (!/^\d{6}$/.test(a)) { si.msg = 'The PIN must be 6 digits.'; return showSignIn(); }
      if (a !== b) { si.msg = 'The two PINs are not the same.'; return showSignIn(); }
      return doSignIn(api('setPinWithCode', si.phone, si.code, a), 'phone', el);
    }
  }

  /* ---------------- shell + routing ---------------- */
  function navItems() {
    var c = S.boot.can, out = [{ r: 'home', l: 'Home', i: I.home }];
    if (window.LS.navExtra) out = out.concat(window.LS.navExtra(S.boot));
    if (c.team) out.push({ r: 'team', l: 'Team', i: I.team });
    out.push({ r: 'centers', l: 'Centers', i: I.centers });
    if (c.roles) out.push({ r: 'roles', l: 'Roles', i: I.roles });
    if (c.activity) out.push({ r: 'activity', l: 'Activity', i: I.activity });
    out.push({ r: 'account', l: 'Account', i: I.account });
    return out;
  }
  var TITLES = { home: 'Home', team: 'Team', centers: 'Centers', roles: 'Roles and permissions', activity: 'Activity', account: 'Account' };

  function route() {
    if (!S.boot) return;
    var r = (location.hash.replace(/^#\/?/, '') || 'home').split('/')[0];
    var items = navItems();
    if (!items.some(function (x) { return x.r === r; }) && window.LS.hiddenRoutes.indexOf(r) < 0) r = 'home';
    var me = S.boot.me;
    var bottomKeys = items.some(function (x) { return x.r === 'meetings'; }) ? ['home', 'meetings', 'people', 'team', 'account'] : ['home', 'team', 'centers', 'account'];
    var bottom = items.filter(function (x) { return bottomKeys.indexOf(x.r) >= 0; }).slice(0, 5);
    $('app').innerHTML =
      '<div class="shell"><aside class="side"><div class="brand"><img src="img/logo.webp" alt=""><div><b>' + esc(S.boot.orgName) + '</b><div style="font-size:12px;opacity:.7">Meetings</div></div></div>' +
      items.map(function (x) { return '<a href="#/' + x.r + '" class="' + (x.r === r ? 'on' : '') + '">' + x.i + x.l + '</a>'; }).join('') +
      (me.outreach && me.outreachUrl ? '<a href="' + esc(me.outreachUrl) + '">' + I.outreach + 'Outreach Tracker</a>' : '') +
      '<div class="foot">App ' + APP_VERSION + ' · Server ' + esc(S.boot.version) + '</div></aside>' +
      '<div class="main"><header class="top"><div class="row">' +
      (r === 'home' ? '<img class="logo" src="img/logo.webp" alt="">' : '<a class="back" href="#/home" aria-label="Home">' + I.back + '</a>') +
      '<div style="min-width:0"><h1 id="topTitle">' + esc(r === 'home' ? S.boot.orgName : (TITLES[r] || '')) + '</h1><p>' + esc(me.roleName) + (me.centerNames.length ? ' · ' + esc(me.centerNames.join(', ')) : '') + '</p></div>' +
      '<a class="chip-me" href="#/account">' + esc(me.name) + '</a></div></header>' +
      '<div class="wrap" id="view"><div class="hint"><span class="spin dark"></span> Loading…</div></div></div></div>' +
      '<nav class="bottom">' + bottom.map(function (x) { return '<a href="#/' + x.r + '" class="' + (x.r === r ? 'on' : '') + '">' + x.i + x.l + '</a>'; }).join('') + '</nav>';
    S.route = r;
    $('toast').className = '';
    var base = { home: viewHome, team: viewTeam, centers: viewCenters, roles: viewRoles, activity: viewActivity, account: viewAccount };
    var parts = (location.hash.replace(/^#\/?/, '') || 'home').split('/');
    (base[r] || window.LS.views[r] || viewHome).apply(null, parts.slice(1));
    window.scrollTo(0, 0);
  }

  function setView(h) { var v = $('view'); if (v) v.innerHTML = h; }
  function failView(e) { setView('<div class="hint"><p class="err">' + esc(e.message) + '</p><button class="btn soft" data-act="reroute" style="margin-top:12px">Try again</button></div>'); }

  /* ---------------- home ---------------- */
  function viewHome() {
    var b = S.boot, me = b.me, c = b.can;
    var tile = function (href, icon, title, sub, soon) {
      return '<' + (soon ? 'div' : 'a href="' + href + '"') + ' class="tile' + (soon ? ' soon' : '') + '"><span class="ic">' + icon + '</span><b>' + title + '</b><span>' + sub + '</span></' + (soon ? 'div' : 'a') + '>';
    };
    var tiles = window.LS.homeTiles ? window.LS.homeTiles(b, tile) : [];
    if (me.outreach && me.outreachUrl) tiles.push(tile(esc(me.outreachUrl), I.outreach, 'Outreach Tracker', me.outreach === 'Admin' ? 'You are an Admin there' : 'Programs, centers, children', false));
    if (c.team) tiles.push(tile('#/team', I.team, 'Team', canAddUsers() ? 'Add people, roles, PINs' : 'See the team'));
    tiles.push(tile('#/centers', I.centers, 'Centers', c.manageCenters ? 'The list of centers' : (me.national ? 'All centers' : 'Your center')));
    if (c.roles) tiles.push(tile('#/roles', I.roles, 'Roles', 'Create roles, tick permissions'));
    if (c.activity) tiles.push(tile('#/activity', I.activity, 'Activity', 'Who did what, when'));
    tiles.push(tile('#/account', I.account, 'Account', 'PIN, sign out'));
    setView('<div class="card hello"><div class="av">' + esc(initials(me.name)) + '</div><div style="min-width:0"><h2>Hello, ' + esc(me.name.split(' ')[0]) + '</h2>' +
      '<p class="sub">' + esc(me.roleName) + ' · ' + (me.national ? 'Nationwide' : esc(me.centerNames.join(', '))) + '</p></div></div>' +
      '<div id="installBox">' + installHTML(false) + '</div>' +
      '<div class="grid">' + tiles.join('') + '</div>');
  }

  /* ---------------- install the app ---------------- */
  var INSTALL_HIDE = 'ls_install_hide';
  function installed() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
  function isIos() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  /** A card suggesting to install LivingSeed: the phone's own Install button where it offers one, otherwise the steps. */
  function installHTML(small) {
    if (installed()) return '';
    if (!small && Number(sget(INSTALL_HIDE) || 0) > Date.now()) return '';
    var can = !!window.__installPrompt, ios = isIos();
    var how = can ? 'One tap: it opens from your home screen like any app, full screen, and works on a weak network.'
      : ios ? 'In Safari, tap Share <b>⎋</b> at the bottom, then <b>Add to Home Screen</b>.'
        : 'In Chrome, tap the menu <b>⋮</b>, then <b>Install app</b> or <b>Add to Home screen</b>.';
    return '<div class="card install' + (small ? ' small' : '') + '"><img src="icons/icon-192.png" alt="" width="46" height="46"><div style="flex:1;min-width:0"><b>Install LivingSeed</b>' +
      '<p class="sub">' + how + ' Meetings and the Outreach Tracker are in this one app.</p></div>' +
      '<div class="inst-acts">' + (can ? '<button class="btn" data-act="install">Install</button>' : '') + (small ? '' : '<button class="linkbtn" data-act="installLater">Later</button>') + '</div></div>';
  }
  function redrawInstall() { var b = $('installBox'); if (b) b.innerHTML = installHTML(!S.boot); }


  /* ---------------- data loaders ---------------- */
  function loadAll(keys) {
    var calls = { users: function () { return api('usersList'); }, roles: function () { return api('rolesList'); }, centers: function () { return api('centersList'); } };
    return Promise.all(keys.map(function (k) { return calls[k](); })).then(function (res) {
      keys.forEach(function (k, i) { S.cache[k] = res[i]; }); return S.cache;
    });
  }
  function centerName(id) { var c = (S.cache.centers || []).filter(function (x) { return x.id === id; })[0]; return c ? c.name : ((S.boot && S.boot.centerNames) || {})[id] || id; }
  function roleById(id) { return (S.cache.roles || []).filter(function (x) { return x.id === id; })[0]; }

  /* ---------------- team ---------------- */
  function viewTeam() {
    setView('<div class="hint">Loading the team…</div>');
    loadAll(['users', 'roles', 'centers']).then(renderTeam).catch(failView);
  }
  function renderTeam() {
    var users = S.cache.users, f = S.teamFilter || { q: '', role: '', off: false };
    S.teamFilter = f;
    var roleOpts = S.cache.roles.filter(function (r) { return users.some(function (u) { return u.roleId === r.id; }); });
    setView('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><div style="flex:1"><h2>Team</h2><p class="sub">' + users.filter(function (u) { return u.status === 'active'; }).length + ' active</p></div>' +
      (canAddUsers() ? '<button class="btn" data-act="addUser">' + I.plus + 'Add person</button>' : '') + '</div>' +
      '<div class="bar"><input id="tq" type="search" placeholder="Search" value="' + esc(f.q) + '">' +
      '<select id="trole"><option value="">All roles</option>' + roleOpts.map(function (r) { return '<option value="' + esc(r.id) + '"' + (f.role === r.id ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('') + '</select>' +
      '<label class="check" style="flex:none"><input type="checkbox" id="toff"' + (f.off ? ' checked' : '') + '> Show switched off</label></div>' +
      '<div class="list" id="tlist"></div>');
    var draw = function () {
      f.q = $('tq').value; f.role = $('trole').value; f.off = $('toff').checked;
      var q = f.q.toLowerCase().replace(/\s+/g, ' ').trim();
      var qd = q.replace(/\D/g, '');
      var list = users.filter(function (u) {
        if (!f.off && u.status !== 'active') return false;
        if (f.role && u.roleId !== f.role) return false;
        if (!q) return true;
        return u.name.toLowerCase().indexOf(q) >= 0 || (qd.length >= 3 && String(u.phone).replace(/\D/g, '').indexOf(qd.replace(/^231/, '').replace(/^0/, '')) >= 0) || (u.email || '').indexOf(q) >= 0;
      });
      $('tlist').innerHTML = list.length ? list.map(function (u) {
        var st = u.status !== 'active' ? '<span class="pill r">Switched off</span>' : u.locked ? '<span class="pill r">Locked</span>' :
          u.pendingSetup ? '<span class="pill a">Waiting for first sign-in</span>' : u.hasPin ? '<span class="pill g">PIN set</span>' : u.email ? '<span class="pill b">Google</span>' : '<span class="pill a">No sign-in yet</span>';
        return '<div class="row-item"><button class="item' + (u.status !== 'active' ? ' off' : '') + '" data-act="openUser" data-id="' + esc(u.id) + '"><div class="av">' + esc(initials(u.name)) + '</div>' +
          '<div class="t"><div class="n">' + esc(u.name) + (u.isMe ? ' <span class="pill">You</span>' : '') + '</div><div class="m">' + esc(u.roleName) +
          (u.centers.length ? ' · ' + esc(u.centers.map(centerName).join(', ')) : ' · Nationwide') + '</div><div style="margin-top:4px">' + st + '</div></div></button>' +
          (u.canEdit && u.status === 'active' ? '<button class="share-btn" data-act="shareUser" data-id="' + esc(u.id) + '" aria-label="Send sign-in details to ' + esc(u.name) + '">' + I.share + '<span>Send</span></button>' : '') + '</div>';
      }).join('') : '<div class="hint">No one matches.</div>';
    };
    ['tq', 'trole', 'toff'].forEach(function (id) { $(id).addEventListener(id === 'tq' ? 'input' : 'change', draw); });
    draw();
  }

  function openUser(id) {
    var u = id ? S.cache.users.filter(function (x) { return x.id === id; })[0] : null;
    if (u && !u.canEdit) return showUserReadOnly(u);
    var giveRoles = S.cache.roles.filter(function (r) { return r.canGive; });
    if (!giveRoles.length) return toast('You cannot add people.', true);
    var st = { roleId: u ? u.roleId : (giveRoles.filter(function (r) { return r.id === 'REGISTRAR'; })[0] || giveRoles[giveRoles.length - 1]).id,
      centers: u ? u.centers.slice() : (S.boot.me.national ? [] : S.boot.me.centers.slice(0, 1)),
      extra: u ? u.extra.slice() : [], removed: u ? u.removed.slice() : [], outreach: !!(u && u.outreach) };
    var NAT_TOP = ['SUPER_ADMIN', 'NATIONAL_COORDINATOR', 'ADMIN'];
    var centersAvail = S.cache.centers.filter(function (c) { return c.status === 'active' && (S.boot.me.national || S.boot.me.centers.indexOf(c.id) >= 0); });

    var body = function () {
      var role = roleById(st.roleId) || {};
      var showCenters = role.scope !== 'national';
      return '<label class="l" for="uName">Name</label><input id="uName" value="' + esc(u ? u.name : '') + '" autocapitalize="words" placeholder="First and last name">' +
        '<label class="l" for="uPhone">Phone number <span class="sub">(for phone + PIN)</span></label><input id="uPhone" inputmode="tel" value="' + esc(u ? u.phone : '') + '" placeholder="0777 123 456">' +
        '<label class="l" for="uEmail">Google email <span class="sub">(for Google sign-in)</span></label><input id="uEmail" type="email" value="' + esc(u ? u.email : '') + '" placeholder="name@gmail.com">' +
        '<p class="help">Give at least one. With a phone number, they get a setup code to choose their PIN.</p>' +
        '<label class="l" for="uRole">Role</label><select id="uRole">' + giveRoles.map(function (r) { return '<option value="' + esc(r.id) + '"' + (r.id === st.roleId ? ' selected' : '') + '>' + esc(r.name) + ' · level ' + r.level + '</option>'; }).join('') + '</select>' +
        '<p class="help">' + esc(SCOPES[role.scope] || '') + '</p>' +
        (showCenters ? '<label class="l">Center' + (S.boot.me.national ? 's' : '') + (role.scope === 'either' ? ' <span class="sub">(leave empty for nationwide)</span>' : '') + '</label><div class="chips" id="uCenters">' +
          (centersAvail.length ? centersAvail.map(function (c) { return '<button type="button" class="ch' + (st.centers.indexOf(c.id) >= 0 ? ' on' : '') + '" data-act="toggleCenter" data-id="' + esc(c.id) + '">' + esc(c.name) + '</button>'; }).join('') : '<p class="sub">No centers yet. Add them under Centers first.</p>') + '</div>' : '') +
        (NAT_TOP.indexOf(st.roleId) >= 0 ? '<p class="help" style="margin-top:14px">' + I.outreach + ' This role is an Admin in the Outreach Tracker automatically.</p>'
          : st.roleId === 'OUTREACH_ONLY' ? '<p class="help" style="margin-top:14px">' + I.outreach + ' Opens the Outreach Tracker only. An Outreach Admin gives their center there.</p>'
          : '<label class="notmine" style="margin-top:14px"><input type="checkbox" id="uOutreach"' + (st.outreach ? ' checked' : '') + '><span>Can open the Outreach Tracker<small class="sub" style="display:block;font-size:12.5px">An Outreach Admin then gives their role and center there</small></span></label>') +
        '<details class="more"' + (st.extra.length || st.removed.length ? ' open' : '') + '><summary>Adjust permissions for this person' + (st.extra.length || st.removed.length ? ' (' + (st.extra.length + st.removed.length) + ' changed)' : '') + '</summary>' +
        '<p class="help" style="margin:6px 0">Start from the role. Give extra permissions, or take some away, for this person only.</p>' + permTweaks(role) + '</details>' +
        (u ? '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px">' +
          (u.status === 'active' ? '<button class="btn" data-act="shareUser" data-id="' + esc(u.id) + '">' + I.share + 'Send sign-in details</button>' : '') +
          (has('users.reset') && u.phone ? '<button class="btn soft" data-act="resetPin" data-id="' + esc(u.id) + '">' + I.lock + 'New setup code</button>' : '') +
          (has('users.reset') ? '<button class="btn ' + (u.status === 'active' ? 'danger' : 'soft') + '" data-act="toggleUser" data-id="' + esc(u.id) + '">' + (u.status === 'active' ? 'Switch off' : 'Switch on') + '</button>' : '') + '</div>' : '');
    };
    var permTweaks = function (role) {
      var rolePerms = role.perms || [];
      var groups = {};
      S.boot.catalog.forEach(function (p) {
        if (p.k === 'users.top' || p.k === 'system.settings') return;
        var inRole = rolePerms.indexOf(p.k) >= 0;
        if (!inRole && !has(p.k)) return; // can only give what you have
        if (p.nat && role.scope === 'center') return; // nationwide-only permissions do nothing at a center
        (groups[p.g] = groups[p.g] || []).push(p);
      });
      return Object.keys(groups).map(function (g) {
        return '<div class="group-h">' + esc(g) + '</div>' + groups[g].map(function (p) {
          var inRole = rolePerms.indexOf(p.k) >= 0;
          var state = st.extra.indexOf(p.k) >= 0 ? 'add' : st.removed.indexOf(p.k) >= 0 ? 'rem' : 'role';
          var btns = inRole
            ? '<button type="button" class="' + (state === 'role' ? 'on' : '') + '" data-act="tri" data-k="' + p.k + '" data-v="role">✓ From role</button><button type="button" class="rem ' + (state === 'rem' ? 'on' : '') + '" data-act="tri" data-k="' + p.k + '" data-v="rem">Take away</button>'
            : '<button type="button" class="' + (state === 'role' ? 'on' : '') + '" data-act="tri" data-k="' + p.k + '" data-v="role">Not in role</button><button type="button" class="add ' + (state === 'add' ? 'on' : '') + '" data-act="tri" data-k="' + p.k + '" data-v="add">Give</button>';
          return '<div class="tri"><span>' + esc(p.l) + '</span><span class="opts">' + btns + '</span></div>';
        }).join('');
      }).join('');
    };
    var keepInputs = function () { if ($('uOutreach')) st.outreach = $('uOutreach').checked; return { name: $('uName').value, phone: $('uPhone').value, email: $('uEmail').value }; };
    var redraw = function () {
      var v = keepInputs(); var open = $('sheetBox').querySelector('details.more').open;
      $('sheetBody').innerHTML = body();
      $('uName').value = v.name; $('uPhone').value = v.phone; $('uEmail').value = v.email;
      if (open) $('sheetBox').querySelector('details.more').open = true;
      bindRole();
    };
    var bindRole = function () { $('uRole').addEventListener('change', function () { st.roleId = this.value; st.extra = []; st.removed = []; redraw(); }); };
    openSheet(u ? u.name : 'Add a person', body(), '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="uSave">' + (u ? 'Save changes' : 'Add person') + '</button>');
    bindRole();
    S.sheetHandler = function (act, el) {
      if (act === 'toggleCenter') {
        var i = st.centers.indexOf(el.dataset.id);
        if (i >= 0) st.centers.splice(i, 1); else st.centers.push(el.dataset.id);
        el.classList.toggle('on'); return true;
      }
      if (act === 'tri') {
        var k = el.dataset.k, v = el.dataset.v;
        st.extra = st.extra.filter(function (x) { return x !== k; }); st.removed = st.removed.filter(function (x) { return x !== k; });
        if (v === 'add') st.extra.push(k); if (v === 'rem') st.removed.push(k);
        redraw(); return true;
      }
    };
    $('uSave').onclick = function () {
      var btn = this, v = keepInputs();
      if (v.name.trim().length < 2) return toast('Enter the name.', true);
      if (!v.phone.trim() && !v.email.trim()) return toast('Give a phone number or a Google email.', true);
      busy(btn, true);
      api('userSave', { id: u ? u.id : '', name: v.name, phone: v.phone, email: v.email, roleId: st.roleId, centers: st.centers, extra: st.extra, removed: st.removed, outreach: st.roleId === 'OUTREACH_ONLY' || st.outreach })
        .then(function (r) {
          closeSheet(); toast(u ? 'Saved' : 'Added');
          return loadAll(['users']).then(function () {
            if (S.route === 'team') renderTeam();
            if (r.setupCode || (!u && v.email.trim())) showShare({ name: v.name, phone: r.setupCode ? v.phone : '', email: v.email.trim(), setupCode: r.setupCode || '', setupDays: r.setupDays, hasPin: false });
          });
        }).catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }

  function showUserReadOnly(u) {
    openSheet(u.name, '<p class="sub" style="margin-top:12px">' + esc(u.roleName) + (u.centers.length ? ' · ' + esc(u.centers.map(centerName).join(', ')) : ' · Nationwide') + '</p>' +
      (u.phone ? '<p style="margin-top:12px">📞 <a href="tel:' + esc(u.phone) + '">' + esc(u.phone) + '</a> · <a href="https://wa.me/' + esc(phoneForWa(u.phone)) + '" target="_blank" rel="noopener">WhatsApp</a></p>' : '') +
      (u.email ? '<p style="margin-top:6px">' + esc(u.email) + '</p>' : '') +
      '<p class="help" style="margin-top:14px">' + (u.isMe ? 'This is you. Someone above you can change your role.' : 'Only someone above this person can change them.') + '</p>',
      '<button class="btn ghost" data-act="closeSheet">Close</button>');
  }

  function showCode(name, phone, code, days) { showShare({ name: name, phone: phone, email: '', setupCode: code, setupDays: days, hasPin: false }); }

  /** The message a person needs to sign in, for WhatsApp, SMS, email or copying. Works any time, not only the first. */
  function showShare(info) {
    var first = String(info.name).trim().split(' ')[0];
    var lines = ['LivingSeed sign-in', 'Hello ' + first + ', open ' + appUrl()];
    if (info.setupCode) {
      lines.push('Choose "With my phone number", then "No, first time".', 'Phone: ' + info.phone, 'Setup code: ' + info.setupCode,
        '(The code works once, for ' + info.setupDays + ' day' + (info.setupDays === 1 ? '' : 's') + '. Then choose your own 6-digit PIN.)');
    } else if (info.phone && info.hasPin) {
      lines.push('Choose "With my phone number", then "Yes", and enter your 6-digit PIN.', 'Phone: ' + info.phone, 'Forgot your PIN? Ask me for a new setup code.');
    }
    if (info.email) lines.push((info.setupCode || info.hasPin ? 'Or c' : 'C') + 'hoose "With my Google email" and use ' + info.email + '.');
    var text = lines.join('\n');
    var wa = info.phone ? 'https://wa.me/' + phoneForWa(info.phone) + '?text=' + encodeURIComponent(text) : '';
    var sms = info.phone ? 'sms:' + info.phone + '?body=' + encodeURIComponent(text) : '';
    var mail = info.email ? 'mailto:' + info.email + '?subject=' + encodeURIComponent('Your LivingSeed sign-in') + '&body=' + encodeURIComponent(text) : '';
    openSheet('Send sign-in details', '<p class="sub" style="margin-top:12px">For <b>' + esc(info.name) + '</b>. You can send this again at any time.</p>' +
      (info.setupCode ? '<div class="code">' + esc(info.setupCode) + '</div><p class="help">Setup code, valid ' + info.setupDays + ' more day' + (info.setupDays === 1 ? '' : 's') + '. It stops working once they choose their PIN.</p>'
        : info.hasPin ? '<p class="state ok" style="margin-top:12px">They have already chosen a PIN, so no code is needed. If they forgot it, use <b>New setup code</b> on their page.</p>' : '') +
      '<textarea id="codeMsg" rows="7" style="margin-top:12px;font-size:14px">' + esc(text) + '</textarea>' +
      '<div class="share-row">' + (wa ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(wa) + '">WhatsApp</a>' : '') +
      (sms ? '<a class="btn soft" href="' + esc(sms) + '">SMS</a>' : '') + (mail ? '<a class="btn soft" href="' + esc(mail) + '">Email</a>' : '') +
      '<button class="btn ghost" data-act="copyCode">Copy</button></div>',
      '<button class="btn soft" data-act="closeSheet">Done</button>');
  }

  /* ---------------- roles ---------------- */
  function viewRoles() {
    setView('<div class="hint">Loading roles…</div>');
    loadAll(['roles']).then(renderRoles).catch(failView);
  }
  function renderRoles() {
    setView('<div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><h2>Roles</h2><p class="sub">Level 1 is the highest. Nobody can give a role at or above their own level.</p></div>' +
      (has('roles.edit') ? '<button class="btn" data-act="addRole">' + I.plus + 'New role</button>' : '') + '</div>' +
      '<div class="list">' + S.cache.roles.map(function (r) {
        return '<button class="item" data-act="openRole" data-id="' + esc(r.id) + '"><div class="av">' + r.level + '</div><div class="t"><div class="n">' + esc(r.name) + '</div>' +
          '<div class="m">' + esc(SCOPES[r.scope]) + ' · ' + r.perms.length + ' permissions · ' + r.users + ' ' + (r.users === 1 ? 'person' : 'people') + '</div></div>' +
          (r.builtin ? '<span class="pill">Built-in</span>' : '<span class="pill b">Custom</span>') + '</button>';
      }).join('') + '</div>');
  }
  function openRole(id) {
    var r = id ? roleById(id) : null;
    var editable = r ? r.canEdit : has('roles.edit');
    var st = { perms: r ? r.perms.slice() : [] };
    var myLevel = S.boot.me.level, isSA = S.boot.me.roleId === 'SUPER_ADMIN';
    var levels = [2, 3, 4, 5, 6].filter(function (l) { return isSA || l > myLevel; });
    var groups = {};
    S.boot.catalog.forEach(function (p) { (groups[p.g] = groups[p.g] || []).push(p); });
    var body = (r && r.builtin ? '<p class="help" style="margin-top:12px">Built-in role: its level and who it covers stay fixed. You can change its name and permissions.</p>' : '') +
      '<label class="l" for="rName">Name</label><input id="rName" value="' + esc(r ? r.name : '') + '" placeholder="e.g. Counselor"' + (editable ? '' : ' disabled') + '>' +
      '<div style="display:flex;gap:10px"><div style="flex:1"><label class="l" for="rLevel">Level</label><select id="rLevel"' + (editable && !(r && r.builtin) ? '' : ' disabled') + '>' +
      (r && r.builtin ? '<option>' + r.level + '</option>' : levels.map(function (l) { return '<option value="' + l + '"' + (r && r.level === l ? ' selected' : '') + '>' + l + '</option>'; }).join('')) + '</select></div>' +
      '<div style="flex:2"><label class="l" for="rScope">Covers</label><select id="rScope"' + (editable && !(r && r.builtin) ? '' : ' disabled') + '>' +
      Object.keys(SCOPES).map(function (s) { return '<option value="' + s + '"' + ((r ? r.scope : 'center') === s ? ' selected' : '') + '>' + SCOPES[s] + '</option>'; }).join('') + '</select></div></div>' +
      '<p class="help">Center roles only act inside their own center(s); nationwide permissions do nothing for them.</p>' +
      Object.keys(groups).map(function (g) {
        return '<div class="group-h">' + esc(g) + '</div><div class="checks">' + groups[g].map(function (p) {
          var on = st.perms.indexOf(p.k) >= 0;
          var saOnly = p.k === 'users.top' || p.k === 'system.settings';
          var dis = !editable || saOnly || (!on && !has(p.k));
          return '<label class="check"><input type="checkbox" data-k="' + p.k + '"' + (on ? ' checked' : '') + (dis ? ' disabled' : '') + '><span>' + esc(p.l) +
            (saOnly ? '<small>Super Admin only</small>' : p.nat ? '<small>Nationwide roles only</small>' : '') + '</span></label>';
        }).join('') + '</div>';
      }).join('');
    var foot = editable ? (r && !r.builtin ? '<button class="btn danger" data-act="delRole" data-id="' + esc(r.id) + '">Delete</button>' : '<button class="btn ghost" data-act="closeSheet">Cancel</button>') +
      '<button class="btn" id="rSave">' + (r ? 'Save role' : 'Create role') + '</button>' : '<button class="btn ghost" data-act="closeSheet">Close</button>';
    openSheet(r ? r.name : 'New role', body, foot);
    if (!editable) return;
    $('rSave').onclick = function () {
      var btn = this;
      var perms = Array.prototype.slice.call($('sheetBox').querySelectorAll('input[data-k]:checked')).map(function (x) { return x.dataset.k; });
      busy(btn, true);
      api('roleSave', { id: r ? r.id : '', name: $('rName').value, level: Number($('rLevel').value), scope: $('rScope').value, perms: perms })
        .then(function () { closeSheet(); toast('Role saved'); return loadAll(['roles']).then(renderRoles); })
        .catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }

  /* ---------------- centers ---------------- */
  function viewCenters() {
    setView('<div class="hint">Loading centers…</div>');
    loadAll(['centers']).then(renderCenters).catch(failView);
  }
  function renderCenters() {
    var cs = S.cache.centers, can = S.boot.can.manageCenters;
    setView('<div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><h2>Centers</h2><p class="sub">' + cs.filter(function (c) { return c.status === 'active'; }).length + ' active</p></div>' +
      (can ? '<button class="btn" data-act="addCenter">' + I.plus + 'Add center</button>' : '') + '</div>' +
      '<div class="list">' + (cs.length ? cs.map(function (c) {
        return '<button class="item' + (c.status !== 'active' ? ' off' : '') + '" data-act="openCenter" data-id="' + esc(c.id) + '"><div class="av">' + I.centers.replace('<svg', '<svg width="22" height="22"') + '</div>' +
          '<div class="t"><div class="n">' + esc(c.name) + '</div><div class="m">' + esc([c.location, c.leaders.length ? 'Leader: ' + c.leaders.join(', ') : 'No leader yet', c.team + ' on the team'].filter(Boolean).join(' · ')) + '</div></div>' +
          (c.status !== 'active' ? '<span class="pill r">Switched off</span>' : '') + '</button>';
      }).join('') : '<div class="hint">' + (can ? 'No centers yet. Add the first one.' : 'No centers yet.') + '</div>') + '</div>');
  }
  function openCenter(id) {
    var c = id ? S.cache.centers.filter(function (x) { return x.id === id; })[0] : null;
    var can = S.boot.can.manageCenters;
    var counts = c ? Object.keys(c.roleCounts).map(function (k) { return '<span class="pill">' + esc(k) + ': ' + c.roleCounts[k] + '</span>'; }).join(' ') : '';
    var body = '<label class="l" for="cName">Name</label><input id="cName" value="' + esc(c ? c.name : '') + '" placeholder="e.g. Gbarnga"' + (can ? '' : ' disabled') + '>' +
      '<label class="l" for="cLoc">Location</label><input id="cLoc" value="' + esc(c ? c.location : '') + '" placeholder="County, town or venue"' + (can ? '' : ' disabled') + '>' +
      '<label class="l" for="cNotes">Notes</label><textarea id="cNotes" rows="3"' + (can ? '' : ' disabled') + '>' + esc(c ? c.notes : '') + '</textarea>' +
      (c ? '<p class="l">Team</p><div class="chips">' + (counts || '<span class="sub">No one yet. Add people under Team.</span>') + '</div>' : '') +
      (c && can ? '<div style="margin-top:18px"><button class="btn ' + (c.status === 'active' ? 'danger' : 'soft') + '" data-act="toggleCenterStatus" data-id="' + esc(c.id) + '">' + (c.status === 'active' ? 'Switch center off' : 'Switch center on') + '</button>' +
        '<p class="help">Switched-off centers stay in reports but get no new people or meetings.</p></div>' : '');
    openSheet(c ? c.name : 'Add a center', body, can ? '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="cSave">' + (c ? 'Save' : 'Add center') + '</button>' : '<button class="btn ghost" data-act="closeSheet">Close</button>');
    if (!can) return;
    $('cSave').onclick = function () {
      var btn = this; busy(btn, true);
      api('centerSave', { id: c ? c.id : '', name: $('cName').value, location: $('cLoc').value, notes: $('cNotes').value })
        .then(function () { closeSheet(); toast('Saved'); return loadAll(['centers']).then(renderCenters); })
        .catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }

  /* ---------------- activity ---------------- */
  function viewActivity() {
    setView('<div class="hint">Loading…</div>');
    api('activityList', 300).then(function (rows) {
      setView('<h2>Activity</h2><p class="sub">The latest 300 actions' + (S.boot.me.national ? '' : ' at your center') + '.</p><div class="list">' +
        (rows.length ? rows.map(function (a) {
          return '<div class="item"><div class="t"><div class="n">' + esc(ACTIONS[a.action] || a.action) + '</div><div class="m">' + esc(a.userName) + (a.details ? ' · ' + esc(a.details) : '') + '</div></div><span class="sub" style="font-size:12px;text-align:right">' + esc(String(a.time).replace(' ', '\n').slice(0, 16)) + '</span></div>';
        }).join('') : '<div class="hint">Nothing yet.</div>') + '</div>');
    }).catch(failView);
  }

  /* ---------------- account ---------------- */
  function viewAccount() {
    var me = S.boot.me;
    setView('<div class="card hello"><div class="av">' + esc(initials(me.name)) + '</div><div style="min-width:0"><h2>' + esc(me.name) + '</h2><p class="sub">' + esc(me.roleName) + ' · ' + (me.national ? 'Nationwide' : esc(me.centerNames.join(', '))) + '</p></div></div>' +
      '<div class="card" style="margin-top:12px"><p><b>Sign-in</b></p>' +
      (me.email ? '<p class="sub" style="margin-top:6px">Google: ' + esc(me.email) + '</p>' : '') +
      (me.phone ? '<p class="sub" style="margin-top:4px">Phone: ' + esc(me.phone) + (me.hasPin ? ' · PIN set' : ' · no PIN yet') + '</p>' : '') +
      '<p class="sub" style="margin-top:4px">Signed in on this phone with ' + (S.session.method === 'google' ? 'Google' : 'phone + PIN') + (S.session.notMine ? ' (not my phone)' : '') + '.</p>' +
      (me.outreach ? '<p class="sub" style="margin-top:4px">Outreach Tracker: ' + (me.outreach === 'Admin' ? 'Admin' : 'can open it') + (me.outreachUrl ? ' · <a href="' + esc(me.outreachUrl) + '">Open</a>' : '') + '</p>' : '') + '</div>' +
      (me.phone ? '<div class="card" style="margin-top:12px"><p><b>' + (me.hasPin ? 'Change your PIN' : 'Choose a PIN') + '</b></p>' +
        (me.hasPin ? '<label class="l" for="pOld">Current PIN</label><input id="pOld" class="pinbox" type="password" inputmode="numeric" maxlength="6">' : '') +
        '<label class="l" for="pNew">New PIN (6 digits)</label><input id="pNew" class="pinbox" type="password" inputmode="numeric" maxlength="6">' +
        '<label class="l" for="pNew2">New PIN again</label><input id="pNew2" class="pinbox" type="password" inputmode="numeric" maxlength="6">' +
        '<button class="btn" style="margin-top:14px" data-act="changePin">Save PIN</button></div>' : '') +
      '<div class="card" style="margin-top:12px;display:flex;flex-direction:column;gap:10px"><button class="btn ghost wide" data-act="signOut">Sign out</button>' +
      '<button class="btn danger wide" data-act="signOutAll">Sign out on all phones</button><p class="help">Use this if you lost a phone or signed in on someone else\'s.</p></div>' +
      '<p class="sub" style="text-align:center;margin:18px 0">App ' + APP_VERSION + ' · Server ' + esc(S.boot.version) + '</p>');
  }

  /* ---------------- sheet ---------------- */
  function openSheet(title, body, foot) {
    $('sheetBox').innerHTML = '<div class="head"><h3>' + esc(title) + '</h3><button class="x" data-act="closeSheet" aria-label="Close">' + I.x + '</button></div>' +
      '<div class="body" id="sheetBody">' + body + '</div><div class="foot">' + foot + '</div>';
    $('sheet').classList.add('show'); S.sheetHandler = null;
  }
  function closeSheet() { $('sheet').classList.remove('show'); S.sheetHandler = null; }

  /* ---------------- events ---------------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var act = el.dataset.act;
    if (!S.boot && ['way', 'other', 'back', 'backCode', 'hasPin', 'firstTime', 'doPin', 'codeNext', 'doNewPin'].indexOf(act) >= 0) { e.preventDefault(); return siAction(act, el); }
    if (S.sheetHandler && S.sheetHandler(act, el)) return;
    switch (act) {
      case 'closeSheet': return closeSheet();
      case 'install': {
        var ev = window.__installPrompt; if (!ev) return;
        window.__installPrompt = null; ev.prompt();
        return ev.userChoice.then(function (c) { if (c && c.outcome === 'accepted') toast('Installing LivingSeed…'); redrawInstall(); });
      }
      case 'installLater': sset(INSTALL_HIDE, String(Date.now() + 14 * 86400000)); return redrawInstall();
      case 'retry': return loadBoot();
      case 'reroute': return route();
      case 'signOut': return signOut();
      case 'signOutAll':
        if (!confirm('Sign out on all phones, including this one?')) return;
        return api('signOutAll').then(function () { signOut('Signed out on all phones.'); }).catch(function (x) { toast(x.message, true); });
      case 'addUser': return openUser(null);
      case 'shareUser':
        busy(el, true, 'Getting…');
        return api('userShareInfo', el.dataset.id).then(function (info) { busy(el, false); showShare(info); loadAll(['users']).then(function () { if (S.route === 'team' && !$('sheet').classList.contains('show')) renderTeam(); }); })
          .catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'openUser': return openUser(el.dataset.id);
      case 'resetPin':
        if (!confirm('Give a new setup code? Their current PIN stops working.')) return;
        busy(el, true, 'Working…');
        return api('userResetPin', el.dataset.id).then(function (r) {
          var u = S.cache.users.filter(function (x) { return x.id === el.dataset.id; })[0];
          busy(el, false); showCode(u.name, u.phone, r.setupCode, r.setupDays); loadAll(['users']).then(function () { if (S.route === 'team') renderTeam(); });
        }).catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'toggleUser': {
        var u = S.cache.users.filter(function (x) { return x.id === el.dataset.id; })[0];
        var on = u.status !== 'active';
        if (!on && !confirm('Switch ' + u.name + ' off? They are signed out at once.')) return;
        busy(el, true, 'Working…');
        return api('userSetStatus', u.id, on).then(function () { closeSheet(); toast(on ? 'Switched on' : 'Switched off'); return loadAll(['users']).then(renderTeam); })
          .catch(function (x) { busy(el, false); toast(x.message, true); });
      }
      case 'copyCode': {
        var t = $('codeMsg'); t.select();
        var done = function () { toast('Copied'); };
        if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(done, function () { document.execCommand('copy'); done(); }); else { document.execCommand('copy'); done(); }
        return;
      }
      case 'addRole': return openRole(null);
      case 'openRole': return openRole(el.dataset.id);
      case 'delRole':
        if (!confirm('Delete this role?')) return;
        return api('roleDelete', el.dataset.id).then(function () { closeSheet(); toast('Deleted'); return loadAll(['roles']).then(renderRoles); }).catch(function (x) { toast(x.message, true); });
      case 'addCenter': return openCenter(null);
      case 'openCenter': return openCenter(el.dataset.id);
      case 'toggleCenterStatus': {
        var c = S.cache.centers.filter(function (x) { return x.id === el.dataset.id; })[0];
        return api('centerSetStatus', c.id, c.status !== 'active').then(function () { closeSheet(); toast('Saved'); return loadAll(['centers']).then(renderCenters); }).catch(function (x) { toast(x.message, true); });
      }
      case 'changePin': {
        var a = $('pNew').value.trim(), b = $('pNew2').value.trim(), o = $('pOld') ? $('pOld').value.trim() : '';
        if (!/^\d{6}$/.test(a)) return toast('The PIN must be 6 digits.', true);
        if (a !== b) return toast('The two PINs are not the same.', true);
        busy(el, true);
        return api('changePin', o, a).then(function () { busy(el, false); toast('PIN saved'); S.boot.me.hasPin = true; viewAccount(); }).catch(function (x) { busy(el, false); toast(x.message, true); });
      }
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeSheet();
    if (e.key === 'Enter' && !S.boot) {
      var b = $('app').querySelector('.panel .btn[data-act]'); if (b && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); b.click(); }
    }
  });

  /* ---------------- shared with meetings.js ---------------- */
  window.LS = {
    S: S, api: api, esc: esc, initials: initials, toast: toast, busy: busy, setView: setView, failView: failView,
    openSheet: openSheet, closeSheet: closeSheet, I: I, has: has, loadAll: loadAll, centerName: centerName,
    route: route, sget: sget, sset: sset, phoneForWa: phoneForWa, appUrl: appUrl, progress: progress,
    views: {}, hiddenRoutes: [], homeTiles: null, navExtra: null, titles: TITLES, actions: ACTIONS,
    onInstallable: function () { redrawInstall(); }
  };
  window.addEventListener('appinstalled', function () { window.__installPrompt = null; redrawInstall(); });
  setTimeout(start, 0);
})();
