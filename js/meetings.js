/* LivingSeed Meetings — screens for phases 3–5: meetings, check-in, people, duplicates, import, decision types, reports */
(function () {
  'use strict';
  var L = window.LS, S = L.S, api = L.api, esc = L.esc, I = L.I, has = L.has, toast = L.toast, busy = L.busy;
  var $ = function (id) { return document.getElementById(id); };
  var M = { idx: null, idxAt: 0, series: null, centers: null, meetings: null };
  var XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  var STATUS = { draft: ['Draft', 'a'], open: ['Open', 'g'], closed: ['Closed', ''] };

  /* ================= navigation hooks ================= */
  L.navExtra = function (b) {
    var out = [];
    if (b.can.meetings) out.push({ r: 'meetings', l: 'Meetings', i: I.meetings });
    if (b.can.people) out.push({ r: 'people', l: 'People', i: I.user });
    if (b.can.reports) out.push({ r: 'reports', l: 'Reports', i: I.chart });
    return out;
  };
  L.hiddenRoutes = ['meeting', 'checkin', 'person', 'import', 'duplicates', 'dectypes', 'pending', 'zoom', 'zoomall', 'types', 'outreachrep', 'center'];
  L.titles.zoom = 'Zoom links'; L.titles.zoomall = 'All links'; L.titles.types = 'Meeting types'; L.titles.outreachrep = 'Outreach report';
  ['meetings', 'meeting', 'checkin', 'people', 'person', 'reports', 'import', 'duplicates', 'dectypes'].forEach(function (k) {
    L.titles[k] = { meetings: 'Meetings', meeting: 'Meeting', checkin: 'Registration desk', people: 'People', person: 'Person', reports: 'Reports',
      import: 'Import an old meeting', duplicates: 'Possible duplicates', dectypes: 'Decision types' }[k];
  });
  /** Home tiles, keyed so the Home screen can put daily work first and setup last. */
  L.homeTiles = function (b, tile) {
    var t = [];
    if (b.can.meetings) t.push(['meetings', tile('#/meetings', I.meetings, 'Meetings', has('meetings.edit') ? 'Create, open, close · register people' : 'Open meetings · register people')]);
    if (b.can.people) t.push(['people', tile('#/people', I.user, 'People', 'Everyone who ever attended')]);
    if (b.can.reports) t.push(['reports', tile('#/reports', I.chart, 'Reports', 'By center, gender, decision')]);
    if (has('reg.merge')) t.push(['duplicates', tile('#/duplicates', I.merge, 'Duplicates', 'Merge the same person')]);
    if (b.can.import) t.push(['import', tile('#/import', I.upload, 'Import', 'Old MLR, SAYCO and other lists')]);
    if (b.can.decisionTypes) t.push(['dectypes', tile('#/dectypes', I.check, 'Decision types', b.me.national ? 'National list and center types' : 'Your center\'s types')]);
    return t;
  };
  var A = L.actions;
  [['SERIES_ADD', 'Added a meeting type'], ['VENUE_ADD', 'Added a center'], ['VENUE_REMOVE', 'Removed a center'], ['SERIES_EDIT', 'Changed a meeting type'], ['VENUE_EDIT', 'Filled in center details'], ['MEETING_ADD', 'Created a meeting'], ['MEETING_EDIT', 'Changed a meeting'],
    ['MEETING_OPEN', 'Opened a meeting'], ['MEETING_CLOSED', 'Closed a meeting'], ['MEETING_DRAFT', 'Set a meeting back to draft'], ['PERSON_ADD', 'Added a new person'],
    ['PERSON_EDIT', 'Changed a person'], ['REG_ADD', 'Registered'], ['REG_EDIT', 'Changed a registration'], ['REG_UNDO', 'Undid a registration'],
    ['DECTYPE_ADD', 'Added a decision type'], ['DECTYPE_EDIT', 'Changed a decision type'], ['DUP_FLAG', 'Flagged a duplicate'], ['DUP_DIFFERENT', 'Marked as different people'],
    ['MERGE', 'Merged two people'], ['UNMERGE', 'Undid a merge'], ['IMPORT', 'Imported a meeting'], ['EXPORT', 'Downloaded Excel'], ['DEMO_ADD', 'Added demo data'], ['DEMO_REMOVE', 'Removed demo data'], ['REC_OPEN', 'Opened a Zoom recording'], ['PRACTICE_ADD', 'Started the practice meeting'], ['PRACTICE_REMOVE', 'Removed the practice meeting']].forEach(function (x) { A[x[0]] = x[1]; });

  /* ================= shared helpers ================= */
  function setTitle(t, sub) { var h = $('topTitle'); if (h) h.textContent = t; var s = $('topSub'); if (s && sub != null) s.textContent = sub; }
  function view(h) { L.setView(h); }
  function loading(msg) { view('<div class="hint"><span class="spin dark"></span> ' + esc(msg || 'Loading…') + '</div>'); }
  function fail(e) { L.failView(e); }
  function normPhone(s) {
    var raw = String(s || '').replace(/[\s\-().]/g, ''); if (!raw) return '';
    var intl = raw.charAt(0) === '+' || /^00/.test(raw), d = raw.replace(/\D/g, '');
    if (/^00/.test(raw)) d = d.slice(2);
    if (d.indexOf('231') === 0 && (intl || d.length >= 11)) { var r = d.slice(3).replace(/^0/, ''); return r.length === 9 ? '0' + r : ''; }
    if (intl) return d.length >= 8 && d.length <= 15 ? '+' + d : '';
    if (d.length === 9) d = '0' + d;
    return /^0\d{9}$/.test(d) ? d : '';
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function fullName(p) { return [p.first_name, p.middle_name, p.last_name].filter(Boolean).join(' '); }
  function wa(p) { return 'https://wa.me/' + L.phoneForWa(p); }
  function contactLinks(p) {
    return [p.phone1, p.phone2].filter(Boolean).map(function (ph) {
      return '<a class="pill g" href="tel:' + esc(ph) + '">📞 ' + esc(ph) + '</a> <a class="pill" target="_blank" rel="noopener" href="' + esc(wa(ph)) + '">WhatsApp</a>';
    }).join(' ');
  }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = XLSX_URL; s.onload = function () { ok(window.XLSX); };
      s.onerror = function () { no(new Error('The Excel tool could not load. Check your internet.')); }; document.head.appendChild(s);
    });
  }
  L.downloadXlsx = function (n, h, r) { return downloadXlsx(n, h, r); };
  function downloadXlsx(name, head, rows) {
    return loadXlsx().then(function (X) {
      var ws = X.utils.aoa_to_sheet([head].concat(rows));
      ws['!cols'] = head.map(function (h) { return { wch: Math.min(40, Math.max(10, String(h).length + 2)) }; });
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Data');
      X.writeFile(wb, String(name).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, ' ') + '.xlsx');
    });
  }
  function loadBasics() {
    var calls = [];
    if (!M.series) calls.push(api('seriesList').then(function (r) { M.series = r; }));
    if (!S.cache.centers) calls.push(L.loadAll(['centers']));
    return Promise.all(calls);
  }
  function centerName(id) { return L.centerName(id); }
  function loadIndex(force, prac) {
    if (M.idx && !force && !!M.idxPrac === !!prac && Date.now() - M.idxAt < 60000) return Promise.resolve(M.idx);
    return api('peopleIndex', prac ? 'practice' : '').then(function (r) {
      M.idxPrac = !!prac;
      var cols = r.cols;
      r.people = r.rows.map(function (row) { var o = {}; cols.forEach(function (c, i) { o[c] = row[i]; }); o.meetingIds = o.meetings ? o.meetings.split(',') : []; o.hay = ''; return o; });
      r.people.forEach(prepPerson);
      M.idx = r; M.idxAt = Date.now();
      if (!prac) try { L.sset('ls_idx', JSON.stringify({ at: Date.now(), cols: r.cols, rows: r.rows, meetings: r.meetings, titles: r.titles, fields: r.fields })); } catch (e) {}
      return r;
    });
  }
  function prepPerson(o) {
    o.name = fullName(o);
    o.hay = norm([o.first_name, o.middle_name, o.last_name, o.email, o.ph_code].join(' ')) + ' ' + [o.phone1, o.phone2].map(normPhone).join(' ') + ' ' + [o.phone1, o.phone2].join(' ').replace(/\D/g, ' ');
  }
  function searchPeople(list, q) {
    q = norm(q); if (q.length < 2) return [];
    var words = q.split(' '), digits = q.replace(/\D/g, '');
    var ph = digits.length >= 4 ? (normPhone(digits) || digits.replace(/^231/, '0')) : '';
    return list.filter(function (p) { return words.every(function (w) { return p.hay.indexOf(w) >= 0; }) || (ph && p.hay.indexOf(ph) >= 0); })
      .sort(function (a, b) { return (norm(b.first_name).indexOf(words[0]) === 0) - (norm(a.first_name).indexOf(words[0]) === 0) || a.name.localeCompare(b.name); }).slice(0, 60);
  }
  /** Same idea as the server: strong = PH Code / phone / email; name = same first + last name. */
  function localMatches(f, list, skipId) {
    var phones = [f.phone1, f.phone2].map(normPhone).filter(Boolean), em = String(f.email || '').trim().toLowerCase(), ph = String(f.ph_code || '').trim().toUpperCase();
    var nk = norm(f.first_name) + '|' + norm(f.last_name), tk = norm(f.first_name + ' ' + f.last_name).split(' ').sort().join('|');
    var strong = [], name = [];
    list.forEach(function (p) {
      if (p.id === skipId) return;
      var why = [];
      if (ph && String(p.ph_code || '').toUpperCase() === ph) why.push('PH Code');
      if (phones.length && [p.phone1, p.phone2].map(normPhone).some(function (x) { return x && phones.indexOf(x) >= 0; })) why.push('phone');
      if (em && String(p.email || '').toLowerCase() === em) why.push('email');
      if (why.length) return strong.push({ p: p, why: why });
      if (norm(f.first_name) && norm(f.last_name) && (norm(p.first_name) + '|' + norm(p.last_name) === nk || norm(p.first_name + ' ' + p.last_name).split(' ').sort().join('|') === tk)) name.push({ p: p, why: ['name'] });
    });
    return { strong: strong.slice(0, 5), name: name.slice(0, 5) };
  }
  function chips(meetingIds) {
    if (!M.idx) return '';
    return meetingIds.slice(-4).map(function (id) { return '<span class="pill">' + esc(M.idx.meetings[id] || '') + ' ✓</span>'; }).join(' ');
  }

  /* ---------- 2.15: the practice meeting (training) ---------- */
  function isPrac(id) { return String(id || '').indexOf('PRAC-') === 0; }
  function pracBar(id) {
    return isPrac(id) ? '<div class="state warn prac-bar"><b>Practice: not counted.</b> Made-up people, for training. Nothing here reaches reports, People or Excel, and it is all removed when practice ends.</div>' : '';
  }
  function pracCard(ms, open) {
    var can = S.boot.practiceCan, any = ms.some(function (m) { return m.practice; });
    if (open && !can) return '<a class="card prac-card" href="#/meeting/' + esc(open.id) + '"><b>Practice meeting is open</b><p class="sub">For training: register made-up people at your center. Nothing is counted.</p></a>';
    if (!can) return '';
    if (!any) return '';   // 2.15.1: nothing at the top when no practice is running; a small link sits under the list
    return '<div class="card prac-card"><b>Practice meeting is on</b><p class="sub">Registrars and leaders can practise now. Remove it when the training is over.</p>' +
      '<div class="acts">' + (open ? '<a class="btn soft" href="#/meeting/' + esc(open.id) + '">Open practice meeting</a>' : '') + '<button class="btn danger" data-act="pracRemove">Remove practice</button></div></div>';
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act=pracStart],[data-act=pracRemove],[data-act=pracInfo]'); if (!el) return;
    if (el.dataset.act === 'pracInfo') {
      L.openSheet('Practice meeting', '<p class="sub" style="margin-top:12px">For training registrars and leaders. It adds about 190 made-up people (some on the list twice on purpose) and an open practice meeting with a practice center for each center (and for each field that has no center yet).</p>' +
        '<p class="sub" style="margin-top:8px">Registrars sign in as usual and practise registering people. Everyone sees a yellow “Practice: not counted” bar while it runs. Nothing reaches reports, People or Excel, and one tap removes it all.</p>',
        '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" data-act="pracStart">Start practice</button>');
      return;
    }
    if (el.dataset.act === 'pracStart') {
      busy(el, true, 'Making the practice meeting…');
      return api('practiceStart').then(function (r) { if (L.closeSheet) L.closeSheet(); toast('Practice ready: ' + r.people + ' made-up people, ' + r.venues + ' centers'); M.meetings = null; location.hash = '#/meeting/' + r.meetingId; L.route(); })
        .catch(function (x) { busy(el, false); toast(x.message, true); });
    }
    if (!confirm('Remove the practice meeting? All practice people and registrations go. Real data is not touched.')) return;
    busy(el, true, 'Removing…');
    api('practiceRemove').then(function () { toast('Practice removed'); M.meetings = null; M.idx = null; location.hash = '#/meetings'; L.route(); })
      .catch(function (x) { busy(el, false); toast(x.message, true); });
  });

  /* --------- form pieces --------- */
  function fieldHTML(f, v, pfx) {
    var id = pfx + f.k, val = v == null ? '' : v;
    var lab = '<label class="l" for="' + id + '">' + esc(f.l) + (f.req ? ' <span style="color:var(--red)">*</span>' : '') + '</label>';
    if (f.t === 'choice' && f.o) {
      return '<div class="fld" data-k="' + f.k + '">' + lab + '<div class="chips" data-one="1">' + f.o.map(function (o) {
        return '<button type="button" class="ch' + (o === val ? ' on' : '') + '" data-act="chip" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join('') + '</div></div>';
    }
    var type = f.t === 'date' ? 'date' : f.t === 'email' ? 'email' : f.t === 'phone' ? 'tel' : 'text';
    return '<div class="fld" data-k="' + f.k + '">' + lab + '<input id="' + id + '" type="' + type + '" value="' + esc(val) + '"' + (f.t === 'phone' ? ' inputmode="tel" placeholder="0777 123 456"' : '') + (f.t === 'text' && /name/.test(f.k) ? ' autocapitalize="words"' : '') + '></div>';
  }
  var FIELDS = [['title', 'Title'], ['first_name', 'First name'], ['middle_name', 'Middle name'], ['last_name', 'Last name'], ['gender', 'Gender'], ['dob', 'Date of birth'], ['marital', 'Marital status'],
    ['phone1', 'Phone (Orange)'], ['phone2', 'Phone (Lonestar)'], ['email', 'Email'], ['ph_code', 'PH Code'], ['church', 'Church name and location'], ['community', 'City, town or community']];
  var LOCKED = ['first_name', 'last_name', 'gender'];
  var PF_DEF = [{ k: 'first_name', l: 'First name', t: 'text' }, { k: 'middle_name', l: 'Middle name', t: 'text' }, { k: 'last_name', l: 'Last name', t: 'text' }, { k: 'gender', l: 'Gender', t: 'choice', o: ['Male', 'Female'] },
    { k: 'dob', l: 'Date of birth', t: 'date' }, { k: 'marital', l: 'Marital status', t: 'choice', o: ['Single', 'Married', 'Widowed', 'Divorced'] }, { k: 'phone1', l: 'Phone (Orange)', t: 'phone' }, { k: 'phone2', l: 'Phone (Lonestar)', t: 'phone' },
    { k: 'email', l: 'Email', t: 'email' }, { k: 'ph_code', l: 'PH Code', t: 'text' }, { k: 'church', l: 'Church name and location', t: 'text' }, { k: 'community', l: 'City, town or community', t: 'text' }];
  var QT = [['text', 'Short answer'], ['paragraph', 'Paragraph'], ['choice', 'One choice'], ['dropdown', 'Dropdown'], ['multi', 'Several choices'], ['yesno', 'Yes / No'], ['date', 'Date'], ['number', 'Number']];
  var QCH = ['choice', 'dropdown', 'multi', 'yesno'];
  function questionHTML(q, v, dis) {
    var lab = '<label class="l">' + esc(q.label) + (q.required ? ' <span style="color:var(--red)">*</span>' : '') + '</label>', d = dis ? ' disabled' : '';
    var opts = q.type === 'yesno' ? ['Yes', 'No'] : (q.options || []);
    if (q.type === 'choice' || q.type === 'multi' || q.type === 'yesno') {
      var sel = [].concat(v || []);
      return '<div class="fld" data-q="' + q.id + '">' + lab + '<div class="chips"' + (q.type !== 'multi' ? ' data-one="1"' : '') + '>' + opts.map(function (o) {
        return '<button type="button" class="ch' + (sel.indexOf(o) >= 0 ? ' on' : '') + '" data-act="chip" data-v="' + esc(o) + '"' + d + '>' + esc(o) + '</button>'; }).join('') + '</div></div>';
    }
    if (q.type === 'dropdown') {
      var cur = String(v || ''), list = opts.slice(); if (cur && list.indexOf(cur) < 0) list.push(cur);
      return '<div class="fld" data-q="' + q.id + '">' + lab + '<select' + d + '><option value="">Choose…</option>' + list.map(function (o) { return '<option' + (o === cur ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></div>';
    }
    if (q.type === 'paragraph') return '<div class="fld" data-q="' + q.id + '">' + lab + '<textarea rows="3" maxlength="2000"' + d + '>' + esc(v || '') + '</textarea></div>';
    return '<div class="fld" data-q="' + q.id + '">' + lab + '<input type="' + (q.type === 'date' ? 'date' : q.type === 'number' ? 'number' : 'text') + '" value="' + esc(v || '') + '"' + d + '></div>';
  }
  /** The standard details this meeting asks, with required set by the meeting (2.16). Older servers: all, as before. */
  function meetingFields(meeting, all) {
    var st = meeting && meeting.fieldState;
    return (all || []).filter(function (f) { return f.k !== 'title' && (!st || st[f.k] !== 'off'); })
      .map(function (f) { var c = {}; for (var k in f) c[k] = f[k]; if (st) c.req = st[f.k] === 'req' ? 1 : 0; return c; });
  }
  function titleAsked(meeting) { return !(meeting && meeting.fieldState && meeting.fieldState.title === 'off'); }
  function readFields(root) {
    var out = {};
    root.querySelectorAll('.fld[data-k]').forEach(function (el) {
      var k = el.dataset.k, c = el.querySelector('.chips');
      out[k] = c ? ((c.querySelector('.ch.on') || {}).dataset || {}).v || '' : el.querySelector('input').value.trim();
    });
    return out;
  }
  function readAnswers(root) {
    var out = {};
    root.querySelectorAll('.fld[data-q]').forEach(function (el) {
      var c = el.querySelector('.chips');
      if (c) { var on = Array.prototype.map.call(c.querySelectorAll('.ch.on'), function (b) { return b.dataset.v; }); out[el.dataset.q] = c.dataset.one ? (on[0] || '') : on; }
      else out[el.dataset.q] = (el.querySelector('select,textarea,input') || { value: '' }).value.trim();
    });
    return out;
  }
  function markMissing(root, fields, questions) {
    var miss = [];
    var f = readFields(root), a = readAnswers(root);
    (fields || []).forEach(function (x) { if (x.req && !f[x.k]) miss.push(x.l); });
    (questions || []).forEach(function (q) { var v = a[q.id]; if (q.required && (!v || (Array.isArray(v) && !v.length))) miss.push(q.label); });
    return miss;
  }

  /* ================= meetings list ================= */
  L.views.meetings = function () {
    loading('Loading meetings…');
    L.fresh('meetings', function () { return Promise.all([api('meetingsList'), loadBasics(), loadCats().catch(function () {})]).then(function (r) { return r[0]; }); }, function (ms) {
      M.meetings = ms;
      var real = ms.filter(function (m) { return !m.practice; }), prOpen = ms.filter(function (m) { return m.practice && m.status === 'open'; })[0];
      view('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><div style="flex:1"><h2>Meetings</h2><p class="sub">' + real.length + ' meeting' + (real.length === 1 ? '' : 's') + '</p></div>' +
        (has('reg.import') ? '<a class="btn ghost" href="#/import">' + I.upload + 'Import</a>' : '') +
        (canOutreach() && !isNatEdit() ? '<button class="btn soft" data-act="outreachNew">' + I.plus + 'New outreach</button>' : '') +
        (canCreateAny() && (isNatEdit() || (M.series || []).some(function (t) { return t.canCreate && t.kind !== 'outreach'; })) ? '<button class="btn" data-act="newMeeting">' + I.plus + 'New meeting</button>' : '') + '</div>' +
        pracCard(ms, prOpen) + comingUpHTML(ms) +
        findBox('#mList', 'Find a meeting', real.length) +
        '<div class="list" id="mList">' + (real.length ? real.map(function (m) {
          var st = STATUS[m.status] || ['', ''];
          return '<a class="item" style="text-decoration:none;color:inherit" href="#/meeting/' + esc(m.id) + '"><div class="av">' + I.meetings.replace('<svg', '<svg width="22" height="22"') + '</div><div class="t"><div class="n">' + esc(m.short) + '</div>' +
            '<div class="m">' + esc([m.outreach ? 'Outreach · ' + m.outreach : '', m.startDate, (m.venues && m.venues.length ? m.venues : m.centers.map(centerName)).join(', ')].filter(Boolean).join(' · ')) + '</div></div>' +
            '<div style="text-align:right"><span class="pill ' + st[1] + '">' + st[0] + '</span><div class="sub" style="font-size:12px;margin-top:4px">' + (m.countOnly ? 'numbers only' : m.registered + ' registered') + '</div></div></a>';
        }).join('') : '<div class="hint">' + (has('meetings.edit') ? 'No meetings yet. Create MLR 2026, or import an old meeting.' : 'No open meetings at your center.') + '</div>') + '</div>' +
        (S.boot.practiceCan && !ms.some(function (m) { return m.practice; }) ? '<div class="prac-link"><button class="linkbtn" data-act="pracInfo">Practice meeting (for training)</button></div>' : ''));
    });
  };

  /* 2.17: a search box over a long list (meetings, meeting types, coming up, zones and fields, registrars) */
  function findBox(target, ph, n, min) {
    if (n < (min || 7)) return '';
    return '<div class="findbox"><span class="sic">' + I.search + '</span><input type="search" data-t="' + esc(target) + '" placeholder="' + esc(ph) + '" aria-label="' + esc(ph) + '"></div>';
  }
  document.addEventListener('input', function (e) {
    var inp = e.target; if (!inp.closest || !inp.closest('.findbox')) return;
    var box = document.querySelector(inp.dataset.t); if (!box) return;
    var q = inp.value.toLowerCase().replace(/\s+/g, ' ').trim(), shown = 0;
    box.classList.toggle('searching', !!q);
    Array.prototype.forEach.call(box.querySelectorAll('.item, .cu-row, .ch, .ra-row'), function (el) {
      var hit = !q || el.textContent.toLowerCase().indexOf(q) >= 0 || (el.classList.contains('ch') && el.classList.contains('on'));
      el.style.display = hit ? '' : 'none'; if (hit) shown++;
    });
    var nm = box.querySelector('.find-none');
    if (!shown && !nm) { nm = document.createElement('p'); nm.className = 'sub find-none'; nm.style.padding = '10px 4px'; box.appendChild(nm); }
    if (nm) { nm.textContent = shown ? '' : 'Nothing matches “' + inp.value + '”.'; nm.style.display = shown ? 'none' : ''; }
  });

  /* ================= 2.17: meeting types · coming up ================= */
  var FREQ_L = { yearly: 'Once a year', few: 'A few times a year', monthly: 'Monthly', asneeded: 'As needed' };
  var WEEKS = [['1', '1st'], ['2', '2nd'], ['3', '3rd'], ['4', '4th'], ['L', 'Last']];
  var WDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function isNatEdit() { return !!(S.boot.me.national && has('meetings.edit')); }
  function isAreaLeader() { return (S.boot.me.areas || []).length > 0; }
  function canOutreach() { return isNatEdit() || (isAreaLeader() && S.boot.localMeetings !== false); }
  function loadCats() { return M.cats ? Promise.resolve(M.cats) : api('outreachCats').then(function (c) { M.cats = c; return c; }); }
  function canCreateAny() { return has('meetings.edit') || (S.boot.createTypes || []).length > 0; }
  function dayLabel(d) { var m = String(d || '').split('-'); if (m.length !== 2) return ''; var w = WEEKS.filter(function (x) { return x[0] === m[0]; })[0]; return w ? (w[1] === 'Last' ? 'last' : w[1]) + ' ' + WDAYS[Number(m[1])] : ''; }
  function ymd(dt) { return dt.getUTCFullYear() + '-' + ('0' + (dt.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + dt.getUTCDate()).slice(-2); }
  /** The date of e.g. the 1st Saturday (week '1', weekday 6) of a month (month 0-11). */
  function nthDay(y, mo, d) {
    var p = String(d || '').split('-'), wk = p[0], wd = Number(p[1]);
    if (wk === 'L') { var last = new Date(Date.UTC(y, mo + 1, 0)); while (last.getUTCDay() !== wd) last.setUTCDate(last.getUTCDate() - 1); return last; }
    var x = new Date(Date.UTC(y, mo, 1)); while (x.getUTCDay() !== wd) x.setUTCDate(x.getUTCDate() + 1);
    x.setUTCDate(x.getUTCDate() + 7 * (Number(wk) - 1)); return x;
  }
  /** What comes next for a type: {due, name, year, startDate, label}. */
  function nextOf(t, ms) {
    var mine = ms.filter(function (m) { return m.seriesId === t.id && !m.demo && !m.practice; })
      .sort(function (a, b) { return (b.startDate || b.year || '').localeCompare(a.startDate || a.year || ''); });
    var last = mine[0], today = todayStr();
    if (t.freq === 'yearly') {
      var maxY = mine.reduce(function (a, m) { return Math.max(a, Number(m.year) || Number(String(m.startDate).slice(0, 4)) || 0); }, 0);
      var y = maxY ? maxY + 1 : Number(today.slice(0, 4));
      var mo = last && last.startDate ? Number(last.startDate.slice(5, 7)) - 1 : -1;
      var sd = mo >= 0 ? y + '-' + last.startDate.slice(5) : '';
      return { due: true, name: t.name + ' ' + y, year: String(y), startDate: sd, label: 'Once a year' + (mo >= 0 ? ' · usually ' + MONTHS[mo] : '') };
    }
    if (t.freq === 'monthly') {
      var base = last && last.startDate ? new Date(Date.UTC(+last.startDate.slice(0, 4), +last.startDate.slice(5, 7), 1)) : new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, 1));
      var dt = t.day ? nthDay(base.getUTCFullYear(), base.getUTCMonth(), t.day) : base;
      if (!last && ymd(dt) < today) { base.setUTCMonth(base.getUTCMonth() + 1); dt = t.day ? nthDay(base.getUTCFullYear(), base.getUTCMonth(), t.day) : base; }
      var ds = ymd(dt);
      return { due: true, name: t.name + ' · ' + MONTHS[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear(), year: ds.slice(0, 4), startDate: t.day ? ds : '',
        label: 'Monthly' + (t.day ? ' · ' + dayLabel(t.day) + ' · ' + WDAYS[dt.getUTCDay()].slice(0, 3) + ' ' + dt.getUTCDate() + ' ' + MONTHS[dt.getUTCMonth()] : '') };
    }
    return { due: false, name: '', year: today.slice(0, 4), startDate: '', label: FREQ_L[t.freq] || '' };
  }
  function addDays(d, n) { if (!d || !n) return d; var x = new Date(d + 'T00:00:00Z'); if (isNaN(x)) return d; x.setUTCDate(x.getUTCDate() + n); return ymd(x); }
  function catLabel(id) { var c = (M.cats || []).filter(function (x) { return x.id === id; })[0]; return c ? c.name : ''; }
  function comingUpHTML(ms) {
    if (!canCreateAny() || !M.series) return '';
    var types = M.series.filter(function (t) { return t.canCreate && t.status !== 'off'; });
    if (!types.length) return '';
    var due = [], when = [];
    types.forEach(function (t) {
      var n = nextOf(t, ms);
      if (n.due) due.push([t, n]); else when.push([t, n]);
    });
    var row = function (x) {
      var t = x[0], n = x[1];
      return '<div class="cu-row"><span class="cu-ic">' + I.meetings + '</span><div class="cu-t"><b>' + esc(n.name || t.name) + '</b><span>' + esc((t.kind === 'outreach' ? 'Outreach' + (catLabel(t.category) ? ' · ' + catLabel(t.category) : '') + ' · ' : '') + n.label) + '</span></div>' +
        '<button class="btn soft mini" data-act="typeCreate" data-id="' + esc(t.id) + '">Create</button></div>';
    };
    return '<div class="card cu-card" id="cuCard" style="margin-top:12px">' + findBox('#cuCard', 'Find in coming up', due.length + when.length) +
      (due.length ? '<div class="rhead"><b>Coming up</b>' + (canOutreach() ? '<a class="linkbtn" href="#/types">' + (isNatEdit() ? 'Meeting types' : 'My outreaches') + '</a>' : '') + '</div>' + due.map(row).join('') : '') +
      (when.length ? '<div class="rhead" style="margin-top:' + (due.length ? 12 : 0) + 'px"><b>Create when needed</b>' + (!due.length && canOutreach() ? '<a class="linkbtn" href="#/types">' + (isNatEdit() ? 'Meeting types' : 'My outreaches') + '</a>' : '') + '</div>' + when.map(row).join('') : '') + '</div>';
  }
  function typeCreate(id) {
    return Promise.all([loadBasics(), M.meetings ? null : api('meetingsList').then(function (r) { M.meetings = r; })]).then(function () {
      var t = (M.series || []).filter(function (x) { return x.id === id; })[0]; if (!t) return;
      var n = nextOf(t, M.meetings || []), u = t.usual || null;
      var pre = { seriesId: t.id, typeName: t.name, year: n.year, name: n.name || '', startDate: n.startDate, endDate: n.startDate && u ? addDays(n.startDate, u.days) : n.startDate,
        venues: u ? u.venues.map(function (v) { return { name: v.name, centerId: v.centerId, fieldId: v.fieldId || '', location: v.location, contact1: v.contact1, contact2: v.contact2 }; }) : null,
        decisionsOn: u ? u.decisionsOn : false, venueAreas: u ? u.venueAreas : [], copyFromId: u ? u.meetingId : '', copyName: u ? u.name : '', teamFromId: u ? u.meetingId : '', zoom: u ? u.zoom : null };
      meetingEditor(null, pre);
    }).catch(function (e) { toast(e.message, true); });
  }
  /** 2.21: who takes part, in words: "all fields", "all fields except Gbarnga", or the names. */
  function vaSummary(list) {
    list = (list || []).map(String); if (!list.length) return '';
    if (list.indexOf('ALL') >= 0) return 'all fields';
    var ar = (L.geo().areas || []).filter(function (a) { return a.status !== 'off'; });
    var kids = function (id) { return ar.filter(function (a) { return a.parentId === id; }); };
    var leaves = function (id) { var k = kids(id); return k.length ? [].concat.apply([], k.map(function (x) { return leaves(x.id); })) : [id]; };
    var on = [].concat.apply([], list.map(leaves)), all = ar.filter(function (a) { return !kids(a.id).length; }).map(function (a) { return a.id; });
    var off = all.filter(function (x) { return on.indexOf(x) < 0; });
    var nm = function (id) { return (ar.filter(function (a) { return a.id === id; })[0] || {}).name || ''; };
    if (off.length && off.length <= 3 && off.length < on.length) return 'all fields except ' + off.map(nm).filter(Boolean).join(', ');
    return list.map(nm).filter(Boolean).join(', ');
  }
  function hostMessage(m) {
    var url = L.appUrl() + '#/meeting/' + m.id;
    var who = vaSummary(m.venueAreas) ? [vaSummary(m.venueAreas)] : [];
    var cs = (m.venues || []).map(function (v) { return v.name + (v.field ? ' (' + v.field + ')' : ''); }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    return '*LivingSeed · ' + m.name + '*\n' + m.name + ' has been created' + (m.startDate ? ' for ' + m.startDate : '') + '.\n' +
      (who.length ? 'Taking part: ' + who.join(', ') + '.\nField leaders: open LivingSeed › Meetings › ' + m.name + ', add your center(s) with two contact numbers, then choose and confirm the team of each center.\n'
        : 'Centers: ' + cs.join(', ') + '.\nCenter leaders: open LivingSeed › Meetings › ' + m.name + ', check the details and two contact numbers, then confirm your team.\n') + url;
  }
  function hostShare(m) {
    var msg = hostMessage(m);
    L.openSheet('Tell the fields', '<p class="sub" style="margin-top:12px">Their leaders also see a notice on their Home screen. Send this to their WhatsApp group too:</p>' +
      '<textarea id="hsMsg" rows="8" style="margin-top:10px;font-size:14px">' + esc(msg) + '</textarea>' +
      '<div class="share-row"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=' + esc(encodeURIComponent(msg)) + '">WhatsApp</a><button class="btn soft" data-act="zoomCopy" data-v="' + esc(msg) + '" data-t="Message copied">Copy</button></div>',
      '<button class="btn soft" data-act="closeSheet">Done</button>');
  }
  /** 2.20: add a center to a meeting (a new one, or one the field had before: "Use again"), or change a center's details. */
  function venueSheet(m, v) {
    var isNew = !v.id, vfs = isNew ? (m.venueFields || []) : [], again = isNew ? (m.centerChoices || []) : [];
    var canRemove = !isNew && (m.canManage || (Array.isArray(m.venueCenters) && m.venueCenters.indexOf(v.centerId) >= 0));
    L.openSheet(isNew ? 'Add a center' : v.name, '<p class="sub" style="margin-top:12px">' + esc(m.name) + (isNew ? '' : v.field ? ' · ' + esc(v.field) + ' field' : '') + '</p>' +
      (again.length ? '<p class="l">Use again</p><p class="help" style="margin-top:0">Centers your field had before: one tap brings back the place, the contacts and last time\'s team (you confirm it).</p>' +
        findBox('#vdAgain', 'Find a center', again.length, 8) + '<div class="list" id="vdAgain">' + again.map(function (c) {
          return '<button class="item" data-act="venueAgain" data-id="' + esc(c.id) + '"><div class="t"><div class="n">' + esc(c.name) + '</div><div class="m">' +
            esc([c.field, c.location, c.lastMeeting ? 'last: ' + c.lastMeeting : '', c.team ? c.team + ' on the team' : ''].filter(Boolean).join(' · ')) + '</div></div><span class="pill g">Use again</span></button>';
        }).join('') + '</div><p class="l" style="margin-top:16px">Or a new center</p>' : '') +
      (isNew && vfs.length > 1 ? '<label class="l" for="vdField">Field</label><select id="vdField">' + vfs.map(function (f) { return '<option value="' + esc(f.id) + '">' + esc(f.name) + '</option>'; }).join('') + '</select>' : '') +
      '<label class="l" for="vdName">Center name</label><input id="vdName" value="' + esc(v.name) + '" placeholder="e.g. Women\'s Center, Duazon">' +
      '<label class="l" for="vdLoc">Place or address</label><input id="vdLoc" value="' + esc(v.location || '') + '" placeholder="e.g. Bethel AME Church, Sinkor">' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><div style="flex:1;min-width:150px"><label class="l" for="vdC1">Contact number 1</label><input id="vdC1" inputmode="tel" value="' + esc(v.contact1 || '') + '" placeholder="0777 123 456"></div>' +
      '<div style="flex:1;min-width:150px"><label class="l" for="vdC2">Contact number 2</label><input id="vdC2" inputmode="tel" value="' + esc(v.contact2 || '') + '" placeholder="0886 123 456"></div></div>' +
      '<p class="help">These show on the meeting page, in the center\'s Zoom message and on the self-registration page.' + (isNew ? ' Next, choose and confirm the team of this center.' : '') + '</p>',
      (canRemove ? '<button class="btn danger" data-act="venueRemove" data-id="' + esc(v.id) + '">Remove</button>' : '<button class="btn ghost" data-act="closeSheet">Cancel</button>') + '<button class="btn" id="vdSave">' + (isNew ? 'Add center' : 'Save') + '</button>');
    var done = function (msg) {
      if (isNew) S.boot.venueTodo = (S.boot.venueTodo || []).filter(function (t) { return !(t.meetingId === m.id && t.need.indexOf('venues') >= 0); });
      L.closeSheet(); toast(msg);
      S.boot.venueTodo = (S.boot.venueTodo || []).map(function (t) { if (t.venueId === v.id) t.need = t.need.filter(function (n) { return n !== 'details'; }); return t; });
      L.route();
    };
    S.sheetHandler = function (act, el) {
      if (act !== 'venueAgain') return;
      busy(el, true, 'Adding…');
      api('venueAdd', m.id, { centerId: el.dataset.id, again: true }).then(function (r) { done(r.carried ? 'Added, with last time\'s team of ' + r.carried + ' (confirm it)' : 'Center added'); })
        .catch(function (e) { busy(el, false); toast(e.message, true); });
      return true;
    };
    $('vdSave').onclick = function () {
      var btn = this; busy(btn, true);
      var data = { name: $('vdName').value, location: $('vdLoc').value, contact1: $('vdC1').value, contact2: $('vdC2').value };
      (isNew ? api('venueAdd', m.id, Object.assign({ fieldId: $('vdField') ? $('vdField').value : ((vfs[0] || {}).id || '') }, data)) : api('venueDetailsSave', v.id, data)).then(function (r) {
        done(isNew ? (r && r.carried ? 'Center added, with last time\'s team (confirm it)' : 'Center added') : 'Center details saved');
      }).catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }
  L.views.types = function () {
    if (!canOutreach()) return view('<div class="hint">Only national can change meeting types.</div>');
    loading('Loading…');
    M.series = null;
    Promise.all([loadBasics(), loadCats(), api('meetingsList').then(function (r) { M.meetings = r; })]).then(function () {
      var outs = M.series.filter(function (t) { return t.kind === 'outreach' && (isNatEdit() || t.canEdit || t.canCreate); })
        .sort(function (a, b) { return (a.status === 'off') - (b.status === 'off') || catLabel(a.category).localeCompare(catLabel(b.category)) || a.name.localeCompare(b.name); });
      var outHTML = (isNatEdit() ? '<label class="check card" style="margin-top:22px"><input type="checkbox" data-act="localSet"' + (S.boot.localMeetings !== false ? ' checked' : '') + '><span><b>Allow fields, zones and regions to create their own meetings</b><small>Their leaders make outreaches (Men, Women, Youth…) for the centers of their own area. National meetings stay national; reports add everything up for national.</small></span></label>' : '') +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:' + (isNatEdit() ? 18 : 0) + 'px"><div style="flex:1"><h2>Outreaches</h2><p class="sub">Field, zone and regional meetings. Each is for ' + esc(M.cats.filter(function (c) { return c.status === 'active'; }).map(function (c) { return c.name; }).join(', ')) + '.</p></div>' +
        '<button class="btn" data-act="outreachNew">' + I.plus + 'New outreach</button>' + (isNatEdit() ? '<button class="btn ghost" data-act="catsEdit">Who they are for</button>' : '') + '</div>' +
        findBox('#oList', 'Find an outreach', outs.length) + '<div class="list" id="oList">' + (outs.length ? outs.map(function (t) {
          var n = (M.meetings || []).filter(function (m) { return m.seriesId === t.id; }).length;
          return '<button class="item' + (t.status === 'off' ? ' off' : '') + '" data-act="typeEdit" data-id="' + esc(t.id) + '"' + (t.canEdit ? '' : ' disabled') + '><div class="t"><div class="n">' + esc(t.name) + '</div><div class="m">' +
            esc([catLabel(t.category), t.ownerName, FREQ_L[t.freq] + (t.freq === 'monthly' && t.day ? ' · ' + dayLabel(t.day) : ''), n + ' meeting' + (n === 1 ? '' : 's')].filter(Boolean).join(' · ')) + '</div></div>' +
            (t.status === 'off' ? '<span class="pill">Hidden</span>' : '') + '</button>';
        }).join('') : '<div class="hint">No outreaches yet.</div>') + '</div>';
      if (!isNatEdit()) return view(outHTML);
      var ts = M.series.filter(function (t) { return t.kind !== 'outreach'; }).sort(function (a, b) { return (a.status === 'off') - (b.status === 'off') || a.name.localeCompare(b.name); });
      view('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><div style="flex:1"><h2>Meeting types</h2><p class="sub">How often each meets, its usual setup, and who may create it.</p></div>' +
        '<button class="btn" data-act="typeEdit" data-id="">' + I.plus + 'New type</button></div>' +
        (LS_TYPES.filter(function (x) { return !typeByName(x[0]); }).length ? '<div class="card" style="margin-top:12px"><b>Add the LivingSeed meetings</b><p class="sub" style="margin-top:4px">' +
          esc(LS_TYPES.filter(function (x) { return !typeByName(x[0]); }).map(function (x) { return x[0]; }).join(', ')) + '. They start as “As needed”; set each one\'s “How often” after.</p>' +
          '<button class="btn soft" style="margin-top:10px" data-act="typesSeed">' + I.plus + 'Add them</button></div>' : '') +
        findBox('#tList', 'Find a meeting type', ts.length) +
        '<div class="list" id="tList">' + ts.map(function (t) {
          var n = (M.meetings || []).filter(function (m) { return m.seriesId === t.id && !m.demo && !m.practice; }).length;
          return '<button class="item' + (t.status === 'off' ? ' off' : '') + '" data-act="typeEdit" data-id="' + esc(t.id) + '"><div class="t"><div class="n">' + esc(t.name) + '</div><div class="m">' +
            esc([t.audience === 'women' ? 'Women only' : t.audience === 'men' ? 'Men only' : '', FREQ_L[t.freq] + (t.freq === 'monthly' && t.day ? ' · ' + dayLabel(t.day) : ''), n + ' meeting' + (n === 1 ? '' : 's'), t.usual ? 'usual setup: ' + t.usual.name : 'no usual setup yet', t.delegates.length ? t.delegates.length + ' area' + (t.delegates.length === 1 ? '' : 's') + '/center' + (t.delegates.length === 1 ? '' : 's') + ' may create it' : ''].filter(Boolean).join(' · ')) + '</div></div>' +
            (t.status === 'off' ? '<span class="pill">Hidden</span>' : '') + '</button>';
        }).join('') + '</div>' + outHTML);
    }).catch(L.failView);
  };
  var LS_TYPES = [['Ministers Leadership Retreat (MLR)', 'MLR', ['MLR']], ['SAYCO', 'SAYCO', ['SAYCO']], ['Christian Ladies Retreat (CLR)', 'CLR', ['CLR']], ['Vision Retreat', 'Vision Retreat'],
    ['Disciplers & Workers Retreat', 'D&W Retreat'], ['National Discipleship Forum', 'NDF'], ['National Disciples Prayer Retreat', 'NDPR'], ['Men Summit', 'Men Summit'], ['Teachers Summit', 'Teachers Summit'], ['Educational Conference', 'Edu. Conference']];
  function typeByName(n) {
    var x = LS_TYPES.filter(function (t) { return t[0] === n; })[0], names = [n.toLowerCase()].concat(((x && x[2]) || []).map(function (a) { return a.toLowerCase(); }));
    return (M.series || []).filter(function (s2) { return s2.kind !== 'outreach' && names.indexOf(String(s2.name).toLowerCase()) >= 0; })[0];
  }
  function typesSeed(el) {
    var todo = LS_TYPES.filter(function (x) { return !typeByName(x[0]); });
    busy(el, true, 'Adding…');
    todo.reduce(function (pr, x) { return pr.then(function () { return api('seriesSave', { name: x[0], short: x[1], freq: 'asneeded' }); }); }, Promise.resolve())
      .then(function () { toast(todo.length + ' meeting types added'); M.series = null; L.route(); })
      .catch(function (e) { busy(el, false); toast(e.message, true); M.series = null; });
  }
  /* ---------- 2.18: outreaches ---------- */
  function countsCard(m) {
    var c = m.counts || {};
    return '<div class="card" style="margin-top:12px"><div class="rhead"><b>Numbers only</b><span class="sub">' + ((c.boys || 0) + (c.girls || 0)) + ' children</span></div>' +
      '<p class="sub" style="margin:2px 0 8px">Children\'s outreaches record how many came, never names. Their details stay in the Outreach Tracker.</p>' +
      (m.canCount && m.status !== 'draft' ? '<div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap"><div style="flex:1;min-width:90px"><label class="l" for="cBoys">Boys</label><input id="cBoys" type="number" min="0" inputmode="numeric" value="' + esc(c.boys || 0) + '"></div>' +
        '<div style="flex:1;min-width:90px"><label class="l" for="cGirls">Girls</label><input id="cGirls" type="number" min="0" inputmode="numeric" value="' + esc(c.girls || 0) + '"></div>' +
        '<button class="btn" data-act="countsSave" data-id="' + esc(m.id) + '">Save</button></div>' + (c.by ? '<p class="help">Last saved by ' + esc(c.by) + ', ' + esc(String(c.at).slice(0, 16)) + '</p>' : '')
        : '<div class="mcards"><div class="mc"><span>Boys</span><b>' + (c.boys || 0) + '</b></div><div class="mc"><span>Girls</span><b>' + (c.girls || 0) + '</b></div></div>' + (m.status === 'draft' && m.canCount ? '<p class="help">Open the meeting to enter the numbers.</p>' : '')) + '</div>';
  }
  function outreachSheet(id) {
    return Promise.all([loadBasics(), loadCats(), M.meetings ? null : api('meetingsList').then(function (r) { M.meetings = r; })]).then(function () {
      var t = (M.series || []).filter(function (x) { return x.id === id; })[0] || { id: '', name: '', category: '', description: '', freq: 'asneeded', day: '', setupFrom: '', ownerArea: '', status: 'active', kind: 'outreach' };
      var st = { cat: t.category, freq: t.freq }, dp = String(t.day || '1-6').split('-');
      var cats = M.cats.filter(function (c) { return c.status === 'active' || c.id === t.category; });
      var myAreas = (S.boot.me.areas || []).map(function (a) { return { id: a, name: L.areaPath(a) || a }; });
      var ms = (M.meetings || []).filter(function (m) { return m.seriesId === t.id && !m.demo && !m.practice; });
      var body = function () {
        return '<label class="l">Who is it for?</label><div class="chips">' + cats.map(function (c) { return '<button type="button" class="ch' + (st.cat === c.id ? ' on' : '') + '" data-act="oCat" data-v="' + esc(c.id) + '">' + esc(c.name) + '</button>'; }).join('') + '</div>' +
          (cats.some(function (c) { return c.id === st.cat && c.count; }) ? '<p class="help">Children: only the numbers are recorded, never names.</p>' : '') +
          '<label class="l" for="oName">Name</label><input id="oName" value="' + esc(t.name) + '" placeholder="e.g. Paynesville Men\'s Prayer Breakfast">' +
          '<label class="l" for="oDesc">A little description <span class="sub">(optional)</span></label><textarea id="oDesc" rows="3" maxlength="300" placeholder="What happens, who should come">' + esc(t.description || '') + '</textarea>' +
          (!t.id ? (isNatEdit() ? '<label class="l" for="oArea">For</label><select id="oArea"><option value="">National (every region may use it)</option>' + (L.geo().areas || []).filter(function (a) { return a.status !== 'off'; }).sort(function (a, b) { return L.areaPath(a.id).localeCompare(L.areaPath(b.id)); }).map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(L.areaPath(a.id)) + '</option>'; }).join('') + '</select>'
            : myAreas.length > 1 ? '<label class="l" for="oArea">For</label><select id="oArea">' + myAreas.map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>'; }).join('') + '</select>' : '<p class="sub" style="margin-top:12px">For ' + esc((myAreas[0] || {}).name || '') + '</p>')
            : '<p class="sub" style="margin-top:12px">For ' + esc(t.ownerName || 'National') + '</p>') +
          '<label class="l">How often</label><div class="chips">' + Object.keys(FREQ_L).map(function (k) { return '<button type="button" class="ch' + (st.freq === k ? ' on' : '') + '" data-act="oFreq" data-v="' + k + '">' + FREQ_L[k] + '</button>'; }).join('') + '</div>' +
          (st.freq === 'monthly' ? '<label class="l">Usual day</label><div style="display:flex;gap:8px"><select id="oWeek">' + WEEKS.map(function (w) { return '<option value="' + w[0] + '"' + (dp[0] === w[0] ? ' selected' : '') + '>' + w[1] + '</option>'; }).join('') + '</select>' +
            '<select id="oWday">' + WDAYS.map(function (d, i) { return '<option value="' + i + '"' + (Number(dp[1]) === i ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select></div>' : '') +
          (t.id && ms.length ? '<label class="l" for="oSetup">Usual setup</label><select id="oSetup"><option value="">— none —</option>' + ms.map(function (m) { return '<option value="' + esc(m.id) + '"' + (t.setupFrom === m.id ? ' selected' : '') + '>' + esc(m.short) + '</option>'; }).join('') + '</select>' : '') +
          (t.id ? '<label class="check" style="margin-top:16px"><input type="checkbox" id="oOff"' + (t.status === 'off' ? ' checked' : '') + '><span>Hide this outreach<small>Its meetings stay. It is no longer offered.</small></span></label>' : '');
      };
      L.openSheet(t.id ? t.name : 'New outreach', body(), '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="oSave">' + (t.id ? 'Save' : 'Save and create the first meeting') + '</button>');
      var keep = function () { t.name = $('oName').value; t.description = $('oDesc').value; if ($('oWeek')) dp = [$('oWeek').value, $('oWday').value]; if ($('oSetup')) t.setupFrom = $('oSetup').value; if ($('oArea')) t.ownerArea = $('oArea').value; };
      S.sheetHandler = function (act, el) {
        if (act === 'oCat') { keep(); st.cat = el.dataset.v; $('sheetBody').innerHTML = body(); if ($('oArea')) $('oArea').value = t.ownerArea; return true; }
        if (act === 'oFreq') { keep(); st.freq = el.dataset.v; $('sheetBody').innerHTML = body(); if ($('oArea')) $('oArea').value = t.ownerArea; return true; }
      };
      $('oSave').onclick = function () {
        keep(); var btn = this;
        if (!st.cat) return toast('Choose who the outreach is for.', true);
        busy(btn, true);
        var p = { id: t.id, kind: 'outreach', name: t.name, short: t.name.slice(0, 16), category: st.cat, description: t.description, freq: st.freq, day: st.freq === 'monthly' ? dp.join('-') : '' };
        if (!t.id) p.ownerArea = t.ownerArea || ((S.boot.me.areas || [])[0] || '');
        if ($('oSetup')) p.setupFrom = t.setupFrom;
        if ($('oOff')) p.status = $('oOff').checked ? 'off' : 'active';
        api('seriesSave', p).then(function (r) {
          L.closeSheet(); toast('Saved'); M.series = null;
          if (!t.id) { var refresh = function () { return api('bootstrap').then(function (b) { S.boot.createTypes = b.createTypes; }).catch(function () {}); }; return refresh().then(function () { return typeCreate(r.id); }); }
          L.route();
        }).catch(function (e) { busy(btn, false); toast(e.message, true); });
      };
    }).catch(function (e) { toast(e.message, true); });
  }
  function catsSheet() {
    var list = (M.cats || []).map(function (c) { return { id: c.id, name: c.name, count: c.count, status: c.status }; });
    var row = function (c, i) {
      return '<div class="card" style="margin-top:8px;padding:10px 12px"><div style="display:flex;gap:8px;align-items:center"><input class="ocn" data-i="' + i + '" value="' + esc(c.name) + '">' +
        '<label class="check" style="flex:none"><input type="checkbox" class="ocs" data-i="' + i + '"' + (c.status === 'off' ? '' : ' checked') + '> On</label></div>' +
        '<label class="check" style="margin-top:4px"><input type="checkbox" class="occ" data-i="' + i + '"' + (c.count ? ' checked' : '') + '><span>Numbers only, never names<small>For children</small></span></label></div>';
    };
    var draw = function () { $('ocList').innerHTML = list.map(row).join(''); };
    L.openSheet('Who outreaches are for', '<p class="sub" style="margin-top:12px">Field, zone and regional leaders choose one of these for each outreach they make. Switch one off to stop it being offered.</p><div id="ocList"></div>' +
      '<button type="button" class="btn soft" style="margin-top:10px" data-act="ocAdd">' + I.plus + 'Add</button>', '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="ocSave">Save</button>');
    draw();
    var read = function () { Array.prototype.forEach.call($('ocList').querySelectorAll('.ocn'), function (x) { var c = list[Number(x.dataset.i)]; c.name = x.value; c.status = $('ocList').querySelector('.ocs[data-i="' + x.dataset.i + '"]').checked ? 'active' : 'off'; c.count = $('ocList').querySelector('.occ[data-i="' + x.dataset.i + '"]').checked; }); };
    S.sheetHandler = function (act) { if (act === 'ocAdd') { read(); list.push({ id: '', name: '', count: false, status: 'active' }); draw(); var ins = $('ocList').querySelectorAll('.ocn'); ins[ins.length - 1].focus(); return true; } };
    $('ocSave').onclick = function () {
      read(); var btn = this; busy(btn, true);
      api('outreachCatsSave', list.filter(function (c) { return c.id || c.name.trim(); })).then(function (r) { M.cats = r; L.closeSheet(); toast('Saved'); L.route(); }).catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }
  /** The outreach report: field, zone and regional meetings added up, region › zone › field. */
  function periodOf(k) {
    var d = new Date(), y = d.getFullYear(), mo = d.getMonth(), p2 = function (n) { return ('0' + n).slice(-2); };
    var day = function (yy, mm, dd) { var x = new Date(Date.UTC(yy, mm, dd)); return ymd(x); };
    if (k === 'month') return [day(y, mo, 1), day(y, mo + 1, 0)];
    if (k === 'lastmonth') return [day(y, mo - 1, 1), day(y, mo, 0)];
    if (k === 'quarter') { var q = Math.floor(mo / 3) * 3; return [day(y, q, 1), day(y, q + 3, 0)]; }
    if (k === 'lastyear') return [(y - 1) + '-01-01', (y - 1) + '-12-31'];
    if (k === 'all') return ['', ''];
    return [y + '-01-01', y + '-12-31'];
  }
  var PERIODS = [['month', 'This month'], ['lastmonth', 'Last month'], ['quarter', 'This quarter'], ['year', 'This year'], ['lastyear', 'Last year'], ['all', 'All time']];
  /* 2.18–2.20: meetings added up by area (region › zone › field › center), by who they are for, for a period */
  var AUD_T = [['', 'Everyone'], ['women', 'Women\'s meetings'], ['men', 'Men\'s meetings'], ['general', 'General']];
  L.views.outreachrep = function () {
    var per = M.orPer || 'year', all = !!M.orAll, aud = M.orAud || '', cat = all ? '' : (M.orCat || ''), pr = periodOf(per);
    setTitle(all ? 'Meetings by area' : 'Outreach report');
    loading('Adding up the meetings…');
    Promise.all([api('outreachReport', { from: pr[0], to: pr[1], category: cat, audience: aud, all: all }), loadCats()]).then(function (r) {
      var d = r[0]; M.orData = d;
      var num = function (t) { return t ? t.meetings + ' meeting' + (t.meetings === 1 ? '' : 's') + ' · ' + t.people + ' people (' + t.male + ' M · ' + t.female + ' F) · ' + t.newcomers + ' first-timers' + (t.children ? ' · ' + t.children + ' children' : '') : ''; };
      var mRow = function (m) { return '<a class="or-m" href="#/meeting/' + esc(m.id) + '"><b>' + esc(m.name) + '</b><span>' + esc([m.date, m.category, m.countOnly ? m.children + ' children' : m.people + ' people · ' + m.newcomers + ' first-timers'].filter(Boolean).join(' · ')) + '</span></a>'; };
      var vNode = function (v) {   // 2.20: a center in the field (the same center from meeting to meeting)
        return '<details class="or-n or-venue"><summary><b>' + esc(v.name) + '</b><span class="or-lv">center</span><span class="or-t">' + esc(num(v.t)) + '</span></summary>' +
          (v.centerId ? '<a class="or-m" href="#/center/' + esc(v.centerId) + '"><b>Open the center</b><span>Every meeting held there</span></a>' : '') + v.meetings.map(mRow).join('') + '</details>';
      };
      var node = function (n) {
        return '<details class="or-n or-' + n.level + '"><summary><b>' + esc(n.name) + '</b><span class="or-lv">' + n.level + '</span><span class="or-t">' + esc(num(n.t)) + '</span></summary>' +
          (n.kids ? n.kids.map(node).join('') : n.venues ? n.venues.map(vNode).join('') : (n.meetings || []).map(mRow).join('')) + '</details>';
      };
      var tNode = function (t) {
        var tt = { meetings: t.meetings.length, people: t.people, male: t.male, female: t.female, newcomers: t.newcomers, children: t.children };
        return '<details class="or-n"><summary><b>' + esc(t.name) + '</b><span class="or-lv">' + (t.audience === 'women' ? 'women only' : t.audience === 'men' ? 'men only' : 'general') + '</span><span class="or-t">' + esc(num(tt)) + '</span></summary>' +
          t.meetings.map(mRow).join('') + '</details>';
      };
      var what = all ? 'Meetings' : 'Outreaches';
      view('<div class="chips rtabs">' + PERIODS.map(function (x) { return '<button class="ch' + (per === x[0] ? ' on' : '') + '" data-act="orPer" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<div class="chips" style="margin-top:8px"><button class="ch' + (!all ? ' on' : '') + '" data-act="orAll" data-v="">Outreaches</button><button class="ch' + (all ? ' on' : '') + '" data-act="orAll" data-v="1">All meetings</button>' +
          '<span style="width:10px"></span>' + AUD_T.map(function (x) { return '<button class="ch' + (aud === x[0] ? ' on' : '') + '" data-act="orAud" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        (!all ? '<div class="chips" style="margin-top:8px"><button class="ch' + (!cat ? ' on' : '') + '" data-act="orCat" data-v="">All outreaches</button>' + d.cats.map(function (c) { return '<button class="ch' + (cat === c.id ? ' on' : '') + '" data-act="orCat" data-v="' + esc(c.id) + '">' + esc(c.name) + '</button>'; }).join('') + '</div>' : '') +
        '<div class="mcards"><div class="mc"><span>' + what + ' held</span><b>' + d.total.meetings + '</b></div><div class="mc"><span>People</span><b>' + d.total.people + '</b><small>' + d.total.male + ' M · ' + d.total.female + ' F</small></div>' +
        '<div class="mc"><span>First-timers</span><b>' + d.total.newcomers + '</b></div><div class="mc"><span>Children (numbers)</span><b>' + d.total.children + '</b></div></div>' +
        (!all && d.byCategory.length > 1 ? '<div class="card" style="margin-top:12px"><b>By who it was for</b>' + table(['Outreach', 'Meetings', 'People', 'Children'], d.byCategory.map(function (b) { return [b.name, b.meetings, b.people, b.children]; })) + '</div>' : '') +
        ((d.byType || []).length ? '<div class="card" style="margin-top:12px"><b>By meeting type</b><p class="sub" style="margin:2px 0 6px">Every meeting of each type, wherever its centers were.</p>' + d.byType.map(tNode).join('') + '</div>' : '') +
        '<div class="card" style="margin-top:12px"><div class="rhead"><b>By region, zone, field and center</b><button class="btn soft mini" data-act="orExcel">' + I.download + 'Excel</button></div>' +
        (d.regions.length || d.notPlaced ? findBox('#orTree', 'Find a region, zone, field, center or meeting', 99, 1) + '<div id="orTree">' + d.regions.map(node).join('') + (d.notPlaced ? '<details class="or-n"><summary><b>Not placed in a field</b><span class="or-t">' + esc(num(d.notPlaced.t)) + '</span></summary>' + (d.notPlaced.venues || []).map(vNode).join('') + '</details>' : '') + '</div>'
          : '<p class="sub" style="margin-top:8px">No ' + what.toLowerCase() + ' in this period.</p>') + '</div>');
    }).catch(L.failView);
  };
  function orExcel() {
    var d = M.orData; if (!d) return;
    var aud = function (m) { return m.audience === 'women' ? 'Women only' : m.audience === 'men' ? 'Men only' : 'General'; };
    var rows = [], walk = function (n, path) {
      var pth = path.concat([n.name]);
      if (n.kids) n.kids.forEach(function (k) { walk(k, pth); });
      else (n.venues || []).forEach(function (v) { v.meetings.forEach(function (m) { rows.push([pth[0] || '', pth[1] || '', pth[2] || '', v.name, m.name, m.type, aud(m), m.date, m.category, m.people, m.male, m.female, m.newcomers, m.children]); }); });
    };
    d.regions.forEach(function (r) { walk(r, []); });
    if (d.notPlaced) (d.notPlaced.venues || []).forEach(function (v) { v.meetings.forEach(function (m) { rows.push(['Not placed', '', '', v.name, m.name, m.type, aud(m), m.date, m.category, m.people, m.male, m.female, m.newcomers, m.children]); }); });
    downloadXlsx((d.all ? 'Meetings ' : 'Outreaches ') + (d.from || '') + ' to ' + (d.to || ''), ['Region', 'Zone', 'Field', 'Center', 'Meeting', 'Type', 'For', 'Date', 'Category', 'People', 'Men', 'Women', 'First-timers', 'Children (numbers)'], rows);
  }

  function typeSheet(id) {
    var t = (M.series || []).filter(function (x) { return x.id === id; })[0] || { id: '', name: '', short: '', freq: 'yearly', day: '', setupFrom: '', delegates: [], status: 'active' };
    var st = { freq: t.freq, dl: t.delegates.slice(), aud: t.audienceSet ? t.audience : '' };
    var ms = (M.meetings || []).filter(function (m) { return m.seriesId === t.id && !m.demo && !m.practice; });
    var g = L.geo(), areas = g.areas.filter(function (a) { return (a.level === 'zone' || a.level === 'field') && a.status !== 'off'; })
      .sort(function (a, b) { return L.areaPath(a.id).localeCompare(L.areaPath(b.id)); });
    var dp = String(t.day || '1-6').split('-');
    var cents = (S.cache.centers || []).filter(function (c) { return c.status === 'active' && String(c.id).indexOf('DEMO-') !== 0; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var body = function () {
      return '<label class="l" for="tName">Name</label><input id="tName" value="' + esc(t.name) + '" placeholder="e.g. Men Summit">' +
        '<label class="l" for="tShort">Short name <span class="sub">(optional)</span></label><input id="tShort" value="' + esc(t.short && t.short !== t.name ? t.short : '') + '" placeholder="e.g. MLR" maxlength="16">' +
        '<label class="l">Who it is for</label><div class="chips">' + [['women', 'Women only'], ['men', 'Men only'], ['general', 'Everyone (general)']].map(function (a) { var on = (st.aud || t.audience || 'general') === a[0]; return '<button type="button" class="ch' + (on ? ' on' : '') + '" data-act="tAud" data-v="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>' +
        '<p class="help">Reports add up women\'s, men\'s and general meetings. A women only meeting registers no men, and a men only meeting no women.</p>' +
        '<label class="l">How often</label><div class="chips">' + Object.keys(FREQ_L).map(function (k) { return '<button type="button" class="ch' + (st.freq === k ? ' on' : '') + '" data-act="tFreq" data-v="' + k + '">' + FREQ_L[k] + '</button>'; }).join('') + '</div>' +
        (st.freq === 'monthly' ? '<label class="l">Usual day</label><div style="display:flex;gap:8px"><select id="tWeek">' + WEEKS.map(function (w) { return '<option value="' + w[0] + '"' + (dp[0] === w[0] ? ' selected' : '') + '>' + w[1] + '</option>'; }).join('') + '</select>' +
          '<select id="tWday">' + WDAYS.map(function (d, i) { return '<option value="' + i + '"' + (Number(dp[1]) === i ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select></div>' : '') +
        (t.id ? '<label class="l" for="tSetup">Usual setup</label><select id="tSetup"><option value="">— none yet —</option>' + ms.map(function (m) { return '<option value="' + esc(m.id) + '"' + (t.setupFrom === m.id ? ' selected' : '') + '>' + esc(m.short) + '</option>'; }).join('') + '</select>' +
          '<p class="help">A new meeting of this type starts with that meeting\'s centers, contact numbers, details asked, extra questions, decisions, Zoom time and teams.</p>' : '<p class="help" style="margin-top:12px">After the first meeting of this type, choose it as the usual setup.</p>') +
        '<label class="l">Zones and fields that may also create it</label><p class="help" style="margin-top:0">Their leaders create and host it for their own centers only. Leave all off for national only.</p>' +
        (areas.length ? findBox('#tAreas', 'Find a zone or field', areas.length, 9) + '<div class="chips" id="tAreas">' + areas.map(function (a) { return '<button type="button" class="ch' + (st.dl.indexOf(a.id) >= 0 ? ' on' : '') + '" data-act="tDl" data-id="' + esc(a.id) + '" title="' + esc(L.areaPath(a.id)) + '">' + esc(a.name) + ' <span class="sub" style="font-size:11px">' + (a.level === 'zone' ? 'zone' : 'field') + '</span></button>'; }).join('') + '</div>'
          : '<p class="sub">No zones or fields yet (Structure).</p>') +
        (cents.length ? '<label class="l">Centers that may create it</label><p class="help" style="margin-top:0">For an exclusive meeting: only the leaders of the centers ticked here may create it, at their own center.</p>' +
        findBox('#tCenters', 'Find a center', cents.length, 9) + '<div class="chips" id="tCenters">' + cents.map(function (c) { return '<button type="button" class="ch' + (st.dl.indexOf(c.id) >= 0 ? ' on' : '') + '" data-act="tDl" data-id="' + esc(c.id) + '">' + esc(c.name) + '</button>'; }).join('') + '</div>' : '') +
        (t.id ? '<label class="check" style="margin-top:16px"><input type="checkbox" id="tOff"' + (t.status === 'off' ? ' checked' : '') + '><span>Hide this type<small>Its meetings stay. It is no longer offered for new meetings.</small></span></label>' : '');
    };
    L.openSheet(t.id ? t.name : 'New meeting type', body(), '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="tSave">' + (t.id ? 'Save' : 'Add type') + '</button>');
    var keep = function () { t.name = $('tName').value; t.short = $('tShort').value; if ($('tWeek')) dp = [$('tWeek').value, $('tWday').value]; if ($('tSetup')) t.setupFrom = $('tSetup').value; };
    S.sheetHandler = function (act, el) {
      if (act === 'tFreq') { keep(); st.freq = el.dataset.v; $('sheetBody').innerHTML = body(); return true; }
      if (act === 'tAud') { keep(); st.aud = el.dataset.v; $('sheetBody').innerHTML = body(); return true; }
      if (act === 'tDl') { var i = st.dl.indexOf(el.dataset.id); if (i >= 0) st.dl.splice(i, 1); else st.dl.push(el.dataset.id); el.classList.toggle('on'); return true; }
    };
    $('tSave').onclick = function () {
      keep(); var btn = this; busy(btn, true);
      var p = { id: t.id, name: t.name, short: t.short || t.name, freq: st.freq, day: st.freq === 'monthly' ? dp.join('-') : '', delegates: st.dl };
      if (st.aud) p.audience = st.aud;
      if ($('tSetup')) p.setupFrom = t.setupFrom;
      if ($('tOff')) p.status = $('tOff').checked ? 'off' : 'active';
      api('seriesSave', p).then(function () { L.closeSheet(); toast('Saved'); M.series = null; L.route(); }).catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }

  /* ================= one meeting ================= */
  /* ---------- 2.20: one center's page: its contacts and leaders, and every meeting held there ---------- */
  L.views.center = function (id) {
    loading();
    api('centerHistory', id).then(function (c) {
      setTitle(c.name, c.field);
      var cts = [c.contact1, c.contact2].filter(Boolean);
      var STL = { draft: ['Draft', 'a'], open: ['Open', 'g'], closed: ['Closed', ''] };
      view('<div class="card"><div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><h2>' + esc(c.name) + '</h2><p class="sub">' + esc([c.field, c.location].filter(Boolean).join(' · ')) + '</p></div>' +
          (c.status !== 'active' ? '<span class="pill r">Switched off</span>' : '') + '</div>' +
          (cts.length ? '<p class="sub" style="margin-top:8px">Contacts: ' + cts.map(function (x) { return '<a href="tel:' + esc(x) + '">' + esc(x) + '</a>'; }).join(', ') + '</p>' : '') +
          '<p class="sub" style="margin-top:4px">Center leader: ' + (c.leaders.length ? c.leaders.map(function (l) { return esc(l.name) + (l.phone ? ' (<a href="tel:' + esc(l.phone) + '">' + esc(l.phone) + '</a>)' : ''); }).join(', ') : 'none chosen yet') + '</p>' +
          '<div class="mcards" style="margin-top:12px"><div class="mc"><span>Meetings held here</span><b>' + c.meetings.length + '</b><small>&nbsp;</small></div><div class="mc"><span>Registrations in all</span><b>' + c.total + '</b><small>&nbsp;</small></div></div>' +
          (c.canEdit ? '<div class="acts"><button class="btn ghost" data-act="centerEdit" data-id="' + esc(c.id) + '">Edit the center</button></div>' : '') + '</div>' +
        '<p class="group-h">Meetings here, newest first</p>' +
        (c.meetings.length ? c.meetings.map(function (x) {
          var st = STL[x.status] || ['', ''];
          return '<div class="card" style="margin-top:10px"><div style="display:flex;align-items:center;gap:10px"><a style="flex:1;min-width:0" href="#/meeting/' + esc(x.meetingId) + '"><b>' + esc(x.name) + '</b><span class="sub" style="display:block">' + esc([x.date, x.venue !== c.name ? x.venue : '', x.location].filter(Boolean).join(' · ')) + '</span></a><span class="pill ' + st[1] + '">' + st[0] + '</span></div>' +
            '<p style="margin-top:8px">' + (x.children !== null ? '<b>' + x.children + '</b> children' : '<b>' + x.total + '</b> registered · ' + x.male + ' men · ' + x.female + ' women · ' + x.newcomers + ' first time') + '</p>' +
            (x.registrars.length ? '<p class="sub">Registered by: ' + x.registrars.map(function (r) { return esc(r.name) + ' (' + r.n + ')'; }).join(', ') + '</p>' : '') +
            ((x.led || []).length ? '<p class="sub">Led by: ' + x.led.map(function (l) { return esc(l.name) + (l.role && l.role !== 'Center Leader' ? ' (' + esc(l.role) + ')' : ''); }).join(', ') + '</p>' : '') +
            (x.team.length ? '<p class="sub">Team: ' + esc(x.team.join(', ')) + '</p>' : '') +
            (c.canExport && x.total && x.children === null ? '<div class="acts" style="margin-top:8px"><button class="btn soft mini" data-act="exportMeeting" data-id="' + esc(x.meetingId) + '" data-c="' + esc(c.id) + '">' + I.download + 'Excel</button></div>' : '') + '</div>';
        }).join('') : '<div class="hint">No meeting here yet.</div>'));
    }).catch(fail);
  };

  L.views.meeting = function (id) {
    loading();
    L.fresh('meeting:' + id, function () {
      return Promise.all([api('meetingGet', id), loadBasics(), has('rep.all') || has('rep.center') ? api('meetingReport', id).catch(function () { return null; }) : null]).then(function (r) { return [r[0], null, r[2]]; });
    }, function (r) {
      var m = r[0], rep = r[2];
      setTitle(m.short);
      var st = STATUS[m.status] || ['', ''];
      var canCheck = m.status === 'open' && !m.countOnly && (has('reg.register') || has('reg.correct') || has('dec.record')) && m.myVenues.length;
      var notOnTeam = m.status === 'open' && !m.countOnly && (has('reg.register') || has('reg.correct')) && m.myCenters.length && !m.myVenues.length;
      var acts = [], closeBtn = '';
      if (canCheck) acts.push('<a class="btn wide" href="#/checkin/' + esc(m.id) + '">' + I.check + 'Register people</a>');
      if (rep) acts.push('<a class="btn soft" href="#/reports/' + esc(m.id) + '">' + I.chart + 'Report</a>');
      if (has('rep.export') && !isPrac(m.id)) acts.push('<button class="btn soft" data-act="exportMeeting" data-id="' + esc(m.id) + '">' + I.download + 'Excel</button>');
      if (String(m.id).indexOf('DEMO-') !== 0 && !isPrac(m.id) && (has('meetings.edit') || has('meetings.assign') || (S.boot.zoomTodo || []).some(function (t) { return t.meetingId === m.id; }))) acts.push('<a class="btn soft" href="#/zoom/' + esc(m.id) + '">' + I.video + 'Zoom</a>');
      if (m.canManage) acts.push('<button class="btn ghost" data-act="editMeeting" data-id="' + esc(m.id) + '">Edit</button>');
      if (m.canManage && m.status !== 'closed' && !isPrac(m.id) && String(m.id).indexOf('DEMO-') !== 0) acts.push('<button class="btn ghost" data-act="hostShare" data-id="' + esc(m.id) + '">' + I.share + 'Tell the fields</button>');
      if (has('reg.import') && !isPrac(m.id)) acts.push('<a class="btn ghost" href="#/import/' + esc(m.id) + '">' + I.upload + 'Import list</a>');
      if (has('meetings.open') || m.canManage) {
        if (m.status === 'draft') acts.push('<button class="btn" data-act="setStatus" data-v="open" data-id="' + esc(m.id) + '">Open meeting</button>');
        if (m.status === 'open') closeBtn = '<div class="danger-zone"><div style="flex:1;min-width:0"><b>Close the meeting</b><span>Registration stops. Reports stay. You can reopen it.</span></div><button class="btn danger" data-act="setStatus" data-v="closed" data-id="' + esc(m.id) + '" data-name="' + esc(m.name) + '">Close meeting</button></div>';
        if (m.status === 'closed') acts.push('<button class="btn ghost" data-act="setStatus" data-v="open" data-id="' + esc(m.id) + '">Reopen</button>');
      }
      view(pracBar(m.id) + '<div class="card"><div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><h2>' + esc(m.name) + '</h2><p class="sub">' +
        esc([m.startDate && (m.startDate + (m.endDate && m.endDate !== m.startDate ? ' to ' + m.endDate : '')), m.audience === 'women' ? 'Women only' : m.audience === 'men' ? 'Men only' : '', m.decisionsOn && ['dec.record', 'dec.seeNames', 'dec.totals'].some(has) ? 'Decisions recorded' : ''].filter(Boolean).join(' · ')) + '</p></div><span class="pill ' + st[1] + '">' + st[0] + '</span></div>' +
        (m.outreach ? '<p class="sub" style="margin-top:6px">Outreach · ' + esc(m.outreach.category) + ' · ' + esc(m.outreach.area) + '</p>' + (m.outreach.description ? '<p style="margin-top:6px;font-size:14.5px">' + esc(m.outreach.description) + '</p>' : '') : '') +
        (vaSummary(m.venueAreas) ? '<p class="sub" style="margin-top:6px">Taking part (they add their centers): ' + esc(vaSummary(m.venueAreas)) + '</p>' : '') +
        '<p class="l">Centers</p>' + (m.venues.length ? '<div class="venues">' + m.venues.map(function (v) {
          var mine = m.myVenues.indexOf(v.id) >= 0 && m.myVenues.length < m.venues.length;
          var cts = [v.contact1, v.contact2].filter(Boolean), needD = v.canEdit && !cts.length && m.status !== 'closed';
          return '<div class="venue"><span class="vdot" aria-hidden="true"></span><div style="flex:1;min-width:0">' + (v.canEdit || m.canManage || isNatEdit() || (has('rep.center') && m.myCenters.indexOf(v.centerId) >= 0) ? '<a href="#/center/' + esc(v.centerId) + '"><b>' + esc(v.name) + '</b></a>' : '<b>' + esc(v.name) + '</b>') + (mine ? ' <span class="pill g">You</span>' : '') +
            (!v.teamOk && (v.canEdit || m.canManage) && m.status !== 'closed' ? ' <span class="pill a">Team not confirmed</span>' : '') +
            '<span class="vs">' + esc([v.location, v.field ? v.field + ' field' : (v.center && v.center !== v.name ? v.center : '')].filter(Boolean).join(' · ')) + '</span>' +
            ((v.leaders || []).length ? '<span class="vs">Center leader: ' + v.leaders.map(function (l) { return '<b>' + esc(l.name) + '</b>' + (l.role && l.role !== 'Center Leader' ? ' (' + esc(l.role) + ')' : ''); }).join(', ') + '</span>' : '') +
            (cts.length ? '<span class="vs">Contacts: ' + cts.map(function (c) { return '<a href="tel:' + esc(c) + '">' + esc(c) + '</a>'; }).join(', ') + '</span>' : '') + '</div>' +
            (v.canEdit && m.status !== 'closed' ? '<button class="btn ' + (needD && !isNatEdit() ? 'warnb' : 'ghost') + ' mini" data-act="venueEdit" data-id="' + esc(v.id) + '">' + (needD && !isNatEdit() ? 'Fill in details' : 'Edit') + '</button>' : '') + '</div>';
        }).join('') + '</div>' : '<p class="sub">No centers yet.' + ((m.venueFields || []).length ? ' Add your center below.' : m.canManage ? ' Tap Edit to add them.' : '') + '</p>') +
        ((m.venueFields || []).length || (Array.isArray(m.venueCenters) && m.venueCenters.length) ? '<button class="btn soft" style="margin-top:10px" data-act="venueNew">' + I.plus + 'Add a center' + ((m.centerChoices || []).length ? ' (or use one again)' : '') + '</button>' : '') +
        (m.questions.length ? '<p class="l">Extra questions</p><p class="sub">' + m.questions.map(function (q) { return esc(q.label); }).join(' · ') + '</p>' : '') + '</div>' +
        (m.countOnly ? countsCard(m) : rep ? cardsHTML(rep) + '<div id="mRA"></div>' : '') +
        (notOnTeam ? '<div class="state warn" style="margin-top:12px">You are not on the team for this meeting. Your Center Leader chooses who works the registration desk.</div>' : '') +
        '<div class="acts">' + acts.join('') + '</div>' +
        (m.status === 'draft' && (has('meetings.open') || m.canManage) ? '<p class="help" style="margin-top:10px">Registrars see the meeting once it is open. The fields taking part can already add their centers and confirm their teams.</p>' : '') +
        (isNatEdit() && !isPrac(m.id) && String(m.id).indexOf('DEMO-') !== 0 && (M.series || []).some(function (t) { return t.id === m.seriesId && t.setupFrom !== m.id; }) ? '<p style="margin-top:10px"><button class="linkbtn" data-act="typeUsual" data-id="' + esc(m.id) + '" data-s="' + esc(m.seriesId) + '">Use this meeting as the usual setup for ' + esc(((M.series || []).filter(function (t) { return t.id === m.seriesId; })[0] || {}).name || 'its type') + '</button></p>' : '') +
        '<div id="mRec"></div><div id="mExtra"></div>' + closeBtn);
      if (rep && !m.countOnly) { M.raAll = false; drawRegistrars(rep, 'mRA', '', true); }
      if (S.boot.zoomRec && String(m.id).indexOf('DEMO-') !== 0 && !isPrac(m.id)) recLoad(m.id, 'mRec', false);
      if (L.afterMeeting) L.afterMeeting(m);
      M.cur = m;
      if (M.justCreated === m.id) { M.justCreated = null; setTimeout(function () { hostShare(m); }, 300); }
    });
  };

  function meetingEditor(m, pre) {
    var isDemoId = function (id) { return String(id || '').indexOf('DEMO-') === 0; };
    var demoM = !!(m && isDemoId(m.id));
    var ms = (M.meetings || []).filter(function (x) { return (!m || x.id !== m.id) && isDemoId(x.id) === demoM; });
    var st = { venues: m ? m.venues.map(function (v) { return { id: v.id, name: v.name, centerId: v.centerId, fieldId: v.fieldId || '', location: v.location }; }) : pre && pre.venues ? pre.venues.slice() : [], questions: m ? m.questions.map(function (q) { return { id: q.id, label: q.label, type: q.type, options: q.options.join('\n'), required: q.required, orig: q.options.slice() }; }) : [] };
    st.va = m && m.venueAreas ? m.venueAreas.slice() : pre && pre.venueAreas ? pre.venueAreas.slice() : [];   // 2.19
    st.fields = {}; FIELDS.forEach(function (f) { st.fields[f[0]] = (m && m.fieldState && m.fieldState[f[0]]) || (LOCKED.indexOf(f[0]) >= 0 ? 'req' : 'ask'); });
    var allC = (S.cache.centers || []).filter(function (c) { return (c.status === 'active' && isDemoId(c.id) === demoM) || st.venues.some(function (v) { return v.centerId === c.id; }); });
    // 2.17: types I may create; a zone or field leader only gets their own fields
    var myTypes = (M.series || []).filter(function (s2) { return (m && s2.id === m.seriesId) || s2.canCreate; });
    var cf = L.geo().centerFields || {};
    var fieldOfC = function (cid) { return (cf[cid] || []).filter(function (f) { return L.areaPath(f); })[0] || ''; };
    // 2.20: each center belongs to a field; a new one is made in the field it is typed for (or the one of that name is used again)
    var allF = [];
    if (isNatEdit()) allF = (L.geo().areas || []).filter(function (a) { return a.level === 'field' && a.status !== 'off' && isDemoId(a.id) === demoM; }).map(function (a) { return a.id; });
    else {
      myTypes.forEach(function (s2) { (s2.fieldsAllowed || []).forEach(function (f) { if (allF.indexOf(f.id) < 0) allF.push(f.id); }); (s2.centersAllowed || []).forEach(function (c) { var f = fieldOfC(c); if (f && allF.indexOf(f) < 0) allF.push(f); }); });
      var okC = {}; myTypes.forEach(function (s2) { (s2.centersAllowed || []).forEach(function (c) { okC[c] = 1; }); });
      st.venues = st.venues.filter(function (v) { return okC[v.centerId] || allF.indexOf(v.fieldId || fieldOfC(v.centerId)) >= 0; });
    }
    allF.sort(function (a, b) { return L.areaPath(a).localeCompare(L.areaPath(b)); });
    var noFields = !allF.length && allC.length > 0;   // an older setup: centers not placed in fields — ask which center
    st.venues.forEach(function (v) { if (!v.fieldId) v.fieldId = fieldOfC(v.centerId); });
    if (!m && !st.venues.length && !isNatEdit() && (allF.length || allC.length)) st.venues = [{ name: '', centerId: noFields && allC.length === 1 ? allC[0].id : '', fieldId: allF[0] || '', location: '' }];   // a row ready to type the center in
    var vRow = function (v, i) {
      var fid = v.fieldId || allF[0] || '';
      return '<div class="card vrow" style="margin-top:8px;padding:10px 12px"><div style="display:flex;gap:8px"><input class="vname" list="vSug" autocomplete="off" placeholder="Center, e.g. Women\'s Center, Sinkor" value="' + esc(v.name) + '">' +
        '<button type="button" class="btn danger" data-act="vDel" data-i="' + i + '" aria-label="Remove center">' + I.x + '</button></div>' +
        (allF.length > 1 ? '<div style="display:flex;gap:8px;margin-top:8px;align-items:center"><span class="sub" style="flex:none;font-size:13px">Field</span><select class="vfield" aria-label="Field of this center">' + allF.map(function (f) { return '<option value="' + esc(f) + '"' + (f === fid ? ' selected' : '') + '>' + esc(L.areaPath(f)) + '</option>'; }).join('') + '</select></div>'
          : noFields && allC.length > 1 ? '<div style="display:flex;gap:8px;margin-top:8px;align-items:center"><span class="sub" style="flex:none;font-size:13px">Center</span><select class="vpick">' + allC.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === v.centerId ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div>' : '') +
        '<input type="hidden" class="vcenter" value="' + esc(v.centerId || (noFields && allC.length === 1 ? allC[0].id : '')) + '"><input type="hidden" class="vfid" value="' + esc(fid) + '"><input type="hidden" class="vname0" value="' + esc(v.name) + '">' +
        '<input class="vloc" placeholder="Place or address (optional)" value="' + esc(v.location || '') + '" style="margin-top:8px"><input type="hidden" class="vid" value="' + esc(v.id || '') + '"></div>';
    };
    var readVs = function () {
      return Array.prototype.map.call($('vList').querySelectorAll('.vrow'), function (el) {
        var cid = el.querySelector('.vcenter').value, vf = el.querySelector('.vfield'), vp = el.querySelector('.vpick'), fid = vf ? vf.value : el.querySelector('.vfid').value;
        var name = el.querySelector('.vname').value;
        if (vp) cid = vp.value;
        else if (cid && (fieldOfC(cid) !== fid || (!el.querySelector('.vid').value && name.trim().toLowerCase() !== el.querySelector('.vname0').value.trim().toLowerCase()))) cid = '';   // another field or name: the field's own center of that name
        return { id: el.querySelector('.vid').value, name: name, centerId: cid, fieldId: cid ? '' : fid, location: el.querySelector('.vloc').value };
      });
    };
    var drawVs = function () { $('vList').innerHTML = st.venues.map(vRow).join('') || '<p class="sub" style="margin-top:6px">No centers yet.</p>'; };
    var qRow = function (q, i) {
      var many = QCH.indexOf(q.type) >= 0 && q.type !== 'yesno';
      return '<div class="card qrow" data-i="' + i + '" style="margin-top:10px;padding:12px"><div style="display:flex;gap:6px;align-items:center"><span class="qno">' + (i + 1) + '</span><input class="qlabel" placeholder="Question, e.g. Which workshop?" value="' + esc(q.label) + '">' +
        '<button type="button" class="btn ghost qmv" data-act="qUp" data-i="' + i + '" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button>' +
        '<button type="button" class="btn ghost qmv" data-act="qDown" data-i="' + i + '" aria-label="Move down"' + (i < st.questions.length - 1 ? '' : ' disabled') + '>↓</button>' +
        '<button type="button" class="btn danger" data-act="qDel" data-i="' + i + '" aria-label="Remove">' + I.x + '</button></div>' +
        '<div style="display:flex;gap:8px;margin-top:8px;align-items:center"><select class="qtype">' + QT.map(function (t) {
          return '<option value="' + t[0] + '"' + (q.type === t[0] ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select>' +
        '<label class="check" style="flex:none"><input type="checkbox" class="qreq"' + (q.required ? ' checked' : '') + '> Required</label></div>' +
        '<textarea class="qopts" rows="3" placeholder="One choice per line" style="margin-top:8px' + (many ? '' : ';display:none') + '">' + esc(q.options || '') + '</textarea>' +
        (q.type === 'yesno' ? '<p class="help qyn">Choices: Yes, No.</p>' : '') + '</div>';
    };
    var readQs = function () {
      return Array.prototype.map.call($('qList').querySelectorAll('.qrow'), function (el) {
        var i = Number(el.dataset.i);
        var q0 = st.questions[i] || {};
        return { id: q0.id, orig: q0.orig, label: el.querySelector('.qlabel').value, type: el.querySelector('.qtype').value, options: el.querySelector('.qopts').value, required: el.querySelector('.qreq').checked };
      });
    };
    var drawQs = function () { $('qList').innerHTML = st.questions.map(qRow).join('') || '<p class="sub" style="margin-top:8px">No extra questions yet. The details chosen above are asked anyway.</p>'; };
    var fRow = function (f) {
      var k = f[0], lock = LOCKED.indexOf(k) >= 0, v = st.fields[k];
      return '<div class="frow"><span class="fl">' + esc(f[1]) + '</span>' + (lock ? '<span class="pill g">Always required</span>' : '<div class="seg3" data-k="' + k + '">' +
        [['ask', 'Ask'], ['req', 'Required'], ['off', 'Don\'t ask']].map(function (o) { return '<button type="button" class="' + (v === o[0] ? 'on' : '') + '" data-act="fState" data-k="' + k + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>') + '</div>';
    };
    var contactWarn = function () { return ['phone1', 'phone2', 'email', 'ph_code'].every(function (k) { return st.fields[k] === 'off'; }); };
    var drawFs = function () {
      $('fList').innerHTML = FIELDS.map(fRow).join('') + (contactWarn() ? '<div class="state warn" style="margin-top:10px;font-size:13px">No phone, email or PH Code is asked, so the app cannot tell when someone has come before. Ask at least one of them.</div>' : '');
    };
    var drawPreview = function () {
      var qs = readQs().filter(function (q) { return String(q.label).trim(); }).map(function (q, i) { return { id: 'pv' + i, label: q.label, type: q.type, options: String(q.options || '').split('\n').map(function (x) { return x.trim(); }).filter(String), required: q.required }; });
      var fake = { fieldState: st.fields };
      $('mPrevBody').innerHTML = '<div class="pv-form">' + (titleAsked(fake) ? '<div class="fld"><label class="l">Title' + (st.fields.title === 'req' ? ' <span style="color:var(--red)">*</span>' : '') + '</label><div class="chips">' + ['Bro.', 'Sis.', 'Pastor', 'Rev.'].map(function (t) { return '<button type="button" class="ch" disabled>' + t + '</button>'; }).join('') + '</div></div>' : '') +
        meetingFields(fake, PF_DEF).map(function (f) { return fieldHTML(f, '', 'pv_'); }).join('') +
        qs.map(function (q) { return questionHTML(q, '', true); }).join('') + '</div><p class="help">This is how registrars and the self-registration page see the form. Nothing here is saved.</p>';
      Array.prototype.forEach.call($('mPrevBody').querySelectorAll('input,select,textarea,button'), function (x) { x.disabled = true; });
    };
    var selS = m ? m.seriesId : pre ? pre.seriesId : '';
    var vaAreas = (L.geo().areas || []).filter(function (a) { return a.status !== 'off'; }).sort(function (a, b) { return L.areaPath(a.id).localeCompare(L.areaPath(b.id)); });
    var kidsOf = function (id) { return vaAreas.filter(function (a) { return a.parentId === id; }); };
    var leavesOf = function (id) { var k = kidsOf(id); return k.length ? [].concat.apply([], k.map(function (x) { return leavesOf(x.id); })) : [id]; };
    var allLeaves = vaAreas.filter(function (a) { return !kidsOf(a.id).length; }).map(function (a) { return a.id; });
    // 2.21: a new national meeting starts with every field ticked ("All", so fields added later join too)
    var startAll = st.va.indexOf('ALL') >= 0 || (!m && !(pre && ((pre.venueAreas || []).length || (pre.venues || []).length)));   // (a usual setup with its own centers keeps them)
    st.va = startAll ? allLeaves.slice() : [].concat.apply([], st.va.map(function (a) { return vaAreas.some(function (x) { return x.id === a; }) ? leavesOf(a) : []; })).filter(function (x, i, l) { return l.indexOf(x) === i; });
    var vaIsAll = function () { return allLeaves.length > 0 && allLeaves.every(function (x) { return st.va.indexOf(x) >= 0; }); };
    function vaHTML() {
      if (!vaAreas.length) return '<p class="l" style="margin-top:18px">Centers</p><p class="sub">Set up regions, zones and fields (Structure) so they can add their own centers.</p>';
      return vaInner();
    }
    function vaInner() {
      return '<p class="l" style="margin-top:18px">Who takes part</p><p class="help" style="margin-top:0">Every field is ticked: untick any region, zone or field that is not taking part. Fields added to Structure later join too while All fields stays on. They see this meeting and add their own centers, with two contact numbers and a team.' + (m && m.venues.length ? ' ' + m.venues.length + ' center' + (m.venues.length === 1 ? '' : 's') + ' added so far (on the meeting page).' : '') + '</p>' +
        findBox('#mVa', 'Find a region, zone or field', vaAreas.length, 9) + '<div class="chips va-chips" id="mVa">' + vaChips() + '</div>';
    }
    function vaChips() {
      var nOn = allLeaves.filter(function (x) { return st.va.indexOf(x) >= 0; }).length;
      return '<button type="button" class="ch va-all' + (vaIsAll() ? ' on' : nOn ? ' part' : '') + '" data-act="vaAll">All fields</button>' + vaAreas.map(function (a) {
        var lv = leavesOf(a.id), n = lv.filter(function (x) { return st.va.indexOf(x) >= 0; }).length;
        return '<button type="button" class="ch va-' + a.level + (n && n === lv.length ? ' on' : n ? ' part' : '') + '" data-act="vaT" data-id="' + esc(a.id) + '" title="' + esc(L.areaPath(a.id)) + '">' + esc(a.name) + ' <span class="sub" style="font-size:11px">' + a.level + '</span></button>';
      }).join('');
    }
    var body = (pre ? '<div class="state ok" style="margin-top:12px">Filled in from ' + esc(pre.typeName) + (pre.copyName ? ' (usual setup: ' + esc(pre.copyName) + ')' : '') + '. Check the dates and save; anything can still be changed for this meeting.</div>' : '') +
      '<label class="l">Meeting type</label><div style="display:flex;gap:8px"><select id="mSeries">' + myTypes.filter(function (s) { return s.status !== 'off' || s.id === selS; }).map(function (s) { return '<option value="' + esc(s.id) + '"' + (selS === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select>' +
      (isNatEdit() ? '<button type="button" class="btn ghost" data-act="newSeries">' + I.plus + 'Type</button>' : '') + '</div>' +
      '<label class="l">Who is it for?</label><div class="chips" id="mAud"></div><p class="help" style="margin-top:4px">Reports add up women\'s, men\'s and general meetings.</p>' +
      '<div style="display:flex;gap:10px"><div style="flex:1"><label class="l" for="mYear">Year</label><input id="mYear" inputmode="numeric" maxlength="4" value="' + esc(m ? m.year : pre && pre.year ? pre.year : String(new Date().getFullYear())) + '"></div>' +
      '</div><p class="sub" id="mNameLine" style="margin-top:8px">Name: <b id="mNameShow"></b> <button type="button" class="linkbtn" style="margin:0;padding:2px 4px" data-act="mNameEdit">Change</button></p>' +
      '<div id="mNameBox" class="hidden"><label class="l" for="mName">Name</label><input id="mName" value="' + esc(m ? m.name : '') + '"></div>' +
      '<div style="display:flex;gap:10px"><div style="flex:1"><label class="l" for="mStart">Starts</label><input id="mStart" type="date" value="' + esc(m ? m.startDate : pre ? pre.startDate : '') + '"></div>' +
      '<div style="flex:1"><label class="l" for="mEnd">Ends</label><input id="mEnd" type="date" value="' + esc(m ? m.endDate : pre ? pre.endDate : '') + '"></div></div>' +
      '<div id="vBlock"><label class="l">Centers <span class="sub">(where it is held: one or more)</span></label>' +
      (allF.length || allC.length ? '<div id="vList"></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button type="button" class="btn soft" data-act="vAdd">' + I.plus + 'Center</button>' +
        (ms.length ? '<select id="vCopy" style="flex:1;min-width:150px"><option value="">Copy centers from…</option>' + ms.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.short) + '</option>'; }).join('') + '</select>' : '') + '</div>' +
        '<p class="help">Type a center the field had before and it is used again, with its history.</p>'
        : '<p class="sub">Add your regions, zones and fields first (Structure screen).</p>') + '</div>' +
      (isNatEdit() ? '<div id="vaBlock">' + vaHTML() + '</div>' : '') +
      '<label class="check" style="margin-top:12px"><input type="checkbox" id="mDec"' + ((m && m.decisionsOn) || (!m && pre && pre.decisionsOn) ? ' checked' : '') + '><span>Record decisions at this meeting<small>Center Leaders and Assistants record them. Registrars never see them.</small></span></label>' +
      (!m && S.boot.zoomReady !== undefined && isNatEdit() ? '<label class="check" style="margin-top:12px"><input type="checkbox" id="mZoom"' + (pre && pre.zoom ? ' checked' : '') + '><span>Create a Zoom meeting for this<small>One Zoom meeting; each center gets its own join link. Field leaders fill in the email for their centers.</small></span></label>' +
        '<div id="mZoomBox" class="' + (pre && pre.zoom ? '' : 'hidden') + '" style="padding:2px 0 0 30px">' + (S.boot.zoomReady ? zoomFields({ start: pre && pre.zoom && pre.startDate ? pre.startDate + 'T' + (pre.zoom.time || '09:00') : '', duration: pre && pre.zoom ? pre.zoom.duration : 180 }) : '<p class="state warn" style="margin-top:8px">Zoom is not connected yet. The Super Admin uses <b>LivingSeed → Set up Zoom</b> in the Sheet. You can also add Zoom later from the meeting page.</p>') + '</div>' : '') +
      (!m && (ms.length || (pre && pre.copyFromId)) ? '<label class="l" for="mCopy">Copy the form (details asked and extra questions) from</label><select id="mCopy"><option value="">— None —</option>' +
        (pre && pre.copyFromId && !ms.some(function (x) { return x.id === pre.copyFromId; }) ? '<option value="' + esc(pre.copyFromId) + '" selected>' + esc(pre.copyName || 'Usual setup') + '</option>' : '') +
        ms.map(function (x) { return '<option value="' + esc(x.id) + '"' + (pre && pre.copyFromId === x.id ? ' selected' : '') + '>' + esc(x.short) + '</option>'; }).join('') + '</select>' : '') +
      '<p class="l" style="margin-top:18px">Details asked at this meeting</p><p class="help" style="margin-top:0">“Don\'t ask” only hides it here; nothing already known about a person is deleted.</p><div id="fList" class="card" style="padding:4px 12px"></div>' +
      '<p class="l" style="margin-top:18px">Extra questions for this meeting</p><div id="qList"></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" class="btn soft" data-act="qAdd">' + I.plus + 'Add question</button>' +
      '<button type="button" class="btn ghost" data-act="qForm">Copy from a Google Form</button></div>' +
      '<details class="more" id="mPrev"><summary>Preview the form</summary><div id="mPrevBody"></div></details>';
    L.openSheet(m ? 'Edit ' + m.short : 'New meeting', body, '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="mSave">' + (m ? 'Save' : 'Create meeting') + '</button>');
    drawQs(); drawFs(); if ($('vList')) drawVs();
    // 2.19.2: the name is made from the type and the year (or the month, for types held several times a year)
    var autoName = function () {
      var t = (M.series || []).filter(function (x) { return x.id === $('mSeries').value; })[0] || {}, y = $('mYear').value.trim(), sd = $('mStart').value;
      if (t.freq && t.freq !== 'yearly' && /^\d{4}-\d\d/.test(sd)) return t.name + ' · ' + MONTHS[Number(sd.slice(5, 7)) - 1] + ' ' + sd.slice(0, 4);
      return (t.name || '') + (y ? ' ' + y : '');
    };
    var showName = function () { if ($('mNameShow')) $('mNameShow').textContent = m && $('mNameBox').classList.contains('hidden') ? m.name : autoName(); };
    ['mSeries', 'mYear', 'mStart'].forEach(function (id) { $(id).addEventListener(id === 'mSeries' ? 'change' : 'input', showName); $(id).addEventListener('change', showName); });
    showName();
    // 2.19.1: national meetings: national ticks who takes part, they add the venues. Outreaches (and exclusive meetings): venues here.
    var kindOf = function () { var t = (M.series || []).filter(function (x) { return x.id === $('mSeries').value; })[0]; return t && t.kind === 'outreach' ? 'outreach' : 'national'; };
    var showBlocks = function () {
      var byAreas = isNatEdit() && kindOf() !== 'outreach' && $('vaBlock') && (!m || !m.venues.length || (m.venueAreas || []).length);
      if ($('vBlock')) $('vBlock').classList.toggle('hidden', !!byAreas);
      if ($('vaBlock')) $('vaBlock').classList.toggle('hidden', !byAreas && !(isNatEdit() && kindOf() !== 'outreach'));
    };
    showBlocks(); $('mSeries').addEventListener('change', showBlocks);
    // 2.20: who the meeting is for — chosen here by whoever creates it; it starts from the meeting type
    var typeAud = function () { var t = (M.series || []).filter(function (x) { return x.id === $('mSeries').value; })[0]; return (t && t.audience) || 'general'; };
    st.aud = m ? m.audience : typeAud(); st.audTouched = !!(m && m.audienceOwn);
    var drawAud = function () { $('mAud').innerHTML = [['women', 'Women only'], ['men', 'Men only'], ['general', 'Everyone (general)']].map(function (a) { return '<button type="button" class="ch' + (st.aud === a[0] ? ' on' : '') + '" data-act="mAud" data-v="' + a[0] + '">' + a[1] + '</button>'; }).join(''); };
    drawAud(); $('mSeries').addEventListener('change', function () { if (!st.audTouched) { st.aud = typeAud(); drawAud(); } });
    $('mPrev').addEventListener('toggle', function () { if (this.open) drawPreview(); });
    // names used at earlier meetings, so the same place is spelled the same way
    var sugDl = document.getElementById('vSug') || document.createElement('datalist'); sugDl.id = 'vSug'; ($('vList') ? $('vList').parentElement : $('sheetBody')).appendChild(sugDl);
    var fillSug = function (list) {
      M.vsug = list;
      sugDl.innerHTML = list.map(function (v) { return '<option value="' + esc(v.name) + '">' + esc((centerName(v.centerId) || '') + (v.last ? ' · ' + v.last : '')) + '</option>'; }).join('');
    };
    if (M.vsug) fillSug(M.vsug); else api('venueSuggestions').then(fillSug).catch(function () {});
    if ($('vList')) $('vList').addEventListener('change', function (e) {
      if (!e.target.classList.contains('vname') || !M.vsug) return;
      var hit = M.vsug.filter(function (v) { return v.name.toLowerCase() === e.target.value.trim().toLowerCase(); })[0];
      if (!hit) return;
      e.target.value = hit.name;
      var row = e.target.closest('.vrow'), loc = row.querySelector('.vloc'), hf = fieldOfC(hit.centerId);
      if (row.querySelector('.vfield') && hf && allF.indexOf(hf) >= 0) row.querySelector('.vfield').value = hf;   // 2.20: the field it belongs to (the server uses that center again)
      if (row.querySelector('.vpick') && allC.some(function (c) { return c.id === hit.centerId; })) row.querySelector('.vpick').value = hit.centerId;
      if (!loc.value && hit.location) loc.value = hit.location;
    });
    if ($('vCopy')) $('vCopy').onchange = function () {
      var sel = this; if (!sel.value) return;
      api('meetingGet', sel.value).then(function (x) {
        st.venues = x.venues.filter(function (v) { return isNatEdit() || allF.indexOf(v.fieldId || fieldOfC(v.centerId)) >= 0; }).map(function (v) { return { name: v.name, centerId: v.centerId, fieldId: v.fieldId || fieldOfC(v.centerId), location: v.location }; }); drawVs(); sel.value = '';
        toast(st.venues.length + ' center' + (st.venues.length === 1 ? '' : 's') + ' copied from ' + x.short);
      }).catch(function (e) { toast(e.message, true); });
    };
    S.sheetHandler = function (act, el) {
      if (act === 'mAud') { st.aud = el.dataset.v; st.audTouched = true; drawAud(); return true; }
      if (act === 'mNameEdit') { $('mNameBox').classList.remove('hidden'); $('mNameLine').classList.add('hidden'); if (!$('mName').value) $('mName').value = autoName(); $('mName').focus(); return true; }
      if (act === 'vaAll') { st.va = vaIsAll() ? [] : allLeaves.slice(); $('mVa').innerHTML = vaChips(); return true; }
      if (act === 'vaT') {
        var lv2 = leavesOf(el.dataset.id), all = lv2.every(function (x) { return st.va.indexOf(x) >= 0; });
        if (all) st.va = st.va.filter(function (x) { return lv2.indexOf(x) < 0; }); else lv2.forEach(function (x) { if (st.va.indexOf(x) < 0) st.va.push(x); });
        $('mVa').innerHTML = vaChips(); return true;
      }
      if (act === 'vAdd') { st.venues = readVs(); var lastF = st.venues.length ? st.venues[st.venues.length - 1].fieldId : ''; st.venues.push({ name: '', centerId: noFields && allC.length ? allC[0].id : '', fieldId: lastF || allF[0] || '', location: '' }); drawVs(); var ins = $('vList').querySelectorAll('.vname'); ins[ins.length - 1].focus(); return true; }
      if (act === 'vDel') { st.venues = readVs(); st.venues.splice(Number(el.dataset.i), 1); drawVs(); return true; }
      if (act === 'qAdd') { st.questions = readQs(); st.questions.push({ label: '', type: 'text', options: '', required: false }); drawQs(); return true; }
      if (act === 'qDel') { st.questions = readQs(); st.questions.splice(Number(el.dataset.i), 1); drawQs(); return true; }
      if (act === 'qUp' || act === 'qDown') {
        st.questions = readQs(); var i = Number(el.dataset.i), j = act === 'qUp' ? i - 1 : i + 1;
        if (j < 0 || j >= st.questions.length) return true;
        var tq = st.questions[i]; st.questions[i] = st.questions[j]; st.questions[j] = tq; drawQs();
        if ($('mPrev').open) drawPreview(); return true;
      }
      if (act === 'fState') { st.fields[el.dataset.k] = el.dataset.v; st.fieldsTouched = true; drawFs(); if ($('mPrev').open) drawPreview(); return true; }
      if (act === 'qForm') {
        var link = prompt('Paste the Google Form link (e.g. the MLR 2026 form). Its meeting questions are copied; name, phones, church, center and so on are always asked anyway.');
        if (!link) return true;
        busy(el, true, 'Reading the form…');
        api('formQuestions', link.trim()).then(function (r) {
          busy(el, false);
          st.questions = readQs().filter(function (q) { return String(q.label).trim(); }).concat(r.questions.map(function (q) { return { label: q.label, type: q.type, options: q.options.join('\n'), required: q.required }; }));
          if ($('mCopy')) { $('mCopy').value = ''; $('qList').style.opacity = 1; }
          drawQs(); toast(r.questions.length + ' question' + (r.questions.length === 1 ? '' : 's') + ' copied from “' + r.title + '”');
        }).catch(function (e) { busy(el, false); toast(e.message, true); });
        return true;
      }
      if (act === 'newSeries') {
        var n = prompt('Name of the new meeting type (e.g. Men Summit). How often and its usual setup are set under Meetings › Meeting types.'); if (!n) return true;
        api('seriesSave', { name: n, short: n }).then(function (r) { M.series = null; return loadBasics().then(function () { var sel = $('mSeries'); sel.innerHTML = M.series.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === r.id ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join(''); toast('Series added'); }); }).catch(function (e) { toast(e.message, true); });
        return true;
      }
    };
    $('qList').addEventListener('change', function (e) {
      if (!e.target.classList.contains('qtype')) return;
      st.questions = readQs(); drawQs();
      if ($('mPrev').open) drawPreview();
    });
    if ($('mCopy')) { $('mCopy').addEventListener('change', function () { $('qList').style.opacity = this.value ? .4 : 1; }); if ($('mCopy').value) $('qList').style.opacity = .4; }
    if ($('mZoom')) $('mZoom').addEventListener('change', function () { $('mZoomBox').classList.toggle('hidden', !this.checked); if (this.checked && $('zStart') && !$('zStart').value && $('mStart').value) $('zStart').value = $('mStart').value + 'T09:00'; });
    $('mSave').onclick = function () {
      var btn = this;
      var vShown = !!$('vList') && !$('vBlock').classList.contains('hidden');
      var venues = vShown ? readVs().filter(function (v) { return v.name.trim(); }) : (!m && pre && pre.venues ? pre.venues.slice() : null);
      var copy = $('mCopy') && $('mCopy').value;
      var p = { id: m ? m.id : '', seriesId: $('mSeries').value, year: $('mYear').value, name: !$('mNameBox').classList.contains('hidden') ? $('mName').value : m ? m.name : '', startDate: $('mStart').value, endDate: $('mEnd').value,
        venues: venues === null ? undefined : venues.map(function (v) {   // 2.17: contact numbers come with the usual venues
          var pv = pre && pre.venues ? pre.venues.filter(function (x) { return (x.centerId === v.centerId || (x.fieldId && x.fieldId === v.fieldId)) && String(x.name).toLowerCase() === String(v.name).trim().toLowerCase(); })[0] : null;
          if (pv) { v.contact1 = pv.contact1; v.contact2 = pv.contact2; } return v;
        }), decisionsOn: $('mDec').checked, audience: st.aud };
      if (!m && pre && pre.teamFromId) p.teamFromId = pre.teamFromId;
      if (isNatEdit() && $('mVa') && !$('vaBlock').classList.contains('hidden')) p.venueAreas = vaIsAll() ? ['ALL'] : st.va;
      // 2.22: nothing ticked (new or changed): only national adds this meeting's centers, on the meeting page
      if (p.venueAreas && !p.venueAreas.length && !(!m && venues && venues.length) && !confirm('No region, zone or field is ticked, so no field will see this meeting or add centers to it.\n\nOnly national can add its centers, on the meeting page (Add a center).' + (m && m.venues.length ? ' The ' + m.venues.length + ' center' + (m.venues.length === 1 ? '' : 's') + ' already added stay.' : '') + '\n\nSave anyway?')) return;
      if (copy) p.copyFromId = copy; else p.questions = readQs();
      if (!copy || st.fieldsTouched) p.fieldState = st.fields;
      if (contactWarn() && !confirm('No phone, email or PH Code is asked at this meeting, so the app cannot tell when someone has come before. Save anyway?')) return;
      // 2.16: choices renamed after people answered: offer to change their answers too, so reports do not show two names
      var ans = (m && m.answered) || {}, notes = [];
      (p.questions || []).forEach(function (q) {
        if (!q.id || !q.orig || QCH.indexOf(q.type) < 0 || q.type === 'yesno') return;
        var now = String(q.options || '').split('\n').map(function (x) { return x.trim(); }).filter(String), ren = [];
        q.orig.forEach(function (o, k) {
          var n2 = now[k], cnt = ans[q.id + '|' + o] || 0;
          if (!cnt || now.indexOf(o) >= 0) return;
          if (n2 && q.orig.indexOf(n2) < 0) ren.push({ from: o, to: n2, n: cnt });
          else notes.push('“' + o + '” (' + q.label + ') was chosen by ' + cnt + ' and is removed: those answers stay in reports.');
        });
        if (ren.length && confirm('You renamed ' + ren.map(function (r) { return '“' + r.from + '” to “' + r.to + '” (' + r.n + ' answered)'; }).join(', ') + ' in “' + q.label + '”.\n\nChange those earlier answers to the new name too? (Cancel keeps the old answers as they are.)')) q.renames = ren.map(function (r) { return { from: r.from, to: r.to }; });
      });
      if (notes.length && !confirm(notes.join('\n') + '\n\nSave?')) return;
      busy(btn, true);
      var zw = !m && $('mZoom') && $('mZoom').checked && S.boot.zoomReady ? readZoomFields() : null;
      if (zw && !zw.zoomId && !zw.start) { var sd = $('mStart').value; if (sd) zw.start = sd + 'T09:00'; else return toast('Give the Zoom start date and time, or the meeting dates.', true); }
      (zw ? zoomOverlapOk(zw) : Promise.resolve(true)).then(function (go) {
        if (!go) { busy(btn, false); throw { quiet: true }; }
        return api('meetingSave', p);
      }).then(function (r) {
        if (!zw) return r;
        busy(btn, true, 'Creating the Zoom meeting…');
        return api('zoomSave', r.id, zw).then(function () { toast('Meeting and Zoom created'); return r; }, function (e) { toast('Meeting created, but Zoom: ' + e.message, true); return r; });
      }).then(function (r) { L.closeSheet(); if (!zw) toast(m ? 'Saved' : 'Meeting created'); M.meetings = null; if (!m) M.justCreated = r.id; location.hash = zw ? '#/zoom/' + r.id : '#/meeting/' + r.id; L.route(); })
        .catch(function (e) { busy(btn, false); if (!e.quiet) toast(e.message, true); });
    };
  }

  /* ================= check-in ================= */
  var CI = null;
  function qKey(mid) { return 'ls_q_' + mid; }
  function loadQueue(mid) { try { return JSON.parse(L.sget(qKey(mid)) || '[]'); } catch (e) { return []; } }
  function saveQueue() { if (CI) L.sset(qKey(CI.mid), JSON.stringify(CI.queue), S.session && S.session.notMine ? 'session' : 'local'); paintSync(); }

  L.views.checkin = function (mid) {
    loading('Getting the meeting and the people list…');
    Promise.all([api('checkinData', mid), loadIndex(true, isPrac(mid)), loadBasics()]).then(function (r) {
      var d = r[0];
      CI = { mid: mid, d: d, regs: {}, decs: {}, queue: loadQueue(mid), venue: L.sget('ls_venue_' + mid) || d.myVenues[0] };
      if (d.myVenues.indexOf(CI.venue) < 0) CI.venue = d.myVenues[0];
      d.regs.forEach(function (x) { CI.regs[x.personId] = x; });
      d.decisions.forEach(function (x) { (CI.decs[x.regId] = CI.decs[x.regId] || []).push(x.typeId); });
      CI.queue.forEach(applyQueuedLocally);
      setTitle('Registration desk', d.meeting.short);
      drawCheckin();
      pump();
    }).catch(fail);
  };
  function drawCheckin() {
    var d = CI.d, mine = Object.keys(CI.regs).filter(function (k) { return CI.regs[k].venueId === CI.venue; }).length;
    view(pracBar(CI.mid) + (d.meeting.status !== 'open' ? '<div class="state bad">This meeting is ' + (d.meeting.status === 'closed' ? 'closed' : 'not open yet') + '. You can look, but not register.</div>' : '') +
      (d.myVenues.length > 1 ? '<p class="sub" style="margin-bottom:6px">I am working at</p><div class="chips" style="margin-bottom:10px">' + d.myVenues.map(function (v) { return '<button class="ch' + (v === CI.venue ? ' on' : '') + '" data-act="ciVenue" data-v="' + esc(v) + '">' + esc(venueName(v)) + '</button>'; }).join('') + '</div>'
        : '<p class="sub" style="margin-bottom:8px">Registering at <b>' + esc(venueName(CI.venue)) + '</b></p>') +
      '<div class="ci-stats"><div><b id="ciCount">' + mine + '</b><span>Registered here</span></div><div><b id="ciAll">' + Object.keys(CI.regs).length + '</b><span>All centers</span></div>' +
      '<div><b>' + M.idx.people.length + '</b><span>On the list</span></div></div>' +
      '<div id="ciSync" class="state warn hidden" style="margin-top:10px"></div>' +
      '<div class="searchbox"><span class="sic">' + I.search + '</span><input id="ciQ" type="search" placeholder="Search name or phone…" autocomplete="off" enterkeyhint="search"></div>' +
      '<div id="ciList" class="list"></div>' +
      (d.canAdd ? '<button class="btn wide soft" style="margin-top:14px" data-act="ciNew">' + I.plus + 'New person (never came before)</button>' : '') +
      '<div id="ciMine"></div><div id="ciVen"></div>');
    var t; $('ciQ').addEventListener('input', function () { clearTimeout(t); t = setTimeout(drawResults, 90); });
    drawResults(); paintSync();
  }
  function drawResults() {
    var q = $('ciQ') ? $('ciQ').value : '';
    var el = $('ciList'); if (!el) return;
    if (norm(q).length < 2) {
      el.innerHTML = '<div class="hint" style="padding:18px 12px">Type at least 2 letters of a name, or part of a phone number.</div>';
      drawDeskExtras(false);
      return;
    }
    drawDeskExtras(true);
    var hits = searchPeople(M.idx.people, q), more = hits.length >= 60;
    el.innerHTML = hits.length ? '<div class="ci-found">' + (more ? '60+ found' : hits.length + ' found') + (hits.length > 12 ? ' · keep typing (surname, or part of a phone number) to narrow it' : '') + '</div>' + hits.map(personItem).join('') : '<div class="hint">No one found for “' + esc(q) + '”.' + (CI.d.canAdd ? '<br><br><button class="btn soft" data-act="ciNew">Register as a new person</button>' : '') + '</div>';
  }
  function venueOf(id) { return (CI && CI.d.venues || []).filter(function (v) { return v.id === id; })[0]; }
  function venueName(id) { var v = venueOf(id); return v ? v.name : ''; }
  function regPlace(r) { return venueName(r.venueId) || centerName(r.centerId); }
  function personById(id) { return M.idx.people.filter(function (p) { return p.id === id; })[0]; }
  function personItem(p) {
    var r = CI.regs[p.id];
    var st = r ? '<span class="pill ' + (r.pending ? 'a' : 'g') + '">' + (r.pending ? 'Saving…' : '✓ ' + esc(regPlace(r))) + '</span>' : '';
    return '<button class="item" data-act="ciOpen" data-id="' + esc(p.id) + '"><div class="av' + (r ? ' reg' : '') + '">' + esc(L.initials(p.name)) + '</div><div class="t"><div class="n">' + esc(p.name) + '</div>' +
      '<div class="m">' + esc([p.phone1 || p.phone2, p.church].filter(Boolean).join(' · ')) + '</div><div style="margin-top:4px">' + chips(p.meetingIds) + '</div></div>' + st + '</button>';
  }

  function ciSheet(p) {
    var d = CI.d, r = p ? CI.regs[p.id] : null;
    var editing = !!r, canEditReg = r && r.mine && (r.byId === S.boot.me.id || d.canCorrect) && !r.pending;
    var otherCenter = r && !r.mine;
    var fields = meetingFields(d.meeting, M.idx.fields);
    var vals = p || {};
    // 2.22: a new person at a women only (or men only) meeting: only that gender is offered, already chosen
    var onlyG = d.meeting.audience === 'women' ? 'Female' : d.meeting.audience === 'men' ? 'Male' : '';
    if (onlyG && !p) { fields = fields.map(function (f) { if (f.k !== 'gender') return f; var c = {}; for (var k in f) c[k] = f[k]; c.o = [onlyG]; return c; }); vals = { gender: onlyG }; }
    var title = r && r.title ? r.title : (p ? p.title : '');
    var answers = r && r.answers ? r.answers : {};
    var decOn = d.canRecordDecisions && !(r && r.pending);
    var myDecs = r && CI.decs[r.id] ? CI.decs[r.id] : [];
    var state = '';
    if (r) state = '<div class="state ' + (otherCenter ? 'warn' : 'ok') + '"><b>' + (r.pending ? 'Saving…' : 'Already registered') + '</b> at ' + esc(regPlace(r)) + (r.by ? ' by ' + esc(r.by) : '') + (r.at && !r.pending ? ' · ' + esc(String(r.at).slice(0, 16)) : '') + '</div>';
    var detailsOpen = !p || (!editing && fields.some(function (f) { return f.req && !vals[f.k]; }));
    var body = state + (p ? '<div style="margin:12px 0 4px">' + chips(p.meetingIds) + '</div>' + (contactLinks(p) ? '<div style="margin-top:6px">' + contactLinks(p) + '</div>' : '') : '<p class="help" style="margin-top:12px">Fill in the details. The app warns you if this person may already be on the list.</p>') +
      (otherCenter ? '' :
        (d.venues.length > 1 ? '<div class="fld" id="ciVenueF"><label class="l">Center <span class="sub">(where they attend)</span></label><div class="chips" data-one="1" id="ciVenues">' + d.venues.map(function (v) {
          var on = v.id === (r ? r.venueId : CI.venue);
          return '<button type="button" class="ch' + (on ? ' on' : '') + '" data-act="chip" data-v="' + esc(v.id) + '">' + esc(v.name) + '</button>'; }).join('') + '</div></div>' : '') +
        (titleAsked(d.meeting) ? '<div class="fld" data-k="title"><label class="l">Title' + (d.meeting.fieldState && d.meeting.fieldState.title === 'req' ? ' <span style="color:var(--red)">*</span>' : '') + '</label><div class="chips" data-one="1">' + M.idx.titles.map(function (t) { return '<button type="button" class="ch' + (t === title ? ' on' : '') + '" data-act="chip" data-v="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div></div>' : '') +
        d.meeting.questions.map(function (q) { return questionHTML(q, answers[q.id]); }).join('') +
        (decOn && editing ? '<div class="fld"><label class="l">Decisions</label><div class="chips" id="ciDecs">' + d.decisionTypes.map(function (t) { return '<button type="button" class="ch' + (myDecs.indexOf(t.id) >= 0 ? ' on' : '') + '" data-act="chip" data-v="' + esc(t.id) + '">' + esc(t.name) + (t.scope === 'center' ? ' ·' : '') + '</button>'; }).join('') + '</div><p class="help">Only leaders and assistants see this.</p></div>' : '') +
        (decOn && !editing ? '<div class="fld"><label class="l">Decisions <span class="sub">(if any)</span></label><div class="chips" id="ciDecs">' + d.decisionTypes.map(function (t) { return '<button type="button" class="ch" data-act="chip" data-v="' + esc(t.id) + '">' + esc(t.name) + '</button>'; }).join('') + '</div></div>' : '') +
        // 2.16: an existing person's details open in their own pop-up (not further down), so nobody misses them
        (p ? '<button type="button" class="btn ' + (detailsOpen ? 'warnb' : 'soft') + ' wide det-open" data-act="ciDet">' + (detailsOpen ? 'Some details are missing: fill them in' : 'Details' + (d.canEditPerson ? ' · check and correct' : '')) + ' ›</button>' +
          '<div class="detpop" hidden><div class="detpop-in"><div class="detpop-h"><b>Details of ' + esc(p.name) + '</b><button type="button" class="btn" data-act="ciDetDone">Done</button></div>' : '<div>') +
        fields.map(function (f) { return fieldHTML(f, vals[f.k], 'cf_'); }).join('') + (p ? '<button type="button" class="btn wide" style="margin-top:14px" data-act="ciDetDone">Done</button></div></div>' : '</div><div id="ciMatch"></div>'));
    var foot = otherCenter ? '<button class="btn ghost" data-act="closeSheet">Close</button>'
      : editing ? (canEditReg ? '<button class="btn danger" data-act="ciUndo">Undo</button><button class="btn" id="ciGo">Save changes</button>' : '<button class="btn ghost" data-act="closeSheet">Close</button>')
        : '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="ciGo">' + (CI.d.meeting.status === 'open' ? 'Register' : 'Meeting not open') + '</button>';
    L.openSheet(p ? p.name : 'New person', body, foot);
    var box = $('sheetBody');
    if (!p) {
      var mt; box.addEventListener('input', function () { clearTimeout(mt); mt = setTimeout(function () { showMatches(readFields(box)); }, 250); });
    }
    if (editing && !canEditReg && !otherCenter) Array.prototype.forEach.call(box.querySelectorAll('input,button.ch'), function (x) { x.disabled = true; });
    S.sheetHandler = function (act, el) {
      if (act === 'ciDet') { var pp = box.querySelector('.detpop'); if (pp) { pp.hidden = false; pp.querySelector('.detpop-in').scrollTop = 0; } return true; }
      if (act === 'ciDetDone') {
        var pd = box.querySelector('.detpop'); if (pd) pd.hidden = true;
        var bt = box.querySelector('.det-open'), left = fields.filter(function (x) { return x.req && !readFields(box)[x.k]; }).length;
        if (bt) { bt.className = 'btn ' + (left ? 'warnb' : 'soft') + ' wide det-open'; bt.textContent = (left ? 'Some details are missing: fill them in' : 'Details' + (d.canEditPerson ? ' · check and correct' : '')) + ' ›'; }
        return true;
      }
      if (act === 'useMatch') { L.closeSheet(); ciSheet(personById(el.dataset.id)); return true; }
      if (act === 'ciUndo') {
        if (!confirm('Undo this registration?')) return true;
        busy(el, true, 'Undoing…');
        api('undoRegistration', r.id).then(function () { delete CI.regs[p.id]; L.closeSheet(); toast('Registration undone'); drawCheckin(); }).catch(function (e) { busy(el, false); toast(e.message, true); });
        return true;
      }
    };
    var go = $('ciGo');
    if (go) go.onclick = function () {
      if (CI.d.meeting.status !== 'open') return toast('The meeting is not open.', true);
      // 2.16: required details and questions apply to new registrations; changing an earlier one is never blocked by them
      var miss = editing ? [] : markMissing(box, fields, d.meeting.questions);
      var f = readFields(box);
      if (!editing && titleAsked(d.meeting) && d.meeting.fieldState && d.meeting.fieldState.title === 'req' && !f.title) miss.push('Title');
      if (!f.first_name || !f.last_name) miss.unshift('First and last name');
      if (!f.gender) miss.push('Gender');
      miss = miss.filter(function (x, i) { return miss.indexOf(x) === i; });
      if (miss.length) { var pop = box.querySelector('.detpop'); if (pop && fields.some(function (x) { return miss.indexOf(x.l) >= 0; })) pop.hidden = false; return toast('Please fill: ' + miss.join(', '), true); }
      var person = {};
      Object.keys(f).forEach(function (k) { if (k !== 'title' && (!p || String(f[k] || '') !== String(p[k] || ''))) person[k] = f[k]; });
      var decs = $('ciDecs') ? Array.prototype.map.call($('ciDecs').querySelectorAll('.ch.on'), function (b) { return b.dataset.v; }) : undefined;
      if (!p) {
        var lm = localMatches(f, M.idx.people);
        if (lm.strong.length && !S.confirmNew) { showMatches(f, true); return toast('This may already be someone on the list. Choose below.', true); }
      }
      S.confirmNew = false;
      var aud = d.meeting.audience;   // 2.22: men are not registered at a women only meeting, nor women at a men only one
      if ((!editing || f.gender !== (p || {}).gender) && ((aud === 'women' && f.gender === 'Male') || (aud === 'men' && f.gender === 'Female')))
        return toast(aud === 'women' ? 'This meeting is for women only. Men cannot be registered here.' : 'This meeting is for men only. Women cannot be registered here.', true);
      var vOn = $('ciVenues') ? $('ciVenues').querySelector('.ch.on') : null;
      if ($('ciVenues') && !vOn) return toast('Choose the center.', true);
      var venueId = vOn ? vOn.dataset.v : (r ? r.venueId : CI.venue) || (d.venues[0] || {}).id;
      var payload = { clientId: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), meetingId: CI.mid, venueId: venueId,
        personId: p ? p.id : '', person: person, title: f.title || '', answers: readAnswers(box), confirmedNew: true };
      if (decs !== undefined) payload.decisions = decs;
      if (editing) payload.regId = r.id;
      enqueue(payload, p, f);
      L.closeSheet();
      celebrate(p ? p.name : fullName(f), editing ? 'Saved' : venueName(payload.venueId));
      if ($('ciQ')) { $('ciQ').value = ''; drawResults(); setTimeout(function () { $('ciQ') && $('ciQ').focus(); }, 700); }
    };
  }
  function showMatches(f, loud) {
    var el = $('ciMatch'); if (!el) return;
    var lm = localMatches(f, M.idx.people);
    var list = lm.strong.concat(lm.name);
    el.innerHTML = list.length ? '<div class="state ' + (lm.strong.length ? 'warn' : 'ok') + '" style="margin-top:12px"><b>This may already be:</b>' + list.map(function (x) {
      return '<div style="display:flex;align-items:center;gap:8px;margin-top:8px"><div style="flex:1"><b>' + esc(x.p.name) + '</b><br><small>Same ' + esc(x.why.join(', ')) + ' · ' + esc(x.p.phone1 || x.p.phone2 || '') + '</small><br>' + chips(x.p.meetingIds) + '</div>' +
        '<button type="button" class="btn soft" data-act="useMatch" data-id="' + esc(x.p.id) + '">Use this person</button></div>';
    }).join('') + '<button type="button" class="linkbtn" data-act="notThem">No, it\'s someone else</button></div>' : '';
    if (loud && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function celebrate(name, sub) {
    var d = $('celebrate'); if (!d) { d = document.createElement('div'); d.id = 'celebrate'; d.className = 'celebrate'; document.body.appendChild(d); }
    d.innerHTML = '<div><div class="ring">' + I.check + '</div><h3>' + esc(name) + '</h3><p>' + esc(sub || '') + '</p></div>';
    d.classList.add('show'); setTimeout(function () { d.classList.remove('show'); }, 850);
    if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) {}
  }

  /* --- background saving (works through network cuts) --- */
  function applyQueuedLocally(q) {
    var pid = q.payload.personId || q.tmpId;
    if (!q.payload.personId && !personById(q.tmpId)) {
      var np = { id: q.tmpId, meetingIds: [], title: q.fields.title || '' };
      M.idx.fields.forEach(function (f) { np[f.k] = q.fields[f.k] || ''; });
      prepPerson(np); M.idx.people.unshift(np);
    }
    if (!q.payload.regId) CI.regs[pid] = { id: 'pending', personId: pid, venueId: q.payload.venueId, centerId: (venueOf(q.payload.venueId) || {}).centerId || q.payload.centerId, by: S.boot.me.name, byId: S.boot.me.id, at: '', title: q.payload.title, answers: q.payload.answers, mine: true, pending: true };
  }
  function enqueue(payload, p, f) {
    var q = { payload: payload, tmpId: p ? '' : 'tmp-' + payload.clientId, fields: f, name: p ? p.name : fullName(f) };
    if (p && payload.person) { Object.keys(payload.person).forEach(function (k) { p[k] = payload.person[k]; }); prepPerson(p); }
    CI.queue.push(q); saveQueue(); applyQueuedLocally(q); refreshCount();
    if (payload.decisions && payload.regId) CI.decs[payload.regId] = payload.decisions.slice();
    pump();
  }
  var pumping = false;
  /* 2.17: entries go up to 10 at a time; nothing is thrown away because the server was busy — it is kept and sent again. */
  var RETRY_CODES = ['NETWORK', 'BUSY', 'ERROR'];
  function pumpDone(q, res) {
    var pid = q.payload.personId || q.tmpId;
    if (res.duplicate) {
      toast(q.name + ' was already registered at ' + res.duplicate.center + ' by ' + res.duplicate.by + '. Not added twice.', true);
      CI.regs[pid] = { id: res.duplicate.regId, personId: pid, centerId: '', venueId: '', by: res.duplicate.by, mine: res.duplicate.mine };
    } else if (res.reg) {
      if (q.tmpId) { var tp = personById(q.tmpId); if (tp) { tp.id = res.person.id; } delete CI.regs[q.tmpId]; pid = res.person.id; }
      CI.regs[pid] = res.reg;
      if (q.payload.decisions) CI.decs[res.reg.id] = q.payload.decisions.slice();
    }
  }
  function pumpDrop(q, e) {
    delete CI.regs[q.payload.personId || q.tmpId];
    toast('Not saved: ' + q.name + ' — ' + e.message, true);
  }
  function pumpLater(ms) { paintSync(); setTimeout(pump, ms + Math.floor(Math.random() * 4000)); }
  function pump() {
    if (pumping || !CI || !CI.queue.length) return paintSync();
    if (!navigator.onLine) return paintSync();
    pumping = true; paintSync();
    var batch = !M.noBatch && CI.queue.length > 1 ? CI.queue.slice(0, 10) : [CI.queue[0]];
    S.quietCall = true;
    var call = batch.length > 1 ? api('registerBatch', batch.map(function (q) { return q.payload; })) : api('register', batch[0].payload).then(function (r) { return [{ ok: true, result: r }]; });
    call.then(function (out) {
      var keep = [];
      batch.forEach(function (q, i) {
        var o = out[i] || { ok: false, code: 'ERROR', error: 'No answer' };
        if (o.ok) return pumpDone(q, o.result);
        q.tries = (q.tries || 0) + 1;
        if (RETRY_CODES.indexOf(o.code) >= 0 && q.tries < 8) keep.push(q); else pumpDrop(q, o);
      });
      CI.queue = keep.concat(CI.queue.slice(batch.length)); saveQueue();
      pumping = false; refreshCount(); drawResultsIfIdle();
      if (keep.length) pumpLater(3000); else pump();
    }).catch(function (e) {
      pumping = false;
      if (batch.length > 1 && /Unknown action/.test(e.message)) { M.noBatch = true; return pump(); }   // older server: one at a time
      if (e.code === 'NETWORK' || e.code === 'BUSY') return pumpLater(e.code === 'BUSY' ? 3000 : 6000);
      var q = batch[0]; q.tries = (q.tries || 0) + 1;
      if (e.code === 'ERROR' && q.tries < 8) return pumpLater(5000);
      CI.queue.shift(); saveQueue(); pumpDrop(q, e);
      drawResultsIfIdle(); pump();
    });
  }

  /* 2.16.2: under the search, while nobody is being searched for: "My registrations", and "By venue" for field leaders and up. */
  function hhmm(at) { var t = String(at || ''); return t.length >= 16 ? (t.slice(0, 10) === todayStr() ? t.slice(11, 16) : t.slice(5, 10).replace('-', '/') + ' ' + t.slice(11, 16)) : ''; }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function drawDeskExtras(searching) {
    var mineEl = $('ciMine'), venEl = $('ciVen'); if (!mineEl || !CI) return;
    if (searching) { mineEl.innerHTML = ''; if (venEl) venEl.innerHTML = ''; return; }
    var me = S.boot.me.id, today = todayStr();
    var mine = Object.keys(CI.regs).map(function (k) { return CI.regs[k]; }).filter(function (r) { return r.byId === me; })
      .sort(function (a, b) { return (b.pending ? 'z' : String(b.at)).localeCompare(a.pending ? 'z' : String(a.at)); });
    var nToday = mine.filter(function (r) { return r.pending || String(r.at).slice(0, 10) === today; }).length;
    var many = CI.d.myVenues.length > 1, show = CI.showAllMine ? mine : mine.slice(0, 15);
    mineEl.innerHTML = '<div class="card desk-card"><div class="rhead"><b>My registrations</b><span class="sub">Today <b>' + nToday + '</b> · All <b>' + mine.length + '</b></span></div>' +
      (mine.length ? '<div class="mine-list">' + show.map(function (r) {
        var p = personById(r.personId) || { name: '…' };
        return '<button class="mine-row" data-act="ciOpen" data-id="' + esc(r.personId) + '"><span class="mn">' + esc(p.name) + ((p.phone1 || p.phone2) ? '<span class="mp">' + esc(p.phone1 || p.phone2) + '</span>' : '') + '</span>' +
          '<span class="mm">' + esc([many ? venueName(r.venueId) : '', r.pending ? 'Saving…' : hhmm(r.at)].filter(Boolean).join(' · ')) + '</span></button>';
      }).join('') + '</div>' + (mine.length > show.length ? '<button class="linkbtn" data-act="ciMineAll">Show all ' + mine.length + '</button>' : '')
        : '<p class="sub" style="margin-top:4px">People you register at this meeting show here.</p>') + '</div>';
    var vt = CI.d.venueTotals;
    if (!venEl || !vt || !vt.length) { if (venEl) venEl.innerHTML = ''; return; }
    var cnt = {}; Object.keys(CI.regs).forEach(function (k) { var r = CI.regs[k]; if (r.venueId) cnt[r.venueId] = (cnt[r.venueId] || 0) + 1; });
    var rows = vt.map(function (id) { return { name: venueName(id), n: cnt[id] || 0 }; }).sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
    var max = Math.max.apply(null, rows.map(function (x) { return x.n; }).concat([1])), tot = rows.reduce(function (a, x) { return a + x.n; }, 0);
    venEl.innerHTML = '<div class="card desk-card"><div class="rhead"><b>By center</b><span class="sub">All <b>' + tot + '</b></span></div><div class="bars">' + rows.map(function (x) {
      return '<div class="brow"><div class="bl"><div class="bn">' + esc(x.name) + '</div><div class="bv"><b>' + x.n + '</b></div></div><div class="bt"><div class="bf grad" style="width:' + Math.round(x.n / max * 100) + '%"></div></div></div>';
    }).join('') + '</div></div>';
  }
  /* 2.16.2: "Registrars at work" for leaders (meeting page and Report): who registered, where, today, and how long ago. */
  function agoText(last, now) {
    var p = function (t) { var m = String(t || '').match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : NaN; };
    var mins = Math.round((p(now) - p(last)) / 60000);
    if (isNaN(mins)) return '';
    if (mins < 1) return 'just now'; if (mins < 60) return mins + ' min ago';
    if (mins < 24 * 60) return Math.floor(mins / 60) + ' h ago';
    return String(last).slice(0, 10);
  }
  function drawRegistrars(rep, elId, cid, people) {
    var el = $(elId); if (!el || !rep || !rep.registrars) return;
    M.raRep = rep; M.raEl = elId; M.raCenter = cid;
    var list = rep.registrars.filter(function (x) { return !people || (x.key !== 'import' && x.key !== 'self'); });
    var today = list.reduce(function (a, x) { return a + (x.today || 0); }, 0);
    if (!list.length) { el.innerHTML = people ? '' : '<div class="card" style="margin-top:12px"><b>Registrars</b><p class="sub">Nothing yet.</p></div>'; return; }
    var show = list;   // all rows are drawn; past 8 they stay folded until "Show all" or a search
    el.innerHTML = '<div class="card" style="margin-top:12px"><div class="rhead"><b>Registrars at work</b><span class="sub">Today <b>' + today + '</b></span></div>' +
      '<p class="sub" style="margin:2px 0 6px">Tap a name to see who they registered.</p>' + findBox('#' + elId + ' .ra-list', 'Find a registrar', list.length, 9) + '<div class="ra-list' + (M.raAll ? ' all' : '') + '">' + show.map(function (x, ix) {
        var ago = x.last ? agoText(x.last, rep.now) : '';
        return '<button class="ra-row' + (ix >= 8 ? ' ra-more' : '') + '" data-act="raOpen" data-k="' + esc(x.key) + '" data-m="' + esc(rep.meeting.id) + '" data-c="' + esc(cid || '') + '"><div class="ra-t"><div class="n">' + esc(x.name) + '</div>' +
          '<div class="m">' + esc([(x.venues || []).slice(0, 2).join(', ') + ((x.venues || []).length > 2 ? ' +' + (x.venues.length - 2) : ''), ago ? 'last ' + ago : ''].filter(Boolean).join(' · ')) + '</div></div>' +
          '<div class="ra-n"><b>' + x.count + '</b><span>' + (x.today ? x.today + ' today' : 'total') + '</span></div></button>';
      }).join('') + '</div>' + (list.length > 8 && !M.raAll ? '<button class="linkbtn" data-act="raAll">Show all ' + list.length + '</button>' : '') + '</div>';
  }
  function registrarSheet(key, mid, cid) {
    L.openSheet('Registered by…', '<div class="hint"><span class="spin dark"></span> Loading…</div>', '<button class="btn ghost" data-act="closeSheet">Close</button>');
    api('registrarPeople', mid, key, cid || '').then(function (r) {
      var b = $('sheetBody'); if (!b) return;
      var h = $('sheetBox').querySelector('.head h3'); if (h) h.textContent = r.name || 'Registered by';
      var g = { Male: 0, Female: 0 }; r.people.forEach(function (p) { if (g[p.gender] !== undefined) g[p.gender]++; });
      b.innerHTML = '<p class="sub" style="margin-top:12px">' + r.people.length + ' registered · ' + g.Male + ' M · ' + g.Female + ' F</p>' +
        (r.people.length ? '<div class="mine-list" style="margin-top:8px">' + r.people.map(function (p) {
          return '<div class="mine-row"><span class="mn">' + esc(p.name) + '<span class="mp">' + esc(p.phone) + '</span></span><span class="mm">' + esc([p.venue, hhmm(p.at)].filter(Boolean).join(' · ')) + '</span></div>';
        }).join('') + '</div>' : '<p class="sub">No one.</p>');
    }).catch(function (e) { var b = $('sheetBody'); if (b) b.innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }
  function drawResultsIfIdle() { if (!$('sheet').classList.contains('show') && $('ciList')) drawResults(); }
  function refreshCount() {
    var c = $('ciCount'), a = $('ciAll'); if (!CI) return;
    if (c) c.textContent = Object.keys(CI.regs).filter(function (k) { return CI.regs[k].venueId === CI.venue; }).length;
    if (a) a.textContent = Object.keys(CI.regs).length;
    var q = $('ciQ'); drawDeskExtras(!!(q && norm(q.value).length >= 2));
  }
  function paintSync() {
    var el = $('ciSync'); if (!el || !CI) return;
    var n = CI.queue.length;
    el.classList.toggle('hidden', !n);
    el.innerHTML = n ? (navigator.onLine ? '<span class="spin dark"></span> Saving ' + n + ' to the sheet…' : 'No internet · ' + n + ' waiting on this phone. They are sent when the internet is back.') : '';
  }
  window.addEventListener('online', pump);
  setInterval(function () { if (CI && CI.queue.length && !pumping) pump(); }, 20000);

  /* ================= people ================= */
  L.views.people = function () {
    loading('Loading people…');
    loadIndex(true).then(function () {
      view('<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><div style="flex:1"><h2>People</h2><p class="sub">' + M.idx.people.length + ' people from all meetings</p></div>' +
        (has('reg.merge') ? '<a class="btn ghost" href="#/duplicates">' + I.merge + 'Duplicates</a>' : '') + '</div>' +
        '<div class="searchbox"><span class="sic">' + I.search + '</span><input id="pQ" type="search" placeholder="Search name or phone…" autocomplete="off"></div><div id="pList" class="list"></div>');
      var draw = function () {
        var q = $('pQ').value, hits = norm(q).length >= 2 ? searchPeople(M.idx.people, q) : M.idx.people.slice(0, 30);
        $('pList').innerHTML = (norm(q).length < 2 ? '<div class="group-h">Recently added</div>' : '') + (hits.length ? hits.map(function (p) {
          return '<a class="item" style="text-decoration:none;color:inherit" href="#/person/' + esc(p.id) + '"><div class="av">' + esc(L.initials(p.name)) + '</div><div class="t"><div class="n">' + esc(p.name) + '</div>' +
            '<div class="m">' + esc([p.gender, p.phone1 || p.phone2, p.church].filter(Boolean).join(' · ')) + '</div><div style="margin-top:4px">' + chips(p.meetingIds) + '</div></div></a>';
        }).join('') : '<div class="hint">No one found.</div>');
      };
      var t; $('pQ').addEventListener('input', function () { clearTimeout(t); t = setTimeout(draw, 90); }); draw();
    }).catch(fail);
  };

  L.views.person = function (id) {
    loading();
    Promise.all([api('personGet', id), M.idx ? null : loadIndex()]).then(function (r) {
      var d = r[0], p = d.person;
      setTitle(p.name);
      var fields = d.fields;
      view((d.redirectedFrom ? '<div class="state warn">' + esc(d.redirectedFrom) + ' was merged into this person.</div>' : '') +
        '<div class="card hello"><div class="av">' + esc(L.initials(p.name)) + '</div><div style="min-width:0;flex:1"><h2>' + esc((p.title ? p.title + ' ' : '') + p.name) + '</h2><p class="sub">' + esc(p.id) + ' · ' + esc([p.gender, p.church].filter(Boolean).join(' · ')) + '</p>' +
        (contactLinks(p) ? '<div style="margin-top:6px">' + contactLinks(p) + '</div>' : '') + '</div></div>' +
        '<div class="card" style="margin-top:12px"><div style="display:flex;align-items:center"><b style="flex:1">Details</b>' + (d.canEdit ? '<button class="btn soft" data-act="personEdit">Edit</button>' : '') + '</div>' +
        '<table class="kv">' + fields.map(function (f) { return '<tr><td>' + esc(f.l) + '</td><td>' + esc(p[f.k] || '—') + '</td></tr>'; }).join('') + '</table></div>' +
        '<div class="card" style="margin-top:12px"><b>Meetings (' + d.registrations.length + ')</b>' + (d.registrations.length ? d.registrations.map(function (x) {
          return '<div class="feed"><div><b>' + esc(x.meeting) + '</b><div class="sub">' + esc([x.center, x.title].filter(Boolean).join(' · ')) + '</div></div><div class="sub" style="text-align:right">' + esc(x.how === 'import' ? 'Imported' : x.by) + '<br>' + esc(String(x.at).slice(0, 10)) + '</div></div>';
        }).join('') : '<p class="sub">No meetings yet.</p>') + '</div>' +
        (d.decisions.length ? '<div class="card" style="margin-top:12px"><b>Decisions</b>' + d.decisions.map(function (x) { return '<div class="feed"><div><b>' + esc(x.type) + '</b><div class="sub">' + esc(x.meeting + ' · ' + x.center) + '</div></div><div class="sub">' + esc(x.by) + '</div></div>'; }).join('') + '</div>' : '') +
        (d.mergedFrom.length ? '<p class="sub" style="margin-top:10px">Merged into this record: ' + d.mergedFrom.map(function (x) { return esc(x.name + ' (' + x.id + ')'); }).join(', ') + '</p>' : '') +
        (has('reg.flagDup') ? '<button class="btn ghost wide" style="margin-top:12px" data-act="flagDup" data-id="' + esc(p.id) + '">' + I.merge + 'This person is on the list twice</button>' : '') +
        (d.history.length ? '<details class="more"><summary>Changes (' + d.history.length + ')</summary>' + d.history.map(function (h) {
          var f = fields.filter(function (x) { return x.k === h.field; })[0];
          return '<div class="feed"><div><b>' + esc(f ? f.l : h.field) + '</b><div class="sub">' + esc(h.old || '—') + ' → ' + esc(h.nw || '—') + '</div></div><div class="sub" style="text-align:right">' + esc(h.by) + '<br>' + esc(String(h.at).slice(0, 10)) + '</div></div>';
        }).join('') + '</details>' : ''));
      M.person = d;
    }).catch(fail);
  };
  function personEdit() {
    var d = M.person, p = d.person;
    L.openSheet('Edit ' + p.name, d.fields.map(function (f) { return fieldHTML(f, p[f.k], 'pe_'); }).join(''), '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="peSave">Save</button>');
    $('peSave').onclick = function () {
      var btn = this; busy(btn, true);
      api('personSave', p.id, readFields($('sheetBody'))).then(function (r) { L.closeSheet(); toast(r.changes ? 'Saved' : 'Nothing changed'); M.idxAt = 0; L.route(); }).catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }
  function flagDup(id) {
    var me = M.idx.people.filter(function (x) { return x.id === id; })[0] || { name: '' };
    L.openSheet('On the list twice', '<p class="sub" style="margin-top:12px">Find the other record of <b>' + esc(me.name) + '</b>. A coordinator will check and merge them.</p>' +
      '<div class="searchbox" style="position:static;margin-top:10px"><span class="sic">' + I.search + '</span><input id="fdQ" type="search" placeholder="Search…"></div><div id="fdList" class="list"></div>' +
      '<label class="l" for="fdWhy">Why <span class="sub">(optional)</span></label><input id="fdWhy" placeholder="e.g. same person, new phone number">', '<button class="btn ghost" data-act="closeSheet">Cancel</button>');
    var draw = function () {
      $('fdList').innerHTML = searchPeople(M.idx.people.filter(function (x) { return x.id !== id; }), $('fdQ').value).slice(0, 10).map(function (p) {
        return '<button class="item" data-act="fdPick" data-id="' + esc(p.id) + '"><div class="t"><div class="n">' + esc(p.name) + '</div><div class="m">' + esc([p.phone1 || p.phone2, p.church].filter(Boolean).join(' · ')) + '</div></div><span class="pill a">Flag</span></button>';
      }).join('');
    };
    var t; $('fdQ').addEventListener('input', function () { clearTimeout(t); t = setTimeout(draw, 120); }); $('fdQ').value = me.last_name || ''; draw();
    S.sheetHandler = function (act, el) {
      if (act !== 'fdPick') return;
      busy(el, true, 'Flagging…');
      api('flagDuplicate', id, el.dataset.id, $('fdWhy').value).then(function () { L.closeSheet(); toast('Flagged. A coordinator will check it.'); }).catch(function (e) { busy(el, false); toast(e.message, true); });
      return true;
    };
  }

  /* ================= duplicates ================= */
  L.views.duplicates = function () {
    loading('Looking for the same person twice…');
    Promise.all([api('dupCandidates'), has('reg.unmerge') || has('reg.merge') ? api('mergesList') : []]).then(function (r) {
      M.pairs = r[0];
      view('<h2>Possible duplicates</h2><p class="sub">' + r[0].length + ' pair' + (r[0].length === 1 ? '' : 's') + ' to check. Strongest first.</p><div class="list">' +
        (r[0].length ? r[0].map(function (x, i) {
          return '<button class="item" data-act="dupOpen" data-i="' + i + '"><div class="t"><div class="n">' + esc(x.a.name) + ' · ' + esc(x.b.name) + '</div><div class="m">' + esc(x.why.join(' · ')) + '</div></div>' + (x.why.some(function (w) { return /PH Code|phone|email|birth/.test(w); }) ? '<span class="pill r">Likely</span>' : '<span class="pill a">Check</span>') + '</button>';
        }).join('') : '<div class="hint">Nothing to check. 🎉</div>') + '</div>' +
        (r[1].length ? '<details class="more"><summary>Merges done (' + r[1].length + ')</summary>' + r[1].map(function (g) {
          return '<div class="feed"><div><b>' + esc(g.keepName) + '</b> ← ' + esc(g.dropName) + '<div class="sub">' + esc(g.by + ' · ' + String(g.at).slice(0, 16) + ' · ' + g.moved + ' meetings') + '</div></div>' +
            (g.status === 'done' && has('reg.unmerge') ? '<button class="btn ghost" data-act="unmerge" data-id="' + esc(g.id) + '">Undo</button>' : '<span class="sub">' + (g.status === 'undone' ? 'Undone' : '') + '</span>') + '</div>';
        }).join('') + '</details>' : ''));
    }).catch(fail);
  };
  function dupOpen(i) {
    var x = M.pairs[i], fields = (M.idx && M.idx.fields) || [];
    var st = { keep: x.a.meetings >= x.b.meetings ? 'a' : 'b' };
    var body = function () {
      var K = x[st.keep], O = x[st.keep === 'a' ? 'b' : 'a'];
      return '<p class="sub" style="margin-top:12px">' + esc(x.why.join(' · ')) + '</p><p class="l">Keep which record?</p><div class="chips">' +
        ['a', 'b'].map(function (k) { return '<button class="ch' + (st.keep === k ? ' on' : '') + '" data-act="dupKeep" data-v="' + k + '">' + esc(x[k].id) + ' · ' + x[k].meetings + ' meeting' + (x[k].meetings === 1 ? '' : 's') + '</button>'; }).join('') + '</div>' +
        '<p class="help">The other record\'s meetings and decisions move to the one you keep. Choose the value to keep for each detail.</p>' +
        '<table class="kv cmp">' + fields.map(function (f) {
          var a = K[f.k] || '', b = O[f.k] || '';
          if (!a && !b) return '';
          if (a === b) return '<tr><td>' + esc(f.l) + '</td><td colspan="2">' + esc(a) + '</td></tr>';
          return '<tr><td>' + esc(f.l) + '</td><td><label class="check"><input type="radio" name="f_' + f.k + '" value="' + esc(a) + '"' + (a ? ' checked' : '') + '> ' + esc(a || '—') + '</label></td>' +
            '<td><label class="check"><input type="radio" name="f_' + f.k + '" value="' + esc(b) + '"' + (!a ? ' checked' : '') + '> ' + esc(b || '—') + '</label></td></tr>';
        }).join('') + '</table>';
    };
    L.openSheet('Same person?', body(), '<button class="btn ghost" data-act="dupDiff">Not the same</button><button class="btn" id="dupMerge">Merge</button>');
    S.sheetHandler = function (act, el) {
      if (act === 'dupKeep') { st.keep = el.dataset.v; $('sheetBody').innerHTML = body(); return true; }
      if (act === 'dupDiff') {
        busy(el, true, 'Saving…');
        api('markDifferent', x.a.id, x.b.id).then(function () { L.closeSheet(); toast('Marked as different people'); L.route(); }).catch(function (e) { busy(el, false); toast(e.message, true); });
        return true;
      }
    };
    $('dupMerge').onclick = function () {
      var btn = this, keep = x[st.keep], drop = x[st.keep === 'a' ? 'b' : 'a'], chosen = {};
      fields.forEach(function (f) { var r = $('sheetBody').querySelector('input[name="f_' + f.k + '"]:checked'); if (r) chosen[f.k] = r.value; });
      if (!confirm('Merge ' + drop.name + ' (' + drop.id + ') into ' + keep.name + ' (' + keep.id + ')?')) return;
      busy(btn, true, 'Merging…');
      api('mergePeople', keep.id, drop.id, chosen).then(function (r) { L.closeSheet(); toast('Merged · ' + r.moved + ' meeting' + (r.moved === 1 ? '' : 's') + ' moved'); M.idxAt = 0; L.route(); })
        .catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }

  /* ================= import wizard ================= */
  var IM = null;
  var TARGET_LABELS = function () {
    var o = { skip: "Don't import", question: 'Meeting question (keep the answers)', center: 'Center', registered_at: 'Registered on (date)', full_name: 'Full name (split into first and last)' };
    ((M.idx && M.idx.fields) || IM.fields || []).forEach(function (f) { o[f.k] = f.l; });
    return o;
  };
  L.views.import = function (mid) {
    loading();
    Promise.all([api('meetingsList'), loadBasics(), loadIndex().catch(function () { return null; })]).then(function (r) {
      M.meetings = r[0];
      IM = { mid: mid || '', step: 1 };
      drawImport();
    }).catch(fail);
  };
  function drawImport() {
    if (IM.step === 1) {
      view('<h2>Import an old meeting</h2><p class="sub">Bring in MLR, SAYCO or any other list. Each row is matched to the people already here: same PH Code, phone or email is the same person; same name only is shown for you to check.</p>' +
        '<div class="card" style="margin-top:12px"><p class="l" style="margin-top:0">1. Which meeting?</p><select id="imM"><option value="">— Choose —</option>' + M.meetings.map(function (m) { return '<option value="' + esc(m.id) + '"' + (m.id === IM.mid ? ' selected' : '') + '>' + esc(m.short) + ' (' + (STATUS[m.status] || [''])[0] + ', ' + m.registered + ' registered)</option>'; }).join('') + '</select>' +
        (has('meetings.edit') ? '<button class="linkbtn" data-act="newMeeting">+ Create the meeting first (e.g. MLR 2024)</button>' : '') +
        '<p class="l">2. Where is the list?</p><div class="chips"><button class="ch on" data-act="imSrc" data-v="sheet">Google Sheet link</button><button class="ch" data-act="imSrc" data-v="file">Excel or CSV file</button></div>' +
        '<div id="imSheet"><input id="imUrl" placeholder="https://docs.google.com/spreadsheets/d/…" style="margin-top:10px"><p class="help">The sheet must be shared with the Google account that owns LivingSeed Meetings.</p></div>' +
        '<div id="imFile" class="hidden"><input id="imF" type="file" accept=".xlsx,.xls,.csv" style="margin-top:10px"></div>' +
        '<button class="btn wide" style="margin-top:16px" data-act="imNext1">Next: match the columns</button></div>');
      return;
    }
    if (IM.step === 2) {
      var labels = TARGET_LABELS(), opts = Object.keys(labels);
      view('<h2>Match the columns</h2><p class="sub">' + IM.pre.rowCount + ' rows' + (IM.pre.tab ? ' in tab “' + esc(IM.pre.tab) + '”' : '') + '. Check what each column is. The app remembers this for the next meeting of the series.</p>' +
        (IM.pre.tabs && IM.pre.tabs.length > 1 ? '<label class="l">Tab</label><select id="imTab">' + IM.pre.tabs.map(function (t) { return '<option' + (t === IM.pre.tab ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select>' : '') +
        '<div class="list">' + IM.pre.headers.map(function (h, j) {
          var sample = IM.pre.sample.map(function (r) { return r[j]; }).filter(Boolean).slice(0, 2).join(' · ');
          return '<div class="card" style="padding:12px"><b>' + esc(h || '(no heading)') + '</b><div class="sub" style="font-size:12.5px;margin:2px 0 8px">' + esc(sample || 'empty') + '</div>' +
            '<select class="imMap" data-j="' + j + '">' + opts.map(function (k) { return '<option value="' + k + '"' + (IM.mapping[j] === k ? ' selected' : '') + '>' + esc(labels[k]) + '</option>'; }).join('') + '</select></div>';
        }).join('') + '</div>' +
        '<label class="l" for="imDef">Center for the rest <span class="sub">(rows with no place, or a place you don\'t choose)</span></label><select id="imDef"><option value="">— None: skip those rows —</option>' + (S.cache.centers || []).map(function (c) { return '<option value="' + esc(c.id) + '"' + (IM.def === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
        '<div class="acts"><button class="btn ghost" data-act="imBack">Back</button><button class="btn" data-act="imNext2">Next: check</button></div>');
      if ($('imTab')) $('imTab').onchange = function () { IM.source.tab = this.value; imStep1(); };
      return;
    }
    if (IM.step === 3) {
      var p = IM.prev;
      view('<h2>Check before importing</h2><div class="ci-stats" style="margin-top:10px"><div><b>' + p.linked + '</b><span>Already here (same phone, email or PH Code)</span></div><div><b>' + p.created + '</b><span>New people</span></div><div><b>' + p.check + '</b><span>Same name: check</span></div></div>' +
        placesHTML(p) +
        (p.sameAsRow ? '<p class="sub" style="margin-top:10px">' + p.sameAsRow + ' row(s) repeat someone earlier in the file and are counted once.</p>' : '') +
        (p.skippedByYou ? '<p class="sub">' + p.skippedByYou + ' row(s) skipped by your choice under Places.</p>' : '') +
        (p.already ? '<p class="sub">' + p.already + ' are already registered for this meeting and are skipped.</p>' : '') +
        (p.problems.length ? '<details class="more" open><summary>' + p.problems.length + ' row(s) will be skipped</summary>' + p.problems.slice(0, 50).map(function (x) { return '<div class="feed"><div>Row ' + x.row + ' · ' + esc(x.name || '(no name)') + '</div><div class="sub">' + esc(x.reason) + '</div></div>'; }).join('') + '</details>' : '') +
        (p.checks.length ? '<div class="card" style="margin-top:12px"><div style="display:flex;align-items:center;gap:8px"><b style="flex:1">Same name: is it the same person?</b><button class="btn ghost" data-act="imAll" data-v="same">All same</button><button class="btn ghost" data-act="imAll" data-v="new">All new</button></div>' +
          p.checks.map(function (x) {
            var c = x.candidate || {}, ch = IM.choices[x.row] || 'new';
            return '<div class="feed"><div style="min-width:0"><b>Row ' + x.row + ': ' + esc(x.name) + '</b><div class="sub">' + esc([x.phone, x.church].filter(Boolean).join(' · ')) + '</div><div class="sub">Here: ' + esc(c.name || '') + ' · ' + esc([c.phone1 || c.phone2, c.church].filter(Boolean).join(' · ')) + '</div></div>' +
              '<div class="chips" style="flex:none"><button class="ch' + (ch === 'same' ? ' on' : '') + '" data-act="imChoice" data-row="' + x.row + '" data-v="same">Same</button><button class="ch' + (ch === 'new' ? ' on' : '') + '" data-act="imChoice" data-row="' + x.row + '" data-v="new">New</button></div></div>';
          }).join('') + '</div>' : '') +
        '<label class="check" style="margin-top:14px"><input type="checkbox" id="imClose" checked><span>Close the meeting after importing<small>For past meetings. Leave it open only if registration is still going on.</small></span></label>' +
        '<div class="acts"><button class="btn ghost" data-act="imBack">Back</button><button class="btn" data-act="imCommit">Import ' + (p.linked + p.created + p.check) + ' registrations</button></div>');
      return;
    }
    if (IM.step === 4) {
      var res = IM.res;
      view('<div class="card" style="text-align:center"><div class="ring" style="margin:10px auto">' + I.check + '</div><h2>Imported</h2><p class="sub" style="margin-top:6px">' + res.registrations + ' registrations · ' + res.newPeople + ' new people · ' + res.linked + ' linked to people already here' +
        (res.detailsFilled ? ' · ' + res.detailsFilled + ' missing details filled in' : '') + (res.skipped ? ' · ' + res.skipped + ' rows skipped' : '') + '</p>' +
        '<div class="acts" style="justify-content:center"><a class="btn soft" href="#/meeting/' + esc(IM.mid) + '">Open the meeting</a><button class="btn ghost" data-act="imAgain">Import another</button>' + (has('reg.merge') ? '<a class="btn ghost" href="#/duplicates">Check duplicates</a>' : '') + '</div></div>');
    }
  }
  /* ---- 2.8: Places in your file ---- */
  function placesHTML(p) {
    var pls = p.places || []; if (!pls.length) return '';
    var cs = (S.cache.centers || []).filter(function (c) { return c.status === 'active' && String(c.id).indexOf('DEMO-') !== 0; });
    var fields = L.geo().areas.filter(function (a) { return a.level === 'field' && String(a.id).indexOf('DEMO-') !== 0; });
    var open = IM.def ? 0 : pls.filter(function (x) { return x.final === 'open'; }).length;
    var row = function (x) {
      var st = x.final === 'open' && IM.def ? '<span class="pill a">→ ' + esc(centerName(IM.def)) + ' (center for the rest)</span>' : x.final === 'open' ? (x.auto === 'unclear' ? '<span class="pill a">Fits more than one</span>' : '<span class="pill r">Not found</span>')
        : x.final === 'skip' ? '<span class="pill">Skipped</span>' : '<span class="pill g">✓ ' + esc(x.final === 'nat' ? 'National' : x.final === 'new' ? 'New: ' + x.newName : x.final === 'venue' ? x.linked : (x.choice ? centerName(x.choice.slice(2)) : x.linked)) + '</span>';
      var cur = x.choice === 'NEW' ? 'NEW' : x.choice || '';
      var sel = '<select class="plSel" data-k="' + esc(x.key) + '">' +
        (x.auto === 'venue' || x.auto === 'center' ? '<option value=""' + (!cur ? ' selected' : '') + '>✓ ' + esc(x.linked) + ' (found)</option>' : '<option value=""' + (!cur ? ' selected' : '') + '>— Choose —</option>') +
        (x.options.length ? '<optgroup label="It could be">' + x.options.map(function (o) { return '<option value="C:' + esc(o.id) + '"' + (cur === 'C:' + o.id ? ' selected' : '') + '>' + esc(o.name) + '</option>'; }).join('') + '</optgroup>' : '') +
        '<optgroup label="Other choices"><option value="NEW"' + (cur === 'NEW' ? ' selected' : '') + '>New center…</option><option value="NAT"' + (cur === 'NAT' ? ' selected' : '') + '>National (no center)</option><option value="SKIP"' + (cur === 'SKIP' ? ' selected' : '') + '>Skip these rows</option></optgroup>' +
        '<optgroup label="Run by a center">' + cs.map(function (c) { return '<option value="C:' + esc(c.id) + '"' + (cur === 'C:' + c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</optgroup></select>';
      var nw = cur === 'NEW' ? '<div class="plNew" style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap"><input class="plName" data-k="' + esc(x.key) + '" placeholder="New center name, e.g. Kakata" value="' + esc(x.newName || '') + '" style="flex:2;min-width:150px">' +
        (fields.length ? '<select class="plField" data-k="' + esc(x.key) + '" style="flex:1;min-width:120px"><option value="">Field (optional)</option>' + fields.map(function (f) { return '<option value="' + esc(f.id) + '"' + (x.newField === f.id ? ' selected' : '') + '>' + esc(f.name) + '</option>'; }).join('') + '</select>' : '') +
        '<button type="button" class="btn soft mini" data-act="plNewOk" data-k="' + esc(x.key) + '">Use</button></div>' : '';
      return '<div class="plrow"><div class="pltop"><div style="min-width:0"><b>' + esc(x.name) + '</b><div class="sub" style="font-size:12px">' + x.rows + ' row' + (x.rows === 1 ? '' : 's') + '</div></div>' + st + '</div>' + sel + nw + '</div>';
    };
    return '<div class="card" style="margin-top:12px"><b>Places in your file</b><p class="sub" style="margin:2px 0 6px">' +
      (open ? open + ' place' + (open === 1 ? '' : 's') + ' to choose. Until you choose, their rows are skipped. ' : 'Every place is linked. ') + 'Your choices are remembered for the next import of this series.</p>' +
      pls.map(row).join('') + '</div>';
  }
  function placesChanged() {
    var btn = document.querySelector('[data-act=imCommit]');
    busy(btn, true, 'Checking…');
    api('importPreview', { meetingId: IM.mid, source: IM.source, mapping: IM.mapping, defaultCenterId: IM.def, places: IM.places }).then(function (r) { var y = window.scrollY; IM.prev = r; drawImport(); window.scrollTo(0, y); })
      .catch(function (e) { busy(btn, false); toast(e.message, true); });
  }
  document.addEventListener('change', function (e) {
    var t = e.target; if (!IM || !t.dataset || !t.dataset.k) return;
    if (t.classList.contains('plSel')) {
      IM.places = IM.places || {};
      if (t.value === 'NEW') { var pl = (IM.prev.places || []).filter(function (x) { return x.key === t.dataset.k; })[0]; pl.choice = 'NEW'; pl.final = 'open'; var y = window.scrollY; drawImport(); window.scrollTo(0, y); var inp = document.querySelector('.plName[data-k="' + t.dataset.k + '"]'); if (inp) inp.focus(); return; }
      IM.places[t.dataset.k] = t.value; placesChanged();
    }
  });
  function imStep1() {
    var btn = document.querySelector('[data-act=imNext1]');
    busy(btn, true, 'Reading the list…');
    var go = function (source) {
      IM.source = source;
      return api('importPreview', { meetingId: IM.mid, source: source }).then(function (r) {
        IM.pre = r; IM.fields = r.fields; IM.mapping = r.suggested.slice(); IM.choices = {}; IM.step = 2; drawImport();
      });
    };
    var p;
    if (IM.src === 'file') {
      var f = $('imF') && $('imF').files[0];
      if (!f && IM.source && IM.source.headers) p = go({ headers: IM.source.headers, rows: IM.source.rows });
      else if (!f) { busy(btn, false); return toast('Choose the file.', true); }
      else p = loadXlsx().then(function (X) {
        return f.arrayBuffer().then(function (buf) {
          var wb = X.read(buf, { type: 'array', cellDates: false });
          var ws = wb.Sheets[wb.SheetNames[0]];
          var aoa = X.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
          if (!aoa.length) throw new Error('The file is empty.');
          return go({ headers: aoa[0].map(String), rows: aoa.slice(1).map(function (r) { return r.map(String); }) });
        });
      });
    } else {
      var url = IM.source && IM.source.url ? IM.source.url : ($('imUrl') ? $('imUrl').value.trim() : '');
      if (!url) { busy(btn, false); return toast('Paste the Google Sheet link.', true); }
      p = go({ url: url, tab: IM.source && IM.source.tab });
    }
    p.catch(function (e) { busy(btn, false); toast(e.message, true); });
  }
  function readMapping() { return Array.prototype.map.call(document.querySelectorAll('.imMap'), function (s) { return s.value; }); }
  function imPreview(btn) {
    IM.mapping = readMapping(); IM.def = $('imDef').value;
    if (IM.mapping.indexOf('first_name') < 0 && IM.mapping.indexOf('full_name') < 0) return toast('Choose which column is the first name (or full name).', true);
    busy(btn, true, 'Matching…');
    IM.places = IM.places || {};
    api('importPreview', { meetingId: IM.mid, source: IM.source, mapping: IM.mapping, defaultCenterId: IM.def, places: IM.places }).then(function (r) { IM.prev = r; IM.step = 3; drawImport(); window.scrollTo(0, 0); })
      .catch(function (e) { busy(btn, false); toast(e.message, true); });
  }
  function imCommit(btn) {
    var open = IM.def ? [] : (IM.prev.places || []).filter(function (x) { return x.final === 'open'; });
    if (open.length && !confirm(open.length + ' place' + (open.length === 1 ? ' is' : 's are') + ' not chosen yet, so ' + open.reduce(function (n, x) { return n + x.rows; }, 0) + ' rows will be skipped. Import anyway?')) return;
    busy(btn, true, 'Importing… this can take a minute');
    api('importCommit', { meetingId: IM.mid, source: IM.source, mapping: IM.mapping, defaultCenterId: IM.def, choices: IM.choices, places: IM.places, closeMeeting: $('imClose').checked })
      .then(function (r) { IM.res = r; IM.step = 4; M.idxAt = 0; drawImport(); }).catch(function (e) { busy(btn, false); toast(e.message, true); });
  }

  /* ================= decision types ================= */
  L.views.dectypes = function () {
    loading();
    Promise.all([api('decisionTypesList'), loadBasics()]).then(function (r) {
      var ts = r[0], my = S.boot.me;
      var canNat = has('dec.types'), canCenter = has('dec.centerTypes') || canNat;
      view('<div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><h2>Decision types</h2><p class="sub">National types are used everywhere. Centers can add their own.</p></div>' +
        (canNat || canCenter ? '<button class="btn" data-act="dtNew">' + I.plus + 'Add</button>' : '') + '</div>' +
        ['national', 'center'].map(function (sc) {
          var list = ts.filter(function (t) { return t.scope === sc; });
          return '<div class="group-h">' + (sc === 'national' ? 'National' : 'Center types') + '</div><div class="list" style="margin-top:4px">' + (list.length ? list.map(function (t) {
            return '<div class="item' + (t.status !== 'active' ? ' off' : '') + '"><div class="t"><div class="n">' + esc(t.name) + '</div><div class="m">' + esc(t.centerName || 'All centers') + (t.status !== 'active' ? ' · switched off' : '') + '</div></div>' +
              (t.canEdit ? '<button class="btn ghost" data-act="dtToggle" data-id="' + esc(t.id) + '" data-name="' + esc(t.name) + '" data-on="' + (t.status === 'active' ? '0' : '1') + '">' + (t.status === 'active' ? 'Switch off' : 'Switch on') + '</button>' : '') + '</div>';
          }).join('') : '<p class="sub">None yet.</p>') + '</div>';
        }).join(''));
      M.dtCan = { nat: canNat, center: canCenter, centers: my.national ? (S.cache.centers || []).filter(function (c) { return c.status === 'active'; }) : (S.cache.centers || []).filter(function (c) { return my.centers.indexOf(c.id) >= 0; }) };
    }).catch(fail);
  };
  function dtNew() {
    var c = M.dtCan;
    L.openSheet('Add a decision type', '<label class="l" for="dtName">Name</label><input id="dtName" placeholder="e.g. Baptism class">' +
      '<label class="l">For</label><select id="dtScope">' + (c.nat ? '<option value="national">All centers (national)</option>' : '') + c.centers.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + ' only</option>'; }).join('') + '</select>',
      '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="dtSave">Add</button>');
    $('dtSave').onclick = function () {
      var btn = this, v = $('dtScope').value; busy(btn, true);
      api('decisionTypeSave', { name: $('dtName').value, scope: v === 'national' ? 'national' : 'center', centerId: v === 'national' ? '' : v }).then(function () { L.closeSheet(); toast('Added'); L.route(); }).catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }

  /* ================= Zoom links (2.8) ================= */
  function zoomFields(z) {
    return '<div style="display:flex;gap:10px;flex-wrap:wrap"><div style="flex:2;min-width:180px"><label class="l" for="zStart">Starts (Monrovia time)</label><input id="zStart" type="datetime-local" value="' + esc(String(z.start || '').slice(0, 16)) + '"></div>' +
      '<div style="flex:1;min-width:110px"><label class="l" for="zDur">Length</label><select id="zDur">' + [60, 90, 120, 180, 240, 300, 360, 480, 600].map(function (n) { return '<option value="' + n + '"' + (Number(z.duration || 180) === n ? ' selected' : '') + '>' + (n < 120 ? n + ' min' : n / 60 + ' hours') + '</option>'; }).join('') + '</select></div></div>' +
      '<label class="l" for="zTopic">Title in Zoom <span class="sub">(optional)</span></label><input id="zTopic" value="' + esc(z.topic || '') + '" placeholder="The meeting name">' +
      (z.id ? '' : '<details class="more"><summary>I already have the Zoom meeting</summary><label class="l" for="zId">Zoom meeting ID</label><input id="zId" inputmode="numeric" placeholder="e.g. 812 3456 7890"><p class="help">Registration is switched on for it, so each center can get its own link.</p></details>');
  }
  /** Warns when another Zoom meeting is within an hour before or after (one Zoom host runs one meeting at a time). */
  function zoomOverlapOk(p, meetingId) {
    if (!p.start || p.zoomId) return Promise.resolve(true);
    return api('zoomConflicts', p.start, p.duration || 180, meetingId || '').then(function (list) {
      if (!list.length) return true;
      return confirm('Careful: ' + list.map(function (x) { return '“' + x.topic + '” on ' + zoomWhen(x); }).join(', and ') +
        ' is within an hour of this Zoom meeting. One Zoom account hosts one meeting at a time, so they would clash.\n\nCreate it anyway?');
    }).catch(function () { return true; });
  }
  function readZoomFields() {
    var id = $('zId') ? $('zId').value.trim() : '';
    return id ? { zoomId: id } : { start: $('zStart').value, duration: Number($('zDur').value), topic: $('zTopic').value.trim() };
  }
  /* ---------- 2.14: the Zoom cloud recording (Super Admin, National Coordinator, Admin) ---------- */
  function recSize(n) { n = Number(n || 0); return n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? Math.round(n / 1048576) + ' MB' : ''; }
  function recWhen(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { timeZone: 'Africa/Monrovia', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function recCard(mid, r, err) {
    var head = '<div class="card rec"><div class="rec-h"><span class="ic">' + I.video + '</span><b style="flex:1">Recording</b>';
    if (err) return head + '</div><div class="state warn" style="margin-top:8px">' + esc(err) + '</div><div class="acts"><button class="btn soft mini" data-act="recCheck" data-id="' + esc(mid) + '">Check now</button></div></div>';
    if (!r || r.zoom === false) return '';
    var oldServer = r.state === 'ready' && !('watch' in r) ? '<div class="state bad" style="margin-top:8px;font-size:13px"><b>The LivingSeed server is not updated yet</b>, so the passcode shows wrong and Watch asks for it. In the LivingSeed Meetings Apps Script: paste the new Code.gs and Meetings.gs, then <b>Deploy ▸ Manage deployments ▸ Edit (pencil) ▸ Version: New version ▸ Deploy</b>. Account shows “Server 2.14.3” when it is done.</div>' : '';
    if (r.state === 'ready') {
      var all = '*' + (r.meeting || 'Meeting') + ' · Zoom recording*\n' + r.url + (r.passcode ? '\nPasscode: ' + r.passcode : '');
      var line = function (label, val, cls) {
        return '<div class="rec-item"><div style="min-width:0;flex:1"><span class="l">' + label + '</span><div class="rec-v' + (cls || '') + '">' + esc(val) + '</div></div>' +
          '<button class="btn soft mini" data-act="zoomCopy" data-t="' + label + ' copied" data-v="' + esc(val) + '">Copy</button></div>';
      };
      return head + '<span class="pill g">Ready</span></div>' +
        '<p class="sub" style="margin-top:6px">' + esc([r.parts > 1 ? r.parts + ' parts' : '1 part', r.minutes ? (r.minutes >= 60 ? Math.floor(r.minutes / 60) + ' h ' + (r.minutes % 60) + ' min' : r.minutes + ' min') : '', recSize(r.size), r.found ? 'ready ' + recWhen(r.found) : ''].filter(Boolean).join(' · ')) + '</p>' +
        oldServer + '<a class="btn wide" style="margin-top:10px" target="_blank" rel="noopener" href="' + esc(r.watch || r.url) + '" data-act="recOpen" data-id="' + esc(mid) + '" data-pc="' + esc(r.passcode && r.passcode.length <= 20 ? r.passcode : '') + '">' + I.video + 'Watch the recording</a>' +
        line('Link', r.url, ' url') + (r.passcode ? line('Passcode', r.passcode, ' pc') : '') +
        '<button class="btn soft wide" style="margin-top:10px" data-act="recShare" data-v="' + esc(all) + '">Share link and passcode</button>' +
        (r.download ? '<p class="help">✓ People who watch can also download it from Zoom\'s page.</p>' : r.downloadNote ? '<div class="state warn" style="margin-top:10px;font-size:13px">' + esc(r.downloadNote) + '</div>' : '') +
        '<p class="help">Watch opens it here without typing the passcode. Only the Super Admin, National Coordinator and Admin see this card. The video stays on Zoom.</p></div>';
    }
    var msg = r.state === 'processing' ? 'Zoom is still preparing the recording' + (r.parts ? ' (' + r.parts + ' part' + (r.parts > 1 ? 's' : '') + ')' : '') + '. This can take a while after recording stops; it shows here when ready.'
      : 'No recording yet. In Zoom, the host records the part wanted with <b>Record ▸ Record to the Cloud</b> (not “on this computer”). It shows here once Zoom has prepared it.';
    return head + (r.state === 'processing' ? '<span class="pill a">Preparing</span>' : '<span class="pill">None yet</span>') + '</div><p class="sub" style="margin-top:6px">' + msg + '</p>' +
      '<div class="acts"><button class="btn soft mini" data-act="recCheck" data-id="' + esc(mid) + '">Check now</button>' + (r.checked ? '<span class="sub" style="align-self:center;font-size:12px">Checked ' + esc(recWhen(r.checked)) + '</span>' : '') + '</div></div>';
  }
  function recLoad(mid, boxId, now, btn) {
    var box = $(boxId); if (!box) return;
    if (btn) busy(btn, true, 'Asking Zoom…');
    S.quietCall = !btn;
    api('zoomRecording', mid, !!now).then(function (r) { if (r.state === 'ready' && !(M.recList || []).some(function (x) { return x.meetingId === mid && x.state === 'ready'; })) M.recAt = 0; var b = $(boxId); if (b) b.innerHTML = recCard(mid, r); if (btn && r.state !== 'ready') toast(r.state === 'processing' ? 'Zoom is still preparing it' : 'No recording yet'); })
      .catch(function (e) { var b = $(boxId); if (b) b.innerHTML = recCard(mid, null, e.message); });
  }
  M.recAt = 0;
  function recHome() {
    if (!S.boot || !S.boot.zoomRec) return;
    var paint = function (list) {
      var el = $('hRec'); if (!el) return;
      el.innerHTML = (list || []).filter(function (r) { return r.state === 'ready'; }).map(function (r) {
        return '<a class="card ztodo rec-note" href="#/meeting/' + esc(r.meetingId) + '"><span class="ic">' + I.video + '</span><div style="flex:1;min-width:0"><b>' + esc(r.meeting) + ' recording is ready</b><p class="sub">' +
          esc([r.parts > 1 ? r.parts + ' parts' : '', r.minutes ? r.minutes + ' min' : '', r.found ? recWhen(r.found) : ''].filter(Boolean).join(' · ')) + '</p></div><span class="pill g">Watch</span></a>';
      }).join('');
    };
    if (M.recList && Date.now() - M.recAt < 120000) return setTimeout(function () { paint(M.recList); }, 0);
    S.quietCall = true;
    api('zoomRecRecent').then(function (list) { M.recList = list; M.recAt = Date.now(); paint(list); }).catch(function () {});
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act=recOpen],[data-act=recCheck],[data-act=recShare]'); if (!el) return;
    if (el.dataset.act === 'recShare') {
      var tx = el.dataset.v;
      if (navigator.share) navigator.share({ text: tx }).catch(function () {});
      else window.open('https://wa.me/?text=' + encodeURIComponent(tx), '_blank', 'noopener');
      return;
    }
    if (el.dataset.act === 'recOpen') {   // the link opens by itself; the passcode is copied too, in case Zoom still asks for it
      if (el.dataset.pc && navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(el.dataset.pc).then(function () { toast('Passcode copied: paste it if Zoom asks'); }, function () {});
      S.quietCall = true; api('zoomRecOpened', el.dataset.id).catch(function () {}); return;
    }
    var box = el.closest('#mRec') ? 'mRec' : el.closest('#zRec') ? 'zRec' : 'mRec';
    recLoad(el.dataset.id, box, true, el);
  });
  L.homeTop = function (b) {
    if (b.zoomRec) setTimeout(recHome, 0);
    var vt = (b.venueTodo || []).filter(function (t) { return t.need.length; });
    return (b.zoomRec ? '<div id="hRec"></div>' : '') + vt.map(function (t) {   // 2.17: new meeting at my center: fill in the venue, confirm the team
      var what = t.need.indexOf('venues') >= 0 ? 'Add your centers for this meeting, with two contact numbers each, then choose their teams.'
        : t.need.indexOf('details') >= 0 && t.need.indexOf('team') >= 0 ? 'Fill in your center details and two contact numbers, then confirm your team.'
        : t.need.indexOf('details') >= 0 ? 'Fill in your center details and two contact numbers.' : 'Confirm your team for this meeting.';
      return '<a class="card vtodo" href="#/meeting/' + esc(t.meetingId) + '"><span class="ic">' + I.meetings + '</span><div style="flex:1;min-width:0"><b>' + esc(t.meeting) + ' · ' + esc(t.venue) + '</b><p class="sub">' + esc((t.draft ? 'New meeting. ' : '') + what) + '</p></div></a>';
    }).join('') + (b.zoomTodo || []).filter(function (t) { return t.done < t.venues; }).map(function (t) {
      return '<a class="card ztodo" href="#/zoom/' + esc(t.meetingId) + '"><span class="ic">' + I.video + '</span><div style="flex:1;min-width:0"><b>Zoom links for ' + esc(t.name) + '</b><p class="sub">' + t.done + ' of ' + t.venues + ' center' + (t.venues === 1 ? '' : 's') + ' done. Fill in the email for each center.</p></div><span class="pill a">' + (t.venues - t.done) + ' to do</span></a>';
    }).join('');
  };
  L.views.zoom = function (mid) {
    loading('Getting the Zoom links…');
    L.fresh('zoom:' + mid, function () { return api('zoomGet', mid); }, function (d) { drawZoom(mid, d, d.meeting); });
  };
  function zoomWhen(z) {
    var d = new Date(z.start); if (isNaN(d.getTime())) return z.start || '';
    return d.toLocaleString('en-GB', { timeZone: 'Africa/Monrovia', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + (z.duration >= 120 ? z.duration / 60 + ' hours' : z.duration + ' min');
  }
  function drawZoom(mid, d, m) {
    setTitle('Zoom · ' + m.short);
    M.zd = d;
    var head;
    if (!d.zoom) {
      head = '<div class="card"><h2>' + esc(m.name) + '</h2>' + (d.canSetUp
        ? (d.ready ? '<p class="sub" style="margin-top:4px">No Zoom meeting yet. Create one: each center then gets its own join link.</p>' + zoomFields({ start: m.startDate ? m.startDate + 'T09:00' : '', duration: 180 }) +
          '<button class="btn wide" style="margin-top:14px" data-act="zoomCreate" data-id="' + esc(mid) + '">' + I.video + 'Create the Zoom meeting</button>'
          : '<p class="state warn" style="margin-top:8px">Zoom is not connected yet. The Super Admin opens the LivingSeed Meetings Sheet and chooses <b>LivingSeed → Set up Zoom</b> (see the guide).</p>')
        : '<p class="sub" style="margin-top:4px">National has not set up Zoom for this meeting yet.</p>') + '</div>';
    } else {
      var z = d.zoom;
      head = '<div class="card"><div style="display:flex;gap:10px;align-items:flex-start"><div style="flex:1;min-width:0"><h2>' + esc(z.topic) + '</h2><p class="sub">' + esc(zoomWhen(z)) + '</p>' +
        '<p class="sub">Zoom meeting ID ' + esc(String(z.id).replace(/(\d{3})(\d{4})(\d+)/, '$1 $2 $3')) + (z.passcode ? ' · passcode ' + esc(z.passcode) : '') + '</p></div>' +
        '<span class="pill ' + (d.done === d.venues.length && d.venues.length ? 'g' : 'a') + '">' + d.done + ' of ' + d.venues.length + ' centers</span></div>' +
        (d.canSetUp ? (z.branded
          ? '<div class="state ok" style="margin-top:10px">✓ Logo and banner added in Zoom. Field leaders can send the center links. <button class="linkbtn" data-act="zoomBrand" data-id="' + esc(mid) + '" data-v="0">Undo</button></div>'
          : '<div class="state warn" style="margin-top:10px"><b>First: add the logo and banner in Zoom</b><p style="margin:4px 0 8px;font-size:13px">Zoom does not let apps do this, so it is done once by hand: open the meeting in Zoom, tab <b>Branding</b>, upload the <b>Banner</b> and the <b>Logo</b>, save. The logo then also shows in the emails that carry the center links. Field leaders see their task on Home after you tick Done.</p>' +
            '<div class="acts" style="margin:0"><a class="btn soft mini" target="_blank" rel="noopener" href="' + esc(z.editUrl) + '">Open in Zoom</a><button class="btn mini" data-act="zoomBrand" data-id="' + esc(mid) + '" data-v="1">' + I.check + 'Branding done</button></div></div>') : '') +
        (d.canSetUp ? '<details class="more"><summary>Change time or title</summary>' + zoomFields(z) + '<div class="acts"><button class="btn soft" data-act="zoomCreate" data-id="' + esc(mid) + '">Save in Zoom</button><button class="btn ghost" data-act="zoomUnlink" data-id="' + esc(mid) + '">Stop using this Zoom meeting</button></div></details>' : '') +
        '<p class="help" style="margin-top:8px">Each center gets its own link, which Zoom emails to the address given. A link works on one device at a time, so use it on the center\'s screen. In Zoom the center shows as “center + center”.</p>' +
        (d.canSetUp ? '<p class="help">Only center links get in: anyone who registers on Zoom\'s own page waits for your approval, and the waiting room is on.</p>' +
          '<div class="acts"><a class="btn mini" href="#/zoomall/' + esc(mid) + '">All links</a><button class="btn soft mini" data-act="zoomWaiting" data-id="' + esc(mid) + '">Waiting for approval</button><button class="btn soft mini" data-act="zoomJoined" data-id="' + esc(mid) + '">Who joined</button></div><div id="zExtra"></div>'
          : '<div class="acts"><a class="btn soft mini" href="#/zoomall/' + esc(mid) + '">All links</a></div>') + '</div>';
      if (d.canSendAll) {
        var ns = zoomIds(d, false).length, sn = zoomIds(d, true).length;
        head += '<div class="card zsend"><b>Send links</b><p class="sub">' + ns + ' not sent yet · ' + sn + ' sent</p>' +
          '<div class="acts"><button class="btn mini" data-act="zoomSendAll" data-id="' + esc(mid) + '" data-v="0"' + (ns ? '' : ' disabled') + '>' + I.video + 'Send all not sent yet' + (ns ? ' (' + ns + ')' : '') + '</button>' +
          '<button class="btn soft mini" data-act="zoomSendAll" data-id="' + esc(mid) + '" data-v="1"' + (sn ? '' : ' disabled') + '>Send all again' + (sn ? ' (' + sn + ')' : '') + '</button></div>' +
          '<p class="help">Zoom emails each person their own link. Sending again repeats the same email; Zoom allows only a few repeats to one email in a day.</p><div id="zSendOut"></div></div>';
      }
    }
    var list = d.venues.map(function (v) {
      var l = v.link;
      var sv = v.saved;
      var st = l ? '<span class="pill g">✓ Link sent</span>' : sv ? '<span class="pill b">Not sent yet</span>' : d.zoom ? '<span class="pill a">To do</span>' : '';
      var body = '';
      if (l) {
        var msg = '*LivingSeed · ' + m.name + '*\nZoom link for ' + v.venue + (v.center && v.center !== v.venue ? ' (' + v.center + ')' : '') + ':\n' + l.joinUrl + (d.zoom ? '\n' + zoomWhen(d.zoom) : '') + '\nThis link is for this center only and works on one device at a time.' + (v.contacts && v.contacts.length ? '\nVenue contacts: ' + v.contacts.join(', ') : '');
        body += '<p class="sub" style="margin-top:6px">Sent to <b>' + esc(l.email) + '</b>' + (l.by ? ' by ' + esc(l.by) : '') + '</p>' +
          '<div class="zlink"><input readonly value="' + esc(l.joinUrl) + '"><button class="btn soft mini" data-act="zoomCopy" data-v="' + esc(l.joinUrl) + '">Copy</button>' +
          '<a class="btn soft mini" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">WhatsApp</a></div>';
      }
      if (sv) body += '<p class="sub" style="margin-top:6px">Saved for <b>' + esc(sv.email) + '</b>' + (sv.by ? ' by ' + esc(sv.by) : '') + '. ' + (v.canFill || d.canSendAll ? 'Not sent yet.' : 'National sends it when the logo and banner are ready.') + '</p>';
      if (v.canFill || v.canSave) {
        body += '<div class="zform" data-v="' + esc(v.venueId) + '"' + (l || sv ? ' hidden' : '') + '>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap"><div style="flex:1;min-width:130px"><label class="l">First name <span class="sub">(center)</span></label><input class="zFirst" value="' + esc(v.first) + '" maxlength="64"></div>' +
          '<div style="flex:1;min-width:130px"><label class="l">Last name <span class="sub">(center)</span></label><input class="zLast" value="' + esc(v.last) + '" maxlength="64"></div></div>' +
          '<label class="l">Email that receives the link</label><input class="zEmail" type="email" inputmode="email" value="' + esc(l ? l.email : sv ? sv.email : '') + '" placeholder="name@gmail.com">' +
          '<div class="acts" style="margin-top:10px">' + (l ? '' : '<button class="btn soft" data-act="zoomLater" data-v="' + esc(v.venueId) + '">Save for later</button>') +
          (v.canFill ? '<button class="btn" data-act="zoomLink" data-v="' + esc(v.venueId) + '">' + (l ? 'Save and send' : 'Save and send') + '</button>' : '') + '</div>' +
          (!v.canFill ? '<p class="help">National sends the link once the logo and banner are added in Zoom.</p>' : '') + '</div>' +
          (l ? '<div class="acts" style="margin-top:8px"><button class="btn ghost mini" data-act="zoomAgain" data-v="' + esc(v.venueId) + '" data-e="' + esc(l.email) + '">Send again</button><button class="btn ghost mini" data-act="zoomEdit" data-v="' + esc(v.venueId) + '">Edit details</button><button class="btn ghost mini danger-t" data-act="zoomCancelLink" data-v="' + esc(v.venueId) + '">Cancel link</button></div>'
            : sv ? '<div class="acts" style="margin-top:8px">' + (v.canFill ? '<button class="btn soft mini" data-act="zoomLink" data-v="' + esc(v.venueId) + '">Send now</button>' : '') + '<button class="btn ghost mini" data-act="zoomEdit" data-v="' + esc(v.venueId) + '">Edit details</button><button class="btn ghost mini danger-t" data-act="zoomCancelLink" data-v="' + esc(v.venueId) + '">Remove</button></div>' : '');
      } else if (!l && d.zoom && !d.zoom.branded && !d.canSetUp) body += '<p class="sub" style="margin-top:6px">National is still adding the logo and banner in Zoom. You can fill this in when it is ready; it will show on your Home screen.</p>';
      else if (!l && d.zoom) body += '<p class="sub" style="margin-top:6px">The field leader fills this in.</p>';
      return '<div class="card zven"><div class="pltop"><div style="min-width:0"><b>' + esc(v.venue) + '</b><div class="sub" style="font-size:12.5px">' + esc([v.center, v.field].filter(Boolean).join(' · ')) + '</div></div>' + st + '</div>' + body + '</div>';
    }).join('');
    if (d.zoom && S.boot.zoomRec) head += '<div id="zRec"></div>';
    view(head + (d.people ? zoomPeopleHTML(mid, d, m) : '') + (d.venues.length ? '<div class="group-h">Centers</div>' + list : (d.zoom ? '<div class="hint">No centers for you here.</div>' : '')));
    if (d.zoom && S.boot.zoomRec) recLoad(mid, 'zRec', false);
  }
  /* ---- 2.11: All links: one list of every link of a meeting, by permission ---- */
  var ZA_ST = { sent: ['Link sent', 'g'], zoom: ['Approved on Zoom\'s page', 'g'], saved: ['Not sent yet', 'b'], waiting: ['Waiting for approval', 'a'] };
  var ZA_NOTE = 'Zoom does not let anyone change a link\'s name or email. Saving a change cancels the old link and sends a new one, and Zoom allows only a few links or re-sends to one email in a day. Check the email before you save.';
  L.views.zoomall = function (mid) {
    loading('Getting all the links…');
    var keep = M.za && M.za.mid === mid ? M.za : null;
    api('zoomAll', mid).then(function (d) { M.za = { mid: mid, d: d, q: keep ? keep.q : '', f: keep ? keep.f : 'all', open: keep ? keep.open : '' }; drawZoomAll(); }).catch(fail);
  };
  function zaName(r) { return (r.first === r.last ? r.first : (r.first + ' ' + r.last)).trim() || '(no name)'; }
  var ZA_COUNT = { sent: 'sent', zoom: 'approved on Zoom\'s page', saved: 'not sent yet', waiting: 'waiting' };
  function zaShown() {
    var A = M.za, q = norm(A.q);
    return A.d.rows.filter(function (r) { return r.status !== 'note' && (A.f === 'all' || r.status === A.f) && (!q || norm([r.first, r.last, r.email, r.place, r.center].join(' ')).indexOf(q) >= 0); });
  }
  function drawZoomAll() {
    var A = M.za, d = A.d, mid = A.mid;
    setTitle('All links · ' + (d.meeting || ''));
    if (!d.zoom) return view('<a href="#/zoom/' + esc(mid) + '" class="linkbtn">‹ Zoom</a><div class="hint">No Zoom meeting yet.</div>');
    var cnt = {}; d.rows.forEach(function (r) { cnt[r.status] = (cnt[r.status] || 0) + 1; });
    var notes = d.rows.filter(function (r) { return r.status === 'note'; });
    view('<a href="#/zoom/' + esc(mid) + '" class="linkbtn">‹ Zoom</a><div style="display:flex;align-items:center;gap:10px;margin-top:6px"><div style="flex:1"><h2>All links</h2><p class="sub">' +
        ['sent', 'zoom', 'saved', 'waiting'].filter(function (k) { return cnt[k]; }).map(function (k) { return cnt[k] + ' ' + ZA_COUNT[k]; }).join(' · ') + '</p></div>' +
        '<button class="btn soft mini" data-act="zaExcel">' + I.download + 'Excel</button></div>' +
      (notes.length ? '<div class="state warn" style="margin-top:8px">' + esc(notes[0].place) + '</div>' : '') +
      '<div class="chips" style="margin-top:10px">' + [['all', 'All', d.rows.length - notes.length]].concat(['sent', 'zoom', 'saved', 'waiting'].filter(function (k) { return cnt[k]; }).map(function (k) { return [k, ZA_ST[k][0], cnt[k]]; }))
        .map(function (x) { return '<button class="ch' + (A.f === x[0] ? ' on' : '') + '" data-act="zaFilter" data-v="' + x[0] + '">' + esc(x[1]) + ' ' + x[2] + '</button>'; }).join('') + '</div>' +
      '<div class="searchbox"><span class="sic">' + I.search + '</span><input id="zaQ" type="search" placeholder="Search name, email, center…" value="' + esc(A.q) + '" autocomplete="off"></div>' +
      '<p class="help">' + esc(ZA_NOTE) + '</p><div id="zaList" class="list"></div>');
    drawZaList();
    var t; $('zaQ').addEventListener('input', function () { clearTimeout(t); var v = this.value; t = setTimeout(function () { A.q = v; drawZaList(); }, 120); });
  }
  function drawZaList() {
    var A = M.za, d = A.d, rows = zaShown();
    $('zaList').innerHTML = rows.length ? rows.map(function (r) {
      var st = ZA_ST[r.status] || ['', ''], open = A.open === r.id;
      return '<div class="card zarow' + (open ? ' open' : '') + '"><button class="zahead" data-act="zaOpen" data-id="' + esc(r.id) + '"><div style="min-width:0;flex:1;text-align:left"><b>' + esc(zaName(r)) + '</b>' +
        '<div class="sub" style="font-size:12.5px">' + esc([r.place, r.center && r.center !== r.place ? r.center : ''].filter(Boolean).join(' · ')) + '</div><div class="sub" style="font-size:12.5px">' + esc(r.email) + '</div></div>' +
        '<span class="pill ' + st[1] + '">' + esc(st[0]) + '</span></button>' + (open ? zaDetail(r, d) : '') + '</div>';
    }).join('') : '<div class="hint">No link in this list.</div>';
  }
  function zaDetail(r, d) {
    var x = '<div class="zadet">' + (r.by ? '<p class="sub">Added by ' + esc(r.by) + (r.at ? ' · ' + esc(String(r.at).slice(0, 16).replace('T', ' ')) : '') + '</p>' : '');
    if (r.joinUrl) {
      var msg = '*LivingSeed · ' + d.meeting + '*\nZoom link for ' + (r.kind === 'venue' ? r.place : zaName(r)) + ':\n' + r.joinUrl + '\nThis link works on one device at a time.';
      x += '<div class="zlink"><input readonly value="' + esc(r.joinUrl) + '"><button class="btn soft mini" data-act="zoomCopy" data-v="' + esc(r.joinUrl) + '">Copy</button><a class="btn soft mini" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">WhatsApp</a></div>';
    }
    if (r.status === 'waiting') return x + '<p class="sub">Registered on Zoom\'s own page. Approve only people you know.</p><div class="acts"><button class="btn soft mini" data-act="zaDecide" data-id="' + esc(r.id) + '" data-v="1">Approve</button><button class="btn ghost mini danger-t" data-act="zaDecide" data-id="' + esc(r.id) + '" data-v="0">Reject</button></div></div>';
    if (!r.canEdit) return x + '<p class="sub">You can see this link. ' + (r.kind === 'venue' ? 'The field leader of this center or national changes it.' : 'National changes it.') + '</p></div>';
    var acts = [];
    if (r.status === 'sent' || r.status === 'zoom') { if (r.kind !== 'zoom') acts.push('<button class="btn ghost mini" data-act="zaAgain" data-id="' + esc(r.id) + '">Send again</button>'); }
    if (r.status === 'saved' && r.canSend) acts.push('<button class="btn soft mini" data-act="zaSendNow" data-id="' + esc(r.id) + '">Send now</button>');
    acts.push('<button class="btn ghost mini" data-act="zaEdit" data-id="' + esc(r.id) + '">Edit details</button>');
    acts.push('<button class="btn ghost mini danger-t" data-act="zaCancel" data-id="' + esc(r.id) + '">' + (r.status === 'saved' ? 'Remove' : 'Cancel link') + '</button>');
    x += '<div class="acts">' + acts.join('') + '</div>';
    x += '<div class="zaform" data-id="' + esc(r.id) + '" hidden><div style="display:flex;gap:8px;flex-wrap:wrap"><div style="flex:1;min-width:120px"><label class="l">First name' + (r.kind === 'venue' ? ' <span class="sub">(center)</span>' : '') + '</label><input class="zaFirst" value="' + esc(r.first) + '" maxlength="64"></div>' +
      '<div style="flex:1;min-width:120px"><label class="l">Last name' + (r.kind === 'venue' ? ' <span class="sub">(center)</span>' : '') + '</label><input class="zaLast" value="' + esc(r.last) + '" maxlength="64"></div></div>' +
      (r.kind === 'person' ? '<label class="l">What they are <span class="sub">(optional)</span></label><input class="zaLabel" value="' + esc(r.place === 'Person' ? '' : r.place) + '" maxlength="40">' : '') +
      '<label class="l">Email that receives the link</label><input class="zaEmail" type="email" inputmode="email" value="' + esc(r.email) + '">' +
      '<div class="state warn" style="margin-top:8px;font-size:13px">' + (r.status === 'saved' ? 'Not sent yet, so you can change this freely. When it is sent, Zoom allows only a few links or re-sends to one email in a day.' : esc(ZA_NOTE)) + '</div>' +
      '<div class="acts">' + (r.status === 'saved' ? '<button class="btn soft" data-act="zaSave" data-id="' + esc(r.id) + '" data-v="1">Save for later</button>' : '') +
      ((r.status !== 'saved' || r.canSend) ? '<button class="btn" data-act="zaSave" data-id="' + esc(r.id) + '" data-v="0">Save and send</button>' : '') + '</div></div>';
    return x + '</div>';
  }
  function zaReload(msg) { if (msg) toast(msg); return api('zoomAll', M.za.mid).then(function (d) { M.za.d = d; var y = window.scrollY; drawZoomAll(); window.scrollTo(0, y); }); }
  function zoomAllAct(act, el) {
    var A = M.za; if (!A) return;
    var r = A.d.rows.filter(function (x) { return x.id === el.dataset.id; })[0], mid = A.mid;
    var fail2 = function (e) { busy(el, false); toast(e.message, true); };
    if (act === 'zaFilter') { A.f = el.dataset.v; A.open = ''; return drawZoomAll(); }
    if (act === 'zaOpen') { A.open = A.open === el.dataset.id ? '' : el.dataset.id; return drawZaList(); }
    if (act === 'zaExcel') {
      var rows = zaShown();
      return downloadXlsx('Zoom links ' + A.d.meeting, ['Name', 'Center or what', 'Center', 'Email', 'Status', 'Link', 'Added by', 'When'],
        rows.map(function (x) { return [zaName(x), x.place, x.center || '', x.email, (ZA_ST[x.status] || [''])[0], x.joinUrl || '', x.by || '', String(x.at || '').slice(0, 16)]; })).catch(function (e) { toast(e.message, true); });
    }
    if (!r) return;
    if (act === 'zaEdit') { var f = el.closest('.zarow').querySelector('.zaform'); f.hidden = !f.hidden; return; }
    if (act === 'zaDecide') {
      var yes = el.dataset.v === '1'; if (!yes && !confirm('Reject ' + r.email + '? They cannot join.')) return;
      busy(el, true, '…'); return api('zoomDecide', mid, r.regId, r.email, yes).then(function () { return zaReload(yes ? 'Approved: Zoom emails them the link' : 'Rejected'); }).catch(fail2);
    }
    if (act === 'zaAgain' || act === 'zaSendNow') {
      busy(el, true, 'Sending through Zoom…');
      var call = r.kind === 'venue' ? api('zoomLink', mid, r.venueId, { first: r.first, last: r.last, email: r.email })
        : api('zoomSendBatch', mid, [r.id], act === 'zaAgain').then(function (x) { var y = x.results[0] || {}; if (!y.ok) throw new Error(y.error || 'Not sent'); return y; });
      return call.then(function () { return zaReload((act === 'zaAgain' ? 'Sent again to ' : 'Link sent to ') + r.email); }).catch(fail2);
    }
    if (act === 'zaCancel') {
      if (!confirm(r.status === 'saved' ? 'Remove this saved email?' : 'Cancel this link? It stops working.')) return;
      busy(el, true, '…');
      var c = r.kind === 'venue' ? api('zoomCancel', mid, r.venueId) : r.kind === 'person' ? api('zoomPersonCancel', mid, r.id) : api('zoomCancelReg', mid, r.regId, r.email);
      A.open = ''; return c.then(function () { return zaReload(r.status === 'saved' ? 'Removed' : 'Link cancelled'); }).catch(fail2);
    }
    if (act === 'zaSave') {
      var b = el.closest('.zaform'), later = el.dataset.v === '1';
      var v = { first: b.querySelector('.zaFirst').value.trim(), last: b.querySelector('.zaLast').value.trim(), email: b.querySelector('.zaEmail').value.trim().toLowerCase() };
      if (!v.first) return toast('Give the first name.', true);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return toast('Enter the email that should receive the link.', true);
      var changed = v.email !== r.email || v.first !== r.first || v.last !== r.last;
      if (!later && r.status !== 'saved' && changed && !confirm('This cancels the old link and sends a new one to ' + v.email + '. Zoom allows only a few of these to one email in a day. Go ahead?')) return;
      busy(el, true, later ? 'Saving…' : 'Sending through Zoom…');
      var s2 = r.kind === 'venue' ? api('zoomLink', mid, r.venueId, { first: v.first, last: v.last, email: v.email, later: later })
        : r.kind === 'person' ? api('zoomPerson', mid, { id: r.id, first: v.first, last: v.last, email: v.email, label: (b.querySelector('.zaLabel') || {}).value || '', later: later })
        : api('zoomFixReg', mid, r.regId, r.email, { first: v.first, last: v.last, email: v.email });
      A.open = ''; return s2.then(function () { return zaReload(later ? 'Saved. Not sent yet.' : 'Saved and sent to ' + v.email); }).catch(fail2);
    }
  }
  /** Link ids to send: the saved ones (not sent yet), or again = the ones already sent. Venues and people together. */
  function zoomIds(d, again) {
    var out = [];
    d.venues.forEach(function (v) { var x = again ? v.link : v.saved; if (x && x.rowId) out.push(x.rowId); });
    (d.people || []).forEach(function (p) { if (again ? p.sent : !p.sent) out.push(p.id); });
    return out;
  }
  function zoomPersonForm(p) {
    p = p || {};
    return '<div class="zpform" data-p="' + esc(p.id || 'new') + '"' + (p.id ? ' hidden' : '') + '>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><div style="flex:1;min-width:130px"><label class="l">First name</label><input class="zpFirst" value="' + esc(p.first || '') + '" maxlength="64"></div>' +
      '<div style="flex:1;min-width:130px"><label class="l">Last name</label><input class="zpLast" value="' + esc(p.last || '') + '" maxlength="64"></div></div>' +
      '<label class="l">What they are <span class="sub">(optional, e.g. Speaker, National team)</span></label><input class="zpLabel" value="' + esc(p.label || '') + '" maxlength="40">' +
      '<label class="l">Email that receives the link</label><input class="zpEmail" type="email" inputmode="email" value="' + esc(p.email || '') + '" placeholder="name@gmail.com">' +
      '<div class="acts" style="margin-top:10px">' + (p.sent ? '' : '<button class="btn soft" data-act="zoomPersonSave" data-p="' + esc(p.id || 'new') + '" data-v="1">Save for later</button>') +
      '<button class="btn" data-act="zoomPersonSave" data-p="' + esc(p.id || 'new') + '" data-v="0">Save and send</button></div></div>';
  }
  function zoomPeopleHTML(mid, d, m) {
    var rows = d.people.map(function (p) {
      var nm = (p.first + ' ' + p.last).trim(), body = '';
      if (p.sent) {
        var msg = '*LivingSeed · ' + m.name + '*\nYour Zoom link, ' + p.first + ':\n' + p.joinUrl + (d.zoom ? '\n' + zoomWhen(d.zoom) : '') + '\nThis link is for you only and works on one device at a time.';
        body = '<p class="sub" style="margin-top:6px">Sent to <b>' + esc(p.email) + '</b></p>' +
          '<div class="zlink"><input readonly value="' + esc(p.joinUrl) + '"><button class="btn soft mini" data-act="zoomCopy" data-v="' + esc(p.joinUrl) + '">Copy</button>' +
          '<a class="btn soft mini" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(msg) + '">WhatsApp</a></div>' +
          '<div class="acts" style="margin-top:8px"><button class="btn ghost mini" data-act="zoomPersonSend" data-p="' + esc(p.id) + '" data-v="1">Send again</button><button class="btn ghost mini" data-act="zoomPersonEdit" data-p="' + esc(p.id) + '">Edit details</button><button class="btn ghost mini danger-t" data-act="zoomPersonCancel" data-p="' + esc(p.id) + '">Cancel link</button></div>';
      } else body = '<p class="sub" style="margin-top:6px">Saved for <b>' + esc(p.email) + '</b>. Not sent yet.</p>' +
          '<div class="acts" style="margin-top:8px"><button class="btn soft mini" data-act="zoomPersonSend" data-p="' + esc(p.id) + '" data-v="0">Send now</button><button class="btn ghost mini" data-act="zoomPersonEdit" data-p="' + esc(p.id) + '">Edit details</button><button class="btn ghost mini danger-t" data-act="zoomPersonCancel" data-p="' + esc(p.id) + '">Remove</button></div>';
      return '<div class="card zven"><div class="pltop"><div style="min-width:0"><b>' + esc(nm) + '</b>' + (p.label ? '<div class="sub" style="font-size:12.5px">' + esc(p.label) + '</div>' : '') + '</div>' +
        (p.sent ? '<span class="pill g">✓ Link sent</span>' : '<span class="pill b">Not sent yet</span>') + '</div>' + body + zoomPersonForm(p) + '</div>';
    }).join('');
    return '<div class="group-h">People (not a center)</div>' +
      '<p class="help" style="margin:0 2px 8px">A speaker, the national team or a guest: each gets their own link. Field leaders do not see this list.</p>' +
      rows + '<div class="card zven"><b>Add a person</b>' + zoomPersonForm(null) + '</div>' +
      '<div class="acts"><button class="btn ghost mini" data-act="zoomCopyPeople" data-id="' + esc(mid) + '">Copy people from the last meeting</button></div>';
  }
  /** Sends the links in small groups, showing how far it has got. */
  function zoomSendAll(mid, again, el) {
    var d = M.zd || {}, ids = zoomIds(d, again), total = ids.length, ok = 0, bad = [];
    if (!total) return toast('Nothing to send.', true);
    if (!again && d.zoom && !d.zoom.branded && !confirm('The logo and banner are not marked done yet, so the emails go out without them. Send now anyway?')) return;
    if (again && !confirm('Send the same link email again to ' + total + (total === 1 ? ' person' : ' people') + '?')) return;
    var out = $('zSendOut');
    var step = function () {
      if (!ids.length) {
        busy(el, false);
        if (out) out.innerHTML = '<div class="state ' + (bad.length ? 'warn' : 'ok') + '" style="margin-top:10px"><b>' + ok + ' of ' + total + ' sent</b>' +
          (bad.length ? bad.map(function (x) { return '<div class="sub">' + esc(x.name) + (x.email ? ' (' + esc(x.email) + ')' : '') + ': ' + esc(x.error) + '</div>'; }).join('') : '') + '</div>';
        toast(ok + ' of ' + total + ' sent', !!bad.length);
        setTimeout(function () { M.keepScroll = true; L.route(); refreshTodo(); }, bad.length ? 2500 : 600);
        return;
      }
      busy(el, true, 'Sending ' + (ok + bad.length) + ' of ' + total + '…');
      return api('zoomSendBatch', mid, ids.splice(0, 8), again).then(function (r) {
        r.results.forEach(function (x) { if (x.ok) ok++; else bad.push(x); });
        return step();
      }).catch(function (e) { busy(el, false); toast(e.message, true); });
    };
    return step();
  }
  function zoomAct(act, el) {
    var mid = (location.hash.split('/')[2] || el.dataset.id);
    if (act === 'zoomCreate') {
      var p = readZoomFields();
      if (!p.zoomId && !p.start) return toast('Give the start date and time.', true);
      busy(el, true, 'Talking to Zoom…');
      return zoomOverlapOk(p, el.dataset.id).then(function (go) {
        if (!go) return busy(el, false);
        return api('zoomSave', el.dataset.id, p).then(function () { toast('Zoom meeting ready'); L.route(); });
      }).catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomUnlink') {
      if (!confirm('Stop using this Zoom meeting here? It stays in your Zoom account; the center links are no longer shown.')) return;
      return api('zoomUnlink', el.dataset.id).then(function () { toast('Done'); L.route(); }).catch(function (e) { toast(e.message, true); });
    }
    if (act === 'zoomEdit') { var f = document.querySelector('.zform[data-v="' + el.dataset.v + '"]'); f.hidden = !f.hidden; if (!f.hidden) f.querySelector('.zEmail').focus(); return; }
    if (act === 'zoomBrand') {
      busy(el, true, '…');
      return api('zoomBrand', el.dataset.id, el.dataset.v === '1').then(function () { toast(el.dataset.v === '1' ? 'Done: field leaders can now send the center links' : 'Branding marked not done'); L.route(); }).catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomWaiting') return zoomWaitingView(el.dataset.id, el);
    if (act === 'zoomJoined') return zoomJoinedView(el.dataset.id, el);
    if (act === 'zoomDecide') {
      var yes = el.dataset.v === '1';
      if (!yes && !confirm('Reject ' + el.dataset.e + '? They cannot join.')) return;
      busy(el, true, '…');
      return api('zoomDecide', el.dataset.id, el.dataset.r, el.dataset.e, yes).then(function () { toast(yes ? 'Approved: Zoom emails them the link' : 'Rejected'); zoomWaitingView(el.dataset.id, document.querySelector('[data-act=zoomWaiting]')); })
        .catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomCopy') {   // 2.13: never "copied" when nothing was; fall back where the phone refuses
      var tv = String(el.dataset.v || '');
      if (!tv) { toast('There is no link to copy yet. Open the page again in a moment.', true); return; }
      var fb = function () { var ta = document.createElement('textarea'); ta.value = tv; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(ta); ta.select(); var okc = false; try { okc = document.execCommand('copy'); } catch (e) {} ta.remove(); okc ? toast(el.dataset.t || 'Link copied') : prompt('Copy this:', tv); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(tv).then(function () { toast(el.dataset.t || 'Link copied'); }, fb); else fb();
      return;
    }
    if (act === 'zoomLink' || act === 'zoomAgain') {
      var box = document.querySelector('.zform[data-v="' + el.dataset.v + '"]');
      var p2 = { first: box.querySelector('.zFirst').value.trim(), last: box.querySelector('.zLast').value.trim(), email: act === 'zoomAgain' ? el.dataset.e : box.querySelector('.zEmail').value.trim() };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p2.email)) return toast('Enter the email that should receive the link.', true);
      busy(el, true, 'Sending through Zoom…');
      return api('zoomLink', mid, el.dataset.v, p2).then(function (r) { toast(r.again ? 'Sent again to ' + r.email : 'Link sent to ' + r.email); S.boot.zoomTodo = null; L.route(); refreshTodo(); })
        .catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomLater') {
      var bx = document.querySelector('.zform[data-v="' + el.dataset.v + '"]');
      var p3 = { first: bx.querySelector('.zFirst').value.trim(), last: bx.querySelector('.zLast').value.trim(), email: bx.querySelector('.zEmail').value.trim(), later: true };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p3.email)) return toast('Enter the email that should receive the link.', true);
      busy(el, true, 'Saving…');
      return api('zoomLink', mid, el.dataset.v, p3).then(function () { toast('Saved. Not sent yet.'); S.boot.zoomTodo = null; L.route(); refreshTodo(); })
        .catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomSendAll') return zoomSendAll(el.dataset.id, el.dataset.v === '1', el);
    if (act === 'zoomPersonEdit') { var pf = document.querySelector('.zpform[data-p="' + el.dataset.p + '"]'); pf.hidden = !pf.hidden; return; }
    if (act === 'zoomPersonSave') {
      var fb = document.querySelector('.zpform[data-p="' + el.dataset.p + '"]');
      var pp = { id: el.dataset.p === 'new' ? '' : el.dataset.p, first: fb.querySelector('.zpFirst').value.trim(), last: fb.querySelector('.zpLast').value.trim(),
        label: fb.querySelector('.zpLabel').value.trim(), email: fb.querySelector('.zpEmail').value.trim(), later: el.dataset.v === '1' };
      if (!pp.first) return toast('Give the person\'s first name.', true);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pp.email)) return toast('Enter the email that should receive the link.', true);
      busy(el, true, pp.later ? 'Saving…' : 'Sending through Zoom…');
      return api('zoomPerson', mid, pp).then(function (r) { toast(r.saved ? 'Saved. Not sent yet.' : 'Link sent to ' + r.email); M.keepScroll = true; L.route(); })
        .catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomPersonSend') {
      busy(el, true, 'Sending through Zoom…');
      return api('zoomSendBatch', mid, [el.dataset.p], el.dataset.v === '1').then(function (r) {
        var x = r.results[0] || {}; if (!x.ok) throw new Error(x.error || 'Not sent');
        toast((el.dataset.v === '1' ? 'Sent again to ' : 'Link sent to ') + x.email); M.keepScroll = true; L.route();
      }).catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomPersonCancel') {
      if (!confirm('Remove this person\'s Zoom link? If it was sent, it stops working.')) return;
      busy(el, true, '…');
      return api('zoomPersonCancel', mid, el.dataset.p).then(function () { toast('Removed'); M.keepScroll = true; L.route(); }).catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomCopyPeople') {
      busy(el, true, 'Copying…');
      return api('zoomCopyPeople', el.dataset.id).then(function (r) { toast(r.copied ? r.copied + ' copied from ' + r.from + '. Not sent yet.' : 'No new people to copy from earlier meetings.'); M.keepScroll = true; L.route(); })
        .catch(function (e) { busy(el, false); toast(e.message, true); });
    }
    if (act === 'zoomCancelLink') {
      if (!confirm('Remove this center\'s Zoom link or saved email? A sent link stops working.')) return;
      busy(el, true, 'Cancelling…');
      return api('zoomCancel', mid, el.dataset.v).then(function () { toast('Link cancelled'); L.route(); refreshTodo(); }).catch(function (e) { busy(el, false); toast(e.message, true); });
    }
  }
  function zoomWaitingView(mid, el) {
    busy(el, true, 'Asking Zoom…');
    api('zoomWaiting', mid).then(function (list) {
      busy(el, false);
      $('zExtra').innerHTML = '<div class="state ' + (list.length ? 'warn' : 'ok') + '" style="margin-top:10px"><b>' + (list.length ? list.length + ' waiting for approval' : 'Nobody is waiting') + '</b>' +
        '<p style="margin:4px 0 0;font-size:13px">' + (list.length ? 'They registered on Zoom\'s own page, not through a center link. Approve only people you know.' : 'Everyone in Zoom came through a center link.') + '</p>' +
        list.map(function (x) {
          return '<div class="feed"><div style="min-width:0"><b>' + esc(x.name) + '</b><div class="sub">' + esc(x.email) + '</div></div><div class="acts" style="margin:0;flex:none">' +
            '<button class="btn soft mini" data-act="zoomDecide" data-id="' + esc(mid) + '" data-r="' + esc(x.id) + '" data-e="' + esc(x.email) + '" data-v="1">Approve</button>' +
            '<button class="btn ghost mini danger-t" data-act="zoomDecide" data-id="' + esc(mid) + '" data-r="' + esc(x.id) + '" data-e="' + esc(x.email) + '" data-v="0">Reject</button></div></div>';
        }).join('') + '</div>';
    }).catch(function (e) { busy(el, false); toast(e.message, true); });
  }
  function zoomJoinedView(mid, el) {
    busy(el, true, 'Getting Zoom\'s report…');
    api('zoomJoined', mid).then(function (r) {
      busy(el, false);
      if (!r.ended) { $('zExtra').innerHTML = '<div class="state" style="margin-top:10px">Zoom gives the list of who joined after the meeting has ended (usually a few minutes later).</div>'; return; }
      var t = function (iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { timeZone: 'Africa/Monrovia', hour: '2-digit', minute: '2-digit' }); };
      var joined = r.venues.filter(function (v) { return v.joined; }).length;
      $('zExtra').innerHTML = '<div class="card" style="margin-top:10px;padding:12px"><b>Who joined</b><p class="sub">' + joined + ' of ' + r.venues.length + ' links joined' + (r.others.length ? ' · ' + r.others.length + ' without a center link' : '') + '</p>' +
        r.venues.map(function (v) { return '<div class="feed"><div style="min-width:0">' + (v.joined ? '✅ ' : '❌ ') + '<b>' + esc(v.venue) + '</b><div class="sub">' + esc(v.email) + '</div></div><div class="sub" style="text-align:right">' + (v.joined ? 'from ' + t(v.first) + '<br>' + v.minutes + ' min' + (v.times > 1 ? ' · rejoined ' + (v.times - 1) + '×' : '') : 'did not join') + '</div></div>'; }).join('') +
        (r.others.length ? '<div class="group-h">⚠️ Joined without a center link</div>' + r.others.map(function (o) { return '<div class="feed"><div style="min-width:0"><b>' + esc(o.name) + '</b><div class="sub">' + esc(o.email || 'no email') + '</div></div><div class="sub" style="text-align:right">from ' + t(o.first) + '<br>' + o.minutes + ' min</div></div>'; }).join('') : '') + '</div>';
    }).catch(function (e) { busy(el, false); toast(e.message, true); });
  }
  function refreshTodo() { S.quietCall = true; api('bootstrap').then(function (b) { S.boot.zoomTodo = b.zoomTodo; }).catch(function () {}); }

  /* ================= reports ================= */
  function g(o) { return o ? o.male + ' M · ' + o.female + ' F' + (o.other ? ' · ' + o.other + ' ?' : '') : ''; }
  function cardsHTML(rep) {
    var c = function (label, o) { return '<div class="mc"><span>' + label + '</span><b>' + (o ? o.total : 0) + '</b><small>' + g(o) + '</small></div>'; };
    return '<div class="mcards">' + c('Registered', rep.total) + c('Returning', rep.returning) + c('New', rep.newcomers) + (rep.decisions ? c('Decisions', rep.decisions.total) : '') + '</div>';
  }
  function table(head, rows) {
    return '<div class="tw"><table class="rt"><tr>' + head.map(function (h, i) { return '<th' + (i ? ' class="n"' : '') + '>' + esc(h) + '</th>'; }).join('') + '</tr>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (i ? ' class="n"' : '') + '>' + (c && c.html ? c.html : esc(c)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
  }
  /* bars by default, table on a tap; the choice is remembered on this phone */
  function repMode() { return L.sget ? (L.sget('ls_repview') || 'bars') : 'bars'; }
  var SEG = { mf: [['male', 'Men', 'm'], ['female', 'Women', 'f'], ['other', 'Not given', 'o']], rn: [['returning', 'Returning', 'r'], ['newcomers', 'New', 'n']] };
  function numText(x, kind) {
    if (kind === 'rn') return x.total + ' · ' + x.returning + ' returning · ' + x.newcomers + ' new';
    return x.total + ' · ' + x.male + ' M · ' + x.female + ' F' + (x.other ? ' · ' + x.other + ' ?' : '');
  }
  function legend(kind) {
    return '<div class="lgd">' + SEG[kind || 'mf'].filter(function (sg) { return sg[0] !== 'other'; }).map(function (sg) { return '<span><i class="sw ' + sg[2] + '"></i>' + sg[1] + '</span>'; }).join('') + '</div>';
  }
  /** items: [{label, sub, href, male, female, other, total, note}] */
  function barCard(id, title, items, o) {
    o = o || {};
    var kind = o.kind || 'mf', mode = repMode();
    var max = Math.max.apply(null, items.map(function (x) { return x.total; }).concat([1]));
    var head = '<div class="rhead"><b>' + esc(title) + '</b><button type="button" class="btn mini ghost" data-act="repMode">' + (mode === 'bars' ? 'Table' : 'Bars') + '</button></div>' + (o.help ? '<p class="sub" style="margin:2px 0 6px">' + esc(o.help) + '</p>' : '');
    if (!items.length) return '<div class="card" style="margin-top:12px">' + head + '<p class="sub">Nothing yet.</p></div>';
    var name = function (x) { return (x.href ? '<a href="' + esc(x.href) + '">' + esc(x.label) + '</a>' : esc(x.label)) + (x.sub ? '<div class="sub" style="font-size:12px">' + esc(x.sub) + '</div>' : ''); };
    if (mode === 'table') {
      var cols = kind === 'rn' ? ['Returning', 'New', 'Total'] : ['Male', 'Female', 'Total'];
      return '<div class="card" style="margin-top:12px">' + head + table([o.first || 'Name'].concat(cols).concat(o.extraHead ? [o.extraHead] : []), items.map(function (x) {
        return [{ html: name(x) }].concat(kind === 'rn' ? [x.returning, x.newcomers, x.total] : [x.male, x.female, x.total]).concat(o.extraHead ? [x.extra === undefined ? '' : x.extra] : []);
      })) + '</div>';
    }
    return '<div class="card" style="margin-top:12px">' + head + legend(kind) + '<div class="bars">' + items.map(function (x) {
      var w = Math.round(x.total / max * 100);
      var segs = SEG[kind].map(function (sg) { var v = x[sg[0]] || 0; return v ? '<i class="' + sg[2] + '" style="width:' + (v / (x.total || 1) * 100).toFixed(2) + '%" title="' + sg[1] + ' ' + v + '"></i>' : ''; }).join('');
      return '<div class="brow"><div class="bl"><div class="bn">' + name(x) + '</div><div class="bv"><b>' + x.total + '</b>' + esc(numText(x, kind).replace(/^\d+/, '')) + (x.note ? ' <span class="' + (x.noteUp ? 'up' : 'down') + '">' + esc(x.note) + '</span>' : '') + (x.extra !== undefined && o.extraHead ? ' · ' + x.extra + ' ' + esc(o.extraHead.toLowerCase()) : '') + (o.of ? ' · ' + Math.round(x.total / o.of * 100) + '%' : '') + '</div></div>' +
        '<div class="bt"><div class="bf" style="width:' + w + '%">' + segs + '</div></div></div>';
    }).join('') + '</div></div>';
  }
  function repTabs(on, mid, cid) {
    var t = function (k, label) { return '<button type="button" class="ch' + (on === k ? ' on' : '') + '" data-act="repTab" data-v="' + k + '" data-m="' + esc(mid || '') + '" data-c="' + esc(cid || '') + '">' + label + '</button>'; };
    return '<div class="chips rtabs">' + t('meeting', 'This meeting') + t('questions', 'Questions') + t('years', 'Over time') + '<a class="ch" href="#/outreachrep">By area</a></div>';
  }
  function demoCard(ms) {
    if (!has('system.settings')) return '';
    var on = ms.some(function (m) { return m.demo; });
    return '<div class="card" style="margin-top:12px"><b>Demo data</b><p class="sub">' + (on
      ? 'Three made-up MLRs (2023 to 2025) with about 1,400 made-up people are in. They are marked "demo", are never found at the registration desk, and your real meetings and people are not touched. Remove them when you are done looking.'
      : 'See how these reports look with made-up data: three MLRs (2023 to 2025), regions, zones, fields, centers, decisions and answers. Your real meetings and people are not touched, and you can remove it all with one tap.') +
      '</p><div class="acts">' + (on ? '<button class="btn danger" data-act="demoRemove">Remove demo data</button>' : '<button class="btn soft" data-act="demoAdd">Add demo data</button>') + '</div></div>';
  }
  function upDown(now, before) { if (before === undefined || before === null) return null; var d = now - before; return { note: (d >= 0 ? '▲ ' : '▼ ') + Math.abs(d), noteUp: d >= 0 }; }

  L.views.reports = function (mid, cid) {
    loading('Counting…');
    var tab = M.repTab || 'meeting';
    L.fresh('rep:' + [mid || '', cid || '', tab === 'years' ? 'years:' + (M.repSeries || '') : 'm'].join('|'), function () {
      return Promise.all([api('reportsHome', mid || '', cid || '', tab === 'years' ? 'years' : 'meeting', M.repSeries || ''), loadBasics().catch(function () {})]).then(function (r) { return r[0]; });
    }, function (d) {
      var ms = M.meetings = d.meetings;
      if (!ms.length) return view('<div class="hint">No meetings yet.</div>' + demoCard(ms));
      var chosen = ms.filter(function (m) { return m.id === d.chosenId; })[0] || ms[0];
      if (tab === 'years' && d.trend) {
        var seen = {}, series = [];
        ms.forEach(function (m) { if (!seen[m.seriesId]) { seen[m.seriesId] = 1; series.push({ id: m.seriesId, name: m.seriesName || m.short, demo: m.demo }); } });
        M.repData = { years: d.trend, series: series, sid: d.seriesId, cid: cid, chosen: chosen, ms: ms };
        return drawYears();
      }
      var myC = S.boot.me.national ? chosen.allCenters : S.boot.me.centers;
      M.repData = { rep: d.report, ms: ms, chosen: chosen, cid: cid, myC: myC };
      drawReport();
    });
  };
  function scopeSelect(rep, myC, cid, chosen) {
    return '<select id="rC">' + (S.boot.me.national ? '<option value="">All centers</option>' : (myC.length > 1 || (rep.perArea && rep.perArea.length) ? '<option value="">' + (S.boot.me.areaLevel ? 'All of my ' + S.boot.me.areaLevel : 'My centers') + '</option>' : '')) +
      ['region', 'zone', 'field'].map(function (lv) {
        var list = (rep.perArea || []).filter(function (a) { return a.level === lv; });
        return list.length ? '<optgroup label="' + { region: 'Regions', zone: 'Zones', field: 'Fields' }[lv] + '">' + list.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === cid ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') + '</optgroup>' : '';
      }).join('') +
      '<optgroup label="Centers">' + myC.filter(function (c) { return chosen.demo === (String(c).indexOf('DEMO-') === 0); }).map(function (c) { return '<option value="' + esc(c) + '"' + (c === cid ? ' selected' : '') + '>' + esc(centerName(c)) + '</option>'; }).join('') + '</optgroup></select>';
  }
  function drawReport() {
    var d = M.repData, rep = d.rep, chosen = d.chosen, cid = d.cid, ms = d.ms, tab = M.repTab || 'meeting';
    setTitle('Reports · ' + chosen.short);
    var decs = rep.decisions;
    var top = repTabs(tab, chosen.id, cid) +
      '<div class="bar" style="margin-top:8px"><select id="rM">' + ms.map(function (m) { return '<option value="' + esc(m.id) + '"' + (m.id === chosen.id ? ' selected' : '') + '>' + esc(m.short) + (m.demo ? ' · demo' : '') + '</option>'; }).join('') + '</select>' +
      scopeSelect(rep, d.myC, cid, chosen) +
      (has('rep.export') ? '<button class="btn soft" data-act="exportMeeting" data-id="' + esc(chosen.id) + '" data-c="' + esc(cid || '') + '">' + I.download + 'Excel</button>' : '') + '</div>' +
      (chosen.demo ? '<div class="state" style="margin-top:8px">Demo data, made up to show the reports. Your real meetings are not affected.</div>' : '');
    var body;
    if (tab === 'questions') {
      body = rep.questions.length ? rep.questions.map(function (q) {
        var multi = q.type === 'multi', text = QCH.indexOf(q.type) < 0;
        return barCard('q' + q.id, q.label, q.options.map(function (o) { return { label: o.value, male: o.male, female: o.female, other: o.other, total: o.total }; }), {
          first: 'Answer', of: q.answered.total,
          help: q.answered.total + ' of ' + q.of + ' answered (' + q.answered.male + ' M · ' + q.answered.female + ' F)' + (multi ? '. People could choose more than one.' : '') + (text ? '. The most common answers.' : '')
        });
      }).join('') : '<div class="hint" style="margin-top:12px">This meeting has no extra questions. You can add them when you edit the meeting.</div>';
    } else {
      var parentName = function (a) { var p = (rep.perArea || []).filter(function (x) { return x.id === a.parentId; })[0] || L.geo().areas.filter(function (x) { return x.id === a.parentId; })[0]; return p ? p.name : ''; };
      body = cardsHTML(rep) +
        (rep.previous ? '<p class="sub" style="margin-top:8px">' + esc(rep.previous.name) + ': ' + rep.previous.total.total + ' registered (' + g(rep.previous.total) + '). ' + (rep.total.total >= rep.previous.total.total ? '▲ ' : '▼ ') + Math.abs(rep.total.total - rep.previous.total.total) + '</p>' : '') +
        barCard('ret', 'Returning and new', [{ label: 'Returning', male: rep.returning.male, female: rep.returning.female, other: rep.returning.other, total: rep.returning.total }, { label: 'New', male: rep.newcomers.male, female: rep.newcomers.female, other: rep.newcomers.other, total: rep.newcomers.total }], { first: '' }) +
        ['region', 'zone', 'field'].map(function (lv) {
          var list = (rep.perArea || []).filter(function (a) { return a.level === lv; }).sort(function (a, b) { return b.total - a.total; });
          if (!list.length || (cid && list.length === 1 && list[0].id === cid)) return '';
          return barCard(lv, 'By ' + lv, list.map(function (a) {
            return { label: a.name, href: '#/reports/' + chosen.id + '/' + a.id, sub: [lv !== 'region' ? parentName(a) : '', a.joint ? 'incl. ' + a.joint + ' joint center' + (a.joint > 1 ? 's' : '') : ''].filter(Boolean).join(' · '), male: a.male, female: a.female, other: a.other, total: a.total, extra: decs ? (a.decisions || 0) : undefined };
          }), { first: ({ region: 'Region', zone: 'Zone', field: 'Field' })[lv], extraHead: decs ? 'Decisions' : '' });
        }).join('') +
        (rep.perVenue && rep.perVenue.length ? barCard('venue', 'By center', rep.perVenue.map(function (x) { return { label: x.venue, sub: x.center && x.center !== x.venue ? x.center : '', male: x.male, female: x.female, other: x.other, total: x.total }; }), { first: 'Center' }) : '') +
        barCard('center', 'By center', rep.perCenter.map(function (x) {
          var dc = decs ? (decs.byCenter.filter(function (y) { return y.center === x.center; })[0] || { total: 0 }) : null;
          return { label: x.center, male: x.male, female: x.female, other: x.other, total: x.total, extra: dc ? dc.total : undefined };
        }), { first: 'Center', extraHead: decs ? 'Decisions' : '' }) +
        (decs ? barCard('dec', 'Decisions by type', decs.byType.map(function (t) { return { label: t.name, sub: t.scope === 'center' ? t.center : '', male: t.male, female: t.female, other: t.other, total: t.total }; }), { first: 'Decision type', help: 'All decisions: ' + decs.total.total + ' (' + g(decs.total) + ')' }) : '') +
        barCard('age', 'Age groups', rep.ages.filter(function (a) { return a.total; }).map(function (a) { return { label: a.group, male: a.male, female: a.female, other: a.other, total: a.total }; }), { first: 'Age' }) +
        '<div id="repRA"></div>' +
        '<div class="card" style="margin-top:12px"><b>Lists of people</b><p class="sub">Phone numbers included, for follow-up.</p><div class="acts">' +
        '<button class="btn soft" data-act="listFirst" data-id="' + esc(chosen.id) + '">First-timers at ' + esc(chosen.short) + '</button>' +
        '<button class="btn soft" data-act="listStopped" data-id="' + esc(chosen.id) + '">Stopped coming</button>' +
        '<button class="btn soft" data-act="listNotIn">Came to one series, not another</button></div></div>';
    }
    var y = window.scrollY;
    view(top + body + demoCard(ms));
    if ($('repRA')) { M.raAll = false; drawRegistrars(rep, 'repRA', cid || '', false); }
    if (M.keepScroll) { window.scrollTo(0, y); M.keepScroll = false; }
    var nav = function () { location.hash = '#/reports/' + $('rM').value + ($('rC').value ? '/' + $('rC').value : ''); };
    $('rM').onchange = function () { $('rC').value = ''; nav(); }; $('rC').onchange = nav;
    M.repCenter = cid || '';
  }

  /* year to year: one series over the years */
  function drawYears() {
    var d = M.repData, t = d.years, cid = d.cid, mt = t.meetings, demo = String(d.sid).indexOf('DEMO-') === 0;
    setTitle('Reports · ' + t.series + (t.freq === 'monthly' ? ' month by month' : ' year to year'));
    var areaOpts = ['region', 'zone', 'field'].map(function (lv) {
      var list = (t.perArea || []).filter(function (a) { return a.level === lv; });
      return list.length ? '<optgroup label="' + { region: 'Regions', zone: 'Zones', field: 'Fields' }[lv] + '">' + list.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === cid ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') + '</optgroup>' : '';
    }).join('');
    var top = repTabs('years', d.chosen.id, cid) +
      '<div class="bar" style="margin-top:8px"><select id="ySer">' + d.series.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === d.sid ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select>' +
      '<select id="yC"><option value="">' + (S.boot.me.national ? 'All centers' : 'All of mine') + '</option>' + areaOpts +
      '<optgroup label="Centers">' + t.perCenter.map(function (c) { return '<option value="' + esc(c.centerId) + '"' + (c.centerId === cid ? ' selected' : '') + '>' + esc(c.center) + '</option>'; }).join('') + '</optgroup></select></div>' +
      (demo ? '<div class="state" style="margin-top:8px">Demo data, made up to show the reports. Your real meetings are not affected.</div>' : '');
    if (!mt.length) return view(top + '<div class="hint" style="margin-top:12px">No meetings in this series yet.</div>');
    var last = mt[mt.length - 1], prev = mt[mt.length - 2];
    var body = '<div class="mcards" style="margin-top:12px">' +
      '<div class="mc"><span>' + esc(last.short) + '</span><b>' + last.total.total + '</b><small>' + g(last.total) + '</small></div>' +
      (prev ? '<div class="mc"><span>Change from ' + esc(prev.short) + '</span><b>' + (last.total.total >= prev.total.total ? '▲ ' : '▼ ') + Math.abs(last.total.total - prev.total.total) + '</b><small>' + (prev.total.total ? Math.round((last.total.total - prev.total.total) / prev.total.total * 100) + '%' : '') + '</small></div>' : '') +
      '<div class="mc"><span>Returning</span><b>' + last.returning.total + '</b><small>' + (last.total.total ? Math.round(last.returning.total / last.total.total * 100) : 0) + '% of ' + esc(last.short) + '</small></div></div>' +
      barCard('yt', 'Registered each year', mt.map(function (m, i) { var x = m.total, u = upDown(x.total, i ? mt[i - 1].total.total : null); return { label: m.short, male: x.male, female: x.female, other: x.other, total: x.total, note: u && u.note, noteUp: u && u.noteUp }; }), { first: 'Meeting' }) +
      barCard('yr', 'Returning and new each year', mt.map(function (m) { return { label: m.short, returning: m.returning.total, newcomers: m.newcomers.total, total: m.total.total }; }), { first: 'Meeting', kind: 'rn', help: 'Returning means they came to any LivingSeed meeting before.' }) +
      barCard('yrm', 'Returning each year, men and women', mt.map(function (m) { var x = m.returning; return { label: m.short, male: x.male, female: x.female, other: x.other, total: x.total }; }), { first: 'Meeting' }) +
      (mt.some(function (m) { return m.decisions; }) ? barCard('yd', 'Decisions each year', mt.filter(function (m) { return m.decisions; }).map(function (m) { var x = m.decisions; return { label: m.short, male: x.male, female: x.female, other: x.other, total: x.total }; }), { first: 'Meeting' }) : '') +
      ['region', 'zone', 'field'].map(function (lv) {
        var list = (t.perArea || []).filter(function (a) { return a.level === lv && a.byMeeting.some(function (x) { return x.total; }); });
        if (!list.length || cid) return '';
        return yearGroups('By ' + lv + ' over the years', list.map(function (a) { return { name: a.name, rows: a.byMeeting }; }), mt);
      }).join('') +
      (cid && t.perCenter.length < 2 ? '' : yearGroups('By center over the years', t.perCenter.map(function (c) { return { name: c.center, rows: c.byMeeting }; }), mt));
    view(top + body + demoCard(d.ms));
    $('ySer').onchange = function () { M.repSeries = $('ySer').value; location.hash = '#/reports/' + d.chosen.id; L.route(); };
    $('yC').onchange = function () { location.hash = '#/reports/' + d.chosen.id + ($('yC').value ? '/' + $('yC').value : ''); };
  }
  /** a group per center (or area): one bar per year, men and women */
  function yearGroups(title, groups, mt) {
    var mode = repMode();
    var head = '<div class="rhead"><b>' + esc(title) + '</b><button type="button" class="btn mini ghost" data-act="repMode">' + (mode === 'bars' ? 'Table' : 'Bars') + '</button></div>';
    if (mode === 'table') return '<div class="card" style="margin-top:12px">' + head + table(['Name'].concat(mt.map(function (m) { return m.short; })), groups.map(function (gp) {
      return [gp.name].concat(gp.rows.map(function (x) { return { html: '<b>' + x.total + '</b><div class="sub" style="font-size:11px">' + x.male + ' M · ' + x.female + ' F</div>' }; }));
    })) + '</div>';
    var max = Math.max.apply(null, groups.map(function (gp) { return Math.max.apply(null, gp.rows.map(function (x) { return x.total; })); }).concat([1]));
    return '<div class="card" style="margin-top:12px">' + head + legend('mf') + groups.map(function (gp) {
      var lastT = gp.rows[gp.rows.length - 1].total, prevT = gp.rows.length > 1 ? gp.rows[gp.rows.length - 2].total : null, u = upDown(lastT, prevT);
      return '<div class="ygrp"><div class="yname">' + esc(gp.name) + (u ? ' <span class="' + (u.noteUp ? 'up' : 'down') + '">' + esc(u.note) + '</span>' : '') + '</div>' + gp.rows.map(function (x, i) {
        var w = Math.round(x.total / max * 100);
        return '<div class="yrow"><span class="yl">' + esc(mt[i].year || mt[i].short) + '</span><div class="bt"><div class="bf" style="width:' + w + '%">' +
          (x.male ? '<i class="m" style="width:' + (x.male / x.total * 100).toFixed(2) + '%"></i>' : '') + (x.female ? '<i class="f" style="width:' + (x.female / x.total * 100).toFixed(2) + '%"></i>' : '') + (x.other ? '<i class="o" style="width:' + (x.other / x.total * 100).toFixed(2) + '%"></i>' : '') +
          '</div></div><span class="yv">' + (x.total ? '<b>' + x.total + '</b> ' + x.male + ' M · ' + x.female + ' F' : '<span class="sub">—</span>') + '</span></div>';
      }).join('') + '</div>';
    }).join('') + '</div>';
  }
  function showList(title, people) {
    L.openSheet(title + ' (' + people.length + ')', people.length ? people.map(function (p) {
      return '<div class="feed"><div style="min-width:0"><a href="#/person/' + esc(p.id) + '" data-act="closeSheet"><b>' + esc(p.name) + '</b></a><div class="sub">' + esc([p.gender, p.center, p.church].filter(Boolean).join(' · ')) + '</div><div style="margin-top:4px">' + contactLinks(p) + '</div></div></div>';
    }).join('') : '<div class="hint">No one.</div>', (people.length && has('rep.export') ? '<button class="btn soft" id="lsXl">' + I.download + 'Excel</button>' : '') + '<button class="btn ghost" data-act="closeSheet">Close</button>');
    if ($('lsXl')) $('lsXl').onclick = function () {
      var me0 = S.boot.me, short = !me0.national && !(me0.areas || []).length;   // 2.20: center leaders get the short list
      (short ? downloadXlsx(title, ['Name', 'Gender', 'Phone (Orange)', 'Phone (Lonestar)', 'Address (city, town or community)', 'Last center'],
          people.map(function (p) { return [p.name, p.gender, p.phone1, p.phone2, p.community, p.center]; }))
        : downloadXlsx(title, ['ID', 'Name', 'Gender', 'Phone (Orange)', 'Phone (Lonestar)', 'Email', 'Church', 'Community', 'Last center', 'Meetings'],
          people.map(function (p) { return [p.id, p.name, p.gender, p.phone1, p.phone2, p.email, p.church, p.community, p.center, p.meetings]; }))).catch(function (e) { toast(e.message, true); });
    };
  }

  /* ================= events ================= */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el || !S.boot) return;
    var act = el.dataset.act;
    if (act === 'chip') {
      var grp = el.parentElement;
      if (grp.dataset.one) { var was = el.classList.contains('on'); grp.querySelectorAll('.ch').forEach(function (b) { b.classList.remove('on'); }); if (!was) el.classList.add('on'); }
      else el.classList.toggle('on');
      if ($('ciMatch') && $('sheetBody').contains(el)) { var f = readFields($('sheetBody')); showMatches(f); }
      return;
    }
    switch (act) {
      case 'newMeeting': return loadBasics().then(function () { meetingEditor(null); });
      case 'typeCreate': return typeCreate(el.dataset.id);
      case 'typeEdit': { var tt = (M.series || []).filter(function (x) { return x.id === el.dataset.id; })[0]; return tt && tt.kind === 'outreach' ? outreachSheet(tt.id) : typeSheet(el.dataset.id); }
      case 'outreachNew': return outreachSheet('');
      case 'localSet': {
        var on = el.checked;
        if (!on && !confirm('Stop fields, zones and regions creating their own meetings? Meetings they already made stay.')) { el.checked = true; return; }
        return api('localMeetingsSet', on).then(function () { S.boot.localMeetings = on; toast(on ? 'Fields, zones and regions may create their own meetings' : 'Only national creates meetings now'); }).catch(function (x) { el.checked = !on; toast(x.message, true); });
      }
      case 'catsEdit': return catsSheet();
      case 'orPer': M.orPer = el.dataset.v; return L.route();
      case 'orCat': M.orCat = el.dataset.v; return L.route();
      case 'orAll': M.orAll = !!el.dataset.v; return L.route();
      case 'orAud': M.orAud = el.dataset.v; return L.route();
      case 'orExcel': return orExcel();
      case 'countsSave':
        busy(el, true);
        return api('meetingCountsSave', el.dataset.id, { boys: $('cBoys').value, girls: $('cGirls').value }).then(function () { toast('Numbers saved'); L.route(); }).catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'typesSeed': return typesSeed(el);
      case 'hostShare': return M.cur && M.cur.id === el.dataset.id ? hostShare(M.cur) : null;
      case 'venueNew': return M.cur ? venueSheet(M.cur, { id: '', name: '', location: '', contact1: '', contact2: '' }) : null;
      case 'venueRemove':
        if (!confirm('Remove this center from the meeting?')) return;
        busy(el, true, 'Removing…');
        return api('venueRemove', el.dataset.id).then(function () { L.closeSheet(); toast('Center removed'); L.route(); }).catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'venueEdit': { var cv = M.cur && M.cur.venues.filter(function (x) { return x.id === el.dataset.id; })[0]; return cv ? venueSheet(M.cur, cv) : null; }
      case 'typeUsual':
        if (!confirm('New meetings of this type will start with this meeting\'s centers, contact numbers, form, decisions, Zoom time and teams. Continue?')) return;
        busy(el, true, 'Saving…');
        return api('seriesSave', { id: el.dataset.s, setupFrom: el.dataset.id }).then(function () { toast('Saved as the usual setup'); M.series = null; L.route(); }).catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'editMeeting': return Promise.all([api('meetingGet', el.dataset.id), loadBasics(), M.meetings ? null : api('meetingsList').then(function (r) { M.meetings = r; })]).then(function (r) { meetingEditor(r[0]); }).catch(function (x) { toast(x.message, true); });
      case 'setStatus': {
        var v = el.dataset.v;
        if (v === 'closed' && !confirm('Close ' + (el.dataset.name || 'this meeting') + '?\n\nRegistration stops at every center. Reports and Excel stay. You can reopen it later.')) return;
        busy(el, true, 'Working…');
        return api('meetingSetStatus', el.dataset.id, v).then(function () { toast(v === 'open' ? 'Meeting is open' : 'Meeting closed'); L.route(); }).catch(function (x) { busy(el, false); toast(x.message, true); });
      }
      case 'demoAdd':
        busy(el, true, 'Adding demo data…');
        return api('demoCreate').then(function (r) { toast('Demo added: ' + r.meetings + ' meetings, ' + r.people + ' people'); M.repSeries = 'DEMO-S1'; M.vsug = null; location.hash = '#/reports/DEMO-M2025'; L.route(); })
          .catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'demoRemove':
        if (!confirm('Remove all demo data? Only the made-up meetings and people go. Your real data stays as it is.')) return;
        busy(el, true, 'Removing…');
        return api('demoRemove').then(function () { toast('Demo data removed'); M.repSeries = ''; location.hash = '#/reports'; L.route(); })
          .catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'zoomWaiting': case 'zoomJoined': case 'zoomDecide': case 'zoomBrand':
      case 'zoomCreate': case 'zoomUnlink': case 'zoomEdit': case 'zoomCopy': case 'zoomLink': case 'zoomAgain': case 'zoomCancelLink':
      case 'zoomLater': case 'zoomSendAll': case 'zoomPersonEdit': case 'zoomPersonSave': case 'zoomPersonSend': case 'zoomPersonCancel': case 'zoomCopyPeople': return zoomAct(act, el);
      case 'zaFilter': case 'zaOpen': case 'zaExcel': case 'zaEdit': case 'zaDecide': case 'zaAgain': case 'zaSendNow': case 'zaCancel': case 'zaSave': return zoomAllAct(act, el);
      case 'repMode':
        L.sset('ls_repview', repMode() === 'bars' ? 'table' : 'bars'); M.keepScroll = true;
        return M.repData && M.repData.years ? drawYears() : drawReport();
      case 'repTab': {
        var was = M.repTab || 'meeting'; M.repTab = el.dataset.v;
        if (was !== 'years' && M.repTab !== 'years' && M.repData && M.repData.rep) return drawReport();
        return L.route();
      }
      case 'centerEdit': return L.loadAll(['centers']).then(function () { L.openCenter(el.dataset.id); }).catch(function (x) { toast(x.message, true); });
      case 'exportMeeting':
        busy(el, true, 'Preparing…');
        return api('exportRows', el.dataset.id, el.dataset.c || '').then(function (r) { return downloadXlsx(r.name, r.head, r.rows); }).then(function () { busy(el, false); toast('Downloaded'); })
          .catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'ciVenue': CI.venue = el.dataset.v; L.sset('ls_venue_' + CI.mid, CI.venue); return drawCheckin();
      case 'ciOpen': return ciSheet(personById(el.dataset.id));
      case 'ciMineAll': CI.showAllMine = true; return drawDeskExtras(false);
      case 'raAll': M.raAll = true; return drawRegistrars(M.raRep, M.raEl, M.raCenter);
      case 'raOpen': return registrarSheet(el.dataset.k, el.dataset.m, el.dataset.c || '');
      case 'ciNew': return ciSheet(null);
      case 'notThem': S.confirmNew = true; $('ciMatch').innerHTML = '<div class="state ok" style="margin-top:12px">OK, registering as a new person.</div>'; return;
      case 'personEdit': return personEdit();
      case 'flagDup': return flagDup(el.dataset.id);
      case 'dupOpen': return dupOpen(Number(el.dataset.i));
      case 'unmerge':
        if (!confirm('Undo this merge? Both records come back as they were.')) return;
        busy(el, true, 'Undoing…');
        return api('unmerge', el.dataset.id).then(function () { toast('Merge undone'); M.idxAt = 0; L.route(); }).catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'imSrc':
        IM.src = el.dataset.v; IM.source = null;
        el.parentElement.querySelectorAll('.ch').forEach(function (b) { b.classList.toggle('on', b === el); });
        $('imSheet').classList.toggle('hidden', IM.src === 'file'); $('imFile').classList.toggle('hidden', IM.src !== 'file'); return;
      case 'imNext1': IM.mid = $('imM').value; if (!IM.mid) return toast('Choose the meeting.', true); IM.source = null; return imStep1();
      case 'imBack': IM.step--; return drawImport();
      case 'imNext2': return imPreview(el);
      case 'imChoice': IM.choices[el.dataset.row] = el.dataset.v; el.parentElement.querySelectorAll('.ch').forEach(function (b) { b.classList.toggle('on', b === el); }); return;
      case 'imAll': IM.prev.checks.forEach(function (x) { IM.choices[x.row] = el.dataset.v; }); return drawImport();
      case 'imCommit': return imCommit(el);
      case 'plNewOk': {
        var k = el.dataset.k, nm = (document.querySelector('.plName[data-k="' + k + '"]') || {}).value || '', fs = document.querySelector('.plField[data-k="' + k + '"]');
        if (nm.trim().length < 2) return toast('Type the new center\'s name.', true);
        IM.places = IM.places || {}; IM.places[k] = { kind: 'new', name: nm.trim(), fieldId: fs ? fs.value : '' };
        return placesChanged();
      }
      case 'imAgain': IM = { mid: '', step: 1 }; return drawImport();
      case 'dtNew': return dtNew();
      case 'dtToggle':
        busy(el, true, '…');
        return api('decisionTypeSave', { id: el.dataset.id, name: el.dataset.name, active: el.dataset.on === '1' }).then(function () { L.route(); }).catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'listFirst': busy(el, true, 'Finding…'); return api('listReport', 'firstTimers', { a: el.dataset.id, centerId: M.repCenter }).then(function (r) { busy(el, false); showList('First-timers', r); }).catch(function (x) { busy(el, false); toast(x.message, true); });
      case 'listStopped': {
        var ms = M.meetings.filter(function (m) { return m.id !== el.dataset.id; });
        var cur = M.meetings.filter(function (m) { return m.id === el.dataset.id; })[0];
        L.openSheet('Stopped coming', '<label class="l">Came to</label><select id="lsA">' + ms.map(function (m) { return '<option value="' + esc(m.id) + '">' + esc(m.short) + '</option>'; }).join('') + '</select><label class="l">But not to</label><select id="lsB">' + M.meetings.map(function (m) { return '<option value="' + esc(m.id) + '"' + (m.id === cur.id ? ' selected' : '') + '>' + esc(m.short) + '</option>'; }).join('') + '</select>',
          '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="lsGo">Show the list</button>');
        $('lsGo').onclick = function () { var b = this; busy(b, true, 'Finding…'); api('listReport', 'stopped', { a: $('lsA').value, b: $('lsB').value, centerId: M.repCenter }).then(function (r) { showList('Stopped coming', r); }).catch(function (x) { busy(b, false); toast(x.message, true); }); };
        return;
      }
      case 'listNotIn':
        return loadBasics().then(function () {
          L.openSheet('Came to one series, not another', '<label class="l">Came to</label><select id="lsA">' + M.series.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') + '</select><label class="l">Never came to</label><select id="lsB">' + M.series.map(function (s, i) { return '<option value="' + esc(s.id) + '"' + (i === 1 ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select>',
            '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="lsGo">Show the list</button>');
          $('lsGo').onclick = function () { var b = this; busy(b, true, 'Finding…'); api('listReport', 'notIn', { a: $('lsA').value, b: $('lsB').value, centerId: M.repCenter }).then(function (r) { showList($('lsA').selectedOptions[0].text + ' but not ' + $('lsB').selectedOptions[0].text, r); }).catch(function (x) { busy(b, false); toast(x.message, true); }); };
        });
    }
  });
})();
