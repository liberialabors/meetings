/* LivingSeed Meetings 2.2 — the team for a meeting, and the self-registration link (sign-in side) */
(function () {
  'use strict';
  var L = window.LS, S = L.S, api = L.api, esc = L.esc, I = L.I, has = L.has, toast = L.toast, busy = L.busy;
  var $ = function (id) { return document.getElementById(id); };
  var T = {};   // state for this file
  L.titles.pending = 'Waiting to confirm';
  [['ASSIGN', 'Chose the team for a meeting'], ['SELFREG_ON', 'Opened the self-registration link'], ['SELFREG_OFF', 'Closed the self-registration link'],
    ['SELFREG_ACCEPT', 'Confirmed a self-registration'], ['SELFREG_REJECT', 'Turned down a self-registration']].forEach(function (x) { L.actions[x[0]] = x[1]; });

  function regUrl(m, key) { return L.appUrl() + 'register.html?m=' + encodeURIComponent(m.id) + '&k=' + encodeURIComponent(key); }
  function fullName(p) { return [p.first_name, p.middle_name, p.last_name].filter(Boolean).join(' '); }

  /* ---------- extra cards on a meeting's page ---------- */
  L.afterMeeting = function (m) {
    T.m = m;
    var box = $('mExtra'); if (!box) return;
    var h = '';
    var canLink = has('meetings.selfreg'), canConfirm = has('reg.confirmSelf');
    if (m.status === 'open' && (canLink || (canConfirm && m.selfReg))) {
      h += '<div class="card" style="margin-top:14px"><div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><h3>Self-registration link</h3>' +
        '<p class="sub">' + (m.selfReg ? 'Open. People register themselves; you confirm them.' : 'Closed. Nobody can see it until you open it.') + '</p></div>' +
        '<span class="pill ' + (m.selfReg ? 'g' : '') + '">' + (m.selfReg ? 'On' : 'Off') + '</span></div>';
      if (m.selfReg && m.selfRegKey) {
        var url = regUrl(m, m.selfRegKey);
        var msg = 'Register for ' + m.name + ' here:\n' + url + '\nA leader at your center will confirm you.';
        h += '<input readonly id="srUrl" value="' + esc(url) + '" style="margin-top:12px;font-size:13px">' +
          '<div class="share-row"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=' + esc(encodeURIComponent(msg)) + '">WhatsApp</a>' +
          '<button class="btn soft" data-act="srCopy">Copy link</button>' +
          (canConfirm ? '<a class="btn soft" href="#/pending/' + esc(m.id) + '">Waiting' + (m.pending ? ' (' + m.pending + ')' : '') + '</a>' : '') + '</div>';
      }
      if (canLink) {
        h += '<div class="share-row">' + (m.selfReg
          ? '<button class="btn ghost" data-act="srSet" data-v="off">Close the link</button><button class="btn ghost" data-act="srSet" data-v="new">New link</button>'
          : '<button class="btn" data-act="srSet" data-v="on">Open the link</button>') + '</div>' +
          (m.selfReg ? '<p class="help">New link: the old one stops working (use it if the link went to the wrong people).</p>' : '');
      }
      h += '</div>';
    } else if (canConfirm && m.pending) {
      h += '<div class="card" style="margin-top:14px"><a class="btn soft" href="#/pending/' + esc(m.id) + '">' + m.pending + ' waiting to confirm</a></div>';
    }
    if (has('meetings.assign') && m.status !== 'closed' && m.myCenters.length) {
      h += '<div class="card" style="margin-top:14px" id="teamCard"><h3>Team for this meeting</h3><p class="sub"><span class="spin dark"></span> Loading…</p></div>';
    }
    box.innerHTML = h;
    if ($('teamCard')) loadTeam(m);
  };

  function loadTeam(m) {
    api('assignmentsGet', m.id).then(function (rows) {
      T.team = rows;
      var card = $('teamCard'); if (!card) return;
      card.innerHTML = '<h3>Team for this meeting</h3><p class="sub">Who works the registration desk at each center. Leaders can always register people.</p><div class="list" style="margin-top:10px">' +
        rows.map(function (r, i) {
          var lead = (r.leaders || []).filter(function (u) { return r.chosen.indexOf(u.id) >= 0; }).map(function (u) { return u.name + (u.role && u.role !== 'Center Leader' ? ' (' + u.role + ')' : ''); });
          var own = r.team.filter(function (u) { return r.chosen.indexOf(u.id) >= 0; }).map(function (u) { return u.name; });
          var help = r.others.filter(function (u) { return r.chosen.indexOf(u.id) >= 0; }).map(function (u) { return u.name; });
          var whole = r.field ? 'All registrars of ' + r.field + ' (' + r.team.length + ')' : 'The whole ' + r.center + ' team (' + r.team.length + ')';
          return '<button class="item" data-act="teamOpen" data-i="' + i + '"><div class="t"><div class="n">' + esc(r.name) + (r.field ? ' <span class="sub">· ' + esc(r.field) + '</span>' : '') + '</div><div class="m">' +
            esc((lead.length ? 'Center leader: ' + lead.join(', ') + ' · ' : '') + (own.length ? own.join(', ') : whole) + (help.length ? ' + helpers: ' + help.join(', ') : '')) + '</div></div><span class="pill' + (r.chosen.length ? ' g' : '') + '">' +
            (own.length ? own.length + ' chosen' : 'All') + (help.length ? ' +' + help.length : '') + '</span></button>' +
            (r.teamOk ? '' : '<div class="state warn team-ok"><span>Team not confirmed yet. Check it, then confirm.</span><button class="btn mini" data-act="teamConfirm" data-i="' + i + '">Confirm team</button></div>');
        }).join('') + '</div>';
    }).catch(function (e) { var c = $('teamCard'); if (c) c.innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }

  function teamSheet(i) {
    var r = T.team[i];
    var box = function (u, sub, me) {   // 2.23: me = the leader who is signed in ticks himself
       return '<label class="check" data-n="' + esc(String(u.name).toLowerCase()) + '"><input type="checkbox" data-u="' + esc(u.id) + '"' + (r.chosen.indexOf(u.id) >= 0 ? ' checked' : '') + '><span>' + (me ? '<b>Me:</b> ' : '') + esc(u.name) + '<small>' + esc(sub) + '</small></span></label>'; };
    var home = r.field || r.center;   // 2.20: the registrars of the center's field are its team
    var body = '<p class="sub" style="margin-top:12px">Tick the center leader and the registrars who work <b>' + esc(r.name) + '</b> for ' + esc(T.m.name) + '. Tick no registrar to let all of ' + esc(home) + ' work it.</p>' +
      ((r.leaders || []).length ? '<p class="l">Center leader</p><div class="checks">' + r.leaders.map(function (u) { return box(u, u.role, S.boot.me.id === u.id); }).join('') + '</div>' : '') +
      '<p class="l">Registrars of ' + esc(home) + '</p>' +
      (r.team.length ? '<div class="checks">' + r.team.map(function (u) { return box(u, u.role); }).join('') + '</div>' : '<p class="sub">No registrars in ' + esc(home) + ' yet. Add them in Team, placed in the field.</p>') +
      (r.others.length ? '<p class="l">Helpers from elsewhere</p><input id="teamQ" type="search" placeholder="Search a name…" style="margin-bottom:6px"><div class="checks" id="teamOthers">' +
        (r.others.some(function (u) { return u.sameField; }) ? '<p class="group-h" style="margin-top:4px">In this field</p>' : '') +
        r.others.map(function (u, k) { return (k && u.sameField !== r.others[k - 1].sameField ? '<p class="group-h">Other fields</p>' : '') + box(u, u.role + ' · ' + u.center); }).join('') + '</div>' : '');
    L.openSheet('Team · ' + r.name, body, '<button class="btn ghost" data-act="closeSheet">Cancel</button><button class="btn" id="teamSave">Save</button>');
    if ($('teamQ')) $('teamQ').oninput = function () {
      var q = this.value.trim().toLowerCase();
      $('teamOthers').querySelectorAll('label.check').forEach(function (l) { l.style.display = !q || l.dataset.n.indexOf(q) >= 0 || l.querySelector('input').checked ? '' : 'none'; });
    };
    $('teamSave').onclick = function () {
      var btn = this, ids = Array.prototype.map.call($('sheetBox').querySelectorAll('input[data-u]:checked'), function (x) { return x.dataset.u; });
      busy(btn, true);
      api('assignmentsSave', T.m.id, r.venueId, ids).then(function () {
        L.closeSheet(); toast(ids.length ? ids.length + ' chosen for ' + r.name : 'All of ' + (r.field || r.center) + ' works ' + r.name); loadTeam(T.m);
      }).catch(function (e) { busy(btn, false); toast(e.message, true); });
    };
  }

  /* ---------- waiting to confirm ---------- */
  L.views.pending = function (mid) {
    L.setView('<div class="hint"><span class="spin dark"></span> Loading…</div>');
    Promise.all([api('meetingGet', mid), api('pendingList', mid)]).then(function (r) {
      T.m = r[0]; T.pend = r[1];
      var h = document.getElementById('topTitle'); if (h) h.textContent = 'Waiting · ' + T.m.short;
      drawPending();
    }).catch(L.failView);
  };
  function line(p) {
    return esc([p.phone1, p.phone2, p.email, p.church, p.ph_code ? 'PH ' + p.ph_code : ''].filter(Boolean).join(' · '));
  }
  function drawPending() {
    var list = T.pend;
    L.setView('<div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><h2>Waiting to confirm</h2><p class="sub">' + list.length + ' from the self-registration link</p></div>' +
      '<a class="btn ghost" href="#/meeting/' + esc(T.m.id) + '">Back</a></div>' +
      (list.length ? list.map(function (x, i) {
        var p = x.person;
        return '<div class="card" style="margin-top:12px"><div style="display:flex;gap:10px;align-items:flex-start"><div style="flex:1"><h3>' + esc((x.title ? x.title + ' ' : '') + fullName(p)) + '</h3>' +
          '<p class="sub">' + esc([p.gender, x.venue || L.centerName(x.centerId)].filter(Boolean).join(' · ')) + '</p><p class="sub">' + line(p) + '</p></div>' +
          '<span class="sub" style="font-size:12px">' + esc(String(x.at).slice(0, 16)) + '</span></div>' +
          (x.candidates.length ? '<p class="l" style="margin-top:10px">Is this one of these people?</p>' + x.candidates.map(function (c) {
            return '<div class="item" style="margin-top:6px"><div class="t"><div class="n">' + esc(c.person.name) + ' <span class="pill' + (c.strong ? ' g' : ' a') + '">Same ' + esc(c.why.join(', ')) + '</span>' +
              (c.registeredAt ? ' <span class="pill b">Already registered</span>' : '') + '</div><div class="m">' + line(c.person) + '</div></div>' +
              '<button class="btn soft" data-act="pAccept" data-i="' + i + '" data-p="' + esc(c.person.id) + '">Same person</button></div>';
          }).join('') : '<p class="sub" style="margin-top:10px">Nobody like this on the list yet.</p>') +
          '<div class="share-row" style="flex-direction:column"><button class="btn" data-act="pAccept" data-i="' + i + '" data-p="">' + (x.candidates.length ? 'No, a new person' : 'Confirm as a new person') + '</button>' +
          '<button class="btn ghost" data-act="pReject" data-i="' + i + '">Turn down</button></div></div>';
      }).join('') : '<div class="hint">Nobody is waiting. 🎉</div>'));
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el || !S.boot) return;
    var act = el.dataset.act;
    if (act === 'srCopy') {
      var t = $('srUrl'); t.select();
      var done = function () { toast('Link copied'); };
      if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(done, function () { document.execCommand('copy'); done(); }); else { document.execCommand('copy'); done(); }
    } else if (act === 'srSet') {
      var v = el.dataset.v;
      if (v === 'new' && !confirm('Make a new link? The old link stops working at once.')) return;
      if (v === 'off' && !confirm('Close the link? People can no longer register themselves. Those waiting can still be confirmed.')) return;
      busy(el, true, 'Working…');
      api('selfRegSet', T.m.id, v !== 'off', v === 'new').then(function () { toast(v === 'off' ? 'Link closed' : v === 'new' ? 'New link made' : 'Link open'); L.route(); })
        .catch(function (x) { busy(el, false); toast(x.message, true); });
    } else if (act === 'teamOpen') {
      teamSheet(Number(el.dataset.i));
    } else if (act === 'teamConfirm') {   // 2.17: the team carried over from last time is confirmed as it is
      var tr = T.team[Number(el.dataset.i)];
      busy(el, true, 'Confirming…');
      api('assignmentsSave', T.m.id, tr.venueId, tr.chosen).then(function () { toast('Team confirmed for ' + tr.name); loadTeam(T.m); L.S.boot.venueTodo = (L.S.boot.venueTodo || []).map(function (t) { if (t.venueId === tr.venueId) t.need = t.need.filter(function (n) { return n !== 'team'; }); return t; }); })
        .catch(function (x) { busy(el, false); toast(x.message, true); });
    } else if (act === 'pAccept' || act === 'pReject') {
      var x = T.pend[Number(el.dataset.i)];
      if (act === 'pReject' && !confirm('Turn down ' + fullName(x.person) + '? They are not registered.')) return;
      busy(el, true, act === 'pAccept' ? 'Confirming…' : 'Working…');
      (act === 'pAccept' ? api('pendingAccept', x.id, el.dataset.p) : api('pendingReject', x.id)).then(function (r) {
        toast(act === 'pReject' ? 'Turned down' : r.already ? 'Already registered: nothing added twice' : 'Registered');
        T.pend = T.pend.filter(function (y) { return y.id !== x.id; }); drawPending();
      }).catch(function (y) { busy(el, false); toast(y.message, true); });
    }
  });
})();
