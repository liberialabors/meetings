/* LivingSeed: self-registration page (no sign-in). Works only while the meeting's link is open. */
(function () {
  'use strict';
  var API_URL = String((window.LS_CONFIG || {}).API_URL || '').trim();
  var q = new URLSearchParams(location.search), MID = q.get('m') || '', KEY = q.get('k') || '';
  var app = document.getElementById('app'), INFO = null, SENDING = false;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function frame(inner, tag) {
    app.innerHTML = '<div class="signin"><img class="logo" src="img/logo.webp" alt="LivingSeed"><h1>' + esc(INFO ? INFO.name : 'LivingSeed') + '</h1><p class="tag">' + esc(tag || 'Registration') + '</p><div class="panel">' + inner + '</div></div>';
  }
  function call(fn, args) {
    return fetch(API_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: fn, args: args }) })
      .catch(function () { throw new Error('No connection. Check your internet and try again.'); })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) { var e = new Error(j.error || 'Something went wrong.'); e.code = j.code; throw e; } return j.result; });
  }
  function chips(name, opts, multi) {
    return '<div class="chips" data-n="' + esc(name) + '"' + (multi ? '' : ' data-one="1"') + '>' + opts.map(function (o) { return '<button type="button" class="ch" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join('') + '</div>';
  }
  function input(id, label, type, opt, ph) {
    return '<label class="l" for="' + id + '">' + esc(label) + (opt ? ' <span class="opt">(if you have one)</span>' : '') + '</label><input id="' + id + '" type="' + (type || 'text') + '"' +
      (type === 'tel' ? ' inputmode="tel" autocomplete="tel"' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' maxlength="120">';
  }
  function form() {
    var qs = INFO.questions.map(function (x) {
      var lab = '<label class="l">' + esc(x.label) + (x.required ? '' : ' <span class="opt">(optional)</span>') + '</label>';
      if (x.type === 'choice' || x.type === 'multi') return '<div data-q="' + esc(x.id) + '">' + lab + chips('q', x.options, x.type === 'multi') + '</div>';
      if (x.type === 'yesno') return '<div data-q="' + esc(x.id) + '">' + lab + chips('q', ['Yes', 'No'], false) + '</div>';
      if (x.type === 'dropdown') return '<div data-q="' + esc(x.id) + '">' + lab + '<select><option value="">Choose…</option>' + x.options.map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select></div>';
      if (x.type === 'paragraph') return '<div data-q="' + esc(x.id) + '">' + lab + '<textarea rows="3" maxlength="2000"></textarea></div>';
      return '<div data-q="' + esc(x.id) + '">' + lab + '<input type="' + (x.type === 'date' ? 'date' : x.type === 'number' ? 'number' : 'text') + '" maxlength="200"></div>';
    }).join('');
    // 2.16: the meeting chooses which details it asks (older servers send nothing: everything, as before)
    var FS = INFO.fieldState || {}, on = function (k) { return FS[k] !== 'off'; }, opt = function (k) { return FS[k] === 'req' ? '' : ' <span class="opt">(optional)</span>'; };
    var phones = on('phone1') || on('phone2');
    var field = function (k, html) { return on(k) ? html : ''; };
    frame('<h2>Register yourself</h2><p class="sub" style="margin-top:4px">' + esc([INFO.startDate, INFO.endDate && INFO.endDate !== INFO.startDate ? 'to ' + INFO.endDate : ''].filter(Boolean).join(' ')) +
      '. A leader confirms you.</p>' +
      '<label class="l">Where will you attend?</label><select id="fCenter"><option value="">Choose…</option>' + INFO.venues.map(function (v) { return '<option value="' + esc(v.id) + '">' + esc(v.name + (v.location ? ' · ' + v.location : '')) + '</option>'; }).join('') + '</select>' + '<p class="help" id="fVc"></p>' +
      (INFO.titles.length && on('title') ? '<label class="l">Title' + opt('title') + '</label>' + chips('title', INFO.titles) : '') +
      input('fFirst', 'First name') + field('middle_name', input('fMiddle', 'Middle name', 'text', false)) +
      input('fLast', 'Last name') +
      '<label class="l">Gender</label>' + (INFO.audience === 'women' ? chips('gender', ['Female']).replace('class="ch"', 'class="ch on"') + '<p class="help">This meeting is for women only.</p>'
        : INFO.audience === 'men' ? chips('gender', ['Male']).replace('class="ch"', 'class="ch on"') + '<p class="help">This meeting is for men only.</p>' : chips('gender', ['Male', 'Female'])) +
      (phones ? '<div class="row2">' + field('phone1', '<div>' + input('fP1', 'Phone (Orange)', 'tel', false, '0777 123 456') + '</div>') + field('phone2', '<div>' + input('fP2', 'Phone (Lonestar)', 'tel', false, '0886 123 456') + '</div>') + '</div>' +
        '<p class="help">Give at least one phone number.</p>' : '') +
      field('dob', input('fDob', 'Date of birth', 'date')) +
      field('marital', '<label class="l">Marital status' + opt('marital') + '</label>' + chips('marital', ['Single', 'Married', 'Widowed', 'Divorced'])) +
      field('email', input('fEmail', 'Email', 'email', FS.email !== 'req')) + field('ph_code', input('fPh', 'PH Code', 'text', FS.ph_code !== 'req')) +
      field('church', input('fChurch', 'Church name and location')) + field('community', input('fComm', 'City, town or community')) +
      qs +
      '<div class="hp" aria-hidden="true"><label>Website<input id="fWeb" tabindex="-1" autocomplete="off"></label></div>' +
      '<p class="err" id="fErr" role="alert"></p>' +
      '<button class="btn wide" id="fSend" style="margin-top:14px">Send my registration</button>' +
      '<p class="help" style="margin-top:12px">Your details are used only for LivingSeed meetings and follow-up.</p>');
    app.addEventListener('click', function (e) {
      var b = e.target.closest('.ch'); if (!b) return;
      var g = b.parentElement;
      if (g.dataset.one) { var was = b.classList.contains('on'); g.querySelectorAll('.ch').forEach(function (x) { x.classList.remove('on'); }); if (!was) b.classList.add('on'); }
      else b.classList.toggle('on');
    });
    document.getElementById('fSend').onclick = send;
    // 2.17: the venue's contact numbers, once chosen
    document.getElementById('fCenter').addEventListener('change', function () {
      var v = INFO.venues.filter(function (x) { return x.id === this.value; }, this)[0], el = document.getElementById('fVc');
      el.textContent = v && v.contacts && v.contacts.length ? 'Questions? Call ' + v.contacts.join(' or ') : '';
    });
  }
  function picked(root, n) {
    var g = root.querySelector('.chips[data-n="' + n + '"]'); if (!g) return [];
    return Array.prototype.map.call(g.querySelectorAll('.ch.on'), function (b) { return b.dataset.v; });
  }
  function val(id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }
  function send() {
    if (SENDING) return;
    var err = document.getElementById('fErr'), btn = document.getElementById('fSend');
    var person = { first_name: val('fFirst'), middle_name: val('fMiddle'), last_name: val('fLast'), gender: picked(app, 'gender')[0] || '',
      phone1: val('fP1'), phone2: val('fP2'), dob: val('fDob'), marital: picked(app, 'marital')[0] || '', email: val('fEmail'), ph_code: val('fPh'),
      church: val('fChurch'), community: val('fComm') };
    var answers = {}, miss = [];
    app.querySelectorAll('[data-q]').forEach(function (d) {
      var id = d.dataset.q, qq = INFO.questions.filter(function (x) { return x.id === id; })[0];
      var v = d.querySelector('.chips') ? picked(d, 'q') : (d.querySelector('select,textarea,input') || { value: '' }).value.trim();
      if (qq.type === 'choice' || qq.type === 'yesno') v = v[0] || '';
      answers[id] = v;
      if (qq.required && (!v || (Array.isArray(v) && !v.length))) miss.push(qq.label);
    });
    if (!val('fCenter')) miss.unshift('Where you will attend');
    if (!person.first_name) miss.push('First name'); if (!person.last_name) miss.push('Last name');
    if (!person.gender) miss.push('Gender');
    var FS = INFO.fieldState || {};
    if ((FS.phone1 !== 'off' || FS.phone2 !== 'off') && !person.phone1 && !person.phone2) miss.push('A phone number');
    [['dob', 'Date of birth'], ['marital', 'Marital status'], ['email', 'Email'], ['ph_code', 'PH Code'], ['church', 'Church'], ['community', 'City, town or community'], ['middle_name', 'Middle name']]
      .forEach(function (x) { if (FS[x[0]] === 'req' && !person[x[0]]) miss.push(x[1]); });
    if (FS.title === 'req' && !picked(app, 'title')[0]) miss.push('Title');
    if (miss.length) { err.textContent = 'Please fill in: ' + miss.join(', ') + '.'; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    err.textContent = ''; SENDING = true; btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Sending…';
    call('selfRegSubmit', [MID, KEY, { venueId: val('fCenter'), title: picked(app, 'title')[0] || '', person: person, answers: answers, website: val('fWeb') }]).then(function () {
      var first = person.first_name;
      frame('<div class="done"><div class="big">✅</div><h2 style="margin-top:10px">Thank you, ' + esc(first) + '!</h2><p class="sub" style="margin-top:8px">Your registration was sent. A leader will confirm it. You do not need to send it again.</p>' +
        '<button class="btn ghost wide" style="margin-top:16px" id="again">Register someone else</button></div>', 'Registration sent');
      document.getElementById('again').onclick = function () { location.reload(); };
    }).catch(function (e) {
      SENDING = false; btn.disabled = false; btn.textContent = 'Send my registration';
      err.textContent = e.message; err.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }
  if (!API_URL || !MID || !KEY) { frame('<p>This registration link is not complete. Ask the meeting organisers for the right link.</p>'); return; }
  call('selfRegInfo', [MID, KEY]).then(function (r) { INFO = r; form(); }).catch(function (e) {
    frame('<p class="' + (e.code === 'CLOSED' ? '' : 'err') + '">' + esc(e.message) + '</p>' + (e.code === 'CLOSED' ? '' : '<button class="btn wide" style="margin-top:14px" onclick="location.reload()">Try again</button>'), 'Registration');
  });
})();
